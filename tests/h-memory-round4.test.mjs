import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { openHMemoryStore } from '../src/host/h-memory-store.js';

const NOW0 = Date.parse('2026-12-27T03:30:00+08:00');
const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-round4-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }
function legacyItem(id, text) { return { id, text, kind: '对话', ts: NOW0 - 86400000, heat: 2, emotion: [], boosts: 1, createdAt: NOW0 - 86400000 }; }
function importItems(service, ids) {
  const rawText = JSON.stringify({ ok: true, data: { total: ids.length, items: ids.map((id) => legacyItem(id, `第四轮绑定合成 ${id}`)) } });
  const preview = service.previewLegacy(scope, { rawText, sourceLibraryId: 'lib-round4' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const rows = service.store.db.prepare('SELECT external_id,memory_id,source_id FROM legacy_items WHERE batch_id=? ORDER BY id').all(applied.batchId);
  return { batchId: applied.batchId, ids: Object.fromEntries(rows.map((r) => [r.external_id, r.memory_id])) };
}
function addRelation(store, from, to) {
  store.db.prepare(`INSERT INTO relations(id,from_memory_id,to_memory_id,relation_type,origin,confidence,status,created_at,created_by)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(`rel-${from}-${to}`, from, to, 'related', 'user', 'medium', 'active', '2026-12-27T00:00:00.000Z', 'ws-a');
}
function undoPayload(preview, extra = {}) {
  return { ...extra, undoPreviewId: preview.undoPreviewId, undoConfirmationToken: preview.undoConfirmationToken };
}

test('round4 P0: locking after preview shrinks range and invalidates confirmation', () => {
  const root = mkroot('shrink'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['bind-a', 'bind-b']);
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true); assert.equal(preview.counts.deletable, 2);
    assert.equal(typeof preview.undoPreviewId, 'string'); assert.equal(typeof preview.undoConfirmationToken, 'string');
    service.setLocked(scope, batch.ids['bind-a'], true);
    const stale = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) });
    assert.equal(stale.ok, false); assert.equal(stale.code, 'undo-preview-stale');
    assert.ok(service.store.memoryRow(batch.ids['bind-a'])); assert.ok(service.store.memoryRow(batch.ids['bind-b']), 'no deletion before re-preview');
    assert.equal(service.legacyBatches(scope).items.find((b) => b.id === batch.batchId).status, 'applied');
    const next = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(next.ok, true); assert.equal(next.counts.deletable, 1); assert.equal(next.blocked[0].reason, 'locked-after-import');
    const applied = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(next) });
    assert.equal(applied.ok, true); assert.equal(applied.removedCount, 1); assert.equal(applied.status, 'partially-undone');
    assert.ok(service.store.memoryRow(batch.ids['bind-a']));
  } finally { cleanup(service, root); }
});

test('round4 P0: unlocking after preview expands range and invalidates confirmation', () => {
  const root = mkroot('expand'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['expand-a', 'expand-b']);
    service.setLocked(scope, batch.ids['expand-a'], true);
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true); assert.equal(preview.counts.deletable, 1); assert.equal(preview.counts.blocked, 1);
    service.setLocked(scope, batch.ids['expand-a'], false);
    const stale = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) });
    assert.equal(stale.ok, false); assert.equal(stale.code, 'undo-preview-stale');
    assert.ok(service.store.memoryRow(batch.ids['expand-a'])); assert.ok(service.store.memoryRow(batch.ids['expand-b']));
    const next = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(next.counts.deletable, 2);
    const applied = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(next) });
    assert.equal(applied.ok, true); assert.equal(applied.status, 'undone');
  } finally { cleanup(service, root); }
});

test('round4 P0: missing/wrong/replayed confirmation tokens never delete out of band', async () => {
  const root = mkroot('token'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['token-a']);
    assert.equal(service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true }).code, 'undo-preview-required');
    let preview = service.legacyUndoPreview(scope, batch.batchId);
    const wrong = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, undoPreviewId: preview.undoPreviewId, undoConfirmationToken: 'wrong' });
    assert.equal(wrong.code, 'undo-confirmation-token-invalid');
    const wrongScope = service.legacyUndoApply({ ...scope, workspaceId: 'ws-b' }, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) });
    assert.equal(wrongScope.code, 'undo-preview-scope-mismatch');
    assert.ok(service.store.memoryRow(batch.ids['token-a']), 'failed tokens must not delete');
    const [first, second] = await Promise.all([
      Promise.resolve().then(() => service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) })),
      Promise.resolve().then(() => service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) })),
    ]);
    assert.equal([first.ok, second.ok].sort().join(','), 'false,true', 'only one concurrent confirmation may use the preview');
    assert.equal([first.code, second.code].includes('undo-preview-used'), true);
  } finally { cleanup(service, root); }
});

test('round4 P1: relations to a protected batch item block clean peers transitively and preserve the relation', () => {
  const root = mkroot('deps'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['dep-a', 'dep-b', 'dep-c']);
    service.setLocked(scope, batch.ids['dep-a'], true);
    addRelation(service.store, batch.ids['dep-a'], batch.ids['dep-b']);
    addRelation(service.store, batch.ids['dep-b'], batch.ids['dep-c']);
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true);
    const blocked = Object.fromEntries(preview.blocked.map((x) => [x.externalId, x]));
    assert.equal(blocked['dep-a'].reason, 'locked-after-import');
    assert.equal(blocked['dep-b'].reason, 'depended-by-protected-batch-item');
    assert.equal(blocked['dep-c'].reason, 'depended-by-protected-batch-item');
    assert.equal(preview.counts.deletable, 0);
    const held = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) });
    assert.equal(held.status, 'undo-blocked');
    for (const id of Object.values(batch.ids)) assert.ok(service.store.memoryRow(id));
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM relations WHERE id LIKE ?').get('rel-%').n, 2, 'relations must not be deleted');
    // With no protected member every batch item may be deleted together, including their internal relations.
    service.setLocked(scope, batch.ids['dep-a'], false);
    const allClean = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(allClean.ok, true); assert.equal(allClean.counts.deletable, 3); assert.equal(allClean.counts.blocked, 0);
    const done = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(allClean) });
    assert.equal(done.ok, true); assert.equal(done.status, 'undone');
  } finally { cleanup(service, root); }
});

test('round5 P0 race: unlocking B after service range validation cannot expand the confirmed set', () => {
  const root = mkroot('race-unlock'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  const other = openHMemoryStore({ rootDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['race-u-a', 'race-u-b']); const a = batch.ids['race-u-a']; const b = batch.ids['race-u-b'];
    service.setLocked(scope, b, true);
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.counts.deletable, 1); assert.equal(preview.counts.blocked, 1);
    const originalMemoryRow = service.store.memoryRow.bind(service.store); let calls = 0; let toggled = false;
    service.store.memoryRow = (id) => { const row = originalMemoryRow(id); calls += 1;
      if (calls === 2 && !toggled) { toggled = true; assert.equal(other.setMemoryLocked({ memoryId: b, actor: 'ws-a', locked: false }).ok, true); }
      return row; };
    let result;
    try { result = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) }); }
    finally { service.store.memoryRow = originalMemoryRow; }
    assert.equal(toggled, true, 'second independent SQLite connection must have unlocked B between validation and adapter check');
    assert.equal(result.ok, false); assert.equal(result.code, 'undo-preview-stale');
    assert.ok(service.store.memoryRow(a)); assert.ok(service.store.memoryRow(b), 'the confirmed set {A} must never be expanded to delete B');
  } finally { other.close(); cleanup(service, root); }
});

test('round5 P0 reverse lock: locking B after validation must invalidate preview instead of deleting the remaining A', () => {
  const root = mkroot('race-lock'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  const other = openHMemoryStore({ rootDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['race-l-a', 'race-l-b']); const a = batch.ids['race-l-a']; const b = batch.ids['race-l-b'];
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.counts.deletable, 2);
    const originalMemoryRow = service.store.memoryRow.bind(service.store); let calls = 0; let toggled = false;
    service.store.memoryRow = (id) => { const row = originalMemoryRow(id); calls += 1;
      if (calls === 2 && !toggled) { toggled = true; assert.equal(other.setMemoryLocked({ memoryId: b, actor: 'ws-a', locked: true }).ok, true); }
      return row; };
    let result;
    try { result = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) }); }
    finally { service.store.memoryRow = originalMemoryRow; }
    assert.equal(toggled, true);
    assert.equal(result.ok, false); assert.equal(result.code, 'undo-preview-stale');
    assert.ok(service.store.memoryRow(a), 'range shrink must require re-preview, not delete A');
    assert.ok(service.store.memoryRow(b));
  } finally { other.close(); cleanup(service, root); }
});

test('round5 P0: BEGIN IMMEDIATE recheck blocks a second SQLite connection write until undo commits', () => {
  const root = mkroot('race-tx'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  const other = openHMemoryStore({ rootDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['race-tx-a', 'race-tx-b']); const a = batch.ids['race-tx-a']; const b = batch.ids['race-tx-b'];
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    const originalDelete = service.store.deleteMemory.bind(service.store); let probed = false; let probe = null;
    service.store.deleteMemory = (opts) => { if (!probed) { probed = true; other.db.exec('PRAGMA busy_timeout=0');
        try { const r = other.setMemoryLocked({ memoryId: b, actor: 'ws-a', locked: true }); probe = r.ok ? 'write-succeeded' : 'write-rejected'; }
        catch { probe = 'write-error'; } }
      return originalDelete(opts); };
    let result;
    try { result = service.legacyUndoApply(scope, { batchId: batch.batchId, confirm: true, ...undoPayload(preview) }); }
    finally { service.store.deleteMemory = originalDelete; }
    assert.equal(probed, true);
    assert.notEqual(probe, 'write-succeeded', 'second connection must not write between in-transaction recheck and delete');
    assert.equal(result.ok, true); assert.equal(result.status, 'undone');
    assert.equal(service.store.memoryRow(a), null); assert.equal(service.store.memoryRow(b), null);
  } finally { other.close(); cleanup(service, root); }
});
