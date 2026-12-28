import { isValidTimeZone, resolveAt } from './rhythm-window.js';

/**
 * 4.10 cross-module autonomous life coordinator (A opportunity driven).
 * This is a policy layer, not a new Soulheart module and not a scheduler.
 */
export const AUTONOMOUS_LIFE_SCHEMA_VERSION = 1;
export const LIFE_PRESETS = Object.freeze(['manual', 'quiet-companion', 'explore']);
export const LIFE_MODES = Object.freeze(['manual', 'quiet-companion', 'explore', 'custom']);
export const LIFE_ACTIVITY_KEYS = Object.freeze(['learning', 'review', 'diaryDraft', 'share', 'dream']);
export const LIFE_SLEEP_MODES = Object.freeze(['stop', 'low-frequency']);
export const LIFE_CONTEXT_KEYS = Object.freeze(['agentMood', 'memorySummary', 'personaSummary']);
export const LIFE_LOW_AGENT_ENERGY = 35;
export const LIFE_MIN_SLEEP_INTERVAL_MS = 15 * 60 * 1000;
export const LIFE_MAX_SLEEP_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const LIFE_DEFAULT_SLEEP_INTERVAL_MS = 2 * 60 * 60 * 1000;

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });

function normalizedScope(input, expectedScope) {
  const workspaceId = text(input?.workspaceId);
  const sessionId = text(input?.sessionId);
  const contextAudience = text(input?.contextAudience) ?? 'owner';
  if (!workspaceId) return fail('workspace-required');
  if (!sessionId) return fail('session-required');
  if (contextAudience !== 'owner') return fail('life-owner-audience-required');
  if (expectedScope && (workspaceId !== expectedScope.workspaceId || sessionId !== expectedScope.sessionId
    || contextAudience !== (expectedScope.contextAudience ?? 'owner'))) return fail('target-scope-mismatch');
  return { ok: true, scope: { workspaceId, sessionId, contextAudience } };
}

const DEFAULT_ACTIVITIES = Object.freeze({ learning: false, review: false, diaryDraft: false, share: false, dream: false });
const DEFAULT_CONTEXT = Object.freeze({ agentMood: false, memorySummary: false, personaSummary: false });

