/**
 * 4.20 W3 — long-term daily habits and single-day exceptions, pure rules.
 *
 * This module never reads files, calls a model or schedules anything. A habit
 * is a repeating local-time window ("平时 11:25–11:40 出门"); an exception is a
 * single explicit local date for one habit or for the whole owner ("今天休假").
 * All matching uses an explicit IANA time zone and explicit `YYYY-MM-DD` date.
 * DST gaps and ambiguous wall-clock boundaries fail explicitly; nothing here
 * guesses an offset. The module is independent of A's routine/authorization
 * files and never grants scheduling authority.
 */
import {
  isValidTimeZone, localDateOf, localToUtcCandidates, addLocalDays,
} from './rhythm-window.js';

export const DAY_HABIT_SCHEMA_VERSION = 1;
export const DAY_HABIT_KINDS = Object.freeze(['leave', 'skip', 'override']);
export const DAY_HABIT_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const DAY_HABIT_EXCEPTION_STATUSES = Object.freeze(['pending-owner', 'confirmed', 'cancelled']);
/** 0 = Sunday … 6 = Saturday, matching JavaScript's local weekday index. */
export const DAY_HABIT_WEEKDAYS = Object.freeze([0, 1, 2, 3, 4, 5, 6]);

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const QUESTION_MARK = /[?？]/;
const HYPOTHETICAL_OR_UNCERTAIN_START = /^(如果|假如|假设|要是|万一|倘若|若是|会不会|是不是|能不能|可不可以|想问|问一下|我想问|也许|可能|大概|或许|估计)/;
const QUESTION_ENDING = /(吗|么|呢|吧)[\s。.!！~～]*$/;

function fail(code, details = {}) {
  return { ok: false, code, ...details };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function limitedText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  return text;
}

function optionalText(value, max) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return null;
  if (text.length > max) return undefined;
  return text;
}

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

