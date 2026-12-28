/**
 * Unified ordinary-contact arbitration for legacy G (ordinary shares/local
 * advice) and the 4.14 g-contact extension (greetings/B/C/H/J non-task
 * candidates).
 *
 * Explicit delegated reminders (F timed reviews) and due E reminders are
 * deliberately NOT part of this lane. They continue through legacy G's own
 * policy/usage checks and must never be consumed or deferred by ordinary
 * arbitration.
 *
 * The arbiter combines the constraints of every configured ordinary policy,
 * counts usage across both paths, and keeps short-lived in-flight reservations
 * so two paths cannot both pass the same interval/cap check concurrently. It
 * owns only ordinary merge groups and defers/merges; it never sends content.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { gPeriodKeys, nextGPeriodBoundary, quietStateAt } from '../core/g-proactive.js';

export const G_ORDINARY_ARBITER_SCHEMA_VERSION = 1;
export const G_ORDINARY_MERGE_WINDOW_MS = 10 * 60 * 1000;
export const G_ORDINARY_RESERVATION_TTL_MS = 15 * 60 * 1000;

const PATH_NAMES = ['legacy', 'contact'];
const CLOSED_OUTCOMES = new Set(['committed', 'stored-local', 'channel-accepted', 'delivered', 'submitted', 'unknown']);
const MAX_MERGE_GROUP_LENGTH = 120;

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function isFiniteNonNegative(value) { return Number.isFinite(value) && value >= 0; }
function newId() { return `gord_${crypto.randomBytes(9).toString('hex')}`; }

function emptyState() {
  return { schemaVersion: G_ORDINARY_ARBITER_SCHEMA_VERSION, reservations: [], merges: [] };
}

function validState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== G_ORDINARY_ARBITER_SCHEMA_VERSION
    || !Array.isArray(raw.reservations) || !Array.isArray(raw.merges)) return false;
  for (const item of raw.reservations) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || typeof item.scopeKey !== 'string'
      || !PATH_NAMES.includes(item.path) || typeof item.channel !== 'string' || !item.channel
      || !Number.isFinite(item.atUtcMs)) return false;
  }
  for (const item of raw.merges) {
    if (!isRecord(item) || typeof item.scopeKey !== 'string' || typeof item.channel !== 'string'
      || typeof item.mergeGroup !== 'string' || !Number.isFinite(item.expiresAtUtcMs)) return false;
  }
  return true;
}

function scopeKeyOf(scope) {
  if (!isRecord(scope)) return null;
  const { workspaceId, sessionId, contextAudience } = scope;
  if (typeof workspaceId !== 'string' || !workspaceId || typeof sessionId !== 'string' || !sessionId
    || typeof contextAudience !== 'string' || !contextAudience) return null;
  // hostWorkspaceId is a DSH mapping detail; the same logical workspace/session/
  // audience must share ordinary arbitration across both paths.
  return `gord_${crypto.createHash('sha256').update(JSON.stringify([workspaceId, sessionId, contextAudience])).digest('hex').slice(0, 24)}`;
}

function normalizeCandidate(input) {
  if (!isRecord(input)) return null;
  const source = typeof input.source === 'string' && input.source ? input.source.slice(0, 80) : null;
  const category = typeof input.category === 'string' && input.category ? input.category.slice(0, 80) : source;
  const channel = typeof input.channel === 'string' && input.channel ? input.channel.slice(0, 80) : null;
  const mergeGroup = input.mergeGroup === undefined || input.mergeGroup === null || input.mergeGroup === ''
    ? null : input.mergeGroup;
  if (!source || !category || !channel) return null;
  if (mergeGroup !== null && (typeof mergeGroup !== 'string' || mergeGroup.length > MAX_MERGE_GROUP_LENGTH
    || /[\u0000-\u001f\u007f]/.test(mergeGroup))) return null;
  return {
    candidateId: typeof input.candidateId === 'string' ? input.candidateId.slice(0, 200) : null,
    eventId: typeof input.eventId === 'string' ? input.eventId.slice(0, 200) : null,
    source, category, channel, mergeGroup,
  };
}

function validSnapshot(snapshot, pathName) {
  if (!isRecord(snapshot)) return false;
  if (snapshot.path !== undefined && snapshot.path !== pathName) return false;
  if (snapshot.configured === false) return true;
  if (snapshot.configured !== true) return false;
  const status = snapshot.authorizationStatus;
  if (typeof status !== 'string' || !status) return false;
  if (!isRecord(snapshot.quiet) || typeof snapshot.quiet.mode !== 'string'
    || !Array.isArray(snapshot.quiet.windows) || !Array.isArray(snapshot.quiet.exceptions)) return false;
  if (typeof snapshot.timeZone !== 'string' || !snapshot.timeZone) return false;
  if (!isRecord(snapshot.limits) || !Number.isInteger(snapshot.limits.minIntervalMs) || snapshot.limits.minIntervalMs < 0
    || (snapshot.limits.daily !== null && (!Number.isInteger(snapshot.limits.daily) || snapshot.limits.daily < 0))
    || (snapshot.limits.weekly !== null && (!Number.isInteger(snapshot.limits.weekly) || snapshot.limits.weekly < 0))) return false;
  if (!Array.isArray(snapshot.usageEvents)
    || snapshot.usageEvents.some((item) => !isRecord(item) || !Number.isFinite(item.atUtcMs))) return false;
  if (snapshot.temporaryPause !== undefined && snapshot.temporaryPause !== null
    && (!isRecord(snapshot.temporaryPause) || !Number.isFinite(snapshot.temporaryPause.untilUtcMs))) return false;
  return true;
}

function statusCode(pathName, status) {
  if (pathName === 'legacy') {
    if (status === 'paused') return 'legacy-g-paused';
    if (status === 'stopped') return 'legacy-g-stopped';
    if (status === 'stop-pending') return 'legacy-g-stop-pending';
    return 'legacy-g-unavailable';
  }
  if (status === 'paused') return 'contact-paused';
  if (status === 'stopped') return 'contact-stopped';
  return 'contact-unavailable';
}

/**
 * @param {object} options
 * @param {string} options.statePath durable reservations/recent merges
 * @param {() => number} [options.now]
 * @param {number} [options.mergeWindowMs]
 * @param {{legacy?: Function, contact?: Function}} [options.sources] snapshot providers
 */
