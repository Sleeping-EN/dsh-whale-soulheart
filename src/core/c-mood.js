/**
 * Soulheart C (mood) pure data contract.
 *
 * Two subjects, two ledgers, no shared mutable state:
 *   user  — first-person self-report history (4.3 accepts self_report writes only)
 *   agent — a simulated, deterministic, local base mood state
 *
 * Deliberately no model/LLM call or sentiment classifier lives here. Agent state
 * is derived only from its own recorded appraisal events, baseline, settings and
 * elapsed time. The constants below are initial synthetic-test parameters, not
 * claims of psychological validity.
 */

export const C_MOOD_SCHEMA_VERSION = 1;
export const C_USER_LEDGER_KIND = 'c-user-mood';
export const C_AGENT_LEDGER_KIND = 'c-agent-state';
export const C_SUBJECTS = Object.freeze(['user', 'agent']);
export const C_DIMENSIONS = Object.freeze(['valence', 'energy', 'tension']);
export const C_DIMENSION_LABELS = Object.freeze({ valence: '愉悦度', energy: '能量', tension: '紧绷度' });
export const C_DIMENSION_MIN = 0;
export const C_DIMENSION_MAX = 100;
export const C_SOURCE_KINDS = Object.freeze(['self_report', 'observation', 'inference']);
export const C_CHANNELS = Object.freeze(['dashboard', 'conversation', 'document-mode', 'import']);
export const C_RECORD_STATUSES = Object.freeze(['active', 'deleted']);
export const C_AGENT_EVENT_STATUSES = Object.freeze(['active', 'voided']);
export const C_DEFAULT_AGENT_SETTINGS = Object.freeze({
  baseline: Object.freeze({ valence: 50, energy: 50, tension: 50 }),
  impactScale: 1,
  halfLifeMinutes: 720,
});
export const C_AGENT_LIMITS = Object.freeze({
  impactScaleMin: 0,
  impactScaleMax: 3,
  halfLifeMinMinutes: 1,
  halfLifeMaxMinutes: 10080,
  eventImpactMin: -100,
  eventImpactMax: 100,
});
export const C_INPUT_LIMITS = Object.freeze({
  textMax: 4000,
  reasonMax: 2000,
  summaryMax: 1000,
  appraisalMax: 1000,
  idMax: 160,
});

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function isIsoUtc(value) {
  return typeof value === 'string' && UTC_ISO_RE.test(value) && Number.isFinite(Date.parse(value));
}

