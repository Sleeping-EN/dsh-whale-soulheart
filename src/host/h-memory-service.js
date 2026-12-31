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
import {
  renderPerspective, H_PERSPECTIVE_MODES, H_PERSON_KINDS, H_NAME_KINDS, H_QUOTE_POLICIES,
  H_CLAIM_ROLES, H_ROLE_RESOLUTIONS, H_CLAIM_CERTAINTIES, normalizePersonName,
} from '../core/h-memory-perspective.js';
import { parseLegacyCopy, planLegacyImport, normalizeLegacyConfirmationIds, commitLegacyImport, previewLegacyUndo, undoRangeOf, applyLegacyUndo, listLegacyBatches, H_LEGACY_POLICY_VERSION } from './h-memory-legacy-adapter.js';
import { createHMemory416 } from './h-memory-416.js';
import { createPortableArchive, validatePortableArchive } from './h-memory-416-archive.js';

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function scopeIdOf(scope) {
  return scope && typeof scope === 'object' && typeof scope.workspaceId === 'string' && scope.workspaceId
    ? scope.workspaceId : null;
}

export function createHMemoryService({ dataDir, now = () => Date.now(), capacity = 5000, reinforcementPolicy = {}, openStore = openHMemoryStore, resolveBinding = null } = {}) {
  let store = null;
  let unavailableCode = null;
  const legacyPreviews = new Map();
  const legacyUndoPreviews = new Map();
  const LEGACY_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const LEGACY_UNDO_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const correctionPreviews = new Map();
  const synthesisPreviews = new Map();
  const CORRECTION_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const SYNTHESIS_PREVIEW_TTL_MS = 10 * 60 * 1000;
  const H_RAW_QUOTE_MAX = 4000;
  const changeListeners = new Set();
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
  const orderedPersonKinds = new Set(H_PERSON_KINDS);
  const orderedNameKinds = new Set(H_NAME_KINDS);
  const orderedQuotePolicies = new Set(H_QUOTE_POLICIES);
  const orderedClaimRoles = new Set(H_CLAIM_ROLES);
  const orderedRoleResolutions = new Set(H_ROLE_RESOLUTIONS);
  const orderedClaimCertainties = new Set(H_CLAIM_CERTAINTIES);

  function onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    changeListeners.add(listener);
    return () => changeListeners.delete(listener);
  }
  function emitChange(event) {
    for (const listener of [...changeListeners]) {
      try { listener(event); } catch { /* consumers must not break H writes */ }
    }
  }
  const h416 = store ? createHMemory416({ store, now, onChange: (event) => emitChange(event), resolveBinding }) : null;
  function derivedDependents(memoryId) {
    try { return store.listDerivedMemories(memoryId); } catch { return []; }
  }
  function personAffectedMemories(workspaceId, personId) {
    const direct = store.listMemoriesForPerson(workspaceId, personId);
    const affected = new Set(direct);
    for (const memoryId of direct) for (const derivedId of derivedDependents(memoryId)) affected.add(derivedId);
    return [...affected];
  }
  function sha256Text(value) { return crypto.createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex'); }
  function subjectKindForPersonKind(kind) {
    if (kind === 'user') return 'user';
    if (kind === 'agent') return 'agent';
    if (kind === 'group') return 'other';
    return 'other';
  }
  function memoryAudienceList(memory) {
    try {
      const parsed = JSON.parse(memory?.audience || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  function intersectHAudiences(lists) {
    const sets = [];
    for (const list of lists) {
      const aud = normalizeAudience(list);
      if (!aud.ok) return aud;
      if (aud.audiences.includes('*')) continue;
      sets.push(new Set(aud.audiences));
    }
    if (sets.length === 0) return { ok: true, audiences: ['*'] };
    let current = sets[0];
    for (const next of sets.slice(1)) current = new Set([...current].filter((item) => next.has(item)));
    if (current.size === 0) return { ok: false, code: 'empty-audience-intersection' };
    return { ok: true, audiences: [...current].sort() };
  }
  function ownershipGateOn() {
    return Boolean(h416 && typeof h416.agentGateEnabled === 'function' && h416.agentGateEnabled());
  }
  function ownershipInfo(memoryId) {
    if (!h416 || typeof h416.ownershipOf !== 'function') return null;
    try { return h416.ownershipOf(memoryId); } catch { return null; }
  }
  function liveOwnerBinding(scope, workspaceId) {
    const ownerId = typeof scope?.ownerId === 'string' && scope.ownerId ? scope.ownerId : null;
    if (!ownershipGateOn()) return { ok: true, gate: false, ownerId, binding: null };
    if (!ownerId) return fail('owner-required');
    if (typeof scope?.sessionId !== 'string' || !scope.sessionId) return fail('owner-session-required');
    let resolved;
    try { resolved = resolveBinding(scope.sessionId); } catch { resolved = null; }
    if (!resolved || resolved.ok !== true) return fail(resolved?.code ?? 'owner-unresolved');
    const b = resolved.binding ?? resolved;
    if (!b || typeof b.ownerId !== 'string' || !b.ownerId || typeof b.workspaceId !== 'string'
      || typeof b.sessionId !== 'string' || b.sessionId !== scope.sessionId
      || typeof b.channelKey !== 'string' || !b.channelKey) return fail('owner-binding-invalid');
    if (b.workspaceId !== workspaceId) return fail('workspace-mismatch');
    if (b.ownerId !== ownerId) return fail('persona-owner-changed');
    if (!Number.isInteger(b.channelRevision)) return fail('binding-generation-required');
    if (Number.isInteger(scope?.ownerBindingRevision) && scope.ownerBindingRevision !== b.channelRevision) {
      return fail('binding-changed');
    }
    return {
      ok: true, gate: true, ownerId,
      binding: {
        ownerId: b.ownerId, workspaceId: b.workspaceId, sessionId: b.sessionId,
        channelKey: b.channelKey, channelId: b.channelId ?? null, channelRevision: b.channelRevision,
      },
    };
  }
  function ownedForScope(memoryId, scope, workspaceId) {
    if (!ownershipGateOn()) return true;
    const ownerId = typeof scope?.ownerId === 'string' && scope.ownerId ? scope.ownerId : null;
    const ownership = ownershipInfo(memoryId);
    return Boolean(ownerId && ownership && ownership.workspaceId === workspaceId && ownership.ownerId === ownerId);
  }
  /**
   * 4.19 fail-closed source audit for synthesis and explicit derivations.
   * When per-individual ownership is enabled, every source must be active,
   * have live evidence and carry ownership for the same workspace and fish as
   * the caller. Unknown, mixed or revoked sources never reach a derivation.
   */
  function auditDerivationSource(scope, memory) {
    const workspaceId = scopeIdOf(scope);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    if (memory.status !== 'active') return fail('source-not-active', { memoryId: memory.id, status: memory.status });
    const derived = store.derivedStatus(memory.id);
    if (derived.isDerived && derived.stale) return fail('source-stale-derived', { memoryId: memory.id, derivedStatus: derived });
    const linkIds = new Set([...store.sourceLinkIds(memory.id), ...(memory.current_source_id ? [memory.current_source_id] : [])]);
    const liveSourceIds = [];
    for (const sourceId of linkIds) {
      const source = store.sourceRow(sourceId);
      if (!source || source.scope_id !== workspaceId || source.revoked_at || source.purged_at) continue;
      liveSourceIds.push(sourceId);
    }
    if (liveSourceIds.length === 0) return fail('source-unavailable', { memoryId: memory.id });
    let ownership = null;
    if (ownershipGateOn()) {
      ownership = ownershipInfo(memory.id);
      if (!ownership) return fail('ownership-unknown', { memoryId: memory.id });
      if (ownership.workspaceId !== workspaceId) return fail('ownership-mismatch', { memoryId: memory.id });
      const ownerId = typeof scope?.ownerId === 'string' && scope.ownerId ? scope.ownerId : null;
      if (!ownerId) return fail('owner-required', { memoryId: memory.id });
      if (ownership.ownerId !== ownerId) return fail('owner-mismatch', { memoryId: memory.id });
    }
    return { ok: true, liveSourceIds, ownership };
  }
  function derivationAudienceAllows(sourceAudience, derivedAudiences) {
    return derivedAudiences.every((label) => sourceAudience.includes('*') || sourceAudience.includes(label));
  }
  function renderRecordFor(memory, structured, view = {}) {
    return renderPerspective({
      memoryId: memory?.id ?? null, content: memory?.content ?? '',
      legacy: structured?.legacy, identityStatus: structured?.identityStatus,
      claims: structured?.claims ?? [], utterances: structured?.utterances ?? [],
      persons: structured?.persons ?? {}, occurredAt: memory?.valid_from ?? null,
    }, view);
  }
  function neutralViewFor(memory, structured, extra = {}) {
    return renderRecordFor(memory, structured, {
      mode: 'neutral', language: extra.language ?? 'zh',
      narrationAtUtcMs: Number.isFinite(extra.nowUtcMs) ? extra.nowUtcMs : nowMs(),
      timeZone: extra.timeZone ?? null,
    });
  }
  function memoryScoped(scope, memoryId) {
    const workspaceId = scopeIdOf(scope);
    if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    return { ok: true, workspaceId, memory };
  }

  function view(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope);
    if (!workspaceId) return fail('h-scope-required');
    const summary = store.summarizeScope({ actor: workspaceId, scopeId: workspaceId });
    if (!summary.ok) return summary;
    const list = store.listForScope({ actor: workspaceId, scopeId: workspaceId, includeArchived: true });
    if (!list.ok) return list;
    const h416Policy = h416 ? h416.policy(workspaceId) : null;
    return {
      ok: true, storage: 'sqlite', schemaVersion: H_MEMORY_SCHEMA_VERSION,
      identitySchemaVersion: store.meta('identity_schema') ?? null,
      workspaceId, summary, items: list.items,
      policy: store.policy(),
      autoInject: h416Policy?.contextEnabled === true, modelCall: false, externalDelivery: false,
      defaultContextEnabled: false,
      h416Policy,
    };
  }

  function search(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const query = typeof input.query === 'string' ? input.query.trim() : '';
    if (!query) return { ok: true, items: [], total: 0 };
    return store.searchMemory({ actor: workspaceId, query, scopeId: workspaceId, limit: input.limit ?? 20,
      includeReferences: input.includeReferences === true, includeHistory: input.includeHistory === true });
  }

  function detail(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.getMemory({ memoryId, actor: workspaceId, purpose: null });
    if (!memory.ok) return memory;
    if (memory.memory.scope_id !== workspaceId) return fail('not-found');
    const history = store.getHistory({ memoryId, actor: workspaceId });
    const reinforcements = store.listReinforcements({ memoryId, actor: workspaceId });
    return {
      ...memory, history: history.ok ? history.versions : [],
      reinforcements: reinforcements.ok ? reinforcements.items : [],
      neutralView: neutralViewFor(memory.memory, memory.structured),
    };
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
    const candidateAudience = normalizeAudience(audience);
    if (!candidateAudience.ok) return fail('invalid-audience');
    if (ownershipGateOn() && typeof scope?.ownerId === 'string' && scope.ownerId
      && typeof input.ownerId === 'string' && input.ownerId && input.ownerId !== scope.ownerId) {
      return fail('owner-mismatch');
    }
    let derivationOwner = null;
    let derivationSourceIds = [];
    if (input.derivations !== undefined && input.derivations !== null) {
      if (!Array.isArray(input.derivations)) return fail('invalid-derivations');
      const seenDerivations = new Set();
      for (const raw of input.derivations) {
        if (!raw || typeof raw !== 'object' || typeof raw.sourceMemoryId !== 'string' || !raw.sourceMemoryId) {
          return fail('invalid-derivation');
        }
        if (seenDerivations.has(raw.sourceMemoryId)) return fail('invalid-derivation');
        seenDerivations.add(raw.sourceMemoryId);
        const sourceMemory = store.memoryRow(raw.sourceMemoryId);
        if (!sourceMemory || sourceMemory.scope_id !== workspaceId) return fail('invalid-derivation-source');
        const audit = auditDerivationSource(scope, sourceMemory);
        if (!audit.ok) return audit;
        if (!derivationAudienceAllows(memoryAudienceList(sourceMemory), candidateAudience.audiences)) {
          return fail('derivation-audience-widened', { memoryId: sourceMemory.id });
        }
        if (audit.ownership) {
          if (!derivationOwner) derivationOwner = audit.ownership;
          else if (derivationOwner.ownerId !== audit.ownership.ownerId || derivationOwner.workspaceId !== audit.ownership.workspaceId) {
            return fail('derivation-owner-mismatch');
          }
        }
      }
      derivationSourceIds = [...seenDerivations];
    }
    if (input.utterance !== undefined && input.utterance !== null
      && (typeof input.utterance !== 'object' || Array.isArray(input.utterance))) return fail('invalid-utterance');
    const utteranceInput = input.utterance && typeof input.utterance === 'object' && !Array.isArray(input.utterance)
      ? input.utterance : null;
    if (input.claims !== undefined && !Array.isArray(input.claims)) return fail('invalid-structured-claims');
    const claimsInput = Array.isArray(input.claims) ? input.claims : [];
    let source = null;
    let sourceCreated = false;
    let structured = null;
    if (utteranceInput) {
      const quotePolicy = utteranceInput.quotePolicy === undefined ? 'reference-only' : utteranceInput.quotePolicy;
      if (!orderedQuotePolicies.has(quotePolicy)) return fail('invalid-quote-policy');
      const sourceKind = utteranceInput.sourceKind ?? (quotePolicy === 'stored' ? 'utterance' : 'utterance-reference');
      const sourceModule = utteranceInput.sourceModule ?? 'manual';
      const sourceRef = utteranceInput.originRef ?? input.sourceRef ?? null;
      const occurredAt = utteranceInput.occurredAt ?? input.occurredAt ?? null;
      const capturedAt = utteranceInput.capturedAt ?? null;
      const sourceIdem = utteranceInput.idempotencyKey ?? (input.idempotencyKey ? `${input.idempotencyKey}:utterance` : null);
      const rawText = typeof utteranceInput.rawText === 'string' ? utteranceInput.rawText : '';
      const explicitSourceId = typeof utteranceInput.sourceId === 'string' && utteranceInput.sourceId ? utteranceInput.sourceId : null;
      if (rawText.length > H_RAW_QUOTE_MAX) return fail('raw-quote-too-long');
      if (explicitSourceId) {
        if (rawText) return fail('utterance-source-or-raw-text');
        const row = store.sourceRow(explicitSourceId);
        if (!row || row.scope_id !== workspaceId || row.revoked_at || row.purged_at) return fail('invalid-or-revoked-source');
        if (quotePolicy === 'stored' && (typeof row.content !== 'string' || !row.content)) return fail('raw-quote-unavailable');
        source = { ok: true, sourceId: explicitSourceId };
      } else if (quotePolicy === 'stored') {
        if (!rawText) return fail('raw-quote-required');
        source = store.recordSource({
          scopeId: workspaceId, actor: workspaceId, kind: sourceKind, module: sourceModule, ref: sourceRef,
          content: rawText, capturedAt, occurredAt, idempotencyKey: sourceIdem, sensitivity: input.sensitivity ?? 'normal',
        });
        sourceCreated = source.ok;
      } else {
        source = store.recordSourceReference({
          scopeId: workspaceId, actor: workspaceId, kind: sourceKind, module: sourceModule, ref: sourceRef,
          occurredAt, capturedAt, idempotencyKey: sourceIdem, sensitivity: input.sensitivity ?? 'normal',
          digest: typeof utteranceInput.digest === 'string' ? utteranceInput.digest : null,
        });
        sourceCreated = source.ok;
      }
      if (!source.ok) return source;
      structured = {
        utterances: [{
          id: utteranceInput.id, sourceId: source.sourceId, speakerPersonId: utteranceInput.speakerPersonId ?? null,
          listenerPersonId: utteranceInput.listenerPersonId ?? null, occurredAt, capturedAt,
          scene: utteranceInput.scene ?? null, sessionId: utteranceInput.sessionId ?? null,
          originModule: utteranceInput.originModule ?? sourceModule, originRef: utteranceInput.originRef ?? sourceRef,
          quotePolicy, rawQuoteSha256: utteranceInput.rawQuoteSha256 ?? null,
        }],
        claims: claimsInput,
      };
    } else if (input.structured !== undefined && input.structured !== null) {
      source = store.recordSource({
        scopeId: workspaceId, actor: workspaceId, kind: 'user_statement', module: 'manual', ref: input.sourceRef ?? null,
        content: input.content.trim(), occurredAt: input.occurredAt ?? null, idempotencyKey: input.idempotencyKey ?? null,
        sensitivity: input.sensitivity ?? 'normal',
      });
      if (!source.ok) return source;
      sourceCreated = true;
      structured = input.structured;
    } else {
      source = store.recordSource({
        scopeId: workspaceId, actor: workspaceId, kind: 'user_statement', module: 'manual', ref: input.sourceRef ?? null,
        content: input.content.trim(), occurredAt: input.occurredAt ?? null, idempotencyKey: input.idempotencyKey ?? null,
        sensitivity: input.sensitivity ?? 'normal',
      });
      if (!source.ok) return source;
      sourceCreated = true;
      if (claimsInput.length > 0) structured = { claims: claimsInput };
    }
    if (!source.ok) return source;
    const created = store.createMemory({
      scopeId: workspaceId, actor: workspaceId, kind: input.kind ?? 'event', content: input.content.trim(),
      subject: input.subject ?? null, subjectKind: input.subjectKind ?? 'user', originKind: input.originKind ?? 'live',
      audience, epistemic: input.epistemic ?? 'user_stated', confidence: input.confidence ?? 'confirmed',
      importance: input.importance ?? 'normal', status: 'candidate', sourceIds: [source.sourceId],
      idempotencyKey: input.idempotencyKey ?? null, validFrom: input.validFrom ?? null, validTo: input.validTo ?? null,
      sensitivity: input.sensitivity ?? 'normal', reason: 'manual-candidate', structured,
      derivations: input.derivations ?? null,
    });
    if (!created.ok) {
      if (sourceCreated) {
        try { store.revokeSource({ sourceId: source.sourceId, actor: workspaceId, reason: 'candidate-create-failed' }); } catch { /* best effort; the memory was not created */ }
      }
      return { ...created, sourceId: source.sourceId };
    }
    if (!derivationOwner && ownershipGateOn() && input.ownerBoundWrite === true
      && typeof scope?.ownerId === 'string' && scope.ownerId) {
      const owner = liveOwnerBinding(scope, workspaceId);
      if (!owner.ok) {
        if (created.deduplicated !== true) {
          try { store.deleteMemory({ memoryId: created.memoryId, actor: workspaceId, confirm: true,
            reason: 'ownership-assignment-failed' }); } catch { /* fail closed */ }
        }
        return fail(owner.code ?? 'ownership-assignment-failed', { memoryId: created.memoryId });
      }
      const assigned = h416.assignOwnership(created.memoryId, owner.binding, candidateAudience.audiences);
      if (!assigned.ok) {
        if (created.deduplicated !== true) {
          try { store.deleteMemory({ memoryId: created.memoryId, actor: workspaceId, confirm: true,
            reason: 'ownership-assignment-failed' }); } catch { /* fail closed */ }
        }
        return fail(assigned.code ?? 'ownership-assignment-failed', { memoryId: created.memoryId });
      }
    }
    if (derivationOwner) {
      if (created.deduplicated === true) {
        const existingOwnership = ownershipInfo(created.memoryId);
        if (!existingOwnership || existingOwnership.ownerId !== derivationOwner.ownerId
          || existingOwnership.workspaceId !== workspaceId) {
          return fail('ownership-conflict', { memoryId: created.memoryId });
        }
      }
      const assigned = h416.assignDerivedOwnership(created.memoryId, {
        workspaceId, ownerId: derivationOwner.ownerId, sourceMemoryIds: derivationSourceIds,
        audience: candidateAudience.audiences,
      });
      if (!assigned.ok) {
        try {
          store.deleteMemory({ memoryId: created.memoryId, actor: workspaceId, confirm: true,
            reason: 'derivation-ownership-failed' });
        } catch { /* fail closed: the candidate stays unowned and owner-only */ }
        return fail(assigned.code ?? 'ownership-assignment-failed', { memoryId: created.memoryId });
      }
    }
    emitChange({
      type: 'memory-changed', workspaceId, memoryId: created.memoryId, change: 'candidate-created',
      reason: 'manual-candidate', versionNo: 1, revisionToken: created.revisionToken ?? null,
      affectedMemoryIds: [], derivedDependents: [], sourceId: source.sourceId,
    });
    return { ...created, sourceId: source.sourceId };
  }

  function confirm(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.confirmMemory({ memoryId, actor: workspaceId });
    if (result.ok) {
      h416?.onConfirmed(memoryId);
      emitChange({
      type: 'memory-changed', workspaceId, memoryId, change: 'confirmed', reason: 'user-confirmed',
      versionNo: result.versionNo ?? store.memoryRevisionToken(memoryId)?.versionNo ?? null,
      revisionToken: result.revisionToken ?? store.memoryRevisionToken(memoryId)?.token ?? null,
      affectedMemoryIds: derivedDependents(memoryId), derivedDependents: derivedDependents(memoryId),
      });
    }
    return result;
  }

  function correct(scope, memoryId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.correctMemory({ memoryId, actor: workspaceId, content: input.content, reason: input.reason ?? 'user-corrected',
      epistemic: input.epistemic, confidence: input.confidence, importance: input.importance });
    if (result.ok) emitChange({
      type: 'memory-changed', workspaceId, memoryId, change: 'corrected', reason: input.reason ?? 'user-corrected',
      versionNo: result.versionNo, revisionToken: result.revisionToken ?? null,
      affectedMemoryIds: derivedDependents(memoryId), derivedDependents: derivedDependents(memoryId),
    });
    return result;
  }

  function archive(scope, memoryId, archiveValue = true) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.archiveMemory({ memoryId, actor: workspaceId, archive: archiveValue });
    if (result.ok) emitChange({
      type: 'memory-changed', workspaceId, memoryId, change: archiveValue ? 'archived' : 'unarchived',
      reason: 'user-archive', versionNo: store.memoryRevisionToken(memoryId)?.versionNo ?? null,
      revisionToken: store.memoryRevisionToken(memoryId)?.token ?? null,
      affectedMemoryIds: derivedDependents(memoryId), derivedDependents: derivedDependents(memoryId),
    });
    return result;
  }

  function setLocked(scope, memoryId, locked) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.setMemoryLocked({ memoryId, actor: workspaceId, locked: Boolean(locked) });
    if (result.ok) emitChange({ type: 'memory-changed', workspaceId, memoryId, change: Boolean(locked) ? 'locked' : 'unlocked',
      reason: 'user-lock', revisionToken: store.memoryRevisionToken(memoryId)?.token ?? null, affectedMemoryIds: [] });
    return result;
  }

  function reinforce(scope, memoryId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.reinforceMemory({ memoryId, actor: workspaceId, evidenceEventId: input.evidenceEventId,
      source: input.source ?? 'user-explicit', kind: input.kind ?? 'explicit', reason: input.reason ?? 'user-request',
      confirm: input.confirm === true });
    if (result.ok) emitChange({ type: 'memory-changed', workspaceId, memoryId, change: 'reinforced',
      reason: input.reason ?? 'user-request', revisionToken: store.memoryRevisionToken(memoryId)?.token ?? null,
      affectedMemoryIds: [] });
    return result;
  }

  function revokeReinforcement(scope, eventId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const row = store.db.prepare('SELECT * FROM reinforcement_events WHERE id=?').get(eventId);
    if (!row) return fail('not-found');
    const memory = store.memoryRow(row.memory_id);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const result = store.revokeReinforcement({ eventId, actor: workspaceId });
    if (result.ok) emitChange({ type: 'memory-changed', workspaceId, memoryId: memory.id, change: 'reinforcement-revoked',
      reason: 'user-revoked-reinforcement', revisionToken: store.memoryRevisionToken(memory.id)?.token ?? null,
      affectedMemoryIds: [] });
    return result;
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
    const dependents = derivedDependents(memoryId);
    const result = store.deleteMemory({ memoryId, actor: workspaceId, confirm: input.confirm === true,
      purgeSourceCopies: input.purgeSourceCopies === true, reason: input.reason ?? 'user-delete' });
    if (result.ok) emitChange({
      type: 'memory-changed', workspaceId, memoryId, change: 'deleted', reason: input.reason ?? 'user-delete',
      versionNo: null, revisionToken: null, affectedMemoryIds: dependents, derivedDependents: dependents,
    });
    return result;
  }

  function grant(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    let binding = null;
    if (typeof resolveBinding === 'function' && typeof input.subjectId === 'string' && input.subjectId.startsWith('agent:')) {
      const sessionId = input.subjectId.slice('agent:'.length);
      let resolved;
      try { resolved = resolveBinding(sessionId); } catch { resolved = null; }
      if (!resolved || resolved.ok !== true) return fail(resolved?.code ?? 'owner-unresolved');
      const b = resolved.binding ?? resolved;
      if (!b || typeof b.ownerId !== 'string' || !b.ownerId || typeof b.workspaceId !== 'string'
        || typeof b.sessionId !== 'string' || b.sessionId !== sessionId || typeof b.channelKey !== 'string' || !b.channelKey) {
        return fail('owner-binding-invalid');
      }
      if (b.workspaceId !== workspaceId) return fail('workspace-mismatch');
      if (!Number.isInteger(b.channelRevision)) return fail('binding-generation-required');
      binding = {
        ownerId: b.ownerId, workspaceId: b.workspaceId, sessionId: b.sessionId,
        channelKey: b.channelKey, channelId: b.channelId ?? null, channelRevision: b.channelRevision,
      };
    }
    const result = store.addGrant({ scopeId: workspaceId, actor: workspaceId, subjectId: input.subjectId,
      actions: input.actions, purposes: input.purposes ?? ['*'], expiresAt: input.expiresAt ?? null, note: input.note ?? null });
    if (!result.ok || !binding) return result;
    const bound = h416?.bindGrant?.(result.grantId, binding);
    if (bound?.ok) return result;
    try { store.revokeGrant({ grantId: result.grantId, actor: workspaceId }); } catch { /* invalidate the unusable grant */ }
    return bound ?? fail('grant-binding-unavailable');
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
    const result = store.setMemoryMark({ memoryId, actor: workspaceId, mark });
    if (result.ok) emitChange({ type: 'memory-changed', workspaceId, memoryId, change: 'marked', reason: mark,
      revisionToken: store.memoryRevisionToken(memoryId)?.token ?? null, affectedMemoryIds: [] });
    return result;
  }
  function clearMark(scope, memoryId, mark) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const result = store.clearMemoryMark({ memoryId, actor: workspaceId, mark });
    if (result.ok) emitChange({ type: 'memory-changed', workspaceId, memoryId, change: 'mark-cleared', reason: mark,
      revisionToken: store.memoryRevisionToken(memoryId)?.token ?? null, affectedMemoryIds: [] });
    return result;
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
      persons: (t.persons ?? []).filter((p) => p.workspace_id === workspaceId),
      personNames: (t.personNames ?? []).filter((n) => n.workspace_id === workspaceId),
      utteranceEvents: (t.utteranceEvents ?? []).filter((u) => u.workspace_id === workspaceId),
      claims: (t.claims ?? []).filter((c) => c.workspace_id === workspaceId),
      claimRoles: (() => {
        const claimIds = new Set((t.claims ?? []).filter((c) => c.workspace_id === workspaceId).map((c) => c.id));
        return (t.claimRoles ?? []).filter((r) => claimIds.has(r.claim_id));
      })(),
      memoryDerivations: (t.memoryDerivations ?? []).filter((d) => ids.has(d.derived_memory_id)),
      identityBindings: (t.identityBindings ?? []).filter((b) => b.workspace_id === workspaceId),
      // Whole-database H backup: ownership travels with the records. Grant
      // bindings never travel; grants are imported inactive by the store.
      memoryOwnership: (t.memoryOwnership ?? []).filter((row) => row.workspace_id === workspaceId),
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
    const workspaceId = scopeIdOf(scope);
    const result = store.acceptImport(pkg, options);
    if (result.ok && workspaceId) emitChange({ type: 'scope-imported', workspaceId, reason: 'snapshot-imported' });
    return result;
  }

  function rebuildIndex(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    // Index rebuild is global because the FTS table is a derived cache. It
    // never changes canonical memory rows or tombstones.
    return store.rebuildIndex();
  }

  function portableExport(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const mode = input.mode === 'share' ? 'share' : 'backup';
    return createPortableArchive({ store, workspaceId, mode, now: nowMs(), ext: h416 });
  }

  function portableVerify(scope, archive) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const valid = validatePortableArchive(archive);
    if (!valid.ok) return valid;
    if (archive.mode === 'backup' && archive.scopeId !== workspaceId) return fail('archive-scope-mismatch');
    return { ...valid, rebuildSupportedHere: false,
      hint: 'Rebuilding uses the offline CLI into a brand-new H directory; the live H service never overlays current data.' };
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
    if (result.ok) {
      legacyPreviews.delete(input.previewId);
      h416?.recordReconciliation(scope, { batchId: result.batchId, fileDigest: entry.fileDigest, counts: result.counts });
      emitChange({ type: 'legacy-imported', workspaceId, batchId: result.batchId });
    }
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
    if (result.ok) emitChange({ type: 'legacy-undone', workspaceId, batchId: entry.batchId });
    return result;
  }
  function legacyBatches(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return listLegacyBatches(store, { workspaceId });
  }

  /* ---------------------------------------------------------------------
   * 4.14 identity, structure, perspective and correction APIs (no RPC/UI
   * wiring in this file; the Host/lead wires these methods explicitly).
   * ------------------------------------------------------------------- */
  function persons(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.listPersons({ scopeId: workspaceId, actor: workspaceId });
  }
  function personAdd(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const kind = input.kind ?? 'other';
    if (!orderedPersonKinds.has(kind)) return fail('invalid-person-kind');
    const nameKind = input.nameKind ?? 'display';
    if (!orderedNameKinds.has(nameKind)) return fail('invalid-name-kind');
    const result = store.createPerson({ scopeId: workspaceId, actor: workspaceId, kind, displayName: input.displayName ?? input.name, nameKind });
    if (result.ok) emitChange({ type: 'person-changed', workspaceId, personId: result.personId, change: 'created', affectedMemoryIds: [] });
    return result;
  }
  function personRename(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const personId = input.personId;
    if (typeof personId !== 'string' || !personId) return fail('person-id-required');
    const row = store.personRow(personId);
    if (!row || row.workspace_id !== workspaceId) return fail('not-found');
    const result = store.renamePerson({ personId, actor: workspaceId, name: input.name, reason: input.reason ?? 'person-renamed' });
    if (!result.ok) return result;
    const affectedMemoryIds = personAffectedMemories(workspaceId, personId);
    emitChange({ type: 'person-changed', workspaceId, personId, change: 'renamed',
      previousDisplayName: result.previousDisplayName, displayName: result.person?.displayName ?? null, affectedMemoryIds });
    return { ...result, affectedMemoryIds };
  }
  function personAliasAdd(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const personId = input.personId;
    if (typeof personId !== 'string' || !personId) return fail('person-id-required');
    const row = store.personRow(personId);
    if (!row || row.workspace_id !== workspaceId) return fail('not-found');
    const nameKind = input.nameKind ?? 'alias';
    if (!orderedNameKinds.has(nameKind)) return fail('invalid-name-kind');
    const result = store.addPersonName({ personId, actor: workspaceId, name: input.name, nameKind,
      validFrom: input.validFrom ?? null, validTo: input.validTo ?? null, sourceId: input.sourceId ?? null,
      primary: input.primary === true });
    if (!result.ok) return result;
    const affectedMemoryIds = personAffectedMemories(workspaceId, personId);
    emitChange({ type: 'person-changed', workspaceId, personId, change: 'alias-added',
      nameKind, affectedMemoryIds });
    return { ...result, affectedMemoryIds };
  }
  function personResolve(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return store.resolvePersonByName({ scopeId: workspaceId, name: input.name });
  }
  function identityBind(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const result = store.setIdentityBinding({ workspaceId, role: input.role, personId: input.personId, actor: workspaceId });
    if (result.ok) emitChange({ type: 'identity-binding-changed', workspaceId, role: input.role, personId: input.personId, change: 'bound' });
    return result;
  }
  function identityUnbind(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const role = typeof input === 'string' ? input : input?.role;
    const result = store.clearIdentityBinding({ workspaceId, role, actor: workspaceId });
    if (result.ok) emitChange({ type: 'identity-binding-changed', workspaceId, role, personId: null, change: 'unbound' });
    return result;
  }
  function identityBindings(scope) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    return { ok: true, workspaceId, items: store.listIdentityBindings(workspaceId) };
  }

  function utteranceAdd(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (typeof input.memoryId !== 'string' || !input.memoryId) return fail('memory-id-required');
    const memory = store.memoryRow(input.memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const quotePolicy = input.quotePolicy === undefined ? 'reference-only' : input.quotePolicy;
    if (!orderedQuotePolicies.has(quotePolicy)) return fail('invalid-quote-policy');
    const rawText = typeof input.rawText === 'string' ? input.rawText : '';
    if (rawText.length > H_RAW_QUOTE_MAX) return fail('raw-quote-too-long');
    let sourceId = typeof input.sourceId === 'string' && input.sourceId ? input.sourceId : null;
    let sourceCreated = false;
    if (sourceId) {
      if (rawText) return fail('utterance-source-or-raw-text');
      const row = store.sourceRow(sourceId);
      if (!row || row.scope_id !== workspaceId || row.revoked_at || row.purged_at) return fail('invalid-or-revoked-source');
      if (quotePolicy === 'stored' && (typeof row.content !== 'string' || !row.content)) return fail('raw-quote-unavailable');
    } else if (quotePolicy === 'stored') {
      if (!rawText) return fail('raw-quote-required');
      const source = store.recordSource({
        scopeId: workspaceId, actor: workspaceId, kind: input.sourceKind ?? 'utterance',
        module: input.sourceModule ?? 'manual', ref: input.originRef ?? null, content: rawText,
        capturedAt: input.capturedAt ?? null, occurredAt: input.occurredAt ?? null,
        idempotencyKey: input.idempotencyKey ?? null, sensitivity: input.sensitivity ?? 'normal',
      });
      if (!source.ok) return source;
      sourceId = source.sourceId;
      sourceCreated = true;
    } else {
      const source = store.recordSourceReference({
        scopeId: workspaceId, actor: workspaceId, kind: input.sourceKind ?? 'utterance-reference',
        module: input.sourceModule ?? 'manual', ref: input.originRef ?? null, occurredAt: input.occurredAt ?? null,
        capturedAt: input.capturedAt ?? null, idempotencyKey: input.idempotencyKey ?? null,
        sensitivity: input.sensitivity ?? 'normal', digest: input.digest ?? null,
      });
      if (!source.ok) return source;
      sourceId = source.sourceId;
      sourceCreated = true;
    }
    const result = store.recordUtterance({
      scopeId: workspaceId, actor: workspaceId, memoryId: input.memoryId, sourceId,
      speakerPersonId: input.speakerPersonId ?? null, listenerPersonId: input.listenerPersonId ?? null,
      occurredAt: input.occurredAt ?? null, capturedAt: input.capturedAt ?? null, scene: input.scene ?? null,
      sessionId: input.sessionId ?? null, originModule: input.originModule ?? input.sourceModule ?? null,
      originRef: input.originRef ?? null, quotePolicy,
    });
    if (!result.ok) {
      if (sourceCreated) { try { store.revokeSource({ sourceId, actor: workspaceId, reason: 'utterance-add-failed' }); } catch { /* best effort */ } }
      return result;
    }
    emitChange({ type: 'memory-changed', workspaceId, memoryId: input.memoryId, change: 'utterance-added',
      versionNo: result.versionNo, revisionToken: result.revisionToken?.token ?? null,
      affectedMemoryIds: derivedDependents(input.memoryId), derivedDependents: derivedDependents(input.memoryId) });
    return { ...result, sourceId };
  }

  function claimAdd(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (typeof input.memoryId !== 'string' || !input.memoryId) return fail('memory-id-required');
    const memory = store.memoryRow(input.memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const cause = input.certainty ?? 'medium';
    if (!orderedClaimCertainties.has(cause)) return fail('invalid-certainty');
    const roles = Array.isArray(input.roles) ? input.roles : [];
    for (const role of roles) {
      if (!role || !orderedClaimRoles.has(role.role)) return fail('invalid-claim-role');
      if (role.resolution !== undefined && !orderedRoleResolutions.has(role.resolution)) return fail('invalid-role-resolution');
      if (role.certainty !== undefined && !orderedClaimCertainties.has(role.certainty)) return fail('invalid-role-certainty');
      if (role.personId && (!store.personRow(role.personId) || store.personRow(role.personId).workspace_id !== workspaceId)) return fail('invalid-person');
      if ((role.resolution ?? (role.personId ? 'resolved' : 'unresolved')) === 'resolved' && !role.personId) return fail('resolved-role-requires-person');
    }
    const result = store.addClaim({
      scopeId: workspaceId, actor: workspaceId, memoryId: input.memoryId, utteranceId: input.utteranceId ?? null,
      parentClaimId: input.parentClaimId ?? null, layer: input.layer ?? null, predicate: input.predicate ?? null,
      objectText: input.objectText ?? null, occurredAt: input.occurredAt ?? null, certainty: cause,
      reported: input.reported === true, roles, id: input.id ?? null,
    });
    if (!result.ok) return result;
    emitChange({ type: 'memory-changed', workspaceId, memoryId: input.memoryId, change: 'claim-added',
      versionNo: result.versionNo, revisionToken: result.revisionToken?.token ?? null,
      affectedMemoryIds: derivedDependents(input.memoryId), derivedDependents: derivedDependents(input.memoryId) });
    return result;
  }

  function render(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (typeof input.memoryId !== 'string' || !input.memoryId) return fail('memory-id-required');
    const loaded = store.getMemory({ memoryId: input.memoryId, actor: workspaceId, purpose: null });
    if (!loaded.ok) return loaded;
    if (loaded.memory.scope_id !== workspaceId) return fail('not-found');
    const mode = H_PERSPECTIVE_MODES.includes(input.mode) ? input.mode : 'neutral';
    const view = renderRecordFor(loaded.memory, loaded.structured, {
      mode, viewerPersonId: input.viewerPersonId ?? null, addresseePersonId: input.addresseePersonId ?? null,
      scene: input.scene ?? null, language: input.language === 'en' ? 'en' : 'zh',
      narrationAtUtcMs: Number.isFinite(input.nowUtcMs) ? input.nowUtcMs : nowMs(),
      timeZone: typeof input.timeZone === 'string' ? input.timeZone : null,
    });
    return { ...view, ok: true, memoryId: input.memoryId, revisionToken: loaded.revisionToken,
      stale: loaded.stale, derivedStatus: loaded.derivedStatus };
  }
  function memoryRevision(scope, memoryId) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    const revisionToken = store.memoryRevisionToken(memoryId);
    const derivedStatus = store.derivedStatus(memoryId);
    return { ok: true, memoryId, revisionToken, derivedStatus, stale: derivedStatus.isDerived && derivedStatus.stale };
  }

  function candidateForG(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (ownershipGateOn() && (typeof scope?.ownerId !== 'string' || !scope.ownerId)) return fail('owner-required');
    if (typeof scope?.sessionId !== 'string' || !scope.sessionId
      || typeof scope?.contextAudience !== 'string' || !scope.contextAudience) return fail('g-scope-required');
    if (typeof input.memoryId !== 'string' || !input.memoryId) return fail('memory-id-required');
    if (ownershipGateOn() && !ownedForScope(input.memoryId, scope, workspaceId)) return fail('ownership-mismatch');
    const loaded = store.getMemory({ memoryId: input.memoryId, actor: workspaceId, purpose: null });
    if (!loaded.ok) return loaded;
    if (loaded.memory.scope_id !== workspaceId) return fail('not-found');
    if (loaded.memory.status !== 'active') return fail('active-required', { status: loaded.memory.status });
    if (store.activeMarks(input.memoryId).includes('no_proactive')) return fail('no-proactive');
    if (loaded.stale) return fail('stale-derived', { derivedStatus: loaded.derivedStatus });
    if (!store.memoryAudienceAllows(loaded.memory, scope.contextAudience)) return fail('audience-denied');
    const mode = H_PERSPECTIVE_MODES.includes(input.mode) ? input.mode : 'neutral';
    const view = renderRecordFor(loaded.memory, loaded.structured, {
      mode, viewerPersonId: input.viewerPersonId ?? null, addresseePersonId: input.addresseePersonId ?? null,
      scene: input.scene ?? null, language: input.language === 'en' ? 'en' : 'zh',
      narrationAtUtcMs: Number.isFinite(input.nowUtcMs) ? input.nowUtcMs : nowMs(),
      timeZone: typeof input.timeZone === 'string' ? input.timeZone : null,
    });
    const summary = String(view.text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!summary) return fail('empty-candidate-summary');
    const token = loaded.revisionToken?.token ?? null;
    const nowAt = Number.isFinite(input.nowUtcMs) ? input.nowUtcMs : nowMs();
    const dueAtUtcMs = Number.isFinite(input.dueAtUtcMs) ? input.dueAtUtcMs : nowAt;
    const expiresAtUtcMs = Number.isFinite(input.expiresAtUtcMs) ? input.expiresAtUtcMs : dueAtUtcMs + 24 * 60 * 60 * 1000;
    if (!token) return fail('revision-unavailable');
    const id = `gcand_h_${sha256Text([workspaceId, scope.sessionId, scope.contextAudience, input.memoryId, token].join('|')).slice(0, 24)}`;
    const candidate = {
      id, source: 'h-memory', eventId: `h:${input.memoryId}:${token}`, kind: input.kind ?? 'memory-recall',
      category: 'h-memory', mergeGroup: null, workspaceId, sessionId: scope.sessionId,
      contextAudience: scope.contextAudience, channel: input.channel ?? 'local-reminder-center',
      dueAtUtcMs, expiresAtUtcMs, createdAtUtcMs: nowAt, sourceRevision: token,
      sourceRef: { kind: 'h-memory', id: input.memoryId, versionNo: loaded.revisionToken.versionNo,
        revisionToken: token, contentHash: loaded.revisionToken.contentHash },
      summary, perspective: { mode, viewerPersonId: input.viewerPersonId ?? null,
        addresseePersonId: input.addresseePersonId ?? null, scene: input.scene ?? null,
        language: input.language === 'en' ? 'en' : 'zh' },
    };
    if (input.title) candidate.title = String(input.title).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
    const authVersion = Number.isInteger(input.authorizationVersion) ? input.authorizationVersion
      : (Number.isInteger(scope?.authorizationVersion) ? scope.authorizationVersion : null);
    if (authVersion !== null) candidate.authorizationVersion = authVersion;
    return { ok: true, previewOnly: true, written: false, sent: false, memoryId: input.memoryId,
      revisionToken: loaded.revisionToken, candidate, view: { mode: view.mode, renderedMode: view.renderedMode,
        text: view.text, quote: view.quote, identityStatus: view.identityStatus, fallback: view.fallback } };
  }

  function validateCandidateForG(scopeOrInput, maybeInput) {
    const missing = requireStore(); if (missing) return missing;
    let input = maybeInput && typeof maybeInput === 'object' ? maybeInput : (scopeOrInput && typeof scopeOrInput === 'object' ? scopeOrInput : {});
    const workspaceId = scopeIdOf(scopeOrInput) ?? (typeof input.workspaceId === 'string' ? input.workspaceId : null);
    if (!workspaceId) return fail('h-scope-required');
    if (ownershipGateOn() && (!scopeOrInput || typeof scopeOrInput.ownerId !== 'string' || !scopeOrInput.ownerId)) {
      return { ok: false, valid: false, code: 'owner-required' };
    }
    const sourceRef = input.sourceRef && typeof input.sourceRef === 'object' ? input.sourceRef : {};
    const memoryId = typeof input.memoryId === 'string' && input.memoryId ? input.memoryId
      : (typeof sourceRef.id === 'string' && sourceRef.id ? sourceRef.id : null);
    if (!memoryId) return { ok: false, valid: false, code: 'memory-id-required' };
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return { ok: false, valid: false, code: 'source-missing' };
    if (ownershipGateOn() && !ownedForScope(memoryId, scopeOrInput, workspaceId)) {
      return { ok: false, valid: false, code: 'ownership-mismatch', current: store.memoryRevisionToken(memoryId) };
    }
    const current = store.memoryRevisionToken(memoryId);
    if (memory.status !== 'active') return { ok: false, valid: false, code: 'source-not-active', status: memory.status, current };
    if (store.activeMarks(memoryId).includes('no_proactive')) return { ok: false, valid: false, code: 'no-proactive', current };
    const expectedToken = input.revisionToken ?? sourceRef.revisionToken ?? null;
    const expectedVersion = input.versionNo ?? sourceRef.versionNo;
    const expectedHash = input.contentHash ?? sourceRef.contentHash;
    if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== current.versionNo) {
      return { ok: false, valid: false, code: 'source-changed', reason: 'version-no-changed', current };
    }
    if (expectedHash && expectedHash !== current.contentHash) {
      return { ok: false, valid: false, code: 'source-changed', reason: 'content-changed', current };
    }
    if (expectedToken && expectedToken !== current.token) {
      return { ok: false, valid: false, code: 'source-changed', reason: 'revision-changed', current };
    }
    const derivedStatus = store.derivedStatus(memoryId);
    if (derivedStatus.isDerived && derivedStatus.stale) {
      return { ok: false, valid: false, code: 'source-stale', derivedStatus, current };
    }
    const contextAudience = typeof input.contextAudience === 'string' ? input.contextAudience.trim()
      : (typeof input.sourceRef?.contextAudience === 'string' ? input.sourceRef.contextAudience.trim() : '');
    if (contextAudience && !store.memoryAudienceAllows(memory, contextAudience)) {
      return { ok: false, valid: false, code: 'audience-denied', current };
    }
    return { ok: true, valid: true, memoryId, current, derivedStatus };
  }

  function revokeSource(scope, sourceId, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const source = store.sourceRow(sourceId);
    if (!source || source.scope_id !== workspaceId) return fail('not-found');
    const memoryIds = store.sourceDeleteInfo(sourceId);
    const result = store.revokeSource({ sourceId, actor: workspaceId, reason: input.reason ?? 'user-revoked-source' });
    if (result.ok) emitChange({ type: 'source-changed', workspaceId, sourceId, change: 'revoked',
      memoryIds, reason: input.reason ?? 'user-revoked-source' });
    return result;
  }

  function buildCorrectionTarget(scope, memory, patch = {}) {
    const workspaceId = scopeIdOf(scope);
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return fail('invalid-correction');
    const allowed = new Set(['content', 'subjectPersonId', 'subject', 'subjectKind', 'kind', 'audience',
      'epistemic', 'confidence', 'importance', 'validFrom', 'validTo', 'claims', 'utterance', 'utterances', 'reason']);
    for (const key of Object.keys(patch)) if (!allowed.has(key)) return fail('invalid-correction-field', { field: key });
    const target = {
      content: memory.content, subject: memory.subject, subjectKind: memory.subject_kind, kind: memory.kind,
      audience: memoryAudienceList(memory), epistemic: memory.epistemic, confidence: memory.confidence,
      importance: memory.importance, validFrom: memory.valid_from, validTo: memory.valid_to,
    };
    if (patch.content !== undefined) {
      if (typeof patch.content !== 'string' || !patch.content.trim()) return fail('empty-memory-content');
      target.content = patch.content;
    }
    if (patch.kind !== undefined) {
      if (!orderedKinds.has(patch.kind)) return fail('invalid-kind');
      target.kind = patch.kind;
    }
    if (patch.epistemic !== undefined) {
      if (!orderedEpistemics.has(patch.epistemic)) return fail('invalid-epistemic');
      target.epistemic = patch.epistemic;
    }
    if (patch.confidence !== undefined) {
      if (!['confirmed', 'medium', 'low'].includes(patch.confidence)) return fail('invalid-confidence');
      target.confidence = patch.confidence;
    }
    if (patch.importance !== undefined) {
      if (!['core', 'important', 'normal', 'low'].includes(patch.importance)) return fail('invalid-importance');
      target.importance = patch.importance;
    }
    if (patch.audience !== undefined) {
      const aud = normalizeAudience(patch.audience);
      if (!aud.ok) return fail('invalid-audience');
      target.audience = aud.audiences;
    }
    if (patch.validFrom !== undefined) {
      if (patch.validFrom !== null && typeof patch.validFrom !== 'string') return fail('invalid-valid-from');
      target.validFrom = patch.validFrom;
    }
    if (patch.validTo !== undefined) {
      if (patch.validTo !== null && typeof patch.validTo !== 'string') return fail('invalid-valid-to');
      target.validTo = patch.validTo;
    }
    if (patch.subjectPersonId !== undefined && patch.subjectPersonId !== null) {
      if (typeof patch.subjectPersonId !== 'string' || !patch.subjectPersonId) return fail('invalid-person');
      const person = store.personView(patch.subjectPersonId, workspaceId);
      if (!person || person.status !== 'active' || !person.displayName) return fail('invalid-person');
      target.subject = person.displayName;
      target.subjectKind = subjectKindForPersonKind(person.kind);
    } else if (patch.subjectPersonId === null) {
      target.subject = null;
    } else if (patch.subject !== undefined) {
      if (patch.subject !== null && typeof patch.subject !== 'string') return fail('invalid-subject');
      if (typeof patch.subject === 'string' && patch.subject.length > 300) return fail('invalid-subject');
      target.subject = patch.subject;
    }
    if (patch.subjectKind !== undefined) {
      if (!orderedSubjects.has(patch.subjectKind)) return fail('invalid-subject-kind');
      target.subjectKind = patch.subjectKind;
    }
    let normalizedStructured = null;
    let structuredChanged = false;
    let clearsClaims = false;
    if (patch.claims !== undefined || patch.utterance !== undefined || patch.utterances !== undefined) {
      const current = store.getStructured(memory.id);
      const currentSpec = store.writableStructuredFromView(current);
      let claims = currentSpec.claims;
      if (patch.claims !== undefined) {
        if (!Array.isArray(patch.claims)) return fail('invalid-structured-claims');
        claims = patch.claims;
      }
      let utterances = [...currentSpec.utterances];
      const utteranceFields = ['id', 'sourceId', 'speakerPersonId', 'listenerPersonId', 'occurredAt', 'capturedAt',
        'scene', 'sessionId', 'originModule', 'originRef', 'quotePolicy', 'rawQuoteSha256'];
      const applyUtterance = (raw) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid-utterance');
        if (raw.rawText !== undefined) return fail('raw-quote-immutable');
        const picked = {};
        for (const field of utteranceFields) if (raw[field] !== undefined) picked[field] = raw[field];
        const index = typeof raw.id === 'string' && raw.id ? utterances.findIndex((u) => u.id === raw.id) : -1;
        if (index >= 0) utterances[index] = { ...utterances[index], ...picked };
        else utterances = [...utterances, picked];
        return null;
      };
      if (patch.utterance !== undefined) {
        const error = applyUtterance(patch.utterance); if (error) return error;
      }
      if (patch.utterances !== undefined) {
        if (!Array.isArray(patch.utterances)) return fail('invalid-structured-utterances');
        for (const raw of patch.utterances) { const error = applyUtterance(raw); if (error) return error; }
      }
      const normalized = store.normalizeStructured({
        scopeId: workspaceId, memoryId: memory.id, actor: workspaceId,
        structured: { utterances, claims },
      });
      if (!normalized.ok) return normalized;
      normalizedStructured = normalized.structured;
      structuredChanged = true;
    } else if (patch.content !== undefined && target.content !== memory.content) {
      // 4.20 W3: the stored neutral content and the structured claims are two
      // descriptions of the same direction. Rewriting only the content would
      // leave old actor/target claims behind for perspective rendering and
      // recall, so a content-only correction explicitly drops the old claims
      // (utterances and the old version snapshot stay in history). The preview
      // must say so before the owner confirms.
      const current = store.getStructured(memory.id);
      const currentSpec = store.writableStructuredFromView(current);
      if (currentSpec.claims.length > 0) {
        const normalized = store.normalizeStructured({
          scopeId: workspaceId, memoryId: memory.id, actor: workspaceId,
          structured: { utterances: currentSpec.utterances, claims: [] },
        });
        if (!normalized.ok) return normalized;
        normalizedStructured = normalized.structured;
        structuredChanged = true;
        clearsClaims = true;
      }
    }
    const changed = target.content !== memory.content || target.subject !== memory.subject
      || target.subjectKind !== memory.subject_kind || target.kind !== memory.kind
      || target.epistemic !== memory.epistemic || target.confidence !== memory.confidence
      || target.importance !== memory.importance || target.validFrom !== memory.valid_from
      || target.validTo !== memory.valid_to
      || JSON.stringify([...target.audience].sort()) !== JSON.stringify([...memoryAudienceList(memory)].sort())
      || structuredChanged;
    return { ok: true, target, changed, structuredChanged, clearsClaims, normalizedStructured };
  }

  function correctPreview(scope, memoryId, patch = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    const memory = store.memoryRow(memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    if (memory.status !== 'active') return fail('active-required', { status: memory.status });
    const built = buildCorrectionTarget(scope, memory, patch);
    if (!built.ok) return built;
    if (!built.changed) return fail('no-changes', { memoryId });
    const revision = store.memoryRevisionToken(memoryId);
    if (!revision) return fail('revision-unavailable');
    const currentStructured = store.getStructured(memoryId);
    const afterStructured = built.structuredChanged
      ? store.structuredViewForSpec({ scopeId: workspaceId, memoryId, structured: built.normalizedStructured })
      : currentStructured;
    let afterMemory = {
      ...memory, content: built.target.content, subject: built.target.subject, subject_kind: built.target.subjectKind,
      kind: built.target.kind, audience: JSON.stringify(built.target.audience), epistemic: built.target.epistemic,
      confidence: built.target.confidence, importance: built.target.importance,
      valid_from: built.target.validFrom, valid_to: built.target.validTo,
    };
    let afterNeutral = neutralViewFor(afterMemory, afterStructured).text;
    if (built.structuredChanged && patch.content === undefined && afterNeutral) {
      // A confirmed structure correction regenerates the derived neutral
      // summary rather than leaving an old name/direction in content.
      built.target.content = afterNeutral;
      afterMemory = { ...afterMemory, content: afterNeutral };
      afterNeutral = neutralViewFor(afterMemory, afterStructured).text;
    }
    const previewId = `hcp_${crypto.randomUUID()}`;
    const confirmationToken = crypto.randomBytes(24).toString('base64url');
    const expiresAtUtcMs = nowMs() + CORRECTION_PREVIEW_TTL_MS;
    const claimsCleared = built.clearsClaims === true;
    const structuredNotice = claimsCleared
      ? '仅修改正文：确认后将清除旧的发言方向结构（claims）；原话与旧版本仍保留在历史中，当前装配不再沿用旧方向。'
      : null;
    correctionPreviews.set(previewId, {
      workspaceId, memoryId, actor: workspaceId, baseVersionNo: revision.versionNo,
      baseContentHash: revision.contentHash, baseRevisionToken: revision.token,
      confirmationToken, expiresAtUtcMs, used: false,
      target: built.target, structuredChanged: built.structuredChanged,
      claimsCleared,
      normalizedStructured: built.normalizedStructured,
      reason: typeof patch.reason === 'string' ? patch.reason : 'user-corrected',
    });
    const beforeNeutral = neutralViewFor(memory, currentStructured).text;
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, memoryId, baseVersionNo: revision.versionNo,
      changed: true, writes: false,
      warnings: claimsCleared ? ['claims-cleared-by-content-correction'] : [],
      structured: {
        changed: built.structuredChanged === true, claimsCleared,
        beforeClaims: currentStructured?.claims?.length ?? 0,
        afterClaims: afterStructured?.claims?.length ?? 0,
        beforeIdentityStatus: currentStructured?.identityStatus ?? null,
        afterIdentityStatus: afterStructured?.identityStatus ?? null,
        notice: structuredNotice,
      },
      before: { content: memory.content, subject: memory.subject, subjectKind: memory.subject_kind,
        kind: memory.kind, audience: memoryAudienceList(memory), epistemic: memory.epistemic,
        confidence: memory.confidence, importance: memory.importance, neutralText: beforeNeutral },
      after: { content: built.target.content, subject: built.target.subject, subjectKind: built.target.subjectKind,
        kind: built.target.kind, audience: built.target.audience, epistemic: built.target.epistemic,
        confidence: built.target.confidence, importance: built.target.importance, neutralText: afterNeutral },
      affectedMemoryIds: derivedDependents(memoryId), derivedDependents: derivedDependents(memoryId),
    };
  }

  function correctApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (input.confirm !== true) return fail('confirmation-required');
    if (typeof input.previewId !== 'string' || !input.previewId) return fail('preview-not-found');
    const entry = correctionPreviews.get(input.previewId);
    if (!entry) return fail('preview-not-found');
    if (entry.used) return fail('preview-used');
    if (entry.workspaceId !== workspaceId) return fail('preview-scope-mismatch');
    if (nowMs() > entry.expiresAtUtcMs) { correctionPreviews.delete(input.previewId); return fail('preview-expired'); }
    if (typeof input.confirmationToken !== 'string' || input.confirmationToken !== entry.confirmationToken) {
      return fail('confirmation-token-invalid');
    }
    const memory = store.memoryRow(entry.memoryId);
    if (!memory || memory.scope_id !== workspaceId) return fail('not-found');
    if (memory.status !== 'active') return fail('active-required', { status: memory.status });
    const current = store.memoryRevisionToken(entry.memoryId);
    if (!current || current.versionNo !== entry.baseVersionNo || current.contentHash !== entry.baseContentHash
      || current.token !== entry.baseRevisionToken) {
      correctionPreviews.delete(input.previewId);
      return fail('revision-conflict', { requiresRepreview: true, current });
    }
    const target = entry.target;
    const result = store.correctMemory({
      memoryId: entry.memoryId, actor: workspaceId, content: target.content,
      reason: typeof input.reason === 'string' ? input.reason : entry.reason,
      epistemic: target.epistemic, confidence: target.confidence, importance: target.importance,
      subject: target.subject, subjectKind: target.subjectKind, kind: target.kind, audience: target.audience,
      validFrom: target.validFrom, validTo: target.validTo,
      structured: entry.structuredChanged ? entry.normalizedStructured : undefined,
    });
    if (!result.ok) return result;
    entry.used = true;
    correctionPreviews.delete(input.previewId);
    const dependents = derivedDependents(entry.memoryId);
    emitChange({
      type: 'memory-changed', workspaceId, memoryId: entry.memoryId, change: 'corrected',
      reason: typeof input.reason === 'string' ? input.reason : entry.reason, versionNo: result.versionNo,
      revisionToken: result.revisionToken ?? null, affectedMemoryIds: dependents, derivedDependents: dependents,
      structuredChanged: entry.structuredChanged, claimsCleared: entry.claimsCleared === true,
    });
    return result;
  }

  function synthesisPreview(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (!Array.isArray(input.memoryIds) || input.memoryIds.length === 0) return fail('memory-ids-required');
    const ids = [...new Set(input.memoryIds.filter((id) => typeof id === 'string' && id))];
    if (ids.length === 0 || ids.length !== input.memoryIds.length) return fail('invalid-memory-ids');
    if (input.content !== undefined && (typeof input.content !== 'string' || !input.content.trim())) return fail('empty-synthesis-content');
    if (typeof input.content === 'string' && input.content.length > 20000) return fail('synthesis-content-too-long');
    const language = input.language === 'en' ? 'en' : 'zh';
    const sources = [];
    const audiences = [];
    const parts = [];
    const sourceIds = [];
    let ownerId = null;
    for (const id of ids) {
      const memory = store.memoryRow(id);
      if (!memory || memory.scope_id !== workspaceId) return fail('not-found', { memoryId: id });
      const audit = auditDerivationSource(scope, memory);
      if (!audit.ok) return audit;
      const revision = store.memoryRevisionToken(id);
      const structured = store.getStructured(id);
      const neutral = neutralViewFor(memory, structured, { language }).text || memory.content;
      parts.push(neutral.replace(/[。.!！?？\s]+$/u, ''));
      sources.push({ memoryId: id, versionNo: revision?.versionNo ?? 0, revisionToken: revision?.token ?? null,
        contentHash: revision?.contentHash ?? null, content: memory.content });
      audiences.push(memoryAudienceList(memory));
      for (const sourceId of audit.liveSourceIds) sourceIds.push(sourceId);
      if (audit.ownership) {
        if (ownerId && ownerId !== audit.ownership.ownerId) return fail('derivation-owner-mismatch');
        ownerId = audit.ownership.ownerId;
      }
    }
    const audience = intersectHAudiences(audiences);
    if (!audience.ok) return fail(audience.code ?? 'empty-audience-intersection');
    const uniqueSourceIds = [...new Set(sourceIds)];
    if (uniqueSourceIds.length === 0) return fail('source-required');
    const content = typeof input.content === 'string'
      ? input.content.trim()
      : `${parts.filter(Boolean).join(language === 'en' ? '; ' : '；')}${language === 'en' ? '.' : '。'}`;
    if (!content) return fail('empty-synthesis-content');
    const previewId = `hsp_${crypto.randomUUID()}`;
    const confirmationToken = crypto.randomBytes(24).toString('base64url');
    const expiresAtUtcMs = nowMs() + SYNTHESIS_PREVIEW_TTL_MS;
    synthesisPreviews.set(previewId, {
      workspaceId, actor: workspaceId, sources, content, audience: audience.audiences,
      sourceIds: uniqueSourceIds, language, confirmationToken, expiresAtUtcMs, used: false,
      ownerId,
    });
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, wrote: false, content,
      audience: audience.audiences, sources, sourceCount: sources.length,
      ownership: { required: ownershipGateOn(), ownerId },
    };
  }

  function synthesisApply(scope, input = {}) {
    const missing = requireStore(); if (missing) return missing;
    const workspaceId = scopeIdOf(scope); if (!workspaceId) return fail('h-scope-required');
    if (input.confirm !== true) return fail('confirmation-required');
    if (typeof input.previewId !== 'string' || !input.previewId) return fail('preview-not-found');
    const entry = synthesisPreviews.get(input.previewId);
    if (!entry) return fail('preview-not-found');
    if (entry.used) return fail('preview-used');
    if (entry.workspaceId !== workspaceId) return fail('preview-scope-mismatch');
    if (nowMs() > entry.expiresAtUtcMs) { synthesisPreviews.delete(input.previewId); return fail('preview-expired'); }
    if (typeof input.confirmationToken !== 'string' || input.confirmationToken !== entry.confirmationToken) {
      return fail('confirmation-token-invalid');
    }
    for (const source of entry.sources) {
      const memory = store.memoryRow(source.memoryId);
      if (!memory || memory.scope_id !== workspaceId || memory.status !== 'active') {
        synthesisPreviews.delete(input.previewId);
        return fail('source-changed', { requiresRepreview: true, memoryId: source.memoryId });
      }
      const audit = auditDerivationSource(scope, memory);
      if (!audit.ok) {
        synthesisPreviews.delete(input.previewId);
        return fail('source-changed', { requiresRepreview: true, memoryId: source.memoryId, reason: audit.code });
      }
      if (entry.ownerId && (!audit.ownership || audit.ownership.ownerId !== entry.ownerId
        || audit.ownership.workspaceId !== workspaceId)) {
        synthesisPreviews.delete(input.previewId);
        return fail('source-changed', { requiresRepreview: true, memoryId: source.memoryId, reason: 'ownership-changed' });
      }
      const revision = store.memoryRevisionToken(source.memoryId);
      if (!revision || revision.versionNo !== source.versionNo
        || (source.revisionToken && revision.token !== source.revisionToken)) {
        synthesisPreviews.delete(input.previewId);
        return fail('source-changed', { requiresRepreview: true, memoryId: source.memoryId });
      }
    }
    const created = store.createMemory({
      scopeId: workspaceId, actor: workspaceId, kind: 'summary', content: entry.content,
      subject: input.subject ?? null, subjectKind: input.subjectKind ?? 'other', originKind: 'live',
      audience: entry.audience, epistemic: 'inferred', confidence: 'low', importance: 'normal',
      status: 'candidate', sourceIds: entry.sourceIds, idempotencyKey: `synthesis:${input.previewId}`,
      sensitivity: 'normal', reason: 'synthesis-candidate',
      derivations: entry.sources.map((source) => ({
        sourceMemoryId: source.memoryId, sourceVersionNo: source.versionNo, relation: 'summarizes',
      })),
    });
    if (!created.ok) return created;
    if (entry.ownerId) {
      if (created.deduplicated === true) {
        const existingOwnership = ownershipInfo(created.memoryId);
        if (!existingOwnership || existingOwnership.ownerId !== entry.ownerId
          || existingOwnership.workspaceId !== workspaceId) {
          return fail('ownership-conflict', { memoryId: created.memoryId });
        }
      }
      const assigned = h416.assignDerivedOwnership(created.memoryId, {
        workspaceId, ownerId: entry.ownerId, sourceMemoryIds: entry.sources.map((source) => source.memoryId),
        audience: entry.audience,
      });
      if (!assigned.ok) {
        try {
          store.deleteMemory({ memoryId: created.memoryId, actor: workspaceId, confirm: true,
            reason: 'synthesis-ownership-failed' });
        } catch { /* fail closed: unowned candidate stays owner-only */ }
        return fail('ownership-assignment-failed', { memoryId: created.memoryId, cause: assigned.code ?? null });
      }
    }
    entry.used = true;
    synthesisPreviews.delete(input.previewId);
    emitChange({
      type: 'memory-changed', workspaceId, memoryId: created.memoryId, change: 'synthesis-candidate',
      reason: 'synthesis-candidate', versionNo: 1, revisionToken: created.revisionToken ?? null,
      affectedMemoryIds: [], derivedDependents: [], sourceMemoryIds: entry.sources.map((source) => source.memoryId),
    });
    return { ...created, status: 'candidate', versionNo: 1, sources: entry.sources, audience: entry.audience,
      ownership: { ownerId: entry.ownerId, workspaceId } };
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
    // 4.19: with per-individual ownership enabled, a continuity read without an
    // owner only sees unassigned (owner-review) records. A fish-scoped read
    // must name its owner; unknown/other-owner rows never enter the baseline.
    try {
      if (h416 && typeof h416.agentGateEnabled === 'function' && h416.agentGateEnabled()) {
        const ownerId = typeof scope?.ownerId === 'string' && scope.ownerId ? scope.ownerId : null;
        rows = rows.filter((row) => {
          if (ownerId) return h416.ownsMemory(row.id, { workspaceId, ownerId });
          const owned = store.db.prepare('SELECT 1 AS n FROM h419_memory_ownership WHERE memory_id=? AND workspace_id=?').get(row.id, workspaceId);
          return !owned;
        });
      }
    } catch { return fail('h-continuity-ownership-read-failed'); }
    const versionQuery = store.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?');
    const markQuery = store.db.prepare('SELECT mark FROM memory_marks WHERE memory_id=? AND revoked_at IS NULL');
    const items = [];
    for (const row of rows) {
      let audience;
      try { audience = JSON.parse(row.audience || '[]'); } catch { continue; }
      if (!audienceAllows(audience, contextAudience)) continue;
      const derivedStatus = store.derivedStatus(row.id);
      if (derivedStatus.isDerived && derivedStatus.stale) continue;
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

  function continuityLookup({ workspaceId, idempotencyKey, ownerId } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof idempotencyKey !== 'string' || !idempotencyKey) return fail('idempotency-key-required');
    if (ownershipGateOn() && (typeof ownerId !== 'string' || !ownerId)) return fail('owner-required');
    const row = store.db.prepare('SELECT * FROM memories WHERE scope_id=? AND idempotency_key=?').get(workspaceId, idempotencyKey);
    if (!row || !ownedForScope(row.id, { ownerId }, workspaceId)) return { ok: true, found: false, memory: null };
    return { ok: true, found: true, memory: { ...row } };
  }

  function continuityMemoryById({ workspaceId, memoryId, ownerId } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof memoryId !== 'string' || !memoryId) return fail('memory-id-required');
    if (ownershipGateOn() && (typeof ownerId !== 'string' || !ownerId)) return fail('owner-required');
    const row = store.memoryRow(memoryId);
    if (!row || row.scope_id !== workspaceId || !ownedForScope(row.id, { ownerId }, workspaceId)) {
      return { ok: true, found: false, memory: null };
    }
    const versionCount = store.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(memoryId)?.n ?? 0;
    return { ok: true, found: true, memory: { ...row, versionCount } };
  }

  function continuityTombstone({ workspaceId, contentHash, ownerId } = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
    if (typeof contentHash !== 'string' || !contentHash) return fail('content-hash-required');
    if (ownershipGateOn() && (typeof ownerId !== 'string' || !ownerId)) return fail('owner-required');
    const rows = store.db.prepare("SELECT kind, object_id, scope_id, content_hash, deleted_at, reason, meta_json FROM tombstones WHERE scope_id=? AND kind='memory' AND content_hash=? ORDER BY deleted_at DESC").all(workspaceId, contentHash);
    const ownedTombstone = (entry) => {
      let meta = null;
      try { meta = entry.meta_json ? JSON.parse(entry.meta_json) : null; } catch { meta = null; }
      if (meta && typeof meta === 'object' && typeof meta.ownerId === 'string' && meta.ownerId
        && typeof meta.workspaceId === 'string' && meta.workspaceId) {
        return meta.ownerId === ownerId && meta.workspaceId === workspaceId;
      }
      return ownedForScope(entry.object_id, { ownerId }, workspaceId);
    };
    const row = ownershipGateOn()
      ? rows.find(ownedTombstone) ?? null
      : rows[0] ?? null;
    if (row) delete row.meta_json;
    return { ok: true, tombstoned: Boolean(row), tombstone: row ? { ...row } : null };
  }

  // -----------------------------------------------------------------------
  // 4.20 W1: owner-side discovery / claim / undo of ownerless H records.
  //
  // Only h419_memory_ownership is written (via h416 helpers). The memory row,
  // its audience, status, locked flag, timestamps, content, subject and the
  // grants/policy are not touched. Archived, deleted (tombstone), audience-
  // revoked and already-owned records are reported read-only with a reason.
  // -----------------------------------------------------------------------
  function hClaimParseJson(text, fallback = null) {
    try { return JSON.parse(text); } catch { return fallback; }
  }
  function hClaimNormalizeExpected(raw) {
    if (!isRecord(raw)) return null;
    const state = isRecord(raw.state) ? raw.state : raw;
    if (typeof state.revisionToken !== 'string' || !state.revisionToken) return null;
    return state;
  }
  const H_CLAIM_STATE_KEYS = ['revisionToken', 'contentHash', 'versionNo', 'audience', 'evidenceRevision', 'status', 'archivedAt', 'locked', 'recallWeight', 'activeReinforcements', 'updatedAt'];
  function hClaimStateMatches(current, expected) {
    for (const key of H_CLAIM_STATE_KEYS) {
      if (expected[key] !== undefined && JSON.stringify(current[key] ?? null) !== JSON.stringify(expected[key] ?? null)) return false;
    }
    return true;
  }
  function hClaimFieldMapping(memoryId) {
    const id = typeof memoryId === 'string' ? memoryId : memoryId?.id ?? null;
    let times = null; let weights = null; let meta = null; let legacyRaw = null;
    if (id) {
      try { times = store.db.prepare('SELECT * FROM h416_times WHERE memory_id=?').get(id) ?? null; } catch { times = null; }
      try { weights = store.db.prepare('SELECT * FROM h416_weights WHERE memory_id=?').get(id) ?? null; } catch { weights = null; }
      try { meta = store.db.prepare('SELECT * FROM h416_memory_meta WHERE memory_id=?').get(id) ?? null; } catch { meta = null; }
      try {
        const legacy = store.db.prepare('SELECT raw_record_json FROM h416_legacy_meta WHERE memory_id=? LIMIT 1').get(id) ?? null;
        const parsed = legacy ? hClaimParseJson(legacy.raw_record_json, null) : null;
        legacyRaw = isRecord(parsed) ? parsed : null;
      } catch { legacyRaw = null; }
    }
    const hasRaw = (key) => Boolean(legacyRaw && Object.prototype.hasOwnProperty.call(legacyRaw, key));
    const emotionTags = meta ? hClaimParseJson(meta.emotion_json, []) : [];
    const fm = (status, note) => ({ status, note });
    return {
      id: fm('preserved', 'H 记录 ID 保留'),
      content: fm('preserved', '正文原样保留'),
      createdAt: fm('preserved', '原创建时间保留'),
      updatedAt: fm('preserved', '原更新时间保留'),
      audience: fm('preserved', '原受众保留，不扩大'),
      kind: fm('preserved', 'H 记忆分类保留'),
      subject: fm('preserved', 'subject/subject_kind 原值保留，不据此编造人物'),
      origin: fm('preserved', 'origin_kind 原值保留'),
      who: hasRaw('who') ? fm('preserved', '旧记录元数据中的 who 原值保留') : fm('missing', '没有 who 字段，不把 subject 或创建者推断为人物'),
      ts: times ? fm('metadata-only', '事件/来源时间保存在 h416_times，不把认领时间写成事件时间') : fm('missing', '没有 h416_times 记录，不编造 ts'),
      weight: weights && weights.historical_weight !== null && weights.historical_weight !== undefined
        ? fm('metadata-only', '历史权重只保留在 h416_weights，当前 recall_weight 不变') : fm('preserved', '当前 recall_weight 保留'),
      heat: hasRaw('heat') ? fm('metadata-only', '旧 heat 原值只保留在旧记录元数据中') : fm('missing', '没有 heat 字段'),
      boosts: weights && Number(weights.historical_boosts) > 0
        ? fm('metadata-only', '历史 boosts 只存元数据，不改变当前权重')
        : hasRaw('boosts') ? fm('metadata-only', '旧 boosts 原值只保留在旧记录元数据中') : fm('missing', '没有 boosts 字段'),
      emotion: Array.isArray(emotionTags) && emotionTags.length > 0
        ? fm('preserved', 'emotion_json 原值保留')
        : hasRaw('emotion') ? fm('metadata-only', '旧 emotion 原值只保留在旧记录元数据中') : fm('missing', '没有 emotion 字段'),
      pinned: meta && meta.pinned === 1
        ? fm('metadata-only', '旧置顶只存在于 h416_memory_meta，不改变 locked，不阻止删除') : fm('missing', '没有 pinned 元数据；认领不产生锁定'),
      locked: fm('preserved', '原锁定状态保留，认领不锁定'),
      ownerId: fm('converted', '仅新增 h419_memory_ownership 归属行'),
    };
  }
  function ownerlessCandidates(input = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      if (typeof input.workspaceId !== 'string' || !input.workspaceId.trim()) return fail('workspace-required');
      workspaceId = input.workspaceId.trim();
    }
    let workspaces;
    if (workspaceId) workspaces = [workspaceId];
    else {
      try {
        workspaces = store.db.prepare("SELECT DISTINCT scope_id AS ws FROM memories UNION SELECT DISTINCT scope_id AS ws FROM tombstones WHERE kind='memory' UNION SELECT DISTINCT workspace_id AS ws FROM h419_memory_ownership").all()
          .map((row) => row.ws).filter((value) => typeof value === 'string' && value);
      } catch { return fail('h-legacy-claim-read-failed'); }
    }
    const items = [];
    const owned = [];
    const ownedSeen = new Set();
    const itemSeen = new Set();
    for (const ws of workspaces) {
      let memories; let ownershipRows; let tombstones;
      try {
        memories = store.db.prepare('SELECT * FROM memories WHERE scope_id=? ORDER BY updated_at DESC, id DESC').all(ws);
        ownershipRows = store.db.prepare('SELECT * FROM h419_memory_ownership WHERE workspace_id=?').all(ws);
        tombstones = store.db.prepare("SELECT * FROM tombstones WHERE kind='memory' AND scope_id=?").all(ws);
      } catch { return fail('h-legacy-claim-read-failed'); }
      const ownershipByMemory = new Map(ownershipRows.map((row) => [row.memory_id, row]));
      const memoryIds = new Set(memories.map((row) => row.id));
      for (const row of memories) {
        const state = h416.legacyClaimStateOf(row.id);
        if (!state) continue;
        const ownership = ownershipByMemory.get(row.id) ?? null;
        const unitId = `H:${ws}:${row.id}`;
        if (ownership) {
          if (!ownedSeen.has(unitId)) {
            ownedSeen.add(unitId);
            owned.push({
              id: row.id, unitId, workspaceId: ws, ownerId: ownership.owner_id,
              revision: state.revision, digest: state.digest,
              audienceState: state.audienceState, revoked: state.revoked,
              locked: state.locked, archived: state.archived,
              activeReinforcements: state.activeReinforcements,
              claimBatchId: state.claimBatchId, deleted: false,
            });
          }
          continue;
        }
        const audience = Array.isArray(state.state.audience) ? state.state.audience : [];
        let reason = null;
        if (state.archived) reason = 'archived';
        else if (state.revoked) reason = 'audience-revoked';
        if (!itemSeen.has(unitId)) {
          itemSeen.add(unitId);
          items.push({
            id: row.id, unitId, workspaceId: ws, unitKind: 'memory',
            title: `H 记忆 · ${row.kind}`, summary: sourcePreviewLabel(row.content, 200),
            text: row.content, content: row.content,
            oldTime: { field: 'createdAt', value: row.created_at },
            createdAt: row.created_at, updatedAt: row.updated_at,
            audience: [...audience],
            claimable: reason === null, reason,
            expected: state.state,
            record: {
              id: row.id, workspaceId: ws, kind: row.kind, content: row.content,
              subject: row.subject ?? null, subjectKind: row.subject_kind ?? null, originKind: row.origin_kind ?? null,
              audience: [...audience], status: row.status,
              locked: row.locked === 1, archivedAt: row.archived_at ?? null,
              createdAt: row.created_at, updatedAt: row.updated_at,
              validFrom: row.valid_from ?? null, validTo: row.valid_to ?? null,
              epistemic: row.epistemic ?? null, confidence: row.confidence ?? null, importance: row.importance ?? null,
              versionNo: state.state.versionNo, revisionToken: state.state.revisionToken,
              deleted: false,
            },
            fieldMapping: hClaimFieldMapping(row.id),
          });
        }
      }
      for (const tomb of tombstones) {
        if (memoryIds.has(tomb.object_id)) continue;
        const meta = hClaimParseJson(tomb.meta_json, null);
        const unitId = `H:${ws}:${tomb.object_id}`;
        if (isRecord(meta) && typeof meta.ownerId === 'string' && meta.ownerId) {
          if (!ownedSeen.has(unitId)) {
            ownedSeen.add(unitId);
            owned.push({
              id: tomb.object_id, unitId, workspaceId: ws, ownerId: meta.ownerId,
              revision: null, digest: tomb.content_hash ?? null,
              audienceState: 'deleted', revoked: false, locked: false, archived: false,
              activeReinforcements: null, claimBatchId: null, deleted: true,
            });
          }
          continue;
        }
        if (itemSeen.has(unitId)) continue;
        itemSeen.add(unitId);
        items.push({
          id: tomb.object_id, unitId, workspaceId: ws, unitKind: 'memory',
          title: 'H 记忆（已删除）', summary: '已删除的旧记录（tombstone）',
          text: null, content: null,
          oldTime: { field: 'deletedAt', value: tomb.deleted_at },
          createdAt: null, updatedAt: null, audience: null,
          claimable: false, reason: 'deleted',
          expected: { deletedAt: tomb.deleted_at, contentHash: tomb.content_hash ?? null },
          record: { id: tomb.object_id, workspaceId: ws, deleted: true, deletedAt: tomb.deleted_at, reason: tomb.reason ?? null },
          fieldMapping: hClaimFieldMapping(null),
        });
      }
      for (const ownership of ownershipRows) {
        if (memoryIds.has(ownership.memory_id)) continue;
        const unitId = `H:${ws}:${ownership.memory_id}`;
        if (ownedSeen.has(unitId)) continue;
        ownedSeen.add(unitId);
        owned.push({
          id: ownership.memory_id, unitId, workspaceId: ws, ownerId: ownership.owner_id,
          revision: null, digest: null, audienceState: 'deleted', revoked: false,
          locked: false, archived: false, activeReinforcements: null, claimBatchId: null, deleted: true,
        });
      }
    }
    return { ok: true, workspaceId, items, owned };
  }
  function sourcePreviewLabel(text, limit = 200) {
    return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
  }
  function hClaimExpectedEntry(expected, id) {
    if (Array.isArray(expected)) {
      const row = expected.find((item) => isRecord(item) && item.id === id) ?? null;
      if (!row) return null;
      return row.expected !== undefined ? row.expected : row;
    }
    if (isRecord(expected)) return expected[id] ?? null;
    return null;
  }
  function claimOwnerless(input = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (!isRecord(input)) return fail('invalid-input');
    const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
    if (!workspaceId) return fail('workspace-required');
    const ownerId = typeof input.ownerId === 'string' ? input.ownerId.trim() : '';
    if (!ownerId || ownerId.length > 200) return fail('invalid-owner');
    if (!Array.isArray(input.ids) || input.ids.length === 0) return fail('ids-required');
    const ids = [];
    for (const raw of input.ids) {
      if (typeof raw !== 'string' || !raw || raw.length > 200) return fail('ids-required');
      if (!ids.includes(raw)) ids.push(raw);
    }
    if (!isRecord(input.expected) && !Array.isArray(input.expected)) return fail('expected-required');
    const expectedMap = {};
    for (const id of ids) {
      const state = hClaimNormalizeExpected(hClaimExpectedEntry(input.expected, id));
      if (!state) return fail('expected-required', { id });
      expectedMap[id] = state;
    }
    const actor = typeof input.actor === 'string' && input.actor.trim() ? input.actor.trim().slice(0, 64) : 'owner';
    const batchId = typeof input.batchId === 'string' && input.batchId.trim() ? input.batchId.trim().slice(0, 200) : null;
    // Pre-validate every id so a stale or conflicting selection writes nothing.
    for (const id of ids) {
      const memory = store.memoryRow(id);
      if (!memory) {
        const tomb = store.db.prepare("SELECT 1 AS n FROM tombstones WHERE kind='memory' AND object_id=? AND scope_id=?").get(id, workspaceId);
        return fail(tomb ? 'deleted' : 'not-found', { id });
      }
      if (memory.scope_id !== workspaceId) return fail('workspace-mismatch', { id });
      if (memory.status === 'archived' || memory.archived_at) return fail('archived', { id });
      const current = h416.legacyClaimStateOf(id);
      if (!current) return fail('not-found', { id });
      if (current.revoked) return fail('audience-revoked', { id });
      if (current.ownerId) return fail('already-owned', { id, ownerId: current.ownerId });
      if (!hClaimStateMatches(current.state, expectedMap[id])) {
        return fail('record-changed', { id, current: { ...current.state, revision: current.revision, digest: current.digest } });
      }
    }
    const results = [];
    for (const id of ids) {
      const memory = store.memoryRow(id);
      const claimed = h416.claimUnownedOwnership(id, {
        workspaceId, ownerId, actor, batchId, expected: expectedMap[id],
        audience: memoryAudienceList(memory),
      });
      if (!claimed.ok) return { ...claimed, id, results };
      results.push({ id, ownerId, after: claimed.after });
    }
    return { ok: true, workspaceId, ownerId, batchId, results };
  }
  function undoClaimOwnerless(input = {}) {
    const missing = requireStore(); if (missing) return missing;
    if (!isRecord(input)) return fail('invalid-input');
    const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
    if (!workspaceId) return fail('workspace-required');
    const ownerId = typeof input.ownerId === 'string' ? input.ownerId.trim() : '';
    if (!ownerId || ownerId.length > 200) return fail('invalid-owner');
    if (!Array.isArray(input.ids) || input.ids.length === 0) return fail('ids-required');
    const ids = [];
    for (const raw of input.ids) {
      if (typeof raw !== 'string' || !raw || raw.length > 200) return fail('ids-required');
      if (!ids.includes(raw)) ids.push(raw);
    }
    if (!isRecord(input.expected) && !Array.isArray(input.expected)) return fail('expected-required');
    const expectedMap = {};
    for (const id of ids) {
      const raw = hClaimExpectedEntry(input.expected, id);
      if (!hClaimNormalizeExpected(raw)) return fail('expected-required', { id });
      expectedMap[id] = raw;
    }
    const actor = typeof input.actor === 'string' && input.actor.trim() ? input.actor.trim().slice(0, 64) : 'owner';
    const batchId = typeof input.batchId === 'string' && input.batchId.trim() ? input.batchId.trim().slice(0, 200) : null;
    for (const id of ids) {
      const memory = store.memoryRow(id);
      if (!memory) {
        const tomb = store.db.prepare("SELECT 1 AS n FROM tombstones WHERE kind='memory' AND object_id=? AND scope_id=?").get(id, workspaceId);
        return fail(tomb ? 'deleted-after-claim' : 'not-found', { id });
      }
      if (memory.scope_id !== workspaceId) return fail('workspace-mismatch', { id });
      const current = h416.legacyClaimStateOf(id);
      if (!current || !current.ownerId) return fail('already-undone', { id });
      if (current.ownerId !== ownerId) return fail('owner-changed', { id });
      if (batchId && current.claimBatchId !== batchId) return fail('ownership-not-from-claim', { id });
    }
    const results = [];
    for (const id of ids) {
      const released = h416.releaseUnownedOwnership(id, {
        workspaceId, ownerId, actor, batchId, expected: expectedMap[id],
      });
      if (!released.ok) return { ...released, id, results };
      results.push({ id, ownerId: null });
    }
    return { ok: true, workspaceId, ownerId: null, batchId, results };
  }

  // 4.20 W2: read-only facts for integration-service's fresh-install
  // recommendation. Never writes, never creates a provider/primary row and
  // never changes policy, memoryMode or any memory.
  function installFacts() {
    const missing = requireStore(); if (missing) return missing;
    try {
      const hasExistingProvider = (store.db.prepare('SELECT 1 AS n FROM h416_provider_primary LIMIT 1').get()?.n === 1)
        || (store.db.prepare('SELECT 1 AS n FROM h416_providers LIMIT 1').get()?.n === 1);
      const hasLegacyBatches = store.db.prepare('SELECT 1 AS n FROM legacy_batches LIMIT 1').get()?.n === 1;
      const hasExistingMemoryData = store.db.prepare(`SELECT (
        (SELECT COUNT(*) FROM memories) + (SELECT COUNT(*) FROM sources) + (SELECT COUNT(*) FROM grants)
        + (SELECT COUNT(*) FROM tombstones) + (SELECT COUNT(*) FROM legacy_batches) + (SELECT COUNT(*) FROM legacy_items)
      ) AS n`).get().n > 0;
      return { ok: true, hasExistingProvider, hasExistingMemoryData, hasLegacyBatches };
    } catch {
      return fail('h-memory-install-facts-unavailable');
    }
  }

  return {
    get available() { return Boolean(store) && !closed; },
    get errorCode() { return closed ? 'h-memory-closed' : unavailableCode; },
    get store() { return store; },
    get h416() { return h416; },
    close() { if (closed) return; closed = true; try { store?.close(); } catch {} },
    view, search, detail, addCandidate, confirm, correct, archive, setLocked, reinforce, revokeReinforcement,
    deletePreview, deleteMemory, grant, revokeGrant, grants, exportScope, importPreview, importApply, rebuildIndex,
    portableExport, portableVerify,
    previewLegacy, applyLegacy, legacyUndoPreview, legacyUndoApply, legacyBatches,
    authorityList, authorityResolve, authoritySelect,
    setMark, clearMark, registerReference, listReferences,
    verificationBrief,
    continuityCandidates, continuityLookup, continuityMemoryById, continuityTombstone,
    onChange,
    persons, personList: persons, personAdd, personRename, personAliasAdd, personResolve,
    identityBind, identityUnbind, identityBindings,
    utteranceAdd, claimAdd, render, memoryRevision, candidateForG, validateCandidateForG,
    correctPreview, correctApply, synthesisPreview, synthesisApply, revokeSource,
    ownerlessCandidates, claimOwnerless, undoClaimOwnerless, installFacts,
  };
}
