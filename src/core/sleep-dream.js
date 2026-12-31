/**
 * Module B — sleep and dream record rules (4.13.0).
 *
 * Pure validation, normalization and time-zone helpers. No file, network,
 * model, scheduler or other module access. Host state is owned by
 * src/host/sleep-dream-service.js.
 */
import {
  addLocalDays, formatLocalDateTime, isValidTimeZone, localDateOf,
} from './rhythm-window.js';

export const SLEEP_DREAM_SCHEMA_VERSION = 1;
/** R1 owner-scoped state schema. Readers accept 1 (legacy) and 2; 4.18 rejects 2. */
export const SLEEP_DREAM_OWNED_SCHEMA_VERSION = 2;
export const SLEEP_DREAM_EXPORT_FORMAT = 'soulheart-sleep-dream-export';
export const SLEEP_DREAM_EXPORT_VERSION = 1;
/** R1 owned export version. Export version 2 always names its fish ownerId. */
export const SLEEP_DREAM_OWNED_EXPORT_VERSION = 2;
export const SLEEP_DREAM_SUBJECT = 'agent';
export const SLEEP_DREAM_CONTEXT_AUDIENCE = 'owner';
export const SLEEP_DREAM_NIGHT_BOUNDARY_HOUR = 6;
export const SLEEP_DREAM_PREVIEW_TTL_MS = 10 * 60 * 1000;

export const SLEEP_DREAM_ACTIONS = Object.freeze([
  'start-sleep', 'wake-sleep', 'correct-sleep', 'set-sleep-enabled',
  'suppress-night', 'unsuppress-night',
  'save-dream', 'save-life-dream', 'correct-dream', 'archive-dream',
  'restore-dream', 'prepare-share-draft', 'import',
]);

export const SLEEP_DREAM_DREAM_ACTIONS = Object.freeze([
  'save-dream', 'save-life-dream', 'correct-dream', 'archive-dream',
  'restore-dream', 'prepare-share-draft',
]);

export const SLEEP_DREAM_LIMITS = Object.freeze({
  dreamText: 100_000,
  shareDraftText: 100_000,
  qualityText: 500,
  wakeFeelingText: 2_000,
  reason: 1_000,
  sourceText: 500,
});

const ACTION_TARGET_TYPES = Object.freeze(['session', 'dream', 'directive', 'settings', 'import']);
const UNDO_KINDS = Object.freeze([
  'none', 'dream-create', 'dream-replace', 'settings',
  'directive-create', 'directive-replace', 'import',
]);
const DREAM_STATUSES = Object.freeze(['active', 'archived']);
const SESSION_STATUSES = Object.freeze(['open', 'closed', 'needs-confirmation']);
const DIRECTIVE_STATUSES = Object.freeze(['active', 'undone']);

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map((item) => canonicalValue(item === undefined ? null : item));
  if (isRecord(value)) {
    const output = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) output[key] = canonicalValue(value[key]);
    }
    return output;
  }
  return value;
}

/** Stable JSON string for equality/fingerprinting; object key order never matters. */
export function stableStringify(value) {
  return JSON.stringify(canonicalValue(value));
}

export function isDateString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && addLocalDays(value, 0) === value;
}

function finiteInteger(value) {
  return Number.isInteger(value) && Number.isFinite(value) && Math.abs(value) <= 8_640_000_000_000_000;
}

function optionalInteger(value) {
  return value === null || value === undefined || finiteInteger(value);
}

function nonEmptyText(value, max = 10_000) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function optionalText(value, max = 1_000) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false, code: 'invalid-text' };
  const text = value.trim();
  if (!text) return { ok: true, value: null };
  if (text.length > max) return { ok: false, code: 'text-too-long' };
  return { ok: true, value: text };
}

/**
 * Stable fish ownerId. Absent/null/blank means the record is ownerless
 * (legacy workspace-scoped data); anything else must be a bounded identifier.
 */
