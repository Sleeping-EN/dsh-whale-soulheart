/**
 * PA420 W6 — recoverable save-failure semantics vs corrupt state (synthetic).
 *
 * Everything here uses fresh temporary directories (os.tmpdir()) and synthetic
 * data; no real DSH profile, QQ, credential or memory store is touched.
 *
 * Two levels are covered and kept distinct:
 *   1. state-file atomic write with injected ops (ENOSPC / EPERM): the write
 *      fails, the original file is unchanged, no temp file remains, and a
 *      later retry succeeds.
 *   2. autonomy pause/cancel persistence failure: structured retryable
 *      `autonomy-persist-failed`, stop-pending view, durable stop-intent
 *      sidecar surviving restart, and a successful retry after the fault is
 *      removed. A corrupt f-autonomy.json is a different, non-retryable code
 *      (`autonomy-state-invalid`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { writeStateAtomically, updateStateAtomically } from '../src/host/state-file.js';
import { createAutonomyService } from '../src/host/autonomy-service.js';

const T0 = Date.parse('2026-12-31T04:00:00.000Z');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function rhythmState() {
  return {
    date: '2026-12-31',
    sleep_at: '23:30',
    wake_at: '07:30',
    last_speak: '2026-12-31T08:00:00+08:00',
    mood: '平静',
    pending: [],
    dates: [],
  };
}

async function cleanupDir(dir) {
  try {
    const walk = async (current) => {
      for (const entry of await fsp.readdir(current, { withFileTypes: true })) {
        const child = path.join(current, entry.name);
        if (entry.isDirectory()) await walk(child);
        else await fsp.chmod(child, 0o666).catch(() => {});
      }
    };
    await walk(dir);
  } catch { /* best-effort read-only cleanup */ }
  await fsp.rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

async function tempDir(t, prefix) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => cleanupDir(dir));
  return dir;
}

function basePolicy(over = {}) {
  return {
    workspaceId: 'ws-a', sessionId: 'session-a', audience: 'owner',
    sources: { diaryReview: true, planCheck: false },
    allowedActions: ['quiet'],
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: {
      baseMinutes: 60, minMinutes: 60, maxMinutes: 60, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0,
      stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false,
    },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...over,
  };
}

function makeAuto(statePath, nowRef, calls, timers) {
  return createAutonomyService({
    statePath,
    now: () => nowRef.value,
    random: () => 0.5,
    timerTimeout: (cb, ms) => { const entry = { cb, ms, cancelled: false }; timers.push(entry); return () => { entry.cancelled = true; }; },
    invokeModel: async (ctx) => { calls.push(ctx); return { intent: 'quiet', usage: { tokens: 5, costMicros: 1 } }; },
    buildContext: async (ctx) => ({ candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] }),
  });
}

async function autoFixture(t) {
  const dir = await tempDir(t, 'soulheart-pa420-auto-');
  const statePath = path.join(dir, 'f-autonomy.json');
  const nowRef = { value: T0 };
  const calls = [];
  const timers = [];
  const service = makeAuto(statePath, nowRef, calls, timers);
  return {
    dir, statePath, service, calls, timers,
    stopIntentPath: `${statePath}.stop-intent.json`,
    reopen: () => makeAuto(statePath, nowRef, calls, timers),
  };
}

