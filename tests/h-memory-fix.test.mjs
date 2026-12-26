import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { openHMemoryStore } from '../src/host/h-memory-store.js';
import { createSoulheartHMemoryTools } from '../src/host/h-memory-tools.js';
import { growthSuggestionCandidates, verificationAssessment } from '../src/core/h-memory-extensions.js';

const NOW0 = Date.parse('2026-12-27T03:00:00+08:00');
const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-fix-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }
function legacyItem(id, text) { return { id, text, kind: '对话', ts: NOW0 - 86400000, heat: 2, emotion: [], boosts: 1, createdAt: NOW0 - 86400000 }; }
function importItems(service, ids) {
  const rawText = JSON.stringify({ ok: true, data: { total: ids.length, items: ids.map((id) => legacyItem(id, `撤销安全合成 ${id}`)) } });
  const preview = service.previewLegacy(scope, { rawText, sourceLibraryId: 'lib-undo' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.applyLegacy(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const rows = service.store.db.prepare('SELECT external_id,memory_id,source_id FROM legacy_items WHERE batch_id=? ORDER BY id').all(applied.batchId);
  return { rawText, batchId: applied.batchId, ids: Object.fromEntries(rows.map((r) => [r.external_id, r.memory_id])), rows };
}
function guardFile(root) { const p = path.join(root, 'tombstone-guard.json'); return { path: p, read() { return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } }; }
function undoWithPreview(service, batchId, preview) {
  assert.equal(typeof preview?.undoPreviewId, 'string');
  return service.legacyUndoApply(scope, { batchId, confirm: true, undoPreviewId: preview.undoPreviewId, undoConfirmationToken: preview.undoConfirmationToken });
}

test('undo hardening: lock blocks deletion and clearing the lock allows safe retry', () => {
  const root = mkroot('lock'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['lock-1']); const memoryId = batch.ids['lock-1'];
    assert.equal(service.setLocked(scope, memoryId, true).ok, true);
    let preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true);
    assert.equal(preview.counts.deletable, 0);
    assert.equal(preview.blocked[0].reason, 'locked-after-import');
    let undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.status, 'undo-blocked');
    assert.equal(undo.removedCount, 0);
    assert.ok(service.store.memoryRow(memoryId), 'locked record must not be deleted');
    preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true, 'undo-blocked batches must be safe to preview again');
    assert.equal(preview.blocked[0].reason, 'locked-after-import');
    assert.equal(service.setLocked(scope, memoryId, false).ok, true);
    preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.counts.deletable, 1, 'unlocking resolves the conflict and permits retry');
    undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.ok, true); assert.equal(undo.status, 'undone');
    assert.equal(service.store.memoryRow(memoryId), null);
  } finally { cleanup(service, root); }
});

test('undo hardening: partial undo retries after one conflict is cleared', () => {
  const root = mkroot('partial'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['partial-1', 'partial-2']);
    const lockedId = batch.ids['partial-1']; const cleanId = batch.ids['partial-2'];
    service.setLocked(scope, lockedId, true);
    let preview = service.legacyUndoPreview(scope, batch.batchId);
    let undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.status, 'partially-undone'); assert.equal(undo.removedCount, 1);
    assert.equal(service.store.memoryRow(cleanId), null);
    assert.ok(service.store.memoryRow(lockedId));
    preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true, 'partially-undone batches must be safe to preview again');
    assert.equal(preview.counts.imported, 1); assert.equal(preview.blocked[0].reason, 'locked-after-import');
    service.setLocked(scope, lockedId, false);
    preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.counts.deletable, 1);
    undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.ok, true); assert.equal(undo.status, 'undone');
    assert.equal(service.store.memoryRow(lockedId), null);
  } finally { cleanup(service, root); }
});

test('undo hardening: reinforcement blocks until all active reinforcements are revoked', () => {
  const root = mkroot('reinforce'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['rf-1']); const memoryId = batch.ids['rf-1'];
    const boosted = service.reinforce(scope, memoryId, { evidenceEventId: 'undo-evidence-1', confirm: true });
    assert.equal(boosted.ok, true);
    let preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true); assert.equal(preview.counts.deletable, 0);
    assert.equal(preview.blocked[0].reason, 'reinforced-after-import');
    let undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.status, 'undo-blocked'); assert.ok(service.store.memoryRow(memoryId));
    assert.equal(service.revokeReinforcement(scope, boosted.eventId).ok, true);
    preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.counts.deletable, 1, 'revoking active reinforcement resolves the conflict');
    undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.ok, true); assert.equal(undo.status, 'undone');
  } finally { cleanup(service, root); }
});

