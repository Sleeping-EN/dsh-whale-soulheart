/**
 * Soulheart E — pure Gregorian date-occasion rules.
 *
 * This module has no file, host, clock, network, model or scheduler access.
 * Every caller supplies dates as `YYYY-MM-DD` civil dates.  Recurrences are
 * always derived from the original anchor, never by iterating a clamped date.
 */
import { isValidTimeZone, localDateOf, resolvePeriodicBoundary } from './rhythm-window.js';

export const DATE_OCCASION_SCHEMA_VERSION = 1;
export const DATE_CALENDAR = 'gregory';
export const DATE_EVENT_SUBJECTS = Object.freeze(['user', 'agent', 'joint', 'third-party']);
export const DATE_LEGACY_SUBJECT = 'unconfirmed';
export const DATE_RULE_KINDS = Object.freeze([
  'fixed-solar', 'yearly-anniversary', 'monthly', 'hundred-day', 'custom-interval',
]);
export const FEB29_POLICIES = Object.freeze(['feb28', 'mar01', 'leap-only']);
export const HUNDRED_DAY_COUNT_MODES = Object.freeze(['inclusive', 'elapsed']);
export const DATE_REMINDER_MODES = Object.freeze(['record-only', 'quiet', 'advance', 'on-day']);
export const DEFAULT_REMINDER_TIME = '09:00';
export const GENERIC_REMINDER_TITLE = '纪念日提醒';
export const REMINDER_LOOKBACK_DAYS = 31;
export const REMINDER_HORIZON_DAYS = 800;

const DAY_MS = 86_400_000;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_SCAN = 200_000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const match = DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

export function parseDateString(value) {
  if (!isValidDateString(value)) return null;
  const match = DATE.exec(value);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), date: value };
}

function formatDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function isValidClock(value) {
  return typeof value === 'string' && CLOCK.test(value);
}

export function isValidStartTimeZone(value) {
  return isValidTimeZone(value);
}

/** Add civil days using a UTC calendar, never the host's local time zone. */
export function addDays(date, days) {
  const parsed = parseDateString(date);
  if (!parsed || !Number.isInteger(days)) return null;
  const value = new Date(0);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCFullYear(parsed.year, parsed.month - 1, parsed.day);
  value.setUTCDate(value.getUTCDate() + days);
  const year = value.getUTCFullYear();
  if (year < 1000 || year > 9999) return null;
  return formatDate(year, value.getUTCMonth() + 1, value.getUTCDate());
}

/**
 * Anchor month arithmetic.  The original day is clamped for this target
 * month only; the next month is computed from the anchor again.
 */
