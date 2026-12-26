import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const A = { workspaceId: 'w-review3', sessionId: 's-review3', contextAudience: 'owner' };
const B = { workspaceId: 'w-review3-other', sessionId: 's-review3-other', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-26T08:00:00.000Z');

async function makeDir(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-review3-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
function open(dir, name = 'f-diary.json') { return createFDiaryService({ statePath: path.join(dir, name), now: () => T0 }); }
async function commit(svc, action, fields) {
  const p = await svc.previewAction(action, { ...A, author: 'user', perspective: 'feeling', ...fields });
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await svc.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return a;
}
async function seedTree(svc) {
  const root = (await commit(svc, 'add', { body: 'ROOT_FRIEND', audience: ['owner', 'friend:alice'] })).entry;
  const child = (await commit(svc, 'reflect', { parentId: root.id, body: 'CHILD_OWNER', audience: ['owner'], perspective: 'inference' })).entry;
  const grand = (await commit(svc, 'reflect', { parentId: child.id, body: 'GRAND_OWNER', perspective: 'inference' })).entry;
  return { root, child, grand };
}
async function withRenameFailure(target, fn) {
  const original = fs.renameSync; let tripped = false;
  fs.renameSync = function (from, to) {
    if (!tripped && path.resolve(String(to)) === path.resolve(target)) { tripped = true; throw new Error('synthetic IO failure'); }
    return original.apply(this, arguments);
  };
  try { return await fn(); } finally { fs.renameSync = original; }
}

test('review3 P0: failed revoke protects the whole descendant closure in view, search, review, summary, export and backup; reload and retry keep it', async (t) => {
  const dir = await makeDir(t); const svc = open(dir); const tree = await seedTree(svc);
  const unrelated = (await commit(svc, 'add', { body: 'UNRELATED_OWNER', perspective: 'observation' })).entry;
  const other = open(dir, 'other.json');
  await commit(other, 'add', { ...B, body: 'OTHER_SCOPE_FRIEND', audience: ['owner', 'friend:alice'] });
  const fullBackup = svc.exportBackup(A).backup;

  const failed = await withRenameFailure(path.join(dir, 'f-diary.json'), () => svc.revokeAudience({ ...A, audience: 'friend:alice', confirm: true }));
  assert.equal(failed.ok, false); assert.equal(failed.code, 'diary-persist-failed');
  assert.equal(failed.affectedCount, 3); assert.equal(failed.protectedInMemory, true); assert.equal(failed.restartProtected, true);

  let view = await svc.view(A);
  assert.deepEqual(new Set(view.entries.map((entry) => entry.body)), new Set(['UNRELATED_OWNER']), 'failed revoke must hide root and both descendants');
  assert.equal((await svc.search({ ...A, query: 'GRAND_OWNER' })).matches.length, 0);
  assert.equal((await svc.search({ ...A, query: 'UNRELATED_OWNER' })).matches.length, 1);
  assert.equal((await svc.review({ ...A, id: tree.child.id })).ok, false);
  assert.equal((await svc.summary(A)).count, 1);
  assert.equal((await svc.exportDiary({ ...A, format: 'json' })).content.includes('GRAND_OWNER'), false);
  assert.equal((await svc.exportDiary({ ...A, format: 'markdown' })).content.includes('GRAND_OWNER'), false);
  let backup = await svc.exportBackup(A);
  assert.equal(backup.count, 1);
  assert.equal(JSON.stringify(backup.backup).includes('GRAND_OWNER'), false);
  assert.equal((await other.view(B)).entries.length, 1, 'another workspace with the same audience label must stay visible');
  assert.equal(view.quarantinedCount >= 3, true);

  const reloaded = open(dir);
  view = await reloaded.view(A);
  assert.deepEqual(new Set(view.entries.map((entry) => entry.body)), new Set(['UNRELATED_OWNER']), 'guard must hide the closure after restart');
  assert.equal((await reloaded.summary(A)).count, 1);
  assert.equal((await reloaded.exportBackup(A)).count, 1);
  assert.equal((await reloaded.exportDiary({ ...A, format: 'json' })).content.includes('CHILD_OWNER'), false);

  const retried = await reloaded.revokeAudience({ ...A, audience: 'friend:alice', confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried)); assert.equal(retried.affectedCount, 3);
  assert.equal((await reloaded.view(A)).entries.length, 1);
  assert.equal((await open(dir).view(A)).entries.length, 1);

  // Even the pre-revoke full backup cannot bring the revoked tree back after the successful revoke.
  const restore = await reloaded.previewAction('restore', { ...A, backup: fullBackup });
  assert.equal(restore.ok, true, JSON.stringify(restore));
  assert.equal(restore.preview.acceptedCount, 0);
  assert.ok(restore.preview.rejected.some((item) => item.id === tree.root.id && item.reason === 'audience-revoked'));
  assert.ok(restore.preview.rejected.some((item) => item.id === tree.child.id));
  assert.ok(restore.preview.rejected.some((item) => item.id === tree.grand.id));
  assert.equal(unrelated.id.length > 0, true);
});

test('review3 P0: restore checks local and backup ancestry together, independent of backup order; per-item audience checks are not enough', async (t) => {
  const dir = await makeDir(t); const src = open(dir, 'source.json'); await seedTree(src);
  const backup = src.exportBackup(A).backup;
  const reversed = { ...backup, entries: [...backup.entries].reverse() };

  // Order independence: reversed backup into an empty store with no revocation must restore the whole valid tree.
  const orderedTarget = open(dir, 'ordered-target.json');
  let preview = await orderedTarget.previewAction('restore', { ...A, backup: reversed });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.acceptedCount, 3, 'entry order must not matter for a valid tree');
  assert.equal((await orderedTarget.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true })).ok, true);
  assert.equal((await orderedTarget.view(A)).entries.length, 3);

  // Empty store + successful revocation, then the pre-revoke backup: parent is rejected, descendants must not be accepted.
  const revokedTarget = open(dir, 'revoked-target.json');
  const rev = await revokedTarget.revokeAudience({ ...A, audience: 'friend:alice', confirm: true });
  assert.equal(rev.ok, true, JSON.stringify(rev));
  preview = await revokedTarget.previewAction('restore', { ...A, backup });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.acceptedCount, 0, 'children/grandchildren of a revoked root must not be restored alone');
  assert.ok(preview.preview.rejected.some((item) => item.reason === 'ancestor-revoked' || item.reason === 'ancestor-invalid'));
  const applied = await revokedTarget.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied)); assert.equal(applied.restoredCount, 0);
  assert.equal((await revokedTarget.view(A)).entries.length, 0);

  // Backup missing the root into an empty store: descendants have no verifiable upstream.
  const orphanTarget = open(dir, 'orphan-target.json');
  const childOnly = { ...backup, entries: backup.entries.filter((entry) => entry.id !== backup.entries.find((e) => e.body === 'ROOT_FRIEND').id) };
  preview = await orphanTarget.previewAction('restore', { ...A, backup: childOnly });
  assert.equal(preview.preview.acceptedCount, 0, 'a child without its backup parent must not restore');
  assert.ok(preview.preview.rejected.some((item) => item.reason.startsWith('ancestor-')));

  // A valid local root can satisfy the reference: restore root first, then the child-only backup parts.
  const localTarget = open(dir, 'local-target.json');
  const rootOnly = { ...backup, entries: backup.entries.filter((entry) => entry.body === 'ROOT_FRIEND') };
  preview = await localTarget.previewAction('restore', { ...A, backup: rootOnly });
  assert.equal(preview.preview.acceptedCount, 1);
  assert.equal((await localTarget.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true })).ok, true);
  preview = await localTarget.previewAction('restore', { ...A, backup: childOnly });
  assert.equal(preview.preview.acceptedCount, 2, 'a visible local parent is a valid upstream source');
  assert.equal((await localTarget.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true })).ok, true);
  assert.equal((await localTarget.view(A)).entries.length, 3);
});

