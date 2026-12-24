import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRoutineService, readRoutineConfig } from '../../src/host/routine-service.js';
import { createA3HostContext } from '../../src/host/a3-host-context.js';
import { createA3Isolation } from '../../src/host/a3-isolation.js';
import { controllers } from './control.mjs';

export const name = 'a4-live-driver';
export const inject = ['loader', 'timer'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TARGET_URL = new URL('./plugin.mjs', import.meta.url).href;

function agentCount(ctx) { try { return ctx.get('agents')?.list?.().length ?? null; } catch { return null; } }
function scheduleServicePresent(ctx) { try { return !!ctx.get('schedule'); } catch { return null; } }
function hhmm(totalMinutes) { const n = ((totalMinutes % 1440) + 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }
function localNowMinutes(ms) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  return get('hour') * 60 + get('minute');
}
function windowTimes(quiet) {
  const now = localNowMinutes(Date.now());
  return quiet ? { sleepAt: hhmm(now - 60), wakeAt: hhmm(now + 60) } : { sleepAt: hhmm(now + 120), wakeAt: hhmm(now + 180) };
}
async function waitFor(predicate, timeoutMs, label, intervalMs = 80) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await predicate();
    if (value) return value;
    await sleep(intervalMs);
  }
  throw new Error(`timeout waiting for ${label} (${timeoutMs}ms)`);
}
function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function writeJson(file, value) { ensureDir(path.dirname(file)); fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }

async function configureRoutine(caseDir, window, intervalMinutes) {
  const configPath = path.join(caseDir, 'a-routine.json');
  const dataService = { snapshot: async () => ({ state: { status: 'missing', source: null, data: null }, heartbeat: { status: 'unavailable', tasks: [] } }) };
  const routine = createRoutineService({ dataService, configPath, historyPath: null, now: () => new Date() });
  const preview = await routine.previewRoutine({ timeZone: 'Asia/Shanghai', sleepAt: window.sleepAt, wakeAt: window.wakeAt,
    preview: { intervalMinutes, anchorLocalTime: '12:00' } });
  if (!preview.ok) throw new Error(`routine preview failed: ${preview.code}`);
  const applied = await routine.applyPlanForUser(preview.plan.planId, { confirm: true });
  if (!applied.ok) throw new Error(`routine apply failed: ${applied.code}`);
  return { configPath, routine, applied };
}

async function prepareCase(workDir, label, { quiet = false } = {}) {
  const dir = path.join(workDir, 'cases', label);
  fs.rmSync(dir, { recursive: true, force: true }); ensureDir(dir);
  const window = windowTimes(quiet);
  const conf = await configureRoutine(dir, window, 1);
  const hostContextPath = path.join(dir, 'host-owned', 'a3-host-context.json');
  const ledgerPath = path.join(dir, 'a3-isolation-ledger.json');
  const eventsFile = path.join(dir, 'a4-live-events.ndjson');
  const hostContext = createA3HostContext({ statePath: hostContextPath });
  const harness = createA3Isolation({ configPath: conf.configPath, ledgerPath, hostContext, now: () => Date.now(), label: `a4-live-${label}` });
  return { label, dir, window, ...conf, hostContextPath, ledgerPath, eventsFile, hostContext, harness, routine: conf.routine };
}

