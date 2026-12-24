import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRoutineService } from '../src/host/routine-service.js';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';

const REQUEST = '以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-routine-tools-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

test('A2 routine Agent tools: natural-language preview, approval-gated apply/verify/undo, no scheduling grant', async () => {
  await withTempDir(async (dir) => {
    let tick = Date.parse('2026-12-23T23:15:00+08:00');
    let planned = 0;
    const now = () => new Date(tick);
    const configPath = path.join(dir, 'a-routine.json');
    const dataService = { snapshot: async () => ({ state: { status: 'missing', source: null, data: null } }) };
    const routineService = createRoutineService({
      dataService, configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'), now,
      makeId: () => `tool-routine-${++planned}`,
    });
    const approvalCalls = [];
    let outcome = 'rejected';
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvalCalls.push(request); return outcome; } } : undefined; } };
    const tools = createSoulheartAgentTools({ ctx, setupService: {}, routineService });
    const names = tools.definitions.map((entry) => entry.name);
    for (const name of ['soulheart_routine_preview', 'soulheart_routine_migration_preview', 'soulheart_routine_apply', 'soulheart_routine_verify', 'soulheart_routine_undo']) {
      assert.equal(names.includes(name), true, name);
    }
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    assert.deepEqual(byName.soulheart_routine_preview.parameters.required, ['request']);
    assert.deepEqual(byName.soulheart_routine_migration_preview.parameters.required, ['timeZone']);
    assert.match(byName.soulheart_routine_apply.description, /does not authorize scheduling/i);
    assert.match(byName.soulheart_routine_apply.description, /does not enable a heartbeat/i);

    const preview = await byName.soulheart_routine_preview.execute({ request: REQUEST, timeZone: 'Asia/Shanghai' }, {});
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.plan.source, 'natural-language');
    assert.equal(preview.plan.after.sleepAt, '23:00');
    assert.equal(preview.plan.after.overrides.length, 1);
    assert.equal(preview.plan.preview.nextHeartbeat.atLocal, '2026-12-23T23:30:00');
    assert.equal(preview.plan.grantsSchedulingAuthority, false);
    assert.equal(preview.plan.heartbeatEnabled, false);
    const planId = preview.plan.planId;
    const exec = { agent: { id: 'session-test' }, callId: 'call-routine', signal: new AbortController().signal };

    const denied = await byName.soulheart_routine_apply.execute({ planId }, exec);
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(approvalCalls.length, 1);
    assert.equal(approvalCalls[0].toolName, 'soulheart_routine_apply');
    assert.match(approvalCalls[0].displayReason.zh, /不授予持续调度权限/);
    assert.match(approvalCalls[0].displayReason.zh, /不启用心跳/);
    assert.match(approvalCalls[0].displayReason.zh, /23:00.*07:00/);
    assert.match(approvalCalls[0].displayReason.zh, /Asia\/Shanghai/);
    assert.match(approvalCalls[0].displayReason.zh, /2026-12-24 01:00 → 2026-12-24 09:00/);
    assert.match(approvalCalls[0].displayReason.zh, /预览周期每 60 分钟、预览锚点 22:30/);
    assert.equal(await fsp.stat(configPath).then(() => true).catch(() => false), false);
    assert.equal(preview.plan.requiresApproval, true);

    outcome = 'allowed-once';
    const applied = await byName.soulheart_routine_apply.execute({ planId }, exec);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.verification.readBack, true);
    assert.equal(applied.grantsSchedulingAuthority, false);
    assert.equal(applied.heartbeatEnabled, false);
    assert.equal((await byName.soulheart_routine_verify.execute({ planId }, {})).verified, true);
    const saved = JSON.parse(await fsp.readFile(configPath, 'utf8'));
    assert.equal(saved.sleepAt, '23:00');
    assert.equal(saved.overrides.length, 1);
    const noZone = await byName.soulheart_routine_preview.execute({ request: REQUEST }, {});
    assert.equal(noZone.ok, true, 'with a saved A config, timeZone may be omitted');
    await routineService.cancelPreview(noZone.plan.planId);

    const undone = await byName.soulheart_routine_undo.execute({ planId }, exec);
    assert.equal(undone.ok, true, JSON.stringify(undone));
    assert.equal(undone.undone, true);
    assert.equal(undone.heartbeatEnabled, false);
    assert.match(approvalCalls.at(-1).displayReason.zh, /不会修改 rhythm\.json 或授权调度/);
    assert.match(approvalCalls.at(-1).displayReason.zh, /当前：.*23:00.*07:00.*2026-12-24 01:00 → 2026-12-24 09:00/);
    assert.match(approvalCalls.at(-1).displayReason.zh, /修改前没有 A 配置/);
    assert.equal(await fsp.stat(configPath).then(() => true).catch(() => false), false);

    const missing = await byName.soulheart_routine_preview.execute({ request: REQUEST }, {});
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'invalid-timezone');

    // A later apply must show the previous config, including its old override.
    const baseline = {
      schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '22:30', wakeAt: '06:30',
      overrides: [{
        windowStartDate: '2026-12-24',
        startUtcMs: Date.parse('2026-12-24T23:00:00+08:00'), endUtcMs: Date.parse('2026-12-25T07:00:00+08:00'),
      }],
      preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-22T15:00:00.000Z',
    };
    await fsp.writeFile(configPath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
    const second = await byName.soulheart_routine_preview.execute({ request: REQUEST }, {});
    assert.equal(second.ok, true);
    assert.equal(second.plan.before.exists, true);
    const secondApply = await byName.soulheart_routine_apply.execute({ planId: second.plan.planId }, exec);
    assert.equal(secondApply.ok, true, JSON.stringify(secondApply));
    assert.match(approvalCalls.at(-1).displayReason.zh, /修改前：.*22:30.*06:30.*2026-12-24 23:00 → 2026-12-25 07:00/);
    assert.match(approvalCalls.at(-1).displayReason.zh, /将保存为：.*23:00.*07:00.*2026-12-24 01:00 → 2026-12-24 09:00/);
  });
});

test('A2 migration preview tool requires timeZone and delegates only to the read-only migration preview', async () => {
  await withTempDir(async (dir) => {
    const configPath = path.join(dir, 'a-routine.json');
    const dataService = { snapshot: async () => ({ state: { status: 'ok', source: { path: path.join(dir, 'rhythm.json'), displayPath: 'rhythm.json' }, data: { sleep_at: '22:30', wake_at: '06:30', date: '2026-12-23' } } }) };
    const routineService = createRoutineService({
      dataService, configPath, historyPath: null, makeId: () => 'migration-plan',
      now: () => new Date('2026-12-23T23:15:00+08:00'),
    });
    const tools = createSoulheartAgentTools({ ctx: { get() { return undefined; } }, setupService: {}, routineService });
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    const bad = await byName.soulheart_routine_migration_preview.execute({}, {});
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'invalid-timezone');
    const preview = await byName.soulheart_routine_migration_preview.execute({ timeZone: 'Asia/Shanghai' }, {});
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.plan.kind, 'migrate-rhythm-routine');
    assert.equal(preview.plan.legacy.sourcePath, path.join(dir, 'rhythm.json'));
    assert.equal(await fsp.stat(configPath).then(() => true).catch(() => false), false);
  });
});
