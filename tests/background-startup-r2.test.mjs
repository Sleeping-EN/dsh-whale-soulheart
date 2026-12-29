import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackgroundStartup } from '../src/host/background-startup.js';

function fixture({ firstOk = false, retryResults = null } = {}) {
  const calls = { heartbeatStart: 0, autonomyStart: 0, runStartup: 0 };
  let heartbeatResult = { phase: 'off' };
  let autonomyResult = { ok: true, phase: 'off' };
  let heartbeatView = { phase: 'off' };
  let autonomyView = { ok: true, phase: 'off' };
  let retryIndex = 0;
  const firstStartup = firstOk ? { ok: true, phase: 'unchanged' } : { ok: false, phase: 'blocked', error: { code: 'upgrade-in-progress' } };
  const results = retryResults ?? [{ ok: true, phase: 'adopted' }, { ok: true, phase: 'unchanged' }];
  const upgradeService = {
    async runStartup() {
      calls.runStartup += 1;
      const value = results[Math.min(retryIndex, results.length - 1)];
      retryIndex += 1;
      return value;
    },
    status() { return { ok: true, phase: 'unchanged', snapshots: [], package: { version: '4.16.1' } }; },
  };
  const heartbeat = {
    async start() { calls.heartbeatStart += 1; if (heartbeatResult instanceof Error) throw heartbeatResult; return heartbeatResult; },
    async viewState() { return heartbeatView; },
  };
  const autonomy = {
    async start() { calls.autonomyStart += 1; if (autonomyResult instanceof Error) throw autonomyResult; return autonomyResult; },
    viewState() { return autonomyView; },
  };
  return {
    calls, firstStartup, upgradeService, heartbeat, autonomy,
    setHeartbeatResult(value) { heartbeatResult = value; },
    setAutonomyResult(value) { autonomyResult = value; },
    setHeartbeatView(value) { heartbeatView = value; },
    setAutonomyView(value) { autonomyView = value; },
    runtime: createBackgroundStartup({ firstStartup, upgradeService, heartbeat, autonomy }),
  };
}

test('R2-01: an explicit autonomy start failure is reported instead of running success', async () => {
  const f = fixture();
  f.setAutonomyResult({ ok: false, code: 'autonomy-persist-failed' });
  f.setAutonomyView({ ok: true, phase: 'active' });
  const result = await f.runtime.retry();
  assert.equal(result.ok, true, 'the upgrade check itself succeeded');
  assert.equal(result.latestStartup.ok, true);
  assert.equal(result.startup.ok, false, 'first startup failure remains separately visible');
  assert.equal(result.background.started, false);
  assert.equal(result.background.phase, 'failed');
  assert.equal(result.background.heartbeatStart, 'ok');
  assert.equal(result.background.autonomyStart, 'failed');
  assert.equal(result.background.autonomyCode, 'autonomy-persist-failed');
  assert.equal(result.background.autonomyRetryable, true);
  assert.match(result.background.lastError, /autonomy:autonomy-persist-failed/);
  assert.equal(result.background.startAttempts, 1);
  assert.equal(f.calls.heartbeatStart, 1);
  assert.equal(f.calls.autonomyStart, 1);
  const status = await f.runtime.status();
  assert.equal(status.startup.ok, false);
  assert.equal(status.latestStartup.ok, true);
  assert.equal(status.background.started, false);
  assert.equal(status.background.autonomyPhase, 'active', 'a live result does not make the failed start successful');
});

test('R2-02: recovery retries only the failed retryable service and never reschedules a successful one', async () => {
  const f = fixture();
  f.setAutonomyResult({ ok: false, code: 'autonomy-persist-failed' });
  await f.runtime.retry();
  f.setAutonomyResult({ ok: true, phase: 'off' });
  const recovered = await f.runtime.retry();
  assert.equal(recovered.background.started, true);
  assert.equal(recovered.background.phase, 'running');
  assert.equal(recovered.background.lastError, null);
  assert.equal(f.calls.heartbeatStart, 1, 'heartbeat was already running and must not be started again');
  assert.equal(f.calls.autonomyStart, 2);
  assert.equal(recovered.background.heartbeatAttempts, 1);
  assert.equal(recovered.background.autonomyAttempts, 2);
  const again = await f.runtime.retry();
  assert.equal(again.background.alreadyStarted, true);
  assert.equal(f.calls.heartbeatStart, 1);
  assert.equal(f.calls.autonomyStart, 2);
  assert.equal(again.background.started, true);
});

