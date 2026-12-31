import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-host-registration-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function confirmTestScope(call) {
  const status = await call('scope.status');
  assert.equal(status.ok, false);
  const candidate = status.candidates?.[0];
  assert.ok(candidate, JSON.stringify(status));
  const session = candidate.sessions?.find((item) => item.sessionId === 'host-session');
  assert.ok(session, JSON.stringify(candidate));
  const confirmed = await call('scope.confirm', {
    workspaceId: candidate.workspaceId,
    sessionId: session.sessionId,
  });
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  return confirmed;
}

async function bindTestFish(call, scope, label = '测试鱼') {
  const preview = await call('console.createIndividualPreview', { label });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await call('console.createIndividualApply', {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const individualId = applied.individual.individualId;
  const bindPreview = await call('console.bindChannelPreview', {
    individualId, target: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
  });
  assert.equal(bindPreview.ok, true, JSON.stringify(bindPreview));
  const bound = await call('console.bindChannelApply', { previewId: bindPreview.previewId, reassignConfirmed: true });
  assert.equal(bound.ok, true, JSON.stringify(bound));
  return individualId;
}

async function callApply(dir, { withTools, existingHeartbeat = false, withWorkspaceContext = false, registryRows = null, workingDirectory = dir, approval = null }) {
  const { apply } = await import('../src/host/index.js');
  const previous = process.env.SOULHEART_CONFIG_FILE;
  process.env.SOULHEART_CONFIG_FILE = path.join(dir, 'settings.json');
  const cleanups = [];
  const registeredTools = [];
  const rpcRegistrations = [];
  const injected = [];
  const stats = { toolDisposals: 0 };
  const tools = withTools ? {
    register(definition) {
      registeredTools.push(definition);
      return () => { stats.toolDisposals += 1; };
    },
  } : undefined;
  const scope = {
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === 'function') cleanups.push(dispose);
    },
  };
  const rows = Array.isArray(registryRows)
    ? registryRows
    : [{ id: 'registry-host-ws', path: dir, title: 'host-workspace', sessionIds: ['host-session'] }];
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: workingDirectory };
      if (name === 'approval' && approval) return approval;
      if (name === 'soulheartHeartbeat' && existingHeartbeat) return { viewState: async () => ({ phase: 'active' }) };
      if (name === 'workspaceRegistry' && withWorkspaceContext) return {
        list: () => rows,
        resolveByPath: async (target) => {
          try {
            return path.resolve(target) === path.resolve(dir)
              ? rows.find((row) => path.resolve(row.path) === path.resolve(dir)) : undefined;
          } catch { return undefined; }
        },
        resolveBySession: (sessionId) => rows.find((row) => Array.isArray(row.sessionIds) && row.sessionIds.includes(sessionId)),
      };
      return undefined;
    },
    inject(names, callback) {
      injected.push([...names]);
      if (names.includes('tools') && !withTools) return undefined;
      return callback({
        ...scope,
        ...(names.includes('tools') ? { tools } : {}),
        ...(names.includes('connection') ? { connection: {
          fetch: {
            register(registration) {
              rpcRegistrations.push(registration);
              return () => {};
            },
          },
        } } : {}),
      });
    },
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === 'function') cleanups.push(dispose);
    },
  };
  try {
    apply(ctx);
    return {
      registeredTools, stats, cleanups, rpcRegistrations, registryRows: rows,
      injected,
      disposeAll: async () => {
        for (const dispose of cleanups) await dispose();
      },
    };
  } finally {
    if (previous === undefined) delete process.env.SOULHEART_CONFIG_FILE;
    else process.env.SOULHEART_CONFIG_FILE = previous;
  }
}

test('Host apply registers the setup, mood, heartbeat, persona, F diary, H memory, J knowledge and autonomous-life tools and disposes them', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true });
    assert.deepEqual(run.registeredTools.map((tool) => tool.name), [
      'soulheart_readiness', 'soulheart_setup_preview', 'soulheart_setup_apply',
      'soulheart_setup_verify', 'soulheart_setup_undo',
      'soulheart_schedule_preview', 'soulheart_schedule_apply',
      'soulheart_schedule_verify', 'soulheart_schedule_undo',
      'soulheart_daily_preview', 'soulheart_daily_apply',
      'soulheart_daily_verify', 'soulheart_daily_undo',
      'soulheart_routine_preview', 'soulheart_routine_migration_preview',
      'soulheart_routine_apply', 'soulheart_routine_verify', 'soulheart_routine_undo',
      'soulheart_heartbeat_status', 'soulheart_heartbeat_dynamic_preview',
      'soulheart_heartbeat_dynamic_save', 'soulheart_heartbeat_dynamic_authorize',
      'soulheart_heartbeat_dynamic_undo', 'soulheart_heartbeat_dynamic_one_shot_preview',
      'soulheart_heartbeat_dynamic_one_shot_accept', 'soulheart_heartbeat_dynamic_one_shot_reject',
      'soulheart_heartbeat_dynamic_one_shot_close',
      'soulheart_heartbeat_authorize',
      'soulheart_heartbeat_pause', 'soulheart_heartbeat_resume', 'soulheart_heartbeat_cancel',
      'soulheart_mood_view', 'soulheart_mood_user_preview', 'soulheart_mood_agent_preview',
      'soulheart_mood_apply', 'soulheart_mood_purge_apply', 'soulheart_mood_cancel',
      'soulheart_mood_record_agent_event', 'soulheart_mood_restore_preview',
      'soulheart_persona_view', 'soulheart_persona_wish_suggest', 'soulheart_persona_preview',
      'soulheart_persona_apply', 'soulheart_persona_cancel',
      'soulheart_diary_view', 'soulheart_diary_preview', 'soulheart_diary_apply', 'soulheart_diary_cancel',
      'soulheart_h_memory_search', 'soulheart_h_memory_context', 'soulheart_h_memory_get',
      'soulheart_h_memory_propose', 'soulheart_h_memory_reinforce',
      'soulheart_j_knowledge_list_scopes', 'soulheart_j_knowledge_search',
      'soulheart_j_knowledge_get', 'soulheart_j_knowledge_verify',
      'soulheart_j_learning_propose',
      'soulheart_life_wish_propose',
      'soulheart_continuity_view', 'soulheart_continuity_propose_growth',
      'soulheart_continuity_revise_growth', 'soulheart_continuity_withdraw_growth',
      'soulheart_continuity_propose_mark', 'soulheart_continuity_subjective_feedback',
      'soulheart_propose_integration', 'soulheart_withdraw_integration_proposal',
      'soulheart_propose_view_display',
      'soulheart_dayplan_list', 'soulheart_dayplan_propose', 'soulheart_anniversary_propose',
      'soulheart_authorization_propose', 'soulheart_authorization_status', 'soulheart_authorization_explain',
      'soulheart_entry_health',
    ]);
    assert.equal(run.rpcRegistrations.length, 1);
    assert.ok(run.injected.some((names) => names.includes('tools')));
    assert.ok(run.injected.some((names) => names.includes('connection')));
    assert.equal(typeof run.rpcRegistrations[0].fetch, 'function');
    const snapshotResponse = await run.rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'host-snapshot', payload: { method: 'snapshot', payload: {} } }),
    }));
    const snapshot = await snapshotResponse.json();
    assert.equal(snapshot.result.ok, true, JSON.stringify(snapshot));
    assert.equal(snapshot.result.value.heartbeatRuntime.phase, 'off');
    assert.equal(snapshot.result.value.heartbeatRuntime.config.status, 'missing');
    assert.equal(snapshot.result.value.moduleStatus.A.capabilityStage, 'implemented');
    assert.equal(snapshot.result.value.moduleStatus.A.runtime, 'off');
    assert.equal(snapshot.result.value.moduleStatus.A.authorization, 'none');
    // The fake ctx has no workspace registry: C state must be unknown, never "disabled".
    assert.equal(snapshot.result.value.moduleStatus.C.runtime, 'unknown');
    assert.equal(snapshot.result.value.moduleStatus.C.enablement, 'unknown');
    assert.equal(snapshot.result.value.moduleStatus.H.capabilityStage, 'partial');
    assert.equal(snapshot.result.value.moduleStatus.J.capabilityStage, 'partial');
    assert.equal(snapshot.result.value.moduleStatus.I.capabilityStage, 'implemented');
    assert.equal(snapshot.result.value.moduleStatus.I.runtime, 'empty');
    assert.equal(snapshot.result.value.personaSummary.ok, true);
    assert.equal(snapshot.result.value.console, null);
    assert.equal(await fsp.stat(path.join(dir, 'rhythm.json')).then(() => true).catch(() => false), false);
    assert.equal(await fsp.stat(path.join(dir, 'settings.json')).then(() => true).catch(() => false), false);
    await run.disposeAll();
    assert.equal(run.stats.toolDisposals, 75);
  });
});

