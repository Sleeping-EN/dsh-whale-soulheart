import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createPortableArchive, rebuildPortableArchive } from '../src/host/h-memory-416-archive.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
const ORIGIN_INDICES = [0, 14, 28, 42, 56, 70, 84, 98, 112];

function legacyItem(index, withOrigin) {
  return {
    id: `r3-origin-${index}`, text: `合成 4.16.1 旧档 ${index} 原始正文`, kind: '印象',
    ts: Date.parse('2026-05-01T00:00:00.000Z'), heat: 2, emotion: [{ tag: '正向', w: 0.8 }], boosts: 1,
    createdAt: Date.parse('2026-05-02T00:00:00.000Z'), who: '合成人物甲', pinned: false, weight: 0.8,
    ...(withOrigin ? { origin: `synthetic-origin-${index}`, stability: 'stable', lastSeenAt: '2026-05-03T00:00:00.000Z' } : {}),
  };
}
function importLegacy(service, items) {
  const raw = JSON.stringify(items);
  const preview = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'r3-origin9-synthetic' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.applyLegacy(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}
function takeover(service) {
  const preview = service.h416.takeoverPreview(OWNER);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.h416.takeoverApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}
function originRows(service) {
  return service.store.db.prepare('SELECT external_id, external_metadata FROM legacy_items ORDER BY external_id').all()
    .map((row) => {
      let metadata = {};
      try { metadata = JSON.parse(row.external_metadata || '{}'); } catch { metadata = {}; }
      return { externalId: row.external_id, origin: metadata.origin ?? null };
    })
    .filter((row) => row.origin !== null);
}

test('4.16.1 carry-over: 128 imported records with exactly 9 origins; modify one, delete one, switch back with only two content-safe differences; Q600 rebuild keeps 9 origins and tombstone', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h416-origin9-'));
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const items = Array.from({ length: 128 }, (_, index) => legacyItem(index, ORIGIN_INDICES.includes(index)));
    importLegacy(service, items);
    const originsBefore = originRows(service);
    assert.equal(originsBefore.length, 9, JSON.stringify(originsBefore));
    assert.deepEqual(originsBefore.map((row) => row.origin).sort(), ORIGIN_INDICES.map((index) => `synthetic-origin-${index}`).sort());

    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    assert.equal(originRows(service).length, 9, 'takeover must preserve all nine source origins');

    const rows = new Map(service.store.db.prepare('SELECT external_id, memory_id FROM legacy_items').all()
      .map((row) => [row.external_id, row.memory_id]));
    const modifiedMemoryId = rows.get('r3-origin-56');
    const deletedMemoryId = rows.get('r3-origin-64');
    assert.ok(modifiedMemoryId && deletedMemoryId);

    clock.t += 1000;
    const preview = service.correctPreview(OWNER, modifiedMemoryId, { content: '合成 4.16.1 旧档 56 在 H 中独有的修正正文' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const corrected = service.correctApply(OWNER, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(corrected.ok, true, JSON.stringify(corrected));
    clock.t += 1000;
    const deleted = service.deleteMemory(OWNER, deletedMemoryId, {
      confirm: true, purgeSourceCopies: true, reason: 'synthetic origin9 delete',
    });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    assert.equal(service.store.memoryRow(deletedMemoryId), null);

    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const restore = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(restore.ok, true, JSON.stringify(restore));
    assert.equal(restore.hOnlyCount, 2, `expected exactly two differences, got ${JSON.stringify(restore.hOnlyChanges)}`);
    const modified = restore.hOnlyChanges.find((change) => change.memoryId === modifiedMemoryId);
    const removed = restore.hOnlyChanges.find((change) => change.memoryId === deletedMemoryId);
    assert.equal(modified?.change, 'modified');
    assert.ok(modified.changedFields.includes('content'));
    assert.equal(modified.contentAfter, '合成 4.16.1 旧档 56 在 H 中独有的修正正文');
    assert.equal(removed?.change, 'removed');
    assert.equal(removed.contentBefore, null, 'deleted record must not return its content in the difference list');
    assert.equal(removed.contentAfter, null);
    assert.equal(removed.origin, undefined, 'deleted record must not return an origin locator in the difference list');
    assert.equal(JSON.stringify(restore.hOnlyChanges).includes('原始正文 64'), false);
    assert.equal(JSON.stringify(removed).includes('合成人物甲'), false, 'deleted record must not return a person label');

    const appliedRestore = h.providerRestoreApply(OWNER, {
      previewId: restore.previewId, confirmationToken: restore.confirmationToken, confirm: true,
    });
    assert.equal(appliedRestore.ok, true, JSON.stringify(appliedRestore));
    assert.equal(service.store.memoryRow(modifiedMemoryId).content, '合成 4.16.1 旧档 56 在 H 中独有的修正正文',
      'switching back keeps H-only correction instead of writing it back to the old provider');
    assert.equal(service.store.memoryRow(deletedMemoryId), null, 'switching back must not resurrect the deleted record');
    assert.equal(originRows(service).length, 9, 'switching back keeps the original nine origin metadata rows');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE scope_id=?').get('ws-a').n, 127);

    // Q600 archive + clean rebuild preserves the 9 origins and the content-free tombstone.
    const archive = createPortableArchive({
      store: service.store, workspaceId: 'ws-a', mode: 'backup', now: () => clock.t, ext: service.h416,
    });
    assert.equal(archive.ok, true, JSON.stringify(archive));
    assert.equal(JSON.stringify(archive.archive).includes('原始正文 64'), false, 'deleted content must not be in a new archive');
    const rebuiltRoot = path.join(root, 'q600-origin9-rebuild');
    const rebuilt = rebuildPortableArchive({ archive: archive.archive, rootDir: rebuiltRoot, now: () => clock.t });
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
    assert.equal(rebuilt.diff.identical, true);
    const restored = createHMemoryService({ dataDir: rebuiltRoot, now: () => clock.t });
    try {
      assert.equal(originRows(restored).length, 9, 'Q600 rebuild preserves all nine origin metadata rows');
      assert.equal(restored.store.memoryRow(deletedMemoryId), null, 'Q600 rebuild does not resurrect the deleted record');
      assert.equal(restored.store.memoryRow(modifiedMemoryId).content, '合成 4.16.1 旧档 56 在 H 中独有的修正正文');
      // The durable deletion tombstone is what prevents a clean rebuild from
      // resurrecting a record; provider-takeover markers are a separate table.
      const tombstone = restored.store.db.prepare("SELECT * FROM tombstones WHERE kind='memory' AND object_id=?").get(deletedMemoryId);
      assert.ok(tombstone, 'Q600 rebuild keeps the deleted record tombstone');
      assert.equal(Object.keys(tombstone).includes('content'), false);
      assert.equal(JSON.stringify(tombstone).includes('原始正文 64'), false);
    } finally { restored.close(); }
  } finally {
    try { service.close(); } catch { /* already closed */ }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