test('R2-03: an explicitly retryable throw and consecutive failures stay failed; concurrent retries start a failed service at most once', async () => {
  const f = fixture();
  const thrown = new Error('autonomy start threw');
  thrown.code = 'autonomy-start-threw';
  thrown.retryable = true;
  f.setAutonomyResult(thrown);
  const first = await f.runtime.retry();
  assert.equal(first.background.autonomyCode, 'autonomy-start-threw');
  assert.equal(first.background.started, false);
  assert.equal(f.calls.heartbeatStart, 1);
  f.setAutonomyResult({ ok: false, code: 'autonomy-persist-failed' });
  const second = await f.runtime.retry();
  assert.equal(second.background.started, false);
  assert.equal(f.calls.heartbeatStart, 1);
  assert.equal(f.calls.autonomyStart, 2);
  f.setAutonomyResult({ ok: true, phase: 'paused' });
  const before = { hb: f.calls.heartbeatStart, au: f.calls.autonomyStart };
  const [a, b] = await Promise.all([f.runtime.retry(), f.runtime.retry()]);
  assert.equal(a.background.started, true);
  assert.equal(b.background.started, true);
  assert.equal(f.calls.heartbeatStart, before.hb, 'successful heartbeat was not rescheduled by either concurrent retry');
  assert.equal(f.calls.autonomyStart, before.au + 1, 'the failed autonomy service was attempted once for both concurrent retries');
});

test('R2-06: an unrecognized thrown failure is not retried online and requires restart', async () => {
  const f = fixture();
  const thrown = new Error('autonomy start failed without a retry contract');
  thrown.code = 'autonomy-start-unknown';
  f.setAutonomyResult(thrown);
  const first = await f.runtime.retry();
  assert.equal(first.background.started, false);
  assert.equal(first.background.autonomyStart, 'failed');
  assert.equal(first.background.autonomyCode, 'autonomy-start-unknown');
  assert.equal(first.background.autonomyRetryable, false);
  assert.equal(first.background.restartRequired, true);
  assert.equal(f.calls.heartbeatStart, 1);
  assert.equal(f.calls.autonomyStart, 1);
  const second = await f.runtime.retry();
  assert.equal(second.background.started, false);
  assert.equal(second.background.restartRequired, true);
  assert.equal(f.calls.heartbeatStart, 1, 'the successful heartbeat was not restarted');
  assert.equal(f.calls.autonomyStart, 1, 'an unknown throw was not retried online');
});

test('R2-04: legal off/paused/revoked views are not treated as failures; needs-attention is a failure and is not retried online', async () => {
  const legal = fixture();
  legal.setHeartbeatResult({ phase: 'paused' });
  legal.setAutonomyResult({ ok: true, phase: 'paused' });
  const legalResult = await legal.runtime.retry();
  assert.equal(legalResult.background.started, true);
  assert.equal(legalResult.background.lastError, null);
  assert.equal(legal.calls.heartbeatStart, 1);
  assert.equal(legal.calls.autonomyStart, 1);

  const broken = fixture();
  broken.setHeartbeatResult({ phase: 'needs-attention', reason: 'ledger-invalid' });
  broken.setAutonomyResult({ ok: true, phase: 'off' });
  const brokenResult = await broken.runtime.retry();
  assert.equal(brokenResult.background.started, false);
  assert.equal(brokenResult.background.heartbeatCode, 'ledger-invalid');
  assert.equal(brokenResult.background.heartbeatRetryable, false);
  assert.equal(brokenResult.background.restartRequired, true);
  assert.match(brokenResult.background.lastError, /heartbeat:ledger-invalid/);
  const again = await broken.runtime.retry();
  assert.equal(again.background.started, false);
  assert.equal(broken.calls.heartbeatStart, 1, 'non-retryable failure was not retried online');
  assert.equal(broken.calls.autonomyStart, 1, 'successful autonomy was not started again');
});

test('R2-05: off, paused and revoked states stay unchanged through startup and repeated retry', async () => {
  const cases = [
    { label: 'off', heartbeat: { phase: 'off' }, autonomy: { ok: true, phase: 'off' } },
    { label: 'paused', heartbeat: { phase: 'paused' }, autonomy: { ok: true, phase: 'paused' } },
    { label: 'revoked', heartbeat: { phase: 'off', reason: 'authorization-revoked' }, autonomy: { ok: true, phase: 'off', reason: 'authorization-revoked' } },
  ];
  for (const entry of cases) {
    const f = fixture();
    f.setHeartbeatResult(entry.heartbeat);
    f.setAutonomyResult(entry.autonomy);
    f.setHeartbeatView(entry.heartbeat);
    f.setAutonomyView(entry.autonomy);
    const first = await f.runtime.retry();
    assert.equal(first.background.started, true, `${entry.label}: a legal non-active state is not a start failure`);
    assert.equal(first.background.lastError, null);
    assert.equal(first.background.heartbeatPhase, entry.heartbeat.phase, `${entry.label}: heartbeat phase is not changed`);
    assert.equal(first.background.autonomyPhase, entry.autonomy.phase, `${entry.label}: autonomy phase is not changed`);
    assert.equal(first.background.startAttempts, 1);
    const second = await f.runtime.retry();
    assert.equal(second.background.started, true);
    assert.equal(second.background.alreadyStarted, true);
    assert.equal(second.background.startAttempts, 1, `${entry.label}: repeated retry is idempotent`);
    assert.equal(second.background.heartbeatPhase, entry.heartbeat.phase);
    assert.equal(second.background.autonomyPhase, entry.autonomy.phase);
    assert.equal(f.calls.heartbeatStart, 1);
    assert.equal(f.calls.autonomyStart, 1);
  }
});
