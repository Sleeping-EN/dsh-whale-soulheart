import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';

const DASH = { kind: 'dashboard', confirm: true };
const START = Date.parse('2026-12-24T09:00:00+08:00');

function config(updatedAt = '2026-12-24T00:00:00.000Z') {
  return {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt,
  };
}

function plan(overrides = {}) {
  return {
    baseMinutes: 60, minMinutes: 40, maxMinutes: 90, randomMaxMinutes: 10,
    routineOffsetMinutes: 5, personaOffsetMinutes: 0,
    stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' },
    pauseDuringSleep: true, ...overrides,
  };
}

function makeClock(start = START) {
  let current = start;
  let sequence = 0;
  const timers = new Set();
  async function settle() {
    for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  return {
    now: () => current,
    timeout(callback, delay) {
      const item = { id: ++sequence, at: current + delay, callback, active: true };
      timers.add(item);
      return () => { item.active = false; timers.delete(item); };
    },
    async advance(ms) {
      current += ms;
      for (let guard = 0; guard < 20; guard += 1) {
        const due = [...timers].filter((item) => item.active && item.at <= current).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.active = false; timers.delete(due); due.callback(); await settle();
      }
      await settle();
    },
    pending: () => [...timers].filter((item) => item.active).sort((a, b) => a.at - b.at).map((item) => item.at),
    clear() { for (const item of timers) item.active = false; timers.clear(); },
  };
}

async function withDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-a-dynamic-'));
  const cleanups = [];
  try { await run(dir, cleanups); } finally {
    for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch {} }
    await fsp.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}

async function setup(dir, { clock = makeClock(), random = () => 0.5, stateReader, initialPlan = null } = {}) {
  await fsp.mkdir(dir, { recursive: true });
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a-heartbeat-ledger.json');
  const hostContextPath = path.join(dir, 'a-heartbeat-host-context.json');
  const dynamicStatePath = path.join(dir, 'a-heartbeat-dynamic.json');
  await fsp.writeFile(configPath, `${JSON.stringify(config(), null, 2)}\n`);
  if (initialPlan) await fsp.writeFile(dynamicStatePath, `${JSON.stringify(initialPlan, null, 2)}\n`);
  const options = {
    configPath, ledgerPath, hostContextPath, dynamicStatePath, now: clock.now, timerTimeout: clock.timeout,
    random, ...(stateReader ? { readCMoodState: stateReader } : {}),
    isSessionValid: async (id) => (id === 'session-a' ? { valid: true, via: 'live' } : { valid: false, code: 'session-missing' }),
    listSessions: async () => [{ id: 'session-a', live: true }],
  };
  const service = createAHeartbeatService(options);
  await service.start();
  return { dir, configPath, ledgerPath, hostContextPath, dynamicStatePath, clock, service, options, make: () => createAHeartbeatService(options) };
}

async function previewSaveAuthorize(h, p = plan(), sessionId = 'session-a') {
  const preview = await h.service.previewDynamic(p);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const save = await h.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH });
  assert.equal(save.ok, true, JSON.stringify(save));
  const auth = await h.service.authorizeDynamic({ sessionId, planRevision: save.revision, confirmation: DASH });
  assert.equal(auth.ok, true, JSON.stringify(auth));
  return { preview, save, auth };
}

test('4.5 service: preview is memory-only, does not read C or arm, and confirmation/tokens are enforced', async () => {
  await withDir(async (dir) => {
    let reads = 0;
    const h = await setup(dir, { stateReader: async () => { reads += 1; return { ok: true, enabled: true, state: { energy: 100 }, baseline: { energy: 70 } }; } });
    h.clock.clear(); await h.service.dispose();
    const h2 = await setup(dir, { clock: h.clock, stateReader: async () => { reads += 1; return { ok: true, enabled: true, state: { energy: 100 }, baseline: { energy: 70 } }; } });
    const p = plan({ stateRule: { enabled: true, direction: 'earlier', maxMinutes: 10, dimension: 'energy' } });
    assert.equal(fs.existsSync(h2.dynamicStatePath), false, 'loading empty state does not write');
    const preview = await h2.service.previewDynamic(p);
    assert.equal(preview.ok, true);
    assert.equal(preview.writes, false);
    assert.equal(preview.startsTimer, false);
    assert.equal(preview.grantsAuthorization, false);
    assert.equal(preview.separateAuthorizationRequired, true);
    assert.equal(reads, 0, 'preview never reads the C source');
    assert.equal(h2.clock.pending().length, 0);
    assert.equal((await h2.service.viewState()).phase, 'off');
    assert.equal(fs.existsSync(h2.dynamicStatePath), false, 'preview writes no plan file');
    assert.equal((await h2.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: preview.confirmationToken })).code, 'confirmation-required');
    assert.equal((await h2.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: 'wrong', confirmation: DASH })).code, 'preview-token-mismatch');
    await h2.service.dispose();
  });
});

