import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoulheartAgentTools } from '../src/host/agent-tools.js';

const VIEW = {
  ok: true, phase: 'off', reason: 'not-authorized',
  config: {
    status: 'valid', revision: 'rev-1', timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    previewIntervalMinutes: 60, previewAnchorLocalTime: '22:30',
  },
  sessions: [{ id: 'session-from-host', live: true, persisted: false }],
  dynamic: {
    plan: {
      baseMinutes: 60, minMinutes: 40, maxMinutes: 90, randomMaxMinutes: 10,
      routineOffsetMinutes: 0, personaOffsetMinutes: 0,
      stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' },
      pauseDuringSleep: true,
    },
  },
};

function makeFixture() {
  const approvals = [];
  const calls = [];
  let approvalOutcome = 'rejected';
  const ctx = {
    get(name) {
      return name === 'approval'
        ? { request: async (request) => { approvals.push(request); return approvalOutcome; } }
        : undefined;
    },
  };
  const heartbeatService = {
    viewState: async () => ({ ...VIEW }),
    authorize: async (input) => { calls.push(['authorize', input]); return { ok: true }; },
    pause: async (input) => { calls.push(['pause', input]); return { ok: true }; },
    resume: async (input) => { calls.push(['resume', input]); return { ok: true }; },
    cancel: async (input) => { calls.push(['cancel', input]); return { ok: true }; },
    previewDynamic: async (input) => { calls.push(['previewDynamic', input]); return { ok: true, previewId: 'preview-1', confirmationToken: 'tok-1' }; },
    saveDynamicPlan: async (input) => { calls.push(['saveDynamicPlan', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    authorizeDynamic: async (input) => { calls.push(['authorizeDynamic', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    undoDynamicPlan: async (input) => { calls.push(['undoDynamicPlan', input]); return { ok: true }; },
    previewDynamicOneShot: async (input) => { calls.push(['previewDynamicOneShot', input]); return { ok: true, proposalId: 'proposal-1', confirmationToken: 'tok-2' }; },
    acceptDynamicOneShot: async (input) => { calls.push(['acceptDynamicOneShot', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    rejectDynamicOneShot: async (input) => { calls.push(['rejectDynamicOneShot', input]); return { ok: true, rejected: true }; },
    closeDynamicOneShot: async (input) => { calls.push(['closeDynamicOneShot', input]); return input.confirmation ? { ok: true, closed: true, outcome: 'closed' } : { ok: false, code: 'confirmation-required' }; },
  };
  const tools = createSoulheartAgentTools({ ctx, setupService: {}, heartbeatService });
  const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
  return { approvals, calls, ctx, heartbeatService, byName, setOutcome: (value) => { approvalOutcome = value; } };
}

test('heartbeat Agent tools use the trusted execution session and never accept a model-supplied identity or approval', async () => {
  const f = makeFixture();
  for (const name of [
    'soulheart_heartbeat_status', 'soulheart_heartbeat_authorize', 'soulheart_heartbeat_pause',
    'soulheart_heartbeat_resume', 'soulheart_heartbeat_cancel',
  ]) assert.equal(Boolean(f.byName[name]), true, name);
  assert.equal(f.byName.soulheart_heartbeat_authorize.parameters.properties.sessionId, undefined,
    'the model cannot choose the bound session');
  assert.equal((await f.byName.soulheart_heartbeat_status.execute({}, {})).code, 'session-context-unavailable');
  assert.equal((await f.byName.soulheart_heartbeat_status.execute({}, { agent: { session: { id: 'session-from-host' } } })).phase, 'off');
  assert.equal(f.approvals.length, 0);

  const noSession = await f.byName.soulheart_heartbeat_authorize.execute({ intervalMinutes: 60 }, {});
  assert.equal(noSession.code, 'session-context-unavailable');
  assert.equal(f.approvals.length, 0);

  const exec = { agent: { session: { id: 'session-from-host' } }, callId: 'call-hb', signal: new AbortController().signal };
  const denied = await f.byName.soulheart_heartbeat_authorize.execute({ intervalMinutes: 60, sessionId: 'attacker-session' }, exec);
  assert.equal(denied.code, 'approval-not-granted');
  assert.equal(f.calls.length, 0, 'rejected host approval never reaches the service');
  assert.equal(f.approvals.at(-1).toolName, 'soulheart_heartbeat_authorize');
  assert.equal(f.approvals.at(-1).agent, exec.agent);
  assert.match(f.approvals.at(-1).displayReason.zh, /当前会话 session-from-host/);
  assert.match(f.approvals.at(-1).displayReason.zh, /23:00.*07:00/);
  assert.match(f.approvals.at(-1).displayReason.zh, /每 60 分钟/);
  assert.match(f.approvals.at(-1).displayReason.zh, /配置修订 rev-1/);
  assert.match(f.approvals.at(-1).displayReason.zh, /配置变更或会话失效会暂停/);
  assert.match(f.approvals.at(-1).displayReason.zh, /不发送消息.*不唤醒 Agent.*不调用模型.*不创建 DSH 调度任务/);
  assert.match(f.approvals.at(-1).displayReason.zh, /取消先撤销授权再清理计时器/);

  f.setOutcome('allowed-once');
  const allowed = await f.byName.soulheart_heartbeat_authorize.execute({ intervalMinutes: 45, sessionId: 'attacker-session' }, exec);
  assert.equal(allowed.ok, true);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0][0], 'authorize');
  assert.equal(f.calls[0][1].sessionId, 'session-from-host');
  assert.equal(f.calls[0][1].intervalMinutes, 45);
  assert.deepEqual(f.calls[0][1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });

  for (const method of ['pause', 'resume', 'cancel']) {
    f.setOutcome('rejected');
    const before = f.calls.length;
    const no = await f.byName[`soulheart_heartbeat_${method}`].execute({}, exec);
    assert.equal(no.code, 'approval-not-granted');
    assert.equal(f.calls.length, before);
    f.setOutcome('allowed-once');
    const yes = await f.byName[`soulheart_heartbeat_${method}`].execute({}, exec);
    assert.equal(yes.ok, true);
    assert.equal(f.calls.at(-1)[0], method);
    assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });
  }
});

test('heartbeat pause description limits the action to the A heartbeat, not the routine or other services', async () => {
  const f = makeFixture();
  f.setOutcome('allowed-once');
  const exec = { agent: { session: { id: 'session-from-host' } }, callId: 'call-hb2' };
  await f.byName.soulheart_heartbeat_pause.execute({}, exec);
  const zh = f.approvals.at(-1).displayReason.zh;
  assert.match(zh, /只暂停 A 内部心跳/);
  assert.match(zh, /保留作息配置和当前授权/);
  assert.match(zh, /不停止其他服务/);
});

test('dynamic heartbeat Agent tools preview without approval; save/authorize/undo require separate Host approval and use the trusted session', async () => {
  const f = makeFixture();
  const exec = { agent: { session: { id: 'session-from-host' } }, callId: 'call-dyn' };
  const preview = await f.byName.soulheart_heartbeat_dynamic_preview.execute({ baseMinutes: 60, minMinutes: 40, maxMinutes: 90 }, exec);
  assert.equal(preview.ok, true);
  assert.equal(f.approvals.length, 0);
  assert.equal(f.calls.at(-1)[0], 'previewDynamic');
  assert.equal(f.calls.at(-1)[1].baseMinutes, 60);
  assert.equal(f.byName.soulheart_heartbeat_dynamic_authorize.parameters.properties.sessionId, undefined);

  f.setOutcome('rejected');
  const deniedSave = await f.byName.soulheart_heartbeat_dynamic_save.execute({ previewId: 'preview-1', confirmationToken: 'tok-1' }, exec);
  assert.equal(deniedSave.code, 'approval-not-granted');
  assert.equal(f.calls.at(-1)[0], 'previewDynamic');
  f.setOutcome('allowed-once');
  const saved = await f.byName.soulheart_heartbeat_dynamic_save.execute({ previewId: 'preview-1', confirmationToken: 'tok-1' }, exec);
  assert.equal(saved.ok, true);
  assert.equal(f.calls.at(-1)[0], 'saveDynamicPlan');
  assert.equal(f.calls.at(-1)[1].previewId, 'preview-1');
  assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });

  f.setOutcome('rejected');
  const deniedAuth = await f.byName.soulheart_heartbeat_dynamic_authorize.execute({ planRevision: 1, sessionId: 'attacker' }, exec);
  assert.equal(deniedAuth.code, 'approval-not-granted');
  f.setOutcome('allowed-once');
  const authorized = await f.byName.soulheart_heartbeat_dynamic_authorize.execute({ planRevision: 1, sessionId: 'attacker' }, exec);
  assert.equal(authorized.ok, true);
  assert.equal(f.calls.at(-1)[0], 'authorizeDynamic');
  assert.equal(f.calls.at(-1)[1].sessionId, 'session-from-host');
  assert.equal(f.calls.at(-1)[1].planRevision, 1);
  assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });
  assert.match(f.approvals.at(-1).displayReason.zh, /当前会话 session-from-host/);
  assert.match(f.approvals.at(-1).displayReason.zh, /只产生内部节律事件/);

  const undone = await f.byName.soulheart_heartbeat_dynamic_undo.execute({}, exec);
  assert.equal(undone.ok, true);
  assert.equal(f.calls.at(-1)[0], 'undoDynamicPlan');
  assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });
});

