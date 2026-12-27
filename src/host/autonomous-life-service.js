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
  };
}

function validState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== AUTONOMOUS_LIFE_SCHEMA_VERSION || !Number.isInteger(raw.revision)) return false;
  if (typeof raw.configured !== 'boolean' || !isRecord(raw.authorization)) return false;
  if (!['off', 'active', 'paused'].includes(raw.authorization.status) || !Number.isInteger(raw.authorization.version)) return false;
  if (raw.policy !== null) { const v = validateLifePolicy(raw.policy); if (!v.ok) return false; }
  for (const field of ['ledger', 'seenEventIds', 'pendingShares', 'drafts', 'dreams', 'wishes']) {
    if (!Array.isArray(raw[field])) return false;
  }
  if (raw.lastChange !== null && !isRecord(raw.lastChange)) return false;
  if (raw.lastLearning !== null && !isRecord(raw.lastLearning)) return false;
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
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createAutonomousLifeService requires statePath');
  const absolute = path.resolve(statePath);
  const previews = new Map();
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
  function exclusive(fn) {
    const run = tail.then(async () => { if (disposed) return fail('life-disposed'); return fn(); }, async () => { if (disposed) return fail('life-disposed'); return fn(); });
    tail = run.catch(() => {});
    return run;
  }
  function persist(next) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* original write error is useful */ }
      throw error;
    }
    state = next;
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
    return { ok: true, scope: { workspaceId, sessionId, contextAudience } };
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
    } : null;
    if (scope && state.policy && (scope.workspaceId !== state.policy.workspaceId || scope.sessionId !== state.policy.sessionId
      || scope.contextAudience !== state.policy.contextAudience)) {
      return {
        ok: true, scope: clone(scope), revision: state.revision, configured: false, phase: 'off',
        authorization: { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null },
        policy: null, permissions: [], budget: { activities: 0, dailyActivityLimit: 0, remaining: 0, modelCalls: 0 },
        lastActivity: null, recent: [], pendingShares: [], drafts: [], dreams: [], wishes: [], lastChange: null,
        nextOpportunity: { source: 'a-heartbeat', known: false }, applicable: false,
      };
    }
    const policy = state.policy;
    const budget = budgetNow(policy, at);
    const phase = loadError ? 'needs-attention' : state.authorization.status;
    return {
      ok: true, scope: scope ? clone(scope) : null, revision: state.revision, configured: state.configured,
      phase, authorization: clone(state.authorization),
      policy: lifePolicyView(policy), permissions: policy ? lifePolicyPermissions(policy) : [],
      budget, lastLearning: state.lastLearning ? clone(state.lastLearning) : null,
      lastActivity: state.ledger.length ? summarizeLedger(state.ledger[state.ledger.length - 1]) : null,
      recent: state.ledger.slice(-30).map(summarizeLedger),
      pendingShares: state.pendingShares.filter((item) => ['pending', 'delivered'].includes(item.status)).slice(-20).map((item) => ({
        id: item.id, noteId: item.noteId, directionId: item.directionId, topic: item.topic, status: item.status,
        createdAtUtcMs: item.createdAtUtcMs, expiresAtUtcMs: item.expiresAtUtcMs, lastAttempt: item.lastAttempt ? clone(item.lastAttempt) : null,
      })),
      drafts: state.drafts.slice(-20).map(clone), dreams: state.dreams.slice(-20).map(clone),
      wishes: state.wishes.slice(-20).map(clone), lastChange: state.lastChange ? {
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
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      if (disposed) return fail('life-disposed');
      const scope = readScope(scopeInput); if (!scope.ok) return scope;
      const checked = await buildCandidatePolicy(scope.scope, input); if (!checked.ok) return checked;
      const nowMs = now();
      const previewId = idOf('lifeprev'); const confirmationToken = crypto.randomBytes(24).toString('base64url');
      const expiresAtUtcMs = nowMs + LIFE_PREVIEW_TTL_MS;
      const preset = input?.preset ?? input?.policy?.preset ?? null;
      const policy = checked.policy;
      previews.set(previewId, { previewId, confirmationToken, expiresAtUtcMs, scope: scope.scope, policy, baseRevision: state.revision, preset, createdAtUtcMs: nowMs });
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
    });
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
    return exclusive(async () => {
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
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      if (confirm !== true) return fail('life-confirm-required');
      const preview = previews.get(previewId);
      if (!preview) return fail('life-preview-not-found');
      if (preview.expiresAtUtcMs <= now()) { previews.delete(previewId); return fail('life-preview-expired'); }
      if (confirmationToken !== preview.confirmationToken) return fail('life-preview-token-invalid');
      if (scopeInput && (preview.scope.workspaceId !== scopeInput.workspaceId || preview.scope.sessionId !== scopeInput.sessionId
        || preview.scope.contextAudience !== (scopeInput.contextAudience ?? 'owner'))) return fail('target-scope-mismatch');
      if (preview.baseRevision !== state.revision) return fail('life-preview-stale', { requiresRepreview: true });
      const nowMs = now();
      const next = trim(clone(state));
      const beforeShare = state.policy?.activities?.share === true;
      const afterShare = preview.policy.activities.share === true;
      recordChange(next, preview.policy, newAuthorization(state.authorization, 'active', nowMs), nowMs);
      next.revision += 1;
      persist(next);
      previews.delete(previewId);
      const withdrawn = beforeShare && !afterShare ? await withdrawAllShares(preview.scope, 'share-permission-revoked') : [];
      return { ok: true, phase: 'active', withdrawnShareEventIds: withdrawn, view: viewState(preview.scope) };
    });
  }
  async function withdrawAllShares(scope, reason) {
    const ids = [];
    const targets = state.pendingShares.filter((item) => ['pending', 'delivered'].includes(item.status));
    if (targets.length === 0) return ids;
    const next = clone(state);
    for (const item of targets) {
      const target = next.pendingShares.find((share) => share.id === item.id); if (!target) continue;
      target.status = 'withdrawn'; target.reason = reason; target.invalidatedAtUtcMs = now();
      try { await withdrawShare(scope, target); } catch { /* G will still hide on its own policy; record attempt below */ }
      ids.push(target.eventId);
    }
    next.revision += 1;
    try { persist(trim(next)); } catch { return ids; }
    return ids;
  }
  async function pause(scopeInput, { confirm } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      if (state.authorization.status !== 'active') return fail('life-not-active');
      const next = clone(state); next.authorization = newAuthorization(state.authorization, 'paused', now()); next.revision += 1; persist(next);
      return { ok: true, phase: 'paused', view: viewState(scopeInput) };
    });
  }
  async function resume(scopeInput, { confirm } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      if (state.authorization.status !== 'paused' || !state.policy) return fail('life-not-paused');
      const next = clone(state); next.authorization = newAuthorization(state.authorization, 'active', now()); next.revision += 1; persist(next);
      return { ok: true, phase: 'active', view: viewState(scopeInput) };
    });
  }
  async function cancel(scopeInput, { confirm } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      if (state.authorization.status === 'off' && !state.policy) return { ok: true, phase: 'off', noChange: true, view: viewState(scopeInput) };
      const nowMs = now();
      const next = clone(state);
      next.lastChange = { atUtcMs: nowMs, beforePolicy: clone(state.policy), beforeAuthorization: clone(state.authorization),
        beforeConfigured: state.configured, beforeRevision: state.revision };
      next.policy = null; next.authorization = newAuthorization(state.authorization, 'off', nowMs); next.configured = true; next.revision += 1;
      persist(next);
      const withdrawn = await withdrawAllShares(scopeInput ?? { workspaceId: state.lastChange.beforePolicy?.workspaceId, sessionId: state.lastChange.beforePolicy?.sessionId, contextAudience: 'owner' }, 'life-disabled');
      return { ok: true, phase: 'off', withdrawnShareEventIds: withdrawn, view: viewState(scopeInput) };
    });
  }
  async function undoLastChange(scopeInput, { confirm } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad; if (confirm !== true) return fail('life-confirm-required');
      const change = state.lastChange; if (!change) return fail('life-nothing-to-undo');
      const next = clone(state);
      next.policy = change.beforePolicy ? clone(change.beforePolicy) : null;
      next.authorization = newAuthorization(state.authorization, change.beforeAuthorization?.status ?? 'off', now());
      next.configured = change.beforeConfigured;
      next.lastChange = null; next.revision += 1;
      persist(next);
      return { ok: true, restored: true, phase: next.authorization.status, view: viewState(scopeInput) };
    });
  }
  async function proposeWish(scopeInput, input = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      const scope = readScope(scopeInput); if (!scope.ok) return scope;
      const checked = await buildCandidatePolicy(scope.scope, input); if (!checked.ok) return checked;
      const nowMs = now();
      const wish = {
        id: idOf('lifewish'), source: input?.source === 'user' ? 'user' : 'agent', status: 'pending',
        reason: typeof input?.reason === 'string' ? input.reason.trim().slice(0, 500) : null,
        policy: checked.policy, permissions: lifePolicyPermissions(checked.policy),
        createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs, deferredUntilUtcMs: null,
      };
      const next = clone(state); next.wishes.push(wish); next.revision += 1; persist(trim(next));
      return { ok: true, wish: clone(wish), written: 'pending-wish-only', authorized: false };
    });
  }
  async function wishDecide(scopeInput, { wishId, decision, modifications, confirm, deferUntilUtcMs } = {}) {
    return exclusive(async () => {
      const bad = requireState(); if (bad) return bad;
      const next = clone(state); const wish = next.wishes.find((item) => item.id === wishId);
      if (!wish || wish.status !== 'pending') return fail('life-wish-not-pending');
      if (wish.policy.workspaceId !== scopeInput?.workspaceId || wish.policy.sessionId !== scopeInput?.sessionId) return fail('target-scope-mismatch');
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
        candidate = checked.policy;
      }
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
      noteId: learning.noteId, directionId: learning.directionId, topic: learning.topic, title: learning.title,
      sourceIds: [...learning.sourceIds], sourceCount: learning.sourceCount, summary: learning.summary,
      status: 'pending', createdAtUtcMs: atUtcMs, expiresAtUtcMs: atUtcMs + LIFE_SHARE_TTL_MS, lastAttempt: null,
    };
    next.pendingShares.push(share);
    return share;
  }
  async function attemptShare(scope, share, atUtcMs, trigger, eventId, { appendLedger = true } = {}) {
    const checked = await validateShare(scope, share).catch(() => ({ ok: false, code: 'share-validation-failed' }));
    if (!checked.ok) {
      const reason = checked.code ?? 'share-source-invalid';
      const next = clone(state); const target = next.pendingShares.find((item) => item.id === share.id);
      if (target) { target.status = reason === 'source-revoked' ? 'withdrawn' : 'invalid'; target.reason = reason; target.invalidatedAtUtcMs = atUtcMs; }
      if (appendLedger) next.ledger.push({ id: idOf('lifelog'), atUtcMs, dayKey: localDayKey(atUtcMs, state.policy?.timeZone ?? 'UTC'),
        eventId, trigger, kind: 'share', reason, outcome: 'skipped', status: 'complete', acted: false, details: { shareId: share.id, noteId: share.noteId } });
      next.revision += 1;
      try { persist(trim(next)); } catch { return fail('life-persist-failed'); }
      try { await withdrawShare(scope, share); } catch { /* keep the local revocation record even if G is unavailable */ }
      return { ok: true, delivered: false, reason, withdrawn: true };
    }
    const result = await submitShare(scope, share, { atUtcMs, trigger }).catch((error) => fail('g-share-failed', { detail: String(error?.message ?? error) }));
    const next = clone(state); const target = next.pendingShares.find((item) => item.id === share.id);
    const outcome = result?.ok === true && result.delivered === true ? 'delivered' : (result?.decision?.outcome ?? null);
    const reason = result?.reason ?? result?.decision?.reason ?? result?.code ?? 'share-deferred';
    if (target) {
      target.lastAttempt = { atUtcMs, outcome: outcome ?? 'deferred', reason, delivered: outcome === 'delivered' };
      if (outcome === 'delivered') { target.status = 'delivered'; target.deliveredAtUtcMs = atUtcMs; target.reminderId = result.reminderId ?? null; }
      else if (outcome === 'drop' || outcome === 'block' || result?.terminal === true) { target.status = 'closed'; target.reason = reason; target.closedAtUtcMs = atUtcMs; }
    }
    const acted = outcome === 'delivered';
    if (appendLedger) next.ledger.push({ id: idOf('lifelog'), atUtcMs, dayKey: localDayKey(atUtcMs, state.policy?.timeZone ?? 'UTC'),
      eventId, trigger, kind: 'share', reason, outcome: acted ? 'completed' : 'skipped', status: 'complete', acted,
      details: { shareId: share.id, noteId: share.noteId, delivered: acted, decision: result?.decision ?? null } });
    next.revision += 1;
    try { persist(trim(next)); } catch { return fail('life-persist-failed', { sideEffect: 'share-attempted' }); }
    return { ok: true, delivered: acted, outcome, reason, decision: result?.decision ?? null, reminderId: result?.reminderId ?? null };
  }
  async function reconcileShares(scopeInput, { atUtcMs = null } = {}) {
    if (disposed) return fail('life-disposed');
    const bad = requireState(); if (bad) return bad;
    const scope = readScope(scopeInput); if (!scope.ok) return scope;
    return exclusive(async () => {
      const at = Number.isFinite(atUtcMs) ? atUtcMs : now();
      const active = state.pendingShares.filter((item) => ['pending', 'delivered'].includes(item.status));
      if (active.length === 0) return { ok: true, changed: 0, invalidated: [], expired: [] };
      const next = clone(state); const invalidated = []; const expired = []; let changed = 0;
      for (const item of active) {
        const target = next.pendingShares.find((x) => x.id === item.id);
        const valid = await validateShare(scope.scope, item).catch(() => ({ ok: false, code: 'share-validation-failed' }));
        if (!valid.ok) {
          target.status = 'withdrawn'; target.reason = valid.code ?? 'share-source-invalid'; target.invalidatedAtUtcMs = at; changed += 1; invalidated.push(target.eventId);
          try { await withdrawShare(scope.scope, target); } catch { /* local record still protects */ }
        } else if (target.status === 'pending' && target.expiresAtUtcMs <= at) {
          target.status = 'expired'; target.reason = 'share-window-expired'; target.closedAtUtcMs = at; changed += 1; expired.push(target.eventId);
        }
      }
      if (changed > 0) { next.revision += 1; persist(trim(next)); }
      return { ok: true, changed, invalidated, expired };
    });
  }
  function directionCandidates(items, policy, scope) {
    return (Array.isArray(items) ? items : []).filter((item) => item && item.status === 'active'
      && item.workspaceId === scope.workspaceId && (!item.sessionId || item.sessionId === scope.sessionId));
  }
  async function runHeartbeat(scope, eventId, atUtcMs, planEntryId) {
    const policy = state.policy; const scopeOwner = { ...scope, contextAudience: 'owner' };
    // Read only what the user explicitly allowed. No H/I content is copied to the ledger.
    let agentEnergy = null; let contextSummary = null;
    if (policy.context.agentMood) {
      const mood = await readAgentMood(scopeOwner).catch(() => ({ ok: false }));
      if (mood?.ok && Number.isFinite(mood.state?.energy)) agentEnergy = mood.state.energy;
    }
    if (policy.context.memorySummary || policy.context.personaSummary) {
      contextSummary = await readContextSummary(scopeOwner, { memory: policy.context.memorySummary, persona: policy.context.personaSummary }).catch(() => null);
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
    const learningList = await listLearningDirections(scopeOwner).catch(() => ({ ok: false, items: [] }));
    const directions = directionCandidates(learningList?.items ?? [], policy, scopeOwner);
    const diary = await readDiary(scopeOwner).catch(() => ({ ok: false, entries: [] }));
    const diaryEntries = diary?.ok && Array.isArray(diary.entries) ? diary.entries : [];
    const dayKey = localDayKey(atUtcMs, policy.timeZone);
    const draftToday = state.drafts.some((draft) => draft.status === 'draft' && localDayKey(draft.createdAtUtcMs, policy.timeZone) === dayKey);
    const pendingShare = state.pendingShares.find((share) => share.status === 'pending' && share.expiresAtUtcMs > atUtcMs);
    let choice = { kind: 'quiet', reason: 'not-evaluated' };
    if (policy.sleep.during === 'stop' && asleep) choice = { kind: 'rest', reason: 'sleep-stop' };
    else if (cooldownBlocked) choice = { kind: 'quiet', reason: 'cooldown' };
    else if (dailyBlocked) choice = { kind: 'quiet', reason: 'daily-limit' };
    else if (sleepIntervalBlocked) choice = { kind: 'quiet', reason: 'sleep-low-frequency-cooldown' };
    else {
      // If the last activity was learning and that exact confirmed direction still exists, continue it.
      let preferred = directions[0] ?? null;
      if (state.lastLearning?.directionId) {
        const continueDirection = directions.find((item) => item.id === state.lastLearning.directionId);
        if (continueDirection) preferred = continueDirection;
      }
      const learningAvailable = Boolean(preferred);
      const reviewAvailable = diaryEntries.length > 0;
      const draftAvailable = Boolean(state.lastLearning?.noteId) && !draftToday;
      const lastKind = [...state.ledger].reverse().find((entry) => entry.acted === true)?.kind ?? null;
      choice = chooseLifeActivity({ policy, asleep, agentEnergy, learningAvailable, reviewAvailable, draftAvailable,
        sharePending: Boolean(pendingShare), hasDraftToday: draftToday, lastKind });
      if (choice.kind === 'learning' && preferred) choice.direction = preferred;
      if (choice.kind === 'learning' && state.lastLearning?.directionId === preferred.id) choice.continueLast = true;
    }
    // Mark the opportunity started before any side effect.
    {
      const next = clone(state); const entry = next.ledger.find((item) => item.id === planEntryId);
      if (entry) { entry.status = 'started'; entry.outcome = 'in-progress'; entry.kind = choice.kind; entry.reason = choice.reason; }
      next.revision += 1; persist(trim(next));
    }
    let result = { ok: true, status: 'completed' }; let acted = false; let details = {};
    if (choice.kind === 'quiet' || choice.kind === 'rest') {
      result = { ok: true, status: choice.kind }; acted = false;
    } else if (choice.kind === 'learning') {
      const direction = choice.direction; if (!direction) result = fail('j-direction-unavailable');
      else {
        result = await runLearning(scopeOwner, { directionId: direction.id, eventId: `life:${eventId}`, atUtcMs, trigger: 'autonomous-life' }).catch((e) => fail('j-learning-failed', { detail: String(e?.message ?? e) }));
        if (result?.ok && result.status === 'completed' && result.noteId) {
          acted = true;
          const evidence = Array.isArray(result.evidence) ? result.evidence : [];
          state.lastLearning = {
            directionId: direction.id, topic: direction.topic, noteId: result.noteId,
            sourceCount: Number.isFinite(result.sourceCount) ? result.sourceCount : evidence.length,
            sourceIds: [...new Set(evidence.map((item) => item.sourceId).filter((id) => typeof id === 'string'))],
            sources: evidence.slice(0, 8).map((item) => ({ sourceId: item.sourceId ?? null, title: item.title ?? null, version: item.version ?? null, locator: item.locator ?? null })),
            title: `${direction.topic} 学习记录`, summary: evidence.length ? `查阅了 ${evidence.length} 处来源（${[...new Set(evidence.map((item) => item.title).filter(Boolean))].slice(0, 3).join('、')}）` : '记录了本地学习步骤',
            atUtcMs,
          };
          details = { directionId: direction.id, noteId: result.noteId, runId: result.runId ?? null, sourceCount: state.lastLearning.sourceCount, sources: state.lastLearning.sources, continued: choice.continueLast === true };
        } else details = { directionId: direction.id, status: result?.status ?? 'failed', code: result?.code ?? null, reason: result?.reason ?? null, runId: result?.runId ?? null };
      }
    } else if (choice.kind === 'review') {
      result = { ok: true, status: 'completed' }; acted = true;
      details = { readOnly: true, entryCount: diaryEntries.length, recentEntryIds: diaryEntries.slice(0, 5).map((entry) => entry.id) };
    } else if (choice.kind === 'diary-draft') {
      if (!state.lastLearning) result = fail('diary-draft-no-material');
      else {
        const learning = state.lastLearning;
        const body = `今天沿着「${learning.topic}」做了一次本地学习。\n\n${learning.summary}\n\n这是一条自主生活生成的日记草稿，尚未写入正式日记；确认后才成为 F 日记。`;
        const draft = { id: idOf('lifedraft'), status: 'draft', createdAtUtcMs: atUtcMs, atUtcMs, perspective: 'observation', author: 'agent',
          body, title: `${learning.topic} · 学习草稿`, directionId: learning.directionId, noteId: learning.noteId,
          sourceIds: [...(learning.sourceIds ?? [])], sourceKind: 'autonomous' };
        { const next = clone(state); next.drafts.push(draft); next.revision += 1; persist(trim(next)); }
        result = { ok: true, status: 'completed', draftId: draft.id }; acted = true;
        details = { draftId: draft.id, noteId: draft.noteId, formalDiaryWritten: false };
      }
    } else if (choice.kind === 'dream') {
      const learning = state.lastLearning;
      const topic = learning?.topic ?? null;
      const text = topic
        ? `【模拟梦境】白天读到的「${topic}」和一点想象的画面在梦里拼在了一起。这不是实际发生的事，只是模拟的梦片段。`
        : '【模拟梦境】几个没有连起来的印象变成了想象的画面。这不是实际发生的事，只是模拟的梦片段。';
      const dream = { id: idOf('lifedream'), atUtcMs, createdAtUtcMs: atUtcMs, text, simulated: true, dream: true, fact: false,
        sourceKind: 'synthetic-dream-generator', basedOnNoteId: learning?.noteId ?? null, basedOnTopic: topic, imagination: true };
      { const next = clone(state); next.dreams.push(dream); next.revision += 1; persist(trim(next)); }
      result = { ok: true, status: 'completed' }; acted = true;
      details = { dreamId: dream.id, simulated: true, fact: false, basedOnNoteId: dream.basedOnNoteId };
    } else if (choice.kind === 'share') {
      const share = pendingShare;
      if (!share) result = fail('share-candidate-unavailable');
      else {
        const attempted = await attemptShare(scopeOwner, share, atUtcMs, 'a-heartbeat', `life:${eventId}`, { appendLedger: false });
        if (attempted.ok && attempted.delivered) acted = true;
        result = attempted; details = { shareId: share.id, delivered: attempted.delivered === true, outcome: attempted.outcome ?? null, noteId: share.noteId };
      }
    } else {
      result = fail('life-activity-unsupported'); choice = { kind: 'quiet', reason: 'unsupported-activity' };
    }
    let shareCandidate = null;
    if (choice.kind === 'learning' && acted) {
      const next = clone(state); shareCandidate = queueShare(next, state.lastLearning, state.policy, atUtcMs);
      if (shareCandidate) { next.revision += 1; persist(trim(next)); }
    }
    const next = clone(state); const entry = next.ledger.find((item) => item.id === planEntryId);
    const ok = result?.ok !== false;
    if (entry) {
      let ledgerReason = choice.reason;
      if (!ok) ledgerReason = result?.reason ?? result?.code ?? 'life-action-failed';
      else if (choice.kind === 'share' && typeof result?.reason === 'string' && result.reason) ledgerReason = result.reason;
      else if (choice.kind === 'learning' && result?.status !== 'completed' && typeof result?.reason === 'string' && result.reason) ledgerReason = result.reason;
      entry.status = 'complete'; entry.kind = choice.kind; entry.reason = ledgerReason;
      entry.outcome = acted ? 'completed' : (ok ? (choice.kind === 'rest' ? 'rest' : 'skipped') : 'failed');
      entry.acted = acted;
      entry.details = { ...details, resultCode: result?.code ?? null, resultStatus: result?.status ?? null, sharePending: Boolean(shareCandidate) };
      entry.context = { asleep, sleepKnown: sleep.ok === true, agentEnergy: policy.context.agentMood ? agentEnergy : null,
        agentMoodUsed: policy.context.agentMood === true && Number.isFinite(agentEnergy), contextSummary: contextSummary ? 'read' : null };
    }
    next.revision += 1; persist(trim(next));
    return { ok: true, handled: true, eventId, outcome: entry?.outcome ?? 'unknown', kind: choice.kind, reason: entry?.reason ?? choice.reason, acted };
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
        next.ledger.push({ id: idOf('lifelog'), atUtcMs, dayKey, eventId, trigger: 'a-heartbeat', kind, reason, outcome, status: 'complete', acted: false });
        next.revision += 1; persist(trim(next));
        return { ok: true, handled: true, eventId, kind, reason, outcome, acted: false };
      };
      if (state.authorization.status !== 'active' || !state.policy) return addSkip('none', `life-${state.authorization.status}`);
      if (nowMs - atUtcMs > LIFE_OPPORTUNITY_MAX_AGE_MS) return addSkip('none', 'stale-opportunity');
      if (event.sessionId && event.sessionId !== state.policy.sessionId) return addSkip('none', 'scope-mismatch');
      const planEntry = { id: idOf('lifelog'), atUtcMs, dayKey, eventId, trigger: 'a-heartbeat', kind: 'pending', reason: null, outcome: 'in-progress', status: 'started', acted: false };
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
      const draft = state.drafts.find((item) => item.id === draftId);
      if (!draft) return fail('life-draft-not-found');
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
    statePath: absolute, viewState, previewPolicy, previewWishText, applyPolicyPreview, cancelPreview,
    pause, resume, cancel, undoLastChange, proposeWish, wishDecide,
    onHeartbeatOpportunity, reconcileShares, confirmDraft, cancelDraft, dispose,
  };
}
