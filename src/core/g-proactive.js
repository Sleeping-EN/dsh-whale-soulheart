/**
 * 4.7.0 G proactive communication — pure policy and decision primitives.
 *
 * This phase has no external delivery and no production model adapter. The
 * functions here only answer "may this already-authorized candidate be shown in
 * the local reminder centre now?". A missing capability is reported as
 * capability-unavailable and is never recorded as voluntary quiet.
 */
import {
  addLocalDays, formatLocalDateTime, formatUtcOffset, isValidTimeZone, localDateOf,
  localToUtcCandidates, offsetMinutesAt, resolvePeriodicBoundary,
} from './rhythm-window.js';

export const G_PROACTIVE_SCHEMA_VERSION = 1;
export const G_CHANNELS = Object.freeze(['local-reminder-center']);
export const G_PACE_MODES = Object.freeze(['fixed', 'dynamic', 'delegated', 'unlimited']);
export const G_QUIET_MODES = Object.freeze(['none', 'absolute', 'conditional', 'flexible']);
export const G_DEFER_MODES = Object.freeze(['delay', 'drop']);
export const G_DECISION_OUTCOMES = Object.freeze([
  'communicate', 'wait', 'merge', 'drop', 'block', 'capability-unavailable', 'quiet',
]);
export const G_DELIVERY_OUTCOMES = Object.freeze([
  'unauthorized', 'quiet', 'deferred', 'merged', 'expired', 'stored-local',
  'channel-accepted', 'delivered', 'unknown', 'failed', 'cancelled',
]);

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function text(value, max = 160) {
  return typeof value === 'string' && value.trim() && value.trim().length <= max && !/[\r\n]/.test(value) ? value.trim() : null;
}
function int(value, min, max) { return Number.isInteger(value) && value >= min && value <= max; }
function fail(code) { return { ok: false, code }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }

function normalizeQuietWindow(input) {
  if (!record(input) || typeof input.start !== 'string' || typeof input.end !== 'string') return null;
  if (!CLOCK.test(input.start) || !CLOCK.test(input.end)) return null;
  return { start: input.start, end: input.end };
}

/**
 * Validate the user-visible G policy. The target scope is always the trusted
 * Host scope supplied by the caller; source candidates can never widen it.
 */
