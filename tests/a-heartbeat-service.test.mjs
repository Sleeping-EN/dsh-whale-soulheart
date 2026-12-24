import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';

const DASH = { kind: 'dashboard', confirm: true };
const START = Date.parse('2026-12-24T01:00:00.000Z'); // 09:00 Asia/Shanghai, awake

function config(updatedAt = '2026-12-24T00:00:00.000Z') {
  return {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt,
  };
}

function makeClock(start = START) {
  let current = start;
  let sequence = 0;
  const timers = new Set();
  const state = { throwOnDispose: false, failNextArm: false };
  async function settle() {
    for (let index = 0; index < 8; index += 1) await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return {
    state,
    now: () => current,
    timeout(callback, delay) {
      if (state.failNextArm) {
        state.failNextArm = false;
        throw new Error('injected timer arm failure');
      }
      const item = { id: ++sequence, at: current + delay, callback, active: true };
      timers.add(item);
      return () => {
        if (state.throwOnDispose) { state.throwOnDispose = false; throw new Error('injected timer cleanup failure'); }
        item.active = false;
        timers.delete(item);
      };
    },
    async advance(ms) {
      current += ms;
      for (let guard = 0; guard < 30; guard += 1) {
        const due = [...timers].filter((item) => item.active && item.at <= current).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.active = false; timers.delete(due);
        due.callback();
        await settle();
      }
      await settle();
    },
    pending: () => [...timers].filter((item) => item.active).sort((a, b) => a.at - b.at).map((item) => item.at),
    clear() { for (const item of timers) item.active = false; timers.clear(); },
  };
}

async function withDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-a-heartbeat-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function setup(dir, { clock = makeClock(), sessionSet = new Set(['session-a']), configValue = config(), files } = {}) {
  await fsp.mkdir(dir, { recursive: true });
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a-heartbeat-ledger.json');
  const hostContextPath = path.join(dir, 'a-heartbeat-host-context.json');
  if (!files) await fsp.writeFile(configPath, `${JSON.stringify(configValue, null, 2)}\n`, 'utf8');
  const options = {
    configPath, ledgerPath, hostContextPath, now: clock.now, timerTimeout: clock.timeout,
    isSessionValid: async (id) => {
      if (sessionSet.throwError === true) throw new Error('injected session lookup failure');
      return sessionSet.has(id)
        ? { valid: true, via: 'live' }
        : { valid: false, code: 'session-missing' };
    },
    listSessions: async () => [...sessionSet].map((id) => ({ id, live: true, persisted: false })),
  };
  const make = () => createAHeartbeatService(options);
  const service = make();
  await service.start();
  return { dir, configPath, ledgerPath, hostContextPath, clock, sessionSet, service, make };
}

test('A-P01/P02 runtime defaults off, rejects unconfirmed/invalid authorization, and a valid confirmation persists active until its timer fires', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    let view = await h.service.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.reason, 'not-authorized');
    assert.equal(view.authorization, null);
    assert.equal(view.timer.armed, false);
    assert.equal(view.capabilities.canAuthorize, true);
    assert.deepEqual(view.sessions, [{ id: 'session-a', live: true, persisted: false }]);

    assert.equal((await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60 })).code, 'confirmation-required');
    assert.equal((await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: { kind: 'host-approval', outcome: 'nope' } })).code, 'confirmation-required');
    assert.equal((await h.service.authorize({ sessionId: 'unknown', intervalMinutes: 60, confirmation: DASH })).code, 'session-missing');
    assert.equal((await h.service.viewState()).phase, 'off', 'rejected grants leave it closed');

    const accepted = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(accepted.ok, true);
    const anchor = accepted.activation.anchorUtcMs;
    const due = anchor + 60 * 60_000;
    assert.equal(accepted.nextDueAtUtcMs, due);
    assert.equal(accepted.authorizationVersion, 1);
    assert.equal(accepted.configRevision, (await h.service.viewState()).config.revision);
    view = await h.service.viewState();
    assert.equal(view.phase, 'active');
    assert.equal(view.reason, 'authorized');
    assert.equal(view.timer.armed, true);
    assert.equal(view.nextDueAtUtcMs, due);
    assert.equal(view.authorization.sessionId, 'session-a');
    assert.deepEqual(h.clock.pending(), [due]);

    const duplicate = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(duplicate.ok, true);
    assert.equal(duplicate.alreadyActive, true);
    assert.deepEqual(h.clock.pending(), [due], 'repeat authorization leaves one timer for the same due');

    await h.clock.advance(due - h.clock.now() + 4);
    view = await h.service.viewState();
    assert.equal(view.phase, 'active');
    assert.equal(view.lastResult.outcome, 'internal-event-accepted');
    assert.equal(view.lastResult.reason, 'allowed');
    assert.equal(view.lastResult.periodId.startsWith('a3-period-'), true);
    assert.equal(view.lastResult.dueAtUtcMs, due);
    assert.equal(view.nextDueAtUtcMs, due + 60 * 60_000);
    assert.equal(view.internalEvents.accepted, 1);
    assert.equal((await h.service.viewState()).recentResults.length, 1, 'one period produces one accepted event');
  });
});

