import fs from 'node:fs';
import path from 'node:path';

export const name = 'a-product-live-driver';
export const inject = ['soulheartHeartbeat'];

const DASH = { kind: 'dashboard', confirm: true };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

async function viewAfterStart(service) {
  const start = Date.now();
  while (Date.now() - start < 20_000) {
    const view = await service.viewState();
    if (view && view.lastReconcile) return view;
    await sleep(100);
  }
  throw new Error('heartbeat service did not finish startup');
}

function snapshotView(view) {
  return {
    phase: view.phase, reason: view.reason, observedAtUtcMs: view.observedAtUtcMs,
    config: view.config, authorization: view.authorization,
    timer: view.timer, nextDueAtUtcMs: view.nextDueAtUtcMs, nextCandidateDueAtUtcMs: view.nextCandidateDueAtUtcMs,
    lastResult: view.lastResult, recentResults: view.recentResults, internalEvents: view.internalEvents,
    capabilities: view.capabilities, sessionId: view.sessionId, sessions: view.sessions,
    lastReconcile: view.lastReconcile,
  };
}

async function ensureSyntheticSession(ctx, workDir) {
  const sessions = ctx.get('sessions');
  const sessionData = ctx.get('sessionData');
  const sessionFile = path.join(workDir, 'session.json');
  let id = readJson(sessionFile)?.sessionId ?? null;
  if (typeof id === 'string' && sessions?.get?.(id)) return { id, created: false, live: true };
  if (typeof id === 'string') return { id, created: false, live: false };
  id = `a-product-live-${Date.now()}`;
  const data = await sessionData.create(id);
  const session = sessions.prepare(data, { mode: 'create' });
  sessions.enter(session);
  sessions.announce(session);
  // Synthetic, model-invisible turn markers only: no user/assistant message.
  session.append('turn/start', { turn: 1 });
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } });
  await sessions.flush(session);
  fs.writeFileSync(sessionFile, `${JSON.stringify({ sessionId: id }, null, 2)}\n`, 'utf8');
  return { id, created: true, live: true };
}

async function phaseAuthorize(ctx, config, service) {
  const result = { phase: 'authorize', node: process.versions.node, electron: process.versions.electron || null };
  const initial = await viewAfterStart(service);
  const session = await ensureSyntheticSession(ctx, config.workDir);
  result.syntheticSession = session;
  const viewBefore = await service.viewState();
  result.before = snapshotView(viewBefore);
  const denied = await service.authorize({ sessionId: session.id, intervalMinutes: 1 });
  result.unconfirmedAttempt = denied;
  const granted = await service.authorize({ sessionId: session.id, intervalMinutes: 1, confirmation: DASH });
  result.authorize = granted;
  const after = await service.viewState();
  result.after = snapshotView(after);
  result.dueAtUtcMs = after.nextDueAtUtcMs;
  result.ok = granted.ok === true && after.phase === 'active' && after.timer.armed === true;
  return result;
}

async function phaseRestart(ctx, config, service) {
  const result = { phase: 'restart', node: process.versions.node, electron: process.versions.electron || null };
  const startView = await viewAfterStart(service);
  result.startView = snapshotView(startView);
  result.startObservedAtUtcMs = startView.observedAtUtcMs;
  result.previous = readJson(path.join(config.workDir, 'results', '01-authorize.json'));
  const previousDue = result.previous?.dueAtUtcMs ?? null;
  result.delayAfterOldDueMs = previousDue === null ? null : startView.observedAtUtcMs - previousDue;
  const nextDue = startView.nextDueAtUtcMs;
  result.expectedNextDueAtUtcMs = nextDue;
  result.afterReconcile = {
    lastResult: startView.lastResult,
    internalEvents: startView.internalEvents,
    timer: startView.timer,
  };

  const pollStart = Date.now();
  let view = startView;
  let accepted = null;
  while (Date.now() - pollStart < 95_000) {
    if (view.phase === 'active' && view.lastResult?.outcome === 'internal-event-accepted'
      && view.lastResult?.dueAtUtcMs === nextDue) { accepted = view; break; }
    await sleep(200);
    view = await service.viewState();
  }
  result.acceptedView = accepted ? snapshotView(accepted) : snapshotView(view);
  if (!accepted) { result.ok = false; result.error = 'no accepted event for the next legal due'; return result; }
  result.acceptedDelayMs = accepted.lastResult.atUtcMs - nextDue;
  result.acceptedAtUtcMs = accepted.lastResult.atUtcMs;

  await sleep(500);
  const stable = await service.viewState();
  result.afterAccepted = snapshotView(stable);
  result.acceptedCountAtNextDue = stable.recentResults.filter((entry) =>
    entry.outcome === 'internal-event-accepted' && entry.dueAtUtcMs === nextDue).length;

  result.pause = await service.pause({ confirmation: DASH });
  result.afterPause = snapshotView(await service.viewState());
  result.ok = accepted !== null && result.pause.ok === true && result.afterPause.phase === 'paused'
    && result.afterPause.timer.armed === false;
  return result;
}

async function phaseCancel(ctx, config, service) {
  const result = { phase: 'cancel', node: process.versions.node };
  const before = await viewAfterStart(service);
  result.before = snapshotView(before);
  result.cancel = await service.cancel({ confirmation: DASH });
  result.after = snapshotView(await service.viewState());
  await sleep(500);
  result.afterSettled = snapshotView(await service.viewState());
  result.ok = result.cancel.ok === true && result.after.phase === 'off'
    && result.after.reason === 'authorization-revoked' && result.after.timer.armed === false;
  return result;
}

async function phaseOldLedger(ctx, config, service) {
  const result = { phase: 'old-ledger', node: process.versions.node };
  const before = await viewAfterStart(service);
  result.after = snapshotView(before);
  await sleep(1500);
  result.afterSettled = snapshotView(await service.viewState());
  result.ok = result.after.phase === 'off' && result.after.reason === 'authorization-revoked'
    && result.after.timer.armed === false
    && result.afterSettled.internalEvents.accepted === result.after.internalEvents.accepted;
  return result;
}

export function apply(ctx, config) {
  const timer = setTimeout(async () => {
    const service = ctx.soulheartHeartbeat;
    let report;
    try {
      if (!service) throw new Error('soulheartHeartbeat service is unavailable');
      if (config.phase === 'authorize') report = await phaseAuthorize(ctx, config, service);
      else if (config.phase === 'restart') report = await phaseRestart(ctx, config, service);
      else if (config.phase === 'cancel') report = await phaseCancel(ctx, config, service);
      else if (config.phase === 'old-ledger') report = await phaseOldLedger(ctx, config, service);
      else throw new Error(`unknown phase ${config.phase}`);
    } catch (error) {
      report = { phase: config.phase, ok: false, error: String(error?.stack || error) };
    }
    report.buildIdentity = config.buildIdentity ?? null;
    try {
      report.environment = {
        node: process.versions.node, electron: process.versions.electron || null,
        timerAvailable: Boolean(ctx.get('timer')),
        agentCount: typeof ctx.get('agents')?.list === 'function' ? ctx.get('agents').list().length : null,
        scheduleServicePresent: Boolean(ctx.get('schedule')),
      };
    } catch { report.environment = null; }
    writeJson(config.resultFile, report);
  }, 900);
  ctx.effect(() => () => clearTimeout(timer));
}
