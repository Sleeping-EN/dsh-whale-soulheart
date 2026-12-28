import test from 'node:test';
import assert from 'node:assert/strict';
import {
  G_CONTACT_CHANNEL_DSH, G_CONTACT_CHANNEL_LOCAL, SOULHEART_PROACTIVE_SOURCE_KIND,
  createDshSessionNoticeAdapter, createGChannelRegistry, createLocalReminderCenterAdapter,
} from '../src/host/g-channel-adapters.js';

const SESSION = 'sess-a';
const HOST_WORKSPACE = 'dsh-ws-a';
const TARGET = {
  workspaceId: 'ws-soul-a', hostWorkspaceId: HOST_WORKSPACE, sessionId: SESSION, contextAudience: 'owner',
};

function fakeHost({
  followup = null, flush = true, archive = [], membership = true, workspaceId = HOST_WORKSPACE,
  stat = true, liveAgent = true, liveSession = true, agentError = null, delegationDepth = 0,
  remove = true, flushMode = 'value', workspaceArchived = false, noAgentsGet = false,
} = {}) {
  const calls = { resolve: 0, stat: 0, membership: 0, followup: 0, flush: 0, cancel: 0, session: 0 };
  const messages = [];
  const header = { id: SESSION, delegationDepth };
  const session = { id: SESSION, header, deriveMessages: () => messages.slice(), inbox: null };
  const agent = {
    session,
    inbox: {
      nextTurn: [],
      nextStep: [],
      remove(id) { calls.cancel += 1; return remove; },
    },
    followup(message) {
      calls.followup += 1;
      messages.push(message);
      if (followup) followup(message);
    },
  };
  const services = {
    workspaceRegistry: {
      resolveBySession(id) {
        calls.membership += 1;
        if (!membership || id !== SESSION) return undefined;
        return { id: workspaceId, archived: workspaceArchived };
      },
      archivedSessionIds: archive,
    },
    sessionController: {
      async resolveAgent(id) {
        calls.resolve += 1;
        if (agentError || id !== SESSION) return { error: agentError ?? 'missing' };
        return { agent };
      },
    },
    sessionPersistence: {
      async stat(id) {
        calls.stat += 1;
        return stat && id === SESSION ? { found: true, header } : { found: false };
      },
    },
    agents: noAgentsGet ? undefined : { get: (id) => (liveAgent && id === SESSION ? agent : null) },
    sessions: {
      get(id) { calls.session += 1; return liveSession && id === SESSION ? session : null; },
      async flush() {
        calls.flush += 1;
        if (flushMode === 'throw') throw new Error('flush-error');
        if (flushMode === 'hang') return await new Promise(() => {});
        return flush;
      },
    },
  };
  return { services, calls, messages, session, agent, header };
}

function nativeAdapter(options = {}) {
  return createDshSessionNoticeAdapter({
    services: options.services, sourceKind: SOULHEART_PROACTIVE_SOURCE_KIND,
    createMessageId: options.createMessageId ?? (() => 'msg-0001'),
    ...(options.operationTimeoutMs ? { operationTimeoutMs: options.operationTimeoutMs } : {}),
    ...(options.readback ? { readback: options.readback } : {}),
    ...(options.cancel ? { cancel: options.cancel } : {}),
  });
}