export function isDateOnly(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isTimeOfDay(value) {
  return typeof value === 'string' && TIME_RE.test(value);
}

export function isIanaTimeZone(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function boundedString(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && [...value].length <= max;
}

function optionalString(value, max) {
  return value === null || (typeof value === 'string' && [...value].length <= max);
}

export function validateWorkspaceBinding(value) {
  if (!isRecord(value)) return { ok: false, issues: ['workspace must be an object'] };
  const issues = [];
  if (typeof value.id !== 'string' || !/^ws_[a-f0-9]{32}$/.test(value.id)) issues.push('workspace.id must be a workspace key');
  if (typeof value.root !== 'string' || value.root.trim().length === 0) issues.push('workspace.root is required');
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function userMoodStateOf(record) {
  return {
    occurred_date: record.occurred_date,
    occurred_time: record.occurred_time,
    time_zone: record.time_zone,
    text: record.text,
    source: cloneJson(record.source),
    reason: record.reason,
  };
}

function sourceState(value) {
  if (!isRecord(value)) return null;
  return { kind: value.kind, channel: value.channel };
}

function sameUserState(left, right) {
  return left.occurred_date === right.occurred_date
    && left.occurred_time === right.occurred_time
    && left.time_zone === right.time_zone
    && left.text === right.text
    && left.reason === right.reason
    && sourceState(left.source)?.kind === sourceState(right.source)?.kind
    && sourceState(left.source)?.channel === sourceState(right.source)?.channel;
}

export function validateUserMoodState(value) {
  if (!isRecord(value)) return { ok: false, issues: ['state must be an object'] };
  const issues = [];
  if (!isDateOnly(value.occurred_date)) issues.push('occurred_date must be a real YYYY-MM-DD date');
  if (value.occurred_time !== null && !isTimeOfDay(value.occurred_time)) issues.push('occurred_time must be null or HH:mm');
  if (!isIanaTimeZone(value.time_zone)) issues.push('time_zone must be an IANA time zone');
  if (!boundedString(value.text, C_INPUT_LIMITS.textMax)) issues.push('text is required and must be a short string');
  if (!optionalString(value.reason, C_INPUT_LIMITS.reasonMax)) issues.push('reason must be null or a short string');
  const source = sourceState(value.source);
  if (!source || !C_SOURCE_KINDS.includes(source.kind)) issues.push('source.kind is not recognized');
  if (!source || !C_CHANNELS.includes(source.channel)) issues.push('source.channel is not recognized');
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function validateUserMoodRecord(value) {
  if (!isRecord(value)) return { ok: false, issues: ['record must be an object'] };
  const issues = [];
  if (typeof value.id !== 'string' || value.id.trim().length === 0 || value.id.length > C_INPUT_LIMITS.idMax) issues.push('id is required');
  if (value.subject !== 'user') issues.push('record subject must be user');
  if (value.status !== 'active' && value.status !== 'deleted') issues.push('status must be active or deleted');
  if (!isIsoUtc(value.recorded_at)) issues.push('recorded_at must be a UTC ISO timestamp');
  if (!isIsoUtc(value.updated_at)) issues.push('updated_at must be a UTC ISO timestamp');
  if (!Number.isInteger(value.revision) || value.revision < 1) issues.push('revision must be a positive integer');
  if (!Array.isArray(value.revisions) || value.revisions.length === 0) issues.push('revisions must be a non-empty array');
  const stateCheck = validateUserMoodState(userMoodStateOf(value));
  if (!stateCheck.ok) issues.push(...stateCheck.issues.map((issue) => `current state: ${issue}`));
  if (Array.isArray(value.revisions)) {
    if (value.revisions.length !== value.revision) issues.push('revision must equal the number of revisions');
    for (let i = 0; i < value.revisions.length; i += 1) {
      const revision = value.revisions[i];
      if (!isRecord(revision)) { issues.push(`revisions[${i}] must be an object`); continue; }
      if (revision.revision !== i + 1) issues.push(`revisions[${i}].revision must be ${i + 1}`);
      if (!['create', 'correct', 'delete', 'restore', 'undo'].includes(revision.kind)) issues.push(`revisions[${i}].kind is not recognized`);
      if (!isIsoUtc(revision.saved_at)) issues.push(`revisions[${i}].saved_at must be a UTC ISO timestamp`);
      const check = validateUserMoodState(revision.state);
      if (!check.ok) issues.push(...check.issues.map((issue) => `revisions[${i}].state: ${issue}`));
    }
    const latest = value.revisions[value.revisions.length - 1];
    if (isRecord(latest) && isRecord(latest.state) && !sameUserState(userMoodStateOf(value), latest.state)) {
      issues.push('current state must equal the latest revision');
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function validateUserLedger(value, workspace = null) {
  if (!isRecord(value)) return { ok: false, code: 'invalid-user-ledger', issues: ['ledger must be an object'] };
  if (value.schema_version !== C_MOOD_SCHEMA_VERSION) return { ok: false, code: 'incompatible-version', issues: ['unsupported schema_version'] };
  const issues = [];
  if (value.kind !== C_USER_LEDGER_KIND) issues.push('kind must be c-user-mood');
  if (value.subject !== 'user') issues.push('subject must be user');
  const ws = validateWorkspaceBinding(value.workspace);
  if (!ws.ok) issues.push(...ws.issues);
  if (workspace && ws.ok) {
    if (value.workspace.id !== workspace.id || value.workspace.root !== workspace.root) issues.push('ledger is bound to another workspace');
  }
  if (!Array.isArray(value.records)) issues.push('records must be an array');
  if (Array.isArray(value.records)) {
    const seen = new Set();
    for (let i = 0; i < value.records.length; i += 1) {
      const check = validateUserMoodRecord(value.records[i]);
      if (!check.ok) issues.push(...check.issues.map((issue) => `records[${i}]: ${issue}`));
      if (typeof value.records[i]?.id === 'string') {
        if (seen.has(value.records[i].id)) issues.push(`duplicate record id: ${value.records[i].id}`);
        seen.add(value.records[i].id);
      }
    }
  }
  return issues.length ? { ok: false, code: 'invalid-user-ledger', issues } : { ok: true };
}

export function emptyUserLedger(workspace) {
  return {
    schema_version: C_MOOD_SCHEMA_VERSION,
    kind: C_USER_LEDGER_KIND,
    subject: 'user',
    workspace: { id: workspace.id, root: workspace.root },
    records: [],
  };
}

export function validateAgentSettings(value) {
  if (!isRecord(value)) return { ok: false, issues: ['settings must be an object'] };
  const issues = [];
  if (!isRecord(value.baseline)) issues.push('settings.baseline must be an object');
  else {
    for (const dimension of C_DIMENSIONS) {
      const n = value.baseline[dimension];
      if (!Number.isFinite(n) || n < C_DIMENSION_MIN || n > C_DIMENSION_MAX) issues.push(`baseline.${dimension} must be ${C_DIMENSION_MIN}..${C_DIMENSION_MAX}`);
    }
  }
  if (!Number.isFinite(value.impactScale) || value.impactScale < C_AGENT_LIMITS.impactScaleMin || value.impactScale > C_AGENT_LIMITS.impactScaleMax) {
    issues.push(`impactScale must be ${C_AGENT_LIMITS.impactScaleMin}..${C_AGENT_LIMITS.impactScaleMax}`);
  }
  if (!Number.isFinite(value.halfLifeMinutes) || value.halfLifeMinutes < C_AGENT_LIMITS.halfLifeMinMinutes || value.halfLifeMinutes > C_AGENT_LIMITS.halfLifeMaxMinutes) {
    issues.push(`halfLifeMinutes must be ${C_AGENT_LIMITS.halfLifeMinMinutes}..${C_AGENT_LIMITS.halfLifeMaxMinutes}`);
  }
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function validateAgentEvent(value, ledgerEpoch = null) {
  if (!isRecord(value)) return { ok: false, issues: ['event must be an object'] };
  const issues = [];
  if (typeof value.id !== 'string' || value.id.trim().length === 0 || value.id.length > C_INPUT_LIMITS.idMax) issues.push('id is required');
  if (!isIsoUtc(value.occurred_at)) issues.push('occurred_at must be a UTC ISO timestamp');
  if (!isIsoUtc(value.recorded_at)) issues.push('recorded_at must be a UTC ISO timestamp');
  if (!isIsoUtc(value.updated_at)) issues.push('updated_at must be a UTC ISO timestamp');
  if (!boundedString(value.summary, C_INPUT_LIMITS.summaryMax)) issues.push('summary is required');
  if (!boundedString(value.appraisal, C_INPUT_LIMITS.appraisalMax)) issues.push('appraisal is required');
  if (!isRecord(value.impact)) issues.push('impact must be an object');
  else for (const dimension of C_DIMENSIONS) {
    const n = value.impact[dimension];
    if (!Number.isFinite(n) || n < C_AGENT_LIMITS.eventImpactMin || n > C_AGENT_LIMITS.eventImpactMax) {
      issues.push(`impact.${dimension} must be ${C_AGENT_LIMITS.eventImpactMin}..${C_AGENT_LIMITS.eventImpactMax}`);
    }
  }
  if (!isRecord(value.source) || value.source.kind !== 'agent_self_appraisal') issues.push('source.kind must be agent_self_appraisal');
  if (!isRecord(value.source) || (value.source.session_id !== null && typeof value.source.session_id !== 'string')) issues.push('source.session_id must be null or a string');
  if (value.status !== 'active' && value.status !== 'voided') issues.push('status must be active or voided');
  if (!Number.isInteger(value.epoch) || value.epoch < 1) issues.push('epoch must be a positive integer');
  if (!Number.isInteger(value.revision) || value.revision < 1) issues.push('revision must be a positive integer');
  if (ledgerEpoch !== null && value.epoch > ledgerEpoch) issues.push('event epoch cannot be ahead of ledger epoch');
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function validateAgentLedger(value, workspace = null, ownerId = null) {
  if (!isRecord(value)) return { ok: false, code: 'invalid-agent-ledger', issues: ['ledger must be an object'] };
  if (value.schema_version !== C_MOOD_SCHEMA_VERSION) return { ok: false, code: 'incompatible-version', issues: ['unsupported schema_version'] };
  const issues = [];
  if (value.kind !== C_AGENT_LEDGER_KIND) issues.push('kind must be c-agent-state');
  if (value.subject !== 'agent') issues.push('subject must be agent');
  if (ownerId !== null && ownerId !== undefined) {
    if (!isRecord(value.owner) || value.owner.kind !== 'individual' || value.owner.id !== ownerId) {
      issues.push('ledger is bound to another individual');
    }
  } else if (value.owner !== undefined) {
    // A per-individual ledger copied into the legacy workspace path must not
    // become a shared Agent ledger again.
    issues.push('per-individual ledger cannot be read without its owner');
  }
  const ws = validateWorkspaceBinding(value.workspace);
  if (!ws.ok) issues.push(...ws.issues);
  if (workspace && ws.ok) {
    if (value.workspace.id !== workspace.id || value.workspace.root !== workspace.root) issues.push('ledger is bound to another workspace');
  }
  if (typeof value.enabled !== 'boolean') issues.push('enabled must be a boolean');
  const settingsCheck = validateAgentSettings(value.settings);
  if (!settingsCheck.ok) issues.push(...settingsCheck.issues);
  if (!Number.isInteger(value.settings_revision) || value.settings_revision < 0) issues.push('settings_revision must be a non-negative integer');
  if (!Number.isInteger(value.epoch) || value.epoch < 1) issues.push('epoch must be a positive integer');
  if (value.epoch_started_at !== null && !isIsoUtc(value.epoch_started_at)) issues.push('epoch_started_at must be null or a UTC ISO timestamp');
  if (!Array.isArray(value.events)) issues.push('events must be an array');
  if (Array.isArray(value.events)) {
    const seen = new Set();
    for (let i = 0; i < value.events.length; i += 1) {
      const check = validateAgentEvent(value.events[i], value.epoch);
      if (!check.ok) issues.push(...check.issues.map((issue) => `events[${i}]: ${issue}`));
      if (typeof value.events[i]?.id === 'string') {
        if (seen.has(value.events[i].id)) issues.push(`duplicate event id: ${value.events[i].id}`);
        seen.add(value.events[i].id);
      }
    }
  }
  return issues.length ? { ok: false, code: 'invalid-agent-ledger', issues } : { ok: true };
}

export function emptyAgentLedger(workspace, ownerId = null) {
  return {
    schema_version: C_MOOD_SCHEMA_VERSION,
    kind: C_AGENT_LEDGER_KIND,
    subject: 'agent',
    ...(ownerId ? { owner: { kind: 'individual', id: ownerId } } : {}),
    workspace: { id: workspace.id, root: workspace.root },
    enabled: false,
    settings: cloneJson(C_DEFAULT_AGENT_SETTINGS),
    settings_revision: 0,
    epoch: 1,
    epoch_started_at: null,
    events: [],
  };
}

export function defaultAgentSettings() {
  return cloneJson(C_DEFAULT_AGENT_SETTINGS);
}

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Derive the Agent's own state from its own truth: settings + active events of
 * the current epoch + elapsed time. No input from the user ledger is accepted.
 */
export function deriveAgentState(ledger, nowMs = Date.now()) {
  const settings = ledger.settings;
  const baseline = { ...settings.baseline };
  const sums = { valence: 0, energy: 0, tension: 0 };
  const contributions = [];
  for (const event of ledger.events) {
    if (event.status !== 'active' || event.epoch !== ledger.epoch) continue;
    const occurredMs = Date.parse(event.occurred_at);
    if (!Number.isFinite(occurredMs) || occurredMs > nowMs) continue;
    const ageMs = Math.max(0, nowMs - occurredMs);
    const factor = Math.pow(0.5, ageMs / (settings.halfLifeMinutes * 60_000));
    const effective = {};
    for (const dimension of C_DIMENSIONS) {
      const value = event.impact[dimension] * settings.impactScale * factor;
      effective[dimension] = round(value);
      sums[dimension] += value;
    }
    contributions.push({
      eventId: event.id,
      summary: event.summary,
      appraisal: event.appraisal,
      occurred_at: event.occurred_at,
      ageMinutes: round(ageMs / 60_000, 3),
      factor: round(factor, 6),
      impact: { ...event.impact },
      effectiveImpact: effective,
    });
  }
  const state = {};
  for (const dimension of C_DIMENSIONS) {
    state[dimension] = round(Math.min(C_DIMENSION_MAX, Math.max(C_DIMENSION_MIN, baseline[dimension] + sums[dimension])));
  }
  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    enabled: ledger.enabled,
    epoch: ledger.epoch,
    state,
    baseline,
    settings: {
      impactScale: settings.impactScale,
      halfLifeMinutes: settings.halfLifeMinutes,
    },
    contributions,
  };
}

export const C_DEFAULT_DIMENSIONS_DOC = C_DIMENSIONS.map((dimension) => ({ dimension, label: C_DIMENSION_LABELS[dimension] }));