test('4.5 service: saving a dynamic plan alone leaves a running fixed heartbeat and its timer unchanged', async () => {
  await withDir(async (dir) => {
    const clock = makeClock();
    const h = await setup(dir, { clock });
    const fixed = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(fixed.ok, true);
    const before = await h.service.viewState();
    const beforeDue = before.nextDueAtUtcMs;
    const beforePending = h.clock.pending();
    const preview = await h.service.previewDynamic(plan());
    const save = await h.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH });
    assert.equal(save.ok, true);
    assert.equal(save.authorized, false);
    const after = await h.service.viewState();
    assert.equal(after.mode, 'fixed');
    assert.equal(after.phase, 'active');
    assert.equal(after.nextDueAtUtcMs, beforeDue);
    assert.deepEqual(h.clock.pending(), beforePending);
    assert.equal(after.dynamic.status, 'saved');
    assert.equal(after.dynamic.authorizedPlanMatchesSaved, false);
    assert.equal(after.dynamic.savedButNotRunning, true);
    await h.service.dispose();
  });
});

test('4.5 service: stale preview is rejected after another plan is saved', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const first = await h.service.previewDynamic(plan());
    const second = await h.service.previewDynamic(plan({ baseMinutes: 50, minMinutes: 30, maxMinutes: 80 }));
    const saved = await h.service.saveDynamicPlan({ previewId: second.previewId, confirmationToken: second.confirmationToken, confirmation: DASH });
    assert.equal(saved.ok, true);
    const stale = await h.service.saveDynamicPlan({ previewId: first.previewId, confirmationToken: first.confirmationToken, confirmation: DASH });
    assert.equal(stale.code, 'stale-preview');
    const preview = await h2PreviewAgain(h.service);
    await h3StaleRoutine(h, preview);
    await h.service.dispose();
  });
});

async function h2PreviewAgain(service) { return await service.previewDynamic(plan({ baseMinutes: 55, minMinutes: 35, maxMinutes: 85 })); }
async function h3StaleRoutine(h, preview) {
  const file = h.configPath;
  const raw = JSON.parse(await fsp.readFile(file, 'utf8'));
  raw.updatedAt = '2026-12-24T00:01:00.000Z';
  raw.preview.intervalMinutes = 70;
  await fsp.writeFile(file, `${JSON.stringify(raw, null, 2)}\n`);
  const stale = await h.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH });
  assert.equal(stale.code, 'stale-preview');
}

test('4.5 service: saved plan needs independent authorization and gets one dynamic timer with a stored due', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const p = plan();
    const preview = await h.service.previewDynamic(p);
    const save = await h.service.saveDynamicPlan({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH });
    let view = await h.service.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.mode, 'fixed');
    assert.equal(view.timer.armed, false);
    assert.equal(view.capabilities.canAuthorizeDynamic, true);
    const auth = await h.service.authorizeDynamic({ sessionId: 'session-a', planRevision: save.revision, confirmation: DASH });
    assert.equal(auth.ok, true);
    view = await h.service.viewState();
    assert.equal(view.mode, 'dynamic');
    assert.equal(view.phase, 'active');
    assert.equal(view.authorization.mode, 'dynamic');
    assert.equal(view.authorization.policy.planRevision, save.revision);
    assert.equal(view.dynamic.authorizedPlanMatchesSaved, true);
    assert.equal(view.nextDueAtUtcMs, START + 65 * 60000, '60 + routine 5 + random 0 = 65');
    assert.equal(view.dynamic.lastSchedule.breakdown.delayMinutes, 65);
    assert.equal(h.clock.pending().length, 1);
    assert.equal(view.timer.armed, true);
    await h.service.dispose();
  });
});

