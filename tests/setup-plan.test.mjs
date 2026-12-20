import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createSetupPlanService } from '../src/host/setup-plan-service.js';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-setup-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function harness(dir) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let planNumber = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const setup = createSetupPlanService({
    dataService, now, makeId: () => `plan-${++planNumber}`,
  });
  return {
    dir, file, settingsPath, ctx, stateService, dataService, setup,
    advance: (ms) => { tick += ms; },
  };
}

test('preview does not write; rejected approval does not write; allowed-once applies and verifies', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const before = await h.dataService.snapshot();
    assert.equal(before.readiness.overall, 'needs-setup');
    const invalid = await h.setup.previewSafeDefault({ sleep_at: '99:99' });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.code, 'invalid-state');
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);

    const preview = await h.setup.previewSafeDefault({ sleep_at: '22:30', wake_at: '06:45' });
    assert.equal(preview.ok, true);
    assert.equal(preview.plan.after.sleep_at, '22:30');
    assert.equal(preview.plan.after.wake_at, '06:45');
    assert.equal(preview.plan.targetPath, h.file);
    assert.equal(preview.plan.requiresApproval, true);
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);
    assert.equal((await h.dataService.snapshot()).state.status, 'unconfigured');

    const denied = await h.setup.applyPlan(preview.plan.planId, { approvalOutcome: 'rejected' });
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);

    const applied = await h.setup.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, true);
    assert.equal(applied.verification.readBack, true);
    const stored = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.equal(stored.sleep_at, '22:30');
    assert.equal(stored.wake_at, '06:45');
    const verified = await h.setup.verifyPlan(preview.plan.planId);
    assert.equal(verified.ok, true);
    assert.equal(verified.verified, true);
    assert.equal(verified.stateStatus, 'ok');
    assert.equal((await h.dataService.snapshot()).readiness.overall, 'ready');
  });
});

test('undo restores a previously configured missing source instead of inventing a new source', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    await fsp.writeFile(h.file, `${JSON.stringify({
      schema_version: 1, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
      last_speak: '2026-12-20T12:00:00.000Z',
    }, null, 2)}\n`, 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    await fsp.rm(h.file);
    const missing = await h.dataService.snapshot();
    assert.equal(missing.state.status, 'missing');
    assert.equal(missing.state.source.basis, 'configured');
    const preview = await h.setup.previewSafeDefault();
    assert.equal(preview.ok, true);
    assert.equal((await h.setup.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const undone = await h.setup.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(undone.ok, true);
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);
    const restored = await h.dataService.snapshot();
    assert.equal(restored.state.status, 'missing');
    assert.equal(restored.state.source.basis, 'configured');
    assert.equal(restored.readiness.overall, 'needs-setup');
  });
});

test('expired and stale plans never write; state changes after apply block undo', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const first = await h.setup.previewSafeDefault();
    h.advance(10 * 60 * 1000);
    const expired = await h.setup.applyPlan(first.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(expired.ok, false);
    assert.equal(expired.code, 'plan-expired');
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);

    const second = await h.setup.previewSafeDefault();
    assert.equal(second.ok, true);
    await fsp.writeFile(h.file, `${JSON.stringify(second.plan.after, null, 2)}\n`, 'utf8');
    const before = await fsp.readFile(h.file, 'utf8');
    const stale = await h.setup.applyPlan(second.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'stale-plan');
    assert.equal(await fsp.readFile(h.file, 'utf8'), before);

    const third = await h.setup.previewSafeDefault();
    assert.equal(third.ok, false);
    assert.equal(third.code, 'setup-not-available');
  });
});