test('A-P03 pause, resume, cancel, repeat cancel and revoke-then-reauthorize are idempotent and old callbacks never produce an allowed event', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const granted = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    const originalDue = granted.nextDueAtUtcMs;
    assert.equal((await h.service.pause({ confirmation: DASH })).ok, true);
    let view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.timer.armed, false);
    assert.equal(view.nextDueAtUtcMs, null);
    await h.clock.advance(120 * 60_000);
    assert.equal((await h.service.viewState()).internalEvents.accepted, 0, 'paused heartbeat does not emit');
    assert.equal((await h.service.pause({ confirmation: DASH })).alreadyPaused, true);

    const resumed = await h.service.resume({ confirmation: DASH });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.authorizationVersion, 2);
    assert.ok(resumed.nextDueAtUtcMs > h.clock.now());
    view = await h.service.viewState();
    assert.equal(view.phase, 'active');
    assert.equal(view.capabilities.canResume, false);
    await h.clock.advance(resumed.nextDueAtUtcMs - h.clock.now());
    view = await h.service.viewState();
    assert.equal(view.lastResult.outcome, 'internal-event-accepted');
    assert.equal(view.lastResult.dueAtUtcMs, resumed.nextDueAtUtcMs);
    const acceptedAfterResume = view.internalEvents.accepted;
    assert.ok(acceptedAfterResume >= 1);
    assert.ok(view.recentResults.some((item) => item.dueAtUtcMs === originalDue
      && item.outcome === 'missed' && item.reason === 'overdue'), 'old authorization callback was blocked');

    const cancelled = await h.service.cancel({ confirmation: DASH });
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.status, 'revoked');
    view = await h.service.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.reason, 'authorization-revoked');
    assert.equal(view.timer.armed, false);
    assert.equal((await h.service.cancel({ confirmation: DASH })).alreadyCancelled, true);
    await h.clock.advance(120 * 60_000);
    assert.equal((await h.service.viewState()).internalEvents.accepted, acceptedAfterResume, 'revoked heartbeat emits nothing');

    const newGrant = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 30, confirmation: DASH });
    assert.equal(newGrant.ok, true);
    assert.notEqual(newGrant.activation.activationId, granted.activation.activationId);
    assert.equal(newGrant.authorizationVersion, 1);
    assert.equal((await h.service.viewState()).phase, 'active');
    assert.ok(originalDue > 0);
  });
});

