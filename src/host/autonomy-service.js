/**
 * Unified autonomous decision service (4.6.0).
 *
 * Default off. One policy authorizes at most one coalesced decision per cycle;
 * it never mutates 4.5 heartbeats or user-delegated schedules. Model invocation
 * is behind a separate, fully-bounded budget. Timeout, invalid response and
 * budget exhaustion are distinct results and never collapse to "quiet".
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { nextDynamicDue } from '../core/heartbeat-dynamic.js';
import { validateAutonomyPolicy, decisionIntent, AUTONOMY_SCHEMA_VERSION } from '../core/autonomy.js';

export const AUTONOMY_PREVIEW_TTL_MS = 10 * 60 * 1000;
const PREVIEW_TTL = AUTONOMY_PREVIEW_TTL_MS;
const CANDIDATE_LABELS = Object.freeze({ 'diary-review': 'diaryReview', 'plan-check': 'planCheck' });
// R1 owner-aware Host state uses v2; policy.schemaVersion stays 1. Older
// builds reject the state marker instead of running an owner-tagged policy.
const AUTONOMY_STATE_STORAGE_VERSION = 2;

function iso(ms) { return new Date(ms).toISOString(); }
function fail(code, detail = null) { return { ok: false, code, ...(detail === null ? {} : { detail }) }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function uniqueCandidates(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((x) => Object.prototype.hasOwnProperty.call(CANDIDATE_LABELS, x)))].sort();
}
function enabledCandidates(policy) {
  const out = [];
  if (policy.sources.diaryReview) out.push('diary-review');
  if (policy.sources.planCheck) out.push('plan-check');
  return out;
}
function dayKey(ms) { return new Date(ms).toISOString().slice(0, 10); }
function emptyState() {
  return {
    schemaVersion: AUTONOMY_SCHEMA_VERSION, revision: 0, policy: null,
    authorization: { status: 'off', version: 0, updatedAtUtcMs: null },
    budget: { dayKey: null, calls: 0, tokens: 0, costMicros: 0, timeMs: 0, accountingPending: false },
    due: null, pending: null, restUntilUtcMs: 0, decisions: [], wishes: [],
  };
}
function validState(raw) {
  return raw && (raw.schemaVersion === AUTONOMY_SCHEMA_VERSION
    || raw.schemaVersion === AUTONOMY_STATE_STORAGE_VERSION) && raw.policy && typeof raw.authorization?.status === 'string'
    && Number.isFinite(raw.authorization.version) && raw.budget && Array.isArray(raw.decisions) && Array.isArray(raw.wishes);
}
function newId(prefix) { return `${prefix}_${crypto.randomBytes(9).toString('hex')}`; }
function token() { return crypto.randomBytes(24).toString('base64url'); }
function confirmed(value) { return value === true || (value && typeof value === 'object' && value.confirm === true); }
function ownerOfPolicy(policy) {
  const owner = policy?.owner;
  if (!owner || typeof owner !== 'object' || Array.isArray(owner)) return null;
  if (typeof owner.ownerId !== 'string' || !owner.ownerId) return null;
  if (!Number.isInteger(owner.channelRevision)) return null;
  return {
    ownerId: owner.ownerId,
    channelRevision: owner.channelRevision,
    channelKey: typeof owner.channelKey === 'string' && owner.channelKey ? owner.channelKey : null,
  };
}
function sameOwner(left, right) {
  if (!left || !right) return false;
  if (left.ownerId !== right.ownerId) return false;
  if (left.channelRevision !== right.channelRevision) return false;
  return (left.channelKey ?? null) === (right.channelKey ?? null);
}
function ownerBlockOutcome(code) {
  if (code === 'owner-changed') return 'owner-changed';
  if (code === 'owner-reconfirmation-required') return 'owner-required';
  return 'owner-unverified';
}

export function createAutonomyService({
  statePath, now = () => Date.now(), random = Math.random, timerTimeout = null,
  invokeModel = null, buildContext = null, writeDiaryEntry = null,
  resolveOwner = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createAutonomyService requires statePath');
  const absolute = path.resolve(statePath);
  const stopIntentPath = `${absolute}.stop-intent.json`;
  const previews = new Map();
  let state = emptyState(); let loadError = null;
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid state');
      state = { ...emptyState(), ...raw, authorization: { ...emptyState().authorization, ...raw.authorization }, budget: { ...emptyState().budget, ...raw.budget } };
      if (state.pending) {
        state.budget.accountingPending = true;
        state.decisions.push({ cycleId: state.pending.cycleId, outcome: 'fault-interrupted', reason: 'process-restarted-during-model-call', atUtcMs: now(), modelCalls: state.pending.callReserved === true ? 1 : 0 });
        state.pending = null; state.due = null; state.revision += 1;
      }
    }
  } catch { loadError = 'autonomy-state-invalid'; }
  const runtime = { timerDispose: null, timerDueAtMs: null, timerError: null, timerGeneration: 0, disposed: false, activeControllers: new Set(), stopBarrier: null };
  let tail = Promise.resolve();
  if (!loadError && fs.existsSync(stopIntentPath)) {
    try {
      const intent = JSON.parse(fs.readFileSync(stopIntentPath, 'utf8'));
      if (state.authorization.status === 'active' && (intent.kind === 'pause' || intent.kind === 'revoke')) {
        runtime.stopBarrier = { kind: intent.kind, atUtcMs: Number.isFinite(intent.atUtcMs) ? intent.atUtcMs : now(), restartProtected: true };
      } else if (state.authorization.status !== 'active') {
        try { fs.rmSync(stopIntentPath, { force: true }); } catch { /* a stale guard is harmless while not active */ }
      }
    } catch { /* malformed stop intent cannot grant or remove authorization */ }
  }
  function exclusive(fn) { const run = tail.then(fn, fn); tail = run.catch(() => {}); return run; }
  function persist(next) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const stored = typeof resolveOwner === 'function'
      ? { ...next, schemaVersion: AUTONOMY_STATE_STORAGE_VERSION } : next;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(stored, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* original write error is the useful one */ }
      throw error;
    }
    state = stored;
  }
  function writeStopIntent(kind) {
    try {
      fs.mkdirSync(path.dirname(stopIntentPath), { recursive: true });
      // Direct write on purpose: it must survive when the state-file rename is what failed.
      fs.writeFileSync(stopIntentPath, `${JSON.stringify({ kind, atUtcMs: now(), authorizationVersion: state.authorization.version }, null, 2)}\n`, 'utf8');
      return true;
    } catch { return false; }
  }
  function removeStopIntent() { try { fs.rmSync(stopIntentPath, { force: true }); } catch { /* state itself now proves the stop */ } }
  function beginStopBarrier(kind) {
    const previous = runtime.stopBarrier;
    runtime.stopBarrier = { kind, atUtcMs: previous?.atUtcMs ?? now(), restartProtected: previous?.restartProtected === true };
    clearTimer(); abortActiveCalls();
  }
  function persistFailureResult(error, { kind = null } = {}) {
    const restartProtected = runtime.stopBarrier?.restartProtected === true;
    return { ...fail('autonomy-persist-failed', String(error?.message ?? error)), ...(kind ? { kind } : {}),
      persisted: false, blocked: true, retryable: true, restartProtected,
      restartGuarantee: restartProtected ? 'stop-intent-persisted' : 'unavailable-unpersisted-authorization-may-remain-active' };
  }
  function clearTimer() {
    if (runtime.timerDispose) { try { runtime.timerDispose(); } catch { /* view reports timer errors via state */ } }
    runtime.timerDispose = null; runtime.timerDueAtMs = null; runtime.timerGeneration += 1;
  }
  function abortActiveCalls() {
    for (const controller of runtime.activeControllers) { try { controller.abort(); } catch { /* request abort is best-effort */ } }
  }
  function armTimer(dueAtUtcMs) {
    clearTimer(); if (runtime.disposed || typeof timerTimeout !== 'function' || !Number.isFinite(dueAtUtcMs)) return;
    const generation = runtime.timerGeneration + 1; runtime.timerGeneration = generation;
    const wait = Math.max(0, dueAtUtcMs - now());
    try {
      const dispose = timerTimeout(() => { if (!runtime.disposed && generation === runtime.timerGeneration) void onTimer(generation); }, wait);
      runtime.timerDispose = typeof dispose === 'function' ? dispose : null;
      runtime.timerDueAtMs = dueAtUtcMs;
    } catch { runtime.timerError = 'timer-schedule-failed'; }
  }
  async function resolveOwnerFor(policy) {
    if (typeof resolveOwner !== 'function') return { ok: true, owner: null };
    let resolved;
    try { resolved = await resolveOwner({ workspaceId: policy.workspaceId, sessionId: policy.sessionId }); }
    catch { return { ok: false, code: 'owner-resolution-failed' }; }
    if (!resolved?.ok) return { ok: false, code: typeof resolved?.code === 'string' && resolved.code ? resolved.code : 'owner-unresolved' };
    const ownerId = typeof resolved.individualId === 'string' && resolved.individualId ? resolved.individualId
      : (typeof resolved.ownerId === 'string' && resolved.ownerId ? resolved.ownerId : null);
    if (!ownerId) return { ok: false, code: 'owner-required' };
    if (typeof resolved.workspaceId === 'string' && resolved.workspaceId && resolved.workspaceId !== policy.workspaceId) {
      return { ok: false, code: 'owner-workspace-mismatch' };
    }
    if (typeof resolved.sessionId === 'string' && resolved.sessionId && resolved.sessionId !== policy.sessionId) {
      return { ok: false, code: 'owner-session-mismatch' };
    }
    // A channel without an explicit revision has never been rebound; the
    // existing directory view already treats it as generation 0.
    let channelRevision = 0;
    if (resolved.channelRevision !== undefined && resolved.channelRevision !== null) {
      if (!Number.isInteger(resolved.channelRevision) || resolved.channelRevision < 0) return { ok: false, code: 'channel-revision-invalid' };
      channelRevision = resolved.channelRevision;
    }
    return {
      ok: true,
      owner: {
        ownerId, channelRevision,
        channelKey: typeof resolved.channelKey === 'string' && resolved.channelKey ? resolved.channelKey : null,
      },
    };
  }
  async function policyOwnerStatus(policy) {
    if (typeof resolveOwner !== 'function') return { ok: true, code: null };
    const stored = ownerOfPolicy(policy);
    if (!stored) return { ok: false, code: 'owner-reconfirmation-required' };
    const current = await resolveOwnerFor(policy);
    if (!current.ok) return { ok: false, code: current.code };
    if (!sameOwner(stored, current.owner)) return { ok: false, code: 'owner-changed' };
    return { ok: true, code: null };
  }
  function ownerBlockResult(outcome, code, at, cycleId, candidates = []) {
    const next = clone(state); ensureDay(at, next);
    if (next.pending?.cycleId === cycleId) next.pending = null;
    next.due = null;
    addDecision(next, { atUtcMs: at, cycleId, outcome, modelCalls: 0, candidates: [...(Array.isArray(candidates) ? candidates : [])], reason: code });
    next.revision += 1;
    try { persist(next); } catch { return fail('autonomy-persist-failed'); }
    clearTimer();
    runtime.ownerBlock = { code, outcome };
    return { ok: true, ran: false, outcome, modelCalls: 0, executed: false, reason: code };
  }
  function ensureDay(ms, next) {
    const key = dayKey(ms);
    if (next.budget.dayKey !== key) next.budget = { dayKey: key, calls: 0, tokens: 0, costMicros: 0, timeMs: 0, accountingPending: next.budget.accountingPending === true };
  }
  function computeNextDue(next, afterUtcMs) {
    try {
      const result = nextDynamicDue({ plan: next.policy.schedule, afterUtcMs, routineConfig: next.policy.routine, rng: random });
      if (result.ok) return result.dueAtUtcMs;
    } catch { /* deterministic fallback below */ }
    return afterUtcMs + next.policy.schedule.baseMinutes * 60_000;
  }
  function addDecision(next, entry) {
    if (entry.dedupeKey === undefined && next.policy) entry.dedupeKey = cycleDedupeKey(next.policy, next.authorization.version, entry.cycleId);
    next.decisions.push(entry); if (next.decisions.length > 100) next.decisions = next.decisions.slice(-100);
  }
  function cycleDedupeKey(policy, version, cycleId) {
    return JSON.stringify([policy?.workspaceId ?? null, policy?.sessionId ?? null, version ?? null, cycleId ?? null]);
  }
  function scheduleNext(next, afterUtcMs, chosenDue = null) {
    if (next.authorization.status !== 'active' || !next.policy) { next.due = null; return; }
    let due = chosenDue;
    if (!Number.isFinite(due)) due = computeNextDue(next, afterUtcMs);
    if (next.restUntilUtcMs > afterUtcMs) due = Math.max(due, next.restUntilUtcMs);
    next.due = { cycleId: newId('cyc'), dueAtUtcMs: due, candidates: enabledCandidates(next.policy) };
  }
  function userSummary() { return { workspaceId: state.policy?.workspaceId ?? null, sessionId: state.policy?.sessionId ?? null, sources: enabledCandidates(state.policy ?? { sources: {} }) }; }

  function wishInScope(wish, scope) {
    if (!(Boolean(scope) && wish?.workspaceId === scope.workspaceId && wish?.sessionId === scope.sessionId && wish?.audience === scope.contextAudience)) return false;
    if (typeof resolveOwner !== 'function') return true;
    return wish?.ownerId === state.policy?.ownerId;
  }
  function viewState(scope = null) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    const at = now(); const day = dayKey(at);
    // Owner-projected read: an explicit scope owner that does not own the
    // single installation policy gets only the conflict projection. The
    // internal budget is installation-level and is deliberately not reset or
    // copied here; it stays untouched in `state` and is merely not shown.
    const scopeOwner = (typeof resolveOwner === 'function' && scope && typeof scope === 'object'
      && typeof scope.ownerId === 'string' && scope.ownerId.trim().length > 0) ? scope.ownerId.trim() : null;
    if (scopeOwner && state.policy) {
      const storedOwnerId = typeof state.policy.ownerId === 'string' && state.policy.ownerId
        ? state.policy.ownerId
        : (ownerOfPolicy(state.policy)?.ownerId ?? null);
      if (storedOwnerId !== scopeOwner) {
        return {
          ok: true, phase: 'needs-attention', reason: 'policy-owner-conflict',
          observedAtUtcMs: at, occupiedBy: { ownerId: storedOwnerId },
          policy: null, authorization: null, budget: null,
          restUntilUtcMs: 0, nextDueAtUtcMs: null, due: null, pending: null,
          timerArmed: false, timerDueAtMs: null, timerError: null,
          lastDecision: null, recentDecisions: [], decisions: [], wishes: [],
          defaultModelCalls: 0, userSummary: null, persistencePending: null,
        };
      }
    }
    const budgetView = state.budget.dayKey === day ? state.budget : { dayKey: day, calls: 0, tokens: 0, costMicros: 0, timeMs: 0 };
    const status = state.authorization.status;
    const barrier = runtime.stopBarrier;
    let phase = status === 'active' ? 'active' : status === 'paused' ? 'paused' : 'off';
    let reason = status === 'active' ? 'authorized' : status === 'paused' ? 'paused' : status === 'revoked' ? 'authorization-revoked' : 'not-authorized';
    let ownerBlocked = false;
    if (barrier) { phase = 'stop-pending'; reason = barrier.kind === 'pause' ? 'pause-not-persisted' : 'revocation-not-persisted'; }
    else if (phase === 'active' && typeof resolveOwner === 'function') {
      const blockCode = ownerOfPolicy(state.policy) ? (runtime.ownerBlock?.code ?? null) : 'owner-reconfirmation-required';
      if (blockCode) { phase = 'needs-attention'; reason = blockCode; ownerBlocked = true; }
    }
    if (!barrier && !ownerBlocked && phase === 'active' && state.restUntilUtcMs > at) { phase = 'resting'; reason = 'authorized-rest'; }
    const limit = state.policy?.model ?? null;
    const remaining = limit ? { calls: Math.max(0, limit.maxCallsPerDay - budgetView.calls), tokens: Math.max(0, limit.maxTokensPerDay - budgetView.tokens), costMicros: Math.max(0, limit.maxCostMicrosPerDay - budgetView.costMicros), timeMs: Math.max(0, limit.maxTimeMsPerDay - budgetView.timeMs) } : { calls: 0, tokens: 0, costMicros: 0, timeMs: 0 };
    const policyScope = state.policy ? { workspaceId: state.policy.workspaceId, sessionId: state.policy.sessionId, contextAudience: state.policy.audience } : null;
    const sameWishScope = policyScope && (!scope || (scope.workspaceId === policyScope.workspaceId && scope.sessionId === policyScope.sessionId && scope.contextAudience === policyScope.contextAudience));
    const wishes = sameWishScope ? state.wishes.filter((wish) => wishInScope(wish, policyScope)) : [];
    return {
      ok: true, phase, reason, observedAtUtcMs: at, authorization: clone(state.authorization),
      policy: state.policy ? clone({ ...state.policy, model: state.policy.model }) : null,
      budget: { dayKey: day, calls: budgetView.calls, tokens: budgetView.tokens, costMicros: budgetView.costMicros, timeMs: budgetView.timeMs, accountingPending: budgetView.accountingPending === true, limits: limit, remaining },
      restUntilUtcMs: state.restUntilUtcMs > at ? state.restUntilUtcMs : 0,
      nextDueAtUtcMs: !barrier && !ownerBlocked && state.authorization.status === 'active' ? (state.due?.dueAtUtcMs ?? null) : null,
      due: state.due ? clone(state.due) : null,
      pending: state.pending ? { cycleId: state.pending.cycleId, startedAtUtcMs: state.pending.startedAtUtcMs } : null,
      timerArmed: runtime.timerDispose !== null, timerDueAtMs: runtime.timerDueAtMs, timerError: runtime.timerError,
      lastDecision: state.decisions.length ? clone(state.decisions[state.decisions.length - 1]) : null,
      recentDecisions: clone(state.decisions.slice(-10)), wishes: clone(wishes),
      defaultModelCalls: budgetView.calls, userSummary: userSummary(),
      persistencePending: barrier ? { kind: barrier.kind, requestedAtUtcMs: barrier.atUtcMs ?? null, persisted: false, retryable: true, restartProtected: barrier.restartProtected === true } : null,
    };
  }
  async function previewPolicy(input) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    const checked = validateAutonomyPolicy(input); if (!checked.ok) return checked;
    const policy = clone(checked.policy);
    let owner = null;
    if (typeof resolveOwner === 'function') {
      const current = await resolveOwnerFor(policy);
      if (!current.ok) return fail(current.code);
      owner = current.owner;
      // The owner comes only from the Host resolver; input.ownerId is never trusted.
      policy.ownerId = owner.ownerId;
      policy.owner = clone(owner);
    }
    const previewId = newId('ap'); const confirmationToken = token(); const expiresAtUtcMs = now() + PREVIEW_TTL;
    previews.set(previewId, { policy, owner, confirmationToken, expiresAtUtcMs, baseRevision: state.revision });
    return { ok: true, previewId, confirmationToken, expiresAtUtcMs, wrote: false, preview: { policy: clone(policy), summary: '自主授权预览；不写盘、不调用模型、不启用计时' } };
  }
  function applyPolicyPreview({ previewId, confirmationToken, confirm } = {}) {
    return exclusive(async () => {
      const bad = loadError ? fail(loadError) : null; if (bad) return bad;
      if (runtime.stopBarrier) return fail('stop-pending');
      if (confirm !== true) return fail('confirm-required');
      const p = previews.get(previewId); if (!p) return fail('preview-not-found');
      if (p.confirmationToken !== confirmationToken) return fail('confirmation-token-invalid');
      if (now() > p.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
      if (p.baseRevision !== state.revision) { previews.delete(previewId); return fail('revision-conflict'); }
      let owner = null;
      if (typeof resolveOwner === 'function') {
        const current = await resolveOwnerFor(p.policy);
        if (!current.ok) return fail(current.code);
        if (!p.owner || !sameOwner(p.owner, current.owner)) { previews.delete(previewId); return fail('owner-changed'); }
        owner = current.owner;
        // The installation has one policy slot. Re-authorizing the same fish
        // is allowed; replacing another fish's (or an unowned) live policy is not.
        if (state.policy && (state.authorization.status === 'active' || state.authorization.status === 'paused')) {
          const existingOwner = ownerOfPolicy(state.policy);
          if (!existingOwner || !sameOwner(existingOwner, owner)) {
            previews.delete(previewId);
            return { ...fail('policy-owner-conflict'), occupiedBy: { ownerId: existingOwner?.ownerId ?? null } };
          }
        }
      }
      const next = clone(state); const at = now();
      next.policy = clone(p.policy);
      if (owner) { next.policy.ownerId = owner.ownerId; next.policy.owner = clone(owner); }
      ensureDay(at, next);
      next.authorization = { status: 'active', version: (state.authorization.version ?? 0) + 1, updatedAtUtcMs: at };
      next.restUntilUtcMs = 0; scheduleNext(next, at); next.revision += 1;
      try { persist(next); } catch (error) { return { ...fail('autonomy-persist-failed', String(error?.message ?? error)), persisted: false, active: false, retryable: true }; }
      previews.delete(previewId); runtime.stopBarrier = null; runtime.ownerBlock = null; removeStopIntent(); clearTimer(); if (next.due) armTimer(next.due.dueAtUtcMs);
      return { ok: true, authorization: clone(next.authorization), nextDueAtUtcMs: next.due?.dueAtUtcMs ?? null, policy: clone(next.policy) };
    });
  }
  function pause({ confirm } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    if (confirm !== true) return fail('confirm-required');
    if (runtime.stopBarrier?.kind === 'revoke') return fail('stop-pending');
    if (state.authorization.status !== 'active') return fail('not-active');
    beginStopBarrier('pause');
    const intentWritten = writeStopIntent('pause');
    runtime.stopBarrier.restartProtected = runtime.stopBarrier.restartProtected || intentWritten;
    const next = clone(state); next.authorization = { status: 'paused', version: state.authorization.version + 1, updatedAtUtcMs: now() }; next.revision += 1;
    try { persist(next); } catch (error) { return persistFailureResult(error, { kind: 'pause' }); }
    runtime.stopBarrier = null; removeStopIntent(); clearTimer(); abortActiveCalls();
    return { ok: true, authorization: clone(next.authorization), persisted: true };
  }
  function resume({ confirm } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    if (confirm !== true) return fail('confirm-required');
    if (runtime.stopBarrier) return fail('stop-pending');
    if (state.authorization.status !== 'paused') return fail('not-paused');
    if (typeof resolveOwner === 'function' && !ownerOfPolicy(state.policy)) return fail('owner-reconfirmation-required');
    const next = clone(state); const at = now(); next.authorization = { status: 'active', version: state.authorization.version + 1, updatedAtUtcMs: at }; ensureDay(at, next);
    if (!next.due) scheduleNext(next, at); next.revision += 1; try { persist(next); } catch { return fail('autonomy-persist-failed'); }
    removeStopIntent(); armTimer(next.due.dueAtUtcMs); return { ok: true, authorization: clone(next.authorization), nextDueAtUtcMs: next.due.dueAtUtcMs };
  }
  function cancel({ confirm, confirmation } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    if (!confirmed(confirm === undefined ? confirmation : confirm)) return fail('confirm-required');
    if (state.authorization.status === 'off') return { ok: true, alreadyOff: true };
    beginStopBarrier('revoke');
    const intentWritten = writeStopIntent('revoke');
    runtime.stopBarrier.restartProtected = runtime.stopBarrier.restartProtected || intentWritten;
    const next = clone(state); next.authorization = { status: 'revoked', version: state.authorization.version + 1, updatedAtUtcMs: now() };
    next.due = null; next.restUntilUtcMs = 0; next.revision += 1;
    try { persist(next); } catch (error) { return persistFailureResult(error, { kind: 'revoke' }); }
    runtime.stopBarrier = null; removeStopIntent(); clearTimer(); abortActiveCalls();
    return { ok: true, authorization: clone(next.authorization), pendingDiscarded: Boolean(next.pending), persisted: true };
  }
  function startRest({ minutes, confirm } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    if (confirm !== true) return fail('confirm-required');
    if (runtime.stopBarrier) return fail('stop-pending');
    if (state.authorization.status !== 'active' || !state.policy?.allowedActions.includes('rest')) return fail('rest-not-authorized');
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return fail('invalid-rest-duration');
    const next = clone(state); const at = now(); next.restUntilUtcMs = at + minutes * 60_000; next.revision += 1;
    try { persist(next); } catch { return fail('autonomy-persist-failed'); }
    return { ok: true, restUntilUtcMs: next.restUntilUtcMs };
  }
  function endRest({ confirm } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return bad;
    if (confirm !== true) return fail('confirm-required');
    if (runtime.stopBarrier) return fail('stop-pending');
    if (state.authorization.status !== 'active') return fail('not-active');
    const next = clone(state); next.restUntilUtcMs = 0; next.revision += 1;
    try { persist(next); } catch { return fail('autonomy-persist-failed'); }
    return { ok: true, restEnded: true };
  }

  function recordDirect(outcome, nowUtcMs, cycleId, extra = {}) {
    const next = clone(state); ensureDay(nowUtcMs, next);
    const decision = { atUtcMs: nowUtcMs, cycleId, outcome, modelCalls: 0, ...extra };
    addDecision(next, decision); next.revision += 1;
    try { persist(next); } catch { return fail('autonomy-persist-failed'); }
    return { ok: true, ran: false, outcome, duplicate: false, modelCalls: 0, ...extra };
  }
  async function prepareTrigger({ nowUtcMs, cycleId, candidates } = {}) {
    const bad = loadError ? fail(loadError) : null; if (bad) return { direct: true, result: bad };
    const at = Number.isFinite(nowUtcMs) ? nowUtcMs : now();
    if (runtime.disposed) return { direct: true, result: { ok: true, ran: false, outcome: 'shutdown-before-call', modelCalls: 0, executed: false } };
    if (runtime.stopBarrier) return { direct: true, result: { ok: true, ran: false, outcome: 'stop-pending', modelCalls: 0, executed: false } };
    if (state.authorization.status !== 'active') {
      return { direct: true, result: { ok: true, ran: false, outcome: 'unauthorized', modelCalls: 0, reason: state.authorization.status } };
    }
    const cid = typeof cycleId === 'string' && cycleId ? cycleId : state.due?.cycleId ?? newId('cycle');
    if (typeof resolveOwner === 'function') {
      const ownerNow = await policyOwnerStatus(state.policy);
      if (!ownerNow.ok) {
        return { direct: true, result: ownerBlockResult(ownerBlockOutcome(ownerNow.code), ownerNow.code, at, cid, state.due?.candidates ?? []) };
      }
      runtime.ownerBlock = null;
    }
    if (state.pending) return { direct: true, result: { ok: true, ran: false, duplicate: true, inFlight: true, modelCalls: 0 } };
    const thisKey = cycleDedupeKey(state.policy, state.authorization.version, cid);
    const previous = state.decisions.find((d) => d.dedupeKey === thisKey || (d.dedupeKey === undefined && d.cycleId === cid));
    if (previous) return { direct: true, result: { ok: true, ran: false, duplicate: true, outcome: previous.outcome, modelCalls: 0 } };
    if (state.policy && state.restUntilUtcMs > at) {
      const next = clone(state); ensureDay(at, next);
      const decision = { atUtcMs: at, cycleId: cid, outcome: 'resting', modelCalls: 0, reason: 'authorized-rest' };
      addDecision(next, decision); scheduleNext(next, at); next.revision += 1; persist(next);
      if (!runtime.stopBarrier) armTimer(next.due?.dueAtUtcMs ?? null);
      return { direct: true, result: { ok: true, ran: false, outcome: 'resting', modelCalls: 0, duplicate: false } };
    }
    let list = candidates === undefined ? (state.due?.candidates ?? []) : candidates;
    list = uniqueCandidates(list).filter((c) => CANDIDATE_LABELS[c] === undefined ? false : state.policy.sources[CANDIDATE_LABELS[c]] === true);
    if (list.length === 0) list = enabledCandidates(state.policy);
    if (list.length === 0) return { direct: true, result: recordDirect('no-candidates', at, cid) };
    if (!state.policy.model?.enabled) return { direct: true, result: recordDirect('model-disabled', at, cid, { reasons: ['model-disabled'], candidates: list }) };
    const next = clone(state); ensureDay(at, next); const used = next.budget; const lim = next.policy.model;
    if (used.accountingPending === true) return { direct: true, result: recordDirect('budget-accounting-pending', at, cid, { candidates: list }) };
    if (used.calls + 1 > lim.maxCallsPerDay || used.tokens >= lim.maxTokensPerDay || used.costMicros >= lim.maxCostMicrosPerDay || used.timeMs >= lim.maxTimeMsPerDay) {
      return { direct: true, result: recordDirect('budget-exhausted', at, cid, { candidates: list }) };
    }
    if (typeof invokeModel !== 'function') return { direct: true, result: recordDirect('model-unavailable', at, cid, { candidates: list }) };
    next.pending = { cycleId: cid, startedAtUtcMs: at, authVersion: next.authorization.version, candidates: list, callReserved: false };
    next.revision += 1; persist(next);
    return { direct: false, at, cycleId: cid, candidates: list, policy: clone(next.policy), authVersion: next.authorization.version, startedAtUtcMs: at };
  }
  function usageFrom(raw) {
    const u = raw && typeof raw === 'object' && raw.usage && typeof raw.usage === 'object' ? raw.usage : null;
    if (!u || !Number.isFinite(u.tokens) || u.tokens < 0 || !Number.isFinite(u.costMicros) || u.costMicros < 0) return { known: false, tokens: 0, costMicros: 0 };
    return { known: true, tokens: Math.floor(u.tokens), costMicros: Math.floor(u.costMicros) };
  }
  function classifyIntent(raw, policy) {
    const i = decisionIntent(raw); if (!i.ok) return { outcome: 'invalid-response', executed: false };
    const intent = i.intent;
    if (intent === 'quiet') return { outcome: 'quiet', executed: false, intent };
    if (!['rest', 'review', 'idea', 'defer', 'diary-write'].includes(intent)) return { outcome: 'unknown-intent', executed: false, intent: null };
    if (!policy.allowedActions.includes(intent)) return { outcome: 'unauthorized-action', executed: false, intent };
    if (intent === 'rest') {
      const minutes = raw.minutes;
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return { outcome: 'invalid-response', executed: false, intent };
      return { outcome: 'rest', executed: true, intent, minutes };
    }
    if (intent === 'diary-write') {
      if (typeof writeDiaryEntry !== 'function') return { outcome: 'diary-write-unavailable', executed: false, intent };
      return { outcome: 'diary-write', executed: false, intent };
    }
    return { outcome: intent, executed: false, intent };
  }
  async function triggerDue({ nowUtcMs, cycleId, candidates } = {}) {
    const prep = await exclusive(() => prepareTrigger({ nowUtcMs, cycleId, candidates }));
    if (prep.direct) return prep.result;
    const { at, cycleId: cid, candidates: cands, policy } = prep;
    let built;
    try {
      built = typeof buildContext === 'function'
        ? await buildContext({ audience: policy.audience, candidates: cands, policy, nowUtcMs: at, ownerId: policy.ownerId ?? null, owner: policy.owner ?? null })
        : { candidates: cands, audience: policy.audience, diary: [] };
    } catch (error) {
      return await exclusive(async () => {
        const dayAt = Math.max(now(), at);
        let next = clone(state); ensureDay(dayAt, next);
        const decision = { atUtcMs: dayAt, cycleId: cid, outcome: 'context-failed', modelCalls: 0, candidates: cands };
        let ownerOk = true;
        if (typeof resolveOwner === 'function') {
          const snapshot = state.revision;
          const ownerNow = await policyOwnerStatus(next.policy);
          ownerOk = ownerNow.ok;
          if (state.revision !== snapshot) { next = clone(state); ensureDay(dayAt, next); }
          if (!ownerOk) runtime.ownerBlock = { code: ownerNow.code, outcome: ownerBlockOutcome(ownerNow.code) };
        }
        if (next.pending?.cycleId === cid) next.pending = null;
        if (!ownerOk) next.due = null;
        const canContinue = ownerOk && next.authorization.status === 'active' && !runtime.disposed && !runtime.stopBarrier;
        if (canContinue) scheduleNext(next, dayAt);
        addDecision(next, decision); next.revision += 1; try { persist(next); } catch {}
        if (canContinue) armTimer(next.due?.dueAtUtcMs ?? null);
        return { ok: true, ran: false, outcome: 'context-failed', modelCalls: 0, executed: false, error: String(error?.message ?? error) };
      });
    }
    const gateNow = Math.max(now(), at);
    const gate = await exclusive(async () => {
      let next = clone(state); ensureDay(gateNow, next);
      const deny = (outcome, extra = {}, { halt = false, ownerCode = null } = {}) => {
        if (next.pending?.cycleId === cid) next.pending = null;
        if (halt) next.due = null;
        const canContinue = !halt && next.authorization.status === 'active' && !runtime.disposed && !runtime.stopBarrier;
        if (canContinue) scheduleNext(next, gateNow);
        addDecision(next, { atUtcMs: gateNow, cycleId: cid, outcome, modelCalls: 0, candidates: cands, ...extra });
        next.revision += 1; try { persist(next); } catch {}
        if (halt) { clearTimer(); runtime.ownerBlock = { code: ownerCode, outcome }; }
        else if (canContinue) armTimer(next.due?.dueAtUtcMs ?? null);
        return { direct: true, result: { ok: true, ran: false, outcome, modelCalls: 0, executed: false, ...extra } };
      };
      if (runtime.disposed) return deny('shutdown-before-call');
      if (runtime.stopBarrier) return deny('stop-pending');
      if (next.authorization.status !== 'active' || next.authorization.version !== prep.authVersion) return deny('authorization-changed-before-call');
      if (typeof resolveOwner === 'function') {
        let snapshot = state.revision;
        let ownerNow = await policyOwnerStatus(next.policy);
        if (state.revision !== snapshot) {
          next = clone(state); ensureDay(gateNow, next); snapshot = state.revision;
          if (next.authorization.status !== 'active' || next.authorization.version !== prep.authVersion) return deny('authorization-changed-before-call');
          ownerNow = await policyOwnerStatus(next.policy);
          if (state.revision !== snapshot) {
            // The serial state moved again while re-verifying: fail closed
            // without reserving budget or invoking the model.
            next = clone(state); ensureDay(gateNow, next);
            return deny('authorization-changed-before-call');
          }
        }
        if (!ownerNow.ok) {
          return deny(ownerBlockOutcome(ownerNow.code), { reason: ownerNow.code }, { halt: true, ownerCode: ownerNow.code });
        }
        runtime.ownerBlock = null;
      }
      if (next.restUntilUtcMs > gateNow) return deny('rest-before-call');
      if (next.budget.accountingPending === true) return deny('budget-accounting-pending');
      const lim = next.policy.model; const used = next.budget;
      const remTokens = lim.maxTokensPerDay - used.tokens;
      const remCost = lim.maxCostMicrosPerDay - used.costMicros;
      const remTime = lim.maxTimeMsPerDay - used.timeMs;
      if (used.calls + 1 > lim.maxCallsPerDay || remTokens <= 0 || remCost <= 0 || remTime <= 0) return deny('budget-exhausted');
      const reserve = { tokens: remTokens, costMicros: remCost, timeMs: Math.min(lim.timeoutMs, remTime) };
      used.calls += 1; used.tokens += reserve.tokens; used.costMicros += reserve.costMicros; used.timeMs += reserve.timeMs;
      next.pending = { ...(next.pending ?? {}), cycleId: cid, startedAtUtcMs: gateNow, authVersion: next.authorization.version, candidates: cands, callReserved: true, reserved: reserve };
      next.revision += 1; persist(next);
      return { direct: false, reserve, timeoutMs: reserve.timeMs, policy: clone(next.policy), authVersion: next.authorization.version, at: gateNow };
    });
    if (gate.direct) return gate.result;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    if (controller) runtime.activeControllers.add(controller);
    const startedReal = Date.now();
    let raw = null; let errorCode = null; let timedOut = false;
    try {
      const call = Promise.resolve().then(() => invokeModel({ ...built, signal: controller?.signal, cycleId: cid, timeoutMs: gate.timeoutMs, maxTokens: gate.reserve.tokens, maxCostMicros: gate.reserve.costMicros }));
      let timer;
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; try { controller?.abort?.(); } catch {} reject(Object.assign(new Error('model timeout'), { code: 'model-timeout' })); }, gate.timeoutMs); });
      try { raw = await Promise.race([call, timeout]); } finally { clearTimeout(timer); }
    } catch (error) {
      errorCode = timedOut ? 'timeout' : (error?.code === 'model-timeout' ? 'timeout' : 'model-error');
    } finally { if (controller) runtime.activeControllers.delete(controller); }
    const elapsed = Math.max(0, Date.now() - startedReal);
    return await exclusive(async () => {
      const settledAt = Math.max(now(), gate.at);
      const baseRevision = state.revision;
      const usage = usageFrom(raw);
      const limit = gate.policy.model;
      const applyAccounting = (target) => {
        let overrun = false;
        if (usage.known) {
          target.budget.tokens = target.budget.tokens - gate.reserve.tokens + usage.tokens;
          target.budget.costMicros = target.budget.costMicros - gate.reserve.costMicros + usage.costMicros;
          target.budget.timeMs = target.budget.timeMs - gate.reserve.timeMs + elapsed;
          target.budget.accountingPending = false;
          overrun = target.budget.tokens > limit.maxTokensPerDay || target.budget.costMicros > limit.maxCostMicrosPerDay || target.budget.timeMs > limit.maxTimeMsPerDay;
        } else {
          target.budget.accountingPending = true;
        }
        return overrun;
      };
      const freshSettlement = () => {
        const target = clone(state);
        const overrun = applyAccounting(target);
        if (target.pending?.cycleId === cid) target.pending = null;
        return { target, overrun };
      };
      let settled = freshSettlement();
      let next = settled.target;
      let budgetOverrun = settled.overrun;
      let snapshotRevision = state.revision;
      let ownerState = await policyOwnerStatus(next.policy);
      if (state.revision !== snapshotRevision) {
        // A synchronous stop/change won the race while the resolver was
        // awaited: rebuild from the live state and verify again.
        settled = freshSettlement(); next = settled.target; budgetOverrun = settled.overrun;
        snapshotRevision = state.revision;
        ownerState = await policyOwnerStatus(next.policy);
      }
      const stable = state.revision === snapshotRevision;
      if (!stable) {
        // Still moving: take one last consistent snapshot and discard the
        // stale model result instead of persisting it over a newer stop.
        settled = freshSettlement(); next = settled.target; budgetOverrun = settled.overrun;
      }
      let ownerOk = ownerState.ok;
      const lateAuth = next.authorization.status !== 'active' || next.authorization.version !== gate.authVersion || Boolean(runtime.stopBarrier);
      const discarded = runtime.disposed;
      const resting = !discarded && !lateAuth && ownerOk && next.restUntilUtcMs > settledAt;
      let normalized = null; let forced = null; let expired = false; let forcedReason = null;
      if (!stable) { forced = 'late-result-discarded'; forcedReason = 'state-changed-during-call'; }
      else if (!ownerOk) { forced = 'late-result-discarded'; forcedReason = ownerState.code; }
      else if (lateAuth) { forced = 'late-result-discarded'; forcedReason = 'authorization-changed-during-call'; }
      else if (discarded) forced = 'shutdown-result-discarded';
      else if (resting) forced = 'rest-began-during-call';
      else if (errorCode) forced = errorCode;
      else if (!usage.known) forced = 'usage-unknown';
      else if (budgetOverrun) forced = 'budget-exceeded';
      else {
        const intentCheck = decisionIntent(raw);
        expired = intentCheck.ok && Number.isFinite(raw?.expiresAtUtcMs) && raw.expiresAtUtcMs <= settledAt;
        if (expired) forced = 'expired-intent';
        else normalized = classifyIntent(raw, next.policy);
      }
      runtime.ownerBlock = ownerOk ? null : { code: ownerState.code, outcome: ownerBlockOutcome(ownerState.code) };
      const canContinue = () => stable && ownerOk && next.authorization.status === 'active' && next.authorization.version === gate.authVersion
        && !runtime.disposed && !runtime.stopBarrier;
      const finishBlocked = (outcome, extra = {}) => {
        const decision = { atUtcMs: settledAt, cycleId: cid, outcome, modelCalls: 1, candidates: cands,
          ...(usage.known ? { tokens: usage.tokens, costMicros: usage.costMicros } : {}),
          ...(next.budget.accountingPending ? { accountingPending: true } : {}), ...extra };
        if (!ownerOk || !stable) { next.due = null; clearTimer(); }
        if (canContinue()) scheduleNext(next, settledAt);
        addDecision(next, decision); next.revision += 1; persist(next);
        if (canContinue()) armTimer(next.due?.dueAtUtcMs ?? null);
        return { ok: true, ran: true, outcome, modelCalls: 1, executed: false, ...(usage.known ? { tokens: usage.tokens, costMicros: usage.costMicros } : {}), ...(next.budget.accountingPending ? { accountingPending: true } : {}), ...(extra.reason ? { reason: extra.reason } : {}) };
      };
      if (forced) return finishBlocked(forced, { ...(expired ? { reason: 'expired-at-response' } : forcedReason ? { reason: forcedReason } : {}) });
      const outcome = normalized.outcome;
      if (outcome === 'diary-write') {
        if (!next.policy.allowedActions.includes('diary-write')) normalized = { outcome: 'unauthorized-action', executed: false };
        else {
          // Pre-write check: owner + authorization version + serial state.
          const preWrite = await policyOwnerStatus(next.policy);
          const preWriteClear = preWrite.ok && ownerOk && next.authorization.status === 'active'
            && next.authorization.version === gate.authVersion && !runtime.stopBarrier && !runtime.disposed
            && state.revision === baseRevision;
          if (!preWriteClear) {
            if (state.revision !== baseRevision) { const fresh = freshSettlement(); next = fresh.target; }
            ownerOk = preWrite.ok;
            if (!ownerOk) runtime.ownerBlock = { code: preWrite.code, outcome: ownerBlockOutcome(preWrite.code) };
            return finishBlocked('late-result-discarded', { reason: ownerOk ? 'state-changed-before-write' : preWrite.code });
          }
          let written = null;
          try {
            written = await writeDiaryEntry({
              policy: next.policy, ownerId: next.policy.ownerId ?? null, owner: next.policy.owner ?? null,
              decision: raw, atUtcMs: settledAt, candidates: cands,
            });
          } catch { written = null; }
          // The writer is async; re-check owner and state at the serialization
          // boundary before committing the autonomy-side result.
          const postWrite = await policyOwnerStatus(next.policy);
          const changedDuringWrite = state.revision !== baseRevision || Boolean(runtime.stopBarrier) || runtime.disposed
            || state.authorization.status !== 'active' || state.authorization.version !== gate.authVersion || !postWrite.ok;
          if (changedDuringWrite) {
            const fresh = freshSettlement(); next = fresh.target;
            ownerOk = postWrite.ok;
            if (!ownerOk) runtime.ownerBlock = { code: postWrite.code, outcome: ownerBlockOutcome(postWrite.code) };
            return finishBlocked('late-result-discarded', {
              reason: ownerOk ? 'state-changed-during-write' : postWrite.code,
              ...(written?.ok === true ? { externalWriteCompleted: true } : {}),
            });
          }
          if (written?.ok === true) normalized = { ...normalized, executed: true, diaryWrite: { entryId: written.entry?.id ?? null, revision: written.entry?.revision ?? null } };
          else normalized = { outcome: 'diary-write-failed', executed: false, intent: 'diary-write' };
        }
      }
      let finalOutcome = normalized.outcome;
      const executed = normalized.executed === true;
      let accepted = false; let wish = false;
      if (['quiet', 'review', 'idea', 'defer', 'diary-write'].includes(finalOutcome)) {
        const suggestion = raw && Number.isFinite(raw.suggestedDueAtUtcMs) ? raw.suggestedDueAtUtcMs : null;
        const bounds = next.policy.suggestionBounds;
        if (suggestion !== null) {
          const delayMin = (suggestion - settledAt) / 60_000;
          accepted = delayMin >= bounds.minMinutes && delayMin <= bounds.maxMinutes;
          if (!accepted) { wish = true; next.wishes.push({ kind: 'out-of-range-time', atUtcMs: settledAt, suggestedDueAtUtcMs: suggestion, bounds: clone(bounds), workspaceId: next.policy.workspaceId, sessionId: next.policy.sessionId, audience: next.policy.audience, ownerId: next.policy.ownerId ?? null }); }
        }
        if (finalOutcome === 'idea') { const text = typeof raw?.text === 'string' ? raw.text.slice(0, 500) : ''; next.wishes.push({ kind: 'idea', atUtcMs: settledAt, text, workspaceId: next.policy.workspaceId, sessionId: next.policy.sessionId, audience: next.policy.audience, ownerId: next.policy.ownerId ?? null }); wish = true; }
        addDecision(next, { atUtcMs: settledAt, cycleId: cid, outcome: finalOutcome, modelCalls: 1, candidates: cands, tokens: usage.tokens, costMicros: usage.costMicros, suggestionAccepted: accepted, wishRecorded: wish, ...(normalized.intent ? { intent: normalized.intent } : {}), ...(normalized.diaryWrite ? { diaryWrite: normalized.diaryWrite } : {}) });
        scheduleNext(next, settledAt, accepted ? suggestion : null); next.revision += 1; persist(next);
        if (!runtime.disposed && !runtime.stopBarrier) armTimer(next.due?.dueAtUtcMs ?? null);
        return { ok: true, ran: true, outcome: finalOutcome, modelCalls: 1, executed, suggestionAccepted: accepted, wishRecorded: wish, nextDueAtUtcMs: next.due?.dueAtUtcMs ?? null };
      }
      if (finalOutcome === 'rest') {
        next.restUntilUtcMs = settledAt + normalized.minutes * 60_000;
        addDecision(next, { atUtcMs: settledAt, cycleId: cid, outcome: 'rest', modelCalls: 1, candidates: cands, tokens: usage.tokens, costMicros: usage.costMicros });
        scheduleNext(next, settledAt); next.revision += 1; persist(next);
        if (!runtime.disposed && !runtime.stopBarrier) armTimer(next.due?.dueAtUtcMs ?? null);
        return { ok: true, ran: true, outcome: 'rest', modelCalls: 1, executed: true, nextDueAtUtcMs: next.due?.dueAtUtcMs ?? null };
      }
      addDecision(next, { atUtcMs: settledAt, cycleId: cid, outcome: finalOutcome, modelCalls: 1, candidates: cands, tokens: usage.tokens, costMicros: usage.costMicros });
      scheduleNext(next, settledAt); next.revision += 1; persist(next);
      if (!runtime.disposed && !runtime.stopBarrier) armTimer(next.due?.dueAtUtcMs ?? null);
      return { ok: true, ran: true, outcome: finalOutcome, modelCalls: 1, executed: false, nextDueAtUtcMs: next.due?.dueAtUtcMs ?? null };
    });
  }
  async function onTimer(generation) {
    if (runtime.disposed) return;
    if (runtime.stopBarrier) return;
    const due = state.due && state.due.dueAtUtcMs; if (!due) return;
    if (now() < due - 50) return;
    try { await triggerDue({ nowUtcMs: now(), cycleId: state.due.cycleId, candidates: state.due.candidates }); } catch { runtime.timerError = 'timer-decision-failed'; }
  }
  async function start() {
    if (runtime.disposed) return fail('disposed');
    if (runtime.stopBarrier) return viewState();
    if (state.authorization.status === 'active') {
      if (typeof resolveOwner === 'function') {
        const ownerNow = await policyOwnerStatus(state.policy);
        if (!ownerNow.ok) {
          runtime.ownerBlock = { code: ownerNow.code, outcome: ownerBlockOutcome(ownerNow.code) };
          clearTimer();
          return viewState();
        }
        runtime.ownerBlock = null;
      }
      if (!state.due) { const next = clone(state); scheduleNext(next, now()); next.revision += 1; try { persist(next); } catch { return fail('autonomy-persist-failed'); } }
      armTimer(state.due.dueAtUtcMs);
    } else {
      runtime.ownerBlock = null;
    }
    return viewState();
  }
  function dispose() { runtime.disposed = true; clearTimer(); abortActiveCalls(); }

  return { start, dispose, viewState, previewPolicy, applyPolicyPreview, pause, resume, cancel, startRest, endRest, triggerDue, statePath: absolute };
}
