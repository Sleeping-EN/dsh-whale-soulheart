import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  validateLifePolicy, presetLifePolicy, lifePolicyPermissions, lifePolicyDiff,
  lifeSleepAt, chooseLifeActivity, localDayKey, LIFE_DEFAULT_SLEEP_INTERVAL_MS,
  parseLifeWishText,
} from '../src/core/autonomous-life.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';
import { createSoulheartLifeTools } from '../src/host/autonomous-life-tools.js';

const scope = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const routine = { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [] };
const basePolicy = (changes = {}) => ({
  mode: 'custom', ...scope,
  activities: { learning: true, review: false, diaryDraft: false, share: false, dream: false },
  context: { agentMood: false, memorySummary: false, personaSummary: false },
  dailyActivityLimit: 2, minIntervalMs: 0, timeZone: 'Asia/Shanghai',
  schedule: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' },
  sleep: { during: 'stop', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
  ...changes,
});

async function timely(promise, ms, label) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), ms); }),
    ]);
  } finally { if (timer) clearTimeout(timer); }
}

async function fixture(t, overrides = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-life-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let clock = Date.parse('2026-12-27T04:00:00.000Z'); // 12:00 Asia/Shanghai
  let energy = 60;
  let directions = [{ id: 'jdir-a', workspaceId: scope.workspaceId, sessionId: scope.sessionId, topic: '摄影', status: 'active', lastRunAt: null }];
  let diary = [];
  let learningCalls = 0;
  let shareCalls = 0;
  let shareResult = { ok: true, delivered: false, decision: { outcome: 'wait', reason: 'quiet-absolute', retryAtUtcMs: clock + 3_600_000 }, reason: 'quiet-absolute' };
  let validateResult = { ok: true };
  let contextReads = 0;
  let lastContextRead = null;
  const calls = { learning: [], shares: [], withdraws: [], commits: [] };
  const service = createAutonomousLifeService({
    statePath: path.join(dir, 'soulheart', 'autonomous-life.json'),
    now: () => clock,
    getRoutine: async () => ({ status: 'valid', config: routine }),
    readAgentMood: async () => ({ ok: true, state: { energy } }),
    readContextSummary: async (passedScope, which) => {
      contextReads += 1; lastContextRead = { scope: passedScope, which };
      return { memory: { available: true, count: 2 }, persona: { available: true, preferenceCount: 1 } };
    },
    listLearningDirections: async () => ({ ok: true, items: directions }),
    runLearning: async (passedScope, input) => {
      learningCalls += 1; calls.learning.push({ scope: passedScope, ...input });
      return { ok: true, status: 'completed', runId: 'jrun-1', noteId: 'jnote-1', evidence: [
        { sourceId: 'src-a', sectionId: 'sec-a', title: '曝光基础', version: '1', locator: 'p1' },
        { sourceId: 'src-b', sectionId: 'sec-b', title: '光线练习', version: '2', locator: 'p2' },
      ] };
    },
    readDiary: async () => ({ ok: true, entries: diary }),
    validateShare: async () => validateResult,
    submitShare: async (passedScope, share, opts) => {
      shareCalls += 1; calls.shares.push({ scope: passedScope, share: JSON.parse(JSON.stringify(share)), opts });
      return shareResult;
    },
    withdrawShare: async (passedScope, share, reason) => {
      calls.withdraws.push({ scope: passedScope, eventId: share?.eventId ?? share, reason });
      return { ok: true, changed: true };
    },
    commitDiaryDraft: async (passedScope, draft) => {
      calls.commits.push({ scope: passedScope, draft });
      return { ok: true, entry: { id: 'fd-1', body: draft.body } };
    },
    ...overrides,
  });
  return {
    dir, service, calls, routine,
    get clock() { return clock; }, setClock: (ms) => { clock = ms; },
    setEnergy: (value) => { energy = value; },
    setDirections: (value) => { directions = value; }, setDiary: (value) => { diary = value; },
    setShareResult: (value) => { shareResult = value; }, setValidateResult: (value) => { validateResult = value; },
    counts: () => ({ learningCalls, shareCalls }),
    get contextReads() { return contextReads; },
    get lastContextRead() { return lastContextRead; },
    reopen: () => createAutonomousLifeService({
      statePath: path.join(dir, 'soulheart', 'autonomous-life.json'), now: () => clock,
      getRoutine: async () => ({ status: 'valid', config: routine }),
      readAgentMood: async () => ({ ok: true, state: { energy } }),
      listLearningDirections: async () => ({ ok: true, items: directions }),
      runLearning: async (passedScope, input) => { learningCalls += 1; calls.learning.push({ scope: passedScope, ...input });
        return { ok: true, status: 'completed', runId: 'jrun-1', noteId: 'jnote-1', evidence: [{ sourceId: 'src-a', sectionId: 'sec-a', title: '曝光基础', version: '1', locator: 'p1' }] }; },
      readDiary: async () => ({ ok: true, entries: diary }),
      validateShare: async () => validateResult,
      submitShare: async () => shareResult,
      withdrawShare: async () => ({ ok: true }),
      commitDiaryDraft: async () => ({ ok: true, entry: { id: 'fd-1' } }),
    }),
  };
}