export function isValidLocalDate(value) {
  if (typeof value !== 'string' || !LOCAL_DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function clockMinutes(value) {
  if (typeof value !== 'string') return null;
  const match = CLOCK.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Local calendar date (`YYYY-MM-DD`) for an instant, or null on bad input. */
export function dateForInstant(nowUtcMs, timeZone) {
  if (!Number.isFinite(nowUtcMs) || !isValidTimeZone(timeZone)) return null;
  return localDateOf(nowUtcMs, timeZone);
}

/** Weekday index of a local calendar date: 0 = Sunday … 6 = Saturday. */
export function weekdayOfLocalDate(value) {
  if (!isValidLocalDate(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Question, hypothetical or uncertain wording must not become a confirmed
 * exception. "如果明天休假呢" and "明天会休假吗" are questions; "明天休假" is a
 * plain statement the caller may still preview as a pending exception.
 */
export function requiresClarification(text) {
  if (typeof text !== 'string') return false;
  const value = text.trim();
  if (!value) return false;
  return QUESTION_MARK.test(value) || HYPOTHETICAL_OR_UNCERTAIN_START.test(value) || QUESTION_ENDING.test(value);
}

function normalizeDays(value) {
  if (value === undefined || value === null) return 'daily';
  if (value === 'daily' || value === 'everyday') return 'daily';
  if (!Array.isArray(value) || value.length === 0) return null;
  for (const day of value) {
    if (!Number.isInteger(day) || day < 0 || day > 6) return null;
  }
  return [...new Set(value)].sort((left, right) => left - right);
}

/**
 * Validate and normalize a repeating habit. `localEnd === localStart` is
 * rejected (it would be an unbounded 24-hour window); `localEnd < localStart`
 * is a cross-midnight window that ends on the following local date.
 */
export function normalizeHabit(input = {}) {
  if (!isRecord(input)) return fail('invalid-habit');
  const workspaceId = limitedText(input.workspaceId, 200);
  if (!workspaceId) return fail('workspace-required');
  const ownerRaw = optionalText(input.ownerId, 200);
  if (ownerRaw === undefined) return fail('invalid-owner-id');
  const ownerId = ownerRaw ?? 'owner';
  const habitId = optionalText(input.habitId ?? input.id, 200);
  if (habitId === undefined) return fail('invalid-habit-id');
  const title = limitedText(input.title ?? input.name, 200);
  if (!title) return fail('habit-title-required');
  const localStart = typeof input.localStart === 'string' ? input.localStart.trim() : '';
  const localEnd = typeof input.localEnd === 'string' ? input.localEnd.trim() : '';
  if (clockMinutes(localStart) === null) return fail('invalid-habit-time', { field: 'localStart' });
  if (clockMinutes(localEnd) === null) return fail('invalid-habit-time', { field: 'localEnd' });
  if (localStart === localEnd) return fail('invalid-habit-window', { localStart, localEnd });
  const timeZone = typeof input.timeZone === 'string' ? input.timeZone.trim() : '';
  if (!isValidTimeZone(timeZone)) return fail('invalid-timezone');
  const days = normalizeDays(input.days);
  if (days === null) return fail('invalid-habit-days');
  const status = input.status === undefined ? 'active' : input.status;
  if (!DAY_HABIT_STATUSES.includes(status)) return fail('invalid-habit-status');
  const revision = input.revision === undefined ? 1 : input.revision;
  if (!Number.isInteger(revision) || revision < 0) return fail('invalid-revision');
  const idempotencyKey = optionalText(input.idempotencyKey, 300);
  if (idempotencyKey === undefined) return fail('invalid-idempotency-key');
  const sourceText = optionalText(input.sourceText, 500);
  if (sourceText === undefined) return fail('invalid-source-text');
  return {
    ok: true,
    habit: {
      habitId: habitId ?? null,
      workspaceId, ownerId, title, localStart, localEnd, days, timeZone, status,
      crossesMidnight: clockMinutes(localEnd) < clockMinutes(localStart),
      revision,
      idempotencyKey,
      sourceText,
      createdAtUtcMs: finiteOrNull(input.createdAtUtcMs),
      updatedAtUtcMs: finiteOrNull(input.updatedAtUtcMs),
    },
  };
}

/**
 * Validate and normalize a single-day exception. `date` must be an explicit
 * local calendar date; relative words ("今天"/"明天") are the caller's job to
 * resolve before calling. `override` needs both local clock fields; leave/skip
 * must not carry a window of their own.
 */
export function normalizeException(input = {}) {
  if (!isRecord(input)) return fail('invalid-exception');
  const workspaceId = limitedText(input.workspaceId, 200);
  if (!workspaceId) return fail('workspace-required');
  const ownerRaw = optionalText(input.ownerId, 200);
  if (ownerRaw === undefined) return fail('invalid-owner-id');
  const ownerId = ownerRaw ?? 'owner';
  const exceptionId = optionalText(input.exceptionId ?? input.id, 200);
  if (exceptionId === undefined) return fail('invalid-exception-id');
  let habitId = null;
  if (input.habitId !== undefined && input.habitId !== null && input.habitId !== '') {
    habitId = optionalText(input.habitId, 200);
    if (!habitId) return fail('invalid-habit-id');
  }
  if (!isValidLocalDate(input.date)) return fail('invalid-date');
  const date = input.date;
  if (!DAY_HABIT_KINDS.includes(input.kind)) return fail('invalid-exception-kind');
  const kind = input.kind;
  const timeZone = typeof input.timeZone === 'string' ? input.timeZone.trim() : '';
  if (!isValidTimeZone(timeZone)) return fail('invalid-timezone');
  const status = input.status === undefined ? 'pending-owner' : input.status;
  if (!DAY_HABIT_EXCEPTION_STATUSES.includes(status)) return fail('invalid-exception-status');
  let startLocal = null;
  let endLocal = null;
  if (kind === 'override') {
    startLocal = typeof input.startLocal === 'string' ? input.startLocal.trim() : '';
    endLocal = typeof input.endLocal === 'string' ? input.endLocal.trim() : '';
    if (clockMinutes(startLocal) === null) return fail('invalid-exception-window', { field: 'startLocal' });
    if (clockMinutes(endLocal) === null) return fail('invalid-exception-window', { field: 'endLocal' });
    if (startLocal === endLocal) return fail('invalid-exception-window', { startLocal, endLocal });
  } else if ((input.startLocal !== undefined && input.startLocal !== null)
    || (input.endLocal !== undefined && input.endLocal !== null)) {
    return fail('invalid-exception-window', { kind });
  }
  const revision = input.revision === undefined ? 1 : input.revision;
  if (!Number.isInteger(revision) || revision < 0) return fail('invalid-revision');
  const sourceText = optionalText(input.sourceText, 500);
  if (sourceText === undefined) return fail('invalid-source-text');
  const idempotencyKey = optionalText(input.idempotencyKey, 300);
  if (idempotencyKey === undefined) return fail('invalid-idempotency-key');
  return {
    ok: true,
    exception: {
      exceptionId: exceptionId ?? null,
      workspaceId, ownerId, habitId, date, kind, startLocal, endLocal, timeZone, status,
      crossesMidnight: kind === 'override' ? clockMinutes(endLocal) < clockMinutes(startLocal) : false,
      revision, sourceText, idempotencyKey,
      createdAtUtcMs: finiteOrNull(input.createdAtUtcMs),
      updatedAtUtcMs: finiteOrNull(input.updatedAtUtcMs),
      confirmedAtUtcMs: finiteOrNull(input.confirmedAtUtcMs),
      cancelledAtUtcMs: finiteOrNull(input.cancelledAtUtcMs),
    },
  };
}

function boundaryFor(localDateTime, timeZone, boundary) {
  const result = localToUtcCandidates(timeZone, localDateTime);
  if (!result.ok) return result;
  if (result.kind === 'gap') return fail('dst-gap', { boundary, localDateTime, timeZone });
  if (result.kind === 'ambiguous') return fail('dst-ambiguous', { boundary, localDateTime, timeZone });
  return { ok: true, utcMs: result.candidates[0] };
}

function buildWindow({ habit, date, startClock, endClock, source, exceptionId }) {
  const crossesMidnight = clockMinutes(endClock) < clockMinutes(startClock);
  const endDate = crossesMidnight ? addLocalDays(date, 1) : date;
  const requestedStartLocal = `${date}T${startClock}`;
  const requestedEndLocal = `${endDate}T${endClock}`;
  const start = boundaryFor(requestedStartLocal, habit.timeZone, 'start');
  if (!start.ok) return start;
  const end = boundaryFor(requestedEndLocal, habit.timeZone, 'end');
  if (!end.ok) return end;
  if (end.utcMs <= start.utcMs) {
    return fail('invalid-window', { requestedStartLocal, requestedEndLocal, timeZone: habit.timeZone });
  }
  return {
    ok: true,
    window: {
      windowId: source === 'override' ? `day-habit-exception:${exceptionId}` : `day-habit:${habit.habitId}:${date}`,
      habitId: habit.habitId, exceptionId: exceptionId ?? null, source,
      title: habit.title, date, startDate: date, endDate, timeZone: habit.timeZone,
      startClock, endClock, requestedStartLocal, requestedEndLocal,
      startLocal: requestedStartLocal, endLocal: requestedEndLocal,
      startUtcMs: start.utcMs, endUtcMs: end.utcMs, crossesMidnight,
    },
  };
}

/**
 * Effective windows for one habit on one explicit local date.
 *
 * Confirmed exceptions for that date replace the habit (`override`) or remove
 * it (`leave`/`skip`). An exception with no habitId applies to every habit.
 * Pending/cancelled exceptions never apply, and an exception recorded in a
 * different IANA zone is reported as ignored instead of being silently shifted.
 * A DST gap or ambiguous local boundary fails with `dst-gap`/`dst-ambiguous`.
 */
export function resolveWindows(habitInput, date, exceptions = []) {
  const normalized = normalizeHabit(habitInput);
  if (!normalized.ok) return normalized;
  const habit = normalized.habit;
  if (!isValidLocalDate(date)) return fail('invalid-date', { date });
  if (!Array.isArray(exceptions)) return fail('invalid-exceptions');
  const weekday = weekdayOfLocalDate(date);
  const scheduled = habit.days === 'daily' || habit.days.includes(weekday);
  const ignoredExceptions = [];
  const applicable = [];
  for (const raw of exceptions) {
    if (!isRecord(raw)) return fail('invalid-exceptions');
    const checked = normalizeException({
      ...raw,
      workspaceId: raw.workspaceId ?? habit.workspaceId,
      ownerId: raw.ownerId ?? habit.ownerId,
    });
    if (!checked.ok) return checked;
    const exception = checked.exception;
    if (exception.date !== date) continue;
    if (exception.habitId !== null && exception.habitId !== habit.habitId) continue;
    if (exception.status !== 'confirmed') {
      ignoredExceptions.push({ exceptionId: exception.exceptionId, reason: `status:${exception.status}` });
      continue;
    }
    if (exception.timeZone !== habit.timeZone) {
      ignoredExceptions.push({ exceptionId: exception.exceptionId, reason: 'timezone-mismatch' });
      continue;
    }
    applicable.push(exception);
  }
  const base = {
    ok: true, habitId: habit.habitId, date, weekday, timeZone: habit.timeZone,
    scheduled, ignoredExceptions,
  };
  if (!scheduled) return { ...base, windows: [], suppressed: false, appliedException: null };
  const leave = applicable.find((exception) => exception.kind === 'leave' || exception.kind === 'skip');
  if (leave) {
    return {
      ...base, windows: [], suppressed: true,
      appliedException: { exceptionId: leave.exceptionId, kind: leave.kind, date: leave.date, habitId: leave.habitId },
    };
  }
  const overrides = applicable.filter((exception) => exception.kind === 'override');
  const specific = overrides.filter((exception) => exception.habitId === habit.habitId);
  const pool = specific.length > 0 ? specific : overrides.filter((exception) => exception.habitId === null);
  if (pool.length > 1) {
    return fail('conflicting-overrides', {
      habitId: habit.habitId, date, exceptionIds: pool.map((exception) => exception.exceptionId),
    });
  }
  if (pool.length === 1) {
    const override = pool[0];
    const built = buildWindow({
      habit, date, startClock: override.startLocal, endClock: override.endLocal,
      source: 'override', exceptionId: override.exceptionId,
    });
    if (!built.ok) return built;
    return {
      ...base, windows: [built.window], suppressed: false,
      appliedException: { exceptionId: override.exceptionId, kind: override.kind, date: override.date, habitId: override.habitId },
    };
  }
  const built = buildWindow({
    habit, date, startClock: habit.localStart, endClock: habit.localEnd, source: 'habit', exceptionId: null,
  });
  if (!built.ok) return built;
  return { ...base, windows: [built.window], suppressed: false, appliedException: null };
}

export default {
  DAY_HABIT_SCHEMA_VERSION, normalizeHabit, normalizeException, resolveWindows,
  dateForInstant, requiresClarification, weekdayOfLocalDate, isValidLocalDate,
};