test('native capability is detected from actual Host services, not a version string', async () => {
  const host = fakeHost();
  const adapter = nativeAdapter({ services: host.services });
  const capability = await adapter.describe();
  assert.equal(capability.available, true);
  assert.equal(capability.name, G_CONTACT_CHANNEL_DSH);
  assert.equal(capability.semantics.writes, 'plugin-sourced user-role context/turn-trigger notice');
  assert.equal(capability.semantics.assistantReply, false);
  assert.equal(capability.semantics.wakesAgent, true);
  assert.equal(capability.semantics.pageIndependent, true);
  assert.equal(capability.semantics.readReceipt, false);
  assert.equal(capability.semantics.executionReceipt, false);
  assert.equal(capability.canFlush, true);
  assert.equal(capability.canSubmit, true);
  assert.ok(capability.limitations.some((line) => line.includes('not an assistant reply')));
  assert.equal(capability.cost.kind, 'target-model-turn');

  for (const [mutate, expected] of [
    [(services) => { delete services.workspaceRegistry.resolveBySession; }, 'workspaceRegistry.resolveBySession'],
    [(services) => { delete services.workspaceRegistry.archivedSessionIds; }, 'workspaceRegistry.archivedSessionIds'],
    [(services) => { delete services.sessionController.resolveAgent; }, 'sessionController.resolveAgent'],
    [(services) => { services.sessionPersistence.stat = undefined; services.agents = undefined; services.sessions.get = undefined; }, 'sessionPersistence.stat|agents.get|sessions.get'],
  ]) {
    const broken = fakeHost();
    mutate(broken.services);
    const described = await nativeAdapter({ services: broken.services }).describe();
    assert.equal(described.available, false, expected);
    assert.equal(described.reason, 'required-host-services-unavailable');
    assert.ok(described.missing.includes(expected), `${expected} missing from ${described.missing}`);
  }

  const local = createLocalReminderCenterAdapter();
  const localCapability = await local.describe();
  assert.equal(localCapability.name, G_CONTACT_CHANNEL_LOCAL);
  assert.equal(localCapability.semantics.wakesAgent, false);
  assert.equal(localCapability.semantics.pageVisibleOnly, true);
  assert.equal(localCapability.semantics.assistantReply, false);
});

test('native send uses resolveAgent + followup + flush with a plugin-sourced user-role notice', async () => {
  const host = fakeHost();
  const adapter = nativeAdapter({ services: host.services });
  const result = await adapter.send({ target: TARGET, content: '今天也来打个招呼。', signal: new AbortController().signal });
  assert.equal(result.status, 'inbox-accepted');
  assert.equal(result.channel, G_CONTACT_CHANNEL_DSH);
  assert.equal(result.flushed, true);
  assert.equal(result.messageId, 'msg-0001');
  assert.equal(result.definitelyNotSent, false);
  assert.equal(host.calls.followup, 1);
  assert.equal(host.calls.flush, 1);
  assert.equal(host.calls.resolve, 1);
  assert.ok(host.calls.membership >= 2, 'membership must be checked immediately before send');
  assert.equal(host.calls.stat, 2);
  assert.equal(host.messages.length, 1);
  const message = host.messages[0];
  assert.deepEqual(Object.keys(message).sort(), ['content', 'id', 'role', 'source']);
  assert.equal(message.role, 'user');
  assert.equal(message.content[0].type, 'text');
  assert.equal(message.content[0].text, '今天也来打个招呼。');
  assert.equal(message.source.kind, SOULHEART_PROACTIVE_SOURCE_KIND);
  assert.notEqual(message.source.kind, 'user');
  assert.notEqual(message.source.kind, 'schedule');
  assert.equal('assistant/message' in host.session, false);
});

test('native cold target resolves through sessionController and still delivers once', async () => {
  const host = fakeHost({ liveAgent: false, liveSession: false });
  const adapter = nativeAdapter({ services: host.services });
  const result = await adapter.send({ target: TARGET, content: '冷会话问候。' });
  assert.equal(result.status, 'inbox-accepted');
  assert.equal(host.calls.resolve, 1);
  assert.equal(host.calls.followup, 1);
  assert.equal(host.calls.flush, 1);
});