async function apply(service, policy = basePolicy(), input = {}) {
  const preview = await service.previewPolicy(scope, { policy, ...input });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview(scope, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied };
}

test('autonomous-life core validates presets, permissions, sleep windows and one-activity selection', () => {
  const explore = presetLifePolicy('explore', scope, { timeZone: 'Asia/Shanghai' });
  const checked = validateLifePolicy(explore, scope);
  assert.equal(checked.ok, true, JSON.stringify(checked));
  assert.ok(lifePolicyPermissions(checked.policy).includes('j:learning'));
  assert.ok(lifePolicyPermissions(checked.policy).includes('g:local-reminder-candidate'));
  assert.equal(validateLifePolicy({ ...basePolicy(), contextAudience: 'public' }, scope).code, 'life-owner-audience-required');
  assert.equal(validateLifePolicy({ ...basePolicy(), dailyActivityLimit: 99 }, scope).code, 'invalid-life-daily-limit');
  assert.equal(validateLifePolicy({ ...basePolicy(), sleep: { during: 'low-frequency', minIntervalMs: 1000 } }, scope).code, 'invalid-life-sleep-interval');

  const manual = validateLifePolicy(presetLifePolicy('manual', scope), scope).policy;
  const manualChoice = chooseLifeActivity({ policy: manual, learningAvailable: true });
  assert.equal(manualChoice.kind, 'quiet');
  assert.equal(manualChoice.reason, 'manual-only');
  const explorePolicy = { ...checked.policy, timeoutMs: 1 };
  assert.equal(chooseLifeActivity({ policy: { ...explorePolicy, sleep: { during: 'stop' } }, asleep: true, learningAvailable: true }).reason, 'sleep-stop');
  assert.equal(chooseLifeActivity({ policy: explorePolicy, asleep: true, learningAvailable: true }).kind, 'dream');
  assert.equal(chooseLifeActivity({ policy: { ...explorePolicy, activities: { ...explorePolicy.activities, dream: false } }, asleep: true, learningAvailable: true }).kind, 'learning');
  assert.equal(chooseLifeActivity({ policy: { ...explorePolicy, activities: { ...explorePolicy.activities, dream: false, learning: false } }, asleep: false, agentEnergy: 10, reviewAvailable: true }).reason, 'agent-energy-low');
  assert.equal(chooseLifeActivity({ policy: explorePolicy, asleep: false, learningAvailable: true, sharePending: true }).kind, 'share');

  const at = Date.parse('2026-12-27T15:30:00.000Z');
  const sleep = lifeSleepAt(explorePolicy, routine, at);
  assert.equal(sleep.ok, true);
  assert.equal(sleep.inSleep, true);
  assert.equal(localDayKey(at, 'Asia/Shanghai'), '2026-12-27');
  const diff = lifePolicyDiff({ ...basePolicy(), activities: { ...basePolicy().activities } }, { ...basePolicy(), activities: { ...basePolicy().activities, review: true } });
  assert.ok(diff.some((item) => item.field === 'activities'));
});

test('local keyword wish reading proposes learning + sharing and does not silently add context reads', () => {
  const parsed = parseLifeWishText('你可以自己学摄影。晚上别打扰我，明天有想分享的再告诉我。', scope, { timeZone: 'Asia/Shanghai' });
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.equal(parsed.policy.activities.learning, true);
  assert.equal(parsed.policy.activities.share, true);
  assert.equal(parsed.policy.activities.dream, false);
  assert.equal(parsed.policy.sleep.during, 'stop');
  assert.equal(parsed.policy.context.agentMood, false);
  assert.equal(parsed.policy.context.memorySummary, false);
  assert.equal(parsed.policy.context.personaSummary, false);
  assert.ok(parsed.matched.includes('learning'));
  assert.ok(parsed.matched.includes('share'));
  assert.equal(parseLifeWishText('   ', scope).code, 'life-wish-text-required');
  assert.equal(parseLifeWishText('今天天气不错。', scope).code, 'life-wish-activity-required');
});

