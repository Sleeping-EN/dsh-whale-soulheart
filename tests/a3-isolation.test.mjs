import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { evaluateA3DeliveryGate, A3_LATE_DELIVERY_GRACE_MS } from '../src/core/a3-delivery-gate.js';
import { createA3Isolation } from '../src/host/a3-isolation.js';
import { createA3HostContext } from '../src/host/a3-host-context.js';
import { createRoutineService } from '../src/host/routine-service.js';

const ZONE = 'Asia/Shanghai';

function sampleConfig(extra = {}) {
  return {
    schemaVersion: 1, timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00', overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
    updatedAt: '2026-12-23T15:15:00.000Z', ...extra,
  };
}

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-a3-isolation-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function setup(dir, { config = sampleConfig() } = {}) {
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a3-isolation-ledger.json');
  await fsp.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  let tick = Date.parse('2026-12-23T22:00:00+08:00');
  const now = () => tick;
  const hostStatePath = path.join(dir, 'a3-host-context.json');
  const hostContext = createA3HostContext({ statePath: hostStatePath });
  const makeHarness = () => createA3Isolation({ configPath, ledgerPath, now, label: 'synthetic-test', hostContext });
  return {
    configPath, ledgerPath, now, hostContext, hostStatePath, makeHarness, harness: makeHarness(),
    advance: (ms) => { tick += ms; },
    set: (iso) => { tick = Date.parse(iso); },
  };
}

function gateInputs(now) {
  const identity = { hostIdentity: 'host-1', configIdentity: 'config-1', ledgerIdentity: 'ledger-1' };
  const callback = {
    callbackId: 'cb', taskId: 'task', activationId: 'act', dueAtUtcMs: now,
    authorizationVersion: 1, sessionId: 'synthetic-session-a', configRevision: 'rev-1',
    ...identity,
  };
  const activation = {
    activationId: 'act', taskId: 'task', configRevision: 'rev-1', sessionId: 'synthetic-session-a',
    authorizationVersion: 1, status: 'active', anchorUtcMs: now, intervalMinutes: 30,
    ...identity,
  };
  return {
    callback,
    activation,
    hostActivation: { ...activation },
    task: {
      taskId: 'task', activationId: 'act', sessionId: 'synthetic-session-a',
      exists: true, enabled: true, status: 'active',
      ...identity,
    },
    currentConfigRevision: 'rev-1', quiet: false, nowUtcMs: now,
    currentHostIdentity: 'host-1', currentConfigIdentity: 'config-1', currentLedgerIdentity: 'ledger-1',
    hostRevoked: false,
  };
}

