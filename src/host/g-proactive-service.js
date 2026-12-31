/**
 * G proactive communication, phase 1 (4.7.0).
 *
 * The real sources are the user's F timed review (same stable review id and
 * due instant) and, only when the policy separately enables `sources.dates`,
 * the user's date/anniversary reminder events. The only real channel is the
 * in-plugin local reminder centre: it becomes visible when the page is opened
 * or refreshed, never by a claimed desktop push or external delivery. No model
 * is called here.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  describeGPolicy, evaluateGProactive, gAllowedWindowText, gPeriodKeys, nextGPeriodBoundary,
  parseGPolicyText, validateGPolicy,
} from '../core/g-proactive.js';

export const G_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const G_PROACTIVE_STATE_SCHEMA_VERSION = 1;
// R1 owner-aware Host state uses v2; 4.18 rejects it instead of ignoring the
// fish and execution-generation fields on policies and records.
const G_PROACTIVE_STATE_STORAGE_VERSION = 2;
const MAX_EVENTS = 200;
const ORDINARY_SOURCE_TYPES = new Set(['autonomous-share', 'local-advice', 'autonomous-synthetic']);

function fail(code, detail = null) { return { ok: false, code, ...(detail === null ? {} : { detail }) }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function newId(prefix) { return `${prefix}_${crypto.randomBytes(9).toString('hex')}`; }
function token() { return crypto.randomBytes(24).toString('base64url'); }
function isText(value) { return typeof value === 'string' && value.trim().length > 0; }
function lifeCommitGate(canCommit) {
  if (typeof canCommit !== 'function') return { ok: true };
  try {
    const result = canCommit();
    if (result === true) return { ok: true };
    if (result && typeof result === 'object') return result;
    return { ok: false, reason: 'life-authorization-revoked' };
  } catch { return { ok: false, reason: 'life-permission-check-failed' }; }
}
function scopeOf(input) {
  if (!input || typeof input !== 'object') return null;
  const { workspaceId, sessionId, contextAudience } = input;
  if (!isText(workspaceId) || !isText(sessionId) || !isText(contextAudience)) return null;
  return { workspaceId, sessionId, contextAudience };
}
export function gScopeKey(scope) {
  return `gsc_${crypto.createHash('sha256').update(JSON.stringify([scope.workspaceId, scope.sessionId, scope.contextAudience])).digest('hex').slice(0, 24)}`;
}
function emptyState() {
  return { schemaVersion: G_PROACTIVE_STATE_SCHEMA_VERSION, revision: 0, policies: {}, reminders: [], reservations: [], events: [], usage: {}, terminalDecisions: [] };
}
function validState(raw) {
  if (!raw || (raw.schemaVersion !== G_PROACTIVE_STATE_SCHEMA_VERSION
    && raw.schemaVersion !== G_PROACTIVE_STATE_STORAGE_VERSION)) return false;
  if (!Number.isInteger(raw.revision) || !raw.policies || typeof raw.policies !== 'object' || Array.isArray(raw.policies)) return false;
  if (!Array.isArray(raw.reminders) || !Array.isArray(raw.reservations) || !Array.isArray(raw.events)) return false;
  if (!raw.usage || typeof raw.usage !== 'object' || Array.isArray(raw.usage)) return false;
  if (raw.terminalDecisions !== undefined && !Array.isArray(raw.terminalDecisions)) return false;
  return true;
}
function sourceIdsOf(reminder) {
  return (Array.isArray(reminder.sourceRefs) ? reminder.sourceRefs : [])
    .filter((ref) => ref && ref.kind === 'f-timed-review' && typeof ref.id === 'string').map((ref) => ref.id);
}
const DATE_SOURCE = 'dates-occasion';
// The dates source is authorized only by an explicit `sources.dates === true`
// on the stored policy. A missing, false, malformed or stale value is no date
// authorization at all.
function datesAuthorized(policy) {
  return policy?.sources?.dates === true;
}
function dateRefsOf(reminder) {
  return (Array.isArray(reminder?.sourceRefs) ? reminder.sourceRefs : [])
    .filter((ref) => ref && ref.kind === DATE_SOURCE);
}
function isDateReminder(reminder) {
  return dateRefsOf(reminder).length > 0
    || reminder?.sourceType === DATE_SOURCE
    || reminder?.kind === 'date-reminder';
}
function isDateReservation(reservation) {
  return reservation?.sourceType === DATE_SOURCE || reservation?.sourceRef?.kind === DATE_SOURCE;
}
function safeReminderText(value, max) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max && !/[\r\n]/.test(trimmed) ? trimmed : null;
}
function isDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof value === 'string' ? value : '');
  if (!match) return false;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function dateCandidateId(eventId) {
  return `gcand_dates_${crypto.createHash('sha256').update(String(eventId)).digest('hex').slice(0, 24)}`;
}
function appendEvent(state, event) {
  const fingerprint = [event.scopeKey, event.ownerId ?? '', event.eventId ?? '', event.candidateId ?? '', event.decision ?? '', event.outcome ?? '', event.reason ?? ''].join('|');
  const exists = state.events.slice(-40).some((old) => old.fingerprint === fingerprint);
  if (exists) return false;
  state.events.push({ ...event, fingerprint });
  if (state.events.length > MAX_EVENTS) state.events = state.events.slice(-MAX_EVENTS);
  return true;
}
function eventOutcome(decision) {
  if (decision.outcome === 'wait') return 'deferred';
  if (decision.outcome === 'drop') return decision.reason === 'expired' ? 'expired' : 'failed';
  if (decision.outcome === 'block') {
    if (decision.reason === 'unauthorized') return 'unauthorized';
    if (['paused', 'stopped', 'stop-pending', 'source-cancelled', 'source-invalid', 'source-disabled'].includes(decision.reason)) return 'cancelled';
    return 'failed';
  }
  if (decision.outcome === 'capability-unavailable') return 'failed';
  if (decision.outcome === 'merge') return 'merged';
  if (decision.outcome === 'quiet') return 'quiet';
  return decision.outcome;
}

export function createGProactiveService({
  statePath, now = () => Date.now(), listTimedReviewEvents = null,
  listDateReminderEvents = null, getAutonomyView = null, deliverLocal = null,
  ordinaryArbiter = null, resolveOwner = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createGProactiveService requires statePath');
  const absolute = path.resolve(statePath);
  const stopGuardPath = `${absolute}.stop-intent.json`;
  const previews = new Map();
  const stopBarriers = new Map();
  // R1-04: when the Host supplies resolveOwner, a policy may only execute for
  // the fish the trusted resolver reports for the same channel right now.
  // Without the resolver the legacy (unowned) behaviour is preserved so old
  // callers and tests keep working.
  const ownerEnforced = typeof resolveOwner === 'function';
  let state = emptyState(); let loadError = null;
  let recovered = false;
  function ownerFromResolved(resolved) {
    if (!resolved || resolved.ok !== true) return null;
    const ownerId = isText(resolved.individualId) ? resolved.individualId.trim()
      : (isText(resolved.ownerId) ? resolved.ownerId.trim() : null);
    if (!ownerId) return null;
    return {
      ownerId,
      ...(isText(resolved.channelKey) ? { channelKey: resolved.channelKey.trim() } : {}),
      ...(resolved.channelId !== undefined ? { channelId: resolved.channelId ?? null } : {}),
      channelRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
    };
  }
  function sameOwner(stored, current) {
    if (!stored || !current || !isText(stored.ownerId) || stored.ownerId !== current.ownerId) return false;
    if (Number.isInteger(stored.channelRevision)) {
      if (!Number.isInteger(current.channelRevision)) return false;
      if (stored.channelRevision !== current.channelRevision) return false;
    }
    return true;
  }
  async function resolveCurrentOwner(scope) {
    if (!ownerEnforced) return { ok: true, enforced: false, owner: null };
    try {
      const resolved = await resolveOwner({
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      });
      if (!resolved || resolved.ok !== true) {
        return { ok: false, enforced: true, owner: null, code: isText(resolved?.code) ? resolved.code : 'owner-unresolved' };
      }
      if (isText(resolved.workspaceId) && resolved.workspaceId !== scope.workspaceId) {
        return { ok: false, enforced: true, owner: null, code: 'owner-workspace-mismatch' };
      }
      const owner = ownerFromResolved(resolved);
      if (!owner) return { ok: false, enforced: true, owner: null, code: 'owner-required' };
      return { ok: true, enforced: true, owner };
    } catch { return { ok: false, enforced: true, owner: null, code: 'owner-resolution-failed' }; }
  }
  function ownerOf(policy) { return isText(policy?.owner?.ownerId) ? policy.owner.ownerId : null; }
  function ownerProblem(policy, current) {
    if (!ownerEnforced || !policy) return null;
    if (!isText(policy.owner?.ownerId)) return 'g-owner-authorization-required';
    if (!current || current.ok !== true) return isText(current?.code) ? current.code : 'owner-unresolved';
    if (!sameOwner(policy.owner, current.owner)) return 'g-owner-changed';
    return null;
  }
  function ownerMatches(record, ownerId) {
    if (!ownerEnforced) return true;
    return (record?.ownerId ?? null) === (ownerId ?? null);
  }
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid state');
      state = { ...emptyState(), ...raw };
      // A reservation survived a crash before its commit record. It is NOT a
      // stored reminder and must never be resent automatically.
      for (const reservation of state.reservations) {
        if (reservation.status === 'reserved') {
          reservation.status = 'unknown';
          reservation.recoveredAtUtcMs = Number(now());
          reservation.reason = 'process-restarted-after-reservation';
          recovered = true;
          appendEvent(state, { scopeKey: reservation.scopeKey, eventId: reservation.eventId, candidateId: reservation.candidateId, decision: 'communicate', outcome: 'unknown', reason: reservation.reason, atUtcMs: Number(now()), groupId: reservation.groupId });
        }
      }
    }
  } catch { loadError = 'g-state-invalid'; }
  try {
    if (fs.existsSync(stopGuardPath)) {
      const guard = JSON.parse(fs.readFileSync(stopGuardPath, 'utf8'));
      for (const item of Array.isArray(guard?.guards) ? guard.guards : []) {
        if (typeof item?.scopeKey !== 'string') continue;
        const policy = state.policies[item.scopeKey];
        if (policy?.authorization?.status === 'active') stopBarriers.set(item.scopeKey, {
          atUtcMs: Number.isFinite(item.atUtcMs) ? item.atUtcMs : Number(now()),
          authorizationVersion: item.authorizationVersion ?? policy.authorization.version,
          restartProtected: true,
        });
      }
    }
  } catch { /* a malformed guard never grants permission; it may only leave the previous state */ }
  const clock = () => Number(now());
  const runtime = { disposed: false };
  let stateStale = false;
  const deliveryErrors = new Map();
  let tail = Promise.resolve();
  function exclusive(fn) {
    const run = tail.then(() => {
      const bad = invalid(); if (bad) return bad;
      return fn();
    }, () => {
      const bad = invalid(); if (bad) return bad;
      return fn();
    });
    tail = run.catch(() => {});
    return run;
  }
  function stateError(code, detail = code) { const error = new Error(detail); error.gCode = code; return error; }
  function diskState() {
    if (!fs.existsSync(absolute)) return { exists: false, revision: null };
    try {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      return { exists: true, revision: Number.isInteger(raw?.revision) ? raw.revision : null };
    } catch { return { exists: true, revision: null }; }
  }
  function stateGuard() {
    if (runtime.disposed) return fail('g-instance-disposed');
    if (stateStale) return fail('g-state-changed');
    const disk = diskState();
    const changed = disk.exists ? disk.revision !== state.revision : state.revision !== 0;
    if (changed) { stateStale = true; return fail('g-state-changed'); }
    return null;
  }
  function persistCode(error, fallback = 'g-persist-failed') {
    return ['g-instance-disposed', 'g-state-changed'].includes(error?.gCode) ? error.gCode : fallback;
  }
  function persist(next) {
    if (runtime.disposed) throw stateError('g-instance-disposed');
    if (stateStale) throw stateError('g-state-changed');
    const disk = diskState();
    const changed = disk.exists ? disk.revision !== state.revision : state.revision !== 0;
    if (changed) { stateStale = true; throw stateError('g-state-changed'); }
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const stored = ownerEnforced ? { ...next, schemaVersion: G_PROACTIVE_STATE_STORAGE_VERSION } : next;
    try { fs.writeFileSync(temp, `${JSON.stringify(stored, null, 2)}\n`, 'utf8'); fs.renameSync(temp, absolute); }
    catch (error) { try { fs.rmSync(temp, { force: true }); } catch { /* original error is the useful one */ } throw error; }
    state = stored;
  }
  function writeStopGuard() {
    try {
      if (stopBarriers.size === 0) { fs.rmSync(stopGuardPath, { force: true }); return true; }
      fs.mkdirSync(path.dirname(stopGuardPath), { recursive: true });
      const guards = [...stopBarriers.entries()].map(([scopeKey, item]) => ({ scopeKey, atUtcMs: item.atUtcMs, authorizationVersion: item.authorizationVersion }));
      fs.writeFileSync(stopGuardPath, `${JSON.stringify({ schemaVersion: 1, guards }, null, 2)}\n`, 'utf8');
      return true;
    } catch { return false; }
  }
  function guardProtectsScope(key) {
    if (!fs.existsSync(stopGuardPath)) return false;
    try {
      const guard = JSON.parse(fs.readFileSync(stopGuardPath, 'utf8'));
      return Array.isArray(guard?.guards) && guard.guards.some((item) => item?.scopeKey === key);
    } catch { return null; }
  }
  function invalid() {
    if (runtime.disposed) return fail('g-instance-disposed');
    if (stateStale) return fail('g-state-changed');
    return loadError ? fail(loadError) : null;
  }
  function policyFor(scope, key = gScopeKey(scope)) { return state.policies[key] ?? null; }
  function phaseFor(policy, key, ownerBlock = null) {
    if (!policy) return 'off';
    if (stopBarriers.has(key) && policy.authorization?.status !== 'stopped') return 'stop-pending';
    if (ownerBlock) return ownerBlock;
    return policy.authorization?.status ?? 'off';
  }
  function sameCandidateScope(candidate, scope) {
    return candidate?.workspaceId === scope.workspaceId && candidate?.sessionId === scope.sessionId
      && candidate?.contextAudience === scope.contextAudience;
  }
  async function readSource(scope, owner = null) {
    if (typeof listTimedReviewEvents !== 'function') return { ok: false, available: false, code: 'g-source-unavailable', reviews: [], blocked: false, reason: 'g-source-unavailable' };
    const ownerId = isText(owner?.ownerId) ? owner.ownerId : null;
    try {
      // R1-05: the trusted policy owner travels into the F query; F scopes the
      // timed reviews to that fish. Never fetch with ownerReview/management.
      const query = ownerId ? { ...scope, ownerId } : { ...scope };
      const raw = await listTimedReviewEvents(query);
      if (Array.isArray(raw)) {
        // Test doubles may return a bare metadata array. The production F
        // adapter returns the structured object below.
        const reviews = raw.filter((item) => item && typeof item.id === 'string' && Number.isFinite(item.dueAtUtcMs) && Number.isFinite(item.createdAtUtcMs)
          && (!ownerId || !Object.prototype.hasOwnProperty.call(item, 'ownerId') || item.ownerId === ownerId)).map((item) => ({
          id: item.id, dueAtUtcMs: item.dueAtUtcMs, createdAtUtcMs: item.createdAtUtcMs,
        }));
        return { ok: true, available: true, blocked: false, reason: null, reviews };
      }
      if (!raw || raw.ok !== true) return { ok: false, available: false, code: raw?.code ?? 'g-source-unavailable', reviews: [], blocked: false, reason: raw?.code ?? 'g-source-unavailable' };
      if (raw.blocked === true) return { ok: true, available: true, blocked: true, reason: raw.reason ?? 'source-revoked', reviews: [] };
      const reviews = [];
      for (const item of Array.isArray(raw.reviews) ? raw.reviews : []) {
        if (!item || typeof item.id !== 'string' || !item.id || !Number.isFinite(item.dueAtUtcMs) || !Number.isFinite(item.createdAtUtcMs)) continue;
        if (ownerId && Object.prototype.hasOwnProperty.call(item, 'ownerId') && item.ownerId !== ownerId) continue;
        if (item.workspaceId !== undefined && (item.workspaceId !== scope.workspaceId || item.sessionId !== scope.sessionId || item.contextAudience !== scope.contextAudience)) continue;
        reviews.push({ id: item.id, dueAtUtcMs: item.dueAtUtcMs, createdAtUtcMs: item.createdAtUtcMs });
      }
      return { ok: true, available: true, blocked: false, reason: null, reviews };
    } catch { return { ok: false, available: false, code: 'g-source-failed', reviews: [], blocked: false, reason: 'g-source-failed' }; }
  }
  function normalizeDateEvents(raw, scope) {
    const events = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      let scopeMismatch = false;
      for (const field of ['workspaceId', 'sessionId', 'contextAudience']) {
        if (item[field] !== undefined && item[field] !== scope[field]) { scopeMismatch = true; break; }
      }
      if (scopeMismatch) continue;
      if (!isText(item.eventId) || !isText(item.recordId) || !isText(item.node)) continue;
      if (typeof item.occurrenceDate !== 'string' || !isDateKey(item.occurrenceDate)) continue;
      if (!Number.isFinite(item.dueAtUtcMs)) continue;
      if (!(Number.isFinite(item.sourceRevision) || isText(item.sourceRevision))) continue;
      if (item.createdAtUtcMs !== undefined && item.createdAtUtcMs !== null && !Number.isFinite(item.createdAtUtcMs)) continue;
      if (item.armedAtUtcMs !== undefined && item.armedAtUtcMs !== null && !Number.isFinite(item.armedAtUtcMs)) continue;
      if (seen.has(item.eventId)) continue;
      seen.add(item.eventId);
      const title = safeReminderText(item.title, 500);
      const summary = safeReminderText(item.summary, 2000);
      events.push({
        eventId: item.eventId, recordId: item.recordId, occurrenceDate: item.occurrenceDate, node: item.node,
        dueAtUtcMs: item.dueAtUtcMs,
        createdAtUtcMs: Number.isFinite(item.createdAtUtcMs) ? item.createdAtUtcMs : null,
        armedAtUtcMs: Number.isFinite(item.armedAtUtcMs) ? item.armedAtUtcMs : null,
        sourceRevision: item.sourceRevision,
        ...(title ? { title } : {}),
        ...(summary ? { summary } : {}),
      });
    }
    events.sort((left, right) => left.dueAtUtcMs - right.dueAtUtcMs || left.eventId.localeCompare(right.eventId));
    return events;
  }
  async function readDateSource(scope) {
    const unavailable = (code) => ({ ok: false, available: false, code, events: [], blocked: false, reason: code });
    if (typeof listDateReminderEvents !== 'function') return unavailable('g-dates-source-unavailable');
    try {
      const raw = await listDateReminderEvents(scope);
      if (Array.isArray(raw)) return { ok: true, available: true, blocked: false, reason: null, events: normalizeDateEvents(raw, scope) };
      if (!raw || raw.ok !== true) return unavailable(raw?.code ?? 'g-dates-source-unavailable');
      if (raw.available === false) return unavailable(raw?.code ?? 'g-dates-source-unavailable');
      if (raw.blocked === true) {
        return { ok: true, available: true, blocked: true, reason: isText(raw.reason) ? raw.reason : 'dates-source-blocked', events: [] };
      }
      const entries = Array.isArray(raw.events) ? raw.events : Array.isArray(raw.reminders) ? raw.reminders : [];
      return { ok: true, available: true, blocked: false, reason: null, events: normalizeDateEvents(entries, scope) };
    } catch {
      return unavailable('g-dates-source-failed');
    }
  }
  function eligibleDateEvent(event, policy) {
    if (!datesAuthorized(policy)) return false;
    const appliedAt = policy.authorization?.appliedAtUtcMs;
    if (!Number.isFinite(appliedAt)) return false;
    let floor = appliedAt;
    if (Number.isFinite(event.armedAtUtcMs) && event.armedAtUtcMs > floor) floor = event.armedAtUtcMs;
    // Never backfill a node that was already due before authorization or
    // before the source armed that node.
    return event.dueAtUtcMs >= floor;
  }
  function candidateForDateEvent(event, policy, scope) {
    const candidate = {
      id: dateCandidateId(event.eventId), source: DATE_SOURCE, eventId: event.eventId,
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      ownerId: ownerOf(policy), ...(policy.owner ? { owner: clone(policy.owner) } : {}),
      channel: policy.channel, category: DATE_SOURCE, mergeGroup: null, kind: 'date-reminder',
      dueAtUtcMs: event.dueAtUtcMs,
      expiresAtUtcMs: event.dueAtUtcMs + policy.dueWindowMinutes * 60 * 1000,
      createdAtUtcMs: Number.isFinite(event.createdAtUtcMs) ? event.createdAtUtcMs : clock(),
      armedAtUtcMs: Number.isFinite(event.armedAtUtcMs) ? event.armedAtUtcMs : null,
      authorizationVersion: policy.authorization.version,
      sourceRevision: event.sourceRevision,
      sourceRef: {
        kind: DATE_SOURCE, id: event.recordId, occurrenceDate: event.occurrenceDate,
        node: event.node, revision: event.sourceRevision,
      },
    };
    if (event.title) candidate.title = event.title;
    if (event.summary) candidate.summary = event.summary;
    return candidate;
  }
  function usageFor(scopeKey, policy, nowMs, excludeGroupId = null, usageLane = 'all') {
    const empty = { dailyCount: 0, weeklyCount: 0, lastDeliveredAtUtcMs: null };
    if (!policy) return empty;
    const keys = gPeriodKeys(nowMs, policy.timeZone);
    const history = Array.isArray(state.usage[scopeKey]) ? state.usage[scopeKey] : [];
    const ordinaryGroups = new Set(state.reservations
      .filter((item) => item.scopeKey === scopeKey && ORDINARY_SOURCE_TYPES.has(item.sourceType))
      .map((item) => item.groupId));
    let dailyCount = 0; let weeklyCount = 0; let last = null;
    for (const item of history) {
      if (excludeGroupId && item?.groupId === excludeGroupId) continue;
      if (!Number.isFinite(item?.atUtcMs) || item.atUtcMs > nowMs) continue;
      if (usageLane === 'protected' && ordinaryGroups.has(item.groupId)) continue;
      if (usageLane === 'ordinary' && !ordinaryGroups.has(item.groupId)) continue;
      const itemKeys = gPeriodKeys(item.atUtcMs, policy.timeZone);
      if (itemKeys.dayKey === keys.dayKey) dailyCount += 1;
      if (itemKeys.weekKey === keys.weekKey) weeklyCount += 1;
      if (last === null || item.atUtcMs > last) last = item.atUtcMs;
    }
    return { dailyCount, weeklyCount, lastDeliveredAtUtcMs: last };
  }
  function buildContext(scopeKey, policy, nowMs, options = {}) {
    const excludeGroupId = options.excludeGroupId ?? null;
    const ownerId = ownerEnforced ? ownerOf(policy) : null;
    const reservations = state.reservations.filter((item) => item.scopeKey === scopeKey && item.groupId !== excludeGroupId
      && ownerMatches(item, ownerId));
    const delivered = reservations.filter((item) => ['stored-local', 'channel-accepted', 'delivered'].includes(item.status)).map((item) => item.eventId);
    const reserved = reservations.filter((item) => ['reserved', 'unknown'].includes(item.status)).map((item) => item.eventId);
    const cancelled = reservations.filter((item) => ['cancelled'].includes(item.status)).map((item) => item.eventId);
    return {
      nowUtcMs: nowMs,
      authorization: { status: phaseFor(policy, scopeKey, options.ownerBlock ?? null) === 'stop-pending' ? 'active' : policy.authorization.status, version: policy.authorization.version },
      stopBarrier: stopBarriers.has(scopeKey),
      deliveredEventIds: delivered, reservedEventIds: reserved, cancelledEventIds: cancelled,
      terminalEventIds: (Array.isArray(state.terminalDecisions) ? state.terminalDecisions : []).filter((item) => item.scopeKey === scopeKey
        && ownerMatches(item, ownerId)).map((item) => item.eventId),
      usage: usageFor(scopeKey, policy, nowMs, excludeGroupId, options.usageLane ?? 'all'),
      autonomyResting: options.autonomyResting === true,
      capabilities: { delegatedDecision: false, quietJudgment: false },
      ...options.context,
    };
  }
  function candidateForReview(review, policy, scope) {
    return {
      id: `gcand_${review.id}`, source: 'delegated-timed-review', eventId: review.id,
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      ownerId: ownerOf(policy), ...(policy.owner ? { owner: clone(policy.owner) } : {}),
      channel: policy.channel, category: 'timed-review', mergeGroup: 'timed-review',
      dueAtUtcMs: review.dueAtUtcMs, expiresAtUtcMs: review.dueAtUtcMs + policy.dueWindowMinutes * 60 * 1000,
      createdAtUtcMs: review.createdAtUtcMs, authorizationVersion: policy.authorization.version,
      sourceRef: { kind: 'f-timed-review', id: review.id },
    };
  }
  function eligibleReview(review, policy) {
    if (!policy.sources.timedReview) return false;
    if (policy.includeExistingTimedReviews) return true;
    return Number.isFinite(review.createdAtUtcMs) && review.createdAtUtcMs >= (policy.authorization.appliedAtUtcMs ?? 0);
  }
  function invalidateFromSource(next, scope, key, source, nowMs, ownerId = null) {
    if (!source.ok) return false; // unreadable is not proof of deletion; fail closed by not delivering, keep records
    const present = new Set(source.reviews.map((review) => review.id));
    let changed = false;
    for (const reminder of next.reminders) {
      if (reminder.scopeKey !== key || reminder.status === 'cancelled' || reminder.status === 'dismissed') continue;
      if (ownerEnforced && !ownerMatches(reminder, ownerId)) continue;
      if (isDateReminder(reminder)) continue; // dates invalidates only its own source
      const ids = sourceIdsOf(reminder);
      if (source.blocked || ids.some((id) => !present.has(id))) {
        reminder.status = 'cancelled';
        reminder.invalidatedAtUtcMs = nowMs;
        reminder.invalidatedReason = source.blocked ? source.reason : 'source-missing';
        changed = true;
        appendEvent(next, { scopeKey: key, ownerId, eventId: ids[0] ?? null, decision: 'communicate', outcome: 'cancelled', reason: reminder.invalidatedReason, atUtcMs: nowMs, reminderId: reminder.id });
      }
    }
    for (const reservation of next.reservations) {
      if (reservation.scopeKey !== key || reservation.status !== 'reserved') continue;
      if (ownerEnforced && !ownerMatches(reservation, ownerId)) continue;
      if (isDateReservation(reservation)) continue; // dates invalidates only its own source
      if (source.blocked || !present.has(reservation.eventId)) {
        reservation.status = 'cancelled';
        reservation.reason = source.blocked ? source.reason : 'source-missing';
        reservation.cancelledAtUtcMs = nowMs;
        changed = true;
        appendEvent(next, { scopeKey: key, ownerId, eventId: reservation.eventId, candidateId: reservation.candidateId, decision: 'communicate', outcome: 'cancelled', reason: reservation.reason, atUtcMs: nowMs, groupId: reservation.groupId });
      }
    }
    return changed;
  }
  function reminderRevision(reminder) {
    if (reminder.sourceRevision !== undefined) return reminder.sourceRevision;
    return dateRefsOf(reminder)[0]?.revision;
  }
  function dateEventForReminder(reminder, byId, events) {
    if (typeof reminder.eventId === 'string' && byId.has(reminder.eventId)) return byId.get(reminder.eventId);
    for (const ref of dateRefsOf(reminder)) {
      const found = events.find((event) => event.recordId === ref.id
        && event.occurrenceDate === ref.occurrenceDate && event.node === ref.node);
      if (found) return found;
    }
    return null;
  }
  function redactDateReminder(reminder) {
    let changed = false;
    if (Object.prototype.hasOwnProperty.call(reminder, 'title')) { delete reminder.title; changed = true; }
    if (Object.prototype.hasOwnProperty.call(reminder, 'summary')) { delete reminder.summary; changed = true; }
    if (reminder.redacted !== true) { reminder.redacted = true; changed = true; }
    return changed;
  }
  function updateDateReminderText(reminder, event) {
    let changed = false;
    const title = event.title ?? null;
    const summary = event.summary ?? null;
    if ((reminder.title ?? null) !== title) {
      if (title) reminder.title = title; else delete reminder.title;
      changed = true;
    }
    if ((reminder.summary ?? null) !== summary) {
      if (summary) reminder.summary = summary; else delete reminder.summary;
      changed = true;
    }
    if (reminder.redacted === true) { delete reminder.redacted; changed = true; }
    return changed;
  }
  function reminderDateEventId(reminder) {
    if (typeof reminder.eventId === 'string' && reminder.eventId) return reminder.eventId;
    const ref = dateRefsOf(reminder)[0];
    return ref ? `${ref.id}:${ref.occurrenceDate ?? ''}:${ref.node ?? ''}` : null;
  }
  function invalidateDateSource(next, key, source, nowMs, ownerId = null) {
    if (!source.ok) return false; // unavailable is not proof of deletion; keep records
    const events = source.blocked ? [] : source.events;
    const byId = new Map(events.map((event) => [event.eventId, event]));
    const staleReason = (reminder) => {
      if (source.blocked) return source.reason ?? 'dates-source-blocked';
      const current = dateEventForReminder(reminder, byId, events);
      if (!current) return 'source-missing';
      return reminderRevision(reminder) !== current.sourceRevision ? 'source-changed' : null;
    };
    let changed = false;
    for (const reminder of next.reminders) {
      if (reminder.scopeKey !== key || !isDateReminder(reminder)) continue;
      if (ownerEnforced && !ownerMatches(reminder, ownerId)) continue;
      const reason = staleReason(reminder);
      if (reason) {
        if (reminder.status !== 'cancelled' && reminder.status !== 'dismissed') {
          reminder.status = 'cancelled';
          reminder.invalidatedAtUtcMs = nowMs;
          reminder.invalidatedReason = reason;
          changed = true;
          appendEvent(next, {
            scopeKey: key, ownerId, eventId: reminderDateEventId(reminder), decision: 'communicate',
            outcome: 'cancelled', reason, atUtcMs: nowMs, reminderId: reminder.id,
          });
        }
        // A date reminder must not retain an old or hidden title after its
        // source became stale, missing, or blocked.
        if (redactDateReminder(reminder)) changed = true;
      } else if (['stored-local', 'channel-accepted', 'delivered'].includes(reminder.status)) {
        const current = dateEventForReminder(reminder, byId, events);
        if (updateDateReminderText(reminder, current)) changed = true;
      }
    }
    for (const reservation of next.reservations) {
      if (reservation.scopeKey !== key || !isDateReservation(reservation)) continue;
      if (ownerEnforced && !ownerMatches(reservation, ownerId)) continue;
      // Successfully delivered/stored reservations stay as dedupe evidence.
      // Only an in-flight or crashed reservation is cancelled as stale.
      if (!['reserved', 'unknown'].includes(reservation.status)) continue;
      let reason = null;
      if (source.blocked) reason = source.reason ?? 'dates-source-blocked';
      else {
        const current = byId.get(reservation.eventId);
        if (!current) reason = 'source-missing';
        else {
          const revision = reservation.sourceRevision !== undefined
            ? reservation.sourceRevision : reservation.sourceRef?.revision;
          if (revision !== current.sourceRevision) reason = 'source-changed';
        }
      }
      if (!reason) continue;
      reservation.status = 'cancelled';
      reservation.reason = reason;
      reservation.cancelledAtUtcMs = nowMs;
      changed = true;
      appendEvent(next, {
        scopeKey: key, ownerId, eventId: reservation.eventId, candidateId: reservation.candidateId,
        decision: 'communicate', outcome: 'cancelled', reason, atUtcMs: nowMs, groupId: reservation.groupId,
      });
    }
    return changed;
  }
  /**
   * Revoke every date record without reading E. This is used when the policy
   * drops `sources.dates` (or never authorized it) and as a read-time guard
   * for old state: stored reminder kind/sourceRefs and reservation metadata are
   * enough to cancel and redact, while delivered date reservations stay as
   * dedupe evidence and F records are never touched.
   */
  function invalidateDisabledDateSource(next, key, nowMs, ownerId = null) {
    const reason = 'source-disabled';
    let changed = false;
    for (const reminder of next.reminders) {
      if (reminder.scopeKey !== key || !isDateReminder(reminder)) continue;
      if (ownerEnforced && !ownerMatches(reminder, ownerId)) continue;
      if (reminder.status !== 'cancelled' && reminder.status !== 'dismissed') {
        reminder.status = 'cancelled';
        reminder.invalidatedAtUtcMs = nowMs;
        reminder.invalidatedReason = reason;
        changed = true;
        appendEvent(next, {
          scopeKey: key, ownerId, eventId: reminderDateEventId(reminder), decision: 'communicate',
          outcome: 'cancelled', reason, atUtcMs: nowMs, reminderId: reminder.id,
        });
      }
      // A revoked date reminder must not keep an old title or summary even if
      // it was already terminal.
      if (redactDateReminder(reminder)) changed = true;
    }
    for (const reservation of next.reservations) {
      if (reservation.scopeKey !== key || !isDateReservation(reservation)) continue;
      if (ownerEnforced && !ownerMatches(reservation, ownerId)) continue;
      // Delivered/stored date reservations remain for replay prevention. Only
      // an in-flight or crashed reservation is cancelled.
      if (!['reserved', 'unknown'].includes(reservation.status)) continue;
      reservation.status = 'cancelled';
      reservation.reason = reason;
      reservation.cancelledAtUtcMs = nowMs;
      changed = true;
      appendEvent(next, {
        scopeKey: key, ownerId, eventId: reservation.eventId, candidateId: reservation.candidateId,
        decision: 'communicate', outcome: 'cancelled', reason, atUtcMs: nowMs, groupId: reservation.groupId,
      });
    }
    return changed;
  }
  async function autonomyResting() {
    if (typeof getAutonomyView !== 'function') return false;
    try { const view = await getAutonomyView(); return view?.phase === 'resting'; } catch { return false; }
  }
  async function revalidateDelivery(scope, key, group, policyVersion, owner = null) {
    const policy = state.policies[key];
    if (!policy || policy.authorization.status !== 'active' || policy.authorization.version !== policyVersion) return { ok: false, reason: 'authorization-changed' };
    if (stopBarriers.has(key)) return { ok: false, reason: 'stop-pending' };
    const reviewCandidates = group.candidates.filter((candidate) => candidate.source === 'delegated-timed-review');
    if (reviewCandidates.length > 0) {
      const source = await readSource(scope, owner ?? policy.owner ?? null);
      if (!source.ok) return { ok: false, reason: source.reason ?? 'source-unavailable' };
      if (source.blocked) return { ok: false, reason: source.reason };
      const byId = new Map(source.reviews.map((review) => [review.id, review]));
      for (const candidate of reviewCandidates) {
        const review = byId.get(candidate.eventId);
        if (!review || review.dueAtUtcMs !== candidate.dueAtUtcMs || review.createdAtUtcMs !== candidate.createdAtUtcMs) return { ok: false, reason: 'source-changed' };
      }
    }
    const dateCandidates = group.candidates.filter((candidate) => candidate.source === DATE_SOURCE);
    if (dateCandidates.length > 0) {
      if (!datesAuthorized(policy)) return { ok: false, reason: 'source-disabled' };
      const source = await readDateSource(scope);
      if (!source.ok) return { ok: false, reason: source.reason ?? 'g-dates-source-unavailable' };
      if (source.blocked) return { ok: false, reason: source.reason ?? 'dates-source-blocked' };
      const byId = new Map(source.events.map((event) => [event.eventId, event]));
      for (const candidate of dateCandidates) {
        const current = byId.get(candidate.eventId);
        if (!current || current.sourceRevision !== candidate.sourceRevision || current.dueAtUtcMs !== candidate.dueAtUtcMs) {
          return { ok: false, reason: 'source-changed' };
        }
        // Re-read the safe source text before delivery. A title hidden just
        // before delivery must never fall back to the earlier candidate text.
        if (current.title) candidate.title = current.title; else delete candidate.title;
        if (current.summary) candidate.summary = current.summary; else delete candidate.summary;
      }
    }
    return { ok: true };
  }
  function removeGroupUsage(next, key, groupId) {
    if (!Array.isArray(next.usage[key])) return false;
    const before = next.usage[key].length;
    next.usage[key] = next.usage[key].filter((item) => item?.groupId !== groupId);
    return next.usage[key].length !== before;
  }
  function releaseReservedGroup(next, key, groupId, decisions, candidatesById, nowMs, reason, ownerId = null) {
    let changed = false;
    for (const reservation of next.reservations) if (reservation.scopeKey === key && reservation.groupId === groupId && reservation.status === 'reserved') {
      reservation.status = 'released'; reservation.reason = reason; reservation.releasedAtUtcMs = nowMs; changed = true;
    }
    changed = removeGroupUsage(next, key, groupId) || changed;
    return logNoDelivery(next, key, decisions, candidatesById, nowMs, ownerId) || changed;
  }
  async function deliverGroup(scope, key, policy, decisions, candidatesById, primary, { canCommit = null } = {}) {
    const groupCandidates = [primary, ...decisions.filter((item) => item.outcome === 'merge' && item.mergeWith === primary.candidateId)].map((item) => candidatesById.get(item.candidateId)).filter(Boolean);
    if (groupCandidates.length === 0 || groupCandidates.some((item) => !sameCandidateScope(item, scope))) return { ok: false, code: 'invalid-merge-group' };
    if (groupCandidates.length > 1 && (new Set(groupCandidates.map((item) => item.channel)).size !== 1
      || new Set(groupCandidates.map((item) => `${item.workspaceId}\u0000${item.sessionId}\u0000${item.contextAudience}`)).size !== 1)) return { ok: false, code: 'merge-scope-mismatch' };
    const ownerId = ownerEnforced ? ownerOf(policy) : null;
    const ownerSnapshot = policy.owner && typeof policy.owner === 'object' ? clone(policy.owner) : null;
    if (ownerEnforced) {
      const before = await resolveCurrentOwner(scope);
      const problem = ownerProblem(state.policies[key] ?? policy, before);
      if (problem) return { ok: false, code: 'g-delivery-cancelled', reason: problem, pending: false, persisted: false };
    }
    const groupId = newId('ggrp'); const reminderId = newId('grem');
    const reservedAtMs = clock();
    const reserved = clone(state);
    for (const candidate of groupCandidates) {
      if (reserved.reservations.some((item) => item.scopeKey === key && item.eventId === candidate.eventId
        && (ownerEnforced ? (item.ownerId ?? null) === (ownerId ?? null) : true) && item.status !== 'released')) return { ok: false, code: 'duplicate-reservation' };
      reserved.reservations.push({
        dedupeKey: `${key}:${ownerId ?? ''}:${candidate.eventId}`, scopeKey: key, ownerId,
        ...(ownerSnapshot ? { owner: clone(ownerSnapshot) } : {}),
        groupId, reminderId,
        eventId: candidate.eventId, candidateId: candidate.id, sourceType: candidate.source,
        sourceRef: candidate.sourceRef ?? null, status: 'reserved', atUtcMs: reservedAtMs,
        ...(candidate.sourceRevision !== undefined ? { sourceRevision: candidate.sourceRevision } : {}),
        authorizationVersion: policy.authorization.version,
      });
    }
    if (!Array.isArray(reserved.usage[key])) reserved.usage[key] = [];
    reserved.usage[key].push({ atUtcMs: reservedAtMs, groupId });
    reserved.revision += 1;
    try { persist(reserved); } catch (error) { return { ok: false, code: persistCode(error), detail: String(error?.message ?? error), delivery: 'not-attempted', persisted: false }; }
    const cancelReserved = (reason, code = 'g-delivery-cancelled', extra = {}) => {
      const cancelled = clone(state);
      const cancelNow = clock();
      for (const reservation of cancelled.reservations) if (reservation.groupId === groupId && reservation.status === 'reserved') {
        reservation.status = 'cancelled'; reservation.reason = reason; reservation.cancelledAtUtcMs = cancelNow;
      }
      removeGroupUsage(cancelled, key, groupId);
      for (const candidate of groupCandidates) appendEvent(cancelled, { scopeKey: key, ownerId, eventId: candidate.eventId, candidateId: candidate.id, decision: 'communicate', outcome: 'cancelled', reason, atUtcMs: cancelNow, groupId, reminderId });
      cancelled.revision += 1;
      try { persist(cancelled); } catch { /* the reservation is already on disk and must not be resent */ }
      return { ok: false, code, reason, ...extra };
    };
    const recheck = await revalidateDelivery(scope, key, { candidates: groupCandidates }, policy.authorization.version, ownerSnapshot);
    if (!recheck.ok) return cancelReserved(recheck.reason);
    if (ownerEnforced) {
      const ownerAfterSource = await resolveCurrentOwner(scope);
      const problem = ownerProblem(state.policies[key] ?? null, ownerAfterSource);
      if (problem) return cancelReserved(problem, 'g-delivery-cancelled', { pending: false, persisted: true });
    }
    const restingAfter = await autonomyResting();
    const afterAwaits = stateGuard(); if (afterAwaits) return { ok: false, code: afterAwaits.code, pending: true, persisted: true };
    const atMs = clock();
    const livePolicy = state.policies[key] ?? null;
    let ownerAfterRest = null;
    if (ownerEnforced) {
      ownerAfterRest = await resolveCurrentOwner(scope);
      const problem = ownerProblem(livePolicy, ownerAfterRest);
      if (problem) return cancelReserved(problem, 'g-delivery-cancelled', { pending: false, persisted: true });
    }
    let redecided;
    if (!livePolicy || livePolicy.authorization.status !== 'active' || livePolicy.authorization.version !== policy.authorization.version) {
      redecided = { ok: false, decisions: groupCandidates.map((candidate) => ({ candidateId: candidate.id, outcome: 'wait', reason: 'authorization-changed' })) };
    } else {
      const groupIsOrdinary = groupCandidates.some((item) => ORDINARY_SOURCE_TYPES.has(item.source));
      const context = buildContext(key, livePolicy, atMs, {
        autonomyResting: restingAfter, excludeGroupId: groupId,
        usageLane: groupIsOrdinary ? 'ordinary' : 'protected',
      });
      redecided = evaluateGProactive({ candidates: groupCandidates, policy: livePolicy, context });
    }
    const decisionById = new Map((redecided.decisions ?? []).map((item) => [item.candidateId, item]));
    const primaryAfter = decisionById.get(groupCandidates[0].id);
    const extraOkay = groupCandidates.slice(1).every((candidate) => {
      const item = decisionById.get(candidate.id);
      return item?.outcome === 'merge' && item.mergeWith === groupCandidates[0].id;
    });
    if (!redecided.ok || primaryAfter?.outcome !== 'communicate' || !extraOkay) {
      const fallback = primaryAfter ?? { outcome: 'wait', reason: 'recheck-failed' };
      const noDelivery = groupCandidates.map((candidate) => {
        const item = decisionById.get(candidate.id);
        return item && !['communicate', 'merge'].includes(item.outcome) ? item : { ...fallback, candidateId: candidate.id };
      });
      const next = clone(state);
      releaseReservedGroup(next, key, groupId, noDelivery, candidatesById, atMs, fallback.reason, ownerId);
      next.revision += 1;
      try { persist(next); } catch (error) { return { ok: false, code: persistCode(error), detail: String(error?.message ?? error), pending: true, persisted: false }; }
      return { ok: false, code: fallback.outcome === 'drop' ? 'g-delivery-dropped' : 'g-delivery-deferred', reason: fallback.reason, retryAtUtcMs: fallback.retryAtUtcMs ?? null, persisted: true, pending: false };
    }
    const preDelivery = stateGuard(); if (preDelivery) return { ok: false, code: preDelivery.code, pending: true, persisted: true };
    if (ownerEnforced) {
      const ownerBeforeDelivery = await resolveCurrentOwner(scope);
      const problem = ownerProblem(state.policies[key] ?? null, ownerBeforeDelivery);
      if (problem) return cancelReserved(problem, 'g-delivery-cancelled', { pending: false, persisted: true });
    }
    const lifeGate = lifeCommitGate(canCommit);
    if (!lifeGate.ok) {
      return cancelReserved(lifeGate.reason ?? 'life-authorization-revoked', 'g-delivery-cancelled', { pending: false, persisted: true });
    }
    const primaryCandidate = groupCandidates[0];
    const baseReminder = {
      id: reminderId, scopeKey: key, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
      contextAudience: scope.contextAudience, channel: policy.channel, ownerId,
      ...(ownerSnapshot ? { owner: clone(ownerSnapshot) } : {}),
      kind: typeof primaryCandidate?.kind === 'string' && primaryCandidate.kind ? primaryCandidate.kind : 'timed-review-due',
      sourceRefs: groupCandidates.map((item) => item.sourceRef ?? { kind: 'f-timed-review', id: item.eventId }),
      ...(primaryCandidate?.source === DATE_SOURCE && primaryCandidate?.eventId ? { eventId: primaryCandidate.eventId } : {}),
      ...(primaryCandidate?.source === DATE_SOURCE && primaryCandidate?.sourceRevision !== undefined
        ? { sourceRevision: primaryCandidate.sourceRevision } : {}),
      ...(primaryCandidate?.title ? { title: primaryCandidate.title } : {}),
      ...(primaryCandidate?.summary ? { summary: primaryCandidate.summary } : {}),
      ...(Array.isArray(primaryCandidate?.sourceIds) ? { sourceIds: [...primaryCandidate.sourceIds] } : {}),
      dueAtUtcMs: Math.min(...groupCandidates.map((item) => item.dueAtUtcMs)), storedAtUtcMs: clock(),
      authorizationVersion: policy.authorization.version, groupId,
    };
    let delivery = { status: 'stored-local' };
    if (typeof deliverLocal === 'function') {
      try { delivery = await deliverLocal(baseReminder); } catch { delivery = { status: 'unknown', reason: 'channel-timeout-or-error' }; }
    }
    if (ownerEnforced) {
      // Re-check the binding after the delivery await and before committing
      // the reminder/usage. A rebound or revoked owner leaves no stored record.
      const ownerAfterDelivery = await resolveCurrentOwner(scope);
      const problem = ownerProblem(state.policies[key] ?? null, ownerAfterDelivery);
      if (problem) return cancelReserved(problem, 'g-delivery-cancelled', { pending: false, persisted: true, delivery: 'not-committed' });
    }
    const allowed = ['stored-local', 'channel-accepted', 'delivered', 'unknown', 'failed'];
    const status = allowed.includes(delivery?.status) ? delivery.status : 'unknown';
    const success = ['stored-local', 'channel-accepted', 'delivered'].includes(status);
    const commitAtMs = clock();
    const next = clone(state);
    for (const reservation of next.reservations) if (reservation.groupId === groupId && reservation.status === 'reserved') {
      reservation.status = status; reservation.completedAtUtcMs = commitAtMs; if (!success) reservation.reason = delivery?.reason ?? status;
    }
    if (success) {
      if (!Array.isArray(next.usage[key])) next.usage[key] = [];
      let usageCorrected = false;
      for (const entry of next.usage[key]) if (entry?.groupId === groupId) { entry.atUtcMs = commitAtMs; usageCorrected = true; }
      if (!usageCorrected) next.usage[key].push({ atUtcMs: commitAtMs, groupId });
      next.reminders.push({ ...baseReminder, status, storedAtUtcMs: status === 'stored-local' ? commitAtMs : null, acceptedAtUtcMs: status === 'channel-accepted' ? commitAtMs : null, deliveredAtUtcMs: status === 'delivered' ? commitAtMs : null });
    }
    for (let index = 0; index < groupCandidates.length; index += 1) {
      const candidate = groupCandidates[index];
      appendEvent(next, {
        scopeKey: key, ownerId, eventId: candidate.eventId, candidateId: candidate.id, decision: 'communicate',
        outcome: success ? (index === 0 ? status : 'merged') : status,
        reason: success ? (index === 0 ? 'allowed' : 'merged-same-authorization-scope') : (delivery?.reason ?? status),
        atUtcMs: commitAtMs, groupId, reminderId: success ? reminderId : null,
      });
    }
    next.revision += 1;
    try { persist(next); } catch (error) {
      // The on-disk reservation remains. A restart converts it to unknown and
      // never resends it. We do not claim a stored reminder was saved.
      return { ok: false, code: 'g-persist-failed', detail: String(error?.message ?? error), delivery: status === 'stored-local' ? 'unknown' : status, persisted: false, pending: true, reminderId: success ? reminderId : null };
    }
    return { ok: success, delivery: status, reminderId: success ? reminderId : null, groupId, mergedCount: groupCandidates.length };
  }
  function appendTerminal(next, key, candidate, reason, atUtcMs, ownerId = null) {
    if (!Array.isArray(next.terminalDecisions)) next.terminalDecisions = [];
    if (next.terminalDecisions.some((item) => item.scopeKey === key && item.eventId === candidate.eventId
      && (ownerEnforced ? (item.ownerId ?? null) === (ownerId ?? null) : true))) return false;
    next.terminalDecisions.push({
      scopeKey: key, ownerId, eventId: candidate.eventId, candidateId: candidate.id, reason,
      atUtcMs, authorizationVersion: candidate.authorizationVersion ?? null,
    });
    return true;
  }
  function logNoDelivery(next, key, decisions, candidatesById, nowMs, ownerId = null) {
    let changed = false;
    for (const decision of decisions) {
      if (decision.outcome === 'communicate' || decision.outcome === 'merge' || decision.reason === 'not-due') continue;
      const candidate = candidatesById.get(decision.candidateId);
      if (!candidate) continue;
      if (decision.reason === 'previously-dropped') continue;
      if (decision.outcome === 'drop') changed = appendTerminal(next, key, candidate, decision.reason, nowMs, ownerId) || changed;
      const added = appendEvent(next, {
        scopeKey: key, ownerId, eventId: candidate.eventId, candidateId: candidate.id,
        decision: decision.outcome, outcome: eventOutcome(decision), reason: decision.reason,
        atUtcMs: nowMs, ...(Number.isFinite(decision.retryAtUtcMs) ? { retryAtUtcMs: decision.retryAtUtcMs } : {}),
      });
      changed = changed || added;
    }
    return changed;
  }
  async function evaluateScope(scope, initialOwner = { ok: true, enforced: false, owner: null }) {
    const key = gScopeKey(scope); let nowMs = clock();
    // E is consulted only while the stored policy explicitly authorizes dates.
    // When the toggle is off, cleanup reads only stored G metadata and never
    // calls the dates source.
    const policyBeforeRead = state.policies[key] ?? null;
    const ownerBefore = initialOwner;
    const ownerBlockBefore = ownerProblem(policyBeforeRead, ownerBefore);
    // R1-04: after a rebind the old policy must neither execute nor cause the
    // new fish's F/E records to be read into this scope. Legacy ownerless
    // policies are kept for reauthorization but not evaluated.
    const readsAllowed = !ownerEnforced || ownerBlockBefore === null
      || (!policyBeforeRead && ownerBefore.ok === true);
    const readOwner = policyBeforeRead ? (policyBeforeRead.owner ?? null)
      : (ownerEnforced && ownerBefore.ok === true ? ownerBefore.owner : null);
    const datesWereAuthorized = datesAuthorized(policyBeforeRead);
    const blockedSource = (code) => ({ ok: false, available: false, code, reviews: [], blocked: false, reason: code });
    const source = readsAllowed ? await readSource(scope, readOwner) : blockedSource(ownerBlockBefore ?? 'owner-unresolved');
    const dateSource = datesWereAuthorized && readsAllowed
      ? await readDateSource(scope)
      : { ok: false, available: false, blocked: false, code: 'source-disabled', reason: null, events: [] };
    nowMs = clock();
    const interruptedAfterRead = invalid();
    if (interruptedAfterRead) return { key, source, dateSource, nowMs, currentOwner: ownerBefore, error: interruptedAfterRead.code };
    let currentOwner = ownerBefore;
    if (ownerEnforced) {
      currentOwner = await resolveCurrentOwner(scope);
      if (ownerProblem(policyBeforeRead, currentOwner)) {
        // Binding changed while the source was being read. Stop before any
        // invalidation/decision write; the view hides owner-blocked records.
        return { key, source, dateSource, nowMs, currentOwner };
      }
    }
    const ownerId = ownerEnforced ? ownerOf(policyBeforeRead) : null;
    const next = clone(state);
    let invalidated = false;
    // F and dates are invalidated independently. A failed or missing source is
    // never proof of deletion, and neither source's invalidation can hide the
    // other source's reminders.
    if (source.ok) invalidated = invalidateFromSource(next, scope, key, source, nowMs, ownerId) || invalidated;
    const livePolicy = state.policies[key] ?? null;
    if (datesAuthorized(livePolicy)) {
      if (datesWereAuthorized && dateSource.ok) invalidated = invalidateDateSource(next, key, dateSource, nowMs, ownerId) || invalidated;
    } else {
      invalidated = invalidateDisabledDateSource(next, key, nowMs, ownerId) || invalidated;
    }
    if (invalidated) {
      next.revision += 1;
      try { persist(next); } catch (error) {
        const code = persistCode(error);
        deliveryErrors.set(key, { code, reason: 'source-invalidation-not-saved', detail: String(error?.message ?? error), atUtcMs: nowMs });
        return { key, source, dateSource, nowMs, error: code };
      }
    }
    const policy = state.policies[key] ?? null;
    const ownerBlock = ownerProblem(policy, currentOwner);
    const phase = phaseFor(policy, key, ownerBlock);
    if (!policy || phase !== 'active') return { key, source, dateSource, nowMs, currentOwner };
    const fEnabled = policy.sources.timedReview === true;
    const datesEnabled = datesAuthorized(policy);
    if (!fEnabled && !datesEnabled) return { key, source, dateSource, nowMs };
    const candidates = [];
    const reviewsById = new Map();
    if (fEnabled) {
      for (const review of source.reviews) {
        reviewsById.set(review.id, review);
        if (!eligibleReview(review, policy)) continue;
        candidates.push(candidateForReview(review, policy, scope));
      }
    }
    if (datesEnabled && dateSource.ok && !dateSource.blocked) {
      for (const event of dateSource.events) {
        if (!eligibleDateEvent(event, policy)) continue;
        candidates.push(candidateForDateEvent(event, policy, scope));
      }
    }
    if (candidates.length === 0) return { key, source, dateSource, nowMs, currentOwner };
    const candidatesById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
    const resting = await autonomyResting();
    nowMs = clock();
    const interruptedAfterRest = invalid();
    if (interruptedAfterRest) return { key, source, dateSource, nowMs, error: interruptedAfterRest.code };
    if (ownerEnforced) {
      currentOwner = await resolveCurrentOwner(scope);
      if (ownerProblem(state.policies[key] ?? policy, currentOwner)) return { key, source, dateSource, nowMs, currentOwner };
    }
    let remaining = candidates.slice();
    let lastDelivery = null;
    while (remaining.length > 0) {
      const livePolicy = state.policies[key] ?? null;
      const loopOwnerBlock = ownerProblem(livePolicy, currentOwner);
      if (!livePolicy || phaseFor(livePolicy, key, loopOwnerBlock) !== 'active') break;
      const loopNow = clock();
      const context = buildContext(key, livePolicy, loopNow, { autonomyResting: resting, usageLane: 'protected', ownerBlock: loopOwnerBlock });
      const evaluation = evaluateGProactive({ candidates: remaining, policy: livePolicy, context });
      const decisions = evaluation.ok ? evaluation.decisions : [];
      const primary = decisions.find((item) => item.outcome === 'communicate');
      if (!primary) {
        const next = clone(state);
        if (logNoDelivery(next, key, decisions, candidatesById, loopNow, ownerOf(livePolicy))) {
          next.revision += 1;
          try { persist(next); } catch (error) {
            const code = persistCode(error);
            deliveryErrors.set(key, { code, reason: 'decision-log-not-saved', detail: String(error?.message ?? error), atUtcMs: clock() });
            return { key, source, dateSource, nowMs: clock(), error: code };
          }
        }
        break;
      }
      const groupIds = new Set([primary.candidateId, ...decisions.filter((item) => item.outcome === 'merge' && item.mergeWith === primary.candidateId).map((item) => item.candidateId)]);
      const noAction = decisions.filter((item) => !groupIds.has(item.candidateId) && !['communicate', 'merge'].includes(item.outcome));
      const noActionIds = new Set(noAction.map((item) => item.candidateId));
      if (noAction.length > 0) {
        const next = clone(state);
        if (logNoDelivery(next, key, noAction, candidatesById, loopNow, ownerOf(livePolicy))) {
          next.revision += 1;
          try { persist(next); } catch (error) {
            const code = persistCode(error);
            deliveryErrors.set(key, { code, reason: 'decision-log-not-saved', detail: String(error?.message ?? error), atUtcMs: clock() });
            return { key, source, dateSource, nowMs: clock(), error: code };
          }
        }
      }
      const result = await deliverGroup(scope, key, state.policies[key] ?? livePolicy, decisions, candidatesById, primary);
      lastDelivery = result;
      nowMs = clock();
      if (!result.ok) {
        deliveryErrors.set(key, { code: result.code ?? 'g-delivery-failed', reason: result.reason ?? result.delivery ?? 'delivery-failed', detail: result.detail ?? null, delivery: result.delivery ?? null, pending: result.pending === true, persisted: result.persisted !== false, atUtcMs: nowMs });
        if (['g-instance-disposed', 'g-state-changed'].includes(result.code)) return { key, source, dateSource, nowMs, error: result.code, delivery: lastDelivery };
        break;
      }
      deliveryErrors.delete(key);
      remaining = remaining.filter((candidate) => !groupIds.has(candidate.id) && !noActionIds.has(candidate.id));
    }
    return { key, source, dateSource, nowMs, delivery: lastDelivery, currentOwner };
  }
  function buildView(scope, source, evaluatedAtMs = clock(), dateSource = { ok: false, blocked: false, reason: 'g-dates-source-unavailable', events: [] }, currentOwner = { ok: true, enforced: false, owner: null }) {
    const key = gScopeKey(scope); const policy = state.policies[key] ?? null;
    const ownerBlock = ownerProblem(policy, currentOwner);
    const ownerId = ownerEnforced ? ownerOf(policy) : null;
    const phase = phaseFor(policy, key, ownerBlock); const nowMs = clock();
    const barrier = stopBarriers.get(key) ?? null;
    const stopProtection = phase === 'stop-pending' && barrier ? {
      pending: true,
      restartProtected: barrier.restartProtected === true ? true : barrier.restartProtected === false ? false : null,
      recordedAtUtcMs: Number.isFinite(barrier.atUtcMs) ? barrier.atUtcMs : null,
      authorizationVersion: barrier.authorizationVersion ?? null,
    } : null;
    const usage = ownerBlock ? { dailyCount: 0, weeklyCount: 0, lastDeliveredAtUtcMs: null } : usageFor(key, policy, nowMs);
    const sourceReviews = !ownerBlock && source.ok && !source.blocked ? source.reviews : [];
    const eligible = !ownerBlock && policy ? sourceReviews.filter((review) => eligibleReview(review, policy)) : [];
    let nextReviewAt = null;
    for (const review of eligible) {
      if (review.dueAtUtcMs > nowMs && (nextReviewAt === null || review.dueAtUtcMs < nextReviewAt)) nextReviewAt = review.dueAtUtcMs;
    }
    const dateEnabled = !ownerBlock && datesAuthorized(policy);
    const dateEvents = dateEnabled && dateSource.ok && !dateSource.blocked && Array.isArray(dateSource.events) ? dateSource.events : [];
    const eligibleDateEvents = dateEnabled ? dateEvents.filter((event) => eligibleDateEvent(event, policy)) : [];
    let nextDateAt = null;
    for (const event of eligibleDateEvents) {
      if (event.dueAtUtcMs > nowMs && (nextDateAt === null || event.dueAtUtcMs < nextDateAt)) nextDateAt = event.dueAtUtcMs;
    }
    const visibleReminders = ownerBlock || phase === 'off' || phase === 'stopped' ? [] : state.reminders.filter((item) => item.scopeKey === key
      && (!ownerEnforced || ownerMatches(item, ownerId))
      && (item.status === 'stored-local' || item.status === 'channel-accepted' || item.status === 'delivered')
      // A read-time guard is required in addition to persisted invalidation:
      // stale state or a failed cleanup write must never expose date content
      // without current, explicit date authorization.
      && (dateEnabled || !isDateReminder(item)));
    const events = ownerBlock ? [] : state.events.filter((item) => item.scopeKey === key
      && (!ownerEnforced || ownerMatches(item, ownerId))).slice(-30).map(clone);
    const pending = ownerBlock ? [] : state.reservations.filter((item) => item.scopeKey === key && ['reserved', 'unknown'].includes(item.status)
      && (!ownerEnforced || ownerMatches(item, ownerId))
      && (dateEnabled || !isDateReservation(item)))
      .map((item) => ({ eventId: item.eventId, status: item.status, atUtcMs: item.atUtcMs, reason: item.reason ?? null }));
    const retries = events.filter((item) => Number.isFinite(item.retryAtUtcMs) && item.retryAtUtcMs > nowMs).map((item) => item.retryAtUtcMs);
    const nextEvaluationAtUtcMs = [nextReviewAt, ...retries, ...(dateEnabled ? [nextDateAt] : [])]
      .filter(Number.isFinite).sort((a, b) => a - b)[0] ?? null;
    return {
      ok: true, evaluatedAtUtcMs: evaluatedAtMs, revision: state.revision, scope,
      phase, reason: phase === 'stop-pending' ? 'stop-pending' : phase === 'off' ? 'not-enabled' : (ownerBlock ?? null),
      ownerRequired: Boolean(ownerBlock), ownerBlockReason: ownerBlock,
      occupiedBy: ownerBlock ? { ownerId: ownerId ?? null } : null,
      stopProtection, restartProtected: stopProtection ? stopProtection.restartProtected : null,
      authorization: ownerBlock ? null : (policy ? clone(policy.authorization) : { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null }),
      policy: ownerBlock ? null : (policy ? clone(policy) : null),
      source: ownerBlock
        ? { available: false, blocked: true, reason: ownerBlock, timedReviewCount: 0, eligibleCount: 0, nextDueAtUtcMs: null }
        : { available: source.ok, blocked: source.blocked === true, reason: source.reason ?? null,
          timedReviewCount: sourceReviews.length, eligibleCount: eligible.length, nextDueAtUtcMs: Number.isFinite(nextReviewAt) ? nextReviewAt : null },
      dateSource: ownerBlock
        ? { available: false, blocked: true, reason: ownerBlock, enabled: false, eventCount: 0, eligibleCount: 0, nextDueAtUtcMs: null }
        : {
          available: dateSource.ok === true, blocked: dateSource.blocked === true, reason: dateSource.reason ?? null,
          enabled: dateEnabled, eventCount: dateEvents.length, eligibleCount: eligibleDateEvents.length,
          nextDueAtUtcMs: Number.isFinite(nextDateAt) ? nextDateAt : null,
        },
      capabilities: { localReminderCenter: true, backgroundDelivery: false, externalDelivery: false, deliveredConfirmation: false, autonomousDecision: false },
      deliveryError: ownerBlock ? null : (deliveryErrors.get(key) ?? null),
      reminders: visibleReminders.map(clone), events, pendingDelivery: pending, pendingCount: pending.length,
      usage: {
        ...usage,
        limits: ownerBlock ? null : (policy ? clone(policy.limits) : null),
        dayKey: ownerBlock ? null : (policy ? gPeriodKeys(nowMs, policy.timeZone).dayKey : null),
        weekKey: ownerBlock ? null : (policy ? gPeriodKeys(nowMs, policy.timeZone).weekKey : null),
      },
      nextEvaluationAtUtcMs, summary: ownerBlock ? null : (policy ? describeGPolicy(policy) : null),
    };
  }
  function normalizeDraft(scope, input) {
    const policyInput = input?.policy && typeof input.policy === 'object' ? input.policy : input;
    for (const field of ['workspaceId', 'sessionId', 'contextAudience']) {
      if (policyInput?.[field] !== undefined && policyInput[field] !== scope[field]) return fail('target-scope-mismatch');
    }
    return { ok: true, base: { ...policyInput, workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience } };
  }
  function previewPolicy(scopeInput, input = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      const current = await resolveCurrentOwner(scope);
      if (ownerEnforced && !current.ok) return fail(current.code);
      const normalized = normalizeDraft(scope, input); if (!normalized.ok) return normalized;
      let draft = normalized.base;
      let parsed = null;
      if (typeof input?.text === 'string' && input.text.trim()) {
        parsed = parseGPolicyText(input.text);
        if (!parsed.ok) return parsed;
        const patch = parsed.patch;
        draft = { ...draft, ...patch,
          quiet: patch.quiet ?? draft.quiet,
          limits: { ...(draft.limits ?? {}), ...(patch.limits ?? {}) } };
        delete draft.daytime;
      }
      const checked = validateGPolicy(draft, scope); if (!checked.ok) return checked;
      const source = await readSource(scope, ownerEnforced ? current.owner : null);
      let ownerAtPreview = current;
      if (ownerEnforced) {
        // The binding may have changed while the source was read; the previous
        // fish's policy is never silently overwritten by the next fish.
        ownerAtPreview = await resolveCurrentOwner(scope);
        if (!ownerAtPreview.ok) return fail(ownerAtPreview.code);
      }
      const nowMs = clock(); const key = gScopeKey(scope);
      const previous = state.policies[key] ?? null;
      if (ownerEnforced && previous && isText(previous.owner?.ownerId)
        && previous.owner.ownerId !== ownerAtPreview.owner.ownerId) {
        return { ok: false, code: 'g-owner-policy-conflict', occupiedBy: { ownerId: previous.owner.ownerId } };
      }
      const policy = { ...checked.policy, ...(ownerEnforced ? { owner: clone(ownerAtPreview.owner) } : {}) };
      const version = (previous?.authorization?.version ?? 0) + 1;
      const previewId = newId('gprev'); const confirmationToken = token();
      const expiresAtUtcMs = nowMs + G_PREVIEW_TTL_MS;
      previews.set(previewId, { previewId, confirmationToken, expiresAtUtcMs, scope, key, policy,
        ...(ownerEnforced ? { owner: clone(ownerAtPreview.owner) } : {}),
        baseRevision: state.revision, version, createdAtUtcMs: nowMs });
      const preview = {
        policy: clone(policy), summary: describeGPolicy(policy), allowedWindowText: gAllowedWindowText(policy),
        scope, source: { available: source.ok, blocked: source.blocked === true, reason: source.reason ?? null, timedReviewCount: source.ok ? source.reviews.length : 0 },
        nextAuthorizationVersion: version, includesExistingTimedReviews: checked.policy.includeExistingTimedReviews,
        grants: ['local-reminder-center'], externalDelivery: false, backgroundDelivery: false,
        realtime: false, appliesTo: 'future confirmed timed reviews unless includeExisting is true',
        parsedText: parsed ? { daytime: parsed.patch.daytime === true } : null,
        previous: previous ? { phase: previous.authorization.status, version: previous.authorization.version,
          ...(previous.owner?.ownerId ? { ownerId: previous.owner.ownerId } : {}) } : null,
      };
      return { ok: true, previewId, confirmationToken, expiresAtUtcMs, preview, summary: preview.summary };
    });
  }
  function applyPolicyPreview({ previewId, confirmationToken, confirm } = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      if (confirm !== true) return fail('confirm-required');
      const pending = previews.get(previewId);
      if (!pending) return fail('preview-not-found');
      if (pending.confirmationToken !== confirmationToken) return fail('preview-token-mismatch');
      if (clock() > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
      if (pending.baseRevision !== state.revision) { previews.delete(previewId); return fail('revision-conflict'); }
      if (stopBarriers.has(pending.key)) return fail('g-stop-pending');
      let ownerAtApply = null;
      if (ownerEnforced) {
        ownerAtApply = await resolveCurrentOwner(pending.scope);
        if (!ownerAtApply.ok) { previews.delete(previewId); return fail(ownerAtApply.code); }
        if (!pending.owner || !sameOwner(pending.owner, ownerAtApply.owner)) { previews.delete(previewId); return fail('owner-changed'); }
      }
      const next = clone(state);
      const previous = next.policies[pending.key] ?? null;
      if (ownerEnforced && previous && isText(previous.owner?.ownerId)
        && previous.owner.ownerId !== ownerAtApply.owner.ownerId) {
        return { ok: false, code: 'g-owner-policy-conflict', occupiedBy: { ownerId: previous.owner.ownerId } };
      }
      const nowMs = clock();
      next.policies[pending.key] = { ...clone(pending.policy),
        ...(ownerEnforced ? { owner: clone(ownerAtApply.owner) } : {}), authorization: {
        status: 'active', version: pending.version, appliedAtUtcMs: nowMs, updatedAtUtcMs: nowMs,
      } };
      // Turning the dates toggle off (or applying a policy that never grants
      // it) invalidates stored date records immediately, before the next view.
      if (!datesAuthorized(next.policies[pending.key])) invalidateDisabledDateSource(next, pending.key, nowMs, ownerOf(next.policies[pending.key]));
      next.revision += 1;
      try { persist(next); } catch (error) { return fail('g-persist-failed', String(error?.message ?? error)); }
      previews.delete(previewId);
      return { ok: true, scope: pending.scope, authorization: clone(next.policies[pending.key].authorization), previous: previous ? { phase: previous.authorization.status, version: previous.authorization.version } : null, policy: clone(next.policies[pending.key]) };
    });
  }
  function statusAction(scopeInput, action, confirm, expectedVersion = undefined) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      if (confirm !== true) return fail('confirm-required');
      const key = gScopeKey(scope); const policy = state.policies[key];
      if (!policy) return fail('g-not-enabled');
      if (expectedVersion !== undefined && expectedVersion !== null && policy.authorization.version !== expectedVersion) return fail('g-authorization-changed');
      if (stopBarriers.has(key)) return fail('g-stop-pending');
      if (action === 'resume' && ownerEnforced) {
        const current = await resolveCurrentOwner(scope);
        const problem = ownerProblem(policy, current);
        if (problem) return fail(problem);
        if (current.ok && !sameOwner(policy.owner, current.owner)) return fail('g-owner-changed');
      }
      if (action === 'resume') {
        if (policy.authorization.status === 'stopped') return fail('g-preview-required');
        if (policy.authorization.status !== 'paused') return fail('g-not-paused');
      }
      if (action === 'pause' && policy.authorization.status === 'stopped') return fail('g-stopped');
      if (action === 'pause' && !['active', 'paused'].includes(policy.authorization.status)) return fail('g-not-active');
      const next = clone(state); const target = next.policies[key];
      if (action === 'pause' && target.authorization.status === 'paused') return { ok: true, phase: 'paused', authorization: clone(target.authorization) };
      target.authorization.status = action === 'pause' ? 'paused' : 'active';
      target.authorization.version += 1; target.authorization.updatedAtUtcMs = clock();
      next.revision += 1;
      try { persist(next); } catch (error) { return fail('g-persist-failed', String(error?.message ?? error)); }
      return { ok: true, phase: target.authorization.status, authorization: clone(target.authorization) };
    });
  }
  function stop(scopeInput, { confirm, expectedVersion } = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      if (confirm !== true) return fail('confirm-required');
      const key = gScopeKey(scope); const policy = state.policies[key];
      if (!policy) return fail('g-not-enabled');
      if (expectedVersion !== undefined && expectedVersion !== null && policy.authorization.version !== expectedVersion) return fail('g-authorization-changed');
      stopBarriers.set(key, { atUtcMs: clock(), authorizationVersion: policy.authorization.version, restartProtected: null });
      writeStopGuard();
      const next = clone(state); const target = next.policies[key]; const nowMs = clock();
      target.authorization.status = 'stopped'; target.authorization.version += 1; target.authorization.updatedAtUtcMs = nowMs;
      for (const reminder of next.reminders) if (reminder.scopeKey === key && !['cancelled', 'dismissed'].includes(reminder.status)) {
        reminder.status = 'cancelled'; reminder.invalidatedAtUtcMs = nowMs; reminder.invalidatedReason = 'g-stopped';
        if (isDateReminder(reminder)) redactDateReminder(reminder);
        appendEvent(next, { scopeKey: key, ownerId: ownerOf(target), eventId: sourceIdsOf(reminder)[0] ?? reminder.eventId ?? null, decision: 'communicate', outcome: 'cancelled', reason: 'g-stopped', atUtcMs: nowMs, reminderId: reminder.id });
      }
      for (const reservation of next.reservations) if (reservation.scopeKey === key && reservation.status === 'reserved') {
        reservation.status = 'cancelled'; reservation.reason = 'g-stopped'; reservation.cancelledAtUtcMs = nowMs;
      }
      next.revision += 1;
      try {
        persist(next); stopBarriers.delete(key); writeStopGuard();
        return { ok: true, phase: 'stopped', persisted: true, authorization: clone(target.authorization), restartProtected: true };
      } catch (error) {
        const protectedRestart = writeStopGuard();
        const restartState = protectedRestart === true ? true : guardProtectsScope(key);
        const barrier = stopBarriers.get(key);
        if (barrier) barrier.restartProtected = restartState;
        return { ...fail(persistCode(error), String(error?.message ?? error)), persisted: false, protectedInMemory: true, restartProtected: restartState, retryable: true, phase: 'stop-pending', stopProtection: { pending: true, restartProtected: restartState } };
      }
    });
  }
  function dismissReminder(scopeInput, { reminderId, confirm } = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      if (confirm !== true) return fail('confirm-required');
      const key = gScopeKey(scope); const next = clone(state);
      const policy = state.policies[key] ?? null;
      const reminder = next.reminders.find((item) => item.scopeKey === key && item.id === reminderId
        && ownerMatches(item, ownerOf(policy)) && ['stored-local', 'channel-accepted', 'delivered'].includes(item.status));
      if (!reminder) return fail('reminder-not-found');
      reminder.status = 'dismissed'; reminder.dismissedAtUtcMs = clock();
      next.revision += 1;
      try { persist(next); } catch (error) { return fail('g-persist-failed', String(error?.message ?? error)); }
      return { ok: true, dismissedId: reminderId };
    });
  }
  function syntheticPreview(scopeInput, input = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      const key = gScopeKey(scope); const policy = state.policies[key];
      if (!policy) return fail('g-not-enabled');
      if (ownerEnforced) {
        const current = await resolveCurrentOwner(scope);
        const problem = ownerProblem(policy, current);
        if (problem) return fail(problem);
      }
      const nowMs = clock();
      const rawList = Array.isArray(input?.candidates) ? input.candidates : [input?.candidate ?? input];
      const candidates = rawList.filter((item) => item && typeof item === 'object').map((raw, index) => ({
        ...raw,
        id: raw.id ?? `synthetic_${index + 1}`,
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
        ownerId: ownerOf(policy), ...(policy.owner ? { owner: clone(policy.owner) } : {}),
        channel: policy.channel, source: raw.source ?? 'autonomous-synthetic',
        authorizationVersion: policy.authorization.version,
        dueAtUtcMs: Number.isFinite(raw.dueAtUtcMs) ? raw.dueAtUtcMs : nowMs,
        expiresAtUtcMs: Number.isFinite(raw.expiresAtUtcMs) ? raw.expiresAtUtcMs : nowMs + policy.dueWindowMinutes * 60 * 1000,
        eventId: typeof raw.eventId === 'string' && raw.eventId ? raw.eventId : `synthetic_${index + 1}`,
      }));
      const context = buildContext(key, policy, nowMs, {
        autonomyResting: input?.context?.autonomyResting === true,
        context: { ...(input?.context && typeof input.context === 'object' ? input.context : {}),
          capabilities: { delegatedDecision: input?.capabilities?.delegatedDecision === true, quietJudgment: input?.capabilities?.quietJudgment === true } },
      });
      const evaluation = evaluateGProactive({ candidates, policy, context });
      return { ok: evaluation.ok, decisions: evaluation.decisions, nowUtcMs: nowMs, policyVersion: policy.authorization.version,
        previewOnly: true, written: false, sent: false, source: 'synthetic', channel: policy.channel };
    });
  }
  /**
   * 4.10 share candidate: the coordinator has already validated its J source.
   * G still independently applies quiet windows, cadence, limits, dedupe and
   * the real local-reminder-center delivery path.
   */
  function submitAutonomousCandidate(scopeInput, input = {}, { canCommit = null, sourceKind = 'autonomous-share' } = {}) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      const key = gScopeKey(scope); const policy = state.policies[key];
      if (!policy) return fail('g-not-enabled');
      let current = { ok: true, enforced: false, owner: null };
      if (ownerEnforced) {
        current = await resolveCurrentOwner(scope);
        const problem = ownerProblem(policy, current);
        if (problem) return fail(problem);
      }
      const phase = phaseFor(policy, key, null);
      if (phase !== 'active') return fail(phase === 'stop-pending' ? 'g-stop-pending' : 'g-not-active');
      if (!isText(input?.eventId)) return fail('g-share-event-id-required');
      const nowMs = clock();
      const dueAtUtcMs = Number.isFinite(input?.dueAtUtcMs) ? input.dueAtUtcMs : nowMs;
      const expiresAtUtcMs = Number.isFinite(input?.expiresAtUtcMs) ? input.expiresAtUtcMs : nowMs + policy.dueWindowMinutes * 60 * 1000;
      let mergeGroup = null;
      if (input?.mergeGroup !== undefined && input.mergeGroup !== null && input.mergeGroup !== '') {
        if (!isText(input.mergeGroup) || input.mergeGroup.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(input.mergeGroup)) {
          return fail('g-merge-group-invalid');
        }
        mergeGroup = input.mergeGroup.trim();
      }
      const candidate = {
        ...input, id: typeof input?.id === 'string' && input.id ? input.id : newId('gcand_share'),
        source: sourceKind, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
        contextAudience: scope.contextAudience, channel: policy.channel,
        ownerId: ownerOf(policy), ...(policy.owner ? { owner: clone(policy.owner) } : {}),
        category: sourceKind === 'local-advice' ? 'feedback-suggestion' : 'autonomous-share', mergeGroup,
        kind: typeof input?.kind === 'string' && input.kind ? input.kind : sourceKind === 'local-advice' ? 'feedback-suggestion' : 'learning-share',
        dueAtUtcMs, expiresAtUtcMs, createdAtUtcMs: Number.isFinite(input?.createdAtUtcMs) ? input.createdAtUtcMs : nowMs,
        authorizationVersion: policy.authorization.version,
        sourceRef: { kind: sourceKind, id: input.eventId },
      };
      const resting = await autonomyResting();
      if (ownerEnforced) {
        const latest = await resolveCurrentOwner(scope);
        const problem = ownerProblem(state.policies[key] ?? null, latest);
        if (problem) return fail(problem);
      }
      const initialGate = lifeCommitGate(canCommit);
      if (sourceKind !== 'local-advice' && !initialGate.ok) {
        return { ok: true, delivered: false, decision: { candidateId: candidate.id, outcome: 'wait', reason: initialGate.reason ?? 'life-authorization-revoked' },
          reason: initialGate.reason ?? 'life-authorization-revoked', retryAtUtcMs: null, terminal: false };
      }
      const context = buildContext(key, policy, nowMs, { autonomyResting: resting, usageLane: 'ordinary' });
      const evaluation = evaluateGProactive({ candidates: [candidate], policy, context });
      if (!evaluation.ok) return fail('g-evaluate-failed');
      const decision = evaluation.decisions[0] ?? { candidateId: candidate.id, outcome: 'block', reason: 'no-decision' };
      if (decision.outcome !== 'communicate' && decision.outcome !== 'merge') {
        const next = clone(state);
        const changed = logNoDelivery(next, key, [decision], new Map([[candidate.id, candidate]]), nowMs, ownerOf(policy));
        if (changed) {
          next.revision += 1;
          try { persist(next); } catch (error) { return { ok: false, code: persistCode(error), reason: decision.reason, decision, delivered: false }; }
        }
        return { ok: true, delivered: false, decision, reason: decision.reason,
          retryAtUtcMs: decision.retryAtUtcMs ?? null,
          terminal: decision.outcome === 'drop' || decision.outcome === 'block' };
      }
      let ordinaryReservation = null;
      if (ordinaryArbiter && typeof ordinaryArbiter.reserve === 'function') {
        let gate;
        try {
          gate = await ordinaryArbiter.reserve({ path: 'legacy', scope, candidate });
        } catch { gate = { ok: false, code: 'g-ordinary-arbiter-unavailable', reasonClass: 'system' }; }
        if (!gate?.ok) {
          const merged = gate?.merged === true;
          const hasRetry = Number.isFinite(gate?.retryAtUtcMs);
          const gateDecision = merged
            ? { candidateId: candidate.id, outcome: 'merge', reason: gate.code, mergeWith: gate.mergeWith ?? null }
            : { candidateId: candidate.id, outcome: hasRetry ? 'wait' : 'block', reason: gate.code ?? 'g-ordinary-arbiter-unavailable',
              ...(hasRetry ? { retryAtUtcMs: gate.retryAtUtcMs } : {}) };
          const next = clone(state);
          const changed = merged
            ? appendEvent(next, {
              scopeKey: key, ownerId: ownerOf(policy), eventId: candidate.eventId, candidateId: candidate.id,
              decision: 'merge', outcome: 'merged', reason: gateDecision.reason, atUtcMs: nowMs,
            })
            : logNoDelivery(next, key, [gateDecision], new Map([[candidate.id, candidate]]), nowMs, ownerOf(policy));
          if (changed) {
            next.revision += 1;
            try { persist(next); } catch (error) {
              return { ok: false, code: persistCode(error), reason: gateDecision.reason, decision: gateDecision, delivered: false };
            }
          }
          return {
            ok: true, delivered: false, decision: gateDecision, reason: gateDecision.reason,
            retryAtUtcMs: hasRetry ? gate.retryAtUtcMs : null, terminal: false,
            ...(merged ? { merged: true, mergedWith: gate.mergeWith ?? null } : {}),
          };
        }
        ordinaryReservation = gate;
      }
      const settleOrdinary = async (status) => {
        if (!ordinaryReservation || typeof ordinaryArbiter?.settle !== 'function') return;
        try { await ordinaryArbiter.settle(ordinaryReservation.reservationId, status); } catch { /* conservative reservation remains */ }
      };
      let delivered;
      try {
        delivered = await deliverGroup(scope, key, policy, [decision], new Map([[candidate.id, candidate]]), decision, { canCommit });
      } catch (error) {
        // Outcome is unknown: keep the shared reservation until its TTL rather
        // than freeing capacity for a possibly accepted send.
        throw error;
      }
      if (ordinaryReservation) {
        const uncertainDelivery = ['stored-local', 'channel-accepted', 'delivered', 'unknown', 'submitted'].includes(delivered?.delivery);
        if (delivered.ok) await settleOrdinary(delivered.delivery ?? 'committed');
        else if (uncertainDelivery && delivered.persisted !== false) await settleOrdinary(delivered.delivery);
        else if (!uncertainDelivery) await settleOrdinary('cancelled');
        // If a delivery may have succeeded but its state write failed, leave the
        // reservation active so capacity/merge safety errs on the cautious side.
      }
      if (delivered.ok) return { ok: true, delivered: true, reminderId: delivered.reminderId ?? null, decision: { ...decision, outcome: 'communicate' } };
      return { ok: true, delivered: false, decision: { ...decision, outcome: decision.outcome === 'communicate' ? 'wait' : decision.outcome },
        reason: delivered.reason ?? delivered.code ?? 'g-delivery-deferred', retryAtUtcMs: delivered.retryAtUtcMs ?? null,
        terminal: false, reminderId: delivered.reminderId ?? null };
    });
  }
  function submitShareCandidate(scopeInput, input = {}, { canCommit = null } = {}) {
    return submitAutonomousCandidate(scopeInput, input, { canCommit, sourceKind: 'autonomous-share' });
  }
  /** Local, user-explicit feedback suggestion: same G authorization/quiet/limit/dedupe gate, never a J share. */
  function submitLocalAdvice(scopeInput, input = {}) {
    return submitAutonomousCandidate(scopeInput, input, { canCommit: null, sourceKind: 'local-advice' });
  }
  /** Cancel reminders/reservations tied to one invalidated 4.10 share source. */
  function withdrawShare(scopeInput, input = {}, reason = 'source-revoked') {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      const key = gScopeKey(scope); const eventId = typeof input === 'string' ? input : input?.eventId;
      if (!isText(eventId)) return fail('g-share-event-id-required');
      const policy = state.policies[key] ?? null;
      const ownerId = ownerOf(policy);
      if (ownerEnforced) {
        const current = await resolveCurrentOwner(scope);
        if (current.ok && isText(policy?.owner?.ownerId) && !sameOwner(policy.owner, current.owner)) {
          // A rebound channel cannot revoke the previous fish's records, but it
          // also cannot revoke records of the new fish under the old policy.
          return fail('g-owner-changed');
        }
      }
      const nowMs = clock(); const next = clone(state); let changed = false;
      for (const reminder of next.reminders) {
        if (reminder.scopeKey !== key || ['cancelled', 'dismissed'].includes(reminder.status)) continue;
        if (ownerEnforced && !ownerMatches(reminder, ownerId)) continue;
        if (!(Array.isArray(reminder.sourceRefs) && reminder.sourceRefs.some((ref) => ref?.kind === 'autonomous-share' && ref.id === eventId))) continue;
        reminder.status = 'cancelled'; reminder.invalidatedAtUtcMs = nowMs; reminder.invalidatedReason = reason; changed = true;
        appendEvent(next, { scopeKey: key, ownerId, eventId, candidateId: null, decision: 'communicate', outcome: 'cancelled', reason, atUtcMs: nowMs, reminderId: reminder.id });
      }
      for (const reservation of next.reservations) {
        if (reservation.scopeKey !== key || reservation.eventId !== eventId || !['reserved', 'unknown'].includes(reservation.status)) continue;
        if (ownerEnforced && !ownerMatches(reservation, ownerId)) continue;
        reservation.status = 'cancelled'; reservation.reason = reason; reservation.cancelledAtUtcMs = nowMs; changed = true;
      }
      if (!changed) return { ok: true, changed: false, eventId };
      next.revision += 1;
      try { persist(next); } catch (error) { return { ok: false, code: persistCode(error), changed: false }; }
      return { ok: true, changed: true, eventId };
    });
  }
  function ordinaryUsageEvents(scopeKey, nowMs) {
    const ordinaryGroups = new Set(state.reservations
      .filter((item) => item.scopeKey === scopeKey && ORDINARY_SOURCE_TYPES.has(item.sourceType))
      .map((item) => item.groupId));
    const history = Array.isArray(state.usage[scopeKey]) ? state.usage[scopeKey] : [];
    return history
      .filter((item) => item && Number.isFinite(item.atUtcMs) && item.atUtcMs <= nowMs && ordinaryGroups.has(item.groupId))
      .map((item) => ({ atUtcMs: item.atUtcMs, id: `${item.groupId}:${item.atUtcMs}` }));
  }
  /**
   * Read-only ordinary-lane constraints/usage for the shared arbiter. Explicit
   * delegated F reviews and due E reminders are excluded from usageEvents.
   */
  function ordinarySnapshot(scopeInput, nowMs = clock()) {
    const scope = scopeOf(scopeInput);
    if (!scope) return { path: 'legacy', configured: false };
    const key = gScopeKey(scope);
    const policy = state.policies[key] ?? null;
    if (!policy) return { path: 'legacy', configured: false };
    return {
      path: 'legacy', configured: true,
      authorizationStatus: phaseFor(policy, key),
      quiet: clone(policy.quiet), timeZone: policy.timeZone,
      limits: clone(policy.limits), temporaryPause: null,
      usageEvents: ordinaryUsageEvents(key, nowMs),
    };
  }
  function view(scopeInput) {
    return exclusive(async () => {
      const bad = invalid(); if (bad) return bad;
      const scope = scopeOf(scopeInput); if (!scope) return fail('g-scope-required');
      const initialOwner = await resolveCurrentOwner(scope);
      const evaluated = await evaluateScope(scope, initialOwner);
      if (evaluated.error === 'g-instance-disposed' || evaluated.error === 'g-state-changed') return fail(evaluated.error);
      const late = invalid(); if (late) return late;
      return buildView(scope, evaluated.source, clock(), evaluated.dateSource, evaluated.currentOwner ?? { ok: true, enforced: false, owner: null });
    });
  }
  function dispose() { runtime.disposed = true; previews.clear(); }
  return {
    view, previewPolicy, applyPolicyPreview, syntheticPreview, submitShareCandidate, submitLocalAdvice, withdrawShare,
    ordinarySnapshot,
    pause: (scope, opts = {}) => statusAction(scope, 'pause', opts?.confirm, opts?.expectedVersion ?? opts?.authorizationVersion),
    resume: (scope, opts = {}) => statusAction(scope, 'resume', opts?.confirm, opts?.expectedVersion ?? opts?.authorizationVersion),
    stop, dismissReminder, dispose, statePath: absolute, scopeKeyFor: gScopeKey,
  };
}