test('life defaults off; preview does not grant; explicit confirm activates; pause resume cancel and undo are explicit and durable', async (t) => {
  const f = await fixture(t);
  const initial = f.service.viewState(scope);
  assert.equal(initial.phase, 'off');
  assert.equal(initial.configured, false);
  const notConfigured = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-off' }] });
  assert.equal(notConfigured.handled, false);

  const preview = await f.service.previewPolicy(scope, { policy: basePolicy() });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.policy.activities.learning, true);
  assert.ok(preview.preview.permissions.includes('j:learning'));
  assert.equal(f.service.viewState(scope).configured, false);
  const badToken = await f.service.applyPolicyPreview(scope, { previewId: preview.previewId, confirmationToken: 'wrong', confirm: true });
  assert.equal(badToken.code, 'life-preview-token-invalid');
  const noConfirm = await f.service.applyPolicyPreview(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false });
  assert.equal(noConfirm.code, 'life-confirm-required');
  const applied = await f.service.applyPolicyPreview(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(f.service.viewState(scope).phase, 'active');

  const paused = await f.service.pause(scope, { confirm: true });
  assert.equal(paused.phase, 'paused');
  const skipped = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-paused' }] });
  assert.equal(skipped.handled, true);
  assert.equal(skipped.reason, 'life-paused');
  assert.equal(f.counts().learningCalls, 0);
  await f.service.resume(scope, { confirm: true });
  assert.equal(f.service.viewState(scope).phase, 'active');

  const stopped = await f.service.cancel(scope, { confirm: true });
  assert.equal(stopped.phase, 'off');
  assert.equal(f.service.viewState(scope).phase, 'off');
  assert.equal(f.service.viewState(scope).configured, true);
  const offSkipped = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-disabled' }] });
  assert.equal(offSkipped.handled, true);
  assert.equal(offSkipped.reason, 'life-off');
  assert.equal(f.counts().learningCalls, 0);

  const undone = await f.service.undoLastChange(scope, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(f.service.viewState(scope).phase, 'active');
  assert.equal(f.service.viewState(scope).policy.activities.learning, true);
});

test('A opportunity runs at most one learning, records provenance, queues a share candidate, and dedupes retries', async (t) => {
  const f = await fixture(t);
  await apply(f.service, basePolicy({ activities: { learning: true, review: false, diaryDraft: false, share: true, dream: false } }));
  const first = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-1' }] });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.handled, true);
  assert.equal(first.kind, 'learning');
  assert.equal(first.outcome, 'completed');
  assert.equal(f.counts().learningCalls, 1);
  assert.equal(f.counts().shareCalls, 0, 'a new share candidate waits for a later A opportunity');
  assert.equal(f.calls.learning[0].eventId, 'life:cb-1');
  assert.equal(f.calls.learning[0].directionId, 'jdir-a');
  const v1 = f.service.viewState(scope);
  assert.equal(v1.pendingShares.length, 1);
  assert.equal(v1.pendingShares[0].noteId, 'jnote-1');
  assert.equal(v1.recent.at(-1).details.sourceCount, 2);
  assert.equal(v1.lastLearning.sources[0].title, '曝光基础');

  const duplicate = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-1' }] });
  assert.equal(duplicate.outcome, 'duplicate');
  assert.equal(f.counts().learningCalls, 1);

  // The next A opportunity chooses the pending share and goes through G.
  const share = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-2' }] });
  assert.equal(share.kind, 'share');
  assert.equal(share.acted, false);
  assert.equal(f.counts().shareCalls, 1);
  assert.equal(f.counts().learningCalls, 1);
  assert.equal(f.service.viewState(scope).recent.at(-1).kind, 'share');
  assert.equal(f.service.viewState(scope).pendingShares[0].status, 'pending');
});

test('pause, stale opportunities, cooldown and daily limit record a reason without re-running activities', async (t) => {
  const f = await fixture(t);
  await apply(f.service, basePolicy({ dailyActivityLimit: 1, minIntervalMs: 60 * 60 * 1000, activities: { learning: true, review: false, diaryDraft: false, share: false, dream: false } }));
  const first = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'co-1' }] });
  assert.equal(first.outcome, 'completed');
  const cooldown = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'co-2' }] });
  assert.equal(cooldown.reason, 'cooldown');
  assert.equal(f.counts().learningCalls, 1);
  f.setClock(f.clock + 2 * 60 * 60 * 1000);
  const daily = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'co-3' }] });
  assert.equal(daily.reason, 'daily-limit');
  assert.equal(f.counts().learningCalls, 1);
  const stale = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock - 30 * 60 * 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'co-4' }] });
  assert.equal(stale.reason, 'stale-opportunity');
  const mismatch = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: 'other-session', decisions: [{ callbackId: 'co-5' }] });
  assert.equal(mismatch.reason, 'scope-mismatch');
  assert.equal(f.counts().learningCalls, 1);
});

