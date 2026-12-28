/**
 * D · 小日子与日常计划 — pure model helpers (4.13.0).
 *
 * A plan is an arrangement, never an execution grant. This module contains no
 * timer, no model call, no scheduler and no reference to another Soulheart
 * service. All dates are explicit local calendar dates with an IANA time zone;
 * stable ids and provenance are stored by the host service, not inferred here.
 */
import { isValidTimeZone, localDateOf } from './rhythm-window.js';

export const DAY_PLAN_SCHEMA_VERSION = 1;
export const DAY_PLAN_EXPORT_FORMAT = 'soulheart-day-plan-export';
export const DAY_PLAN_PREVIEW_TTL_MS = 10 * 60 * 1000;

export const PLAN_SUBJECTS = Object.freeze(['user', 'agent', 'joint']);
export const PLAN_STATUSES = Object.freeze(['active', 'paused', 'completed', 'cancelled', 'archived']);
export const INTEREST_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const ATTEMPT_STATUSES = Object.freeze(['started', 'attempted', 'completed', 'failed', 'skipped', 'unknown']);
export const RESULT_OUTCOMES = Object.freeze(['succeeded', 'failed', 'not-run', 'unknown', 'attempted']);
export const RESULT_SOURCES = Object.freeze([
  'manual-confirmed', 'verified-local-readback', 'simulated', 'observation',
]);
export const PROPOSAL_STATUSES = Object.freeze(['pending-owner', 'accepted', 'rejected', 'withdrawn', 'expired']);

export const PLAN_ACTIONS = Object.freeze([
  'create-plan', 'edit-plan', 'pause-plan', 'resume-plan', 'reschedule-plan',
  'cancel-plan', 'restore-plan', 'archive-plan', 'progress-plan',
  'record-attempt', 'record-result', 'link-j', 'link-life',
  'create-interest', 'edit-interest', 'pause-interest', 'resume-interest',
  'progress-interest',
]);

export const PROPOSABLE_ACTIONS = Object.freeze([
  'create-plan', 'edit-plan', 'pause-plan', 'resume-plan', 'reschedule-plan',
  'cancel-plan', 'restore-plan', 'archive-plan', 'progress-plan', 'link-j', 'link-life',
]);

export const ACTION_ALIASES = Object.freeze({
  create: 'create-plan', edit: 'edit-plan', pause: 'pause-plan', resume: 'resume-plan',
  reschedule: 'reschedule-plan', cancel: 'cancel-plan', restore: 'restore-plan',
  archive: 'archive-plan', progress: 'progress-plan',
  'create-interest': 'create-interest', 'edit-interest': 'edit-interest',
  'pause-interest': 'pause-interest', 'resume-interest': 'resume-interest',
  'progress-interest': 'progress-interest',
  'record-attempt': 'record-attempt', 'record-result': 'record-result',
  'link-j': 'link-j', 'link-life': 'link-life',
});

export const PLAN_ID_FIELDS = Object.freeze({
  plans: 'planId', interests: 'interestId', proposals: 'proposalId',
  attempts: 'attemptId', results: 'resultId', actions: 'actionId',
});

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function nonEmptyText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function cleanText(value, max = 4000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function isValidLocalDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isValidClockTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function normalizeSubject(value) {
  return PLAN_SUBJECTS.includes(value) ? value : null;
}

export function normalizeTags(value) {
  const list = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[,，\n]/) : []);
  const out = [];
  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const text = entry.trim().slice(0, 80);
    if (text && !out.includes(text)) out.push(text);
    if (out.length >= 50) break;
  }
  return out;
}

export function normalizeProgress(value, nowMs, by) {
  if (value === null || value === undefined) {
    return { text: '', updatedAtUtcMs: null, updatedBy: null };
  }
  if (typeof value === 'string') {
    return { text: value.slice(0, 8000), updatedAtUtcMs: nowMs ?? null, updatedBy: by ?? null };
  }
  if (!isRecord(value)) return null;
  const out = cloneJson(value);
  if (out.text !== undefined && typeof out.text !== 'string') return null;
  if (out.text === undefined) {
    if (typeof value.note === 'string') out.text = value.note;
    else out.text = '';
  }
  out.text = out.text.slice(0, 8000);
  out.updatedAtUtcMs = nowMs ?? null;
  out.updatedBy = by ?? null;
  return out;
}

