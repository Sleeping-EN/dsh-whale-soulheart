import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateContactContent } from '../src/core/g-contact-decision.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import {
  createDshSessionNoticeAdapter, createGChannelRegistry,
} from '../src/host/g-channel-adapters.js';

const T0 = Date.parse('2026-12-28T12:00:00Z');
const SESSION_ID = 'sess-r2-content';
const DSH_WORKSPACE_ID = 'dsh-ws-r2-content';
const SCOPE = {
  workspaceId: 'ws-r2-content', sessionId: SESSION_ID, contextAudience: 'owner',
  hostWorkspaceId: DSH_WORKSPACE_ID,
};
const TARGET = {
  workspaceId: SCOPE.workspaceId, hostWorkspaceId: SCOPE.hostWorkspaceId,
  sessionId: SESSION_ID, contextAudience: 'owner',
};
const TEMPLATE = { id: 'r2-greeting', text: '今天也来打个招呼。', label: 'user-template' };
const INVALID_THREE = [
  '（保持静默）\n（不回复）',
  'NO\nREPLY',
  '（保持静默）。\n……',
];
const NORMAL_TEMPLATE_TEXT = '今天有点累。\n不过见到你就好多了。\n晚安，好梦 🌙';
const NORMAL_MODEL_TEXT = 'No reply is needed,\nbut I wanted to say good night. ❤️';

function fakeNativeHost() {
  const messages = [];
  const calls = { followup: 0, flush: 0 };
  const header = { id: SESSION_ID, delegationDepth: 0 };
  const session = { id: SESSION_ID, header, deriveMessages: () => messages.slice() };
  const agent = {
    session,
    inbox: { nextTurn: [], nextStep: [], remove: () => true },
    followup(message) { calls.followup += 1; messages.push(message); },
  };
  const services = {
    workspaceRegistry: {
      resolveBySession(id) { return id === SESSION_ID ? { id: DSH_WORKSPACE_ID, archived: false } : undefined; },
      archivedSessionIds: [],
    },
    sessionController: {
      async resolveAgent(id) { return id === SESSION_ID ? { agent } : { error: 'missing' }; },
    },
    sessionPersistence: {
      async stat(id) { return id === SESSION_ID ? { found: true, header } : { found: false }; },
    },
    agents: { get: (id) => (id === SESSION_ID ? agent : null) },
    sessions: {
      get: (id) => (id === SESSION_ID ? session : null),
      async flush() { calls.flush += 1; return true; },
    },
  };
  return { services, calls, messages };
}

function draft(overrides = {}) {
  return {
    timeZone: 'Asia/Shanghai', channel: 'dsh-session-notice',
    sources: { greeting: true }, templates: [TEMPLATE],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 20, weekly: 100, minIntervalMs: 0 },
    ...overrides,
  };
}

async function makeNativeEnv(t, { decisionProvider = null, contentProvider = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r2-content-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const host = fakeNativeHost();
  let messageSeq = 0;
  const native = createDshSessionNoticeAdapter({
    services: host.services,
    createMessageId: () => `msg-r2-${messageSeq += 1}`,
  });
  const baseRegistry = createGChannelRegistry({ native });
  const sends = [];
  const registry = {
    ...baseRegistry,
    async send(name, request) {
      sends.push({ name, request });
      return await baseRegistry.send(name, request);
    },
  };
  const service = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => T0,
    channelRegistry: registry, decisionProvider, contentProvider,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
    describeScope: async () => ({ workspaceName: 'R2 Content QA', sessionName: 'R2 Session QA' }),
  });
  return { dir, service, sends, host };
}