test('undo hardening: versions, metadata and marks after import are reported without blocking safe retry', () => {
  const root = mkroot('versionmeta'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['vm-1', 'vm-2', 'vm-3']);
    service.correct(scope, batch.ids['vm-2'], { content: '撤销安全合成 vm-2 已被纠正' });
    service.store.db.prepare('UPDATE memories SET importance=? WHERE id=?').run('core', batch.ids['vm-3']);
    service.store.setMemoryMark({ memoryId: batch.ids['vm-3'], actor: 'ws-a', mark: 'important' });
    const preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true);
    assert.equal(preview.counts.deletable, 1, 'clean vm-1 remains undoable');
    const byExt = Object.fromEntries(preview.blocked.map((x) => [x.externalId, x]));
    assert.equal(byExt['vm-1'], undefined, 'only changed entries should be blocked; clean vm-1 remains undoable');
    assert.equal(preview.counts.deletable, 1, 'clean vm-1 remains undoable');
    // vm-2: content was corrected; retain the legacy reason for old callers and add reasons.
    assert.equal(byExt['vm-2']?.reason, 'edited-after-import');
    assert.ok(byExt['vm-2'].reasons.includes('versions-changed-after-import'));
    // vm-3: direct metadata edit plus a mark; both must be visible.
    assert.ok(byExt['vm-3'].reasons.includes('metadata-changed-after-import'));
    assert.ok(byExt['vm-3'].reasons.includes('marks-changed-after-import'));
    let undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.ok, true); assert.equal(undo.removedCount, 1);
    assert.equal(undo.status, 'partially-undone');
    assert.ok(service.store.memoryRow(batch.ids['vm-2']));
    assert.ok(service.store.memoryRow(batch.ids['vm-3']));
    const retry = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(retry.ok, true, 'partially-undone must be retryable');
    assert.equal(retry.counts.imported, 2); assert.equal(retry.counts.deletable, 0);
  } finally { cleanup(service, root); }
});

test('undo hardening: recovering a crash after deletion before legacy_items update finishes the batch', () => {
  const root = mkroot('crashundo'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['crash-u1', 'crash-u2']);
    const first = batch.ids['crash-u1']; const second = batch.ids['crash-u2'];
    const removed = service.store.deleteMemory({ memoryId: first, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'simulated-crash-after-delete' });
    assert.equal(removed.ok, true);
    let preview = service.legacyUndoPreview(scope, batch.batchId);
    assert.equal(preview.ok, true);
    assert.equal(preview.counts.alreadyRemoved, 1);
    assert.equal(preview.counts.deletable, 1);
    assert.equal(preview.counts.blocked, 0);
    const undo = undoWithPreview(service, batch.batchId, preview);
    assert.equal(undo.ok, true); assert.equal(undo.status, 'undone');
    assert.equal(undo.removedCount, 1); assert.equal(undo.alreadyRemovedCount, 1);
    assert.equal(service.store.memoryRow(second), null);
    assert.equal(service.legacyBatches(scope).items.find((b) => b.id === batch.batchId).status, 'undone');
  } finally { cleanup(service, root); }
});

test('guard failure consistency: guard write failure rolls back the memory deletion', () => {
  const root = mkroot('guardwrite'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const added = service.addCandidate(scope, { content: 'guard 写失败回滚' }); const id = added.memoryId;
    service.store.faults.failNextGuardWrite = true;
    assert.throws(() => service.store.deleteMemory({ memoryId: id, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'fault' }), /injected-guard-write-failure/);
    assert.ok(service.store.memoryRow(id), 'memory must still exist after guard failure');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM tombstones WHERE object_id=?').get(id).n, 0);
    const g = guardFile(root).read(); assert.equal(g?.memory?.includes(id) ?? false, false);
    assert.equal(service.store.deleteMemory({ memoryId: id, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'retry' }).ok, true);
    assert.ok(guardFile(root).read().memory.includes(id));
  } finally { cleanup(service, root); }
});

