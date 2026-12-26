import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAutonomyService } from '../src/host/autonomy-service.js';

const T0 = Date.parse('2026-12-26T08:00:00.000Z');
const SCOPE_A = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
function basePolicy(over = {}) {
  return {
    workspaceId: 'ws-a', sessionId: 'session-a', audience: 'owner',
    sources: { diaryReview: true, planCheck: true },
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    allowedActions: ['quiet', 'rest', 'review', 'idea', 'diary-write'],
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: { baseMinutes: 60, minMinutes: 20, maxMinutes: 120, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...over,
  };
}

async function fixture(t, extra = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-autonomy-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  let now = T0; const calls = []; let response = { intent: 'quiet', usage: { tokens: 10, costMicros: 2 } };
  const timers = [];
  const statePath = path.join(dir, 'f-autonomy.json');
  const service = createAutonomyService({
    statePath, now: () => now, random: () => 0.5,
    timerTimeout: (cb, ms) => { const entry = { cb, ms, cancelled: false }; timers.push(entry); return () => { entry.cancelled = true; }; },
    invokeModel: async (ctx) => { calls.push(ctx); return typeof response === 'function' ? await response(ctx) : response; },
    buildContext: async (ctx) => ({ candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] }),
    ...extra,
  });
  return { dir, statePath, service, calls, timers, setNow: (v) => { now = v; }, setResponse: (v) => { response = v; } };
}

async function enable(h, policy = basePolicy()) {
  const p = await h.service.previewPolicy(policy);
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await h.service.applyPolicyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return { p, a };
}

test('4.6 autonomy is off by default; explicit policy preview/confirm starts zero model calls and preserves separate authorization version', async (t) => {
  const h = await fixture(t);
  const before = await h.service.viewState();
  assert.equal(before.phase, 'off');
  assert.equal(before.budget.calls, 0);
  assert.equal(h.calls.length, 0);
  const { a } = await enable(h);
  assert.equal(a.authorization.status, 'active');
  assert.ok(a.authorization.version >= 1);
  const after = await h.service.viewState();
  assert.equal(after.phase, 'active');
  assert.equal(h.calls.length, 0);
  assert.equal(after.defaultModelCalls, 0);
});

test('4.6 autonomy: duplicate and concurrent due callbacks merge candidates into one model call per cycle', async (t) => {
  const h = await fixture(t);
  await enable(h);
  const [a, b] = await Promise.all([
    h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'cycle-1', candidates: ['diary-review', 'plan-check', 'diary-review'] }),
    h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'cycle-1', candidates: ['plan-check'] }),
  ]);
  assert.equal(h.calls.length, 1);
  assert.equal(a.outcome, 'quiet');
  assert.equal(b.duplicate, true);
  assert.deepEqual(h.calls[0].candidates, ['diary-review', 'plan-check']);
  const c = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'cycle-1', candidates: ['diary-review'] });
  assert.equal(c.duplicate, true);
  assert.equal(h.calls.length, 1);
  const state = await h.service.viewState();
  assert.equal(state.lastDecision.outcome, 'quiet');
  assert.equal(state.lastDecision.modelCalls, 1);
});

test('4.6 autonomy: a timeout, invalid response and exhausted budget are distinct outcomes, never quiet', async (t) => {
  const ht = await fixture(t);
  await enable(ht, basePolicy({ model: { enabled: true, maxCallsPerDay: 3, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 30 } }));
  ht.setResponse(() => new Promise(() => {}));
  const timeout = await ht.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'timeout' });
  assert.equal(timeout.outcome, 'timeout');
  assert.equal(ht.calls.length, 1);
  assert.equal((await ht.service.viewState(SCOPE_A)).budget.accountingPending, true, 'timeout without usage must leave accounting pending');

  const hi = await fixture(t);
  await enable(hi);
  hi.setResponse({ intent: 'unknown-command', usage: { tokens: 1, costMicros: 1 } });
  const unknown = await hi.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'unknown-intent' });
  assert.equal(unknown.outcome, 'unknown-intent');
  hi.setResponse({ usage: { tokens: 1, costMicros: 1 } });
  const invalid = await hi.service.triggerDue({ nowUtcMs: T0 + 120000, cycleId: 'invalid-response' });
  assert.equal(invalid.outcome, 'invalid-response');
  assert.equal(hi.calls.length, 2);

  const h = await fixture(t);
  await enable(h, basePolicy({ model: { enabled: true, maxCallsPerDay: 1, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 } }));
  h.setResponse({ intent: 'quiet', usage: { tokens: 1, costMicros: 1 } });
  const last = await h.service.triggerDue({ nowUtcMs: T0 + 180000, cycleId: 'last' });
  assert.equal(last.outcome, 'quiet');
  const exhausted = await h.service.triggerDue({ nowUtcMs: T0 + 240000, cycleId: 'exhausted' });
  assert.equal(exhausted.outcome, 'budget-exhausted');
  assert.equal(h.calls.length, 1);
  const restarted = createAutonomyService({ statePath: h.statePath, now: () => T0 + 300000, timerTimeout: () => () => {}, invokeModel: async () => { throw new Error('unexpected model call after restart'); } });
  const again = await restarted.triggerDue({ nowUtcMs: T0 + 300000, cycleId: 'after-restart' });
  assert.equal(again.outcome, 'budget-exhausted', 'restart must not reset the daily budget');
});

