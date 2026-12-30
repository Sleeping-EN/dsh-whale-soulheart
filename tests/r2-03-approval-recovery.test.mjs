import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { approvalFailure, APPROVAL_TOOL_RECOVERY } from '../src/host/approval-recovery.js';
import { createRoutineService } from '../src/host/routine-service.js';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createSoulheartPersonaTools } from '../src/host/persona-tools.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createSoulheartFDiaryTools } from '../src/host/f-diary-tools.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r2-03-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

test('R2-03: approval failure stays neutral, never applied, lists the affected object and a real user entry', () => {
  assert.equal(approvalFailure('soulheart_routine_apply', { outcome: 'allowed-once' }), null);
  for (const outcome of ['rejected', 'cancelled', 'unavailable']) {
    const value = approvalFailure('soulheart_routine_apply', { outcome }, 'plan-1');
    assert.equal(value.ok, false);
    assert.equal(value.code, 'approval-not-granted');
    assert.equal(value.outcome, outcome);
    assert.equal(value.applied, false);
    assert.equal(value.didWrite, false);
    assert.equal(value.retryAutomatically, false);
    assert.equal(value.requiresUserAction, true);
    assert.deepEqual(value.affected, {
      module: 'A', object: 'routine-config', objectZh: 'A2 独立作息配置', id: 'plan-1',
    });
    assert.equal(value.manualEntry.available, true);
    assert.equal(value.manualEntry.requiresFreshApproval, true);
    assert.match(value.manualEntry.whereZh, /作息/);
    assert.equal(value.nextActions.includes('user-must-decide'), true);
    assert.equal(value.nextActions.includes('do-not-retry-automatically'), true);
    assert.match(value.message, /Not applied/);
    assert.match(value.messageZh, /未应用/);
  }
  const rejected = approvalFailure('soulheart_routine_apply', { outcome: 'rejected' });
  assert.match(rejected.message, /session approval policy/);
  assert.match(rejected.messageZh, /不推断具体原因/);
  assert.doesNotMatch(rejected.message, /the user declined|user rejected/i, 'rejection cause is not fabricated');
  const missing = approvalFailure('soulheart_routine_apply', { code: 'approval-unavailable' });
  assert.equal(missing.code, 'approval-unavailable');
  assert.equal(missing.applied, false);
  const scheduled = approvalFailure('soulheart_schedule_apply', { outcome: 'rejected' }, 'plan-2');
  assert.equal(scheduled.manualEntry.available, false);
  assert.match(scheduled.messageZh, /没有独立的 Dashboard 应用入口/);
  assert.equal(scheduled.nextActions.includes('no-manual-apply-entry'), true);
  for (const [name, meta] of Object.entries(APPROVAL_TOOL_RECOVERY)) {
    assert.equal(typeof meta.module, 'string', name);
    assert.equal(typeof meta.object, 'string', name);
    assert.equal(typeof meta.manualEntry?.available, 'boolean', name);
  }
});

test('R2-03 A: rejected approval writes nothing; a granted approval applies once and survives reload', async () => {
  await withTempDir(async (dir) => {
    const configPath = path.join(dir, 'a-routine.json');
    const routineService = createRoutineService({
      dataService: { snapshot: async () => ({ state: { status: 'missing', source: null, data: null } }) },
      configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'),
      now: () => new Date(Date.parse('2026-12-24T01:00:00Z')),
    });
    const approvals = [];
    let outcome = 'rejected';
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return outcome; } } : undefined; } };
    const tools = createSoulheartAgentTools({ ctx, setupService: {}, routineService });
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    const preview = await byName.soulheart_routine_preview.execute({ request: '以后 23 点睡，早上 7 点起', timeZone: 'Asia/Shanghai' }, {});
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const planId = preview.plan.planId;
    const exec = { agent: { id: 'session-a' }, callId: 'call-a', signal: new AbortController().signal };

    const denied = await byName.soulheart_routine_apply.execute({ planId }, exec);
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(denied.applied, false);
    assert.equal(denied.affected.id, planId);
    assert.equal(denied.manualEntry.available, true);
    assert.equal(approvals.length, 1);
    assert.equal(await fsp.stat(configPath).then(() => true).catch(() => false), false, 'rejection writes no A config');

    outcome = 'allowed-once';
    const applied = await byName.soulheart_routine_apply.execute({ planId }, exec);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.verification.readBack, true);
    const text = await fsp.readFile(configPath, 'utf8');
    assert.match(text, /"sleepAt": "23:00"/);
    const second = await byName.soulheart_routine_apply.execute({ planId }, exec);
    assert.equal(second.ok, false, 'the same plan cannot apply twice');
    assert.equal(await fsp.readFile(configPath, 'utf8'), text, 'a refused second apply never rewrites the file');

    const reloaded = createRoutineService({
      dataService: { snapshot: async () => ({ state: { status: 'missing', source: null, data: null } }) },
      configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'),
      now: () => new Date(Date.parse('2026-12-24T01:05:00Z')),
    });
    const view = await reloaded.viewState({});
    assert.equal(view.status, 'valid');
    assert.equal(view.config.sleepAt, '23:00');
    assert.equal(view.config.wakeAt, '07:00');
  });
});