test('native target validation rejects missing membership, archived sessions, missing/expired targets and delegated sessions before any followup', async () => {
  const cases = [
    [{ membership: false }, 'target-not-in-registered-workspace'],
    [{ workspaceId: 'other-ws' }, 'target-workspace-mismatch'],
    [{ archive: [SESSION] }, 'target-session-archived'],
    [{ workspaceArchived: true }, 'target-workspace-archived'],
    [{ stat: false, liveAgent: false, liveSession: false }, 'target-session-not-found'],
    [{ delegationDepth: 1 }, 'target-session-delegated'],
    [{ agentError: 'gone' }, 'target-agent-unresolved'],
  ];
  for (const [options, expected] of cases) {
    const host = fakeHost(options);
    const adapter = nativeAdapter({ services: host.services });
    const result = await adapter.send({ target: TARGET, content: '不会发送。' });
    assert.equal(result.status, 'failed', expected);
    assert.equal(result.definitelyNotSent, true, expected);
    assert.equal(result.reason, expected);
    assert.equal(result.messageId, null, expected);
    assert.equal(host.calls.followup, 0, expected);
    assert.equal(host.calls.flush, 0, expected);
  }
});

test('native missing services and archive state fail closed without followup', async () => {
  const empty = createDshSessionNoticeAdapter({ services: {} });
  const unavailable = await empty.describe();
  assert.equal(unavailable.available, false);
  assert.equal(unavailable.missing.includes('workspaceRegistry.resolveBySession'), true);
  const result = await empty.send({ target: TARGET, content: '不会发送。' });
  assert.equal(result.status, 'failed');
  assert.equal(result.reason, 'channel-unavailable');
  assert.equal(result.definitelyNotSent, true);

  const host = fakeHost();
  delete host.services.workspaceRegistry.archivedSessionIds;
  const archiveMissing = nativeAdapter({ services: host.services });
  const described = await archiveMissing.describe();
  assert.equal(described.available, false);
  const blocked = await archiveMissing.send({ target: TARGET, content: '不会发送。' });
  assert.equal(blocked.status, 'failed');
  assert.equal(host.calls.followup, 0);
});

test('followup throwing after acceptance is unknown, never a definite failure', async () => {
  const host = fakeHost({ followup: () => { throw new Error('post-accept failure'); } });
  const adapter = nativeAdapter({ services: host.services });
  const result = await adapter.send({ target: TARGET, content: '可能已经入队。' });
  assert.equal(result.status, 'unknown');
  assert.equal(result.definitelyNotSent, false);
  assert.equal(result.messageId, 'msg-0001');
  assert.equal(result.reason, 'followup-threw');
  assert.equal(host.messages.length, 1);
  assert.equal(host.calls.flush, 0);
});

test('flush false/throw/timeout is unknown and missing flush is only submitted', async () => {
  for (const [options, reason] of [
    [{ flush: false }, 'flush-false'],
    [{ flushMode: 'throw' }, 'flush-error'],
    [{ flushMode: 'hang' }, 'flush-timeout'],
  ]) {
    const host = fakeHost(options);
    const adapter = nativeAdapter({
      services: host.services,
      ...(reason === 'flush-timeout' ? { operationTimeoutMs: 20 } : {}),
    });
    const result = await adapter.send({ target: TARGET, content: '回执不明。' });
    assert.equal(result.status, 'unknown', reason);
    assert.equal(result.definitelyNotSent, false, reason);
    assert.equal(result.messageId, 'msg-0001', reason);
    assert.equal(host.calls.followup, 1, reason);
    assert.equal(host.calls.flush, 1, reason);
  }
  const host = fakeHost();
  delete host.services.sessions.flush;
  const adapter = nativeAdapter({ services: host.services });
  const described = await adapter.describe();
  assert.equal(described.available, true);
  assert.equal(described.canFlush, false);
  assert.ok(described.limitations.some((line) => line.includes('sessions.flush')));
  const result = await adapter.send({ target: TARGET, content: '只入队未确认持久化。' });
  assert.equal(result.status, 'submitted');
  assert.equal(result.flushed, null);
  assert.equal(result.definitelyNotSent, false);
  assert.equal(host.calls.followup, 1);
});

