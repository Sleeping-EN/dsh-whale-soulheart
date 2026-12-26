import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDynamicPlan, stateOffsetFor, boundedRandomOffset, nextDynamicDue, dynamicDelayRange, dynamicPlanPreview,
} from '../src/core/heartbeat-dynamic.js';

const routine = { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [] };
const basePlan = {
  baseMinutes: 60, minMinutes: 40, maxMinutes: 90,
  randomMaxMinutes: 10, routineOffsetMinutes: 5, personaOffsetMinutes: 0,
  stateRule: { enabled: true, direction: 'earlier', maxMinutes: 10, dimension: 'energy' },
  pauseDuringSleep: true,
};
const stateHigh = { ok: true, enabled: true, state: { energy: 100 }, baseline: { energy: 70 } };

test('4.5 policy: validates bounds, integer-minute limits, state rule and time offsets', () => {
  assert.equal(validateDynamicPlan(basePlan).ok, true);
  for (const bad of [
    { ...basePlan, baseMinutes: 30 },
    { ...basePlan, minMinutes: 0 },
    { ...basePlan, maxMinutes: 1441 },
    { ...basePlan, randomMaxMinutes: -1 },
    { ...basePlan, routineOffsetMinutes: 1.5 },
    { ...basePlan, stateRule: { enabled: true, direction: 'none', maxMinutes: 10, dimension: 'energy' } },
    { ...basePlan, stateRule: { enabled: true, direction: 'earlier', maxMinutes: 0, dimension: 'energy' } },
    { ...basePlan, stateRule: { enabled: false, direction: 'earlier', maxMinutes: 10, dimension: 'energy' } },
    { ...basePlan, schemaVersion: 2 }, { ...basePlan, strategyVersion: 'dynamic-v2' },
  ]) assert.equal(validateDynamicPlan(bad).ok, false, JSON.stringify(bad));
  assert.equal(validateDynamicPlan(basePlan).plan.strategyVersion, 'dynamic-v1');
});

test('4.5 example: base 60 + routine 5 + state −10 + random 3 = 58; missing C falls back to 68', () => {
  const at = Date.parse('2026-12-24T14:00:00+08:00');
  const withState = nextDynamicDue({ plan: basePlan, afterUtcMs: at, routineConfig: routine, stateSnapshot: stateHigh, rng: () => 0.64 });
  assert.equal(withState.ok, true);
  assert.equal(withState.delayMinutes, 58);
  assert.equal(withState.breakdown.stateOffsetMinutes, -10);
  assert.equal(withState.breakdown.randomOffsetMinutes, 3);
  assert.equal(withState.dueAtUtcMs, at + 58 * 60000);
  const withoutState = nextDynamicDue({ plan: basePlan, afterUtcMs: at, routineConfig: routine, stateSnapshot: { ok: false, code: 'c-agent-disabled' }, rng: () => 0.64 });
  assert.equal(withoutState.delayMinutes, 68);
  assert.equal(withoutState.breakdown.stateOffsetMinutes, 0);
  assert.equal(withoutState.reasons.state, 'c-agent-disabled');
  assert.equal(withoutState.dueAtUtcMs, Date.parse('2026-12-24T15:08:00+08:00'));
});

test('4.5 example: a 22:30 + 58 minute candidate inside 23:00–07:00 moves to next 07:00, not a short sleep', () => {
  const at = Date.parse('2026-12-24T22:30:00+08:00');
  const result = nextDynamicDue({ plan: basePlan, afterUtcMs: at, routineConfig: routine, stateSnapshot: stateHigh, rng: () => 0.64 });
  assert.equal(result.ok, true);
  assert.equal(result.firstDueAtUtcMs, Date.parse('2026-12-24T23:28:00+08:00'));
  assert.equal(result.dueAtUtcMs, Date.parse('2026-12-25T07:00:00+08:00'));
  assert.equal(result.reasons.sleep, 'deferred-to-wake');
  assert.ok(result.sleepDeferredMs > 0);
  assert.equal(result.breakdown.delayMinutes, 58);
});