test('guard failure consistency: database commit failure leaves no guard tombstone or pending residue', () => {
  const root = mkroot('guardcommit'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const added = service.addCandidate(scope, { content: 'guard 提交失败回滚' }); const id = added.memoryId;
    service.store.faults.failNextDbCommit = true;
    assert.throws(() => service.store.deleteMemory({ memoryId: id, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'fault' }), /injected-db-commit-failure/);
    assert.ok(service.store.memoryRow(id));
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM tombstones WHERE object_id=?').get(id).n, 0);
    const g = guardFile(root).read(); assert.equal(g?.memory?.includes(id) ?? false, false); assert.equal(Boolean(g?.pending), false);
    assert.equal(service.store.deleteMemory({ memoryId: id, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'retry' }).ok, true);
  } finally { cleanup(service, root); }
});

test('guard failure consistency: a crash after DB commit retains pending guard and recovers it on reopen', () => {
  const root = mkroot('guardpending'); let service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const added = service.addCandidate(scope, { content: 'guard 待确认事务恢复' }); const id = added.memoryId;
    service.store.faults.failNextGuardFinalizeWrite = true;
    const deleted = service.store.deleteMemory({ memoryId: id, actor: 'ws-a', confirm: true, purgeSourceCopies: true, reason: 'fault-finalize' });
    assert.equal(deleted.ok, true);
    const pending = guardFile(root).read();
    assert.ok(pending.pending, 'commit succeeded but guard finalization was interrupted');
    assert.equal(pending.memory.includes(id), false, 'committed set is not finalized yet');
    service.close(); service = null;
    const reopened = openHMemoryStore({ rootDir: root, now: () => NOW0 });
    try {
      const recovered = guardFile(root).read();
      assert.equal(Boolean(recovered.pending), false, 'reopen must promote/recover pending guard entries');
      assert.ok(recovered.memory.includes(id), 'promoted tombstone remains even after a later restore');
    } finally { reopened.close(); }
  } finally { cleanup(service, root); }
});

test('V09 no-auto-delete boundary: simulated time, minimum weight, capacity full, rebuild and restart preserve everything', () => {
  const root = mkroot('v09'); const clock = { t: NOW0 }; let service = createHMemoryService({ dataDir: root, capacity: 2, now: () => clock.t });
  try {
    const a = service.addCandidate(scope, { content: 'V09 保留甲 枫叶' }); service.confirm(scope, a.memoryId);
    const b = service.addCandidate(scope, { content: 'V09 保留乙 橡树' }); service.confirm(scope, b.memoryId);
    const before = [a.memoryId, b.memoryId].map((id) => ({ id, content: service.store.memoryRow(id).content,
      weight: service.store.memoryRow(id).recall_weight, versions: service.store.getHistory({ memoryId: id, actor: 'ws-a' }).versions.length }));
    service.store.db.prepare('UPDATE memories SET recall_weight=? WHERE id IN (?,?)').run(0.01, a.memoryId, b.memoryId);
    clock.t += 400 * 86400000;
    const extra = service.addCandidate(scope, { content: 'V09 容量不足不应写入 杉木' });
    assert.equal(extra.ok, false); assert.equal(extra.code, 'memory-capacity-full');
    const search = service.search(scope, { query: '枫叶' });
    assert.equal(search.items.length, 1); assert.equal(search.items[0].memory.id, a.memoryId);
    assert.equal(service.view(scope).summary.counts.all, 2);
    assert.equal(service.rebuildIndex(scope).ok, true);
    service.close();
    service = createHMemoryService({ dataDir: root, capacity: 2, now: () => clock.t });
    for (const item of before) {
      assert.equal(service.store.memoryRow(item.id).content, item.content);
      assert.equal(service.store.memoryRow(item.id).recall_weight, 0.01, 'expiry/time/rebuild must not expire-delete or rewrite weight');
      assert.equal(service.store.getHistory({ memoryId: item.id, actor: 'ws-a' }).versions.length, item.versions);
    }
    assert.equal(service.view(scope).summary.counts.all, 2, 'capacity failure must not delete existing memories');
    assert.equal(typeof service.organize, 'undefined', 'no organize/compaction feature is implemented or claimed in this round');
  } finally { cleanup(service, root); }
});