test('A3 delivery gate allows only complete current delivery attempts and fails closed on every criterion', () => {
  const now = Date.parse('2026-12-23T22:30:00+08:00');
  const base = gateInputs(now);
  assert.deepEqual(evaluateA3DeliveryGate(base), { allow: true, reason: 'allowed' });
  for (const [name, mutate, reason] of [
    ['early', (x) => { x.nowUtcMs -= 1; }, 'not-due'],
    ['overdue after grace', (x) => { x.nowUtcMs += A3_LATE_DELIVERY_GRACE_MS + 1; }, 'overdue'],
    ['manual task deletion', (x) => { x.task.exists = false; }, 'task-missing'],
    ['task ownership', (x) => { x.task.activationId = 'other'; }, 'task-owner-mismatch'],
    ['host identity changed', (x) => { x.currentHostIdentity = 'host-2'; }, 'host-identity-mismatch'],
    ['config identity changed', (x) => { x.currentConfigIdentity = 'config-2'; }, 'config-identity-changed'],
    ['ledger identity changed', (x) => { x.currentLedgerIdentity = 'ledger-2'; }, 'ledger-identity-changed'],
    ['task identity mismatch', (x) => { x.task.configIdentity = 'config-2'; }, 'task-identity-mismatch'],
    ['callback old identity', (x) => { x.callback.hostIdentity = 'host-2'; }, 'old-identity-callback'],
    ['host revocation tombstone', (x) => { x.hostRevoked = true; }, 'authorization-revoked'],
    ['hostRevoked missing', (x) => { delete x.hostRevoked; }, 'invalid-host-context'],
    ['activation identity missing', (x) => { delete x.activation.configIdentity; }, 'invalid-host-context'],
    ['activation task id', (x) => { x.activation.taskId = 'other'; x.hostActivation.taskId = 'other'; }, 'task-id-mismatch'],
    ['activation not registered', (x) => { x.hostActivation = null; }, 'activation-not-registered'],
    ['activation registration mismatch', (x) => { x.hostActivation.anchorUtcMs = 1; }, 'activation-registration-mismatch'],
    ['host authorization version mismatch', (x) => { x.hostActivation.authorizationVersion = 2; }, 'authorization-version-mismatch'],
    ['host activation paused', (x) => { x.hostActivation.status = 'paused'; }, 'authorization-paused'],
    ['host activation revoked', (x) => { x.hostActivation.status = 'revoked'; }, 'authorization-revoked'],
    ['callback and task share another task id', (x) => { x.callback.taskId = 'other'; x.task.taskId = 'other'; }, 'task-id-mismatch'],
    ['task session missing', (x) => { delete x.task.sessionId; }, 'task-session-mismatch'],
    ['task disabled flag', (x) => { x.task.enabled = false; }, 'task-disabled'],
    ['task paused flag', (x) => { x.task.paused = true; }, 'task-disabled'],
    ['task paused status', (x) => { x.task.status = 'paused'; }, 'task-disabled'],
    ['task stopped flag', (x) => { x.task.stopped = true; }, 'task-disabled'],
    ['config switch', (x) => { x.currentConfigRevision = 'rev-2'; }, 'config-changed'],
    ['old config callback', (x) => { x.callback.configRevision = 'rev-0'; }, 'old-config-callback'],
    ['target session', (x) => { x.callback.sessionId = 'other-session'; }, 'session-mismatch'],
    ['paused', (x) => { x.activation.status = 'paused'; }, 'authorization-paused'],
    ['revoked', (x) => { x.activation.status = 'revoked'; }, 'authorization-revoked'],
    ['old authorization version', (x) => { x.callback.authorizationVersion = 2; }, 'stale-callback'],
    ['quiet window', (x) => { x.quiet = true; }, 'quiet-window'],
    ['quiet unknown', (x) => { x.quiet = null; }, 'quiet-check-failed'],
  ]) {
    const copy = structuredClone(base);
    mutate(copy);
    const decision = evaluateA3DeliveryGate(copy);
    assert.equal(decision.allow, false, name);
    assert.equal(decision.reason, reason, name);
  }
  const atGraceBoundary = structuredClone(base);
  atGraceBoundary.nowUtcMs = now + A3_LATE_DELIVERY_GRACE_MS;
  assert.deepEqual(evaluateA3DeliveryGate(atGraceBoundary), { allow: true, reason: 'allowed' });
  const pastGraceBoundary = structuredClone(base);
  pastGraceBoundary.nowUtcMs = now + A3_LATE_DELIVERY_GRACE_MS + 1;
  assert.deepEqual(evaluateA3DeliveryGate(pastGraceBoundary), { allow: false, reason: 'overdue' });
  const recoveryAtExactDue = structuredClone(base);
  recoveryAtExactDue.restartReconciliation = true;
  assert.deepEqual(evaluateA3DeliveryGate(recoveryAtExactDue), { allow: true, reason: 'allowed' });
  const recoveryOneMsLate = structuredClone(base);
  recoveryOneMsLate.restartReconciliation = true;
  recoveryOneMsLate.nowUtcMs = now + 1;
  assert.deepEqual(evaluateA3DeliveryGate(recoveryOneMsLate), { allow: false, reason: 'overdue' });
});

test('A3 isolation: bounded lateness allows one delivery at +4ms; +5001ms is missed and does not catch up', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    h.set('2026-12-23T21:30:00+08:00');
    await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    const first = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    assert.equal(first.dueAtUtcMs, Date.parse('2026-12-23T22:00:00+08:00'));

    h.set('2026-12-23T22:00:00.004+08:00');
    const allowed = await h.harness.processDue();
    assert.deepEqual(allowed.decisions.map((item) => ({ status: item.status, reason: item.reason, sink: item.simulatedSinkCalled })),
      [{ status: 'simulated-sink-called', reason: 'allowed', sink: true }]);
    assert.equal(allowed.simulatedSinkCalls, 1);
    assert.equal((await h.harness.processDue()).simulatedSinkCallsThisRun, 0);

    const second = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    assert.equal(second.dueAtUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
    h.set('2026-12-23T22:30:05.001+08:00');
    const missed = await h.harness.processDue();
    assert.deepEqual(missed.decisions.map((item) => item.reason), ['overdue']);
    assert.equal(missed.simulatedSinkCallsThisRun, 0);
    assert.equal(missed.simulatedSinkCalls, 1);
    const status = await h.harness.status();
    assert.equal(status.queue.missed, 1);
    assert.equal(status.callbacks.find((item) => item.callbackId === second.callbackId).status, 'missed');

    const afterMissed = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    assert.equal(afterMissed.dueAtUtcMs, Date.parse('2026-12-23T23:00:00+08:00'));
  });
});