test('4.6 autonomy: rest blocks model calls and early end resumes eligibility only when authorized', async (t) => {
  const h = await fixture(t);
  await enable(h);
  h.setResponse({ intent: 'rest', minutes: 30, usage: { tokens: 5, costMicros: 1 } });
  const rest = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'rest-cycle' });
  assert.equal(rest.outcome, 'rest');
  h.setResponse({ intent: 'quiet', usage: { tokens: 5, costMicros: 1 } });
  const during = await h.service.triggerDue({ nowUtcMs: T0 + 2 * 60000, cycleId: 'during-rest' });
  assert.equal(during.outcome, 'resting');
  assert.equal(h.calls.length, 1);
  const ended = await h.service.endRest({ confirm: true });
  assert.equal(ended.ok, true);
  const after = await h.service.triggerDue({ nowUtcMs: T0 + 3 * 60000, cycleId: 'after-rest' });
  assert.equal(after.outcome, 'quiet');
  assert.equal(h.calls.length, 2);
});

test('4.6 autonomy: revocation during a model call discards the late result and prevents another call', async (t) => {
  const h = await fixture(t);
  await enable(h);
  let release;
  h.setResponse(() => new Promise((resolve) => { release = resolve; }));
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'late-cycle' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(h.calls.length, 1);
  const cancelled = await h.service.cancel({ confirm: true });
  assert.equal(cancelled.ok, true);
  release({ intent: 'rest', minutes: 30, usage: { tokens: 5, costMicros: 1 } });
  const late = await pending;
  assert.equal(late.outcome, 'late-result-discarded');
  assert.equal((await h.service.viewState()).authorization.status, 'revoked');
  const again = await h.service.triggerDue({ nowUtcMs: T0 + 120000, cycleId: 'after-cancel' });
  assert.equal(again.outcome, 'unauthorized');
  assert.equal(h.calls.length, 1);
});

test('4.6 autonomy: out-of-range suggested time becomes a wish and falls back; valid time is used; idea never acts as a command', async (t) => {
  const h = await fixture(t);
  await enable(h);
  h.setResponse({ intent: 'quiet', suggestedDueAtUtcMs: T0 + 240 * 60000, usage: { tokens: 5, costMicros: 1 } });
  const wish = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'wish-cycle' });
  assert.equal(wish.outcome, 'quiet');
  assert.equal(wish.suggestionAccepted, false);
  assert.equal(wish.wishRecorded, true);
  const state = await h.service.viewState(SCOPE_A);
  assert.ok(state.nextDueAtUtcMs > T0 + 60 * 60000);
  assert.equal(state.wishes.length, 1);
  h.setResponse({ intent: 'idea', text: '以后可以去看看海。', usage: { tokens: 5, costMicros: 1 } });
  const idea = await h.service.triggerDue({ nowUtcMs: T0 + 2 * 60 * 60000, cycleId: 'idea-cycle' });
  assert.equal(idea.outcome, 'idea');
  assert.equal(idea.executed, false);
  const afterIdea = await h.service.viewState(SCOPE_A);
  assert.equal(afterIdea.wishes.length, 2);
});

test('4.6 autonomy: a cycle is reused after restart and restarting does not invoke the model', async (t) => {
  const h = await fixture(t);
  await enable(h);
  const stateBefore = await h.service.viewState();
  let restartModelCalls = 0;
  const again = createAutonomyService({ statePath: h.statePath, now: () => T0 + 1000, timerTimeout: (cb, ms) => { const t = { cb, ms }; h.timers.push(t); return () => { t.cancelled = true; }; }, invokeModel: async () => { restartModelCalls += 1; throw new Error('unexpected model call'); } });
  const stateAfter = await again.viewState();
  assert.equal(stateAfter.nextDueAtUtcMs, stateBefore.nextDueAtUtcMs);
  assert.equal(stateAfter.authorization.version, stateBefore.authorization.version);
  await again.start();
  assert.equal(restartModelCalls, 0, 'restarting must arm the stored schedule without calling the model');
});