function optionalOwnerId(value) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const text = value.trim();
  if (!text) return { ok: true, value: null };
  if (text.length > SLEEP_DREAM_LIMITS.sourceText) return { ok: false };
  return { ok: true, value: text };
}

function requiredText(value, max, code) {
  if (typeof value !== 'string') return { ok: false, code };
  const text = value.trim();
  if (!text || text.length > max) return { ok: false, code };
  return { ok: true, value: text };
}

/**
 * Subjective quality/feeling: absent is null. A present text must be non-empty;
 * a present number must be positive (never 0).
 */
export function normalizeOptionalMeasure(value, maxText, code = 'invalid-measure') {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text || text.length > maxText) return { ok: false, code };
    return { ok: true, value: text };
  }
  if (typeof value === 'number') {
    if (Number.isFinite(value) && value > 0) return { ok: true, value };
    return { ok: false, code };
  }
  return { ok: false, code };
}

/** Local hour (0–23) of an instant in an IANA time zone. */
export function localHourOf(utcMs, timeZone) {
  if (!finiteInteger(utcMs) || !isValidTimeZone(timeZone)) return null;
  const formatted = formatLocalDateTime(utcMs, timeZone, { seconds: true });
  if (typeof formatted !== 'string' || formatted.length < 13) return null;
  const hour = Number(formatted.slice(11, 13));
  return Number.isInteger(hour) ? hour : null;
}

/**
 * "Night" starts on the previous local calendar date before 06:00, otherwise
 * on the current local date. The result is a local calendar date, not an
 * identity/sort key for records.
 */
export function nightDateFor(utcMs, timeZone) {
  if (!finiteInteger(utcMs) || !isValidTimeZone(timeZone)) return null;
  const localDate = localDateOf(utcMs, timeZone);
  const hour = localHourOf(utcMs, timeZone);
  if (!isDateString(localDate) || hour === null) return null;
  return hour < SLEEP_DREAM_NIGHT_BOUNDARY_HOUR ? addLocalDays(localDate, -1) : localDate;
}

export function defaultSleepSettings() {
  return { sleepTrackingEnabled: true, updatedAtUtcMs: null, updatedByActionId: null };
}

export function emptySleepDreamState() {
  return { schemaVersion: SLEEP_DREAM_SCHEMA_VERSION, revision: 0, workspaces: [] };
}

export function createSleepDreamWorkspace(workspaceId, nowMs, ownerId = null) {
  return {
    workspaceId,
    ...(typeof ownerId === 'string' && ownerId.trim() ? { ownerId: ownerId.trim() } : {}),
    contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
    revision: 0,
    createdAtUtcMs: nowMs,
    updatedAtUtcMs: nowMs,
    settings: defaultSleepSettings(),
    sessions: [],
    dreams: [],
    directives: [],
    actions: [],
  };
}

function normalizeSettingsValue(raw) {
  if (!isRecord(raw) || typeof raw.sleepTrackingEnabled !== 'boolean') return null;
  if (!optionalInteger(raw.updatedAtUtcMs)) return null;
  if (raw.updatedByActionId !== null && raw.updatedByActionId !== undefined
    && (typeof raw.updatedByActionId !== 'string' || !raw.updatedByActionId.trim())) return null;
  return {
    sleepTrackingEnabled: raw.sleepTrackingEnabled,
    updatedAtUtcMs: raw.updatedAtUtcMs ?? null,
    updatedByActionId: raw.updatedByActionId ?? null,
  };
}

export function normalizeSettings(raw) {
  const normalized = normalizeSettingsValue(raw);
  return normalized === null
    ? { ok: false, code: 'invalid-sleep-settings' }
    : { ok: true, value: normalized };
}

function normalizeManualSource() {
  return {
    kind: 'manual', module: null, id: null, capturedAtUtcMs: null,
    originalSourceKind: null, atUtcMs: null, createdAtUtcMs: null,
    basedOnNoteId: null, basedOnTopic: null,
  };
}

