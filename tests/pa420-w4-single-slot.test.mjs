import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';
import { createAutonomyService } from '../src/host/autonomy-service.js';
import { createGProactiveService } from '../src/host/g-proactive-service.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';
import { LIFE_DEFAULT_SLEEP_INTERVAL_MS } from '../src/core/autonomous-life.js';

const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const DASH = { kind: 'dashboard', confirm: true };
const START = Date.parse('2026-12-31T01:00:00.000Z');
const T0 = Date.parse('2026-12-31T08:00:00.000Z');
const WORKSPACE_ID = 'ws-1';
const SESSION_ID = 'sess-1';
const SCOPE = { workspaceId: WORKSPACE_ID, sessionId: SESSION_ID, contextAudience: 'owner' };

async function currentActivationOf(ledgerPath) {
  const stored = JSON.parse(await fsp.readFile(ledgerPath, 'utf8'));
  return stored.activations[stored.currentActivationId];
}

async function withDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa420-w4-slot-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

function owner(ownerId, channelRevision = 1, workspaceId = WORKSPACE_ID, sessionId = SESSION_ID) {
  return {
    ok: true, individualId: ownerId, workspaceId, sessionId, channelRevision,
    channelKey: `${workspaceId}|${sessionId}`,
  };
}

// ---------------------------------------------------------------------------
// A heartbeat
// ---------------------------------------------------------------------------

function heartbeatConfig(updatedAt = '2026-12-31T00:00:00.000Z') {
  return {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt,
  };
}