test('an in-progress opportunity is recorded as needs-review after restart and is never replayed', async (t) => {
  const f = await fixture(t);
  await apply(f.service);
  // A persisted started record can only exist after a crash before finalization.
  const p = f.service.statePath;
  const raw = JSON.parse(await fsp.readFile(p, 'utf8'));
  raw.ledger.push({ id: 'interrupted-one', atUtcMs: f.clock, dayKey: '2026-12-27', eventId: 'cb-crash', trigger: 'a-heartbeat',
    kind: 'learning', reason: 'confirmed-learning-direction', outcome: 'in-progress', status: 'started', acted: false });
  raw.seenEventIds.push('cb-crash');
  await fsp.writeFile(p, JSON.stringify(raw, null, 2));
  const restarted = createAutonomousLifeService({ statePath: p, now: () => f.clock });
  const v = restarted.viewState(scope);
  const interrupted = v.recent.find((entry) => entry.id === 'interrupted-one');
  assert.equal(interrupted.outcome, 'needs-review');
  assert.equal(interrupted.reason, 'process-restarted-during-opportunity');
  const duplicate = await restarted.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'cb-crash' }] });
  assert.equal(duplicate.outcome, 'duplicate');
  assert.equal(f.counts().learningCalls, 0);
  fs.existsSync(p);
});

test('reverse wishes stay pending and owner modifications gate approval; reject and defer do not change authorization', async (t) => {
  const f = await fixture(t);
  const proposed = await f.service.proposeWish(scope, { preset: 'quiet-companion', reason: '想让你偶尔回顾一下', source: 'agent' });
  assert.equal(proposed.ok, true, JSON.stringify(proposed));
  assert.equal(proposed.authorized, false);
  assert.equal(f.service.viewState(scope).phase, 'off');
  assert.equal(f.service.viewState(scope).wishes.filter((wish) => wish.status === 'pending').length, 1);
  const wishId = proposed.wish.id;
  assert.equal((await f.service.wishDecide(scope, { wishId, decision: 'approve', confirm: false })).code, 'life-confirm-required');
  assert.equal((await f.service.wishDecide(scope, { wishId, decision: 'reject' })).decision, 'rejected');
  assert.equal(f.service.viewState(scope).phase, 'off');

  const second = await f.service.proposeWish(scope, { preset: 'quiet-companion', reason: '这次只学本地资料' });
  const approved = await f.service.wishDecide(scope, { wishId: second.wish.id, decision: 'approve',
    modifications: { policy: { activities: { learning: true, review: false, diaryDraft: false, share: false, dream: false }, dailyActivityLimit: 1, minIntervalMs: 0 } }, confirm: true });
  assert.equal(approved.ok, true, JSON.stringify(approved));
  assert.equal(f.service.viewState(scope).phase, 'active');
  assert.equal(f.service.viewState(scope).policy.activities.learning, true);
  assert.equal(f.service.viewState(scope).policy.activities.review, false);
  assert.equal(f.service.viewState(scope).policy.dailyActivityLimit, 1);

  const third = await f.service.proposeWish(scope, { preset: 'explore', reason: '之后再试更多' });
  const deferred = await f.service.wishDecide(scope, { wishId: third.wish.id, decision: 'defer', deferUntilUtcMs: f.clock + 60 * 60 * 1000 });
  assert.equal(deferred.decision, 'deferred');
  assert.equal(f.service.viewState(scope).wishes.find((wish) => wish.id === third.wish.id).status, 'deferred');
  assert.equal(f.service.viewState(scope).policy.activities.learning, true);
});

