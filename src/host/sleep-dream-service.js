/**
 * Module B — sleep and dream Host service (4.13.0).
 *
 * A separate, local-only record store. It never reads or writes rhythm.json,
 * H/J/I/C, models, timers, schedules or G delivery. The optional adapters are
 * read-only: readRoutine, readLifeDreams and readLegacy.
 *
 * Scope is workspaceId + contextAudience "owner". The sessionId authenticates
 * the caller at the Host boundary and is retained as provenance only; records
 * are reachable from another session in the same workspace.
 *
 * R1 owner isolation (opt-in `ownerIsolation` / `requireOwner`): the store is
 * keyed by (workspaceId, ownerId). A fish scope must name its stable ownerId;
 * scopes without one are refused unless they are explicit owner review
 * (`ownerReview: true`), which addresses the ownerless legacy workspace
 * read-only. Legacy workspaces are never attributed to a fish and never
 * satisfy or block a fish's unresolved sleep or dream suppression.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  SLEEP_DREAM_ACTIONS, SLEEP_DREAM_CONTEXT_AUDIENCE, SLEEP_DREAM_EXPORT_FORMAT,
  SLEEP_DREAM_EXPORT_VERSION, SLEEP_DREAM_LIMITS, SLEEP_DREAM_NIGHT_BOUNDARY_HOUR,
  SLEEP_DREAM_OWNED_EXPORT_VERSION, SLEEP_DREAM_OWNED_SCHEMA_VERSION,
  SLEEP_DREAM_PREVIEW_TTL_MS, SLEEP_DREAM_SUBJECT,
  cloneJson, createSleepDreamWorkspace, defaultSleepSettings, emptySleepDreamState,
  isDateString, isRecord, nightDateFor, normalizeOptionalMeasure,
  normalizeSleepDreamBundle,
  stableStringify, validateSleepDreamState,
} from '../core/sleep-dream.js';
import { isValidTimeZone, localDateOf, resolveAt } from '../core/rhythm-window.js';

const ACTION_SET = new Set(SLEEP_DREAM_ACTIONS);
const CLOCK_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const PREVIEW_TTL_MS = SLEEP_DREAM_PREVIEW_TTL_MS;

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function isFiniteInteger(value) {
  return Number.isInteger(value) && Number.isFinite(value) && Math.abs(value) <= 8_640_000_000_000_000;
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function hashValue(value) {
  return createHash('sha256').update(stableStringify(value), 'utf8').digest('hex');
}

function systemTimeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone : 'UTC';
  } catch {
    return 'UTC';
  }
}

function ownerWorkspaceId(workspace) {
  return typeof workspace?.ownerId === 'string' && workspace.ownerId.trim()
    ? workspace.ownerId.trim() : null;
}

function normalizeScope(input, enforceOwner = false) {
  if (!isRecord(input)) return failure('scope-required');
  const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
  const contextAudience = typeof input.contextAudience === 'string' ? input.contextAudience.trim() : '';
  if (!workspaceId || !sessionId || !contextAudience) return failure('scope-required');
  if (contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE) return failure('owner-audience-required');
  if (enforceOwner) {
    const rawOwner = input.ownerId;
    let ownerId = null;
    if (rawOwner !== undefined && rawOwner !== null) {
      if (typeof rawOwner !== 'string') return failure('invalid-owner');
      const text = rawOwner.trim();
      if (text.length > SLEEP_DREAM_LIMITS.sourceText) return failure('invalid-owner');
      ownerId = text || null;
    }
    const ownerReview = input.ownerReview === true;
    if (!ownerId && !ownerReview) return failure('owner-required');
    const revision = input.ownerBindingRevision;
    if (revision !== undefined && revision !== null && !Number.isInteger(revision)) {
      return failure('invalid-owner-binding-revision');
    }
    return {
      ok: true,
      scope: {
        workspaceId, sessionId, contextAudience, ownerId, ownerReview,
        ...(Number.isInteger(revision) ? { ownerBindingRevision: revision } : {}),
      },
    };
  }
  return { ok: true, scope: { workspaceId, sessionId, contextAudience } };
}

function withoutOk(value) {
  if (!isRecord(value)) return {};
  const { ok: _ok, ...rest } = value;
  return rest;
}

function requiredText(value, max, code) {
  if (typeof value !== 'string') return failure(code);
  const text = value.trim();
  if (!text || text.length > max) return failure(code);
  return { ok: true, value: text };
}

function optionalTextValue(value, max, code) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return failure(code);
  const text = value.trim();
  if (!text) return { ok: true, value: null };
  if (text.length > max) return failure(code);
  return { ok: true, value: text };
}

function timeZoneInput(value, code = 'invalid-time-zone') {
  if (typeof value !== 'string' || !value.trim() || !isValidTimeZone(value.trim())) return failure(code);
  return { ok: true, value: value.trim() };
}

export function createSleepDreamService({
  statePath,
  now = () => Date.now(),
  makeId = () => randomUUID(),
  readRoutine = null,
  readLifeDreams = null,
  readLegacy = null,
  ownerIsolation = false,
  requireOwner = false,
} = {}) {
  if (typeof statePath !== 'string' || !statePath.trim()) {
    throw new Error('createSleepDreamService requires statePath');
  }
  const absolute = path.resolve(statePath);
  const previews = new Map();
  let state = emptySleepDreamState();
  let loadError = null;
  const configuredOwnerIsolation = ownerIsolation === true || requireOwner === true;

  // Missing file is an empty store. Read failures and malformed state are
  // durable errors until the operator repairs or explicitly restores the file;
  // this service never overwrites or resets them.
  try {
    if (fs.existsSync(absolute)) {
      let text;
      try { text = fs.readFileSync(absolute, 'utf8'); }
      catch { loadError = 'sleep-dream-state-unreadable'; }
      if (!loadError) {
        let parsed;
        try { parsed = JSON.parse(text); }
        catch { loadError = 'sleep-dream-state-invalid'; }
        if (!loadError) {
          let validation;
          try { validation = validateSleepDreamState(parsed); }
          catch { validation = { ok: false, code: 'sleep-dream-state-invalid' }; }
          if (!validation.ok) loadError = 'sleep-dream-state-invalid';
          else {
            state = parsed;
            const persistedOwnerAware = state.schemaVersion === SLEEP_DREAM_OWNED_SCHEMA_VERSION
              || state.workspaces.some((workspace) => ownerWorkspaceId(workspace) !== null);
            // A persisted open session has no evidence of its end after a new
            // instance starts. Keep the start, mark it pending, never invent
            // an end or a dream. Ownerless legacy workspaces stay untouched.
            for (const workspace of state.workspaces) {
              if ((configuredOwnerIsolation || persistedOwnerAware) && ownerWorkspaceId(workspace) === null) continue;
              for (const session of workspace.sessions) {
                if (session.status === 'open') session.status = 'needs-confirmation';
              }
            }
          }
        }
      }
    }
  } catch {
    loadError = 'sleep-dream-state-unreadable';
  }
  // A state file that already carries per-fish workspace keys is never read
  // back as workspace-shared data, even when a caller forgot to opt in.
  const enforceOwner = configuredOwnerIsolation
    || state.schemaVersion === SLEEP_DREAM_OWNED_SCHEMA_VERSION
    || state.workspaces.some((workspace) => ownerWorkspaceId(workspace) !== null);

  let tail = Promise.resolve();
  function enqueue(task) {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  }

  function currentMs() {
    let value;
    try { value = now(); } catch { return NaN; }
    const milliseconds = typeof value === 'number' ? value
      : value instanceof Date ? value.getTime() : NaN;
    return Number.isFinite(milliseconds) ? Math.trunc(milliseconds) : NaN;
  }

  function workspaceFor(targetState, scope) {
    const workspaceId = typeof scope === 'string' ? scope : scope?.workspaceId;
    if (!enforceOwner) {
      return targetState.workspaces.find((item) => item.workspaceId === workspaceId) ?? null;
    }
    const ownerId = typeof scope === 'string' ? null : (scope?.ownerId ?? null);
    return targetState.workspaces.find((item) => item.workspaceId === workspaceId
      && ownerWorkspaceId(item) === ownerId) ?? null;
  }

  function ensureWorkspace(targetState, scope, nowMs) {
    let workspace = workspaceFor(targetState, scope);
    if (!workspace) {
      workspace = createSleepDreamWorkspace(scope.workspaceId, nowMs, enforceOwner ? (scope.ownerId ?? null) : null);
      targetState.workspaces.push(workspace);
    }
    return workspace;
  }

  function scopeContext(scope) {
    return {
      scope: cloneJson(scope),
      workspaceId: scope.workspaceId,
      ...(enforceOwner ? { ownerId: scope.ownerId ?? null, ownerReview: scope.ownerReview === true } : {}),
      contextAudience: scope.contextAudience,
      originSessionId: scope.sessionId,
      revision: state.revision,
      workspaceRevision: workspaceFor(state, scope)?.revision ?? 0,
    };
  }

  function failScoped(scope, code, extra = {}) {
    return { ok: false, code, ...(scope ? scopeContext(scope) : {}), ...extra };
  }

  function okScoped(scope, extra = {}) {
    return { ok: true, ...(scope ? scopeContext(scope) : {}), ...extra };
  }

  // Ownerless legacy workspaces are review-only. Every write endpoint needs a
  // real fish owner when isolation is enforced.
  function ownerlessReviewFailure(scope) {
    return enforceOwner && !scope.ownerId ? failScoped(scope, 'legacy-ownerless-read-only') : null;
  }

  function findUnresolved(workspace) {
    if (!workspace) return null;
    return workspace.sessions.find((session) => session.status === 'open' || session.status === 'needs-confirmation') ?? null;
  }

  function sessionById(workspace, id) {
    if (!workspace) return null;
    return workspace.sessions.find((session) => session.id === id) ?? null;
  }

  function dreamById(workspace, id) {
    if (!workspace) return null;
    return workspace.dreams.find((dream) => dream.id === id) ?? null;
  }

  function directiveById(workspace, id) {
    if (!workspace) return null;
    return workspace.directives.find((directive) => directive.id === id) ?? null;
  }

  function allocate(taken, prefix = 'b') {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      let candidate;
      try {
        candidate = typeof makeId === 'function' ? makeId(prefix) : null;
      } catch {
        candidate = null;
      }
      candidate = typeof candidate === 'string' ? candidate.trim() : '';
      if (candidate && !taken(candidate)) return candidate;
    }
    return `${prefix}_${randomUUID()}`;
  }

  function allocateActionId() {
    return allocate((id) => state.workspaces.some((workspace) => workspace.actions.some((action) => action.actionId === id))
      || [...previews.values()].some((preview) => preview.actionId === id), 'bact');
  }

  function allocatePreviewId() {
    return allocate((id) => previews.has(id), 'bprev');
  }

  function allocateSessionId(workspace) {
    return allocate((id) => Boolean(sessionById(workspace, id)), 'bsleep');
  }

  function allocateDreamId(workspace) {
    return allocate((id) => Boolean(dreamById(workspace, id)), 'bdream');
  }

  function allocateDirectiveId(workspace) {
    return allocate((id) => Boolean(directiveById(workspace, id)), 'bdirective');
  }

  function prunePreviews(nowMs) {
    if (!Number.isFinite(nowMs)) return;
    for (const [previewId, preview] of previews) {
      if (preview.expiresAtUtcMs <= nowMs) previews.delete(previewId);
    }
  }

  // -----------------------------------------------------------------------
  // Read-only adapters. Each returns a normalized projection; none is needed
  // for a manual B operation to succeed.
  // -----------------------------------------------------------------------

  function blankLegacy(status = 'unavailable', code = null) {
    return {
      available: false, status, readOnly: true, subject: 'unconfirmed',
      source: 'rhythm.json', migrated: false, dream: null, sleep_quality: null,
      note: 'legacy-rhythm-fields-are-read-only-and-subject-unconfirmed',
      ...(code ? { code } : {}),
    };
  }

  function extractLegacy(raw) {
    if (!isRecord(raw)) return blankLegacy();
    if (raw.ok === false) return blankLegacy('unavailable', typeof raw.code === 'string' ? raw.code : null);
    if (raw.available === false) {
      return blankLegacy(
        typeof raw.status === 'string' && raw.status ? raw.status : 'unavailable',
        typeof raw.code === 'string' ? raw.code : null,
      );
    }
    const candidates = [raw, raw.data, raw.state?.data, raw.legacy, raw.legacyFields, raw.rhythm];
    for (const candidate of candidates) {
      if (!isRecord(candidate)) continue;
      const hasDream = hasOwn(candidate, 'dream');
      const hasQuality = hasOwn(candidate, 'sleep_quality');
      if (!hasDream && !hasQuality) continue;
      return {
        available: true, status: 'ok', readOnly: true, subject: 'unconfirmed',
        source: 'rhythm.json', migrated: false,
        dream: typeof candidate.dream === 'string' ? candidate.dream : null,
        sleep_quality: typeof candidate.sleep_quality === 'string' ? candidate.sleep_quality : null,
        note: 'legacy-rhythm-fields-are-read-only-and-subject-unconfirmed',
      };
    }
    return blankLegacy();
  }

  function unavailableRoutine(status = 'unavailable', code = null) {
    return {
      available: false, status, source: 'a-routine', plannedOnly: true, recorded: false,
      note: 'planned-rest-is-not-sleep-evidence',
      ...(code ? { code } : {}),
    };
  }

  async function loadRoutineInfo(scope, atMs) {
    if (typeof readRoutine !== 'function') {
      return { reference: unavailableRoutine(), fingerprint: null, timeZone: null, legacyFallback: blankLegacy() };
    }
    let raw;
    try { raw = await readRoutine(cloneJson(scope)); }
    catch {
      return {
        reference: unavailableRoutine('unavailable', 'routine-source-unavailable'),
        fingerprint: null, timeZone: null, legacyFallback: blankLegacy('unavailable', 'routine-source-unavailable'),
      };
    }
    const legacyFallback = extractLegacy(raw);
    if (!isRecord(raw) || raw.ok === false) {
      const status = typeof raw?.status === 'string' ? raw.status : 'unavailable';
      return {
        reference: unavailableRoutine(status, typeof raw?.code === 'string' ? raw.code : null),
        fingerprint: null, timeZone: null, legacyFallback,
      };
    }
    const direct = isRecord(raw.config) ? raw.config
      : (typeof raw.sleepAt === 'string' && typeof raw.wakeAt === 'string' ? raw : null);
    const rawStatus = typeof raw.status === 'string' ? raw.status : (direct ? 'valid' : 'unavailable');
    if (!direct) {
      const reference = unavailableRoutine(
        rawStatus === 'missing' || rawStatus === 'invalid' || rawStatus === 'unreadable' ? rawStatus : 'unavailable',
        typeof raw.code === 'string' ? raw.code : null,
      );
      return { reference, fingerprint: null, timeZone: null, legacyFallback };
    }
    if (!isValidTimeZone(direct.timeZone) || !CLOCK_RE.test(direct.sleepAt) || !CLOCK_RE.test(direct.wakeAt)
      || (direct.overrides !== undefined && !Array.isArray(direct.overrides))) {
      return {
        reference: unavailableRoutine('invalid', 'invalid-routine-config'),
        fingerprint: null, timeZone: isValidTimeZone(direct.timeZone) ? direct.timeZone : null, legacyFallback,
      };
    }
    const revision = direct.revision ?? raw.revision ?? null;
    const fingerprint = hashValue({
      sleepAt: direct.sleepAt, wakeAt: direct.wakeAt, timeZone: direct.timeZone, revision,
    });
    const overrides = Array.isArray(direct.overrides) ? direct.overrides : [];
    let resolved = null;
    try { resolved = resolveAt({ timeZone: direct.timeZone, sleepAt: direct.sleepAt, wakeAt: direct.wakeAt }, overrides, atMs); }
    catch { resolved = null; }
    if (!resolved?.ok) {
      return {
        reference: {
          ...unavailableRoutine('invalid', resolved?.code ?? 'invalid-routine-config'),
          sleepAt: direct.sleepAt, wakeAt: direct.wakeAt, timeZone: direct.timeZone, revision,
        },
        fingerprint, timeZone: direct.timeZone, legacyFallback,
      };
    }
    return {
      reference: {
        available: true, status: 'valid', source: 'a-routine', plannedOnly: true, recorded: false,
        sleepAt: direct.sleepAt, wakeAt: direct.wakeAt, timeZone: direct.timeZone,
        crossDay: resolved.crossDay, phase: resolved.phase,
        plannedWindowActive: resolved.phase === 'sleep-window',
        localDateTime: resolved.localDateTime, localDate: resolved.localDate,
        nextBoundary: resolved.nextBoundary ?? null, revision,
        note: 'planned-rest-is-not-sleep-evidence',
      },
      fingerprint, timeZone: direct.timeZone, legacyFallback,
    };
  }

  async function loadLegacy(scope, fallback) {
    if (typeof readLegacy !== 'function') return fallback ?? blankLegacy();
    try {
      return extractLegacy(await readLegacy(cloneJson(scope)));
    } catch {
      return blankLegacy('unavailable', 'legacy-source-unavailable');
    }
  }

  function normalizeLifeDreamEntry(item, index) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) return null;
    if (typeof item.text !== 'string' || !item.text.trim()) return null;
    const at = isFiniteInteger(item.atUtcMs) ? item.atUtcMs : null;
    const created = isFiniteInteger(item.createdAtUtcMs) ? item.createdAtUtcMs : null;
    const sourceTime = isFiniteInteger(item.sourceTimeUtcMs) ? item.sourceTimeUtcMs : (at ?? created ?? null);
    return {
      id: item.id.trim(),
      index,
      text: item.text,
      atUtcMs: at,
      createdAtUtcMs: created,
      sourceTimeUtcMs: sourceTime,
      simulated: item.simulated === false ? false : true,
      dream: true,
      isDream: true,
      fact: false,
      contentIsReality: false,
      sourceKind: typeof item.sourceKind === 'string' ? item.sourceKind : null,
      basedOnNoteId: typeof item.basedOnNoteId === 'string' ? item.basedOnNoteId : null,
      basedOnTopic: typeof item.basedOnTopic === 'string' ? item.basedOnTopic : null,
      imagination: item.imagination === false ? false : true,
      readOnly: true,
    };
  }

  async function loadLifeDreams(scope) {
    if (typeof readLifeDreams !== 'function') {
      return {
        dreams: [], status: { available: false, status: 'unavailable', code: 'life-dreams-adapter-unavailable' },
      };
    }
    let raw;
    try { raw = await readLifeDreams(cloneJson(scope)); }
    catch {
      return {
        dreams: [], status: { available: false, status: 'unavailable', code: 'life-dreams-unavailable' },
      };
    }
    if (Array.isArray(raw)) raw = { ok: true, dreams: raw };
    if (!isRecord(raw) || raw.ok === false) {
      return {
        dreams: [],
        status: {
          available: false, status: 'unavailable',
          code: typeof raw?.code === 'string' ? raw.code : 'life-dreams-unavailable',
        },
      };
    }
    if (raw.available === false) {
      return {
        dreams: [],
        status: {
          available: false, status: 'unavailable',
          code: typeof raw.reason === 'string' ? raw.reason
            : (typeof raw.code === 'string' ? raw.code : 'life-dreams-unavailable'),
        },
      };
    }
    const list = Array.isArray(raw.dreams) ? raw.dreams : [];
    const seen = new Set();
    const dreams = [];
    let skipped = 0;
    const ownerScoped = enforceOwner;
    list.forEach((item, index) => {
      // Under owner isolation a life dream must name the same fish. Legacy
      // unowned entries are not shown to a fish.
      if (ownerScoped && !(isRecord(item) && typeof scope.ownerId === 'string'
        && scope.ownerId.length > 0 && item.ownerId === scope.ownerId)) {
        skipped += 1;
        return;
      }
      const normalized = normalizeLifeDreamEntry(item, index);
      if (!normalized || seen.has(normalized.id)) { skipped += 1; return; }
      seen.add(normalized.id);
      const { index: _index, ...entry } = normalized;
      dreams.push(entry);
    });
    return {
      dreams,
      status: { available: true, status: 'ok', count: dreams.length, skipped, revision: raw.revision ?? null },
    };
  }

  function publicSession(record) {
    if (!record) return null;
    return {
      ...cloneJson(record),
      startedLocalDate: localDateOf(record.startedAtUtcMs, record.startTimeZone),
      endedLocalDate: record.endedAtUtcMs !== null && record.endTimeZone
        ? localDateOf(record.endedAtUtcMs, record.endTimeZone) : null,
      durationMs: record.endedAtUtcMs !== null ? record.endedAtUtcMs - record.startedAtUtcMs : null,
      needsConfirmation: record.status === 'needs-confirmation',
    };
  }

  function publicDream(record) {
    return record ? cloneJson(record) : null;
  }

  function publicDirective(record) {
    return record ? cloneJson(record) : null;
  }

  function nightlyResolution(scope, workspace, atMs, timeZoneValue, routineTimeZone) {
    const unresolved = findUnresolved(workspace);
    if (unresolved) {
      return {
        ok: true, nightDate: unresolved.nightDate, timeZone: unresolved.startTimeZone,
        resolutionSource: 'open-session', timeZoneSource: 'open-session', sessionId: unresolved.id,
        routineTimeZoneFingerprint: null, routineTimeZone,
      };
    }
    let timeZone;
    let timeZoneSource;
    if (timeZoneValue !== undefined) {
      const checked = timeZoneInput(timeZoneValue);
      if (!checked.ok) return checked;
      timeZone = checked.value;
      timeZoneSource = 'input';
    } else if (routineTimeZone) {
      timeZone = routineTimeZone;
      timeZoneSource = 'a-routine';
    } else {
      timeZone = systemTimeZone();
      timeZoneSource = 'system';
    }
    const nightDate = nightDateFor(atMs, timeZone);
    if (!nightDate) return failure('invalid-night-date');
    return {
      ok: true, nightDate, timeZone, resolutionSource: 'local-clock',
      timeZoneSource, sessionId: null, routineTimeZoneFingerprint: null,
    };
  }

  async function resolveTonightForPreview(scope, workspace, atMs, input) {
    const supplied = hasOwn(input, 'timeZone') && input.timeZone !== undefined ? input.timeZone : undefined;
    if (findUnresolved(workspace) || supplied !== undefined) {
      return nightlyResolution(scope, workspace, atMs, supplied, null);
    }
    const routine = await loadRoutineInfo(scope, atMs);
    if (routine.timeZone) {
      const resolved = nightlyResolution(scope, workspace, atMs, undefined, routine.timeZone);
      if (resolved.ok) {
        resolved.routineTimeZoneFingerprint = routine.fingerprint;
        resolved.routineTimeZoneUsed = true;
      }
      return resolved;
    }
    return nightlyResolution(scope, workspace, atMs, undefined, null);
  }

  // -----------------------------------------------------------------------
  // Record builders and view projections.
  // -----------------------------------------------------------------------

  function manualSource() {
    return {
      kind: 'manual', module: null, id: null, capturedAtUtcMs: null,
      originalSourceKind: null, atUtcMs: null, createdAtUtcMs: null,
      basedOnNoteId: null, basedOnTopic: null,
    };
  }

  function lifeSource(life, nowMs) {
    return {
      kind: 'life-simulated-dream', module: 'life', id: life.id, capturedAtUtcMs: nowMs,
      originalSourceKind: life.sourceKind ?? null,
      atUtcMs: life.atUtcMs ?? null, createdAtUtcMs: life.createdAtUtcMs ?? null,
      basedOnNoteId: life.basedOnNoteId ?? null, basedOnTopic: life.basedOnTopic ?? null,
    };
  }

  function makeDreamRecord({
    id, scope, nowMs, actionId, action, text, sourceTimeUtcMs,
    simulated, imagination, source,
  }) {
    const revision = {
      revision: 1, atUtcMs: nowMs, action, actionId, text, sourceTimeUtcMs: sourceTimeUtcMs ?? null,
      status: 'active', reason: null, actor: 'user',
    };
    return {
      id, workspaceId: scope.workspaceId, subject: SLEEP_DREAM_SUBJECT,
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE, originSessionId: scope.sessionId,
      kind: 'dream', isDream: true, fact: false, contentIsReality: false,
      simulated, imagination, text, status: 'active', source,
      sourceTimeUtcMs: sourceTimeUtcMs ?? null, recordedAtUtcMs: nowMs,
      createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs, archivedAtUtcMs: null,
      revision: 1, revisions: [revision], shareDraft: null,
    };
  }

  function reviseDream(record, {
    nowMs, actionId, action, text, sourceTimeUtcMs, status, archivedAtUtcMs, reason, shareDraft,
  }) {
    const next = cloneJson(record);
    if (text !== undefined) next.text = text;
    if (sourceTimeUtcMs !== undefined) next.sourceTimeUtcMs = sourceTimeUtcMs;
    if (status !== undefined) next.status = status;
    if (archivedAtUtcMs !== undefined) next.archivedAtUtcMs = archivedAtUtcMs;
    if (shareDraft !== undefined) next.shareDraft = shareDraft;
    next.updatedAtUtcMs = nowMs;
    next.revision = record.revision + 1;
    next.revisions = [
      ...cloneJson(record.revisions),
      {
        revision: next.revision, atUtcMs: nowMs, action, actionId, text: next.text,
        sourceTimeUtcMs: next.sourceTimeUtcMs ?? null, status: next.status,
        reason: reason ?? null, actor: 'user',
      },
    ];
    return next;
  }

  function changeEntry(field, before, after) {
    return { field, before: cloneJson(before ?? null), after: cloneJson(after ?? null) };
  }

  function overlappingSession(workspace, ignoreId, startMs, endMs) {
    if (!workspace) return null;
    for (const other of workspace.sessions) {
      if (other.id === ignoreId) continue;
      if (other.status === 'closed') {
        if (startMs < other.endedAtUtcMs && other.startedAtUtcMs < endMs) return other;
      } else if (endMs > other.startedAtUtcMs) {
        return other;
      }
    }
    return null;
  }

  function readMeasure(input, key, maxText, code) {
    if (!hasOwn(input, key) || input[key] === undefined) return { ok: true, present: false, value: undefined };
    const normalized = normalizeOptionalMeasure(input[key], maxText, code);
    return normalized.ok
      ? { ok: true, present: true, value: normalized.value }
      : normalized;
  }

  function readBooleanOption(input, key, fallback, code) {
    if (!hasOwn(input, key) || input[key] === undefined) return { ok: true, value: fallback };
    if (typeof input[key] !== 'boolean') return failure(code);
    return { ok: true, value: input[key] };
  }

  function readTimeOption(input, key, code, { nullable = false } = {}) {
    if (!hasOwn(input, key) || input[key] === undefined) return { ok: true, present: false, value: undefined };
    const value = input[key];
    if (value === null && nullable) return { ok: true, present: true, value: null };
    if (!isFiniteInteger(value)) return failure(code);
    return { ok: true, present: true, value };
  }

  function readReason(input) {
    if (!hasOwn(input, 'reason') || input.reason === undefined) return { ok: true, value: null };
    return optionalTextValue(input.reason, SLEEP_DREAM_LIMITS.reason, 'invalid-reason');
  }

  function workspaceSummary(value) {
    const sessions = value?.sessions ?? [];
    const dreams = value?.dreams ?? [];
    const directives = value?.directives ?? [];
    const settings = value?.settings ?? defaultSleepSettings();
    return {
      sleepTrackingEnabled: settings.sleepTrackingEnabled,
      settings: { sleepTrackingEnabled: settings.sleepTrackingEnabled },
      sessionsCount: sessions.length,
      dreamsCount: dreams.length,
      directivesCount: directives.length,
      sessionIds: sessions.map((item) => item.id),
      dreamIds: dreams.map((item) => item.id),
      directiveIds: directives.map((item) => item.id),
    };
  }

  function diffValues(before, after, pathPrefix = '') {
    if (stableStringify(before) === stableStringify(after)) return [];
    const bothRecords = isRecord(before) && isRecord(after);
    const bothArrays = Array.isArray(before) && Array.isArray(after);
    if (bothRecords) {
      const changes = [];
      const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
      for (const key of keys) {
        const nextPath = pathPrefix ? `${pathPrefix}.${key}` : key;
        changes.push(...diffValues(before[key], after[key], nextPath));
      }
      if (changes.length > 0) return changes;
    }
    if (bothArrays) {
      const changes = [];
      const length = Math.max(before.length, after.length);
      for (let index = 0; index < length; index += 1) {
        changes.push(...diffValues(before[index], after[index], `${pathPrefix}[${index}]`));
      }
      if (changes.length > 0) return changes;
    }
    return [{ field: pathPrefix || 'value', before: cloneJson(before ?? null), after: cloneJson(after ?? null) }];
  }

  function makePlan(parts) {
    return {
      ok: true, warnings: [], previewExtra: {}, topLevel: {},
      sourceKind: null, sourceFingerprint: null, ...parts,
    };
  }

  // -----------------------------------------------------------------------
  // Action planning. Every builder is read-only: it returns a plan whose
  // changes are applied only after confirmation.
  // -----------------------------------------------------------------------

  async function planStartSleep(scope, workspace, input, actionId, nowMs) {
    const created = nowMs;
    const existing = findUnresolved(workspace);
    if (existing) {
      return makePlan({
        action: 'start-sleep', actionId, createdAtUtcMs: created,
        target: { type: 'session', id: existing.id }, changes: [],
        previewBefore: { session: publicSession(existing), sleepTrackingEnabled: workspace?.settings?.sleepTrackingEnabled ?? true },
        previewAfter: { session: publicSession(existing), sleepTrackingEnabled: workspace?.settings?.sleepTrackingEnabled ?? true },
        warnings: [existing.status === 'open' ? 'sleep-already-open' : 'sleep-needs-confirmation'],
        actionBefore: cloneJson(existing), actionAfter: cloneJson(existing),
        undo: { kind: 'none', reason: 'session-timeline' },
        result: { session: publicSession(existing), existed: true },
        topLevel: { existingSessionId: existing.id },
      });
    }
    const enabled = workspace?.settings?.sleepTrackingEnabled ?? true;
    if (!enabled) return failure('sleep-tracking-disabled');
    let timeZone;
    let timeZoneSource;
    let routineFingerprint = null;
    if (hasOwn(input, 'timeZone') && input.timeZone !== undefined) {
      const checked = timeZoneInput(input.timeZone);
      if (!checked.ok) return checked;
      timeZone = checked.value;
      timeZoneSource = 'input';
    } else {
      const routine = await loadRoutineInfo(scope, nowMs);
      if (routine.timeZone) {
        timeZone = routine.timeZone;
        timeZoneSource = 'a-routine';
        routineFingerprint = routine.fingerprint;
      } else {
        timeZone = systemTimeZone();
        timeZoneSource = 'system';
      }
    }
    let startedAtUtcMs = nowMs;
    const start = readTimeOption(input, 'startedAtUtcMs', 'invalid-start-time');
    if (!start.ok) return start;
    if (start.present) startedAtUtcMs = start.value;
    else if (hasOwn(input, 'atUtcMs') && input.atUtcMs !== undefined) {
      const at = readTimeOption(input, 'atUtcMs', 'invalid-start-time');
      if (!at.ok) return at;
      if (at.present) startedAtUtcMs = at.value;
    }
    if (startedAtUtcMs > nowMs) return failure('start-time-in-future');
    const nightDate = nightDateFor(startedAtUtcMs, timeZone);
    if (!nightDate) return failure('invalid-start-time');
    // A backfilled start still represents an open-ended sleep timeline until it
    // is ended. It must not silently contain or overlap an already saved closed
    // session; boundary-touching timestamps remain allowed.
    const backfillConflict = overlappingSession(workspace, null, startedAtUtcMs, Number.POSITIVE_INFINITY);
    if (backfillConflict) {
      return failure('sleep-session-overlap', { conflictSessionId: backfillConflict.id });
    }
    const id = allocateSessionId(workspace);
    const session = {
      id, workspaceId: scope.workspaceId, subject: SLEEP_DREAM_SUBJECT,
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE, originSessionId: scope.sessionId,
      status: 'open', startedAtUtcMs, startTimeZone: timeZone, nightDate,
      endedAtUtcMs: null, endTimeZone: null, quality: null, wakeFeeling: null,
      corrections: [], createdAtUtcMs: created, updatedAtUtcMs: created,
    };
    const shown = publicSession(session);
    return makePlan({
      action: 'start-sleep', actionId, createdAtUtcMs: created,
      target: { type: 'session', id }, changes: [{ type: 'create-session', record: cloneJson(session) }],
      previewBefore: { session: null, sleepTrackingEnabled: true },
      previewAfter: { session: shown, sleepTrackingEnabled: true },
      warnings: [],
      actionBefore: null, actionAfter: cloneJson(session),
      undo: { kind: 'none', reason: 'session-timeline' },
      result: { session: shown, existed: false },
      previewExtra: { timeZone, timeZoneSource, startedAtUtcMs },
      topLevel: { timeZone, timeZoneSource },
      sourceKind: timeZoneSource === 'a-routine' ? 'routine' : null,
      sourceFingerprint: routineFingerprint,
    });
  }

  function planWakeSleep(scope, workspace, input, actionId, nowMs) {
    let current = null;
    if (hasOwn(input, 'sessionId') && input.sessionId !== undefined) {
      if (typeof input.sessionId !== 'string' || !input.sessionId.trim()) return failure('invalid-session-id');
      current = sessionById(workspace, input.sessionId.trim());
      if (!current) return failure('sleep-session-not-found');
      if (current.status === 'closed') return failure('sleep-session-not-open');
    } else {
      current = findUnresolved(workspace);
      if (!current) return failure('no-open-sleep');
    }
    let endedAtUtcMs = nowMs;
    const end = readTimeOption(input, 'endedAtUtcMs', 'invalid-end-time');
    if (!end.ok) return end;
    if (end.present) endedAtUtcMs = end.value;
    if (endedAtUtcMs <= current.startedAtUtcMs) return failure('invalid-sleep-interval');
    if (endedAtUtcMs > nowMs) return failure('end-time-in-future');
    let endTimeZone = current.startTimeZone;
    if (hasOwn(input, 'endTimeZone') && input.endTimeZone !== undefined) {
      const checked = timeZoneInput(input.endTimeZone);
      if (!checked.ok) return checked;
      endTimeZone = checked.value;
    } else if (hasOwn(input, 'timeZone') && input.timeZone !== undefined) {
      const checked = timeZoneInput(input.timeZone);
      if (!checked.ok) return checked;
      endTimeZone = checked.value;
    }
    const quality = readMeasure(input, 'quality', SLEEP_DREAM_LIMITS.qualityText, 'invalid-sleep-quality');
    if (!quality.ok) return quality;
    const wakeFeeling = readMeasure(input, 'wakeFeeling', SLEEP_DREAM_LIMITS.wakeFeelingText, 'invalid-wake-feeling');
    if (!wakeFeeling.ok) return wakeFeeling;
    const before = cloneJson(current);
    const after = cloneJson(current);
    after.status = 'closed';
    after.endedAtUtcMs = endedAtUtcMs;
    after.endTimeZone = endTimeZone;
    if (quality.present) after.quality = quality.value;
    if (wakeFeeling.present) after.wakeFeeling = wakeFeeling.value;
    after.updatedAtUtcMs = nowMs;
    return makePlan({
      action: 'wake-sleep', actionId, createdAtUtcMs: nowMs,
      target: { type: 'session', id: before.id },
      changes: [{ type: 'replace-session', record: cloneJson(after) }],
      previewBefore: { session: publicSession(before) }, previewAfter: { session: publicSession(after) },
      warnings: before.status === 'needs-confirmation' ? ['sleep-needed-confirmation'] : [],
      actionBefore: before, actionAfter: cloneJson(after),
      undo: { kind: 'none', reason: 'session-timeline' },
      result: { session: publicSession(after) },
    });
  }

  function planCorrectSleep(scope, workspace, input, actionId, nowMs) {
    const recognized = ['startedAtUtcMs', 'endedAtUtcMs', 'startTimeZone', 'endTimeZone', 'timeZone', 'quality', 'wakeFeeling'];
    if (!recognized.some((key) => hasOwn(input, key) && input[key] !== undefined)) {
      return failure('no-changes-requested');
    }
    let current = null;
    if (hasOwn(input, 'sessionId') && input.sessionId !== undefined) {
      if (typeof input.sessionId !== 'string' || !input.sessionId.trim()) return failure('invalid-session-id');
      current = sessionById(workspace, input.sessionId.trim());
      if (!current) return failure('sleep-session-not-found');
    } else {
      current = findUnresolved(workspace);
      if (!current && workspace?.sessions?.length === 1) current = workspace.sessions[0];
      if (!current) return failure('session-id-required');
    }
    const before = cloneJson(current);
    const after = cloneJson(current);
    const start = readTimeOption(input, 'startedAtUtcMs', 'invalid-start-time');
    if (!start.ok) return start;
    let startedAtUtcMs = before.startedAtUtcMs;
    if (start.present) {
      if (start.value > nowMs) return failure('start-time-in-future');
      startedAtUtcMs = start.value;
    }
    let startTimeZone = before.startTimeZone;
    const timeZoneKey = hasOwn(input, 'startTimeZone') && input.startTimeZone !== undefined
      ? 'startTimeZone' : (hasOwn(input, 'timeZone') && input.timeZone !== undefined ? 'timeZone' : null);
    if (timeZoneKey) {
      const checked = timeZoneInput(input[timeZoneKey]);
      if (!checked.ok) return checked;
      startTimeZone = checked.value;
    }
    let endedAtUtcMs = before.endedAtUtcMs;
    const end = readTimeOption(input, 'endedAtUtcMs', 'invalid-end-time', { nullable: true });
    if (!end.ok) return end;
    if (end.present) {
      if (end.value === null && before.status === 'closed') return failure('cannot-clear-session-end');
      if (end.value !== null) {
        if (end.value > nowMs) return failure('end-time-in-future');
        endedAtUtcMs = end.value;
      }
    }
    const status = endedAtUtcMs !== null ? 'closed' : before.status;
    let endTimeZone = before.endTimeZone;
    if (hasOwn(input, 'endTimeZone') && input.endTimeZone !== undefined) {
      const checked = timeZoneInput(input.endTimeZone);
      if (!checked.ok) return checked;
      if (status !== 'closed') return failure('end-time-required-for-timezone');
      endTimeZone = checked.value;
    } else if (status === 'closed' && !endTimeZone) {
      endTimeZone = startTimeZone;
    }
    if (status !== 'closed') endTimeZone = null;
    if (status === 'closed') {
      if (endedAtUtcMs === null || endedAtUtcMs <= startedAtUtcMs) return failure('invalid-sleep-interval');
      if (!isValidTimeZone(endTimeZone)) return failure('invalid-time-zone');
    }
    const quality = readMeasure(input, 'quality', SLEEP_DREAM_LIMITS.qualityText, 'invalid-sleep-quality');
    if (!quality.ok) return quality;
    const wakeFeeling = readMeasure(input, 'wakeFeeling', SLEEP_DREAM_LIMITS.wakeFeelingText, 'invalid-wake-feeling');
    if (!wakeFeeling.ok) return wakeFeeling;
    const nightDate = nightDateFor(startedAtUtcMs, startTimeZone);
    if (!nightDate) return failure('invalid-start-time');
    after.startedAtUtcMs = startedAtUtcMs;
    after.startTimeZone = startTimeZone;
    after.nightDate = nightDate;
    after.endedAtUtcMs = endedAtUtcMs;
    after.endTimeZone = status === 'closed' ? endTimeZone : null;
    after.status = status;
    if (quality.present) after.quality = quality.value;
    if (wakeFeeling.present) after.wakeFeeling = wakeFeeling.value;
    const fields = ['startedAtUtcMs', 'startTimeZone', 'nightDate', 'endedAtUtcMs', 'endTimeZone', 'status', 'quality', 'wakeFeeling'];
    const changes = fields
      .filter((field) => stableStringify(before[field]) !== stableStringify(after[field]))
      .map((field) => changeEntry(field, before[field], after[field]));
    const conflict = overlappingSession(
      workspace,
      before.id,
      startedAtUtcMs,
      status === 'closed' ? endedAtUtcMs : Number.POSITIVE_INFINITY,
    );
    if (conflict) return failure('sleep-session-overlap', { conflictSessionId: conflict.id });
    if (changes.length === 0) {
      return makePlan({
        action: 'correct-sleep', actionId, createdAtUtcMs: nowMs,
        target: { type: 'session', id: before.id }, changes: [],
        previewBefore: { session: publicSession(before) }, previewAfter: { session: publicSession(before) },
        warnings: ['no-change'],
        actionBefore: before, actionAfter: cloneJson(before),
        undo: { kind: 'none', reason: 'no-change' },
        result: { session: publicSession(before) },
      });
    }
    const reason = readReason(input);
    if (!reason.ok) return reason;
    after.updatedAtUtcMs = nowMs;
    after.corrections = [
      ...cloneJson(before.corrections ?? []),
      { actionId, atUtcMs: nowMs, changes, reason: reason.value },
    ];
    return makePlan({
      action: 'correct-sleep', actionId, createdAtUtcMs: nowMs,
      target: { type: 'session', id: before.id },
      changes: [{ type: 'replace-session', record: cloneJson(after) }],
      previewBefore: { session: publicSession(before) }, previewAfter: { session: publicSession(after) },
      warnings: [], actionBefore: before, actionAfter: cloneJson(after),
      undo: { kind: 'none', reason: 'session-timeline' },
      result: { session: publicSession(after) },
    });
  }

  function planSetSleepEnabled(scope, workspace, input, actionId, nowMs) {
    const enabledKeys = ['enabled', 'sleepTrackingEnabled'].filter((key) => hasOwn(input, key) && input[key] !== undefined);
    if (enabledKeys.length === 0) return failure('invalid-sleep-enabled');
    const values = enabledKeys.map((key) => input[key]);
    if (values.some((value) => typeof value !== 'boolean') || values.some((value) => value !== values[0])) {
      return failure('invalid-sleep-enabled');
    }
    const targetValue = values[0];
    const currentSettings = workspace?.settings ?? defaultSleepSettings();
    if (currentSettings.sleepTrackingEnabled === targetValue) {
      return makePlan({
        action: 'set-sleep-enabled', actionId, createdAtUtcMs: nowMs,
        target: { type: 'settings', id: null }, changes: [],
        previewBefore: { sleepTrackingEnabled: currentSettings.sleepTrackingEnabled },
        previewAfter: { sleepTrackingEnabled: currentSettings.sleepTrackingEnabled },
        warnings: ['no-change'],
        actionBefore: cloneJson(currentSettings), actionAfter: cloneJson(currentSettings),
        undo: { kind: 'none', reason: 'no-change' },
        result: { sleepTrackingEnabled: currentSettings.sleepTrackingEnabled, settings: cloneJson(currentSettings) },
      });
    }
    const afterSettings = {
      sleepTrackingEnabled: targetValue, updatedAtUtcMs: nowMs, updatedByActionId: actionId,
    };
    return makePlan({
      action: 'set-sleep-enabled', actionId, createdAtUtcMs: nowMs,
      target: { type: 'settings', id: null },
      changes: [{ type: 'set-settings', settings: cloneJson(afterSettings) }],
      previewBefore: { sleepTrackingEnabled: currentSettings.sleepTrackingEnabled },
      previewAfter: { sleepTrackingEnabled: targetValue },
      warnings: [],
      actionBefore: cloneJson(currentSettings), actionAfter: cloneJson(afterSettings),
      undo: { kind: 'settings' },
      result: { sleepTrackingEnabled: targetValue, settings: cloneJson(afterSettings) },
    });
  }

  function planSaveDream(scope, workspace, input, actionId, nowMs) {
    const text = requiredText(input.text, SLEEP_DREAM_LIMITS.dreamText, 'dream-text-required');
    if (!text.ok) return text;
    // A manual dream's source is the report itself, received now. Callers may
    // supply the remembered dream time explicitly (or explicitly null it).
    let sourceTimeUtcMs = nowMs;
    if (hasOwn(input, 'sourceTimeUtcMs') && input.sourceTimeUtcMs !== undefined) {
      if (input.sourceTimeUtcMs !== null && !isFiniteInteger(input.sourceTimeUtcMs)) return failure('invalid-source-time');
      sourceTimeUtcMs = input.sourceTimeUtcMs;
    } else if (hasOwn(input, 'occurredAtUtcMs') && input.occurredAtUtcMs !== undefined) {
      if (input.occurredAtUtcMs !== null && !isFiniteInteger(input.occurredAtUtcMs)) return failure('invalid-source-time');
      sourceTimeUtcMs = input.occurredAtUtcMs;
    }
    const simulated = readBooleanOption(input, 'simulated', false, 'invalid-dream-flag');
    if (!simulated.ok) return simulated;
    const imagination = readBooleanOption(input, 'imagination', true, 'invalid-dream-flag');
    if (!imagination.ok) return imagination;
    const id = allocateDreamId(workspace);
    const dream = makeDreamRecord({
      id, scope, nowMs, actionId, action: 'save-dream', text: text.value,
      sourceTimeUtcMs, simulated: simulated.value, imagination: imagination.value, source: manualSource(),
    });
    return makePlan({
      action: 'save-dream', actionId, createdAtUtcMs: nowMs,
      target: { type: 'dream', id },
      changes: [{ type: 'create-dream', record: cloneJson(dream) }],
      previewBefore: { dream: null }, previewAfter: { dream: publicDream(dream) },
      warnings: [], actionBefore: null, actionAfter: cloneJson(dream),
      undo: { kind: 'dream-create' }, result: { dream: publicDream(dream) },
      previewExtra: { sourceKind: 'manual' },
    });
  }

  async function planSaveLifeDream(scope, workspace, input, actionId, nowMs) {
    const rawId = hasOwn(input, 'lifeDreamId') ? input.lifeDreamId : input.sourceId;
    if (typeof rawId !== 'string' || !rawId.trim()) return failure('life-dream-id-required');
    const lifeId = rawId.trim();
    const life = await loadLifeDreams(scope);
    if (!life.status.available) return failure('life-source-unavailable', { detail: life.status.code ?? null });
    const source = life.dreams.find((item) => item.id === lifeId) ?? null;
    if (!source) return failure('life-dream-not-found');
    if (source.text.length > SLEEP_DREAM_LIMITS.dreamText) return failure('life-dream-too-long');
    const id = allocateDreamId(workspace);
    const dream = makeDreamRecord({
      id, scope, nowMs, actionId, action: 'save-life-dream', text: source.text,
      sourceTimeUtcMs: source.sourceTimeUtcMs, simulated: source.simulated,
      imagination: source.imagination, source: lifeSource(source, nowMs),
    });
    return makePlan({
      action: 'save-life-dream', actionId, createdAtUtcMs: nowMs,
      target: { type: 'dream', id },
      changes: [{ type: 'create-dream', record: cloneJson(dream) }],
      previewBefore: { dream: null, lifeDream: cloneJson(source) },
      previewAfter: { dream: publicDream(dream), lifeDream: cloneJson(source) },
      warnings: [], actionBefore: null, actionAfter: cloneJson(dream),
      undo: { kind: 'dream-create' },
      result: { dream: publicDream(dream), sourceId: source.id },
      previewExtra: { lifeDream: cloneJson(source), sourceKind: 'life-simulated-dream' },
      sourceKind: 'life', sourceFingerprint: hashValue(source),
    });
  }

  function dreamInputId(input) {
    const value = hasOwn(input, 'dreamId') ? input.dreamId : input.id;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  function planCorrectDream(scope, workspace, input, actionId, nowMs) {
    const id = dreamInputId(input);
    if (!id) return failure('dream-id-required');
    const current = dreamById(workspace, id);
    if (!current) return failure('dream-not-found');
    if (current.status === 'archived') return failure('dream-archived');
    const hasText = hasOwn(input, 'text') && input.text !== undefined;
    let sourceTimePresent = false;
    let sourceTimeUtcMs = current.sourceTimeUtcMs;
    const sourceTimeKey = hasOwn(input, 'sourceTimeUtcMs') && input.sourceTimeUtcMs !== undefined ? 'sourceTimeUtcMs'
      : (hasOwn(input, 'occurredAtUtcMs') && input.occurredAtUtcMs !== undefined ? 'occurredAtUtcMs' : null);
    if (sourceTimeKey) {
      sourceTimePresent = true;
      if (input[sourceTimeKey] !== null && !isFiniteInteger(input[sourceTimeKey])) return failure('invalid-source-time');
      sourceTimeUtcMs = input[sourceTimeKey];
    }
    if (!hasText && !sourceTimePresent) return failure('no-changes-requested');
    let text = current.text;
    if (hasText) {
      const checked = requiredText(input.text, SLEEP_DREAM_LIMITS.dreamText, 'dream-text-required');
      if (!checked.ok) return checked;
      text = checked.value;
    }
    const reason = readReason(input);
    if (!reason.ok) return reason;
    if (text === current.text && (sourceTimeUtcMs ?? null) === (current.sourceTimeUtcMs ?? null)) {
      return makePlan({
        action: 'correct-dream', actionId, createdAtUtcMs: nowMs,
        target: { type: 'dream', id }, changes: [],
        previewBefore: { dream: publicDream(current) }, previewAfter: { dream: publicDream(current) },
        warnings: ['no-change'], actionBefore: cloneJson(current), actionAfter: cloneJson(current),
        undo: { kind: 'none', reason: 'no-change' }, result: { dream: publicDream(current) },
      });
    }
    const after = reviseDream(current, {
      nowMs, actionId, action: 'correct-dream', text, sourceTimeUtcMs, reason: reason.value,
    });
    return makePlan({
      action: 'correct-dream', actionId, createdAtUtcMs: nowMs,
      target: { type: 'dream', id }, changes: [{ type: 'replace-dream', record: cloneJson(after) }],
      previewBefore: { dream: publicDream(current) }, previewAfter: { dream: publicDream(after) },
      warnings: [], actionBefore: cloneJson(current), actionAfter: cloneJson(after),
      undo: { kind: 'dream-replace' }, result: { dream: publicDream(after) },
    });
  }

  function planArchiveDream(scope, workspace, input, actionId, nowMs, restore = false) {
    const id = dreamInputId(input);
    if (!id) return failure('dream-id-required');
    const current = dreamById(workspace, id);
    if (!current) return failure('dream-not-found');
    const action = restore ? 'restore-dream' : 'archive-dream';
    const desiredStatus = restore ? 'active' : 'archived';
    const already = current.status === desiredStatus;
    if (already) {
      return makePlan({
        action, actionId, createdAtUtcMs: nowMs,
        target: { type: 'dream', id }, changes: [],
        previewBefore: { dream: publicDream(current) }, previewAfter: { dream: publicDream(current) },
        warnings: [restore ? 'dream-already-active' : 'dream-already-archived'],
        actionBefore: cloneJson(current), actionAfter: cloneJson(current),
        undo: { kind: 'none', reason: 'no-change' }, result: { dream: publicDream(current) },
      });
    }
    const reason = readReason(input);
    if (!reason.ok) return reason;
    const after = reviseDream(current, {
      nowMs, actionId, action, status: desiredStatus,
      archivedAtUtcMs: restore ? null : nowMs, reason: reason.value,
    });
    return makePlan({
      action, actionId, createdAtUtcMs: nowMs,
      target: { type: 'dream', id }, changes: [{ type: 'replace-dream', record: cloneJson(after) }],
      previewBefore: { dream: publicDream(current) }, previewAfter: { dream: publicDream(after) },
      warnings: [], actionBefore: cloneJson(current), actionAfter: cloneJson(after),
      undo: { kind: 'dream-replace' }, result: { dream: publicDream(after) },
    });
  }

  function planPrepareShareDraft(scope, workspace, input, actionId, nowMs) {
    const id = dreamInputId(input);
    if (!id) return failure('dream-id-required');
    const current = dreamById(workspace, id);
    if (!current) return failure('dream-not-found');
    if (current.status === 'archived') return failure('dream-archived');
    const provided = hasOwn(input, 'text') && input.text !== undefined ? input.text
      : (hasOwn(input, 'draftText') && input.draftText !== undefined ? input.draftText : undefined);
    const text = provided === undefined
      ? { ok: true, value: current.text }
      : requiredText(provided, SLEEP_DREAM_LIMITS.shareDraftText, 'share-draft-text-required');
    if (!text.ok) return text;
    const draft = {
      kind: 'dream-share-draft', isDream: true, contentIsReality: false,
      text: text.value, createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs, actionId,
    };
    const after = reviseDream(current, {
      nowMs, actionId, action: 'prepare-share-draft', shareDraft: cloneJson(draft),
    });
    return makePlan({
      action: 'prepare-share-draft', actionId, createdAtUtcMs: nowMs,
      target: { type: 'dream', id }, changes: [{ type: 'replace-dream', record: cloneJson(after) }],
      previewBefore: { dream: publicDream(current) }, previewAfter: { dream: publicDream(after) },
      warnings: ['local-share-draft-only-not-sent'],
      actionBefore: cloneJson(current), actionAfter: cloneJson(after),
      undo: { kind: 'dream-replace' }, result: { dream: publicDream(after) },
      previewExtra: { localShareDraftOnly: true },
    });
  }

  function planSuppressNight(scope, workspace, input, actionId, nowMs, resolved) {
    if (!resolved.ok) return resolved;
    const existing = workspace?.directives?.find((item) => item.status === 'active' && item.nightDate === resolved.nightDate) ?? null;
    const nightInfo = {
      nightDate: resolved.nightDate, timeZone: resolved.timeZone,
      resolutionSource: resolved.resolutionSource, timeZoneSource: resolved.timeZoneSource,
      nightBoundaryHour: SLEEP_DREAM_NIGHT_BOUNDARY_HOUR,
      ...(resolved.sessionId ? { sessionId: resolved.sessionId } : {}),
    };
    if (existing) {
      return makePlan({
        action: 'suppress-night', actionId, createdAtUtcMs: nowMs,
        target: { type: 'directive', id: existing.id }, changes: [],
        previewBefore: { directive: publicDirective(existing) },
        previewAfter: { directive: publicDirective(existing) },
        warnings: ['suppression-already-active'],
        actionBefore: cloneJson(existing), actionAfter: cloneJson(existing),
        undo: { kind: 'none', reason: 'already-active' },
        result: { directive: publicDirective(existing), alreadyActive: true, ...nightInfo },
        previewExtra: nightInfo, topLevel: nightInfo,
      });
    }
    const id = allocateDirectiveId(workspace);
    const directive = {
      id, kind: 'dream-suppression', workspaceId: scope.workspaceId,
      subject: SLEEP_DREAM_SUBJECT, contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
      originSessionId: scope.sessionId, nightDate: resolved.nightDate, timeZone: resolved.timeZone,
      status: 'active', createdByActionId: actionId,
      createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs,
      statusChangedAtUtcMs: null, statusChangedByActionId: null,
      resolutionSource: resolved.resolutionSource,
    };
    const routineSource = resolved.timeZoneSource === 'a-routine' && resolved.routineTimeZoneUsed === true;
    return makePlan({
      action: 'suppress-night', actionId, createdAtUtcMs: nowMs,
      target: { type: 'directive', id },
      changes: [{ type: 'create-directive', record: cloneJson(directive) }],
      previewBefore: { directive: null }, previewAfter: { directive: publicDirective(directive) },
      warnings: [], actionBefore: null, actionAfter: cloneJson(directive),
      undo: { kind: 'directive-create' },
      result: { directive: publicDirective(directive), alreadyActive: false, ...nightInfo },
      previewExtra: nightInfo, topLevel: nightInfo,
      sourceKind: routineSource ? 'routine' : null,
      sourceFingerprint: routineSource ? resolved.routineTimeZoneFingerprint : null,
    });
  }

  function planUnsuppressNight(scope, workspace, input, actionId, nowMs, resolved) {
    let target = null;
    if (hasOwn(input, 'directiveId') && input.directiveId !== undefined) {
      if (typeof input.directiveId !== 'string' || !input.directiveId.trim()) return failure('invalid-directive-id');
      target = directiveById(workspace, input.directiveId.trim());
      if (!target || target.status !== 'active') return failure('suppression-not-found');
    } else {
      let nightDate = null;
      if (hasOwn(input, 'nightDate') && input.nightDate !== undefined) {
        if (!isDateString(input.nightDate)) return failure('invalid-night-date');
        nightDate = input.nightDate;
        if (hasOwn(input, 'timeZone') && input.timeZone !== undefined) {
          const checked = timeZoneInput(input.timeZone);
          if (!checked.ok) return checked;
        }
      } else {
        if (!resolved?.ok) return resolved ?? failure('invalid-night-date');
        nightDate = resolved.nightDate;
      }
      target = workspace?.directives?.find((item) => item.status === 'active'
        && item.nightDate === nightDate) ?? null;
      if (!target) return failure('suppression-not-found');
    }
    const before = cloneJson(target);
    const after = cloneJson(target);
    after.status = 'undone';
    after.statusChangedAtUtcMs = nowMs;
    after.statusChangedByActionId = actionId;
    after.updatedAtUtcMs = nowMs;
    const nightInfo = {
      nightDate: before.nightDate, timeZone: before.timeZone,
      resolutionSource: before.resolutionSource,
      nightBoundaryHour: SLEEP_DREAM_NIGHT_BOUNDARY_HOUR,
    };
    return makePlan({
      action: 'unsuppress-night', actionId, createdAtUtcMs: nowMs,
      target: { type: 'directive', id: before.id },
      changes: [{ type: 'replace-directive', record: cloneJson(after) }],
      previewBefore: { directive: publicDirective(before) }, previewAfter: { directive: publicDirective(after) },
      warnings: [], actionBefore: before, actionAfter: cloneJson(after),
      undo: { kind: 'directive-replace' },
      result: { directive: publicDirective(after), ...nightInfo },
      previewExtra: nightInfo, topLevel: nightInfo,
    });
  }

  function planImport(scope, workspace, input, actionId, nowMs) {
    const raw = isRecord(input.bundle) ? input.bundle : input;
    const normalized = normalizeSleepDreamBundle(raw);
    if (!normalized.ok) return normalized;
    const bundle = normalized.bundle;
    if (bundle.workspaceId !== scope.workspaceId) return failure('import-workspace-mismatch');
    if (enforceOwner) {
      // Ownerless legacy bundles stay review-only; another fish's bundle is
      // never imported, even into the same workspace.
      if (!scope.ownerId) return failure('legacy-ownerless-read-only');
      if (!bundle.ownerId) return failure('import-ownerless-bundle');
      if (bundle.ownerId !== scope.ownerId) return failure('import-owner-mismatch');
    }
    const importedSessions = bundle.sessions.map((session) => {
      if (session.status !== 'open') return session;
      return { ...session, status: 'needs-confirmation' };
    });
    const ws = workspace;
    const currentSessions = ws?.sessions ?? [];
    const currentDreams = ws?.dreams ?? [];
    const currentDirectives = ws?.directives ?? [];
    const existing = {
      sessions: new Map(currentSessions.map((item) => [item.id, item])),
      dreams: new Map(currentDreams.map((item) => [item.id, item])),
      directives: new Map(currentDirectives.map((item) => [item.id, item])),
    };
    const conflicts = [];
    const additions = { sessions: [], dreams: [], directives: [] };
    const skipped = { sessions: [], dreams: [], directives: [] };
    const normalizedOpen = importedSessions.filter((item) => item.status === 'needs-confirmation'
      && bundle.sessions.find((rawItem) => rawItem.id === item.id)?.status === 'open').map((item) => item.id);
    const currentUnresolved = currentSessions.filter((item) => item.status !== 'closed');
    let candidateUnresolved = 0;
    for (const session of importedSessions) {
      const prior = existing.sessions.get(session.id);
      if (prior) {
        if (stableStringify(prior) === stableStringify(session)) skipped.sessions.push(session.id);
        else conflicts.push({ kind: 'session', id: session.id, reason: 'id-conflict' });
        continue;
      }
      if (session.status !== 'closed') candidateUnresolved += 1;
      additions.sessions.push(session);
    }
    if (currentUnresolved.length + candidateUnresolved > 1) {
      for (const session of additions.sessions.filter((item) => item.status !== 'closed')) {
        conflicts.push({ kind: 'session', id: session.id, reason: 'multiple-unresolved-sessions' });
      }
    }
    for (const session of additions.sessions) {
      if (session.status !== 'closed') continue;
      const others = [...currentSessions, ...additions.sessions].filter((item) => item.id !== session.id
        && !(existing.sessions.has(item.id) && item.id === session.id));
      for (const other of others) {
        if (other.status === 'closed') {
          if (session.startedAtUtcMs < other.endedAtUtcMs && other.startedAtUtcMs < session.endedAtUtcMs) {
            conflicts.push({ kind: 'session', id: session.id, reason: 'sleep-session-overlap' });
            break;
          }
        } else if (session.endedAtUtcMs > other.startedAtUtcMs) {
          conflicts.push({ kind: 'session', id: session.id, reason: 'sleep-session-overlap' });
          break;
        }
      }
    }
    for (const dream of bundle.dreams) {
      const prior = existing.dreams.get(dream.id);
      if (prior) {
        if (stableStringify(prior) === stableStringify(dream)) skipped.dreams.push(dream.id);
        else conflicts.push({ kind: 'dream', id: dream.id, reason: 'id-conflict' });
      } else additions.dreams.push(dream);
    }
    const activeNights = new Set(currentDirectives.filter((item) => item.status === 'active').map((item) => item.nightDate));
    for (const directive of bundle.directives) {
      const prior = existing.directives.get(directive.id);
      if (prior) {
        if (stableStringify(prior) === stableStringify(directive)) skipped.directives.push(directive.id);
        else conflicts.push({ kind: 'directive', id: directive.id, reason: 'id-conflict' });
        continue;
      }
      if (directive.status === 'active') {
        if (activeNights.has(directive.nightDate)) {
          conflicts.push({ kind: 'directive', id: directive.id, reason: 'active-suppression-exists' });
          continue;
        }
        activeNights.add(directive.nightDate);
      }
      additions.directives.push(directive);
    }
    const targetSettings = ws?.settings ?? defaultSleepSettings();
    const importedEnabled = bundle.sleepTrackingEnabled;
    let settingsWillChange = false;
    if (targetSettings.sleepTrackingEnabled !== importedEnabled) {
      const targetEmpty = !ws || (currentSessions.length === 0 && currentDreams.length === 0
        && currentDirectives.length === 0 && (targetSettings.updatedAtUtcMs ?? null) === null);
      if (!targetEmpty) conflicts.push({ kind: 'settings', id: null, reason: 'settings-conflict' });
      else settingsWillChange = true;
    }
    if (conflicts.length > 0) {
      return failure('import-conflict', {
        conflicts,
        added: { sessions: additions.sessions.length, dreams: additions.dreams.length, directives: additions.directives.length },
      });
    }
    const afterSettings = settingsWillChange
      ? { sleepTrackingEnabled: importedEnabled, updatedAtUtcMs: nowMs, updatedByActionId: actionId }
      : cloneJson(targetSettings);
    const changes = [];
    for (const session of additions.sessions) changes.push({ type: 'create-session', record: cloneJson(session) });
    for (const dream of additions.dreams) changes.push({ type: 'create-dream', record: cloneJson(dream) });
    for (const directive of additions.directives) changes.push({ type: 'create-directive', record: cloneJson(directive) });
    if (settingsWillChange) changes.push({ type: 'set-settings', settings: cloneJson(afterSettings) });
    const created = [
      ...additions.sessions.map((item) => ({ kind: 'session', id: item.id, fingerprint: hashValue(item) })),
      ...additions.dreams.map((item) => ({ kind: 'dream', id: item.id, fingerprint: hashValue(item) })),
      ...additions.directives.map((item) => ({ kind: 'directive', id: item.id, fingerprint: hashValue(item) })),
    ];
    const beforeSummary = workspaceSummary(ws);
    const afterSummary = {
      sleepTrackingEnabled: afterSettings.sleepTrackingEnabled,
      settings: { sleepTrackingEnabled: afterSettings.sleepTrackingEnabled },
      sessionsCount: currentSessions.length + additions.sessions.length,
      dreamsCount: currentDreams.length + additions.dreams.length,
      directivesCount: currentDirectives.length + additions.directives.length,
      sessionIds: [...currentSessions.map((item) => item.id), ...additions.sessions.map((item) => item.id)],
      dreamIds: [...currentDreams.map((item) => item.id), ...additions.dreams.map((item) => item.id)],
      directiveIds: [...currentDirectives.map((item) => item.id), ...additions.directives.map((item) => item.id)],
    };
    const warnings = [];
    if (normalizedOpen.length > 0) warnings.push('open-sleep-normalized-to-needs-confirmation');
    if (skipped.sessions.length + skipped.dreams.length + skipped.directives.length > 0) warnings.push('already-present-skipped');
    return makePlan({
      action: 'import', actionId, createdAtUtcMs: nowMs,
      target: { type: 'import', id: actionId }, changes,
      previewBefore: beforeSummary, previewAfter: afterSummary,
      warnings,
      actionBefore: beforeSummary, actionAfter: afterSummary,
      undo: {
        kind: 'import', created,
        beforeSettings: cloneJson(targetSettings), afterSettings: cloneJson(afterSettings),
        settingsChanged: settingsWillChange,
      },
      result: {
        imported: {
          sessions: additions.sessions.length, dreams: additions.dreams.length,
          directives: additions.directives.length,
        },
        skipped: {
          sessions: skipped.sessions.length, dreams: skipped.dreams.length,
          directives: skipped.directives.length,
        },
        created: {
          sessionIds: additions.sessions.map((item) => item.id),
          dreamIds: additions.dreams.map((item) => item.id),
          directiveIds: additions.directives.map((item) => item.id),
        },
        normalizedOpenSessions: normalizedOpen,
        settingsChanged: settingsWillChange,
      },
      previewExtra: {
        import: {
          bundleWorkspaceId: bundle.workspaceId,
          exportedAtUtcMs: bundle.exportedAtUtcMs,
          added: {
            sessions: additions.sessions.map((item) => item.id),
            dreams: additions.dreams.map((item) => item.id),
            directives: additions.directives.map((item) => item.id),
          },
          skipped,
          normalizedOpenSessions: normalizedOpen,
          settingsWillChange,
        },
      },
    });
  }

  async function buildPlan(scope, action, input, actionId, nowMs) {
    const workspace = workspaceFor(state, scope);
    switch (action) {
      case 'start-sleep': return await planStartSleep(scope, workspace, input, actionId, nowMs);
      case 'wake-sleep': return await planWakeSleep(scope, workspace, input, actionId, nowMs);
      case 'correct-sleep': return await planCorrectSleep(scope, workspace, input, actionId, nowMs);
      case 'set-sleep-enabled': return await planSetSleepEnabled(scope, workspace, input, actionId, nowMs);
      case 'suppress-night': {
        const resolved = await resolveTonightForPreview(scope, workspace, nowMs, input);
        return planSuppressNight(scope, workspace, input, actionId, nowMs, resolved);
      }
      case 'unsuppress-night': {
        const hasDirective = hasOwn(input, 'directiveId') && input.directiveId !== undefined;
        const hasNightDate = hasOwn(input, 'nightDate') && input.nightDate !== undefined;
        if (hasDirective || hasNightDate) {
          if (!hasDirective && !isDateString(input.nightDate)) return failure('invalid-night-date');
          return planUnsuppressNight(scope, workspace, input, actionId, nowMs, null);
        }
        const resolved = await resolveTonightForPreview(scope, workspace, nowMs, input);
        return planUnsuppressNight(scope, workspace, input, actionId, nowMs, resolved);
      }
      case 'save-dream': return await planSaveDream(scope, workspace, input, actionId, nowMs);
      case 'save-life-dream': return await planSaveLifeDream(scope, workspace, input, actionId, nowMs);
      case 'correct-dream': return await planCorrectDream(scope, workspace, input, actionId, nowMs);
      case 'archive-dream': return await planArchiveDream(scope, workspace, input, actionId, nowMs, false);
      case 'restore-dream': return await planArchiveDream(scope, workspace, input, actionId, nowMs, true);
      case 'prepare-share-draft': return await planPrepareShareDraft(scope, workspace, input, actionId, nowMs);
      case 'import': return await planImport(scope, workspace, input, actionId, nowMs);
      default: return failure('invalid-action');
    }
  }

  // -----------------------------------------------------------------------
  // State changes, verification and undo.
  // -----------------------------------------------------------------------

  function applyChanges(workspace, changes) {
    for (const change of changes) {
      if (change.type === 'create-session') {
        workspace.sessions.push(cloneJson(change.record));
      } else if (change.type === 'replace-session') {
        const index = workspace.sessions.findIndex((item) => item.id === change.record.id);
        if (index < 0) return failure('preview-stale', { requiresRepreview: true, reason: 'target-not-found' });
        workspace.sessions[index] = cloneJson(change.record);
      } else if (change.type === 'create-dream') {
        workspace.dreams.push(cloneJson(change.record));
      } else if (change.type === 'replace-dream') {
        const index = workspace.dreams.findIndex((item) => item.id === change.record.id);
        if (index < 0) return failure('preview-stale', { requiresRepreview: true, reason: 'target-not-found' });
        workspace.dreams[index] = cloneJson(change.record);
      } else if (change.type === 'create-directive') {
        workspace.directives.push(cloneJson(change.record));
      } else if (change.type === 'replace-directive') {
        const index = workspace.directives.findIndex((item) => item.id === change.record.id);
        if (index < 0) return failure('preview-stale', { requiresRepreview: true, reason: 'target-not-found' });
        workspace.directives[index] = cloneJson(change.record);
      } else if (change.type === 'set-settings') {
        workspace.settings = cloneJson(change.settings);
      } else {
        return failure('invalid-plan-change');
      }
    }
    return { ok: true };
  }

  function verifyEffect(workspace, action) {
    const equal = (left, right) => stableStringify(left) === stableStringify(right);
    if (action.action === 'import') {
      if (!equal(workspace.settings, action.undo.afterSettings)) return failure('action-changed');
      for (const entry of action.undo.created) {
        const list = entry.kind === 'session' ? workspace.sessions
          : entry.kind === 'dream' ? workspace.dreams : workspace.directives;
        const current = list.find((item) => item.id === entry.id);
        if (!current) return failure('action-effect-missing');
        if (hashValue(current) !== entry.fingerprint) return failure('action-changed');
      }
      return { ok: true, verified: true };
    }
    if (action.action === 'set-sleep-enabled') {
      return equal(workspace.settings, action.after) ? { ok: true, verified: true } : failure('action-changed');
    }
    const list = ['start-sleep', 'wake-sleep', 'correct-sleep'].includes(action.action)
      ? workspace.sessions
      : ['suppress-night', 'unsuppress-night'].includes(action.action)
        ? workspace.directives : workspace.dreams;
    const current = list.find((item) => item.id === action.target.id);
    if (!current) return failure('action-effect-missing');
    return equal(current, action.after) ? { ok: true, verified: true } : failure('action-changed');
  }

  function undoEffect(workspace, action, nowMs) {
    const verified = verifyEffect(workspace, action);
    if (!verified.ok) return verified;
    const kind = action.undo.kind;
    if (kind === 'dream-create') {
      workspace.dreams = workspace.dreams.filter((item) => item.id !== action.target.id);
      return { ok: true };
    }
    if (kind === 'dream-replace') {
      const index = workspace.dreams.findIndex((item) => item.id === action.target.id);
      if (index < 0) return failure('action-effect-missing');
      workspace.dreams[index] = cloneJson(action.before);
      return { ok: true };
    }
    if (kind === 'settings') {
      workspace.settings = cloneJson(action.before);
      return { ok: true };
    }
    if (kind === 'directive-create') {
      const target = directiveById(workspace, action.target.id);
      if (!target) return failure('action-effect-missing');
      target.status = 'undone';
      target.statusChangedAtUtcMs = nowMs;
      target.statusChangedByActionId = null;
      target.updatedAtUtcMs = nowMs;
      return { ok: true };
    }
    if (kind === 'directive-replace') {
      const index = workspace.directives.findIndex((item) => item.id === action.target.id);
      if (index < 0) return failure('action-effect-missing');
      workspace.directives[index] = cloneJson(action.before);
      return { ok: true };
    }
    if (kind === 'import') {
      const ids = new Map(action.undo.created.map((entry) => [`${entry.kind}:${entry.id}`, entry]));
      workspace.sessions = workspace.sessions.filter((item) => !ids.has(`session:${item.id}`));
      workspace.dreams = workspace.dreams.filter((item) => !ids.has(`dream:${item.id}`));
      workspace.directives = workspace.directives.filter((item) => !ids.has(`directive:${item.id}`));
      workspace.settings = cloneJson(action.undo.beforeSettings);
      return { ok: true };
    }
    return failure('undo-unavailable', { reason: typeof action.undo.reason === 'string' ? action.undo.reason : null });
  }

  function persist(targetState) {
    const directory = path.dirname(absolute);
    const temp = `${absolute}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
    try {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(temp, `${JSON.stringify(targetState, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
      return { ok: true };
    } catch {
      try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      return failure('sleep-dream-state-write-failed');
    }
  }

  function saveState(targetState) {
    if (enforceOwner) targetState.schemaVersion = SLEEP_DREAM_OWNED_SCHEMA_VERSION;
    const validation = validateSleepDreamState(targetState);
    if (!validation.ok) return failure(validation.code);
    const written = persist(targetState);
    if (!written.ok) return written;
    state = targetState;
    return { ok: true };
  }

  function actionSummary(action) {
    return {
      actionId: action.actionId, action: action.action, status: action.status,
      target: cloneJson(action.target), createdAtUtcMs: action.createdAtUtcMs,
      appliedAtUtcMs: action.appliedAtUtcMs, undoneAtUtcMs: action.undoneAtUtcMs,
      undoAvailable: action.status === 'applied' && action.undo.kind !== 'none',
    };
  }

  // The session that confirms and applies a write is the provenance of the
  // record it creates. A preview may be confirmed from another session of the
  // same workspace. Imported records keep their original provenance.
  function bindCreatedProvenance(plan, scope) {
    if (plan.action === 'import') return plan;
    const createdIds = new Set((plan.changes ?? [])
      .filter((change) => ['create-session', 'create-dream', 'create-directive'].includes(change.type))
      .map((change) => change.record?.id)
      .filter((id) => typeof id === 'string' && id));
    if (createdIds.size === 0) return plan;
    for (const change of plan.changes) {
      if (change.record && createdIds.has(change.record.id) && hasOwn(change.record, 'originSessionId')) {
        change.record.originSessionId = scope.sessionId;
      }
    }
    const visit = (value) => {
      if (Array.isArray(value)) {
        for (const item of value) visit(item);
        return;
      }
      if (!isRecord(value)) return;
      if (createdIds.has(value.id) && hasOwn(value, 'originSessionId')) value.originSessionId = scope.sessionId;
      for (const key of Object.keys(value)) visit(value[key]);
    };
    visit(plan.actionAfter);
    visit(plan.result);
    return plan;
  }

  // -----------------------------------------------------------------------
  // Public API.
  // -----------------------------------------------------------------------

  async function view(scopeInput) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) return checked;
    const scope = checked.scope;
    if (loadError) return failScoped(scope, loadError);
    const atMs = currentMs();
    if (!Number.isFinite(atMs)) return failScoped(scope, 'invalid-clock');
    try {
      const routineInfo = await loadRoutineInfo(scope, atMs);
      const lifeInfo = await loadLifeDreams(scope);
      const legacy = await loadLegacy(scope, routineInfo.legacyFallback);
      const workspace = workspaceFor(state, scope);
      const settings = workspace?.settings ?? defaultSleepSettings();
      const sessions = workspace?.sessions ?? [];
      const dreams = workspace?.dreams ?? [];
      const directives = workspace?.directives ?? [];
      const actions = workspace?.actions ?? [];
      const unresolved = findUnresolved(workspace);
      const tonight = nightlyResolution(
        scope, workspace, atMs, undefined,
        routineInfo.timeZone ?? null,
      );
      let tonightView;
      if (tonight.ok) {
        const active = directives.find((item) => item.status === 'active' && item.nightDate === tonight.nightDate) ?? null;
        tonightView = {
          nightDate: tonight.nightDate, timeZone: tonight.timeZone,
          resolutionSource: tonight.resolutionSource, timeZoneSource: tonight.timeZoneSource,
          nightBoundaryHour: SLEEP_DREAM_NIGHT_BOUNDARY_HOUR,
          ...(tonight.sessionId ? { sessionId: tonight.sessionId } : {}),
          suppressionActive: Boolean(active), directiveId: active?.id ?? null,
          dreamRecordingAllowed: dreamRecordingAllowed(scope, atMs),
        };
      } else {
        tonightView = { ok: false, code: tonight.code };
      }
      const currentSession = publicSession(unresolved);
      const sessionsView = sessions.map(publicSession);
      const savedDreams = dreams.map(publicDream);
      return {
        ...okScoped(scope),
        sleepTrackingEnabled: settings.sleepTrackingEnabled,
        settings: cloneJson(settings),
        currentSession,
        sessions: sessionsView,
        sleepState: {
          trackingEnabled: settings.sleepTrackingEnabled,
          currentSession,
          sessions: sessionsView,
        },
        dreams: savedDreams,
        savedDreams,
        lifeDreams: lifeInfo.dreams,
        lifeDreamsStatus: lifeInfo.status,
        routineReference: routineInfo.reference,
        legacy,
        directives: directives.map(publicDirective),
        activeSuppressions: directives.filter((item) => item.status === 'active').map(publicDirective),
        tonight: tonightView,
        actions: actions.map(actionSummary),
      };
    } catch {
      return failScoped(scope, 'internal-error');
    }
  }

  async function preview(scopeInput, action, inputArg = {}) {
    return enqueue(async () => {
      const checked = normalizeScope(scopeInput, enforceOwner);
      if (!checked.ok) return checked;
      const scope = checked.scope;
      try {
        if (loadError) return failScoped(scope, loadError);
        const ownerless = ownerlessReviewFailure(scope);
        if (ownerless) return ownerless;
        if (typeof action !== 'string' || !ACTION_SET.has(action)) return failScoped(scope, 'invalid-action');
        if (inputArg === null || inputArg === undefined) inputArg = {};
        if (!isRecord(inputArg)) return failScoped(scope, 'invalid-input');
        if (hasOwn(inputArg, 'subject') && inputArg.subject !== undefined
          && inputArg.subject !== SLEEP_DREAM_SUBJECT) {
          return failScoped(scope, 'unsupported-subject');
        }
        const nowMs = currentMs();
        if (!Number.isFinite(nowMs)) return failScoped(scope, 'invalid-clock');
        prunePreviews(nowMs);
        const actionId = allocateActionId();
        const plan = await buildPlan(scope, action, inputArg, actionId, nowMs);
        if (!plan.ok) return { ...plan, ...scopeContext(scope) };
        const previewId = allocatePreviewId();
        if (!previewId) return failScoped(scope, 'preview-id-unavailable');
        const expiresAtUtcMs = nowMs + PREVIEW_TTL_MS;
        const confirmationToken = randomBytes(24).toString('base64url');
        const baseWorkspaceRevision = workspaceFor(state, scope)?.revision ?? 0;
        const pending = {
          previewId, confirmationToken, action, actionId, createdAtUtcMs: nowMs,
          expiresAtUtcMs, baseStateRevision: state.revision, baseWorkspaceRevision,
          scope: cloneJson(scope), plan,
        };
        previews.set(previewId, pending);
        const responsePreview = {
          action,
          before: cloneJson(plan.previewBefore ?? null),
          after: cloneJson(plan.previewAfter ?? null),
          diff: diffValues(plan.previewBefore ?? null, plan.previewAfter ?? null),
          warnings: [...(plan.warnings ?? [])],
          ...(plan.previewExtra ? cloneJson(plan.previewExtra) : {}),
          baseRevision: state.revision,
          baseWorkspaceRevision,
        };
        return {
          ok: true, previewId, confirmationToken,
          expiresAt: expiresAtUtcMs, expiresAtUtcMs,
          expiresAtIso: new Date(expiresAtUtcMs).toISOString(),
          action, ...scopeContext(scope), ...(plan.topLevel ? cloneJson(plan.topLevel) : {}),
          preview: responsePreview,
        };
      } catch {
        return failScoped(scope, 'internal-error');
      }
    });
  }

  async function apply(scopeInput, previewId, options = {}) {
    return enqueue(async () => {
      const checked = normalizeScope(scopeInput, enforceOwner);
      if (!checked.ok) return checked;
      const scope = checked.scope;
      try {
        if (loadError) return failScoped(scope, loadError);
        const ownerless = ownerlessReviewFailure(scope);
        if (ownerless) return ownerless;
        if (!isRecord(options) || options.confirm !== true) return failScoped(scope, 'confirmation-required');
        if (typeof previewId !== 'string' || !previews.has(previewId)) return failScoped(scope, 'preview-not-found');
        const pending = previews.get(previewId);
        if (pending.scope.workspaceId !== scope.workspaceId
          || pending.scope.contextAudience !== scope.contextAudience
          || (pending.scope.ownerId ?? null) !== (scope.ownerId ?? null)) {
          return failScoped(scope, 'preview-scope-mismatch');
        }
        if (enforceOwner
          && (pending.scope.ownerBindingRevision ?? null) !== (scope.ownerBindingRevision ?? null)) {
          previews.delete(previewId);
          return failScoped(scope, 'binding-changed');
        }
        const nowMs = currentMs();
        if (!Number.isFinite(nowMs)) return failScoped(scope, 'invalid-clock');
        if (pending.expiresAtUtcMs <= nowMs) {
          previews.delete(previewId);
          return failScoped(scope, 'preview-expired');
        }
        if (pending.confirmationToken !== options.confirmationToken) {
          return failScoped(scope, 'confirmation-token-invalid');
        }
        const currentWorkspace = workspaceFor(state, scope);
        if ((currentWorkspace?.revision ?? 0) !== pending.baseWorkspaceRevision) {
          previews.delete(previewId);
          return failScoped(scope, 'preview-stale', { requiresRepreview: true });
        }
        const plan = bindCreatedProvenance(cloneJson(pending.plan), scope);
        if (plan.sourceKind === 'life') {
          const life = await loadLifeDreams(scope);
          const source = life.status.available && plan.previewExtra?.lifeDream
            ? life.dreams.find((item) => item.id === plan.previewExtra.lifeDream.id) ?? null : null;
          if (!source || !plan.sourceFingerprint || hashValue(source) !== plan.sourceFingerprint) {
            previews.delete(previewId);
            return failScoped(scope, 'preview-stale', { requiresRepreview: true, reason: 'life-dream-source-changed' });
          }
        } else if (plan.sourceKind === 'routine') {
          const routine = await loadRoutineInfo(scope, nowMs);
          if (!routine.fingerprint || routine.fingerprint !== plan.sourceFingerprint) {
            previews.delete(previewId);
            return failScoped(scope, 'preview-stale', { requiresRepreview: true, reason: 'routine-source-changed' });
          }
        }
        const afterReadWorkspace = workspaceFor(state, scope);
        if ((afterReadWorkspace?.revision ?? 0) !== pending.baseWorkspaceRevision) {
          previews.delete(previewId);
          return failScoped(scope, 'preview-stale', { requiresRepreview: true });
        }
        const beforeRevision = state.revision;
        const next = cloneJson(state);
        const workspace = ensureWorkspace(next, scope, nowMs);
        const changed = applyChanges(workspace, plan.changes);
        if (!changed.ok) {
          previews.delete(previewId);
          return { ...changed, ...scopeContext(scope) };
        }
        workspace.revision += 1;
        workspace.updatedAtUtcMs = nowMs;
        next.revision = beforeRevision + 1;
        const actionRecord = {
          actionId: plan.actionId, action: plan.action,
          ...(enforceOwner && scope.ownerId ? { ownerId: scope.ownerId } : {}),
          scope: cloneJson(scope), workspaceId: scope.workspaceId,
          contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE, originSessionId: scope.sessionId,
          createdAtUtcMs: plan.createdAtUtcMs, appliedAtUtcMs: nowMs,
          status: 'applied', target: cloneJson(plan.target),
          beforeRevision, afterRevision: beforeRevision + 1,
          before: cloneJson(plan.actionBefore ?? null),
          after: cloneJson(plan.actionAfter ?? null),
          undo: cloneJson(plan.undo), result: cloneJson(plan.result ?? null),
          undoneAtUtcMs: null,
        };
        workspace.actions.push(actionRecord);
        const saved = saveState(next);
        if (!saved.ok) return { ...saved, ...scopeContext(scope) };
        previews.delete(previewId);
        const verification = verifyEffect(workspace, actionRecord);
        return {
          ...okScoped(scope),
          applied: true, actionId: plan.actionId, action: plan.action,
          previewId, result: cloneJson(plan.result ?? null),
          readBack: verification.ok === true && verification.verified === true,
          verified: verification.ok === true && verification.verified === true,
          undoAvailable: plan.undo.kind !== 'none',
          ...(verification.ok ? {} : { verification }),
        };
      } catch {
        return failScoped(scope, 'internal-error');
      }
    });
  }

  function cancelPreview(scopeInput, previewId) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) return checked;
    const scope = checked.scope;
    if (loadError) return failScoped(scope, loadError);
    const ownerless = ownerlessReviewFailure(scope);
    if (ownerless) return ownerless;
    const pending = previews.get(previewId);
    if (!pending) return failScoped(scope, 'preview-not-found');
    if (pending.scope.workspaceId !== scope.workspaceId
      || pending.scope.contextAudience !== scope.contextAudience
      || (pending.scope.ownerId ?? null) !== (scope.ownerId ?? null)) {
      return failScoped(scope, 'preview-scope-mismatch');
    }
    if (enforceOwner
      && (pending.scope.ownerBindingRevision ?? null) !== (scope.ownerBindingRevision ?? null)) {
      previews.delete(previewId);
      return failScoped(scope, 'binding-changed');
    }
    if (pending.expiresAtUtcMs <= currentMs()) {
      previews.delete(previewId);
      return failScoped(scope, 'preview-expired');
    }
    previews.delete(previewId);
    return okScoped(scope, { cancelled: true, previewId });
  }

  async function undo(scopeInput, actionId, options = {}) {
    return enqueue(async () => {
      const checked = normalizeScope(scopeInput, enforceOwner);
      if (!checked.ok) return checked;
      const scope = checked.scope;
      try {
        if (loadError) return failScoped(scope, loadError);
        const ownerless = ownerlessReviewFailure(scope);
        if (ownerless) return ownerless;
        if (!isRecord(options) || options.confirm !== true) return failScoped(scope, 'confirmation-required');
        if (typeof actionId !== 'string' || !actionId.trim()) return failScoped(scope, 'action-not-found');
        const workspace = workspaceFor(state, scope);
        const action = workspace?.actions?.find((item) => item.actionId === actionId.trim()) ?? null;
        if (!action) return failScoped(scope, 'action-not-found');
        if (action.status === 'undone') return failScoped(scope, 'action-already-undone', { action: action.action });
        if (action.undo.kind === 'none') {
          return failScoped(scope, 'undo-unavailable', {
            action: action.action,
            reason: action.undo.reason ?? null,
          });
        }
        const nowMs = currentMs();
        if (!Number.isFinite(nowMs)) return failScoped(scope, 'invalid-clock');
        const beforeRevision = state.revision;
        const next = cloneJson(state);
        const workspaceDraft = workspaceFor(next, scope);
        if (!workspaceDraft) return failScoped(scope, 'action-effect-missing');
        const actionDraft = workspaceDraft.actions.find((item) => item.actionId === action.actionId);
        const reverted = undoEffect(workspaceDraft, actionDraft, nowMs);
        if (!reverted.ok) return { ...reverted, ...scopeContext(scope), action: action.action };
        actionDraft.status = 'undone';
        actionDraft.undoneAtUtcMs = nowMs;
        workspaceDraft.revision += 1;
        workspaceDraft.updatedAtUtcMs = nowMs;
        next.revision = beforeRevision + 1;
        const saved = saveState(next);
        if (!saved.ok) return { ...saved, ...scopeContext(scope) };
        return {
          ...okScoped(scope), undone: true, actionId: action.actionId, action: action.action,
          undoAvailable: false,
        };
      } catch {
        return failScoped(scope, 'internal-error');
      }
    });
  }

  function verify(scopeInput, actionId) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) return checked;
    const scope = checked.scope;
    if (loadError) return failScoped(scope, loadError);
    const ownerless = ownerlessReviewFailure(scope);
    if (ownerless) return ownerless;
    if (typeof actionId !== 'string' || !actionId.trim()) return failScoped(scope, 'action-not-found');
    const workspace = workspaceFor(state, scope);
    const action = workspace?.actions?.find((item) => item.actionId === actionId.trim()) ?? null;
    if (!action) return failScoped(scope, 'action-not-found');
    if (action.status === 'undone') {
      return failScoped(scope, 'action-undone', { actionId: action.actionId, action: action.action });
    }
    const checkedEffect = verifyEffect(workspace, action);
    if (!checkedEffect.ok) {
      return { ...checkedEffect, ...scopeContext(scope), actionId: action.actionId, action: action.action };
    }
    return {
      ...okScoped(scope), verified: true, actionId: action.actionId, action: action.action,
    };
  }

  function exportScope(scopeInput) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) return checked;
    const scope = checked.scope;
    if (loadError) return failScoped(scope, loadError);
    const workspace = workspaceFor(state, scope);
    const settings = workspace?.settings ?? defaultSleepSettings();
    const nowMs = currentMs();
    if (!Number.isFinite(nowMs)) return failScoped(scope, 'invalid-clock');
    const bundle = {
      format: SLEEP_DREAM_EXPORT_FORMAT,
      schemaVersion: enforceOwner && scope.ownerId
        ? SLEEP_DREAM_OWNED_EXPORT_VERSION : SLEEP_DREAM_EXPORT_VERSION,
      exportedAtUtcMs: nowMs,
      workspaceId: scope.workspaceId,
      ...(enforceOwner && scope.ownerId ? { ownerId: scope.ownerId } : {}),
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
      revision: state.revision,
      workspaceRevision: workspace?.revision ?? 0,
      sleepTrackingEnabled: settings.sleepTrackingEnabled,
      settings: { sleepTrackingEnabled: settings.sleepTrackingEnabled },
      sessions: cloneJson(workspace?.sessions ?? []),
      dreams: cloneJson(workspace?.dreams ?? []),
      directives: cloneJson(workspace?.directives ?? []),
    };
    return {
      ...okScoped(scope),
      bundle,
      exportedAtUtcMs: nowMs,
      counts: {
        sessions: bundle.sessions.length, dreams: bundle.dreams.length,
        directives: bundle.directives.length,
      },
    };
  }

  async function previewImport(scopeInput, bundle) {
    return await preview(scopeInput, 'import', { bundle });
  }

  async function applyImport(scopeInput, previewId, options = {}) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) return checked;
    const pending = previews.get(previewId);
    if (pending && pending.action !== 'import') return failScoped(checked.scope, 'preview-not-import');
    return await apply(scopeInput, previewId, options);
  }

  function dreamSuppressionState(scopeInput, atUtcMs) {
    const checked = normalizeScope(scopeInput, enforceOwner);
    if (!checked.ok) {
      return { ok: false, allowed: false, reason: typeof checked.code === 'string' ? checked.code : 'dream-suppression-check-failed' };
    }
    if (loadError) return { ok: false, allowed: false, reason: 'dream-suppression-check-failed' };
    const scope = checked.scope;
    if (enforceOwner && !scope.ownerId) {
      return { ok: false, allowed: false, reason: 'legacy-ownerless-read-only' };
    }
    const workspace = workspaceFor(state, scope);
    if (!workspace) return { ok: true, allowed: true };
    const timing = Number.isFinite(atUtcMs) ? Math.trunc(atUtcMs) : currentMs();
    if (!Number.isFinite(timing)) return { ok: false, allowed: false, reason: 'dream-suppression-check-failed' };
    const unresolved = findUnresolved(workspace);
    if (unresolved) {
      const blocking = workspace.directives.find((directive) => directive.status === 'active'
        && directive.nightDate === unresolved.nightDate) ?? null;
      return blocking
        ? { ok: true, allowed: false, reason: 'dream-suppressed-tonight', directiveId: blocking.id }
        : { ok: true, allowed: true };
    }
    for (const directive of workspace.directives) {
      if (directive.status !== 'active') continue;
      if (nightDateFor(timing, directive.timeZone) === directive.nightDate) {
        return { ok: true, allowed: false, reason: 'dream-suppressed-tonight', directiveId: directive.id };
      }
    }
    return { ok: true, allowed: true };
  }

  function dreamRecordingAllowed(scopeInput, atUtcMs) {
    // The documented predicate form is (scope, atUtcMs) -> boolean. For
    // compatibility with the life hook shape, a single object carrying the
    // scope plus atUtcMs returns the structured { ok, allowed, reason? } result.
    const hookStyle = arguments.length === 1 && isRecord(scopeInput) && hasOwn(scopeInput, 'atUtcMs');
    if (hookStyle) {
      return dreamSuppressionState({
        workspaceId: scopeInput.workspaceId, sessionId: scopeInput.sessionId,
        contextAudience: scopeInput.contextAudience,
        ...(hasOwn(scopeInput, 'ownerId') ? { ownerId: scopeInput.ownerId } : {}),
        ...(scopeInput.ownerReview === true ? { ownerReview: true } : {}),
      }, scopeInput.atUtcMs);
    }
    return dreamSuppressionState(scopeInput, atUtcMs).allowed === true;
  }

  /**
   * Adapter for the autonomous-life `canRecordDream` hook. That hook passes one
   * object containing the scope plus `atUtcMs` and expects
   * `{ ok, allowed, reason? }`.
   */
  function canRecordDream(request) {
    if (!isRecord(request)) return { ok: false, allowed: false, reason: 'dream-suppression-check-failed' };
    return dreamSuppressionState({
      workspaceId: request.workspaceId, sessionId: request.sessionId,
      contextAudience: request.contextAudience,
      ...(hasOwn(request, 'ownerId') ? { ownerId: request.ownerId } : {}),
      ...(request.ownerReview === true ? { ownerReview: true } : {}),
    }, request.atUtcMs);
  }

  // -----------------------------------------------------------------------
  // 4.20 W1: owner-initiated claim of an ownerless legacy workspace.
  //
  // A whole workspace (settings, sessions, dreams, directives, actions) is
  // the smallest safe unit. Claiming only assigns ownerId to the workspace and
  // to its action provenance records; every other field, id and timestamp is
  // left untouched, and the file is saved through saveState() so the owned
  // schema version (v2) is written as the downgrade barrier.
  // -----------------------------------------------------------------------
  function ownershipDigestOfWorkspace(workspace) {
    const copy = cloneJson(workspace);
    delete copy.ownerId;
    // The claim bumps workspace.revision; the digest covers everything else
    // so it stays stable across the ownership write and changes on any
    // independent edit.
    delete copy.revision;
    if (Array.isArray(copy.actions)) {
      for (const action of copy.actions) if (isRecord(action)) delete action.ownerId;
    }
    // Loading a stored workspace rehydrates an unresolved sleep session's
    // runtime status from 'open' to 'needs-confirmation'. Both statuses
    // describe the same persisted, un-ended session; normalization is a
    // runtime representation change, not a user edit. Fold them together for
    // the ownership digest so the claim-time digest stays identical across a
    // reload. Real edits (waking/closing, changed times, added or removed
    // records, ...) still change the digest.
    if (Array.isArray(copy.sessions)) {
      for (const session of copy.sessions) {
        if (isRecord(session) && session.status === 'needs-confirmation') session.status = 'open';
      }
    }
    return hashValue(copy);
  }
  function legacyWorkspaceSummary(workspace) {
    return {
      workspaceId: workspace.workspaceId,
      ownerId: ownerWorkspaceId(workspace),
      revision: workspace.revision,
      digest: ownershipDigestOfWorkspace(workspace),
      createdAtUtcMs: workspace.createdAtUtcMs,
      updatedAtUtcMs: workspace.updatedAtUtcMs,
      settings: cloneJson(workspace.settings),
      counts: {
        sessions: workspace.sessions.length, dreams: workspace.dreams.length,
        directives: workspace.directives.length, actions: workspace.actions.length,
      },
      sessions: cloneJson(workspace.sessions),
      dreams: cloneJson(workspace.dreams),
      directives: cloneJson(workspace.directives),
      actions: cloneJson(workspace.actions),
    };
  }
  function normalizeWorkspaceClaimInput(input, { withOwnerId }) {
    if (!isRecord(input)) return failure('invalid-input');
    const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
    if (!workspaceId || workspaceId.length > SLEEP_DREAM_LIMITS.sourceText) return failure('workspace-required');
    let ownerId = null;
    if (withOwnerId) {
      const rawOwner = input.ownerId;
      if (typeof rawOwner !== 'string' || !rawOwner.trim() || rawOwner.trim().length > SLEEP_DREAM_LIMITS.sourceText) {
        return failure('invalid-owner');
      }
      ownerId = rawOwner.trim();
    }
    const expected = input.expected;
    if (!isRecord(expected) || !Number.isInteger(expected.revision) || expected.revision < 0
      || typeof expected.digest !== 'string' || !expected.digest) return failure('expected-required');
    const actor = typeof input.actor === 'string' && input.actor.trim() ? input.actor.trim().slice(0, 64) : 'owner';
    const batchId = typeof input.batchId === 'string' && input.batchId.trim() ? input.batchId.trim().slice(0, 200) : null;
    return { ok: true, workspaceId, ownerId, expected: { revision: expected.revision, digest: expected.digest }, actor, batchId };
  }
  function ownerlessWorkspaces(input = {}) {
    if (loadError) return failure(loadError);
    if (!isRecord(input)) return failure('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      const text = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
      if (!text || text.length > SLEEP_DREAM_LIMITS.sourceText) return failure('workspace-required');
      workspaceId = text;
    }
    const workspaces = [];
    const owned = [];
    for (const workspace of state.workspaces) {
      if (workspaceId && workspace.workspaceId !== workspaceId) continue;
      const summary = legacyWorkspaceSummary(workspace);
      if (summary.ownerId === null) workspaces.push({ ...summary, claimable: true, reason: null, expected: { revision: summary.revision, digest: summary.digest } });
      else owned.push({ workspaceId: summary.workspaceId, ownerId: summary.ownerId, revision: summary.revision, digest: summary.digest });
    }
    return { ok: true, revision: state.revision, workspaces, owned };
  }
  async function claimOwnerlessWorkspace(input = {}) {
    return enqueue(async () => {
      try {
        if (loadError) return failure(loadError);
        const checked = normalizeWorkspaceClaimInput(input, { withOwnerId: true });
        if (!checked.ok) return checked;
        const { workspaceId, ownerId, expected, actor, batchId } = checked;
        const legacy = state.workspaces.find((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === null) ?? null;
        if (!legacy) {
          return state.workspaces.some((workspace) => workspace.workspaceId === workspaceId)
            ? failure('already-owned') : failure('workspace-not-found');
        }
        const targetExists = state.workspaces.some((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === ownerId);
        if (targetExists) return failure('target-workspace-exists');
        if (legacy.revision !== expected.revision || ownershipDigestOfWorkspace(legacy) !== expected.digest) {
          return failure('record-changed', { current: { revision: legacy.revision, digest: ownershipDigestOfWorkspace(legacy) } });
        }
        const next = cloneJson(state);
        const target = next.workspaces.find((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === null);
        target.ownerId = ownerId;
        for (const action of target.actions) action.ownerId = ownerId;
        target.revision += 1;
        next.revision = state.revision + 1;
        next.schemaVersion = SLEEP_DREAM_OWNED_SCHEMA_VERSION;
        const saved = saveState(next);
        if (!saved.ok) return saved;
        const after = { revision: target.revision, digest: ownershipDigestOfWorkspace(target) };
        return {
          ok: true, workspaceId, ownerId, revision: next.revision, stateRevision: next.revision,
          workspaceRevision: target.revision, expected: after, actor,
          ...(batchId ? { batchId } : {}), preserved: true,
        };
      } catch { return failure('internal-error'); }
    });
  }
  async function undoClaimOwnerlessWorkspace(input = {}) {
    return enqueue(async () => {
      try {
        if (loadError) return failure(loadError);
        const checked = normalizeWorkspaceClaimInput(input, { withOwnerId: true });
        if (!checked.ok) return checked;
        const { workspaceId, ownerId, expected, actor, batchId } = checked;
        const target = state.workspaces.find((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === ownerId) ?? null;
        if (!target) {
          if (state.workspaces.some((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === null)) {
            return failure('already-undone');
          }
          return state.workspaces.some((workspace) => workspace.workspaceId === workspaceId)
            ? failure('owner-changed') : failure('workspace-not-found');
        }
        if (target.revision !== expected.revision || ownershipDigestOfWorkspace(target) !== expected.digest) {
          return failure('edited-after-claim', { current: { revision: target.revision, digest: ownershipDigestOfWorkspace(target) } });
        }
        const next = cloneJson(state);
        const draft = next.workspaces.find((workspace) => workspace.workspaceId === workspaceId && ownerWorkspaceId(workspace) === ownerId);
        delete draft.ownerId;
        for (const action of draft.actions) delete action.ownerId;
        draft.revision += 1;
        next.revision = state.revision + 1;
        next.schemaVersion = SLEEP_DREAM_OWNED_SCHEMA_VERSION;
        const saved = saveState(next);
        if (!saved.ok) return saved;
        return {
          ok: true, workspaceId, ownerId: null, revision: next.revision, stateRevision: next.revision,
          workspaceRevision: draft.revision,
          expected: { revision: draft.revision, digest: ownershipDigestOfWorkspace(draft) },
          actor, ...(batchId ? { batchId } : {}),
        };
      } catch { return failure('internal-error'); }
    });
  }

  return {
    statePath: absolute,
    ownerIsolation: enforceOwner,
    view,
    preview,
    apply,
    cancelPreview,
    undo,
    verify,
    exportScope,
    previewImport,
    applyImport,
    dreamRecordingAllowed,
    canRecordDream,
    ownerlessWorkspaces,
    claimOwnerlessWorkspace,
    undoClaimOwnerlessWorkspace,
  };
}
