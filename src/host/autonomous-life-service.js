import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  AUTONOMOUS_LIFE_SCHEMA_VERSION, lifePolicyPermissions, lifePolicyDiff,
  localDayKey, lifeSleepAt, chooseLifeActivity, lifePolicyView,
  presetLifePolicy, validateLifePolicy, parseLifeWishText,
} from '../core/autonomous-life.js';

export const LIFE_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const LIFE_OPPORTUNITY_MAX_AGE_MS = 10 * 60 * 1000;
export const LIFE_SHARE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LEDGER = 200;
const MAX_SEEN = 3000;
const MAX_DRAFTS = 100;
const MAX_DREAMS = 60;
const MAX_WISHES = 100;
// R1 owner-aware Host state uses v2; 4.18 fails closed on the marker rather
// than reading another fish's owner-tagged life policy and ledger.
const LIFE_STATE_STORAGE_VERSION = 2;

const EMPTY_ACTIVITIES = Object.freeze({ learning: false, review: false, diaryDraft: false, share: false, dream: false });
const EMPTY_CONTEXT = Object.freeze({ agentMood: false, memorySummary: false, personaSummary: false });
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const nonEmpty = (value) => typeof value === 'string' && value.trim().length > 0;
const idOf = (prefix) => `${prefix}_${crypto.randomBytes(9).toString('hex')}`;

function emptyState() {
  return {
    schemaVersion: AUTONOMOUS_LIFE_SCHEMA_VERSION,
    revision: 0,
    configured: false,
    authorization: { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null },
    policy: null,
    ledger: [],
    seenEventIds: [],
    pendingShares: [],
    drafts: [],
    dreams: [],
    wishes: [],
    lastLearning: null,
    lastChange: null,
    permissionRevocations: {},
  };
}

function validState(raw) {
  if (!isRecord(raw) || (raw.schemaVersion !== AUTONOMOUS_LIFE_SCHEMA_VERSION
    && raw.schemaVersion !== LIFE_STATE_STORAGE_VERSION) || !Number.isInteger(raw.revision)) return false;
  if (typeof raw.configured !== 'boolean' || !isRecord(raw.authorization)) return false;
  if (!['off', 'active', 'paused'].includes(raw.authorization.status) || !Number.isInteger(raw.authorization.version)) return false;
  if (raw.policy !== null) { const v = validateLifePolicy(raw.policy); if (!v.ok) return false; }
  if (raw.policy !== null && raw.policy.owner !== undefined && raw.policy.owner !== null) {
    if (!isRecord(raw.policy.owner) || !nonEmpty(raw.policy.owner.ownerId)) return false;
    if (raw.policy.owner.channelRevision !== undefined && raw.policy.owner.channelRevision !== null
      && !Number.isInteger(raw.policy.owner.channelRevision)) return false;
  }
  for (const field of ['ledger', 'seenEventIds', 'pendingShares', 'drafts', 'dreams', 'wishes']) {
    if (!Array.isArray(raw[field])) return false;
  }
  if (raw.lastChange !== null && !isRecord(raw.lastChange)) return false;
  if (raw.lastLearning !== null && !isRecord(raw.lastLearning)) return false;
  if (raw.permissionRevocations !== undefined && !isRecord(raw.permissionRevocations)) return false;
  return true;
}

function newAuthorization(previous, status, nowMs) {
  return {
    status, version: (previous?.version ?? 0) + 1,
    appliedAtUtcMs: status === 'active' ? nowMs : (previous?.appliedAtUtcMs ?? null),
    updatedAtUtcMs: nowMs,
  };
}