test('configuration change pauses an active heartbeat, blocks resume, and a fresh confirmed authorization replaces it', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const first = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    h.clock.advance(5 * 60_000);
    await fsp.writeFile(h.configPath, `${JSON.stringify(config('2026-12-24T02:00:00.000Z'), null, 2)}\n`, 'utf8');
    let view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'configuration-changed');
    assert.equal(view.timer.armed, false);
    assert.equal((await h.service.resume({ confirmation: DASH })).code, 'configuration-changed');
    await h.clock.advance(120 * 60_000);
    assert.equal((await h.service.viewState()).internalEvents.accepted, 0);

    const second = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 30, confirmation: DASH });
    assert.equal(second.ok, true);
    assert.notEqual(second.activation.activationId, first.activation.activationId);
    assert.equal(second.activation.authorizationVersion, 1);
    view = await h.service.viewState();
    assert.equal(view.phase, 'active');
    assert.equal(view.authorization.configRevision, view.config.revision);
  });
});

test('session loss pauses the active heartbeat and blocks resume; restoring the host session allows resume', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    h.sessionSet.delete('session-a');
    let view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'session-missing');
    assert.equal(view.timer.armed, false);
    assert.equal((await h.service.resume({ confirmation: DASH })).code, 'session-missing');
    h.sessionSet.add('session-a');
    view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.capabilities.canResume, true);
    assert.equal((await h.service.resume({ confirmation: DASH })).ok, true);
    assert.equal((await h.service.viewState()).phase, 'active');
  });
});

test('A-PROD-01 session validity is checked before a normal due is accepted and before restart reconciliation', async () => {
  await withDir(async (dir) => {
    const normal = await setup(path.join(dir, 'normal'));
    const normalGrant = await normal.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    await normal.clock.advance(normalGrant.nextDueAtUtcMs - normal.clock.now());
    assert.equal((await normal.service.viewState()).internalEvents.accepted, 1, 'valid session control accepts once');

    // No viewState between losing the session and the due: the callback itself must check.
    const direct = await setup(path.join(dir, 'direct'));
    const directGrant = await direct.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    direct.sessionSet.delete('session-a');
    await direct.clock.advance(directGrant.nextDueAtUtcMs - direct.clock.now());
    let view = await direct.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'session-missing');
    assert.equal(view.internalEvents.accepted, 0);
    assert.equal(view.lastResult.outcome, 'blocked');
    assert.equal(view.lastResult.reason, 'session-missing');
    assert.equal(view.timer.armed, false);
    assert.deepEqual(direct.clock.pending(), []);

    // The old path: an explicit status view pauses first; still no acceptance.
    const early = await setup(path.join(dir, 'early'));
    const earlyGrant = await early.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    early.sessionSet.delete('session-a');
    view = await early.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'session-missing');
    await early.clock.advance(earlyGrant.nextDueAtUtcMs - early.clock.now());
    assert.equal((await early.service.viewState()).internalEvents.accepted, 0);

    // Exact due on startup: reconciliation itself must check, before an allowed claim.
    const restart = await setup(path.join(dir, 'restart'));
    const restartGrant = await restart.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    restart.sessionSet.delete('session-a');
    restart.service.dispose();
    restart.clock.clear();
    await restart.clock.advance(restartGrant.nextDueAtUtcMs - restart.clock.now());
    const restarted = restart.make();
    await restarted.start();
    view = await restarted.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'session-missing');
    assert.equal(view.internalEvents.accepted, 0);
    assert.equal(view.lastResult.outcome, 'blocked');
    assert.equal(view.lastResult.reason, 'session-missing');
    assert.equal(view.timer.armed, false);
    restarted.dispose();

    // A lookup exception is an unverified session, not an implicit approval.
    const unavailable = await setup(path.join(dir, 'unavailable'));
    const unavailableGrant = await unavailable.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    unavailable.sessionSet.throwError = true;
    await unavailable.clock.advance(unavailableGrant.nextDueAtUtcMs - unavailable.clock.now());
    view = await unavailable.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'session-check-failed');
    assert.equal(view.internalEvents.accepted, 0);
    assert.equal(view.lastResult.outcome, 'blocked');
    assert.equal(view.lastResult.reason, 'session-check-failed');
    unavailable.sessionSet.throwError = false;
  });
});