test('Host apply still loads when the optional native tools service is absent', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: false });
    assert.equal(run.registeredTools.length, 0);
    assert.equal(run.rpcRegistrations.length, 1);
    await run.disposeAll();
  });
});

test('a duplicate Host apply sees the existing heartbeat provider and registers nothing twice', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, existingHeartbeat: true });
    assert.equal(run.registeredTools.length, 0);
    assert.equal(run.rpcRegistrations.length, 0);
    assert.equal(run.injected.length, 0);
    assert.equal(run.cleanups.length, 0);
  });
});

test('4.6 Host RPC: F diary preview/confirm/readback and autonomy preview/apply/cancel work through the page channel', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    try {
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-4.6-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    await confirmTestScope(call);
    const diaryContext = (await call('snapshot')).diaryContext;
    assert.ok(diaryContext?.workspaceId && diaryContext?.sessionId, 'host must issue a workspace/session diary context');
    const diaryScope = { ...diaryContext, contextAudience: 'owner' };
    await bindTestFish(call, diaryScope, '4.6 F 自主测试鱼');
    const missingScope = await call('diary.view', { contextAudience: 'owner' });
    assert.equal(missingScope.ok, false);
    assert.equal(missingScope.code, 'diary-scope-required');
    const forgedScope = await call('diary.view', { ...diaryScope, workspaceId: 'not-a-host-workspace' });
    assert.equal(forgedScope.ok, false);
    assert.equal(forgedScope.code, 'scope-required');
    const preview = await call('diary.preview', { ...diaryScope, action: 'add', input: {
      ...diaryScope, author: 'user',
      perspective: 'observation', body: 'Host 4.6 日记读回', occurredAt: '2026-12-26T08:00:00.000Z', sourceKind: 'manual',
    } });
    assert.equal(preview.ok, true);
    assert.equal(preview.wrote, false);
    assert.equal((await call('diary.view', diaryScope)).entries.length, 0);
    const applied = await call('diary.apply', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true);
    assert.equal((await call('diary.view', diaryScope)).entries.length, 1);
    const snapshot = await call('snapshot');
    assert.equal(snapshot.fDiarySummary.count, 1);
    assert.equal(snapshot.moduleStatus.F.capabilityStage, 'implemented');
    assert.equal(snapshot.moduleStatus.F.runtime, 'local-ready');
    assert.equal(snapshot.autonomy.phase, 'off');
    assert.equal(snapshot.autonomy.budget.calls, 0);
    const policy = {
      workspaceId: diaryScope.workspaceId, sessionId: diaryScope.sessionId, audience: 'owner',
      sources: { diaryReview: true, planCheck: true },
      allowedActions: ['quiet', 'rest', 'review', 'idea'],
      model: { enabled: true, maxCallsPerDay: 1, maxTokensPerDay: 100, maxCostMicrosPerDay: 100, maxTimeMsPerDay: 1000, timeoutMs: 100 },
      suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
      schedule: { baseMinutes: 60, minMinutes: 30, maxMinutes: 120, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false },
      routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    };
    const policyPreview = await call('autonomy.policyPreview', { policy });
    assert.equal(policyPreview.ok, true);
    assert.equal(policyPreview.wrote, false);
    assert.equal((await call('autonomy.view')).phase, 'off');
    const enabled = await call('autonomy.policyApply', {
      previewId: policyPreview.previewId, confirmationToken: policyPreview.confirmationToken, confirm: true,
    });
    assert.equal(enabled.authorization.status, 'active');
    assert.equal((await call('autonomy.view')).phase, 'active');
    const cancelled = await call('autonomy.cancel', { confirm: true });
    assert.equal(cancelled.ok, true);
    const revoked = await call('autonomy.view');
    assert.equal(revoked.phase, 'off');
    assert.equal(revoked.authorization.status, 'revoked');
    const diaryRevoked = await call('diary.revokeAudience', { ...diaryScope, audience: 'owner', confirm: true });
    assert.equal(diaryRevoked.ok, true, JSON.stringify(diaryRevoked));
    assert.equal(diaryRevoked.workspaceId, diaryScope.workspaceId);
    assert.equal(diaryRevoked.sessionId, diaryScope.sessionId);
    assert.equal(diaryRevoked.affectedCount, 1);
    assert.equal((await call('diary.view', diaryScope)).entries.length, 0);
    } finally { await run.disposeAll(); }
  });
});