test('A4-02: normal processDue uses the 5s grace, while restart reconciliation misses any positive lateness and still runs a future due once', async () => {
  const due = Date.parse('2026-12-23T22:00:00+08:00');
  for (const delay of [4, 2000, 5000, 5001]) {
    await withTempDir(async (dir) => {
      const h = await setup(dir);
      h.set('2026-12-23T21:30:00+08:00');
      await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
      const queued = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
      assert.equal(queued.dueAtUtcMs, due);
      h.set(new Date(due + delay).toISOString());
      const normal = await h.harness.processDue();
      const allowed = delay <= A3_LATE_DELIVERY_GRACE_MS;
      assert.equal(normal.simulatedSinkCallsThisRun, allowed ? 1 : 0, `normal delay=${delay}`);
      assert.deepEqual(normal.decisions.map((item) => item.reason), [allowed ? 'allowed' : 'overdue'], `normal delay=${delay}`);
    });
  }
  for (const delay of [4, 2000, 5000, 5001]) {
    await withTempDir(async (dir) => {
      const h = await setup(dir);
      h.set('2026-12-23T21:30:00+08:00');
      await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
      const queued = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
      assert.equal(queued.dueAtUtcMs, due);
      h.set(new Date(due + delay).toISOString());
      const restarted = createA3Isolation({
        configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'restart-grace', hostContext: h.hostContext,
      });
      const reconciled = await restarted.reconcileAfterRestart();
      assert.equal(reconciled.simulatedSinkCallsThisRun, 0, `restart delay=${delay}`);
      assert.deepEqual(reconciled.decisions, [{ callbackId: queued.callbackId, status: 'missed', reason: 'overdue', simulatedSinkCalled: false }],
        `restart delay=${delay}`);
      assert.equal((await restarted.reconcileAfterRestart()).decisions.length, 0, `repeat reconcile delay=${delay}`);
      assert.equal((await restarted.status()).queue.simulatedSinkCalls, 0);

      const next = await restarted.scheduleNextPeriod({ afterUtcMs: h.now() });
      assert.equal(next.dueAtUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
      h.set('2026-12-23T22:30:00+08:00');
      const future = await restarted.processDue();
      assert.equal(future.simulatedSinkCallsThisRun, 1, `future after restart delay=${delay}`);
      assert.deepEqual(future.decisions.map((item) => item.reason), ['allowed']);
      assert.equal((await restarted.processDue()).simulatedSinkCallsThisRun, 0);
      assert.equal((await restarted.status()).queue.simulatedSinkCalls, 1);
    });
  }
});

test('A3-01 host-owned identities: restart keeps authorization; copied config/ledger or another host does not', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const futureLedger = path.join(dir, 'future-ledger-does-not-exist.json');
    const identityBeforeCreate = h.hostContext.ledgerIdentity(futureLedger);
    await fsp.writeFile(futureLedger, '{}\n', 'utf8');
    assert.equal(h.hostContext.ledgerIdentity(futureLedger), identityBeforeCreate,
      'the ledger identity must not change once the file exists');
    await fsp.rm(futureLedger, { force: true });

    h.set('2026-12-23T21:30:00+08:00');
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    assert.equal(auth.nextDueAtUtcMs, Date.parse('2026-12-23T22:00:00+08:00'));
    assert.equal((await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() })).queued, true);
    const status = await h.harness.status();
    assert.equal(status.hostContext.hostIdentity.length > 0, true);
    assert.equal(status.hostContext.configIdentity.length > 0, true);
    assert.equal(status.hostContext.ledgerIdentity.length > 0, true);
    assert.equal(status.hostContext.activationTombstoned, false);

    // A normal host restart uses the same host-owned context (same state path).
    const sameHost = createA3HostContext({ statePath: h.hostStatePath });
    const restarted = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'normal-restart', hostContext: sameHost,
    });
    h.set('2026-12-23T22:00:00+08:00');
    const normal = await restarted.processDue();
    assert.equal(normal.decisions[0].reason, 'allowed');
    assert.equal(normal.simulatedSinkCalls, 1);
  });

  await withTempDir(async (dir) => {
    const h = await setup(dir);
    h.set('2026-12-23T21:30:00+08:00');
    await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    h.set('2026-12-23T22:00:00+08:00');

    // Copy config + ledger to different paths in the same directory, same host.
    const copyConfigPath = path.join(dir, 'a-routine-copy.json');
    const copyLedgerPath = path.join(dir, 'a3-ledger-copy.json');
    await fsp.copyFile(h.configPath, copyConfigPath);
    await fsp.copyFile(h.ledgerPath, copyLedgerPath);
    const copied = createA3Isolation({
      configPath: copyConfigPath, ledgerPath: copyLedgerPath, now: h.now, label: 'copied-config-ledger',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    const copiedResult = await copied.processDue();
    assert.equal(copiedResult.simulatedSinkCalls, 0);
    assert.equal(copiedResult.decisions[0].reason, 'config-identity-changed');

    // Copy only the ledger to another path (same config, same host).
    const ledgerOnlyPath = path.join(dir, 'a3-ledger-only-copy.json');
    await fsp.copyFile(h.ledgerPath, ledgerOnlyPath);
    const ledgerOnly = createA3Isolation({
      configPath: h.configPath, ledgerPath: ledgerOnlyPath, now: h.now, label: 'copied-ledger-only',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    const ledgerOnlyResult = await ledgerOnly.processDue();
    assert.equal(ledgerOnlyResult.simulatedSinkCalls, 0);
    assert.equal(ledgerOnlyResult.decisions[0].reason, 'ledger-identity-changed');

    // Same config file and ledger content on a different host identity.
    const otherHostLedgerPath = path.join(dir, 'a3-other-host-ledger.json');
    await fsp.copyFile(h.ledgerPath, otherHostLedgerPath);
    const otherHost = createA3Isolation({
      configPath: h.configPath, ledgerPath: otherHostLedgerPath, now: h.now, label: 'other-host',
      hostContext: createA3HostContext({ statePath: path.join(dir, 'other-host-context.json') }),
    });
    const otherHostResult = await otherHost.processDue();
    assert.equal(otherHostResult.simulatedSinkCalls, 0);
    assert.equal(otherHostResult.decisions[0].reason, 'host-identity-mismatch');

    // The original authorization is unaffected by all copy attempts.
    const originalResult = await h.harness.processDue();
    assert.equal(originalResult.decisions[0].reason, 'allowed');
    assert.equal(originalResult.simulatedSinkCalls, 1);
  });
});

test('A3-01 host revocation tombstone: an old ledger snapshot cannot revive a revoked activation', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    h.set('2026-12-23T21:30:00+08:00');
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    const oldLedger = await fsp.readFile(h.ledgerPath, 'utf8');
    await h.harness.revoke({ nowUtcMs: h.now() });
    assert.equal(h.hostContext.isRevoked(auth.activation.activationId), true);

    // Restore the pre-revocation ledger (still says active/queued) without the host context.
    await fsp.writeFile(h.ledgerPath, oldLedger, 'utf8');
    const restored = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'restored-old-ledger',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    h.set('2026-12-23T22:00:00+08:00');
    let result = await restored.processDue();
    assert.equal(result.decisions[0].reason, 'authorization-revoked');
    assert.equal(result.simulatedSinkCalls, 0);
    const blocked = await restored.status();
    assert.equal(blocked.activation.status, 'active', 'the restored ledger still says active');
    assert.equal(blocked.hostContext.activationTombstoned, true, 'but the host-owned tombstone wins');
    assert.equal(blocked.queue.simulatedSinkCalls, 0);

    // Explicit reauthorization after revocation creates a fresh host-scoped activation.
    await restored.revoke({ nowUtcMs: h.now() });
    const fresh = await restored.authorize({
      sessionId: 'synthetic-session-a', intervalMinutes: 30, nowUtcMs: h.now(),
    });
    assert.equal(fresh.ok, true);
    assert.notEqual(fresh.activation.activationId, auth.activation.activationId);
    assert.equal(fresh.nextDueAtUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
    const scheduled = await restored.scheduleNextPeriod({ afterUtcMs: h.now() });
    assert.equal(scheduled.dueAtUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
    h.set('2026-12-23T22:30:00+08:00');
    result = await restored.processDue();
    assert.equal(result.decisions[0].reason, 'allowed');
    assert.equal(result.simulatedSinkCalls, 1);
  });
});

test('A3-01 host-issued activation registry: rewriting activation ids in an old ledger cannot bypass revocation', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    h.set('2026-12-23T21:30:00+08:00');
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    const oldLedger = await fsp.readFile(h.ledgerPath, 'utf8');
    await h.harness.revoke();

    const parsed = JSON.parse(oldLedger);
    const oldId = auth.activation.activationId;
    const rewrittenId = `a3-activation-rewritten-${Date.now()}`;
    parsed.activations[rewrittenId] = { ...parsed.activations[oldId], activationId: rewrittenId };
    delete parsed.activations[oldId];
    parsed.currentActivationId = rewrittenId;
    for (const task of Object.values(parsed.tasks)) {
      if (task.activationId === oldId) task.activationId = rewrittenId;
    }
    for (const callback of Object.values(parsed.callbacks)) {
      if (callback.activationId === oldId) callback.activationId = rewrittenId;
    }
    await fsp.writeFile(h.ledgerPath, JSON.stringify(parsed), 'utf8');

    const tampered = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'rewritten-activation-id',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    h.set('2026-12-23T22:00:00+08:00');
    const result = await tampered.processDue();
    assert.equal(result.decisions[0].reason, 'activation-not-registered');
    assert.equal(result.simulatedSinkCalls, 0);
    const status = await tampered.status();
    assert.equal(status.activation.status, 'active', 'the edited ledger claims active');
    assert.equal(status.hostContext.activationTombstoned, false, 'the rewritten id is not tombstoned');

    const fresh = await tampered.authorize({
      sessionId: 'synthetic-session-a', intervalMinutes: 30, nowUtcMs: h.now(),
    });
    assert.equal(fresh.ok, true, 'only an explicit new authorization may replace an unregistered activation');
    assert.notEqual(fresh.activation.activationId, rewrittenId);
  });
});

