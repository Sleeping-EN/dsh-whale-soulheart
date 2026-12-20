import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createSchedulePlanService } from '../src/host/schedule-plan-service.js';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-schedule-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function harness(dir) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let planned = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const schedule = createSchedulePlanService({ dataService, now, makeId: () => `schedule-${++planned}` });
  const made = await dataService.initialize({
    path: file, confirm: true, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-12-20T12:00:00.000Z',
  });
  assert.equal(made.ok, true);
  return { dir, file, settingsPath, ctx, stateService, dataService, schedule, advance: (ms) => { tick += ms; } };
}

async function writeExtendedState(h, overrides = {}) {
  const text = JSON.stringify({
    schema_version: 1,
    date: '2026-12-20',
    sleep_at: '23:00',
    wake_at: '07:00',
    last_speak: '2026-12-20T12:00:00.000Z',
    mood: '原始心情',
    custom_field: { keep: 'yes', list: [1, 2, 3] },
    ...overrides,
  }, null, 2) + '\n';
  await fsp.writeFile(h.file, text, 'utf8');
  return text;
}

test('schedule preview is read-only; allowed apply preserves unknown fields and undo restores exact original text', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await writeExtendedState(h);
    const preview = await h.schedule.previewSchedule({ sleep_at: '22:30', wake_at: '06:45' });
    assert.equal(preview.ok, true);
    assert.equal(preview.plan.kind, 'update-schedule');
    assert.deepEqual(preview.plan.before, { sleep_at: '23:00', wake_at: '07:00' });
    assert.deepEqual(preview.plan.after, { sleep_at: '22:30', wake_at: '06:45' });
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    assert.equal(preview.plan.requiresApproval, true);

    const denied = await h.schedule.applyPlan(preview.plan.planId, { approvalOutcome: 'rejected' });
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);

    const applied = await h.schedule.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, true);
    assert.equal(applied.undoAvailable, true);
    assert.equal(applied.verification.readBack, true);
    const after = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.equal(after.sleep_at, '22:30');
    assert.equal(after.wake_at, '06:45');
    assert.equal(after.mood, '原始心情');
    assert.deepEqual(after.custom_field, { keep: 'yes', list: [1, 2, 3] });
    const verified = await h.schedule.verifyPlan(preview.plan.planId);
    assert.equal(verified.ok, true);
    assert.equal(verified.verified, true);

    const undone = await h.schedule.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(undone.ok, true);
    assert.equal(undone.undone, true);
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    assert.equal((await h.dataService.snapshot()).state.status, 'ok');
    assert.equal((await h.dataService.snapshot()).state.data.sleep_at, '23:00');
    assert.equal((await h.schedule.undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, false);
  });
});

test('schedule rejects invalid or no-change input, expires, fails stale applies, and conflicts after later edits', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await writeExtendedState(h);
    assert.equal((await h.schedule.previewSchedule({ sleep_at: '99:00' })).code, 'invalid-state');
    assert.equal((await h.schedule.previewSchedule({})).code, 'no-change');
    assert.equal((await h.schedule.previewSchedule({ sleep_at: '23:00' })).code, 'no-change');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);

    const expired = await h.schedule.previewSchedule({ sleep_at: '22:00' });
    h.advance(10 * 60 * 1000);
    const expiry = await h.schedule.applyPlan(expired.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(expiry.code, 'plan-expired');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);

    const stale = await h.schedule.previewSchedule({ sleep_at: '22:00' });
    const externallyChanged = JSON.parse(original);
    externallyChanged.mood = '外部修改';
    await fsp.writeFile(h.file, `${JSON.stringify(externallyChanged, null, 2)}\n`, 'utf8');
    const staleResult = await h.schedule.applyPlan(stale.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(staleResult.code, 'stale-plan');

    const live = await h.schedule.previewSchedule({ sleep_at: '22:00' });
    assert.equal((await h.schedule.applyPlan(live.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const afterApply = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    afterApply.mood = '后来修改';
    await fsp.writeFile(h.file, `${JSON.stringify(afterApply, null, 2)}\n`, 'utf8');
    const conflict = await h.schedule.undoPlan(live.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'state-changed');
    assert.match(await fsp.readFile(h.file, 'utf8'), /后来修改/);
  });
});

test('schedule tools require Host approval and expose only sleep_at/wake_at fields', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    await writeExtendedState(h);
    const approvalCalls = [];
    let outcome = 'rejected';
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvalCalls.push(request); return outcome; } } : undefined; } };
    const tools = createSoulheartAgentTools({ ctx, setupService: {}, scheduleService: h.schedule });
    assert.equal(tools.definitions.length, 9);
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    for (const name of ['soulheart_schedule_apply', 'soulheart_schedule_verify', 'soulheart_schedule_undo']) {
      assert.deepEqual(byName[name].parameters.required, ['planId']);
    }
    assert.equal(Object.hasOwn(byName.soulheart_schedule_preview.parameters.properties, 'path'), false);
    const preview = await byName.soulheart_schedule_preview.execute({ sleep_at: '21:10' }, {});
    assert.equal(preview.ok, true);
    const planId = preview.plan.planId;
    const exec = { agent: { id: 'session-test' }, callId: 'call-2', signal: new AbortController().signal };
    const denied = await byName.soulheart_schedule_apply.execute({ planId }, exec);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(approvalCalls[0].toolName, 'soulheart_schedule_apply');
    assert.match(approvalCalls[0].displayReason.zh, /21:10/);
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), true);
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).sleep_at, '23:00');

    outcome = 'allowed-once';
    const applied = await byName.soulheart_schedule_apply.execute({ planId }, exec);
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, true);
    assert.equal((await byName.soulheart_schedule_verify.execute({ planId }, {})).verified, true);
    const undone = await byName.soulheart_schedule_undo.execute({ planId }, exec);
    assert.equal(undone.ok, true);
    assert.match(approvalCalls.at(-1).displayReason.zh, /23:00–07:00/);
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).sleep_at, '23:00');
  });
});