test('Agent reverse wish tool creates only a pending proposal scoped to its Host workspace/session', async (t) => {
  const f = await fixture(t);
  const registered = [];
  const tools = createSoulheartLifeTools({ autonomousLife: f.service,
    moodWorkspaces: { forSession: async () => ({ id: scope.workspaceId }) } });
  tools.register({ register: (definition) => { registered.push(definition); return () => {}; } });
  assert.equal(registered.length, 1);
  assert.equal(registered[0].name, 'soulheart_life_wish_propose');
  const result = await registered[0].execute({ reason: '看到你最近在学摄影', preset: 'explore' },
    { agent: { session: { id: scope.sessionId } } });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.authorized, false); assert.equal(result.ownerActionRequired, true);
  const view = f.service.viewState(scope);
  assert.equal(view.phase, 'off');
  assert.equal(view.wishes.length, 1); assert.equal(view.wishes[0].status, 'pending');
  assert.equal(view.wishes[0].source, 'agent');
  assert.equal(view.wishes[0].policy.workspaceId, scope.workspaceId);
  assert.equal(view.wishes[0].policy.sessionId, scope.sessionId);
});

test('only the permitted Agent mood changes activity choice; user-like mood is absent and routine is not mutated', async (t) => {
  async function afterReview(f) {
    f.setDiary([{ id: 'd1' }]);
    await apply(f.service, basePolicy({ activities: { learning: false, review: true, diaryDraft: false, share: false, dream: false } }));
    const review = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'r-review' }] });
    assert.equal(review.kind, 'review'); assert.equal(review.acted, true);
  }
  const high = await fixture(t); await afterReview(high);
  const routineBefore = JSON.stringify(high.routine);
  await apply(high.service, basePolicy({ activities: { learning: true, review: true, diaryDraft: false, share: false, dream: false },
    context: { agentMood: true, memorySummary: false, personaSummary: false } }));
  high.setEnergy(80);
  const highRun = await high.service.onHeartbeatOpportunity({ atUtcMs: high.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'r-high' }] });
  assert.equal(highRun.kind, 'learning'); assert.equal(high.service.viewState(scope).recent.at(-1).context.agentMoodUsed, true);
  assert.equal(JSON.stringify(high.routine), routineBefore);

  const low = await fixture(t); await afterReview(low);
  await apply(low.service, basePolicy({ activities: { learning: true, review: true, diaryDraft: false, share: false, dream: false },
    context: { agentMood: true, memorySummary: false, personaSummary: false } }));
  low.setEnergy(10);
  const lowRun = await low.service.onHeartbeatOpportunity({ atUtcMs: low.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'r-low' }] });
  assert.equal(lowRun.kind, 'review'); assert.equal(lowRun.reason, 'agent-energy-low');
  assert.equal(low.service.viewState(scope).recent.at(-1).context.agentEnergy, 10);
  assert.equal(low.counts().learningCalls, 0);

  const disabled = await fixture(t); await afterReview(disabled);
  await apply(disabled.service, basePolicy({ activities: { learning: true, review: true, diaryDraft: false, share: false, dream: false },
    context: { agentMood: true, memorySummary: false, personaSummary: false } }));
  disabled.setEnergy(null);
  const disabledRun = await disabled.service.onHeartbeatOpportunity({ atUtcMs: disabled.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'r-c-missing' }] });
  assert.equal(disabledRun.kind, 'learning');
  assert.equal(disabled.service.viewState(scope).recent.at(-1).context.agentMoodUsed, false);
});