test('A-P05/A4-02 restart reconciliation misses a due callback that is 4ms late and never backfills it; the next period runs exactly once', async () => {
  await withDir(async (dir) => {
    const clock = makeClock();
    const h = await setup(dir, { clock });
    const grant = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    const oldDue = grant.nextDueAtUtcMs;
    h.service.dispose();
    clock.clear();
    await clock.advance(oldDue - clock.now() + 4);
    const restarted = createAHeartbeatService({
      configPath: h.configPath, ledgerPath: h.ledgerPath, hostContextPath: h.hostContextPath,
      now: clock.now, timerTimeout: clock.timeout,
      isSessionValid: async (id) => ({ valid: id === 'session-a', code: id === 'session-a' ? undefined : 'session-missing' }),
      listSessions: async () => [{ id: 'session-a', live: true, persisted: false }],
    });
    await restarted.start();
    let view = await restarted.viewState();
    assert.equal(view.lastResult.outcome, 'missed');
    assert.equal(view.lastResult.reason, 'overdue');
    assert.equal(view.lastResult.dueAtUtcMs, oldDue);
    assert.equal(view.internalEvents.accepted, 0, 'old due is not backfilled');
    assert.equal(view.phase, 'active');
    assert.ok(view.nextDueAtUtcMs > clock.now());
    assert.equal(view.nextDueAtUtcMs, oldDue + 60 * 60_000);
    const next = view.nextDueAtUtcMs;
    await clock.advance(next - clock.now() + 2);
    view = await restarted.viewState();
    assert.equal(view.internalEvents.accepted, 1);
    assert.equal(view.lastResult.outcome, 'internal-event-accepted');
    assert.equal(view.lastResult.dueAtUtcMs, next);
    assert.equal(view.nextDueAtUtcMs, next + 60 * 60_000);
    restarted.dispose();
  });
});

test('a quiet-window due is blocked without a sink and the next awake candidate is armed again', async () => {
  await withDir(async (dir) => {
    const start = Date.parse('2026-12-24T14:30:00.000Z'); // 22:30 Asia/Shanghai
    const clock = makeClock(start);
    const h = await setup(dir, { clock });
    const grant = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    await clock.advance(grant.nextDueAtUtcMs - clock.now());
    let view = await h.service.viewState();
    assert.equal(view.lastResult.outcome, 'blocked');
    assert.equal(view.lastResult.reason, 'quiet-window');
    assert.equal(view.internalEvents.accepted, 0);
    assert.ok(view.nextDueAtUtcMs > clock.now());
  });
});

test('a config revision change detected at the due callback is rejected as config-changed before any sink, then the service pauses', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const granted = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    await fsp.writeFile(h.configPath, `${JSON.stringify(config('2026-12-24T02:30:00.000Z'), null, 2)}\n`, 'utf8');
    await h.clock.advance(granted.nextDueAtUtcMs - h.clock.now());
    const view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.equal(view.reason, 'configuration-changed');
    assert.equal(view.lastResult.outcome, 'blocked');
    assert.equal(view.lastResult.reason, 'config-changed');
    assert.equal(view.internalEvents.accepted, 0);
    assert.equal(view.timer.armed, false);
  });
});