function normalizeSource(raw) {
  if (!isRecord(raw) || !['manual', 'life-simulated-dream'].includes(raw.kind)) return null;
  if (raw.kind === 'manual') return normalizeManualSource();
  if (raw.module !== undefined && raw.module !== null && raw.module !== 'life') return null;
  if (!nonEmptyText(raw.id, SLEEP_DREAM_LIMITS.sourceText)) return null;
  if (!optionalInteger(raw.capturedAtUtcMs) || !optionalInteger(raw.atUtcMs) || !optionalInteger(raw.createdAtUtcMs)) return null;
  const originalSourceKind = optionalText(raw.originalSourceKind, SLEEP_DREAM_LIMITS.sourceText);
  const basedOnNoteId = optionalText(raw.basedOnNoteId, SLEEP_DREAM_LIMITS.sourceText);
  const basedOnTopic = optionalText(raw.basedOnTopic, SLEEP_DREAM_LIMITS.sourceText);
  if (!originalSourceKind.ok || !basedOnNoteId.ok || !basedOnTopic.ok) return null;
  return {
    kind: 'life-simulated-dream', module: 'life', id: raw.id.trim(),
    capturedAtUtcMs: raw.capturedAtUtcMs ?? null,
    originalSourceKind: originalSourceKind.value,
    atUtcMs: raw.atUtcMs ?? null,
    createdAtUtcMs: raw.createdAtUtcMs ?? null,
    basedOnNoteId: basedOnNoteId.value,
    basedOnTopic: basedOnTopic.value,
  };
}

function normalizeShareDraft(raw) {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (!isRecord(raw) || raw.kind !== 'dream-share-draft' || raw.isDream !== true || raw.contentIsReality !== false) {
    return { ok: false, code: 'invalid-share-draft' };
  }
  const text = requiredText(raw.text, SLEEP_DREAM_LIMITS.shareDraftText, 'invalid-share-draft');
  if (!text.ok || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.updatedAtUtcMs)
    || !nonEmptyText(raw.actionId, SLEEP_DREAM_LIMITS.sourceText)) return { ok: false, code: 'invalid-share-draft' };
  return {
    ok: true,
    value: {
      kind: 'dream-share-draft', isDream: true, contentIsReality: false,
      text: text.value, createdAtUtcMs: raw.createdAtUtcMs, updatedAtUtcMs: raw.updatedAtUtcMs,
      actionId: raw.actionId.trim(),
    },
  };
}

function normalizeDreamRevision(raw) {
  if (!isRecord(raw)) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 1 || !finiteInteger(raw.atUtcMs)
    || !SLEEP_DREAM_DREAM_ACTIONS.includes(raw.action)
    || !nonEmptyText(raw.actionId, SLEEP_DREAM_LIMITS.sourceText)
    || typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > SLEEP_DREAM_LIMITS.dreamText
    || !optionalInteger(raw.sourceTimeUtcMs) || !DREAM_STATUSES.includes(raw.status)) return null;
  const reason = optionalText(raw.reason, SLEEP_DREAM_LIMITS.reason);
  if (!reason.ok || raw.actor !== 'user') return null;
  return {
    revision: raw.revision, atUtcMs: raw.atUtcMs, action: raw.action, actionId: raw.actionId.trim(),
    text: raw.text, sourceTimeUtcMs: raw.sourceTimeUtcMs ?? null, status: raw.status,
    reason: reason.value, actor: 'user',
  };
}