test('undo requires a fresh allowed-once grant, refuses a changed state, and restores unconfigured after a clean undo', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const preview = await h.setup.previewSafeDefault();
    assert.equal((await h.setup.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);

    const changed = { ...preview.plan.after, mood: 'user changed this afterwards' };
    await fsp.writeFile(h.file, `${JSON.stringify(changed, null, 2)}\n`, 'utf8');
    const conflict = await h.setup.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'revision-conflict');
    assert.deepEqual(JSON.parse(await fsp.readFile(h.file, 'utf8')), changed);

    await fsp.writeFile(h.file, `${JSON.stringify(preview.plan.after, null, 2)}\n`, 'utf8');
    const denied = await h.setup.undoPlan(preview.plan.planId, { approvalOutcome: 'rejected' });
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), true);
    const undone = await h.setup.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(undone.ok, true);
    assert.equal(undone.undone, true);
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);
    const after = await h.dataService.snapshot();
    assert.notEqual(after.state.status, 'ok');
    assert.equal(after.readiness.overall, 'needs-setup');
    assert.equal(after.state.source, null);
    const reused = await h.setup.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(reused.ok, false);
  });
});

test('setup tools declare schemas and cannot apply or undo without the host approval service', async () => {
  await withTempDir(async (dir) => {
    const t = await harness(dir);
    let approval = null;
    const approvalCalls = [];
    const ctx = {
      get(name) {
        if (name === 'approval') return approval;
        return undefined;
      },
    };
    const tools = createSoulheartAgentTools({ ctx, setupService: t.setup });
    assert.equal(tools.definitions.length, 5);
    assert.deepEqual(tools.definitions.map((entry) => entry.name), [
      'soulheart_readiness', 'soulheart_setup_preview', 'soulheart_setup_apply',
      'soulheart_setup_verify', 'soulheart_setup_undo',
    ]);
    for (const definition of tools.definitions) {
      assert.equal(definition.parameters.type, 'object');
      assert.equal(definition.output.schema.type, 'object');
      assert.equal(typeof definition.output.render, 'function');
      assert.equal(Array.isArray(definition.output.render({}, { ok: true })), true);
    }
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    const readiness = await byName.soulheart_readiness.execute({}, {});
    assert.equal(readiness.ok, true);
    assert.equal(readiness.readiness.overall, 'needs-setup');

    const preview = await byName.soulheart_setup_preview.execute({ sleep_at: '21:15' }, {});
    assert.equal(preview.ok, true);
    const planId = preview.plan.planId;
    const exec = { agent: { id: 'session-test' }, callId: 'call-1', signal: new AbortController().signal };
    const noApproval = await byName.soulheart_setup_apply.execute({ planId }, exec);
    assert.equal(noApproval.code, 'approval-unavailable');
    assert.equal(await fsp.stat(t.file).then(() => true).catch(() => false), false);

    approval = { request: async (request) => { approvalCalls.push(request); return 'rejected'; } };
    const denied = await byName.soulheart_setup_apply.execute({ planId }, exec);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(approvalCalls.length, 1);
    assert.equal(approvalCalls[0].toolName, 'soulheart_setup_apply');
    assert.equal(approvalCalls[0].agent, exec.agent);
    assert.equal(approvalCalls[0].callId, exec.callId);
    assert.equal(approvalCalls[0].signal, exec.signal);
    assert.match(approvalCalls[0].displayReason.zh, /允许 Soulheart/);
    assert.equal(await fsp.stat(t.file).then(() => true).catch(() => false), false);

    approval = { request: async (request) => { approvalCalls.push(request); return 'allowed-once'; } };
    const applied = await byName.soulheart_setup_apply.execute({ planId }, exec);
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, true);
    const verified = await byName.soulheart_setup_verify.execute({ planId }, {});
    assert.equal(verified.verified, true);
    const undone = await byName.soulheart_setup_undo.execute({ planId }, exec);
    assert.equal(undone.ok, true);
    assert.equal(undone.undone, true);
    assert.equal(approvalCalls.length, 3);
    assert.equal(approvalCalls[2].toolName, 'soulheart_setup_undo');
    assert.equal(await fsp.stat(t.file).then(() => true).catch(() => false), false);
  });
});