test('pause then resume before the due keeps the old callback invalid as stale while the new authorization version receives the single allowed event', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    const granted = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal((await h.service.pause({ confirmation: DASH })).ok, true);
    const resumed = await h.service.resume({ confirmation: DASH });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.authorizationVersion, 2);
    assert.equal(resumed.nextDueAtUtcMs, granted.nextDueAtUtcMs);
    await h.clock.advance(granted.nextDueAtUtcMs - h.clock.now());
    const view = await h.service.viewState();
    assert.equal(view.internalEvents.accepted, 1);
    assert.ok(view.recentResults.some((item) => item.outcome === 'blocked' && item.reason === 'stale-callback'));
    assert.ok(view.recentResults.some((item) => item.outcome === 'internal-event-accepted'
      && item.dueAtUtcMs === granted.nextDueAtUtcMs));
    assert.equal(view.lastResult.outcome, 'internal-event-accepted');
  });
});

test('timer arm and cleanup failures are explicit; revoked state is never reported as clean', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir);
    h.clock.state.failNextArm = true;
    const failed = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'timer-arm-failed');
    let view = await h.service.viewState();
    assert.equal(view.phase, 'paused');
    assert.match(view.timer.error, /timer-arm-failed/);

    const h2 = await setup(path.join(dir, 'second'));
    const grant2 = await h2.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    h2.clock.state.throwOnDispose = true;
    const badCancel = await h2.service.cancel({ confirmation: DASH });
    assert.equal(badCancel.ok, false);
    assert.equal(badCancel.code, 'timer-cleanup-failed');
    assert.equal(badCancel.authorizationRevoked, true);
    view = await h2.service.viewState();
    assert.match(view.timer.cleanupError, /timer-dispose-failed/);
    assert.equal(view.phase, 'off');
    await h2.clock.advance(grant2.nextDueAtUtcMs - h2.clock.now());
    view = await h2.service.viewState();
    assert.equal(view.internalEvents.accepted, 0);
    assert.ok(view.recentResults.some((item) => item.outcome === 'blocked' && item.reason === 'authorization-revoked'));
    h2.clock.clear();

    const h3 = await setup(path.join(dir, 'third'));
    const grant3 = await h3.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    h3.clock.state.throwOnDispose = true;
    const badPause = await h3.service.pause({ confirmation: DASH });
    assert.equal(badPause.ok, false);
    assert.equal(badPause.code, 'timer-cleanup-failed');
    assert.equal(badPause.authorizationPaused, true);
    await h3.clock.advance(grant3.nextDueAtUtcMs - h3.clock.now());
    view = await h3.service.viewState();
    assert.equal(view.internalEvents.accepted, 0);
    assert.ok(view.recentResults.some((item) => item.outcome === 'blocked' && item.reason === 'authorization-paused'));
    h3.clock.clear();
  });
});

test('a corrupt heartbeat ledger fails closed and an old ledger backup cannot revive a revoked authorization', async () => {
  await withDir(async (dir) => {
    await fsp.writeFile(path.join(dir, 'a-routine.json'), `${JSON.stringify(config(), null, 2)}\n`, 'utf8');
    await fsp.writeFile(path.join(dir, 'a-heartbeat-ledger.json'), '{broken', 'utf8');
    const bad = createAHeartbeatService({
      configPath: path.join(dir, 'a-routine.json'), ledgerPath: path.join(dir, 'a-heartbeat-ledger.json'),
      hostContextPath: path.join(dir, 'a-heartbeat-host-context.json'), now: () => START, timerTimeout: () => () => {},
      isSessionValid: async () => true, listSessions: async () => [],
    });
    await bad.start();
    let view = await bad.viewState();
    assert.equal(view.phase, 'needs-attention');
    assert.equal(view.reason, 'ledger-invalid');
    assert.equal(view.timer.armed, false);

    const h = await setup(path.join(dir, 'backup'));
    await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    const oldLedger = await fsp.readFile(h.ledgerPath, 'utf8');
    assert.equal((await h.service.cancel({ confirmation: DASH })).ok, true);
    await fsp.writeFile(h.ledgerPath, oldLedger, 'utf8');
    const restored = h.make();
    await restored.start();
    view = await restored.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.reason, 'authorization-revoked');
    assert.equal(view.timer.armed, false);
    restored.dispose();
  });
});

