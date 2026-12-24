import fs from 'node:fs';
import path from 'node:path';

export const name = 'a-product-live-reload-driver';
export const inject = ['loader'];

const DASH = { kind: 'dashboard', confirm: true };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

async function getService(ctx, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const service = ctx.get('soulheartHeartbeat');
    if (service) return service;
    await sleep(100);
  }
  throw new Error('heartbeat provider did not appear');
}

async function readyView(service, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const view = await service.viewState();
    if (view?.lastReconcile) return view;
    await sleep(100);
  }
  throw new Error('heartbeat service did not finish startup');
}

function brief(view) {
  return {
    phase: view.phase, reason: view.reason, timer: view.timer, nextDueAtUtcMs: view.nextDueAtUtcMs,
    lastResult: view.lastResult, recentResults: view.recentResults, internalEvents: view.internalEvents,
    authorization: view.authorization,
  };
}

async function plantSession(ctx, workDir) {
  const sessions = ctx.get('sessions');
  const sessionData = ctx.get('sessionData');
  const file = path.join(workDir, 'session.json');
  try { const prior = JSON.parse(fs.readFileSync(file, 'utf8')).sessionId; if (prior && sessions?.get?.(prior)) return prior; } catch {}
  const id = `a-product-reload-${Date.now()}`;
  const data = await sessionData.create(id);
  const session = sessions.prepare(data, { mode: 'create' });
  sessions.enter(session);
  sessions.announce(session);
  session.append('turn/start', { turn: 1 });
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } });
  await sessions.flush(session);
  fs.mkdirSync(workDir, { recursive: true });
  write(file, { sessionId: id });
  return id;
}

async function run(ctx, config) {
  const report = { startedAt: Date.now(), steps: [] };
  const firstService = await getService(ctx);
  const before = await readyView(firstService);
  report.initial = brief(before);
  const sessionId = await plantSession(ctx, config.workDir);
  report.sessionId = sessionId;
  const granted = await firstService.authorize({ sessionId, intervalMinutes: 1, confirmation: DASH });
  report.authorize = granted;
  let view = await firstService.viewState();
  report.armed = brief(view);
  const due = view.nextDueAtUtcMs;
  if (!granted.ok || view.phase !== 'active' || !due) throw new Error('initial authorization did not arm');

  let duplicate = { attempted: true };
  try {
    await ctx.loader.create({ id: 'soulheart-duplicate-probe', name: 'dsh-whale-soulheart', config: {} });
    await ctx.loader.await();
    await sleep(500);
    duplicate.created = true;
    duplicate.sameProvider = ctx.get('soulheartHeartbeat') === firstService;
    const duplicateView = await firstService.viewState();
    duplicate.view = brief(duplicateView);
    duplicate.onlyOneTimer = duplicateView.timer.armed === true && duplicateView.nextDueAtUtcMs === due;
    report.steps.push('duplicate-load');
  } catch (error) {
    duplicate.error = String(error?.stack || error);
  } finally {
    try { await ctx.loader.remove('soulheart-duplicate-probe'); await ctx.loader.await(); } catch (error) { duplicate.removeError = String(error?.stack || error); }
  }
  report.duplicateLoad = duplicate;

  let unloaded, reloaded;
  try {
    const entries = [...ctx.loader.entries()].map((entry) => ({
      id: entry.id, name: entry.options.name, group: entry.options.group === true,
      parentId: entry.parent?.ctx?.fiber?.entry?.id ?? null,
    }));
    report.loaderEntries = entries;
    const main = [...ctx.loader.entries()].find((entry) =>
      entry.options.name === 'dsh-whale-soulheart' && entry.id !== 'soulheart-duplicate-probe');
    if (!main) throw new Error('main Soulheart loader entry not found');
    const parentId = main.parent?.ctx?.fiber?.entry?.id ?? null;
    report.mainEntry = { id: main.id, parentId, name: main.options.name, config: main.options.config ?? {} };
    await ctx.loader.remove(main.id);
    await ctx.loader.await();
    await sleep(500);
    unloaded = { providerAfterRemove: Boolean(ctx.get('soulheartHeartbeat')), oldServiceStillReference: Boolean(firstService) };
    report.steps.push('soulheart-unloaded');
    await ctx.loader.create({ id: main.options.id, name: main.options.name, config: main.options.config ?? {} }, parentId);
    await ctx.loader.await();
    const secondService = await getService(ctx);
    report.sameProviderAfterReload = secondService === firstService;
    const afterReload = await readyView(secondService, 20_000);
    reloaded = { view: brief(afterReload), providerPresent: true };
    report.steps.push('soulheart-reloaded');
    if (afterReload.phase !== 'active' || afterReload.nextDueAtUtcMs !== due) {
      throw new Error('reloaded authorization did not rearm the same due');
    }
    let accepted = null;
    const start = Date.now();
    while (Date.now() - start < 95_000) {
      view = await secondService.viewState();
      if (view.lastResult?.outcome === 'internal-event-accepted' && view.lastResult?.dueAtUtcMs === due) { accepted = view; break; }
      await sleep(200);
    }
    report.afterReloadDue = accepted ? brief(accepted) : null;
    report.acceptedDelayMs = accepted ? accepted.lastResult.atUtcMs - due : null;
    report.acceptedOnce = accepted ? accepted.recentResults.filter((entry) =>
      entry.outcome === 'internal-event-accepted' && entry.dueAtUtcMs === due).length : 0;
    report.reloadResult = { phase: view.phase, timer: view.timer, nextDueAtUtcMs: view.nextDueAtUtcMs };
    try { report.cancel = await secondService.cancel({ confirmation: DASH }); } catch (error) { report.cancel = { ok: false, error: String(error?.message || error) }; }
    report.afterCancel = brief(await secondService.viewState());
  } catch (error) {
    reloaded = { ...reloaded, error: String(error?.stack || error) };
  }
  report.unloaded = unloaded;
  report.reloaded = reloaded;
  report.ok = report.duplicateLoad?.created === true && report.duplicateLoad?.sameProvider === true
    && report.duplicateLoad?.onlyOneTimer === true && report.sameProviderAfterReload === false
    && report.afterReloadDue?.lastResult?.outcome === 'internal-event-accepted'
    && report.acceptedDelayMs !== null && report.acceptedOnce === 1
    && report.afterReloadDue?.internalEvents?.accepted === 1;
  return report;
}

export function apply(ctx, config) {
  const timer = setTimeout(async () => {
    let report;
    try { report = await run(ctx, config); } catch (error) {
      report = { ok: false, error: String(error?.stack || error) };
    }
    try {
      report.environment = {
        node: process.versions.node, electron: process.versions.electron || null,
        timerAvailable: Boolean(ctx.get('timer')),
        agentCount: typeof ctx.get('agents')?.list === 'function' ? ctx.get('agents').list().length : null,
        scheduleServicePresent: Boolean(ctx.get('schedule')),
      };
    } catch { report.environment = null; }
    report.buildIdentity = config.buildIdentity ?? null;
    write(config.resultFile, report);
  }, 900);
  ctx.effect(() => () => clearTimeout(timer));
}