export function normalizeDreamRecord(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.id, SLEEP_DREAM_LIMITS.sourceText)
    || !nonEmptyText(raw.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.subject !== SLEEP_DREAM_SUBJECT
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !nonEmptyText(raw.originSessionId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.kind !== 'dream' || raw.isDream !== true || raw.fact !== false || raw.contentIsReality !== false
    || typeof raw.simulated !== 'boolean' || typeof raw.imagination !== 'boolean'
    || typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > SLEEP_DREAM_LIMITS.dreamText
    || !DREAM_STATUSES.includes(raw.status)
    || !optionalInteger(raw.sourceTimeUtcMs) || !finiteInteger(raw.recordedAtUtcMs)
    || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.updatedAtUtcMs)
    || !optionalInteger(raw.archivedAtUtcMs)) return { ok: false, code: 'invalid-dream-record' };
  const source = normalizeSource(raw.source);
  const shareDraft = normalizeShareDraft(raw.shareDraft);
  if (!source || !shareDraft.ok) return { ok: false, code: 'invalid-dream-record' };
  if (raw.status === 'archived' ? !finiteInteger(raw.archivedAtUtcMs) : (raw.archivedAtUtcMs ?? null) !== null) {
    return { ok: false, code: 'invalid-dream-record' };
  }
  if (!Number.isInteger(raw.revision) || raw.revision < 1 || !Array.isArray(raw.revisions)
    || raw.revisions.length !== raw.revision) return { ok: false, code: 'invalid-dream-record' };
  const revisions = [];
  for (let index = 0; index < raw.revisions.length; index += 1) {
    const entry = normalizeDreamRevision(raw.revisions[index]);
    if (!entry || entry.revision !== index + 1) return { ok: false, code: 'invalid-dream-record' };
    revisions.push(entry);
  }
  const last = revisions[revisions.length - 1];
  if (last.text !== raw.text || last.sourceTimeUtcMs !== (raw.sourceTimeUtcMs ?? null)
    || last.status !== raw.status) return { ok: false, code: 'invalid-dream-record' };
  return {
    ok: true,
    record: {
      id: raw.id.trim(), workspaceId: raw.workspaceId.trim(), subject: SLEEP_DREAM_SUBJECT,
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE, originSessionId: raw.originSessionId.trim(),
      kind: 'dream', isDream: true, fact: false, contentIsReality: false,
      simulated: raw.simulated, imagination: raw.imagination, text: raw.text,
      status: raw.status, source, sourceTimeUtcMs: raw.sourceTimeUtcMs ?? null,
      recordedAtUtcMs: raw.recordedAtUtcMs, createdAtUtcMs: raw.createdAtUtcMs,
      updatedAtUtcMs: raw.updatedAtUtcMs, archivedAtUtcMs: raw.archivedAtUtcMs ?? null,
      revision: raw.revision, revisions, shareDraft: shareDraft.value,
    },
  };
}

function normalizeCorrection(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.actionId, SLEEP_DREAM_LIMITS.sourceText)
    || !finiteInteger(raw.atUtcMs) || !Array.isArray(raw.changes) || raw.changes.length === 0) return null;
  const changes = [];
  for (const change of raw.changes) {
    if (!isRecord(change) || !nonEmptyText(change.field, SLEEP_DREAM_LIMITS.sourceText)) return null;
    changes.push({ field: change.field, before: cloneJson(change.before ?? null), after: cloneJson(change.after ?? null) });
  }
  const reason = optionalText(raw.reason, SLEEP_DREAM_LIMITS.reason);
  if (!reason.ok) return null;
  return {
    actionId: raw.actionId.trim(), atUtcMs: raw.atUtcMs, changes, reason: reason.value,
  };
}