test('A3 status is read-only for host-owned config mappings; invalid authorization time is rejected', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    assert.equal(h.hostContext.snapshot().configCount, 0);
    const before = await h.harness.status();
    assert.equal(before.hostContext.configIdentity, null);
    assert.equal(h.hostContext.snapshot().configCount, 0, 'status must not register a config mapping');

    const invalid = await h.harness.authorize({ sessionId: 'synthetic-session-a', nowUtcMs: Number.NaN });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.code, 'invalid-now');
    assert.equal((await h.harness.status()).activation, null);
    assert.equal(h.hostContext.snapshot().configCount, 0, 'rejected authorize must not register context');
  });
});

test('A3-02 anchor cadence and stable period ids: duplicate same due runs once; distinct periods each run once', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    h.set('2026-12-23T21:30:00+08:00');
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a', intervalMinutes: 30 });
    assert.equal(auth.nextDueAtUtcMs, Date.parse('2026-12-23T22:00:00+08:00'));
    assert.equal((await h.harness.nextDueAt({ afterUtcMs: h.now() })).dueAtUtcMs, auth.nextDueAtUtcMs);

    const second = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'second-scheduler',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    const [firstQueued, secondQueued] = await Promise.all([
      h.harness.scheduleNextPeriod({ afterUtcMs: h.now() }),
      second.scheduleNextPeriod({ afterUtcMs: h.now() }),
    ]);
    assert.equal([firstQueued.queued, secondQueued.queued].filter(Boolean).length, 1);
    assert.equal([firstQueued.duplicate, secondQueued.duplicate].filter(Boolean).length, 1);
    assert.equal(firstQueued.periodId, secondQueued.periodId);
    const periodId = firstQueued.periodId;
    const due = Date.parse('2026-12-23T22:00:00+08:00');

    const restarted = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'after-enqueue-restart',
      hostContext: createA3HostContext({ statePath: h.hostStatePath }),
    });
    const restartDuplicate = await restarted.enqueueTrigger({ dueAtUtcMs: due });
    assert.equal(restartDuplicate.duplicate, true);
    assert.equal(restartDuplicate.periodId, periodId);
    assert.equal(restartDuplicate.queued, false);

    h.set('2026-12-23T22:00:00+08:00');
    let result = await h.harness.processDue();
    assert.equal(result.decisions.length, 1);
    assert.equal(result.decisions[0].reason, 'allowed');
    assert.equal(result.simulatedSinkCalls, 1);
    assert.equal((await h.harness.processDue()).simulatedSinkCallsThisRun, 0);

    const next = await h.harness.scheduleNextPeriod({ afterUtcMs: h.now() });
    assert.equal(next.dueAtUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
    assert.notEqual(next.periodId, periodId);
    h.set('2026-12-23T22:30:00+08:00');
    result = await h.harness.processDue();
    assert.equal(result.decisions.length, 1);
    assert.equal(result.decisions[0].reason, 'allowed');
    assert.equal(result.simulatedSinkCalls, 2);

    const duplicateAfterRun = await h.harness.enqueueTrigger({ dueAtUtcMs: due });
    assert.equal(duplicateAfterRun.duplicate, true);
    assert.equal(duplicateAfterRun.periodId, periodId);
    const status = await h.harness.status();
    assert.equal(status.queue.simulatedSinkCalls, 2);
    assert.equal(status.queue.periods, 2);
  });
});

