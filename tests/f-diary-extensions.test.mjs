import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const T0 = Date.parse('2026-12-26T08:00:00.000Z');
const A = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
const F = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'friend:alice' };
const B = { workspaceId: 'ws-b', sessionId: 'session-a', contextAudience: 'owner' };

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-f-diary-ext-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  let clock = T0;
  const statePath = path.join(dir, 'f-diary.json');
  const service = createFDiaryService({ statePath, now: () => clock });
  return { dir, statePath, service, setNow: (v) => { clock = v; } };
}
async function add(service, scope, body) {
  const p = await service.previewAction('add', { ...scope, author: 'user', perspective: 'observation', body,
    occurredAt: new Date(T0).toISOString(), sourceKind: 'manual' });
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return a.entry;
}
async function schedule(service, scope, dueAtUtcMs) {
  const p = await service.previewAction('schedule-review', { ...scope, dueAtUtcMs });
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal(p.wrote, false);
  const a = await service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return a.timedReview;
}

test('F diary timed review: separate authorized preview, scope-only reminder at due time, no automatic writing and no model call', async (t) => {
  const h = await fixture(t);
  assert.equal((await h.service.previewAction('schedule-review', { ...A, dueAtUtcMs: T0 + 3600000 })).ok, true);
  assert.equal((await h.service.previewAction('schedule-review', { contextAudience: 'owner', dueAtUtcMs: T0 + 3600000 })).ok, false);
  const review = await schedule(h.service, A, T0 + 3600000);
  assert.equal(review.workspaceId, 'ws-a');
  const before = await h.service.view(A);
  assert.equal(before.timedReviews.length, 1);
  assert.equal(before.dueReviewCount, 0);
  assert.equal(before.nextTimedReviewAtUtcMs, T0 + 3600000);
  assert.equal(before.entries.length, 0);
  const other = await h.service.view(B);
  assert.equal(other.timedReviews.length, 0);
  assert.equal(other.nextTimedReviewAtUtcMs, null);
  const wrongCancel = await h.service.cancelTimedReview({ ...B, confirm: true });
  assert.equal(wrongCancel.removedCount, 0);
  assert.equal((await h.service.view(A)).timedReviews.length, 1);
  h.setNow(T0 + 2 * 3600000);
  const due = await h.service.view(A);
  assert.equal(due.dueReviewCount, 1);
  assert.equal(due.entries.length, 0, 'a timed review is a reminder, not an automatic diary write');
  assert.equal((await h.service.summary(A)).dueReviewCount, 1);
  const cancelled = await h.service.cancelTimedReview({ ...A, confirm: true });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.removedCount, 1);
  assert.equal((await h.service.view(A)).timedReviews.length, 0);
  assert.equal((await h.service.cancelTimedReview({ ...A, confirm: true })).removedCount, 0);
});

test('F diary backup restore: same trusted scope required; deleted tombstones cannot be resurrected from an old backup', async (t) => {
  const h = await fixture(t);
  const gone = await add(h.service, A, 'TOMBSTONE_SECRET');
  await add(h.service, F, 'FRIEND_BACKUP_SECRET');
  const backup = await h.service.exportBackup(A);
  assert.equal(backup.ok, true, JSON.stringify(backup));
  assert.equal(backup.backup.entries.length, 1);
  assert.equal(JSON.stringify(backup.backup).includes('FRIEND_BACKUP_SECRET'), false, 'owner backup must not contain friend content');
  const mismatch = await h.service.previewAction('restore', { ...F, backup: backup.backup });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'backup-scope-mismatch');
  const del = await h.service.previewAction('delete', { ...A, id: gone.id });
  assert.equal(del.ok, true, JSON.stringify(del));
  assert.equal((await h.service.applyPreview({ previewId: del.previewId, confirmationToken: del.confirmationToken, confirm: true })).ok, true);
  assert.equal((await h.service.view(A)).entries.length, 0);
  const restore = await h.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(restore.ok, true, JSON.stringify(restore));
  assert.equal(restore.preview.acceptedCount, 0);
  assert.ok(restore.preview.rejected.some((item) => item.reason === 'deleted-tombstone'));
  const applied = await h.service.applyPreview({ previewId: restore.previewId, confirmationToken: restore.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.restoredCount, 0);
  assert.equal((await h.service.view(A)).entries.length, 0, 'an old backup must not resurrect an explicitly deleted entry');
  const restarted = createFDiaryService({ statePath: h.statePath, now: () => T0 + 5000 });
  assert.equal((await restarted.view(A)).entries.length, 0);
});