test('4.5 service: a dynamic trigger uses one stored due, then computes the next once; restart reuses queued work without redrawing', async () => {
  await withDir(async (dir) => {
    const draws = [0.5, 0.99, 0.01];
    let index = 0;
    const h = await setup(dir, { random: () => draws[Math.min(index++, draws.length - 1)] });
    const { auth } = await previewSaveAuthorize(h);
    const firstDue = auth.nextDueAtUtcMs;
    assert.equal(firstDue, START + 65 * 60000);
    const firstCallbackCount = Object.values(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).callbacks).length;
    assert.equal(firstCallbackCount, 1);
    await h.service.dispose();
    const h2Draws = [0.99, 0.01];
    let h2Index = 0;
    const h2 = await setup(dir, { clock: h.clock, random: () => h2Draws[Math.min(h2Index++, h2Draws.length - 1)] });
    const resumed = await h2.service.viewState();
    assert.equal(resumed.mode, 'dynamic');
    assert.equal(resumed.nextDueAtUtcMs, firstDue, 'restart keeps queued due and does not redraw');
    assert.equal(Object.values(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).callbacks).length, 1);
    await h2.clock.advance(65 * 60000);
    const after = await h2.service.viewState();
    assert.equal(after.internalEvents.accepted, 1, 'one due tick accepted without catch-up');
    assert.equal(after.nextDueAtUtcMs, firstDue + 75 * 60000, 'next draw 0.99 -> +10 random gives 75');
    assert.equal(after.dynamic.lastSchedule.delayMinutes, 75);
    assert.equal(after.dynamic.lastSchedule.breakdown.randomOffsetMinutes, 10);
    assert.equal(h2Index, 1, 'the restart reused the queued due without consuming a draw');
    assert.equal(h2.clock.pending().length, 1);
    await h2.service.dispose();
  });
});

test('4.5 service: C energy is read only when enabled and at schedule computation; missing C degrades to zero', async () => {
  await withDir(async (dir) => {
    let reads = 0;
    let snapshot = { ok: true, enabled: true, state: { energy: 100 }, baseline: { energy: 70 } };
    const h = await setup(dir, { random: () => 0.64, stateReader: async () => { reads += 1; return snapshot; } });
    const p = plan({ stateRule: { enabled: true, direction: 'earlier', maxMinutes: 10, dimension: 'energy' } });
    const { preview, auth } = await previewSaveAuthorize(h, p);
    assert.equal(reads, 1, 'one read when dynamic authorization computes the first period');
    assert.equal(auth.nextDueAtUtcMs, START + 58 * 60000);
    await h.clock.advance(58 * 60000);
    const after = await h.service.viewState();
    assert.equal(reads, 2, 'another read only after the period fires');
    assert.equal(after.internalEvents.accepted, 1);
    assert.equal(after.dynamic.lastSchedule.breakdown.stateOffsetMinutes, -10);
    snapshot = { ok: false, code: 'c-source-unavailable' };
    await h.service.dispose();
    const h2 = await setup(dir, { clock: h.clock, random: () => 0.64, stateReader: async () => snapshot });
    await h2.clock.advance(58 * 60000);
    const degraded = await h2.service.viewState();
    assert.equal(degraded.internalEvents.accepted, 2);
    assert.equal(degraded.dynamic.lastSchedule.breakdown.stateOffsetMinutes, 0);
    assert.equal(degraded.dynamic.lastSchedule.reasons.state, 'c-source-unavailable');
    await h2.service.dispose();
  });
});

test('4.5 service: switching from a live fixed authorization to dynamic leaves only one active task and a pause blocks the timer', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    assert.equal((await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH })).ok, true);
    assert.equal(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).version, 1);
    const fixed = await h.service.viewState();
    await previewSaveAuthorize(h);
    const view = await h.service.viewState();
    assert.equal(view.mode, 'dynamic');
    assert.equal(view.phase, 'active');
    assert.equal(h.clock.pending().length, 1);
    const raw = JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8'));
    assert.equal(raw.version, 2, 'dynamic mode uses a downgrade barrier that old 4.4.1 refuses to load');
    assert.equal(raw.version === 1, false, 'old a3-isolation version check would reject this ledger fail-closed');
    assert.equal(Object.values(raw.activations).filter((a) => ['active', 'paused'].includes(a.status)).length, 1);
    assert.equal(raw.activations[fixed.authorization.activationId].status, 'revoked', 'fixed authority is revoked in the handoff');
    const paused = await h.service.pause({ confirmation: DASH });
    assert.equal(paused.ok, true);
    assert.equal(h.clock.pending().length, 0);
    const cancelled = await h.service.cancel({ confirmation: DASH });
    assert.equal(cancelled.ok, true);
    assert.equal(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).version, 1, 'cancel clears the barrier for a safe downgrade');
    assert.equal((await h.service.viewState()).phase, 'off');
    assert.equal(h.clock.pending().length, 0);
    await h.service.dispose();
  });
});

