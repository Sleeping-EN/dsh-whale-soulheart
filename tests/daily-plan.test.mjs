import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createDailyPlanService } from '../src/host/daily-plan-service.js';
import { createChangeService } from '../src/host/change-service.js';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-daily-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function harness(dir) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let id = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const daily = createDailyPlanService({ dataService, now, makeId: () => `daily-${++id}` });
  const made = await dataService.initialize({
    path: file, confirm: true, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-12-20T12:00:00.000Z',
  });
  assert.equal(made.ok, true);
  return { dir, file, dataService, daily, changes: createChangeService({ dailyService: daily }) };
}

async function writeDocument(h) {
  const text = JSON.stringify({
    schema_version: 1, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-12-20T12:00:00.000Z', today_plan: '旧计划', pending: ['甲', '乙'],
    mood: 'mood stays', custom_field: { keep: 'yes' },
  }, null, 2) + '\n';
  await fsp.writeFile(h.file, text, 'utf8');
  return text;
}

test('daily-plan preview is read-only; allowed apply keeps unknown fields; verify and undo restore exact original', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await writeDocument(h);
    const preview = await h.daily.previewDailyPlan({ today_plan: '新计划', pending: ['甲', '丙'] });
    assert.equal(preview.ok, true);
    assert.equal(preview.plan.kind, 'update-daily-plan');
    assert.deepEqual(preview.plan.before, { today_plan: '旧计划', pending: ['甲', '乙'] });
    assert.deepEqual(preview.plan.after, { today_plan: '新计划', pending: ['甲', '丙'] });
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    assert.equal(h.changes.list().find((plan) => plan.planId === preview.plan.planId).status, 'previewed');

    const denied = await h.daily.applyPlan(preview.plan.planId, { approvalOutcome: 'rejected' });
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);

    const applied = await h.daily.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal(applied.verification.readBack, true);
    const after = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.equal(after.today_plan, '新计划');
    assert.deepEqual(after.pending, ['甲', '丙']);
    assert.equal(after.mood, 'mood stays');
    assert.deepEqual(after.custom_field, { keep: 'yes' });
    assert.equal((await h.daily.verifyPlan(preview.plan.planId)).verified, true);

    const undone = await h.changes.undo(preview.plan.planId, { confirm: true });
    assert.equal(undone.ok, true);
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    assert.equal((await h.dataService.snapshot()).state.data.today_plan, '旧计划');
  });
});

test('daily-plan rejects invalid and no-change input and only accepts explicit approval for apply', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await writeDocument(h);
    assert.equal((await h.daily.previewDailyPlan({ pending: [1] })).code, 'invalid-state');
    assert.equal((await h.daily.previewDailyPlan({})).code, 'no-change');
    assert.equal((await h.daily.previewDailyPlan({ today_plan: '旧计划', pending: ['甲', '乙'] })).code, 'no-change');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    const preview = await h.daily.previewDailyPlan({ today_plan: '只应用这个' });
    const noApproval = await h.daily.applyPlan(preview.plan.planId, {});
    assert.equal(noApproval.code, 'approval-not-granted');
    assert.equal(await fsp.readFile(h.file, 'utf8'), original);
    assert.equal((await h.daily.previewDailyPlan({ today_plan: '' })).plan.after.today_plan, '');
  });
});

test('daily-plan tools expose string/string[] arguments and route to the approved service', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    await writeDocument(h);
    let outcome = 'allowed-once';
    const approvals = [];
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return outcome; } } : undefined; } };
    const tools = createSoulheartAgentTools({ ctx, setupService: {}, dailyService: h.daily });
    assert.equal(tools.definitions.length, 9);
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    assert.equal(byName.soulheart_daily_preview.parameters.properties.pending.items.type, 'string');
    assert.equal(Object.hasOwn(byName.soulheart_daily_preview.parameters.properties, 'path'), false);
    const preview = await byName.soulheart_daily_preview.execute({ today_plan: '工具计划' }, {});
    assert.equal(preview.ok, true);
    const exec = { agent: { id: 'session-test' }, callId: 'call-daily', signal: new AbortController().signal };
    const applied = await byName.soulheart_daily_apply.execute({ planId: preview.plan.planId }, exec);
    assert.equal(applied.ok, true);
    assert.equal(approvals[0].toolName, 'soulheart_daily_apply');
    assert.match(approvals[0].displayReason.zh, /工具计划/);
    assert.equal((await byName.soulheart_daily_verify.execute({ planId: preview.plan.planId }, {})).verified, true);
    const undone = await byName.soulheart_daily_undo.execute({ planId: preview.plan.planId }, exec);
    assert.equal(undone.ok, true);
    assert.equal(approvals.length, 2);
  });
});
