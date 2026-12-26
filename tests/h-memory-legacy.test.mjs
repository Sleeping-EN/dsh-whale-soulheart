import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { parseLegacyCopy, planLegacyImport, commitLegacyImport } from '../src/host/h-memory-legacy-adapter.js';
import { openHMemoryStore } from '../src/host/h-memory-store.js';

const NOW0 = Date.parse('2026-12-27T02:00:00+08:00');
const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-legacy-${label}-`)); }
function item(id, text, extra = {}) {
  return { id, text, kind: '对话', ts: Date.parse('2026-05-01T00:00:00+08:00'), heat: 2,
    emotion: [{ tag: '平静', w: 0.8 }], boosts: 3, createdAt: Date.parse('2026-05-02T00:00:00+08:00'), who: '小鱼', ...extra };
}
function api(items, total = items.length, extra = {}) { return JSON.stringify({ ok: true, data: { total, items, ...extra } }); }
function digest(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }

test('PA2 legacy API copy: mixed bad items, exact vs changed vs other-library ID, file change and token checks, preview zero-write', () => {
  const root = mkroot('preview'); const clock = { t: NOW0 }; const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const seed = service.addCandidate(scope, { content: '旧库第一条 苹果 周报偏好' }); service.confirm(scope, seed.memoryId);
    const beforeCount = service.view(scope).summary.counts.all;
    const items = [item('old-1', '旧库第一条 苹果 周报偏好'), item('old-1', '同批次重复 ID 应逐项拒绝'), item('old-2', '旧库第二条 桂花茶'),
      item('bad-heat', '坏项 热茶', { heat: 9 }), { id: 'bad-missing', text: '缺失字段' }, item('future', '未来时间提示', { ts: NOW0 + 10 * 86400000 })];
    const raw = api(items); const rawDigest = digest(raw);
    const preview = service.previewLegacy(scope, { rawText: raw, sourceLibraryId: 'lib-a' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.previewOnly, true);
    assert.equal(preview.adapterId, 'dsh-memory-engine-json-copy');
    assert.equal(preview.policyVersion, 1);
    assert.equal(preview.fileDigest, rawDigest);
    assert.ok(preview.confirmationToken.length > 20 && preview.expiresAtUtcMs > NOW0);
    assert.equal(preview.counts.valid, 3, 'bad-heat, missing fields and duplicate ID are rejected individually');
    assert.equal(preview.counts.invalid, 3);
    assert.equal(preview.counts.new, 3);
    assert.equal(preview.items.find((x) => x.index === 0).status, 'new');
    assert.equal(preview.items.find((x) => x.index === 1).status, 'invalid');
    assert.equal(preview.items.find((x) => x.index === 3).codes.includes('invalid-heat'), true);
    assert.equal(preview.items.find((x) => x.index === 5).warnings.includes('time-anomaly'), true);
    assert.ok(preview.items[0].suggestions.length >= 1, 'fuzzy similarity is suggestion only');
    assert.equal(service.view(scope).summary.counts.all, beforeCount, 'preview writes nothing');
    const rawDigestAfter = digest(raw); assert.equal(rawDigestAfter, rawDigest, 'the chosen source copy is not modified');

    let bad = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: 'wrong', rawText: raw, confirm: true });
    assert.equal(bad.code, 'confirmation-token-invalid');
    bad = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false, rawText: raw });
    assert.equal(bad.code, 'confirmation-required');
    bad = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw + ' ' });
    assert.equal(bad.code, 'file-changed-repreview-required');
    assert.equal(service.view(scope).summary.counts.all, beforeCount);
    const applied = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.imported, 3);
    assert.equal(service.view(scope).summary.counts.all, beforeCount + 3);
    assert.equal(service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw }).code, 'preview-not-found');
    const hits = service.search(scope, { query: '桂花茶' }).items;
    assert.equal(hits.length, 1);
    assert.equal(hits[0].memory.origin_kind, 'imported');
    assert.equal(hits[0].memory.epistemic, 'observed');
    const detail = service.detail(scope, hits[0].memory.id);
    assert.equal(detail.evidence[0].content, '旧库第二条 桂花茶');
    assert.equal(detail.evidence[0].sourceKind, 'legacy-json-copy');
    const leg = service.store.db.prepare('SELECT * FROM legacy_items WHERE external_id=?').get('old-2');
    const meta = JSON.parse(leg.external_metadata);
    assert.equal(meta.heat, 2); assert.equal(meta.boosts, 3); assert.equal(meta.emotion[0].tag, '平静');
    assert.equal(service.store.memoryRow(leg.memory_id).recall_weight, 0.5, 'old weight/boosts are not imported as H strength');
    assert.equal(service.store.memoryRow(leg.memory_id).confidence, 'low');

    const again = service.previewLegacy(scope, { rawText: raw, sourceLibraryId: 'lib-a' });
    assert.equal(again.ok, true);
    assert.equal(again.counts.duplicate, 3, 'all three imported valid IDs are exact duplicates now');
    const changed = api([item('old-1', '旧库第一条 内容已经变化'), item('old-3', '旧库第三条 新内容')]);
    const changedPreview = service.previewLegacy(scope, { rawText: changed, sourceLibraryId: 'lib-a' });
    assert.equal(changedPreview.items.find((x) => x.externalId === 'old-1').status, 'changed');
    assert.equal(changedPreview.items.find((x) => x.externalId === 'old-3').status, 'new');
    const otherLib = service.previewLegacy(scope, { rawText: api([item('old-1', '另一来源库相同的 ID')]), sourceLibraryId: 'lib-b' });
    assert.equal(otherLib.items[0].status, 'new');
    assert.deepEqual(otherLib.items[0].otherLibrarySameId, ['lib-a']);
    const arrayCopy = JSON.stringify([item('arr-1', '数组副本格式 茶叶')]);
    const arrPreview = service.previewLegacy(scope, { rawText: arrayCopy, sourceLibraryId: 'lib-arr' });
    assert.equal(arrPreview.ok, true); assert.equal(arrPreview.format, 'store-read-array-v1');
    const countMismatch = service.previewLegacy(scope, { rawText: api([item('count-1', '数量不符')], 2) });
    assert.equal(countMismatch.ok, false); assert.equal(countMismatch.code, 'legacy-preview-blocked');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA2 atomic import rolls back on injected fault and can be retried; undo keeps edited items', () => {
  const root = mkroot('undo'); const clock = { t: NOW0 }; const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const raw = api([item('u-1', '撤销测试 雏菊'), item('u-2', '撤销测试 松果')]);
    const parsed = parseLegacyCopy(raw, { now: clock.t }); assert.equal(parsed.ok, true);
    const plan = planLegacyImport(service.store, parsed, { workspaceId: 'ws-a', sourceLibraryId: 'lib-u', targetAudience: ['owner'], now: clock.t });
    assert.equal(plan.ok, true);
    const failed = commitLegacyImport(service.store, plan, { actor: 'ws-a', now: clock.t, faultAfterImportRows: 1 });
    assert.equal(failed.ok, false); assert.equal(failed.code, 'import-failed-rolled-back');
    assert.equal(service.view(scope).summary.counts.all, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM legacy_batches').get().n, 0, 'no partial batch');

    const preview = service.previewLegacy(scope, { rawText: raw, sourceLibraryId: 'lib-u' });
    const applied = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(applied.ok, true); assert.equal(applied.imported, 2);
    const items = service.view(scope).items;
    const one = items.find((x) => x.kind); // any imported id, choose the matching detail below
    const detail = service.detail(scope, service.store.db.prepare('SELECT memory_id FROM legacy_items WHERE external_id=?').get('u-1').memory_id);
    const corrected = service.correct(scope, detail.memory.id, { content: '撤销测试 雏菊 已被我修改' });
    assert.equal(corrected.ok, true);
    const undo = service.legacyUndoPreview(scope, applied.batchId);
    assert.equal(undo.ok, true);
    assert.equal(undo.counts.imported, 2);
    assert.equal(undo.counts.blocked, 1, 'edited item is retained for review');
    assert.equal(undo.blocked[0].reason, 'edited-after-import');
    const undone = service.legacyUndoApply(scope, { batchId: applied.batchId, confirm: true,
      undoPreviewId: undo.undoPreviewId, undoConfirmationToken: undo.undoConfirmationToken });
    assert.equal(undone.ok, true);
    assert.equal(undone.removedCount, 1);
    assert.equal(undone.status, 'partially-undone');
    assert.equal(service.search(scope, { query: '松果' }).items.length, 0, 'unmodified exclusive item is undone');
    assert.equal(service.search(scope, { query: '已被我修改' }).items.length, 1, 'edited item remains');
    const batches = service.legacyBatches(scope);
    assert.equal(batches.ok, true);
    assert.equal(batches.items.find((b) => b.id === applied.batchId).status, 'partially-undone');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA2 preview token binds workspace and expires; expiry requires a new preview', () => {
  const root = mkroot('expiry'); const clock = { t: NOW0 }; const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const raw = api([item('exp-1', '过期测试 竹叶')]);
    const preview = service.previewLegacy(scope, { rawText: raw, sourceLibraryId: 'lib-exp' });
    assert.equal(preview.ok, true);
    const wrongScope = service.applyLegacy({ ...scope, workspaceId: 'ws-b' }, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(wrongScope.code, 'preview-scope-mismatch');
    assert.equal(service.view(scope).summary.counts.all, 0);
    clock.t += 10 * 60 * 1000 + 1;
    const expired = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(expired.code, 'preview-expired');
    assert.equal(service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw }).code, 'preview-not-found');
    assert.equal(service.view(scope).summary.counts.all, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA2 hard process exit inside the import transaction leaves zero rows and the copy can be retried', () => {
  const root = mkroot('crash'); const raw = api([item('crash-1', '原子崩溃测试 雪松'), item('crash-2', '原子崩溃测试 苔藓')]);
  const repoRoot = fileURLToPath(new URL('../', import.meta.url));
  const storeUrl = pathToFileURL(path.join(repoRoot, 'src', 'host', 'h-memory-store.js')).href;
  const adapterUrl = pathToFileURL(path.join(repoRoot, 'src', 'host', 'h-memory-legacy-adapter.js')).href;
  const childFile = path.join(root, 'crash-child.mjs');
  const child = `import { openHMemoryStore } from ${JSON.stringify(storeUrl)};