test('4.7 Host RPC: G default off, preview/apply, due F timed review becomes one local reminder, cancellation invalidates it and stop works', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    try {
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-4.7-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    await confirmTestScope(call);
    const snapshot0 = await call('snapshot');
    assert.equal(snapshot0.gProactive.ok, true);
    assert.equal(snapshot0.gProactive.phase, 'off');
    assert.equal(snapshot0.moduleStatus.G.capabilityStage, 'partial');
    assert.equal(snapshot0.moduleStatus.G.authorization, 'off');
    assert.equal(snapshot0.gProactive.reminders.length, 0);
    const diaryContext = snapshot0.diaryContext;
    const scope = { ...diaryContext, contextAudience: 'owner' };
    await bindTestFish(call, scope, '4.7 G 测试鱼');
    assert.equal((await call('g.view', { contextAudience: 'owner' })).code, 'diary-scope-required');
    assert.equal((await call('g.view', { ...scope, workspaceId: 'not-a-host-workspace' })).code, 'scope-required');
    const draft = {
      ...scope, sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: 'UTC',
      quiet: { mode: 'none', windows: [], exceptions: [] },
      limits: { daily: 1, weekly: null, minIntervalMs: 0 },
      paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
      includeExistingTimedReviews: false, mergeSameBatch: true,
    };
const preview = await call('g.policyPreview', { ...scope, policy: draft });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.preview.grants[0], 'local-reminder-center');
    assert.equal((await call('g.view', scope)).phase, 'off', 'preview must not authorize');
    const applied = await call('g.policyApply', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const active = await call('g.view', scope);
    assert.equal(active.phase, 'active');
    assert.equal(active.authorization.version, 1);
    const paused = await call('g.pause', { ...scope, confirm: true, authorizationVersion: active.authorization.version });
    assert.equal(paused.ok, true); assert.equal(paused.phase, 'paused');
    const staleResume = await call('g.resume', { ...scope, confirm: true, authorizationVersion: active.authorization.version });
    assert.equal(staleResume.ok, false); assert.equal(staleResume.code, 'g-authorization-changed');
    const resumed = await call('g.resume', { ...scope, confirm: true, authorizationVersion: paused.authorization.version });
    assert.equal(resumed.ok, true); assert.equal(resumed.phase, 'active');
    const synthetic = await call('g.syntheticPreview', { ...scope, candidate: { eventId: 'rpc-synthetic', category: 'synthetic-share' } });
    assert.equal(synthetic.previewOnly, true); assert.equal(synthetic.written, false);
    const dueAt = Date.now() + 120;
    const diaryPreview = await call('diary.preview', { ...scope, action: 'schedule-review', input: { ...scope, dueAtUtcMs: dueAt } });
    assert.equal(diaryPreview.ok, true, JSON.stringify(diaryPreview));
    assert.equal((await call('diary.apply', { previewId: diaryPreview.previewId, confirmationToken: diaryPreview.confirmationToken, confirm: true })).ok, true);
    let due;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      due = await call('g.view', scope);
      if (due.reminders?.length) break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(due.reminders.length, 1);
    assert.equal(due.reminders[0].kind, 'timed-review-due');
    assert.equal(JSON.stringify(due.reminders).includes('body'), false);
    const snapshot = await call('snapshot');
    assert.equal(snapshot.gProactive.reminders.length, 1);
    assert.equal(snapshot.moduleStatus.G.capabilityStage, 'partial');
    assert.equal(snapshot.moduleStatus.G.reminderCount, 1);
    assert.equal((await call('diary.cancelTimedReview', { ...scope, confirm: true })).ok, true);
    const afterCancel = await call('g.view', scope);
    assert.equal(afterCancel.reminders.length, 0);
    assert.ok(afterCancel.events.some((event) => event.outcome === 'cancelled'));
    const stopped = await call('g.stop', { ...scope, confirm: true });
    assert.equal(stopped.ok, true); assert.equal(stopped.phase, 'stopped');
    assert.equal((await call('g.view', scope)).phase, 'stopped');
    const stoppedResume = await call('g.resume', { ...scope, confirm: true, authorizationVersion: stopped.authorization.version });
    assert.equal(stoppedResume.ok, false); assert.equal(stoppedResume.code, 'g-preview-required');
    } finally { await run.disposeAll(); }
  });
});

test('4.10 Host RPC: life scope is user-confirmed, presets preview without granting, confirmation applies and pause/resume/cancel are explicit', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-4.10-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      await confirmTestScope(call);
      const snapshot = await call('snapshot');
      assert.ok(snapshot.autonomousLife?.ok, 'snapshot exposes autonomousLife');
      assert.equal(snapshot.autonomousLife.phase, 'off');
      assert.ok(snapshot.diaryContext?.workspaceId && snapshot.diaryContext?.sessionId);
      const scope = { ...snapshot.diaryContext, contextAudience: 'owner' };
      await bindTestFish(call, scope, '4.10 生活测试鱼');
      assert.equal((await call('life.view', { scope })).ok, true);
      assert.equal((await call('life.policyPreview', { preset: 'explore' })).code, 'life-scope-required');
      assert.equal((await call('life.policyPreview', { scope: { ...scope, workspaceId: 'not-a-host-workspace' }, preset: 'explore' })).code, 'scope-required');
      const preview = await call('life.policyPreview', { scope, preset: 'quiet-companion' });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.ok(preview.preview.permissions.includes('f:review'));
      assert.equal((await call('life.view', { scope })).phase, 'off', 'preview grants nothing');
      assert.equal((await call('life.policyApply', { scope, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false })).code, 'life-confirm-required');
      const applied = await call('life.policyApply', { scope, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      assert.equal((await call('life.view', { scope })).phase, 'active');
      assert.equal((await call('life.pause', { scope, confirm: true })).phase, 'paused');
      assert.equal((await call('life.resume', { scope, confirm: true })).phase, 'active');
      assert.equal((await call('life.cancel', { scope, confirm: true })).phase, 'off');
      assert.equal((await call('life.view', { scope })).phase, 'off');
    } finally { await run.disposeAll(); }
  });
});