test('4.5 service: undo restores an earlier saved plan but never revives a cancelled authorization', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const first = await h.service.previewDynamic(plan());
    const s1 = await h.service.saveDynamicPlan({ previewId: first.previewId, confirmationToken: first.confirmationToken, confirmation: DASH });
    const second = await h.service.previewDynamic(plan({ baseMinutes: 50, minMinutes: 30, maxMinutes: 80 }));
    const s2 = await h.service.saveDynamicPlan({ previewId: second.previewId, confirmationToken: second.confirmationToken, confirmation: DASH });
    assert.equal(s2.previousPlan.baseMinutes, 60);
    const undo = await h.service.undoDynamicPlan({ confirmation: DASH });
    assert.equal(undo.ok, true);
    assert.equal(undo.plan.baseMinutes, 60);
    assert.equal((await h.service.viewState()).phase, 'off');
    assert.equal(h.clock.pending().length, 0);
    await h.service.dispose();
  });
});

test('4.5 one-shot: active dynamic auth is required; accept needs confirmation; the next new period adds +15 once and the following period does not', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const noAuth = await h.service.previewDynamicOneShot({ deltaMinutes: 15, expiresInMinutes: 60 });
    assert.equal(noAuth.code, 'dynamic-plan-required');
    const { save, auth } = await previewSaveAuthorize(h);
    const proposal = await h.service.previewDynamicOneShot({ deltaMinutes: 15, expiresInMinutes: 180 });
    assert.equal(proposal.ok, true, JSON.stringify(proposal));
    assert.equal(proposal.writes, false);
    assert.equal(proposal.grantsAuthorization, false);
    assert.equal((await h.service.acceptDynamicOneShot({ proposalId: proposal.proposalId, confirmationToken: proposal.confirmationToken })).code, 'confirmation-required');
    assert.equal((await h.service.acceptDynamicOneShot({ proposalId: proposal.proposalId, confirmationToken: 'wrong', confirmation: DASH })).code, 'proposal-token-mismatch');
    const accepted = await h.service.acceptDynamicOneShot({ proposalId: proposal.proposalId, confirmationToken: proposal.confirmationToken, confirmation: DASH });
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    assert.equal(accepted.planUnchanged, true);
    const pendingView = await h.service.viewState();
    assert.equal(pendingView.dynamic.revision, save.revision, 'accepting the one-shot does not rewrite the saved plan');
    assert.equal(pendingView.dynamic.oneShot.deltaMinutes, 15);
    assert.equal(pendingView.nextDueAtUtcMs, auth.nextDueAtUtcMs, 'the already-queued due is not rewritten');
    assert.equal(h.clock.pending().length, 1);
    // It applies once when the next period is newly computed after the queued trigger.
    await h.clock.advance(65 * 60000);
    let view = await h.service.viewState();
    assert.equal(view.internalEvents.accepted, 1);
    assert.equal(view.nextDueAtUtcMs, START + 65 * 60000 + 80 * 60000);
    assert.equal(view.dynamic.lastSchedule.breakdown.oneShotOffsetMinutes, 15);
    assert.equal(view.dynamic.lastSchedule.reasons.oneShot, 'applied-once');
    assert.equal(view.dynamic.oneShot, null);
    assert.equal(view.dynamic.lastOneShot.outcome, 'used');
    // The following computed period no longer carries the one-shot offset.
    await h.clock.advance(80 * 60000);
    view = await h.service.viewState();
    assert.equal(view.internalEvents.accepted, 2);
    assert.equal(view.nextDueAtUtcMs, START + 65 * 60000 + 80 * 60000 + 65 * 60000);
    assert.equal(view.dynamic.lastSchedule.breakdown.oneShotOffsetMinutes, 0);
    assert.equal(view.dynamic.lastSchedule.reasons.oneShot, 'none');
    await h.service.dispose();
  });
});

