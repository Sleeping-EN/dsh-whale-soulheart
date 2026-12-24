import fs from 'node:fs';
import path from 'node:path';

export const name = 'soulheart-release-4-2-rollback';
export const inject = ['soulheartHeartbeat'];

const DASH = { kind: 'dashboard', confirm: true };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeResult(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function waitStarted(service) {
  const start = Date.now();
  while (Date.now() - start < 20_000) {
    const view = await service.viewState();
    if (view && view.lastReconcile) return view;
    await sleep(100);
  }
  throw new Error('heartbeat service did not finish startup');
}

async function ensureSyntheticSession(ctx, workDir) {
  const sessions = ctx.get('sessions');
  const sessionData = ctx.get('sessionData');
  const sessionFile = path.join(workDir, 'session.json');
  let id = null;
  try { id = JSON.parse(fs.readFileSync(sessionFile, 'utf8')).sessionId; } catch {}
  if (typeof id === 'string' && sessions?.get?.(id)) return id;
  id = `release-4-2-rollback-${Date.now()}`;
  const data = await sessionData.create(id);
  const session = sessions.prepare(data, { mode: 'create' });
  sessions.enter(session);
  sessions.announce(session);
  // Synthetic, model-invisible turn markers only: no user or assistant message.
  session.append('turn/start', { turn: 1 });
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } });
  await sessions.flush(session);
  fs.mkdirSync(workDir, { recursive: true });
  fs.writeFileSync(sessionFile, `${JSON.stringify({ sessionId: id }, null, 2)}\n`, 'utf8');
  return id;
}

function brief(view) {
  return {
    phase: view.phase, reason: view.reason, timer: view.timer,
    nextDueAtUtcMs: view.nextDueAtUtcMs, authorization: view.authorization,
    config: view.config, internalEvents: view.internalEvents, lastResult: view.lastResult,
  };
}

export function apply(ctx, config) {
  const timer = setTimeout(async () => {
    const report = { startedAtUtcMs: Date.now() };
    try {
      const service = ctx.get('soulheartHeartbeat');
      if (!service) throw new Error('soulheartHeartbeat service is unavailable');
      report.before = brief(await waitStarted(service));
      const sessionId = await ensureSyntheticSession(ctx, config.workDir);
      report.sessionId = sessionId;
      report.afterSession = brief(await service.viewState());
      const granted = await service.authorize({ sessionId, intervalMinutes: 1, confirmation: DASH });
      report.authorize = granted;
      report.afterAuthorize = brief(await service.viewState());
      const cancelled = await service.cancel({ confirmation: DASH });
      report.cancel = cancelled;
      report.afterCancel = brief(await service.viewState());
      await sleep(300);
      report.settled = brief(await service.viewState());
      report.ok = granted.ok === true && report.afterAuthorize.phase === 'active'
        && report.afterAuthorize.authorization?.status === 'active'
        && report.afterAuthorize.timer?.armed === true
        && cancelled.ok === true && cancelled.status === 'revoked'
        && report.afterCancel.phase === 'off' && report.afterCancel.reason === 'authorization-revoked'
        && report.afterCancel.timer?.armed === false;
    } catch (error) {
      report.ok = false;
      report.error = String(error?.stack || error);
    }
    report.environment = {
      node: process.versions.node, electron: process.versions.electron || null,
      timerAvailable: Boolean(ctx.get('timer')),
      agentCount: typeof ctx.get('agents')?.list === 'function' ? ctx.get('agents').list().length : null,
      scheduleServicePresent: Boolean(ctx.get('schedule')),
    };
    writeResult(config.resultFile, report);
  }, 900);
  ctx.effect(() => () => clearTimeout(timer));
}