test('A-PROD-02 a missing ledger with a bound Host authorization is visible, cancel persists revocation for that binding, and restoring the old ledger stays off', async () => {
  await withDir(async (dir) => {
    const h = await setup(path.join(dir, 'main'));
    const grant = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    const oldLedger = await fsp.readFile(h.ledgerPath, 'utf8');

    // A second config/ledger on the same Host context must not be revoked by
    // the missing-ledger cancellation of the first binding.
    const otherDir = path.join(dir, 'other');
    await fsp.mkdir(otherDir, { recursive: true });
    const otherConfigPath = path.join(otherDir, 'a-routine.json');
    const otherLedgerPath = path.join(otherDir, 'a-heartbeat-ledger.json');
    await fsp.writeFile(otherConfigPath, `${JSON.stringify(config(), null, 2)}\n`, 'utf8');
    const otherClock = makeClock();
    const other = createAHeartbeatService({
      configPath: otherConfigPath, ledgerPath: otherLedgerPath, hostContextPath: h.hostContextPath,
      now: otherClock.now, timerTimeout: otherClock.timeout,
      isSessionValid: async () => ({ valid: true, via: 'live' }), listSessions: async () => [],
    });
    await other.start();
    const otherGrant = await other.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(otherGrant.ok, true);

    h.service.dispose();
    h.clock.clear();
    await fsp.rm(h.ledgerPath);
    const missing = h.make();
    await missing.start();
    let view = await missing.viewState();
    assert.equal(view.phase, 'needs-attention');
    assert.equal(view.reason, 'host-authorization-without-ledger');
    assert.equal(view.hostAuthorizationsWithoutLedger, 1);
    assert.equal(view.capabilities.canAuthorize, false);
    assert.equal(view.capabilities.canCancel, true);
    assert.equal(view.timer.armed, false);
    const premature = await missing.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
    assert.equal(premature.ok, false);
    assert.equal(premature.code, 'host-authorization-without-ledger');

    const cancelled = await missing.cancel({ confirmation: DASH });
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.status, 'revoked');
    assert.equal(cancelled.recoveredHostAuthorizationWithoutLedger, true);
    assert.deepEqual(cancelled.revokedHostAuthorizations, [grant.activation.activationId]);
    const hostState = JSON.parse(await fsp.readFile(h.hostContextPath, 'utf8'));
    assert.equal(hostState.activations[grant.activation.activationId].status, 'revoked');
    assert.ok(hostState.revoked[grant.activation.activationId]);

    view = await missing.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.timer.armed, false);
    assert.equal((await missing.cancel({ confirmation: DASH })).alreadyOff, true, 'repeat cancel after recovering the orphan is a no-op');
    assert.equal((await other.viewState()).phase, 'active', 'another config/ledger authorization is untouched');
    assert.equal((await other.viewState()).authorization.activationId, otherGrant.activation.activationId);
    other.dispose();

    missing.dispose();
    await fsp.writeFile(h.ledgerPath, oldLedger, 'utf8');
    const restored = h.make();
    await restored.start();
    view = await restored.viewState();
    assert.equal(view.phase, 'off');
    assert.equal(view.reason, 'authorization-revoked');
    assert.equal(view.timer.armed, false);
    await h.clock.advance(grant.nextDueAtUtcMs - h.clock.now());
    view = await restored.viewState();
    assert.equal(view.internalEvents.accepted, 0, 'restored old ledger never accepted an event');
    assert.equal(view.timer.armed, false);
    restored.dispose();

    const fresh = await setup(path.join(dir, 'fresh'));
    const freshCancel = await fresh.service.cancel({ confirmation: DASH });
    assert.equal(freshCancel.ok, true);
    assert.equal(freshCancel.alreadyOff, true);
    assert.equal(freshCancel.recoveredHostAuthorizationWithoutLedger, undefined);
  });
});