test('4.5 one-shot: an unused adjustment expires instead of applying; rejecting discards the proposal without state or plan changes', async () => {
  await withDir(async (dir) => {
    const rejected = await setup(dir);
    await previewSaveAuthorize(rejected);
    const proposal = await rejected.service.previewDynamicOneShot({ deltaMinutes: 15, expiresInMinutes: 60 });
    const rej = await rejected.service.rejectDynamicOneShot({ proposalId: proposal.proposalId });
    assert.equal(rej.ok, true);
    assert.equal(rej.rejected, true);
    assert.equal((await rejected.service.acceptDynamicOneShot({ proposalId: proposal.proposalId, confirmationToken: proposal.confirmationToken, confirmation: DASH })).code, 'proposal-not-found');
    assert.equal((await rejected.service.viewState()).dynamic.oneShot, null);
    await rejected.service.dispose();
  });
  await withDir(async (dir) => {
    const h = await setup(dir);
    const { save } = await previewSaveAuthorize(h);
    const proposal = await h.service.previewDynamicOneShot({ deltaMinutes: 15, expiresInMinutes: 1 });
    const accepted = await h.service.acceptDynamicOneShot({ proposalId: proposal.proposalId, confirmationToken: proposal.confirmationToken, confirmation: DASH });
    assert.equal(accepted.ok, true);
    await h.clock.advance(65 * 60000);
    const view = await h.service.viewState();
    assert.equal(view.internalEvents.accepted, 1);
    assert.equal(view.dynamic.revision, save.revision);
    assert.equal(view.dynamic.lastSchedule.breakdown.oneShotOffsetMinutes, 0);
    assert.equal(view.dynamic.lastOneShot.outcome, 'expired');
    assert.equal(view.dynamic.oneShot, null);
    assert.equal(view.nextDueAtUtcMs, START + 130 * 60000, 'the expired one-shot adds nothing');
    await h.service.dispose();
  });
});

test('4.5 one-shot: when enqueue succeeds but the full schedule-state write fails, the reserved one-shot stays consumed across restart and is never redeemed twice', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const { save, auth } = await previewSaveAuthorize(h);
    const proposal = await h.service.previewDynamicOneShot({ deltaMinutes: 15, expiresInMinutes: 180 });
    const accepted = await h.service.acceptDynamicOneShot({
      proposalId: proposal.proposalId, confirmationToken: proposal.confirmationToken, confirmation: DASH,
    });
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    const originalRenameSync = fs.renameSync;
    let dynamicRenames = 0;
    fs.renameSync = function injectedRenameSync(from, to) {
      if (path.resolve(String(to)) === path.resolve(h.dynamicStatePath)) {
        dynamicRenames += 1;
        if (dynamicRenames === 2) {
          const error = new Error('injected schedule-state write failure');
          error.code = 'EIO';
          throw error;
        }
      }
      return originalRenameSync.apply(this, arguments);
    };
    try {
      await h.clock.advance(65 * 60000); // the first new period uses +15; the next state write fails after enqueue
      // advance() resolves after timer callbacks are invoked, but the service
      // continues asynchronous ledger/state writes after that callback. Keep
      // the injected failure in place until both renames have happened instead
      // of restoring the real rename during a loaded CI run.
      for (let wait = 0; wait < 100 && dynamicRenames < 2; wait += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      fs.renameSync = originalRenameSync;
    }
    assert.equal(dynamicRenames, 2, 'one reservation write, then the post-enqueue schedule write fails');
    const failedView = await h.service.viewState();
    assert.equal(failedView.internalEvents.accepted, 1);
    assert.equal(failedView.phase, 'active', 'the already-enqueued due stays armed after the reserved one-shot write');
    const durableAfterFailure = JSON.parse(await fsp.readFile(h.dynamicStatePath, 'utf8'));
    assert.equal(durableAfterFailure.oneShot, null, 'the reservation is already durable');
    assert.equal(durableAfterFailure.lastOneShot.outcome, 'used');
    assert.equal(durableAfterFailure.revision, save.revision, 'failure must not rewrite the saved plan');
    const ledgerAfterFailure = JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8'));
    const queued = Object.values(ledgerAfterFailure.callbacks).filter((callback) => callback.status === 'queued');
    assert.equal(queued.length, 1, 'the already-enqueued callback remains queued for recovery');
    const nextDue = queued[0].dueAtUtcMs;
    assert.equal(nextDue, auth.nextDueAtUtcMs + 80 * 60000, 'the queued callback includes the +15 offset on the next period');
    assert.equal((await h.service.viewState()).nextDueAtUtcMs, nextDue, 'the recovered timer remains armed for the queued due');
    await h.service.dispose();

    // Simulate a real process restart: reload both the ledger and the reserved dynamic state.
    const h2 = await setup(dir, { clock: h.clock });
    assert.equal((await h2.service.viewState()).phase, 'active');
    assert.equal(h.clock.pending()[0], nextDue, 'restart reuses the existing queued due and does not recompute/redraw');
    await h.clock.advance(80 * 60000); // the recovered callback fires once
    const afterRecoveredDue = await h2.service.viewState();
    assert.equal(afterRecoveredDue.internalEvents.accepted, 2);
    assert.equal(afterRecoveredDue.nextDueAtUtcMs, nextDue + 65 * 60000, 'the following period is normal and never adds +15 again');
    assert.equal(afterRecoveredDue.dynamic.lastSchedule.breakdown.oneShotOffsetMinutes, 0);
    assert.equal(afterRecoveredDue.dynamic.lastSchedule.reasons.oneShot, 'none');
    assert.equal(afterRecoveredDue.dynamic.oneShot, null);
    assert.equal(afterRecoveredDue.dynamic.lastOneShot.outcome, 'used');
    await h2.service.dispose();
  });
});