import { parseLegacyCopy, planLegacyImport, commitLegacyImport } from ${JSON.stringify(adapterUrl)};
const root = process.argv[2]; const raw = ${JSON.stringify(raw)}; const now = ${NOW0};
const store = openHMemoryStore({ rootDir: root, now: () => now });
const parsed = parseLegacyCopy(raw, { now }); const plan = planLegacyImport(store, parsed, { workspaceId: 'ws-a', sourceLibraryId: 'lib-crash', targetAudience: ['owner'], now });
commitLegacyImport(store, plan, { actor: 'ws-a', now, afterRowInserted: () => process.exit(77) });
process.exit(99);`;
  fs.writeFileSync(childFile, child, 'utf8');
  let service;
  try {
    const childRun = spawnSync(process.execPath, [childFile, root], { encoding: 'utf8', timeout: 30000 });
    assert.equal(childRun.status, 77, `child should hard-exit inside insert: ${childRun.stderr}`);
    service = openHMemoryStore({ rootDir: root, now: () => NOW0 });
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0, 'no partial memories after process exit');
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM legacy_batches').get().n, 0, 'no partial batch after process exit');
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM legacy_items').get().n, 0);
    const parsed = parseLegacyCopy(raw, { now: NOW0 });
    const plan = planLegacyImport(service, parsed, { workspaceId: 'ws-a', sourceLibraryId: 'lib-crash', targetAudience: ['owner'], now: NOW0 });
    const retried = commitLegacyImport(service, plan, { actor: 'ws-a', now: NOW0 });
    assert.equal(retried.ok, true, JSON.stringify(retried));
    assert.equal(retried.imported, 2);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '雪松' }).items.length, 1);
  } finally { try { service?.close(); } catch {} fs.rmSync(root, { recursive: true, force: true }); }
});