test('abort before followup is a definite failure; abort after followup cannot retract the notice', async () => {
  const pre = fakeHost();
  const controller = new AbortController();
  controller.abort();
  const adapter = nativeAdapter({ services: pre.services });
  const blocked = await adapter.send({ target: TARGET, content: '不应发送。', signal: controller.signal });
  assert.equal(blocked.status, 'failed');
  assert.equal(blocked.reason, 'aborted-before-send');
  assert.equal(blocked.definitelyNotSent, true);
  assert.equal(pre.calls.followup, 0);
});

test('readback finds persisted messages/inbox and never invents a result for cold sessions', async () => {
  const host = fakeHost();
  const adapter = nativeAdapter({ services: host.services });
  await adapter.send({ target: TARGET, content: '可回读。' });
  const found = await adapter.readback({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(found.ok, true);
  assert.equal(found.found, true);
  assert.equal(found.status, 'inbox-accepted');
  assert.equal(found.via, 'session-derive-messages');

  const inboxHost = fakeHost();
  inboxHost.agent.inbox.nextStep.push({ id: 'msg-0001' });
  const inbox = await nativeAdapter({ services: inboxHost.services }).readback({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(inbox.found, true);
  assert.equal(inbox.via, 'agent-inbox');

  const notFoundHost = fakeHost();
  const notFound = await nativeAdapter({ services: notFoundHost.services }).readback({ sessionId: SESSION, messageId: 'missing' });
  assert.equal(notFound.ok, true);
  assert.equal(notFound.found, false);
  assert.equal(notFound.status, 'not-found-live');

  const cold = await nativeAdapter({ services: fakeHost({ liveAgent: false, liveSession: false }).services })
    .readback({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(cold.status, 'unknown');
  assert.equal(cold.found, null);
});

test('cancel is best-effort through inbox.remove only and reports retraction honestly', async () => {
  const host = fakeHost({ remove: true });
  const adapter = nativeAdapter({ services: host.services });
  const ok = await adapter.cancel({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(ok.ok, true);
  assert.equal(ok.retracted, true);
  assert.equal(host.calls.cancel, 1);

  const claimed = await nativeAdapter({ services: fakeHost({ remove: false }).services })
    .cancel({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(claimed.ok, true);
  assert.equal(claimed.retracted, false);

  const hostNoAgents = fakeHost({ noAgentsGet: true });
  const unavailable = await nativeAdapter({ services: hostNoAgents.services }).cancel({ sessionId: SESSION, messageId: 'msg-0001' });
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.retracted, false);
  assert.equal(unavailable.code, 'cancel-unavailable');
});

test('registry routes channels distinctly, never falls back and rejects unknown channels', async () => {
  const deliveries = [];
  const local = createLocalReminderCenterAdapter({
    deliver: async (request) => { deliveries.push(request); return { status: 'stored-local' }; },
  });
  const host = fakeHost();
  const native = nativeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ local, native });
  assert.deepEqual(registry.names().sort(), [G_CONTACT_CHANNEL_DSH, G_CONTACT_CHANNEL_LOCAL].sort());
  const stored = await registry.send(G_CONTACT_CHANNEL_LOCAL, { content: '本地。', target: TARGET });
  assert.equal(stored.status, 'stored-local');
  assert.notEqual(stored.status, 'inbox-accepted');
  assert.equal(deliveries.length, 1);
  const nativeResult = await registry.send(G_CONTACT_CHANNEL_DSH, { target: TARGET, content: '原生。' });
  assert.equal(nativeResult.status, 'inbox-accepted');
  const unknown = await registry.send('some-other-channel', { target: TARGET, content: '不会。' });
  assert.equal(unknown.status, 'failed');
  assert.equal(unknown.reason, 'channel-unknown');
  assert.equal(deliveries.length, 1);
  assert.equal(host.messages.length, 1);
});