function makeClock(start = START) {
  let current = start;
  let sequence = 0;
  const timers = new Set();
  async function settle() {
    for (let index = 0; index < 8; index += 1) await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return {
    now: () => current,
    timeout(callback, delay) {
      const item = { id: ++sequence, at: current + delay, callback, active: true };
      timers.add(item);
      return () => { item.active = false; timers.delete(item); };
    },
    async advance(ms) {
      current += ms;
      for (let guard = 0; guard < 30; guard += 1) {
        const due = [...timers].filter((item) => item.active && item.at <= current).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.active = false; timers.delete(due);
        due.callback();
        await settle();
      }
      await settle();
    },
    pending: () => [...timers].filter((item) => item.active).sort((a, b) => a.at - b.at).map((item) => item.at),
  };
}

async function setupHeartbeat(dir, { resolveOwner, clock = makeClock(), files = false } = {}) {
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a-heartbeat-ledger.json');
  const hostContextPath = path.join(dir, 'a-heartbeat-host-context.json');
  if (!files) await fsp.writeFile(configPath, `${JSON.stringify(heartbeatConfig(), null, 2)}\n`, 'utf8');
  const options = {
    configPath, ledgerPath, hostContextPath, now: clock.now, timerTimeout: clock.timeout,
    isSessionValid: async (id) => ['sess-a', 'sess-b'].includes(id) ? { valid: true, via: 'live' } : { valid: false, code: 'session-missing' },
    listSessions: async () => [{ id: 'sess-a', live: true, persisted: false }, { id: 'sess-b', live: true, persisted: false }],
    ...(resolveOwner ? { resolveOwner } : {}),
  };
  const service = createAHeartbeatService(options);
  await service.start();
  return { configPath, ledgerPath, hostContextPath, clock, service };
}

test('W4 A: a second fish cannot revoke or overwrite a live heartbeat activation and only sees the conflict projection', async () => {
  await withDir(async (dir) => {
    const clock = makeClock();
    const bindings = {
      'sess-a': owner(FISH_A, 1, WORKSPACE_ID, 'sess-a'),
      'sess-b': owner(FISH_B, 1, WORKSPACE_ID, 'sess-b'),
    };
    const resolveOwner = async (sessionId) => bindings[sessionId] ?? { ok: false, code: 'channel-not-bound' };
    const h = await setupHeartbeat(dir, { resolveOwner, clock });
    try {
      const granted = await h.service.authorize({ sessionId: 'sess-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(granted.ok, true, JSON.stringify(granted));
      const activationId = granted.activation.activationId;
      const version = granted.activation.authorizationVersion;
      assert.equal(clock.pending().length, 1, 'one timer for the live activation');

      // Rebind the same session to B: B may not overwrite A's live activation.
      bindings['sess-a'] = owner(FISH_B, 2, WORKSPACE_ID, 'sess-a');
      const reboundConflict = await h.service.authorize({ sessionId: 'sess-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(reboundConflict.ok, false);
      assert.equal(reboundConflict.code, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(reboundConflict.occupiedBy, { ownerId: FISH_A });
      assert.equal(reboundConflict.sessionId, undefined, 'occupant session id is not disclosed');
      assert.equal(reboundConflict.policy, undefined, 'occupant policy is not disclosed');
      assert.equal(reboundConflict.activation, undefined, 'occupant activation is not disclosed');

      // B in its own conversation is equally blocked.
      const otherSessionConflict = await h.service.authorize({ sessionId: 'sess-b', intervalMinutes: 60, confirmation: DASH });
      assert.equal(otherSessionConflict.code, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(otherSessionConflict.occupiedBy, { ownerId: FISH_A });
      assert.equal(clock.pending().length, 1, 'conflicts never clear or duplicate the timer');

      // The live activation is untouched.
      const management = await h.service.viewState({ ownerId: FISH_A });
      assert.equal(management.phase, 'active');
      assert.equal(management.authorization.activationId, activationId);
      assert.equal(management.authorization.authorizationVersion, version);
      assert.equal(management.authorization.sessionId, 'sess-a');
      const storedActivation = await currentActivationOf(h.ledgerPath);
      assert.equal(storedActivation.activationId, activationId);
      assert.equal(storedActivation.owner.ownerId, FISH_A);
      assert.equal(storedActivation.status, 'active');

      // Dynamic authorization also conflicts before revoking anything.
      const plan = {
        baseMinutes: 60, minMinutes: 60, maxMinutes: 60, randomMaxMinutes: 0,
        routineOffsetMinutes: 0, personaOffsetMinutes: 0,
        stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' },
        pauseDuringSleep: false,
      };
      const preview = await h.service.previewDynamic(plan);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const saved = await h.service.saveDynamicPlan({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH,
      });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      const dynamicConflict = await h.service.authorizeDynamic({
        sessionId: 'sess-b', planRevision: saved.revision, confirmation: DASH,
      });
      assert.equal(dynamicConflict.ok, false);
      assert.equal(dynamicConflict.code, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(dynamicConflict.occupiedBy, { ownerId: FISH_A });
      assert.equal((await currentActivationOf(h.ledgerPath)).activationId, activationId);

      // Scoped status: B sees only needs-attention + occupiedBy + user-level routine config.
      for (const scope of [{ sessionId: 'sess-b' }, { ownerId: FISH_B }]) {
        const projected = await h.service.viewState(scope);
        assert.equal(projected.phase, 'needs-attention', JSON.stringify(projected));
        assert.equal(projected.reason, 'heartbeat-owner-policy-conflict');
        assert.deepEqual(projected.occupiedBy, { ownerId: FISH_A });
        assert.equal(projected.authorization, null);
        assert.equal(projected.policy, null);
        assert.equal(projected.sessionId, null);
        assert.equal(projected.nextDueAtUtcMs, null);
        assert.deepEqual(projected.recentResults, []);
        assert.equal(projected.dynamic, null);
        assert.equal(projected.config.status, 'valid');
        assert.equal(projected.config.sleepAt, '23:00');
        assert.equal(projected.capabilities.canPause, false);
        assert.equal(JSON.stringify(projected).includes('sess-a'), false, 'no occupant session id in the projection');
      }
      // The rebinding also means the channel's scoped read resolves to B.
      assert.equal((await h.service.viewState({ sessionId: 'sess-a' })).reason, 'heartbeat-owner-policy-conflict');
      // A's own explicit owner scope still reads its activation (management/owner review).
      const own = await h.service.viewState({ ownerId: FISH_A });
      assert.equal(own.phase, 'active');
      assert.equal(own.sessionId, 'sess-a');

      // Unbound scope is rejected.
      bindings['sess-b'] = { ok: false, code: 'channel-not-bound' };
      assert.equal((await h.service.viewState({ sessionId: 'sess-b' })).code, 'channel-not-bound');
      // Scoped controls: B/unbound cannot pause/resume/cancel A's activation.
      for (const action of ['pause', 'resume', 'cancel']) {
        const blocked = await h.service[action]({ confirmation: DASH, scope: { sessionId: 'sess-b' } });
        assert.equal(blocked.ok, false, `${action} unbound must fail`);
        assert.equal(blocked.code, 'channel-not-bound');
      }
      bindings['sess-b'] = owner(FISH_B, 1, WORKSPACE_ID, 'sess-b');
      for (const action of ['pause', 'resume', 'cancel']) {
        const blocked = await h.service[action]({ confirmation: DASH, scope: { ownerId: FISH_B } });
        assert.equal(blocked.code, 'heartbeat-owner-policy-conflict', `${action} by B conflicts`);
        assert.deepEqual(blocked.occupiedBy, { ownerId: FISH_A });
      }
      assert.equal((await h.service.viewState({ ownerId: FISH_A })).phase, 'active', 'B control attempts changed nothing');

      // Same owner (A) keeps pause/resume/cancel semantics through its explicit scope.
      const paused = await h.service.pause({ confirmation: DASH, scope: { ownerId: FISH_A } });
      assert.equal(paused.ok, true, JSON.stringify(paused));
      assert.equal(paused.status, 'paused');
      assert.equal(clock.pending().length, 0);
      assert.equal((await h.service.pause({ confirmation: DASH, scope: { ownerId: FISH_B } })).code,
        'heartbeat-owner-policy-conflict');
      const resumed = await h.service.resume({ confirmation: DASH, scope: { ownerId: FISH_A } });
      assert.equal(resumed.ok, true, JSON.stringify(resumed));
      assert.equal(clock.pending().length, 1);
      const cancelBlocked = await h.service.cancel({ confirmation: DASH, scope: { ownerId: FISH_B } });
      assert.equal(cancelBlocked.code, 'heartbeat-owner-policy-conflict');
      assert.equal((await h.service.viewState({ ownerId: FISH_A })).phase, 'active');

      // Management unscoped cancel is still allowed; afterwards B can authorize its own activation.
      const cancelled = await h.service.cancel({ confirmation: DASH });
      assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
      assert.equal(clock.pending().length, 0);
      const bGranted = await h.service.authorize({ sessionId: 'sess-b', intervalMinutes: 60, confirmation: DASH });
      assert.equal(bGranted.ok, true, JSON.stringify(bGranted));
      assert.equal(bGranted.activation.owner.ownerId, FISH_B);
      assert.equal((await h.service.viewState({ ownerId: FISH_B })).phase, 'active');
      assert.equal(clock.pending().length, 1);
    } finally {
      await h.service.dispose?.();
    }
  });
});

test('W4 A: a legacy ownerless activation is also protected once a fish resolves; management cancel recovers it', async () => {
  await withDir(async (dir) => {
    const clock = makeClock();
    const legacy = await setupHeartbeat(dir, { clock });
    let activationId;
    try {
      const granted = await legacy.service.authorize({ sessionId: 'sess-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(granted.ok, true, JSON.stringify(granted));
      activationId = granted.activation.activationId;
      assert.equal(granted.activation.owner, undefined);
    } finally { await legacy.service.dispose?.(); }

    const upgraded = await setupHeartbeat(dir, {
      clock, files: true,
      resolveOwner: async (sessionId) => sessionId === 'sess-a'
        ? owner(FISH_A, 1, WORKSPACE_ID, 'sess-a') : { ok: false, code: 'channel-not-bound' },
    });
    try {
      const conflict = await upgraded.service.authorize({ sessionId: 'sess-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: null });
      assert.equal((await currentActivationOf(upgraded.ledgerPath)).activationId, activationId);
      const projected = await upgraded.service.viewState({ ownerId: FISH_A });
      assert.equal(projected.phase, 'needs-attention');
      assert.equal(projected.reason, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(projected.occupiedBy, { ownerId: null });
      assert.equal(projected.authorization, null);
      assert.equal(projected.config.status, 'valid');

      const cancelled = await upgraded.service.cancel({ confirmation: DASH });
      assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
      const granted = await upgraded.service.authorize({ sessionId: 'sess-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(granted.ok, true, JSON.stringify(granted));
      assert.equal(granted.activation.owner.ownerId, FISH_A);
      assert.equal((await upgraded.service.viewState({ ownerId: FISH_A })).phase, 'active');
    } finally { await upgraded.service.dispose?.(); }
  });
});

// ---------------------------------------------------------------------------
// F autonomy
// ---------------------------------------------------------------------------

function autonomyPolicy(overrides = {}) {
  return {
    workspaceId: WORKSPACE_ID, sessionId: SESSION_ID, audience: 'owner',
    sources: { diaryReview: true, planCheck: true },
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    allowedActions: ['quiet', 'rest', 'review', 'idea', 'defer', 'diary-write'],
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: {
      baseMinutes: 60, minMinutes: 20, maxMinutes: 120, randomMaxMinutes: 0,
      routineOffsetMinutes: 0, personaOffsetMinutes: 0,
      stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false,
    },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...overrides,
  };
}

async function enableAutonomy(service, policy) {
  const preview = await service.previewPolicy(policy);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied };
}

test('W4 F: owner-scoped view projects a policy-owner conflict without policy/budget/decisions while keeping the internal budget', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'f-autonomy.json');
    let binding = owner(FISH_A, 3);
    const calls = [];
    const service = createAutonomyService({
      statePath, now: () => T0, random: () => 0.5,
      resolveOwner: async (scope) => ({ ...binding, workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
      invokeModel: async () => { calls.push(1); return { intent: 'quiet', usage: { tokens: 5, costMicros: 1 } }; },
      buildContext: async (scope) => ({ candidates: [], audience: scope.audience, diary: [] }),
    });
    try {
      await enableAutonomy(service, autonomyPolicy());
      const due = await service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'w4-cycle' });
      assert.equal(due.ok, true, JSON.stringify(due));
      assert.equal(calls.length, 1);
      assert.equal(due.outcome, 'quiet');

      const own = service.viewState({ ...SCOPE, ownerId: FISH_A });
      assert.equal(own.ok, true, JSON.stringify(own));
      assert.equal(own.phase, 'active');
      assert.equal(own.policy.ownerId, FISH_A);
      assert.equal(own.budget.calls, 1);
      assert.ok(own.recentDecisions.length >= 1);
      assert.equal(own.lastDecision.outcome, 'quiet');

      const projected = service.viewState({ ...SCOPE, ownerId: FISH_B });
      assert.equal(projected.ok, true, JSON.stringify(projected));
      assert.equal(projected.phase, 'needs-attention');
      assert.equal(projected.reason, 'policy-owner-conflict');
      assert.deepEqual(projected.occupiedBy, { ownerId: FISH_A });
      assert.equal(projected.policy, null);
      assert.equal(projected.budget, null);
      assert.equal(projected.authorization, null);
      assert.equal(projected.lastDecision, null);
      assert.deepEqual(projected.recentDecisions, []);
      assert.deepEqual(projected.decisions, []);
      assert.deepEqual(projected.wishes, []);
      assert.equal(projected.defaultModelCalls, 0);
      assert.equal(projected.nextDueAtUtcMs, null);
      assert.equal(projected.timerArmed, false);

      // The internal budget survived the projection and is still the same installation-level accounting.
      const unscoped = service.viewState();
      assert.equal(unscoped.policy.ownerId, FISH_A);
      assert.equal(unscoped.budget.calls, 1);
      assert.equal(unscoped.defaultModelCalls, 1);
      assert.ok(unscoped.recentDecisions.length >= 1);

      // A preview bound to A cannot be applied by B; the conflict reports the occupant and keeps the policy.
      const previewA = await service.previewPolicy(autonomyPolicy());
      assert.equal(previewA.ok, true, JSON.stringify(previewA));
      binding = owner(FISH_B, 4);
      const conflictPreview = await service.previewPolicy(autonomyPolicy());
      assert.equal(conflictPreview.ok, true, JSON.stringify(conflictPreview));
      const conflict = await service.applyPolicyPreview({
        previewId: conflictPreview.previewId, confirmationToken: conflictPreview.confirmationToken, confirm: true,
      });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'policy-owner-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: FISH_A });
      const afterConflict = JSON.parse(await fsp.readFile(statePath, 'utf8'));
      assert.equal(afterConflict.policy.ownerId, FISH_A);
      assert.equal(afterConflict.budget.calls, 1, 'the user-level budget is not reset by another fish');

      // After the owner cancels, the same user-level budget carries over to B (no per-fish budget).
      assert.equal(service.cancel({ confirm: true }).ok, true);
      const previewB = await service.previewPolicy(autonomyPolicy());
      assert.equal(previewB.ok, true, JSON.stringify(previewB));
      const appliedB = await service.applyPolicyPreview({
        previewId: previewB.previewId, confirmationToken: previewB.confirmationToken, confirm: true,
      });
      assert.equal(appliedB.ok, true, JSON.stringify(appliedB));
      const ownB = service.viewState({ ...SCOPE, ownerId: FISH_B });
      assert.equal(ownB.phase, 'active');
      assert.equal(ownB.policy.ownerId, FISH_B);
      assert.equal(ownB.budget.calls, 1);
      assert.equal(service.viewState({ ...SCOPE, ownerId: FISH_A }).reason, 'policy-owner-conflict');
      assert.deepEqual(service.viewState({ ...SCOPE, ownerId: FISH_A }).occupiedBy, { ownerId: FISH_B });
    } finally { service.dispose?.(); }
  });
});

test('W4 F: a legacy ownerless policy is projected as a conflict with no occupant id and cannot be overwritten while active', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'f-autonomy.json');
    const legacy = createAutonomyService({
      statePath, now: () => T0, random: () => 0.5,
      invokeModel: async () => ({ intent: 'quiet', usage: { tokens: 1, costMicros: 1 } }),
      buildContext: async (scope) => ({ candidates: [], audience: scope.audience, diary: [] }),
    });
    await enableAutonomy(legacy, autonomyPolicy());
    legacy.dispose?.();

    const upgraded = createAutonomyService({
      statePath, now: () => T0, random: () => 0.5,
      resolveOwner: async (scope) => ({ ...owner(FISH_A, 3), workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
      invokeModel: async () => ({ intent: 'quiet', usage: { tokens: 1, costMicros: 1 } }),
      buildContext: async (scope) => ({ candidates: [], audience: scope.audience, diary: [] }),
    });
    try {
      const projected = upgraded.viewState({ ...SCOPE, ownerId: FISH_A });
      assert.equal(projected.phase, 'needs-attention');
      assert.equal(projected.reason, 'policy-owner-conflict');
      assert.deepEqual(projected.occupiedBy, { ownerId: null });
      assert.equal(projected.policy, null);
      assert.equal(projected.budget, null);
      const preview = await upgraded.previewPolicy(autonomyPolicy());
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const conflict = await upgraded.applyPolicyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      assert.equal(conflict.code, 'policy-owner-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: null });
      assert.equal(JSON.parse(await fsp.readFile(statePath, 'utf8')).policy.owner, undefined);
    } finally { upgraded.dispose?.(); }
  });
});

// ---------------------------------------------------------------------------
// G / G-contact / autonomous life
// ---------------------------------------------------------------------------

function gDraft(scope, overrides = {}) {
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 1, weekly: null, minIntervalMs: 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: false, mergeSameBatch: false,
    ...overrides,
  };
}

async function enableG(service, scope, draft) {
  const preview = await service.previewPolicy(scope, { policy: draft });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

function fakeContactRegistry(counter) {
  return {
    async describe(name) {
      return { ok: true, available: true, name, semantics: ['local', 'stored-local'], cost: null, limitations: [] };
    },
    async describeAll() { return [{ name: 'local-reminder-center', available: true }]; },
    async send(name, request) {
      counter.sends += 1;
      return { status: 'stored-local', channel: name, messageId: `m-${counter.sends}` };
    },
    async readback() { return { ok: false, code: 'readback-unavailable' }; },
    async cancel() { return { ok: false, code: 'cancel-unavailable' }; },
  };
}

function contactPolicy(scope, overrides = {}) {
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    sources: { greeting: true },
    templates: [{ id: 't1', text: '早安。' }],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 5, weekly: 10, minIntervalMs: 300000 },
    model: { enabled: false },
    ...overrides,
  };
}

function lifeDraft(scope, changes = {}) {
  return {
    mode: 'custom',
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    activities: { learning: false, review: false, diaryDraft: false, share: false, dream: false },
    context: { agentMood: false, memorySummary: false, personaSummary: false },
    dailyActivityLimit: 2, minIntervalMs: 0, timeZone: 'Asia/Shanghai',
    schedule: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' },
    sleep: { during: 'stop', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
    ...changes,
  };
}

test('W4 G: owner-blocked view/status hide another fish policy, usage and summary but report the occupant; conflicts keep their code', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'g.json');
    let binding = owner(FISH_A, 1);
    const service = createGProactiveService({
      statePath, now: () => T0,
      listTimedReviewEvents: async () => ({ ok: true, blocked: false, reviews: [] }),
      deliverLocal: async () => ({ status: 'stored-local' }),
      resolveOwner: async (scope) => ({ ...binding, workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    try {
      await enableG(service, SCOPE, gDraft(SCOPE));
      const viewA = await service.view(SCOPE);
      assert.equal(viewA.ok, true, JSON.stringify(viewA));
      assert.equal(viewA.phase, 'active');
      assert.equal(viewA.policy.owner.ownerId, FISH_A);
      assert.ok(viewA.summary);
      assert.ok(viewA.usage.limits);

      binding = owner(FISH_B, 2);
      const viewB = await service.view(SCOPE);
      assert.equal(viewB.ok, true, JSON.stringify(viewB));
      assert.equal(viewB.phase, 'g-owner-changed');
      assert.equal(viewB.ownerRequired, true);
      assert.equal(viewB.ownerBlockReason, 'g-owner-changed');
      assert.deepEqual(viewB.occupiedBy, { ownerId: FISH_A });
      assert.equal(viewB.policy, null);
      assert.equal(viewB.authorization, null);
      assert.equal(viewB.summary, null);
      assert.equal(viewB.usage.dailyCount, 0);
      assert.equal(viewB.usage.weeklyCount, 0);
      assert.equal(viewB.usage.lastDeliveredAtUtcMs, null);
      assert.equal(viewB.usage.limits, null);
      assert.equal(viewB.usage.dayKey, null);
      assert.equal(viewB.usage.weekKey, null);
      assert.equal(viewB.source.timedReviewCount, 0);
      assert.equal(viewB.source.eligibleCount, 0);
      assert.equal(viewB.source.blocked, true);
      assert.equal(viewB.dateSource.enabled, false);
      assert.equal(viewB.dateSource.eventCount, 0);
      assert.equal(viewB.deliveryError, null);
      assert.deepEqual(viewB.reminders, []);
      assert.deepEqual(viewB.events, []);
      assert.deepEqual(viewB.pendingDelivery, []);

      const conflict = await service.previewPolicy(SCOPE, { policy: gDraft(SCOPE) });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'g-owner-policy-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: FISH_A });
      assert.equal(JSON.parse(await fsp.readFile(statePath, 'utf8')).policies[service.scopeKeyFor(SCOPE)].owner.ownerId, FISH_A);

      // A's own view still sees the policy and is unchanged.
      binding = owner(FISH_A, 1);
      const viewAOwn = await service.view(SCOPE);
      assert.equal(viewAOwn.phase, 'active');
      assert.equal(viewAOwn.policy.owner.ownerId, FISH_A);
      assert.ok(viewAOwn.summary);
    } finally { service.dispose?.(); }

    // Legacy ownerless policy: blocked view has no policy and occupiedBy without an owner id.
    const legacyPath = path.join(dir, 'g-legacy.json');
    const legacy = createGProactiveService({
      statePath: legacyPath, now: () => T0,
      listTimedReviewEvents: async () => ({ ok: true, blocked: false, reviews: [] }),
    });
    await enableG(legacy, SCOPE, gDraft(SCOPE));
    legacy.dispose?.();
    const upgraded = createGProactiveService({
      statePath: legacyPath, now: () => T0,
      listTimedReviewEvents: async () => ({ ok: true, blocked: false, reviews: [] }),
      resolveOwner: async (scope) => ({ ...owner(FISH_A, 1), workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    try {
      const blocked = await upgraded.view(SCOPE);
      assert.equal(blocked.phase, 'g-owner-authorization-required');
      assert.equal(blocked.policy, null);
      assert.equal(blocked.summary, null);
      assert.equal(blocked.ownerRequired, true);
      assert.deepEqual(blocked.occupiedBy, { ownerId: null });
    } finally { upgraded.dispose?.(); }
  });
});

test('W4 G-contact: owner-blocked view/status hide policy, authorization, quiet and counts but report the occupant; conflict keeps its code', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'gc.json');
    let binding = owner(FISH_A, 1);
    const counter = { sends: 0 };
    const service = createGContactService({
      statePath, now: () => T0, channelRegistry: fakeContactRegistry(counter),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
      resolveOwner: async (scope) => ({ ...binding, workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    try {
      const preview = await service.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const applied = await service.applyPolicyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      const viewA = await service.view(SCOPE);
      assert.equal(viewA.ok, true, JSON.stringify(viewA));
      assert.equal(viewA.policy.configured, true);
      assert.equal(viewA.policy.owner.ownerId, FISH_A);
      const statusA = await service.status(SCOPE);
      assert.equal(statusA.ok, true, JSON.stringify(statusA));
      assert.equal(statusA.phase, 'active');
      assert.equal(statusA.authorization.status, 'active');

      binding = owner(FISH_B, 2);
      const viewB = await service.view(SCOPE);
      assert.equal(viewB.ok, true, JSON.stringify(viewB));
      assert.equal(viewB.ownerRequired, true);
      assert.equal(viewB.ownerBlockReason, 'g-contact-owner-changed');
      assert.deepEqual(viewB.occupiedBy, { ownerId: FISH_A });
      assert.equal(viewB.policy, null);
      assert.deepEqual(viewB.candidates, []);
      assert.deepEqual(viewB.localReminders, []);
      assert.deepEqual(viewB.decisions, []);
      assert.equal(viewB.scope.hostWorkspaceId, null);

      const statusB = await service.status(SCOPE);
      assert.equal(statusB.ok, true, JSON.stringify(statusB));
      assert.equal(statusB.phase, 'g-contact-owner-changed');
      assert.equal(statusB.ownerRequired, true);
      assert.equal(statusB.ownerBlockReason, 'g-contact-owner-changed');
      assert.deepEqual(statusB.occupiedBy, { ownerId: FISH_A });
      assert.equal(statusB.configured, true);
      assert.equal(statusB.authorization, null);
      assert.equal(statusB.temporaryPause, null);
      assert.deepEqual(statusB.quietNow, { active: false, nextEndAtUtcMs: null });
      assert.equal(statusB.counts.total, 0);
      assert.equal(statusB.lastDecision, null);
      assert.equal(statusB.lastDelivery, null);
      assert.equal(statusB.scope.hostWorkspaceId, null);

      const conflict = await service.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'g-contact-owner-policy-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: FISH_A });
      assert.equal(JSON.parse(await fsp.readFile(statePath, 'utf8')).policies[service.scopeKeyFor(SCOPE)].owner.ownerId, FISH_A);
    } finally { service.dispose(); }

    const legacyPath = path.join(dir, 'gc-legacy.json');
    const legacy = createGContactService({
      statePath: legacyPath, now: () => T0, channelRegistry: fakeContactRegistry({ sends: 0 }),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
    });
    const legacyPreview = await legacy.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.equal((await legacy.applyPolicyPreview({
      previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true,
    })).ok, true);
    legacy.dispose();
    const upgraded = createGContactService({
      statePath: legacyPath, now: () => T0, channelRegistry: fakeContactRegistry({ sends: 0 }),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
      resolveOwner: async (scope) => ({ ...owner(FISH_A, 1), workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    try {
      const blockedStatus = await upgraded.status(SCOPE);
      assert.equal(blockedStatus.phase, 'g-contact-owner-authorization-required');
      assert.equal(blockedStatus.ownerRequired, true);
      assert.equal(blockedStatus.authorization, null);
      assert.deepEqual(blockedStatus.occupiedBy, { ownerId: null });
      const blockedView = await upgraded.view(SCOPE);
      assert.equal(blockedView.ownerBlockReason, 'g-contact-owner-authorization-required');
      assert.equal(blockedView.policy, null);
      assert.deepEqual(blockedView.occupiedBy, { ownerId: null });
    } finally { upgraded.dispose(); }
  });
});

test('W4 life: owner-blocked view hides policy, budget and history but keeps conflict info; conflicts report the occupant', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'life.json');
    let binding = owner(FISH_A, 1);
    const service = createAutonomousLifeService({
      statePath, now: () => T0,
      resolveOwner: async (scope) => ({ ...binding, workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    const scopeA = { ...SCOPE, ownerId: FISH_A };
    try {
      const preview = await service.previewPolicy(scopeA, { policy: lifeDraft(scopeA) });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const applied = await service.applyPolicyPreview(scopeA, {
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      const viewA = service.viewState(scopeA);
      assert.equal(viewA.phase, 'active');
      assert.ok(viewA.policy);
      assert.equal(viewA.occupiedBy, null);

      binding = owner(FISH_B, 2);
      const scopeB = { ...SCOPE, ownerId: FISH_B };
      const conflict = await service.previewPolicy(scopeB, { policy: lifeDraft(scopeB) });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'life-owner-policy-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: FISH_A });
      const viewB = service.viewState(scopeB);
      assert.equal(viewB.applicable, false, 'a different fish never inherits life state');
      assert.deepEqual(viewB.recent, []);
    } finally { service.dispose?.(); }

    // Legacy ownerless life policy: ownerBlock, with policy/budget/history hidden.
    const legacyPath = path.join(dir, 'life-legacy.json');
    const legacy = createAutonomousLifeService({ statePath: legacyPath, now: () => T0 });
    const legacyScope = { ...SCOPE };
    const legacyPreview = await legacy.previewPolicy(legacyScope, { policy: lifeDraft(legacyScope) });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.equal((await legacy.applyPolicyPreview(legacyScope, {
      previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true,
    })).ok, true);
    legacy.dispose?.();
    const upgraded = createAutonomousLifeService({
      statePath: legacyPath, now: () => T0,
      resolveOwner: async (scope) => ({ ...owner(FISH_A, 1), workspaceId: scope.workspaceId, sessionId: scope.sessionId }),
    });
    try {
      const blocked = upgraded.viewState({ ...SCOPE, ownerId: FISH_A });
      assert.equal(blocked.ok, true, JSON.stringify(blocked));
      assert.equal(blocked.phase, 'life-owner-authorization-required');
      assert.equal(blocked.ownerRequired, true);
      assert.equal(blocked.ownerBlockReason, 'life-owner-authorization-required');
      assert.deepEqual(blocked.occupiedBy, { ownerId: null });
      assert.equal(blocked.policy, null);
      assert.deepEqual(blocked.permissions, []);
      assert.deepEqual(blocked.budget, { activities: 0, dailyActivityLimit: 0, remaining: 0, modelCalls: 0 });
      assert.equal(blocked.authorization.status, 'off');
      assert.equal(blocked.lastChange, null);
      assert.deepEqual(blocked.recent, []);
      assert.deepEqual(blocked.drafts, []);
      assert.deepEqual(blocked.dreams, []);
      assert.deepEqual(blocked.wishes, []);
    } finally { upgraded.dispose?.(); }
  });
});