test('A3 isolation: authorize is explicit, anchor is the authorization UTC, and enqueue alone never calls the sink', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const authorization = await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    assert.equal(authorization.ok, true);
    assert.equal(authorization.activation.anchorUtcMs, Date.parse('2026-12-23T22:00:00+08:00'));
    assert.equal(authorization.activation.status, 'active');
    assert.equal(authorization.activation.authorizationVersion, 1);
    assert.equal(authorization.activation.configRevision.length > 10, true);
    assert.equal(authorization.realScheduling, false);
    assert.equal(authorization.simulatedOnly, true);
    const taskId = authorization.activation.taskId;

    h.set('2026-12-23T22:30:00+08:00');
    const queued = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    assert.equal(queued.ok, true);
    assert.equal(queued.queued, true);
    const beforeTick = await h.harness.status();
    assert.equal(beforeTick.queue.queued, 1);
    assert.equal(beforeTick.queue.simulatedSinkCalls, 0);
    assert.equal(beforeTick.isolationOnly, true);
    assert.equal(beforeTick.realScheduling, 'disabled');
    assert.equal(beforeTick.realHostTaskMutations, 0);
    assert.equal(beforeTick.taskCount, 1);
    assert.equal(beforeTick.activation.anchorUtcMs, Date.parse('2026-12-23T22:00:00+08:00'));

    const processed = await h.harness.processDue();
    assert.equal(processed.decisions.length, 1);
    assert.equal(processed.decisions[0].reason, 'allowed');
    assert.equal(processed.decisions[0].simulatedSinkCalled, true);
    assert.equal(processed.simulatedSinkCalls, 1);
    const after = await h.harness.status();
    assert.equal(after.queue.queued, 0);
    assert.equal(after.queue.simulatedSinkCalls, 1);
    assert.equal(after.callbacks.find((item) => item.callbackId === queued.callbackId).status, 'simulated-sink-called');
    assert.equal(taskId.startsWith('a3-synthetic-task-'), true);
  });
});