test('REF-01: a grant revoked while a tool awaits workspace resolution cannot read', async () => {
  const root = mkroot('ref01'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const added = service.addCandidate(scope, { content: 'REF01 等待期间撤权 紫藤', audience: ['session:s-a'] }); service.confirm(scope, added.memoryId);
    const grant = service.grant(scope, { subjectId: 'agent:s-a', actions: ['read', 'context'], purposes: ['check'] });
    const tools = createSoulheartHMemoryTools({ hMemory: service, moodWorkspaces: { forSession: async () => { service.revokeGrant(scope, grant.grantId); return { id: 'ws-a' }; } } });
    const search = tools.definitions.find((d) => d.name === 'soulheart_h_memory_search');
    const denied = await search.execute({ query: 'REF01', purpose: 'check' }, { agent: { session: { id: 's-a' } } });
    assert.equal(denied.code, 'not-authorized');
  } finally { cleanup(service, root); }
});

test('REF-02: do_not_infer still permits direct query but removes derived fuzzy suggestions', () => {
  const root = mkroot('ref02'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const added = service.addCandidate(scope, { content: 'REF02 不可推断 向日葵' }); service.confirm(scope, added.memoryId);
    assert.equal(service.store.canInfer(added.memoryId), true);
    service.store.setMemoryMark({ memoryId: added.memoryId, actor: 'ws-a', mark: 'do_not_infer' });
    assert.equal(service.store.canInfer(added.memoryId), false);
    assert.equal(service.search(scope, { query: '向日葵' }).items.length, 1, 'original text remains directly queryable');
    const raw = JSON.stringify({ ok: true, data: { total: 1, items: [legacyItem('ref02-new', 'REF02 不可推断 向日葵')] } });
    const preview = service.previewLegacy(scope, { rawText: raw, sourceLibraryId: 'lib-ref02' });
    assert.equal(preview.ok, true);
    assert.equal(preview.items[0].suggestions.length, 0, 'do_not_infer cannot enter derived suggestions');
  } finally { cleanup(service, root); }
});

test('REF-03/05: imported low-confidence memory stays low-confidence through read/reinforce and confirmation does not verify it', () => {
  const root = mkroot('ref03'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['ref03-1']); const id = batch.ids['ref03-1'];
    let m = service.store.memoryRow(id);
    assert.equal(m.confidence, 'low'); assert.equal(m.epistemic, 'observed'); assert.equal(m.verification, 'imported-legacy');
    service.search(scope, { query: 'ref03-1' });
    assert.equal(service.confirm(scope, id).code, 'candidate-required');
    const boost = service.reinforce(scope, id, { evidenceEventId: 'ref03-evidence', confirm: true });
    assert.equal(boost.ok, true);
    m = service.store.memoryRow(id);
    assert.equal(m.confidence, 'low'); assert.equal(m.epistemic, 'observed');
    service.correct(scope, id, { content: 'REF03 用户明确纠正后仍旧低可信？' });
    m = service.store.memoryRow(id);
    assert.equal(m.confidence, 'low', 'content correction without explicit confidence must not promote a low-confidence import to verified fact');
    assert.notEqual(m.confidence, 'confirmed');
  } finally { cleanup(service, root); }
});

test('REF-06 impact-based verification: high-impact low-confidence is flagged without changing confidence, explicit confirmation clears it', () => {
  const root = mkroot('ref06-impact'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const batch = importItems(service, ['ref06-1']); const id = batch.ids['ref06-1'];
    let brief = service.verificationBrief(scope, id);
    assert.equal(brief.ok, true); assert.equal(brief.impactLevel, 'ordinary'); assert.equal(brief.needsExplicitVerification, false);
    assert.equal(brief.confidence, 'low'); assert.equal(brief.confidenceChanged, false);
    service.correct(scope, id, { content: service.store.memoryRow(id).content, importance: 'important' });
    brief = service.verificationBrief(scope, id);
    assert.equal(brief.impactLevel, 'high'); assert.equal(brief.needsExplicitVerification, true);
    assert.equal(brief.confidence, 'low', 'impact-only must not raise confidence');
    service.correct(scope, id, { content: 'REF06 按影响核实 已由用户明确确认', confidence: 'confirmed' });
    brief = service.verificationBrief(scope, id);
    assert.equal(brief.verified, true); assert.equal(brief.needsExplicitVerification, false); assert.equal(brief.confidenceChanged, false);
    assert.equal(verificationAssessment({ id: 'inferred-1', importance: 'core', confidence: 'confirmed', epistemic: 'inferred' }).needsExplicitVerification, true);
  } finally { cleanup(service, root); }
});