test('4.6 autonomy: an expired response is discarded and a valid suggested time inside the preauthorized window is used', async (t) => {
  const h = await fixture(t);
  await enable(h);
  h.setResponse({ intent: 'quiet', expiresAtUtcMs: T0 + 59000, usage: { tokens: 5, costMicros: 1 } });
  const expired = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'expired-response' });
  assert.equal(expired.outcome, 'expired-intent');
  assert.equal(expired.executed, false);
  const suggested = T0 + 60000 + 10 * 60000;
  h.setResponse({ intent: 'quiet', suggestedDueAtUtcMs: suggested, usage: { tokens: 5, costMicros: 1 } });
  const accepted = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'accepted-suggestion' });
  assert.equal(accepted.outcome, 'quiet');
  assert.equal(accepted.suggestionAccepted, true);
  assert.equal(accepted.nextDueAtUtcMs, suggested);
  assert.equal((await h.service.viewState()).nextDueAtUtcMs, suggested);
});

test('4.6 autonomy: pause blocks the next cycle without consuming a model call, and resume re-enters the gate', async (t) => {
  const h = await fixture(t);
  await enable(h);
  assert.equal((await h.service.pause({ confirm: true })).ok, true);
  assert.equal((await h.service.viewState()).phase, 'paused');
  h.setResponse({ intent: 'quiet', usage: { tokens: 5, costMicros: 1 } });
  const blocked = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'paused-cycle' });
  assert.equal(blocked.outcome, 'unauthorized');
  assert.equal(h.calls.length, 0);
  assert.equal((await h.service.resume({ confirm: true })).ok, true);
  const allowed = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'resumed-cycle' });
  assert.equal(allowed.outcome, 'quiet');
  assert.equal(h.calls.length, 1);
});

test('4.6 autonomy: reauthorization is a different dedupe key even when the same cycle label is supplied', async (t) => {
  const h = await fixture(t);
  await enable(h);
  h.setResponse({ intent: 'quiet', usage: { tokens: 5, costMicros: 1 } });
  const first = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'same-label' });
  assert.equal(first.outcome, 'quiet');
  assert.equal(h.calls.length, 1);
  const beforeVersion = (await h.service.viewState()).authorization.version;
  await enable(h);
  const afterVersion = (await h.service.viewState()).authorization.version;
  assert.ok(afterVersion > beforeVersion);
  const second = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'same-label' });
  assert.notEqual(second.duplicate, true);
  assert.equal(second.outcome, 'quiet');
  assert.equal(h.calls.length, 2);
});

test('4.6 autonomy: an allowed diary-write executes only with an injected writer, while unauthorized or missing writer outcomes stay distinct', async (t) => {
  const writes = [];
  const h = await fixture(t, { writeDiaryEntry: async (request) => {
    writes.push(request);
    return { ok: true, entry: { id: 'fd_written_by_test', revision: 1 } };
  } });
  await enable(h);
  h.setResponse({ intent: 'diary-write', diary: { body: '获准时写下的日记', perspective: 'feeling' }, usage: { tokens: 4, costMicros: 1 } });
  const written = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'write-allowed' });
  assert.equal(written.outcome, 'diary-write');
  assert.equal(written.executed, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].policy.audience, 'owner');
  assert.equal(writes[0].decision.diary.perspective, 'feeling');
  const state = await h.service.viewState();
  assert.equal(state.lastDecision.outcome, 'diary-write');
  assert.equal(state.lastDecision.diaryWrite.entryId, 'fd_written_by_test');

  const blocked = await fixture(t, { writeDiaryEntry: async () => { throw new Error('must not write'); } });
  await enable(blocked, basePolicy({ allowedActions: ['quiet'] }));
  blocked.setResponse({ intent: 'diary-write', diary: { body: '未获准', perspective: 'feeling' }, usage: { tokens: 4, costMicros: 1 } });
  const unauthorized = await blocked.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'write-unauthorized' });
  assert.equal(unauthorized.outcome, 'unauthorized-action');
  assert.equal(unauthorized.executed, false);

  const noWriter = await fixture(t);
  await enable(noWriter);
  noWriter.setResponse({ intent: 'diary-write', diary: { body: '没有 writer', perspective: 'feeling' }, usage: { tokens: 4, costMicros: 1 } });
  const unavailable = await noWriter.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'write-no-writer' });
  assert.equal(unavailable.outcome, 'diary-write-unavailable');
  assert.equal(unavailable.executed, false);
});