test('review3 P0: restore must not accept descendants when an upstream parent was locally deleted or is otherwise invalid', async (t) => {
  const dir = await makeDir(t); const src = open(dir, 'source.json'); await seedTree(src);
  const backup = src.exportBackup(A).backup;
  const rootId = backup.entries.find((entry) => entry.body === 'ROOT_FRIEND').id;
  const withoutRoot = { ...backup, entries: backup.entries.filter((entry) => entry.id !== rootId) };

  // Restore only the root locally, then delete it. The backup copy of descendants must not become a new valid tree.
  const target = open(dir, 'delete-target.json');
  const rootOnly = { ...backup, entries: backup.entries.filter((entry) => entry.id === rootId) };
  let p = await target.previewAction('restore', { ...A, backup: rootOnly });
  assert.equal(p.preview.acceptedCount, 1);
  assert.equal((await target.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true })).ok, true);
  const del = await target.previewAction('delete', { ...A, id: rootId });
  assert.equal(del.ok, true, JSON.stringify(del));
  assert.equal((await target.applyPreview({ previewId: del.previewId, confirmationToken: del.confirmationToken, confirm: true })).ok, true);
  assert.equal((await target.view(A)).entries.length, 0);
  p = await target.previewAction('restore', { ...A, backup: withoutRoot });
  assert.equal(p.preview.acceptedCount, 0, 'a deleted local parent must invalidate backup descendants');
  assert.ok(p.preview.rejected.some((item) => item.reason === 'ancestor-deleted' || item.reason === 'ancestor-invalid'));
  assert.equal((await target.view(A)).entries.length, 0);
});

test('review3 P0: restore after revocation keeps independent records but rejects their revoked source tree', async (t) => {
  const dir = await makeDir(t); const src = open(dir, 'source.json'); await seedTree(src);
  const independent = await commit(src, 'add', { body: 'INDEPENDENT_KEEP', perspective: 'observation' });
  const backup = src.exportBackup(A).backup;
  assert.equal(backup.entries.length, 4);
  const target = open(dir, 'target.json');
  const rev = await target.revokeAudience({ ...A, audience: 'friend:alice', confirm: true });
  assert.equal(rev.ok, true, JSON.stringify(rev));
  const preview = await target.previewAction('restore', { ...A, backup: { ...backup, entries: [...backup.entries].reverse() } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.acceptedCount, 1, 'only the independent record should remain restorable');
  const acceptedBodies = preview.preview.acceptedCount === 1
    ? preview.preview.rejected.filter((item) => item.reason === 'audience-revoked' || item.reason.startsWith('ancestor-')).map((item) => item.id) : [];
  assert.equal(acceptedBodies.includes(independent.entry.id), false);
  const applied = await target.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.restoredCount, 1);
  const visible = await target.view(A);
  assert.deepEqual(visible.entries.map((entry) => entry.body), ['INDEPENDENT_KEEP']);
});