test('F diary backup restore: revoked audiences and unverified entries never come back; a valid non-deleted backup can restore', async (t) => {
  const h = await fixture(t);
  await add(h.service, A, 'REVOKE_ME');
  const backup = await h.service.exportBackup(A);
  const revoked = await h.service.revokeAudience({ ...A, audience: 'owner', confirm: true });
  assert.equal(revoked.ok, true);
  const blocked = await h.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(blocked.ok, true, JSON.stringify(blocked));
  assert.equal(blocked.preview.acceptedCount, 0);
  assert.ok(blocked.preview.rejected.every((item) => ['audience-revoked', 'not-verified'].includes(item.reason)));
  const restarted = createFDiaryService({ statePath: h.statePath, now: () => T0 + 5000 });
  const blockedAfterRestart = await restarted.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(blockedAfterRestart.preview.acceptedCount, 0);

  const h2 = await fixture(t);
  await add(h2.service, A, 'RESTORABLE');
  const good = await h2.service.exportBackup(A);
  const del = await h2.service.previewAction('delete', { ...A, id: good.backup.entries[0].id });
  await h2.service.applyPreview({ previewId: del.previewId, confirmationToken: del.confirmationToken, confirm: true });
  const again = await h2.service.previewAction('restore', { ...A, backup: good.backup });
  assert.equal(again.preview.acceptedCount, 0);
  // A backup of a still-live entry is rejected as already-present, while tampered/unverified data is rejected.
  const live = await add(h2.service, A, 'LIVE_ENTRY');
  const liveBackup = await h2.service.exportBackup(A);
  const duplicate = await h2.service.previewAction('restore', { ...A, backup: liveBackup.backup });
  assert.equal(duplicate.ok, true, JSON.stringify(duplicate));
  assert.ok(duplicate.preview.rejected.some((item) => item.reason === 'already-present'));
  assert.equal(liveBackup.backup.entries.flatMap((entry) => entry.audience).includes('owner'), true);
  const tampered = JSON.parse(JSON.stringify(liveBackup.backup));
  tampered.entries[0].audienceState = 'quarantined';
  const denied = await h2.service.previewAction('restore', { ...A, backup: tampered });
  assert.equal(denied.preview.acceptedCount, 0);
  assert.ok(denied.preview.rejected.some((item) => item.reason === 'not-verified'));
  assert.ok((await h2.service.view(A)).entries.some((entry) => entry.id === live.id));
});

test('F diary backup restore: a valid same-scope backup restores into an empty store only after explicit confirmation', async (t) => {
  const source = await fixture(t);
  const entry = await add(source.service, A, 'RESTORE_VALID');
  const exported = await source.service.exportBackup(A);
  const target = await fixture(t);
  const preview = await target.service.previewAction('restore', { ...A, backup: exported.backup });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.acceptedCount, 1);
  assert.equal((await target.service.view(A)).entries.length, 0, 'preview must not write');
  const applied = await target.service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.restoredCount, 1);
  const restored = await target.service.view(A);
  assert.equal(restored.entries.length, 1);
  assert.equal(restored.entries[0].id, entry.id);
  assert.equal(restored.entries[0].body, 'RESTORE_VALID');
});