test('R2-03 I: rejected approval keeps the in-memory persona state unchanged; granted applies once and reloads', async () => {
  await withTempDir(async (dir) => {
    const statePath = path.join(dir, 'persona', 'state.json');
    const service = createPersonaService({ statePath, now: () => Date.parse('2026-12-25T00:00:00Z') });
    const approvals = [];
    let outcome = 'rejected';
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return outcome; } } : undefined; } };
    const tools = createSoulheartPersonaTools({
      ctx, personaService: service,
      resolveOwner: async (exec) => ({ ok: true, individualId: 'fish-i', channelKey: 'ws|session-i', channelId: 'ch-i' }),
    });
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    const exec = { agent: { id: 'agent-i', session: { id: 'session-i' } }, callId: 'call-i', signal: new AbortController().signal };
    const preview = await byName.soulheart_persona_preview.execute({ action: 'source-add', label: '口吻', key: 'tone', text: '平时简短。' }, exec);
    assert.equal(preview.ok, true, JSON.stringify(preview));

    const denied = await byName.soulheart_persona_apply.execute({ planId: preview.planId }, exec);
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(denied.applied, false);
    assert.deepEqual(denied.affected, { module: 'I', object: 'persona-config', objectZh: 'I 人设配置', id: preview.planId });
    assert.equal(denied.manualEntry.available, true);
    assert.equal((await service.view('fish-i')).sources.length, 0, 'rejection leaves the in-memory persona state unchanged');
    assert.equal(await fsp.stat(statePath).then(() => true).catch(() => false), false, 'rejection writes no persona state');

    outcome = 'allowed-once';
    const applied = await byName.soulheart_persona_apply.execute({ planId: preview.planId }, exec);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.view.sources.length, 1);
    const again = await byName.soulheart_persona_apply.execute({ planId: preview.planId }, exec);
    assert.equal(again.code, 'plan-not-found', 'the preview is consumed once');
    assert.equal((await service.view('fish-i')).sources.length, 1);

    const reloaded = createPersonaService({ statePath, now: () => Date.parse('2026-12-25T00:05:00Z') });
    const read = await reloaded.view('fish-i');
    assert.equal(read.sources.length, 1);
    assert.equal(read.sources[0].text, '平时简短。');
  });
});

test('R2-03 F: rejected approval writes no diary; granted writes once; reload reads the Host-managed state', async () => {
  await withTempDir(async (dir) => {
    const statePath = path.join(dir, 'f-diary.json');
    const fDiary = createFDiaryService({ statePath });
    const approvals = [];
    let outcome = 'rejected';
    const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return outcome; } } : undefined; } };
    const moodWorkspaces = { forSession: async (session) => session?.id === 'sess-a' ? { id: 'ws-a', title: 'test workspace' } : null };
    const tools = createSoulheartFDiaryTools({ ctx, fDiary, moodWorkspaces });
    const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
    const exec = { agent: { session: { id: 'sess-a' } }, callId: 'call-a' };
    const preview = await byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'observation', body: 'R2 日记合成文本' }, exec);
    assert.equal(preview.ok, true, JSON.stringify(preview));

    const denied = await byName.soulheart_diary_apply.execute({ planId: preview.planId, confirm: true }, exec);
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'approval-not-granted');
    assert.equal(denied.applied, false);
    assert.equal(denied.affected.module, 'F');
    assert.equal(denied.manualEntry.available, true);
    assert.equal((await fDiary.view({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' })).entries.length, 0,
      'rejected approval writes nothing to diary state');
    assert.equal(await fsp.stat(statePath).then(() => true).catch(() => false), false);
    assert.equal(approvals.length, 1);

    outcome = 'allowed-once';
    const applied = await byName.soulheart_diary_apply.execute({ planId: preview.planId }, exec);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.entry.body, 'R2 日记合成文本');
    const second = await byName.soulheart_diary_apply.execute({ planId: preview.planId }, exec);
    assert.equal(second.ok, false, 'a consumed preview cannot apply twice');
    assert.equal((await fDiary.view({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' })).entries.length, 1);

    const reloaded = createFDiaryService({ statePath });
    const read = await reloaded.view({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' });
    assert.equal(read.entries.length, 1);
    assert.equal(read.entries[0].body, 'R2 日记合成文本');
  });
});