test('sleep stop blocks automatic activity; low-frequency sleep records simulated dream, persists labels and enforces its interval', async (t) => {
  const at = Date.parse('2026-12-27T23:30:00+08:00');
  const stop = await fixture(t); stop.setClock(at);
  await apply(stop.service, basePolicy({ sleep: { during: 'stop', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
    activities: { learning: true, review: false, diaryDraft: false, share: false, dream: true } }));
  const stopped = await stop.service.onHeartbeatOpportunity({ atUtcMs: at, sessionId: scope.sessionId, decisions: [{ callbackId: 'sleep-stop' }] });
  assert.equal(stopped.kind, 'rest'); assert.equal(stopped.reason, 'sleep-stop'); assert.equal(stopped.acted, false);
  assert.equal(stop.counts().learningCalls, 0); assert.equal(stop.service.viewState(scope).dreams.length, 0);

  const low = await fixture(t); low.setClock(at);
  await apply(low.service, basePolicy({ sleep: { during: 'low-frequency', minIntervalMs: 2 * 60 * 60 * 1000 },
    activities: { learning: true, review: false, diaryDraft: false, share: false, dream: true } }));
  const dream = await low.service.onHeartbeatOpportunity({ atUtcMs: at, sessionId: scope.sessionId, decisions: [{ callbackId: 'sleep-low-1' }] });
  assert.equal(dream.kind, 'dream'); assert.equal(dream.acted, true, JSON.stringify(dream));
  const v = low.service.viewState(scope);
  assert.equal(v.dreams.length, 1); assert.equal(v.dreams[0].simulated, true); assert.equal(v.dreams[0].dream, true);
  assert.equal(v.dreams[0].fact, false); assert.equal(v.dreams[0].sourceKind, 'synthetic-dream-generator');
  const raw = JSON.parse(await fsp.readFile(low.service.statePath, 'utf8'));
  assert.equal(raw.dreams[0].simulated, true); assert.equal(raw.dreams[0].fact, false);
  const reopened = low.reopen();
  assert.equal(reopened.viewState(scope).dreams.length, 1);
  assert.equal(reopened.viewState(scope).dreams[0].simulated, true);
  const tooSoon = await low.service.onHeartbeatOpportunity({ atUtcMs: at + 30 * 60 * 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'sleep-low-2' }] });
  assert.equal(tooSoon.reason, 'sleep-low-frequency-cooldown');
  assert.equal(low.service.viewState(scope).dreams.length, 1);

  // After waking, a read-only review leaves the explicitly simulated dream record and labels intact.
  low.setDiary([{ id: 'd-after-dream' }]);
  await apply(low.service, basePolicy({ sleep: { during: 'low-frequency', minIntervalMs: 2 * 60 * 60 * 1000 },
    activities: { learning: false, review: true, diaryDraft: false, share: false, dream: true } }));
  const reviewed = await low.service.onHeartbeatOpportunity({ atUtcMs: at + 9 * 60 * 60 * 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'sleep-low-3' }] });
  assert.equal(reviewed.kind, 'review'); assert.equal(reviewed.acted, true, JSON.stringify(reviewed));
  const afterReview = low.service.viewState(scope).dreams;
  assert.equal(afterReview.length, 1);
  assert.equal(afterReview[0].simulated, true); assert.equal(afterReview[0].dream, true); assert.equal(afterReview[0].fact, false);
});

test('no confirmed active direction yields a recorded quiet opportunity, not learning or a model call', async (t) => {
  const f = await fixture(t);
  f.setDirections([]);
  await apply(f.service, basePolicy({ activities: { learning: true, review: false, diaryDraft: false, share: false, dream: false } }));
  const idle = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'idle-1' }] });
  assert.equal(idle.handled, true); assert.equal(idle.kind, 'quiet'); assert.equal(idle.reason, 'no-eligible-activity');
  assert.equal(idle.acted, false);
  assert.equal(f.counts().learningCalls, 0);
  const view = f.service.viewState(scope);
  assert.equal(view.recent.at(-1).outcome, 'skipped');
  assert.equal(view.recent.at(-1).reason, 'no-eligible-activity');
  assert.equal(view.budget.modelCalls, 0); assert.equal(view.budget.modelPath.enabled, false);
});

test('two scoped life services keep workspace/session isolation; a cross-session A event cannot trigger learning', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-life-two-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const calls = [];
  const at = Date.parse('2026-12-27T04:00:00.000Z');
  const mk = (name, sc) => createAutonomousLifeService({
    statePath: path.join(dir, name + '.json'), now: () => at,
    getRoutine: async () => ({ status: 'valid', config: routine }),
    readAgentMood: async () => ({ ok: true, state: { energy: 60 } }),
    listLearningDirections: async (scopeArg) => ({ ok: true, items: [{ id: 'dir-' + name, workspaceId: scopeArg.workspaceId, sessionId: scopeArg.sessionId, topic: '摄影', status: 'active' }] }),
    runLearning: async (scopeArg, input) => { calls.push([name, scopeArg.workspaceId, input.directionId]); return { ok: true, status: 'completed', noteId: 'note-' + name, evidence: [{ sourceId: 'src-' + name, title: '资料', version: '1', locator: 'p1' }] }; },
    readDiary: async () => ({ ok: true, entries: [] }),
  });
  const scopeA = { workspaceId: 'ws-one', sessionId: 'sess-one', contextAudience: 'owner' };
  const scopeB = { workspaceId: 'ws-two', sessionId: 'sess-two', contextAudience: 'owner' };
  const a = mk('A', scopeA), b = mk('B', scopeB);
  for (const [svc, sc] of [[a, scopeA], [b, scopeB]]) {
    const preview = await svc.previewPolicy(sc, { policy: basePolicy(sc) });
    const applied = await svc.applyPolicyPreview(sc, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }
  await a.onHeartbeatOpportunity({ atUtcMs: at, sessionId: 'sess-one', decisions: [{ callbackId: 'two-a' }] });
  await b.onHeartbeatOpportunity({ atUtcMs: at, sessionId: 'sess-two', decisions: [{ callbackId: 'two-b' }] });
  assert.deepEqual(calls, [['A', 'ws-one', 'dir-A'], ['B', 'ws-two', 'dir-B']]);
  const crossed = await a.onHeartbeatOpportunity({ atUtcMs: at, sessionId: 'sess-two', decisions: [{ callbackId: 'two-cross' }] });
  assert.equal(crossed.reason, 'scope-mismatch'); assert.equal(calls.length, 2);
  assert.equal(a.viewState(scopeA).lastLearning.noteId, 'note-A');
  assert.equal(b.viewState(scopeB).lastLearning.noteId, 'note-B');
});

