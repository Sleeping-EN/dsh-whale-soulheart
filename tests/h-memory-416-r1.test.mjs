import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h416-r1-${label}-`)); }
const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };

function legacyItem(id, text) {
  return { id, text, kind: '印象', ts: Date.parse('2026-05-01T00:00:00.000Z'), heat: 2,
    emotion: [{ tag: '正向', w: 0.8 }], boosts: 1, createdAt: Date.parse('2026-05-02T00:00:00.000Z'),
    who: '合成人物甲', pinned: false, weight: 0.8 };
}
function importLegacy(service, items) {
  const raw = JSON.stringify(items);
  const preview = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'r1-synthetic' });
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
  return applied;
}
function correct(service, memoryId, content) {
  const preview = service.correctPreview(OWNER, memoryId, { content });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.correctApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('R1-01: 128 imported memories, correcting one after takeover is shown in the restore preview and retained', () => {
  const root = mkroot('128');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    const items = Array.from({ length: 128 }, (_, index) => legacyItem(`r1-128-${index}`, `合成 R1 旧档 ${index} 原始正文`));
    importLegacy(service, items);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    const imported = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='r1-128-64'").get();
    assert.ok(imported, 'imported item missing');
    correct(service, imported.memory_id, '合成 R1 旧档 64 在 H 中独有的修正正文');
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const preview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.hOnlyCount, 1, `expected only the corrected imported memory, got ${JSON.stringify(preview.hOnlyChanges)}`);
    const change = preview.hOnlyChanges[0];
    assert.equal(change.memoryId, imported.memory_id);
    assert.equal(change.change, 'modified');
    assert.ok(change.changedFields.includes('content'));
    assert.equal(change.contentBefore, '合成 R1 旧档 64 原始正文');
    assert.equal(change.contentAfter, '合成 R1 旧档 64 在 H 中独有的修正正文');
    assert.ok(preview.basis, 'restore preview must explain its comparison basis');
    const restored = h.providerRestoreApply(OWNER, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal(service.store.memoryRow(imported.memory_id).content, '合成 R1 旧档 64 在 H 中独有的修正正文',
      'restore keeps the H-only correction');
    assert.equal(service.store.memoryRow(imported.memory_id).status, 'active');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('R1-01: new, modified, archived, reverted and mixed H increments are compared with the takeover baseline', () => {
  const root = mkroot('mixed');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    importLegacy(service, [
      legacyItem('r1-a', '合成 R1 A 原始正文'),
      legacyItem('r1-b', '合成 R1 B 原始正文'),
      legacyItem('r1-c', '合成 R1 C 原始正文'),
    ]);
    const rows = new Map(service.store.db.prepare('SELECT external_id,memory_id FROM legacy_items').all()
      .map((row) => [row.external_id, row.memory_id]));
    const revertible = service.addCandidate(OWNER, { content: '合成 R1 可撤销修改的基线记忆' });
    assert.equal(service.confirm(OWNER, revertible.memoryId).ok, true);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    // New memory after takeover.
    const added = service.addCandidate(OWNER, { content: '合成 R1 新增独有记忆' });
    assert.equal(service.confirm(OWNER, added.memoryId).ok, true);
    // Modified imported memory.
    clock.t += 1000;
    correct(service, rows.get('r1-a'), '合成 R1 A 修正后的独有正文');
    // Corrected then changed back to the baseline: no outstanding semantic delta.
    clock.t += 1000;
    correct(service, revertible.memoryId, '合成 R1 可撤销修改的暂存正文');
    clock.t += 1000;
    correct(service, revertible.memoryId, '合成 R1 可撤销修改的基线记忆');
    // Archived imported memory.
    clock.t += 1000;
    assert.equal(service.archive(OWNER, rows.get('r1-c'), true).ok, true);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const preview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const byId = new Map(preview.hOnlyChanges.map((item) => [item.memoryId, item]));
    assert.equal(byId.get(added.memoryId)?.change, 'added');
    assert.equal(byId.get(rows.get('r1-a'))?.change, 'modified');
    assert.ok(byId.get(rows.get('r1-a'))?.changedFields.includes('content'));
    assert.equal(byId.get(rows.get('r1-c'))?.change, 'archived');
    assert.ok(byId.get(rows.get('r1-c'))?.changedFields.includes('status'));
    assert.equal(byId.has(rows.get('r1-b')), false, 'untouched imported memory is not a delta');
    assert.equal(byId.has(revertible.memoryId), false,
      `reverted live content has no outstanding baseline delta: ${JSON.stringify(byId.get(revertible.memoryId))}`);
    assert.equal(preview.hOnlyCount, 3, JSON.stringify(preview.hOnlyChanges));
    assert.ok(preview.basis);
    const restored = h.providerRestoreApply(OWNER, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal(service.store.memoryRow(added.memoryId).status, 'active');
    assert.equal(service.store.memoryRow(rows.get('r1-a')).content, '合成 R1 A 修正后的独有正文');
    assert.equal(service.store.memoryRow(revertible.memoryId).content, '合成 R1 可撤销修改的基线记忆');
    assert.equal(service.store.memoryRow(rows.get('r1-c')).status, 'archived');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('R1-02: changing content after a restore preview invalidates the old confirmation; re-preview, replay and expiry are controlled', () => {
  const root = mkroot('stale');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const base = service.addCandidate(OWNER, { content: '合成 R1 恢复基线记忆' });
    assert.equal(service.confirm(OWNER, base.memoryId).ok, true);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    takeover(service);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const hOnly = service.addCandidate(OWNER, { content: '合成 R1 恢复预览里的新增记忆' });
    assert.equal(service.confirm(OWNER, hOnly.memoryId).ok, true);
    const stalePreview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(stalePreview.ok, true, JSON.stringify(stalePreview));
    correct(service, hOnly.memoryId, '合成 R1 预览后又被修改的正文');
    const stale = h.providerRestoreApply(OWNER, {
      previewId: stalePreview.previewId, confirmationToken: stalePreview.confirmationToken, confirm: true,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'restore-preview-stale-repreview-required', JSON.stringify(stale));
    assert.equal(stale.requiresRepreview, true);
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart', 'the old confirmation must not switch primary');
    assert.equal(service.store.memoryRow(base.memoryId).content, '合成 R1 恢复基线记忆');
    const freshPreview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(freshPreview.ok, true, JSON.stringify(freshPreview));
    assert.equal(freshPreview.hOnlyCount, 1);
    assert.equal(freshPreview.hOnlyChanges[0].contentAfter, '合成 R1 预览后又被修改的正文');
    const fresh = h.providerRestoreApply(OWNER, {
      previewId: freshPreview.previewId, confirmationToken: freshPreview.confirmationToken, confirm: true,
    });
    assert.equal(fresh.ok, true, JSON.stringify(fresh));
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine');
    const replay = h.providerRestoreApply(OWNER, {
      previewId: freshPreview.previewId, confirmationToken: freshPreview.confirmationToken, confirm: true,
    });
    assert.equal(replay.ok, false);
    assert.ok(['preview-not-found', 'preview-used'].includes(replay.code));
    // A fresh takeover, then an expired restore preview, leaves H primary.
    takeover(service);
    const expiring = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(expiring.ok, true, JSON.stringify(expiring));
    clock.t += 11 * 60 * 1000;
    const expired = h.providerRestoreApply(OWNER, {
      previewId: expiring.previewId, confirmationToken: expiring.confirmationToken, confirm: true,
    });
    assert.equal(expired.ok, false);
    assert.equal(expired.code, 'preview-expired');
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart');
    const afterExpiry = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(afterExpiry.ok, true, JSON.stringify(afterExpiry));
    assert.equal(h.providerRestoreApply(OWNER, {
      previewId: afterExpiry.previewId, confirmationToken: afterExpiry.confirmationToken, confirm: true,
    }).ok, true);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('R1-03: takeover preview rechecks provider state, copies, scope and primary; stale confirmations require a new preview', () => {
  const root = mkroot('takeover-stale');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const base = service.addCandidate(OWNER, { content: '合成 R1 接管基线记忆' });
    assert.equal(service.confirm(OWNER, base.memoryId).ok, true);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    assert.equal(h.providerStatus(OWNER).stateSource, 'owner-manual-declaration');
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    // 1) Provider becomes restored after the preview.
    const providerPreview = h.takeoverPreview(OWNER);
    assert.equal(providerPreview.ok, true, JSON.stringify(providerPreview));
    assert.equal(providerPreview.stateSource, 'owner-manual-declaration');
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const providerStale = h.takeoverApply(OWNER, {
      previewId: providerPreview.previewId, confirmationToken: providerPreview.confirmationToken, confirm: true,
    });
    assert.equal(providerStale.ok, false);
    assert.equal(providerStale.code, 'provider-state-changed-repreview-required', JSON.stringify(providerStale));
    assert.equal(h.providerStatus(OWNER).primaryWrite, null,
      'observing an external provider never selects it; the workspace stays undecided until an explicit selection');
    assert.equal(h.providerStatus(OWNER).primarySelection.state, 'undecided');
    // Re-preview while restored and complete a normal takeover.
    takeover(service);
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart');
    // Return primary to the external provider for the next case.
    const restoreToExternal = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(restoreToExternal.ok, true, JSON.stringify(restoreToExternal));
    assert.equal(h.providerRestoreApply(OWNER, {
      previewId: restoreToExternal.previewId, confirmationToken: restoreToExternal.confirmationToken, confirm: true,
    }).ok, true);
    // 2) A new/confirmed H memory changes usable copies after the preview.
    const copiesPreview = h.takeoverPreview(OWNER);
    assert.equal(copiesPreview.ok, true, JSON.stringify(copiesPreview));
    const extra = service.addCandidate(OWNER, { content: '合成 R1 接管预览后新增的副本' });
    assert.equal(service.confirm(OWNER, extra.memoryId).ok, true);
    const copiesStale = h.takeoverApply(OWNER, {
      previewId: copiesPreview.previewId, confirmationToken: copiesPreview.confirmationToken, confirm: true,
    });
    assert.equal(copiesStale.ok, false);
    assert.equal(copiesStale.code, 'copies-changed-repreview-required', JSON.stringify(copiesStale));
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine');
    // 3) Uncovered scope changes while the provider status stays the same.
    const scopePreview = h.takeoverPreview(OWNER);
    assert.equal(scopePreview.ok, true, JSON.stringify(scopePreview));
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored', uncoveredScope: '合成 R1 新覆盖范围' });
    const scopeStale = h.takeoverApply(OWNER, {
      previewId: scopePreview.previewId, confirmationToken: scopePreview.confirmationToken, confirm: true,
    });
    assert.equal(scopeStale.ok, false);
    assert.equal(scopeStale.code, 'provider-scope-changed-repreview-required', JSON.stringify(scopeStale));
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine');
    // 4) The primary source changes (authorized preauth switch) after the preview.
    const primaryPreview = h.takeoverPreview(OWNER);
    assert.equal(primaryPreview.ok, true, JSON.stringify(primaryPreview));
    const preauth = h.preauthorizeTakeover(OWNER, { confirm: true });
    assert.equal(preauth.ok, true, JSON.stringify(preauth));
    const observedDown = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(observedDown.takeover?.performed, true);
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart');
    const primaryStale = h.takeoverApply(OWNER, {
      previewId: primaryPreview.previewId, confirmationToken: primaryPreview.confirmationToken, confirm: true,
    });
    assert.equal(primaryStale.ok, false);
    assert.equal(primaryStale.code, 'primary-changed-repreview-required', JSON.stringify(primaryStale));
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});
