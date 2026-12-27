/**
 * H memory — DSH host adapter for the native offline store.
 *
 * This layer is manual/explicit only: no automatic inject, model call or
 * proactive delivery is wired. Data is per workspace; audience filtering and
 * purpose/action grants are enforced by the store before search/count/export.
 */
import { openHMemoryStore, H_MEMORY_SCHEMA_VERSION, H_MEMORY_KINDS, H_MEMORY_EPISTEMICS, H_MEMORY_SUBJECT_KINDS, H_MEMORY_ORIGIN_KINDS } from './h-memory-store.js';
import crypto from 'node:crypto';
import { normalizeAudience, audienceAllows } from '../core/audience.js';
import { verificationAssessment } from '../core/h-memory-extensions.js';
import { parseLegacyCopy, planLegacyImport, normalizeLegacyConfirmationIds, commitLegacyImport, previewLegacyUndo, undoRangeOf, applyLegacyUndo, listLegacyBatches, H_LEGACY_POLICY_VERSION } from './h-memory-legacy-adapter.js';

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function scopeIdOf(scope) {
  return scope && typeof scope === 'object' && typeof scope.workspaceId === 'string' && scope.workspaceId
    ? scope.workspaceId : null;
}

export function createHMemoryService({ dataDir, now = () => Date.now(), capacity = 5000, reinforcementPolicy = {}, openStore = openHMemoryStore } = {}) {
  let store = null;
  let unavailableCode = null;
  const legacyPreviews = new Map();
  const legacyUndoPreviews = new Map();
  const LEGACY_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const LEGACY_UNDO_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const nowMs = () => now();
  try {
    store = openStore({ rootDir: dataDir, now, capacity, reinforcementPolicy });
  } catch (error) {
    unavailableCode = typeof error?.code === 'string' ? error.code : 'h-memory-storage-unavailable';
  }
  let closed = false;
  const requireStore = () => closed
    ? fail('h-memory-closed')
    : store ? null : fail(unavailableCode ?? 'h-memory-storage-unavailable', { storage: 'unavailable' });
  const orderedKinds = new Set(H_MEMORY_KINDS);
  const orderedEpistemics = new Set(H_MEMORY_EPISTEMICS);
  const orderedSubjects = new Set(H_MEMORY_SUBJECT_KINDS);
  const orderedOrigins = new Set(H_MEMORY_ORIGIN_KINDS);

  function view(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope);
    if (!workspaceId) return fail('h-scope-required');
    const summary = store.summarizeScope({ actor: workspaceId, scopeId: workspaceId });
    if (!summary.ok) return summary;
    const list = store.listForScope({ actor: workspaceId, scopeId: workspaceId, includeArchived: true });
    if (!list.ok) return list;
    return {
      ok: true, storage: 'sqlite', schemaVersion: H_MEMORY_SCHEMA_VERSION,
      workspaceId, summary, items: list.items,
      policy: store.policy(),
      autoInject: false, modelCall: false, externalDelivery: false,
      defaultContextEnabled: false,
    };
  }

  function search(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const query = typeof input.query === 'string' ? input.query.trim() : '';
    if (!query) return { ok: true, items: [], total: 0 };
    return store.searchMemory({ actor: workspaceId, query, scopeId: workspaceId, limit: input.limit ?? 20, includeReferences: input.includeReferences === true });
  }

  function detail(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.getMemory({ memoryId, actor: workspaceId, purpose: null });
    if (!memory.ok) return memory;
    if (memory.memory.scope_id !== workspaceId) return fail('not-found');
    const history = store.getHistory({ memoryId, actor: workspaceId });
    const reinforcements = store.listReinforcements({ memoryId, actor: workspaceId });
    return { ...memory, history: history.ok ? history.versions : [], reinforcements: reinforcements.ok ? reinforcements.items : [] };
  }

  function addCandidate(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (!orderedKinds.has(input.kind ?? 'event')) return fail('invalid-kind');
    if (!orderedEpistemics.has(input.epistemic ?? 'user_stated')) return fail('invalid-epistemic');
    if (!orderedSubjects.has(input.subjectKind ?? 'user')) return fail('invalid-subject-kind');
    if (!orderedOrigins.has(input.originKind ?? 'live')) return fail('invalid-origin-kind');
    if (typeof input.content !== 'string' || !input.content.trim()) return fail('empty-memory-content');
    if (!store.hasCapacity()) return fail('memory-capacity-full', { capacity: store.capacity });
    const audience = Array.isArray(input.audience)
      ? input.audience : [typeof scope?.contextAudience === 'string' && scope.contextAudience ? scope.contextAudience : '*'];
    const source = store.recordSource({
      scopeId: workspaceId, actor: workspaceId, kind: 'user_statement', module: 'manual', ref: input.sourceRef ?? null,
      content: input.content.trim(), occurredAt: input.occurredAt ?? null, idempotencyKey: input.idempotencyKey ?? null,
      sensitivity: input.sensitivity ?? 'normal',
    });
    if (!source.ok) return source;
    const created = store.createMemory({
      scopeId: workspaceId, actor: workspaceId, kind: input.kind ?? 'event', content: input.content.trim(),
      subject: input.subject ?? null, subjectKind: input.subjectKind ?? 'user', originKind: input.originKind ?? 'live',
      audience, epistemic: input.epistemic ?? 'user_stated', confidence: input.confidence ?? 'confirmed',
      importance: input.importance ?? 'normal', status: 'candidate', sourceIds: [source.sourceId],
      idempotencyKey: input.idempotencyKey ?? null, validFrom: input.validFrom ?? null, validTo: input.validTo ?? null,
      sensitivity: input.sensitivity ?? 'normal', reason: 'manual-candidate',
    });
    if (!created.ok) {
      try { store.revokeSource({ sourceId: source.sourceId, actor: workspaceId, reason: 'candidate-create-failed' }); } catch { /* best effort; the memory was not created */ }
      return { ...created, sourceId: source.sourceId };
    }
    return { ...created, sourceId: source.sourceId };
  }

  function confirm(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.confirmMemory({ memoryId, actor: workspaceId });
  }

  function correct(scope, memoryId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.correctMemory({ memoryId, actor: workspaceId, content: input.content, reason: input.reason ?? 'user-corrected',
      epistemic: input.epistemic, confidence: input.confidence, importance: input.importance });
  }

  function archive(scope, memoryId, archiveValue = true) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.archiveMemory({ memoryId, actor: workspaceId, archive: archiveValue });
  }

  function setLocked(scope, memoryId, locked) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.setMemoryLocked({ memoryId, actor: workspaceId, locked: Boolean(locked) });
  }

  function reinforce(scope, memoryId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.reinforceMemory({ memoryId, actor: workspaceId, evidenceEventId: input.evidenceEventId,
      source: input.source ?? 'user-explicit', kind: input.kind ?? 'explicit', reason: input.reason ?? 'user-request',
      confirm: input.confirm === true });
  }

  function revokeReinforcement(scope, eventId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const row = store.db.prepare('SELECT * FROM reinforcement_events WHERE id=?').get(eventId);
    if (!row) return fail('not-found');
    const memory = store.memoryRow(row.memory_id);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.revokeReinforcement({ eventId, actor: workspaceId });
  }

  function deletePreview(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const preview = store.previewMemoryDeletion({ memoryId, actor: workspaceId });
    if (!preview.ok) return preview;
    return { ...preview, confirmable: true, autoDelete: false };
  }

  function deleteMemory(scope, memoryId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return store.deleteMemory({ memoryId, actor: workspaceId, confirm: input.confirm === true,
      purgeSourceCopies: input.purgeSourceCopies === true, reason: input.reason ?? 'user-delete' });
  }

  function grant(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.addGrant({ scopeId: workspaceId, actor: workspaceId, subjectId: input.subjectId,
      actions: input.actions, purposes: input.purposes ?? ['*'], expiresAt: input.expiresAt ?? null, note: input.note ?? null });
  }
  function revokeGrant(scope, grantId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const grant = store.grantRow(grantId);
    if (!grant || grant.scope_id !== workspaceId) return fail('not-found');
    return store.revokeGrant({ grantId, actor: workspaceId });
  }
  function grants(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const rows = store.db.prepare('SELECT * FROM grants WHERE scope_id=? ORDER BY issued_at DESC').all(workspaceId);
    return { ok: true, items: rows.map((g) => ({ id: g.id, subjectId: g.subject_id, status: g.status,
      actions: JSON.parse(g.actions || '[]'), purposes: JSON.parse(g.purposes || '[]'), expiresAt: g.expires_at,
      epoch: g.epoch, revokedAt: g.revoked_at })) };
  }
  function verificationBrief(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return { ok: true, ...verificationAssessment(memory) };
  }

  function authorityList(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return { ok: true, items: store.listAuthorityBindings(workspaceId) };
  }
  function authorityResolve(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (!input.subjectKind || !input.subjectId || !input.category) return fail('authority-key-required');
    return store.getAuthorityBinding({ workspaceId, subjectKind: input.subjectKind, subjectId: input.subjectId, category: input.category });
  }
  function authoritySelect(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.selectAuthorityBinding({ workspaceId, subjectKind: input.subjectKind, subjectId: input.subjectId,
      category: input.category, source: input.source, actor: workspaceId, replace: input.replace === true });
  }
  function setMark(scope, memoryId, mark) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.setMemoryMark({ memoryId, actor: workspaceId, mark });
  }
  function clearMark(scope, memoryId, mark) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.clearMemoryMark({ memoryId, actor: workspaceId, mark });
  }
  function registerReference(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.registerReferenceSource({ scopeId: workspaceId, actor: workspaceId, title: input.title, locator: input.locator ?? null,
      digest: input.digest ?? null, note: input.note ?? null });
  }
  function listReferences(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return { ok: true, items: store.listReferenceSources(workspaceId) };
  }

  function exportScope(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const pkg = store.exportPackage();
    const t = pkg.tables;
    const ids = new Set((t.memories ?? []).filter((m) => m.scope_id === workspaceId).map((m) => m.id));
    const filterTomb = (row) => row.scope_id === workspaceId;
    const out = { ...pkg, scopeId: workspaceId, tables: {
      ...t,
      sources: (t.sources ?? []).filter((s) => s.scope_id === workspaceId),
      memories: (t.memories ?? []).filter((m) => m.scope_id === workspaceId),
      memoryVersions: (t.memoryVersions ?? []).filter((v) => ids.has(v.memory_id)),
      memorySources: (t.memorySources ?? []).filter((ms) => ids.has(ms.memory_id)),
      relations: (t.relations ?? []).filter((r) => ids.has(r.from_memory_id) || ids.has(r.to_memory_id)),
      grants: (t.grants ?? []).filter((g) => g.scope_id === workspaceId),
      memoryMarks: (t.memoryMarks ?? []).filter((mk) => ids.has(mk.memory_id)),
      confirmations: (t.confirmations ?? []).filter((c) => c.scope_id === workspaceId),
      reinforcementEvents: (t.reinforcementEvents ?? []).filter((ev) => ids.has(ev.memory_id)),
      tombstones: (t.tombstones ?? []).filter(filterTomb),
      referenceSources: (t.referenceSources ?? []).filter((r) => r.scope_id === workspaceId),
    } };
    return { ok: true, package: out, counts: store.exportCounts(out) };
  }

  function importPreview(scope, pkg) {
    const missing = requireStore(); if (missing) return missing;
    const valid = store.validatePackage(pkg);
    if (!valid.ok) return valid;
    return store.previewImport(pkg);
  }
  function importApply(scope, pkg, options = {}) {
    const missing = requireStore(); if (missing) return missing;
    return store.acceptImport(pkg, options);
  }

  function rebuildIndex(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    // Index rebuild is global because the FTS table is a derived cache. It
    // never changes canonical memory rows or tombstones.
    return store.rebuildIndex();
  }

  function previewLegacy(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (typeof input.rawText !== 'string' || !input.rawText.trim()) return fail('legacy-copy-required');
    const parsed = parseLegacyCopy(input.rawText, { now: nowMs() });
    if (!parsed.ok) return parsed;
    if (parsed.blocking) return fail('legacy-preview-blocked', { issues: parsed.issues });
    const selection = normalizeLegacyConfirmationIds(input.selectedExternalIds); if (!selection.ok) return selection;
    const audience = normalizeAudience(input.targetAudience ?? ['owner']); if (!audience.ok) return fail('invalid-audience');
    const sourceLibraryId = typeof input.sourceLibraryId === 'string' && input.sourceLibraryId.trim() ? input.sourceLibraryId.trim().slice(0, 160) : 'dsh-memory-engine';
    const plan = planLegacyImport(store, parsed, { workspaceId, sourceLibraryId, sourceLabel: input.sourceLabel ?? sourceLibraryId,
      targetAudience: audience.audiences, selectedExternalIds: selection.ids, now: nowMs() });
    if (!plan.ok) return plan;
    const previewId = `hlp_${crypto.randomUUID()}`; const confirmationToken = crypto.randomBytes(24).toString('base64url');
    const expiresAtUtcMs = nowMs() + LEGACY_PREVIEW_TTL_MS;
    legacyPreviews.set(previewId, { workspaceId, fileDigest: plan.fileDigest, policyVersion: plan.policyVersion, confirmToken: confirmationToken,
      plan, expiresAtUtcMs });
    return { ...plan, previewId, confirmationToken, expiresAtUtcMs };
  }

  function applyLegacy(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (input.confirm !== true) return fail('confirmation-required');
    const entry = legacyPreviews.get(input.previewId);
    if (!entry) return fail('preview-not-found');
    if (entry.workspaceId !== workspaceId) return fail('preview-scope-mismatch');
    if (nowMs() > entry.expiresAtUtcMs) { legacyPreviews.delete(input.previewId); return fail('preview-expired'); }
    if (entry.policyVersion !== H_LEGACY_POLICY_VERSION) return fail('policy-version-mismatch');
    if (typeof input.confirmationToken !== 'string' || input.confirmationToken !== entry.confirmToken) return fail('confirmation-token-invalid');
    if (typeof input.rawText === 'string') {
      const digest = crypto.createHash('sha256').update(input.rawText, 'utf8').digest('hex');
      if (digest !== entry.fileDigest) return fail('file-changed-repreview-required');
    } else if (input.fileDigest !== entry.fileDigest) {
      return fail('file-digest-required');
    }
    const result = commitLegacyImport(store, entry.plan, { actor: workspaceId, now: nowMs() });
    if (result.ok) legacyPreviews.delete(input.previewId);
    return result;
  }

  function legacyUndoPreview(scope, batchId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const preview = previewLegacyUndo(store, { batchId, workspaceId });
    if (!preview.ok) return preview;
    const undoPreviewId = `hup_${crypto.randomUUID()}`;
    const undoConfirmationToken = crypto.randomBytes(24).toString('base64url');
    const undoExpiresAtUtcMs = nowMs() + LEGACY_UNDO_PREVIEW_TTL_MS;
    const range = undoRangeOf(preview);
    const allowedDeletionMemoryIds = preview.deletable.map((x) => x.memoryId).filter(Boolean).sort();
    legacyUndoPreviews.set(undoPreviewId, { workspaceId, batchId, undoConfirmationToken, undoExpiresAtUtcMs, range, allowedDeletionMemoryIds, used: false });
    return { ...preview, undoPreviewId, undoConfirmationToken, undoExpiresAtUtcMs };
  }
  function legacyUndoApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (input.confirm !== true) return fail('confirmation-required');
    if (typeof input.undoPreviewId !== 'string' || !input.undoPreviewId) return fail('undo-preview-required');
    const entry = legacyUndoPreviews.get(input.undoPreviewId);
    if (!entry) return fail('undo-preview-required');
    if (entry.used) return fail('undo-preview-used');
    if (entry.workspaceId !== workspaceId) return fail('undo-preview-scope-mismatch');
    if (entry.batchId !== input.batchId) return fail('undo-preview-batch-mismatch');
    if (nowMs() > entry.undoExpiresAtUtcMs) { legacyUndoPreviews.delete(input.undoPreviewId); return fail('undo-preview-expired'); }
    if (input.undoConfirmationToken !== entry.undoConfirmationToken) return fail('undo-confirmation-token-invalid');
    const current = previewLegacyUndo(store, { batchId: entry.batchId, workspaceId });
    if (!current.ok) return current;
    const range = undoRangeOf(current);
    if (JSON.stringify(range) !== JSON.stringify(entry.range)) { entry.used = true; return fail('undo-preview-stale', { requiresRepreview: true, counts: current.counts }); }
    const result = applyLegacyUndo(store, { batchId: entry.batchId, workspaceId, actor: workspaceId, confirm: true, now: nowMs(),
      expectedRange: entry.range, allowedDeletionMemoryIds: entry.allowedDeletionMemoryIds });
    entry.used = true;
    return result;
  }
  function legacyBatches(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return listLegacyBatches(store, { workspaceId });
  }

  /*
   * 4.11 Host-private continuity reads. These methods expose the confirmed
   * content that H already owns so a user-authorized baseline/snapshot can be
   * previewed without bypassing audience isolation. Writes still go through
   * H's supported add/confirm/delete methods; grants and policies are never
   * returned or copied.
   */
  function continuityCandidates(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const contextAudience = typeof scope?.contextAudience === 'string' ? scope.contextAudience.trim() : '';
    if (!contextAudience) return fail('audience-required');
    let rows;
    try {
      rows = store.db.prepare("SELECT * FROM memories WHERE scope_id=? AND status='active' AND archived_at IS NULL ORDER BY updated_at DESC, id DESC").all(workspaceId);
    } catch { return fail('h-continuity-read-failed'); }
    const versionQuery = store.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?');
    const markQuery = store.db.prepare('SELECT mark FROM memory_marks WHERE memory_id=? AND revoked_at IS NULL');
    const items = [];
    for (const row of rows) {
      let audience;
      try { audience = JSON.parse(row.audience || '[]'); } catch { continue; }
      if (!audienceAllows(audience, contextAudience)) continue;
      items.push({
        id: row.id, kind: row.kind, content: row.content, subject: row.subject,
        subjectKind: row.subject_kind, audience, epistemic: row.epistemic,
        confidence: row.confidence, importance: row.importance, originKind: row.origin_kind,
        locked: row.locked === 1, archivedAt: row.archived_at,
        createdAt: row.created_at, updatedAt: row.updated_at,
        validFrom: row.valid_from, validTo: row.valid_to,
        versionCount: versionQuery.get(row.id)?.n ?? 1,
        marks: markQuery.all(row.id).map((item) => item.mark),
      });
    }
    return { ok: true, workspaceId, contextAudience, items, total: items.length };
  }

  function continuityLookup({ workspaceId, idempotencyKey } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof idempotencyKey !== 'string' || !idempotencyKey) return fail('idempotency-key-required');
    const row = store.db.prepare('SELECT * FROM memories WHERE scope_id=? AND idempotency_key=?').get(workspaceId, idempotencyKey);
    if (!row) return { ok: true, found: false, memory: null };
    return { ok: true, found: true, memory: { ...row } };
  }

  function continuityMemoryById({ workspaceId, memoryId } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof memoryId !== 'string' || !memoryId) return fail('memory-id-required');
    const row = store.memoryRow(memoryId);
    if (!row || row.scope_id !== workspaceId) return { ok: true, found: false, memory: null };
    const versionCount = store.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(memoryId)?.n ?? 0;
    return { ok: true, found: true, memory: { ...row, versionCount } };
  }

  function continuityTombstone({ workspaceId, contentHash } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof contentHash !== 'string' || !contentHash) return fail('content-hash-required');
    const row = store.db.prepare("SELECT kind, object_id, scope_id, content_hash, deleted_at, reason FROM tombstones WHERE scope_id=? AND kind='memory' AND content_hash=? ORDER BY deleted_at DESC LIMIT 1").get(workspaceId, contentHash);
    return { ok: true, tombstoned: Boolean(row), tombstone: row ? { ...row } : null };
  }

  return {
    get available() { return Boolean(store) && !closed; },
    get errorCode() { return closed ? 'h-memory-closed' : unavailableCode; },
    get store() { return store; },
    close() { if (closed) return; closed = true; try { store?.close(); } catch {} },
    view, search, detail, addCandidate, confirm, correct, archive, setLocked, reinforce, revokeReinforcement,
    deletePreview, deleteMemory, grant, revokeGrant, grants, exportScope, importPreview, importApply, rebuildIndex,
    previewLegacy, applyLegacy, legacyUndoPreview, legacyUndoApply, legacyBatches,
    authorityList, authorityResolve, authoritySelect,
    setMark, clearMark, registerReference, listReferences,
    verificationBrief,
    continuityCandidates, continuityLookup, continuityMemoryById, continuityTombstone,
  };
}