test('V09 pause during an executing learning lets it finish safely, blocks new chances, and resume does not replay', async (t) => {
  let release; const gate = new Promise((resolve) => { release = resolve; });
  let enteredResolve; const entered = new Promise((resolve) => { enteredResolve = resolve; });
  let learningCalls = 0;
  const f = await fixture(t, {
    runLearning: async (_passedScope, input) => {
      learningCalls += 1; enteredResolve(); await gate;
      const allowed = input.canCommit?.();
      if (allowed && allowed.ok === false) return { ok: true, status: 'skipped', reason: allowed.reason, runId: null, noteId: null };
      return { ok: true, status: 'completed', runId: 'jrun-pause', noteId: 'jnote-pause', evidence: [{ sourceId: 'src-pause', title: '摄影手册', version: '1', locator: 'p1' }] };
    },
  });
  await apply(f.service, basePolicy());
  const running = f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-mid-1' }] });
  await entered;
  const paused = await timely(f.service.pause(scope, { confirm: true }), 2000, 'pause must not wait for the activity');
  assert.equal(paused.phase, 'paused');
  assert.equal(f.service.viewState(scope).phase, 'paused');
  release();
  const finished = await running;
  assert.equal(finished.outcome, 'completed', JSON.stringify(finished));
  assert.equal(finished.acted, true);
  assert.equal(learningCalls, 1);
  assert.equal(f.service.viewState(scope).lastLearning.noteId, 'jnote-pause');
  const duringPause = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-mid-2' }] });
  assert.equal(duringPause.outcome, 'skipped'); assert.equal(duringPause.reason, 'life-paused'); assert.equal(learningCalls, 1);
  const resumed = await f.service.resume(scope, { confirm: true });
  assert.equal(resumed.phase, 'active');
  const duplicate1 = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 2000, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-mid-1' }] });
  const duplicate2 = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 3000, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-mid-2' }] });
  assert.equal(duplicate1.duplicate, true); assert.equal(duplicate2.duplicate, true);
  assert.equal(learningCalls, 1, 'resume must not replay the opportunity that ran while pausing');
  const fresh = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 4000, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-mid-3' }] });
  assert.equal(fresh.outcome, 'completed'); assert.equal(learningCalls, 2);
});

test('V09 pause during pre-action reads lets the pure read finish without starting the selected activity', async (t) => {
  let release; const gate = new Promise((resolve) => { release = resolve; });
  let enteredResolve; const entered = new Promise((resolve) => { enteredResolve = resolve; });
  let learningCalls = 0;
  const f = await fixture(t, {
    listLearningDirections: async (scopeArg) => {
      enteredResolve(); await gate;
      return { ok: true, items: [{ id: 'jdir-pre', workspaceId: scopeArg.workspaceId, sessionId: scopeArg.sessionId, topic: '摄影', status: 'active' }] };
    },
    runLearning: async () => { learningCalls += 1; return { ok: true, status: 'completed', noteId: 'jnote-pre', evidence: [] }; },
  });
  await apply(f.service, basePolicy());
  const running = f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-pre-1' }] });
  await entered;
  const paused = await timely(f.service.pause(scope, { confirm: true }), 2000, 'pause must not wait for pre-action reads');
  assert.equal(paused.phase, 'paused');
  release();
  const finished = await running;
  assert.equal(finished.outcome, 'skipped', JSON.stringify(finished));
  assert.equal(finished.reason, 'life-paused-before-activity');
  assert.equal(learningCalls, 0);
  const view = f.service.viewState(scope);
  assert.equal(view.lastLearning, null);
  assert.equal(view.recent.at(-1).outcome, 'skipped');
  assert.equal(view.recent.at(-1).reason, 'life-paused-before-activity');
  await f.service.resume(scope, { confirm: true });
  const again = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'pause-pre-1' }] });
  assert.equal(again.duplicate, true);
  assert.equal(learningCalls, 0);
});