export function addMonthsAnchored(startDate, months) {
  const parsed = parseDateString(startDate);
  if (!parsed || !Number.isInteger(months)) return null;
  const total = parsed.year * 12 + (parsed.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  if (year < 1000 || year > 9999) return null;
  return formatDate(year, month, Math.min(parsed.day, daysInMonth(year, month)));
}

/** Yearly addition with an explicit February-29 policy. */
export function addYearsWithFeb29(startDate, years, policy = 'feb28') {
  const parsed = parseDateString(startDate);
  if (!parsed || !Number.isInteger(years)) return null;
  const year = parsed.year + years;
  if (year < 1000 || year > 9999) return null;
  if (parsed.month === 2 && parsed.day === 29) {
    if (isLeapYear(year)) return formatDate(year, 2, 29);
    if (policy === 'feb28') return formatDate(year, 2, 28);
    if (policy === 'mar01') return formatDate(year, 3, 1);
    return null; // leap-only
  }
  return formatDate(year, parsed.month, parsed.day);
}

function normalizedPolicy(input) {
  const raw = input?.feb29Policy ?? input?.feb29 ?? input?.feb29Rule ?? input?.feb29Mode ?? 'feb28';
  const text = String(raw).trim();
  if (text === 'feb28' || text === '02-28' || text === '2-28') return 'feb28';
  if (text === 'mar01' || text === 'mar1' || text === '03-01' || text === '3-1') return 'mar01';
  if (text === 'leap-only' || text === 'leapOnly' || text === 'leap_only' || text === 'leap') return 'leap-only';
  return null;
}

function normalizedUnit(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (['day', 'days'].includes(text)) return 'day';
  if (['week', 'weeks'].includes(text)) return 'week';
  if (['month', 'months'].includes(text)) return 'month';
  if (['year', 'years'].includes(text)) return 'year';
  return null;
}

function normalizedRepeat(value) {
  const text = String(value ?? 'yearly').trim().toLowerCase();
  if (['yearly', 'annual', 'every-year', 'year'].includes(text)) return 'yearly';
  if (['once', 'one-time', 'single', 'one'].includes(text)) return 'once';
  return null;
}

function normalizedCountMode(value) {
  const text = String(value ?? 'inclusive').trim().toLowerCase();
  if (['inclusive', 'include-start', '含起始日', '含起始日第100天'].includes(text)) return 'inclusive';
  if (['elapsed', 'full', '满100天', 'elapsed-days'].includes(text)) return 'elapsed';
  return null;
}

/**
 * Validate and canonicalize one E rule.
 * @returns {{ok:true, rule:object}|{ok:false, code:string}}
 */
export function normalizeRule(input) {
  if (!isRecord(input)) return { ok: false, code: 'invalid-rule' };
  if (input.calendar !== undefined && input.calendar !== DATE_CALENDAR) {
    return { ok: false, code: 'unsupported-calendar' };
  }
  const rawKind = String(input.kind ?? input.type ?? '').trim().toLowerCase();
  let kind = rawKind;
  if (rawKind === 'fixed' || rawKind === 'solar-fixed') kind = 'fixed-solar';
  else if (rawKind === 'anniversary' || rawKind === 'yearly' || rawKind === 'yearly-anniversary') kind = 'yearly-anniversary';
  else if (rawKind === 'full-moon' || rawKind === 'fullmoon' || rawKind === '满月') kind = 'monthly';
  else if (rawKind === 'hundred-days' || rawKind === 'hundredday' || rawKind === '百日') kind = 'hundred-day';
  else if (rawKind === 'custom' || rawKind === 'interval') kind = 'custom-interval';
  if (!DATE_RULE_KINDS.includes(kind)) return { ok: false, code: 'invalid-rule-kind' };

  if (kind === 'fixed-solar') {
    const repeat = normalizedRepeat(input.repeat);
    if (repeat === null) return { ok: false, code: 'invalid-repeat' };
    const rule = { kind, repeat };
    if (repeat === 'yearly') {
      const feb29Policy = normalizedPolicy(input);
      if (feb29Policy === null) return { ok: false, code: 'invalid-feb29-policy' };
      rule.feb29Policy = feb29Policy;
    }
    return { ok: true, rule };
  }

  if (kind === 'yearly-anniversary') {
    const feb29Policy = normalizedPolicy(input);
    if (feb29Policy === null) return { ok: false, code: 'invalid-feb29-policy' };
    return { ok: true, rule: { kind, feb29Policy } };
  }

  if (kind === 'monthly') return { ok: true, rule: { kind } };

  if (kind === 'hundred-day') {
    const countMode = normalizedCountMode(input.countMode ?? input.mode);
    if (countMode === null) return { ok: false, code: 'invalid-count-mode' };
    return { ok: true, rule: { kind, countMode } };
  }

  // custom-interval
  const unit = normalizedUnit(input.unit ?? input.everyUnit);
  if (unit === null) return { ok: false, code: 'invalid-interval-unit' };
  const rawEvery = input.every ?? input.n ?? input.interval;
  const every = typeof rawEvery === 'string' && /^\d+$/.test(rawEvery) ? Number(rawEvery) : rawEvery;
  if (!Number.isInteger(every) || every < 1 || every > 100_000) {
    return { ok: false, code: 'invalid-interval' };
  }
  const rule = { kind, every, unit };
  if (unit === 'year') {
    const feb29Policy = normalizedPolicy(input);
    if (feb29Policy === null) return { ok: false, code: 'invalid-feb29-policy' };
    rule.feb29Policy = feb29Policy;
  }
  return { ok: true, rule };
}

/**
 * Validate and canonicalize reminder settings.  Armed time is supplied by the
 * service at confirmation time (or preserved by an import).
 */
export function normalizeReminder(input, { preserveArmed = false } = {}) {
  let raw = input;
  if (raw === undefined || raw === null) raw = {};
  if (typeof raw === 'string') raw = { mode: raw };
  if (!isRecord(raw)) return { ok: false, code: 'invalid-reminder' };
  const mode = String(raw.mode ?? raw.kind ?? 'record-only').trim().toLowerCase();
  if (!DATE_REMINDER_MODES.includes(mode)) return { ok: false, code: 'invalid-reminder-mode' };
  const at = raw.at ?? raw.time ?? raw.localTime ?? DEFAULT_REMINDER_TIME;
  if (!isValidClock(at)) return { ok: false, code: 'invalid-reminder-time' };
  let offsetsDays = [];
  if (mode === 'advance') {
    const list = raw.offsetsDays ?? raw.advanceDays ?? raw.offsets ?? raw.offsetDays;
    if (!Array.isArray(list) || list.length === 0) return { ok: false, code: 'invalid-reminder-offsets' };
    const clean = [];
    for (const value of list) {
      const offset = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
      if (!Number.isInteger(offset) || offset < 1 || offset > 3660) {
        return { ok: false, code: 'invalid-reminder-offsets' };
      }
      if (!clean.includes(offset)) clean.push(offset);
    }
    clean.sort((left, right) => left - right);
    offsetsDays = clean;
  } else if (mode === 'on-day') {
    offsetsDays = [0];
  }
  const reminder = { mode, offsetsDays, at };
  if (preserveArmed && Number.isFinite(raw.armedAtUtcMs)) reminder.armedAtUtcMs = raw.armedAtUtcMs;
  return { ok: true, reminder };
}

function needsFeb29Policy(rule) {
  return (rule.kind === 'fixed-solar' && rule.repeat === 'yearly')
    || rule.kind === 'yearly-anniversary'
    || (rule.kind === 'custom-interval' && rule.unit === 'year');
}

function usesMonthClamp(rule) {
  return rule.kind === 'monthly' || (rule.kind === 'custom-interval' && rule.unit === 'month');
}

function firstSeriesIndex(rule) {
  if (rule.kind === 'fixed-solar') return 0;
  if (rule.kind === 'hundred-day') return 0;
  return 1;
}

/** Date for one series index; `null` means skipped/not an occurrence. */
export function occurrenceForIndex(rule, startDate, index) {
  if (!isRecord(rule) || !isValidDateString(startDate) || !Number.isInteger(index) || index < 0) return null;
  if (rule.kind === 'fixed-solar') {
    if (rule.repeat === 'once') return index === 0 ? startDate : null;
    if (index === 0) return startDate;
    return addYearsWithFeb29(startDate, index, rule.feb29Policy);
  }
  if (rule.kind === 'yearly-anniversary') {
    if (index < 1) return null;
    return addYearsWithFeb29(startDate, index, rule.feb29Policy);
  }
  if (rule.kind === 'monthly') {
    if (index < 1) return null;
    return addMonthsAnchored(startDate, index);
  }
  if (rule.kind === 'hundred-day') {
    if (index !== 0) return null;
    return addDays(startDate, rule.countMode === 'elapsed' ? 100 : 99);
  }
  if (rule.kind === 'custom-interval') {
    if (index < 1) return null;
    const steps = index * rule.every;
    if (rule.unit === 'day') return addDays(startDate, steps);
    if (rule.unit === 'week') return addDays(startDate, steps * 7);
    if (rule.unit === 'month') return addMonthsAnchored(startDate, steps);
    return addYearsWithFeb29(startDate, steps, rule.feb29Policy);
  }
  return null;
}

export function occurrenceLabel(rule, index, date) {
  if (rule.kind === 'fixed-solar') {
    if (rule.repeat === 'once') return '固定日期（一次）';
    return index === 0 ? '起始固定日' : `第 ${index} 年（${String(date).slice(0, 4)}）`;
  }
  if (rule.kind === 'yearly-anniversary') return `第 ${index} 周年`;
  if (rule.kind === 'monthly') return `第 ${index} 个月`;
  if (rule.kind === 'hundred-day') {
    return rule.countMode === 'elapsed' ? '满 100 天（起点+100 天）' : '含起始日第 100 天（起点+99 天）';
  }
  return `第 ${index} 个间隔`;
}

/**
 * List occurrences in a civil-date range.  `from` and `to` are inclusive.
 * @returns {{ok:true, occurrences:Array<{date:string,index:number,label:string}>}|{ok:false, code:string}}
 */
export function listOccurrences(rule, startDate, options = {}) {
  if (!isRecord(rule) || !DATE_RULE_KINDS.includes(rule.kind)) return { ok: false, code: 'invalid-rule' };
  if (!isValidDateString(startDate)) return { ok: false, code: 'invalid-start-date' };
  const from = options.from ?? startDate;
  const to = options.to ?? null;
  if (!isValidDateString(from)) return { ok: false, code: 'invalid-from-date' };
  if (to !== null && !isValidDateString(to)) return { ok: false, code: 'invalid-to-date' };
  const rawLimit = options.limit ?? 100;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 100;
  if (to !== null && from > to) return { ok: true, occurrences: [] };

  const single = (rule.kind === 'fixed-solar' && rule.repeat === 'once') || rule.kind === 'hundred-day';
  let index = firstSeriesIndex(rule);
  const occurrences = [];
  for (let scan = 0; scan < MAX_SCAN; scan += 1) {
    const date = occurrenceForIndex(rule, startDate, index);
    if (date === null) {
      if (single) break;
      index += 1;
      continue;
    }
    if (to !== null && date > to) break;
    if (date >= from) {
      occurrences.push({ date, index, label: occurrenceLabel(rule, index, date) });
      if (occurrences.length >= limit) break;
    }
    if (single) break;
    index += 1;
  }
  return { ok: true, occurrences };
}

export function occurrenceDates(rule, startDate, options = {}) {
  const result = listOccurrences(rule, startDate, options);
  return result.ok ? result.occurrences.map((entry) => entry.date) : [];
}

export function nextOccurrence(rule, startDate, from = startDate) {
  const result = listOccurrences(rule, startDate, { from, limit: 1 });
  return result.ok ? result.occurrences[0] ?? null : null;
}

export function isOccurrenceDate(rule, startDate, date) {
  if (!isValidDateString(date)) return false;
  const result = listOccurrences(rule, startDate, { from: date, to: date, limit: 1 });
  return result.ok && result.occurrences.length > 0;
}

function unitText(unit) {
  return { day: '天', week: '周', month: '个月', year: '年' }[unit] ?? unit;
}

/** Human-readable algorithm label; never contains an event title/note/draft. */
export function describeRule(rule, context = {}) {
  let text;
  if (rule.kind === 'fixed-solar') {
    text = rule.repeat === 'once'
      ? '公历固定日（一次 / once）'
      : `公历固定日（每年 / yearly，按起点月日；2 月 29 日策略 ${rule.feb29Policy}）`;
  } else if (rule.kind === 'yearly-anniversary') {
    text = `周年（每年 / yearly，从起点起第 n 周年；2 月 29 日策略 ${rule.feb29Policy}）`;
  } else if (rule.kind === 'monthly') {
    text = '满月（每自然月 / anchored natural months；n=1 为第 1 个月，月末按起点日夹取）';
  } else if (rule.kind === 'hundred-day') {
    text = rule.countMode === 'elapsed'
      ? '百日（满 100 天 / elapsed；起点+100 天）'
      : '百日（含起始日第 100 天 / inclusive；起点+99 天）';
  } else {
    text = `自定义间隔（每 ${rule.every} ${unitText(rule.unit)} / anchored，n>=1`
      + `${rule.unit === 'year' ? `；2 月 29 日策略 ${rule.feb29Policy}` : ''}）`;
  }
  const startDate = typeof context.startDate === 'string' ? context.startDate : '';
  const timeZone = typeof context.startTimeZone === 'string' ? context.startTimeZone : '';
  const startTime = typeof context.startTime === 'string' ? context.startTime : '';
  if (startDate) {
    text += `；起点 ${startDate}${startTime ? ` ${startTime}` : ''}${timeZone ? ` (${timeZone})` : ''}`;
  }
  return text;
}

/** Preview warnings that explain non-obvious calendar choices. */
export function ruleWarnings(rule, startDate) {
  const warnings = [];
  if (!isRecord(rule) || !isValidDateString(startDate)) return warnings;
  const parsed = parseDateString(startDate);
  if (parsed.month === 2 && parsed.day === 29 && needsFeb29Policy(rule)) {
    warnings.push({
      code: 'feb29-policy',
      message: `起点为 2 月 29 日；非闰年按 ${rule.feb29Policy} 处理。`,
      policy: rule.feb29Policy,
    });
  }
  if (parsed.day > 28 && usesMonthClamp(rule)) {
    warnings.push({
      code: 'month-end-anchored',
      message: '起点日大于目标月份天数时夹取到该月最后一天；后续月份仍按原始起点日计算。',
      startDay: parsed.day,
    });
  }
  if (rule.kind === 'hundred-day') {
    warnings.push({
      code: 'hundred-day-count-mode',
      message: rule.countMode === 'elapsed'
        ? '计数方式为“满 100 天”（起点+100 天）。'
        : '计数方式为“含起始日第 100 天”（起点+99 天）。',
      countMode: rule.countMode,
    });
  }
  return warnings;
}

/**
 * Build the current G-facing reminder nodes for one stored E record.
 * Pure: the caller supplies now.  No G call, authorization check, timer or
 * external delivery exists here.  Hidden titles/notes/drafts never enter a
 * node; skips suppress every node for that occurrence date.
 */
export function reminderNodesForRecord(record, { nowUtcMs, lookbackDays = REMINDER_LOOKBACK_DAYS, horizonDays = REMINDER_HORIZON_DAYS } = {}) {
  if (!isRecord(record) || record.status !== 'active' || record.silent === true) return [];
  const reminder = record.reminder;
  if (!isRecord(reminder)) return [];
  if (reminder.mode !== 'advance' && reminder.mode !== 'on-day') return [];
  if (!isValidTimeZone(record.startTimeZone)) return [];
  if (!isValidDateString(record.startDate) || !isValidClock(reminder.at)) return [];
  const armedAt = Number.isFinite(reminder.armedAtUtcMs)
    ? reminder.armedAtUtcMs
    : (Number.isFinite(record.createdAtUtcMs) ? record.createdAtUtcMs
      : (Number.isFinite(record.createdAt) ? record.createdAt : null));
  if (armedAt === null) return [];
  const now = Number.isFinite(nowUtcMs) ? nowUtcMs : Date.now();
  const timeZone = record.startTimeZone;
  const localToday = localDateOf(now, timeZone);
  if (!localToday) return [];
  const offsets = reminder.mode === 'on-day' ? [0] : (Array.isArray(reminder.offsetsDays) ? reminder.offsetsDays : []);
  const validOffsets = offsets.filter((offset) => Number.isInteger(offset) && (reminder.mode === 'on-day' ? offset === 0 : offset >= 1));
  if (validOffsets.length === 0) return [];
  const maxOffset = Math.max(...validOffsets);
  const fromDate = addDays(localToday, -lookbackDays);
  const toDate = addDays(localToday, horizonDays + maxOffset);
  if (!fromDate || !toDate) return [];
  const list = listOccurrences(record.rule, record.startDate, { from: fromDate, to: toDate, limit: 2000 });
  if (!list.ok) return [];
  const skips = new Set(Array.isArray(record.skips) ? record.skips : []);
  const lookbackStart = now - lookbackDays * DAY_MS;
  const nodes = new Map();
  for (const occurrence of list.occurrences) {
    if (skips.has(occurrence.date)) continue;
    for (const offset of validOffsets) {
      const dueDate = addDays(occurrence.date, -offset);
      if (!dueDate) continue;
      const boundary = resolvePeriodicBoundary(`${dueDate}T${reminder.at}`, timeZone);
      if (!boundary.ok) continue;
      const dueAtUtcMs = boundary.utcMs;
      if (!Number.isFinite(dueAtUtcMs)) continue;
      if (dueAtUtcMs < armedAt) continue;
      if (dueAtUtcMs < lookbackStart) continue;
      const node = offset === 0 ? 'on-day' : `advance-${offset}d`;
      const eventId = `${record.id}:${occurrence.date}:${node}`;
      if (nodes.has(eventId)) continue;
      const hidden = record.hidden === true;
      nodes.set(eventId, {
        eventId,
        recordId: record.id,
        occurrenceDate: occurrence.date,
        node,
        dueAtUtcMs,
        createdAtUtcMs: armedAt,
        armedAtUtcMs: armedAt,
        sourceRevision: Number.isInteger(record.revision) ? record.revision : 0,
        title: hidden ? GENERIC_REMINDER_TITLE : record.title,
        summary: hidden ? null : (record.note ?? null),
        workspaceId: record.workspaceId,
        contextAudience: record.audience,
        source: 'dates-occasion',
        category: 'dates-occasion',
        kind: 'date-reminder',
        mergeGroup: null,
      });
    }
  }
  return [...nodes.values()].sort((left, right) => left.dueAtUtcMs - right.dueAtUtcMs
    || left.eventId.localeCompare(right.eventId));
}
