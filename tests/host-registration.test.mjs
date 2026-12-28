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

async function callApply(dir, { withTools, existingHeartbeat = false, withWorkspaceContext = false }) {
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
  const registryRow = { id: 'registry-host-ws', path: dir, title: 'host-workspace', sessionIds: ['host-session'] };
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: dir };
      if (name === 'soulheartHeartbeat' && existingHeartbeat) return { viewState: async () => ({ phase: 'active' }) };
      if (name === 'workspaceRegistry' && withWorkspaceContext) return {
        list: () => [registryRow],
        resolveByPath: async (target) => { try { return path.resolve(target) === path.resolve(dir) ? registryRow : undefined; } catch { return undefined; } },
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
      registeredTools, stats, cleanups, rpcRegistrations,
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
      'soulheart_j_knowledge_list_scopes', 'soulheart_j_knowledge_search',
      'soulheart_j_knowledge_get', 'soulheart_j_knowledge_verify',
      'soulheart_j_learning_propose',
      'soulheart_life_wish_propose',
      'soulheart_continuity_view', 'soulheart_continuity_propose_growth',
      'soulheart_continuity_revise_growth', 'soulheart_continuity_withdraw_growth',
      'soulheart_continuity_propose_mark', 'soulheart_continuity_subjective_feedback',
      'soulheart_propose_integration', 'soulheart_withdraw_integration_proposal',
      'soulheart_dayplan_list', 'soulheart_dayplan_propose', 'soulheart_anniversary_propose',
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
    assert.equal(run.stats.toolDisposals, 68);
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
    const diaryContext = (await call('snapshot')).diaryContext;
    assert.ok(diaryContext?.workspaceId && diaryContext?.sessionId, 'host must issue a workspace/session diary context');
    const diaryScope = { ...diaryContext, contextAudience: 'owner' };
    const missingScope = await call('diary.view', { contextAudience: 'owner' });
    assert.equal(missingScope.ok, false);
    assert.equal(missingScope.code, 'diary-scope-required');
    const forgedScope = await call('diary.view', { ...diaryScope, workspaceId: 'not-a-host-workspace' });
    assert.equal(forgedScope.ok, false);
    assert.equal(forgedScope.code, 'diary-scope-denied');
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
    await run.disposeAll();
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
    const snapshot0 = await call('snapshot');
    assert.equal(snapshot0.gProactive.ok, true);
    assert.equal(snapshot0.gProactive.phase, 'off');
    assert.equal(snapshot0.moduleStatus.G.capabilityStage, 'partial');
    assert.equal(snapshot0.moduleStatus.G.authorization, 'off');
    assert.equal(snapshot0.gProactive.reminders.length, 0);
    const diaryContext = snapshot0.diaryContext;
    const scope = { ...diaryContext, contextAudience: 'owner' };
    assert.equal((await call('g.view', { contextAudience: 'owner' })).code, 'diary-scope-required');
    assert.equal((await call('g.view', { ...scope, workspaceId: 'not-a-host-workspace' })).code, 'diary-scope-denied');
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

test('4.10 Host RPC: life scope is Host-derived, presets preview without granting, confirmation applies and pause/resume/cancel are explicit', async () => {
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
      const snapshot = await call('snapshot');
      assert.ok(snapshot.autonomousLife?.ok, 'snapshot exposes autonomousLife');
      assert.equal(snapshot.autonomousLife.phase, 'off');
      assert.ok(snapshot.diaryContext?.workspaceId && snapshot.diaryContext?.sessionId);
      const scope = { ...snapshot.diaryContext, contextAudience: 'owner' };
      assert.equal((await call('life.view', { scope })).ok, true);
      assert.equal((await call('life.policyPreview', { preset: 'explore' })).code, 'life-scope-required');
      assert.equal((await call('life.policyPreview', { scope: { ...scope, workspaceId: 'not-a-host-workspace' }, preset: 'explore' })).code, 'diary-scope-denied');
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

test('4.11 Host RPC: continuity scope is Host-derived; baseline, snapshot, apply, synthetic compare and rollback work through the page channel', async () => {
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
      const snapshot = await call('snapshot');
      assert.ok(snapshot.diaryContext?.workspaceId && snapshot.diaryContext?.sessionId);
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
      assert.equal(denied.code, 'diary-scope-denied');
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