test('4.5 policy: state direction can be earlier/later and low energy uses the opposite bounded sign', () => {
  const low = { ok: true, enabled: true, state: { energy: 45 }, baseline: { energy: 70 } };
  assert.equal(stateOffsetFor(basePlan.stateRule, stateHigh).offsetMinutes, -10);
  assert.equal(stateOffsetFor(basePlan.stateRule, low).offsetMinutes, 10);
  assert.equal(stateOffsetFor({ ...basePlan.stateRule, direction: 'later' }, stateHigh).offsetMinutes, 10);
  assert.equal(stateOffsetFor({ ...basePlan.stateRule, direction: 'later' }, low).offsetMinutes, -10);
  assert.equal(stateOffsetFor({ ...basePlan.stateRule, enabled: false }, stateHigh).offsetMinutes, 0);
  assert.equal(stateOffsetFor(basePlan.stateRule, { ok: false, code: 'c-source-unreadable' }).offsetMinutes, 0);
});

test('4.5 policy: random is deterministic in a bounded inclusive range and never exceeds min/max', () => {
  const offsets = [0, 0.000001, 0.47, 0.5, 0.999999].map((draw) => boundedRandomOffset(10, () => draw).offsetMinutes);
  assert.deepEqual(offsets, [-10, -10, -1, 0, 10]);
  assert.equal(boundedRandomOffset(10, () => 1).offsetMinutes, 0);
  for (let i = 0; i < 1000; i += 1) {
    const rng = () => (i + 0.37) / 1000;
    const out = nextDynamicDue({ plan: { ...basePlan, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, routineOffsetMinutes: 0 }, afterUtcMs: 0, routineConfig: { ...routine, sleepAt: '00:00', wakeAt: '00:00', overrides: [] }, rng });
    assert.equal(out.ok, false, 'equal sleep/wake must be rejected by window validation rather than guessed');
    break;
  }
  const normal = nextDynamicDue({ plan: { ...basePlan, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, routineOffsetMinutes: 0 }, afterUtcMs: 0, routineConfig: routine, rng: () => 0.999999 });
  assert.ok(normal.delayMinutes >= 40 && normal.delayMinutes <= 90);
  assert.equal(normal.reasons.random, 'random-bounded');
});

test('4.5 policy: delay range and preview never write files, start timers or grant authorization', () => {
  const range = dynamicDelayRange(basePlan);
  assert.equal(range.ok, true);
  const before = JSON.stringify(basePlan);
  const preview = dynamicPlanPreview(basePlan, { nowUtcMs: Date.parse('2026-12-24T09:00:00+08:00'), routineConfig: routine, stateSnapshot: null });
  assert.equal(preview.ok, true);
  assert.equal(preview.writes, false);
  assert.equal(preview.startsTimer, false);
  assert.equal(preview.grantsAuthorization, false);
  assert.equal(preview.separateAuthorizationRequired, true);
  assert.match(preview.missingSourceBehavior, /0/);
  assert.ok(preview.previewExpiresAtUtcMs > Date.parse('2026-12-24T09:00:00+08:00'));
  assert.equal(JSON.stringify(basePlan), before);
});

test('4.5 one-shot policy: one signed offset is added once before clamping; invalid offsets refused', () => {
  const at = Date.parse('2026-12-24T14:00:00+08:00');
  const base = { ...basePlan, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, randomMaxMinutes: 0, routineOffsetMinutes: 0 };
  const normal = nextDynamicDue({ plan: base, afterUtcMs: at, routineConfig: routine, rng: () => 0.5 });
  const slower = nextDynamicDue({ plan: base, afterUtcMs: at, routineConfig: routine, rng: () => 0.5, oneShotMinutes: 15 });
  assert.equal(normal.delayMinutes, 60);
  assert.equal(slower.delayMinutes, 75);
  assert.equal(slower.breakdown.oneShotOffsetMinutes, 15);
  assert.equal(slower.reasons.oneShot, 'applied-once');
  assert.equal(nextDynamicDue({ plan: base, afterUtcMs: at, routineConfig: routine, oneShotMinutes: 1000 }).code, 'invalid-one-shot-offset');
  assert.equal(nextDynamicDue({ plan: { ...base, maxMinutes: 70 }, afterUtcMs: at, routineConfig: routine, oneShotMinutes: 15 }).delayMinutes, 70);
});