export function presetLifePolicy(preset, scopeInput, { timeZone = 'UTC' } = {}) {
  if (!LIFE_PRESETS.includes(preset)) return fail('life-preset-invalid');
  const base = {
    mode: preset,
    workspaceId: scopeInput?.workspaceId,
    sessionId: scopeInput?.sessionId,
    contextAudience: scopeInput?.contextAudience ?? 'owner',
    timeZone,
    activities: { ...DEFAULT_ACTIVITIES },
    context: { ...DEFAULT_CONTEXT },
    dailyActivityLimit: 0,
    minIntervalMs: 60 * 60 * 1000,
    sleep: { during: 'stop', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
  };
  if (preset === 'quiet-companion') {
    return {
      ...base,
      activities: { learning: false, review: true, diaryDraft: true, share: false, dream: false },
      context: { agentMood: true, memorySummary: false, personaSummary: true },
      dailyActivityLimit: 2,
      minIntervalMs: 2 * 60 * 60 * 1000,
    };
  }
  if (preset === 'explore') {
    return {
      ...base,
      activities: { learning: true, review: true, diaryDraft: true, share: true, dream: true },
      context: { agentMood: true, memorySummary: true, personaSummary: true },
      dailyActivityLimit: 4,
      minIntervalMs: 30 * 60 * 1000,
      sleep: { during: 'low-frequency', minIntervalMs: 2 * 60 * 60 * 1000 },
    };
  }
  return base;
}

export function validateLifePolicy(input, expectedScope = null) {
  if (!record(input)) return fail('invalid-life-policy');
  if (input.schemaVersion !== undefined && input.schemaVersion !== AUTONOMOUS_LIFE_SCHEMA_VERSION) {
    return fail('unsupported-life-policy');
  }
  const scoped = normalizedScope(input, expectedScope);
  if (!scoped.ok) return scoped;
  const mode = input.mode ?? 'custom';
  if (!LIFE_MODES.includes(mode)) return fail('invalid-life-mode');
  const rawActivities = input.activities ?? {};
  if (!record(rawActivities)) return fail('invalid-life-activities');
  for (const key of Object.keys(rawActivities)) if (!LIFE_ACTIVITY_KEYS.includes(key)) return fail('invalid-life-activity');
  const activities = {};
  for (const key of LIFE_ACTIVITY_KEYS) {
    const value = rawActivities[key] ?? false;
    if (typeof value !== 'boolean') return fail('invalid-life-activity');
    activities[key] = value;
  }
  const rawContext = input.context ?? {};
  if (!record(rawContext)) return fail('invalid-life-context');
  for (const key of Object.keys(rawContext)) if (!LIFE_CONTEXT_KEYS.includes(key)) return fail('invalid-life-context');
  const context = {};
  for (const key of LIFE_CONTEXT_KEYS) {
    const value = rawContext[key] ?? false;
    if (typeof value !== 'boolean') return fail('invalid-life-context');
    context[key] = value;
  }
  const dailyActivityLimit = input.dailyActivityLimit ?? 0;
  if (!integer(dailyActivityLimit, 0, 24)) return fail('invalid-life-daily-limit');
  const minIntervalMs = input.minIntervalMs ?? 60 * 60 * 1000;
  if (!integer(minIntervalMs, 0, 24 * 60 * 60 * 1000)) return fail('invalid-life-interval');
  const timeZone = text(input.timeZone) ?? 'UTC';
  if (!isValidTimeZone(timeZone)) return fail('invalid-life-time-zone');
  const schedule = input.schedule ?? {};
  if (!record(schedule)) return fail('invalid-life-schedule');
  const sleepAt = text(schedule.sleepAt) ?? '23:00';
  const wakeAt = text(schedule.wakeAt) ?? '07:00';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sleepAt) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(wakeAt)) {
    return fail('invalid-life-schedule');
  }
  const sleepRaw = input.sleep ?? {};
  if (!record(sleepRaw)) return fail('invalid-life-sleep-policy');
  const during = sleepRaw.during ?? 'stop';
  if (!LIFE_SLEEP_MODES.includes(during)) return fail('invalid-life-sleep-policy');
  const sleepInterval = sleepRaw.minIntervalMs ?? LIFE_DEFAULT_SLEEP_INTERVAL_MS;
  if (!integer(sleepInterval, LIFE_MIN_SLEEP_INTERVAL_MS, LIFE_MAX_SLEEP_INTERVAL_MS)) return fail('invalid-life-sleep-interval');
  return {
    ok: true,
    policy: {
      schemaVersion: AUTONOMOUS_LIFE_SCHEMA_VERSION,
      workspaceId: scoped.scope.workspaceId,
      sessionId: scoped.scope.sessionId,
      contextAudience: scoped.scope.contextAudience,
      mode,
      activities,
      context,
      dailyActivityLimit,
      minIntervalMs,
      timeZone,
      schedule: { timeZone, sleepAt, wakeAt },
      sleep: { during, minIntervalMs: sleepInterval },
    },
  };
}

/** Permission names are stable codes; the client localizes them, not the policy. */
export function lifePolicyPermissions(policy) {
  if (!record(policy)) return [];
  const out = [];
  if (policy.activities?.learning) out.push('j:learning');
  if (policy.activities?.review) out.push('f:review');
  if (policy.activities?.diaryDraft) out.push('f:draft-confirm');
  if (policy.activities?.share) out.push('g:local-reminder-candidate');
  if (policy.activities?.dream) out.push('b:simulated-dream-record');
  if (policy.context?.agentMood) out.push('c:agent-mood-read');
  if (policy.context?.memorySummary) out.push('h:summary-read');
  if (policy.context?.personaSummary) out.push('i:summary-read');
  if ((policy.dailyActivityLimit ?? 0) > 0) out.push('a:heartbeat-opportunity');
  return out;
}

export function lifePolicyDiff(previous, next) {
  const fields = ['mode', 'activities', 'context', 'dailyActivityLimit', 'minIntervalMs', 'timeZone', 'schedule', 'sleep'];
  return fields.filter((field) => JSON.stringify(previous?.[field] ?? null) !== JSON.stringify(next?.[field] ?? null))
    .map((field) => ({ field, before: previous?.[field] ?? null, after: next?.[field] ?? null }));
}