async function enable(service, overrides = {}) {
  const preview = await service.previewPolicy(SCOPE, draft(overrides));
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('R2-01 validation rejects multi-line silence/action combinations and preserves normal multi-line prose and emoji', () => {
  const invalid = [
    [INVALID_THREE[0], 'no-reply-placeholder'],
    [INVALID_THREE[1], 'no-reply-placeholder'],
    [INVALID_THREE[2], 'no-reply-placeholder'],
    ['（保持静默）\r\n（不回复）', 'no-reply-placeholder'],
    ['（保持静默） \n\t（不回复） 。', 'no-reply-placeholder'],
    ['NO\r\n  REPLY。', 'no-reply-placeholder'],
    ['保持静默\n不回复', 'no-reply-placeholder'],
    ['NO_REPLY。\n（保持静默）', 'no-reply-placeholder'],
    ['（保持静默）\n（不回复）\n', 'no-reply-placeholder'],
    ['(stretch)\n(yawn).', 'bracketed-action'],
    ['\n\u200B\n', 'empty-content'],
  ];
  for (const [text, detail] of invalid) {
    const result = validateContactContent(text);
    assert.equal(result.ok, false, JSON.stringify(text));
    assert.equal(result.code, 'no-valid-content', JSON.stringify(text));
    assert.equal(result.detail, detail, JSON.stringify(text));
  }

  const valid = [
    '今天有点累。\n不过见到你就好多了。',
    '今天有点累。\r\n不过见到你就好多了。',
    'Good night!\nSee you tomorrow.',
    'No reply is needed,\nbut I wanted to say good night.',
    '（笑）\n今天真开心。',
    '保持静默\n但想陪着你。',
    '（保持静默）\n（不回复）\n但我想陪着你。',
    NORMAL_TEMPLATE_TEXT,
    NORMAL_MODEL_TEXT,
    '晚安\n❤️',
    '👨‍👩‍👧\n今天也很开心。',
  ];
  for (const text of valid) {
    const result = validateContactContent(text);
    assert.equal(result.ok, true, JSON.stringify(text));
    assert.equal(result.text, text, 'accepted multi-line text and emoji must be preserved verbatim');
  }
});

test('R2-01 native channel adapter refuses the three multi-line placeholders before followup or flush, while normal text still sends once', async () => {
  const host = fakeNativeHost();
  const adapter = createDshSessionNoticeAdapter({
    services: host.services, createMessageId: () => 'msg-r2-native',
  });
  for (const text of INVALID_THREE) {
    const result = await adapter.send({ target: TARGET, content: text });
    assert.equal(result.status, 'failed', JSON.stringify(text));
    assert.equal(result.reason, 'no-valid-content', JSON.stringify(text));
    assert.equal(result.definitelyNotSent, true, JSON.stringify(text));
    assert.equal(result.messageId, null, JSON.stringify(text));
  }
  assert.equal(host.calls.followup, 0);
  assert.equal(host.calls.flush, 0);
  assert.equal(host.messages.length, 0);

  const normal = NORMAL_TEMPLATE_TEXT;
  const sent = await adapter.send({ target: TARGET, content: normal });
  assert.equal(sent.status, 'inbox-accepted', JSON.stringify(sent));
  assert.equal(sent.flushed, true);
  assert.equal(sent.definitelyNotSent, false);
  assert.equal(host.calls.followup, 1);
  assert.equal(host.calls.flush, 1);
  assert.equal(host.messages.length, 1);
  assert.equal(host.messages[0].content[0].text, normal);
});

test('R2-01 multi-line placeholder templates and inline content never reach the native channel; normal multi-line template delivers once', async (t) => {
  const invalidTemplateEnv = await makeNativeEnv(t);
  for (const [index, invalid] of INVALID_THREE.entries()) {
    const preview = await invalidTemplateEnv.service.previewPolicy(SCOPE, draft({
      templates: [{ id: `r2-bad-${index}`, text: invalid, label: 'user-template' }],
    }));
    assert.equal(preview.ok, false, JSON.stringify(invalid));
    assert.equal(preview.code, 'invalid-contact-template', JSON.stringify(invalid));
    assert.equal(preview.detail, 'no-valid-content', JSON.stringify(invalid));
  }
  assert.equal((await invalidTemplateEnv.service.status(SCOPE)).phase, 'off');
  assert.equal(invalidTemplateEnv.sends.length, 0);
  assert.equal(invalidTemplateEnv.host.calls.followup, 0);
  assert.equal(invalidTemplateEnv.host.calls.flush, 0);

  const inlineEnv = await makeNativeEnv(t);
  await enable(inlineEnv.service);
  for (const [index, invalid] of INVALID_THREE.entries()) {
    const preview = await inlineEnv.service.previewCandidate(SCOPE, { source: 'greeting', content: invalid });
    assert.equal(preview.ok, false, JSON.stringify(invalid));
    assert.equal(preview.code, 'no-valid-content', JSON.stringify(invalid));
    const result = await inlineEnv.service.runOpportunity(SCOPE, {
      opportunityId: `r2-inline-${index}`, source: 'greeting', content: invalid,
    });
    assert.equal(result.outcome, 'contact-blocked', JSON.stringify(result));
    assert.equal(result.reasonCode, 'no-valid-content', JSON.stringify(result));
    assert.equal(result.reasonClass, 'system');
    assert.equal(result.candidate, null);
    const last = (await inlineEnv.service.status(SCOPE)).lastDecision;
    assert.equal(last.reasonCode, 'no-valid-content');
    assert.equal(last.reasonClass, 'system');
    assert.equal(last.decision, null);
  }
  assert.equal(inlineEnv.sends.length, 0);
  assert.equal(inlineEnv.host.calls.followup, 0);
  assert.equal(inlineEnv.host.calls.flush, 0);
  const blockedView = await inlineEnv.service.view(SCOPE);
  assert.equal(blockedView.candidates.length, 0);
  assert.equal(blockedView.localReminders.length, 0);

  const normalEnv = await makeNativeEnv(t);
  await enable(normalEnv.service, {
    templates: [{ id: 'r2-normal-template', text: NORMAL_TEMPLATE_TEXT, label: 'user-template' }],
  });
  const sent = await normalEnv.service.runOpportunity(SCOPE, {
    opportunityId: 'r2-normal-template', source: 'greeting',
  });
  assert.equal(sent.outcome, 'contact-delivered', JSON.stringify(sent));
  assert.equal(normalEnv.sends.length, 1);
  assert.equal(normalEnv.host.calls.followup, 1);
  assert.equal(normalEnv.host.calls.flush, 1);
  assert.equal(normalEnv.host.messages.length, 1);
  assert.equal(normalEnv.host.messages[0].content[0].text, NORMAL_TEMPLATE_TEXT);
  const deliveredView = await normalEnv.service.view(SCOPE);
  assert.equal(deliveredView.candidates.length, 1);
  assert.equal(deliveredView.candidates[0].status, 'delivered');
});

test('R2-01 synthetic model multi-line placeholder outputs are never sent, while normal multi-line model text delivers once', async (t) => {
  for (const [index, invalid] of INVALID_THREE.entries()) {
    let generateCalls = 0;
    const env = await makeNativeEnv(t, {
      decisionProvider: {
        hiddenOutput: true,
        async decide() { return { schemaVersion: 1, decision: 'contact', reasonCode: 'model-selected' }; },
      },
      contentProvider: {
        hiddenOutput: true,
        async generate() { generateCalls += 1; return { text: invalid }; },
      },
    });
    await enable(env.service, {
      templates: [], model: { enabled: true, maxCallsPerDay: 10, timeoutMs: 2000 },
    });
    const result = await env.service.runOpportunity(SCOPE, {
      opportunityId: `r2-model-invalid-${index}`, source: 'greeting',
    });
    assert.equal(result.outcome, 'contact-blocked', JSON.stringify(result));
    assert.equal(result.reasonCode, 'no-valid-content', JSON.stringify(result));
    assert.equal(result.reasonClass, 'system');
    assert.equal(result.candidate, null);
    assert.equal(generateCalls, 1);
    assert.equal(env.sends.length, 0);
    assert.equal(env.host.calls.followup, 0);
    assert.equal(env.host.calls.flush, 0);
    const view = await env.service.view(SCOPE);
    assert.equal(view.candidates.length, 0);
    assert.equal(view.localReminders.length, 0);
    const last = (await env.service.status(SCOPE)).lastDecision;
    assert.equal(last.reasonCode, 'no-valid-content');
    assert.equal(last.reasonClass, 'system');
    assert.equal(last.decision, null);
  }

  let generateCalls = 0;
  const normalEnv = await makeNativeEnv(t, {
    decisionProvider: {
      hiddenOutput: true,
      async decide() { return { schemaVersion: 1, decision: 'contact', reasonCode: 'model-selected' }; },
    },
    contentProvider: {
      hiddenOutput: true,
      async generate() { generateCalls += 1; return { text: NORMAL_MODEL_TEXT }; },
    },
  });
  await enable(normalEnv.service, {
    templates: [], model: { enabled: true, maxCallsPerDay: 10, timeoutMs: 2000 },
  });
  const sent = await normalEnv.service.runOpportunity(SCOPE, {
    opportunityId: 'r2-model-normal', source: 'greeting',
  });
  assert.equal(sent.outcome, 'contact-delivered', JSON.stringify(sent));
  assert.equal(generateCalls, 1);
  assert.equal(normalEnv.sends.length, 1);
  assert.equal(normalEnv.host.calls.followup, 1);
  assert.equal(normalEnv.host.calls.flush, 1);
  assert.equal(normalEnv.host.messages.length, 1);
  assert.equal(normalEnv.host.messages[0].content[0].text, NORMAL_MODEL_TEXT);
});
