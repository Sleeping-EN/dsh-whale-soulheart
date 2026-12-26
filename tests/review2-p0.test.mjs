import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAutonomyService } from '../src/host/autonomy-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const T0 = Date.parse('2026-12-26T08:00:00.000Z');
const A = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
const A2 = { workspaceId: 'ws-a', sessionId: 'session-a2', contextAudience: 'owner' };
const B = { workspaceId: 'ws-b', sessionId: 'session-b', contextAudience: 'owner' };
function basePolicy(over = {}) {
  return {
    workspaceId: 'ws-a', sessionId: 'session-a', audience: 'owner',
    sources: { diaryReview: true, planCheck: true },
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    allowedActions: ['quiet', 'rest', 'review', 'idea', 'defer', 'diary-write'],
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: { baseMinutes: 60, minMinutes: 20, maxMinutes: 120, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...over,
  };
}
async function makeTemp(t, prefix) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
function makeAuto(statePath, nowRef, calls, timers, extra = {}) {
  return createAutonomyService({
    statePath, now: () => nowRef.value, random: () => 0.5,
    timerTimeout: (cb, ms) => { const entry = { cb, ms, cancelled: false }; timers.push(entry); return () => { entry.cancelled = true; }; },
    invokeModel: async (ctx) => { calls.push(ctx); return extra.invokeModel ? await extra.invokeModel(ctx) : { intent: 'quiet', usage: { tokens: 5, costMicros: 1 } }; },
    buildContext: extra.buildContext ?? (async (ctx) => ({ candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] })),
    writeDiaryEntry: extra.writeDiaryEntry,
  });
}
async function autoFixture(t, extra = {}) {
  const dir = await makeTemp(t, 'soulheart-review2-auto-');
  const statePath = path.join(dir, 'f-autonomy.json');
  const nowRef = { value: T0 }; const calls = []; const timers = [];
  const service = makeAuto(statePath, nowRef, calls, timers, extra);
  return { dir, statePath, service, calls, timers, setNow: (v) => { nowRef.value = v; }, reopen: (more = {}) => makeAuto(statePath, nowRef, [], [], more) };
}
async function enableAuto(service, policy = basePolicy()) {
  const p = await service.previewPolicy(policy); assert.equal(p.ok, true, JSON.stringify(p));
  const a = await service.applyPolicyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return { p, a };
}
async function withRenameFailure(target, fn) {
  const original = fs.renameSync; let tripped = false;
  fs.renameSync = function (from, to) {
    if (!tripped && path.resolve(String(to)) === path.resolve(target)) { tripped = true; throw new Error('synthetic IO failure'); }
    return original.apply(this, arguments);
  };
  try { return await fn(); } finally { fs.renameSync = original; }
}
async function withWriteFailure(fn) {
  const original = fs.writeFileSync;
  fs.writeFileSync = function () { throw new Error('synthetic disk full'); };
  try { return await fn(); } finally { fs.writeFileSync = original; }
}
function deferred() { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; }

async function diaryFixture(t) {
  const dir = await makeTemp(t, 'soulheart-review2-diary-');
  const statePath = path.join(dir, 'f-diary.json');
  return { dir, statePath, service: createFDiaryService({ statePath, now: () => T0 }), reopen: () => createFDiaryService({ statePath, now: () => T0 }) };
}
async function addDiary(service, scope, body) {
  const p = await service.previewAction('add', { ...scope, author: 'user', perspective: 'observation', body, occurredAt: new Date(T0).toISOString(), sourceKind: 'manual' });
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return a.entry;
}

test('review2 P0: failed initial autonomy authorization is not active in memory, does not trigger, and can be retried', async (t) => {
  const h = await autoFixture(t);
  const preview = await h.service.previewPolicy(basePolicy());
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const failed = await withRenameFailure(h.statePath, () => h.service.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'autonomy-persist-failed'); assert.equal(failed.persisted, false);
  assert.equal(h.service.viewState().phase, 'off');
  const reloaded = h.reopen(); assert.equal(reloaded.viewState().phase, 'off');
  const stale = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'after-failed-authorization' });
  assert.equal(stale.outcome, 'unauthorized'); assert.equal(h.calls.length, 0);
  const retried = await h.service.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(h.service.viewState().phase, 'active');
  assert.equal(h.reopen().viewState().phase, 'active');
});