test('A3 isolation: already-enqueued callback is blocked when authorization is revoked before its due time', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    const queued = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    h.set('2026-12-23T22:10:00+08:00');
    assert.equal((await h.harness.revoke()).status, 'revoked');
    h.set('2026-12-23T22:30:00+08:00');
    const processed = await h.harness.processDue();
    assert.deepEqual(processed.decisions, [{
      callbackId: queued.callbackId, status: 'blocked', reason: 'authorization-revoked', simulatedSinkCalled: false,
    }]);
    assert.equal(processed.simulatedSinkCallsThisRun, 0);
    const status = await h.harness.status();
    assert.equal(status.queue.simulatedSinkCalls, 0);
    assert.equal(status.queue.blocked, 1);
    assert.equal(status.activation.status, 'revoked');
  });
});

test('A3 isolation: pause then resume increments authorization version; the old callback is stale while a new one can pass', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const first = await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    const oldCallback = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    h.set('2026-12-23T22:05:00+08:00');
    assert.equal((await h.harness.pause()).status, 'paused');
    const resumed = await h.harness.resume();
    assert.equal(resumed.status, 'active');
    assert.equal(resumed.activation.authorizationVersion, first.activation.authorizationVersion + 1);
    assert.equal(resumed.activation.anchorUtcMs, first.activation.anchorUtcMs, 'resume keeps the first activation anchor');
    h.set('2026-12-23T22:30:00+08:00');
    const firstProcess = await h.harness.processDue();
    assert.equal(firstProcess.decisions.find((item) => item.callbackId === oldCallback.callbackId).reason, 'stale-callback');
    assert.equal(firstProcess.simulatedSinkCallsThisRun, 0);

    h.set('2026-12-23T22:31:00+08:00');
    const newCallback = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const secondProcess = await h.harness.processDue();
    assert.equal(secondProcess.decisions.find((item) => item.callbackId === newCallback.callbackId).reason, 'allowed');
    assert.equal(secondProcess.simulatedSinkCalls, 1);
  });
});

test('A3 isolation: quiet window and mismatched target session are blocked before the simulated sink', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T23:30:00+08:00');
    const quiet = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const quietResult = await h.harness.processDue();
    assert.equal(quietResult.decisions.find((item) => item.callbackId === quiet.callbackId).reason, 'quiet-window');

    h.set('2026-12-23T22:40:00+08:00');
    const wrong = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now(), sessionId: 'other-session' });
    const wrongResult = await h.harness.processDue();
    assert.equal(wrongResult.decisions.find((item) => item.callbackId === wrong.callbackId).reason, 'session-mismatch');
    assert.equal(wrongResult.simulatedSinkCalls, 0);
  });
});