export function validateGPolicy(input, expectedScope = null) {
  if (!record(input)) return fail('invalid-g-policy');
  if (input.schemaVersion !== undefined && input.schemaVersion !== G_PROACTIVE_SCHEMA_VERSION) return fail('unsupported-g-policy');
  const workspaceId = text(input.workspaceId);
  const sessionId = text(input.sessionId);
  const contextAudience = text(input.contextAudience);
  if (!workspaceId) return fail('workspace-required');
  if (!sessionId) return fail('session-required');
  if (!contextAudience) return fail('audience-required');
  if (expectedScope && (workspaceId !== expectedScope.workspaceId || sessionId !== expectedScope.sessionId
    || contextAudience !== expectedScope.contextAudience)) return fail('target-scope-mismatch');
  const channel = input.channel ?? 'local-reminder-center';
  if (!G_CHANNELS.includes(channel)) return fail('invalid-channel');
  if (!isValidTimeZone(input.timeZone)) return fail('invalid-timezone');
  if (!record(input.sources) || typeof input.sources.timedReview !== 'boolean') return fail('invalid-sources');
  if (input.sources.dates !== undefined && typeof input.sources.dates !== 'boolean') return fail('invalid-sources');
  const source = { timedReview: input.sources.timedReview };
  // Optional for backward compatibility: a policy without `dates` is F-only.
  if (input.sources.dates !== undefined) source.dates = input.sources.dates;
  const paceMode = input.paceMode ?? 'fixed';
  if (!G_PACE_MODES.includes(paceMode)) return fail('invalid-pace-mode');
  const defer = input.defer ?? 'delay';
  if (!G_DEFER_MODES.includes(defer)) return fail('invalid-defer-policy');
  const dueWindowMinutes = input.dueWindowMinutes ?? 1440;
  if (!int(dueWindowMinutes, 1, 10080)) return fail('invalid-due-window');
  const includeExistingTimedReviews = input.includeExistingTimedReviews === true;
  const mergeSameBatch = input.mergeSameBatch !== false;
  if (!record(input.quiet)) return fail('invalid-quiet-policy');
  const quietMode = input.quiet.mode ?? 'none';
  if (!G_QUIET_MODES.includes(quietMode)) return fail('invalid-quiet-policy');
  const rawWindows = input.quiet.windows ?? [];
  if (!Array.isArray(rawWindows) || rawWindows.length > 12) return fail('invalid-quiet-window');
  const windows = [];
  for (const raw of rawWindows) {
    const normalized = normalizeQuietWindow(raw);
    if (!normalized) return fail('invalid-quiet-window');
    if (!windows.some((item) => item.start === normalized.start && item.end === normalized.end)) windows.push(normalized);
  }
  if (quietMode !== 'none' && windows.length === 0) return fail('quiet-window-required');
  if (quietMode === 'none' && windows.length > 0) return fail('quiet-window-without-mode');
  const rawExceptions = input.quiet.exceptions ?? [];
  if (!Array.isArray(rawExceptions) || rawExceptions.length > 20) return fail('invalid-quiet-exceptions');
  const exceptions = [];
  for (const item of rawExceptions) {
    const value = text(item, 80);
    if (!value) return fail('invalid-quiet-exceptions');
    if (!exceptions.includes(value)) exceptions.push(value);
  }
  const quiet = { mode: quietMode, windows, exceptions: quietMode === 'conditional' || quietMode === 'flexible' ? exceptions : [] };
  if (!record(input.limits)) return fail('invalid-limits');
  const daily = input.limits.daily === undefined ? null : input.limits.daily;
  const weekly = input.limits.weekly === undefined ? null : input.limits.weekly;
  for (const [name, value] of [['daily', daily], ['weekly', weekly]]) {
    if (value !== null && !int(value, 0, 100000)) return fail(`invalid-${name}-limit`);
  }
  if (!int(input.limits.minIntervalMs ?? 0, 0, 31 * 24 * 60 * 60 * 1000)) return fail('invalid-min-interval');
  const minIntervalMs = input.limits.minIntervalMs ?? 0;
  if (paceMode === 'unlimited' && (daily !== null || weekly !== null)) return fail('unlimited-pace-requires-no-limit');
  return {
    ok: true,
    policy: {
      schemaVersion: G_PROACTIVE_SCHEMA_VERSION,
      workspaceId, sessionId, contextAudience, channel,
      sources: source, timeZone: input.timeZone, quiet,
      limits: { daily, weekly, minIntervalMs },
      paceMode, defer, dueWindowMinutes, includeExistingTimedReviews, mergeSameBatch,
    },
  };
}

