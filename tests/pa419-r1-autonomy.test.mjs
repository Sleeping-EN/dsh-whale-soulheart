/**
 * R1-02 · F autonomy: independent timer + owner-verified policy + diary write.
 *
 * These tests use synthetic fish ids, a temporary data directory and a
 * controlled invokeModel. No real network or paid model is touched.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAutonomyService } from '../src/host/autonomy-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createBackgroundStartup } from '../src/host/background-startup.js';

const T0 = Date.parse('2026-12-31T08:00:00.000Z');
const FISH_A = 'fish_aaaaaaaaaaaaaaaa';
const FISH_B = 'fish_bbbbbbbbbbbbbbbb';
const WS_A = 'ws-a';
const SESSION_A = 'session-a';
const SCOPE_A = { workspaceId: WS_A, sessionId: SESSION_A, contextAudience: 'owner' };

function basePolicy(over = {}) {
  return {
    workspaceId: WS_A, sessionId: SESSION_A, audience: 'owner',
    sources: { diaryReview: true, planCheck: true },
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    allowedActions: ['quiet', 'rest', 'review', 'idea', 'defer', 'diary-write'],
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: { baseMinutes: 60, minMinutes: 20, maxMinutes: 120, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...over,
  };
}

function makeOwner(ownerId, revision = 3) {
  return {
    ok: true, individualId: ownerId, workspaceId: WS_A, sessionId: SESSION_A,
    channelKey: `${WS_A}|${SESSION_A}`, channelRevision: revision,
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

function tick() { return new Promise((resolve) => setImmediate(resolve)); }

async function waitFor(predicate, attempts = 500) {
  for (let i = 0; i < attempts; i += 1) {
    if (predicate()) return true;
    await tick();
  }
  return predicate();
}

async function makeHarness(t, {
  owner = null, withResolver = true, dir = null, state = null,
  invokeModel = null, buildContext = null, writer = null,
} = {}) {
  const root = dir ?? await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-r1-autonomy-'));
  if (!dir) t.after(() => fs.rm(root, { recursive: true, force: true }));
  const statePath = path.join(root, 'f-autonomy.json');
  if (state) await fs.writeFile(statePath, JSON.stringify(state, null, 2));
  const clock = { value: T0 };
  const timers = []; const calls = []; const writes = []; const contexts = [];
  const resolver = { current: owner ? makeOwner(owner) : null, error: null };
  const resolveOwner = async (scope) => {
    if (resolver.error) return resolver.error;
    if (!resolver.current) return { ok: false, code: 'channel-not-bound' };
    return { ...resolver.current, workspaceId: scope.workspaceId, sessionId: scope.sessionId };
  };
  const service = createAutonomyService({
    statePath, now: () => clock.value, random: () => 0.5,
    timerTimeout: (cb, ms) => { const entry = { cb, ms, disposed: false }; timers.push(entry); return () => { entry.disposed = true; }; },
    invokeModel: async (ctx) => { calls.push(ctx); return invokeModel ? await invokeModel(ctx, h) : { intent: 'quiet', usage: { tokens: 5, costMicros: 1 } }; },
    buildContext: async (ctx) => {
      contexts.push(ctx);
      if (buildContext) return await buildContext(ctx, h);
      return { candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] };
    },
    writeDiaryEntry: async (request) => {
      writes.push(request);
      if (writer) return await writer(request, h);
      return { ok: true, entry: { id: 'fd_r1_writer', revision: 1 } };
    },
    ...(withResolver ? { resolveOwner } : {}),
  });
  const h = {
    dir: root, statePath, service, clock, timers, calls, writes, contexts, resolver,
    setOwner: (id, revision = 3) => { resolver.current = id ? makeOwner(id, revision) : null; },
    activeTimers: () => timers.filter((entry) => !entry.disposed),
  };
  return h;
}

async function enable(h, policy = basePolicy()) {
  const preview = await h.service.previewPolicy(policy);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied };
}

test('R1-02: preview/apply resolve the current fish and store ownerId + channel generation on the policy', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  const preview = await h.service.previewPolicy(basePolicy());
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.policy.ownerId, FISH_A);
  assert.equal(preview.preview.policy.owner.ownerId, FISH_A);
  assert.equal(preview.preview.policy.owner.channelRevision, 3);
  assert.equal(preview.preview.policy.owner.channelKey, `${WS_A}|${SESSION_A}`);
  const applied = await h.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const onDisk = JSON.parse(await fs.readFile(h.statePath, 'utf8'));
  assert.equal(onDisk.schemaVersion, 2, 'owner-aware autonomy state engages the downgrade barrier');
  assert.equal(onDisk.policy.schemaVersion, 1, 'the policy format itself stays schema 1');
  assert.equal(applied.policy.ownerId, FISH_A);
  assert.equal(applied.policy.owner.channelRevision, 3);
  const view = h.service.viewState();
  assert.equal(view.phase, 'active');
  assert.equal(view.policy.owner.ownerId, FISH_A);
  assert.equal(view.policy.owner.channelRevision, 3);
  assert.equal(h.calls.length, 0, 'preview/apply never call the model');

  const noFish = await makeHarness(t, { owner: null });
  const rejected = await noFish.service.previewPolicy(basePolicy());
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'channel-not-bound');
  assert.equal(noFish.timers.length, 0);

  const forged = await h.service.previewPolicy({
    ...basePolicy(), ownerId: FISH_B, owner: { ownerId: FISH_B, channelRevision: 99 },
  });
  assert.equal(forged.ok, true, JSON.stringify(forged));
  assert.equal(forged.preview.policy.ownerId, FISH_A, 'a policy input can never claim another owner');
  assert.equal(forged.preview.policy.owner.ownerId, FISH_A);
  assert.equal(forged.preview.policy.owner.channelRevision, 3);
});

test('R1-02: the independent F timer fires for an owner-bound policy and writes only that fish diary', async (t) => {
  let diary = null;
  const h = await makeHarness(t, {
    owner: FISH_A,
    invokeModel: async () => ({
      intent: 'diary-write', diary: { body: 'SYNTHETIC_A_TIMER_DIARY', perspective: 'feeling' },
      usage: { tokens: 5, costMicros: 2 },
    }),
    writer: async (request) => {
      const preview = diary.previewAction('add', {
        contextAudience: request.policy.audience, workspaceId: request.policy.workspaceId, sessionId: request.policy.sessionId,
        author: 'agent', perspective: request.decision.diary.perspective, body: request.decision.diary.body,
        occurredAt: new Date(request.atUtcMs).toISOString(), sourceKind: 'autonomous', ownerId: request.ownerId,
      });
      if (!preview.ok) return preview;
      return await diary.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    },
  });
  diary = createFDiaryService({
    statePath: path.join(h.dir, 'f-diary.json'), now: () => h.clock.value,
    ownerIsolation: true, allowAutonomousWrite: () => true,
  });
  await enable(h, basePolicy({ allowedActions: ['quiet', 'diary-write'] }));
  assert.equal(h.activeTimers().length, 1, 'apply arms exactly one F timer');
  assert.equal(h.service.viewState().timerArmed, true);

  const timer = h.activeTimers()[0];
  h.clock.value = T0 + timer.ms + 1;
  timer.cb();
  const settled = await waitFor(() => h.service.viewState().lastDecision?.outcome === 'diary-write');
  assert.equal(settled, true, JSON.stringify(h.service.viewState()));
  assert.equal(h.calls.length, 1, 'the timer invoked the model once');
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].ownerId, FISH_A);
  assert.equal(h.writes[0].policy.ownerId, FISH_A);
  assert.equal(h.writes[0].policy.owner.ownerId, FISH_A);
  assert.equal(h.writes[0].policy.owner.channelRevision, 3);

  const own = diary.view({ ...SCOPE_A, ownerId: FISH_A });
  assert.equal(own.ok, true, JSON.stringify(own));
  assert.equal(own.entries.length, 1);
  assert.equal(own.entries[0].ownerId, FISH_A);
  assert.equal(own.entries[0].source.kind, 'autonomous');
  assert.equal(own.entries[0].body, 'SYNTHETIC_A_TIMER_DIARY');
  assert.equal(own.entries[0].audienceState, 'verified');
  assert.ok(own.entries[0].audience.includes('owner'));
  assert.equal(diary.view({ ...SCOPE_A, ownerId: FISH_B }).entries.length, 0, 'fish B never reads fish A diary');
  assert.equal(diary.view({ ...SCOPE_A, ownerId: null }).entries.length, 0, 'an unowned read never sees fish A diary');

  const state = h.service.viewState(SCOPE_A);
  assert.equal(state.lastDecision.outcome, 'diary-write');
  assert.equal(state.lastDecision.modelCalls, 1);
  assert.equal(state.wishes.length, 0);
  assert.equal(state.budget.calls, 1);
  assert.equal(h.activeTimers().length, 1, 'after settling the timer is re-armed exactly once');
});

test('R1-02: an authorized owner-bound idea wish is stored with its ownerId', async (t) => {
  const h = await makeHarness(t, {
    owner: FISH_A,
    invokeModel: async () => ({ intent: 'idea', text: 'SYNTHETIC_A_WISH', usage: { tokens: 5, costMicros: 1 } }),
  });
  await enable(h, basePolicy({ allowedActions: ['quiet', 'idea'] }));
  const result = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'idea-owner' });
  assert.equal(result.outcome, 'idea');
  const state = h.service.viewState(SCOPE_A);
  assert.equal(state.wishes.length, 1);
  assert.equal(state.wishes[0].ownerId, FISH_A);
  assert.equal(state.wishes[0].text, 'SYNTHETIC_A_WISH');

  assert.equal(h.service.cancel({ confirm: true }).ok, true);
  h.setOwner(FISH_B, 4);
  await enable(h, basePolicy({ allowedActions: ['quiet', 'idea'] }));
  assert.equal(h.service.viewState(SCOPE_A).policy.ownerId, FISH_B);
  assert.equal(h.service.viewState(SCOPE_A).wishes.length, 0, 'fish A wish is not shown to fish B in the same channel');
});

test('R1-02: a legacy active policy without owner never calls the model, drafts or re-arms after restart, and cannot be overwritten while active', async (t) => {
  const legacyPolicy = basePolicy();
  const legacyState = {
    schemaVersion: 1, revision: 2, policy: legacyPolicy,
    authorization: { status: 'active', version: 2, updatedAtUtcMs: T0 },
    budget: { dayKey: null, calls: 0, tokens: 0, costMicros: 0, timeMs: 0, accountingPending: false },
    due: { cycleId: 'cyc_legacy', dueAtUtcMs: T0 + 600000, candidates: ['diary-review'] },
    pending: null, restUntilUtcMs: 0, decisions: [], wishes: [],
  };
  const h = await makeHarness(t, { owner: FISH_A, state: legacyState });
  const view = h.service.viewState();
  assert.equal(view.phase, 'needs-attention');
  assert.equal(view.reason, 'owner-reconfirmation-required');
  assert.equal(view.nextDueAtUtcMs, null);
  assert.equal(view.timerArmed, false);
  await h.service.start();
  assert.equal(h.timers.length, 0, 'start must not arm a timer for a missing-owner policy');
  const blocked = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'legacy-cycle' });
  assert.equal(blocked.outcome, 'owner-required');
  assert.equal(blocked.modelCalls, 0);
  assert.equal(h.calls.length, 0);
  assert.equal(h.writes.length, 0);
  assert.equal(h.service.viewState(SCOPE_A).wishes.length, 0);

  const stored = JSON.parse(await fs.readFile(h.statePath, 'utf8'));
  assert.equal(stored.policy.owner, undefined, 'old policy bytes are preserved, not auto-claimed');
  assert.equal(stored.policy.ownerId, undefined);

  const preview = await h.service.previewPolicy(basePolicy());
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const conflict = await h.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'policy-owner-conflict', 'an unowned active policy is not silently replaced');
  assert.equal(JSON.parse(await fs.readFile(h.statePath, 'utf8')).policy.owner, undefined);

  const restarted = await makeHarness(t, { dir: h.dir, owner: FISH_A });
  const afterRestart = restarted.service.viewState();
  assert.equal(afterRestart.phase, 'needs-attention');
  assert.equal(afterRestart.reason, 'owner-reconfirmation-required');
  assert.equal(afterRestart.timerArmed, false);
  await restarted.service.start();
  assert.equal(restarted.timers.length, 0);
  const again = await restarted.service.triggerDue({ nowUtcMs: T0 + 62000, cycleId: 'legacy-after-restart' });
  assert.equal(again.outcome, 'owner-required');
  assert.equal(restarted.calls.length, 0);
  assert.equal(restarted.writes.length, 0);
});

test('R1-02: a fish rebound while the model call is in flight produces zero diary, wish or timer', async (t) => {
  const entered = deferred(); const release = deferred();
  const h = await makeHarness(t, {
    owner: FISH_A,
    invokeModel: async () => { entered.resolve(); return await release.promise; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'inflight-rebind' });
  await entered.promise;
  assert.equal(h.calls.length, 1);
  h.setOwner(FISH_B, 4); // Host directory now binds this channel to fish B, revision 4
  release.resolve({
    intent: 'diary-write', diary: { body: 'SYNTHETIC_LATE_REBIND', perspective: 'feeling' },
    suggestedDueAtUtcMs: T0 + 61000 + 240 * 60000, usage: { tokens: 7, costMicros: 2 },
  });
  const result = await pending;
  assert.equal(result.outcome, 'late-result-discarded');
  assert.equal(result.reason, 'owner-changed');
  assert.equal(result.executed, false);
  assert.equal(h.writes.length, 0, 'no diary write after the owner changed');
  const state = h.service.viewState(SCOPE_A);
  assert.equal(state.wishes.length, 0, 'no wish or reminder was created');
  assert.equal(state.lastDecision.outcome, 'late-result-discarded');
  assert.equal(state.budget.calls, 1, 'the consumed model call stays accounted');
  assert.equal(state.phase, 'needs-attention');
  assert.equal(state.reason, 'owner-changed');
  assert.equal(state.timerArmed, false);
  assert.equal(state.nextDueAtUtcMs, null);
  assert.equal(h.activeTimers().length, 0);

  const next = await h.service.triggerDue({ nowUtcMs: T0 + 120000, cycleId: 'after-rebind' });
  assert.equal(next.outcome, 'owner-changed');
  assert.equal(h.calls.length, 1, 'no further model call for the rebound channel');
  assert.equal(h.writes.length, 0);
});

test('R1-02: an unbound or revoked channel during the model call discards the result and clears the timer', async (t) => {
  const entered = deferred(); const release = deferred();
  const h = await makeHarness(t, {
    owner: FISH_A,
    invokeModel: async () => { entered.resolve(); return await release.promise; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'inflight-unbind' });
  await entered.promise;
  h.resolver.error = { ok: false, code: 'channel-not-bound' };
  release.resolve({
    intent: 'idea', text: 'SYNTHETIC_LATE_UNBIND', suggestedDueAtUtcMs: T0 + 61000 + 240 * 60000,
    usage: { tokens: 7, costMicros: 2 },
  });
  const result = await pending;
  assert.equal(result.outcome, 'late-result-discarded');
  assert.equal(result.reason, 'channel-not-bound');
  assert.equal(result.executed, false);
  assert.equal(h.writes.length, 0);
  const state = h.service.viewState(SCOPE_A);
  assert.equal(state.wishes.length, 0);
  assert.equal(state.phase, 'needs-attention');
  assert.equal(state.reason, 'channel-not-bound');
  assert.equal(state.timerArmed, false);
  assert.equal(h.activeTimers().length, 0);
  const next = await h.service.triggerDue({ nowUtcMs: T0 + 120000, cycleId: 'after-unbind' });
  assert.equal(next.outcome, 'owner-unverified');
  assert.equal(next.reason, 'channel-not-bound');
  assert.equal(h.calls.length, 1);
});

test('R1-02: an in-flight cancellation while the model returns an idea/diary response leaves no side effects', async (t) => {
  const entered = deferred(); const release = deferred();
  const h = await makeHarness(t, {
    owner: FISH_A,
    invokeModel: async () => { entered.resolve(); return await release.promise; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'inflight-cancel' });
  await entered.promise;
  const cancelled = h.service.cancel({ confirm: true });
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  release.resolve({
    intent: 'idea', text: 'SYNTHETIC_LATE_CANCEL', suggestedDueAtUtcMs: T0 + 61000 + 240 * 60000,
    usage: { tokens: 7, costMicros: 2 },
  });
  const result = await pending;
  assert.equal(result.outcome, 'late-result-discarded');
  assert.equal(result.reason, 'authorization-changed-during-call');
  assert.equal(result.executed, false);
  assert.equal(h.writes.length, 0);
  const state = h.service.viewState(SCOPE_A);
  assert.equal(state.wishes.length, 0);
  assert.equal(state.authorization.status, 'revoked');
  assert.equal(h.activeTimers().length, 0);
});

test('R1-02: the pre-model gate re-verifies the owner after context building', async (t) => {
  const h = await makeHarness(t, {
    owner: FISH_A,
    buildContext: async (ctx, harness) => {
      harness.setOwner(FISH_B, 4);
      return { candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] };
    },
  });
  await enable(h);
  const result = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'gate-owner-change' });
  assert.equal(result.outcome, 'owner-changed');
  assert.equal(result.modelCalls, 0);
  assert.equal(h.calls.length, 0, 'the model is never invoked after an owner change');
  assert.equal(h.writes.length, 0);
  const state = h.service.viewState();
  assert.equal(state.phase, 'needs-attention');
  assert.equal(state.reason, 'owner-changed');
  assert.equal(state.timerArmed, false);
  assert.equal(state.pending, null);
  assert.equal(h.activeTimers().length, 0);
});

test('R1-02: duplicate start calls keep a single F timer', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  await enable(h);
  assert.equal(h.activeTimers().length, 1);
  await enable(h);
  assert.equal(h.activeTimers().length, 1, 're-authorizing the same fish still leaves one timer');
  await h.service.start();
  await h.service.start();
  await Promise.all([h.service.start(), h.service.start()]);
  const active = h.activeTimers();
  assert.equal(active.length, 1, 'only one timer may remain armed');
  assert.equal(h.timers.filter((entry) => entry.disposed).length, h.timers.length - 1);
  assert.equal(h.service.viewState().timerArmed, true);
  assert.ok(Number.isFinite(h.service.viewState().timerDueAtMs));
});

test('R1-02: restart re-arms the owner-bound policy timer and fires exactly one cycle', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  await enable(h);
  const before = h.service.viewState();
  const restarted = await makeHarness(t, {
    dir: h.dir, owner: FISH_A,
    invokeModel: async () => ({ intent: 'idea', text: 'SYNTHETIC_RESTART_WISH', usage: { tokens: 5, costMicros: 1 } }),
  });
  const view = restarted.service.viewState();
  assert.equal(view.phase, 'active');
  assert.equal(view.policy.owner.ownerId, FISH_A);
  assert.equal(view.nextDueAtUtcMs, before.nextDueAtUtcMs);
  await restarted.service.start();
  assert.equal(restarted.activeTimers().length, 1);
  const timer = restarted.activeTimers()[0];
  restarted.clock.value = T0 + timer.ms + 1;
  timer.cb();
  const settled = await waitFor(() => restarted.service.viewState().lastDecision?.outcome === 'idea');
  assert.equal(settled, true, JSON.stringify(restarted.service.viewState()));
  assert.equal(restarted.calls.length, 1);
  const state = restarted.service.viewState(SCOPE_A);
  assert.equal(state.wishes.length, 1);
  assert.equal(state.wishes[0].ownerId, FISH_A);
  assert.equal(state.wishes[0].text, 'SYNTHETIC_RESTART_WISH');
  assert.equal(h.calls.length, 0, 'the old service instance never fires after restart');
});

test('R1-02: a policy for another fish is rejected while an active policy exists', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  await enable(h);
  const before = h.service.viewState();
  h.setOwner(FISH_B, 4);
  const previewB = await h.service.previewPolicy(basePolicy({ sessionId: SESSION_A }));
  assert.equal(previewB.ok, true, JSON.stringify(previewB));
  const conflict = await h.service.applyPolicyPreview({
    previewId: previewB.previewId, confirmationToken: previewB.confirmationToken, confirm: true,
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'policy-owner-conflict');
  const after = h.service.viewState();
  assert.equal(after.policy.ownerId, FISH_A);
  assert.equal(after.policy.owner.ownerId, FISH_A);
  assert.equal(after.authorization.version, before.authorization.version);
  assert.equal(after.phase, 'active');
  assert.equal(h.activeTimers().length, 1);
  assert.equal(h.calls.length, 0);
  const stored = JSON.parse(await fs.readFile(h.statePath, 'utf8'));
  assert.equal(stored.policy.owner.ownerId, FISH_A, 'the active fish A policy was not overwritten');

  // After an explicit revoke, a new fish may be authorized with a fresh preview.
  assert.equal(h.service.cancel({ confirm: true }).ok, true);
  const previewAgain = await h.service.previewPolicy(basePolicy());
  assert.equal(previewAgain.ok, true, JSON.stringify(previewAgain));
  const applied = await h.service.applyPolicyPreview({
    previewId: previewAgain.previewId, confirmationToken: previewAgain.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.policy.owner.ownerId, FISH_B);
  assert.equal(h.service.viewState().policy.owner.channelRevision, 4);
});

test('R1-02: owner change between preview and apply fails closed without activating', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  const preview = await h.service.previewPolicy(basePolicy());
  assert.equal(preview.ok, true, JSON.stringify(preview));
  h.setOwner(FISH_B, 4);
  const applied = await h.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.code, 'owner-changed');
  const view = h.service.viewState();
  assert.equal(view.phase, 'off');
  assert.equal(view.policy, null);
  assert.equal(view.authorization.status, 'off');
  assert.equal(h.timers.length, 0);
  assert.equal(h.calls.length, 0);
});

test('R1-02: a timer that becomes due after an owner change does not call the model', async (t) => {
  const h = await makeHarness(t, { owner: FISH_A });
  await enable(h);
  const timer = h.activeTimers()[0];
  assert.ok(timer);
  h.setOwner(FISH_B, 4);
  h.clock.value = T0 + timer.ms + 1;
  timer.cb();
  const settled = await waitFor(() => h.service.viewState().lastDecision?.outcome === 'owner-changed');
  assert.equal(settled, true, JSON.stringify(h.service.viewState()));
  assert.equal(h.calls.length, 0);
  assert.equal(h.writes.length, 0);
  const state = h.service.viewState();
  assert.equal(state.lastDecision.outcome, 'owner-changed');
  assert.equal(state.phase, 'needs-attention');
  assert.equal(state.timerArmed, false);
  assert.equal(h.activeTimers().length, 0);
});

test('R1-02: a hanging A heartbeat start cannot block the independent F autonomy start', async (t) => {
  const heartbeatEntered = deferred(); const releaseHeartbeat = deferred();
  const calls = { heartbeat: 0, autonomy: 0 };
  const runtime = createBackgroundStartup({
    firstStartup: { ok: true, phase: 'unchanged' },
    upgradeService: { async runStartup() { return { ok: true }; }, status() { return { ok: true }; } },
    heartbeat: {
      async start() { calls.heartbeat += 1; heartbeatEntered.resolve(); return await releaseHeartbeat.promise; },
      async viewState() { return { phase: 'off' }; },
    },
    autonomy: {
      async start() { calls.autonomy += 1; return { ok: true, phase: 'active' }; },
      viewState() { return { ok: true, phase: 'active' }; },
    },
  });
  const started = runtime.start();
  await heartbeatEntered.promise;
  assert.equal(calls.heartbeat, 1);
  assert.equal(calls.autonomy, 1, 'autonomy start begins even while heartbeat start has not resolved');
  releaseHeartbeat.resolve({ phase: 'off' });
  const result = await started;
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.started, true);
  assert.equal(result.autonomyStart, 'ok');
});