test('V09 closing life during an executing learning promptly revokes and blocks the uncommitted note', async (t) => {
  let release; const gate = new Promise((resolve) => { release = resolve; });
  let enteredResolve; const entered = new Promise((resolve) => { enteredResolve = resolve; });
  let learningCalls = 0; let guardAtCommit = null;
  const f = await fixture(t, {
    runLearning: async (_passedScope, input) => {
      learningCalls += 1; enteredResolve(); await gate;
      guardAtCommit = input.canCommit?.();
      if (guardAtCommit && guardAtCommit.ok === false) return { ok: true, status: 'skipped', reason: guardAtCommit.reason, runId: null, noteId: null };
      return { ok: true, status: 'completed', runId: 'jrun-revoked', noteId: 'jnote-revoked', evidence: [{ sourceId: 'src-revoked', title: '资料', version: '1', locator: 'p1' }] };
    },
  });
  await apply(f.service, basePolicy({ activities: { learning: true, review: false, diaryDraft: false, share: true, dream: false }, dailyActivityLimit: 4 }));
  const running = f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'revoke-mid-1' }] });
  await entered;
  const cancelled = await timely(f.service.cancel(scope, { confirm: true }), 2000, 'cancel must not wait for the activity');
  assert.equal(cancelled.phase, 'off');
  assert.equal(f.service.viewState(scope).phase, 'off');
  release();
  const finished = await running;
  assert.equal(learningCalls, 1);
  assert.equal(guardAtCommit?.ok, false);
  assert.equal(finished.outcome, 'cancelled', JSON.stringify(finished));
  assert.equal(finished.acted, false);
  const view = f.service.viewState(scope);
  assert.equal(view.lastLearning, null);
  assert.equal(view.pendingShares.length, 0);
  assert.equal(view.recent.at(-1).outcome, 'cancelled');
  assert.equal(view.recent.at(-1).reason, 'life-permission-revoked');
});

test('V09 revoking share permission during an executing share promptly withdraws the candidate and prevents delivery', async (t) => {
  let release; const gate = new Promise((resolve) => { release = resolve; });
  let enteredResolve; const entered = new Promise((resolve) => { enteredResolve = resolve; });
  let shareCalls = 0; let guardAtCommit = null; let withdrawCalls = 0;
  const f = await fixture(t, {
    submitShare: async (_passedScope, _share, opts) => {
      shareCalls += 1; enteredResolve(); await gate;
      guardAtCommit = opts.canCommit?.();
      if (guardAtCommit && guardAtCommit.ok === false) return { ok: true, delivered: false, decision: { outcome: 'wait', reason: guardAtCommit.reason }, reason: guardAtCommit.reason, terminal: false };
      return { ok: true, delivered: true, reminderId: 'grem-should-not-exist' };
    },
    withdrawShare: async () => { withdrawCalls += 1; return { ok: true, changed: true }; },
  });
  const policyWithShare = basePolicy({ activities: { learning: true, review: false, diaryDraft: false, share: true, dream: false }, dailyActivityLimit: 4 });
  await apply(f.service, policyWithShare);
  const first = await f.service.onHeartbeatOpportunity({ atUtcMs: f.clock, sessionId: scope.sessionId, decisions: [{ callbackId: 'permission-mid-1' }] });
  assert.equal(first.kind, 'learning'); assert.equal(first.outcome, 'completed', JSON.stringify(first));
  assert.equal(f.service.viewState(scope).pendingShares.length, 1);
  const preview = await f.service.previewPolicy(scope, { policy: basePolicy({ activities: { learning: true, review: false, diaryDraft: false, share: false, dream: false }, dailyActivityLimit: 4 }) });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const running = f.service.onHeartbeatOpportunity({ atUtcMs: f.clock + 1000, sessionId: scope.sessionId, decisions: [{ callbackId: 'permission-mid-2' }] });
  await entered;
  const applied = await timely(f.service.applyPolicyPreview(scope, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true }), 2000, 'permission revocation must not wait for the activity');
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.phase, 'active');
  assert.equal(f.service.viewState(scope).pendingShares.length, 0);
  assert.ok(withdrawCalls >= 1);
  release();
  const finished = await running;
  assert.equal(shareCalls, 1);
  assert.equal(guardAtCommit?.ok, false);
  assert.equal(finished.outcome, 'cancelled', JSON.stringify(finished));
  assert.equal(finished.acted, false);
  const view = f.service.viewState(scope);
  assert.equal(view.recent.at(-1).kind, 'share');
  assert.equal(view.recent.at(-1).outcome, 'cancelled');
  assert.equal(view.lastLearning.noteId, 'jnote-1');
});