test('review2 P0: failed revoke persists a stop barrier, blocks calls, survives restart, and can be retried', async (t) => {
  const h = await autoFixture(t); await enableAuto(h.service);
  const originalCalls = h.calls.length;
  assert.equal(h.service.viewState().timerArmed, true);
  const failed = await withRenameFailure(h.statePath, () => h.service.cancel({ confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'autonomy-persist-failed');
  assert.equal(failed.persisted, false); assert.equal(failed.restartProtected, true); assert.equal(failed.retryable, true);
  const view = h.service.viewState();
  assert.equal(view.phase, 'stop-pending'); assert.equal(view.timerArmed, false); assert.equal(view.nextDueAtUtcMs, null);
  assert.equal(view.persistencePending.kind, 'revoke'); assert.equal(view.authorization.status, 'active');
  const blocked = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'blocked-by-stop-pending' });
  assert.equal(blocked.outcome, 'stop-pending'); assert.equal(h.calls.length, originalCalls);
  const reloaded = h.reopen();
  assert.equal(reloaded.viewState().phase, 'stop-pending');
  assert.equal(reloaded.viewState().persistencePending.kind, 'revoke');
  assert.equal(reloaded.viewState().timerArmed, false);
  await reloaded.start(); assert.equal(reloaded.viewState().timerArmed, false);
  const retried = await h.service.cancel({ confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried)); assert.equal(retried.persisted, true);
  assert.equal(h.service.viewState().phase, 'off');
  assert.equal(h.reopen().viewState().phase, 'off');
});