test('4.11 Host RPC: continuity scope is user-confirmed; baseline, snapshot, apply, synthetic compare and rollback work through the page channel', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-4.11-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      await confirmTestScope(call);
      const beforeBinding = await call('snapshot');
      assert.ok(beforeBinding.diaryContext?.workspaceId && beforeBinding.diaryContext?.sessionId);
      const fishPreview = await call('console.createIndividualPreview', { label: 'RPC 连续性个体' });
      assert.equal(fishPreview.ok, true, JSON.stringify(fishPreview));
      const fishApplied = await call('console.createIndividualApply', {
        previewId: fishPreview.previewId, confirmationToken: fishPreview.confirmationToken, confirm: true,
      });
      assert.equal(fishApplied.ok, true, JSON.stringify(fishApplied));
      const fishId = fishApplied.individual?.individualId ?? fishApplied.individual?.fishId;
      assert.ok(fishId);
      const bindPreview = await call('console.bindChannelPreview', {
        individualId: fishId, target: { workspaceId: beforeBinding.diaryContext.workspaceId, sessionId: beforeBinding.diaryContext.sessionId },
      });
      assert.equal(bindPreview.ok, true, JSON.stringify(bindPreview));
      const bindApplied = await call('console.bindChannelApply', { previewId: bindPreview.previewId });
      assert.equal(bindApplied.ok, true, JSON.stringify(bindApplied));
      const snapshot = await call('snapshot');
      assert.equal(snapshot.continuitySummary?.ok, true, JSON.stringify(snapshot.continuitySummary));
      assert.equal(snapshot.continuitySummary.autoCollect, false);
      const scope = { ...snapshot.diaryContext, contextAudience: 'owner' };
      const initialView = await call('continuity.view', scope);
      assert.equal(initialView.ok, true, JSON.stringify(initialView));
      assert.equal(initialView.baselines.length, 0);
      const denied = await call('continuity.previewBaseline', {
        ...scope, workspaceId: 'not-a-host-workspace',
        manualItems: [{ group: 'expression', key: 'x', text: 'x', sampleKind: 'summary', subject: 'agent', audience: ['owner'] }],
        authorize: { sample: true, sendToModel: true, apply: true },
      });
      assert.equal(denied.code, 'scope-required');
      const preview = await call('continuity.previewBaseline', {
        ...scope, individualLabel: 'RPC 个体', authorize: { read: true, sample: true, export: true, sendToModel: true, apply: true },
        manualItems: [{ group: 'expression', key: 'first-conversation', label: '第一句话', text: '第一句话是：“我在，慢慢来。”', sampleKind: 'verbatim', subject: 'agent', audience: ['owner'] }],
      });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.wrote, false);
      const noSample = await call('continuity.previewBaseline', {
        ...scope, authorize: { read: true }, manualItems: [{ group: 'expression', key: 'no-sample', text: '不会保存', sampleKind: 'summary', subject: 'agent', audience: ['owner'] }],
      });
      assert.equal(noSample.applyReady, false);
      const deniedApply = await call('continuity.applyBaseline', { previewId: noSample.previewId, confirmationToken: noSample.confirmationToken, confirm: true });
      assert.equal(deniedApply.code, 'authorization-required');
      const applied = await call('continuity.applyBaseline', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      const baselineId = applied.baselineId;
      const snapPreview = await call('continuity.previewSnapshot', { ...scope, baselineId, includeCopies: true });
      assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
      const snap = await call('continuity.applySnapshot', { previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true });
      assert.equal(snap.ok, true, JSON.stringify(snap));
      const applyPreview = await call('continuity.previewApply', { ...scope, snapshotId: snap.snapshotId });
      assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
      assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
      const adaptation = await call('continuity.applyAdaptation', { previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
      assert.equal(adaptation.ok, true, JSON.stringify(adaptation));
      assert.equal(adaptation.status, 'applied');
      assert.equal(adaptation.actualModelSwitched, false);
      const context = await call('continuity.buildModelContext', { ...scope, baselineId, purpose: 'model-context' });
      assert.equal(context.ok, true, JSON.stringify(context));
      assert.equal(context.items[0].contextText, undefined);
      assert.equal(context.items[0].currentText.includes('慢慢来'), true);
      const recall = await call('continuity.recallOriginal', { ...scope, baselineId, key: 'first-conversation' });
      assert.equal(recall.ok, true, JSON.stringify(recall));
      assert.equal(recall.status, 'verbatim-available');
      const compare = await call('continuity.runComparison', {
        ...scope, baselineId, mode: 'synthetic', sampleCount: 1,
        scenario: { id: 'rpc-scenario', prompt: '请说明共同经历与称呼。' },
      });
      assert.equal(compare.ok, true, JSON.stringify(compare));
      assert.equal(compare.adapters.every((entry) => entry.declared.sourceKind === 'synthetic'), true);
      const rollbackPreview = await call('continuity.previewRollback', { ...scope, adaptationId: adaptation.adaptationId });
      assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
      const rollback = await call('continuity.applyRollback', { previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true });
      assert.equal(rollback.ok, true, JSON.stringify(rollback));
      assert.equal(rollback.status, 'rolled-back');
      const after = await call('continuity.view', scope);
      assert.equal(after.adaptations.find((entry) => entry.adaptationId === adaptation.adaptationId).status, 'rolled-back');
      assert.equal(after.baselines.find((entry) => entry.id === baselineId).items.length, 1);
    } finally { await run.disposeAll(); }
  });
});