export function progressContentEqual(left, right) {
  const strip = (value) => {
    if (!isRecord(value)) return value ?? null;
    const out = cloneJson(value);
    delete out.updatedAtUtcMs;
    delete out.updatedBy;
    return out;
  };
  return JSON.stringify(strip(left)) === JSON.stringify(strip(right));
}

export function normalizeAttemptStatus(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase().replaceAll('_', '-') : '';
  if (['started', 'start', 'in-progress', 'inprogress'].includes(raw)) return 'started';
  if (['attempted', 'attempt', 'tried'].includes(raw)) return 'attempted';
  if (['completed', 'complete', 'success', 'succeeded', 'done'].includes(raw)) return 'completed';
  if (['failed', 'failure', 'fail', 'error'].includes(raw)) return 'failed';
  if (['skipped', 'skip', 'not-run', 'notrun'].includes(raw)) return 'skipped';
  if (['unknown', 'needs-review', 'needsreview', 'unclear'].includes(raw)) return 'unknown';
  return null;
}

export function normalizeResultOutcome(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase().replaceAll('_', '-') : '';
  if (['succeeded', 'success', 'completed', 'complete', 'done'].includes(raw)) return 'succeeded';
  if (['failed', 'failure', 'fail', 'error'].includes(raw)) return 'failed';
  if (['not-run', 'notrun', 'skipped', 'skip'].includes(raw)) return 'not-run';
  if (['attempted', 'attempt', 'tried'].includes(raw)) return 'attempted';
  if (['unknown', 'needs-review', 'needsreview', 'unclear'].includes(raw)) return 'unknown';
  return null;
}

export function normalizeResultSource(value, { simulated = false, manual = false } = {}) {
  if (simulated === true) return 'simulated';
  const raw = typeof value === 'string' ? value.trim().toLowerCase().replaceAll('_', '-') : '';
  if (manual === true || ['manual-confirmed', 'manual', 'user-confirmed', 'user-confirm', 'manual-complete'].includes(raw)) {
    return 'manual-confirmed';
  }
  if (['verified-local-readback', 'verified-local', 'local-readback', 'local', 'verified', 'readback', 'read-back'].includes(raw)) {
    return 'verified-local-readback';
  }
  if (['simulated', 'simulation', 'simulate', 'synthetic'].includes(raw)) return 'simulated';
  return 'observation';
}

export function planOccurrenceKey(planId, date) {
  return `${planId}:${date}`;
}

export function planCoversDate(plan, date) {
  if (!isRecord(plan) || !isValidLocalDate(date)) return false;
  if (plan.date === date) return true;
  return isValidLocalDate(plan.endDate) && plan.date <= date && date <= plan.endDate;
}

export function emptyDayPlanState() {
  return {
    schemaVersion: DAY_PLAN_SCHEMA_VERSION,
    revision: 0,
    updatedAtUtcMs: null,
    plans: [],
    interests: [],
    proposals: [],
    attempts: [],
    results: [],
    actions: [],
  };
}

function validEvents(value) {
  return Array.isArray(value) && value.every((entry) => isRecord(entry)
    && nonEmptyText(entry.eventId) && nonEmptyText(entry.action));
}

function validPlan(plan) {
  return isRecord(plan)
    && nonEmptyText(plan.planId)
    && nonEmptyText(plan.workspaceId)
    && plan.contextAudience === 'owner'
    && PLAN_SUBJECTS.includes(plan.subject)
    && (plan.owner === undefined || plan.owner === plan.subject)
    && nonEmptyText(plan.title)
    && nonEmptyText(plan.kind)
    && isValidLocalDate(plan.date)
    && (plan.endDate === null || plan.endDate === undefined || isValidLocalDate(plan.endDate))
    && isValidTimeZone(plan.timeZone)
    && PLAN_STATUSES.includes(plan.status)
    && Number.isInteger(plan.revision) && plan.revision >= 1
    && validEvents(plan.events)
    && Array.isArray(plan.tags)
    && isRecord(plan.progress)
    && Array.isArray(plan.interruptions)
    && (plan.interrupt === null || isRecord(plan.interrupt))
    && Array.isArray(plan.jLinks)
    && Array.isArray(plan.lifeLinks);
}