test('review2 P0: failed pause enters the same pending barrier and pauses only after a successful retry', async (t) => {
  const h = await autoFixture(t); await enableAuto(h.service);
  const failed = await withRenameFailure(h.statePath, () => h.service.pause({ confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.persisted, false); assert.equal(failed.restartProtected, true);
  assert.equal(h.service.viewState().phase, 'stop-pending');
  assert.equal(h.service.viewState().persistencePending.kind, 'pause');
  const reloaded = h.reopen(); assert.equal(reloaded.viewState().phase, 'stop-pending');
  const retried = await reloaded.pause({ confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(reloaded.viewState().phase, 'paused');
  assert.equal(h.reopen().viewState().phase, 'paused');
});

test('review2 P0: stop-before-persist aborts an in-flight call; a failed revoke still discards its result and keeps usage accounted', async (t) => {
  const entered = deferred(); const release = deferred(); let writes = 0;
  const h = await autoFixture(t, {
    invokeModel: async () => { entered.resolve(); return await release.promise; },
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'should_not_write', revision: 1 } }; },
  });
  await enableAuto(h.service);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'review2-inflight-revoke-fail' });
  await entered.promise;
  const failed = await withRenameFailure(h.statePath, () => h.service.cancel({ confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.persisted, false); assert.equal(failed.restartProtected, true);
  release.resolve({ intent: 'diary-write', diary: { perspective: 'feeling', body: 'SHOULD_NOT_WRITE' }, usage: { tokens: 7, costMicros: 2 } });
  const result = await pending;
  assert.equal(result.executed, false); assert.equal(result.outcome, 'late-result-discarded');
  assert.equal(writes, 0); assert.equal(h.calls.length, 1);
  const view = h.service.viewState();
  assert.equal(view.phase, 'stop-pending'); assert.equal(view.budget.calls, 1);
  assert.equal(view.recentDecisions.at(-1).outcome, 'late-result-discarded');
});

test('review2 P0: fully unwritable disk leaves the barrier in memory and honestly reports restart protection unavailable', async (t) => {
  const h = await autoFixture(t); await enableAuto(h.service);
  const failed = await withWriteFailure(() => h.service.cancel({ confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.persisted, false);
  assert.equal(failed.restartProtected, false);
  assert.equal(failed.restartGuarantee, 'unavailable-unpersisted-authorization-may-remain-active');
  assert.equal(h.service.viewState().phase, 'stop-pending');
  const reloaded = h.reopen();
  assert.equal(reloaded.viewState().phase, 'active', 'with no durable write, restart cannot be guaranteed to stay stopped');
});

test('review2 P0: failed diary add is absent from the current state, reload and the next unrelated save', async (t) => {
  const h = await diaryFixture(t);
  const p = await h.service.previewAction('add', { ...A, body: 'FAILED_ADD', author: 'user', perspective: 'feeling', occurredAt: new Date(T0).toISOString(), sourceKind: 'manual' });
  const failed = await withRenameFailure(h.statePath, () => h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  assert.equal((await h.service.view(A)).entries.length, 0);
  assert.equal((await h.reopen().view(A)).entries.length, 0);
  await addDiary(h.service, B, 'UNRELATED_SUCCESS');
  const reloaded = h.reopen();
  assert.equal((await reloaded.view(A)).entries.some((entry) => entry.body === 'FAILED_ADD'), false);
  assert.equal((await reloaded.view(B)).entries.length, 1);
});

test('review2 P0: failed diary revision leaves the old body and does not carry the failed text into a later save', async (t) => {
  const h = await diaryFixture(t); await addDiary(h.service, A, 'OLD_BODY');
  const p = await h.service.previewAction('revise', { ...A, id: (await h.service.view(A)).entries[0].id, perspective: 'inference', body: 'FAILED_REVISION' });
  const failed = await withRenameFailure(h.statePath, () => h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  let reloaded = h.reopen();
  assert.equal((await reloaded.view(A)).entries[0].body, 'OLD_BODY');
  assert.equal((await reloaded.view(A)).entries[0].revision, 1);
  await addDiary(h.service, B, 'OTHER_SCOPE_ENTRY');
  reloaded = h.reopen();
  assert.equal((await reloaded.view(A)).entries[0].body, 'OLD_BODY');
  assert.equal(JSON.stringify(reloaded).includes('FAILED_REVISION'), false);
});

test('review2 P0: failed diary delete leaves the entry in place and does not remove it after a later unrelated save', async (t) => {
  const h = await diaryFixture(t); await addDiary(h.service, A, 'DO_NOT_DELETE_ON_FAILURE');
  const id = (await h.service.view(A)).entries[0].id;
  const p = await h.service.previewAction('delete', { ...A, id });
  const failed = await withRenameFailure(h.statePath, () => h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  assert.equal((await h.service.view(A)).entries.length, 1);
  assert.equal((await h.reopen().view(A)).entries.length, 1);
  await addDiary(h.service, B, 'UNRELATED_AFTER_DELETE_FAIL');
  assert.equal((await h.reopen().view(A)).entries.length, 1);
});

test('review2 P0: failed diary restore leaves the target empty and cannot leak the backup into the next save', async (t) => {
  const source = await diaryFixture(t); await addDiary(source.service, A, 'BACKUP_BODY');
  const backup = await source.service.exportBackup(A);
  const target = await diaryFixture(t);
  const p = await target.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(p.ok, true, JSON.stringify(p)); assert.equal(p.preview.acceptedCount, 1);
  const failed = await withRenameFailure(target.statePath, () => target.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  assert.equal((await target.service.view(A)).entries.length, 0);
  assert.equal((await target.reopen().view(A)).entries.length, 0);
  await addDiary(target.service, B, 'UNRELATED_AFTER_RESTORE_FAIL');
  const reloaded = target.reopen();
  assert.equal((await reloaded.view(A)).entries.length, 0);
  assert.equal(JSON.stringify(await reloaded.view(A)).includes('BACKUP_BODY'), false);
});

test('review2 P0: diary revocation is limited to the same workspace+session; other scopes keep the same audience, including after reload and backup restore checks', async (t) => {
  const h = await diaryFixture(t);
  await addDiary(h.service, A, 'SCOPE_A'); await addDiary(h.service, A2, 'SCOPE_A2'); await addDiary(h.service, B, 'SCOPE_B');
  const backupA = await h.service.exportBackup(A);
  const revoked = await h.service.revokeAudience({ ...A, audience: 'owner', confirm: true });
  assert.equal(revoked.ok, true, JSON.stringify(revoked));
  assert.equal(revoked.affectedCount, 1); assert.equal(revoked.workspaceId, 'ws-a'); assert.equal(revoked.sessionId, 'session-a');
  assert.equal((await h.service.view(A)).entries.length, 0);
  assert.equal((await h.service.view(A2)).entries.length, 1, 'same workspace, different session must stay visible');
  assert.equal((await h.service.view(B)).entries.length, 1, 'different workspace with same audience must stay visible');
  const reloaded = h.reopen();
  assert.equal((await reloaded.view(A)).entries.length, 0);
  assert.equal((await reloaded.view(A2)).entries.length, 1);
  assert.equal((await reloaded.view(B)).entries.length, 1);
  const restore = await reloaded.previewAction('restore', { ...A, backup: backupA.backup });
  assert.equal(restore.ok, true, JSON.stringify(restore));
  assert.equal(restore.preview.acceptedCount, 0);
  assert.ok(restore.preview.rejected.some((item) => item.reason === 'audience-revoked'));
});

test('review2 P0: failed diary revocation protects current scope in memory and via a sidecar guard; it can be retried and does not affect other scopes', async (t) => {
  const h = await diaryFixture(t);
  await addDiary(h.service, A, 'A_SECRET'); await addDiary(h.service, A2, 'A2_SECRET'); await addDiary(h.service, B, 'B_SECRET');
  const backupA = await h.service.exportBackup(A);
  const failed = await withRenameFailure(h.statePath, () => h.service.revokeAudience({ ...A, audience: 'owner', confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  assert.equal(failed.persisted, false); assert.equal(failed.protectedInMemory, true); assert.equal(failed.restartProtected, true);
  assert.equal((await h.service.view(A)).entries.length, 0);
  assert.equal((await h.service.view(A2)).entries.length, 1); assert.equal((await h.service.view(B)).entries.length, 1);
  const reloaded = h.reopen();
  assert.equal((await reloaded.view(A)).entries.length, 0, 'sidecar guard must keep the revoked scope hidden after restart');
  const restore = await reloaded.previewAction('restore', { ...A, backup: backupA.backup });
  assert.equal(restore.preview.acceptedCount, 0);
  assert.ok(restore.preview.rejected.some((item) => item.reason === 'audience-revoked'));
  await addDiary(h.service, B, 'B_SECOND_UNRELATED');
  const reloadedAgain = h.reopen();
  assert.equal((await reloadedAgain.view(A)).entries.length, 0, 'an unrelated successful save must not drop the guard');
  assert.equal((await reloadedAgain.view(B)).entries.length, 2);
  const retried = await h.service.revokeAudience({ ...A, audience: 'owner', confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried)); assert.equal(retried.persisted, true);
  assert.equal((await h.service.view(A)).entries.length, 0);
  assert.equal((await h.reopen().view(A)).entries.length, 0);
});

test('review2 P1: wishes are returned only for the current authorized policy scope through no-arg viewState (the snapshot/RPC path)', async (t) => {
  const h = await autoFixture(t, { invokeModel: async () => ({ intent: 'idea', text: 'CURRENT_SCOPE_IDEA', usage: { tokens: 5, costMicros: 1 } }) });
  await enableAuto(h.service);
  const r = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'review2-wish' });
  assert.equal(r.outcome, 'idea');
  assert.equal(h.service.viewState().wishes.length, 1, 'no-arg current scope should expose the wish');
  assert.equal(JSON.stringify(h.service.viewState()).includes('CURRENT_SCOPE_IDEA'), true);
  assert.equal(h.service.viewState(B).wishes.length, 0, 'another explicit scope must not see it');
  await enableAuto(h.service, basePolicy({ workspaceId: 'ws-b', sessionId: 'session-b', audience: 'other' }));
  assert.equal(h.service.viewState().wishes.length, 0, 'after reauthorization the old scope wish must not appear');
  assert.equal(JSON.stringify(h.service.viewState()).includes('CURRENT_SCOPE_IDEA'), false);
});
