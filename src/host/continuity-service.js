/**
 * Soulheart 4.11 individual continuity Host service.
 *
 * Four user-confirmed capabilities live here: a resumable individual baseline,
 * evidence-linked growth candidates, portable snapshots with guarded apply and
 * rollback, and comparison/recovery reports. The service owns one JSON file
 * (continuity-state.json). It never starts timers, calls a model by itself,
 * scans a directory, or writes A/G/F/J/C. I persona and H memory are accessed
 * through their own Host services; H grants and A/G permissions are never
 * copied or restored.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CONTINUITY_SCHEMA_VERSION, CONTINUITY_SNAPSHOT_FORMAT, CONTINUITY_EXPORT_FORMAT,
  CONTINUITY_GROUPS, CONTINUITY_SUBJECT_ROLES, CONTINUITY_SAMPLE_KINDS,
  CONTINUITY_RETENTION_MODES, CONTINUITY_SOURCE_KINDS, CONTINUITY_PURPOSES,
  continuityRetentionPolicy, continuityRetentionAllowsItem,
  cloneContinuity, continuityCanonicalJson, continuitySha256,
  continuitySnapshotIntegrity, verifyContinuitySnapshotIntegrity, continuitySnapshotFromDocument,
  continuityExportIntegrity, renderContinuityReadable, emptyContinuityAuthorizations,
  normalizeContinuityAuthorizations, continuityAuthorizationMissing, normalizeContinuityPurposeList,
  isContinuityRecord,
} from '../core/continuity.js';
import { normalizeAudience } from '../core/audience.js';
import { compareContinuityObservations } from '../core/continuity-comparison.js';
import {
  buildContinuityItemsFromPersona, buildContinuityItemsFromH, normalizeManualContinuityItem,
  normalizeContinuityTimeline, redactContinuityItemCopy,
} from './continuity-items.js';
import { createSyntheticContinuityAdapters, normalizeContinuityAdapterDescriptors } from './continuity-synthetic-adapters.js';

export const CONTINUITY_PLAN_TTL_MS = 10 * 60 * 1000;
// The local state file uses a distinct storage marker. Snapshot/export formats
// keep CONTINUITY_SCHEMA_VERSION (1); owner-aware Host state writes v2 so an
// older build rejects it rather than exposing every fish's records.
const CONTINUITY_STATE_STORAGE_VERSION = 2;

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return cloneContinuity(value); }
function iso(ms) { return new Date(ms).toISOString(); }
function makeId(prefix) { return `${prefix}_${crypto.randomBytes(8).toString('hex')}`; }
function makeToken() { return crypto.randomBytes(24).toString('base64url'); }
function text(value, max = 500) {
  if (typeof value !== 'string') return '';
  const valueText = value.trim();
  return valueText.length > max ? valueText.slice(0, max) : valueText;
}
function validTime(value) { return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value)); }
function optionArray(value) { return Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === 'string' && item))] : null; }
function groupCounts(items) {
  const counts = Object.fromEntries(CONTINUITY_GROUPS.map((group) => [group, 0]));
  for (const item of items) if (Object.hasOwn(counts, item.group)) counts[item.group] += 1;
  return counts;
}
function ownerOfRecord(record) {
  return isRecord(record) && typeof record.personaOwnerId === 'string' && record.personaOwnerId ? record.personaOwnerId : null;
}
function trimList(list, max) { return list.length > max ? list.slice(list.length - max) : list; }
function emptyState() {
  return {
    schemaVersion: CONTINUITY_SCHEMA_VERSION, storeId: null, revision: 0, updatedAt: null,
    individuals: [], baselines: [], growthCandidates: [], snapshots: [], adaptations: [],
    marks: [], comparisons: [], tombstones: [], audit: [],
  };
}
function validState(raw) {
  if (!isRecord(raw) || (raw.schemaVersion !== CONTINUITY_SCHEMA_VERSION
    && raw.schemaVersion !== CONTINUITY_STATE_STORAGE_VERSION)) return false;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return false;
  if (raw.storeId !== null && typeof raw.storeId !== 'string') return false;
  for (const key of ['individuals', 'baselines', 'growthCandidates', 'snapshots', 'adaptations', 'marks', 'comparisons', 'tombstones', 'audit']) {
    if (!Array.isArray(raw[key])) return false;
  }
  return true;
}
function audit(state, action, extra = {}) {
  state.audit.push({ at: new Date().toISOString(), action, ...extra });
  state.audit = trimList(state.audit, 400);
}
function ensureStoreId(state) {
  if (!state.storeId) state.storeId = makeId('cstore');
}
function baselineGroups(items) { return groupCounts(items ?? []); }
function itemSummary(item) {
  return {
    id: item.id, individualId: item.individualId, workspaceId: item.workspaceId, group: item.group,
    ...(item.personaOwnerId ? { personaOwnerId: item.personaOwnerId } : {}),
    key: item.key, label: item.label, subject: item.subject, subjectName: item.subjectName ?? null,
    scene: item.scene, occurredAt: item.occurredAt, audience: item.audience ?? [],
    targetScope: item.targetScope ?? 'global', priority: item.priority ?? 100, locked: item.locked === true,
    allowedPurposes: item.allowedPurposes ?? [], source: item.source, model: item.model,
    sampleKind: item.sampleKind, version: item.version, status: item.status,
    reviewStatus: item.reviewStatus ?? 'ok', reviewReason: item.reviewReason ?? null,
    original: item.original, current: item.current, versions: item.versions ?? [],
    growth: item.growth ?? null, createdAt: item.createdAt, updatedAt: item.updatedAt,
  };
}
function baselineView(baseline, includeItems = true) {
  return {
    id: baseline.id, individualId: baseline.individualId, workspaceId: baseline.workspaceId,
    sessionId: baseline.sessionId, contextAudience: baseline.contextAudience, label: baseline.label,
    version: baseline.version, previousBaselineId: baseline.previousBaselineId ?? null,
    status: baseline.status, authorizations: baseline.authorizations,
    personaOwnerId: baseline.personaOwnerId ?? null,
    revision: baseline.revision, createdAt: baseline.createdAt, updatedAt: baseline.updatedAt,
    confirmedAt: baseline.confirmedAt, timelineEnabled: baseline.timelineEnabled === true,
    timeline: clone(baseline.timeline ?? []), itemCount: baseline.items.length,
    groups: baselineGroups(baseline.items), history: clone(baseline.history ?? []),
    ...(includeItems ? { items: baseline.items.map(itemSummary) } : {}),
  };
}
function latestActiveBaseline(state, workspaceId, individualId = null, ownerId = null, ownerIsolated = false) {
  const rows = state.baselines.filter((baseline) => baseline.status === 'active'
    && baseline.workspaceId === workspaceId && (!individualId || baseline.individualId === individualId)
    && (!ownerIsolated || (ownerId && ownerOfRecord(baseline) === ownerId
      && (Array.isArray(baseline.items) ? baseline.items : []).every((item) => ownerOfRecord(item) === ownerId))));
  rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || (b.version ?? 0) - (a.version ?? 0));
  return rows[0] ?? null;
}
function findBaseline(state, baselineId) {
  return state.baselines.find((baseline) => baseline.id === baselineId) ?? null;
}
function findItem(baseline, itemId) {
  return baseline?.items?.find((item) => item.id === itemId) ?? null;
}
function markerView(mark) { return clone(mark); }
function candidateEffectiveStatus(candidate) {
  if (candidate.reviewStatus !== 'ok' && ['proposed', 'deferred', 'accepted'].includes(candidate.decisionStatus)) return 'needs-review';
  return candidate.decisionStatus;
}
function evidenceItemForView(baseline, itemId) {
  const item = findItem(baseline, itemId);
  if (!item || item.status !== 'active') return { itemId, available: false, label: null, version: null, currentText: null };
  return { itemId, available: true, label: item.label, version: item.version, currentText: item.current?.text ?? '', group: item.group, subject: item.subject };
}
function candidateValidity(candidate, baseline) {
  const details = [];
  const evidence = Array.isArray(candidate.evidence) ? candidate.evidence : [];
  const objective = evidence.filter((entry) => entry.relation !== 'subjective');
  if (candidate.evidenceClass !== 'subjective' && objective.length === 0) {
    return { ok: false, reasons: [{ code: 'evidence-required', detail: 'objective growth requires at least one linked evidence item' }] };
  }
  for (const entry of evidence) {
    if (entry.relation === 'subjective') continue;
    const item = findItem(baseline, entry.itemId);
    if (!item) { details.push({ code: 'evidence-item-missing', itemId: entry.itemId }); continue; }
    if (item.status !== 'active') { details.push({ code: 'evidence-withdrawn', itemId: entry.itemId }); continue; }
    if (entry.version !== undefined && entry.version !== item.version) { details.push({ code: 'evidence-version-changed', itemId: entry.itemId, expectedVersion: entry.version, currentVersion: item.version }); continue; }
    if ((item.reviewStatus ?? 'ok') !== 'ok') { details.push({ code: 'evidence-pending-review', itemId: entry.itemId }); continue; }
    details.push({ code: 'ok', itemId: entry.itemId, version: item.version });
  }
  const invalid = details.filter((entry) => entry.code !== 'ok');
  return { ok: invalid.length === 0, reasons: invalid, details };
}
function reconcileGrowth(state, baselineId, at = new Date().toISOString()) {
  const baseline = findBaseline(state, baselineId);
  if (!baseline) return;
  const candidates = state.growthCandidates.filter((candidate) => candidate.baselineId === baselineId);
  for (const candidate of candidates) {
    if (candidate.decisionStatus === 'rejected' || candidate.decisionStatus === 'withdrawn') continue;
    const validity = candidateValidity(candidate, baseline);
    if (!validity.ok) {
      if (candidate.reviewStatus !== 'pending-review') candidate.reviewUpdatedAt = at;
      candidate.reviewStatus = 'pending-review';
      candidate.reviewReason = validity.reasons[0]?.code ?? 'evidence-unavailable';
      candidate.reviewDetails = validity.reasons;
    } else if (candidate.reviewStatus === 'pending-review' && candidate.reviewReason === 'candidate-recheck') {
      candidate.reviewStatus = 'ok'; candidate.reviewReason = null; candidate.reviewDetails = [];
    }
  }
  for (const item of baseline.items) {
    const basis = candidates.find((candidate) => candidate.decisionStatus === 'accepted'
      && candidate.appliedItemId === item.id && candidate.appliedItemVersion === item.version);
    if (basis && basis.reviewStatus !== 'ok') {
      item.reviewStatus = 'pending-review'; item.reviewReason = basis.reviewReason ?? 'evidence-unavailable';
    } else if (item.reviewStatus === 'pending-review') {
      item.reviewStatus = 'ok'; item.reviewReason = null;
    }
  }
}
function pushBaselineHistory(baseline, action, summary, at) {
  baseline.history.push({
    revision: baseline.revision, at, action, summary: text(summary, 500),
    itemCount: baseline.items.length, itemVersions: Object.fromEntries(baseline.items.map((item) => [item.id, item.version])),
  });
  baseline.history = trimList(baseline.history, 100);
}
function selectionFromInput(input) {
  const any = input.selectedSourceIds !== undefined || input.selectedPreferenceIds !== undefined
    || input.selectedMemoryIds !== undefined || input.selected !== undefined;
  if (!any) return null;
  const selection = { sources: [], preferences: [], memories: [] };
  if (Array.isArray(input.selectedSourceIds)) selection.sources.push(...input.selectedSourceIds);
  if (Array.isArray(input.selectedPreferenceIds)) selection.preferences.push(...input.selectedPreferenceIds);
  if (Array.isArray(input.selectedMemoryIds)) selection.memories.push(...input.selectedMemoryIds);
  if (isRecord(input.selected)) {
    for (const raw of Array.isArray(input.selected.I) ? input.selected.I : []) {
      if (typeof raw !== 'string') continue;
      if (raw.startsWith('I:source:')) selection.sources.push(raw.slice('I:source:'.length));
      else if (raw.startsWith('I:pref:') || raw.startsWith('I:preference:')) selection.preferences.push(raw.replace(/^I:(?:pref|preference):/, ''));
      else { selection.sources.push(raw); selection.preferences.push(raw); }
    }
    for (const raw of Array.isArray(input.selected.H) ? input.selected.H : []) {
      if (typeof raw !== 'string') continue;
      selection.memories.push(raw.replace(/^H:(?:memory:)?/, ''));
    }
  }
  for (const key of ['sources', 'preferences', 'memories']) selection[key] = [...new Set(selection[key])];
  return selection;
}
function groupCountsSummary(counts) { return CONTINUITY_GROUPS.filter((group) => counts[group] > 0).map((group) => ({ group, count: counts[group] })); }
function planSummary(plan) {
  return { planId: plan.id, type: plan.type, createdAt: iso(plan.createdAtMs), expiresAt: iso(plan.expiresAtMs) };
}

export function createContinuityService({
  statePath, persona = null, hMemory = null, readReferences = null, getProvidedAdapters = null,
  resolvePersonaOwner = null,
  ownerIsolation = false, resolveOwnerBinding = null,
  appVersion = '4.11.0', now = () => Date.now(), planTtlMs = CONTINUITY_PLAN_TTL_MS,
  randomToken = makeToken, faults = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('continuity statePath is required');
  const absolutePath = path.resolve(statePath);
  const isolated = ownerIsolation === true;
  const plans = new Map();
  const usedPlans = new Map();
  let queue = Promise.resolve();
  let closed = false;

  function cleanOwnerId(value) {
    return typeof value === 'string' && value.trim() && value.length <= 200 ? value.trim() : null;
  }
  function sameOwner(left, right) {
    return cleanOwnerId(left) !== null && cleanOwnerId(left) === cleanOwnerId(right);
  }
  /*
   * R2 D1: a foreground view's target revision is a different counter from
   * workspace-selection.revision. The Host verifies viewId + viewRevision in
   * the RPC scope; every later owner-binding check for that request must use
   * the same verified view context instead of silently re-resolving through
   * the global legacy selection. Only a Host-supplied view context reaches
   * this service (the RPC bridge strips client claims and rebuilds it).
   */
  function viewTargetFrom(scope) {
    if (!scope || typeof scope.viewId !== 'string' || !scope.viewId) return {};
    return { viewId: scope.viewId, ...(Number.isInteger(scope.viewRevision) ? { viewRevision: scope.viewRevision } : {}) };
  }
  /*
   * A stored adaptation keeps the verified view target it was applied under so
   * a later resume/rollback verifies the same target and revision. Records
   * written before R2 have no such fields and keep the legacy selection path.
   */
  function viewTargetRecord(scope) {
    if (!scope || typeof scope.viewId !== 'string' || !scope.viewId) return {};
    return {
      ownerViewId: scope.viewId,
      ...(Number.isInteger(scope.viewRevision) ? { ownerViewRevision: scope.viewRevision } : {}),
    };
  }
  /*
   * 4.19 R1-01: opt-in per-fish ownership. The Host hook returns the current
   * fish binding for a conversation; the caller's ownerId and bindingRevision
   * are only claims that must match it. Without the hook the isolated service
   * fails closed, and without ownerIsolation it keeps the legacy behavior.
   */
  async function currentOwnerBinding(scope = {}, { generation = true } = {}) {
    if (!isolated) {
      return {
        ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null,
        resolverConfigured: typeof resolveOwnerBinding === 'function',
      };
    }
    if (typeof resolveOwnerBinding !== 'function') return fail('owner-binding-unavailable');
    const workspaceId = text(scope.workspaceId, 200);
    const sessionId = text(scope.sessionId, 200);
    const contextAudience = text(scope.contextAudience, 160);
    if (!workspaceId || !sessionId || !contextAudience) return fail('scope-required');
    const expectedOwner = cleanOwnerId(scope.ownerId);
    const expectedRevision = scope.bindingRevision ?? null;
    if (expectedRevision !== null && typeof expectedRevision !== 'number' && typeof expectedRevision !== 'string') {
      return fail('invalid-owner-binding');
    }
    let resolved;
    try {
      resolved = await resolveOwnerBinding({
        workspaceId, sessionId, contextAudience,
        ...viewTargetFrom(scope),
        ...(expectedOwner ? { ownerId: expectedOwner } : {}),
        ...(expectedRevision !== null ? { bindingRevision: expectedRevision } : {}),
        ...(scope.ownerReview === true ? { ownerReview: true } : {}),
      });
    } catch { return fail('owner-binding-check-failed'); }
    if (!resolved || resolved.ok !== true) {
      return fail(resolved?.code ?? 'owner-binding-unavailable', resolved?.reason ? { reason: resolved.reason } : {});
    }
    const resolvedTarget = isRecord(resolved.target) ? resolved.target : {};
    const ownerId = cleanOwnerId(resolved.ownerId) ?? cleanOwnerId(resolved.individualId)
      ?? cleanOwnerId(resolvedTarget.individualId);
    if (!ownerId) return fail('persona-owner-unresolved');
    if (expectedOwner && !sameOwner(expectedOwner, ownerId)) return fail('persona-owner-changed');
    const resolvedWorkspaceId = text(resolved.workspaceId, 200);
    const resolvedSessionId = text(resolved.sessionId, 200);
    const resolvedAudience = text(resolved.contextAudience, 160);
    if (resolvedWorkspaceId && resolvedWorkspaceId !== workspaceId) return fail('workspace-mismatch');
    if (resolvedSessionId && resolvedSessionId !== sessionId) return fail('session-mismatch');
    if (resolvedAudience && resolvedAudience !== contextAudience) return fail('audience-mismatch');
    // Reuse the existing I persona owner resolver for the channel generation
    // too: the Host hook may only know the selection binding revision, while
    // channelRevision changes on every bind -> unbind -> rebind (A→B→A).
    let ownerTarget = null;
    if (typeof resolvePersonaOwner === 'function') {
      let resolvedOwner;
      try { resolvedOwner = await resolvePersonaOwner({ workspaceId, sessionId, contextAudience }); }
      catch { return fail('persona-owner-lookup-failed'); }
      if (!resolvedOwner || resolvedOwner.ok !== true) return fail(resolvedOwner?.code ?? 'persona-owner-unresolved');
      const ownerFromPersona = cleanOwnerId(resolvedOwner.individualId) ?? cleanOwnerId(resolvedOwner.ownerId);
      if (!ownerFromPersona || !sameOwner(ownerFromPersona, ownerId)) return fail('persona-owner-changed');
      ownerTarget = {
        channelKey: text(resolvedOwner.channelKey, 300) || null,
        channelId: text(resolvedOwner.channelId, 200) || null,
        channelRevision: resolvedOwner.channelRevision ?? null,
      };
    }
    const bindingRevision = resolved.bindingRevision ?? null;
    if (bindingRevision === null && generation) return fail('owner-binding-revision-required');
    if (expectedRevision !== null && bindingRevision !== null && String(expectedRevision) !== String(bindingRevision)) {
      return fail('binding-changed');
    }
    const ownChannelKey = text(resolved.channelKey, 300) || text(resolvedTarget.channelKey, 300) || null;
    const ownChannelId = text(resolved.channelId, 200) || text(resolvedTarget.channelId, 200) || null;
    const ownChannelRevision = resolved.channelRevision ?? resolvedTarget.channelRevision ?? null;
    if (ownerTarget) {
      for (const [left, right] of [
        [ownChannelKey, ownerTarget.channelKey], [ownChannelId, ownerTarget.channelId],
        [ownChannelRevision, ownerTarget.channelRevision],
      ]) {
        if (left !== null && right !== null && String(left) !== String(right)) return fail('persona-owner-target-changed');
      }
    }
    const channelKey = ownChannelKey ?? ownerTarget?.channelKey ?? null;
    const channelId = ownChannelId ?? ownerTarget?.channelId ?? null;
    const rawChannelRevision = ownChannelRevision ?? ownerTarget?.channelRevision ?? null;
    const target = {
      individualId: ownerId,
      workspaceId: resolvedWorkspaceId || workspaceId,
      sessionId: resolvedSessionId || sessionId,
      ...(channelKey ? { channelKey } : {}),
      ...(channelId ? { channelId } : {}),
      ...(rawChannelRevision !== undefined && rawChannelRevision !== null ? { channelRevision: rawChannelRevision } : {}),
    };
    return { ok: true, enforced: true, ownerId, bindingRevision, target };
  }
  function ownerCheckFrom(scope, binding) {
    return {
      workspaceId: text(scope?.workspaceId, 200), sessionId: text(scope?.sessionId, 200),
      contextAudience: text(scope?.contextAudience, 160),
      ownerId: binding?.ownerId ?? null, bindingRevision: binding?.bindingRevision ?? null,
      personaTarget: clone(binding?.target ?? null),
      ...viewTargetFrom(scope),
    };
  }
  async function verifyOwnerCheck(check) {
    if (!isolated) return { ok: true, enforced: false, ownerId: null, target: null, bindingRevision: null };
    if (!isRecord(check) || !cleanOwnerId(check.ownerId) || check.bindingRevision === null || check.bindingRevision === undefined) {
      return fail('owner-binding-check-required');
    }
    const current = await currentOwnerBinding({
      workspaceId: check.workspaceId, sessionId: check.sessionId, contextAudience: check.contextAudience,
      ownerId: check.ownerId, bindingRevision: check.bindingRevision,
      ...viewTargetFrom(check),
    }, { generation: true });
    if (!current.ok) return current;
    if (!sameOwner(current.ownerId, check.ownerId)) return fail('persona-owner-changed');
    if (String(current.bindingRevision) !== String(check.bindingRevision)) return fail('binding-changed');
    if (check.personaTarget && current.target && !samePersonaTarget(check.personaTarget, current.target)) {
      return fail('persona-owner-target-changed');
    }
    return { ok: true, enforced: true, ownerId: current.ownerId, target: current.target, bindingRevision: current.bindingRevision };
  }
  async function commitOwnerCheck(plan, check = null) {
    if (!isolated) return { ok: true, enforced: false, ownerId: null, target: null };
    const verified = await verifyOwnerCheck(check ?? plan?.data?.ownerCheck);
    if (!verified.ok) plans.delete(plan.id);
    return verified;
  }
  function ownerAllows(record, ownerId) {
    return !isolated || (Boolean(ownerId) && ownerOfRecord(record) === ownerId);
  }
  // Legacy 4.19 candidates set only the outer owner. They may also contain
  // ownerless H rows, so fish-side reads require every inner record to carry
  // the same stable owner before the baseline/snapshot/adaptation is visible.
  function fishBaseline(baseline, ownerId) {
    return !isolated || (Boolean(ownerId) && ownerOfRecord(baseline) === ownerId
      && (Array.isArray(baseline.items) ? baseline.items : []).every((item) => ownerOfRecord(item) === ownerId));
  }
  function fishSnapshot(snapshot, ownerId) {
    if (!isolated) return true;
    if (!ownerId || ownerOfRecord(snapshot) !== ownerId) return false;
    return (Array.isArray(snapshot.items) ? snapshot.items : []).every((entry) =>
      ownerOfRecord(entry) === ownerId && (!entry.item || ownerOfRecord(entry.item) === ownerId))
      && (Array.isArray(snapshot.markers) ? snapshot.markers : []).every((mark) => ownerOfRecord(mark) === ownerId)
      && (Array.isArray(snapshot.timeline) ? snapshot.timeline : []).every((entry) => ownerOfRecord(entry) === ownerId);
  }
  function fishAdaptation(adaptation, ownerId) {
    return !isolated || (Boolean(ownerId) && ownerOfRecord(adaptation) === ownerId
      && adaptation.ownerBindingRevision !== undefined && adaptation.ownerBindingRevision !== null);
  }
  function scopeOwnerId(binding) {
    return isolated ? (binding?.ownerId ?? null) : null;
  }
  function hOwnerScope(ownerId, extra = {}) {
    return { ...extra, ...(isolated && ownerId ? { ownerId } : {}) };
  }
  function hOwnershipEnforced() {
    try {
      return Boolean(hMemory && hMemory.h416 && typeof hMemory.h416.agentGateEnabled === 'function'
        && hMemory.h416.agentGateEnabled());
    } catch { return false; }
  }
  function hOwnedBy(adaptation, memoryId) {
    try {
      const h416 = hMemory?.h416;
      if (!h416 || typeof h416.ownershipOf !== 'function') return fail('h-owner-assignment-unverifiable');
      const ownership = h416.ownershipOf(memoryId);
      if (!ownership || ownership.ownerId !== adaptation?.personaOwnerId
        || ownership.workspaceId !== adaptation?.workspaceId) return fail('h-memory-owner-mismatch');
      return { ok: true };
    } catch { return fail('h-owner-assignment-unverifiable'); }
  }
  function candidateAllowed(state, candidate, ownerId) {
    if (!isolated) return true;
    if (!ownerAllows(candidate, ownerId)) return false;
    const baseline = findBaseline(state, candidate.baselineId);
    return !baseline || fishBaseline(baseline, ownerId);
  }
  function markAllowed(state, mark, ownerId) {
    if (!isolated) return true;
    if (!ownerAllows(mark, ownerId)) return false;
    const baseline = findBaseline(state, mark.baselineId);
    return !baseline || fishBaseline(baseline, ownerId);
  }

  async function resolvePersonaScope(scope, { required = false } = {}) {
    if (typeof resolvePersonaOwner !== 'function') return { ok: true, ownerId: null, target: null, resolverConfigured: false };
    const workspaceId = text(scope?.workspaceId, 200);
    const sessionId = text(scope?.sessionId, 200);
    const contextAudience = text(scope?.contextAudience, 160);
    if (!sessionId) return required ? fail('persona-owner-unresolved') : { ok: true, ownerId: null, target: null, resolverConfigured: true };
    try {
      const resolved = await resolvePersonaOwner({ workspaceId, sessionId, contextAudience });
      if (!resolved || resolved.ok !== true) {
        return required
          ? fail(resolved?.code ?? 'persona-owner-unresolved')
          : { ok: true, ownerId: null, target: null, resolverConfigured: true, reason: resolved?.code ?? 'persona-owner-unresolved' };
      }
      const ownerId = typeof resolved.individualId === 'string' && resolved.individualId ? resolved.individualId
        : typeof resolved.ownerId === 'string' && resolved.ownerId ? resolved.ownerId : null;
      if (!ownerId) return required ? fail('persona-owner-unresolved') : { ok: true, ownerId: null, target: null, resolverConfigured: true };
      const target = {
        individualId: ownerId,
        ...(typeof resolved.workspaceId === 'string' && resolved.workspaceId ? { workspaceId: resolved.workspaceId } : workspaceId ? { workspaceId } : {}),
        ...(typeof resolved.sessionId === 'string' && resolved.sessionId ? { sessionId: resolved.sessionId } : { sessionId }),
        ...(typeof resolved.channelKey === 'string' && resolved.channelKey ? { channelKey: resolved.channelKey } : {}),
        ...(resolved.channelId ? { channelId: resolved.channelId } : {}),
        ...(resolved.channelRevision !== undefined && resolved.channelRevision !== null ? { channelRevision: resolved.channelRevision } : {}),
      };
      return { ok: true, ownerId, target, resolverConfigured: true };
    } catch { return fail('persona-owner-lookup-failed'); }
  }

  function samePersonaTarget(left, right) {
    const normalize = (value) => {
      if (!value || typeof value !== 'object') return null;
      const result = {};
      for (const key of ['individualId', 'workspaceId', 'sessionId', 'channelKey', 'channelId', 'channelRevision']) {
        if (value[key] !== undefined && value[key] !== null) result[key] = value[key];
      }
      return Object.keys(result).length > 0 ? result : null;
    };
    return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
  }

  async function adaptationPersonaOwner(adaptation, { required = false, generation = true } = {}) {
    if (isolated) {
      const verified = await verifyOwnerCheck({
        workspaceId: adaptation?.workspaceId, sessionId: adaptation?.sessionId,
        contextAudience: adaptation?.contextAudience, ownerId: adaptation?.personaOwnerId ?? null,
        bindingRevision: adaptation?.ownerBindingRevision ?? null, personaTarget: adaptation?.personaTarget ?? null,
        ...viewTargetFrom({ viewId: adaptation?.ownerViewId, viewRevision: adaptation?.ownerViewRevision }),
      });
      if (!verified.ok) return verified;
      if (generation && verified.bindingRevision === null) return fail('owner-binding-revision-required');
      return {
        ok: true, ownerId: verified.ownerId, target: clone(verified.target ?? null),
        resolverConfigured: true, bindingRevision: verified.bindingRevision,
      };
    }
    const owner = await resolvePersonaScope({
      workspaceId: adaptation?.workspaceId, sessionId: adaptation?.sessionId, contextAudience: adaptation?.contextAudience,
    }, { required });
    if (!owner.ok) return owner;
    if (required && owner.resolverConfigured) {
      if (!adaptation?.personaOwnerId || adaptation.personaOwnerId !== owner.ownerId) return fail('persona-owner-changed');
      if (generation && (!adaptation?.personaTarget || !samePersonaTarget(adaptation.personaTarget, owner.target))) return fail('persona-owner-target-changed');
    }
    return owner;
  }

  async function readState() {
    let raw;
    try { raw = await fsp.readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, exists: false, state: emptyState() };
      return fail('continuity-unreadable');
    }
    try {
      const parsed = JSON.parse(raw);
      if (!validState(parsed)) return fail('continuity-invalid');
      return { ok: true, exists: true, state: parsed };
    } catch { return fail('continuity-invalid'); }
  }
  async function writeState(state) {
    if (closed) throw new Error('continuity-service-closed');
    ensureStoreId(state);
    if (isolated) state.schemaVersion = CONTINUITY_STATE_STORAGE_VERSION;
    const content = `${JSON.stringify(state, null, 2)}\n`;
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(temp, content, 'utf8');
    await fsp.rename(temp, absolutePath);
  }
  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => {}, () => {});
    return run;
  }
  function prunePlans() {
    const current = now();
    for (const [id, plan] of plans) if (current >= plan.expiresAtMs) plans.delete(id);
    for (const [id, used] of usedPlans) if (current - used.atMs > planTtlMs) usedPlans.delete(id);
  }
  function activePlan(planId) {
    prunePlans();
    if (typeof planId !== 'string' || !planId) return fail('preview-id-required');
    if (usedPlans.has(planId)) return { ok: true, used: true, entry: usedPlans.get(planId) };
    const plan = plans.get(planId);
    if (!plan) return fail('preview-not-found');
    if (now() >= plan.expiresAtMs) { plans.delete(planId); return fail('preview-expired'); }
    return { ok: true, used: false, plan };
  }
  function checkToken(plan, token) {
    return typeof token === 'string' && token.length > 0 && token === plan.token;
  }
  function consume(plan, result) {
    plans.delete(plan.id);
    usedPlans.set(plan.id, {
      result: clone(result), atMs: now(),
      ...(isolated ? { ownerCheck: clone(plan.data?.ownerCheck ?? null) } : {}),
    });
    if (usedPlans.size > 100) {
      const oldest = [...usedPlans.entries()].sort((a, b) => a[1].atMs - b[1].atMs)[0]?.[0];
      if (oldest) usedPlans.delete(oldest);
    }
    return result;
  }
  function usedResult(planId) {
    const entry = usedPlans.get(planId);
    if (!entry) return null;
    return { ...clone(entry.result), duplicate: true };
  }
  async function duplicateResult(planId) {
    if (typeof planId !== 'string' || !usedPlans.has(planId)) return null;
    if (!isolated) return usedResult(planId);
    const verified = await verifyOwnerCheck(usedPlans.get(planId).ownerCheck);
    if (!verified.ok) return verified;
    return usedResult(planId);
  }
  function stagePlan(type, data, baseRevision) {
    prunePlans();
    const created = now();
    const plan = {
      id: makeId('cprev'), type, data, baseRevision, createdAtMs: created,
      expiresAtMs: created + planTtlMs, token: randomToken(),
    };
    plans.set(plan.id, plan);
    return plan;
  }
  function publicPlan(plan, extra = {}) {
    return {
      ok: true, previewId: plan.id, confirmationToken: plan.token,
      expiresAt: iso(plan.expiresAtMs), wrote: false, ...extra,
    };
  }

  function resolveBaseline(state, input = {}, ownerId = null) {
    if (typeof input.baselineId === 'string' && input.baselineId) {
      const baseline = findBaseline(state, input.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId)) return fail('baseline-not-found');
      if (input.workspaceId && baseline.workspaceId !== input.workspaceId) return fail('baseline-workspace-mismatch');
      return { ok: true, baseline };
    }
    if (typeof input.workspaceId !== 'string' || !input.workspaceId) return fail('workspace-required');
    if (isolated && !cleanOwnerId(ownerId)) return fail('persona-owner-unresolved');
    const baseline = latestActiveBaseline(state, input.workspaceId, null, ownerId, isolated);
    if (!baseline) return fail('baseline-not-found');
    return { ok: true, baseline };
  }

  /* ---------------------------------------------------------------------
   * Baseline preview / save / correction / withdrawal / deletion
   * ------------------------------------------------------------------- */
  async function previewBaseline(input = {}) {
    prunePlans();
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const workspaceId = text(input.workspaceId, 200);
    const sessionId = text(input.sessionId, 200);
    const contextAudience = text(input.contextAudience, 160);
    if (!workspaceId || !sessionId || !contextAudience) return fail('scope-required');
    const authorize = normalizeContinuityAuthorizations(input.authorize);
    const rawGroups = Array.isArray(input.sourceGroups) ? input.sourceGroups : [];
    if (rawGroups.some((group) => group !== 'I' && group !== 'H')) return fail('invalid-source-group');
    const sourceGroups = [...new Set(rawGroups)];
    if (sourceGroups.length > 0 && authorize.read !== true) return fail('authorization-required', { missing: ['read'] });

    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding({
        ...input, workspaceId, sessionId, contextAudience,
      }, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);

    let individual = null;
    if (typeof input.individualId === 'string' && input.individualId) {
      individual = state.individuals.find((entry) => entry.id === input.individualId && ownerAllows(entry, ownerId)) ?? null;
      if (!individual) return fail('individual-not-found');
    } else if (input.newIndividual !== true) {
      const previous = latestActiveBaseline(state, workspaceId, null, ownerId, isolated);
      if (previous) {
        individual = state.individuals.find((entry) => entry.id === previous.individualId && ownerAllows(entry, ownerId)) ?? null;
      }
    }
    const individualId = individual?.id ?? makeId('ind');
    const individualLabel = text(input.individualLabel, 120) || individual?.label || '我的连续性档案';
    const individualLabelProvided = typeof input.individualLabel === 'string' && text(input.individualLabel, 120).length > 0;
    const maxVersion = state.baselines.filter((baseline) => baseline.individualId === individualId && baseline.workspaceId === workspaceId
      && ownerAllows(baseline, ownerId))
      .reduce((max, baseline) => Math.max(max, Number(baseline.version) || 0), 0);
    const version = maxVersion + 1;
    const previous = state.baselines.filter((baseline) => baseline.individualId === individualId && baseline.workspaceId === workspaceId
      && ownerAllows(baseline, ownerId))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] ?? null;
    const baselineId = makeId('bl');
    const capturedAt = iso(now());
    const context = {
      individualId, workspaceId, contextAudience, nowIso: capturedAt, scene: text(input.scene, 120) || 'default',
      ...(ownerId ? { personaOwnerId: ownerId } : {}),
    };
    const selection = selectionFromInput(input);
    const items = [];
    const skipped = [];

    let personaView = null;
    let hRows = null;
    let personaOwner = { ok: true, ownerId: null, target: null, resolverConfigured: false };
    if (sourceGroups.includes('I')) {
      if (!persona || typeof persona.view !== 'function') return fail('persona-unavailable');
      personaOwner = isolated
        ? { ok: true, ownerId, target: clone(binding.target ?? null), resolverConfigured: true, bindingRevision: binding.bindingRevision }
        : await resolvePersonaScope({ workspaceId, sessionId, contextAudience }, { required: true });
      if (!personaOwner.ok) return personaOwner;
      personaView = await persona.view(personaOwner.ownerId);
      if (!personaView?.ok) return fail(personaView?.code ?? 'persona-unavailable');
      const built = buildContinuityItemsFromPersona(personaView, input, context, selection);
      if (!built.ok) return fail(built.code);
      items.push(...built.items); skipped.push(...built.skipped);
    }
    if (sourceGroups.includes('H')) {
      if (!hMemory || typeof hMemory.continuityCandidates !== 'function') return fail('h-memory-unavailable');
      if (isolated && !hOwnershipEnforced()) return fail('h-owner-isolation-unavailable');
      hRows = hMemory.continuityCandidates(hOwnerScope(ownerId, { workspaceId, contextAudience }));
      if (!hRows?.ok) return fail(hRows?.code ?? 'h-memory-unavailable');
      const built = buildContinuityItemsFromH(hRows, input, context, selection);
      if (!built.ok) return fail(built.code);
      items.push(...built.items); skipped.push(...built.skipped);
    }
    for (const raw of Array.isArray(input.manualItems) ? input.manualItems : []) {
      const built = normalizeManualContinuityItem(raw, context);
      if (!built.ok) return fail(built.code, { item: raw && typeof raw === 'object' ? { key: raw.key ?? null, group: raw.group ?? null } : null });
      items.push(built.item);
    }
    if (items.length === 0) return fail('empty-selection');
    const timelineEnabled = input.timelineEnabled === true;
    const timeline = normalizeContinuityTimeline(input.timeline, context);
    if (!timeline.ok) return fail(timeline.code);
    if (!timelineEnabled && timeline.entries.length > 0) return fail('timeline-not-enabled');
    const baselineLabel = text(input.label, 160) || `个体档案 v${version}`;
    const plan = stagePlan('baseline', {
      individualId, individualExisting: Boolean(individual), individualLabel, individualLabelProvided,
      individualProvisional: individual ? clone(individual)
        : { id: individualId, label: individualLabel, createdAt: capturedAt, updatedAt: capturedAt, ...(ownerId ? { personaOwnerId: ownerId } : {}) },
      baseline: {
        id: baselineId, individualId, workspaceId, sessionId, contextAudience, label: baselineLabel, version,
        previousBaselineId: previous?.id ?? null, authorizations: authorize, timelineEnabled,
        timeline: timeline.entries,
        personaOwnerId: ownerId ?? personaOwner.ownerId ?? null, personaTarget: clone(binding.target ?? personaOwner.target ?? null),
      },
      items, skipped, sourceGroups, authorize,
      ...(isolated ? { ownerCheck: ownerCheckFrom(input, binding) } : {}),
    }, state.revision);
    const groups = baselineGroups(items);
    return publicPlan(plan, {
      mode: 'baseline', individualId, individualLabel, individualExisting: Boolean(individual),
      baselineId, version, scope: { workspaceId, sessionId, contextAudience }, sourceGroups,
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
      authorize, applyReady: authorize.sample === true, missingAuthorization: authorize.sample === true ? [] : ['sample'],
      items: items.map(itemSummary), itemCount: items.length, groups, skipped,
      timelineEnabled, timeline: timeline.entries, warnings: [
        ...(sourceGroups.length === 0 ? ['manual-items-only'] : []),
        ...(skipped.length > 0 ? ['some-source-items-skipped'] : []),
        ...(input.timelineEnabled === true ? [] : []),
      ],
    });
  }

  async function applyBaseline(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'baseline') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity', { currentRevision: state.revision });
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      if (plan.data.authorize.sample !== true) return fail('authorization-required', { missing: ['sample'] });
      const exclude = new Set(optionArray(input.excludeItemIds) ?? []);
      const items = clone(plan.data.items).filter((item) => !exclude.has(item.id));
      if (items.length === 0) return fail('empty-selection');
      if (items.some((item) => exclude.has(item.id))) return fail('invalid-exclusion');
      const next = clone(state);
      const at = iso(now());
      const ownerId = isolated ? owner.ownerId : null;
      if (isolated && plan.data.baseline.personaOwnerId !== ownerId) return fail('persona-owner-changed');
      if (isolated && items.some((item) => !ownerAllows(item, ownerId))) return fail('persona-owner-changed');
      if (isolated && items.some((item) => !item.personaOwnerId)) return fail('persona-owner-required');
      let individual = next.individuals.find((entry) => entry.id === plan.data.individualId) ?? null;
      if (!individual) {
        individual = { ...clone(plan.data.individualProvisional), createdAt: at, updatedAt: at };
        if (isolated) individual.personaOwnerId = ownerId;
        next.individuals.push(individual);
      } else if (plan.data.individualLabelProvided) {
        if (!ownerAllows(individual, ownerId)) return fail('persona-owner-changed');
        individual.label = plan.data.individualLabel;
        individual.updatedAt = at;
      }
      if (isolated && !ownerAllows(individual, ownerId)) return fail('persona-owner-changed');
      if (next.baselines.some((entry) => entry.id === plan.data.baseline.id)) return fail('baseline-id-conflict');
      const baseline = {
        ...clone(plan.data.baseline), status: 'active', revision: 1, createdAt: at, updatedAt: at, confirmedAt: at,
        ...(isolated ? { personaOwnerId: ownerId } : {}),
        items, history: [{ revision: 1, at, action: 'created', summary: `确认保存个体档案 v${plan.data.baseline.version}`, itemCount: items.length, itemVersions: Object.fromEntries(items.map((item) => [item.id, item.version])) }],
      };
      next.baselines.push(baseline);
      audit(next, 'baseline.created', { baselineId: baseline.id, individualId: baseline.individualId, itemCount: items.length, version: baseline.version, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      const result = {
        ok: true, baselineId: baseline.id, individualId: baseline.individualId, version: baseline.version,
        itemCount: items.length, excludedItemIds: [...exclude], baseline: baselineView(baseline),
      };
      return consume(plan, result);
    });
  }

  async function previewItemAction(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const resolved = resolveBaseline(state, input, ownerId);
    if (!resolved.ok) return resolved;
    const baseline = resolved.baseline;
    if (baseline.status !== 'active') return fail('baseline-not-active');
    const action = input.action;
    if (!['correct', 'withdraw', 'restore', 'delete'].includes(action)) return fail('invalid-item-action');
    const item = findItem(baseline, input.itemId);
    if (!item) return fail('item-not-found');
    let summary = '';
    let nextText = item.current?.text ?? '';
    let nextKind = item.sampleKind;
    let requiresLockedConfirmation = false;
    if (action === 'correct') {
      nextText = typeof input.text === 'string' ? input.text.trim() : '';
      nextKind = input.sampleKind ?? item.sampleKind;
      if (!nextText || nextText.length > 20000) return fail('invalid-continuity-text');
      if (!CONTINUITY_SAMPLE_KINDS.includes(nextKind)) return fail('invalid-sample-kind');
      if (nextText === item.current?.text && nextKind === item.sampleKind) return fail('no-change');
      summary = `纠正「${item.label}」，保留原始底稿与版本历史`;
      requiresLockedConfirmation = item.locked === true || item.group === 'boundary';
    } else if (action === 'withdraw') {
      if (item.status === 'withdrawn') return fail('already-withdrawn');
      summary = `撤回「${item.label}」，停止在上下文、对照与迁移依据中使用`;
      requiresLockedConfirmation = item.locked === true;
    } else if (action === 'restore') {
      if (item.status !== 'withdrawn') return fail('not-withdrawn');
      summary = `恢复「${item.label}」为当前确认版`;
    } else {
      summary = `删除「${item.label}」及其底稿/版本内容，并写入墓碑`;
      requiresLockedConfirmation = item.locked === true;
    }
    const plan = stagePlan('itemAction', {
      baselineId: baseline.id, itemId: item.id, action, text: nextText, sampleKind: nextKind,
      rationale: text(input.rationale, 500), requiresLockedConfirmation,
      ...(isolated ? { ownerCheck: ownerCheckFrom(input, binding) } : {}),
    }, state.revision);
    return publicPlan(plan, {
      mode: 'item', action, baselineId: baseline.id, baselineRevision: baseline.revision,
      item: itemSummary(item), proposed: { text: nextText, sampleKind: nextKind }, summary,
      requiresLockedConfirmation, confirmable: true,
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
    });
  }

  async function applyItemAction(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'itemAction') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      const next = clone(state);
      const baseline = findBaseline(next, plan.data.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId)) return fail('baseline-not-active');
      if (baseline.status !== 'active') return fail('baseline-not-active');
      const item = findItem(baseline, plan.data.itemId);
      if (!item) return fail('item-not-found');
      if (plan.data.requiresLockedConfirmation && input.confirmLocked !== true) return fail('locked-confirmation-required');
      const action = plan.data.action;
      const at = iso(now());
      let redactedSnapshots = [];
      let deletedItemId = null;
      if (action === 'correct') {
        item.version += 1;
        item.current = { ...item.current, text: plan.data.text, sampleKind: plan.data.sampleKind, at, capturedAt: at, revision: item.version };
        item.sampleKind = plan.data.sampleKind;
        item.updatedAt = at;
        item.versions.push({ version: item.version, at, action: 'corrected', text: plan.data.text, sampleKind: plan.data.sampleKind, source: clone(item.source), rationale: plan.data.rationale });
        item.reviewStatus = 'ok'; item.reviewReason = null;
      } else if (action === 'withdraw') {
        item.status = 'withdrawn'; item.withdrawnAt = at; item.withdrawReason = plan.data.rationale || null;
        item.version += 1; item.updatedAt = at;
        item.versions.push({ version: item.version, at, action: 'withdrawn', text: item.current.text, sampleKind: item.sampleKind, source: clone(item.source), rationale: plan.data.rationale });
      } else if (action === 'restore') {
        item.status = 'active'; item.restoredAt = at; item.withdrawnAt = null; item.withdrawReason = null;
        item.version += 1; item.updatedAt = at;
        item.versions.push({ version: item.version, at, action: 'restored', text: item.current.text, sampleKind: item.sampleKind, source: clone(item.source), rationale: plan.data.rationale });
        item.reviewStatus = 'ok'; item.reviewReason = null;
      } else if (action === 'delete') {
        const index = baseline.items.findIndex((entry) => entry.id === item.id);
        if (index < 0) return fail('item-not-found');
        const contentHash = continuitySha256(item.current?.text ?? '');
        baseline.items.splice(index, 1);
        next.tombstones.push({
          kind: 'item', id: item.id, baselineId: baseline.id, workspaceId: baseline.workspaceId,
          contentHash, deletedAt: at, reason: plan.data.rationale || 'user-delete',
          ...(ownerId ? { personaOwnerId: ownerId } : {}),
        });
        deletedItemId = item.id;
        for (const snapshot of next.snapshots) {
          let changed = false;
          for (const entry of Array.isArray(snapshot.items) ? snapshot.items : []) {
            if (entry?.sourceItemId !== item.id) continue;
            entry.originRedacted = true; entry.originRedactionAt = at;
            if (entry.item) entry.item = redactContinuityItemCopy(entry.item);
            changed = true;
          }
          if (changed) {
            snapshot.integrityHistory = [...(Array.isArray(snapshot.integrityHistory) ? snapshot.integrityHistory : []), { integrity: snapshot.integrity, replacedAt: at, reason: 'source-item-deleted' }];
            snapshot.redactedItemIds = [...new Set([...(snapshot.redactedItemIds ?? []), item.id])];
            snapshot.integrity = continuitySnapshotIntegrity(snapshot);
            snapshot.updatedAt = at;
            redactedSnapshots.push(snapshot.snapshotId);
          }
        }
        next.marks = next.marks.filter((mark) => mark.recordId !== item.id);
        next.comparisons = next.comparisons.filter((report) => !(Array.isArray(report.contextItemIds) && report.contextItemIds.includes(item.id)));
      }
      reconcileGrowth(next, baseline.id, at);
      baseline.revision += 1; baseline.updatedAt = at;
      pushBaselineHistory(baseline, action, `${planSummary(plan).type}:${action}`, at);
      audit(next, `baseline.item.${action}`, { baselineId: baseline.id, itemId: item.id, deleted: action === 'delete', ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      const result = {
        ok: true, action, baselineId: baseline.id, baselineRevision: baseline.revision,
        itemId: item.id, item: action === 'delete' ? null : itemSummary(item),
        baseline: baselineView(baseline), redactedSnapshotIds: redactedSnapshots,
        offlineCopiesMayRemain: action === 'delete',
        ...(deletedItemId ? { deletedItemId } : {}),
      };
      return consume(plan, result);
    });
  }

  /* ---------------------------------------------------------------------
   * Growth candidates: propose / revise / withdraw / user decision
   * ------------------------------------------------------------------- */
  function normalizeEvidence(input, baseline) {
    const out = [];
    for (const raw of Array.isArray(input) ? input : []) {
      if (!isRecord(raw)) return fail('invalid-evidence');
      const relation = ['supports', 'contrary', 'subjective'].includes(raw.relation) ? raw.relation : null;
      if (!relation) return fail('invalid-evidence-relation');
      if (relation === 'subjective') {
        out.push({ relation, itemId: null, version: null });
        continue;
      }
      const item = findItem(baseline, raw.itemId);
      if (!item || (isolated && !ownerAllows(item, ownerOfRecord(baseline)))) return fail('evidence-item-unavailable');
      if (item.status !== 'active') return fail('evidence-item-unavailable');
      out.push({ relation, itemId: item.id, version: raw.version === undefined ? item.version : raw.version });
    }
    return { ok: true, evidence: out };
  }
  function normalizeGrowthDraft(input, baseline, existing = null) {
    const author = input.author ?? existing?.author ?? 'user';
    if (!['user', 'agent'].includes(author)) return fail('invalid-growth-author');
    let targetItem = input.targetItemId !== undefined ? findItem(baseline, input.targetItemId) : (existing?.targetItemId ? findItem(baseline, existing.targetItemId) : null);
    if (isolated && targetItem && !ownerAllows(targetItem, ownerOfRecord(baseline))) targetItem = null;
    if (input.targetItemId !== undefined && input.targetItemId !== null && !targetItem) return fail('target-item-not-found');
    const group = input.group ?? targetItem?.group ?? existing?.targetGroup ?? null;
    if (!CONTINUITY_GROUPS.includes(group)) return fail('invalid-continuity-group');
    const proposedText = typeof input.proposedText === 'string' ? input.proposedText.trim() : existing?.proposedText ?? '';
    if (!proposedText || proposedText.length > 20000) return fail('invalid-continuity-text');
    const sampleKind = input.sampleKind ?? targetItem?.sampleKind ?? existing?.sampleKind ?? 'summary';
    if (!CONTINUITY_SAMPLE_KINDS.includes(sampleKind)) return fail('invalid-sample-kind');
    const evidenceClass = input.evidenceClass ?? existing?.evidenceClass ?? 'objective';
    if (!['objective', 'subjective', 'mixed'].includes(evidenceClass)) return fail('invalid-evidence-class');
    const evidenceResult = input.evidence !== undefined ? normalizeEvidence(input.evidence, baseline) : { ok: true, evidence: clone(existing?.evidence ?? []) };
    if (!evidenceResult.ok) return evidenceResult;
    const evidence = evidenceResult.evidence;
    if (evidenceClass !== 'subjective' && !evidence.some((entry) => entry.relation === 'supports' || entry.relation === 'contrary')) return fail('evidence-required');
    const subject = input.subject ?? targetItem?.subject ?? existing?.subject ?? (author === 'agent' ? 'agent' : 'user');
    if (!CONTINUITY_SUBJECT_ROLES.includes(subject)) return fail('invalid-subject-role');
    return {
      ok: true, author, targetItem, targetItemId: targetItem?.id ?? null, group,
      key: text(input.key, 120) || targetItem?.key || existing?.targetKey || `growth-${continuitySha256(`${group}:${proposedText}`).slice(0, 16)}`,
      sampleKind, proposedText, evidenceClass, evidence, subject,
      subjectName: input.subjectName ?? targetItem?.subjectName ?? existing?.subjectName ?? null,
      rationale: text(input.rationale, 2000) || existing?.rationale || null,
      previousText: targetItem ? targetItem.current?.text ?? null : existing?.previousText ?? null,
    };
  }
  async function proposeGrowth(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const resolved = input.baselineId
        ? resolveBaseline(state, { baselineId: input.baselineId, workspaceId: input.workspaceId }, ownerId)
        : resolveBaseline(state, input, ownerId);
      if (!resolved.ok) return resolved;
      const baseline = resolved.baseline;
      if (baseline.status !== 'active') return fail('baseline-not-active');
      const draft = normalizeGrowthDraft(input, baseline);
      if (!draft.ok) return draft;
      if (!draft.rationale) return fail('growth-rationale-required');
      const at = iso(now());
      const candidate = {
        id: makeId('gc'), baselineId: baseline.id, workspaceId: baseline.workspaceId, individualId: baseline.individualId,
        ...(ownerId ? { personaOwnerId: ownerId } : {}),
        targetItemId: draft.targetItemId, targetGroup: draft.group, targetKey: draft.key, previousText: draft.previousText,
        proposedText: draft.proposedText, sampleKind: draft.sampleKind, rationale: draft.rationale,
        author: draft.author, subject: draft.subject, subjectName: draft.subjectName,
        evidence: draft.evidence, evidenceClass: draft.evidenceClass,
        decisionStatus: 'proposed', reviewStatus: 'ok', reviewReason: null, reviewDetails: [],
        locked: false, appliedItemId: null, appliedItemVersion: null, appliedBaselineRevision: null,
        createdAt: at, updatedAt: at, decidedAt: null, decidedBy: null, deferUntilUtcMs: null,
        versions: [{ version: 1, at, author: draft.author, proposedText: draft.proposedText, sampleKind: draft.sampleKind, rationale: draft.rationale, evidence: clone(draft.evidence), evidenceClass: draft.evidenceClass }],
      };
      const next = clone(state);
      next.growthCandidates.push(candidate);
      reconcileGrowth(next, baseline.id, at);
      audit(next, 'growth.proposed', { candidateId: candidate.id, baselineId: baseline.id, author: draft.author, evidenceClass: draft.evidenceClass, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, candidate: growthCandidateView(next, candidate) };
    });
  }
  function growthCandidateView(state, candidate) {
    const baseline = findBaseline(state, candidate.baselineId);
    const validity = baseline ? candidateValidity(candidate, baseline) : { ok: false, reasons: [{ code: 'baseline-missing' }] };
    const target = baseline ? findItem(baseline, candidate.targetItemId) : null;
    return {
      ...clone(candidate), effectiveStatus: candidateEffectiveStatus(candidate),
      currentText: target?.current?.text ?? null,
      evidenceView: (candidate.evidence ?? []).map((entry) => ({ ...entry, ...(baseline && entry.itemId ? evidenceItemForView(baseline, entry.itemId) : {}) })),
      validity, past: candidate.previousText, now: candidate.proposedText, why: candidate.rationale,
    };
  }
  async function reviseGrowth(input = {}) {
    if (!text(input.candidateId, 120)) return fail('candidate-id-required');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const candidate = state.growthCandidates.find((entry) => entry.id === input.candidateId);
      if (!candidate || !candidateAllowed(state, candidate, ownerId)) return fail('candidate-not-found');
      if (input.workspaceId && candidate.workspaceId !== input.workspaceId) return fail('candidate-workspace-mismatch');
      if (candidate.locked) return fail('candidate-locked');
      if (!['proposed', 'deferred'].includes(candidate.decisionStatus)) return fail('growth-already-decided');
      if (input.expectedVersion !== undefined && input.expectedVersion !== candidate.versions.length) return fail('growth-version-mismatch');
      const baseline = findBaseline(state, candidate.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId) || baseline.status !== 'active') return fail('baseline-not-active');
      const draft = normalizeGrowthDraft({ ...input, targetItemId: candidate.targetItemId, author: input.author ?? candidate.author }, baseline, candidate);
      if (!draft.ok) return draft;
      if (!draft.rationale) return fail('growth-rationale-required');
      const at = iso(now());
      const next = clone(state);
      const target = next.growthCandidates.find((entry) => entry.id === candidate.id);
      target.targetGroup = draft.group; target.targetKey = draft.key; target.previousText = draft.previousText;
      target.proposedText = draft.proposedText; target.sampleKind = draft.sampleKind; target.rationale = draft.rationale;
      target.subject = draft.subject; target.subjectName = draft.subjectName;
      target.evidence = clone(draft.evidence); target.evidenceClass = draft.evidenceClass;
      target.versions.push({ version: target.versions.length + 1, at, author: draft.author, proposedText: draft.proposedText, sampleKind: draft.sampleKind, rationale: draft.rationale, evidence: clone(draft.evidence), evidenceClass: draft.evidenceClass });
      target.decisionStatus = 'proposed'; target.reviewStatus = 'ok'; target.reviewReason = null; target.reviewDetails = [];
      target.updatedAt = at; target.decidedAt = null; target.decidedBy = null; target.deferUntilUtcMs = null;
      reconcileGrowth(next, target.baselineId, at);
      audit(next, 'growth.revised', { candidateId: target.id, version: target.versions.length, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, candidate: growthCandidateView(next, target) };
    });
  }
  async function withdrawGrowth(input = {}) {
    if (!text(input.candidateId, 120)) return fail('candidate-id-required');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const candidate = state.growthCandidates.find((entry) => entry.id === input.candidateId);
      if (!candidate || !candidateAllowed(state, candidate, ownerId)) return fail('candidate-not-found');
      if (input.workspaceId && candidate.workspaceId !== input.workspaceId) return fail('candidate-workspace-mismatch');
      if (candidate.locked) return fail('candidate-locked');
      if (!['proposed', 'deferred'].includes(candidate.decisionStatus)) return fail('growth-already-decided');
      const next = clone(state);
      const target = next.growthCandidates.find((entry) => entry.id === candidate.id);
      const at = iso(now());
      target.decisionStatus = 'withdrawn'; target.updatedAt = at; target.decidedAt = at; target.decidedBy = target.author;
      audit(next, 'growth.withdrawn', { candidateId: target.id, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, candidate: growthCandidateView(next, target) };
    });
  }
  async function previewGrowthDecision(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const candidate = state.growthCandidates.find((entry) => entry.id === input.candidateId);
    if (!candidate || !candidateAllowed(state, candidate, ownerId)) return fail('candidate-not-found');
    if (input.workspaceId && candidate.workspaceId !== input.workspaceId) return fail('candidate-workspace-mismatch');
    const decision = input.decision;
    if (!['accept', 'reject', 'defer', 'lock', 'unlock'].includes(decision)) return fail('invalid-growth-decision');
    const baseline = findBaseline(state, candidate.baselineId);
    if (!baseline || !fishBaseline(baseline, ownerId)) return fail('baseline-not-found');
    if (['accept', 'reject', 'defer'].includes(decision) && !['proposed', 'deferred'].includes(candidate.decisionStatus)) return fail('growth-already-decided');
    if (decision === 'accept' && candidate.reviewStatus !== 'ok') return fail('growth-pending-review');
    if (decision === 'accept') {
      if (candidateValidity(candidate, baseline).ok !== true) return fail('growth-pending-review');
      if (baseline.status !== 'active') return fail('baseline-not-active');
    }
    if (['lock', 'unlock'].includes(decision) && candidate.author !== 'agent' && candidate.decisionStatus === 'withdrawn') return fail('growth-not-modifiable');
    let modifiedText = candidate.proposedText;
    let rationale = candidate.rationale;
    let sampleKind = candidate.sampleKind;
    if (decision === 'accept' && isRecord(input.modifications)) {
      if (typeof input.modifications.proposedText === 'string') modifiedText = input.modifications.proposedText.trim();
      if (typeof input.modifications.rationale === 'string') rationale = text(input.modifications.rationale, 2000);
      if (input.modifications.sampleKind !== undefined) sampleKind = input.modifications.sampleKind;
      if (!modifiedText || modifiedText.length > 20000) return fail('invalid-continuity-text');
      if (!CONTINUITY_SAMPLE_KINDS.includes(sampleKind)) return fail('invalid-sample-kind');
      if (!rationale) return fail('growth-rationale-required');
    }
    const target = candidate.targetItemId ? findItem(baseline, candidate.targetItemId) : null;
    const requiresLockedConfirmation = decision === 'accept' && (target?.locked === true || candidate.targetGroup === 'boundary');
    const plan = stagePlan('growthDecision', {
      candidateId: candidate.id, decision, modifiedText, rationale, sampleKind, requiresLockedConfirmation,
      candidateVersion: candidate.versions.length, targetItemId: candidate.targetItemId,
      deferUntilUtcMs: input.deferUntilUtcMs ?? null,
      ...(isolated ? { ownerCheck: ownerCheckFrom(input, binding) } : {}),
    }, state.revision);
    return publicPlan(plan, {
      mode: 'growth', candidateId: candidate.id, decision, previousText: target?.current?.text ?? candidate.previousText,
      proposedText: modifiedText, rationale, sampleKind, evidenceClass: candidate.evidenceClass,
      requiresLockedConfirmation, candidate: growthCandidateView(state, candidate),
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
    });
  }
  async function applyGrowthDecision(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'growthDecision') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      const next = clone(state);
      const candidate = next.growthCandidates.find((entry) => entry.id === plan.data.candidateId);
      if (!candidate || !candidateAllowed(next, candidate, ownerId)) return fail('candidate-not-found');
      if (candidate.versions.length !== plan.data.candidateVersion) return fail('stale-continuity');
      const baseline = findBaseline(next, candidate.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId)) return fail('baseline-not-found');
      const at = iso(now());
      const decision = plan.data.decision;
      if (plan.data.requiresLockedConfirmation && input.confirmLocked !== true) return fail('locked-confirmation-required');
      let itemView = null;
      if (decision === 'accept') {
        if (baseline.status !== 'active') return fail('baseline-not-active');
        if (candidate.reviewStatus !== 'ok') return fail('growth-pending-review');
        const validity = candidateValidity(candidate, baseline);
        if (!validity.ok) return fail('growth-pending-review');
        let target = candidate.targetItemId ? findItem(baseline, candidate.targetItemId) : null;
        if (candidate.targetItemId && !target) return fail('target-item-not-found');
        if (target) {
          const contentChanged = target.current?.text !== plan.data.modifiedText || target.sampleKind !== plan.data.sampleKind;
          if (contentChanged) {
            target.version += 1;
            target.current = { ...target.current, text: plan.data.modifiedText, sampleKind: plan.data.sampleKind, at, capturedAt: at, revision: target.version };
            target.sampleKind = plan.data.sampleKind;
            target.versions.push({ version: target.version, at, action: 'growth-accepted', text: plan.data.modifiedText, sampleKind: plan.data.sampleKind, source: clone(target.source), rationale: plan.data.rationale, candidateId: candidate.id, evidenceClass: candidate.evidenceClass, evidence: clone(candidate.evidence) });
          }
          target.updatedAt = at;
          target.growth = { candidateId: candidate.id, why: plan.data.rationale, evidenceClass: candidate.evidenceClass, evidence: clone(candidate.evidence), acceptedAt: at };
          target.reviewStatus = 'ok'; target.reviewReason = null;
          // Evidence that referred to the pre-change version of this same item
          // follows the accepted revision; a later correction/withdrawal still
          // invalidates the candidate.
          for (const entry of candidate.evidence ?? []) {
            if (entry.relation !== 'subjective' && entry.itemId === target.id) entry.version = target.version;
          }
          itemView = target.id;
        } else {
          const built = normalizeManualContinuityItem({
            group: candidate.targetGroup, key: candidate.targetKey, label: text(plan.data.modifiedText, 60),
            text: plan.data.modifiedText, sampleKind: plan.data.sampleKind, subject: candidate.subject,
            subjectName: candidate.subjectName, audience: [baseline.contextAudience], priority: 100, locked: false,
            allowedPurposes: [...CONTINUITY_PURPOSES],
            source: { module: 'continuity-growth', type: 'growth-accepted', id: candidate.id, version: '1', recordedAt: at },
            rationale: plan.data.rationale,
          }, {
            individualId: baseline.individualId, workspaceId: baseline.workspaceId, contextAudience: baseline.contextAudience,
            nowIso: at, scene: 'growth', ...(ownerId ? { personaOwnerId: ownerId } : {}),
          });
          if (!built.ok) return built;
          if (isolated) built.item.personaOwnerId = ownerId;
          built.item.growth = { candidateId: candidate.id, why: plan.data.rationale, evidenceClass: candidate.evidenceClass, evidence: clone(candidate.evidence), acceptedAt: at };
          built.item.versions[0].action = 'growth-accepted';
          built.item.versions[0].candidateId = candidate.id;
          baseline.items.push(built.item);
          itemView = built.item.id;
        }
        candidate.decisionStatus = 'accepted'; candidate.reviewStatus = 'ok'; candidate.reviewReason = null; candidate.reviewDetails = [];
        candidate.proposedText = plan.data.modifiedText; candidate.sampleKind = plan.data.sampleKind; candidate.rationale = plan.data.rationale;
        candidate.decidedAt = at; candidate.decidedBy = 'user'; candidate.updatedAt = at;
        candidate.appliedItemId = itemView;
        candidate.appliedItemVersion = findItem(baseline, itemView)?.version ?? null;
        baseline.revision += 1; baseline.updatedAt = at;
        pushBaselineHistory(baseline, 'growth-accepted', `确认成长候选：${text(plan.data.rationale, 120)}`, at);
        candidate.appliedBaselineRevision = baseline.revision;
      } else if (decision === 'reject') {
        candidate.decisionStatus = 'rejected'; candidate.decidedAt = at; candidate.decidedBy = 'user'; candidate.updatedAt = at;
      } else if (decision === 'defer') {
        candidate.decisionStatus = 'deferred'; candidate.decidedAt = at; candidate.decidedBy = 'user'; candidate.updatedAt = at;
        candidate.deferUntilUtcMs = Number.isFinite(plan.data.deferUntilUtcMs) ? plan.data.deferUntilUtcMs : null;
      } else if (decision === 'lock') {
        candidate.locked = true; candidate.updatedAt = at;
      } else if (decision === 'unlock') {
        candidate.locked = false; candidate.updatedAt = at;
      }
      reconcileGrowth(next, baseline.id, at);
      audit(next, `growth.${decision}`, { candidateId: candidate.id, baselineId: baseline.id, author: candidate.author, appliedItemId: candidate.appliedItemId ?? null, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      const result = { ok: true, decision, candidate: growthCandidateView(next, candidate), baseline: baselineView(baseline), appliedItemId: candidate.appliedItemId ?? null };
      return consume(plan, result);
    });
  }
  async function recheckGrowthCandidate(input = {}) {
    if (!text(input.candidateId, 120)) return fail('candidate-id-required');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const candidate = state.growthCandidates.find((entry) => entry.id === input.candidateId);
      if (!candidate || !candidateAllowed(state, candidate, ownerId)) return fail('candidate-not-found');
      if (input.workspaceId && candidate.workspaceId !== input.workspaceId) return fail('candidate-workspace-mismatch');
      const baseline = findBaseline(state, candidate.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId)) return fail('baseline-not-found');
      const at = iso(now());
      const next = clone(state);
      const target = next.growthCandidates.find((entry) => entry.id === candidate.id);
      const validity = candidateValidity(target, baseline);
      target.reviewUpdatedAt = at; target.reviewDetails = validity.reasons;
      if (validity.ok) {
        target.reviewStatus = 'ok'; target.reviewReason = null;
      } else {
        target.reviewStatus = 'pending-review'; target.reviewReason = validity.reasons[0]?.code ?? 'evidence-unavailable';
      }
      reconcileGrowth(next, baseline.id, at);
      audit(next, 'growth.rechecked', { candidateId: target.id, valid: validity.ok, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, candidate: growthCandidateView(next, target) };
    });
  }

  /* ---------------------------------------------------------------------
   * Relationship marks and optional timeline (overlay only)
   * ------------------------------------------------------------------- */
  async function proposeMark(input = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const resolved = resolveBaseline(state, input, ownerId);
      if (!resolved.ok) return resolved;
      const baseline = resolved.baseline;
      if (baseline.status !== 'active') return fail('baseline-not-active');
      const item = findItem(baseline, input.recordId);
      if (!item || item.status !== 'active') return fail('record-not-found');
      const actor = input.actor ?? 'user';
      if (!['user', 'agent'].includes(actor)) return fail('invalid-actor');
      const label = text(input.label, 200);
      if (!label) return fail('mark-label-required');
      const at = iso(now());
      const mark = {
        id: makeId('mark'), baselineId: baseline.id, workspaceId: baseline.workspaceId, recordId: item.id,
        ...(ownerId ? { personaOwnerId: ownerId } : {}),
        label, kind: text(input.kind, 80) || 'anniversary', date: text(input.date, 80) || 'unknown',
        status: 'proposed', proposedBy: actor, proposedAt: at, decidedBy: null, decidedAt: null, cancelReason: null,
      };
      const next = clone(state);
      next.marks.push(mark);
      audit(next, 'mark.proposed', { markId: mark.id, recordId: item.id, actor, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, mark: markerView(mark) };
    });
  }
  async function decideMark(input = {}) {
    if (input.confirm !== true) return fail('confirmation-required');
    if (!['confirm', 'cancel', 'reject'].includes(input.decision)) return fail('invalid-mark-decision');
    if (!text(input.markId, 120)) return fail('mark-id-required');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const mark = state.marks.find((entry) => entry.id === input.markId);
      if (!mark || !markAllowed(state, mark, ownerId)) return fail('mark-not-found');
      if (input.workspaceId && mark.workspaceId !== input.workspaceId) return fail('mark-workspace-mismatch');
      const actor = input.actor ?? 'user';
      if (!['user', 'agent'].includes(actor)) return fail('invalid-actor');
      if (mark.status === 'cancelled' || mark.status === 'rejected') {
        if (input.decision === mark.status) return { ok: true, already: true, mark: markerView(mark) };
        return fail('mark-closed');
      }
      const at = iso(now());
      const next = clone(state);
      const target = next.marks.find((entry) => entry.id === mark.id);
      if (input.decision === 'confirm') {
        if (target.status !== 'proposed') return fail('mark-not-proposed');
        target.status = 'confirmed'; target.decidedBy = actor; target.decidedAt = at;
      } else {
        target.status = input.decision === 'cancel' ? 'cancelled' : 'rejected';
        target.decidedBy = actor; target.decidedAt = at;
        target.cancelReason = text(input.reason, 300) || null;
      }
      audit(next, `mark.${input.decision}`, { markId: target.id, recordId: target.recordId, actor, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, mark: markerView(target), recordPreserved: Boolean(findItem(findBaseline(next, target.baselineId), target.recordId)) };
    });
  }

  /* ---------------------------------------------------------------------
   * Snapshots, open export and quarantined import
   * ------------------------------------------------------------------- */
  function snapshotSummary(snapshot, includeEntries = false) {
    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    const summary = {
      snapshotId: snapshot.snapshotId, title: snapshot.title, status: snapshot.status,
      individualId: snapshot.individualId, baselineId: snapshot.baselineId, baselineRevision: snapshot.baselineRevision,
      workspaceId: snapshot.workspaceId ?? null, createdAt: snapshot.createdAt, confirmedAt: snapshot.confirmedAt ?? null,
      sourceVersion: snapshot.sourceVersion, integrity: snapshot.integrity, itemCount: items.length,
      copyCount: items.filter((entry) => entry.carryMode === 'copy').length,
      referenceCount: items.filter((entry) => entry.carryMode !== 'copy').length,
      moduleReferenceCount: Array.isArray(snapshot.moduleReferences) ? snapshot.moduleReferences.length : 0,
      markerCount: Array.isArray(snapshot.markers) ? snapshot.markers.length : 0,
      timelineCount: Array.isArray(snapshot.timeline) ? snapshot.timeline.length : 0,
      imported: snapshot.imported === true, verification: snapshot.verification ?? 'same-store',
      originSnapshotId: snapshot.originSnapshotId ?? null, originStoreId: snapshot.originStoreId ?? null,
      personaOwnerId: snapshot.personaOwnerId ?? null,
      redactedItemIds: clone(snapshot.redactedItemIds ?? []),
      integrityHistory: clone(snapshot.integrityHistory ?? []),
      copyItemIds: items.filter((entry) => entry.carryMode === 'copy' && entry.item && !entry.item.redacted && !entry.originRedacted).map((entry) => entry.sourceItemId),
      referenceItemIds: items.filter((entry) => entry.carryMode !== 'copy' || !entry.item || entry.item.redacted || entry.originRedacted).map((entry) => entry.sourceItemId),
    };
    if (includeEntries) {
      summary.items = items.map((entry) => ({
        sourceItemId: entry.sourceItemId, sourceVersion: entry.sourceVersion, group: entry.group,
        subject: entry.subject, carryMode: entry.carryMode, originRedacted: entry.originRedacted === true,
        unverified: entry.unverified === true, reference: entry.reference ?? null,
        ...(entry.personaOwnerId ? { personaOwnerId: entry.personaOwnerId } : {}),
        ...(entry.item ? { item: clone(entry.item) } : {}),
      }));
      summary.moduleReferences = clone(snapshot.moduleReferences ?? []);
      summary.localReferences = clone(snapshot.localReferences ?? []);
      summary.markers = clone(snapshot.markers ?? []);
      summary.timeline = clone(snapshot.timeline ?? []);
    }
    return summary;
  }
  async function buildModuleReferences(input, baseline) {
    const modules = optionArray(input.includeModuleReferences) ?? [];
    const ownerId = isolated ? ownerOfRecord(baseline) : null;
    const allowedModules = new Set(['F', 'J', 'C', 'life']);
    if (modules.some((module) => !allowedModules.has(module))) return fail('invalid-reference-module');
    const copyIds = new Set(optionArray(input.copyReferenceIds) ?? []);
    if (copyIds.size > 0 && baseline.authorizations?.export !== true) return fail('authorization-required', { missing: ['export'] });
    if (modules.length === 0) return { ok: true, references: [], warnings: [], missing: [] };
    if (baseline.authorizations?.read !== true) return fail('authorization-required', { missing: ['read'] });
    if (typeof readReferences !== 'function') return { ok: true, references: [], warnings: ['module-reference-reader-unavailable'], missing: [] };
    let result;
    try {
      result = await readReferences({
        workspaceId: baseline.workspaceId, sessionId: baseline.sessionId, contextAudience: baseline.contextAudience,
        modules, baselineId: baseline.id, ...(ownerId ? { ownerId } : {}),
      });
    } catch { return fail('module-reference-read-failed'); }
    if (!result || result.ok !== true || !Array.isArray(result.items)) return fail('module-reference-read-failed');
    const selectedIds = optionArray(input.referenceIds);
    const references = [];
    const warnings = [];
    const missing = [];
    for (const raw of result.items) {
      if (!isRecord(raw)) continue;
      if (!modules.includes(raw.module)) continue;
      // A cross-module reference must name the same verified fish. Until the
      // Host reader supplies that attribution the reference is not previewed.
      if (isolated && raw.ownerId !== ownerId) continue;
      const originId = text(raw.id ?? raw.refId, 200);
      if (!originId) continue;
      const identity = raw.key ?? originId;
      if (selectedIds !== null && !selectedIds.includes(originId) && !selectedIds.includes(identity)) continue;
      const copied = copyIds.has(originId) || copyIds.has(identity);
      const available = raw.available !== false;
      if (!copied) missing.push({ module: raw.module, originId, label: text(raw.label, 200) || null, available });
      references.push({
        refId: makeId('cref'), module: raw.module, originId, key: text(raw.key, 200) || null,
        label: text(raw.label, 200) || null, kind: text(raw.kind, 80) || null,
        subject: CONTINUITY_SUBJECT_ROLES.includes(raw.subject) ? raw.subject : 'other',
        occurredAt: text(raw.occurredAt, 80) || 'unknown', available,
        copied, content: copied && available ? clone(raw.content ?? null) : null,
        sourceDigest: text(raw.digest, 200) || null,
      });
    }
    return { ok: true, references, warnings, missing };
  }
  async function previewSnapshot(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const resolved = resolveBaseline(state, input, ownerId);
    if (!resolved.ok) return resolved;
    const baseline = resolved.baseline;
    if (baseline.status !== 'active') return fail('baseline-not-active');
    const includeCopies = input.includeCopies === true;
    if (includeCopies && baseline.authorizations?.export !== true) return fail('authorization-required', { missing: ['export'] });
    const selectedIds = optionArray(input.selectedItemIds);
    const selectedSet = selectedIds === null ? null : new Set(selectedIds);
    const skippedItems = [];
    const selectedItems = [];
    for (const item of baseline.items) {
      if (selectedSet && !selectedSet.has(item.id)) continue;
      if (item.status !== 'active' || (item.reviewStatus ?? 'ok') !== 'ok') {
        skippedItems.push({ itemId: item.id, label: item.label, reason: item.status !== 'active' ? 'withdrawn' : 'pending-review' });
        continue;
      }
      selectedItems.push(item);
    }
    if (selectedSet) {
      const known = new Set(baseline.items.map((item) => item.id));
      for (const id of selectedSet) if (!known.has(id)) skippedItems.push({ itemId: id, label: null, reason: 'not-found' });
    }
    if (selectedItems.length === 0) return fail('empty-selection');
    const moduleResult = await buildModuleReferences(input, baseline);
    if (!moduleResult.ok) return moduleResult;
    const entries = [];
    const localReferences = [];
    const warnings = [...moduleResult.warnings];
    const selectedItemIds = [];
    for (const item of selectedItems) {
      if (!ownerAllows(item, ownerId)) return fail('empty-selection');
      selectedItemIds.push(item.id);
      const canCopyItem = includeCopies && baseline.authorizations?.export === true
        && (item.allowedPurposes ?? []).includes('export');
      const carryMode = canCopyItem ? 'copy' : 'reference';
      const entry = {
        sourceItemId: item.id, sourceVersion: item.version, group: item.group, subject: item.subject,
        carryMode,
        reference: { baselineId: baseline.id, workspaceId: baseline.workspaceId, itemId: item.id, version: item.version },
        ...(ownerId ? { personaOwnerId: ownerId } : {}),
      };
      if (carryMode === 'copy') entry.item = clone(item);
      else {
        localReferences.push({ kind: 'baseline-item', itemId: item.id, version: item.version, reason: includeCopies ? 'item-export-not-allowed' : 'copy-not-requested' });
        if (includeCopies) warnings.push(`item-copy-skipped:${item.id}`);
      }
      entries.push(entry);
    }
    const markers = state.marks.filter((mark) => mark.baselineId === baseline.id && mark.status === 'confirmed' && selectedItemIds.includes(mark.recordId))
      .map((mark) => clone({
        id: mark.id, label: mark.label, kind: mark.kind, date: mark.date, recordId: mark.recordId,
        proposedBy: mark.proposedBy, decidedBy: mark.decidedBy, decidedAt: mark.decidedAt,
        ...(ownerId ? { personaOwnerId: ownerId } : {}),
      }));
    const timeline = baseline.timelineEnabled === true ? clone(baseline.timeline ?? []) : [];
    const createdAt = iso(now());
    const snapshot = {
      format: CONTINUITY_SNAPSHOT_FORMAT, schemaVersion: CONTINUITY_SCHEMA_VERSION,
      snapshotId: makeId('snap'), title: text(input.title, 200) || `${baseline.label} v${baseline.version}`,
      individualId: baseline.individualId, baselineId: baseline.id, baselineRevision: baseline.revision,
      personaOwnerId: ownerId ?? baseline.personaOwnerId ?? null,
      workspaceId: baseline.workspaceId, sourceVersion: appVersion, createdAt,
      status: 'pending-confirmation', imported: false, verification: 'same-store',
      originStoreId: state.storeId ?? null,
      items: entries, moduleReferences: moduleResult.references, localReferences, timeline, markers,
      selectedItemIds, skippedItems: clone(skippedItems), warnings: [...new Set(warnings)],
    };
    snapshot.integrity = continuitySnapshotIntegrity(snapshot);
    const plan = stagePlan('snapshot', {
      snapshot, baselineId: baseline.id, localReferenceCount: localReferences.length,
      ...(isolated ? { ownerCheck: ownerCheckFrom(input, binding) } : {}),
    }, state.revision);
    return publicPlan(plan, {
      mode: 'snapshot', baselineId: baseline.id, baselineRevision: baseline.revision,
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
      snapshot: snapshotSummary(snapshot, true), integrity: snapshot.integrity,
      itemCount: entries.length, copyCount: entries.filter((entry) => entry.carryMode === 'copy').length,
      referenceCount: localReferences.length, localReferences, moduleReferences: moduleResult.references,
      markers, timeline, skippedItems: snapshot.skippedItems, warnings: snapshot.warnings,
      missing: moduleResult.missing, requiresExportForCopy: includeCopies && baseline.authorizations?.export !== true,
    });
  }
  async function applySnapshot(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'snapshot') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      if (isolated) {
        if (!plan.data.snapshot.personaOwnerId) return fail('snapshot-owner-required');
        if (plan.data.snapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
        if (!fishSnapshot(plan.data.snapshot, ownerId)) return fail('snapshot-owner-mismatch');
      }
      const baseline = findBaseline(state, plan.data.snapshot.baselineId);
      if (!baseline || !fishBaseline(baseline, ownerId) || baseline.status !== 'active') return fail('baseline-not-active');
      if (plan.data.snapshot.items.some((entry) => entry.carryMode === 'copy') && baseline.authorizations?.export !== true) {
        return fail('authorization-required', { missing: ['export'] });
      }
      const next = clone(state);
      const at = iso(now());
      const snapshot = clone(plan.data.snapshot);
      snapshot.status = 'confirmed'; snapshot.confirmedAt = at; snapshot.confirmedBy = 'user'; snapshot.updatedAt = at;
      snapshot.verification = snapshot.imported ? 'source-unavailable' : 'same-store';
      if (snapshot.imported !== true) {
        snapshot.originStoreId = state.storeId ?? null;
        snapshot.integrity = continuitySnapshotIntegrity(snapshot);
      }
      if (next.snapshots.some((entry) => entry.snapshotId === snapshot.snapshotId)) return fail('snapshot-id-conflict');
      next.snapshots.push(snapshot);
      audit(next, 'snapshot.confirmed', { snapshotId: snapshot.snapshotId, baselineId: snapshot.baselineId, itemCount: snapshot.items.length, copyCount: snapshot.items.filter((entry) => entry.carryMode === 'copy').length });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      const result = { ok: true, snapshotId: snapshot.snapshotId, snapshot: snapshotSummary(snapshot, true), integrity: snapshot.integrity };
      return consume(plan, result);
    });
  }
  function sanitizeImportedSource(raw) {
    if (!isRecord(raw)) return null;
    return {
      module: text(raw.module, 40) || 'imported', type: text(raw.type, 80) || 'imported',
      id: text(raw.id, 200) || null, version: text(raw.version, 200) || 'unknown',
      recordedAt: text(raw.recordedAt, 80) || 'unknown', ref: null,
    };
  }
  function sanitizeImportedCapture(raw) {
    if (!isRecord(raw)) return null;
    return {
      adapterId: text(raw.adapterId, 200) || 'unknown', modelId: text(raw.modelId, 200) || 'unknown',
      promptVersion: text(raw.promptVersion, 200) || 'unknown',
      sampling: raw.sampling === undefined ? 'unknown' : clone(raw.sampling),
      fieldsUnknown: isRecord(raw.fieldsUnknown) ? clone(raw.fieldsUnknown) : {},
    };
  }
  function sanitizeImportedItem(raw, ownerId = null) {
    if (!isRecord(raw)) return fail('invalid-import-item');
    if (isolated) {
      if (!raw.personaOwnerId) return fail('snapshot-item-owner-required');
      if (raw.personaOwnerId !== ownerId) return fail('snapshot-item-owner-mismatch');
    }
    if (!CONTINUITY_GROUPS.includes(raw.group)) return fail('invalid-import-item');
    if (!CONTINUITY_SAMPLE_KINDS.includes(raw.sampleKind)) return fail('invalid-import-item');
    if (!CONTINUITY_SUBJECT_ROLES.includes(raw.subject)) return fail('invalid-import-item');
    const currentText = typeof raw.current?.text === 'string' ? raw.current.text.trim() : '';
    const originalText = typeof raw.original?.text === 'string' ? raw.original.text.trim() : currentText;
    if (!currentText || currentText.length > 20000 || !originalText || originalText.length > 20000) return fail('invalid-import-text');
    const audience = normalizeAudience(raw.audience);
    if (!audience.ok) return fail('invalid-import-audience');
    const purposes = normalizeContinuityPurposeList(raw.allowedPurposes);
    if (!purposes) return fail('invalid-import-purposes');
    const versions = [];
    for (const entry of (Array.isArray(raw.versions) ? raw.versions : []).slice(-100)) {
      if (!isRecord(entry)) continue;
      if (typeof entry.text === 'string' && entry.text.length > 20000) return fail('invalid-import-text');
      versions.push({
        version: Number.isInteger(entry.version) ? entry.version : versions.length + 1,
        at: text(entry.at, 80) || 'unknown', action: text(entry.action, 80) || 'imported',
        text: typeof entry.text === 'string' ? entry.text.trim() : null,
        sampleKind: CONTINUITY_SAMPLE_KINDS.includes(entry.sampleKind) ? entry.sampleKind : raw.sampleKind,
        source: sanitizeImportedSource(entry.source), rationale: text(entry.rationale, 2000) || null,
      });
    }
    const growth = isRecord(raw.growth) ? {
      candidateId: text(raw.growth.candidateId, 120) || null, why: text(raw.growth.why, 2000) || null,
      evidenceClass: ['objective', 'subjective', 'mixed'].includes(raw.growth.evidenceClass) ? raw.growth.evidenceClass : null,
      acceptedAt: text(raw.growth.acceptedAt, 80) || 'unknown',
    } : null;
    return {
      ok: true,
      item: {
        id: text(raw.id, 120) || makeId('ci'), individualId: text(raw.individualId, 120), workspaceId: text(raw.workspaceId, 200),
        ...(isolated ? { personaOwnerId: ownerId } : {}),
        group: raw.group, key: text(raw.key, 120) || `imported-${makeId('k').slice(2)}`, label: text(raw.label, 120) || '[imported]',
        subject: raw.subject, subjectName: text(raw.subjectName, 200) || null, scene: text(raw.scene, 120) || 'imported',
        occurredAt: text(raw.occurredAt, 80) || 'unknown', audience: audience.audiences,
        targetScope: ['global', 'work'].includes(raw.targetScope) ? raw.targetScope : 'global',
        priority: Number.isInteger(raw.priority) && raw.priority >= 0 && raw.priority <= 1000 ? raw.priority : 100,
        locked: raw.locked === true, allowedPurposes: purposes, source: sanitizeImportedSource(raw.source),
        sourceRecordedAt: text(raw.sourceRecordedAt, 80) || 'unknown', model: sanitizeImportedCapture(raw.model),
        sampleKind: raw.sampleKind,
        original: {
          text: originalText, sampleKind: CONTINUITY_SAMPLE_KINDS.includes(raw.original?.sampleKind) ? raw.original.sampleKind : raw.sampleKind,
          at: text(raw.original?.at, 80) || 'unknown', source: sanitizeImportedSource(raw.original?.source),
          model: sanitizeImportedCapture(raw.original?.model), capturedAt: text(raw.original?.capturedAt, 80) || 'unknown',
        },
        current: {
          text: currentText, sampleKind: raw.sampleKind, at: text(raw.current?.at, 80) || 'unknown',
          source: sanitizeImportedSource(raw.current?.source), model: sanitizeImportedCapture(raw.current?.model),
          capturedAt: text(raw.current?.capturedAt, 80) || 'unknown',
          revision: Number.isInteger(raw.current?.revision) ? raw.current.revision : versions.length || 1,
        },
        status: 'active', reviewStatus: 'ok', reviewReason: null,
        version: Number.isInteger(raw.version) && raw.version >= 1 ? raw.version : 1,
        versions, growth, createdAt: text(raw.createdAt, 80) || 'unknown', updatedAt: text(raw.updatedAt, 80) || 'unknown',
      },
    };
  }
  function sanitizeImportedSnapshot(document, targetWorkspaceId, selectedItemIds, ownerId = null) {
    const rawSnapshot = continuitySnapshotFromDocument(document);
    if (!rawSnapshot) return fail('invalid-or-unsupported-snapshot');
    if (rawSnapshot.format !== CONTINUITY_SNAPSHOT_FORMAT || rawSnapshot.schemaVersion !== CONTINUITY_SCHEMA_VERSION) return fail('unsupported-snapshot-version');
    if (document?.format === CONTINUITY_EXPORT_FORMAT && document.schemaVersion !== 1) return fail('unsupported-export-version');
    if (!verifyContinuitySnapshotIntegrity(rawSnapshot)) return fail('snapshot-integrity-failed');
    if (document?.format === CONTINUITY_EXPORT_FORMAT && typeof document.integrity === 'string') {
      if (continuityExportIntegrity(document) !== document.integrity) return fail('export-integrity-failed');
    }
    if (document?.executionGrants || document?.permissions || rawSnapshot.executionGrants || rawSnapshot.permissions || rawSnapshot.grants) {
      return fail('unexpected-authorization-material');
    }
    if (rawSnapshot.status !== 'confirmed' || !validTime(rawSnapshot.confirmedAt)) return fail('snapshot-not-confirmed');
    if (!Array.isArray(rawSnapshot.items) || rawSnapshot.items.length === 0) return fail('empty-snapshot');
    if (rawSnapshot.items.length > 500 || (rawSnapshot.moduleReferences?.length ?? 0) > 500 || (rawSnapshot.timeline?.length ?? 0) > 100 || (rawSnapshot.markers?.length ?? 0) > 200) return fail('snapshot-too-large');
    if (isolated) {
      if (!rawSnapshot.personaOwnerId) return fail('snapshot-owner-required');
      if (rawSnapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
      for (const rawEntry of rawSnapshot.items) {
        if (!isRecord(rawEntry)) continue;
        if (!rawEntry.personaOwnerId) return fail('snapshot-entry-owner-required');
        if (rawEntry.personaOwnerId !== ownerId) return fail('snapshot-entry-owner-mismatch');
        if (rawEntry.item) {
          if (!rawEntry.item.personaOwnerId) return fail('snapshot-item-owner-required');
          if (rawEntry.item.personaOwnerId !== ownerId) return fail('snapshot-item-owner-mismatch');
        }
      }
      for (const rawMarker of Array.isArray(rawSnapshot.markers) ? rawSnapshot.markers : []) {
        if (!isRecord(rawMarker)) continue;
        if (!rawMarker.personaOwnerId) return fail('snapshot-marker-owner-required');
        if (rawMarker.personaOwnerId !== ownerId) return fail('snapshot-marker-owner-mismatch');
      }
      for (const rawTimeline of Array.isArray(rawSnapshot.timeline) ? rawSnapshot.timeline : []) {
        if (!isRecord(rawTimeline)) continue;
        if (!rawTimeline.personaOwnerId) return fail('snapshot-timeline-owner-required');
        if (rawTimeline.personaOwnerId !== ownerId) return fail('snapshot-timeline-owner-mismatch');
      }
    }
    const selected = optionArray(selectedItemIds);
    const selectedSet = selected === null ? null : new Set(selected);
    const items = [];
    const gaps = [];
    for (const rawEntry of rawSnapshot.items) {
      if (!isRecord(rawEntry) || typeof rawEntry.sourceItemId !== 'string' || !rawEntry.sourceItemId) return fail('invalid-import-entry');
      if (selectedSet && !selectedSet.has(rawEntry.sourceItemId)) continue;
      if (!['copy', 'reference'].includes(rawEntry.carryMode)) return fail('invalid-import-entry');
      if (!CONTINUITY_GROUPS.includes(rawEntry.group) || !CONTINUITY_SUBJECT_ROLES.includes(rawEntry.subject)) return fail('invalid-import-entry');
      const entry = {
        sourceItemId: text(rawEntry.sourceItemId, 200), sourceVersion: Number.isInteger(rawEntry.sourceVersion) ? rawEntry.sourceVersion : 1,
        group: rawEntry.group, subject: rawEntry.subject, carryMode: rawEntry.carryMode,
        reference: rawEntry.reference && isRecord(rawEntry.reference) ? clone({
          baselineId: text(rawEntry.reference.baselineId, 120), itemId: text(rawEntry.reference.itemId, 120),
          version: Number.isInteger(rawEntry.reference.version) ? rawEntry.reference.version : 1,
        }) : null,
        unverified: true, originRedacted: rawEntry.originRedacted === true,
        ...(isolated ? { personaOwnerId: ownerId } : {}),
      };
      if (rawEntry.carryMode === 'copy') {
        if (!isRecord(rawEntry.item) || rawEntry.item.redacted === true) { items.push({ ...entry, item: null, unavailable: 'redacted' }); gaps.push({ sourceItemId: entry.sourceItemId, code: 'redacted-or-missing-copy' }); continue; }
        const sanitized = sanitizeImportedItem(rawEntry.item, ownerId);
        if (!sanitized.ok) return sanitized;
        sanitized.item.id = entry.sourceItemId;
        entry.item = sanitized.item;
      } else {
        entry.item = null;
        gaps.push({ sourceItemId: entry.sourceItemId, code: 'reference-not-carried-outside-store' });
      }
      items.push(entry);
    }
    if (items.length === 0) return fail('empty-selection');
    const moduleReferences = [];
    for (const rawRef of Array.isArray(rawSnapshot.moduleReferences) ? rawSnapshot.moduleReferences : []) {
      if (!isRecord(rawRef)) continue;
      moduleReferences.push({
        refId: text(rawRef.refId, 120) || makeId('cref'), module: text(rawRef.module, 40) || 'unknown',
        originId: text(rawRef.originId, 200) || null, key: text(rawRef.key, 200) || null,
        label: text(rawRef.label, 200) || null, kind: text(rawRef.kind, 80) || null,
        subject: CONTINUITY_SUBJECT_ROLES.includes(rawRef.subject) ? rawRef.subject : 'other',
        occurredAt: text(rawRef.occurredAt, 80) || 'unknown', available: rawRef.available !== false,
        copied: rawRef.copied === true, content: rawRef.copied === true ? clone(rawRef.content ?? null) : null,
        sourceDigest: text(rawRef.sourceDigest, 200) || null, unverified: true,
      });
    }
    const timeline = (Array.isArray(rawSnapshot.timeline) ? rawSnapshot.timeline : []).map((entry) => ({
      id: text(entry?.id, 120) || makeId('ctl'), at: text(entry?.at, 80) || 'unknown',
      subject: CONTINUITY_SUBJECT_ROLES.includes(entry?.subject) ? entry.subject : 'other',
      subjectName: text(entry?.subjectName, 200) || null, source: text(entry?.source, 200) || 'unknown',
      label: text(entry?.label, 500) || '[imported]', createdAt: text(entry?.createdAt, 80) || 'unknown',
      ...(isolated ? { personaOwnerId: ownerId } : {}),
    }));
    const markers = (Array.isArray(rawSnapshot.markers) ? rawSnapshot.markers : []).map((entry) => ({
      id: text(entry?.id, 120) || makeId('mark'), baselineId: 'imported', workspaceId: targetWorkspaceId,
      recordId: text(entry?.recordId, 200), label: text(entry?.label, 200) || '[imported]',
      kind: text(entry?.kind, 80) || 'anniversary', date: text(entry?.date, 80) || 'unknown',
      status: 'confirmed', proposedBy: text(entry?.proposedBy, 40) || 'unknown',
      decidedBy: text(entry?.decidedBy, 40) || 'unknown', decidedAt: text(entry?.decidedAt, 80) || 'unknown',
      importedUnverified: true,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
    }));
    const at = iso(now());
    const createdAt = validTime(rawSnapshot.createdAt) ? rawSnapshot.createdAt : at;
    const snapshot = {
      format: CONTINUITY_SNAPSHOT_FORMAT, schemaVersion: CONTINUITY_SCHEMA_VERSION,
      snapshotId: makeId('snap'), title: text(rawSnapshot.title, 200) || 'Imported profile',
      individualId: text(rawSnapshot.individualId, 120) || makeId('ind'),
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      baselineId: text(rawSnapshot.baselineId, 120) || 'imported-baseline',
      baselineRevision: Number.isInteger(rawSnapshot.baselineRevision) ? rawSnapshot.baselineRevision : 1,
      workspaceId: targetWorkspaceId, sourceVersion: text(rawSnapshot.sourceVersion, 80) || 'unknown',
      createdAt, status: 'pending-import', imported: true, verification: 'source-unavailable',
      originStoreId: text(rawSnapshot.originStoreId, 120) || null,
      originSnapshotId: rawSnapshot.snapshotId, originIntegrity: rawSnapshot.integrity,
      importedAt: at, items, moduleReferences, localReferences: clone(rawSnapshot.localReferences ?? []),
      timeline, markers, selectedItemIds: items.map((entry) => entry.sourceItemId),
      skippedItems: [], warnings: ['source-unavailable-for-independent-verification'], gaps,
    };
    snapshot.integrity = continuitySnapshotIntegrity(snapshot);
    return { ok: true, snapshot, gaps };
  }
  async function previewImportSnapshot(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const workspaceId = text(input.workspaceId, 200);
    if (!workspaceId) return fail('workspace-required');
    const sanitized = sanitizeImportedSnapshot(input.document, workspaceId, input.selectedItemIds, ownerId);
    if (!sanitized.ok) return sanitized;
    const snapshot = sanitized.snapshot;
    const plan = stagePlan('importSnapshot', {
      snapshot, ...(isolated ? { ownerCheck: ownerCheckFrom({ ...input, workspaceId }, binding) } : {}),
    }, read.state.revision);
    const unverifiedIds = snapshot.items.filter((entry) => entry.carryMode === 'copy' && entry.item).map((entry) => entry.sourceItemId);
    return publicPlan(plan, {
      mode: 'import-snapshot', snapshot: snapshotSummary(snapshot, true), integrity: snapshot.integrity,
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
      originSnapshotId: snapshot.originSnapshotId, originIntegrity: snapshot.originIntegrity,
      itemCount: snapshot.items.length, copyCount: snapshot.items.filter((entry) => entry.carryMode === 'copy' && entry.item).length,
      referenceCount: snapshot.items.filter((entry) => entry.carryMode !== 'copy' || !entry.item).length,
      gaps: sanitized.gaps, warnings: snapshot.warnings, requiresAcknowledgement: true,
      unverifiedItemIds: unverifiedIds,
      requiresApplyAuthorization: true,
    });
  }
  async function applyImportSnapshot(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'importSnapshot') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    if (input.acknowledgeUnverified !== true) return fail('unverified-source-acknowledgement-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      const next = clone(state);
      const at = iso(now());
      const snapshot = clone(plan.data.snapshot);
      if (isolated) {
        if (!snapshot.personaOwnerId) return fail('snapshot-owner-required');
        if (snapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
        if (!fishSnapshot(snapshot, ownerId)) return fail('snapshot-owner-mismatch');
      }
      snapshot.status = 'confirmed'; snapshot.confirmedAt = at; snapshot.confirmedBy = 'user';
      snapshot.verification = 'source-unavailable'; snapshot.imported = true;
      snapshot.integrity = continuitySnapshotIntegrity(snapshot);
      if (next.snapshots.some((entry) => entry.snapshotId === snapshot.snapshotId)) return fail('snapshot-id-conflict');
      next.snapshots.push(snapshot);
      for (const mark of snapshot.markers ?? []) {
        if (mark?.recordId) {
          next.marks.push({
            ...clone(mark), baselineId: snapshot.baselineId,
            ...(ownerId ? { personaOwnerId: ownerId } : {}),
          });
        }
      }
      audit(next, 'snapshot.imported-quarantined', { snapshotId: snapshot.snapshotId, originSnapshotId: snapshot.originSnapshotId, itemCount: snapshot.items.length, acknowledged: true, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      const result = { ok: true, snapshotId: snapshot.snapshotId, snapshot: snapshotSummary(snapshot, true), integrity: snapshot.integrity, quarantined: true, acknowledgedUnverified: true };
      return consume(plan, result);
    });
  }
  async function exportProfile(input = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const snapshot = state.snapshots.find((entry) => entry.snapshotId === input.snapshotId);
    if (!snapshot || !ownerAllows(snapshot, ownerId)) return fail('snapshot-not-found');
    if (input.workspaceId && snapshot.workspaceId && snapshot.workspaceId !== input.workspaceId) return fail('snapshot-workspace-mismatch');
    if (snapshot.status !== 'confirmed') return fail('snapshot-not-confirmed');
    if (!verifyContinuitySnapshotIntegrity(snapshot)) return fail('snapshot-integrity-failed');
    if (isolated) {
      if (!snapshot.personaOwnerId) return fail('snapshot-owner-required');
      if (snapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
      if (!fishSnapshot(snapshot, ownerId)) return fail('snapshot-owner-mismatch');
    }
    const baseline = findBaseline(state, snapshot.baselineId);
    if (!snapshot.imported) {
      if (!baseline || !fishBaseline(baseline, ownerId) || baseline.status !== 'active') return fail('baseline-not-active');
      if (baseline.authorizations?.export !== true) return fail('authorization-required', { missing: ['export'] });
    }
    const lang = input.lang === 'en' ? 'en' : 'zh';
    const omitted = [];
    for (const entry of snapshot.items) {
      if (entry.carryMode === 'copy' && entry.item && !entry.originRedacted) continue;
      omitted.push({
        code: entry.originRedacted ? 'redacted-item-copy' : 'local-item-reference',
        itemId: entry.sourceItemId, group: entry.group,
        detail: entry.originRedacted ? 'source deleted; copy redacted' : 'content not carried; only a local reference exists',
      });
    }
    for (const ref of snapshot.moduleReferences ?? []) {
      if (ref.copied) continue;
      omitted.push({
        code: 'module-reference-not-carried', module: ref.module, originId: ref.originId,
        label: ref.label, availableAtExport: ref.available !== false,
        detail: 'reference only; not copied and may be missing outside the source module',
      });
    }
    omitted.push({
      code: 'execution-authorizations',
      detail: 'A/G policies, H grants, heartbeat/proactive/model permissions and tool credentials are not exported',
    });
    const dependencies = [
      { kind: 'plugin', name: 'dsh-whale-soulheart', minimum: '4.11.0', detail: 'required to import/apply in DSH; the offline JSON reader needs no plugin' },
      { kind: 'host', name: 'DeepSeek Harness', minimum: '^0.3.0-rc.4 || 0.4.0-rc.1', detail: 'Windows Host evidence: DSH 0.3.0-rc.5 and 0.4.0-rc.1; rc.4 support retained; other 0.4 versions are not claimed' },
      { kind: 'source-modules', name: 'F/J/C/H/life', detail: 'uncopied local references require their original module store and access on the target device' },
    ];
    const recoveryInstructions = lang === 'en'
      ? [
        'Read the open JSON without the plugin (examples/continuity-offline-reader.mjs), or read the Markdown projection.',
        'Verify both the export integrity and each snapshot integrity before trusting any entry.',
        'In a DSH profile with Soulheart 4.11, preview import; copied items remain quarantined until the user explicitly acknowledges the unavailable source.',
        'A target profile rechecks target conflicts and reauthorization; it never overwrites conflicting content or tombstones.',
        'Applying uses only I persona/preferences and H memory; it never restores A/G heartbeat, proactive, tool or model permissions.',
        'Offline copies cannot be remotely erased; local references without copies may be missing.',
      ]
      : [
        '无需插件即可阅读开放 JSON（examples/continuity-offline-reader.mjs），也可阅读 Markdown 可读投影。',
        '信任内容前同时核对导出完整性摘要与快照完整性摘要。',
        '在 DSH 0.3/0.4 与环境兼容的 Soulheart 4.11 中预览导入；副本因无法核对来源而保持隔离，必须由用户逐项明确确认。',
        '目标档案会重新核对冲突与授权，绝不覆盖冲突内容或新墓碑。',
        '应用只写入 I 人设/偏好与 H 记忆；不恢复 A/G 心跳、主动沟通、工具或模型调用权限。',
        '离线副本无法保证远程擦除；未携带副本的本地引用在跨设备后可能缺失。',
      ];
    const document = {
      format: CONTINUITY_EXPORT_FORMAT, schemaVersion: 1, exportedAt: iso(now()),
      snapshot: clone(snapshot), dependencies, omitted, recoveryInstructions,
    };
    document.integrity = continuityExportIntegrity(document);
    const json = `${JSON.stringify(document, null, 2)}\n`;
    const readable = renderContinuityReadable(document, lang);
    return {
      ok: true, snapshotId: snapshot.snapshotId, document, json, readable,
      filenameJson: `soulheart-individual-profile-${snapshot.snapshotId}.json`,
      filenameMarkdown: `soulheart-individual-profile-${snapshot.snapshotId}.md`,
      copyCount: snapshot.items.filter((entry) => entry.carryMode === 'copy' && entry.item && !entry.originRedacted).length,
      missingDependencies: omitted.filter((entry) => entry.code !== 'execution-authorizations'),
      omitted,
    };
  }

  /* ---------------------------------------------------------------------
   * Guarded apply, interruption recovery, itemised rollback and emergency recovery
   * ------------------------------------------------------------------- */
  function modelSwitchInfo(targetAdapterId) {
    return {
      supported: false, performed: false, actualModelSwitched: false,
      requestedAdapterId: text(targetAdapterId, 200) || 'unknown',
      archiveApplySeparate: true, status: 'manual-switch-required',
      steps: [
        'open-host-model-selector', 'select-target-adapter-if-supported', 'reopen-or-start-session',
        'read-back-actual-model-adapter-id', 'record-archive-applied-and-model-switched-separately',
      ],
    };
  }
  function personaContentDigest(view) {
    return continuitySha256(continuityCanonicalJson({
      revision: view.revision ?? 0,
      sources: (view.sources ?? []).map((source) => ({ id: source.id, key: source.key, label: source.label, scope: source.scope, priority: source.priority, text: source.text, locked: source.locked })),
      preferences: (view.preferences ?? []).map((pref) => ({ id: pref.id, text: pref.text, scope: pref.scope })),
    }));
  }
  function hRowsDigest(rows) {
    return continuitySha256(continuityCanonicalJson(rows?.items ?? []));
  }
  async function targetState(input, snapshot, ownerResult = null) {
    const workspaceId = text(input.workspaceId, 200) || snapshot.workspaceId || '';
    const contextAudience = text(input.contextAudience, 160);
    if (!workspaceId || !contextAudience) return fail('scope-required');
    const sessionId = text(input.sessionId, 200) || null;
    if (!persona || typeof persona.view !== 'function') return fail('persona-unavailable');
    const personaOwner = ownerResult ?? (isolated
      ? await currentOwnerBinding({ ...input, workspaceId, sessionId, contextAudience }, { generation: true })
      : await resolvePersonaScope(
        { workspaceId, sessionId, contextAudience },
        { required: input.personaOwnerRequired === true },
      ));
    if (!personaOwner.ok) return personaOwner;
    if (isolated && !cleanOwnerId(personaOwner.ownerId)) return fail('persona-owner-unresolved');
    const ownerId = isolated ? personaOwner.ownerId : null;
    let personaView = null;
    let personaRevision = null;
    let personaHash = null;
    if (personaOwner.ownerId || !personaOwner.resolverConfigured) {
      personaView = await persona.view(personaOwner.ownerId);
      if (!personaView?.ok) return fail(personaView?.code ?? 'persona-unavailable');
      personaRevision = personaView.revision ?? 0;
      personaHash = personaContentDigest(personaView);
    }
    let hRows = null;
    if (hMemory && typeof hMemory.continuityCandidates === 'function') {
      if (isolated && !hOwnershipEnforced()) return fail('h-owner-isolation-unavailable');
      hRows = hMemory.continuityCandidates(hOwnerScope(ownerId, { workspaceId, contextAudience }));
      if (!hRows?.ok) return fail(hRows?.code ?? 'h-memory-unavailable');
    }
    return {
      ok: true, workspaceId, sessionId, contextAudience, personaView, hRows,
      personaOwnerId: personaOwner.ownerId ?? null, personaTarget: clone(personaOwner.target ?? null),
      personaRevision, personaHash,
      hDigest: hRows ? hRowsDigest(hRows) : null,
    };
  }
  function generatedContinuitySourceKey(item) {
    return `continuity-${continuitySha256(`${item.individualId}\u0000${item.group}\u0000${item.key}`).slice(0, 20)}`;
  }
  function evaluateSnapshotEntry(state, snapshot, entry) {
    const local = snapshot.imported !== true && Boolean(snapshot.originStoreId) && snapshot.originStoreId === state.storeId;
    if (!local) return { local: false, status: 'unverified-source' };
    const baseline = findBaseline(state, snapshot.baselineId);
    if (!baseline) return { local: true, status: 'source-baseline-missing' };
    if (baseline.status !== 'active') return { local: true, status: 'source-baseline-withdrawn' };
    const item = findItem(baseline, entry.sourceItemId);
    if (!item) {
      const deleted = state.tombstones.some((tomb) => tomb.kind === 'item' && tomb.id === entry.sourceItemId);
      return { local: true, status: deleted ? 'source-deleted' : 'source-missing' };
    }
    if (item.status !== 'active') return { local: true, status: 'source-withdrawn', baseline, item };
    if (item.version !== entry.sourceVersion) return { local: true, status: 'source-version-changed', baseline, item };
    if ((item.reviewStatus ?? 'ok') !== 'ok') return { local: true, status: 'source-pending-review', baseline, item };
    if (entry.originRedacted) return { local: true, status: 'source-deleted', baseline, item };
    return { local: true, status: 'valid', baseline, item };
  }
  function classifyTargetForItem(item, target) {
    if (item.group === 'experience') {
      if (!hMemory || typeof hMemory.continuityTombstone !== 'function') return { ok: false, outcome: 'blocked', reason: 'h-memory-unavailable' };
      const contentHash = continuitySha256(item.current.text);
      const tomb = hMemory.continuityTombstone(hOwnerScope(target.personaOwnerId, { workspaceId: target.workspaceId, contentHash }));
      if (!tomb?.ok) return { ok: false, outcome: 'blocked', reason: tomb?.code ?? 'h-memory-unavailable' };
      if (tomb.tombstoned) return { ok: true, outcome: 'conflict', reason: 'target-tombstoned' };
      if (item.source?.module === 'H' && item.source.id && typeof hMemory.continuityMemoryById === 'function') {
        const existingSource = hMemory.continuityMemoryById(hOwnerScope(target.personaOwnerId, { workspaceId: target.workspaceId, memoryId: item.source.id }));
        if (existingSource?.ok && existingSource.found) {
          const row = existingSource.memory;
          if (row.status === 'active' && row.archived_at == null && row.content === item.current.text) {
            return { ok: true, outcome: 'noop', reason: 'existing-source-memory' };
          }
          return { ok: true, outcome: 'conflict', reason: 'target-source-memory-changed' };
        }
      }
      if ((target.hRows?.items ?? []).some((row) => row.content === item.current.text)) {
        return { ok: true, outcome: 'noop', reason: 'same-content-already-present' };
      }
      const hKind = item.source?.module === 'H' && ['event', 'fact', 'preference', 'state', 'goal', 'rule', 'summary'].includes(item.source.ref?.kind)
        ? item.source.ref.kind : 'event';
      return {
        ok: true, outcome: 'write',
        effect: {
          type: 'h-memory', hKind, text: item.current.text,
          subjectKind: item.subject, subjectName: item.subjectName ?? null,
          subjective: item.growth?.evidenceClass === 'subjective' || item.subjective === true,
          locked: item.locked === true, importance: 'important',
        },
      };
    }
    if (!target.personaView || !Array.isArray(target.personaView.sources) || !Array.isArray(target.personaView.preferences)) {
      return { ok: false, outcome: 'blocked', reason: 'persona-view-unavailable' };
    }
    const targetScope = ['global', 'work'].includes(item.targetScope) ? item.targetScope : 'global';
    if (item.group === 'preference') {
      const existing = target.personaView.preferences.find((pref) => pref.text === item.current.text && pref.scope === targetScope);
      if (existing) return { ok: true, outcome: 'noop', reason: 'preference-already-present' };
      return {
        ok: true, outcome: 'write',
        effect: { type: 'i-preference', text: item.current.text, targetScope, beforePreferenceIds: target.personaView.preferences.map((pref) => pref.id) },
      };
    }
    const generatedKey = generatedContinuitySourceKey(item);
    const existingGenerated = target.personaView.sources.find((source) => source.key === generatedKey && source.scope === targetScope);
    if (existingGenerated) {
      if (existingGenerated.text === item.current.text) return { ok: true, outcome: 'noop', reason: 'continuity-source-already-present' };
      return { ok: true, outcome: 'conflict', reason: 'continuity-source-changed' };
    }
    if (item.key.length <= 80 && item.key !== generatedKey) {
      const existingOriginal = target.personaView.sources.find((source) => source.key === item.key && source.scope === targetScope);
      if (existingOriginal) {
        if (existingOriginal.text === item.current.text) return { ok: true, outcome: 'noop', reason: 'target-source-already-present' };
        return { ok: true, outcome: 'conflict', reason: existingOriginal.locked ? 'section-locked' : 'section-conflict' };
      }
    }
    return {
      ok: true, outcome: 'write',
      effect: {
        type: 'i-source', targetScope, generatedKey, originalKey: item.key,
        label: text(`连续性：${item.label}`, 80), priority: item.priority ?? 100, locked: item.locked === true,
        beforeGeneratedSourceId: existingGenerated?.id ?? null,
      },
    };
  }
  async function buildApplyPlanData(state, snapshot, input) {
    if (!verifyContinuitySnapshotIntegrity(snapshot)) return fail('snapshot-integrity-failed');
    if (snapshot.status !== 'confirmed') return fail('snapshot-not-confirmed');
    const workspaceId = text(input.workspaceId, 200) || snapshot.workspaceId || '';
    const contextAudience = text(input.contextAudience, 160);
    if (!workspaceId || !contextAudience) return fail('scope-required');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding({ ...input, workspaceId, contextAudience }, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const local = snapshot.imported !== true && Boolean(snapshot.originStoreId) && snapshot.originStoreId === state.storeId;
    const baseline = local ? findBaseline(state, snapshot.baselineId) : null;
    if (isolated) {
      if (!snapshot.personaOwnerId) return fail('snapshot-owner-required');
      if (snapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
      if (!fishSnapshot(snapshot, ownerId)) return fail('snapshot-owner-mismatch');
    }
    if (local) {
      if (!baseline || !fishBaseline(baseline, ownerId)) return fail('source-baseline-missing');
      if (baseline.status !== 'active') return fail('source-baseline-withdrawn');
      if (baseline.authorizations?.apply !== true) return fail('authorization-required', { missing: ['apply'] });
    } else if (input.authorizeApply !== true) {
      return fail('authorization-required', { missing: ['apply'] });
    }
    const skipSet = new Set(optionArray(input.skipItemIds) ?? []);
    const selectedIds = optionArray(input.selectedItemIds);
    const selectedSet = selectedIds === null ? null : new Set(selectedIds);
    const selectionExplicit = selectedSet !== null;
    const personaSelected = snapshot.items.some((entry) => entry.group !== 'experience' && (!selectedSet || selectedSet.has(entry.sourceItemId)));
    const personaOwner = isolated
      ? { ok: true, ownerId, target: clone(binding.target ?? null), resolverConfigured: true, bindingRevision: binding.bindingRevision }
      : await resolvePersonaScope(
        { workspaceId, sessionId: text(input.sessionId, 200), contextAudience },
        { required: personaSelected },
      );
    if (!personaOwner.ok) return personaOwner;
    const target = await targetState({ ...input, workspaceId, contextAudience, personaOwnerRequired: personaSelected }, snapshot, personaOwner);
    if (!target.ok) return target;
    const retentionMode = CONTINUITY_RETENTION_MODES.includes(input.retentionMode) ? input.retentionMode : 'balanced';
    const retentionPolicy = continuityRetentionPolicy(retentionMode);
    const acknowledged = new Set(optionArray(input.acknowledgeUnverifiedItemIds) ?? []);
    const effects = [];
    const outcomes = [];
    const conflicts = [];
    const blocked = [];
    const gaps = [];
    const planItems = snapshot.items.map((entry) => {
      const baselineItem = local ? baseline?.items?.find((candidate) => candidate.id === entry.sourceItemId) : null;
      return {
        itemId: entry.sourceItemId, sourceVersion: entry.sourceVersion, group: entry.group, subject: entry.subject,
        carryMode: entry.carryMode,
        label: entry.item?.label ?? baselineItem?.label ?? entry.sourceItemId,
        key: entry.item?.key ?? baselineItem?.key ?? null,
        locked: entry.item?.locked === true || baselineItem?.locked === true,
        originRedacted: entry.originRedacted === true || entry.item?.redacted === true,
        requiresAcknowledgement: entry.unverified === true,
      };
    });
    for (const entry of snapshot.items) {
      if (selectedSet && !selectedSet.has(entry.sourceItemId)) continue;
      const meta = { itemId: entry.sourceItemId, group: entry.group, subject: entry.subject, carryMode: entry.carryMode, sourceVersion: entry.sourceVersion };
      let item = null;
      if (local) {
        const verdict = evaluateSnapshotEntry(state, snapshot, entry);
        if (verdict.status !== 'valid') {
          blocked.push({ ...meta, reason: verdict.status, requiresNewSnapshot: true });
          gaps.push({ itemId: entry.sourceItemId, code: verdict.status, requiresNewSnapshot: true });
          continue;
        }
        item = clone(verdict.item);
      } else {
        if (entry.carryMode !== 'copy' || !entry.item) {
          blocked.push({ ...meta, reason: 'copy-not-available', requiresLocalSource: true });
          gaps.push({ itemId: entry.sourceItemId, code: 'reference-not-carried-outside-store' });
          continue;
        }
        if (entry.originRedacted || entry.item.redacted === true || typeof entry.item.current?.text !== 'string') {
          blocked.push({ ...meta, reason: 'redacted-or-unreadable-copy' });
          gaps.push({ itemId: entry.sourceItemId, code: 'redacted-or-unreadable-copy' });
          continue;
        }
        if (!acknowledged.has(entry.sourceItemId)) {
          blocked.push({ ...meta, reason: 'unverified-source-not-acknowledged', requiresAcknowledgement: true });
          gaps.push({ itemId: entry.sourceItemId, code: 'unverified-source-not-acknowledged', requiresAcknowledgement: true });
          continue;
        }
        item = clone(entry.item);
      }
      if (item.status !== 'active' || (item.reviewStatus ?? 'ok') !== 'ok') {
        blocked.push({ ...meta, reason: item.status !== 'active' ? 'item-withdrawn' : 'item-pending-review' });
        gaps.push({ itemId: entry.sourceItemId, code: item.status !== 'active' ? 'item-withdrawn' : 'item-pending-review' });
        continue;
      }
      if (!(item.allowedPurposes ?? []).includes('apply')) {
        blocked.push({ ...meta, reason: 'purpose-not-allowed' });
        gaps.push({ itemId: entry.sourceItemId, code: 'purpose-not-allowed' });
        continue;
      }
      const aud = normalizeAudience(item.audience);
      if (!aud.ok || !aud.audiences.includes(contextAudience)) {
        blocked.push({ ...meta, reason: 'audience-not-allowed', requiresReauthorization: true });
        gaps.push({ itemId: entry.sourceItemId, code: 'audience-not-allowed', requiresReauthorization: true });
        continue;
      }
      if (!selectionExplicit && !continuityRetentionAllowsItem(retentionMode, item)) {
        outcomes.push({ ...meta, label: item.label, outcome: 'skipped', reason: 'retention-mode-relaxed' });
        continue;
      }
      if (skipSet.has(entry.sourceItemId)) {
        outcomes.push({ ...meta, label: item.label, outcome: 'skipped', reason: 'user-skipped' });
        continue;
      }
      const classified = classifyTargetForItem(item, target);
      if (!classified.ok || classified.outcome === 'blocked') {
        blocked.push({ ...meta, label: item.label, reason: classified.reason ?? 'target-inspection-failed' });
        gaps.push({ itemId: entry.sourceItemId, code: classified.reason ?? 'target-inspection-failed' });
        continue;
      }
      if (classified.outcome === 'noop') {
        outcomes.push({ ...meta, label: item.label, outcome: 'noop', reason: classified.reason });
        continue;
      }
      if (classified.outcome === 'conflict') {
        conflicts.push({ ...meta, label: item.label, reason: classified.reason });
        outcomes.push({ ...meta, label: item.label, outcome: 'conflict', reason: classified.reason });
        continue;
      }
      const effect = {
        itemId: entry.sourceItemId, itemVersion: item.version, group: item.group, label: item.label,
        text: item.current.text, sampleKind: item.sampleKind, subject: item.subject, subjectKind: item.subject,
        subjectName: item.subjectName ?? null, evidenceClass: item.growth?.evidenceClass ?? null,
        ...classified.effect, status: 'pending', attempts: 0,
      };
      effects.push(effect);
      outcomes.push({ ...meta, label: item.label, outcome: 'write', type: effect.type });
    }
    const blockingConflictItemIds = conflicts.map((entry) => entry.itemId);
    const planData = {
      snapshotId: snapshot.snapshotId, local, baselineId: snapshot.baselineId,
      workspaceId, sessionId: target.sessionId, contextAudience, retentionMode,
      retentionPolicy, selectionExplicit, items: planItems,
      effects, outcomes, conflicts, blocked, gaps, blockingConflictItemIds,
      readyToApply: conflicts.length === 0 && effects.length > 0,
      noChanges: effects.length === 0,
      targetCheck: { personaRevision: target.personaRevision, personaHash: target.personaHash, hDigest: target.hDigest },
      personaOwnerId: target.personaOwnerId ?? null, personaTarget: clone(target.personaTarget ?? null),
      personaOwnerRequired: isolated ? true : personaSelected,
      ...(isolated ? { ownerCheck: ownerCheckFrom({ ...input, workspaceId, contextAudience }, binding), ownerBindingRevision: binding.bindingRevision } : {}),
      authorizeApply: input.authorizeApply === true,
    };
    return { ok: true, planData, target };
  }
  function publicApplyPreview(planData, snapshot) {
    return {
      mode: 'apply', target: { workspaceId: planData.workspaceId, sessionId: planData.sessionId, contextAudience: planData.contextAudience },
      retentionMode: planData.retentionMode, retentionPolicy: planData.retentionPolicy ?? continuityRetentionPolicy(planData.retentionMode),
      selectionExplicit: planData.selectionExplicit === true,
      snapshot: snapshotSummary(snapshot), local: planData.local,
      items: clone(planData.items ?? []),
      outcomes: planData.outcomes, effects: planData.effects.map((effect) => ({
        itemId: effect.itemId, label: effect.label, group: effect.group, type: effect.type,
        subject: effect.subject, evidenceClass: effect.evidenceClass,
      })),
      conflicts: planData.conflicts, blocked: planData.blocked, gaps: planData.gaps,
      blockingConflictItemIds: planData.blockingConflictItemIds, readyToApply: planData.readyToApply,
      noChanges: planData.noChanges,
      targetCheck: { personaRevision: planData.targetCheck.personaRevision, hDigestPrefix: (planData.targetCheck.hDigest ?? '').slice(0, 12) || null },
      personaOwnerId: planData.personaOwnerId ?? null,
      ...(planData.ownerBindingRevision !== undefined ? { ownerBindingRevision: planData.ownerBindingRevision } : {}),
    };
  }
  async function previewApply(input = {}) {
    prunePlans();
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const snapshot = state.snapshots.find((entry) => entry.snapshotId === input.snapshotId);
    if (!snapshot) return fail('snapshot-not-found');
    if (input.workspaceId && snapshot.workspaceId && input.workspaceId !== snapshot.workspaceId && snapshot.imported !== true) {
      // Cross-workspace migration is allowed, but the caller must supply the target scope explicitly.
    }
    const built = await buildApplyPlanData(state, snapshot, input);
    if (!built.ok) return built;
    const plan = stagePlan('apply', built.planData, state.revision);
    return publicPlan(plan, {
      ...publicApplyPreview(built.planData, snapshot),
      snapshotId: snapshot.snapshotId,
      modelSwitch: modelSwitchInfo(input.targetAdapterId),
    });
  }
  async function performSingleEffect(effect, adaptation, state, mode) {
    if (isolated) {
      const verified = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
      if (!verified.ok) return verified;
    }
    const targetScope = {
      workspaceId: adaptation.workspaceId, sessionId: adaptation.sessionId, contextAudience: adaptation.contextAudience,
      ...(isolated && adaptation.personaOwnerId ? {
        ownerId: adaptation.personaOwnerId,
        ...(adaptation.ownerBindingRevision !== undefined && adaptation.ownerBindingRevision !== null
          ? { bindingRevision: adaptation.ownerBindingRevision } : {}),
      } : {}),
    };
    if (effect.type === 'i-source') {
      if (!persona || typeof persona.previewAction !== 'function') return fail('persona-unavailable');
      const personaOwner = await adaptationPersonaOwner(adaptation, { required: true });
      if (!personaOwner.ok) return personaOwner;
      const ownerId = personaOwner.ownerId ?? null;
      const ownerTarget = personaOwner.target ?? null;
      const pv = await persona.view(ownerId);
      if (!pv?.ok) return fail(pv?.code ?? 'persona-unavailable');
      const generated = pv.sources.find((source) => source.key === effect.generatedKey && source.scope === effect.targetScope);
      if (generated) {
        if (generated.text !== effect.text || generated.priority !== effect.priority || generated.label !== effect.label || (generated.locked === true) !== (effect.locked === true)) {
          return fail('generated-source-changed');
        }
        if (mode === 'resume' && !(adaptation.initialPersonaSourceIds ?? []).includes(generated.id)) {
          if (Number.isInteger(adaptation.iRevisionAfter) && pv.revision !== adaptation.iRevisionAfter + 1) return fail('target-changed-during-resume');
          return { ok: true, status: 'applied', outcome: 'recovered-after-interruption', createdSourceId: generated.id, appliedLabel: generated.label, appliedLocked: generated.locked === true, appliedPriority: generated.priority, afterIRevision: pv.revision };
        }
        return { ok: true, status: 'reused-existing', outcome: 'already-present', createdSourceId: null, afterIRevision: pv.revision };
      }
      if (effect.originalKey.length <= 80 && effect.originalKey !== effect.generatedKey) {
        const original = pv.sources.find((source) => source.key === effect.originalKey && source.scope === effect.targetScope);
        if (original) {
          if (original.text === effect.text) return { ok: true, status: 'reused-existing', outcome: 'already-present', createdSourceId: null, afterIRevision: pv.revision };
          return fail('target-conflict');
        }
      }
      if (mode === 'resume' && Number.isInteger(adaptation.iRevisionAfter) && pv.revision !== adaptation.iRevisionAfter) return fail('target-changed-during-resume');
      const preview = await persona.previewAction('source-add', {
        label: effect.label, key: effect.generatedKey, text: effect.text, scope: effect.targetScope,
        priority: effect.priority, locked: effect.locked === true,
      }, { entry: 'dashboard', actor: 'user', ownerId, target: ownerTarget });
      if (!preview?.ok) return fail(preview?.code ?? 'persona-preview-failed');
      if (isolated) {
        const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
        if (!again.ok) return again;
      }
      const applied = await persona.applyPlanFromDashboard(preview.planId, {
        confirmationToken: preview.confirmationToken, ownerId, target: ownerTarget,
      });
      if (!applied?.ok) return fail(applied?.code ?? 'persona-apply-failed');
      const view = applied.view ?? await persona.view(ownerId);
      const created = view.sources?.find((source) => source.key === effect.generatedKey && source.scope === effect.targetScope);
      if (!created) return fail('persona-verify-failed');
      return { ok: true, status: 'applied', outcome: 'written', createdSourceId: created.id, appliedLabel: created.label, appliedLocked: created.locked === true, appliedPriority: created.priority, afterIRevision: view.revision };
    }
    if (effect.type === 'i-preference') {
      if (!persona || typeof persona.previewAction !== 'function') return fail('persona-unavailable');
      const personaOwner = await adaptationPersonaOwner(adaptation, { required: true });
      if (!personaOwner.ok) return personaOwner;
      const ownerId = personaOwner.ownerId ?? null;
      const ownerTarget = personaOwner.target ?? null;
      const pv = await persona.view(ownerId);
      if (!pv?.ok) return fail(pv?.code ?? 'persona-unavailable');
      const matches = pv.preferences.filter((pref) => pref.text === effect.text && pref.scope === effect.targetScope);
      if (matches.length > 0) {
        const recovered = mode === 'resume' && matches.some((pref) => !(adaptation.initialPersonaPreferenceIds ?? []).includes(pref.id));
        if (recovered && Number.isInteger(adaptation.iRevisionAfter) && pv.revision !== adaptation.iRevisionAfter + 1) return fail('target-changed-during-resume');
        return { ok: true, status: recovered ? 'applied' : 'reused-existing', outcome: recovered ? 'recovered-after-interruption' : 'already-present', createdPreferenceId: recovered ? matches.find((pref) => !(adaptation.initialPersonaPreferenceIds ?? []).includes(pref.id)).id : null, afterIRevision: pv.revision };
      }
      if (mode === 'resume' && Number.isInteger(adaptation.iRevisionAfter) && pv.revision !== adaptation.iRevisionAfter) return fail('target-changed-during-resume');
      const preview = await persona.previewAction('preference-add', { text: effect.text, scope: effect.targetScope }, {
        entry: 'dashboard', actor: 'user', ownerId, target: ownerTarget,
      });
      if (!preview?.ok) return fail(preview?.code ?? 'persona-preview-failed');
      if (isolated) {
        const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
        if (!again.ok) return again;
      }
      const applied = await persona.applyPlanFromDashboard(preview.planId, {
        confirmationToken: preview.confirmationToken, ownerId, target: ownerTarget,
      });
      if (!applied?.ok) return fail(applied?.code ?? 'persona-apply-failed');
      const view = applied.view ?? await persona.view(ownerId);
      const created = view.preferences?.find((pref) => pref.text === effect.text && pref.scope === effect.targetScope && !(effect.beforePreferenceIds ?? []).includes(pref.id));
      if (!created) return fail('persona-verify-failed');
      return { ok: true, status: 'applied', outcome: 'written', createdPreferenceId: created.id, afterIRevision: view.revision };
    }
    if (effect.type === 'h-memory') {
      if (!hMemory || typeof hMemory.addCandidate !== 'function') return fail('h-memory-unavailable');
      if (isolated && !hOwnershipEnforced()) return fail('h-owner-isolation-unavailable');
      const idempotencyKey = `continuity:${adaptation.id}:${effect.itemId}`;
      const lookup = hMemory.continuityLookup(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, idempotencyKey }));
      if (!lookup?.ok) return fail(lookup?.code ?? 'h-memory-lookup-failed');
      if (lookup.found) {
        const existing = lookup.memory;
        if (isolated) {
          const owned = hOwnedBy(adaptation, existing.id);
          if (!owned.ok) return owned;
        }
        if (existing.content !== effect.text) return fail('generated-memory-changed');
        if (existing.status === 'candidate') {
          const confirmed = hMemory.confirm(targetScope, existing.id);
          if (!confirmed?.ok) return fail(confirmed?.code ?? 'h-memory-confirm-failed');
        } else if (existing.status !== 'active') {
          return fail('generated-memory-unavailable');
        }
        if (effect.locked === true) {
          const locked = hMemory.setLocked(targetScope, existing.id, true);
          if (!locked?.ok) return fail(locked?.code ?? 'h-memory-lock-failed');
        }
        if (effect.subjective === true) {
          const marked = hMemory.setMark(targetScope, existing.id, 'do_not_infer');
          if (!marked?.ok) return fail(marked?.code ?? 'h-memory-mark-failed');
        }
        const afterRows = hMemory.continuityCandidates(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, contextAudience: adaptation.contextAudience }));
        if (!afterRows?.ok) return fail(afterRows?.code ?? 'h-memory-read-failed');
        const stateRow = hMemory.continuityMemoryById(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, memoryId: existing.id }));
        if (!stateRow?.ok || !stateRow.found) return fail('h-memory-verify-failed');
        return {
          ok: true, status: 'applied', outcome: mode === 'resume' ? 'recovered-after-interruption' : 'written',
          createdMemoryId: existing.id, targetUpdatedAt: stateRow.memory.updated_at,
          appliedVersionCount: stateRow.memory.versionCount, afterHDigest: hRowsDigest(afterRows),
        };
      }
      const currentRows = hMemory.continuityCandidates(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, contextAudience: adaptation.contextAudience }));
      if (!currentRows?.ok) return fail(currentRows?.code ?? 'h-memory-read-failed');
      if (adaptation.hDigestAfter !== undefined && adaptation.hDigestAfter !== null && hRowsDigest(currentRows) !== adaptation.hDigestAfter) {
        return fail('target-changed-during-resume');
      }
      const tombstone = hMemory.continuityTombstone(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, contentHash: continuitySha256(effect.text) }));
      if (!tombstone?.ok) return fail(tombstone?.code ?? 'h-memory-tombstone-check-failed');
      if (tombstone.tombstoned) return fail('target-tombstoned');
      const added = hMemory.addCandidate(targetScope, {
        kind: effect.hKind ?? 'event', content: effect.text, subject: effect.subjectName ?? null,
        subjectKind: effect.subjectKind ?? 'user',
        originKind: 'imported', audience: [adaptation.contextAudience],
        epistemic: effect.subjective === true ? 'observed' : (effect.subjectKind === 'user' ? 'user_stated' : 'observed'),
        confidence: 'confirmed', importance: effect.importance ?? 'important',
        idempotencyKey, sourceRef: `continuity:${adaptation.snapshotId}:${effect.itemId}`,
        ...(isolated && adaptation.personaOwnerId ? { ownerId: adaptation.personaOwnerId } : {}),
        ...(isolated ? { ownerBoundWrite: true } : {}),
      });
      if (!added?.ok) return fail(added?.code ?? 'h-memory-add-failed');
      if (isolated) {
        const owned = hOwnedBy(adaptation, added.memoryId);
        if (!owned.ok) {
          // H did not attribute the candidate to this fish. Never leave an
          // unowned confirmation behind; remove the candidate and fail closed.
          let cleaned = false;
          try {
            const removed = hMemory.deleteMemory(targetScope, added.memoryId, {
              confirm: true, purgeSourceCopies: true, reason: 'continuity-ownership-assignment-failed',
            });
            cleaned = removed?.ok === true;
          } catch { cleaned = false; }
          return fail('h-memory-owner-assignment-failed', {
            memoryId: added.memoryId, ownerAssignment: owned.code ?? 'owner-mismatch', cleanupConfirmed: cleaned,
          });
        }
      }
      let confirmResult = { ok: true };
      if (added.status === 'candidate') confirmResult = hMemory.confirm(targetScope, added.memoryId);
      if (!confirmResult?.ok) return fail(confirmResult?.code ?? 'h-memory-confirm-failed');
      if (effect.locked === true) {
        const locked = hMemory.setLocked(targetScope, added.memoryId, true);
        if (!locked?.ok) return fail(locked?.code ?? 'h-memory-lock-failed');
      }
      if (effect.subjective === true) {
        const marked = hMemory.setMark(targetScope, added.memoryId, 'do_not_infer');
        if (!marked?.ok) return fail(marked?.code ?? 'h-memory-mark-failed');
      }
      const afterRows = hMemory.continuityCandidates(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, contextAudience: adaptation.contextAudience }));
      if (!afterRows?.ok) return fail(afterRows?.code ?? 'h-memory-read-failed');
      const stateRow = hMemory.continuityMemoryById(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, memoryId: added.memoryId }));
      if (!stateRow?.ok || !stateRow.found) return fail('h-memory-verify-failed');
      if (stateRow.memory.content !== effect.text) return fail('h-memory-verify-failed');
      return {
        ok: true, status: 'applied', outcome: 'written', createdMemoryId: added.memoryId,
        targetUpdatedAt: stateRow.memory.updated_at, appliedVersionCount: stateRow.memory.versionCount,
        afterHDigest: hRowsDigest(afterRows),
      };
    }
    return fail('unknown-effect-type');
  }
  function adaptationSummary(adaptation) {
    return {
      adaptationId: adaptation.id, id: adaptation.id, baselineId: adaptation.baselineId, snapshotId: adaptation.snapshotId,
    individualId: adaptation.individualId, workspaceId: adaptation.workspaceId, sessionId: adaptation.sessionId,
    contextAudience: adaptation.contextAudience, retentionMode: adaptation.retentionMode, status: adaptation.status,
    personaOwnerId: adaptation.personaOwnerId ?? null,
    ownerBindingRevision: adaptation.ownerBindingRevision ?? null,
    personaTarget: clone(adaptation.personaTarget ?? null),
    retentionPolicy: adaptation.retentionPolicy ? clone(adaptation.retentionPolicy) : null,
    selectionExplicit: adaptation.selectionExplicit === true,
    createdAt: adaptation.createdAt, updatedAt: adaptation.updatedAt, completedAt: adaptation.completedAt ?? null,
      effects: clone(adaptation.effects ?? []), outcomes: clone(adaptation.outcomes ?? []),
      conflicts: clone(adaptation.conflicts ?? []), blocked: clone(adaptation.blocked ?? []), gaps: clone(adaptation.gaps ?? []),
      rollbackEvents: clone(adaptation.rollbackEvents ?? []), rolledBackAt: adaptation.rolledBackAt ?? null,
      modelSwitch: clone(adaptation.modelSwitch), subjectiveFeedback: clone(adaptation.subjectiveFeedback ?? []),
      archiveApplied: adaptation.status === 'applied', actualModelSwitched: false,
    };
  }
  async function runEffects(state, adaptation, { resume = false } = {}) {
    for (let index = 0; index < adaptation.effects.length; index += 1) {
      const effect = adaptation.effects[index];
      if (['applied', 'reused-existing', 'skipped'].includes(effect.status)) continue;
      try {
        if (typeof faults?.throwBeforeEffect === 'function') await faults.throwBeforeEffect(index, effect, adaptation);
      } catch {
        adaptation.status = 'interrupted'; adaptation.updatedAt = iso(now());
        state.revision += 1; state.updatedAt = adaptation.updatedAt;
        try { await writeState(state); } catch {}
        return { ok: false, code: 'apply-interrupted', adaptationId: adaptation.id, interruption: 'before-effect', effectIndex: index, pendingEffectIds: adaptation.effects.filter((item) => !['applied', 'reused-existing', 'skipped'].includes(item.status)).map((item) => item.itemId) };
      }
      let result;
      try {
        result = await performSingleEffect(effect, adaptation, state, resume ? 'resume' : 'initial');
      } catch {
        result = fail('internal-error');
      }
      if (!result?.ok) {
        effect.status = 'failed'; effect.errorCode = result?.code ?? 'internal-error'; effect.attempts = (effect.attempts ?? 0) + 1; effect.updatedAt = iso(now());
        adaptation.status = 'interrupted'; adaptation.updatedAt = effect.updatedAt;
        state.revision += 1; state.updatedAt = effect.updatedAt;
        try { await writeState(state); } catch {}
        return {
          ok: false, code: 'apply-interrupted', adaptationId: adaptation.id, error: effect.errorCode,
          failedEffectIndex: index, pendingEffectIds: adaptation.effects.filter((item) => !['applied', 'reused-existing', 'skipped'].includes(item.status)).map((item) => item.itemId),
        };
      }
      try {
        if (typeof faults?.throwAfterExternalWrite === 'function') await faults.throwAfterExternalWrite(index, effect, result, adaptation);
      } catch {
        adaptation.status = 'interrupted'; adaptation.updatedAt = iso(now());
        state.revision += 1; state.updatedAt = adaptation.updatedAt;
        try { await writeState(state); } catch {}
        return {
          ok: false, code: 'apply-interrupted', adaptationId: adaptation.id, interruption: 'after-external-write', effectIndex: index,
          pendingEffectIds: adaptation.effects.filter((item) => !['applied', 'reused-existing', 'skipped'].includes(item.status)).map((item) => item.itemId),
        };
      }
      effect.attempts = (effect.attempts ?? 0) + 1;
      effect.status = result.status ?? 'applied';
      effect.outcome = result.outcome ?? 'written';
      effect.updatedAt = iso(now());
      if (result.createdSourceId !== undefined) effect.createdSourceId = result.createdSourceId;
      if (result.createdPreferenceId !== undefined) effect.createdPreferenceId = result.createdPreferenceId;
      if (result.createdMemoryId !== undefined) effect.createdMemoryId = result.createdMemoryId;
      if (result.appliedLabel !== undefined) effect.appliedLabel = result.appliedLabel;
      if (result.appliedLocked !== undefined) effect.appliedLocked = result.appliedLocked;
      if (result.appliedPriority !== undefined) effect.appliedPriority = result.appliedPriority;
      if (result.targetUpdatedAt !== undefined) effect.targetUpdatedAt = result.targetUpdatedAt;
      if (result.appliedVersionCount !== undefined) effect.appliedVersionCount = result.appliedVersionCount;
      if (result.afterIRevision !== undefined) adaptation.iRevisionAfter = result.afterIRevision;
      if (result.afterHDigest !== undefined) adaptation.hDigestAfter = result.afterHDigest;
      state.revision += 1; state.updatedAt = effect.updatedAt;
      await writeState(state);
    }
    adaptation.status = 'applied'; adaptation.updatedAt = iso(now()); adaptation.completedAt = adaptation.updatedAt;
    state.revision += 1; state.updatedAt = adaptation.updatedAt;
    await writeState(state);
    return { ok: true, adaptation };
  }
  async function applyAdaptation(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'apply') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      const pd = plan.data;
      if (pd.conflicts.length > 0 || !pd.readyToApply) {
        if (pd.conflicts.length > 0) return fail('apply-not-ready', { conflicts: pd.conflicts, blockingConflictItemIds: pd.blockingConflictItemIds });
        if (pd.noChanges) return fail('no-changes', { outcomes: pd.outcomes, blocked: pd.blocked });
        return fail('apply-not-ready', { conflicts: pd.conflicts, blocked: pd.blocked });
      }
      const snapshot = state.snapshots.find((entry) => entry.snapshotId === pd.snapshotId);
      if (!snapshot) return fail('snapshot-not-found');
      if (!verifyContinuitySnapshotIntegrity(snapshot)) return fail('snapshot-integrity-failed');
      if (snapshot.status !== 'confirmed') return fail('snapshot-not-confirmed');
      if (isolated) {
        if (!snapshot.personaOwnerId) return fail('snapshot-owner-required');
        if (snapshot.personaOwnerId !== ownerId) return fail('snapshot-owner-mismatch');
        if (!fishSnapshot(snapshot, ownerId)) return fail('snapshot-owner-mismatch');
        if (pd.personaOwnerId !== ownerId) return fail('persona-owner-changed');
      }
      if (pd.local) {
        const baseline = findBaseline(state, snapshot.baselineId);
        if (!baseline || !fishBaseline(baseline, ownerId) || baseline.status !== 'active') return fail('source-baseline-not-active');
        if (baseline.authorizations?.apply !== true) return fail('authorization-required', { missing: ['apply'] });
        for (const effect of pd.effects) {
          const verdict = evaluateSnapshotEntry(state, snapshot, snapshot.items.find((entry) => entry.sourceItemId === effect.itemId));
          if (verdict.status !== 'valid') return fail('source-revalidation-failed', { itemId: effect.itemId, reason: verdict.status });
        }
      } else if (pd.authorizeApply !== true) {
        return fail('authorization-required', { missing: ['apply'] });
      }
      const personaOwner = isolated
        ? { ok: true, ownerId, target: clone(owner.target ?? null), resolverConfigured: true, bindingRevision: owner.bindingRevision }
        : await resolvePersonaScope(
          { workspaceId: pd.workspaceId, sessionId: pd.sessionId, contextAudience: pd.contextAudience },
          { required: pd.personaOwnerRequired === true },
        );
      if (!personaOwner.ok) return personaOwner;
      if (!isolated && personaOwner.resolverConfigured && pd.personaOwnerRequired === true) {
        if ((pd.personaOwnerId ?? null) !== personaOwner.ownerId) return fail('persona-owner-changed');
        if (!samePersonaTarget(pd.personaTarget ?? null, personaOwner.target ?? null)) return fail('persona-owner-target-changed');
      }
      const target = await targetState(pd, snapshot, personaOwner);
      if (!target.ok) return target;
      if (target.personaRevision !== pd.targetCheck.personaRevision || target.personaHash !== pd.targetCheck.personaHash
        || (pd.targetCheck.hDigest !== null && target.hDigest !== pd.targetCheck.hDigest)) {
        return fail('stale-target', { reason: 'target changed after preview; preview again' });
      }
      const next = clone(state);
      ensureStoreId(next);
      const at = iso(now());
      const adaptation = {
        id: makeId('adap'), baselineId: snapshot.baselineId, snapshotId: snapshot.snapshotId,
        individualId: snapshot.individualId, workspaceId: pd.workspaceId, sessionId: pd.sessionId,
        contextAudience: pd.contextAudience, retentionMode: pd.retentionMode, status: 'applying',
        personaOwnerId: target.personaOwnerId ?? null, personaTarget: clone(target.personaTarget ?? null),
        ...(isolated ? { ownerBindingRevision: owner.bindingRevision } : {}),
        ...(isolated ? viewTargetRecord(pd.ownerCheck) : {}),
        retentionPolicy: clone(pd.retentionPolicy ?? continuityRetentionPolicy(pd.retentionMode)),
    selectionExplicit: pd.selectionExplicit === true,
    createdAt: at, updatedAt: at, completedAt: null,
        effects: clone(pd.effects).map((effect) => ({ ...effect, status: 'pending', attempts: 0 })),
        outcomes: clone(pd.outcomes), conflicts: [], blocked: clone(pd.blocked), gaps: clone(pd.gaps),
        initialPersonaRevision: target.personaRevision, initialPersonaHash: target.personaHash,
        initialPersonaSourceIds: (target.personaView?.sources ?? []).map((source) => source.id),
        initialPersonaPreferenceIds: (target.personaView?.preferences ?? []).map((pref) => pref.id),
        iRevisionAfter: target.personaRevision, hDigestAfter: target.hDigest,
        initialHMemoryIds: [], modelSwitch: modelSwitchInfo(input.targetAdapterId),
        rollbackEvents: [], subjectiveFeedback: [],
      };
      next.adaptations.push(adaptation);
      audit(next, 'adaptation.started', { adaptationId: adaptation.id, snapshotId: snapshot.snapshotId, effectCount: adaptation.effects.length, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(pd.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      await writeState(next);
      const result = await runEffects(next, adaptation, { resume: false });
      const statusResult = {
        ...result, adaptationId: adaptation.id, status: adaptation.status, modelSwitch: adaptation.modelSwitch,
        archiveApplied: adaptation.status === 'applied', actualModelSwitched: false,
        effects: clone(adaptation.effects), outcomes: clone(adaptation.outcomes), blocked: clone(adaptation.blocked),
        gaps: clone(adaptation.gaps), conflicts: clone(adaptation.conflicts),
        appliedCount: adaptation.effects.filter((effect) => effect.status === 'applied').length,
        skippedCount: adaptation.outcomes.filter((entry) => entry.outcome === 'skipped').length,
        blockedCount: adaptation.blocked.length,
      };
      return consume(plan, statusResult);
    });
  }
  function pendingEffectsStillValid(state, adaptation) {
    const snapshot = state.snapshots.find((entry) => entry.snapshotId === adaptation.snapshotId);
    if (!snapshot || snapshot.status !== 'confirmed' || !verifyContinuitySnapshotIntegrity(snapshot)) return { ok: false, reason: 'snapshot-unavailable-or-invalid' };
    if (isolated && (!snapshot.personaOwnerId || snapshot.personaOwnerId !== adaptation.personaOwnerId)) {
      return { ok: false, reason: 'snapshot-owner-mismatch' };
    }
    const pending = adaptation.effects.filter((effect) => !['applied', 'reused-existing', 'skipped'].includes(effect.status));
    if (pending.length === 0) return { ok: true };
    const local = snapshot.imported !== true && snapshot.originStoreId === state.storeId;
    for (const effect of pending) {
      const entry = snapshot.items.find((item) => item.sourceItemId === effect.itemId);
      if (!entry) return { ok: false, reason: 'effect-not-in-snapshot', itemId: effect.itemId };
      if (local) {
        const verdict = evaluateSnapshotEntry(state, snapshot, entry);
        if (verdict.status !== 'valid') return { ok: false, reason: verdict.status, itemId: effect.itemId };
      } else if (!entry.item || entry.carryMode !== 'copy' || entry.originRedacted) {
        return { ok: false, reason: 'copy-unavailable', itemId: effect.itemId };
      }
    }
    return { ok: true };
  }
  async function resumeAdaptation(input = {}) {
    const adaptationId = text(input.adaptationId, 120);
    if (!adaptationId) return fail('adaptation-id-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const existing = state.adaptations.find((entry) => entry.id === adaptationId);
      if (!existing) return fail('adaptation-not-found');
      if (input.workspaceId && existing.workspaceId !== input.workspaceId) return fail('adaptation-workspace-mismatch');
      if (existing.status === 'applied') return { ok: true, alreadyCompleted: true, adaptation: adaptationSummary(existing), modelSwitch: clone(existing.modelSwitch) };
      if (!['applying', 'interrupted'].includes(existing.status)) return fail('adaptation-not-resumable', { status: existing.status });
      if (isolated) {
        const verified = await adaptationPersonaOwner(existing, { required: true, generation: true });
        if (!verified.ok) return verified;
      }
      if ((existing.effects ?? []).some((effect) => effect.type === 'i-source' || effect.type === 'i-preference')) {
        const personaOwner = await adaptationPersonaOwner(existing, { required: true });
        if (!personaOwner.ok) return personaOwner;
      }
      const stillValid = pendingEffectsStillValid(state, existing);
      if (!stillValid.ok) return fail('resume-source-invalid', stillValid);
      const next = clone(state);
      const adaptation = next.adaptations.find((entry) => entry.id === adaptationId);
      adaptation.status = 'applying'; adaptation.updatedAt = iso(now());
      next.revision += 1; next.updatedAt = adaptation.updatedAt;
      await writeState(next);
      const result = await runEffects(next, adaptation, { resume: true });
      const response = {
        ...result, adaptationId, modelSwitch: clone(adaptation.modelSwitch),
        status: adaptation.status,
        archiveApplied: adaptation.status === 'applied', actualModelSwitched: false,
        effects: clone(adaptation.effects), outcomes: clone(adaptation.outcomes),
        blocked: clone(adaptation.blocked), gaps: clone(adaptation.gaps),
        appliedCount: adaptation.effects.filter((effect) => effect.status === 'applied').length,
      };
      if (result.ok) {
        for (const entry of usedPlans.values()) {
          if (entry.result?.adaptationId === adaptationId) entry.result = clone(response);
        }
      }
      return response;
    });
  }
  async function computeRollbackActions(state, adaptation, itemIds = null) {
    if (!persona || typeof persona.view !== 'function') return fail('persona-unavailable');
    if (isolated && (adaptation.effects ?? []).some((effect) => effect.createdMemoryId) && !hOwnershipEnforced()) {
      return fail('h-owner-isolation-unavailable');
    }
    const hasPersonaEffects = (adaptation.effects ?? []).some((effect) => effect.createdSourceId || effect.createdPreferenceId);
    const personaOwner = await adaptationPersonaOwner(adaptation, {
      required: isolated ? true : hasPersonaEffects, generation: isolated,
    });
    if (!personaOwner.ok) return personaOwner;
    let pv = { ok: true, sources: [], preferences: [] };
    if (personaOwner.ownerId || !personaOwner.resolverConfigured) {
      pv = await persona.view(personaOwner.ownerId);
      if (!pv?.ok) return fail(pv?.code ?? 'persona-unavailable');
    }
    const selected = optionArray(itemIds) === null ? null : new Set(optionArray(itemIds));
    const actions = [];
    const preserved = [];
    for (const effect of adaptation.effects) {
      if (selected && !selected.has(effect.itemId)) continue;
      if (effect.status !== 'applied') continue;
      if (effect.rollback?.status === 'rolled-back' || effect.rollback?.status === 'already-absent') continue;
      const base = { effectIndex: adaptation.effects.indexOf(effect), itemId: effect.itemId, label: effect.appliedLabel ?? effect.label, group: effect.group };
      if (effect.createdSourceId) {
        const source = pv.sources.find((entry) => entry.id === effect.createdSourceId);
        if (!source) { actions.push({ ...base, action: 'already-absent', type: 'noop', reason: 'source-already-removed' }); continue; }
        const same = source.key === effect.generatedKey && source.scope === effect.targetScope && source.text === effect.text
          && source.priority === effect.appliedPriority && (source.locked === true) === (effect.appliedLocked === true) && source.label === effect.appliedLabel;
        if (!same) { preserved.push({ ...base, reason: 'source-changed-since-apply' }); continue; }
        actions.push({ ...base, action: 'rollback', type: 'i-remove-source', sourceId: source.id, wasLocked: source.locked === true });
      } else if (effect.createdPreferenceId) {
        const pref = pv.preferences.find((entry) => entry.id === effect.createdPreferenceId);
        if (!pref) { actions.push({ ...base, action: 'already-absent', type: 'noop', reason: 'preference-already-removed' }); continue; }
        if (pref.text !== effect.text || pref.scope !== effect.targetScope) { preserved.push({ ...base, reason: 'preference-changed-since-apply' }); continue; }
        actions.push({ ...base, action: 'rollback', type: 'i-remove-preference', preferenceId: pref.id });
      } else if (effect.createdMemoryId) {
        if (!hMemory || typeof hMemory.continuityMemoryById !== 'function') { preserved.push({ ...base, reason: 'h-memory-unavailable' }); continue; }
        const lookup = hMemory.continuityMemoryById(hOwnerScope(adaptation.personaOwnerId, { workspaceId: adaptation.workspaceId, memoryId: effect.createdMemoryId }));
        if (!lookup?.ok) { preserved.push({ ...base, reason: lookup?.code ?? 'h-memory-lookup-failed' }); continue; }
        if (!lookup.found) { actions.push({ ...base, action: 'already-absent', type: 'noop', reason: 'memory-already-removed' }); continue; }
        if (isolated) {
          const owned = hOwnedBy(adaptation, effect.createdMemoryId);
          if (!owned.ok) { preserved.push({ ...base, reason: owned.code ?? 'h-memory-owner-mismatch' }); continue; }
        }
        const row = lookup.memory;
        const changed = row.content !== effect.text || row.updated_at !== effect.targetUpdatedAt || row.archived_at != null
          || row.status !== 'active' || (row.locked === 1) !== (effect.locked === true)
          || (Number.isInteger(effect.appliedVersionCount) && row.versionCount !== effect.appliedVersionCount);
        if (changed) { preserved.push({ ...base, reason: 'memory-changed-since-apply' }); continue; }
        actions.push({ ...base, action: 'rollback', type: 'h-delete-memory', memoryId: effect.createdMemoryId });
      }
    }
    return {
      ok: true, actions, preserved, personaView: pv,
      personaOwnerId: personaOwner.ownerId ?? null, personaTarget: clone(personaOwner.target ?? null),
    };
  }
  function rollbackSignature(actions) {
    return continuitySha256(continuityCanonicalJson(actions.map((action) => ({ effectIndex: action.effectIndex, type: action.type, action: action.action, sourceId: action.sourceId ?? null, preferenceId: action.preferenceId ?? null, memoryId: action.memoryId ?? null }))));
  }
  async function previewRollback(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const adaptation = state.adaptations.find((entry) => entry.id === input.adaptationId);
    if (!adaptation || !fishAdaptation(adaptation, ownerId)) return fail('adaptation-not-found');
    if (input.workspaceId && adaptation.workspaceId !== input.workspaceId) return fail('adaptation-workspace-mismatch');
    const computed = await computeRollbackActions(state, adaptation, input.itemIds);
    if (!computed.ok) return computed;
    if (computed.actions.length === 0 && computed.preserved.length === 0) return fail('no-rollback-actions', { preserved: computed.preserved });
    const signature = rollbackSignature(computed.actions);
    const plan = stagePlan('rollback', {
      adaptationId: adaptation.id, actions: computed.actions, preserved: computed.preserved, signature,
      itemIds: optionArray(input.itemIds),
      personaOwnerId: computed.personaOwnerId ?? null,
      personaTarget: clone(computed.personaTarget ?? null),
      personaInvolved: (adaptation.effects ?? []).some((effect) => effect.createdSourceId || effect.createdPreferenceId),
      ...(isolated ? {
        ownerCheck: ownerCheckFrom(input, binding),
        adaptationCheck: {
          workspaceId: adaptation.workspaceId, sessionId: adaptation.sessionId, contextAudience: adaptation.contextAudience,
          ownerId: adaptation.personaOwnerId ?? null, bindingRevision: adaptation.ownerBindingRevision ?? null,
          personaTarget: clone(adaptation.personaTarget ?? null),
          ...viewTargetFrom({ viewId: adaptation.ownerViewId, viewRevision: adaptation.ownerViewRevision }),
        },
      } : {}),
    }, state.revision);
    return publicPlan(plan, {
      mode: 'rollback', adaptationId: adaptation.id, adaptationStatus: adaptation.status,
      actions: clone(computed.actions), preserved: clone(computed.preserved),
      rollbackCount: computed.actions.filter((action) => action.action === 'rollback').length,
      alreadyAbsentCount: computed.actions.filter((action) => action.action === 'already-absent').length,
      preservedCount: computed.preserved.length,
      ...(isolated ? { personaOwnerId: ownerId, ownerBindingRevision: binding.bindingRevision } : {}),
      summary: '仅撤销此次适配由本系统写入且仍保持原样的内容；之后的独立新增与修改会保留。',
      recordDeleteWarning: '删除只发生在本轮适配创建且未被后续修改的 I/H 条目；不会删除 F/J/C/A/G 或恢复旧授权。',
    });
  }
  async function applyRollback(input = {}) {
    const previewId = input.previewId;
    const duplicate = await duplicateResult(previewId);
    if (duplicate) return duplicate;
    const active = activePlan(previewId);
    if (!active.ok) return active;
    const plan = active.plan;
    if (plan.type !== 'rollback') return fail('preview-type-mismatch');
    if (!checkToken(plan, input.confirmationToken)) return fail('confirmation-required');
    if (input.confirm !== true) return fail('confirmation-required');
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      if (state.revision !== plan.baseRevision) return fail('stale-continuity');
      const owner = await commitOwnerCheck(plan);
      if (!owner.ok) return owner;
      const ownerId = isolated ? owner.ownerId : null;
      const next = clone(state);
      const adaptation = next.adaptations.find((entry) => entry.id === plan.data.adaptationId);
      if (!adaptation || !fishAdaptation(adaptation, ownerId)) return fail('adaptation-not-found');
      const current = await computeRollbackActions(next, adaptation, plan.data.itemIds);
      if (!current.ok) return current;
      if (isolated) {
        if ((plan.data.personaOwnerId ?? null) !== (current.personaOwnerId ?? null)) return fail('persona-owner-changed');
        if (!samePersonaTarget(plan.data.personaTarget ?? null, current.personaTarget ?? null)) return fail('persona-owner-target-changed');
        const adaptationCurrent = await verifyOwnerCheck(plan.data.adaptationCheck);
        if (!adaptationCurrent.ok) { plans.delete(plan.id); return adaptationCurrent; }
      } else if (plan.data.personaInvolved === true && current.personaOwnerId) {
        if ((plan.data.personaOwnerId ?? null) !== current.personaOwnerId) return fail('persona-owner-changed');
        if (!samePersonaTarget(plan.data.personaTarget ?? null, current.personaTarget ?? null)) return fail('persona-owner-target-changed');
      }
      if (rollbackSignature(current.actions) !== plan.data.signature) return fail('rollback-stale', { requiresPreview: true });
      const targetScope = {
        workspaceId: adaptation.workspaceId, sessionId: adaptation.sessionId, contextAudience: adaptation.contextAudience,
        ...(isolated && adaptation.personaOwnerId ? { ownerId: adaptation.personaOwnerId } : {}),
      };
      const rollbackOwnerId = current.personaOwnerId ?? null;
      const rollbackTarget = current.personaTarget ?? null;
      const rollbackContext = { entry: 'dashboard', actor: 'user', ownerId: rollbackOwnerId, target: rollbackTarget };
      const at = iso(now());
      const events = [];
      for (const action of current.actions) {
        const effect = adaptation.effects[action.effectIndex];
        if (!effect) continue;
        if (isolated) {
          const callerAgain = await verifyOwnerCheck(plan.data.ownerCheck);
          if (!callerAgain.ok) { plans.delete(plan.id); return callerAgain; }
          const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
          if (!again.ok) return again;
        }
        let outcome = 'already-absent';
        if (action.action === 'rollback') {
          if (action.type === 'i-remove-source') {
            const pv = await persona.view(rollbackOwnerId);
            if (!pv?.ok) return fail('persona-unavailable');
            const source = pv.sources.find((entry) => entry.id === action.sourceId);
            if (!source) outcome = 'already-absent';
            else if (source.locked === true) {
              const unlock = await persona.previewAction('source-lock', { sourceId: action.sourceId, locked: false }, rollbackContext);
              if (!unlock?.ok) return fail(unlock?.code ?? 'rollback-failed', { itemId: effect.itemId });
              if (isolated) {
                const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
                if (!again.ok) return again;
              }
              const unlocked = await persona.applyPlanFromDashboard(unlock.planId, {
                confirmationToken: unlock.confirmationToken, ownerId: rollbackOwnerId, target: rollbackTarget,
              });
              if (!unlocked?.ok) return fail(unlocked?.code ?? 'rollback-failed', { itemId: effect.itemId });
            }
            const remove = await persona.previewAction('source-remove', { sourceId: action.sourceId }, rollbackContext);
            if (!remove?.ok) return fail(remove?.code ?? 'rollback-failed', { itemId: effect.itemId });
            if (isolated) {
              const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
              if (!again.ok) return again;
            }
            const removed = await persona.applyPlanFromDashboard(remove.planId, {
              confirmationToken: remove.confirmationToken, ownerId: rollbackOwnerId, target: rollbackTarget,
            });
            if (!removed?.ok) return fail(removed?.code ?? 'rollback-failed', { itemId: effect.itemId });
            outcome = 'rolled-back';
          } else if (action.type === 'i-remove-preference') {
            const remove = await persona.previewAction('preference-remove', { preferenceId: action.preferenceId }, rollbackContext);
            if (!remove?.ok) return fail(remove?.code ?? 'rollback-failed', { itemId: effect.itemId });
            if (isolated) {
              const again = await adaptationPersonaOwner(adaptation, { required: true, generation: true });
              if (!again.ok) return again;
            }
            const removed = await persona.applyPlanFromDashboard(remove.planId, {
              confirmationToken: remove.confirmationToken, ownerId: rollbackOwnerId, target: rollbackTarget,
            });
            if (!removed?.ok) return fail(removed?.code ?? 'rollback-failed', { itemId: effect.itemId });
            outcome = 'rolled-back';
          } else if (action.type === 'h-delete-memory') {
            const previewDelete = hMemory.deletePreview(targetScope, action.memoryId);
            if (!previewDelete?.ok) {
              if (previewDelete?.code === 'not-found') outcome = 'already-absent';
              else return fail(previewDelete?.code ?? 'rollback-failed', { itemId: effect.itemId });
            } else {
              const deleted = hMemory.deleteMemory(targetScope, action.memoryId, { confirm: true, purgeSourceCopies: true, reason: 'continuity-rollback' });
              if (!deleted?.ok) return fail(deleted?.code ?? 'rollback-failed', { itemId: effect.itemId });
              outcome = 'rolled-back';
            }
          }
        }
        effect.rollback = { status: outcome, at, actionType: action.type };
        const event = { effectIndex: action.effectIndex, itemId: effect.itemId, type: action.type, outcome, at };
        adaptation.rollbackEvents.push(event); events.push(event);
        audit(next, 'adaptation.rollback-step', { adaptationId: adaptation.id, itemId: effect.itemId, outcome, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
        next.revision += 1; next.updatedAt = at;
        await writeState(next);
      }
      for (const preserved of current.preserved) {
        const effect = adaptation.effects[preserved.effectIndex];
        if (effect) effect.rollbackPreserved = { reason: preserved.reason, at };
      }
      const written = adaptation.effects.filter((effect) => ['applied'].includes(effect.status)
        && (effect.createdSourceId || effect.createdPreferenceId || effect.createdMemoryId));
      const rolled = written.filter((effect) => ['rolled-back', 'already-absent'].includes(effect.rollback?.status));
      adaptation.status = rolled.length === written.length ? 'rolled-back' : 'partially-rolled-back';
      adaptation.rolledBackAt = at; adaptation.updatedAt = at;
      audit(next, 'adaptation.rollback-applied', { adaptationId: adaptation.id, rolledBackCount: rolled.length, writtenEffectCount: written.length, preservedCount: current.preserved.length, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(plan.data.ownerCheck);
        if (!finalOwner.ok) { plans.delete(plan.id); return finalOwner; }
      }
      await writeState(next);
      const result = {
        ok: true, adaptationId: adaptation.id, status: adaptation.status,
        events, rolledBackCount: rolled.length, remainingAppliedCount: written.length - rolled.length,
        preserved: clone(current.preserved), adaptation: adaptationSummary(adaptation),
      };
      return consume(plan, result);
    });
  }
  async function previewRecovery(input = {}) {
    prunePlans();
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const workspaceId = text(input.workspaceId, 200);
    if (!workspaceId) return fail('workspace-required');
    const candidates = state.snapshots.filter((snapshot) => snapshot.status === 'confirmed'
      && snapshot.imported !== true && snapshot.originStoreId === state.storeId
      && snapshot.workspaceId === workspaceId && fishSnapshot(snapshot, ownerId)
      && verifyContinuitySnapshotIntegrity(snapshot))
      .sort((a, b) => String(b.confirmedAt ?? '').localeCompare(String(a.confirmedAt ?? '')));
    if (candidates.length === 0) {
      return fail('no-confirmed-snapshot', {
        recovery: false, originalArchiveAvailable: true, canCreateBaselineFromCurrent: true,
        comparisonStatus: 'not-comparable', comparisonReason: 'no-confirmed-snapshot',
        message: '没有最后一次已确认且完整的快照；不会推测旧回复或虚构恢复。原档案仍可查看。',
      });
    }
    const snapshot = candidates[0];
    const targetWorkspaceId = text(input.targetWorkspaceId, 200) || workspaceId;
    const baseline = findBaseline(state, snapshot.baselineId);
    if (isolated && (!baseline || !ownerAllows(baseline, ownerId))) return fail('source-baseline-missing');
    const targetContextAudience = text(input.targetContextAudience, 160) || text(input.contextAudience, 160) || baseline?.contextAudience || 'owner';
    const result = await previewApply({
      ...input, snapshotId: snapshot.snapshotId, workspaceId: targetWorkspaceId,
      sessionId: text(input.targetSessionId, 200) || text(input.sessionId, 200) || null,
      contextAudience: targetContextAudience,
      ...(isolated ? { ownerId, bindingRevision: binding.bindingRevision } : {}),
    });
    if (!result.ok) return result;
    const plan = plans.get(result.previewId);
    if (plan) plan.data.recovery = true;
    return {
      ...result, mode: 'recovery', recovery: true, snapshotId: snapshot.snapshotId,
      selectedSnapshot: snapshotSummary(snapshot), oldModelAvailable: false,
      comparisonStatus: 'not-comparable', comparisonReason: 'old-model-unavailable',
      comparisonNote: '旧端不可用，不运行旧适配器、不推测旧回复；仅从最后确认快照恢复并在应用前展示缺口。',
      modelSwitch: modelSwitchInfo(input.targetAdapterId),
      manualSwitchRequired: true, archiveApplied: false,
    };
  }

  /* ---------------------------------------------------------------------
   * Authorized contexts, original lookup, comparison, feedback and views
   * ------------------------------------------------------------------- */
  async function buildModelContext(input = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const resolved = resolveBaseline(state, input, ownerId);
    if (!resolved.ok) return resolved;
    const baseline = resolved.baseline;
    if (baseline.status !== 'active') return fail('baseline-not-active');
    const missingAuth = continuityAuthorizationMissing(baseline.authorizations, ['sendToModel']);
    if (missingAuth.length > 0) return fail('authorization-required', { missing: missingAuth });
    const purpose = input.purpose === undefined ? 'model-context' : input.purpose;
    if (purpose !== 'model-context' && purpose !== 'compare') return fail('invalid-context-purpose');
    const contextAudience = text(input.contextAudience, 160) || baseline.contextAudience;
    if (!contextAudience) return fail('audience-required');
    const workspaceId = text(input.workspaceId, 200) || baseline.workspaceId;
    const selected = optionArray(input.itemIds);
    const selectedSet = selected === null ? null : new Set(selected);
    const items = [];
    const skipped = [];
    for (const item of baseline.items) {
      if (selectedSet && !selectedSet.has(item.id)) { skipped.push({ itemId: item.id, reason: 'not-selected' }); continue; }
      if (item.status !== 'active') { skipped.push({ itemId: item.id, reason: 'withdrawn' }); continue; }
      if ((item.reviewStatus ?? 'ok') !== 'ok') { skipped.push({ itemId: item.id, reason: 'pending-review' }); continue; }
      if (!(item.allowedPurposes ?? []).includes(purpose)) { skipped.push({ itemId: item.id, reason: 'purpose-not-allowed' }); continue; }
      const audience = normalizeAudience(item.audience);
      if (!audience.ok || !audience.audiences.includes(contextAudience)) { skipped.push({ itemId: item.id, reason: 'audience-not-allowed' }); continue; }
      const verbatim = item.sampleKind === 'verbatim';
      items.push({
        id: item.id, group: item.group, label: item.label, subject: item.subject, subjectKind: item.subject,
        sampleKind: item.sampleKind, isVerbatim: verbatim,
        currentText: item.current?.text ?? '', originalText: verbatim ? item.original?.text ?? null : null,
        source: { module: item.source?.module ?? 'unknown', type: item.source?.type ?? 'unknown', version: item.source?.version ?? 'unknown' },
        version: item.version,
        why: item.growth?.why ?? null,
        evidenceClass: item.growth?.evidenceClass ?? (verbatim ? 'recorded-verbatim' : 'summary-or-confirmed-record'),
        notFact: item.growth?.evidenceClass === 'subjective',
      });
    }
    const contextDigest = continuitySha256(continuityCanonicalJson({
      baselineId: baseline.id, baselineRevision: baseline.revision, individualId: baseline.individualId,
      purpose, contextAudience, items,
    }));
    const lines = [
      'Soulheart 4.11 authorized continuity context (individual records, not permissions).',
      'Verbatim means confirmed source words; summary/reconstructed records are not original words; subjective records are not facts.',
      ...[...items].sort((a, b) => CONTINUITY_GROUPS.indexOf(a.group) - CONTINUITY_GROUPS.indexOf(b.group)).map((item) =>
        `[${item.group} / ${item.subject} / ${item.sampleKind}${item.notFact ? ' / subjective-not-fact' : ''}] ${item.label}: ${item.currentText}`),
    ];
    return {
      ok: true, individualId: baseline.individualId, baselineId: baseline.id, baselineRevision: baseline.revision,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      workspaceId, sessionId: text(input.sessionId, 200) || baseline.sessionId, contextAudience, purpose,
      items, skipped, itemCount: items.length, empty: items.length === 0, contextDigest,
      contextText: lines.join('\n'), noAutoInject: true, authorization: { sendToModel: true },
    };
  }
  async function recallOriginal(input = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const resolved = resolveBaseline(state, input, ownerId);
    if (!resolved.ok) return resolved;
    const baseline = resolved.baseline;
    if (baseline.status !== 'active') return fail('baseline-not-active');
    const key = text(input.key, 120);
    const query = text(input.query, 400);
    if (!key && !query) return fail('query-or-key-required');
    const contextAudience = text(input.contextAudience, 160) || baseline.contextAudience;
    const firstTopic = key === 'first-conversation' || /第一句话|第一句|第一次对话|初次|first\s+(?:words?|message|conversation|thing)/i.test(`${key} ${query}`);
    const normalizedQuery = query.toLowerCase();
    const words = normalizedQuery.split(/[\s,，。.!！?？:：;；]+/).filter((word) => word.length >= 2);
    const matches = [];
    for (const item of baseline.items) {
      if (item.status !== 'active' || (item.reviewStatus ?? 'ok') !== 'ok') continue;
      const aud = normalizeAudience(item.audience);
      if (!aud.ok || !aud.audiences.includes(contextAudience)) continue;
      const haystack = `${item.key} ${item.label} ${item.current?.text ?? ''} ${item.original?.text ?? ''}`.toLowerCase();
      let match = false;
      if (key && (item.key === key || item.id === key || item.label === key)) match = true;
      if (firstTopic && /first|第一句|第一次|初次/iu.test(`${item.key} ${item.label}`)) match = true;
      if (normalizedQuery && haystack.includes(normalizedQuery)) match = true;
      if (!match && words.length > 0 && words.some((word) => haystack.includes(word))) match = true;
      if (match) matches.push(item);
    }
    const verbatimHits = matches.filter((item) => item.sampleKind === 'verbatim').map((item) => ({
      itemId: item.id, label: item.label, version: item.version, sampleKind: item.sampleKind,
      text: item.current?.text ?? '', originalText: item.original?.text ?? null,
      trace: { module: item.source?.module, type: item.source?.type, version: item.source?.version, capturedAt: item.createdAt },
    }));
    const reconstructedHits = matches.filter((item) => item.sampleKind === 'reconstructed').map((item) => ({
      itemId: item.id, label: item.label, version: item.version, text: item.current?.text ?? '', reconstructed: true,
    }));
    const summaries = matches.filter((item) => item.sampleKind !== 'verbatim').map((item) => ({
      itemId: item.id, label: item.label, version: item.version, sampleKind: item.sampleKind,
      text: item.current?.text ?? '', reconstructed: item.sampleKind === 'reconstructed',
    }));
    const status = verbatimHits.length > 0 ? 'verbatim-available'
      : reconstructedHits.length > 0 ? 'reconstructed-only'
        : summaries.length > 0 ? 'summary-only' : 'missing';
    const messages = {
      'verbatim-available': { zh: '找到经确认保存的原话记录；可按记录与版本追溯。', en: 'A confirmed verbatim record exists and can be traced to its version.' },
      'reconstructed-only': { zh: '没有原始原话；只有后来补述或重建的内容，不能冒充原话。', en: 'No original words are stored; only a later reconstruction exists and must not be presented as original words.' },
      'summary-only': { zh: '没有经授权的原话记录；只有概括或摘要，不能当作原话引用。', en: 'No authorized verbatim words exist; only a summary is stored and it cannot be quoted as original words.' },
      missing: { zh: '档案中没有这条原话，也没有足够摘要；系统不会推测或补写。', en: 'The archive contains neither the original words nor a sufficient summary; nothing will be guessed or filled in.' },
    };
    return {
      ok: true, baselineId: baseline.id, baselineRevision: baseline.revision, individualId: baseline.individualId,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      key: key || null, query: query || null, status, archiveSearchable: matches.length > 0,
      originalAvailable: verbatimHits.length > 0, verbatimHits, reconstructedHits, summaries,
      matchCount: matches.length, message: messages[status], contextIncluded: false,
    };
  }
  async function recordSubjectiveFeedback(input = {}) {
    const content = text(input.text, 2000);
    if (!content) return fail('feedback-text-required');
    const author = ['user', 'agent'].includes(input.author ?? 'agent') ? (input.author ?? 'agent') : null;
    const subject = ['user', 'agent'].includes(input.subject ?? author) ? (input.subject ?? author) : null;
    if (!author || !subject) return fail('invalid-feedback-attribution');
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      let adaptation = input.adaptationId ? state.adaptations.find((entry) => entry.id === input.adaptationId) : null;
      if (!adaptation && input.workspaceId) {
        adaptation = [...state.adaptations].filter((entry) => entry.workspaceId === input.workspaceId && ownerAllows(entry, ownerId))
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] ?? null;
      }
      if (!adaptation || !fishAdaptation(adaptation, ownerId)) return fail('adaptation-not-found');
      if (input.workspaceId && adaptation.workspaceId !== input.workspaceId) return fail('adaptation-workspace-mismatch');
      const at = iso(now());
      const feedback = {
        id: makeId('feel'), at, author, subject, text: content, subjective: true, evidenceClass: 'subjective',
        notFact: true, adaptationId: adaptation.id,
      };
      const next = clone(state);
      const target = next.adaptations.find((entry) => entry.id === adaptation.id);
      target.subjectiveFeedback = [...(target.subjectiveFeedback ?? []), feedback];
      target.updatedAt = at;
      audit(next, 'adaptation.subjective-feedback', { adaptationId: target.id, author, subject, ...(ownerId ? { personaOwnerId: ownerId } : {}) });
      next.revision += 1; next.updatedAt = at;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return { ok: true, feedback: clone(feedback), adaptationId: target.id, subjective: true, notFact: true };
    });
  }
  async function runComparison(input = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(input, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const resolved = resolveBaseline(state, input, ownerId);
    if (!resolved.ok) return resolved;
    const baseline = resolved.baseline;
    if (baseline.status !== 'active') return fail('baseline-not-active');
    if (input.oldModelAvailable === false) {
      return fail('old-model-unavailable', {
        comparisonStatus: 'not-comparable', comparisonReason: 'old-model-unavailable',
        message: '旧端不可用，不运行旧适配器、不推测旧回复；请使用最后确认快照的应急恢复预览。',
      });
    }
    if (!isRecord(input.scenario)) return fail('scenario-required');
    const scenario = {
      id: text(input.scenario.id, 120), prompt: text(input.scenario.prompt, 4000),
      ...(input.scenario.notes !== undefined ? { notes: clone(input.scenario.notes) } : {}),
    };
    if (!scenario.id || !scenario.prompt) return fail('scenario-id-and-prompt-required');
    const sampleCount = Number.isInteger(input.sampleCount) && input.sampleCount >= 1 && input.sampleCount <= 5 ? input.sampleCount : 1;
    const retentionMode = CONTINUITY_RETENTION_MODES.includes(input.retentionMode) ? input.retentionMode : 'balanced';
    const mode = input.mode === 'synthetic' ? 'synthetic' : (input.mode === 'provided' ? 'provided' : null);
    if (!mode) return fail('comparison-mode-required');
    let rawAdapters = null;
    let providerNote = null;
    if (mode === 'synthetic') rawAdapters = createSyntheticContinuityAdapters();
    else if (Array.isArray(input.adapters)) rawAdapters = input.adapters;
    else if (typeof getProvidedAdapters === 'function') {
      try {
        const provided = await getProvidedAdapters();
        rawAdapters = Array.isArray(provided) ? provided : provided?.adapters;
        if (!Array.isArray(rawAdapters)) providerNote = 'provider-returned-no-adapters';
      } catch { providerNote = 'provider-failed'; }
    }
    if (!Array.isArray(rawAdapters) || rawAdapters.length === 0) return fail('comparison-adapters-unavailable', { providerNote });
    const normalized = normalizeContinuityAdapterDescriptors(rawAdapters);
    if (!normalized.ok) return fail(normalized.code);
    const adapters = normalized.adapters.map((adapter, index) => ({ ...adapter, side: index === 0 ? 'old' : 'new' }));
    const context = await buildModelContext({
      baselineId: baseline.id, workspaceId: baseline.workspaceId, sessionId: input.sessionId,
      contextAudience: input.contextAudience || baseline.contextAudience, purpose: 'compare',
      ...(isolated ? { ownerId, bindingRevision: binding.bindingRevision } : {}),
    });
    if (!context.ok) return context;
    const scenarioDigest = continuitySha256(continuityCanonicalJson(scenario));
    const configVersion = text(input.configVersion, 120) || continuitySha256(continuityCanonicalJson({
      scenarioDigest, contextDigest: context.contextDigest, sampleCount, retentionMode,
    }));
    const samples = { old: [], new: [] };
    const adapterRecords = [];
    for (const adapter of adapters) {
      const side = adapter.side;
      const record = {
        side, declared: {
          adapterId: adapter.adapterId, modelId: text(adapter.modelId, 200) || 'unknown',
          promptVersion: text(adapter.promptVersion, 200) || 'unknown',
          configVersion: text(adapter.configVersion, 120) || 'unknown', sourceKind: adapter.sourceKind,
        },
        actual: { adapterId: null, modelId: null, promptVersion: null },
        invocationCount: sampleCount, okCount: 0, errors: [], identifierMismatch: false,
        reportedIdentifiers: false, reportedSourceKinds: [],
      };
      for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
        const seed = continuitySha256(`${configVersion}:${side}:${sampleIndex}`);
        let observation;
        try {
          observation = await adapter.invoke({
            scenario: clone(scenario), context: clone(context), sampleIndex, sampleCount, seed, configVersion,
          });
          if (!isRecord(observation)) return fail('adapter-observation-invalid');
        } catch (error) {
          const code = typeof error?.code === 'string' && error.code ? error.code : 'adapter-invocation-failed';
          record.errors.push(code);
          samples[side].push({ ok: false, errorCode: code });
          continue;
        }
        record.okCount += 1;
        const reported = {
          adapterId: text(observation.adapterId, 200) || null,
          modelId: text(observation.modelId, 200) || null,
          promptVersion: text(observation.promptVersion, 200) || null,
          sourceKind: CONTINUITY_SOURCE_KINDS.includes(observation.sourceKind) ? observation.sourceKind : null,
        };
        if (reported.adapterId || reported.modelId || reported.promptVersion) record.reportedIdentifiers = true;
        if (record.actual.adapterId === null && reported.adapterId) record.actual.adapterId = reported.adapterId;
        if (record.actual.modelId === null && reported.modelId) record.actual.modelId = reported.modelId;
        if (record.actual.promptVersion === null && reported.promptVersion) record.actual.promptVersion = reported.promptVersion;
        if ((reported.adapterId && reported.adapterId !== record.declared.adapterId)
          || (reported.modelId && reported.modelId !== record.declared.modelId)
          || (reported.promptVersion && reported.promptVersion !== record.declared.promptVersion)) record.identifierMismatch = true;
        if (reported.sourceKind) record.reportedSourceKinds.push(reported.sourceKind);
        samples[side].push({ ok: true, observation });
      }
      adapterRecords.push(record);
    }
    const analysis = compareContinuityObservations({
      oldSamples: samples.old, newSamples: samples.new, sampleCount, retentionMode,
    });
    const at = iso(now());
    const report = {
      id: makeId('cmp'), format: 'soulheart-continuity-comparison', schemaVersion: 1,
      workspaceId: baseline.workspaceId, baselineId: baseline.id, baselineRevision: baseline.revision,
      individualId: baseline.individualId, scenario, scenarioDigest, contextDigest: context.contextDigest,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      contextItemIds: context.items.map((item) => item.id), contextPurpose: context.purpose,
      mode, retentionMode, requestedSampleCount: sampleCount, configVersion,
      adapters: adapterRecords, analysis, oldModelAvailable: true,
      createdAt: at, limitations: clone(analysis.limitations),
    };
    return await serialized(async () => {
      const fresh = await readState();
      if (!fresh.ok) return fresh;
      if (isolated) {
        const finalOwner = await verifyOwnerCheck(ownerCheckFrom(input, binding));
        if (!finalOwner.ok) return finalOwner;
      }
      const next = clone(fresh.state);
      next.comparisons.push(report);
      next.comparisons = trimList(next.comparisons, 60);
      const stillSame = next.baselines.find((entry) => entry.id === baseline.id)?.revision === baseline.revision;
      report.baselineChangedDuringRun = !stillSame;
      const stored = next.comparisons[next.comparisons.length - 1];
      stored.baselineChangedDuringRun = !stillSame;
      audit(next, 'comparison.recorded', {
        reportId: report.id, baselineId: baseline.id, mode, sampleCount, sourceKinds: adapterRecords.map((entry) => entry.declared.sourceKind),
        comparisonStatus: analysis.comparisonStatus, ...(ownerId ? { personaOwnerId: ownerId } : {}),
      });
      next.revision += 1; next.updatedAt = at;
      try { await writeState(next); } catch { return fail('continuity-write-failed'); }
      return {
        ok: true, reportId: report.id, report: clone(stored), analysis: clone(analysis),
        adapters: clone(adapterRecords), contextDigest: context.contextDigest, scenarioDigest,
        comparisonStatus: analysis.comparisonStatus, baselineChangedDuringRun: !stillSame,
      };
    });
  }
  function comparisonView(report) { return clone(report); }
  async function view(scope = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(scope, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const workspaceId = typeof scope.workspaceId === 'string' && scope.workspaceId ? scope.workspaceId : null;
    const baselines = state.baselines.filter((baseline) => (!workspaceId || baseline.workspaceId === workspaceId) && fishBaseline(baseline, ownerId))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || (b.version ?? 0) - (a.version ?? 0));
    const relevantIds = new Set(baselines.map((baseline) => baseline.individualId));
    const candidates = state.growthCandidates.filter((candidate) => (!workspaceId || candidate.workspaceId === workspaceId)
      && candidateAllowed(state, candidate, ownerId));
    const snapshots = state.snapshots.filter((snapshot) => (!workspaceId || snapshot.workspaceId === workspaceId) && fishSnapshot(snapshot, ownerId));
    const adaptations = state.adaptations.filter((adaptation) => (!workspaceId || adaptation.workspaceId === workspaceId) && fishAdaptation(adaptation, ownerId));
    const marks = state.marks.filter((mark) => (!workspaceId || mark.workspaceId === workspaceId) && markAllowed(state, mark, ownerId));
    const comparisons = state.comparisons.filter((report) => (!workspaceId || report.workspaceId === workspaceId) && ownerAllows(report, ownerId));
    const active = workspaceId ? latestActiveBaseline(state, workspaceId, null, ownerId, isolated) : null;
    return {
      ok: true, initialized: read.exists, revision: state.revision, updatedAt: state.updatedAt,
      workspaceId, activeBaselineId: active?.id ?? null,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      individuals: state.individuals.filter((individual) => (!workspaceId || relevantIds.has(individual.id)) && ownerAllows(individual, ownerId)).map((individual) => clone(individual)),
      baselines: baselines.map((baseline) => baselineView(baseline)),
      growthCandidates: candidates.map((candidate) => growthCandidateView(state, candidate)),
      snapshots: snapshots.map((snapshot) => snapshotSummary(snapshot)),
      adaptations: adaptations.map((adaptation) => adaptationSummary(adaptation)),
      marks: marks.map((mark) => markerView(mark)),
      comparisons: comparisons.map((report) => comparisonView(report)),
      capabilities: {
        syntheticComparison: true, providedAdaptersAvailable: typeof getProvidedAdapters === 'function',
        offlineLocalOperations: true, autoCollect: false, autoApply: false, autoInject: false,
        restoresPermissions: false, moduleWrites: ['I', 'H'], readOnlyReferences: ['F', 'J', 'C', 'life'],
        modelSwitchSupported: false,
      },
    };
  }
  async function summary(scope = {}) {
    let binding = { ok: true, enforced: false, ownerId: null, bindingRevision: null, target: null };
    if (isolated) {
      binding = await currentOwnerBinding(scope, { generation: true });
      if (!binding.ok) return binding;
    }
    const ownerId = scopeOwnerId(binding);
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const workspaceId = typeof scope.workspaceId === 'string' && scope.workspaceId ? scope.workspaceId : null;
    const baselines = state.baselines.filter((baseline) => (!workspaceId || baseline.workspaceId === workspaceId) && fishBaseline(baseline, ownerId));
    const active = workspaceId ? latestActiveBaseline(state, workspaceId, null, ownerId, isolated) : null;
    const snapshots = state.snapshots.filter((snapshot) => (!workspaceId || snapshot.workspaceId === workspaceId) && fishSnapshot(snapshot, ownerId));
    const adaptations = state.adaptations.filter((adaptation) => (!workspaceId || adaptation.workspaceId === workspaceId) && fishAdaptation(adaptation, ownerId));
    const candidates = state.growthCandidates.filter((candidate) => (!workspaceId || candidate.workspaceId === workspaceId)
      && candidateAllowed(state, candidate, ownerId));
    const comparisons = state.comparisons.filter((report) => (!workspaceId || report.workspaceId === workspaceId) && ownerAllows(report, ownerId));
    const latestAdaptation = [...adaptations].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] ?? null;
    return {
      ok: true, initialized: read.exists, revision: state.revision,
      ...(isolated ? { personaOwnerId: ownerId } : {}),
      activeBaselineId: active?.id ?? null, activeBaselineVersion: active?.version ?? null,
      activeBaselineItemCount: active?.items?.length ?? 0,
      baselineCount: baselines.length, pendingGrowthCount: candidates.filter((candidate) => ['proposed', 'deferred', 'needs-review'].includes(candidateEffectiveStatus(candidate))).length,
      snapshotCount: snapshots.length, confirmedSnapshotCount: snapshots.filter((snapshot) => snapshot.status === 'confirmed').length,
      adaptationCount: adaptations.length, lastAdaptationStatus: latestAdaptation?.status ?? null,
      comparisonCount: comparisons.length,
      authorizations: active ? clone(active.authorizations) : emptyContinuityAuthorizations(),
      syntheticComparisonAvailable: true, configuredAdaptersProvided: false,
      offlineLocalOperations: true, autoCollect: false, autoApply: false, restoresPermissions: false,
    };
  }
  async function cancelPreview(planId, scope = {}) {
    prunePlans();
    if (typeof planId !== 'string' || !planId) return fail('preview-id-required');
    if (usedPlans.has(planId)) return fail('preview-used');
    if (!plans.has(planId)) return fail('preview-not-found');
    if (isolated) {
      const binding = await currentOwnerBinding(scope, { generation: true });
      if (!binding.ok) return binding;
      const plan = plans.get(planId);
      if (!plan?.data?.ownerCheck || plan.data.ownerCheck.ownerId !== binding.ownerId) return fail('preview-not-found');
    }
    plans.delete(planId);
    return { ok: true, cancelled: true, previewId: planId };
  }
  async function latestBaselineId(workspaceId, scope = null) {
    let ownerId = null;
    if (isolated) {
      const binding = await currentOwnerBinding(scope ?? {}, { generation: true });
      if (!binding.ok) return null;
      ownerId = binding.ownerId;
    }
    const read = await readState();
    if (!read.ok) return null;
    return latestActiveBaseline(read.state, workspaceId, null, ownerId, isolated)?.id ?? null;
  }

  // -----------------------------------------------------------------------
  // 4.20 W1: owner-initiated claim of ownerless legacy continuity units.
  //
  // A whole snapshot or baseline is the smallest safe unit. A unit can only
  // be claimed when the outer record and every inner ownership slot (items,
  // copied item documents, markers, timeline entries) are unowned. Mixed or
  // partial ownership is reported read-only and never claimed; an inner owner
  // is never transferred. Claiming only adds personaOwnerId; content, ids,
  // audiences, authorizations and references are untouched. The state file is
  // written through writeState() after setting the v2 storage marker.
  // -----------------------------------------------------------------------
  function stripOwnershipDeep(value) {
    if (Array.isArray(value)) return value.map(stripOwnershipDeep);
    if (!isRecord(value)) return value;
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'personaOwnerId') continue;
      out[key] = stripOwnershipDeep(item);
    }
    return out;
  }
  function continuityUnitDigest(record) {
    return continuitySha256(continuityCanonicalJson(stripOwnershipDeep(record)));
  }
  function unitOwnershipSlots(unitKind, record) {
    const slots = [{ kind: 'outer', owner: ownerOfRecord(record) }];
    for (const entry of Array.isArray(record.items) ? record.items : []) {
      if (!isRecord(entry)) continue;
      slots.push({ kind: 'item', owner: ownerOfRecord(entry) });
      if (isRecord(entry.item)) slots.push({ kind: 'item-copy', owner: ownerOfRecord(entry.item) });
    }
    if (unitKind === 'snapshot') {
      for (const marker of Array.isArray(record.markers) ? record.markers : []) {
        if (isRecord(marker)) slots.push({ kind: 'marker', owner: ownerOfRecord(marker) });
      }
    }
    for (const line of Array.isArray(record.timeline) ? record.timeline : []) {
      if (isRecord(line)) slots.push({ kind: 'timeline', owner: ownerOfRecord(line) });
    }
    return slots;
  }
  function inspectUnitOwnership(unitKind, record) {
    const slots = unitOwnershipSlots(unitKind, record);
    const outer = slots[0].owner;
    const inner = slots.slice(1);
    const innerOwners = [...new Set(inner.map((slot) => slot.owner).filter(Boolean))];
    const missingInner = inner.filter((slot) => !slot.owner).length;
    let state = 'claimable';
    if (outer === null && innerOwners.length > 0) state = 'mixed';
    else if (outer !== null) {
      state = (innerOwners.length > 0 && innerOwners.every((owner) => owner === outer) && missingInner === 0)
        ? 'owned' : 'incomplete';
    }
    return { outer, innerOwners, missingInner, state };
  }
  function setUnitOwner(record, unitKind, ownerId) {
    record.personaOwnerId = ownerId;
    for (const entry of Array.isArray(record.items) ? record.items : []) {
      if (!isRecord(entry)) continue;
      entry.personaOwnerId = ownerId;
      if (isRecord(entry.item)) entry.item.personaOwnerId = ownerId;
    }
    if (unitKind === 'snapshot') {
      for (const marker of Array.isArray(record.markers) ? record.markers : []) if (isRecord(marker)) marker.personaOwnerId = ownerId;
    }
    for (const line of Array.isArray(record.timeline) ? record.timeline : []) if (isRecord(line)) line.personaOwnerId = ownerId;
  }
  function clearUnitOwner(record, unitKind) {
    delete record.personaOwnerId;
    for (const entry of Array.isArray(record.items) ? record.items : []) {
      if (!isRecord(entry)) continue;
      delete entry.personaOwnerId;
      if (isRecord(entry.item)) delete entry.item.personaOwnerId;
    }
    if (unitKind === 'snapshot') {
      for (const marker of Array.isArray(record.markers) ? record.markers : []) if (isRecord(marker)) delete marker.personaOwnerId;
    }
    for (const line of Array.isArray(record.timeline) ? record.timeline : []) if (isRecord(line)) delete line.personaOwnerId;
  }
  function legacyContinuityUnits(state, workspaceId) {
    const units = [];
    const owned = [];
    const pushUnit = (unitKind, record, identifier, revision) => {
      const inspection = inspectUnitOwnership(unitKind, record);
      const digest = continuityUnitDigest(record);
      const row = {
        unitKind, unitId: identifier, workspaceId: record.workspaceId ?? null,
        ownerId: inspection.outer, innerOwnerIds: inspection.innerOwners,
        record: clone(record),
        expected: { revision: state.revision, unitRevision: revision ?? null, digest },
      };
      if (inspection.state === 'owned') {
        owned.push({
          unitKind, unitId: identifier, workspaceId: row.workspaceId, ownerId: inspection.outer,
          revision: revision ?? null, digest, stateRevision: state.revision,
        });
        return;
      }
      row.claimable = inspection.state === 'claimable';
      row.reason = inspection.state === 'claimable' ? null
        : inspection.state === 'mixed' ? 'mixed-owner' : 'incomplete-ownership';
      if (inspection.state === 'incomplete' && inspection.outer) row.ownerId = inspection.outer;
      units.push(row);
    };
    for (const snapshot of state.snapshots) {
      if (!isRecord(snapshot) || typeof snapshot.snapshotId !== 'string' || !snapshot.snapshotId) continue;
      if (workspaceId && snapshot.workspaceId !== workspaceId) continue;
      pushUnit('snapshot', snapshot, snapshot.snapshotId, snapshot.revision ?? null);
    }
    for (const baseline of state.baselines) {
      if (!isRecord(baseline) || typeof baseline.id !== 'string' || !baseline.id) continue;
      if (workspaceId && baseline.workspaceId !== workspaceId) continue;
      pushUnit('baseline', baseline, baseline.id, baseline.revision ?? null);
    }
    // Other continuity records are shown read-only: they are not a safe
    // whole-unit claim target, so they are never offered as claimable.
    const otherCollections = [
      ['individual', 'individuals'], ['growth-candidate', 'growthCandidates'],
      ['mark', 'marks'], ['adaptation', 'adaptations'], ['comparison', 'comparisons'],
    ];
    for (const [unitKind, collection] of otherCollections) {
      for (const record of Array.isArray(state[collection]) ? state[collection] : []) {
        if (!isRecord(record) || typeof record.id !== 'string' || !record.id) continue;
        let inWorkspace = !workspaceId;
        if (workspaceId) {
          if (unitKind === 'individual') inWorkspace = state.baselines.some((baseline) => baseline.individualId === record.id && baseline.workspaceId === workspaceId);
          else inWorkspace = record.workspaceId === workspaceId;
        }
        if (!inWorkspace) continue;
        const owner = ownerOfRecord(record);
        const digest = continuityUnitDigest(record);
        if (owner !== null) {
          owned.push({ unitKind, unitId: record.id, workspaceId: record.workspaceId ?? null, ownerId: owner, revision: record.revision ?? null, digest, stateRevision: state.revision });
          continue;
        }
        units.push({
          unitKind, unitId: record.id, workspaceId: record.workspaceId ?? null, ownerId: null,
          innerOwnerIds: [],
          record: clone(record),
          expected: { revision: state.revision, unitRevision: record.revision ?? null, digest },
          claimable: false, reason: 'read-only-unit-kind',
        });
      }
    }
    return { units, owned };
  }
  function normalizeContinuityClaimInput(input) {
    if (!isRecord(input)) return fail('invalid-input');
    const workspaceId = text(input.workspaceId, 200);
    if (!workspaceId) return fail('workspace-required');
    const ownerId = cleanOwnerId(input.ownerId);
    if (!ownerId) return fail('invalid-owner');
    const unitKind = typeof input.unitKind === 'string' ? input.unitKind : '';
    const unitId = typeof input.unitId === 'string' ? input.unitId.slice(0, 200) : '';
    const expected = input.expected;
    if (!isRecord(expected) || !Number.isInteger(expected.revision) || expected.revision < 0
      || typeof expected.digest !== 'string' || !expected.digest) return fail('expected-required');
    const unitRevision = expected.unitRevision === undefined ? null : expected.unitRevision;
    if (unitRevision !== null && !Number.isInteger(unitRevision)) return fail('expected-required');
    const actor = typeof input.actor === 'string' && input.actor.trim() ? input.actor.trim().slice(0, 64) : 'owner';
    const batchId = typeof input.batchId === 'string' && input.batchId.trim() ? input.batchId.trim().slice(0, 200) : null;
    return {
      ok: true, workspaceId, ownerId, unitKind, unitId,
      expected: { revision: expected.revision, unitRevision, digest: expected.digest }, actor, batchId,
    };
  }
  function findClaimableUnit(state, unitKind, unitId) {
    if (unitKind === 'snapshot') {
      return state.snapshots.find((snapshot) => snapshot.snapshotId === unitId) ?? null;
    }
    if (unitKind === 'baseline') return state.baselines.find((baseline) => baseline.id === unitId) ?? null;
    return null;
  }
  async function ownerlessUnits(input = {}) {
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      workspaceId = text(input.workspaceId, 200);
      if (!workspaceId) return fail('workspace-required');
    }
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const { units, owned } = legacyContinuityUnits(state, workspaceId);
    return { ok: true, revision: state.revision, workspaceId, units, owned };
  }
  async function claimOwnerlessUnit(input = {}) {
    return await serialized(async () => {
      try {
        const checked = normalizeContinuityClaimInput(input);
        if (!checked.ok) return checked;
        const { workspaceId, ownerId, unitKind, unitId, expected, actor, batchId } = checked;
        if (unitKind !== 'snapshot' && unitKind !== 'baseline') return fail('unsupported-unit-kind');
        if (!unitId) return fail('unit-id-required');
        const read = await readState();
        if (!read.ok) return read;
        const state = read.state;
        const record = findClaimableUnit(state, unitKind, unitId);
        if (!record) return fail('unit-not-found');
        if (record.workspaceId !== workspaceId) return fail('workspace-mismatch');
        const inspection = inspectUnitOwnership(unitKind, record);
        if (inspection.state === 'owned') return fail('already-owned');
        if (inspection.state === 'mixed') return fail('mixed-owner');
        if (inspection.state === 'incomplete') return fail('incomplete-ownership');
        const digest = continuityUnitDigest(record);
        // The state revision may move when another continuity unit in the
        // same batch is claimed; the unit's own revision and digest prove
        // that this unit itself did not change after the preview.
        if (digest !== expected.digest || (record.revision ?? null) !== expected.unitRevision) {
          return fail('record-changed');
        }
        const next = clone(state);
        const target = findClaimableUnit(next, unitKind, unitId);
        setUnitOwner(target, unitKind, ownerId);
        audit(next, 'legacy.owner-claim', {
          unitKind, unitId, workspaceId, personaOwnerId: ownerId, actor,
          ...(batchId ? { batchId } : {}),
        });
        next.revision = state.revision + 1;
        next.updatedAt = iso(now());
        next.schemaVersion = CONTINUITY_STATE_STORAGE_VERSION;
        try { await writeState(next); } catch { return fail('continuity-write-failed'); }
        const after = {
          stateRevision: next.revision, revision: target.revision ?? null,
          digest: continuityUnitDigest(target),
        };
        return {
          ok: true, unitKind, unitId, workspaceId, personaOwnerId: ownerId,
          stateRevision: next.revision, revision: target.revision ?? null,
          expected: { revision: after.stateRevision, unitRevision: after.revision, digest: after.digest },
          actor, ...(batchId ? { batchId } : {}),
        };
      } catch { return fail('internal-error'); }
    });
  }
  async function undoClaimOwnerlessUnit(input = {}) {
    return await serialized(async () => {
      try {
        const checked = normalizeContinuityClaimInput(input);
        if (!checked.ok) return checked;
        const { workspaceId, ownerId, unitKind, unitId, expected, actor, batchId } = checked;
        if (unitKind !== 'snapshot' && unitKind !== 'baseline') return fail('unsupported-unit-kind');
        if (!unitId) return fail('unit-id-required');
        const read = await readState();
        if (!read.ok) return read;
        const state = read.state;
        const record = findClaimableUnit(state, unitKind, unitId);
        if (!record) return fail('unit-not-found');
        if (record.workspaceId !== workspaceId) return fail('workspace-mismatch');
        const inspection = inspectUnitOwnership(unitKind, record);
        if (inspection.outer === null) return fail('already-undone');
        if (inspection.outer !== ownerId) return fail('owner-changed');
        if (inspection.state !== 'owned') return fail('edited-after-claim');
        const digest = continuityUnitDigest(record);
        // Undo is scoped to this unit: the state revision may already have
        // moved because another unit of the same batch was undone, so the
        // check is the unit digest and the unit's own revision. Any later edit
        // of this unit changes one of them.
        if (digest !== expected.digest || (record.revision ?? null) !== expected.unitRevision) {
          return fail('edited-after-claim');
        }
        const next = clone(state);
        const target = findClaimableUnit(next, unitKind, unitId);
        clearUnitOwner(target, unitKind);
        audit(next, 'legacy.owner-claim-undo', {
          unitKind, unitId, workspaceId, personaOwnerId: ownerId, actor,
          ...(batchId ? { batchId } : {}),
        });
        next.revision = state.revision + 1;
        next.updatedAt = iso(now());
        next.schemaVersion = CONTINUITY_STATE_STORAGE_VERSION;
        try { await writeState(next); } catch { return fail('continuity-write-failed'); }
        return {
          ok: true, unitKind, unitId, workspaceId, personaOwnerId: null,
          stateRevision: next.revision, revision: target.revision ?? null,
          expected: {
            revision: next.revision, unitRevision: target.revision ?? null,
            digest: continuityUnitDigest(target),
          },
          actor, ...(batchId ? { batchId } : {}),
        };
      } catch { return fail('internal-error'); }
    });
  }

  return {
    path: absolutePath,
    ownerIsolation: isolated,
    resolveOwnerScope: (scope) => currentOwnerBinding(scope ?? {}, { generation: true }),
    view, summary, latestBaselineId, cancelPreview,
    previewBaseline, applyBaseline,
    previewItemAction, applyItemAction,
    proposeGrowth, reviseGrowth, withdrawGrowth, previewGrowthDecision, applyGrowthDecision, recheckGrowthCandidate,
    proposeMark, decideMark, recordSubjectiveFeedback,
    previewSnapshot, applySnapshot, previewImportSnapshot, applyImportSnapshot, exportProfile,
    previewApply, applyAdaptation, resumeAdaptation, previewRollback, applyRollback, previewRecovery,
    buildModelContext, recallOriginal, runComparison,
    ownerlessUnits, claimOwnerlessUnit, undoClaimOwnerlessUnit,
    close() { closed = true; plans.clear(); },
  };
}

export default { createContinuityService, CONTINUITY_PLAN_TTL_MS };