test('one-shot heartbeat Agent tools: preview/reject need no approval; accepting once requires a separate Host approval and carries the proposal token', async () => {
  const f = makeFixture();
  const exec = { agent: { session: { id: 'session-from-host' } }, callId: 'call-oneshot' };
  const proposal = await f.byName.soulheart_heartbeat_dynamic_one_shot_preview.execute({ deltaMinutes: 15, expiresInMinutes: 180 }, exec);
  assert.equal(proposal.ok, true);
  assert.equal(f.approvals.length, 0);
  assert.equal(f.byName.soulheart_heartbeat_dynamic_one_shot_accept.parameters.properties.sessionId, undefined);
  assert.equal(f.calls.at(-1)[0], 'previewDynamicOneShot');
  assert.equal(f.calls.at(-1)[1].deltaMinutes, 15);
  f.setOutcome('rejected');
  const denied = await f.byName.soulheart_heartbeat_dynamic_one_shot_accept.execute({ proposalId: 'proposal-1', confirmationToken: 'tok-2' }, exec);
  assert.equal(denied.code, 'approval-not-granted');
  assert.equal(f.calls.at(-1)[0], 'previewDynamicOneShot');
  f.setOutcome('allowed-once');
  const accepted = await f.byName.soulheart_heartbeat_dynamic_one_shot_accept.execute({ proposalId: 'proposal-1', confirmationToken: 'tok-2' }, exec);
  assert.equal(accepted.ok, true);
  assert.equal(f.calls.at(-1)[0], 'acceptDynamicOneShot');
  assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });
  assert.equal(f.calls.at(-1)[1].proposalId, 'proposal-1');
  assert.equal(f.calls.at(-1)[1].confirmationToken, 'tok-2');
  assert.match(f.approvals.at(-1).displayReason.zh, /一次性动态心跳调整/);
  const beforeReject = f.approvals.length;
  const rejected = await f.byName.soulheart_heartbeat_dynamic_one_shot_reject.execute({ proposalId: 'proposal-1' }, exec);
  assert.equal(rejected.ok, true);
  assert.equal(f.approvals.length, beforeReject);
  assert.equal(f.calls.at(-1)[0], 'rejectDynamicOneShot');
  const beforeClose = f.approvals.length;
  f.setOutcome('rejected');
  const closeDenied = await f.byName.soulheart_heartbeat_dynamic_one_shot_close.execute({}, exec);
  assert.equal(closeDenied.code, 'approval-not-granted');
  assert.equal(f.approvals.length, beforeClose + 1);
  assert.equal(f.calls.at(-1)[0], 'rejectDynamicOneShot', 'a denied close never reaches the service');
  f.setOutcome('allowed-once');
  const closed = await f.byName.soulheart_heartbeat_dynamic_one_shot_close.execute({}, exec);
  assert.equal(closed.ok, true);
  assert.equal(f.calls.at(-1)[0], 'closeDynamicOneShot');
  assert.deepEqual(f.calls.at(-1)[1].confirmation, { kind: 'host-approval', outcome: 'allowed-once' });
  assert.match(f.approvals.at(-1).displayReason.zh, /关闭这份已接受但尚未使用的一次性心跳调整/);
});