async function createTarget(ctx, c, id) {
  const config = { controllerId: id, configPath: c.configPath, ledgerPath: c.ledgerPath, hostContextPath: c.hostContextPath,
    eventsFile: c.eventsFile, label: c.label };
  await ctx.loader.create({ id, name: TARGET_URL, config });
  await ctx.loader.await();
  await waitFor(() => controllers.has(id), 5000, `controller ${id} registry`);
  return { controller: controllers.get(id), config };
}
async function removeTarget(ctx, id, ref) {
  if (!controllers.has(id)) {
    // It may already have been disposed; return the last observation.
    return ref?.snapshot?.() ?? null;
  }
  const controller = controllers.get(id);
  const before = controller.snapshot();
  await ctx.loader.remove(id);
  await ctx.loader.await();
  await waitFor(() => !controllers.has(id), 3000, `controller ${id} removal`).catch(() => null);
  await sleep(80);
  return { before, after: controller.snapshot() };
}
function eventsOf(controller, type, afterSeq = 0) { return controller.events.filter((e) => e.type === type && e.seq > afterSeq); }
function tickSummary(controller) {
  return controller.events.filter((e) => e.type === 'tick').map((e) => ({ seq: e.seq, plannedAtMs: e.plannedAtMs,
    actualAtMs: e.actualAtMs, delayMs: e.delayMs, gateNowAtStartMs: e.gateNowAtStartMs, periodId: e.periodId, callbackId: e.callbackId,
    allowed: e.allowed, decisions: e.decisions }));
}
async function authSoon(c) {
  const anchor = Date.now() - 45_000;
  const result = await c.harness.authorize({ sessionId: 'synthetic-a4-live', intervalMinutes: 1, nowUtcMs: anchor });
  return { anchorUtcMs: anchor, ...result };
}