function validInterest(interest) {
  return isRecord(interest)
    && nonEmptyText(interest.interestId)
    && nonEmptyText(interest.workspaceId)
    && interest.contextAudience === 'owner'
    && nonEmptyText(interest.label)
    && INTEREST_STATUSES.includes(interest.status)
    && Number.isInteger(interest.revision) && interest.revision >= 1
    && validEvents(interest.events)
    && Array.isArray(interest.tags)
    && isRecord(interest.progress)
    && Array.isArray(interest.interruptions)
    && (interest.interrupt === null || isRecord(interest.interrupt))
    && Array.isArray(interest.jLinks);
}

function validProposal(proposal) {
  return isRecord(proposal)
    && nonEmptyText(proposal.proposalId)
    && nonEmptyText(proposal.workspaceId)
    && proposal.contextAudience === 'owner'
    && nonEmptyText(proposal.action)
    && PROPOSAL_STATUSES.includes(proposal.status)
    && isRecord(proposal.proposedBy)
    && proposal.proposedBy.kind === 'agent'
    && nonEmptyText(proposal.proposedBy.id)
    && isRecord(proposal.input)
    && Number.isInteger(proposal.revision) && proposal.revision >= 1;
}

function validAttempt(attempt) {
  return isRecord(attempt)
    && nonEmptyText(attempt.attemptId)
    && nonEmptyText(attempt.workspaceId)
    && attempt.contextAudience === 'owner'
    && nonEmptyText(attempt.planId)
    && nonEmptyText(attempt.occurrenceKey)
    && ATTEMPT_STATUSES.includes(attempt.status)
    && Number.isInteger(attempt.revision) && attempt.revision >= 1;
}

function validResult(result) {
  return isRecord(result)
    && nonEmptyText(result.resultId)
    && nonEmptyText(result.workspaceId)
    && result.contextAudience === 'owner'
    && nonEmptyText(result.planId)
    && RESULT_OUTCOMES.includes(result.outcome)
    && RESULT_SOURCES.includes(result.source)
    && typeof result.countsAsSuccess === 'boolean'
    && Number.isInteger(result.revision) && result.revision >= 1;
}

function validAction(action) {
  return isRecord(action)
    && nonEmptyText(action.actionId)
    && nonEmptyText(action.action)
    && nonEmptyText(action.workspaceId)
    && action.contextAudience === 'owner'
    && ['applied', 'undone'].includes(action.status)
    && Array.isArray(action.changes);
}

export function validateDayPlanState(raw) {
  if (!isRecord(raw)) return { ok: false, code: 'day-plan-state-invalid' };
  if (raw.schemaVersion !== DAY_PLAN_SCHEMA_VERSION) return { ok: false, code: 'day-plan-state-version-unsupported' };
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return { ok: false, code: 'day-plan-state-invalid' };
  for (const field of ['plans', 'interests', 'proposals', 'attempts', 'results', 'actions']) {
    if (!Array.isArray(raw[field])) return { ok: false, code: 'day-plan-state-invalid' };
    const ids = new Set();
    const idField = PLAN_ID_FIELDS[field];
    for (const item of raw[field]) {
      if (!isRecord(item)) return { ok: false, code: 'day-plan-state-invalid' };
      const valid = field === 'plans' ? validPlan(item)
        : field === 'interests' ? validInterest(item)
          : field === 'proposals' ? validProposal(item)
            : field === 'attempts' ? validAttempt(item)
              : field === 'results' ? validResult(item) : validAction(item);
      if (!valid) return { ok: false, code: 'day-plan-state-invalid' };
      const id = item[idField];
      if (!nonEmptyText(id) || ids.has(id)) return { ok: false, code: 'day-plan-state-invalid' };
      ids.add(id);
    }
  }
  return { ok: true, state: raw };
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function localToday(nowMs, timeZone) {
  return localDateOf(nowMs, timeZone);
}