export function normalizeSessionRecord(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.id, SLEEP_DREAM_LIMITS.sourceText)
    || !nonEmptyText(raw.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.subject !== SLEEP_DREAM_SUBJECT
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !nonEmptyText(raw.originSessionId, SLEEP_DREAM_LIMITS.sourceText)
    || !SESSION_STATUSES.includes(raw.status)
    || !finiteInteger(raw.startedAtUtcMs) || !isValidTimeZone(raw.startTimeZone)
    || !isDateString(raw.nightDate) || !optionalInteger(raw.endedAtUtcMs)
    || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.updatedAtUtcMs)
    || !Array.isArray(raw.corrections)) return { ok: false, code: 'invalid-session-record' };
  if (raw.endedAtUtcMs !== null && raw.endedAtUtcMs !== undefined
    && (!finiteInteger(raw.endedAtUtcMs) || raw.endedAtUtcMs <= raw.startedAtUtcMs)) {
    return { ok: false, code: 'invalid-session-record' };
  }
  if (raw.status === 'closed') {
    if (raw.endedAtUtcMs === null || raw.endedAtUtcMs === undefined || !isValidTimeZone(raw.endTimeZone)) {
      return { ok: false, code: 'invalid-session-record' };
    }
  } else if ((raw.endedAtUtcMs ?? null) !== null || raw.endTimeZone !== null) {
    return { ok: false, code: 'invalid-session-record' };
  }
  if (raw.nightDate !== nightDateFor(raw.startedAtUtcMs, raw.startTimeZone)) {
    return { ok: false, code: 'invalid-session-record' };
  }
  const quality = normalizeOptionalMeasure(raw.quality, SLEEP_DREAM_LIMITS.qualityText, 'invalid-sleep-quality');
  const wakeFeeling = normalizeOptionalMeasure(raw.wakeFeeling, SLEEP_DREAM_LIMITS.wakeFeelingText, 'invalid-wake-feeling');
  if (!quality.ok || !wakeFeeling.ok) return { ok: false, code: 'invalid-session-record' };
  const corrections = [];
  for (const correction of raw.corrections) {
    const normalized = normalizeCorrection(correction);
    if (!normalized) return { ok: false, code: 'invalid-session-record' };
    corrections.push(normalized);
  }
  return {
    ok: true,
    record: {
      id: raw.id.trim(), workspaceId: raw.workspaceId.trim(), subject: SLEEP_DREAM_SUBJECT,
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE, originSessionId: raw.originSessionId.trim(),
      status: raw.status, startedAtUtcMs: raw.startedAtUtcMs, startTimeZone: raw.startTimeZone,
      nightDate: raw.nightDate, endedAtUtcMs: raw.endedAtUtcMs ?? null,
      endTimeZone: raw.endTimeZone ?? null, quality: quality.value, wakeFeeling: wakeFeeling.value,
      corrections, createdAtUtcMs: raw.createdAtUtcMs, updatedAtUtcMs: raw.updatedAtUtcMs,
    },
  };
}

export function normalizeDirectiveRecord(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.id, SLEEP_DREAM_LIMITS.sourceText)
    || raw.kind !== 'dream-suppression'
    || !nonEmptyText(raw.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.subject !== SLEEP_DREAM_SUBJECT
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !nonEmptyText(raw.originSessionId, SLEEP_DREAM_LIMITS.sourceText)
    || !isDateString(raw.nightDate) || !isValidTimeZone(raw.timeZone)
    || !DIRECTIVE_STATUSES.includes(raw.status)
    || !nonEmptyText(raw.createdByActionId, SLEEP_DREAM_LIMITS.sourceText)
    || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.updatedAtUtcMs)
    || !optionalInteger(raw.statusChangedAtUtcMs)
    || (raw.statusChangedByActionId !== null && raw.statusChangedByActionId !== undefined
      && !nonEmptyText(raw.statusChangedByActionId, SLEEP_DREAM_LIMITS.sourceText))
    || !['open-session', 'local-clock'].includes(raw.resolutionSource)) {
    return { ok: false, code: 'invalid-directive-record' };
  }
  if (raw.status === 'active') {
    if ((raw.statusChangedAtUtcMs ?? null) !== null || (raw.statusChangedByActionId ?? null) !== null) {
      return { ok: false, code: 'invalid-directive-record' };
    }
  } else if (raw.statusChangedAtUtcMs === null || raw.statusChangedAtUtcMs === undefined) {
    return { ok: false, code: 'invalid-directive-record' };
  }
  return {
    ok: true,
    record: {
      id: raw.id.trim(), kind: 'dream-suppression', workspaceId: raw.workspaceId.trim(),
      subject: SLEEP_DREAM_SUBJECT, contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
      originSessionId: raw.originSessionId.trim(), nightDate: raw.nightDate, timeZone: raw.timeZone,
      status: raw.status, createdByActionId: raw.createdByActionId.trim(),
      createdAtUtcMs: raw.createdAtUtcMs, updatedAtUtcMs: raw.updatedAtUtcMs,
      statusChangedAtUtcMs: raw.statusChangedAtUtcMs ?? null,
      statusChangedByActionId: raw.statusChangedByActionId ?? null,
      resolutionSource: raw.resolutionSource,
    },
  };
}

