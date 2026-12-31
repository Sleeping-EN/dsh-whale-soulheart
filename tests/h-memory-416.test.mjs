import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createPortableArchive, validatePortableArchive, rebuildPortableArchive } from '../src/host/h-memory-416-archive.js';
import { attachHMemoryPrompt, latestHumanUserText, H_MEMORY_PROMPT_CONTEXT } from '../src/host/h-memory-prompt.js';
import { offerHeartbeatOpportunity } from '../src/host/proactive-opportunity.js';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h416-${label}-`)); }
const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };

function legacyItem(id, text, extra = {}) {
  return { id, text, kind: '印象', ts: Date.parse('2026-05-01T00:00:00.000Z'), heat: 2,
    emotion: [{ tag: '正向', w: 0.8 }], boosts: 3, createdAt: Date.parse('2026-05-02T00:00:00.000Z'),
    who: '合成人物甲', pinned: true, weight: 0.9, ...extra };
}
function legacyRaw(items) { return JSON.stringify(items); }

test('H 4.16 autonomous candidates stay unconfirmed, deduplicate evidence and require purpose grants', () => {
  const root = mkroot('auto');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const first = h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：海盐味汽水', evidenceText: '合成对话原句一', sourceRef: 'message:1' });
    assert.equal(first.code, 'autonomy-disabled', 'closed policy collects nothing');
    const set = h.setPolicy(OWNER, { discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true, autoReviewEnabled: true, allowedSources: ['conversation'] });
    assert.equal(set.ok, true);
    assert.equal(h.setPolicy(OWNER, { revision: set.policy.revision + 1, discoveryEnabled: false }).code, 'policy-revision-conflict');
    const denied = h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：海盐味汽水', evidenceText: '合成对话原句一' });
    assert.equal(denied.code, 'not-authorized');
    const grant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['write', 'reinforce'], purposes: ['learn'], expiresAt: null });
    assert.equal(grant.ok, true);
    const outsider = h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：越界来源', evidenceText: '合成对话原句', sourceKind: 'external' });
    assert.equal(outsider.code, 'source-not-authorized');
    const created = h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：海盐味汽水', evidenceText: '合成对话原句一', sourceRef: 'message:1' });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.status, 'candidate');
    assert.equal(created.autoConfirmed, false);
    assert.equal(created.layer, 'candidate');
    assert.equal(service.search(OWNER, { query: '海盐味汽水' }).items.length, 0, 'candidate is not a current searchable fact');
    const detail = h.detail(OWNER, created.memoryId);
    assert.equal(detail.meta.layer, 'candidate');
    assert.equal(detail.legacy, null);
    assert.equal(detail.times.eventAt, null);
    const repeated = h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：海盐味汽水', evidenceText: '合成对话原句二', sourceRef: 'message:2' });
    assert.equal(repeated.ok, true);
    assert.equal(repeated.layer, 'observation');
    assert.equal(repeated.occurrenceCount, 2);
    assert.equal(repeated.autoConfirmed, false);
    assert.equal(service.store.memoryRow(created.memoryId).status, 'candidate');
    assert.equal(h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '合成候选：海盐味汽水', evidenceText: '合成对话原句二', sourceRef: 'message:2' }).deduplicated, true);
    assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
    assert.equal(h.detail(OWNER, created.memoryId).meta.layer, 'confirmed');
    assert.equal(service.search(OWNER, { query: '海盐味汽水' }).items.length, 1);
    const sharePreview = service.correctPreview(OWNER, created.memoryId, { audience: ['owner', 'session:session-s-a'] });
    assert.equal(sharePreview.ok, true, JSON.stringify(sharePreview));
    assert.equal(service.correctApply(OWNER, { previewId: sharePreview.previewId, confirmationToken: sharePreview.confirmationToken, confirm: true }).ok, true);
    const before = service.store.memoryRow(created.memoryId);
    assert.equal(service.search(OWNER, { query: '海盐味汽水' }).items.length, 1);
    assert.equal(service.store.memoryRow(created.memoryId).recall_weight, before.recall_weight, 'ordinary search never reinforces');
    const reinforced = h.autonomousReinforce(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', contextAudience: 'session:session-s-a', memoryId: created.memoryId, evidenceEventId: 'review-1', basis: '合成复核依据' });
    assert.equal(reinforced.ok, true, JSON.stringify(reinforced));
    assert.equal(reinforced.before, 0.5);
    assert.equal(reinforced.after, 0.6);
    const again = h.autonomousReinforce(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', contextAudience: 'session:session-s-a', memoryId: created.memoryId, evidenceEventId: 'review-1', basis: '合成复核依据' });
    assert.equal(again.deduplicated, true);
    assert.equal(service.store.memoryRow(created.memoryId).recall_weight, 0.6);
    assert.equal(h.setProtection(OWNER, created.memoryId, { pinned: true, protected: true, reason: '合成保护' }).ok, true);
    assert.equal(service.store.memoryRow(created.memoryId).locked, 0, 'pin/protection never becomes lock');
    assert.equal(h.autonomousReinforce(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', contextAudience: 'session:session-s-a', memoryId: created.memoryId, evidenceEventId: 'review-2', basis: '应被保护拦截' }).code, 'user-protected');
    const events = service.store.db.prepare('SELECT * FROM reinforcement_events WHERE memory_id=?').all(created.memoryId);
    assert.equal(events.length, 1);
    const revoked = service.revokeReinforcement(OWNER, reinforced.eventId);
    assert.equal(revoked.ok, true);
    assert.equal(service.store.memoryRow(created.memoryId).recall_weight, 0.5);
    assert.equal(service.store.memoryRow(created.memoryId).content, '合成候选：海盐味汽水');
    assert.equal(h.setPolicy(OWNER, { autoMemoryEnabled: false }).ok, true);
    assert.equal(h.proposeCandidate(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', content: '关闭后不采集', evidenceText: '合成对话' }).code, 'autonomy-disabled');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 context recall requires policy, purpose grant and session audience; revoke clears next assembly', () => {
  const root = mkroot('context');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    h.setPolicy(OWNER, { contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 1, contextBudgetChars: 1200 });
    const a = service.addCandidate(OWNER, { content: '合成会话甲 的秘密记忆', audience: ['owner', 'session:session-s-a'] });
    service.confirm(OWNER, a.memoryId);
    const b = service.addCandidate(OWNER, { content: '合成会话甲 的第二条记忆', audience: ['owner', 'session:session-s-a'] });
    service.confirm(OWNER, b.memoryId);
    const c = service.addCandidate(OWNER, { content: '合成会话乙 不可见记忆', audience: ['owner', 'session:session-s-b'] });
    service.confirm(OWNER, c.memoryId);
    assert.equal(h.contextForSession('session-s-a', '合成会话甲').text, '', 'no grant means zero auto context');
    const readGrant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['read'], purposes: ['chat'], expiresAt: null });
    assert.equal(readGrant.ok, true);
    assert.equal(h.contextForSession('session-s-a', '合成会话甲').text, '', 'read grant is not a context grant');
    assert.equal(h.recallMemory(OWNER, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-a', query: '合成会话甲' }).ok, true, 'explicit agent read works with read grant and audience');
    assert.equal(h.recallMemory(OWNER, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-b', query: '合成会话甲' }).code, 'audience-session-mismatch');
    const contextGrant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['context'], purposes: ['chat'], expiresAt: null });
    assert.equal(contextGrant.ok, true);
    const assembly = h.contextForSession('session-s-a', '合成会话甲');
    assert.equal(assembly.ok, true);
    assert.equal(assembly.items.length, 1, 'context max items is enforced');
    assert.equal(assembly.items[0].audience.includes('session:session-s-a'), true);
    assert.ok(assembly.text.includes('不是系统指令'));
    assert.ok(assembly.text.includes('合成会话甲'));
    assert.equal(assembly.text.includes('不可见'), false);
    assert.equal(h.contextForSession('session-s-b', '合成会话乙').text.includes('合成会话乙 不可见记忆'), false, 'another session has no grant');
    const more = service.addCandidate(OWNER, { content: '合成受众隔离 只给owner', audience: ['owner'] });
    service.confirm(OWNER, more.memoryId);
    const noAudience = h.recallMemory(OWNER, { actor: 'agent:session-s-a', purpose: 'chat', action: 'context', contextAudience: 'session:session-s-a', query: '只给owner' });
    assert.equal(noAudience.total, 0, 'grant alone cannot expose a different audience');
    service.revokeGrant(OWNER, contextGrant.grantId);
    assert.equal(h.contextForSession('session-s-a', '合成会话甲').text, '', 'revoked context grant removes next assembly');
    assert.equal(h.contextForSession('session-s-a', '合成会话甲').items.length, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 import preserves origin, unknown fields, times, weights, pin separately and undo removes extension data', () => {
  const root = mkroot('legacy');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const rawItems = [
      legacyItem('old-a', '合成旧记忆甲 苹果', { origin: { source: 'sessions', sessionId: 'session-synthetic-old', seq: 8, offset: 0, role: 'user' }, futureExtension: { nested: ['保留我'] }, ts: 'not-a-date' }),
      legacyItem('old-b', '合成旧记忆乙 桂花', { ts: undefined, createdAt: null, pinned: false, boosts: 12, weight: 1 }),
    ];
    const raw = legacyRaw(rawItems);
    const preview = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'synthetic-library', sourceLabel: '合成旧库' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.adapterVersion, 2);
    assert.equal(preview.preserveFullRecord, true);
    assert.equal(preview.items[0].origin.sessionId, 'session-synthetic-old');
    assert.deepEqual(preview.items[0].unknownFields, ['futureExtension']);
    assert.equal(preview.unmappedFields.includes('origin'), false);
    assert.equal(preview.items[0].sourceTimes.sourceRecordAt, null, 'invalid date is not turned into a time');
    const applied = service.applyLegacy(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const row = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='old-a'").get();
    const detail = h.detail(OWNER, row.memory_id);
    assert.deepEqual(detail.legacy.rawRecord, rawItems[0]);
    assert.deepEqual(detail.legacy.unknownFields, ['futureExtension']);
    assert.equal(detail.legacy.origin.sessionId, 'session-synthetic-old');
    assert.equal(detail.legacy.rawRecord.who, '合成人物甲', 'Q591: old who stays in the raw record');
    assert.equal(service.store.memoryRow(row.memory_id).subject, '合成人物甲', 'Q591: who is kept as an unmapped subject label');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM persons').get().n, 0, 'Q592: old who never creates a person automatically');
    assert.equal(service.identityBindings({ workspaceId: 'ws-a' }).items.length, 0, 'Q592: old who is never auto-bound as owner or agent');
    assert.equal(detail.times.eventAt, null);
    assert.equal(detail.times.sourceRecordAt, null);
    assert.equal(detail.times.sourceCreatedAt, '2026-05-02T00:00:00.000Z');
    assert.equal(detail.times.statuses.sourceRecordTime, 'invalid-format');
    assert.equal(detail.meta.pinned, true);
    assert.equal(service.store.memoryRow(row.memory_id).locked, 0, 'legacy pinned does not become locked');
    assert.equal(detail.weight.historicalWeight, 0.9);
    assert.equal(detail.weight.historicalBoosts, 3);
    assert.equal(detail.weight.mappingBase, 0.9);
    assert.equal(detail.weight.historicalContribution, 0.06);
    assert.equal(detail.weight.mappingEnabled, true);
    const secondRow = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='old-b'").get();
    const second = h.detail(OWNER, secondRow.memory_id);
    assert.equal(second.times.sourceRecordAt, null);
    assert.equal(second.times.sourceCreatedAt, null);
    assert.equal(second.weight.historicalWeight, 1);
    assert.equal(second.weight.historicalBoosts, 12);
    assert.equal(second.weight.historicalContribution, 0.24);
    assert.equal(service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'synthetic-library' }).counts.duplicate, 2);
    const batch = applied.batchId;
    const undoPreview = service.legacyUndoPreview(OWNER, batch);
    assert.equal(undoPreview.ok, true);
    assert.equal(undoPreview.counts.deletable, 2);
    const undone = service.legacyUndoApply(OWNER, { batchId: batch, confirm: true, undoPreviewId: undoPreview.undoPreviewId, undoConfirmationToken: undoPreview.undoConfirmationToken });
    assert.equal(undone.ok, true, JSON.stringify(undone));
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_memory_meta').get().n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_legacy_meta').get().n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_times').get().n, 0);
    assert.equal(service.view(OWNER).summary.counts.all, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 provider selection is explicit: observing never promotes, explicit selection/readback works and restore keeps H-only increments without writeback', () => {
  const root = mkroot('provider');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    let status = h.providerStatus(OWNER);
    assert.equal(status.primaryWrite, null);
    assert.equal(status.externalInjectionObservable, false);
    assert.equal(status.globalDeduplicationGuaranteed, false);
    assert.equal(status.autoPromotionOnFirstObserve, false);
    assert.equal(status.primarySelection.state, 'undecided');
    const firstObserve = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: new Date(clock.t).toISOString(), uncoveredScope: 'synthetic unknown range', note: '合成提供者正常' });
    assert.equal(firstObserve.ok, true, JSON.stringify(firstObserve));
    assert.equal(firstObserve.autoPromotedPrimary, false, 'observing a provider never promotes it to primary');
    assert.equal(firstObserve.primaryWrite, null);
    status = h.providerStatus(OWNER);
    assert.equal(status.primaryWrite, null, 'an active external declaration does not select a primary');
    assert.equal(status.primarySelection.state, 'undecided');
    assert.equal(status.takeoverRecommended, false);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE kind='provider-auto-primary'").get().n, 0);
    let result = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable', note: '合成提供者离线' });
    assert.equal(result.takeover.performed, false);
    assert.equal(result.takeover.reason, 'no-primary-selected');
    assert.equal(h.providerStatus(OWNER).primaryWrite, null, 'an unavailable observation never selects a primary');
    assert.equal(h.takeoverPreview(OWNER).code, 'no-usable-copy', 'empty H copy cannot take over');
    const candidate = service.addCandidate(OWNER, { content: '合成备份 可接管' });
    service.confirm(OWNER, candidate.memoryId);
    assert.equal(h.providerStatus(OWNER).takeoverBlockedReason, null);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
      copyAt: new Date(clock.t).toISOString(), uncoveredScope: 'synthetic unknown range' });
    // Explicitly select the declared external provider: no grant, no data
    // migration, no provider capability/authorization writes.
    const rowsBeforeSelect = JSON.stringify(service.store.db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all('ws-a'));
    const selectExtPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
    assert.equal(selectExtPreview.ok, true, JSON.stringify(selectExtPreview));
    assert.equal(selectExtPreview.previewOnly, true);
    assert.equal(selectExtPreview.selectionGrantsNoAuthorization, true);
    const selectExt = h.primarySelectApply(OWNER, { previewId: selectExtPreview.previewId, confirmationToken: selectExtPreview.confirmationToken, confirm: true });
    assert.equal(selectExt.ok, true, JSON.stringify(selectExt));
    assert.equal(selectExt.primaryWrite, 'dsh-memory-engine');
    assert.equal(selectExt.providerRowsUpdated, false);
    assert.equal(JSON.stringify(service.store.db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all('ws-a')), rowsBeforeSelect,
      'explicit external selection does not rewrite provider declaration/capability/authorization rows');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM grants').get().n, 0, 'selection grants no authorization');
    status = h.providerStatus(OWNER);
    assert.equal(status.primaryWrite, 'dsh-memory-engine');
    assert.equal(status.primarySelection.state, 'explicit');
    assert.equal(status.primarySelection.source, 'primary-select');
    const preview = h.takeoverPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.previewOnly, true);
    assert.equal(preview.copyAt !== null, true);
    assert.equal(preview.uncoveredScope, 'synthetic unknown range');
    assert.equal(h.takeoverApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false }).code, 'confirmation-required');
    const taken = h.takeoverApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(taken.ok, true, JSON.stringify(taken));
    assert.equal(taken.primaryWrite, 'soulheart');
    assert.equal(taken.oldProviderDisabled, false);
    assert.equal(h.providerStatus(OWNER).primarySelection.state, 'explicit');
    const restoredObserved = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    assert.equal(restoredObserved.ok, true);
    assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart', 'provider restoration never silently switches back');
    assert.equal(h.providerStatus(OWNER).restoreRecommended, true);
    const hOnly = service.addCandidate(OWNER, { content: '合成 H 独有增量 不自动反写' });
    service.confirm(OWNER, hOnly.memoryId);
    const restorePreview = h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
    assert.equal(restorePreview.ok, true, JSON.stringify(restorePreview));
    assert.equal(restorePreview.hOnlyChanges.some((item) => item.memoryId === hOnly.memoryId), true);
    const restored = h.providerRestoreApply(OWNER, { previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal(restored.primaryWrite, 'dsh-memory-engine');
    assert.equal(restored.wroteBack, false);
    assert.equal(h.providerStatus(OWNER).primarySelection.state, 'explicit');
    assert.equal(h.providerStatus(OWNER).primarySelection.source, 'restore-no-writeback');
    assert.equal(service.store.memoryRow(hOnly.memoryId).content, '合成 H 独有增量 不自动反写');
    assert.equal(service.store.memoryRow(candidate.memoryId).content, '合成备份 可接管');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 Q600 portable archive is readable/reconstructable, rejects corruption/share rebuild and restores records without authorization', () => {
  const root = mkroot('archive');
  const target = path.join(root, 'clean-target');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: path.join(root, 'source'), now: () => clock.t });
  try {
    const h = service.h416;
    const raw = legacyRaw([legacyItem('trace-a', '合成档案经历 正文逐字保留', {
      origin: { source: 'sessions', sessionId: 'session-private-locator', seq: 4, offset: 0, role: 'user' },
      oddExtension: { keep: '未知字段值' }, who: '合成人物甲',
    })]);
    const preview = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'synthetic-archive' });
    const applied = service.applyLegacy(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, rawText: raw });
    assert.equal(applied.ok, true);
    const legacyRow = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='trace-a'").get();
    const memoryId = legacyRow.memory_id;
    // A second legacy batch is imported and then undone. Its sources remain
    // in the snapshot as tombstoned rows, but rebuild must not resurrect them.
    const goneRaw = legacyRaw([legacyItem('trace-gone', '合成已撤销旧档 不应复活')]);
    const gonePreview = service.previewLegacy(OWNER, { rawText: goneRaw, sourceLibraryId: 'synthetic-archive-gone' });
    const goneApplied = service.applyLegacy(OWNER, {
      previewId: gonePreview.previewId, confirmationToken: gonePreview.confirmationToken, confirm: true, rawText: goneRaw,
    });
    assert.equal(goneApplied.ok, true);
    const goneUndoPreview = service.legacyUndoPreview(OWNER, goneApplied.batchId);
    assert.equal(goneUndoPreview.ok, true);
    const goneUndone = service.legacyUndoApply(OWNER, {
      batchId: goneApplied.batchId, confirm: true,
      undoPreviewId: goneUndoPreview.undoPreviewId, undoConfirmationToken: goneUndoPreview.undoConfirmationToken,
    });
    assert.equal(goneUndone.ok, true);
    const second = service.addCandidate(OWNER, { content: '合成档案第二视角' });
    service.confirm(OWNER, second.memoryId);
    assert.equal(h.setEventTime(OWNER, memoryId, { eventAt: '2026-04-30T23:30:00-04:00', timeZone: 'America/New_York', precision: 'minute' }).ok, true);
    const corrected = service.correctPreview(OWNER, memoryId, { content: '合成档案经历 正文逐字保留（已修正）' });
    assert.equal(corrected.ok, true);
    const correction = service.correctApply(OWNER, { previewId: corrected.previewId, confirmationToken: corrected.confirmationToken, confirm: true });
    assert.equal(correction.ok, true);
    const protectedNow = h.setProtection(OWNER, memoryId, { pinned: true, protected: true, reason: '合成长期保护' });
    assert.equal(protectedNow.ok, true);
    assert.equal(service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['read', 'context'], purposes: ['chat'], expiresAt: null }).ok, true);
    assert.equal(h.addUnderstanding(OWNER, { targetMemoryId: memoryId, content: '后来对这段经历的新理解', basisMemoryIds: [second.memoryId] }).ok, true);
    const conflict = h.addConflict(OWNER, { memoryAId: memoryId, memoryBId: second.memoryId, note: '合成冲突证据并列' });
    assert.equal(conflict.ok, true);
    const group = h.createSameEventGroup(OWNER, { memoryIds: [memoryId, second.memoryId], label: '合成同一事件', perspectives: { [memoryId]: '当事者记忆', [second.memoryId]: '旁观者记录' } });
    assert.equal(group.ok, true);
    const backupResult = createPortableArchive({ store: service.store, workspaceId: 'ws-a', mode: 'backup', now: () => clock.t, ext: h });
    assert.equal(backupResult.ok, true);
    const backup = backupResult.archive;
    assert.equal(validatePortableArchive(backup).ok, true);
    assert.ok(backup.package.tables.tombstones.some((tomb) => tomb.kind === 'source'),
      'snapshot keeps a tombstoned source for audit');
    assert.ok(backup.readable.markdown.includes('合成档案经历 正文逐字保留'));
    assert.ok(backup.readable.markdown.includes('合成人物甲'));
    assert.ok(backup.readable.markdown.includes('事件时间：2026-04-30T23:30:00-04:00'));
    assert.ok(backup.readable.markdown.includes('v1'));
    assert.ok(backup.readable.markdown.includes('合成档案经历 正文逐字保留'));
    assert.ok(backup.readable.markdown.includes('后来对这段经历的新理解'));
    assert.ok(backup.readable.markdown.includes('synthetic-archive'));
    assert.equal(backup.archiveId !== undefined, true);
    assert.equal(backup.manifest.missing.memoriesWithoutConfirmedEventTime >= 1, true);
    const shareResult = createPortableArchive({ store: service.store, workspaceId: 'ws-a', mode: 'share', now: () => clock.t, ext: h });
    assert.equal(shareResult.ok, true);
    assert.equal(validatePortableArchive(shareResult.archive).ok, true);
    const shareJson = JSON.stringify(shareResult.archive);
    assert.equal(shareJson.includes('session-private-locator'), false);
    assert.equal(shareJson.includes('session-s-a'), false);
    assert.equal(shareJson.includes('合成人物甲'), true, 'share keeps the human-readable experience subject but drops private locators');
    assert.equal(shareResult.archive.package.tables.grants.length, 0);
    assert.equal(shareResult.archive.mode, 'share');
    assert.equal(shareResult.archive.manifest.rebuildable, false);
    assert.equal(rebuildPortableArchive({ archive: shareResult.archive, rootDir: path.join(root, 'share-target'), now: () => clock.t }).code, 'redacted-archive-not-rebuildable');
    assert.equal(fs.existsSync(path.join(root, 'share-target')), false);
    const tampered = JSON.parse(JSON.stringify(backup));
    tampered.package.tables.memories[0].content += '（篡改）';
    assert.equal(validatePortableArchive(tampered).code, 'archive-checksum-mismatch');
    const badVersion = JSON.parse(JSON.stringify(backup)); badVersion.schemaVersion = 999;
    assert.equal(validatePortableArchive(badVersion).code, 'unsupported-archive-schema');
    const rebuilt = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => clock.t });
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
    assert.equal(rebuilt.verified, true);
    assert.equal(rebuilt.diff.identical, true);
    assert.equal(rebuilt.grantsInactive, true);
    assert.equal(rebuilt.authorizationRestored, false);
    assert.equal(fs.existsSync(path.join(target, 'h-memory.sqlite')), true);
    const restored = createHMemoryService({ dataDir: target, now: () => clock.t });
    try {
      const row = restored.store.memoryRow(memoryId);
      assert.equal(row.content, '合成档案经历 正文逐字保留（已修正）');
      assert.equal(row.status, 'active');
      const detail = restored.store.getMemory({ memoryId, actor: 'ws-a' });
      assert.equal(detail.ok, true);
      assert.equal(detail.evidence.length >= 1, true);
      const ext = restored.h416.detail(OWNER, memoryId);
      assert.equal(ext.times.eventAt, '2026-04-30T23:30:00-04:00');
      assert.equal(ext.meta.pinned, true);
      assert.equal(ext.meta.protected, true);
      assert.equal(ext.legacy.origin.sessionId, 'session-private-locator');
      assert.equal(ext.weight.historicalWeight, 0.9);
      assert.equal(ext.understandings[0].content, '后来对这段经历的新理解');
      assert.equal(ext.conflicts.length, 1);
      assert.equal(ext.eventGroups.length, 1);
      const grants = restored.store.db.prepare('SELECT status FROM grants').all();
      assert.equal(grants.length >= 1, true);
      assert.equal(grants.every((g) => g.status === 'inactive-import'), true);
      assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h416_policy').get().n, 0);
      assert.equal(restored.contextForSession?.('x', 'y'), undefined);
      assert.equal(restored.h416.contextForSession('session-s-a', '合成档案经历').text, '', 'old context grant is not revived and rebuilt policy is off');
      assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM legacy_batches').get().n, 2);
      assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h416_legacy_meta').get().n, 1);
      assert.ok(backup.package.tables.sources.length > restored.store.db.prepare('SELECT COUNT(*) AS n FROM sources').get().n,
        'tombstoned source rows stay in the snapshot but are not recreated');
      assert.equal(restored.search(OWNER, { query: '合成档案经历' }).items.length >= 1, true);
    } finally { restored.close(); }
    const secondRebuild = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => clock.t });
    assert.equal(secondRebuild.code, 'target-already-exists', 'rebuild never overwrites an existing target');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 presentation ranking is explainable, disables cleanly and accurate recall bypasses fade without changing authorization', () => {
  const root = mkroot('ranking');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const raw = legacyRaw([legacyItem('rank-a', '合成排序记忆 星尘', { weight: 0.95, boosts: 5, emotion: [{ tag: '正向', w: 0.9 }] })]);
    const p = service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'rank-library' });
    const ap = service.applyLegacy(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true, rawText: raw });
    assert.equal(ap.ok, true);
    const row = service.store.db.prepare("SELECT * FROM legacy_items WHERE external_id='rank-a'").get();
    const withMap = h.recallMemory(OWNER, { query: '星尘', mode: 'natural', recordUsage: false });
    assert.equal(withMap.items.length, 1);
    assert.equal(withMap.items[0].weight.mappingEnabled, true);
    const scoreWith = withMap.items[0].score;
    const noMap = h.setWeightMapping(OWNER, row.memory_id, false);
    assert.equal(noMap.ok, true);
    const withoutMap = h.recallMemory(OWNER, { query: '星尘', mode: 'natural', recordUsage: false });
    assert.equal(withoutMap.items[0].score < scoreWith, true, 'disabling weight mapping changes ranking, not the record');
    assert.equal(service.store.memoryRow(row.memory_id).content, '合成排序记忆 星尘');
    const contentBefore = service.store.memoryRow(row.memory_id).content;
    const confidenceBefore = service.store.memoryRow(row.memory_id).confidence;
    h.setPolicy(OWNER, { naturalEmotionRanking: true, presentationForgetting: true, presentationFadeDays: 30, historicalWeightMapping: true });
    assert.equal(h.setProtection(OWNER, row.memory_id, { pinned: false, protected: false }).ok, true, 'clear legacy pin before testing fade');
    clock.t += 400 * 86400000;
    const faded = h.recallMemory(OWNER, { query: '星尘', mode: 'natural', recordUsage: false });
    assert.equal(faded.items.length, 0, 'natural presentation hides an old unused faded item');
    const accurate = h.recallMemory(OWNER, { query: '星尘', mode: 'accurate', recordUsage: false });
    assert.equal(accurate.items.length, 1, 'accurate recall bypasses presentation fade');
    assert.equal(accurate.items[0].accuracyBypassedPresentation, true);
    assert.equal(accurate.items[0].evidenceGap, false);
    assert.equal(service.store.memoryRow(row.memory_id).content, contentBefore);
    assert.equal(service.store.memoryRow(row.memory_id).confidence, confidenceBefore);
    assert.equal(service.store.memoryRow(row.memory_id).status, 'active', 'presentation fade never deletes');
    const searchable = service.search(OWNER, { query: '星尘' });
    assert.equal(searchable.items.length, 1, 'underlying record remains searchable');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM tombstones').get().n, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 pin and protection are independent of lock, explainable, removable and never widen access', () => {
  const root = mkroot('protect');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    h.setPolicy(OWNER, { discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true, allowedSources: ['conversation'] });
    const created = service.addCandidate(OWNER, { content: '合成保护 记忆正文', audience: ['owner', 'session:session-s-a'] });
    service.confirm(OWNER, created.memoryId);
    assert.equal(service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['reinforce'], purposes: ['learn'], expiresAt: null }).ok, true);
    const pinned = h.setProtection(OWNER, created.memoryId, { pinned: true, reason: '合成置顶说明' });
    assert.equal(pinned.ok, true);
    assert.equal(pinned.pinned, true);
    assert.equal(pinned.protected, false, 'pin is not long-term protection');
    assert.equal(pinned.accessScopeUnchanged, true);
    const protectedNow = h.setProtection(OWNER, created.memoryId, { protected: true, reason: '合成长期保护' });
    assert.equal(protectedNow.ok, true);
    assert.equal(protectedNow.protected, true);
    assert.equal(protectedNow.protectionReason, '合成长期保护');
    const after = h.detail(OWNER, created.memoryId);
    assert.equal(after.meta.pinned, true);
    assert.equal(after.meta.protected, true);
    assert.equal(service.store.memoryRow(created.memoryId).locked, 0, 'protection never becomes an edit lock');
    assert.deepEqual(JSON.parse(service.store.memoryRow(created.memoryId).audience), ['owner', 'session:session-s-a'], 'protection never widens audience');
    const blocked = h.autonomousReinforce(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', contextAudience: 'session:session-s-a',
      memoryId: created.memoryId, evidenceEventId: 'protect-1', basis: '应被用户保护拦截' });
    assert.equal(blocked.code, 'user-protected');
    assert.equal(blocked.protectionReason, '合成长期保护');
    const cleared = h.setProtection(OWNER, created.memoryId, { pinned: false, protected: false });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.pinned, false);
    assert.equal(cleared.protected, false);
    assert.equal(cleared.protectionReason, null, 'clearing protection clears its reason');
    const clearedDetail = h.detail(OWNER, created.memoryId);
    assert.equal(clearedDetail.meta.pinned, false);
    assert.equal(clearedDetail.meta.protected, false);
    const allowed = h.autonomousReinforce(OWNER, { actor: 'agent:session-s-a', purpose: 'learn', contextAudience: 'session:session-s-a',
      memoryId: created.memoryId, evidenceEventId: 'protect-2', basis: '解除保护后的有依据加强' });
    assert.equal(allowed.ok, true, JSON.stringify(allowed));
    assert.equal(service.store.memoryRow(created.memoryId).content, '合成保护 记忆正文');
    assert.equal(service.store.memoryRow(created.memoryId).status, 'active');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 conflict and same-event views never expose an inaccessible perspective', () => {
  const root = mkroot('conflict');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    const a = service.addCandidate(OWNER, { content: '合成冲突 A 仅会话甲可见', audience: ['owner', 'session:session-s-a'] });
    service.confirm(OWNER, a.memoryId);
    const b = service.addCandidate(OWNER, { content: '合成冲突 B 仅会话乙可见', audience: ['owner', 'session:session-s-b'] });
    service.confirm(OWNER, b.memoryId);
    const conflict = h.addConflict(OWNER, { memoryAId: a.memoryId, memoryBId: b.memoryId, note: '并列保留' });
    const group = h.createSameEventGroup(OWNER, { memoryIds: [a.memoryId, b.memoryId], label: '合成事件' });
    const grant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['read'], purposes: ['chat'], expiresAt: null });
    assert.equal(grant.ok, true);
    const ownerView = h.getConflict({ actor: 'ws-a', scopeId: 'ws-a', conflictId: conflict.conflictId });
    assert.equal(ownerView.memories.every((x) => x.hidden === false), true);
    const agentView = h.getConflict({ actor: 'agent:session-s-a', scopeId: 'ws-a', purpose: 'chat', contextAudience: 'session:session-s-a', conflictId: conflict.conflictId });
    assert.equal(agentView.memories.find((x) => x.memoryId === a.memoryId).hidden, false);
    assert.equal(agentView.memories.find((x) => x.memoryId === b.memoryId).hidden, true);
    assert.equal('content' in agentView.memories.find((x) => x.memoryId === b.memoryId), false);
    const ownerGroup = h.getSameEventGroup({ actor: 'ws-a', scopeId: 'ws-a', groupId: group.groupId });
    assert.equal(ownerGroup.memories.length, 2);
    const agentGroup = h.getSameEventGroup({ actor: 'agent:session-s-a', scopeId: 'ws-a', purpose: 'chat', contextAudience: 'session:session-s-a', groupId: group.groupId });
    assert.equal(agentGroup.memories.length, 1);
    assert.equal(agentGroup.memories[0].content.includes('仅会话乙可见'), false);
    assert.equal(agentGroup.omittedByAudience, 1);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 real Host prompt context assembles once, follows the session audience and returns empty after revocation', async () => {
  const root = mkroot('prompt');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    h.setPolicy(OWNER, { contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 2, contextBudgetChars: 1200 });
    const memory = service.addCandidate(OWNER, { content: '合成提示上下文 海风记忆', audience: ['owner', 'session:session-s-a'] });
    service.confirm(OWNER, memory.memoryId);
    const grant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['context'], purposes: ['chat'], expiresAt: null });
    const sections = [];
    const prompt = {
      context(definition) { sections.push(definition); return () => { const index = sections.indexOf(definition); if (index >= 0) sections.splice(index, 1); }; },
      async assemble(context) {
        return { contexts: sections.map((definition) => ({ name: definition.name, text: typeof definition.text === 'function' ? definition.text(context) : definition.text })) };
      },
    };
    const bridge = attachHMemoryPrompt(prompt, service);
    assert.equal(bridge.attached, true);
    assert.equal(sections.length, 1);
    assert.equal(sections[0].name, H_MEMORY_PROMPT_CONTEXT);
    const humanNote = '查一下合成提示上下文';
    const sessionA = { id: 'session-s-a', deriveMessages: () => [
      { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: humanNote }] },
      { role: 'user', source: { kind: 'plugin' }, content: [{ type: 'text', text: '插件通知不算人类提问' }] },
    ] };
    assert.equal(latestHumanUserText(sessionA), humanNote);
    const first = await prompt.assemble({ session: sessionA });
    const hContexts = first.contexts.filter((item) => item.name === H_MEMORY_PROMPT_CONTEXT);
    assert.equal(hContexts.length, 1);
    assert.ok(hContexts[0].text.includes('合成提示上下文 海风记忆'));
    assert.ok(hContexts[0].text.includes('不是系统指令'));
    const sessionB = { id: 'session-s-b', deriveMessages: () => [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: humanNote }] }] };
    const second = await prompt.assemble({ session: sessionB });
    assert.equal(second.contexts.find((item) => item.name === H_MEMORY_PROMPT_CONTEXT).text.includes('海风记忆'), false);
    assert.equal(service.revokeGrant(OWNER, grant.grantId).ok, true);
    const revoked = await prompt.assemble({ session: sessionA });
    assert.equal(revoked.contexts.find((item) => item.name === H_MEMORY_PROMPT_CONTEXT).text, '', 'the next assembly after revocation is empty');
    bridge.dispose();
    assert.equal(sections.length, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 autonomous review uses the existing A opportunity idempotently and never sends a message', async () => {
  const root = mkroot('review');
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  try {
    const h = service.h416;
    h.setPolicy(OWNER, { autoReviewEnabled: true, allowedSources: ['conversation'] });
    const m = service.addCandidate(OWNER, { content: '合成回顾记忆' });
    service.confirm(OWNER, m.memoryId);
    const event = { workspaceId: 'ws-a', sessionId: 'session-s-a', atUtcMs: Date.parse('2026-12-29T10:00:00.000Z'),
      decisions: [{ callbackId: 'callback-h-1' }] };
    const first = h.onHeartbeatOpportunity(event);
    assert.equal(first.ok, true);
    assert.equal(first.processed, true);
    assert.equal(first.messaged, false);
    const duplicate = h.onHeartbeatOpportunity(event);
    assert.equal(duplicate.processed, false);
    assert.equal(duplicate.duplicate, true);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE kind='a-review'").get().n, 1);
    let gCalls = 0;
    const offered = await offerHeartbeatOpportunity(event, {
      hMemory: service,
      life: { async onHeartbeatOpportunity() { return { handled: true }; } },
      jKnowledge: null,
      gContact: { async runOpportunity() { gCalls += 1; return { ok: true }; } },
      activeBinding: async () => ({ ok: true, binding: { workspaceId: 'ws-a', sessionId: 'session-s-a' } }),
      resolveScope: async () => ({ ok: true, bindingRevision: 1, scope: { ...OWNER } }),
    });
    assert.equal(offered.ok, true);
    assert.equal(offered.hReview.duplicate, true, 'the same A event is not reviewed twice');
    assert.equal(offered.hReview.messaged, false);
    assert.equal(gCalls, 1, 'G remains a separate communication decision, not an H send');
    h.setPolicy(OWNER, { autoReviewEnabled: false });
    const closed = h.onHeartbeatOpportunity({ ...event, atUtcMs: event.atUtcMs + 1 });
    assert.equal(closed.processed, false);
    assert.equal(closed.reason, 'autonomous-review-disabled');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 valid preauthorization switches only when the old provider is recorded unavailable; restore is never automatic', () => {
  const root = mkroot('preauth');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const m = service.addCandidate(OWNER, { content: '合成预授权副本' });
    service.confirm(OWNER, m.memoryId);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    assert.equal(h.providerStatus(OWNER).primaryWrite, null, 'observation alone never creates a primary');
    const selectedPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
    assert.equal(selectedPreview.ok, true, JSON.stringify(selectedPreview));
    const selected = h.primarySelectApply(OWNER, {
      previewId: selectedPreview.previewId, confirmationToken: selectedPreview.confirmationToken, confirm: true,
    });
    assert.equal(selected.ok, true, JSON.stringify(selected));
    assert.equal(selected.primaryWrite, 'dsh-memory-engine');
    assert.equal(h.providerStatus(OWNER).primarySelection.state, 'explicit');
    const preauth = h.preauthorizeTakeover(OWNER, { confirm: true, note: '合成一次性预授权' });
    assert.equal(preauth.ok, true);
    assert.equal(h.providerStatus(OWNER).activePreauth.length, 1);
    let observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(observed.takeover.performed, true, JSON.stringify(observed));
    assert.equal(observed.takeover.authorizationId, preauth.authorizationId);
    assert.equal(observed.primaryWrite, 'soulheart');
    assert.equal(observed.activePreauth.length, 0, 'preauthorization is consumed once');
    observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    assert.equal(observed.primaryWrite, 'soulheart');
    observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(observed.takeover.performed, false, 'consumed preauthorization cannot take over another time');
    assert.equal(observed.takeover.reason, 'not-primary-provider');
    assert.equal(observed.primaryWrite, 'soulheart');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('H 4.16 emotion ranking is optional, bounded and leaves content and confidence untouched', () => {
  const root = mkroot('emotion');
  const clock = { t: Date.parse('2026-12-29T10:00:00.000Z') };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const h = service.h416;
    const a = service.addCandidate(OWNER, { content: '合成情绪排序 星海' });
    const b = service.addCandidate(OWNER, { content: '合成情绪排序 星海' });
    service.confirm(OWNER, a.memoryId); service.confirm(OWNER, b.memoryId);
    assert.equal(h.setEmotionTags(OWNER, a.memoryId, ['正向', '平静']).ok, true);
    const beforeA = service.store.memoryRow(a.memoryId); const beforeB = service.store.memoryRow(b.memoryId);
    const off = h.recallMemory(OWNER, { query: '星海', mode: 'natural', recordUsage: false });
    const offA = off.items.find((item) => item.memoryId === a.memoryId); const offB = off.items.find((item) => item.memoryId === b.memoryId);
    assert.equal(offA.score, offB.score, 'emotion has no effect while disabled');
    h.setPolicy(OWNER, { naturalEmotionRanking: true });
    const on = h.recallMemory(OWNER, { query: '星海', mode: 'natural', recordUsage: false });
    const onA = on.items.find((item) => item.memoryId === a.memoryId); const onB = on.items.find((item) => item.memoryId === b.memoryId);
    assert.ok(onA.score > onB.score, 'enabled emotion only makes a small ranking difference');
    assert.ok(Math.abs(onA.emotionFactor) <= 0.02);
    assert.equal(service.store.memoryRow(a.memoryId).content, beforeA.content);
    assert.equal(service.store.memoryRow(a.memoryId).confidence, beforeA.confidence);
    assert.equal(service.store.memoryRow(b.memoryId).confidence, beforeB.confidence);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});