test('A3 isolation: manual task deletion is task-missing and resume never recreates the missing task', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    await h.harness.simulateTaskDeletion(auth.activation.taskId);
    h.set('2026-12-23T22:30:00+08:00');
    const missing = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const missingResult = await h.harness.processDue();
    assert.equal(missingResult.decisions.find((item) => item.callbackId === missing.callbackId).reason, 'task-missing');
    assert.equal(missingResult.simulatedSinkCalls, 0);

    const changed = sampleConfig({ preview: { intervalMinutes: 30, anchorLocalTime: '22:30' } });
    await fsp.writeFile(h.configPath, `${JSON.stringify(changed, null, 2)}\n`, 'utf8');
    h.set('2026-12-23T22:31:00+08:00');
    const switched = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const switchedResult = await h.harness.processDue();
    assert.equal(switchedResult.decisions.find((item) => item.callbackId === switched.callbackId).reason, 'task-missing',
      'task ownership is checked first while the synthetic task remains deleted');
    // A fresh task + activation is required; the old config-bound authorization must not be adopted by title.
    assert.equal((await h.harness.pause()).status, 'paused');
    const noRecreate = await h.harness.resume();
    assert.equal(noRecreate.code, 'task-missing');
    const status = await h.harness.status();
    assert.equal(status.queue.simulatedSinkCalls, 0);
    assert.equal(status.taskCount, 0);
  });
});

test('A3 isolation: task pause is distinct from authorization pause and delete; only explicit task resume re-enables it', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    await h.harness.simulateTaskPause(auth.activation.taskId, { nowUtcMs: h.now() });
    const blocked = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    let result = await h.harness.processDue();
    assert.equal(result.decisions.find((item) => item.callbackId === blocked.callbackId).reason, 'task-disabled');
    assert.equal(result.simulatedSinkCalls, 0);
    assert.equal((await h.harness.status()).activation.status, 'active', 'task pause is not authorization pause');
    await h.harness.simulateTaskResume(auth.activation.taskId, { nowUtcMs: h.now() });
    h.set('2026-12-23T22:31:00+08:00');
    const allowed = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    result = await h.harness.processDue();
    assert.equal(result.decisions.find((item) => item.callbackId === allowed.callbackId).reason, 'allowed');
    assert.equal(result.simulatedSinkCalls, 1);
  });
});

test('A3 isolation: a config switch on a live task blocks with config-changed before the sink', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    const changed = sampleConfig({ preview: { intervalMinutes: 30, anchorLocalTime: '22:30' } });
    await fsp.writeFile(h.configPath, `${JSON.stringify(changed, null, 2)}\n`, 'utf8');
    h.set('2026-12-23T22:30:00+08:00');
    const queued = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const result = await h.harness.processDue();
    assert.equal(result.decisions.find((item) => item.callbackId === queued.callbackId).reason, 'config-changed');
    assert.equal(result.simulatedSinkCalls, 0);
  });
});

test('A3 isolation: restart reconciliation drops overdue callbacks, preserves queued future work and never catches up', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    const overdue = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    h.set('2026-12-23T22:40:00+08:00');
    const future = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });

    // A fresh harness (same isolated ledger) represents a host/process restart.
    const restarted = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'synthetic-restart',
      hostContext: h.hostContext,
    });
    h.set('2026-12-23T22:35:00+08:00');
    const reconciled = await restarted.reconcileAfterRestart();
    assert.equal(reconciled.overdueBlocked, 1, 'the 22:30 callback is overdue; the 22:40 callback is still future');
    assert.equal(reconciled.decisions.length, 1);
    assert.equal((await restarted.status()).callbacks.find((item) => item.callbackId === future.callbackId).status, 'queued');

    h.set('2026-12-23T22:50:00+08:00');
    const late = await restarted.reconcileAfterRestart();
    assert.equal(late.decisions.length, 1);
    assert.deepEqual(late.decisions.map((item) => item.reason), ['overdue']);
    assert.equal(late.simulatedSinkCalls, 0);
    assert.equal(late.overdueBlocked, 1);
    assert.equal((await restarted.status()).queue.simulatedSinkCalls, 0);
    assert.equal((await restarted.status()).callbacks.find((item) => item.callbackId === overdue.callbackId).status, 'missed');
    assert.equal((await restarted.status()).callbacks.find((item) => item.callbackId === future.callbackId).status, 'missed');
  });
});

test('A3 isolation: saving an A routine config never creates an activation, task, or simulated sink call', async () => {
  await withTempDir(async (dir) => {
    const configPath = path.join(dir, 'a-routine.json');
    const ledgerPath = path.join(dir, 'a3-isolation-ledger.json');
    let tick = Date.parse('2026-12-23T22:00:00+08:00');
    const nowNumber = () => tick;
    const nowDate = () => new Date(tick);
    const dataService = { snapshot: async () => ({ state: { status: 'missing', source: null, data: null }, heartbeat: { status: 'unavailable', tasks: [] } }) };
    const routine = createRoutineService({
      dataService, configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'), now: nowDate,
      makeId: () => 'a3-save-plan',
    });
    const preview = await routine.previewRoutine({
      timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00',
      preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
    });
    assert.equal(preview.ok, true);
    assert.equal((await routine.applyPlanForUser(preview.plan.planId, { confirm: true })).ok, true);
    const view = await routine.viewState();
    assert.equal(view.heartbeat.a2Activation, false);
    assert.equal(view.heartbeat.schedulingAuthority, false);
    const hostContext = createA3HostContext({ statePath: path.join(dir, 'a3-host-context.json') });
    const isolation = createA3Isolation({ configPath, ledgerPath, now: nowNumber, label: 'after-save', hostContext });
    const status = await isolation.status();
    assert.equal(status.activation, null);
    assert.equal(status.activationCount, 0);
    assert.equal(status.taskCount, 0);
    assert.equal(status.realScheduling, 'disabled');
    assert.equal(status.realHostTaskMutations, 0);
    assert.equal(status.queue.simulatedSinkCalls, 0);
  });
});