test('4.5 one-shot: re-previewing modifies the proposal and invalidates the old token; extra persuasive text is refused; closing an accepted unused adjustment clears it without changing the plan', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const { save, auth } = await previewSaveAuthorize(h);
    const first = await h.service.previewDynamicOneShot({ deltaMinutes: 10, expiresInMinutes: 60 });
    assert.equal(first.ok, true, JSON.stringify(first));
    const withPressure = await h.service.previewDynamicOneShot({
      deltaMinutes: 10, expiresInMinutes: 60, message: 'You must accept this now or I will be sad.',
    });
    assert.equal(withPressure.ok, false);
    assert.equal(withPressure.code, 'invalid-one-shot-input', 'a proposal carries numeric fields only, never persuasive prose');

    const modified = await h.service.previewDynamicOneShot({ deltaMinutes: 25, expiresInMinutes: 180 });
    assert.equal(modified.ok, true, JSON.stringify(modified));
    assert.equal(modified.proposed.deltaMinutes, 25);
    const oldToken = await h.service.acceptDynamicOneShot({
      proposalId: first.proposalId, confirmationToken: first.confirmationToken, confirmation: DASH,
    });
    assert.equal(oldToken.code, 'proposal-not-found', 're-preview replaces the prior proposal');
    const accepted = await h.service.acceptDynamicOneShot({
      proposalId: modified.proposalId, confirmationToken: modified.confirmationToken, confirmation: DASH,
    });
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    let view = await h.service.viewState();
    assert.equal(view.dynamic.oneShot.deltaMinutes, 25);
    assert.equal(view.dynamic.revision, save.revision);
    assert.equal((await h.service.closeDynamicOneShot({})).code, 'confirmation-required');
    assert.notEqual((await h.service.viewState()).dynamic.oneShot, null, 'an unconfirmed close changes nothing');
    const closed = await h.service.closeDynamicOneShot({ confirmation: DASH });
    assert.equal(closed.ok, true, JSON.stringify(closed));
    assert.equal(closed.outcome, 'closed');
    assert.equal(closed.planUnchanged, true);
    view = await h.service.viewState();
    assert.equal(view.dynamic.oneShot, null);
    assert.equal(view.dynamic.lastOneShot.outcome, 'closed');
    assert.equal(view.dynamic.revision, save.revision);
    assert.deepEqual(view.dynamic.plan, save.plan);
    await h.clock.advance(65 * 60000);
    view = await h.service.viewState();
    assert.equal(view.internalEvents.accepted, 1);
    assert.equal(view.dynamic.lastSchedule.breakdown.oneShotOffsetMinutes, 0);
    assert.equal(view.dynamic.lastSchedule.reasons.oneShot, 'none');
    assert.equal(view.nextDueAtUtcMs, auth.nextDueAtUtcMs + 65 * 60000, 'a closed one-shot is not applied on the next period');
    await h.service.dispose();
  });
});
