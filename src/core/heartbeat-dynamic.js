/**
 * Pure dynamic-heartbeat policy (4.5.0).
 *
 * A policy only decides a delay. It never reads state files, arms a timer or
 * grants authority. The caller supplies the already-authorized C snapshot and
 * random source, then persists the resulting due time once per period.
 */
import { resolveAt } from './rhythm-window.js';

export const DYNAMIC_HEARTBEAT_SCHEMA_VERSION = 1;
export const DYNAMIC_HEARTBEAT_STRATEGY = 'dynamic-v1';
export const DYNAMIC_HEARTBEAT_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const DYNAMIC_HEARTBEAT_LIMITS = Object.freeze({
  minMinutes: 1,
  maxMinutes: 1440,
  maxOffsetMinutes: 720,
  stateBaselineSpan: 25,
});

function integer(value, fallback) {
  return value === undefined ? fallback : value;
}

/** Validate and normalize a user plan. Invalid configurations are rejected before saving. */
export function validateDynamicPlan(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, code: 'invalid-plan' };
  if (input.schemaVersion !== undefined && input.schemaVersion !== DYNAMIC_HEARTBEAT_SCHEMA_VERSION) {
    return { ok: false, code: 'unsupported-policy-schema' };
  }
  if (input.strategyVersion !== undefined && input.strategyVersion !== DYNAMIC_HEARTBEAT_STRATEGY) {
    return { ok: false, code: 'unsupported-strategy-version' };
  }
  const baseMinutes = integer(input.baseMinutes, NaN);
  const minMinutes = integer(input.minMinutes, NaN);
  const maxMinutes = integer(input.maxMinutes, NaN);
  if (![baseMinutes, minMinutes, maxMinutes].every(Number.isInteger)) return { ok: false, code: 'invalid-bounds' };
  if (minMinutes < 1 || maxMinutes > 1440 || minMinutes > baseMinutes || baseMinutes > maxMinutes) {
    return { ok: false, code: 'invalid-bounds' };
  }
  const randomMaxMinutes = integer(input.randomMaxMinutes, 0);
  if (!Number.isInteger(randomMaxMinutes) || randomMaxMinutes < 0 || randomMaxMinutes > 720) {
    return { ok: false, code: 'invalid-random-max' };
  }
  const routineOffsetMinutes = integer(input.routineOffsetMinutes, 0);
  const personaOffsetMinutes = integer(input.personaOffsetMinutes, 0);
  if (!Number.isInteger(routineOffsetMinutes) || Math.abs(routineOffsetMinutes) > 720) {
    return { ok: false, code: 'invalid-routine-offset' };
  }
  if (!Number.isInteger(personaOffsetMinutes) || Math.abs(personaOffsetMinutes) > 720) {
    return { ok: false, code: 'invalid-persona-offset' };
  }
  const rawState = input.stateRule === undefined ? {} : input.stateRule;
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) return { ok: false, code: 'invalid-state-rule' };
  const stateRule = {
    enabled: rawState.enabled === true,
    direction: rawState.direction ?? 'none',
    maxMinutes: integer(rawState.maxMinutes, 0),
    dimension: rawState.dimension ?? 'energy',
  };
  if (!['energy'].includes(stateRule.dimension)) return { ok: false, code: 'invalid-state-dimension' };
  if (!['earlier', 'later', 'none'].includes(stateRule.direction)) return { ok: false, code: 'invalid-state-direction' };
  if (!Number.isInteger(stateRule.maxMinutes) || stateRule.maxMinutes < 0 || stateRule.maxMinutes > 720) {
    return { ok: false, code: 'invalid-state-max' };
  }
  if (stateRule.enabled && (stateRule.direction === 'none' || stateRule.maxMinutes === 0)) {
    return { ok: false, code: 'incomplete-state-rule' };
  }
  if (!stateRule.enabled && stateRule.direction !== 'none') {
    return { ok: false, code: 'disabled-state-rule-has-direction' };
  }
  if (input.pauseDuringSleep !== undefined && typeof input.pauseDuringSleep !== 'boolean') {
    return { ok: false, code: 'invalid-pause-during-sleep' };
  }
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, 160) : '';
  return {
    ok: true,
    plan: {
      schemaVersion: DYNAMIC_HEARTBEAT_SCHEMA_VERSION,
      strategyVersion: DYNAMIC_HEARTBEAT_STRATEGY,
      baseMinutes, minMinutes, maxMinutes, randomMaxMinutes,
      routineOffsetMinutes, personaOffsetMinutes,
      stateRule,
      pauseDuringSleep: input.pauseDuringSleep !== false,
      label,
    },
  };
}