function normalizeImportUndo(raw) {
  if (!isRecord(raw) || raw.kind !== 'import') return null;
  if (!Array.isArray(raw.created)) return null;
  const created = [];
  for (const entry of raw.created) {
    if (!isRecord(entry) || !['session', 'dream', 'directive'].includes(entry.kind)
      || typeof entry.id !== 'string' || !entry.id.trim()
      || typeof entry.fingerprint !== 'string' || !entry.fingerprint) return null;
    created.push({ kind: entry.kind, id: entry.id.trim(), fingerprint: entry.fingerprint });
  }
  const before = normalizeSettingsValue(raw.beforeSettings);
  const after = normalizeSettingsValue(raw.afterSettings);
  if (!before || !after) return null;
  return {
    kind: 'import', created,
    beforeSettings: before, afterSettings: after,
    settingsChanged: raw.settingsChanged === true,
  };
}

function normalizeActionUndo(raw) {
  if (!isRecord(raw) || !UNDO_KINDS.includes(raw.kind)) return null;
  if (raw.kind === 'import') return normalizeImportUndo(raw);
  const base = { kind: raw.kind };
  if (raw.kind === 'none' && raw.reason !== undefined && raw.reason !== null) {
    if (!nonEmptyText(raw.reason, SLEEP_DREAM_LIMITS.reason)) return null;
    base.reason = raw.reason.trim();
  }
  return base;
}

export function normalizeActionRecord(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.actionId, SLEEP_DREAM_LIMITS.sourceText)
    || !SLEEP_DREAM_ACTIONS.includes(raw.action)
    || !isRecord(raw.scope) || !nonEmptyText(raw.scope.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || !nonEmptyText(raw.scope.sessionId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.scope.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || raw.workspaceId !== raw.scope.workspaceId
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !nonEmptyText(raw.originSessionId, SLEEP_DREAM_LIMITS.sourceText)
    || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.appliedAtUtcMs)
    || !['applied', 'undone'].includes(raw.status)
    || !isRecord(raw.target) || !ACTION_TARGET_TYPES.includes(raw.target.type)
    || (raw.target.id !== null && raw.target.id !== undefined && !nonEmptyText(raw.target.id, SLEEP_DREAM_LIMITS.sourceText))
    || !Number.isInteger(raw.beforeRevision) || raw.beforeRevision < 0
    || !Number.isInteger(raw.afterRevision) || raw.afterRevision !== raw.beforeRevision + 1
    || !optionalInteger(raw.undoneAtUtcMs)) return { ok: false, code: 'invalid-action-record' };
  const owner = optionalOwnerId(raw.ownerId);
  if (!owner.ok) return { ok: false, code: 'invalid-action-record' };
  const undo = normalizeActionUndo(raw.undo);
  if (!undo) return { ok: false, code: 'invalid-action-record' };
  if (raw.status === 'undone' ? !finiteInteger(raw.undoneAtUtcMs) : raw.undoneAtUtcMs !== null) {
    return { ok: false, code: 'invalid-action-record' };
  }
  return {
    ok: true,
    record: {
      actionId: raw.actionId.trim(), action: raw.action,
      ...(owner.value ? { ownerId: owner.value } : {}),
      scope: { workspaceId: raw.scope.workspaceId.trim(), sessionId: raw.scope.sessionId.trim(), contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE },
      workspaceId: raw.workspaceId, contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
      originSessionId: raw.originSessionId.trim(),
      createdAtUtcMs: raw.createdAtUtcMs, appliedAtUtcMs: raw.appliedAtUtcMs,
      status: raw.status, target: { type: raw.target.type, id: raw.target.id ?? null },
      beforeRevision: raw.beforeRevision, afterRevision: raw.afterRevision,
      before: cloneJson(raw.before ?? null), after: cloneJson(raw.after ?? null),
      undo, result: cloneJson(raw.result ?? null), undoneAtUtcMs: raw.undoneAtUtcMs ?? null,
    },
  };
}