export function createGOrdinaryArbiter({
  statePath, now = () => Date.now(), mergeWindowMs = G_ORDINARY_MERGE_WINDOW_MS,
  reservationTtlMs = G_ORDINARY_RESERVATION_TTL_MS, sources = {},
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createGOrdinaryArbiter requires statePath');
  if (!Number.isInteger(mergeWindowMs) || mergeWindowMs < 0) throw new Error('mergeWindowMs must be a non-negative integer');
  if (!Number.isInteger(reservationTtlMs) || reservationTtlMs < 1) throw new Error('reservationTtlMs must be positive');
  const absolute = path.resolve(statePath);
  const providers = new Map();
  for (const name of PATH_NAMES) if (typeof sources?.[name] === 'function') providers.set(name, sources[name]);
  let state = emptyState();
  let loadError = null;
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid ordinary arbiter state');
      state = { ...emptyState(), ...raw };
      state.reservations = clone(state.reservations);
      state.merges = clone(state.merges);
    }
  } catch { loadError = 'g-ordinary-arbiter-invalid'; }
  let tail = Promise.resolve();
  function serialized(operation) {
    const run = tail.then(operation, operation);
    tail = run.catch(() => {});
    return run;
  }

  function prune(next, nowMs) {
    next.reservations = next.reservations.filter((item) => item.atUtcMs + reservationTtlMs > nowMs);
    next.merges = next.merges.filter((item) => item.expiresAtUtcMs > nowMs);
  }

  function persist(next) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* original error is more useful */ }
      throw error;
    }
    state = next;
  }

  async function snapshotFor(name, scope, nowMs) {
    const provider = providers.get(name);
    if (!provider) return { path: name, configured: false };
    let snapshot;
    try { snapshot = await provider(scope, nowMs); } catch { return null; }
    if (!validSnapshot(snapshot, name)) return null;
    if (snapshot.configured === false) return { path: name, configured: false };
    return { ...snapshot, path: name };
  }

  function evaluateSnapshots(snapshots, candidate, nowMs) {
    const configured = snapshots.filter((item) => item.configured !== false);
    if (configured.length === 0) return { ok: true, configured: [] };
    for (const snapshot of configured) {
      if (snapshot.authorizationStatus !== 'active') {
        return fail(statusCode(snapshot.path, snapshot.authorizationStatus), {
          reasonClass: 'system', source: snapshot.path, retryAtUtcMs: null,
        });
      }
    }
    const usageEvents = [];
    for (const snapshot of configured) for (const item of snapshot.usageEvents) {
      if (Number.isFinite(item.atUtcMs) && item.atUtcMs <= nowMs) usageEvents.push(item);
    }
    // In-flight reservations are not in either service's durable usage view yet.
    for (const reservation of state.reservations) {
      if (reservation.scopeKey === candidate.scopeKey && Number.isFinite(reservation.atUtcMs)
        && reservation.atUtcMs <= nowMs) usageEvents.push({ atUtcMs: reservation.atUtcMs, id: reservation.id });
    }
    const lastAt = usageEvents.reduce((max, item) => max === null || item.atUtcMs > max ? item.atUtcMs : max, null);
    const violations = [];
    const add = (code, retryAtUtcMs, source) => violations.push({
      code, retryAtUtcMs: Number.isFinite(retryAtUtcMs) ? retryAtUtcMs : null, source,
    });
    for (const snapshot of configured) {
      if (snapshot.temporaryPause && Number.isFinite(snapshot.temporaryPause.untilUtcMs)
        && snapshot.temporaryPause.untilUtcMs > nowMs) {
        add('temporary-pause', snapshot.temporaryPause.untilUtcMs, snapshot.path);
      }
      const quiet = quietStateAt(nowMs, snapshot.quiet, snapshot.timeZone);
      if (quiet.active) {
        const exception = (snapshot.quiet.mode === 'conditional' || snapshot.quiet.mode === 'flexible')
          && snapshot.quiet.exceptions.includes(candidate.category);
        if (!exception) add(`quiet-${snapshot.quiet.mode}`, quiet.nextEndAtUtcMs, snapshot.path);
      }
      const keys = gPeriodKeys(nowMs, snapshot.timeZone);
      let dailyCount = 0; let weeklyCount = 0;
      for (const item of usageEvents) {
        const itemKeys = gPeriodKeys(item.atUtcMs, snapshot.timeZone);
        if (itemKeys.dayKey === keys.dayKey) dailyCount += 1;
        if (itemKeys.weekKey === keys.weekKey) weeklyCount += 1;
      }
      const { daily, weekly, minIntervalMs } = snapshot.limits;
      if (daily === 0) add('daily-limit', null, snapshot.path);
      else if (daily !== null && dailyCount >= daily) {
        add('daily-limit', nextGPeriodBoundary(nowMs, snapshot.timeZone, 'daily'), snapshot.path);
      }
      if (weekly === 0) add('weekly-limit', null, snapshot.path);
      else if (weekly !== null && weeklyCount >= weekly) {
        add('weekly-limit', nextGPeriodBoundary(nowMs, snapshot.timeZone, 'weekly'), snapshot.path);
      }
      if (minIntervalMs > 0 && lastAt !== null && nowMs < lastAt + minIntervalMs) {
        add('min-interval', lastAt + minIntervalMs, snapshot.path);
      }
    }
    if (violations.length > 0) {
      const indefinite = violations.find((item) => item.retryAtUtcMs === null);
      const picked = indefinite ?? violations.reduce((best, item) => item.retryAtUtcMs > best.retryAtUtcMs ? item : best, violations[0]);
      return fail(picked.code, {
        reasonClass: 'system', source: picked.source, retryAtUtcMs: picked.retryAtUtcMs,
        ...(violations.length > 1 ? { violations } : {}),
      });
    }
    if (candidate.mergeGroup !== null) {
      const active = state.reservations.find((item) => item.scopeKey === candidate.scopeKey
        && item.channel === candidate.channel && item.mergeGroup === candidate.mergeGroup);
      if (active) {
        return fail('merged-same-ordinary-group', {
          reasonClass: 'system', merged: true, mergeWith: active.candidateId ?? null,
          mergeGroup: candidate.mergeGroup, mergePath: active.path, retryAtUtcMs: null,
        });
      }
      const recent = state.merges.find((item) => item.scopeKey === candidate.scopeKey
        && item.channel === candidate.channel && item.mergeGroup === candidate.mergeGroup
        && item.expiresAtUtcMs > nowMs);
      if (recent) {
        return fail('merged-same-ordinary-group', {
          reasonClass: 'system', merged: true, mergeWith: recent.candidateId ?? null,
          mergeGroup: candidate.mergeGroup, mergePath: recent.path, retryAtUtcMs: null,
        });
      }
    }
    return { ok: true, configured: configured.map((item) => item.path) };
  }

  async function assessInternal(pathName, scope, rawCandidate, nowMs) {
    if (loadError) return fail(loadError, { reasonClass: 'system' });
    const scopeKey = scopeKeyOf(scope);
    const normalized = normalizeCandidate(rawCandidate);
    if (!scopeKey || !normalized) return fail('ordinary-candidate-invalid', { reasonClass: 'system' });
    const candidate = { ...normalized, scopeKey };
    const snapshots = [];
    for (const name of PATH_NAMES) {
      const snapshot = await snapshotFor(name, scope, nowMs);
      if (snapshot === null) return fail('ordinary-policy-unavailable', { reasonClass: 'system', source: name });
      snapshots.push(snapshot);
    }
    const evaluation = evaluateSnapshots(snapshots, candidate, nowMs);
    if (!evaluation.ok) return evaluation;
    return { ok: true, candidate, evaluation };
  }

  function registerSource(name, provider) {
    if (!PATH_NAMES.includes(name)) throw new Error('unknown ordinary arbitration source');
    if (typeof provider !== 'function') throw new Error('ordinary arbitration source must be a function');
    providers.set(name, provider);
  }

  async function peek({ path: pathName, scope, candidate } = {}) {
    if (!PATH_NAMES.includes(pathName)) return fail('ordinary-path-invalid', { reasonClass: 'system' });
    return await serialized(async () => {
      const assessment = await assessInternal(pathName, scope, candidate, Number(now()));
      return assessment.ok ? { ok: true, path: pathName, merged: false } : assessment;
    });
  }

  async function reserve({ path: pathName, scope, candidate } = {}) {
    if (!PATH_NAMES.includes(pathName)) return fail('ordinary-path-invalid', { reasonClass: 'system' });
    return await serialized(async () => {
      const nowMs = Number(now());
      const assessment = await assessInternal(pathName, scope, candidate, nowMs);
      if (!assessment.ok) return assessment;
      const next = clone(state);
      prune(next, nowMs);
      const reservation = {
        id: newId(), scopeKey: assessment.candidate.scopeKey, path: pathName,
        candidateId: assessment.candidate.candidateId, eventId: assessment.candidate.eventId,
        source: assessment.candidate.source, category: assessment.candidate.category,
        channel: assessment.candidate.channel, mergeGroup: assessment.candidate.mergeGroup,
        atUtcMs: nowMs,
      };
      next.reservations.push(reservation);
      try { persist(next); } catch { return fail('g-ordinary-arbiter-persist-failed', { reasonClass: 'system' }); }
      return { ok: true, path: pathName, reservationId: reservation.id };
    });
  }

  async function settle(reservationId, status = 'cancelled') {
    return await serialized(async () => {
      if (loadError) return fail(loadError);
      const index = state.reservations.findIndex((item) => item.id === reservationId);
      if (index < 0) return fail('ordinary-reservation-not-found');
      const reservation = state.reservations[index];
      const next = clone(state);
      const nowMs = Number(now());
      next.reservations.splice(index, 1);
      if (CLOSED_OUTCOMES.has(status) && reservation.mergeGroup) {
        next.merges.push({
          scopeKey: reservation.scopeKey, channel: reservation.channel, mergeGroup: reservation.mergeGroup,
          path: reservation.path, candidateId: reservation.candidateId ?? null,
          atUtcMs: nowMs, expiresAtUtcMs: nowMs + mergeWindowMs,
        });
      }
      prune(next, nowMs);
      try { persist(next); } catch { return fail('g-ordinary-arbiter-persist-failed'); }
      return { ok: true, reservationId, status };
    });
  }

  return { statePath: absolute, registerSource, peek, reserve, settle };
}