test('A3 isolation: two harness instances on one ledger cannot both claim or call the same callback', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    const auth = await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    const queued = await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const second = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'second-instance',
      hostContext: h.hostContext,
    });
    const [firstResult, secondResult] = await Promise.all([h.harness.processDue(), second.processDue()]);
    const called = [...firstResult.decisions, ...secondResult.decisions].filter((item) => item.simulatedSinkCalled);
    assert.equal(called.length, 1, 'one durable claim → one sink call');
    assert.equal(firstResult.simulatedSinkCallsThisRun + secondResult.simulatedSinkCallsThisRun, 1);
    const status = await h.harness.status();
    assert.equal(status.queue.simulatedSinkCalls, 1);
    assert.equal(status.queue.sinkClaims, 1);
    assert.equal(status.callbacks.find((item) => item.callbackId === queued.callbackId).status, 'simulated-sink-called');
    assert.equal((await h.harness.processDue()).simulatedSinkCalls, 1, 'a later retry can never call it again');
    void auth;
  });
});

test('A3 isolation: a failed claim persistence never calls the sink and a normal retry calls it once', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const fs = (await import('node:fs')).default;
    const original = fs.renameSync;
    let failNext = true;
    fs.renameSync = (...args) => {
      if (failNext) { failNext = false; throw Object.assign(new Error('injected claim persist failure'), { code: 'EIO' }); }
      return original.apply(fs, args);
    };
    let failed;
    try { failed = await h.harness.processDue(); } finally { fs.renameSync = original; }
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'ledger-persist-failed');
    assert.equal(failed.stage, 'claim');
    assert.equal(failed.simulatedSinkCallsThisRun, 0);
    const afterFailure = await h.harness.status();
    assert.equal(afterFailure.queue.simulatedSinkCalls, 0);
    assert.equal(afterFailure.queue.sinkClaims, 0);
    assert.equal(afterFailure.queue.queued, 1);
    const retried = await h.harness.processDue();
    assert.equal(retried.ok, true);
    assert.equal(retried.simulatedSinkCallsThisRun, 1);
    assert.equal((await h.harness.processDue()).simulatedSinkCallsThisRun, 0);
    assert.equal((await h.harness.status()).queue.simulatedSinkCalls, 1);
  });
});

test('A3 isolation: after a durable sink claim, a final persist failure never allows a replay', async () => {
  await withTempDir(async (dir) => {
    const h = await setup(dir);
    await h.harness.authorize({ sessionId: 'synthetic-session-a' });
    h.set('2026-12-23T22:30:00+08:00');
    await h.harness.enqueueTrigger({ dueAtUtcMs: h.now() });
    const fs = (await import('node:fs')).default;
    const original = fs.renameSync;
    let renameCount = 0;
    fs.renameSync = (...args) => {
      renameCount += 1;
      if (renameCount === 2) throw Object.assign(new Error('injected post-claim persist failure'), { code: 'EIO' });
      return original.apply(fs, args);
    };
    let failed;
    try { failed = await h.harness.processDue(); } finally { fs.renameSync = original; }
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'ledger-persist-after-claim-failed');
    assert.equal(failed.simulatedSinkCallsThisRun, 1, 'the simulated sink was called exactly once before final persistence');
    const afterRestart = createA3Isolation({
      configPath: h.configPath, ledgerPath: h.ledgerPath, now: h.now, label: 'after-claim-failure',
      hostContext: h.hostContext,
    });
    const state = await afterRestart.status();
    assert.equal(state.queue.sinkClaims, 1);
    assert.equal(state.queue.simulatedSinkCalls, 0);
    const replay = await afterRestart.processDue();
    assert.equal(replay.simulatedSinkCallsThisRun, 0, 'claim status is not queued again');
    assert.equal(replay.decisions.length, 0);
    assert.equal((await afterRestart.status()).queue.simulatedSinkCalls, 0);
  });
});