function clockMinutes(value) {
  const match = CLOCK.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function localMinutes(utcMs, timeZone) {
  const formatted = formatLocalDateTime(utcMs, timeZone);
  if (!formatted) return null;
  const match = /T(\d{2}):(\d{2})/.exec(formatted);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function localDateTime(tz, date, clock) {
  const result = resolvePeriodicBoundary(`${date}T${clock}`, tz);
  return result?.ok ? result.utcMs : null;
}
function windowActiveAt(minutes, window) {
  const start = clockMinutes(window.start); const end = clockMinutes(window.end);
  if (start === null || end === null) return false;
  if (start === end) return true; // start===end is a deliberate full-day quiet window
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
/**
 * The active quiet window and the instant it ends. Returns active:false when
 * no window covers now. start===end denotes a full-day window.
 */
export function quietStateAt(nowUtcMs, quiet, timeZone) {
  if (!quiet || quiet.mode === 'none' || !Array.isArray(quiet.windows) || quiet.windows.length === 0) return { active: false, nextEndAtUtcMs: null };
  const minutes = localMinutes(nowUtcMs, timeZone);
  const date = localDateOf(nowUtcMs, timeZone);
  if (minutes === null || !date) return { active: false, nextEndAtUtcMs: null };
  let best = null;
  for (const window of quiet.windows) {
    if (!windowActiveAt(minutes, window)) continue;
    const start = clockMinutes(window.start); const end = clockMinutes(window.end);
    let endDate = date;
    if (start === end) endDate = addLocalDays(date, 1);
    else if (start > end && minutes >= start) endDate = addLocalDays(date, 1);
    if (start === end) endDate = addLocalDays(date, 1);
    let endAt = localDateTime(timeZone, endDate, window.end);
    if (endAt === null) endAt = nowUtcMs + 60 * 60 * 1000;
    if (endAt <= nowUtcMs) endAt = nowUtcMs + 60 * 60 * 1000;
    if (best === null || endAt < best) best = endAt;
  }
  return best === null ? { active: false, nextEndAtUtcMs: null } : { active: true, nextEndAtUtcMs: best };
}

/** Local day/week keys used for persisted hard-limit accounting. */
export function gWeekKey(utcMs, timeZone) {
  const date = localDateOf(utcMs, timeZone);
  if (!date) return null;
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  const weekday = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(value.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((value.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${value.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
export function gPeriodKeys(utcMs, timeZone) {
  return { dayKey: localDateOf(utcMs, timeZone), weekKey: gWeekKey(utcMs, timeZone) };
}
export function nextGPeriodBoundary(utcMs, timeZone, kind = 'daily') {
  const date = localDateOf(utcMs, timeZone);
  if (!date) return null;
  if (kind === 'daily') return localDateTime(timeZone, addLocalDays(date, 1), '00:00');
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
  return localDateTime(timeZone, addLocalDays(date, 8 - weekday), '00:00');
}
export function gAllowedWindowText(policy) {
  if (policy.quiet.mode === 'none') return '全天 (24/7)';
  if (policy.quiet.windows.length === 1) {
    const { start, end } = policy.quiet.windows[0];
    if (start === end) return '无（全天静默）';
    if (clockMinutes(start) > clockMinutes(end)) return `${end}–${start}`;
    return `${end}–次日${start}`;
  }
  return '见静默时段（取补集）';
}
export function describeGPolicy(policy) {
  const limits = policy.limits;
  const daily = limits.daily === null ? '不限' : String(limits.daily);
  const weekly = limits.weekly === null ? '不限' : String(limits.weekly);
  const quiet = policy.quiet.mode === 'none' ? '不设静默'
    : `${policy.quiet.mode}：${policy.quiet.windows.map((w) => `${w.start}–${w.end}`).join('、')}`;
  const lines = [
    `目标 ${policy.workspaceId} / ${policy.sessionId} · 受众 ${policy.contextAudience} · 通道 ${policy.channel}`,
    `时区 ${policy.timeZone} · 允许时段 ${gAllowedWindowText(policy)} · 静默 ${quiet}`,
    `每日上限 ${daily} · 每周上限 ${weekly} · 最短间隔 ${limits.minIntervalMs}ms · 节奏 ${policy.paceMode} · 延后策略 ${policy.defer}`,
    `到期窗口 ${policy.dueWindowMinutes} 分钟 · ${policy.includeExistingTimedReviews ? '包含' : '不包含'}旧预约 · 本地提醒中心（仅打开/刷新可见，不保证后台送达）`,
  ];
  if (policy.sources && Object.prototype.hasOwnProperty.call(policy.sources, 'dates')) {
    lines.push(`日期/纪念日提醒来源：${policy.sources.dates === true ? '已启用' : '未启用'}`);
  }
  return lines.join('。');
}

const ZH_NUMBER = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function smallNumber(raw) {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '十') return 10;
  if (/^[一二两三四五六七八九]?十[一二三四五六七八九]?$/.test(raw)) {
    const [left, right] = raw.split('十');
    return (left ? ZH_NUMBER[left] : 1) * 10 + (right ? ZH_NUMBER[right] : 0);
  }
  return Object.prototype.hasOwnProperty.call(ZH_NUMBER, raw) ? ZH_NUMBER[raw] : null;
}

/**
 * Deliberately small, deterministic parser. It accepts the documented sample
 * language and a few adjacent forms; everything else is returned for
 * clarification rather than guessed. No model is involved.
 */
export function parseGPolicyText(input) {
  if (typeof input !== 'string' || !input.trim()) return fail('g-rule-empty');
  const clauses = input.split(/[，,。.;；\n]+/).map((value) => value.trim()).filter(Boolean);
  const patch = {};
  let quiet = null; let daytime = false; let daily; let weekly; let minIntervalMs; let includeExisting;
  const unknown = [];
  for (const original of clauses) {
    let clause = original.replace(/^(请|请帮我|帮我|我希望|希望|以后)/, '').trim();
    let understood = false;
    if (/只在白天.*提醒|只在白天.*回顾|only during the day|daytime only/i.test(clause)) {
      quiet = { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: [] };
      daytime = true; understood = true;
      clause = clause.replace(/只在白天|only during the day|daytime only/ig, '').replace(/提醒我|回顾日记|提醒|回顾|日记|diary|remind|review|my|the|please/ig, '').trim();
    }
    const dayMatch = /每天最多\s*([0-9]+|[零一二两三四五六七八九十]+)\s*次/.exec(clause);
    if (dayMatch) { const n = smallNumber(dayMatch[1]); if (n !== null) { daily = n; understood = true; clause = clause.replace(dayMatch[0], '').trim(); } }
    const weekMatch = /每周最多\s*([0-9]+|[零一二两三四五六七八九十]+)\s*次/.exec(clause);
    if (weekMatch) { const n = smallNumber(weekMatch[1]); if (n !== null) { weekly = n; understood = true; clause = clause.replace(weekMatch[0], '').trim(); } }
    if (/不设每日上限|每日不限|unlimited per day/i.test(clause)) { daily = null; understood = true; clause = clause.replace(/不设每日上限|每日不限|unlimited per day/ig, '').trim(); }
    if (/不设每周上限|每周不限|unlimited per week/i.test(clause)) { weekly = null; understood = true; clause = clause.replace(/不设每周上限|每周不限|unlimited per week/ig, '').trim(); }
    const dayOnly = /每天最多\s*0\s*次/.exec(original);
    if (dayOnly) { daily = 0; understood = true; }
    const minMatch = /最短间隔\s*([0-9]+)\s*(分钟|小时)/.exec(clause);
    if (minMatch) { const amount = Number(minMatch[1]); minIntervalMs = minMatch[2] === '小时' ? amount * 60 * 60 * 1000 : amount * 60 * 1000; understood = true; clause = clause.replace(minMatch[0], '').trim(); }
    if (/不包含旧预约|不要旧预约|no existing/i.test(clause)) { includeExisting = false; understood = true; clause = clause.replace(/不包含旧预约|不要旧预约|no existing/ig, '').trim(); }
    else if (/包含旧预约|include existing/i.test(clause)) { includeExisting = true; understood = true; clause = clause.replace(/包含旧预约|include existing/ig, '').trim(); }
    if (/延后/.test(clause) && clause.replace(/延后|delay/ig, '').trim() === '') { patch.defer = 'delay'; understood = true; clause = ''; }
    if (/丢弃/.test(clause) && clause.replace(/丢弃|drop/ig, '').trim() === '') { patch.defer = 'drop'; understood = true; clause = ''; }
    // Remaining filler after recognized phrases is harmless only if it contains
    // no new rule-like content. Anything else is a real clarification request.
    if (understood) {
      const residue = clause.replace(/提醒我|提醒|回顾日记|回顾|日记|请|帮我|我|想|希望|以后|的|了|吧|呀|啊|哦|and|me|to|my|diary|review|remind|only|at most|once|a day|per day|\s/ig, '').trim();
      if (residue) unknown.push(original);
      continue;
    }
    if (!unknown.includes(original)) unknown.push(original);
  }
  if (unknown.length > 0) return { ok: false, code: 'g-rule-clarification-required', unknownClauses: unknown };
  if (daytime) patch.daytime = true;
  patch.quiet = quiet ?? patch.quiet;
  if (daily !== undefined || weekly !== undefined || minIntervalMs !== undefined) {
    patch.limits = {};
    if (daily !== undefined) patch.limits.daily = daily;
    if (weekly !== undefined) patch.limits.weekly = weekly;
    if (minIntervalMs !== undefined) patch.limits.minIntervalMs = minIntervalMs;
  }
  if (includeExisting !== undefined) patch.includeExistingTimedReviews = includeExisting;
  return { ok: true, patch };
}

function normalizedCandidate(candidate, policy, index) {
  if (!record(candidate)) return { ok: false, code: 'invalid-candidate' };
  const id = text(candidate.id ?? candidate.candidateId, 120) ?? `candidate-${index}`;
  if (!record(candidate.source) && typeof candidate.source !== 'string') return { ok: false, code: 'invalid-source-type' };
  const source = typeof candidate.source === 'string' ? candidate.source : candidate.source?.type;
  if (!['delegated-timed-review', 'autonomous-synthetic', 'autonomous-share', 'local-advice', 'dates-occasion'].includes(source)) return { ok: false, code: 'invalid-source-type' };
  if (candidate.workspaceId !== policy.workspaceId || candidate.sessionId !== policy.sessionId
    || candidate.contextAudience !== policy.contextAudience) return { ok: false, code: 'target-scope-mismatch' };
  if (candidate.channel !== policy.channel) return { ok: false, code: 'channel-mismatch' };
  if (typeof candidate.eventId !== 'string' || !candidate.eventId.trim()) return { ok: false, code: 'event-id-required' };
  if (!Number.isFinite(candidate.dueAtUtcMs) || !Number.isFinite(candidate.expiresAtUtcMs)) return { ok: false, code: 'invalid-window' };
  if (candidate.expiresAtUtcMs < candidate.dueAtUtcMs) return { ok: false, code: 'invalid-window' };
  const category = text(candidate.category, 80)
    ?? (source === 'delegated-timed-review' ? 'timed-review' : source === 'dates-occasion' ? 'dates-occasion' : 'synthetic-share');
  const mergeGroup = text(candidate.mergeGroup, 120) ?? null;
  return { ok: true, candidate: { ...candidate, id, source, category, mergeGroup } };
}

/**
 * Decision interface for one authorization scope. Synthetic callers and the
 * real F-delegated path pass the same candidate shape. Pure: no I/O, no model.
 */
export function evaluateGProactive({ candidates = [], policy = null, context = {} } = {}) {
  if (!Array.isArray(candidates)) return { ok: false, code: 'invalid-candidates' };
  if (policy === null) {
    return { ok: true, decisions: candidates.map((candidate, index) => ({ candidateId: record(candidate) && typeof candidate.id === 'string' ? candidate.id : String(index), outcome: 'block', reason: 'unauthorized' })) };
  }
  const nowUtcMs = Number.isFinite(context.nowUtcMs) ? context.nowUtcMs : Date.now();
  const authorizationStatus = context.authorization?.status ?? 'off';
  const authorizationVersion = context.authorization?.version ?? 0;
  const stopBarrier = context.stopBarrier === true;
  const autonomyResting = context.autonomyResting === true;
  const delivered = new Set(Array.isArray(context.deliveredEventIds) ? context.deliveredEventIds : []);
  const reserved = new Set(Array.isArray(context.reservedEventIds) ? context.reservedEventIds : []);
  const cancelled = new Set(Array.isArray(context.cancelledEventIds) ? context.cancelledEventIds : []);
  const terminal = new Set(Array.isArray(context.terminalEventIds) ? context.terminalEventIds : []);
  const usage = context.usage ?? {};
  const capabilities = context.capabilities ?? {};
  const results = [];
  const normalized = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const input = candidates[index];
    const base = normalizedCandidate(input, policy, index);
    if (!base.ok) {
      results.push({ candidateId: record(input) && typeof input.id === 'string' ? input.id : `candidate-${index}`, outcome: 'block', reason: base.code });
      continue;
    }
    const candidate = base.candidate;
    normalized.push(candidate);
    const emit = (outcome, reason, extra = {}) => { const idx = results.length; results.push({ candidateId: candidate.id, outcome, reason, ...extra }); return idx; };
    if (authorizationStatus !== 'active') { emit('block', authorizationStatus === 'paused' ? 'paused' : authorizationStatus === 'stopped' ? 'stopped' : 'unauthorized'); continue; }
    if (stopBarrier) { emit('block', 'stop-pending'); continue; }
    if (!Number.isInteger(candidate.authorizationVersion) || candidate.authorizationVersion !== authorizationVersion) { emit('block', 'authorization-version-mismatch'); continue; }
    // The dates source is separately authorized and defaults to off. Check the
    // live policy here as well as during service-side candidate generation, so
    // a direct core caller cannot deliver a date reminder without the toggle.
    if (candidate.source === 'dates-occasion' && policy.sources?.dates !== true) { emit('block', 'source-disabled'); continue; }
    if (candidate.sourceValid === false) { emit('block', 'source-invalid'); continue; }
    if (context.sourceValid === false) { emit('block', 'source-invalid'); continue; }
    if (cancelled.has(candidate.eventId)) { emit('block', 'source-cancelled'); continue; }
    if (terminal.has(candidate.eventId)) { emit('drop', 'previously-dropped'); continue; }
    if (autonomyResting && candidate.source === 'autonomous-synthetic') { emit('wait', 'autonomy-resting', { retryAtUtcMs: context.autonomyRestUntilUtcMs ?? null }); continue; }
    if (nowUtcMs < candidate.dueAtUtcMs) { emit('wait', 'not-due', { retryAtUtcMs: candidate.dueAtUtcMs }); continue; }
    if (nowUtcMs > candidate.expiresAtUtcMs) { emit('drop', 'expired'); continue; }
    if (delivered.has(candidate.eventId) || reserved.has(candidate.eventId)) { emit('drop', 'duplicate'); continue; }
    if (candidate.preferQuiet === true) { emit('quiet', 'candidate-chose-quiet'); continue; }
    const quietNow = quietStateAt(nowUtcMs, policy.quiet, policy.timeZone);
    if (quietNow.active) {
      if (policy.quiet.mode === 'absolute') {
        if (policy.defer === 'drop') emit('drop', 'quiet-absolute');
        else emit('wait', 'quiet-absolute', { retryAtUtcMs: quietNow.nextEndAtUtcMs });
        continue;
      }
      if (policy.quiet.mode === 'conditional') {
        if (!policy.quiet.exceptions.includes(candidate.category)) {
          if (policy.defer === 'drop') emit('drop', 'quiet-conditional');
          else emit('wait', 'quiet-conditional', { retryAtUtcMs: quietNow.nextEndAtUtcMs });
          continue;
        }
      } else if (policy.quiet.mode === 'flexible') {
        if (capabilities.quietJudgment !== true) { emit('wait', 'quiet-flexible-uncertain', { retryAtUtcMs: quietNow.nextEndAtUtcMs }); continue; }
        if (!policy.quiet.exceptions.includes(candidate.category)) {
          if (policy.defer === 'drop') emit('drop', 'quiet-flexible');
          else emit('wait', 'quiet-flexible', { retryAtUtcMs: quietNow.nextEndAtUtcMs });
          continue;
        }
      }
    }
    if (policy.paceMode === 'delegated') {
      if (capabilities.delegatedDecision !== true) { emit('capability-unavailable', 'delegated-decision-unavailable'); continue; }
      const verdict = candidate.delegatedVerdict;
      if (['quiet', 'wait', 'drop'].includes(verdict)) { emit(verdict === 'drop' ? 'drop' : verdict, 'delegated-verdict'); continue; }
      if (verdict !== 'communicate') { emit('capability-unavailable', 'delegated-verdict-missing'); continue; }
    }
    if (context.unanswered === true && candidate.source === 'autonomous-synthetic') {
      if (candidate.kind === 'retry' || candidate.retryOf || candidate.followUpOf) { emit('block', 'retry-cannot-prompt'); continue; }
      if (candidate.kind !== 'new-message' || candidate.evidence !== true) {
        emit(policy.defer === 'drop' ? 'drop' : 'wait', 'unanswered'); continue;
      }
    }
    if (candidate.ambiguous === true) { emit('wait', 'ambiguous-reduce-contact'); continue; }
    const daily = policy.limits.daily; const weekly = policy.limits.weekly;
    const dailyUsed = Number.isFinite(usage.dailyCount) ? usage.dailyCount : 0;
    const weeklyUsed = Number.isFinite(usage.weeklyCount) ? usage.weeklyCount : 0;
    if (daily === 0 || weekly === 0) { emit('block', daily === 0 ? 'daily-limit-zero' : 'weekly-limit-zero'); continue; }
    if (daily !== null && dailyUsed >= daily) {
      emit(policy.defer === 'drop' ? 'drop' : 'wait', 'daily-limit', { retryAtUtcMs: nextGPeriodBoundary(nowUtcMs, policy.timeZone, 'daily') }); continue;
    }
    if (weekly !== null && weeklyUsed >= weekly) {
      emit(policy.defer === 'drop' ? 'drop' : 'wait', 'weekly-limit', { retryAtUtcMs: nextGPeriodBoundary(nowUtcMs, policy.timeZone, 'weekly') }); continue;
    }
    const last = Number.isFinite(usage.lastDeliveredAtUtcMs) ? usage.lastDeliveredAtUtcMs : null;
    if (policy.limits.minIntervalMs > 0 && last !== null && nowUtcMs < last + policy.limits.minIntervalMs) {
      emit(policy.defer === 'drop' ? 'drop' : 'wait', 'min-interval', { retryAtUtcMs: last + policy.limits.minIntervalMs }); continue;
    }
    emit('communicate', 'allowed');
  }
  // Merge only candidates that passed every check and share the same policy
  // scope, audience, channel and explicit mergeGroup. Never across scopes.
  const groups = new Map();
  for (let i = 0; i < results.length; i += 1) {
    if (results[i].outcome !== 'communicate') continue;
    const candidate = normalized.find((item) => item.id === results[i].candidateId);
    if (!candidate?.mergeGroup || policy.mergeSameBatch !== true) continue;
    const key = [policy.workspaceId, policy.sessionId, policy.contextAudience, policy.channel, candidate.mergeGroup].join('\u0000');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    const first = indexes[0];
    results[first].mergedEventIds = indexes.map((index) => normalized.find((item) => item.id === results[index].candidateId)?.eventId).filter(Boolean);
    for (const index of indexes.slice(1)) { results[index].outcome = 'merge'; results[index].reason = 'merged-same-authorization-scope'; results[index].mergeWith = results[first].candidateId; }
  }
  return { ok: true, decisions: results, nowUtcMs };
}