test('4.14 Host scope: no default guess, explicit confirm, workspace-only binding, stale recovery, unbind and F preview revalidation', async () => {
  await withTempDir(async (dir) => {
    const alphaDir = path.join(dir, 'alpha');
    const betaDir = path.join(dir, 'beta');
    await fsp.mkdir(alphaDir);
    await fsp.mkdir(betaDir);
    const rows = [
      { id: 'registry-alpha', path: alphaDir, title: 'Alpha workspace', sessionIds: ['target-session'] },
      { id: 'registry-beta', path: betaDir, title: 'Beta workspace', sessionIds: [] },
    ];
    const run = await callApply(dir, {
      withTools: true, withWorkspaceContext: true, registryRows: rows, workingDirectory: alphaDir,
    });
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-4.14-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      const initial = await call('snapshot');
      assert.equal(initial.diaryContext, null, 'a matching default directory is not a user-confirmed binding');
      assert.equal(initial.workspaceContext, null);
      const initialScope = await call('scope.status');
      assert.equal(initialScope.ok, false);
      assert.equal(initialScope.status, 'needs-selection');
      assert.equal(initialScope.candidates.length, 2);
      const alpha = initialScope.candidates.find((item) => item.workspaceName === 'Alpha workspace');
      const beta = initialScope.candidates.find((item) => item.workspaceName === 'Beta workspace');
      assert.ok(alpha?.workspaceId && beta?.workspaceId);
      assert.deepEqual(alpha.sessions.map((item) => item.sessionId), ['target-session']);

      const confirmed = await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'target-session' });
      assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
      assert.equal(confirmed.status, 'bound');
      const bound = await call('snapshot');
      assert.equal(bound.diaryContext.workspaceId, alpha.workspaceId);
      assert.equal(bound.diaryContext.sessionId, 'target-session');
      assert.equal(bound.workspaceContext.workspaceId, alpha.workspaceId);
      assert.equal(bound.scopeStatus.status, 'bound');
      const alphaScope = { ...bound.diaryContext, contextAudience: 'owner' };
      const preview = await call('diary.preview', {
        ...alphaScope, action: 'add', input: {
          ...alphaScope, author: 'user', perspective: 'observation',
          body: 'scope guard entry', occurredAt: '2026-12-28T09:00:00.000Z', sourceKind: 'manual',
        },
      });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const previewBefore = await call('diary.view', alphaScope);
      assert.equal(previewBefore.entries.length, 0);

      const workspaceOnly = await call('scope.confirm', { workspaceId: beta.workspaceId });
      assert.equal(workspaceOnly.ok, true, JSON.stringify(workspaceOnly));
      const betaBound = await call('snapshot');
      assert.equal(betaBound.diaryContext, null, 'a workspace-only binding is not a session target');
      assert.equal(betaBound.workspaceContext.workspaceId, beta.workspaceId);
      assert.equal(betaBound.hMemorySummary.ok, true, 'workspace-scoped H can read under a workspace-only binding');
      const stalePreview = await call('diary.apply', {
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      assert.equal(stalePreview.ok, false, 'a preview from another workspace must not apply');
      assert.ok(['binding-changed', 'scope-stale', 'scope-required'].includes(stalePreview.code), JSON.stringify(stalePreview));
      assert.equal((await call('diary.view', alphaScope)).ok, false);

      const back = await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'target-session' });
      assert.equal(back.ok, true);
      assert.ok(back.revision > confirmed.revision);
      const afterFailedApply = await call('diary.view', alphaScope);
      assert.equal(afterFailedApply.entries.length, 0, 'the rejected cross-scope preview never wrote');
      assert.equal((await call('diary.apply', {
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      })).ok, false, 'the old preview was discarded');

      rows.length = 0;
      const stale = await call('snapshot');
      assert.equal(stale.diaryContext, null);
      assert.equal(stale.workspaceContext, null);
      assert.equal(stale.scopeStatus.ok, false);
      assert.equal(stale.scopeStatus.status, 'stale');
      assert.equal(stale.scopeStatus.binding.workspaceId, alpha.workspaceId, 'the stored locator is reported, never silently replaced');
      assert.equal(stale.hMemorySummary.ok, false);

      rows.push({ id: 'registry-alpha', path: alphaDir, title: 'Alpha workspace', sessionIds: ['target-session'] });
      const recovered = await call('snapshot');
      assert.equal(recovered.scopeStatus.status, 'bound');
      assert.equal(recovered.diaryContext.sessionId, 'target-session');
      const unbound = await call('scope.unbind');
      assert.equal(unbound.ok, true);
      assert.equal(unbound.status, 'unbound');
      const afterUnbind = await call('snapshot');
      assert.equal(afterUnbind.diaryContext, null);
      assert.equal(afterUnbind.scopeStatus.status, 'needs-selection');
      assert.equal(afterUnbind.workspaceContext, null);
    } finally { await run.disposeAll(); }
  });
});