export function createAutonomousLifeService({
  statePath, now = () => Date.now(),
  getRoutine = async () => null,
  readAgentMood = async () => ({ ok: false }),
  readContextSummary = async () => ({}),
  listLearningDirections = async () => ({ ok: false, items: [] }),
  runLearning = async () => fail('j-learning-unavailable'),
  readDiary = async () => ({ ok: false }),
  commitDiaryDraft = async () => fail('f-diary-unavailable'),
  submitShare = async () => fail('g-share-unavailable'),
  withdrawShare = async () => ({ ok: true }),
  validateShare = async () => ({ ok: true }),
  canRecordDream = async () => ({ ok: true, allowed: true }),
  resolveOwner = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createAutonomousLifeService requires statePath');
  const absolute = path.resolve(statePath);
  const previews = new Map();
  const ownerEnforced = typeof resolveOwner === 'function';
  let state = emptyState();
  let loadError = null;
  let disposed = false;
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid state');
      state = { ...emptyState(), ...raw };
    }
  } catch { loadError = 'life-state-invalid'; }
  if (!loadError) {
    // A crash after the pre-action record leaves the side effect unknown; never rerun it.
    const interrupted = state.ledger.filter((entry) => entry.status === 'started');
    if (interrupted.length > 0) {
      state.ledger = state.ledger.map((entry) => entry.status === 'started'
        ? { ...entry, status: 'needs-review', outcome: 'needs-review', reason: 'process-restarted-during-opportunity', acted: false }
        : entry);
    }
    state.drafts = state.drafts.map((draft) => draft.status === 'committing'
      ? { ...draft, status: 'needs-review', reason: 'process-restarted-during-diary-confirm' } : draft);
  }
  let tail = Promise.resolve();
  let controlTail = Promise.resolve();
  function exclusive(fn) {
    const run = tail.then(async () => { if (disposed) return fail('life-disposed'); return fn(); }, async () => { if (disposed) return fail('life-disposed'); return fn(); });
    tail = run.catch(() => {});
    return run;
  }
  // User controls must not wait behind an activity that may be waiting on an
  // adapter. State mutations are synchronous and always merge into the latest
  // persisted state, so an in-flight activity cannot overwrite a pause/revoke.
  function control(fn) {
    const run = controlTail.then(async () => { if (disposed) return fail('life-disposed'); return fn(); }, async () => { if (disposed) return fail('life-disposed'); return fn(); });
    controlTail = run.catch(() => {});
    return run;
  }
  function mutateState(mutator) {
    const next = clone(state);
    const result = mutator(next);
    next.revision += 1;
    persist(trim(next));
    return result;
  }
  function revokedPermissions(beforePolicy, afterPolicy) {
    const before = new Set(lifePolicyPermissions(beforePolicy));
    const after = new Set(lifePolicyPermissions(afterPolicy));
    return [...before].filter((permission) => !after.has(permission));
  }
  function bumpRevocations(next, permissions) {
    if (permissions.length === 0) return;
    next.permissionRevocations = { ...(next.permissionRevocations ?? {}) };
    for (const permission of permissions) {
      next.permissionRevocations[permission] = (next.permissionRevocations[permission] ?? 0) + 1;
    }
  }
  function actionGuard(permission, baselineRevocations) {
    const baseline = baselineRevocations?.[permission] ?? 0;
    return () => {
      if (disposed) return { ok: false, code: 'life-disposed', reason: 'life-disposed' };
      const current = state.permissionRevocations?.[permission] ?? 0;
      if (current !== baseline || !state.policy
        || !lifePolicyPermissions(state.policy).includes(permission)) {
        return { ok: false, code: 'life-permission-revoked', reason: 'life-permission-revoked', permission };
      }
      if (state.authorization.status === 'off') {
        return { ok: false, code: 'life-revoked', reason: 'life-revoked-during-activity', permission };
      }
      return { ok: true, permission };
    };
  }
  function scopeForPolicy(scopeInput, policy) {
    const ownerId = isRecord(policy?.owner) && nonEmpty(policy.owner.ownerId) ? policy.owner.ownerId : null;
    if (isRecord(scopeInput) && nonEmpty(scopeInput.workspaceId) && nonEmpty(scopeInput.sessionId)) {
      return { workspaceId: scopeInput.workspaceId, sessionId: scopeInput.sessionId, contextAudience: 'owner',
        ...(ownerId ? { ownerId } : {}) };
    }
    if (policy) return { workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: policy.contextAudience ?? 'owner',
      ...(ownerId ? { ownerId } : {}) };
    return null;
  }
  function persist(next) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const stored = ownerEnforced ? { ...next, schemaVersion: LIFE_STATE_STORAGE_VERSION } : next;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(stored, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* original write error is useful */ }
      throw error;
    }
    state = stored;
  }
  function trim(next) {
    if (next.ledger.length > MAX_LEDGER) next.ledger = next.ledger.slice(-MAX_LEDGER);
    if (next.seenEventIds.length > MAX_SEEN) next.seenEventIds = next.seenEventIds.slice(-MAX_SEEN);
    if (next.drafts.length > MAX_DRAFTS) next.drafts = next.drafts.slice(-MAX_DRAFTS);
    if (next.dreams.length > MAX_DREAMS) next.dreams = next.dreams.slice(-MAX_DREAMS);
    if (next.wishes.length > MAX_WISHES) next.wishes = next.wishes.slice(-MAX_WISHES);
    return next;
  }
  function requireState() { return loadError ? fail(loadError) : null; }
  function readScope(scopeInput) {
    if (!isRecord(scopeInput)) return fail('life-scope-required');
    const workspaceId = nonEmpty(scopeInput.workspaceId) ? scopeInput.workspaceId.trim() : null;
    const sessionId = nonEmpty(scopeInput.sessionId) ? scopeInput.sessionId.trim() : null;
    const contextAudience = nonEmpty(scopeInput.contextAudience) ? scopeInput.contextAudience.trim() : 'owner';
    if (!workspaceId || !sessionId) return fail('life-scope-required');
    if (contextAudience !== 'owner') return fail('life-owner-audience-required');
    return { ok: true, scope: { workspaceId, sessionId, contextAudience,
      ...(nonEmpty(scopeInput.ownerId) ? { ownerId: scopeInput.ownerId.trim() } : {}) } };
  }
  function recordChange(next, policy, auth, nowMs) {
    next.lastChange = {
      atUtcMs: nowMs, beforePolicy: clone(next.policy), beforeAuthorization: clone(next.authorization),
      beforeConfigured: next.configured, beforeRevision: next.revision,
    };
    next.policy = clone(policy);
    next.authorization = auth;
    next.configured = true;
  }
  function ownerFromResolved(resolved) {
    if (!resolved || resolved.ok !== true) return null;
    const ownerId = nonEmpty(resolved.individualId) ? resolved.individualId : (nonEmpty(resolved.ownerId) ? resolved.ownerId : null);
    if (!ownerId) return null;
    return {
      ownerId,
      ...(nonEmpty(resolved.channelKey) ? { channelKey: resolved.channelKey } : {}),
      ...(resolved.channelId !== undefined ? { channelId: resolved.channelId ?? null } : {}),
      channelRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
    };
  }
  function sameOwner(stored, current) {
    if (!isRecord(stored) || !isRecord(current) || !nonEmpty(stored.ownerId) || stored.ownerId !== current.ownerId) return false;
    if (Number.isInteger(stored.channelRevision)) {
      if (!Number.isInteger(current.channelRevision)) return false;
      if (stored.channelRevision !== current.channelRevision) return false;
    }
    return true;
  }
  function ownerOfRecord(policy = state.policy) {
    return isRecord(policy?.owner) && nonEmpty(policy.owner.ownerId) ? policy.owner.ownerId : null;
  }
  function recordOwnerMatches(record, ownerId) {
    if (!ownerEnforced) return true;
    return (record?.ownerId ?? null) === (ownerId ?? null);
  }
  async function resolveCurrentOwner(scopeInput) {
    if (!ownerEnforced) return { ok: true, enforced: false, owner: null };
    if (!isRecord(scopeInput) || !nonEmpty(scopeInput.sessionId)) {
      return { ok: false, enforced: true, owner: null, code: 'life-scope-required' };
    }
    try {
      const resolved = await resolveOwner({
        workspaceId: searchable(scopeInput.workspaceId), sessionId: scopeInput.sessionId,
        contextAudience: nonEmpty(scopeInput.contextAudience) ? scopeInput.contextAudience : 'owner',
      });
      if (!resolved || resolved.ok !== true) {
        return { ok: false, enforced: true, owner: null,
          code: typeof resolved?.code === 'string' && resolved.code.trim() ? resolved.code.trim() : 'owner-unresolved' };
      }
      if (nonEmpty(resolved.workspaceId) && nonEmpty(scopeInput.workspaceId)
        && resolved.workspaceId !== scopeInput.workspaceId) {
        return { ok: false, enforced: true, owner: null, code: 'owner-workspace-mismatch' };
      }
      const owner = ownerFromResolved(resolved);
      if (!owner) return { ok: false, enforced: true, owner: null, code: 'owner-required' };
      return { ok: true, enforced: true, owner };
    } catch { return { ok: false, enforced: true, owner: null, code: 'owner-resolution-failed' }; }
  }
  // searchable: value or undefined, never empty string.
  function searchable(value) { return nonEmpty(value) ? value : undefined; }
  function ownerProblem(policy, current) {
    if (!ownerEnforced || !policy) return null;
    if (!ownerOfRecord(policy)) return 'life-owner-authorization-required';
    if (!current || current.ok !== true) return current?.code ?? 'owner-unresolved';
    if (!sameOwner(policy.owner, current.owner)) return 'life-owner-changed';
    return null;
  }
  async function verifyOwner(scopeInput) {
    if (!ownerEnforced) return { ok: true, owner: null };
    const current = await resolveCurrentOwner(scopeInput);
    if (!current.ok) return { ok: false, code: current.code };
    const problem = ownerProblem(state.policy, current);
    if (problem) return { ok: false, code: problem };
    return { ok: true, owner: current.owner };
  }
  async function buildCandidatePolicy(scope, input = {}) {
    const raw = isRecord(input?.policy) ? input.policy : input;
    let routineConfig = null;
    try { const r = await getRoutine(); routineConfig = r?.config ?? r ?? null; } catch { routineConfig = null; }
    const timeZone = raw?.timeZone ?? raw?.schedule?.timeZone ?? routineConfig?.timeZone ?? 'UTC';
    const sleepAt = raw?.sleepAt ?? raw?.schedule?.sleepAt ?? routineConfig?.sleepAt ?? '23:00';
    const wakeAt = raw?.wakeAt ?? raw?.schedule?.wakeAt ?? routineConfig?.wakeAt ?? '07:00';
    const preset = input?.preset ?? raw?.preset ?? null;
    let candidate = {
      ...raw,
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      timeZone, schedule: { timeZone, sleepAt, wakeAt },
    };
    if (preset !== null) {
      const base = presetLifePolicy(preset, scope, { timeZone });
      if (base?.ok === false) return base;
      candidate = {
        ...base,
        ...raw,
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
        mode: raw?.mode ?? preset,
        activities: { ...base.activities, ...(isRecord(raw?.activities) ? raw.activities : {}) },
        context: { ...base.context, ...(isRecord(raw?.context) ? raw.context : {}) },
        schedule: { ...base.schedule, timeZone, sleepAt, wakeAt },
        sleep: { ...base.sleep, ...(isRecord(raw?.sleep) ? raw.sleep : {}) },
      };
    }
    return validateLifePolicy(candidate, scope);
  }
  function prunePreviews() {
    const at = now();
    for (const [id, preview] of previews) if (preview.expiresAtUtcMs <= at) previews.delete(id);
  }
  function budgetNow(policy, atMs) {
    const timeZone = policy?.timeZone ?? 'UTC';
    const dayKey = localDayKey(atMs, timeZone);
    const entries = policy ? state.ledger.filter((entry) => entry.dayKey === dayKey && entry.acted === true) : [];
    const lastAttempt = state.ledger.reduce((best, entry) => !best || entry.atUtcMs > best ? entry.atUtcMs : best, null);
    const lastActivity = state.ledger.filter((entry) => entry.acted === true).reduce((best, entry) => !best || entry.atUtcMs > best ? entry.atUtcMs : best, null);
    return {
      dayKey, activities: entries.length, dailyActivityLimit: policy?.dailyActivityLimit ?? 0,
      remaining: policy ? Math.max(0, policy.dailyActivityLimit - entries.length) : 0,
      lastAttemptAtUtcMs: lastAttempt, lastActivityAtUtcMs: lastActivity,
      modelCalls: 0, modelPath: { enabled: false, reason: 'unpriced-model-budget-required' },
    };
  }
  function summarizeLedger(entry) { return clone(entry); }
  function viewState(scopeInput = null) {
    const bad = requireState(); if (bad) return bad;
    const at = now();
    const scope = scopeInput && isRecord(scopeInput) ? {
      workspaceId: scopeInput.workspaceId, sessionId: scopeInput.sessionId,
      contextAudience: scopeInput.contextAudience ?? 'owner',
      ...(nonEmpty(scopeInput.ownerId) ? { ownerId: scopeInput.ownerId } : {}),
    } : null;
    if (scope && state.policy && (scope.workspaceId !== state.policy.workspaceId || scope.sessionId !== state.policy.sessionId
      || scope.contextAudience !== state.policy.contextAudience
      || (ownerEnforced && ownerOfRecord() && scope.ownerId && scope.ownerId !== ownerOfRecord()))) {
      return {
        ok: true, scope: clone(scope), revision: state.revision, configured: false, phase: 'off',
        authorization: { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null },
        policy: null, permissions: [], budget: { activities: 0, dailyActivityLimit: 0, remaining: 0, modelCalls: 0 },
        lastActivity: null, recent: [], pendingShares: [], drafts: [], dreams: [], wishes: [], lastChange: null,
        nextOpportunity: { source: 'a-heartbeat', known: false }, applicable: false,
      };
    }
    const policy = state.policy;
    const policyOwner = ownerOfRecord();
    let ownerBlock = null;
    if (policy && ownerEnforced) {
      // A legacy ownerless life policy is kept for reauthorization but never
      // shown as the current fish's own activity or executed.
      if (!policyOwner) ownerBlock = 'life-owner-authorization-required';
      else if (scope && !nonEmpty(scope.ownerId)) ownerBlock = 'life-owner-verification-required';
    }
    const visibleOwner = ownerEnforced && !ownerBlock ? policyOwner : null;
    const visible = (record) => !ownerBlock && recordOwnerMatches(record, visibleOwner);
    const budget = ownerBlock ? { activities: 0, dailyActivityLimit: 0, remaining: 0, modelCalls: 0 } : budgetNow(policy, at);
    const phase = loadError ? 'needs-attention' : (ownerBlock ?? state.authorization.status);
    const ledger = ownerBlock ? [] : state.ledger.filter(visible);
    const lastLearning = !ownerBlock && state.lastLearning && visible(state.lastLearning) ? state.lastLearning : null;
    return {
      ok: true, scope: scope ? clone(scope) : null, revision: state.revision, configured: state.configured,
      phase,
      authorization: ownerBlock
        ? { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null }
        : clone(state.authorization),
      ownerRequired: Boolean(ownerBlock), ownerBlockReason: ownerBlock,
      occupiedBy: ownerBlock ? { ownerId: policyOwner ?? null } : null,
      policy: ownerBlock ? null : lifePolicyView(policy),
      permissions: !ownerBlock && policy ? lifePolicyPermissions(policy) : [],
      budget,
      lastActivity: ledger.length ? summarizeLedger(ledger[ledger.length - 1]) : null,
      recent: ledger.slice(-30).map(summarizeLedger),
      pendingShares: (ownerBlock ? [] : state.pendingShares.filter(visible))
        .filter((item) => ['pending', 'delivered'].includes(item.status)).slice(-20).map((item) => ({
        id: item.id, noteId: item.noteId, directionId: item.directionId, topic: item.topic, status: item.status,
        createdAtUtcMs: item.createdAtUtcMs, expiresAtUtcMs: item.expiresAtUtcMs, lastAttempt: item.lastAttempt ? clone(item.lastAttempt) : null,
      })),
      drafts: (ownerBlock ? [] : state.drafts.filter(visible)).slice(-20).map(clone),
      dreams: (ownerBlock ? [] : state.dreams.filter(visible)).slice(-20).map(clone),
      wishes: (ownerBlock ? [] : state.wishes.filter(visible)).slice(-20).map(clone),
      lastLearning: lastLearning ? clone(lastLearning) : null,
      lastChange: !ownerBlock && state.lastChange ? {
        atUtcMs: state.lastChange.atUtcMs, beforeConfigured: state.lastChange.beforeConfigured,
        beforePolicy: state.lastChange.beforePolicy ? lifePolicyView(state.lastChange.beforePolicy) : null,
        beforeStatus: state.lastChange.beforeAuthorization?.status ?? 'off',
      } : null,
      nextOpportunity: { source: 'a-heartbeat', known: false },
      capabilities: { manualView: true, manualDiary: true, ownScheduler: false, automaticModelCalls: false, externalDelivery: false },
    };
  }
  async function previewPolicy(scopeInput, input = {}) {
    prunePreviews();
    {
      const bad = requireState(); if (bad) return bad;
      if (disposed) return fail('life-disposed');
      const scope = readScope(scopeInput); if (!scope.ok) return scope;
      const checked = await buildCandidatePolicy(scope.scope, input); if (!checked.ok) return checked;
      let currentOwner = { ok: true, enforced: false, owner: null };
      if (ownerEnforced) {
        currentOwner = await resolveCurrentOwner(scope.scope);
        if (!currentOwner.ok) return fail(currentOwner.code);
        // One life policy exists at a time. A different fish's policy is never
        // silently overwritten; legacy ownerless policies may be reauthorized.
        if (state.policy && ownerOfRecord() && ownerOfRecord() !== currentOwner.owner.ownerId) {
          return fail('life-owner-policy-conflict', { occupiedBy: { ownerId: ownerOfRecord() ?? null } });
        }
      }
      const nowMs = now();
      const previewId = idOf('lifeprev'); const confirmationToken = crypto.randomBytes(24).toString('base64url');
      const expiresAtUtcMs = nowMs + LIFE_PREVIEW_TTL_MS;
      const preset = input?.preset ?? input?.policy?.preset ?? null;
      const policy = { ...checked.policy, ...(ownerEnforced ? { owner: clone(currentOwner.owner) } : {}) };
      previews.set(previewId, {
        previewId, confirmationToken, expiresAtUtcMs, scope: scope.scope, policy,
        ...(ownerEnforced ? { owner: clone(currentOwner.owner) } : {}),
        baseAuthorizationVersion: state.authorization.version, basePolicy: clone(state.policy),
        baseRevision: state.revision, preset, createdAtUtcMs: nowMs,
      });
      const prerequisite = [];
      if (policy.activities.share) prerequisite.push('g-proactive-active-required');
      if (policy.activities.learning) prerequisite.push('confirmed-j-learning-direction-required');
      if (policy.activities.diaryDraft) prerequisite.push('diary-confirm-required-before-f-entry');
      if (policy.activities.dream) prerequisite.push('dream-is-simulation-not-fact');
      const diff = lifePolicyDiff(state.policy, policy);
      return {
        ok: true, previewId, confirmationToken, expiresAtUtcMs,
        preview: {
          scope: scope.scope, policy: lifePolicyView(policy), permissions: lifePolicyPermissions(policy), diff,
          prerequisites: prerequisite, preset, before: state.policy ? lifePolicyView(state.policy) : null,
          authorizationWillBe: 'active', written: false, grants: [], note: 'Preset is only a preview; applying requires this explicit confirmation.',
        },
      };
    }
  }

  /**
   * Read-only review source for B's explicit "save this life dream" action.
   * The life policy is session-scoped, so this deliberately exposes only the
   * same owner scope it already uses; a copy saved by B becomes independent.
   */
  function dreamsForReview(scopeInput) {
    const bad = requireState(); if (bad) return bad;
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    if (ownerEnforced && (!ownerOfRecord() || scope.scope.ownerId !== ownerOfRecord())) {
      return { ok: true, available: false, reason: 'life-owner-verification-required', dreams: [], count: 0 };
    }
    const policy = state.policy;
    if (!policy || policy.workspaceId !== scope.scope.workspaceId
      || policy.sessionId !== scope.scope.sessionId
      || (policy.contextAudience ?? 'owner') !== scope.scope.contextAudience) {
      return { ok: true, available: false, reason: 'life-scope-mismatch', dreams: [], count: 0 };
    }
    // B's owner-isolated loadLifeDreams requires each life dream to carry the
    // fish ownerId. Only dreams attributed to the verified policy owner leave
    // this review source; legacy unattributed dreams are not claimed.
    const dreams = state.dreams
      .filter((dream) => !ownerEnforced || (dream.ownerId ?? null) === ownerOfRecord())
      .map((dream) => ({ ...clone(dream), ...(ownerEnforced ? { ownerId: ownerOfRecord() } : {}) }));
    return {
      ok: true, available: true, simulated: true, dreams, count: dreams.length,
    };
  }

  /**
   * Read-only observation of an existing life opportunity for D's plan link.
   * This never consumes, creates or replays an opportunity; it only returns a
   * stored ledger entry in the same configured owner scope.
   */
  function activityForReview(scopeInput, refInput = {}) {
    const bad = requireState(); if (bad) return bad;
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    if (ownerEnforced && (!ownerOfRecord() || scope.scope.ownerId !== ownerOfRecord())) {
      return { ok: false, code: 'life-entry-unavailable', found: false };
    }
    const policy = state.policy;
    if (!policy || policy.workspaceId !== scope.scope.workspaceId
      || policy.sessionId !== scope.scope.sessionId
      || (policy.contextAudience ?? 'owner') !== scope.scope.contextAudience) {
      return { ok: false, code: 'life-entry-unavailable', found: false };
    }
    const entryId = nonEmpty(refInput?.entryId ?? refInput?.lifeEntryId ?? refInput?.lifeId)
      ? String(refInput.entryId ?? refInput.lifeEntryId ?? refInput.lifeId) : null;
    const eventId = nonEmpty(refInput?.eventId ?? refInput?.lifeEventId ?? refInput?.sourceEventId)
      ? String(refInput.eventId ?? refInput.lifeEventId ?? refInput.sourceEventId) : null;
    if (!entryId && !eventId) return { ok: false, code: 'life-entry-unavailable', found: false };
    const entry = state.ledger.find((item) => (entryId && item.id === entryId)
      || (eventId && item.eventId === eventId));
    if (!entry) return { ok: true, found: false, code: 'life-entry-not-found', entries: [] };
    return {
      ok: true, found: true,
      entry: { ...clone(entry), workspaceId: scope.scope.workspaceId, sessionId: scope.scope.sessionId },
    };
  }
  async function previewWishText(scopeInput, { text } = {}) {
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    let routineConfig = null;
    try { const routine = await getRoutine(); routineConfig = routine?.config ?? routine ?? null; } catch { routineConfig = null; }
    const parsed = parseLifeWishText(text, scope.scope, {
      timeZone: routineConfig?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
    });
    if (!parsed.ok) return parsed;
    const preview = await previewPolicy(scopeInput, { policy: parsed.policy });
    return preview.ok ? { ...preview, interpretation: { kind: parsed.interpretation, matched: parsed.matched } } : preview;
  }
  function cancelPreview(scopeInput, previewId) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad;
      if (!nonEmpty(previewId) || !previews.has(previewId)) return fail('life-preview-not-found');
      const preview = previews.get(previewId);
      if (!preview.scope || (scopeInput?.workspaceId && preview.scope.workspaceId !== scopeInput.workspaceId)) return fail('target-scope-mismatch');
      previews.delete(previewId);
      return { ok: true, cancelled: true, written: false };
    });
  }
  async function applyPolicyPreview(scopeInput, { previewId, confirmationToken, confirm } = {}) {
    prunePreviews();
    return control(async () => {
      const bad = requireState(); if (bad) return bad;
      if (confirm !== true) return fail('life-confirm-required');
      const preview = previews.get(previewId);
      if (!preview) return fail('life-preview-not-found');
      if (preview.expiresAtUtcMs <= now()) { previews.delete(previewId); return fail('life-preview-expired'); }
      if (confirmationToken !== preview.confirmationToken) return fail('life-preview-token-invalid');
      if (scopeInput && (preview.scope.workspaceId !== scopeInput.workspaceId || preview.scope.sessionId !== scopeInput.sessionId
        || preview.scope.contextAudience !== (scopeInput.contextAudience ?? 'owner'))) return fail('target-scope-mismatch');
      let currentOwner = { ok: true, enforced: false, owner: null };
      if (ownerEnforced) {
        currentOwner = await resolveCurrentOwner(scopeInput ?? preview.scope);
        if (!currentOwner.ok) return fail(currentOwner.code);
        if (!preview.owner || !sameOwner(preview.owner, currentOwner.owner)) return fail('life-owner-changed');
        if (state.policy && ownerOfRecord() && ownerOfRecord() !== currentOwner.owner.ownerId) {
          return fail('life-owner-policy-conflict', { occupiedBy: { ownerId: ownerOfRecord() ?? null } });
        }
      }
      if (preview.baseAuthorizationVersion !== state.authorization.version
        || JSON.stringify(preview.basePolicy ?? null) !== JSON.stringify(state.policy ?? null)) {
        return fail('life-preview-stale', { requiresRepreview: true });
      }
      const nowMs = now();
      const next = trim(clone(state));
      const beforePolicy = state.policy;
      const beforeShare = state.policy?.activities?.share === true;
      const afterShare = preview.policy.activities.share === true;
      bumpRevocations(next, revokedPermissions(beforePolicy, preview.policy));
      recordChange(next, { ...clone(preview.policy),
        ...(ownerEnforced ? { owner: clone(currentOwner.owner) } : {}) },
      newAuthorization(state.authorization, 'active', nowMs), nowMs);
      next.revision += 1;
      persist(next);
      previews.delete(previewId);
      const withdrawn = beforeShare && !afterShare ? await withdrawAllShares(preview.scope, 'share-permission-revoked') : [];
      return { ok: true, phase: 'active', withdrawnShareEventIds: withdrawn, view: viewState(preview.scope) };
    });
  }
  async function withdrawAllShares(scope, reason, ownerId = null) {
    const targetOwner = ownerEnforced ? (nonEmpty(ownerId) ? ownerId : (nonEmpty(scope?.ownerId) ? scope.ownerId : ownerOfRecord())) : null;
    const targets = state.pendingShares.filter((item) => ['pending', 'delivered'].includes(item.status)
      && recordOwnerMatches(item, targetOwner)).map(clone);
    if (targets.length === 0) return [];
    const marked = [];
    const at = now();
    try {
      mutateState((next) => {
        for (const item of targets) {
          const target = next.pendingShares.find((share) => share.id === item.id);
          if (!target || !['pending', 'delivered'].includes(target.status)) continue;
          target.status = 'withdrawn'; target.reason = reason; target.invalidatedAtUtcMs = at;
          marked.push(clone(target));
        }
      });
    } catch { return []; }
    for (const target of marked) {
      try { await withdrawShare(scope, target, reason); } catch { /* G will still hide on its own policy; the local revocation is already durable. */ }
    }
    return marked.map((target) => target.eventId);
  }
  /**
   * Contact stop hook: withdraw pending/delivered life share candidates while
   * leaving learning, policy and heartbeat untouched. Bindings and G state are
   * still revalidated by the caller before this runs.
   */
  async function withdrawPendingShares(scopeInput, reason = 'contact-stopped') {
    if (disposed) return fail('life-disposed');
    const bad = requireState(); if (bad) return bad;
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    const owner = await verifyOwner(scope.scope); if (!owner.ok) return fail(owner.code);
    return exclusive(async () => {
      const withdrawn = await withdrawAllShares(scope.scope, reason, ownerEnforced ? ownerOfRecord() : null);
      return { ok: true, withdrawnEventIds: withdrawn, count: withdrawn.length, learningPreserved: true };
    });
  }
  async function pause(scopeInput, { confirm } = {}) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      if (state.authorization.status !== 'active') return fail('life-not-active');
      const next = clone(state); next.authorization = newAuthorization(state.authorization, 'paused', now()); next.revision += 1; persist(next);
      return { ok: true, phase: 'paused', view: viewState(scopeInput) };
    });
  }
  async function resume(scopeInput, { confirm } = {}) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      const owner = await verifyOwner(isRecord(scopeInput) && nonEmpty(scopeInput.sessionId) ? scopeInput : state.policy);
      if (!owner.ok) return fail(owner.code);
      if (state.authorization.status !== 'paused' || !state.policy) return fail('life-not-paused');
      const next = clone(state); next.authorization = newAuthorization(state.authorization, 'active', now()); next.revision += 1; persist(next);
      return { ok: true, phase: 'active', view: viewState(scopeInput) };
    });
  }
  async function cancel(scopeInput, { confirm } = {}) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      if (state.authorization.status === 'off' && !state.policy) return { ok: true, phase: 'off', noChange: true, view: viewState(scopeInput) };
      const nowMs = now();
      const next = clone(state);
      next.lastChange = { atUtcMs: nowMs, beforePolicy: clone(state.policy), beforeAuthorization: clone(state.authorization),
        beforeConfigured: state.configured, beforeRevision: state.revision };
      bumpRevocations(next, lifePolicyPermissions(state.policy));
      next.policy = null; next.authorization = newAuthorization(state.authorization, 'off', nowMs); next.configured = true; next.revision += 1;
      persist(next);
      const withdrawn = await withdrawAllShares(scopeForPolicy(scopeInput, state.lastChange.beforePolicy), 'life-disabled');
      return { ok: true, phase: 'off', withdrawnShareEventIds: withdrawn, view: viewState(scopeInput) };
    });
  }
  async function undoLastChange(scopeInput, { confirm } = {}) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      const change = state.lastChange; if (!change) return fail('life-nothing-to-undo');
      const beforePolicy = state.policy;
      const beforeShare = beforePolicy?.activities?.share === true;
      const restoredPolicy = change.beforePolicy ? clone(change.beforePolicy) : null;
      const restoredStatus = change.beforeAuthorization?.status ?? 'off';
      if (ownerEnforced) {
        const current = await resolveCurrentOwner(isRecord(scopeInput) && nonEmpty(scopeInput.sessionId)
          ? scopeInput : restoredPolicy);
        if (!current.ok) return fail(current.code);
        if (restoredPolicy && !sameOwner(restoredPolicy.owner, current.owner)) return fail('life-owner-changed');
        if (state.policy && ownerOfRecord() && ownerOfRecord() !== current.owner.ownerId) {
          return fail('life-owner-policy-conflict', { occupiedBy: { ownerId: ownerOfRecord() ?? null } });
        }
      }
      const next = clone(state);
      bumpRevocations(next, revokedPermissions(beforePolicy, restoredPolicy));
      next.policy = restoredPolicy;
      next.authorization = newAuthorization(state.authorization, restoredStatus, now());
      next.configured = change.beforeConfigured;
      next.lastChange = null; next.revision += 1;
      persist(next);
      const shareRevoked = beforeShare && restoredPolicy?.activities?.share !== true;
      const withdrawn = shareRevoked
        ? await withdrawAllShares(scopeForPolicy(scopeInput, beforePolicy ?? restoredPolicy), restoredStatus === 'off' ? 'life-disabled' : 'share-permission-revoked')
        : [];
      return { ok: true, restored: true, phase: next.authorization.status, withdrawnShareEventIds: withdrawn, view: viewState(scopeInput) };
    });
  }
  async function proposeWish(scopeInput, input = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      const scope = readScope(scopeInput); if (!scope.ok) return scope;
      const checked = await buildCandidatePolicy(scope.scope, input); if (!checked.ok) return checked;
      if (ownerEnforced) {
        const current = await resolveCurrentOwner(scope.scope);
        if (!current.ok) return fail(current.code);
        if (state.policy && ownerOfRecord() && ownerOfRecord() !== current.owner.ownerId) {
          return fail('life-owner-policy-conflict', { occupiedBy: { ownerId: ownerOfRecord() ?? null } });
        }
        checked.policy.owner = clone(current.owner);
      }
      const nowMs = now();
      const wish = {
        id: idOf('lifewish'), source: input?.source === 'user' ? 'user' : 'agent', status: 'pending',
        ownerId: ownerOfRecord(),
        reason: typeof input?.reason === 'string' ? input.reason.trim().slice(0, 500) : null,
        policy: checked.policy, permissions: lifePolicyPermissions(checked.policy),
        createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs, deferredUntilUtcMs: null,
      };
      const next = clone(state); next.wishes.push(wish); next.revision += 1; persist(trim(next));
      return { ok: true, wish: clone(wish), written: 'pending-wish-only', authorized: false };
    });
  }
  async function wishDecide(scopeInput, { wishId, decision, modifications, confirm, deferUntilUtcMs } = {}) {
    return control(async () => {
      const bad = requireState(); if (bad) return bad;
      const next = clone(state); const wish = next.wishes.find((item) => item.id === wishId);
      if (!wish || wish.status !== 'pending') return fail('life-wish-not-pending');
      if (wish.policy.workspaceId !== scopeInput?.workspaceId || wish.policy.sessionId !== scopeInput?.sessionId) return fail('target-scope-mismatch');
      if (ownerEnforced) {
        const current = await resolveCurrentOwner(isRecord(scopeInput) ? scopeInput : wish.policy);
        if (!current.ok) return fail(current.code);
        if ((wish.ownerId ?? wish.policy?.owner?.ownerId ?? null) !== current.owner.ownerId) return fail('life-owner-changed');
        if (state.policy && ownerOfRecord() && ownerOfRecord() !== current.owner.ownerId) {
          return fail('life-owner-policy-conflict', { occupiedBy: { ownerId: ownerOfRecord() ?? null } });
        }
      }
      const nowMs = now();
      if (decision === 'reject') {
        wish.status = 'rejected'; wish.updatedAtUtcMs = nowMs; next.revision += 1; persist(trim(next));
        return { ok: true, decision: 'rejected', authorized: false, view: viewState(scopeInput) };
      }
      if (decision === 'defer') {
        const until = Number.isFinite(deferUntilUtcMs) ? deferUntilUtcMs : nowMs + 60 * 60 * 1000;
        if (until <= nowMs) return fail('life-defer-time-invalid');
        wish.status = 'deferred'; wish.deferredUntilUtcMs = until; wish.updatedAtUtcMs = nowMs; next.revision += 1; persist(trim(next));
        return { ok: true, decision: 'deferred', authorized: false, untilUtcMs: until, view: viewState(scopeInput) };
      }
      if (decision !== 'approve') return fail('life-wish-decision-invalid');
      if (confirm !== true) return fail('life-confirm-required');
      let candidate = wish.policy;
      if (modifications !== undefined) {
        const merged = isRecord(modifications?.policy) ? modifications.policy : modifications;
        const base = { ...wish.policy, ...merged,
          activities: { ...wish.policy.activities, ...(isRecord(merged?.activities) ? merged.activities : {}) },
          context: { ...wish.policy.context, ...(isRecord(merged?.context) ? merged.context : {}) },
          sleep: { ...wish.policy.sleep, ...(isRecord(merged?.sleep) ? merged.sleep : {}) },
          schedule: { ...wish.policy.schedule, ...(isRecord(merged?.schedule) ? merged.schedule : {}) } };
        const checked = validateLifePolicy(base, wish.policy); if (!checked.ok) return checked;
        candidate = { ...checked.policy, ...(wish.policy.owner ? { owner: clone(wish.policy.owner) } : {}) };
      }
      if (ownerEnforced && !candidate.owner) {
        const current = await resolveCurrentOwner(isRecord(scopeInput) ? scopeInput : wish.policy);
        if (!current.ok) return fail(current.code);
        candidate = { ...candidate, owner: clone(current.owner) };
      }
      bumpRevocations(next, revokedPermissions(state.policy, candidate));
      recordChange(next, candidate, newAuthorization(state.authorization, 'active', nowMs), nowMs);
      wish.status = 'approved'; wish.policy = clone(candidate); wish.permissions = lifePolicyPermissions(candidate); wish.updatedAtUtcMs = nowMs;
      next.revision += 1; persist(trim(next));
      const beforeShare = state.policy?.activities?.share === true; const afterShare = candidate.activities.share === true;
      const withdrawn = beforeShare && !afterShare ? await withdrawAllShares(wish.policy, 'share-permission-revoked') : [];
      return { ok: true, decision: 'approved', authorized: true, withdrawnShareEventIds: withdrawn, view: viewState(scopeInput) };
    });
  }
  function queueShare(next, learning, policy, atUtcMs) {
    if (!policy.activities.share || !learning?.noteId || !(learning.sourceCount > 0)) return null;
    const existing = next.pendingShares.find((item) => item.noteId === learning.noteId && item.status === 'pending');
    if (existing) return existing;
    const share = {
      id: idOf('life-share'), eventId: `life-share_${crypto.randomBytes(9).toString('hex')}`,
      ownerId: ownerEnforced ? ownerOfRecord(policy) : null,
      noteId: learning.noteId, directionId: learning.directionId, topic: learning.topic, title: learning.title,
      sourceIds: [...learning.sourceIds], sourceCount: learning.sourceCount, summary: learning.summary,
      status: 'pending', createdAtUtcMs: atUtcMs, expiresAtUtcMs: atUtcMs + LIFE_SHARE_TTL_MS, lastAttempt: null,
    };
    next.pendingShares.push(share);
    return share;
  }
  async function attemptShare(scope, share, atUtcMs, trigger, eventId, { appendLedger = true, canCommit = null } = {}) {
    const check = () => {
      if (typeof canCommit !== 'function') return { ok: true };
      try {
        const result = canCommit();
        if (result === true) return { ok: true };
        if (result && typeof result === 'object') return result;
        return { ok: false, reason: 'life-authorization-revoked' };
      } catch { return { ok: false, reason: 'life-permission-check-failed' }; }
    };
    const revoked = (gate, extra = {}) => ({
      ok: true, delivered: false, revoked: true, reason: gate?.reason ?? 'life-authorization-revoked', code: gate?.code ?? 'life-permission-revoked', ...extra,
    });
    let gate = check();
    if (!gate.ok) return revoked(gate);
    const checked = await validateShare(scope, share).catch(() => ({ ok: false, code: 'share-validation-failed' }));
    gate = check();
    if (!gate.ok) return revoked(gate);
    if (!checked.ok) {
      const reason = checked.code ?? 'share-source-invalid';
      try {
        mutateState((next) => {
          const target = next.pendingShares.find((item) => item.id === share.id);
          if (target) { target.status = reason === 'source-revoked' ? 'withdrawn' : 'invalid'; target.reason = reason; target.invalidatedAtUtcMs = atUtcMs; }
          if (appendLedger) next.ledger.push({ id: idOf('lifelog'), ownerId: ownerEnforced ? ownerOfRecord() : null,
            atUtcMs, dayKey: localDayKey(atUtcMs, state.policy?.timeZone ?? 'UTC'),
            eventId, trigger, kind: 'share', reason, outcome: 'skipped', status: 'complete', acted: false, details: { shareId: share.id, noteId: share.noteId } });
        });
      } catch { return fail('life-persist-failed'); }
      try { await withdrawShare(scope, share); } catch { /* keep the local revocation record even if G is unavailable */ }
      return { ok: true, delivered: false, reason, withdrawn: true };
    }
    const result = await submitShare(scope, share, { atUtcMs, trigger, canCommit }).catch((error) => fail('g-share-failed', { detail: String(error?.message ?? error) }));
    gate = check();
    if (!gate.ok) {
      return revoked(gate, {
        decision: result?.decision ?? null,
        externalDelivery: result?.delivered === true ? 'delivered-before-revocation' : (result?.delivered === false ? 'not-delivered' : 'unknown'),
        reminderId: result?.reminderId ?? null,
      });
    }
    const now = clone(state);
    const target = now.pendingShares.find((item) => item.id === share.id);
    const outcome = result?.ok === true && result.delivered === true ? 'delivered' : (result?.decision?.outcome ?? null);
    const reason = result?.reason ?? result?.decision?.reason ?? result?.code ?? 'share-deferred';
    if (target && target.status === 'pending') {
      target.lastAttempt = { atUtcMs, outcome: outcome ?? 'deferred', reason, delivered: outcome === 'delivered' };
      if (outcome === 'delivered') { target.status = 'delivered'; target.deliveredAtUtcMs = atUtcMs; target.reminderId = result.reminderId ?? null; }
      else if (outcome === 'drop' || outcome === 'block' || result?.terminal === true) { target.status = 'closed'; target.reason = reason; target.closedAtUtcMs = atUtcMs; }
    }
    const acted = outcome === 'delivered';
    if (appendLedger) now.ledger.push({ id: idOf('lifelog'), ownerId: ownerEnforced ? ownerOfRecord() : null,
      atUtcMs, dayKey: localDayKey(atUtcMs, state.policy?.timeZone ?? 'UTC'),
      eventId, trigger, kind: 'share', reason, outcome: acted ? 'completed' : 'skipped', status: 'complete', acted,
      details: { shareId: share.id, noteId: share.noteId, delivered: acted, decision: result?.decision ?? null } });
    now.revision += 1;
    try { persist(trim(now)); } catch { return fail('life-persist-failed', { sideEffect: 'share-attempted' }); }
    return { ok: true, delivered: acted, outcome, reason, decision: result?.decision ?? null, reminderId: result?.reminderId ?? null };
  }
  async function reconcileShares(scopeInput, { atUtcMs = null } = {}) {
    if (disposed) return fail('life-disposed');
    const bad = requireState(); if (bad) return bad;
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    const owner = await verifyOwner(scope.scope); if (!owner.ok) return fail(owner.code);
    const ownerId = ownerEnforced ? ownerOfRecord() : null;
    return exclusive(async () => {
      const at = Number.isFinite(atUtcMs) ? atUtcMs : now();
      const activeIds = state.pendingShares.filter((item) => ['pending', 'delivered'].includes(item.status)
        && recordOwnerMatches(item, ownerId)).map((item) => item.id);
      if (activeIds.length === 0) return { ok: true, changed: 0, invalidated: [], expired: [] };
      const invalidated = []; const expired = []; let changed = 0;
      for (const id of activeIds) {
        const item = state.pendingShares.find((x) => x.id === id);
        if (!item || !['pending', 'delivered'].includes(item.status)) continue;
        if (item.status === 'pending' && item.expiresAtUtcMs <= at) {
          let eventId = null;
          mutateState((next) => {
            const target = next.pendingShares.find((x) => x.id === id);
            if (!target || target.status !== 'pending' || target.expiresAtUtcMs > at) return;
            target.status = 'expired'; target.reason = 'share-window-expired'; target.closedAtUtcMs = at;
            eventId = target.eventId;
          });
          if (eventId) { changed += 1; expired.push(eventId); }
          continue;
        }
        const valid = await validateShare(scope.scope, item).catch(() => ({ ok: false, code: 'share-validation-failed' }));
        const latest = state.pendingShares.find((x) => x.id === id);
        if (!latest || !['pending', 'delivered'].includes(latest.status)) continue;
        if (!valid.ok) {
          let eventId = null;
          mutateState((next) => {
            const target = next.pendingShares.find((x) => x.id === id);
            if (!target || !['pending', 'delivered'].includes(target.status)) return;
            target.status = 'withdrawn'; target.reason = valid.code ?? 'share-source-invalid'; target.invalidatedAtUtcMs = at;
            eventId = target.eventId;
          });
          if (eventId) {
            changed += 1; invalidated.push(eventId);
            const target = state.pendingShares.find((x) => x.id === id) ?? latest;
            try { await withdrawShare(scope.scope, target); } catch { /* local record still protects */ }
          }
        }
      }
      return { ok: true, changed, invalidated, expired };
    });
  }
  function directionCandidates(items, policy, scope) {
    return (Array.isArray(items) ? items : []).filter((item) => item && item.status === 'active'
      && item.workspaceId === scope.workspaceId && (!item.sessionId || item.sessionId === scope.sessionId));
  }
  async function runHeartbeat(scope, eventId, atUtcMs, planEntryId) {
    const policy = clone(state.policy);
    const recordOwner = ownerEnforced ? ownerOfRecord(policy) : null;
    const scopeOwner = { ...scope, contextAudience: 'owner', ...(recordOwner ? { ownerId: recordOwner } : {}) };
    const ownerNow = async () => {
      if (!ownerEnforced) return { ok: true };
      const current = await resolveCurrentOwner(scopeOwner);
      if (!current.ok) return { ok: false, reason: current.code };
      if (!sameOwner(state.policy?.owner, current.owner)) return { ok: false, reason: 'life-owner-changed' };
      return { ok: true };
    };
    const initialAuthorizationVersion = state.authorization.version;
    const initialPolicyJson = JSON.stringify(state.policy);
    const initialRevocations = clone(state.permissionRevocations ?? {});
    const guardFor = (permission) => actionGuard(permission, initialRevocations);
    // Read only what the user explicitly allowed. No H/I content is copied to the ledger.
    let agentEnergy = null; let contextSummary = null;
    if (policy.context.agentMood) {
      const moodGuard = guardFor('c:agent-mood-read');
      if (moodGuard().ok) {
        const mood = await readAgentMood(scopeOwner).catch(() => ({ ok: false }));
        if (moodGuard().ok && mood?.ok && Number.isFinite(mood.state?.energy)) agentEnergy = mood.state.energy;
      }
    }
    if (policy.context.memorySummary || policy.context.personaSummary) {
      const memoryGuard = policy.context.memorySummary ? guardFor('h:summary-read') : null;
      const personaGuard = policy.context.personaSummary ? guardFor('i:summary-read') : null;
      if ((!memoryGuard || memoryGuard().ok) && (!personaGuard || personaGuard().ok)) {
        const summary = await readContextSummary(scopeOwner, { memory: policy.context.memorySummary, persona: policy.context.personaSummary }).catch(() => null);
        if ((!memoryGuard || memoryGuard().ok) && (!personaGuard || personaGuard().ok)) contextSummary = summary;
      }
    }
    let sleep = { ok: false, code: 'sleep-state-unavailable' };
    try {
      const routine = await getRoutine(); const rconfig = routine?.config ?? routine ?? null;
      sleep = lifeSleepAt(policy, rconfig, atUtcMs);
    } catch { sleep = { ok: false, code: 'sleep-state-unavailable' }; }
    const asleep = sleep.ok === true && sleep.inSleep === true;
    const budget = budgetNow(policy, atUtcMs);
    const lastActed = budget.lastActivityAtUtcMs;
    const cooldownBlocked = Number.isFinite(lastActed) && atUtcMs - lastActed < policy.minIntervalMs;
    const dailyBlocked = budget.activities >= policy.dailyActivityLimit;
    const sleepIntervalBlocked = asleep && policy.sleep.during === 'low-frequency' && Number.isFinite(lastActed)
      && atUtcMs - lastActed < policy.sleep.minIntervalMs;
    let directions = [];
    if (policy.activities.learning) {
      const learningGuard = guardFor('j:learning');
      if (learningGuard().ok) {
        const learningList = await listLearningDirections(scopeOwner).catch(() => ({ ok: false, items: [] }));
        if (learningGuard().ok) directions = directionCandidates(learningList?.items ?? [], policy, scopeOwner);
      }
    }
    let diaryEntries = [];
    if (policy.activities.review) {
      const diaryGuard = guardFor('f:review');
      if (diaryGuard().ok) {
        const diary = await readDiary(scopeOwner).catch(() => ({ ok: false, entries: [] }));
        if (diaryGuard().ok) diaryEntries = diary?.ok && Array.isArray(diary.entries) ? diary.entries : [];
      }
    }
    const dayKey = localDayKey(atUtcMs, policy.timeZone);
    const draftToday = state.drafts.some((draft) => draft.status === 'draft' && localDayKey(draft.createdAtUtcMs, policy.timeZone) === dayKey);
    const pendingShare = state.pendingShares.find((share) => share.status === 'pending' && share.expiresAtUtcMs > atUtcMs
      && recordOwnerMatches(share, recordOwner));
    const ownerLastLearning = state.lastLearning && recordOwnerMatches(state.lastLearning, recordOwner) ? state.lastLearning : null;
    let choice = { kind: 'quiet', reason: 'not-evaluated' };
    if (policy.sleep.during === 'stop' && asleep) choice = { kind: 'rest', reason: 'sleep-stop' };
    else if (cooldownBlocked) choice = { kind: 'quiet', reason: 'cooldown' };
    else if (dailyBlocked) choice = { kind: 'quiet', reason: 'daily-limit' };
    else if (sleepIntervalBlocked) choice = { kind: 'quiet', reason: 'sleep-low-frequency-cooldown' };
    else {
      // If the last activity was learning and that exact confirmed direction still exists, continue it.
      let preferred = directions[0] ?? null;
      if (ownerLastLearning?.directionId) {
        const continueDirection = directions.find((item) => item.id === ownerLastLearning.directionId);
        if (continueDirection) preferred = continueDirection;
      }
      const learningAvailable = Boolean(preferred);
      const reviewAvailable = diaryEntries.length > 0;
      const draftAvailable = Boolean(ownerLastLearning?.noteId) && !draftToday;
      const lastKind = [...state.ledger].reverse().find((entry) => entry.acted === true
        && recordOwnerMatches(entry, recordOwner))?.kind ?? null;
      choice = chooseLifeActivity({ policy, asleep, agentEnergy, learningAvailable, reviewAvailable, draftAvailable,
        sharePending: Boolean(pendingShare), hasDraftToday: draftToday, lastKind });
      if (choice.kind === 'learning' && preferred) choice.direction = preferred;
      if (choice.kind === 'learning' && ownerLastLearning?.directionId === preferred.id) choice.continueLast = true;
    }
    const ownerBeforeStart = await ownerNow();
    const preCheck = (() => {
      if (!ownerBeforeStart.ok) return { ok: false, abort: 'revoked', reason: ownerBeforeStart.reason ?? 'life-owner-changed' };
      if (disposed) return { ok: false, abort: 'revoked', reason: 'life-disposed' };
      if (state.authorization.status === 'paused') return { ok: false, abort: 'paused', reason: 'life-paused-before-activity' };
      if (state.authorization.status !== 'active' || !state.policy) return { ok: false, abort: 'revoked', reason: 'life-revoked-before-activity' };
      if (state.authorization.version !== initialAuthorizationVersion
        || JSON.stringify(state.policy) !== initialPolicyJson) {
        return { ok: false, abort: 'changed', reason: 'life-authorization-changed-before-activity' };
      }
      for (const permission of lifePolicyPermissions(JSON.parse(initialPolicyJson))) {
        if ((state.permissionRevocations?.[permission] ?? 0) !== (initialRevocations?.[permission] ?? 0)) {
          return { ok: false, abort: 'revoked', reason: 'life-permission-revoked' };
        }
      }
      return { ok: true };
    })();
    let preAborted = null; let revoked = false; let revocationReason = null; let committedWithRevoked = false;
    let result = { ok: true, status: 'completed' }; let acted = false; let details = {};
    let learningRecord = null; let shareCandidate = null;
    if (preCheck.ok) {
      // Mark the opportunity started before any side effect.
      mutateState((next) => {
        const entry = next.ledger.find((item) => item.id === planEntryId);
        if (entry) { entry.status = 'started'; entry.outcome = 'in-progress'; entry.kind = choice.kind; entry.reason = choice.reason; }
      });
      if (choice.kind === 'quiet' || choice.kind === 'rest') {
        result = { ok: true, status: choice.kind }; acted = false;
      } else if (choice.kind === 'learning') {
        const direction = choice.direction; const guard = guardFor('j:learning');
        if (!direction) result = fail('j-direction-unavailable');
        else {
          const before = guard();
          const ownerBeforeLearning = await ownerNow();
          if (!before.ok || !ownerBeforeLearning.ok) {
            revoked = true;
            revocationReason = !ownerBeforeLearning.ok ? ownerBeforeLearning.reason : before.reason;
            result = { ok: true, status: 'aborted', reason: revocationReason };
          } else {
            result = await runLearning(scopeOwner, { directionId: direction.id, eventId: `life:${eventId}`, atUtcMs, trigger: 'autonomous-life', canCommit: guard })
              .catch((e) => fail('j-learning-failed', { detail: String(e?.message ?? e) }));
            const after = guard();
            const ownerAfterLearning = await ownerNow();
            if (result?.ok && result.status === 'completed' && result.noteId) {
              acted = true;
              const evidence = Array.isArray(result.evidence) ? result.evidence : [];
              learningRecord = {
                ownerId: recordOwner,
                directionId: direction.id, topic: direction.topic, noteId: result.noteId,
                sourceCount: Number.isFinite(result.sourceCount) ? result.sourceCount : evidence.length,
                sourceIds: [...new Set(evidence.map((item) => item.sourceId).filter((id) => typeof id === 'string'))],
                sources: evidence.slice(0, 8).map((item) => ({ sourceId: item.sourceId ?? null, title: item.title ?? null, version: item.version ?? null, locator: item.locator ?? null })),
                title: `${direction.topic} 学习记录`, summary: evidence.length ? `查阅了 ${evidence.length} 处来源（${[...new Set(evidence.map((item) => item.title).filter(Boolean))].slice(0, 3).join('、')}）` : '记录了本地学习步骤',
                atUtcMs,
              };
              details = { directionId: direction.id, noteId: result.noteId, runId: result.runId ?? null, sourceCount: learningRecord.sourceCount, sources: learningRecord.sources, continued: choice.continueLast === true };
              if (!after.ok || !ownerAfterLearning.ok) {
                committedWithRevoked = true; revoked = true;
                revocationReason = !ownerAfterLearning.ok ? ownerAfterLearning.reason : after.reason;
                details.revokedAfterCommit = true;
              }
            } else {
              details = { directionId: direction.id, status: result?.status ?? 'failed', code: result?.code ?? null, reason: result?.reason ?? null, runId: result?.runId ?? null };
              if (!after.ok || !ownerAfterLearning.ok) {
                revoked = true; revocationReason = !ownerAfterLearning.ok ? ownerAfterLearning.reason : after.reason;
                result = { ok: true, status: 'aborted', reason: revocationReason, adapterResult: { status: result?.status ?? null, reason: result?.reason ?? null } };
              } else if (result?.reason === 'life-authorization-revoked' || result?.reason === 'life-permission-revoked') {
                revoked = true; revocationReason = result.reason;
                result = { ok: true, status: 'aborted', reason: result.reason, adapterResult: { status: result?.status ?? null, reason: result?.reason ?? null } };
              }
            }
          }
        }
        if (learningRecord) {
          const canQueue = !committedWithRevoked && guardFor('j:learning')().ok && (await ownerNow()).ok;
          let queued = null;
          mutateState((next) => {
            next.lastLearning = clone(learningRecord);
            if (canQueue) queued = queueShare(next, learningRecord, next.policy ?? policy, atUtcMs);
          });
          shareCandidate = queued ? clone(queued) : null;
          details.sharePending = Boolean(shareCandidate);
        }
      } else if (choice.kind === 'review') {
        const guard = guardFor('f:review');
        const ownerReview = await ownerNow();
        if (!guard().ok || !ownerReview.ok) {
          revoked = true; revocationReason = !ownerReview.ok ? ownerReview.reason : guard().reason;
          result = { ok: true, status: 'aborted', reason: revocationReason };
        } else {
          result = { ok: true, status: 'completed' }; acted = true;
          details = { readOnly: true, entryCount: diaryEntries.length, recentEntryIds: diaryEntries.slice(0, 5).map((entry) => entry.id) };
        }
      } else if (choice.kind === 'diary-draft') {
        const guard = guardFor('f:draft-confirm');
        const ownerDraft = await ownerNow();
        if (!guard().ok || !ownerDraft.ok) {
          revoked = true; revocationReason = !ownerDraft.ok ? ownerDraft.reason : guard().reason;
          result = { ok: true, status: 'aborted', reason: revocationReason };
        } else if (!ownerLastLearning) result = fail('diary-draft-no-material');
        else {
          const learning = clone(ownerLastLearning);
          const body = `今天沿着「${learning.topic}」做了一次本地学习。\n\n${learning.summary}\n\n这是一条自主生活生成的日记草稿，尚未写入正式日记；确认后才成为 F 日记。`;
          const draft = { id: idOf('lifedraft'), status: 'draft', createdAtUtcMs: atUtcMs, atUtcMs, perspective: 'observation', author: 'agent',
            ownerId: recordOwner,
            body, title: `${learning.topic} · 学习草稿`, directionId: learning.directionId, noteId: learning.noteId,
            sourceIds: [...(learning.sourceIds ?? [])], sourceKind: 'autonomous' };
          mutateState((next) => { next.drafts.push(draft); });
          result = { ok: true, status: 'completed', draftId: draft.id }; acted = true;
          details = { draftId: draft.id, noteId: draft.noteId, formalDiaryWritten: false };
        }
      } else if (choice.kind === 'dream') {
        const guard = guardFor('b:simulated-dream-record');
        const ownerDream = await ownerNow();
        if (!guard().ok || !ownerDream.ok) {
          revoked = true; revocationReason = !ownerDream.ok ? ownerDream.reason : guard().reason;
          result = { ok: true, status: 'aborted', reason: revocationReason };
        } else {
          let dreamAllowed;
          try {
            dreamAllowed = await canRecordDream({ ...scopeOwner, atUtcMs });
          } catch {
            dreamAllowed = { ok: false, allowed: false, reason: 'dream-suppression-check-failed' };
          }
          const ownerAfterDream = await ownerNow();
          if (!ownerAfterDream.ok) {
            revoked = true; revocationReason = ownerAfterDream.reason;
            result = { ok: true, status: 'aborted', reason: revocationReason };
            details = { abortedAfterDreamCheck: true, abort: 'revoked' };
          } else if (dreamAllowed?.ok === false || dreamAllowed?.allowed === false) {
            const reason = typeof dreamAllowed?.reason === 'string' && dreamAllowed.reason
              ? dreamAllowed.reason : 'dream-suppressed-tonight';
            result = { ok: true, status: 'quiet', reason };
            details = { dreamSuppressed: true, reason };
          } else {
            const learning = ownerLastLearning;
            const topic = learning?.topic ?? null;
            const text = topic
              ? `【模拟梦境】白天读到的「${topic}」和一点想象的画面在梦里拼在了一起。这不是实际发生的事，只是模拟的梦片段。`
              : '【模拟梦境】几个没有连起来的印象变成了想象的画面。这不是实际发生的事，只是模拟的梦片段。';
            const dream = { id: idOf('lifedream'), atUtcMs, createdAtUtcMs: atUtcMs, text, simulated: true, dream: true, fact: false,
              ownerId: recordOwner,
              sourceKind: 'synthetic-dream-generator', basedOnNoteId: learning?.noteId ?? null, basedOnTopic: topic, imagination: true };
            mutateState((next) => { next.dreams.push(dream); });
            result = { ok: true, status: 'completed' }; acted = true;
            details = { dreamId: dream.id, simulated: true, fact: false, basedOnNoteId: dream.basedOnNoteId };
          }
        }
      } else if (choice.kind === 'share') {
        const share = pendingShare; const guard = guardFor('g:local-reminder-candidate');
        const ownerShare = await ownerNow();
        if (!share) result = fail('share-candidate-unavailable');
        else if (!guard().ok || !ownerShare.ok) {
          revoked = true; revocationReason = !ownerShare.ok ? ownerShare.reason : guard().reason;
          result = { ok: true, status: 'aborted', reason: revocationReason };
        } else {
          const attempted = await attemptShare(scopeOwner, share, atUtcMs, 'a-heartbeat', `life:${eventId}`, { appendLedger: false, canCommit: guard });
          const ownerAfterShare = await ownerNow();
          if (attempted?.revoked) { revoked = true; revocationReason = attempted.reason; result = attempted; }
          else { if (attempted?.ok && attempted.delivered) acted = true; result = attempted; }
          if (!ownerAfterShare.ok) {
            revoked = true; revocationReason = ownerAfterShare.reason;
            if (!(attempted?.ok && attempted.delivered)) {
              result = { ok: true, status: 'aborted', reason: ownerAfterShare.reason, adapterResult: attempted ?? null };
            }
          }
          details = { shareId: share.id, delivered: attempted.delivered === true, outcome: attempted.outcome ?? null, noteId: share.noteId,
            externalDelivery: attempted.externalDelivery ?? null };
        }
      } else {
        result = fail('life-activity-unsupported'); choice = { kind: 'quiet', reason: 'unsupported-activity' };
      }
    } else {
      preAborted = preCheck;
      revoked = preCheck.abort === 'revoked';
      revocationReason = revoked ? preCheck.reason : null;
      result = { ok: true, status: 'aborted', reason: preCheck.reason };
      details = { abortedBeforeStart: true, abort: preCheck.abort };
    }
    const ok = result?.ok !== false;
    let ledgerReason = choice.reason;
    if (!ok) ledgerReason = result?.reason ?? result?.code ?? 'life-action-failed';
    else if (committedWithRevoked) ledgerReason = 'life-revoked-after-commit';
    else if (revoked) ledgerReason = revocationReason ?? 'life-permission-revoked';
    else if (preAborted) ledgerReason = preAborted.reason;
    else if (choice.kind === 'share' && typeof result?.reason === 'string' && result.reason) ledgerReason = result.reason;
    else if (choice.kind === 'learning' && result?.status !== 'completed' && typeof result?.reason === 'string' && result.reason) ledgerReason = result.reason;
    else if (choice.kind === 'dream' && result?.status === 'quiet' && typeof result?.reason === 'string' && result.reason) ledgerReason = result.reason;
    let finalEntry = null;
    mutateState((next) => {
      const entry = next.ledger.find((item) => item.id === planEntryId);
      if (!entry) return;
      entry.status = 'complete'; entry.kind = choice.kind; entry.reason = ledgerReason;
      entry.outcome = acted ? 'completed'
        : (revoked ? 'cancelled'
          : (ok ? (preAborted ? 'skipped' : (choice.kind === 'rest' ? 'rest' : 'skipped')) : 'failed'));
      entry.acted = acted;
      entry.details = { ...details, resultCode: result?.code ?? null, resultStatus: result?.status ?? null, sharePending: Boolean(shareCandidate) };
      entry.context = { asleep, sleepKnown: sleep.ok === true, agentEnergy: policy.context.agentMood ? agentEnergy : null,
        agentMoodUsed: policy.context.agentMood === true && Number.isFinite(agentEnergy), contextSummary: contextSummary ? 'read' : null };
      finalEntry = clone(entry);
    });
    return { ok: true, handled: true, eventId, outcome: finalEntry?.outcome ?? 'unknown', kind: choice.kind, reason: finalEntry?.reason ?? choice.reason, acted,
      ...(revoked ? { revoked: true } : {}), ...(preAborted ? { abortedBeforeStart: true } : {}) };
  }
  async function onHeartbeatOpportunity(event = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return { ok: false, handled: true, code: bad.code };
      const accepted = Array.isArray(event?.decisions) ? event.decisions : [];
      if (accepted.length === 0) return { ok: true, handled: false, reason: 'no-accepted-heartbeat-decision' };
      const eventId = accepted.map((item) => item?.callbackId).filter(nonEmpty).sort().join('|') || null;
      if (!eventId) return { ok: true, handled: false, reason: 'no-callback-id' };
      if (!state.configured) return { ok: true, handled: false, reason: 'life-not-configured' };
      if (state.seenEventIds.includes(eventId)) return { ok: true, handled: true, eventId, outcome: 'duplicate', duplicate: true };
      const atUtcMs = Number.isFinite(event?.atUtcMs) ? event.atUtcMs : now();
      const nowMs = now();
      const dayKey = localDayKey(atUtcMs, state.policy?.timeZone ?? 'UTC');
      const addSkip = (kind, reason, outcome = 'skipped') => {
        const next = clone(state); next.seenEventIds.push(eventId);
        next.ledger.push({ id: idOf('lifelog'), ownerId: ownerEnforced ? ownerOfRecord() : null,
          atUtcMs, dayKey, eventId, trigger: 'a-heartbeat', kind, reason, outcome, status: 'complete', acted: false });
        next.revision += 1; persist(trim(next));
        return { ok: true, handled: true, eventId, kind, reason, outcome, acted: false };
      };
      if (state.authorization.status !== 'active' || !state.policy) return addSkip('none', `life-${state.authorization.status}`);
      if (nowMs - atUtcMs > LIFE_OPPORTUNITY_MAX_AGE_MS) return addSkip('none', 'stale-opportunity');
      if (event.sessionId && event.sessionId !== state.policy.sessionId) return addSkip('none', 'scope-mismatch');
      if (ownerEnforced) {
        // R1-04: the A fan-out carries the verified owner. A heartbeat without
        // one, or from a fish other than the policy owner, must not execute.
        const activationOwnerId = isRecord(event.activationOwner) && nonEmpty(event.activationOwner.ownerId)
          ? event.activationOwner.ownerId : null;
        const policyOwnerId = ownerOfRecord();
        if (!activationOwnerId) return addSkip('none', 'life-owner-required');
        if (!policyOwnerId) return addSkip('none', 'life-owner-authorization-required');
        if (activationOwnerId !== policyOwnerId) return addSkip('none', 'life-owner-changed');
        const current = await resolveCurrentOwner(state.policy);
        if (!current.ok) return addSkip('none', current.code);
        if (!sameOwner(state.policy.owner, current.owner)) return addSkip('none', 'life-owner-changed');
      }
      const planEntry = { id: idOf('lifelog'), ownerId: ownerEnforced ? ownerOfRecord() : null,
        atUtcMs, dayKey, eventId, trigger: 'a-heartbeat', kind: 'pending', reason: null, outcome: 'in-progress', status: 'started', acted: false };
      {
        const next = clone(state); next.seenEventIds.push(eventId); next.ledger.push(planEntry); next.revision += 1; persist(trim(next));
      }
      try {
        return await runHeartbeat(state.policy, eventId, atUtcMs, planEntry.id);
      } catch (error) {
        const next = clone(state); const entry = next.ledger.find((item) => item.id === planEntry.id);
        if (entry) { entry.status = 'complete'; entry.outcome = 'needs-review'; entry.reason = 'activity-failed-result-unknown'; entry.acted = false; entry.details = { detail: String(error?.message ?? error).slice(0, 300) }; }
        next.revision += 1;
        try { persist(trim(next)); } catch { /* leave the started record for needs-review on restart */ }
        return { ok: false, handled: true, eventId, outcome: 'needs-review', reason: 'activity-failed-result-unknown' };
      }
    });
  }
  async function confirmDraft(scopeInput, { draftId, confirm } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      const scope = readScope(scopeInput); if (!scope.ok) return scope;
      const owner = await verifyOwner(scope.scope); if (!owner.ok) return fail(owner.code);
      const draft = state.drafts.find((item) => item.id === draftId);
      if (!draft) return fail('life-draft-not-found');
      if (ownerEnforced && !recordOwnerMatches(draft, ownerOfRecord())) return fail('life-draft-owner-mismatch');
      if (draft.status !== 'draft') return fail('life-draft-not-draft', { status: draft.status });
      if (draft.sourceIds?.length) {
        const valid = await validateShare(scope.scope, draft).catch(() => ({ ok: false, code: 'draft-source-check-failed' }));
        if (!valid.ok) {
          const next = clone(state); const target = next.drafts.find((item) => item.id === draftId);
          target.status = 'needs-review'; target.reason = valid.code ?? 'draft-source-invalid'; next.revision += 1; persist(next);
          return fail('life-draft-source-invalid', { detail: valid.code ?? null });
        }
      }
      {
        const next = clone(state); const target = next.drafts.find((item) => item.id === draftId);
        target.status = 'committing'; next.revision += 1; persist(next);
      }
      let result;
      try {
        result = await commitDiaryDraft(scope.scope, draft);
      } catch (error) { result = fail('f-diary-commit-failed', { detail: String(error?.message ?? error) }); }
      const next = clone(state); const target = next.drafts.find((item) => item.id === draftId);
      if (result?.ok) {
        target.status = 'committed'; target.entryId = result.entry?.id ?? result.entryId ?? null; target.committedAtUtcMs = now();
        next.revision += 1; persist(next); return { ok: true, draftId, status: 'committed', entry: clone(result.entry ?? null), view: viewState(scope.scope) };
      }
      target.status = 'failed'; target.reason = result?.code ?? 'f-diary-commit-failed'; target.failedAtUtcMs = now();
      next.revision += 1; persist(next); return result ?? fail('f-diary-commit-failed');
    });
  }
  async function cancelDraft(scopeInput, { draftId } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      const next = clone(state); const target = next.drafts.find((item) => item.id === draftId);
      if (!target) return fail('life-draft-not-found');
      if (target.status !== 'draft') return fail('life-draft-not-draft', { status: target.status });
      target.status = 'cancelled'; target.cancelledAtUtcMs = now(); next.revision += 1; persist(next);
      return { ok: true, draftId, status: 'cancelled', formalDiaryWritten: false, view: viewState(scopeInput) };
    });
  }
  function dispose() { disposed = true; previews.clear(); }
  return {
    statePath: absolute, viewState, dreamsForReview, activityForReview, previewPolicy, previewWishText, applyPolicyPreview, cancelPreview,
    pause, resume, cancel, undoLastChange, proposeWish, wishDecide,
    onHeartbeatOpportunity, reconcileShares, withdrawPendingShares, confirmDraft, cancelDraft, dispose,
  };
}