export function localDayKey(utcMs, timeZone) {
  if (!Number.isFinite(utcMs)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(utcMs));
    const get = (type) => parts.find((part) => part.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch { return null; }
}

export function lifeSleepAt(policy, routineConfig, nowUtcMs) {
  const tz = routineConfig?.timeZone ?? policy?.timeZone ?? 'UTC';
  const sleepAt = routineConfig?.sleepAt ?? policy?.schedule?.sleepAt ?? '23:00';
  const wakeAt = routineConfig?.wakeAt ?? policy?.schedule?.wakeAt ?? '07:00';
  const overrides = Array.isArray(routineConfig?.overrides) ? routineConfig.overrides : [];
  const result = resolveAt({ timeZone: tz, sleepAt, wakeAt }, overrides, nowUtcMs);
  if (!result.ok) return { ok: false, code: result.code ?? 'sleep-state-unavailable' };
  return {
    ok: true, inSleep: result.phase === 'sleep-window', phase: result.phase,
    timeZone: result.timeZone, nextBoundary: result.nextBoundary ?? null,
  };
}

/**
 * One primary activity at most. The caller persists the reason and side effects.
 * `rest`/`quiet` are always available and never consume a daily activity slot.
 */
export function chooseLifeActivity({
  policy, asleep = false, agentEnergy = null, learningAvailable = false,
  reviewAvailable = false, draftAvailable = false, sharePending = false,
  hasDraftToday = false, lastKind = null,
} = {}) {
  if (!record(policy) || !record(policy.activities)) return { kind: 'quiet', reason: 'no-policy' };
  if (!(policy.dailyActivityLimit > 0) || !Object.values(policy.activities).some(Boolean)) {
    return { kind: 'quiet', reason: 'manual-only' };
  }
  if (sharePending && policy.activities.share && !asleep) return { kind: 'share', reason: 'pending-share-candidate' };
  if (asleep) {
    if (policy.sleep?.during !== 'low-frequency') return { kind: 'rest', reason: 'sleep-stop' };
    if (policy.activities.dream) return { kind: 'dream', reason: 'sleep-low-frequency-dream' };
    if (policy.activities.learning && learningAvailable) return { kind: 'learning', reason: 'sleep-low-frequency-learning' };
    if (policy.activities.review && reviewAvailable) return { kind: 'review', reason: 'sleep-low-frequency-review' };
    return { kind: 'rest', reason: 'sleep-low-frequency-idle' };
  }
  if (Number.isFinite(agentEnergy) && agentEnergy < LIFE_LOW_AGENT_ENERGY && policy.activities.review && reviewAvailable) {
    return { kind: 'review', reason: 'agent-energy-low' };
  }
  const rotation = ['learning', 'diary-draft', 'review'];
  const startAt = Math.max(0, rotation.indexOf(lastKind));
  for (let offset = 1; offset <= rotation.length; offset += 1) {
    const kind = rotation[(startAt + offset) % rotation.length];
    if (kind === 'learning' && policy.activities.learning && learningAvailable) return { kind, reason: 'confirmed-learning-direction' };
    if (kind === 'diary-draft' && policy.activities.diaryDraft && draftAvailable && !hasDraftToday) return { kind, reason: 'learning-note-available' };
    if (kind === 'review' && policy.activities.review && reviewAvailable) return { kind, reason: 'review-context-available' };
  }
  return { kind: 'quiet', reason: 'no-eligible-activity' };
}

export function lifePolicyView(policy) {
  if (!record(policy)) return null;
  return {
    schemaVersion: policy.schemaVersion, mode: policy.mode, workspaceId: policy.workspaceId,
    sessionId: policy.sessionId, contextAudience: policy.contextAudience,
    activities: { ...policy.activities }, context: { ...policy.context },
    dailyActivityLimit: policy.dailyActivityLimit, minIntervalMs: policy.minIntervalMs,
    timeZone: policy.timeZone, schedule: { ...policy.schedule }, sleep: { ...policy.sleep },
    permissions: lifePolicyPermissions(policy),
  };
}

/**
 * Deterministic local wish interpretation for the no-model path.
 * It is deliberately a keyword reading, not a claim of natural-language
 * understanding: the UI labels matched terms and shows the normal preview.
 */
export function parseLifeWishText(textInput, scopeInput, { timeZone = 'UTC' } = {}) {
  if (typeof textInput !== 'string' || !textInput.trim()) return fail('life-wish-text-required');
  const text = textInput.trim().slice(0, 2000);
  const negatedDream = /(今晚不记梦|不记梦|不记录梦|别记梦|不要记梦|不做梦|别做梦|不想做梦)/.test(text);
  const otherActivity = /(学习|学摄影|研究|探索知识|了解一下|回顾|复习|温习|日记|草稿|分享|告诉|说说)/.test(text);
  if (negatedDream && !otherActivity) return fail('life-wish-dream-suppression-is-b-related');
  const matched = [];
  const activities = { learning: false, review: false, diaryDraft: false, share: false, dream: false };
  const context = { agentMood: false, memorySummary: false, personaSummary: false };
  const hit = (label, pattern, target, key, value = true) => {
    if (pattern.test(text)) { matched.push(label); target[key] = value; }
  };
  hit('learning', /(学习|学摄影|研究|探索知识|了解一下)/, activities, 'learning');
  hit('review', /(回顾|复习|温习)/, activities, 'review');
  hit('diary-draft', /(日记|草稿)/, activities, 'diaryDraft');
  hit('share', /(分享|告诉|说说)/, activities, 'share');
  if (!negatedDream) hit('dream', /(梦)/, activities, 'dream');
  hit('agent-mood', /(Agent.{0,6}(心情|状态|能量)|(心情|能量).{0,6}Agent)/i, context, 'agentMood');
  hit('memory-summary', /(记忆|经历)/, context, 'memorySummary');
  hit('persona-summary', /(人设|偏好|性格)/, context, 'personaSummary');

  let preset = 'custom';
  if (/(手动|只让我叫它|不要自动)/.test(text)) { preset = 'manual'; matched.push('preset:manual'); }
  else if (/(安静.{0,4}陪|陪伴模式)/.test(text)) { preset = 'quiet-companion'; matched.push('preset:quiet-companion'); }
  else if (/(自主探索|探索模式|自由探索)/.test(text)) { preset = 'explore'; matched.push('preset:explore'); }

  const base = preset === 'custom'
    ? presetLifePolicy('explore', scopeInput, { timeZone })
    : presetLifePolicy(preset, scopeInput, { timeZone });
  if (base?.ok === false) return base;
  const chosenActivities = preset === 'custom' || matched.some((item) => !item.startsWith('preset:'))
    ? activities : base.activities;
  if (!Object.values(chosenActivities).some(Boolean) && preset === 'custom') return fail('life-wish-activity-required');

  const dailyMatch = text.match(/每天(?:最多|至多)?\s*([0-9]{1,2})\s*次/) ?? text.match(/每日(?:最多|至多)?\s*([0-9]{1,2})\s*次/);
  const intervalMatch = text.match(/(?:至少间隔|每隔|最短间隔)\s*([0-9]{1,3})\s*分钟/);
  const sleepIntervalMatch = text.match(/睡眠[^，。;；]{0,12}?(?:至少间隔|每隔|最短间隔)\s*([0-9]{1,3})\s*分钟/);
  const sleepDuring = /(睡着.{0,6}也|睡眠.{0,6}低频|低频.{0,6}内部|低频内部)/.test(text) ? 'low-frequency' : 'stop';
  const candidate = {
    ...base,
    mode: preset === 'custom' ? 'custom' : preset,
    activities: preset === 'custom' ? chosenActivities : { ...base.activities, ...chosenActivities },
    context: preset === 'custom' ? context : { ...base.context, ...context },
    dailyActivityLimit: dailyMatch ? Number(dailyMatch[1])
      : (preset === 'custom' ? Math.max(1, Object.values(chosenActivities).filter(Boolean).length) : base.dailyActivityLimit),
    minIntervalMs: intervalMatch ? Number(intervalMatch[1]) * 60000 : base.minIntervalMs,
    sleep: { during: sleepDuring, minIntervalMs: sleepIntervalMatch ? Number(sleepIntervalMatch[1]) * 60000 : base.sleep.minIntervalMs },
  };
  const checked = validateLifePolicy(candidate, scopeInput);
  if (!checked.ok) return checked;
  return { ok: true, policy: checked.policy, matched: [...new Set(matched)], interpretation: 'local-keyword-reading' };
}