test('4.14 Host G contact and Q501 RPC: confirmation previews, local-only delivery, honest controls, evaluation default neutral', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    const fetchRpc = run.rpcRegistrations[0].fetch;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await fetchRpc(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-g-contact-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      await confirmTestScope(call);
      const beforeBinding = await call('snapshot');
      const scope = { ...beforeBinding.diaryContext, contextAudience: 'owner' };
      const earlyOwnerId = await bindTestFish(call, scope, '甲');
      const snapshot = await call('snapshot');
      assert.equal(snapshot.gContactStatus.ok, true, JSON.stringify(snapshot.gContactStatus));
      assert.equal(snapshot.gContactStatus.phase, 'off');
      assert.equal(snapshot.gEvaluationStatus.ok, true, JSON.stringify(snapshot.gEvaluationStatus));
      assert.equal((await call('gContact.view', { contextAudience: 'owner' })).ok, false, 'G contact requires a confirmed scope');
      assert.equal((await call('gContact.view', { ...scope, workspaceId: 'not-a-confirmed-workspace' })).ok, false);
      assert.equal((await call('gContact.policyPreview', {
        ...scope, policy: { channel: 'dsh-session-notice', sources: { greeting: true } },
      })).preview.channel.available, false, 'native capability is not claimed on a Host without DSH services');

      const policy = {
        channel: 'local-reminder-center', sources: {
          greeting: true, hMemory: true, bDreams: true, jLearning: true, cAgentState: true,
        },
        templates: [{ id: 'host-greeting', text: 'Host local greeting preview', label: 'user-template' }],
        timeZone: 'UTC', quiet: { mode: 'none', windows: [], exceptions: [] },
        limits: { daily: null, weekly: null, minIntervalMs: 0 }, model: { enabled: false },
        candidateTtlMs: 600000,
      };
      const policyPreview = await call('gContact.policyPreview', { ...scope, policy });
      assert.equal(policyPreview.ok, true, JSON.stringify(policyPreview));
      assert.equal(policyPreview.preview.target.workspaceId, scope.workspaceId);
      assert.equal(policyPreview.preview.target.sessionId, scope.sessionId);
      assert.equal(policyPreview.preview.channel.name, 'local-reminder-center');
      assert.equal(policyPreview.preview.oldGrantsMigrated, false);
      assert.ok(policyPreview.preview.frequency && policyPreview.preview.schedule && policyPreview.preview.cost && policyPreview.preview.stop);
      assert.equal((await call('gContact.status', scope)).phase, 'off', 'preview and candidate preview grant nothing');
      const applied = await call('gContact.policyApply', {
        ...scope, previewId: policyPreview.previewId, confirmationToken: policyPreview.confirmationToken, confirm: false,
      });
      assert.equal(applied.ok, false, 'explicit confirmation is required');
      const enabled = await call('gContact.policyApply', {
        ...scope, previewId: policyPreview.previewId, confirmationToken: policyPreview.confirmationToken, confirm: true,
      });
      assert.equal(enabled.ok, true, JSON.stringify(enabled));
      const exitPreviewForContact = await call('integration.exitPreview', { ...scope, restoreConfig: false });
      assert.equal(exitPreviewForContact.ok, true, JSON.stringify(exitPreviewForContact));
      assert.equal(exitPreviewForContact.actions.some((item) => item.id === 'stop-g-contact'), true,
        'proactive contact is included in the exit stop preview');

      const dreamPreview = await call('sleep.preview', {
        ...scope, action: 'save-dream', input: { text: 'SQA simulated dream about a quiet sea', simulated: true },
      });
      assert.equal(dreamPreview.ok, true, JSON.stringify(dreamPreview));
      const dreamApplied = await call('sleep.apply', {
        ...scope, previewId: dreamPreview.previewId, confirmationToken: dreamPreview.confirmationToken, confirm: true,
      });
      assert.equal(dreamApplied.ok, true, JSON.stringify(dreamApplied));
      const dreamId = dreamApplied.result?.dream?.id;
      assert.ok(dreamId);
      const bCandidatePreview = await call('gContact.previewCandidate', {
        ...scope, source: 'b-simulated-dream', sourceRef: { dreamId },
      });
      assert.equal(bCandidatePreview.ok, true, JSON.stringify(bCandidatePreview));
      assert.equal(bCandidatePreview.preview.candidate.labels.sourceModule, 'B');
      assert.equal(bCandidatePreview.preview.candidate.labels.simulated, true);
      assert.equal(bCandidatePreview.preview.candidate.labels.isDream, true);
      assert.equal(bCandidatePreview.preview.candidate.labels.contentIsReality, false);
      assert.match(bCandidatePreview.preview.candidate.content, /SQA simulated dream/);

      const noteAdded = await call('j.learningNoteAdd', {
        ...scope, title: 'SQA learning note', content: 'SQA learning content with provenance', kind: 'learning-note',
      });
      assert.equal(noteAdded.ok, true, JSON.stringify(noteAdded));
      const jCandidatePreview = await call('gContact.previewCandidate', {
        ...scope, source: 'j-learning-share', sourceRef: { noteId: noteAdded.noteId },
      });
      assert.equal(jCandidatePreview.ok, true, JSON.stringify(jCandidatePreview));
      assert.equal(jCandidatePreview.preview.candidate.labels.sourceModule, 'J');
      assert.equal(jCandidatePreview.preview.candidate.labels.provenance, 'learning-note');
      assert.match(jCandidatePreview.preview.candidate.content, /SQA learning content/);

      const individualId = earlyOwnerId;
      const moodPreview = await call('mood.preview', {
        workspaceId: scope.workspaceId, ownerId: individualId, action: 'agent-enable', input: {},
      });
      assert.equal(moodPreview.ok, true, JSON.stringify(moodPreview));
      const moodApplied = await call('mood.apply', {
        workspaceId: scope.workspaceId, ownerId: individualId, planId: moodPreview.planId, confirmationToken: moodPreview.confirmationToken,
      });
      assert.equal(moodApplied.ok, true, JSON.stringify(moodApplied));
      const cCandidatePreview = await call('gContact.previewCandidate', {
        ...scope, source: 'c-agent-state', sourceRef: {},
      });
      assert.equal(cCandidatePreview.ok, true, JSON.stringify(cCandidatePreview));
      assert.equal(cCandidatePreview.preview.candidate.labels.sourceModule, 'C');
      assert.equal(cCandidatePreview.preview.candidate.labels.agentOnly, true);
      assert.equal(cCandidatePreview.preview.candidate.labels.simulated, true);
      assert.equal(cCandidatePreview.preview.candidate.labels.userMoodIncluded, false);
      assert.match(cCandidatePreview.preview.candidate.content, /C 模拟状态/);

      const hContactPurpose = 'host-g-contact';
      const hContactPolicy = await call('h416.policySet', {
        ...scope, confirm: true, contextEnabled: false, contextPurpose: hContactPurpose,
        discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: false, allowedSources: ['conversation'],
      });
      assert.equal(hContactPolicy.ok, true, JSON.stringify(hContactPolicy));
      const hContactGrant = await call('h416.grantSession', {
        ...scope, actions: ['write'], purposes: [hContactPurpose],
      });
      assert.equal(hContactGrant.ok, true, JSON.stringify(hContactGrant));
      const hProposeTool = run.registeredTools.find((tool) => tool.name === 'soulheart_h_memory_propose');
      assert.ok(hProposeTool);
      const memoryAdded = await hProposeTool.execute({
        content: 'SQA memory for proactive contact', evidenceText: 'SQA proactive evidence',
        purpose: hContactPurpose, sourceKind: 'conversation',
      }, { agent: { session: { id: scope.sessionId } }, callId: 'host-g-h-1' });
      assert.equal(memoryAdded.ok, true, JSON.stringify(memoryAdded));
      const memoryConfirmed = await call('h.confirm', { ...scope, memoryId: memoryAdded.memoryId });
      assert.equal(memoryConfirmed.ok, true, JSON.stringify(memoryConfirmed));
      const hCandidatePreview = await call('gContact.previewCandidate', {
        ...scope, source: 'h-memory', sourceRef: { memoryId: memoryAdded.memoryId },
      });
      assert.equal(hCandidatePreview.ok, true, JSON.stringify(hCandidatePreview));
      assert.equal(hCandidatePreview.preview.candidate.contentSource, 'source-content');
      assert.equal(hCandidatePreview.preview.candidate.labels.sourceModule, 'H');
      assert.match(hCandidatePreview.preview.candidate.content, /SQA memory for proactive contact/);
      const unownedMemory = await call('h.add', {
        ...scope, content: 'SQA owner-managed unowned memory', idempotencyKey: 'host-g-h-legacy',
      });
      assert.equal(unownedMemory.ok, true, JSON.stringify(unownedMemory));
      assert.equal((await call('h.confirm', { ...scope, memoryId: unownedMemory.memoryId })).ok, true);
      const unownedCandidate = await call('gContact.previewCandidate', {
        ...scope, source: 'h-memory', sourceRef: { memoryId: unownedMemory.memoryId },
      });
      assert.equal(unownedCandidate.ok, false, 'owner-managed h.add stays unowned and is never a fish candidate');
      assert.equal(unownedCandidate.code, 'ownership-mismatch');
      assert.equal((await call('gContact.view', scope)).candidates.length, 0,
        'previewing an H source candidate writes nothing');

      const rejectedPreview = await call('gContact.previewCandidate', {
        ...scope, source: 'greeting', preferTemplate: true,
      });
      assert.equal(rejectedPreview.ok, true, JSON.stringify(rejectedPreview));
      assert.equal(rejectedPreview.preview.candidate.content, 'Host local greeting preview');
      assert.equal(rejectedPreview.preview.candidate.contentSource, 'user-template');
      assert.equal((await call('gContact.rejectCandidatePreview', {
        ...scope, previewId: rejectedPreview.previewId, confirmationToken: rejectedPreview.confirmationToken, confirm: true,
      })).ok, true);
      assert.equal((await call('gContact.status', scope)).counts.total, 0, 'rejecting a preview creates no candidate');

      const candidatePreview = await call('gContact.previewCandidate', { ...scope, source: 'greeting', preferTemplate: true });
      assert.equal(candidatePreview.preview.channel.name, 'local-reminder-center');
      assert.equal(candidatePreview.preview.channel.semantics.assistantReply, false);
      const submitted = await call('gContact.submitCandidate', {
        ...scope, previewId: candidatePreview.previewId, confirmationToken: candidatePreview.confirmationToken, confirm: true,
      });
      assert.equal(submitted.ok, true, JSON.stringify(submitted));
      assert.equal(submitted.candidate.status, 'stored-local');
      assert.equal(submitted.candidate.channel, 'local-reminder-center');
      const viewAfterSend = await call('gContact.view', scope);
      assert.equal(viewAfterSend.ok, true);
      assert.equal(viewAfterSend.candidates.length, 1);
      assert.equal(viewAfterSend.candidates[0].receipt.kind, 'stored-local');
      assert.equal(viewAfterSend.candidates[0].receipt.meaning, 'stored-in-local-reminder-store');
      assert.equal(viewAfterSend.candidates[0].receipt.messageId, null, 'local storage has no native message id');
      assert.equal(viewAfterSend.localReminders.length, 1);
      assert.equal(viewAfterSend.localReminders[0].content, 'Host local greeting preview');
      const statusAfterSend = await call('gContact.status', scope);
      assert.equal(statusAfterSend.counts.storedLocal, 1);
      assert.equal(statusAfterSend.counts.delivered, 0);
      assert.equal(statusAfterSend.lastDelivery.receiptKind, 'stored-local');

      const controlPreview = await call('gContact.previewControl', { ...scope, text: '只留本地提醒' });
      assert.equal(controlPreview.ok, true, JSON.stringify(controlPreview));
      const controlApplied = await call('gContact.applyControl', {
        ...scope, previewId: controlPreview.previewId, confirmationToken: controlPreview.confirmationToken, confirm: true,
      });
      assert.equal(controlApplied.ok, true, JSON.stringify(controlApplied));
      const stopPreview = await call('gContact.previewControl', { ...scope, text: '停止联系，保留学习和心跳' });
      assert.equal(stopPreview.ok, true, JSON.stringify(stopPreview));
      assert.equal(stopPreview.action.action, 'contact-stop-keep-learning-heartbeat');
      const stopApplied = await call('gContact.applyControl', {
        ...scope, previewId: stopPreview.previewId, confirmationToken: stopPreview.confirmationToken, confirm: true,
      });
      assert.equal(stopApplied.ok, true, JSON.stringify(stopApplied));
      assert.equal(stopApplied.keepsLearningAndHeartbeat, true);
      assert.equal((await call('gContact.status', scope)).phase, 'stopped');
      const hiddenView = await call('gContact.view', scope);
      assert.equal(hiddenView.localReminders.some((item) => item.content === 'Host local greeting preview'), false,
        'stopping contact hides old local reminder content');

      const evaluationDefault = await call('gEvaluation.status', scope);
      assert.equal(evaluationDefault.ok, true, JSON.stringify(evaluationDefault));
      assert.equal(evaluationDefault.evaluationPolicy.enabled, false);
      const positive = {
        enabled: true,
        behaviors: [{ behavior: 'proactive-greeting', direction: 'positive', magnitude: 2, exceptions: ['late-night'] }],
      };
      const evaluationPreview = await call('gEvaluation.policyPreview', { ...scope, policy: positive });
      assert.equal(evaluationPreview.ok, true, JSON.stringify(evaluationPreview));
      assert.equal(evaluationPreview.preview.neutralDefault, true);
      assert.equal((await call('gEvaluation.status', scope)).evaluationPolicy.enabled, false, 'evaluation preview changes nothing');
      const evaluationApplied = await call('gEvaluation.policyApply', {
        ...scope, previewId: evaluationPreview.previewId, confirmationToken: evaluationPreview.confirmationToken, confirm: true,
      });
      assert.equal(evaluationApplied.ok, true, JSON.stringify(evaluationApplied));
      assert.equal((await call('gEvaluation.status', scope)).evaluationPolicy.enabled, true);
      assert.equal((await call('gContact.status', scope)).phase, 'stopped', 'Q501 never changes G permissions');
      const recorded = await call('gEvaluation.record', {
        ...scope, behavior: 'proactive-greeting', assessment: 'positive', magnitude: 2,
        classification: 'voluntary-choice', executionRef: 'host-local-self-test', reasonCode: 'qa',
      });
      assert.equal(recorded.ok, true, JSON.stringify(recorded));
      const revoked = await call('gEvaluation.revoke', { ...scope, confirm: true });
      assert.equal(revoked.ok, true, JSON.stringify(revoked));
      assert.ok(revoked.recordsRetained >= 1);
      const evaluationView = await call('gEvaluation.view', scope);
      assert.equal(evaluationView.policy.enabled, false);
      assert.ok(evaluationView.recentRecords.length >= 1, 'revocation keeps the real execution history');
    } finally { await run.disposeAll(); }
  });
});

