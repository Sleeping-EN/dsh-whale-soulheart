/**
 * Soulheart E — local, read/write anniversary (纪念日) store.
 *
 * Records are workspace + owner scoped.  The service never writes rhythm.json,
 * never calls G, a model, a timer, the network, H/I/C or an external channel.
 * Every business write goes through a memory-only preview and an explicit
 * confirmation.  Previews, applied-action logs and undo data are persisted
 * without trimming.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { withStateFileLock } from './state-file.js';
import { isValidTimeZone, localDateOf } from '../core/rhythm-window.js';
import {
  DATE_CALENDAR,
  DATE_EVENT_SUBJECTS,
  DATE_OCCASION_SCHEMA_VERSION,
  DATE_RULE_KINDS,
  describeRule,
  isOccurrenceDate,
  isValidClock,
  isValidDateString,
  listOccurrences,
  normalizeReminder,
  normalizeRule,
  reminderNodesForRecord,
  ruleWarnings,
} from '../core/date-occasion.js';

export const DATE_OCCASION_STATE_SCHEMA_VERSION = DATE_OCCASION_SCHEMA_VERSION;
export const DATE_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const DATE_EXPORT_FORMAT = 'soulheart-date-occasion-export';
export const DATE_STATE_FILE_NAME = 'date-occasion-state.json';

const OWNER = 'owner';
const SUBJECTS = new Set(DATE_EVENT_SUBJECTS);
const STATUSES = new Set(['active', 'paused', 'archived']);
const ACTIONS = new Set([
  'create-event', 'edit-event', 'change-start', 'archive-event', 'restore-event',
  'pause-event', 'resume-event', 'set-hidden', 'set-silent', 'set-reminder',
  'skip-occurrence', 'prepare-draft', 'import',
]);
const IMPORT_FORMATS = new Set([DATE_EXPORT_FORMAT, 'soulheart-date-occasion-export']);
const EVENT_FIELDS = [
  'subject', 'title', 'note', 'localDraft', 'startDate', 'startTimeZone', 'startTime',
  'calendar', 'rule', 'reminder', 'hidden', 'silent', 'status', 'skips', 'provenance',
];
const DIFF_FIELDS = [
  'subject', 'title', 'note', 'localDraft', 'startDate', 'startTimeZone', 'startTime',
  'calendar', 'rule', 'reminder', 'hidden', 'silent', 'status', 'skips',
];
const MAX_SCAN = 200_000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function stableStringify(value) {
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function sameValue(left, right) {
  return stableStringify(left) === stableStringify(right);
}

function isoNow(ms) {
  return new Date(ms).toISOString();
}

function token() {
  return crypto.randomBytes(24).toString('base64url');
}

function cleanText(value, max = 4000) {
  if (typeof value !== 'string') return { ok: false, code: 'invalid-text' };
  const text = value.trim();
  if (!text || text.length > max) return { ok: false, code: 'invalid-text' };
  return { ok: true, value: text };
}

function cleanOptionalText(value, max = 4000, { trim = true } = {}) {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string' || value.length > max) return { ok: false, code: 'invalid-text' };
  const text = trim ? value.trim() : value;
  return { ok: true, value: text.length === 0 ? null : text };
}

function normalizeScope(scope) {
  if (!isRecord(scope)) return { ok: false, code: 'scope-required' };
  const workspaceId = typeof scope.workspaceId === 'string' ? scope.workspaceId.trim() : '';
  const sessionId = typeof scope.sessionId === 'string' ? scope.sessionId.trim() : '';
  const contextAudience = typeof scope.contextAudience === 'string' ? scope.contextAudience.trim() : '';
  if (!workspaceId) return { ok: false, code: 'workspace-required' };
  if (!sessionId) return { ok: false, code: 'session-required' };
  if (!contextAudience) return { ok: false, code: 'audience-required' };
  if (contextAudience !== OWNER) return { ok: false, code: 'audience-denied' };
  return { ok: true, scope: { workspaceId, sessionId, contextAudience: OWNER } };
}

function emptyState() {
  return {
    schemaVersion: DATE_OCCASION_SCHEMA_VERSION,
    revision: 0,
    events: [],
    actions: [],
    candidates: [],
  };
}

function storedTimestamp(event, which) {
  const utc = event[`${which}AtUtcMs`];
  if (Number.isFinite(utc)) return utc;
  const plain = event[`${which}At`];
  return Number.isFinite(plain) ? plain : null;
}

function validStoredEvent(event) {
  if (!isRecord(event) || typeof event.id !== 'string' || !event.id) return false;
  if (typeof event.workspaceId !== 'string' || !event.workspaceId) return false;
  if (event.audience !== OWNER) return false;
  if (!SUBJECTS.has(event.subject)) return false;
  if (typeof event.title !== 'string' || !event.title.trim()) return false;
  if (!(typeof event.note === 'string' || event.note === null)) return false;
  if (!(typeof event.localDraft === 'string' || event.localDraft === null)) return false;
  if (!isValidDateString(event.startDate)) return false;
  if (!isValidTimeZone(event.startTimeZone)) return false;
  if (!(event.startTime === null || event.startTime === undefined || isValidClock(event.startTime))) return false;
  if (event.calendar !== DATE_CALENDAR) return false;
  if (!isRecord(event.rule) || !normalizeRule(event.rule).ok) return false;
  if (!isRecord(event.reminder) || !normalizeReminder(event.reminder, { preserveArmed: true }).ok) return false;
  if (typeof event.hidden !== 'boolean' || typeof event.silent !== 'boolean') return false;
  if (!STATUSES.has(event.status)) return false;
  if (!Array.isArray(event.skips) || event.skips.some((date) => !isValidDateString(date))) return false;
  if (!Array.isArray(event.provenance) || event.provenance.some((item) => !isRecord(item))) return false;
  if (!Number.isInteger(event.revision) || event.revision < 1) return false;
  if (storedTimestamp(event, 'created') === null || storedTimestamp(event, 'updated') === null) return false;
  return true;
}

function validState(raw) {
  if (!isRecord(raw)) return false;
  if (raw.schemaVersion !== DATE_OCCASION_SCHEMA_VERSION) return false;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return false;
  if (!Array.isArray(raw.events) || !Array.isArray(raw.actions)) return false;
  if (raw.candidates !== undefined && !Array.isArray(raw.candidates)) return false;
  const ids = new Set();
  for (const event of raw.events) {
    if (!validStoredEvent(event) || ids.has(event.id)) return false;
    ids.add(event.id);
  }
  for (const action of raw.actions) {
    if (!isRecord(action) || typeof action.actionId !== 'string' || typeof action.action !== 'string'
      || !['applied', 'undone'].includes(action.status)) return false;
  }
  for (const candidate of Array.isArray(raw.candidates) ? raw.candidates : []) {
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || !candidate.id) return false;
    if (candidate.workspaceId !== undefined && typeof candidate.workspaceId !== 'string') return false;
    if (candidate.audience !== undefined && candidate.audience !== OWNER) return false;
    if (typeof candidate.status !== 'string') return false;
    if (candidate.revision !== undefined && (!Number.isInteger(candidate.revision) || candidate.revision < 1)) return false;
  }
  return true;
}

function eventOccurrencePreview(event, { nowMs, today, from, to, limit }) {
  const reference = referenceDateFor(event, today, nowMs);
  const startFrom = from ?? reference;
  let result;
  if (startFrom && to) result = listOccurrences(event.rule, event.startDate, { from: startFrom, to, limit });
  else if (startFrom) result = listOccurrences(event.rule, event.startDate, { from: startFrom, limit });
  else result = { ok: false, code: 'invalid-reference-date' };
  const usedLimit = limit ?? (to ? 100 : 6);
  return {
    occurrences: result.ok ? result.occurrences.slice(0, usedLimit) : [],
    next: result.ok ? result.occurrences[0] ?? null : null,
  };
}

function referenceDateFor(event, today, nowMs) {
  if (typeof today === 'string') return isValidDateString(today) ? today : null;
  if (today instanceof Date && Number.isFinite(today.getTime())) {
    return localDateOf(today.getTime(), event.startTimeZone);
  }
  if (Number.isFinite(today)) return localDateOf(today, event.startTimeZone);
  return localDateOf(nowMs, event.startTimeZone);
}

function ruleForStartWarnings(rule, startDate) {
  return ruleWarnings(rule, startDate);
}

function diffEvent(before, after) {
  const diffs = [];
  if (!before) {
    for (const field of DIFF_FIELDS) {
      if (after && after[field] !== undefined) diffs.push({ field, before: null, after: clone(after[field]) });
    }
    return diffs;
  }
  for (const field of DIFF_FIELDS) {
    if (!sameValue(before[field], after[field])) {
      diffs.push({ field, before: clone(before[field]), after: clone(after[field]) });
    }
  }
  return diffs;
}

function importedDiff(plan) {
  return plan.creates.map((event) => ({ eventId: event.id, before: null, after: { imported: true, revision: event.revision } }));
}

function actionSummary(action) {
  return {
    actionId: action.actionId,
    action: action.action,
    workspaceId: action.workspaceId,
    contextAudience: action.contextAudience,
    recordId: action.recordId ?? null,
    candidateId: action.candidateId ?? null,
    originSessionId: action.originSessionId ?? null,
    appliedBySessionId: action.appliedBySessionId ?? null,
    appliedAtUtcMs: action.appliedAtUtcMs,
    status: action.status,
    targetRevision: action.targetRevision ?? null,
    undoneAtUtcMs: action.undoneAtUtcMs ?? null,
  };
}

function normalizeLegacy(raw) {
  let list = null;
  let code = null;
  if (raw === null || raw === undefined) code = 'legacy-unavailable';
  else if (isRecord(raw) && raw.ok === false) code = raw.code || 'legacy-unavailable';
  else if (isRecord(raw) && isRecord(raw.state) && typeof raw.state.status === 'string' && raw.state.status !== 'ok') {
    code = raw.state.status;
  } else if (Array.isArray(raw)) list = raw;
  else if (isRecord(raw)) {
    if (Array.isArray(raw.dates)) list = raw.dates;
    else if (Array.isArray(raw.legacy)) list = raw.legacy;
    else if (Array.isArray(raw.legacyDates)) list = raw.legacyDates;
    else if (isRecord(raw.data) && Array.isArray(raw.data.dates)) list = raw.data.dates;
    else if (isRecord(raw.state) && isRecord(raw.state.data) && Array.isArray(raw.state.data.dates)) list = raw.state.data.dates;
    else if (isRecord(raw.state) && Array.isArray(raw.state.dates)) list = raw.state.dates;
  }
  if (list === null && code === null) code = 'legacy-invalid-read';
  const available = list !== null;
  const legacy = [];
  (list ?? []).forEach((entry, index) => {
    if (!isRecord(entry) || typeof entry.name !== 'string' || typeof entry.date !== 'string') return;
    legacy.push({
      id: `legacy-${index}`,
      legacy: true,
      legacyIndex: index,
      readOnly: true,
      subject: 'unconfirmed',
      name: entry.name,
      date: entry.date,
      valid: isValidDateString(entry.date),
      source: 'rhythm.json.dates',
    });
  });
  return {
    legacy: {
      available,
      status: available ? 'ok' : 'unavailable',
      readOnly: true,
      owner: 'unknown',
      subject: 'unconfirmed',
      confirmation: 'unconfirmed',
      source: 'rhythm.json.dates',
      migrated: false,
      note: 'legacy-rhythm-dates-are-read-only-and-subject-unconfirmed',
      dates: legacy,
      ...(code ? { code } : {}),
    },
    entries: legacy,
    code,
  };
}

export function createDateOccasionService({
  statePath,
  now = () => Date.now(),
  makeId,
  readLegacy = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath.trim()) {
    throw new Error('createDateOccasionService requires statePath');
  }
  const absolutePath = path.resolve(statePath);
  let state = emptyState();
  let loadError = null;
  let stateStale = false;
  let activeWrites = 0;
  const previews = new Map();

  function readStateSync(filePath = absolutePath) {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: emptyState() };
      return { ok: false, code: 'state-unreadable' };
    }
    let raw;
    try { raw = JSON.parse(text); } catch { return { ok: false, code: 'state-invalid' }; }
    if (!validState(raw)) return { ok: false, code: 'state-invalid' };
    return {
      ok: true,
      state: { ...emptyState(), ...raw, candidates: Array.isArray(raw.candidates) ? raw.candidates : [] },
    };
  }

  const initial = readStateSync();
  if (!initial.ok) loadError = initial.code;
  else state = initial.state;

  function clock() {
    const value = typeof now === 'function' ? now() : Date.now();
    if (value instanceof Date) return value.getTime();
    return Number(value);
  }

  function failure(code, extra = {}, scope = null) {
    return {
      ok: false,
      code,
      ...extra,
      ...(scope ? {
        scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience },
        workspaceId: scope.workspaceId,
        contextAudience: scope.contextAudience,
      } : {}),
      revision: state.revision,
    };
  }

  function withScope(result, scope) {
    if (!result || result.ok) return result;
    if (result.scope) return result;
    return {
      ...result,
      scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: OWNER },
      workspaceId: scope.workspaceId,
      contextAudience: OWNER,
      revision: result.revision ?? state.revision,
    };
  }

  const rawMakeId = typeof makeId === 'function'
    ? makeId
    : (prefix = 'date') => `${prefix}_${crypto.randomBytes(9).toString('hex')}`;

  function nextId(prefix, taken = null) {
    const used = taken ?? new Set();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let value;
      try { value = rawMakeId(prefix); } catch { value = null; }
      if (typeof value === 'string' && value.trim() && !used.has(value)) {
        used.add(value);
        return value;
      }
      if (typeof value === 'string' && value.trim()) {
        let suffix = 1;
        while (used.has(`${value}_${suffix}`)) suffix += 1;
        const unique = `${value}_${suffix}`;
        used.add(unique);
        return unique;
      }
    }
    const fallback = `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
    used.add(fallback);
    return fallback;
  }

  function stateGuard() {
    if (loadError) return failure(loadError);
    if (stateStale) return failure('state-changed');
    try {
      if (!fs.existsSync(absolutePath)) {
        if (state.revision !== 0) {
          stateStale = true;
          return failure('state-changed');
        }
        return null;
      }
      const loaded = readStateSync();
      if (!loaded.ok) {
        stateStale = true;
        return failure('state-changed');
      }
      if (loaded.state.revision !== state.revision) {
        // The atomic write has published the new file but this instance has
        // not yet adopted it. A concurrent tab/refresh must not latch the
        // service as stale for a change that is our own commit in progress.
        if (activeWrites > 0) {
          state = loaded.state;
          stateStale = false;
          previews.clear();
          return null;
        }
        stateStale = true;
        return failure('state-changed');
      }
      return null;
    } catch {
      stateStale = true;
      return failure('state-changed');
    }
  }

  async function writeStateAtomicAsync(filePath, nextState) {
    try {
      await fsp.mkdir(path.dirname(filePath), { recursive: true });
      const tempPath = path.join(
        path.dirname(filePath),
        `.${path.basename(filePath)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`,
      );
      const text = `${JSON.stringify(nextState, null, 2)}\n`;
      let handle = null;
      try {
        handle = await fsp.open(tempPath, 'wx');
        await handle.writeFile(text, 'utf8');
        await handle.sync();
        await handle.close();
        handle = null;
        await fsp.rename(tempPath, filePath);
      } catch (error) {
        if (handle) await handle.close().catch(() => {});
        await fsp.rm(tempPath, { force: true }).catch(() => {});
        return failure('state-write-failed', { detail: typeof error?.code === 'string' ? error.code : 'write-failed' });
      }
      return { ok: true };
    } catch (error) {
      return failure('state-write-failed', { detail: typeof error?.code === 'string' ? error.code : 'write-failed' });
    }
  }

  async function persist(next) {
    activeWrites += 1;
    try {
      const outcome = await withStateFileLock(absolutePath, async (canonical) => {
        const loaded = readStateSync(canonical);
        if (!loaded.ok) return loaded;
        if (loaded.state.revision !== next.revision - 1) {
          // A concurrent caller committed first.  Keep the service usable by
          // adopting the committed state, but never overwrite it with the
          // caller's stale plan.
          state = loaded.state;
          stateStale = false;
          return failure('revision-conflict', {
            stale: true, expectedRevision: next.revision - 1, currentRevision: loaded.state.revision,
          });
        }
        const written = await writeStateAtomicAsync(canonical, next);
        if (!written.ok) return written;
        const readBack = readStateSync(canonical);
        if (!readBack.ok || readBack.state.revision !== next.revision) {
          return failure('readback-failed', { persisted: true });
        }
        state = readBack.state;
        stateStale = false;
        return { ok: true };
      });
      return outcome.ok ? null : outcome;
    } finally {
      activeWrites -= 1;
    }
  }

  async function proposeEvent(scopeInput, actorId, input = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    if (typeof actorId !== 'string' || !actorId.trim()) return failure('actor-id-required', {}, scoped.scope);
    if (!isRecord(input)) return failure('invalid-input', {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const nowMs = clock();
    const used = new Set([
      ...state.events.map((event) => event.id),
      ...state.candidates.map((candidate) => candidate.id),
    ]);
    const candidateId = nextId('datecand', used);
    if (eventIdTaken(candidateId)) return failure('id-exists', {}, scoped.scope);
    const built = normalizeNewEvent(scoped.scope, input, nowMs, { id: candidateId });
    if (!built.ok) return failure(built.code, built.field ? { field: built.field } : {}, scoped.scope);
    const draft = built.event;
    const candidate = {
      id: candidateId,
      workspaceId: scoped.scope.workspaceId,
      audience: OWNER,
      status: 'pending',
      proposedBy: actorId.trim(),
      subject: draft.subject,
      title: draft.title,
      note: draft.note,
      localDraft: draft.localDraft,
      startDate: draft.startDate,
      startTimeZone: draft.startTimeZone,
      startTime: draft.startTime,
      calendar: draft.calendar,
      rule: draft.rule,
      reminder: draft.reminder,
      hidden: draft.hidden,
      silent: draft.silent,
      skips: draft.skips,
      provenance: [...draft.provenance, { kind: 'proposal', actorId: actorId.trim(), sessionId: scoped.scope.sessionId, atUtcMs: nowMs }],
      eventId: null,
      createdAt: nowMs,
      updatedAt: nowMs,
      createdAtUtcMs: nowMs,
      updatedAtUtcMs: nowMs,
      revision: 1,
    };
    const next = clone(state);
    next.candidates.push(candidate);
    next.revision += 1;
    const persisted = await persist(next);
    if (persisted) return withScope(persisted, scoped.scope);
    return {
      ok: true, proposed: true, candidate: clone(candidate),
      scope: { ...scoped.scope }, revision: state.revision,
    };
  }

  function candidateView(candidate, revealHidden = false) {
    const out = clone(candidate);
    if (out.hidden === true && revealHidden !== true) {
      out.title = null;
      out.note = null;
      out.localDraft = null;
      out.redacted = true;
    }
    return out;
  }

  function listCandidates(scopeInput, options = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const revealHidden = isRecord(options) && options.revealHidden === true;
    const status = isRecord(options) && typeof options.status === 'string' ? options.status : null;
    const candidates = state.candidates
      .filter((candidate) => candidate.workspaceId === scoped.scope.workspaceId
        && candidate.audience === OWNER
        && (status === null || candidate.status === status))
      .map((candidate) => candidateView(candidate, revealHidden));
    return {
      ok: true, candidates, count: candidates.length,
      scope: { ...scoped.scope }, workspaceId: scoped.scope.workspaceId,
      contextAudience: OWNER, revision: state.revision,
    };
  }

  async function acceptCandidate(scopeInput, candidateId, { confirm = false } = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    if (confirm !== true) return failure('confirmation-required', {}, scoped.scope);
    if (typeof candidateId !== 'string' || !candidateId) return failure('candidate-id-required', {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const candidate = state.candidates.find((item) => item.id === candidateId
      && item.workspaceId === scoped.scope.workspaceId && item.audience === OWNER);
    if (!candidate) return failure('candidate-not-found', {}, scoped.scope);
    if (candidate.status !== 'pending') return failure('candidate-not-pending', { status: candidate.status }, scoped.scope);
    if (eventIdTaken(candidate.id)) return failure('id-exists', {}, scoped.scope);
    const nowMs = clock();
    const built = normalizeNewEvent(scoped.scope, {
      subject: candidate.subject,
      title: candidate.title,
      note: candidate.note,
      localDraft: candidate.localDraft,
      startDate: candidate.startDate,
      startTimeZone: candidate.startTimeZone,
      startTime: candidate.startTime,
      calendar: candidate.calendar,
      rule: candidate.rule,
      reminder: candidate.reminder,
      hidden: candidate.hidden,
      silent: candidate.silent,
      skips: candidate.skips,
      provenance: candidate.provenance,
    }, nowMs, { id: candidate.id });
    if (!built.ok) return failure(built.code, built.field ? { field: built.field } : {}, scoped.scope);
    const event = built.event;
    const next = clone(state);
    next.events.push(clone(event));
    const nextCandidate = next.candidates.find((item) => item.id === candidate.id);
    nextCandidate.status = 'accepted';
    nextCandidate.eventId = event.id;
    nextCandidate.acceptedBy = scoped.scope.sessionId;
    nextCandidate.acceptedAtUtcMs = nowMs;
    nextCandidate.updatedAt = nowMs;
    nextCandidate.updatedAtUtcMs = nowMs;
    nextCandidate.revision += 1;
    const actionId = nextId('dateact', new Set(state.actions.map((item) => item.actionId)));
    next.actions.push({
      actionId,
      action: 'create-event',
      workspaceId: scoped.scope.workspaceId,
      contextAudience: OWNER,
      originSessionId: scoped.scope.sessionId,
      appliedBySessionId: scoped.scope.sessionId,
      appliedAtUtcMs: nowMs,
      appliedAt: nowMs,
      createdAtUtcMs: nowMs,
      recordId: event.id,
      candidateId: candidate.id,
      before: null,
      after: clone(event),
      targetRevision: event.revision,
      status: 'applied',
    });
    next.revision += 1;
    const persisted = await persist(next);
    if (persisted) return withScope(persisted, scoped.scope);
    const current = state.events.find((item) => item.id === event.id);
    if (!current || current.revision !== event.revision) {
      return failure('readback-failed', { persisted: true, actionId }, scoped.scope);
    }
    return {
      ok: true, applied: true, accepted: true, actionId, action: 'create-event',
      result: clone(current), candidate: clone(state.candidates.find((item) => item.id === candidate.id)),
      readBack: true, scope: { ...scoped.scope }, revision: state.revision,
    };
  }

  async function rejectCandidate(scopeInput, candidateId, { confirm = false, reason = null } = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    if (confirm !== true) return failure('confirmation-required', {}, scoped.scope);
    if (typeof candidateId !== 'string' || !candidateId) return failure('candidate-id-required', {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const candidate = state.candidates.find((item) => item.id === candidateId
      && item.workspaceId === scoped.scope.workspaceId && item.audience === OWNER);
    if (!candidate) return failure('candidate-not-found', {}, scoped.scope);
    if (candidate.status !== 'pending') return failure('candidate-not-pending', { status: candidate.status }, scoped.scope);
    const nowMs = clock();
    const next = clone(state);
    const target = next.candidates.find((item) => item.id === candidate.id);
    target.status = 'rejected';
    target.rejectedBy = scoped.scope.sessionId;
    target.rejectedAtUtcMs = nowMs;
    target.decisionReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 1000) : null;
    target.updatedAt = nowMs;
    target.updatedAtUtcMs = nowMs;
    target.revision += 1;
    next.revision += 1;
    const persisted = await persist(next);
    if (persisted) return withScope(persisted, scoped.scope);
    return {
      ok: true, rejected: true, candidate: clone(state.candidates.find((item) => item.id === candidate.id)),
      scope: { ...scoped.scope }, revision: state.revision,
    };
  }

  function scopeFor(scopeInput) {
    return normalizeScope(scopeInput);
  }

  function scopedWorkspace(scope) {
    return { workspaceId: scope.workspaceId, contextAudience: OWNER };
  }

  function locateEvent(scope, id) {
    if (typeof id !== 'string' || !id.trim()) return { ok: false, code: 'event-id-required' };
    const index = state.events.findIndex((event) => event.id === id);
    if (index < 0) return { ok: false, code: 'event-not-found' };
    const event = state.events[index];
    if (event.workspaceId !== scope.workspaceId || event.audience !== OWNER) {
      return { ok: false, code: 'scope-denied' };
    }
    return { ok: true, index, event };
  }

  function eventIdTaken(id) {
    return state.events.some((event) => event.id === id);
  }

  function cleanInputText(value, max, field) {
    if (value === undefined || value === null) return { ok: true, value: null };
    const checked = cleanOptionalText(value, max, { trim: true });
    if (!checked.ok) return { ok: false, code: 'invalid-field', field };
    return checked;
  }

  function normalizeNewEvent(scope, input, nowMs, { id = null, forImport = false, allowStatus = false } = {}) {
    if (!isRecord(input)) return { ok: false, code: 'invalid-event' };
    if (input.audience !== undefined && input.audience !== OWNER) return { ok: false, code: 'audience-denied' };
    const subject = input.subject;
    if (subject === undefined || subject === null || subject === '') return { ok: false, code: 'subject-required' };
    if (subject === 'unconfirmed') return { ok: false, code: 'subject-unconfirmed' };
    if (!SUBJECTS.has(subject)) return { ok: false, code: 'invalid-subject' };

    const title = cleanText(input.title, 300);
    if (!title.ok) return { ok: false, code: 'title-required' };
    const note = cleanInputText(input.note, 4000, 'note');
    if (!note.ok) return { ok: false, code: note.code, field: 'note' };
    const localDraft = cleanInputText(input.localDraft, 20000, 'localDraft');
    if (!localDraft.ok) return { ok: false, code: localDraft.code, field: 'localDraft' };
    if (!isValidDateString(input.startDate)) return { ok: false, code: 'invalid-start-date' };
    const timeZone = input.startTimeZone ?? input.timeZone;
    if (typeof timeZone !== 'string' || !isValidTimeZone(timeZone)) return { ok: false, code: 'invalid-start-time-zone' };
    const startTime = input.startTime === undefined || input.startTime === null || input.startTime === ''
      ? null : input.startTime;
    if (startTime !== null && !isValidClock(startTime)) return { ok: false, code: 'invalid-start-time' };
    const calendar = input.calendar ?? DATE_CALENDAR;
    if (calendar !== DATE_CALENDAR) return { ok: false, code: 'unsupported-calendar' };
    const normalizedRule = normalizeRule(input.rule);
    if (!normalizedRule.ok) return { ok: false, code: normalizedRule.code };
    const normalizedReminder = normalizeReminder(
      input.reminder ?? { mode: 'record-only' },
      forImport ? { preserveArmed: true } : {},
    );
    if (!normalizedReminder.ok) return { ok: false, code: normalizedReminder.code };
    if (input.hidden !== undefined && typeof input.hidden !== 'boolean') return { ok: false, code: 'invalid-hidden' };
    if (input.silent !== undefined && typeof input.silent !== 'boolean') return { ok: false, code: 'invalid-silent' };
    const hidden = input.hidden === true;
    const silent = input.silent === true;
    let status = 'active';
    if (forImport || allowStatus) {
      status = input.status ?? 'active';
      if (!STATUSES.has(status)) return { ok: false, code: 'invalid-status' };
    } else if (input.status !== undefined && input.status !== 'active') {
      return { ok: false, code: 'invalid-status' };
    }
    const rawSkips = Array.isArray(input.skips) ? input.skips : [];
    const skips = [];
    for (const date of rawSkips) {
      if (!isValidDateString(date)) return { ok: false, code: 'invalid-skip-date' };
      if (!skips.includes(date)) skips.push(date);
    }
    skips.sort();
    const provenance = [];
    if (Array.isArray(input.provenance)) {
      for (const item of input.provenance) {
        if (!isRecord(item)) return { ok: false, code: 'invalid-provenance' };
        provenance.push(clone(item));
      }
    } else if (input.provenance !== undefined) {
      return { ok: false, code: 'invalid-provenance' };
    }
    const eventId = id ?? (typeof input.id === 'string' && input.id.trim() ? input.id.trim() : nextId('date'));
    if (typeof eventId !== 'string' || !eventId.trim()) return { ok: false, code: 'invalid-event-id' };
    if (forImport) {
      const rawRevision = input.revision;
      if (!Number.isInteger(rawRevision) || rawRevision < 1) return { ok: false, code: 'invalid-revision' };
      const createdAt = storedTimestamp(input, 'created');
      const updatedAt = storedTimestamp(input, 'updated');
      const reminder = {
        ...normalizedReminder.reminder,
        armedAtUtcMs: Number.isFinite(normalizedReminder.reminder.armedAtUtcMs)
          ? normalizedReminder.reminder.armedAtUtcMs : nowMs,
      };
      return {
        ok: true,
        event: {
          id: eventId,
          workspaceId: scope.workspaceId,
          audience: OWNER,
          subject,
          title: title.value,
          note: note.value,
          localDraft: localDraft.value,
          startDate: input.startDate,
          startTimeZone: timeZone,
          startTime,
          calendar: DATE_CALENDAR,
          rule: normalizedRule.rule,
          reminder,
          hidden,
          silent,
          status,
          skips,
          provenance,
          createdAt: createdAt ?? nowMs,
          updatedAt: updatedAt ?? nowMs,
          createdAtUtcMs: createdAt ?? nowMs,
          updatedAtUtcMs: updatedAt ?? nowMs,
          revision: rawRevision,
        },
      };
    }
    const reminder = { ...normalizedReminder.reminder, armedAtUtcMs: nowMs };
    provenance.push({ kind: 'manual', sessionId: scope.sessionId, atUtcMs: nowMs });
    return {
      ok: true,
      event: {
        id: eventId,
        workspaceId: scope.workspaceId,
        audience: OWNER,
        subject,
        title: title.value,
        note: note.value,
        localDraft: localDraft.value,
        startDate: input.startDate,
        startTimeZone: timeZone,
        startTime,
        calendar: DATE_CALENDAR,
        rule: normalizedRule.rule,
        reminder,
        hidden,
        silent,
        status: 'active',
        skips,
        provenance,
        createdAt: nowMs,
        updatedAt: nowMs,
        createdAtUtcMs: nowMs,
        updatedAtUtcMs: nowMs,
        revision: 1,
      },
    };
  }

  function appendProvenance(event, kind, scope, nowMs) {
    if (!Array.isArray(event.provenance)) event.provenance = [];
    event.provenance.push({ kind, sessionId: scope.sessionId, atUtcMs: nowMs });
  }

  function checkUnchangedFields(event, input, allowed) {
    if (!isRecord(input)) return { ok: true };
    if (input.audience !== undefined && input.audience !== OWNER) return { ok: false, code: 'audience-denied' };
    if (input.subject !== undefined && input.subject !== event.subject) {
      return { ok: false, code: 'subject-immutable' };
    }
    for (const field of EVENT_FIELDS) {
      if (field === 'subject' || allowed.includes(field)) continue;
      if (Object.prototype.hasOwnProperty.call(input, field) && !sameValue(input[field], event[field])) {
        return { ok: false, code: 'field-not-editable-here', field };
      }
    }
    return { ok: true };
  }

  function bump(event, nowMs, scope, action) {
    const next = clone(event);
    next.updatedAt = nowMs;
    next.updatedAtUtcMs = nowMs;
    next.revision = event.revision + 1;
    appendProvenance(next, action, scope, nowMs);
    return next;
  }

  function previewOccurrencesFor(event, input, nowMs) {
    const today = input?.today;
    const ref = referenceDateFor(event, today, nowMs);
    const result = ref ? listOccurrences(event.rule, event.startDate, { from: ref, limit: 6 }) : { ok: false };
    return result.ok ? result.occurrences : [];
  }

  function basePreview(event, nowMs) {
    return {
      algorithmLabel: describeRule(event.rule, {
        startDate: event.startDate,
        startTimeZone: event.startTimeZone,
        startTime: event.startTime,
      }),
      occurrences: previewOccurrencesFor(event, {}, nowMs),
    };
  }

  function buildActionPlan(scope, action, input, nowMs, { plannedId = null } = {}) {
    if (!ACTIONS.has(action)) return { ok: false, code: 'invalid-action' };
    if (!isRecord(input)) input = {};
    if (action === 'create-event') {
      let eventId = plannedId ?? (typeof input.id === 'string' && input.id.trim() ? input.id.trim() : null);
      if (eventId && eventIdTaken(eventId)) return { ok: false, code: 'id-exists' };
      const built = normalizeNewEvent(scope, input, nowMs, { id: eventId });
      if (!built.ok) return built;
      return {
        ok: true,
        mode: 'create',
        action,
        recordId: built.event.id,
        before: null,
        after: built.event,
        targetRevision: built.event.revision,
        beforeRevision: null,
        warnings: ruleForStartWarnings(built.event.rule, built.event.startDate),
        extras: { ...basePreview(built.event, nowMs) },
      };
    }

    if (action === 'edit-event') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const checked = checkUnchangedFields(found.event, input, ['title', 'note']);
      if (!checked.ok) return checked;
      const next = clone(found.event);
      if (input.title !== undefined) {
        const title = cleanText(input.title, 300);
        if (!title.ok) return { ok: false, code: 'title-required' };
        next.title = title.value;
      }
      if (input.note !== undefined) {
        const note = cleanInputText(input.note, 4000, 'note');
        if (!note.ok) return note;
        next.note = note.value;
      }
      if (sameValue(next.title, found.event.title) && sameValue(next.note, found.event.note)) {
        return { ok: false, code: 'no-change' };
      }
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    if (action === 'change-start') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const checked = checkUnchangedFields(found.event, input, ['startDate', 'startTimeZone', 'startTime', 'rule']);
      if (!checked.ok) return checked;
      const next = clone(found.event);
      let changed = false;
      if (input.startDate !== undefined) {
        if (!isValidDateString(input.startDate)) return { ok: false, code: 'invalid-start-date' };
        if (input.startDate !== next.startDate) { next.startDate = input.startDate; changed = true; }
      }
      if (input.startTimeZone !== undefined || input.timeZone !== undefined) {
        const zone = input.startTimeZone ?? input.timeZone;
        if (typeof zone !== 'string' || !isValidTimeZone(zone)) return { ok: false, code: 'invalid-start-time-zone' };
        if (zone !== next.startTimeZone) { next.startTimeZone = zone; changed = true; }
      }
      if (input.startTime !== undefined) {
        const value = input.startTime === null || input.startTime === '' ? null : input.startTime;
        if (value !== null && !isValidClock(value)) return { ok: false, code: 'invalid-start-time' };
        if (value !== next.startTime) { next.startTime = value; changed = true; }
      }
      if (input.rule !== undefined) {
        const rule = normalizeRule(input.rule);
        if (!rule.ok) return rule;
        if (!sameValue(rule.rule, next.rule)) { next.rule = rule.rule; changed = true; }
      }
      if (input.calendar !== undefined && input.calendar !== DATE_CALENDAR) return { ok: false, code: 'unsupported-calendar' };
      if (!changed) return { ok: false, code: 'no-change' };
      const after = bump(next, nowMs, scope, action);
      const oldRef = referenceDateFor(found.event, input.today, nowMs);
      const newRef = referenceDateFor(after, input.today, nowMs);
      const oldList = oldRef ? listOccurrences(found.event.rule, found.event.startDate, { from: oldRef, limit: 6 }) : { ok: false };
      const newList = newRef ? listOccurrences(after.rule, after.startDate, { from: newRef, limit: 6 }) : { ok: false };
      const oldOccurrences = oldList.ok ? oldList.occurrences : [];
      const newOccurrences = newList.ok ? newList.occurrences : [];
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: ruleForStartWarnings(after.rule, after.startDate),
        extras: {
          ...basePreview(after, nowMs),
          impact: {
            before: { startDate: found.event.startDate, startTimeZone: found.event.startTimeZone, startTime: found.event.startTime, rule: found.event.rule, occurrences: oldOccurrences },
            after: { startDate: after.startDate, startTimeZone: after.startTimeZone, startTime: after.startTime, rule: after.rule, occurrences: newOccurrences },
          },
        },
      };
    }

    if (['archive-event', 'restore-event', 'pause-event', 'resume-event'].includes(action)) {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      const allowed = [];
      const checked = checkUnchangedFields(found.event, input, allowed);
      if (!checked.ok) return checked;
      if (action === 'archive-event') {
        if (found.event.status === 'archived') return { ok: false, code: 'already-archived' };
      } else if (action === 'restore-event') {
        if (found.event.status !== 'archived') return { ok: false, code: 'not-archived' };
      } else if (action === 'pause-event') {
        if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
        if (found.event.status === 'paused') return { ok: false, code: 'already-paused' };
      } else {
        if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
        if (found.event.status !== 'paused') return { ok: false, code: 'not-paused' };
      }
      const next = clone(found.event);
      next.status = action === 'archive-event' ? 'archived' : action === 'pause-event' ? 'paused'
        : action === 'restore-event' ? 'active' : 'active';
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    if (action === 'set-hidden' || action === 'set-silent') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const field = action === 'set-hidden' ? 'hidden' : 'silent';
      if (typeof input[field] !== 'boolean') return { ok: false, code: `invalid-${field}` };
      const checked = checkUnchangedFields(found.event, input, [field]);
      if (!checked.ok) return checked;
      if (found.event[field] === input[field]) return { ok: false, code: 'no-change' };
      const next = clone(found.event);
      next[field] = input[field];
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    if (action === 'set-reminder') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const raw = input.reminder !== undefined ? input.reminder : {
        mode: input.mode,
        offsetsDays: input.offsetsDays,
        advanceDays: input.advanceDays,
        at: input.at ?? input.time,
      };
      const normalized = normalizeReminder(raw);
      if (!normalized.ok) return normalized;
      const checked = checkUnchangedFields(found.event, input, ['reminder']);
      if (!checked.ok) return checked;
      const next = clone(found.event);
      next.reminder = { ...normalized.reminder, armedAtUtcMs: nowMs };
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    if (action === 'skip-occurrence') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const occurrenceDate = input.occurrenceDate ?? input.date;
      if (!isValidDateString(occurrenceDate)) return { ok: false, code: 'invalid-occurrence-date' };
      const checked = checkUnchangedFields(found.event, input, ['skips']);
      if (!checked.ok) return checked;
      if (!isOccurrenceDate(found.event.rule, found.event.startDate, occurrenceDate)) {
        return { ok: false, code: 'not-an-occurrence' };
      }
      if (found.event.skips.includes(occurrenceDate)) return { ok: false, code: 'already-skipped' };
      const next = clone(found.event);
      next.skips = [...next.skips, occurrenceDate].sort();
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    if (action === 'prepare-draft') {
      const found = locateEvent(scope, input.id);
      if (!found.ok) return found;
      if (found.event.status === 'archived') return { ok: false, code: 'event-archived' };
      const rawDraft = input.localDraft !== undefined ? input.localDraft : input.text;
      if (rawDraft !== null && typeof rawDraft !== 'string') return { ok: false, code: 'invalid-local-draft' };
      const draft = rawDraft === null || rawDraft.trim().length === 0 ? null
        : (rawDraft.length > 20000 ? undefined : rawDraft);
      if (draft === undefined) return { ok: false, code: 'invalid-local-draft' };
      const checked = checkUnchangedFields(found.event, input, ['localDraft']);
      if (!checked.ok) return checked;
      if (sameValue(found.event.localDraft, draft)) return { ok: false, code: 'no-change' };
      const next = clone(found.event);
      next.localDraft = draft;
      const after = bump(next, nowMs, scope, action);
      return {
        ok: true, mode: 'update', action, recordId: found.event.id,
        before: found.event, after, targetRevision: after.revision, beforeRevision: found.event.revision,
        warnings: [], extras: { ...basePreview(after, nowMs) },
      };
    }

    return { ok: false, code: 'invalid-action' };
  }

  function buildImportPlan(scope, bundle, nowMs) {
    if (!isRecord(bundle)) return { ok: false, code: 'invalid-import' };
    if (bundle.format !== undefined && !IMPORT_FORMATS.has(bundle.format)) return { ok: false, code: 'unsupported-import-format' };
    if (bundle.schemaVersion !== undefined && bundle.schemaVersion !== DATE_OCCASION_SCHEMA_VERSION) {
      return { ok: false, code: 'unsupported-import-version' };
    }
    if (!Array.isArray(bundle.events)) return { ok: false, code: 'invalid-import' };
    if (bundle.workspaceId !== undefined && bundle.workspaceId !== scope.workspaceId) {
      return { ok: false, code: 'workspace-mismatch' };
    }
    if (bundle.contextAudience !== undefined && bundle.contextAudience !== OWNER) {
      return { ok: false, code: 'audience-denied' };
    }
    const creates = [];
    const unchanged = [];
    const conflicts = [];
    const seen = new Set();
    for (const raw of bundle.events) {
      if (!isRecord(raw)) return { ok: false, code: 'invalid-import-event' };
      if (typeof raw.workspaceId === 'string' && raw.workspaceId !== scope.workspaceId) {
        return { ok: false, code: 'workspace-mismatch' };
      }
      if (raw.audience !== undefined && raw.audience !== OWNER) return { ok: false, code: 'audience-denied' };
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (!id) return { ok: false, code: 'invalid-event-id' };
      if (seen.has(id)) return { ok: false, code: 'duplicate-import-id', detail: id };
      seen.add(id);
      const built = normalizeNewEvent(scope, raw, nowMs, { id, forImport: true });
      if (!built.ok) return { ...built, detail: id };
      const existing = state.events.find((event) => event.id === id);
      if (!existing) creates.push(built.event);
      else if (sameValue(existing, built.event)) unchanged.push(id);
      else conflicts.push({ id, reason: 'existing-record-differs' });
    }
    return {
      ok: true,
      creates,
      unchanged,
      conflicts,
      format: bundle.format ?? DATE_EXPORT_FORMAT,
      sourceWorkspaceId: bundle.workspaceId ?? null,
      total: bundle.events.length,
    };
  }

  function buildView(scope, options, legacyResult) {
    const nowMs = clock();
    const events = state.events
      .filter((event) => event.workspaceId === scope.workspaceId && event.audience === OWNER)
      .map((event) => {
        const out = clone(event);
        if (out.hidden && options.revealHidden !== true) {
          out.title = null;
          out.note = null;
          out.localDraft = null;
          out.redacted = true;
        }
        const reference = referenceDateFor(out, options.today, nowMs);
        const baseResult = reference
          ? listOccurrences(out.rule, out.startDate, {
            from: options.from ?? reference,
            ...(options.to ? { to: options.to } : {}),
            limit: options.limit ?? (options.to ? 100 : 6),
          })
          : { ok: false };
        out.occurrences = baseResult.ok ? baseResult.occurrences : [];
        out.occurrencePreview = out.occurrences;
        const nextResult = reference
          ? listOccurrences(out.rule, out.startDate, { from: reference, limit: 1 })
          : { ok: false };
        out.nextOccurrence = nextResult.ok ? nextResult.occurrences[0] ?? null : null;
        out.algorithmLabel = describeRule(out.rule, {
          startDate: out.startDate,
          startTimeZone: out.startTimeZone,
          startTime: out.startTime,
        });
        out.reminderEligible = out.status === 'active' && out.silent !== true
          && (out.reminder.mode === 'advance' || out.reminder.mode === 'on-day');
        return out;
      });
    const hiddenCount = events.filter((event) => event.hidden === true).length;
    const actions = state.actions
      .filter((action) => action.workspaceId === scope.workspaceId && action.contextAudience === OWNER)
      .map(actionSummary);
    const candidates = Array.isArray(state.candidates)
      ? state.candidates.filter((candidate) => candidate.workspaceId === scope.workspaceId).map((candidate) => {
        const out = clone(candidate);
        if (out.hidden === true && options.revealHidden !== true) {
          out.title = null;
          out.note = null;
          out.localDraft = null;
          out.redacted = true;
        }
        return out;
      })
      : [];
    return {
      ok: true,
      scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: OWNER },
      workspaceId: scope.workspaceId,
      contextAudience: OWNER,
      revision: state.revision,
      stateRevision: state.revision,
      generatedAtUtcMs: nowMs,
      events,
      records: events,
      hiddenCount,
      legacy: legacyResult?.legacy ?? {
        available: false, status: 'unavailable', readOnly: true, owner: 'unknown',
        subject: 'unconfirmed', confirmation: 'unconfirmed', source: 'rhythm.json.dates',
        migrated: false, dates: [], code: 'legacy-unavailable',
      },
      legacyDates: legacyResult?.entries ?? [],
      legacyError: legacyResult?.code ?? null,
      actions,
      candidates,
      capabilities: {
        ownScheduler: false,
        automaticExecution: false,
        automaticReminder: false,
        grantsExecution: false,
        readsGAuthorization: false,
        modelCalls: false,
        network: false,
        externalDelivery: false,
        timer: false,
      },
    };
  }

  function view(scopeInput, options = {}, extra = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const base = isRecord(options) ? options : {};
    const range = isRecord(extra) ? extra : {};
    const today = range.today ?? base.today;
    const from = range.from ?? base.from;
    const to = range.to ?? base.to;
    if (today !== undefined && today !== null) {
      if (typeof today === 'string') {
        if (!isValidDateString(today)) return failure('invalid-today', {}, scoped.scope);
      } else if (!(today instanceof Date) && !Number.isFinite(today)) {
        return failure('invalid-today', {}, scoped.scope);
      }
    }
    if (from !== undefined && !isValidDateString(from)) return failure('invalid-from-date', {}, scoped.scope);
    if (to !== undefined && !isValidDateString(to)) return failure('invalid-to-date', {}, scoped.scope);
    if (from && to && from > to) return failure('invalid-date-range', {}, scoped.scope);
    const limit = base.limit ?? range.limit;
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 1000)) {
      return failure('invalid-limit', {}, scoped.scope);
    }
    const viewOptions = {
      today: today ?? null,
      revealHidden: base.revealHidden === true,
      from: from ?? null,
      to: to ?? null,
      limit,
    };
    let legacyResult;
    if (typeof readLegacy === 'function') {
      try {
        legacyResult = readLegacy(scoped.scope);
      } catch {
        legacyResult = { ok: false, code: 'legacy-unavailable' };
      }
    } else {
      legacyResult = { ok: false, code: 'legacy-reader-unavailable' };
    }
    if (legacyResult && typeof legacyResult.then === 'function') {
      return legacyResult
        .then((value) => buildView(scoped.scope, viewOptions, normalizeLegacy(value)))
        .catch(() => buildView(scoped.scope, viewOptions, normalizeLegacy({ ok: false, code: 'legacy-unavailable' })));
    }
    return buildView(scoped.scope, viewOptions, normalizeLegacy(legacyResult));
  }

  function cleanupPreviews(nowMs) {
    for (const [key, entry] of previews) {
      if (nowMs >= entry.expiresAtUtcMs) previews.delete(key);
    }
  }

  function preview(scopeInput, action, input = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const nowMs = clock();
    cleanupPreviews(nowMs);
    if (!ACTIONS.has(action)) return failure('invalid-action', {}, scoped.scope);
    let plan;
    let previewData;
    if (action === 'import') {
      const bundle = isRecord(input) ? (input.bundle ?? input) : null;
      plan = buildImportPlan(scoped.scope, bundle, nowMs);
      if (!plan.ok) return failure(plan.code, plan.detail ? { detail: plan.detail } : {}, scoped.scope);
      previewData = {
        action,
        before: { eventCount: state.events.length, revision: state.revision },
        after: { eventCount: state.events.length + plan.creates.length, revision: state.revision },
        diff: importedDiff(plan),
        warnings: plan.conflicts.map((conflict) => ({
          code: 'import-conflict',
          message: `本机已有不同版本的同 ID 记录：${conflict.id}`,
          eventId: conflict.id,
        })),
        import: {
          format: plan.format,
          total: plan.total,
          creates: plan.creates.map((event) => event.id),
          unchanged: plan.unchanged,
          conflicts: plan.conflicts,
          sourceWorkspaceId: plan.sourceWorkspaceId,
        },
      };
    } else {
      plan = buildActionPlan(scoped.scope, action, isRecord(input) ? input : {}, nowMs, {});
      if (!plan.ok) {
        return failure(plan.code, plan.field ? { field: plan.field } : {}, scoped.scope);
      }
      previewData = {
        action,
        before: clone(plan.before),
        after: clone(plan.after),
        diff: diffEvent(plan.before, plan.after),
        warnings: plan.warnings ?? [],
        ...plan.extras,
      };
    }
    const previewId = nextId('dateprev', new Set(previews.keys()));
    const confirmationToken = token();
    const expiresAtUtcMs = nowMs + DATE_PREVIEW_TTL_MS;
    previews.set(previewId, {
      previewId,
      confirmationToken,
      expiresAtUtcMs,
      scope: scoped.scope,
      workspaceId: scoped.scope.workspaceId,
      action,
      input: clone(isRecord(input) ? input : {}),
      baseRevision: state.revision,
      targetRevision: plan.beforeRevision ?? null,
      createdId: action === 'create-event' ? plan.recordId : null,
      createdAtUtcMs: nowMs,
    });
    return {
      ok: true,
      previewId,
      confirmationToken,
      expiresAt: expiresAtUtcMs,
      expiresAtUtcMs,
      scope: { ...scoped.scope },
      workspaceId: scoped.scope.workspaceId,
      contextAudience: OWNER,
      revision: state.revision,
      baseRevision: state.revision,
      preview: previewData,
    };
  }

  async function apply(scopeInput, previewId, { confirmationToken, confirm = false } = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    if (confirm !== true) return failure('confirmation-required', {}, scoped.scope);
    if (typeof previewId !== 'string' || !previewId) return failure('preview-required', {}, scoped.scope);
    const pending = previews.get(previewId);
    if (!pending) return failure('preview-not-found', {}, scoped.scope);
    const nowMs = clock();
    if (nowMs >= pending.expiresAtUtcMs) {
      previews.delete(previewId);
      return failure('preview-expired', {}, scoped.scope);
    }
    if (pending.confirmationToken !== confirmationToken) return failure('preview-token-mismatch', {}, scoped.scope);
    if (pending.workspaceId !== scoped.scope.workspaceId) return failure('preview-scope-mismatch', {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    if (state.revision !== pending.baseRevision) {
      previews.delete(previewId);
      return failure('revision-conflict', { stale: true, expectedRevision: pending.baseRevision, currentRevision: state.revision }, scoped.scope);
    }
    if (pending.action === 'import') {
      const bundle = isRecord(pending.input) ? (pending.input.bundle ?? pending.input) : null;
      const plan = buildImportPlan(scoped.scope, bundle, nowMs);
      if (!plan.ok) return failure(plan.code, plan.detail ? { detail: plan.detail } : {}, scoped.scope);
      if (plan.conflicts.length > 0) {
        return failure('import-conflict', { conflicts: plan.conflicts }, scoped.scope);
      }
      if (plan.creates.length === 0) {
        previews.delete(previewId);
        return {
          ok: true, applied: false, noChange: true, action: 'import',
          result: { created: [], unchanged: plan.unchanged }, scope: { ...scoped.scope }, revision: state.revision,
        };
      }
      const next = clone(state);
      next.events.push(...clone(plan.creates));
      const actionId = nextId('dateact', new Set(state.actions.map((item) => item.actionId)));
      const actionRecord = {
        actionId,
        action: 'import',
        workspaceId: scoped.scope.workspaceId,
        contextAudience: OWNER,
        originSessionId: pending.scope.sessionId,
        appliedBySessionId: scoped.scope.sessionId,
        appliedAtUtcMs: nowMs,
        appliedAt: nowMs,
        createdAtUtcMs: nowMs,
        recordId: null,
        before: null,
        after: { events: clone(plan.creates) },
        targetRevision: null,
        status: 'applied',
      };
      next.actions.push(actionRecord);
      next.revision += 1;
      const persisted = await persist(next);
      if (persisted) return withScope(persisted, scoped.scope);
      const readback = plan.creates.every((event) => state.events.some((item) => item.id === event.id
        && item.revision === event.revision));
      previews.delete(previewId);
      if (!readback) return failure('readback-failed', { persisted: true, actionId }, scoped.scope);
      return {
        ok: true, applied: true, actionId, action: 'import',
        result: { created: plan.creates.map((event) => event.id), unchanged: plan.unchanged },
        readBack: true, scope: { ...scoped.scope }, revision: state.revision,
      };
    }
    const plan = buildActionPlan(scoped.scope, pending.action, pending.input, nowMs, {
      plannedId: pending.createdId,
    });
    if (!plan.ok) return failure(plan.code, plan.field ? { field: plan.field } : {}, scoped.scope);
    if (pending.targetRevision !== null) {
      const current = locateEvent(scoped.scope, plan.recordId);
      if (!current.ok) return failure(current.code, {}, scoped.scope);
      if (current.event.revision !== pending.targetRevision) {
        previews.delete(previewId);
        return failure('revision-conflict', {
          stale: true, expectedRevision: pending.targetRevision, currentRevision: current.event.revision,
        }, scoped.scope);
      }
    }
    if (plan.mode === 'create' && eventIdTaken(plan.recordId)) {
      previews.delete(previewId);
      return failure('id-exists', {}, scoped.scope);
    }
    const next = clone(state);
    if (plan.mode === 'create') {
      next.events.push(clone(plan.after));
    } else {
      const index = next.events.findIndex((event) => event.id === plan.recordId);
      if (index < 0) return failure('event-not-found', {}, scoped.scope);
      next.events[index] = clone(plan.after);
    }
    const actionId = nextId('dateact', new Set(state.actions.map((item) => item.actionId)));
    const actionRecord = {
      actionId,
      action: plan.action,
      workspaceId: scoped.scope.workspaceId,
      contextAudience: OWNER,
      originSessionId: pending.scope.sessionId,
      appliedBySessionId: scoped.scope.sessionId,
      appliedAtUtcMs: nowMs,
      appliedAt: nowMs,
      createdAtUtcMs: nowMs,
      recordId: plan.recordId,
      before: clone(plan.before),
      after: clone(plan.after),
      targetRevision: plan.after.revision,
      status: 'applied',
    };
    next.actions.push(actionRecord);
    next.revision += 1;
    const persisted = await persist(next);
    if (persisted) return withScope(persisted, scoped.scope);
    const current = state.events.find((event) => event.id === plan.recordId);
    if (!current || current.revision !== plan.after.revision) {
      previews.delete(previewId);
      return failure('readback-failed', { persisted: true, actionId }, scoped.scope);
    }
    previews.delete(previewId);
    return {
      ok: true,
      applied: true,
      actionId,
      action: plan.action,
      result: clone(current),
      readBack: true,
      scope: { ...scoped.scope },
      revision: state.revision,
    };
  }

  function cancelPreview(scopeInput, previewId) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (typeof previewId !== 'string' || !previews.has(previewId)) return failure('preview-not-found', {}, scoped.scope);
    const pending = previews.get(previewId);
    if (pending.workspaceId !== scoped.scope.workspaceId) return failure('preview-scope-mismatch', {}, scoped.scope);
    previews.delete(previewId);
    return { ok: true, cancelled: true, previewId, scope: { ...scoped.scope }, revision: state.revision };
  }

  function findAction(scope, actionId) {
    if (typeof actionId !== 'string' || !actionId) return { ok: false, code: 'action-id-required' };
    const index = state.actions.findIndex((action) => action.actionId === actionId);
    if (index < 0) return { ok: false, code: 'action-not-found' };
    const action = state.actions[index];
    if (action.workspaceId !== scope.workspaceId || action.contextAudience !== OWNER) {
      return { ok: false, code: 'scope-denied' };
    }
    return { ok: true, index, action };
  }

  function verify(scopeInput, actionId) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const found = findAction(scoped.scope, actionId);
    if (!found.ok) return failure(found.code, {}, scoped.scope);
    const action = found.action;
    if (action.status !== 'applied') return failure('action-undone', {}, scoped.scope);
    if (action.action === 'import') {
      const created = Array.isArray(action.after?.events) ? action.after.events : [];
      for (const snapshot of created) {
        const current = state.events.find((event) => event.id === snapshot.id);
        if (!current) return failure('verify-unavailable', { eventId: snapshot.id }, scoped.scope);
        if (current.revision !== snapshot.revision) {
          return failure('verify-conflict', {
            eventId: snapshot.id, expectedRevision: snapshot.revision, currentRevision: current.revision,
          }, scoped.scope);
        }
      }
      return {
        ok: true, verified: true, actionId, action: action.action, result: { created: created.map((event) => event.id) },
        scope: { ...scoped.scope }, revision: state.revision,
      };
    }
    const current = state.events.find((event) => event.id === action.recordId);
    if (!current) return failure('verify-unavailable', { eventId: action.recordId }, scoped.scope);
    if (current.revision !== action.targetRevision) {
      return failure('verify-conflict', {
        eventId: action.recordId, expectedRevision: action.targetRevision, currentRevision: current.revision,
      }, scoped.scope);
    }
    return { ok: true, verified: true, actionId, action: action.action, scope: { ...scoped.scope }, revision: state.revision };
  }

  async function undo(scopeInput, actionId, { confirm = false } = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    if (confirm !== true) return failure('confirmation-required', {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const found = findAction(scoped.scope, actionId);
    if (!found.ok) return failure(found.code, {}, scoped.scope);
    const action = found.action;
    if (action.status !== 'applied') return failure('already-undone', {}, scoped.scope);
    const nowMs = clock();
    const next = clone(state);
    if (action.action === 'import') {
      const created = Array.isArray(action.after?.events) ? action.after.events : [];
      for (const snapshot of created) {
        const current = next.events.find((event) => event.id === snapshot.id);
        if (!current) return failure('undo-conflict', { eventId: snapshot.id, reason: 'missing' }, scoped.scope);
        if (current.revision !== snapshot.revision) {
          return failure('undo-conflict', {
            eventId: snapshot.id, reason: 'later-edit', expectedRevision: snapshot.revision, currentRevision: current.revision,
          }, scoped.scope);
        }
      }
      const remove = new Set(created.map((event) => event.id));
      next.events = next.events.filter((event) => !remove.has(event.id));
    } else {
      const currentIndex = next.events.findIndex((event) => event.id === action.recordId);
      if (currentIndex < 0) return failure('undo-conflict', { eventId: action.recordId, reason: 'missing' }, scoped.scope);
      const current = next.events[currentIndex];
      if (current.revision !== action.targetRevision) {
        return failure('undo-conflict', {
          eventId: action.recordId, reason: 'later-edit',
          expectedRevision: action.targetRevision, currentRevision: current.revision,
        }, scoped.scope);
      }
      if (action.action === 'create-event') {
        next.events.splice(currentIndex, 1);
        if (action.candidateId) {
          const candidate = next.candidates.find((item) => item.id === action.candidateId);
          if (candidate) {
            candidate.status = 'pending';
            candidate.eventId = null;
            delete candidate.acceptedBy;
            delete candidate.acceptedAtUtcMs;
            candidate.updatedAt = nowMs;
            candidate.updatedAtUtcMs = nowMs;
            candidate.revision += 1;
          }
        }
      } else {
        if (!isRecord(action.before)) return failure('undo-data-unavailable', { actionId }, scoped.scope);
        const restored = clone(action.before);
        restored.updatedAt = nowMs;
        restored.updatedAtUtcMs = nowMs;
        restored.revision = current.revision + 1;
        next.events[currentIndex] = restored;
      }
    }
    const targetIndex = next.actions.findIndex((item) => item.actionId === actionId);
    if (targetIndex < 0) return failure('action-not-found', {}, scoped.scope);
    next.actions[targetIndex] = {
      ...next.actions[targetIndex],
      status: 'undone',
      undoneAtUtcMs: nowMs,
      undoRevision: state.revision + 1,
    };
    next.revision += 1;
    const persisted = await persist(next);
    if (persisted) return withScope(persisted, scoped.scope);
    return {
      ok: true, undone: true, actionId, action: action.action, scope: { ...scoped.scope }, revision: state.revision,
    };
  }

  function exportScope(scopeInput) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const nowMs = clock();
    const events = state.events
      .filter((event) => event.workspaceId === scoped.scope.workspaceId && event.audience === OWNER)
      .map(clone);
    const bundle = {
      format: DATE_EXPORT_FORMAT,
      schemaVersion: DATE_OCCASION_SCHEMA_VERSION,
      exportedAtUtcMs: nowMs,
      workspaceId: scoped.scope.workspaceId,
      contextAudience: OWNER,
      count: events.length,
      events,
    };
    return {
      ok: true, scope: { ...scoped.scope }, revision: state.revision,
      bundle,
    };
  }

  function previewImport(scopeInput, bundle) {
    return preview(scopeInput, 'import', { bundle });
  }

  async function applyImport(scopeInput, previewId, options = {}) {
    return await apply(scopeInput, previewId, options);
  }

  function reminderEvents(scopeInput, { nowUtcMs } = {}) {
    const scoped = scopeFor(scopeInput);
    if (!scoped.ok) return failure(scoped.code);
    if (loadError) return failure(loadError, {}, scoped.scope);
    const guard = stateGuard();
    if (guard) return withScope(guard, scoped.scope);
    const nowMs = Number.isFinite(nowUtcMs) ? nowUtcMs : clock();
    const events = [];
    for (const event of state.events) {
      if (event.workspaceId !== scoped.scope.workspaceId || event.audience !== OWNER) continue;
      events.push(...reminderNodesForRecord(event, { nowUtcMs: nowMs }));
    }
    events.sort((left, right) => left.dueAtUtcMs - right.dueAtUtcMs || left.eventId.localeCompare(right.eventId));
    return {
      ok: true,
      scope: { ...scoped.scope },
      revision: state.revision,
      nowUtcMs: nowMs,
      available: true,
      blocked: false,
      reason: null,
      events,
      nodes: events,
      count: events.length,
    };
  }

  function dispose() {
    previews.clear();
  }

  return {
    view,
    preview,
    apply,
    cancelPreview,
    undo,
    verify,
    exportScope,
    previewImport,
    applyImport,
    proposeEvent,
    listCandidates,
    acceptCandidate,
    rejectCandidate,
    reminderEvents,
    dispose,
    statePath: absolutePath,
  };
}

export default createDateOccasionService;