/**
 * Turn an Agent-safe C snapshot into a bounded state offset. The caller must
 * already have verified that reading this C workspace was authorized. Missing,
 * disabled, malformed or stale input degrades to zero and is reported.
 */
export function stateOffsetFor(rule, snapshot) {
  if (!rule?.enabled || rule.maxMinutes === 0) return { offsetMinutes: 0, reasonCode: 'state-rule-disabled' };
  if (!snapshot || snapshot.ok !== true) return { offsetMinutes: 0, reasonCode: snapshot?.code ?? 'state-source-unavailable' };
  if (snapshot.enabled !== true) return { offsetMinutes: 0, reasonCode: 'c-agent-disabled' };
  const energy = snapshot.state?.energy;
  const baseline = snapshot.baseline?.energy;
  if (!Number.isFinite(energy) || !Number.isFinite(baseline)) return { offsetMinutes: 0, reasonCode: 'state-source-invalid' };
  const delta = energy - baseline;
  if (Math.abs(delta) < 1) return { offsetMinutes: 0, reasonCode: 'state-at-baseline' };
  const magnitude = Math.round(rule.maxMinutes * Math.min(1, Math.abs(delta) / DYNAMIC_HEARTBEAT_LIMITS.stateBaselineSpan));
  const direction = rule.direction === 'earlier' ? (delta > 0 ? -1 : 1) : (delta > 0 ? 1 : -1);
  return {
    offsetMinutes: direction * magnitude,
    reasonCode: delta > 0 ? 'state-above-baseline' : 'state-below-baseline',
    energy, baselineEnergy: baseline, delta, magnitude, direction: rule.direction,
  };
}

export function boundedRandomOffset(randomMaxMinutes, rng = Math.random) {
  if (!Number.isInteger(randomMaxMinutes) || randomMaxMinutes <= 0) return { offsetMinutes: 0, reasonCode: 'random-disabled' };
  let draw;
  try { draw = rng(); } catch { return { offsetMinutes: 0, reasonCode: 'random-source-failed' }; }
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) return { offsetMinutes: 0, reasonCode: 'random-source-invalid' };
  const offsetMinutes = Math.floor(draw * (2 * randomMaxMinutes + 1)) - randomMaxMinutes;
  return { offsetMinutes, reasonCode: 'random-bounded', draw };
}

/**
 * Compute the next due time and a replayable explanation. `afterUtcMs` is the
 * completed tick (or authorization moment), never the prior due time: a late
 * process must not create a catch-up burst.
 */
export function nextDynamicDue({ plan, afterUtcMs, routineConfig, stateSnapshot = null, rng = Math.random, oneShotMinutes = 0 } = {}) {
  const checked = validateDynamicPlan(plan);
  if (!checked.ok) return checked;
  const normalized = checked.plan;
  if (!Number.isFinite(afterUtcMs)) return { ok: false, code: 'invalid-now' };
  if (!Number.isInteger(oneShotMinutes) || Math.abs(oneShotMinutes) > 720) return { ok: false, code: 'invalid-one-shot-offset' };
  if (!routineConfig || typeof routineConfig !== 'object') return { ok: false, code: 'routine-config-required' };
  const state = stateOffsetFor(normalized.stateRule, stateSnapshot);
  const random = boundedRandomOffset(normalized.randomMaxMinutes, rng);
  const rawMinutes = normalized.baseMinutes + normalized.routineOffsetMinutes + state.offsetMinutes + normalized.personaOffsetMinutes + random.offsetMinutes + oneShotMinutes;
  const delayMinutes = Math.max(normalized.minMinutes, Math.min(normalized.maxMinutes, rawMinutes));
  let firstDueAtUtcMs = afterUtcMs + delayMinutes * 60_000;
  let dueAtUtcMs = firstDueAtUtcMs;
  let sleepDeferredMs = 0;
  let sleepDeferral = null;
  if (normalized.pauseDuringSleep) {
    const stateAt = resolveAt(
      { sleepAt: routineConfig.sleepAt, wakeAt: routineConfig.wakeAt, timeZone: routineConfig.timeZone },
      routineConfig.overrides ?? [], dueAtUtcMs,
    );
    if (!stateAt.ok) return { ok: false, code: 'routine-window-invalid', detail: stateAt.code ?? null };
    if (stateAt.phase === 'sleep-window') {
      if (!stateAt.nextBoundary || stateAt.nextBoundary.toPhase !== 'awake') return { ok: false, code: 'sleep-boundary-unavailable' };
      dueAtUtcMs = stateAt.nextBoundary.atUtcMs;
      sleepDeferredMs = dueAtUtcMs - firstDueAtUtcMs;
      sleepDeferral = { fromUtcMs: firstDueAtUtcMs, toUtcMs: dueAtUtcMs, toLocalDateTime: stateAt.nextBoundary.localDateTime };
    }
  }
  const clamped = rawMinutes !== delayMinutes;
  return {
    ok: true,
    dueAtUtcMs,
    delayMinutes,
    firstDueAtUtcMs,
    afterUtcMs,
    sleepDeferredMs,
    sleepDeferral,
    clamped,
    breakdown: {
      baseMinutes: normalized.baseMinutes,
      routineOffsetMinutes: normalized.routineOffsetMinutes,
      stateOffsetMinutes: state.offsetMinutes,
      personaOffsetMinutes: normalized.personaOffsetMinutes,
      randomOffsetMinutes: random.offsetMinutes,
      oneShotOffsetMinutes: oneShotMinutes,
      rawMinutes,
      delayMinutes,
      minMinutes: normalized.minMinutes,
      maxMinutes: normalized.maxMinutes,
      timeZone: routineConfig.timeZone,
    },
    reasons: {
      state: state.reasonCode,
      stateDetail: state.delta === undefined ? null : { energy: state.energy, baselineEnergy: state.baselineEnergy, delta: state.delta },
      random: random.reasonCode,
      clamp: clamped ? (rawMinutes < normalized.minMinutes ? 'at-minimum' : 'at-maximum') : 'within-bounds',
      sleep: sleepDeferredMs > 0 ? 'deferred-to-wake' : 'no-deferral',
      oneShot: oneShotMinutes === 0 ? 'none' : 'applied-once',
    },
  };
}