test('4.19 Host C dashboard: a UI-created fish (empty fish.workspaceId) is an owner through its active channel', async () => {
  await withTempDir(async (dir) => {
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true });
    const rpcRegistrations = run.rpcRegistrations;
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-c-owner-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      await confirmTestScope(call);
      const snapshot = await call('snapshot');
      const scope = snapshot.diaryContext;
      assert.ok(scope?.workspaceId && scope?.sessionId, JSON.stringify(snapshot.diaryContext));

      // Real UI path: create the individual without a workspaceId. Fish are not
      // owned by workspaces; ownership comes from the active session channel.
      const preview = await call('console.createIndividualPreview', { label: 'UI 创建鱼' });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const created = await call('console.createIndividualApply', {
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      assert.equal(created.ok, true, JSON.stringify(created));
      const fish = created.individual;
      assert.equal(fish.workspaceId, '', 'UI-created fish has no workspace ownership');

      const bindPreview = await call('console.bindChannelPreview', {
        individualId: fish.individualId,
        target: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
      });
      assert.equal(bindPreview.ok, true, JSON.stringify(bindPreview));
      const bound = await call('console.bindChannelApply', { previewId: bindPreview.previewId });
      assert.equal(bound.ok, true, JSON.stringify(bound));

      const overview = await call('mood.overview');
      const workspace = (overview.workspaces ?? []).find((item) => item.id === scope.workspaceId);
      assert.ok(workspace, 'workspace present in mood overview');
      assert.ok((workspace.owners ?? []).some((owner) => owner.individualId === fish.individualId),
        'owner list follows the active channel in this workspace');
      const view = await call('mood.view', { workspaceId: scope.workspaceId, ownerId: fish.individualId });
      assert.equal(view.ok, true, JSON.stringify(view));
      assert.equal(view.ownerId, fish.individualId);
      assert.equal(view.agent?.status, 'missing', 'no Agent ledger until explicitly enabled');
      const agentPreview = await call('mood.preview', {
        workspaceId: scope.workspaceId, ownerId: fish.individualId, action: 'agent-enable', input: {},
      });
      assert.equal(agentPreview.ok, true, JSON.stringify(agentPreview));
      const applied = await call('mood.apply', {
        workspaceId: scope.workspaceId, ownerId: fish.individualId,
        planId: agentPreview.planId, confirmationToken: agentPreview.confirmationToken,
      });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      assert.equal(applied.view.agent?.enabled, true);
      assert.equal(applied.view.ownerId, fish.individualId);
    } finally { await run.disposeAll(); }
  });
});

