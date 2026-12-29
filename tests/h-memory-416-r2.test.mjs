import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createPortableArchive, rebuildPortableArchive } from '../src/host/h-memory-416-archive.js';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h416-r2-${label}-`)); }
const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
function legacyItem(id, text) {
  return { id, text, kind: '印象', ts: Date.parse('2026-05-01T00:00:00.000Z'), heat: 2,
    emotion: [{ tag: '正向', w: 0.8 }], boosts: 1, createdAt: Date.parse('2026-05-02T00:00:00.000Z'),
    who: '合成人物甲', pinned: false, weight: 0.8 };
}
function importLegacy(service, items) {
  const raw = JSON.stringify(items);
  const preview = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'r2-synthetic' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.applyLegacy(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}
function takeover(service) {
  const h = service.h416;
  const preview = h.takeoverPreview(OWNER);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = h.takeoverApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('R2-01: 128 imported memories, delete one with exclusive-source cleanup, report one content-free removal across restart and Q600 rebuild', () => {
  const root = mkroot('delete128');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  let service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    importLegacy(service, Array.from({ length: 128 }, (_, index) =>
      legacyItem(`r2-delete-${index}`, `合成 R2 删除测试 ${index} 原始正文`)));
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    const row = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='r2-delete-64'").get();
    assert.ok(row, 'imported memory missing');
    const deleted = service.deleteMemory(OWNER, row.memory_id, { confirm: true, purgeSourceCopies: true, reason: '合成 R2 删除' });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    assert.equal(service.store.memoryRow(row.memory_id), null);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE scope_id=?').get('ws-a').n, 127);
    const markers = service.store.db.prepare('SELECT * FROM h416_takeover_deleted').all();
    assert.equal(markers.length, 1);
    assert.equal(markers[0].memory_id, row.memory_id);
    assert.equal(Object.keys(markers[0]).includes('content'), false);
    assert.equal(JSON.stringify(markers[0]).includes('原始正文'), false);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const preview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.hOnlyCount, 1, JSON.stringify(preview.hOnlyChanges));
    const change = preview.hOnlyChanges[0];
    assert.equal(change.memoryId, row.memory_id);
    assert.equal(change.change, 'removed');
    assert.equal(change.changedFields.includes('removed'), true);
    assert.equal(change.contentBefore, null);
    assert.equal(change.contentAfter, null);
    assert.equal(JSON.stringify(change).includes('原始正文'), false, 'deleted text must not return in the difference list');
    assert.equal(JSON.stringify(change).includes('合成人物甲'), false, 'deleted person labels must not return');
    assert.equal(change.source, undefined, 'private source locators must not return');
    assert.equal(change.origin, undefined, 'private origin locators must not return');
    assert.equal(change.sourceId, undefined, 'private source identifiers must not return');

    // Restart: the minimal deletion marker and current baseline remain correct.
    service.close();
    service = createHMemoryService({ dataDir: root, now: () => clock.t });
    const restartedPreview = service.h416.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(restartedPreview.ok, true, JSON.stringify(restartedPreview));
    assert.equal(restartedPreview.hOnlyCount, 1, JSON.stringify(restartedPreview.hOnlyChanges));
    assert.equal(restartedPreview.hOnlyChanges[0].change, 'removed');
    assert.equal(JSON.stringify(service.store.db.prepare('SELECT * FROM h416_takeover_deleted').all())
      .includes('原始正文'), false);
    // Q600 export/rebuild must not resurrect the deleted text from a marker.
    const backup = createPortableArchive({ store: service.store, workspaceId: 'ws-a', mode: 'backup', now: () => clock.t, ext: service.h416 });
    assert.equal(backup.ok, true, JSON.stringify(backup));
    assert.equal(JSON.stringify(backup.archive).includes('合成 R2 删除测试 64 原始正文'), false,
      'a new export must not carry deleted text');
    const target = path.join(root, 'q600-rebuild');
    const rebuilt = rebuildPortableArchive({ archive: backup.archive, rootDir: target, now: () => clock.t });
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
    assert.equal(rebuilt.diff.identical, true);
    const restored = createHMemoryService({ dataDir: target, now: () => clock.t });
    try {
      assert.equal(restored.store.memoryRow(row.memory_id), null, 'rebuild must not resurrect the deleted memory');
      assert.equal(restored.store.db.prepare("SELECT COUNT(*) AS n FROM memories WHERE content LIKE ?").get('%删除测试 64%').n, 0);
    } finally { restored.close(); }
  } finally { try { service.close(); } catch { /* closed above */ } fs.rmSync(root, { recursive: true, force: true }); }
});

test('R2-01: delete-only and source-cleanup paths both report; post-takeover added-then-deleted memory is not misreported', () => {
  const root = mkroot('deletepaths');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    importLegacy(service, [
      legacyItem('r2-keep-source', '合成 R2 仅删记忆保留来源副本'),
      legacyItem('r2-purge-source', '合成 R2 删除并清理独占来源'),
    ]);
    const rows = new Map(service.store.db.prepare('SELECT external_id,memory_id FROM legacy_items').all()
      .map((item) => [item.external_id, item.memory_id]));
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    const deleteOnly = service.deleteMemory(OWNER, rows.get('r2-keep-source'), { confirm: true, purgeSourceCopies: false });
    assert.equal(deleteOnly.ok, true, JSON.stringify(deleteOnly));
    const deleteClean = service.deleteMemory(OWNER, rows.get('r2-purge-source'), { confirm: true, purgeSourceCopies: true });
    assert.equal(deleteClean.ok, true, JSON.stringify(deleteClean));
    const added = service.addCandidate(OWNER, { content: '合成 R2 接管后新增再删除，不应报删除差异' });
    assert.equal(service.confirm(OWNER, added.memoryId).ok, true);
    const deletedAdded = service.deleteMemory(OWNER, added.memoryId, { confirm: true, purgeSourceCopies: true });
    assert.equal(deletedAdded.ok, true, JSON.stringify(deletedAdded));
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const preview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.hOnlyCount, 2, JSON.stringify(preview.hOnlyChanges));
    const ids = preview.hOnlyChanges.map((item) => item.memoryId).sort();
    assert.deepEqual(ids, [rows.get('r2-keep-source'), rows.get('r2-purge-source')].sort());
    assert.equal(preview.hOnlyChanges.includes(added.memoryId), false);
    for (const item of preview.hOnlyChanges) {
      assert.equal(item.change, 'removed');
      assert.equal(item.contentBefore, null);
      assert.equal(item.contentAfter, null);
      assert.equal(item.subject, null);
    }
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('R2-01: deleting after a restore preview rejects the old confirmation; a fresh preview switches back without restoring deleted content', () => {
  const root = mkroot('delete-stale');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    importLegacy(service, [
      legacyItem('r2-delete-a', '合成 R2 预览后删除的旧正记忆'),
      legacyItem('r2-delete-b', '合成 R2 保留的旧正记忆'),
    ]);
    const rows = new Map(service.store.db.prepare('SELECT external_id,memory_id FROM legacy_items').all()
      .map((item) => [item.external_id, item.memory_id]));
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const oldPreview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(oldPreview.ok, true, JSON.stringify(oldPreview));
    assert.equal(oldPreview.hOnlyCount, 0);
    const deleted = service.deleteMemory(OWNER, rows.get('r2-delete-a'), { confirm: true, purgeSourceCopies: true });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    const stale = h.providerRestoreApply(OWNER, {
      previewId: oldPreview.previewId, confirmationToken: oldPreview.confirmationToken, confirm: true,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'restore-preview-stale-repreview-required', JSON.stringify(stale));
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart');
    const fresh = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(fresh.ok, true, JSON.stringify(fresh));
    assert.equal(fresh.hOnlyCount, 1, JSON.stringify(fresh.hOnlyChanges));
    assert.equal(fresh.hOnlyChanges[0].change, 'removed');
    assert.equal(fresh.hOnlyChanges[0].memoryId, rows.get('r2-delete-a'));
    assert.equal(fresh.hOnlyChanges[0].contentBefore, null);
    const applied = h.providerRestoreApply(OWNER, {
      previewId: fresh.previewId, confirmationToken: fresh.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine');
    assert.equal(service.store.memoryRow(rows.get('r2-delete-a')), null, 'switching back never restores the deleted memory');
    assert.equal(service.store.memoryRow(rows.get('r2-delete-b')).content, '合成 R2 保留的旧正记忆');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});
