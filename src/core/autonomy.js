/**
 * 4.6 autonomous decision policy primitives.
 *
 * A policy only declares authority boundaries. It cannot revoke a user's
 * separately delegated task, and an unknown model intention can never become
 * an executable command through this module.
 */
import { validateDynamicPlan } from './heartbeat-dynamic.js';
import { normalizeAudience } from './audience.js';

export const AUTONOMY_SCHEMA_VERSION = 1;
export const AUTONOMY_ACTIONS = Object.freeze(['quiet', 'rest', 'review', 'idea', 'defer', 'diary-write']);

function int(value, min, max) { return Number.isInteger(value) && value >= min && value <= max; }
function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

export function validateAutonomyPolicy(input) {
  if (!record(input)) return { ok: false, code: 'invalid-policy' };
  if (input.schemaVersion !== undefined && input.schemaVersion !== AUTONOMY_SCHEMA_VERSION) return { ok: false, code: 'unsupported-autonomy-policy' };
  if (typeof input.workspaceId !== 'string' || !input.workspaceId.trim()) return { ok: false, code: 'workspace-required' };
  if (typeof input.sessionId !== 'string' || !input.sessionId.trim()) return { ok: false, code: 'session-required' };
  const audience = normalizeAudience([input.audience]);
  if (!audience.ok || audience.audiences.length !== 1) return { ok: false, code: 'audience-required' };
  if (!record(input.sources) || typeof input.sources.diaryReview !== 'boolean' || typeof input.sources.planCheck !== 'boolean') return { ok: false, code: 'invalid-sources' };
  if (!input.sources.diaryReview && !input.sources.planCheck) return { ok: false, code: 'no-sources' };
  const actions = input.allowedActions === undefined ? ['quiet'] : input.allowedActions;
  if (!Array.isArray(actions) || actions.length === 0 || actions.some((a) => !AUTONOMY_ACTIONS.includes(a))) return { ok: false, code: 'invalid-allowed-actions' };
  if (!actions.includes('quiet')) return { ok: false, code: 'quiet-must-remain-available' };
  const compactActions = [...new Set(actions)];
  if (!record(input.model) || typeof input.model.enabled !== 'boolean') return { ok: false, code: 'invalid-model-policy' };
  if (input.model.enabled) {
    if (!int(input.model.maxCallsPerDay, 1, 1000) || !int(input.model.maxTokensPerDay, 1, 1_000_000_000)
      || !int(input.model.maxCostMicrosPerDay, 1, 1_000_000_000_000) || !int(input.model.maxTimeMsPerDay, 1, 86_400_000)
      || !int(input.model.timeoutMs, 1, 120_000)) return { ok: false, code: 'incomplete-model-limits' };
  }
  if (!record(input.suggestionBounds) || !int(input.suggestionBounds.minMinutes, 1, 1440)
    || !int(input.suggestionBounds.maxMinutes, 1, 1440) || input.suggestionBounds.minMinutes > input.suggestionBounds.maxMinutes) return { ok: false, code: 'invalid-suggestion-bounds' };
  const schedule = validateDynamicPlan(input.schedule);
  if (!schedule.ok) return schedule;
  const routine = input.routine === undefined ? { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] } : input.routine;
  if (!record(routine) || typeof routine.timeZone !== 'string' || typeof routine.sleepAt !== 'string'
    || typeof routine.wakeAt !== 'string' || !Array.isArray(routine.overrides)) return { ok: false, code: 'invalid-routine' };
  return {
    ok: true,
    policy: {
      schemaVersion: AUTONOMY_SCHEMA_VERSION,
      workspaceId: input.workspaceId.trim(), sessionId: input.sessionId.trim(), audience: audience.audiences[0],
      sources: { diaryReview: input.sources.diaryReview, planCheck: input.sources.planCheck },
      allowedActions: compactActions,
      model: input.model.enabled ? {
        enabled: true, maxCallsPerDay: input.model.maxCallsPerDay, maxTokensPerDay: input.model.maxTokensPerDay,
        maxCostMicrosPerDay: input.model.maxCostMicrosPerDay, maxTimeMsPerDay: input.model.maxTimeMsPerDay, timeoutMs: input.model.timeoutMs,
      } : { enabled: false, maxCallsPerDay: 0, maxTokensPerDay: 0, maxCostMicrosPerDay: 0, maxTimeMsPerDay: 0, timeoutMs: 0 },
      suggestionBounds: { minMinutes: input.suggestionBounds.minMinutes, maxMinutes: input.suggestionBounds.maxMinutes },
      schedule: schedule.plan,
      routine: { timeZone: routine.timeZone, sleepAt: routine.sleepAt, wakeAt: routine.wakeAt, overrides: routine.overrides },
    },
  };
}

export function decisionIntent(raw) {
  if (!record(raw)) return { ok: false, code: 'invalid-response' };
  if (typeof raw.intent !== 'string' || !raw.intent.trim()) return { ok: false, code: 'invalid-response' };
  return { ok: true, intent: raw.intent.trim() };
}
