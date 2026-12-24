import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { createSoulheartMoodTools } from '../src/host/c-mood-tools.js';

const BASE = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };

async function fixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-mood-tools-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const workspace = makeWorkspaceIdentity(dir, 'C tools workspace');
  const clock = { now: Date.parse('2026-12-24T12:00:00.000Z') };
  const service = createCMoodService({ dataRoot: path.join(dir, 'state'), now: () => clock.now });
  const workspaces = {
    async list() { return [workspace]; },
    async defaultWorkspace() { return workspace; },
    async getById(id) { return id === workspace.id ? workspace : null; },
    async forSession(session) { return session?.id === 'session-main' ? workspace : null; },
  };
  const approvals = [];
  let outcome = 'rejected';
  const ctx = {
    get(name) {
      return name === 'approval'
        ? { request: async (request) => { approvals.push(request); return outcome; } }
        : undefined;
    },
  };
  const tools = createSoulheartMoodTools({ ctx, moodService: service, moodWorkspaces: workspaces });
  const byName = Object.fromEntries(tools.definitions.map((definition) => [definition.name, definition]));
  const exec = { agent: { id: 'agent-1', session: { id: 'session-main' } }, callId: 'call-c-mood', signal: new AbortController().signal };
  return { dir, workspace, service, tools, byName, exec, approvals, setOutcome: (next) => { outcome = next; } };
}

test('C tools never accept model-supplied confirmation, workspace or identity; approval is the only grant', async (t) => {
  const f = await fixture(t);
  for (const name of ['soulheart_mood_user_preview', 'soulheart_mood_agent_preview', 'soulheart_mood_apply', 'soulheart_mood_purge_apply', 'soulheart_mood_record_agent_event', 'soulheart_mood_view']) {
    const def = f.byName[name];
    assert.ok(def, name);
    const props = JSON.stringify(def.parameters);
    for (const forbidden of ['workspaceId', 'workspaceRoot', 'path', 'confirm', 'confirmationToken', 'approvalOutcome', 'authorized']) {
      assert.equal(props.includes(`"${forbidden}"`), false, `${name} exposes ${forbidden}`);
    }
  }
  const preview = await f.byName.soulheart_mood_user_preview.execute({ action: 'add', ...BASE, confirm: true, confirmationToken: 'made-up' }, f.exec);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.confirmationToken, undefined);
  assert.equal(f.approvals.length, 0);
  const before = await f.service.view(f.workspace);
  assert.equal(before.user.records.length, 0);
  const denied = await f.byName.soulheart_mood_apply.execute({ planId: preview.planId, confirm: true, approvalOutcome: 'allowed-once' }, f.exec);
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'approval-not-granted');
  assert.equal(f.approvals.length, 1);
  assert.equal(f.approvals[0].toolName, 'soulheart_mood_apply');
  assert.equal(f.approvals[0].agent, f.exec.agent);
  assert.match(f.approvals[0].displayReason.zh, /应用这条 Soulheart C 心情变更/);
  assert.equal((await f.service.view(f.workspace)).user.records.length, 0);
  assert.equal((await f.byName.soulheart_mood_view.execute({}, f.exec)).ok, true);

  f.setOutcome('allowed-once');
  const applied = await f.byName.soulheart_mood_apply.execute({ planId: preview.planId }, f.exec);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.view.user.records.length, 1);
  assert.equal(applied.view.user.records[0].text, '有点紧张');
  const again = await f.byName.soulheart_mood_apply.execute({ planId: preview.planId }, f.exec);
  assert.equal(again.ok, false);
  assert.equal(again.code, 'plan-not-found');

  const noSession = await f.byName.soulheart_mood_view.execute({}, {});
  assert.equal(noSession.ok, false);
  assert.equal(noSession.code, 'workspace-unavailable');
  const wrongSession = await f.byName.soulheart_mood_user_preview.execute({ action: 'add', ...BASE, text: '别处' }, { agent: { session: { id: 'other' } } });
  assert.equal(wrongSession.code, 'workspace-unavailable');
});

test('C purge uses a separate Host approval and normal apply refuses a purge plan', async (t) => {
  const f = await fixture(t);
  f.setOutcome('allowed-once');
  const add = await f.byName.soulheart_mood_user_preview.execute({ action: 'add', ...BASE }, f.exec);
  const added = await f.byName.soulheart_mood_apply.execute({ planId: add.planId }, f.exec);
  assert.equal(added.ok, true, JSON.stringify(added));
  const recordId = added.view.user.records[0].id;
  const purge = await f.byName.soulheart_mood_user_preview.execute({ action: 'purge', recordId }, f.exec);
  assert.equal(purge.ok, true);
  assert.equal(purge.plan.requiresHardDelete, true);
  const wrongTool = await f.byName.soulheart_mood_apply.execute({ planId: purge.planId }, f.exec);
  assert.equal(wrongTool.ok, false);
  assert.equal(wrongTool.code, 'separate-confirmation-required');
  assert.equal((await f.service.view(f.workspace)).user.records.length, 1);
  const applied = await f.byName.soulheart_mood_purge_apply.execute({ planId: purge.planId }, f.exec);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.view.user.records.length, 0);
  assert.match(f.approvals.at(-1).displayReason.zh, /永久删除.*不可撤销/);
  assert.match(f.approvals.at(-1).toolName, /purge/);
});

test('C Agent event tool requires enabled state and uses trusted session; default off and settings/host approval still work', async (t) => {
  const f = await fixture(t);
  const event = { summary: '做成了一件小事', appraisal: '有一点满足', impact: { valence: 20, energy: -10, tension: 10 } };
  const before = await f.byName.soulheart_mood_record_agent_event.execute(event, f.exec);
  assert.equal(before.ok, false);
  assert.equal(before.code, 'agent-not-initialized');
  assert.equal(f.approvals.length, 0);

  f.setOutcome('allowed-once');
  const enable = await f.byName.soulheart_mood_agent_preview.execute({ action: 'enable' }, f.exec);
  assert.equal(enable.ok, true);
  assert.equal(enable.confirmationToken, undefined);
  assert.equal((await f.service.view(f.workspace)).agent.enabled, false);
  const enabled = await f.byName.soulheart_mood_apply.execute({ planId: enable.planId }, f.exec);
  assert.equal(enabled.ok, true, JSON.stringify(enabled));
  assert.equal(enabled.view.agent.enabled, true);
  const recorded = await f.byName.soulheart_mood_record_agent_event.execute(event, f.exec);
  assert.equal(recorded.ok, true, JSON.stringify(recorded));
  assert.equal(recorded.event.source.kind, 'agent_self_appraisal');
  assert.equal(recorded.event.source.session_id, 'session-main');
  assert.deepEqual(recorded.view.agent.derived.state, { valence: 70, energy: 40, tension: 60 });
  const view = await f.byName.soulheart_mood_view.execute({}, f.exec);
  assert.equal(view.ok, true);
  assert.equal(view.view.agent.derived.contributions.length, 1);

  const noEnable = await f.service.previewAction(f.workspace, 'agent-disable', {}, { entry: 'dashboard' });
  const off = await f.service.applyPlanFromDashboard(noEnable.planId, { workspace: f.workspace, confirmationToken: noEnable.confirmationToken });
  assert.equal(off.ok, true);
  const denied = await f.byName.soulheart_mood_record_agent_event.execute(event, f.exec);
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'agent-disabled');
});