test('4.19 C Agent apply re-resolves the fish after the Host approval prompt', async () => {
  await withTempDir(async (dir) => {
    let rpcCall = null;
    const approval = {
      async request() {
        // The user takes long enough to rebind the conversation to another fish.
        const preview = await rpcCall('console.bindChannelPreview', {
          individualId: fishB,
          target: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
        });
        assert.equal(preview.ok, true, JSON.stringify(preview));
        const bound = await rpcCall('console.bindChannelApply', { previewId: preview.previewId, reassignConfirmed: true });
        assert.equal(bound.ok, true, JSON.stringify(bound));
        return 'allowed-once';
      },
    };
    let scope = null;
    let fishA = null;
    let fishB = null;
    let rpcRegistrations;
    let run;
    let requestNumber = 0;
    const runRef = await callApply(dir, { withTools: true, withWorkspaceContext: true, approval });
    run = runRef;
    rpcRegistrations = run.rpcRegistrations;
    async function call(method, payload = {}) {
      const response = await rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `host-c-toctou-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    rpcCall = call;
    try {
      await confirmTestScope(call);
      const snapshot = await call('snapshot');
      scope = snapshot.diaryContext;
      const createFish = async (label) => {
        const preview = await call('console.createIndividualPreview', { label });
        assert.equal(preview.ok, true, JSON.stringify(preview));
        const applied = await call('console.createIndividualApply', {
          previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
        });
        assert.equal(applied.ok, true, JSON.stringify(applied));
        return applied.individual.individualId;
      };
      fishA = await createFish('审批前鱼甲');
      fishB = await createFish('审批后鱼乙');
      const bindPreview = await call('console.bindChannelPreview', {
        individualId: fishA, target: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
      });
      const bound = await call('console.bindChannelApply', { previewId: bindPreview.previewId });
      assert.equal(bound.ok, true, JSON.stringify(bound));

      const previewTool = run.registeredTools.find((tool) => tool.name === 'soulheart_mood_agent_preview');
      const applyTool = run.registeredTools.find((tool) => tool.name === 'soulheart_mood_apply');
      assert.ok(previewTool && applyTool);
      const exec = { agent: { session: { id: scope.sessionId } }, callId: 'pa419-c-toctou' };
      const preview = await previewTool.execute({ action: 'enable' }, exec);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.plan.ownerId, fishA);
      const applied = await applyTool.execute({ planId: preview.planId }, exec);
      assert.equal(applied.ok, false, 'the approval-time rebind invalidates the old-fish plan');
      assert.equal(applied.code, 'owner-mismatch');

      const viewB = await call('mood.view', { workspaceId: scope.workspaceId, ownerId: fishB });
      assert.equal(viewB.agent?.status, 'missing', 'the new fish did not inherit the plan');
      const rebindBack = await call('console.bindChannelPreview', {
        individualId: fishA, target: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
      });
      assert.equal(rebindBack.ok, true, JSON.stringify(rebindBack));
      assert.equal((await call('console.bindChannelApply', { previewId: rebindBack.previewId, reassignConfirmed: true })).ok, true);
      const viewA = await call('mood.view', { workspaceId: scope.workspaceId, ownerId: fishA });
      assert.equal(viewA.agent?.status, 'missing', 'no Agent ledger was created for the old fish');
    } finally { await run.disposeAll(); }
  });
});

test('R1 Host RPC keeps two bound fish in one workspace separate for sleep and dreams', async () => {
  await withTempDir(async (dir) => {
    const rows = [{
      id: 'registry-host-ws', path: dir, title: 'host-workspace',
      sessionIds: ['host-session', 'host-session-2'],
    }];
    const run = await callApply(dir, { withTools: true, withWorkspaceContext: true, registryRows: rows });
    try {
      const call = async (method, payload = {}) => {
        const response = await run.rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `r1-sleep-${Math.random()}`, payload: { method, payload } }),
        }));
        const envelope = await response.json();
        assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
        return envelope.result.value;
      };
      await confirmTestScope(call);
      const base = (await call('snapshot')).diaryContext;
      const W = base.workspaceId;
      const S1 = 'host-session';
      const S2 = 'host-session-2';
      const confirm = async (sessionId) => {
        const confirmed = await call('scope.confirm', { workspaceId: W, sessionId });
        assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
      };
      const scope1 = { workspaceId: W, sessionId: S1, contextAudience: 'owner' };
      const scope2 = { workspaceId: W, sessionId: S2, contextAudience: 'owner' };
      await confirm(S2);
      await bindTestFish(call, scope1, 'R1 B 睡眠甲');
      await confirm(S2);
      await bindTestFish(call, scope2, 'R1 B 睡眠乙');
      const commitSleep = async (scope, action, input = {}) => {
        await confirm(scope.sessionId);
        const preview = await call('sleep.preview', { ...scope, action, input });
        assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
        const applied = await call('sleep.apply', {
          ...scope, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
        });
        assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
        return applied;
      };
      await commitSleep(scope1, 'start-sleep', { timeZone: 'Asia/Shanghai' });
      await commitSleep(scope2, 'start-sleep', { timeZone: 'Asia/Shanghai' });
      await commitSleep(scope1, 'save-dream', { text: 'R1_HOST_SLEEP_A_DREAM' });
      await commitSleep(scope2, 'save-dream', { text: 'R1_HOST_SLEEP_B_DREAM' });
      await commitSleep(scope2, 'wake-sleep', {});
      await confirm(S1);
      const viewA = await call('sleep.view', scope1);
      await confirm(S2);
      const viewB = await call('sleep.view', scope2);
      assert.equal(viewA.ok, true, JSON.stringify(viewA));
      assert.equal(viewB.ok, true, JSON.stringify(viewB));
      assert.equal(viewA.ownerId !== viewB.ownerId, true);
      assert.equal(viewA.currentSession?.status, 'open');
      assert.equal(viewB.currentSession, null);
      assert.equal(viewB.sessions.some((session) => session.status === 'closed' && session.originSessionId === S2), true);
      assert.equal(JSON.stringify(viewA).includes('R1_HOST_SLEEP_A_DREAM'), true);
      assert.equal(JSON.stringify(viewA).includes('R1_HOST_SLEEP_B_DREAM'), false);
      assert.equal(JSON.stringify(viewB).includes('R1_HOST_SLEEP_B_DREAM'), true);
      assert.equal(JSON.stringify(viewB).includes('R1_HOST_SLEEP_A_DREAM'), false);
    } finally { await run.disposeAll(); }
  });
});
