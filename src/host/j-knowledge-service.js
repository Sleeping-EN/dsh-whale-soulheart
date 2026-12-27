/**
 * J knowledge service facade. It owns preview tokens (in memory, bounded TTL)
 * and delegates durable state to the independent J SQLite store. H is not a
 * dependency: an H failure only affects the optional legacy-reference read.
 */
import crypto from 'node:crypto';
import { openJKnowledgeStore, jScopeOf } from './j-knowledge-store.js';
import { readKnowledgeInput } from './j-knowledge-import.js';

const PREVIEW_TTL_MS = 10 * 60 * 1000;
const UNDO_PREVIEW_TTL_MS = 10 * 60 * 1000;
const IMPORT_POLICY_VERSION = 'j-import-v1';
const MAX_PREVIEWS = 64;
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function iso(nowMs) { return new Date(nowMs).toISOString(); }
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function normalizeDomain(value) { return typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : 'default'; }
function normalizePurpose(value) { return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null; }
function previewEvict(map) {
  while (map.size > MAX_PREVIEWS) {
    const oldest = map.keys().next().value; map.delete(oldest);
  }
}

export function createJKnowledgeService({ dataDir, now = () => Date.now(), openStore = openJKnowledgeStore, legacyHReferences = null, legacyProviders = null, modelAdapter = null } = {}) {
  let store = null; let unavailableCode = null;
  try { store = openStore({ rootDir: dataDir, now }); }
  catch (error) { unavailableCode = typeof error?.code === 'string' ? error.code : 'j-knowledge-storage-unavailable'; }
  let closed = false;
  const importPreviews = new Map();
  const undoPreviews = new Map();
  const learningPreviews = new Map();
  const nowMs = () => Number(now());
  function requireStore() { return closed ? fail('j-knowledge-closed') : (store ? null : fail(unavailableCode ?? 'j-knowledge-storage-unavailable')); }
  function ownerScope(scope) { const s = jScopeOf(scope); if (!s) return fail('j-scope-required'); if (!s.isOwner) return fail('not-authorized'); return null; }
  function oneShot(scope, input, map, prefix, ttlMs = PREVIEW_TTL_MS) {
    const s = jScopeOf(scope); if (!s) return fail('j-scope-required');
    if (input?.confirm !== true) return fail('confirmation-required');
    const entry = map.get(input.previewId); if (!entry) return fail(`${prefix}-preview-not-found`);
    if (entry.workspaceId !== s.workspaceId) return fail(`${prefix}-preview-scope-mismatch`);
    if (entry.used) return fail(`${prefix}-preview-used`);
    if (nowMs() > entry.expiresAtUtcMs) { map.delete(input.previewId); return fail(`${prefix}-preview-expired`); }
    if (typeof input.confirmationToken !== 'string' || input.confirmationToken !== entry.confirmationToken) return fail(`${prefix}-confirmation-token-invalid`);
    return { ok: true, entry };
  }

  function importPreview(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const s = jScopeOf(scope); const domainId = normalizeDomain(input.domainId); const visibility = input.visibility ?? 'private';
    if (!['private', 'public', 'shared'].includes(visibility)) return fail('j-visibility-invalid');
    const read = readKnowledgeInput({ ...input, visibility }, undefined);
    if (!read.ok) return read;
    if (visibility === 'public' && read.public !== true) return fail('j-public-import-not-declared-public');
    const classified = store.classifyImport(read, s.workspaceId);
    if (!classified.ok) return classified;
    const previewId = `jimp_${crypto.randomUUID()}`; const confirmationToken = crypto.randomBytes(24).toString('base64url');
    const expiresAtUtcMs = nowMs() + PREVIEW_TTL_MS;
    importPreviews.set(previewId, { workspaceId: s.workspaceId, confirmationToken, expiresAtUtcMs, digest: read.digest,
      visibility, domainId, input: clone(input), policyVersion: IMPORT_POLICY_VERSION, used: false });
    previewEvict(importPreviews);
    return { ok: true, previewId, confirmationToken, expiresAtUtcMs, policyVersion: IMPORT_POLICY_VERSION,
      digest: read.digest, format: read.format, visibility, domainId, packageInfo: read.packageInfo,
      counts: classified.counts, actions: classified.actions.map((a) => ({ sourceKey: a.sourceKey, version: a.version, title: a.title,
        action: a.action, reason: a.reason ?? null, sections: a.sections.length, sourceId: a.sourceId ?? null })),
      notWritten: true, warning: 'Only previewed metadata is shown. Import is committed only after an explicit confirm with this token.' };
  }
  function importApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const checked = oneShot(scope, input, importPreviews, 'j-import'); if (!checked.ok) return checked;
    const { entry } = checked; const s = jScopeOf(scope);
    if (entry.policyVersion !== IMPORT_POLICY_VERSION) return fail('j-import-policy-version-mismatch');
    const freshInput = input.input ?? entry.input;
    const fresh = readKnowledgeInput({ ...freshInput, visibility: entry.visibility });
    if (!fresh.ok) return fresh;
    if (fresh.digest !== entry.digest) { entry.used = true; return fail('j-import-stale', { requiresRepreview: true }); }
    if (entry.input.visibility && entry.input.visibility !== entry.visibility) { entry.used = true; return fail('j-import-stale', { requiresRepreview: true }); }
    const result = store.applyImport(fresh, { workspaceId: s.workspaceId, domainId: entry.domainId, visibility: entry.visibility, actor: s.actor });
    if (result.ok) entry.used = true;
    return result;
  }
  function importBatches(scope) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const s = jScopeOf(scope);
    return { ok: true, items: store.db.prepare('SELECT * FROM j_import_batches WHERE workspace_id=? ORDER BY imported_at DESC').all(s.workspaceId).map((r) => ({
      batchId: r.id, packageId: r.package_id, packageVersion: r.package_version, domainId: r.domain_id, visibility: r.visibility,
      importedAt: r.imported_at, sourceCount: r.source_count, status: r.status,
    })) };
  }
  function undoPreview(scope, batchId) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const s = jScopeOf(scope); const preview = store.previewBatchUndo(scope, batchId); if (!preview.ok) return preview;
    const undoPreviewId = `jund_${crypto.randomUUID()}`; const undoConfirmationToken = crypto.randomBytes(24).toString('base64url');
    const undoExpiresAtUtcMs = nowMs() + UNDO_PREVIEW_TTL_MS;
    const range = { deletable: [...preview.deletable], blocked: clone(preview.blocked) };
    undoPreviews.set(undoPreviewId, { workspaceId: s.workspaceId, batchId, undoConfirmationToken, undoExpiresAtUtcMs, range, used: false });
    previewEvict(undoPreviews);
    return { ...preview, undoPreviewId, undoConfirmationToken, undoExpiresAtUtcMs };
  }
  function undoApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    if (typeof input.undoPreviewId !== 'string' || !input.undoPreviewId) return fail('j-undo-preview-required');
    const entry = undoPreviews.get(input.undoPreviewId); if (!entry) return fail('j-undo-preview-not-found');
    if (entry.used) return fail('j-undo-preview-used');
    const s = jScopeOf(scope);
    if (entry.workspaceId !== s.workspaceId) return fail('j-undo-preview-scope-mismatch');
    if (entry.batchId !== input.batchId) return fail('j-undo-preview-batch-mismatch');
    if (nowMs() > entry.undoExpiresAtUtcMs) { undoPreviews.delete(input.undoPreviewId); return fail('j-undo-preview-expired'); }
    if (input.confirm !== true) return fail('confirmation-required');
    if (input.undoConfirmationToken !== entry.undoConfirmationToken) return fail('j-undo-confirmation-token-invalid');
    const current = store.previewBatchUndo(scope, entry.batchId); if (!current.ok) return current;
    const range = { deletable: [...current.deletable], blocked: clone(current.blocked) };
    if (JSON.stringify(range) !== JSON.stringify(entry.range)) { entry.used = true; return fail('j-undo-stale', { requiresRepreview: true, range }); }
    const result = store.applyBatchUndo(scope, { batchId: entry.batchId, expectedRange: entry.range, allowedDeletionSourceIds: entry.range.deletable });
    entry.used = true; return result;
  }

  function learningPreview(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const s = jScopeOf(scope);
    const topic = typeof input.topic === 'string' ? input.topic.trim().slice(0, 200) : '';
    const query = typeof input.query === 'string' && input.query.trim() ? input.query.trim().slice(0, 2000) : topic;
    if (!topic || !query) return fail('j-learning-topic-required');
    const domainIds = Array.isArray(input.domainIds) ? input.domainIds.filter((d) => typeof d === 'string') : [];
    if (domainIds.length > 20) return fail('j-learning-domain-limit');
    const dailyLimit = Number.isInteger(Number(input.dailyLimit)) ? Math.min(5, Math.max(1, Number(input.dailyLimit))) : 1;
    const cooldownMs = Number.isInteger(Number(input.cooldownMs)) ? Math.min(30 * 86400000, Math.max(0, Number(input.cooldownMs))) : 86400000;
    const maxSourcesPerRun = Number.isInteger(Number(input.maxSourcesPerRun)) ? Math.min(8, Math.max(1, Number(input.maxSourcesPerRun))) : 3;
    const modelEnabled = input.modelEnabled === true;
    const previewId = `jlprev_${crypto.randomUUID()}`; const confirmationToken = crypto.randomBytes(24).toString('base64url');
    const expiresAtUtcMs = nowMs() + PREVIEW_TTL_MS;
    const plan = { topic, query, domainIds, dailyLimit, cooldownMs, maxSourcesPerRun, modelEnabled,
      sessionId: typeof scope.sessionId === 'string' ? scope.sessionId : null, modelCalls: modelEnabled ? 'authorized-only-with-cost-bound' : 'none' };
    learningPreviews.set(previewId, { workspaceId: s.workspaceId, confirmationToken, expiresAtUtcMs, plan, used: false });
    previewEvict(learningPreviews);
    return { ok: true, previewId, confirmationToken, expiresAtUtcMs, direction: plan,
      notice: 'Preview only. No direction or run is saved until confirmation. A heartbeat only provides opportunities; it never sends messages or calls a model.' };
  }
  function learningApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const checked = oneShot(scope, input, learningPreviews, 'j-learning'); if (!checked.ok) return checked;
    const result = store.addLearningDirection(scope, checked.entry.plan);
    if (result.ok) checked.entry.used = true;
    return result;
  }
  function learningList(scope) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.listLearningDirections(scope); }
  function learningSetStatus(scope, directionId, status) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.setLearningDirectionStatus(scope, directionId, status); }
  function learningRun(scope, { directionId, trigger = 'manual', eventId = null, canCommit = null } = {}) {
    const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d;
    return store.learningRun(scope, { directionId, trigger, eventId, canCommit, modelAdapter: modelAdapter && modelAdapter.costBound === true ? modelAdapter : null });
  }
  function learningNotes(scope, opts = {}) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.listNotes(scope, opts); }
  function learningNoteAdd(scope, input) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.addNote(scope, input); }
  function learningCorrectNote(scope, noteId, content, reason) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.correctNote(scope, noteId, content, reason); }
  function learningRetractNote(scope, noteId) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.retractNote(scope, noteId); }
  function learningStage(scope, noteId, stage, evidence) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.recordStage(scope, noteId, stage, evidence); }
  function learningQuestion(scope, input) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.addQuestion(scope, input); }
  function learningQuestions(scope) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.listQuestions(scope); }
  function learningPropose(scope, input) { const m = requireStore(); if (m) return m; return store.proposeLearning(scope, input); }
  function learningProposals(scope, opts) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.listLearningProposals(scope, opts); }
  function learningProposalApprove(scope, proposalId, input) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.approveLearningProposal(scope, proposalId, input); }
  function learningProposalReject(scope, proposalId, reason) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.rejectLearningProposal(scope, proposalId, reason); }

  function legacyProviderList() {
    if (Array.isArray(legacyProviders) && legacyProviders.length > 0) {
      return legacyProviders.filter((p) => p && typeof p.list === 'function').map((p, i) => ({
        id: typeof p.id === 'string' && p.id ? p.id : `local-${i + 1}`,
        label: typeof p.label === 'string' ? p.label : null, list: p.list,
      }));
    }
    if (typeof legacyHReferences === 'function') return [{ id: 'h-memory-reference-metadata', label: 'H memory references', list: legacyHReferences }];
    return [];
  }
  function legacyReferences(scope) {
    const s = jScopeOf(scope); if (!s) return fail('j-scope-required');
    if (!s.isOwner) return fail('not-authorized');
    const providers = legacyProviderList();
    if (providers.length === 0) return { ok: true, available: false, code: 'h-memory-unavailable', providers: [], items: [], readOnly: true, importedText: false };
    const migrated = new Map();
    try {
      if (store?.db) for (const r of store.db.prepare('SELECT provider_id,reference_id,source_id FROM j_legacy_migrations WHERE workspace_id=?').all(s.workspaceId))
        migrated.set(`${r.provider_id}\u0000${r.reference_id}`, r.source_id);
    } catch {}
    const providerStates = []; const items = [];
    for (const provider of providers) {
      try {
        const listed = provider.list({ ...scope, contextAudience: 'owner' });
        if (!listed?.ok) { providerStates.push({ id: provider.id, label: provider.label, available: false, code: listed?.code ?? 'legacy-provider-unavailable' }); continue; }
        const rows = (listed.items ?? []).map((x) => ({ id: x.id, referenceId: x.referenceId ?? x.id, scopeId: x.scopeId ?? null,
          title: x.title, locator: x.locator, digest: x.digest, note: x.note, status: x.status, createdBy: x.createdBy ?? null,
          createdAt: x.createdAt, provider: provider.id, providerLabel: provider.label ?? provider.id, importedText: false,
          migratedSourceId: migrated.get(`${provider.id}\u0000${x.referenceId ?? x.id}`) ?? null }));
        items.push(...rows); providerStates.push({ id: provider.id, label: provider.label, available: true, itemCount: rows.length });
      } catch { providerStates.push({ id: provider.id, label: provider.label, available: false, code: 'legacy-provider-unavailable' }); }
    }
    if (!providerStates.some((p) => p.available)) return { ok: false, code: 'h-reference-read-unavailable', available: false, providers: providerStates, items: [], readOnly: true, importedText: false };
    return { ok: true, available: true, provider: providerStates.length === 1 ? providerStates[0].id : null,
      providers: providerStates, readOnly: true, importedText: false, items };
  }
  function legacyMigrateReference(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const denied = ownerScope(scope); if (denied) return denied;
    const referenceId = typeof input.referenceId === 'string' && input.referenceId ? input.referenceId : null;
    if (!referenceId) return fail('j-legacy-reference-id-required');
    const listed = legacyReferences(scope); if (!listed.ok) return listed;
    const providerId = typeof input.providerId === 'string' && input.providerId ? input.providerId
      : (listed.providers?.length === 1 ? listed.providers[0].id : null);
    if (!providerId) return fail('j-legacy-provider-required');
    const item = listed.items.find((x) => x.provider === providerId && x.referenceId === referenceId);
    if (!item) return fail('j-legacy-reference-not-found');
    return store.importLegacyReference(scope, { providerId, referenceId, title: item.title, locator: item.locator, digest: item.digest,
      note: item.note, status: item.status, createdBy: item.createdBy, createdAt: item.createdAt, domainId: normalizeDomain(input.domainId) });
  }

  return {
    get available() { return Boolean(store) && !closed; },
    get errorCode() { return closed ? 'j-knowledge-closed' : unavailableCode; },
    get store() { return store; },
    close() { if (closed) return; closed = true; previewsClear(); try { store?.close(); } catch {} },
    view(scope) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.view(scope); },
    listScopes(scope, purpose) { const m = requireStore(); if (m) return m; return store.listScopes({ ...scope, purpose }); },
    listSources(scope, input) { const m = requireStore(); if (m) return m; return store.listSources(scope, input); },
    search(scope, input) { const m = requireStore(); if (m) return m; return store.search(scope, { ...input, purpose: input?.purpose ?? scope?.purpose }); },
    get(scope, sectionId, purpose) { const m = requireStore(); if (m) return m; return store.get(scope, sectionId, purpose); },
    verify(scope, input) { const m = requireStore(); if (m) return m; return store.verify(scope, { ...input, purpose: input?.purpose ?? scope?.purpose }); },
    importPreview, importApply, importBatches, undoPreview, undoApply,
    grant(scope, input) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.addGrant(scope, input); },
    revokeGrant(scope, grantId) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.revokeGrant(scope, grantId); },
    grants(scope) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.listGrants(scope); },
    setLocked(scope, sourceId, locked) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.setLocked(scope, sourceId, locked); },
    demote(scope, sourceId, weight) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.demote(scope, sourceId, weight); },
    rebuildIndex(scope) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.rebuildIndex(scope); },
    exportData(scope) { const m = requireStore(); if (m) return m; return store.exportData(scope); },
    restoreExport(scope, snapshot) { const m = requireStore(); if (m) return m; const d = ownerScope(scope); if (d) return d; return store.restoreExport(scope, snapshot); },
    learningPreview, learningApply, learningList, learningSetStatus, learningRun, learningNotes, learningCorrectNote,
    learningNoteAdd, learningRetractNote, learningStage, learningQuestion, learningQuestions, legacyReferences,
    learningPropose, learningProposals, learningProposalApprove, learningProposalReject, legacyMigrateReference,
    learningOpportunity(event) { const m = requireStore(); if (m) return m; if (closed) return fail('j-knowledge-closed'); try { return store.learningOpportunity(event); } catch (error) { return fail('j-opportunity-failed', { detail: error?.code ?? String(error?.message ?? error) }); } },
  };
  function previewsClear() { importPreviews.clear(); undoPreviews.clear(); learningPreviews.clear(); }
}