function normalizeWorkspaceForValidation(raw) {
  if (!isRecord(raw) || !nonEmptyText(raw.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !Number.isInteger(raw.revision) || raw.revision < 0
    || !finiteInteger(raw.createdAtUtcMs) || !finiteInteger(raw.updatedAtUtcMs)
    || !Array.isArray(raw.sessions) || !Array.isArray(raw.dreams)
    || !Array.isArray(raw.directives) || !Array.isArray(raw.actions)) return null;
  const owner = optionalOwnerId(raw.ownerId);
  if (!owner.ok) return null;
  const settings = normalizeSettingsValue(raw.settings);
  if (!settings) return null;
  const sessionIds = new Set();
  let unresolved = 0;
  for (const session of raw.sessions) {
    const normalized = normalizeSessionRecord(session);
    if (!normalized.ok || normalized.record.workspaceId !== raw.workspaceId
      || sessionIds.has(normalized.record.id)) return null;
    sessionIds.add(normalized.record.id);
    if (normalized.record.status !== 'closed') unresolved += 1;
  }
  if (unresolved > 1) return null;
  const dreamIds = new Set();
  for (const dream of raw.dreams) {
    const normalized = normalizeDreamRecord(dream);
    if (!normalized.ok || normalized.record.workspaceId !== raw.workspaceId
      || dreamIds.has(normalized.record.id)) return null;
    dreamIds.add(normalized.record.id);
  }
  const directiveIds = new Set();
  const activeNights = new Set();
  for (const directive of raw.directives) {
    const normalized = normalizeDirectiveRecord(directive);
    if (!normalized.ok || normalized.record.workspaceId !== raw.workspaceId
      || directiveIds.has(normalized.record.id)) return null;
    directiveIds.add(normalized.record.id);
    if (normalized.record.status === 'active') {
      if (activeNights.has(normalized.record.nightDate)) return null;
      activeNights.add(normalized.record.nightDate);
    }
  }
  const actionIds = new Set();
  for (const action of raw.actions) {
    const normalized = normalizeActionRecord(action);
    if (!normalized.ok || normalized.record.workspaceId !== raw.workspaceId
      || (normalized.record.ownerId ?? null) !== owner.value
      || actionIds.has(normalized.record.actionId)) return null;
    actionIds.add(normalized.record.actionId);
  }
  return {
    workspaceId: raw.workspaceId.trim(), ownerId: owner.value, settings,
    sessionIds, dreamIds, directiveIds, actionIds,
  };
}

export function validateSleepDreamState(raw) {
  if (!isRecord(raw)
    || ![SLEEP_DREAM_SCHEMA_VERSION, SLEEP_DREAM_OWNED_SCHEMA_VERSION].includes(raw.schemaVersion)
    || !Number.isInteger(raw.revision) || raw.revision < 0
    || !Array.isArray(raw.workspaces)) return { ok: false, code: 'sleep-dream-state-invalid' };
  const workspaceKeys = new Set();
  for (const workspace of raw.workspaces) {
    const normalized = normalizeWorkspaceForValidation(workspace);
    const key = normalized ? `${normalized.workspaceId}\u0000${normalized.ownerId ?? ''}` : null;
    if (!normalized || workspaceKeys.has(key)) {
      return { ok: false, code: 'sleep-dream-state-invalid' };
    }
    workspaceKeys.add(key);
  }
  return { ok: true };
}

export function normalizeSleepDreamBundle(raw) {
  if (!isRecord(raw) || raw.format !== SLEEP_DREAM_EXPORT_FORMAT
    || ![SLEEP_DREAM_EXPORT_VERSION, SLEEP_DREAM_OWNED_EXPORT_VERSION].includes(raw.schemaVersion)
    || !nonEmptyText(raw.workspaceId, SLEEP_DREAM_LIMITS.sourceText)
    || raw.contextAudience !== SLEEP_DREAM_CONTEXT_AUDIENCE
    || !finiteInteger(raw.exportedAtUtcMs)
    || !Array.isArray(raw.sessions) || !Array.isArray(raw.dreams)
    || !Array.isArray(raw.directives)) return { ok: false, code: 'invalid-import-bundle' };
  const owner = optionalOwnerId(raw.ownerId);
  if (!owner.ok || (raw.schemaVersion === SLEEP_DREAM_OWNED_EXPORT_VERSION && !owner.value)) {
    return { ok: false, code: 'invalid-import-bundle' };
  }
  const topEnabled = raw.sleepTrackingEnabled;
  const nested = isRecord(raw.settings) ? raw.settings.sleepTrackingEnabled : undefined;
  const candidates = [topEnabled, nested].filter((value) => value !== undefined);
  if (candidates.length === 0 || candidates.some((value) => typeof value !== 'boolean')
    || candidates.some((value) => value !== candidates[0])) return { ok: false, code: 'invalid-import-bundle' };
  const workspaceId = raw.workspaceId.trim();
  const sessionIds = new Set();
  const sessions = [];
  let unresolved = 0;
  for (const item of raw.sessions) {
    const normalized = normalizeSessionRecord(item);
    if (!normalized.ok || normalized.record.workspaceId !== workspaceId
      || sessionIds.has(normalized.record.id)) return { ok: false, code: 'invalid-import-bundle' };
    sessionIds.add(normalized.record.id);
    if (normalized.record.status !== 'closed') unresolved += 1;
    sessions.push(normalized.record);
  }
  if (unresolved > 1) return { ok: false, code: 'invalid-import-bundle' };
  const dreamIds = new Set();
  const dreams = [];
  for (const item of raw.dreams) {
    const normalized = normalizeDreamRecord(item);
    if (!normalized.ok || normalized.record.workspaceId !== workspaceId
      || dreamIds.has(normalized.record.id)) return { ok: false, code: 'invalid-import-bundle' };
    dreamIds.add(normalized.record.id);
    dreams.push(normalized.record);
  }
  const directiveIds = new Set();
  const activeNights = new Set();
  const directives = [];
  for (const item of raw.directives) {
    const normalized = normalizeDirectiveRecord(item);
    if (!normalized.ok || normalized.record.workspaceId !== workspaceId
      || directiveIds.has(normalized.record.id)) return { ok: false, code: 'invalid-import-bundle' };
    directiveIds.add(normalized.record.id);
    if (normalized.record.status === 'active') {
      if (activeNights.has(normalized.record.nightDate)) return { ok: false, code: 'invalid-import-bundle' };
      activeNights.add(normalized.record.nightDate);
    }
    directives.push(normalized.record);
  }
  return {
    ok: true,
    bundle: {
      format: SLEEP_DREAM_EXPORT_FORMAT, schemaVersion: raw.schemaVersion,
      ownerId: owner.value,
      exportedAtUtcMs: raw.exportedAtUtcMs, workspaceId,
      contextAudience: SLEEP_DREAM_CONTEXT_AUDIENCE,
      sleepTrackingEnabled: candidates[0],
      sessions, dreams, directives,
    },
  };
}