/** Evaluate the attainable wait window before random/state draws. */
export function dynamicDelayRange(plan) {
  const checked = validateDynamicPlan(plan);
  if (!checked.ok) return checked;
  const p = checked.plan;
  const stateBound = p.stateRule.enabled ? p.stateRule.maxMinutes : 0;
  const minRaw = p.baseMinutes + p.routineOffsetMinutes - stateBound + p.personaOffsetMinutes - p.randomMaxMinutes;
  const maxRaw = p.baseMinutes + p.routineOffsetMinutes + stateBound + p.personaOffsetMinutes + p.randomMaxMinutes;
  return { ok: true, minMinutes: Math.max(p.minMinutes, Math.min(p.maxMinutes, minRaw)), maxMinutes: Math.max(p.minMinutes, Math.min(p.maxMinutes, maxRaw)) };
}

export function dynamicPlanPreview(plan, { nowUtcMs, routineConfig, stateSnapshot = null } = {}) {
  const checked = validateDynamicPlan(plan);
  if (!checked.ok) return checked;
  const range = dynamicDelayRange(checked.plan);
  if (!routineConfig) return { ok: false, code: 'routine-config-required' };
  const future = nextDynamicDue({ plan: checked.plan, afterUtcMs: nowUtcMs, routineConfig, stateSnapshot, rng: () => 0.5 });
  return {
    ok: true,
    plan: checked.plan,
    original: null,
    proposed: checked.plan,
    timeZone: routineConfig.timeZone,
    allowedWindow: { sleepAt: routineConfig.sleepAt, wakeAt: routineConfig.wakeAt, pauseDuringSleep: checked.plan.pauseDuringSleep },
    fastestMinutes: checked.plan.minMinutes,
    slowestMinutes: checked.plan.maxMinutes,
    attainableDelayMinutes: { min: range.minMinutes, max: range.maxMinutes },
    previewExpiresAtUtcMs: nowUtcMs + DYNAMIC_HEARTBEAT_PREVIEW_TTL_MS,
    previewValidity: 'preview-expires; authorization remains until paused, revoked or configuration changes',
    stateSource: stateSnapshot ? { ok: stateSnapshot.ok === true, reason: stateSnapshot.ok === true ? 'available' : (stateSnapshot.code ?? 'unavailable'), offsetMinutes: stateOffsetFor(checked.plan.stateRule, stateSnapshot).offsetMinutes } : { ok: false, reason: 'not-read-in-preview', offsetMinutes: 0 },
    missingSourceBehavior: 'state offset becomes 0; base, routine offset, persona rule and bounded random still apply',
    simulatedExample: future.ok ? { dueAtUtcMs: future.dueAtUtcMs, delayMinutes: future.delayMinutes, breakdown: future.breakdown, reasons: future.reasons } : null,
    writes: false, startsTimer: false, grantsAuthorization: false,
    separateAuthorizationRequired: true,
  };
}
