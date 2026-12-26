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

async function callApply(dir, { withTools, existingHeartbeat = false }) {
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
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: dir };
      if (name === 'soulheartHeartbeat' && existingHeartbeat) return { viewState: async () => ({ phase: 'active' }) };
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

test('Host apply registers the forty-four mood, setup, schedule, daily-plan, routine, heartbeat and persona tools and disposes them', async () => {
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
    assert.equal(snapshot.result.value.moduleStatus.H.capabilityStage, 'research');
    assert.equal(snapshot.result.value.moduleStatus.I.capabilityStage, 'implemented');
    assert.equal(snapshot.result.value.moduleStatus.I.runtime, 'empty');
    assert.equal(snapshot.result.value.personaSummary.ok, true);
    assert.equal(snapshot.result.value.console, null);
    assert.equal(await fsp.stat(path.join(dir, 'rhythm.json')).then(() => true).catch(() => false), false);
    assert.equal(await fsp.stat(path.join(dir, 'settings.json')).then(() => true).catch(() => false), false);
    await run.disposeAll();
    assert.equal(run.stats.toolDisposals, 44);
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