test('REF-07 knowledge and growth boundary: reference_only knowledge is separated from experience search, review and growth suggestions', () => {
  const root = mkroot('ref06'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const ex = service.addCandidate(scope, { content: 'REF06 同行文 桂花树', kind: 'preference' }); service.confirm(scope, ex.memoryId);
    const ref = service.addCandidate(scope, { content: 'REF06 同行文 桂花树', kind: 'fact' }); service.confirm(scope, ref.memoryId);
    assert.equal(service.store.setMemoryMark({ memoryId: ref.memoryId, actor: 'ws-a', mark: 'reference_only' }).ok, true);
    assert.equal(service.search(scope, { query: '桂花树' }).items.some((x) => x.memory.id === ref.memoryId), false, 'experience search excludes reference-only knowledge');
    assert.equal(service.search(scope, { query: '桂花树' }).items.some((x) => x.memory.id === ex.memoryId), true);
    assert.equal(service.search(scope, { query: '桂花树', includeReferences: true }).items.length, 2);
    assert.equal(service.store.listReviewCandidates({ actor: 'ws-a', scopeId: 'ws-a' }).items.some((x) => x.id === ref.memoryId), false);
    assert.equal(service.store.canInfer(ref.memoryId), false, 'reference-only knowledge is not an experience inference input');
    const suggestions = growthSuggestionCandidates([{ id: 'r1', status: 'active', kind: 'preference', content: '参考', marks: ['reference_only'] }]);
    assert.equal(suggestions.length, 0);
  } finally { cleanup(service, root); }
});

test('permission separation (non-REF supporting boundary): read/context grants do not grant persist or write; persist is a separate grant action', () => {
  const root = mkroot('ref07'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    const readGrant = service.grant(scope, { subjectId: 'agent:s-a', actions: ['read', 'context'], purposes: ['query'] });
    assert.equal(readGrant.ok, true);
    assert.equal(service.store.hasPermission('agent:s-a', 'ws-a', 'read', 'query'), true);
    assert.equal(service.store.hasPermission('agent:s-a', 'ws-a', 'context', 'query'), true);
    assert.equal(service.store.hasPermission('agent:s-a', 'ws-a', 'persist', 'query'), false);
    assert.equal(service.store.hasPermission('agent:s-a', 'ws-a', 'write', 'query'), false);
    assert.equal(service.store.hasPermission('agent:s-a', 'ws-a', 'delete', 'query'), false);
    const persistGrant = service.grant(scope, { subjectId: 'agent:s-b', actions: ['persist'], purposes: ['query'] });
    assert.equal(persistGrant.ok, true);
    assert.equal(service.store.hasPermission('agent:s-b', 'ws-a', 'persist', 'query'), true);
    assert.equal(service.store.hasPermission('agent:s-b', 'ws-a', 'read', 'query'), false);
  } finally { cleanup(service, root); }
});

test('REF-08 knowledge base is fully optional: core works with none; reference metadata stays metadata and is portable', () => {
  const root = mkroot('ref08'); const service = createHMemoryService({ dataDir: root, now: () => NOW0 });
  try {
    assert.equal(service.listReferences(scope).items.length, 0);
    const core = service.addCandidate(scope, { content: 'REF08 无可选知识库时经验记忆仍可用 松风' }); service.confirm(scope, core.memoryId);
    assert.equal(service.search(scope, { query: '松风' }).items.length, 1, 'no optional knowledge base required for core memory');
    const reserved = service.registerReference(scope, { title: 'REF08 合成参考资料', locator: 'synthetic://ref08', digest: 'sha256:synthetic', note: 'metadata only' });
    assert.equal(reserved.ok, true); assert.equal(reserved.contentStored, false);
    const list = service.listReferences(scope);
    assert.equal(list.ok, true); assert.equal(list.items.length, 1);
    assert.equal(list.items[0].title, 'REF08 合成参考资料');
    assert.equal(service.view(scope).summary.counts.all, 1, 'reference metadata must not appear as an extra experience memory');
    const pkg = service.exportScope(scope).package;
    assert.equal(pkg.tables.referenceSources.length, 1);
    const dstRoot = mkroot('ref08dst'); const dst = createHMemoryService({ dataDir: dstRoot, now: () => NOW0 });
    try {
      assert.equal(dst.importApply(scope, pkg, { confirm: true, acknowledgeSnapshotRisk: true }).ok, true);
      assert.equal(dst.listReferences(scope).items[0].title, 'REF08 合成参考资料');
      assert.equal(dst.view(scope).summary.counts.all, 1);
    } finally { cleanup(dst, dstRoot); }
  } finally { cleanup(service, root); }
});