async function enableAuto(service, policy = basePolicy()) {
  const preview = await service.previewPolicy(policy);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

async function withRenameFailure(target, fn) {
  const original = fs.renameSync;
  let tripped = false;
  fs.renameSync = function (from, to) {
    if (!tripped && path.resolve(String(to)) === path.resolve(target)) {
      tripped = true;
      const error = new Error('synthetic EPERM (read-only target)');
      error.code = 'EPERM';
      throw error;
    }
    return original.apply(this, arguments);
  };
  try {
    return await fn();
  } finally {
    fs.renameSync = original;
  }
}

function readJsonOrNull(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function tempLeftovers(dir) {
  return fs.readdirSync(dir).filter((name) => name.includes('.tmp-'));
}

test('pa420 W6: state-file ENOSPC during temp write fails cleanly and a retry succeeds', async (t) => {
  const dir = await tempDir(t, 'soulheart-pa420-enospc-');
  const file = path.join(dir, 'rhythm.json');
  assert.equal((await writeStateAtomically(file, rhythmState(), { random: () => 'first' })).ok, true);
  const original = await fsp.readFile(file, 'utf8');
  const originalSha = sha256(original);
  const failed = await writeStateAtomically(file, { ...rhythmState(), mood: 'must not land' }, {
    random: () => 'enospc',
    ops: {
      open: async (...args) => {
        const handle = await fsp.open(...args);
        return {
          writeFile: async () => { const error = new Error('injected ENOSPC'); error.code = 'ENOSPC'; throw error; },
          sync: async () => {},
          close: async () => { await handle.close(); },
        };
      },
    },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'write-failed');
  assert.equal(failed.detail, 'ENOSPC');
  assert.equal(await fsp.readFile(file, 'utf8'), original);
  assert.equal(sha256(await fsp.readFile(file)), originalSha);
  assert.deepEqual(tempLeftovers(dir), []);

  const retried = await writeStateAtomically(file, { ...rhythmState(), mood: 'retry landed' }, { random: () => 'retry' });
  assert.equal(retried.ok, true);
  assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, 'retry landed');
  assert.equal(typeof retried.backupPath, 'string');
  assert.equal(await fsp.readFile(retried.backupPath, 'utf8'), original);
});

test('pa420 W6: state-file EPERM on rename keeps the original and a retry succeeds', async (t) => {
  const dir = await tempDir(t, 'soulheart-pa420-eperm-');
  const file = path.join(dir, 'rhythm.json');
  assert.equal((await writeStateAtomically(file, rhythmState(), { random: () => 'first' })).ok, true);
  const original = await fsp.readFile(file, 'utf8');
  const failed = await writeStateAtomically(file, { ...rhythmState(), mood: 'must not land' }, {
    random: () => 'eperm',
    ops: { rename: async () => { const error = new Error('injected EPERM'); error.code = 'EPERM'; throw error; } },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'rename-failed');
  assert.equal(failed.detail, 'EPERM');
  assert.equal(await fsp.readFile(file, 'utf8'), original);
  assert.deepEqual(tempLeftovers(dir), []);

  const retried = await writeStateAtomically(file, { ...rhythmState(), mood: 'retry landed' }, { random: () => 'retry' });
  assert.equal(retried.ok, true);
  assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, 'retry landed');
});

test('pa420 W6: updateStateAtomically EPERM on rename reports rename-failed, keeps the original, and retry succeeds', async (t) => {
  const dir = await tempDir(t, 'soulheart-pa420-update-');
  const file = path.join(dir, 'rhythm.json');
  assert.equal((await writeStateAtomically(file, rhythmState(), { random: () => 'first' })).ok, true);
  const original = await fsp.readFile(file, 'utf8');
  const failed = await updateStateAtomically(file, (current) => ({ ...current, mood: 'must not land' }), {
    random: () => 'eperm',
    ops: { rename: async () => { const error = new Error('injected EPERM'); error.code = 'EPERM'; throw error; } },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'rename-failed');
  assert.equal(failed.detail, 'EPERM');
  assert.equal(await fsp.readFile(file, 'utf8'), original);
  assert.deepEqual(tempLeftovers(dir), []);

  const retried = await updateStateAtomically(file, (current) => ({ ...current, mood: 'retry landed' }), { random: () => 'retry' });
  assert.equal(retried.ok, true);
  assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, 'retry landed');
});

test('pa420 W6: autonomy pause save failure is retryable, leaves a stop-intent barrier and the state unchanged', async (t) => {
  const h = await autoFixture(t);
  await enableAuto(h.service);
  const before = await fsp.readFile(h.statePath, 'utf8');
  const beforeSha = sha256(before);
  assert.equal(readJsonOrNull(h.statePath)?.authorization?.status, 'active');

  const failed = await withRenameFailure(h.statePath, () => h.service.pause({ confirm: true }));
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'autonomy-persist-failed');
  assert.equal(failed.persisted, false);
  assert.equal(failed.blocked, true);
  assert.equal(failed.retryable, true);
  assert.equal(failed.kind, 'pause');
  assert.equal(failed.restartProtected, true);
  assert.equal(failed.restartGuarantee, 'stop-intent-persisted');

  const view = h.service.viewState();
  assert.equal(view.ok, true);
  assert.equal(view.phase, 'stop-pending');
  assert.equal(view.reason, 'pause-not-persisted');
  assert.equal(view.timerArmed, false);
  assert.equal(view.nextDueAtUtcMs, null);
  assert.equal(view.authorization.status, 'active');
  assert.deepEqual(view.persistencePending, { kind: 'pause', requestedAtUtcMs: T0, persisted: false, retryable: true, restartProtected: true });

  assert.equal(await fsp.readFile(h.statePath, 'utf8'), before);
  assert.equal(sha256(await fsp.readFile(h.statePath)), beforeSha);
  const intent = readJsonOrNull(h.stopIntentPath);
  assert.equal(intent?.kind, 'pause');
  assert.equal(intent?.authorizationVersion, 1);
  assert.deepEqual(tempLeftovers(h.dir), []);

  const reloaded = h.reopen();
  const reloadedView = reloaded.viewState();
  assert.equal(reloadedView.phase, 'stop-pending');
  assert.equal(reloadedView.persistencePending.kind, 'pause');
  assert.equal(reloadedView.timerArmed, false);
  assert.equal(reloadedView.authorization.status, 'active');

  const retried = await h.service.pause({ confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(retried.persisted, true);
  assert.equal(retried.authorization.status, 'paused');
  assert.equal(h.service.viewState().phase, 'paused');
  assert.equal(h.service.viewState().timerArmed, false);
  assert.equal(h.service.viewState().persistencePending, null);
  assert.equal(fs.existsSync(h.stopIntentPath), false);
  assert.equal(readJsonOrNull(h.statePath)?.authorization?.status, 'paused');
  assert.deepEqual(tempLeftovers(h.dir), []);
  assert.equal(h.reopen().viewState().phase, 'paused');
});

test('pa420 W6: autonomy cancel save failure keeps the revoke stop-intent, blocks triggers, and succeeds on retry', async (t) => {
  const h = await autoFixture(t);
  await enableAuto(h.service);
  const before = await fsp.readFile(h.statePath, 'utf8');
  const callsBefore = h.calls.length;

  const failed = await withRenameFailure(h.statePath, () => h.service.cancel({ confirm: true }));
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'autonomy-persist-failed');
  assert.equal(failed.persisted, false);
  assert.equal(failed.blocked, true);
  assert.equal(failed.retryable, true);
  assert.equal(failed.kind, 'revoke');
  assert.equal(failed.restartProtected, true);
  assert.equal(failed.restartGuarantee, 'stop-intent-persisted');

  const view = h.service.viewState();
  assert.equal(view.phase, 'stop-pending');
  assert.equal(view.reason, 'revocation-not-persisted');
  assert.equal(view.timerArmed, false);
  assert.equal(view.nextDueAtUtcMs, null);
  assert.equal(view.authorization.status, 'active');
  assert.equal(view.persistencePending.kind, 'revoke');
  assert.equal(view.persistencePending.retryable, true);
  assert.equal(view.persistencePending.restartProtected, true);
  assert.equal(await fsp.readFile(h.statePath, 'utf8'), before);
  assert.equal(readJsonOrNull(h.stopIntentPath)?.kind, 'revoke');
  assert.deepEqual(tempLeftovers(h.dir), []);

  const blocked = await h.service.triggerDue({ nowUtcMs: T0 + 60_000, cycleId: 'blocked-by-stop-pending' });
  assert.equal(blocked.outcome, 'stop-pending');
  assert.equal(h.calls.length, callsBefore);

  const reloaded = h.reopen();
  assert.equal(reloaded.viewState().phase, 'stop-pending');
  assert.equal(reloaded.viewState().persistencePending.kind, 'revoke');
  assert.equal(reloaded.viewState().timerArmed, false);
  await reloaded.start();
  assert.equal(reloaded.viewState().timerArmed, false);
  assert.equal(reloaded.viewState().phase, 'stop-pending');

  const retried = await reloaded.cancel({ confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(retried.persisted, true);
  assert.equal(retried.authorization.status, 'revoked');
  assert.equal(reloaded.viewState().phase, 'off');
  assert.equal(reloaded.viewState().reason, 'authorization-revoked');
  assert.equal(reloaded.viewState().timerArmed, false);
  assert.equal(reloaded.viewState().nextDueAtUtcMs, null);
  assert.equal(reloaded.viewState().persistencePending, null);
  assert.equal(fs.existsSync(h.stopIntentPath), false);
  assert.equal(readJsonOrNull(h.statePath)?.authorization?.status, 'revoked');
  assert.deepEqual(tempLeftovers(h.dir), []);
  assert.equal(h.reopen().viewState().phase, 'off');
});

test('pa420 W6: corrupt autonomy state is a non-retryable invalid-state code, distinct from a retryable save failure', async (t) => {
  const dir = await tempDir(t, 'soulheart-pa420-corrupt-');
  const statePath = path.join(dir, 'f-autonomy.json');
  await fsp.writeFile(statePath, '{"schemaVersion": 1, "policy": {', 'utf8');
  const calls = [];
  const timers = [];
  const nowRef = { value: T0 };
  const service = makeAuto(statePath, nowRef, calls, timers);

  const view = service.viewState();
  assert.equal(view.ok, false);
  assert.equal(view.code, 'autonomy-state-invalid');
  assert.equal('retryable' in view, false);
  assert.equal('persisted' in view, false);

  const paused = service.pause({ confirm: true });
  assert.equal(paused.ok, false);
  assert.equal(paused.code, 'autonomy-state-invalid');
  assert.notEqual(paused.retryable, true);
  assert.equal('persisted' in paused, false);

  const cancelled = service.cancel({ confirm: true });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.code, 'autonomy-state-invalid');
  assert.notEqual(cancelled.retryable, true);

  const preview = await service.previewPolicy(basePolicy());
  assert.equal(preview.ok, false);
  assert.equal(preview.code, 'autonomy-state-invalid');

  // Valid JSON but invalid shape is still the same non-retryable load error.
  await fsp.writeFile(statePath, '{"schemaVersion":1}', 'utf8');
  const reloaded = makeAuto(statePath, nowRef, calls, timers);
  assert.equal(reloaded.viewState().ok, false);
  assert.equal(reloaded.viewState().code, 'autonomy-state-invalid');

  // The corrupt state is not overwritten by these rejected calls.
  assert.equal(await fsp.readFile(statePath, 'utf8'), '{"schemaVersion":1}');
});

test('pa420 W6: Windows read-only target rejects rename and succeeds after restoring write access (temp directory only)', { skip: process.platform !== 'win32' }, async (t) => {
  const dir = await tempDir(t, 'soulheart-pa420-readonly-');
  const target = path.join(dir, 'f-autonomy.json');
  await fsp.writeFile(target, '{"a":1}\n', 'utf8');
  const original = await fsp.readFile(target, 'utf8');
  const temp = path.join(dir, 'probe.tmp');
  await fsp.writeFile(temp, '{"a":2}\n', 'utf8');
  await fsp.chmod(target, 0o444);
  assert.equal((await fsp.stat(target)).mode & 0o200, 0, 'target should be read-only');
  let code = null;
  try {
    await fsp.rename(temp, target);
  } catch (error) {
    code = error?.code ?? 'unknown';
  }
  assert.ok(['EPERM', 'EACCES'].includes(code), `expected EPERM/EACCES, got ${code}`);
  assert.equal(await fsp.readFile(target, 'utf8'), original);
  await fsp.chmod(target, 0o666);
  await fsp.rename(temp, target);
  assert.equal(await fsp.readFile(target, 'utf8'), '{"a":2}\n');
});