async function runAll(ctx, config) {
  const workDir = config.workDir; const resultFile = config.resultFile;
  ensureDir(workDir);
  const report = { startedAt: new Date().toISOString(), node: process.versions.node, dshVersion: config.dshVersion || null,
    electron: process.versions.electron || null, pluginUrl: TARGET_URL, target: 'synthetic only; SDK minimal profile; no real credentials',
    agentCountAtStart: agentCount(ctx), scheduleServicePresentAtStart: scheduleServicePresent(ctx), cases: {}, cleanup: {}, ok: false };
  const refs = new Map(); const createdIds = new Set();
  try {
    // 1. Unauthorized plugin load: no activation => no timer.
    {
      const c = await prepareCase(workDir, '01-unauthorized-load');
      const id = 'a4-live-unauth-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(700);
      report.cases.unauthorizedLoad = { label: c.label, statusBeforeRemove: await c.harness.status(),
        beforeRemove: controller.snapshot(), events: controller.events.map((e) => ({ ...e })) };
      report.cases.unauthorizedLoad.removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
    }

    // 2. Authorized normal real-timer run.
    {
      const c = await prepareCase(workDir, '02-authorized-normal');
      const id = 'a4-live-normal-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(250);
      const auth = await authSoon(c);
      report.cases.normal = { label: c.label, auth };
      const startSeq = controller.events.length;
      await controller.start('after-authorize');
      report.cases.normal.arm = controller.lastArm;
      const tick = await waitFor(() => eventsOf(controller, 'tick', startSeq)[0], 30000, 'normal real timer tick');
      await sleep(500);
      report.cases.normal.tick = tick;
      report.cases.normal.autoRearm = eventsOf(controller, 'armed').filter((e) => e.seq > tick.seq).at(-1) || null;
      report.cases.normal.afterTick = controller.snapshot();
      report.cases.normal.stop = await controller.stop();
      report.cases.normal.removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
    }

    // 3. Duplicate plugin load: both host entries arm the same synthetic period; only one callback may decide it.
    {
      const c = await prepareCase(workDir, '03-duplicate-load');
      const ids = ['a4-live-dup-1', 'a4-live-dup-2'];
      const a = await createTarget(ctx, c, ids[0]); const b = await createTarget(ctx, c, ids[1]);
      for (const id of ids) { createdIds.add(id); refs.set(id, controllers.get(id)); }
      await sleep(300);
      const auth = await authSoon(c);
      const seqA = a.controller.events.length; const seqB = b.controller.events.length;
      await a.controller.start('after-authorize'); await b.controller.start('after-authorize');
      await waitFor(() => eventsOf(a.controller, 'timer-fired', seqA).length > 0 && eventsOf(b.controller, 'timer-fired', seqB).length > 0,
        30000, 'duplicate real timers fired');
      await sleep(500);
      const status = await c.harness.status();
      report.cases.duplicateLoad = { label: c.label, auth, arms: [a.controller.lastArm, b.controller.lastArm],
        ticksA: tickSummary(a.controller), ticksB: tickSummary(b.controller), callbackStatuses: status.callbacks,
        periodCount: status.queue.periods, simulatedSinkCalls: status.queue.simulatedSinkCalls };
      report.cases.duplicateLoad.removals = [];
      for (const id of ids) { report.cases.duplicateLoad.removals.push(await removeTarget(ctx, id, refs.get(id))); createdIds.delete(id); }
    }

    // 4. Pause before due; old timer must not produce an allowed heartbeat.
    {
      const c = await prepareCase(workDir, '04-pause-before-due');
      const id = 'a4-live-pause-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(250);
      const auth = await authSoon(c); const seq = controller.events.length;
      await controller.start('after-authorize');
      report.cases.pause = { label: c.label, auth, arm: controller.lastArm };
      report.cases.pause.remainingBeforePauseMs = controller.lastArm?.dueAtUtcMs - Date.now();
      report.cases.pause.pauseResult = await c.harness.pause({ nowUtcMs: Date.now() });
      const tick = await waitFor(() => eventsOf(controller, 'tick', seq)[0], 30000, 'pause timer tick'); await sleep(300);
      report.cases.pause.tick = tick; report.cases.pause.afterTick = controller.snapshot();
      report.cases.pause.finalStatus = (await c.harness.status()).activation;
      report.cases.pause.removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
    }

    // 5. Revoke before due + config change only; must not re-enable by config.
    {
      const c = await prepareCase(workDir, '05-revoke-config');
      const id = 'a4-live-revoke-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(250);
      const auth = await authSoon(c); const seq = controller.events.length;
      await controller.start('after-authorize');
      report.cases.revoke = { label: c.label, auth, arm: controller.lastArm, remainingBeforeRevokeMs: controller.lastArm?.dueAtUtcMs - Date.now() };
      report.cases.revoke.revokeResult = await c.harness.revoke({ nowUtcMs: Date.now() });
      const preview2 = await c.routine.previewRoutine({ timeZone: 'Asia/Shanghai', sleepAt: c.window.sleepAt, wakeAt: c.window.wakeAt,
        preview: { intervalMinutes: 2, anchorLocalTime: '12:00' } });
      report.cases.revoke.configChange = preview2.ok ? await c.routine.applyPlanForUser(preview2.plan.planId, { confirm: true })
        : { ok: false, code: preview2.code };
      const tick = await waitFor(() => eventsOf(controller, 'tick', seq)[0], 30000, 'revoke timer tick'); await sleep(300);
      report.cases.revoke.tick = tick; report.cases.revoke.afterTick = controller.snapshot();
      await controller.start('config-only-restart-attempt'); await sleep(200);
      report.cases.revoke.afterConfigOnlyStart = controller.snapshot();
      report.cases.revoke.finalStatus = (await c.harness.status()).activation;
      report.cases.revoke.removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
    }

    // 6. Quiet/sleep window at due. Record the actual gate reason (overdue may dominate if timer is late).
    {
      const c = await prepareCase(workDir, '06-quiet-window', { quiet: true });
      const id = 'a4-live-quiet-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(250);
      const auth = await authSoon(c); const seq = controller.events.length;
      await controller.start('after-authorize');
      report.cases.quiet = { label: c.label, window: c.window, auth, arm: controller.lastArm };
      const tick = await waitFor(() => eventsOf(controller, 'tick', seq)[0], 30000, 'quiet timer tick'); await sleep(200);
      report.cases.quiet.tick = tick; report.cases.quiet.afterTick = controller.snapshot();
      report.cases.quiet.config = await readRoutineConfig(c.configPath);
      report.cases.quiet.removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
    }

    // 7. Unload before due, cross the original due time, then reload with the same activation; no catch-up.
    {
      const c = await prepareCase(workDir, '07-unload-reload');
      const id = 'a4-live-reload-1';
      const { controller } = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, controller);
      await sleep(250);
      const auth = await authSoon(c); const seq = controller.events.length;
      await controller.start('after-authorize');
      const oldDue = controller.lastArm?.dueAtUtcMs;
      report.cases.unloadReload = { label: c.label, auth, oldDue };
      const removal = await removeTarget(ctx, id, controller); createdIds.delete(id);
      report.cases.unloadReload.unload = removal;
      await sleep(Math.max(0, oldDue - Date.now()) + 2000);
      report.cases.unloadReload.statusAfterOldDue = await c.harness.status();
      report.cases.unloadReload.ticksAfterUnload = eventsOf(controller, 'tick', seq);
      // Reload while the old activation is still active: plugin load itself should rearm next legal period.
      const again = await createTarget(ctx, c, id); createdIds.add(id); refs.set(id, again.controller);
      await waitFor(() => eventsOf(again.controller, 'armed').length > 0, 3000, 'reload armed').catch(() => null);
      report.cases.unloadReload.reloadedAtMs = Date.now();
      report.cases.unloadReload.reloadArm = again.controller.lastArm;
      report.cases.unloadReload.reloadControllerCount = [...controllers.keys()].filter((x) => x === id).length;
      report.cases.unloadReload.reloadTickBeforeDue = tickSummary(again.controller);
      const reloadDue = again.controller.lastArm?.dueAtUtcMs;
      if (Number.isFinite(reloadDue)) {
        await sleep(Math.max(0, reloadDue - Date.now()) + 2000);
        report.cases.unloadReload.reloadTicksAfterDue = tickSummary(again.controller);
        report.cases.unloadReload.reloadCallbacksAfterDue = (await c.harness.status()).callbacks;
        report.cases.unloadReload.reloadSnapshotAfterDue = again.controller.snapshot();
      }
      report.cases.unloadReload.reloadRemoval = await removeTarget(ctx, id, again.controller); createdIds.delete(id);
    }

    report.agentCountAtEnd = agentCount(ctx); report.scheduleServicePresentAtEnd = scheduleServicePresent(ctx);
    const tickGroups = [
      report.cases.normal?.tick,
      ...(report.cases.duplicateLoad?.ticksA ?? []), ...(report.cases.duplicateLoad?.ticksB ?? []),
      report.cases.pause?.tick, report.cases.revoke?.tick, report.cases.quiet?.tick,
      ...(report.cases.unloadReload?.reloadTickBeforeDue ?? []), ...(report.cases.unloadReload?.reloadTicksAfterDue ?? []),
    ].filter(Boolean);
    const tickDecisions = tickGroups.flatMap((tick) => tick.decisions ?? []);
    report.sideEffects = {
      agentWakeupsByThisCode: 0, userVisibleMessagesByThisCode: 0, realScheduleTaskAddsByThisCode: 0,
      evidence: 'Target plugin imports only ctx.timer and node:fs + A3 isolation harness; it never imports dsh-schedule/agent/message/model APIs.',
      allowedTickCount: tickGroups.filter((tick) => tick.allowed === true).length,
      simulatedSinkCalls: tickDecisions.filter((decision) => decision.simulatedSinkCalled === true).length,
      simulatedOnly: true,
      agentCountChanged: report.agentCountAtStart !== report.agentCountAtEnd,
    };
    report.ok = true;
  } catch (error) {
    report.ok = false; report.error = String(error?.stack || error);
  } finally {
    // Best effort teardown for any target left active after an exception.
    for (const id of [...createdIds]) { try { await ctx.loader.remove(id); await ctx.loader.await(); } catch {} }
    try { await ctx.loader.await(); } catch {}
    report.cleanup = { targetControllersLeft: [...controllers.keys()], targetIdsLeft: [...createdIds] };
    report.finishedAt = new Date().toISOString();
    writeJson(resultFile, report);
  }
  return report;
}

export function apply(ctx, config) {
  ctx.effect(() => {
    const kickoff = setTimeout(() => { void runAll(ctx, config).catch((error) => {
      writeJson(config.resultFile, { ok: false, error: String(error?.stack || error) });
    }); }, 900);
    return () => clearTimeout(kickoff);
  });
  void Promise.resolve();
}
