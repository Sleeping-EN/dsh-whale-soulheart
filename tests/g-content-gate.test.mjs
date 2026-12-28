import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateContactContent } from '../src/core/g-contact-decision.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import { createGChannelRegistry, createLocalReminderCenterAdapter } from '../src/host/g-channel-adapters.js';

const T0 = Date.parse('2026-12-28T12:00:00Z');
const SCOPE = { workspaceId: 'ws-content', sessionId: 'sess-content', contextAudience: 'owner' };
const VALID_TEMPLATE = { id: 'greet-natural', text: '晚安，今天也辛苦了。', label: 'user-template' };

function draft(overrides = {}) {
  return {
    timeZone: 'Asia/Shanghai', channel: 'local-reminder-center',
    sources: { greeting: true }, templates: [VALID_TEMPLATE],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 10, weekly: 100, minIntervalMs: 0 },
    ...overrides,
  };
}

async function makeEnv(t, { decisionProvider = null, contentProvider = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-content-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const sends = [];
  const base = createGChannelRegistry({});
  const registry = {
    ...base,
    async send(name, request) {
      sends.push({ name, request });
      return await base.send(name, request);
    },
  };
  const service = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => T0,
    channelRegistry: registry, decisionProvider, contentProvider,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
    describeScope: async () => ({ workspaceName: 'Content QA', sessionName: 'Session QA' }),
  });
  return { dir, service, sends };
}

async function enable(service, overrides = {}) {
  const preview = await service.previewPolicy(SCOPE, draft(overrides));
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

const INVALID_CONTENTS = [
  ['（保持静默）。', 'no-reply-placeholder'],
  ['（保持沉默）！', 'no-reply-placeholder'],
  ['(保持沉默).', 'no-reply-placeholder'],
  ['NO_REPLY。', 'no-reply-placeholder'],
  ['no_reply！', 'no-reply-placeholder'],
  ['NO REPLY.', 'no-reply-placeholder'],
  ['NO\u200B_REPLY。', 'no-reply-placeholder'],
  ['\u200B\u200C\u200D\uFEFF', 'empty-content'],
  ['   \u200B \u200C ', 'empty-content'],
  ['。。。', 'no-meaningful-content'],
  ['(stretch).', 'bracketed-action'],
  ['（保持静默）（笑）', 'bracketed-action'],
  ['保持静默', 'no-reply-placeholder'],
];

const VALID_NATURAL = [
  '晚安，今天也辛苦了。',
  '我选择沉默，但想陪着你。',
  'No reply is needed, but I wanted to say good night.',
  '（其实）我想说，今天很开心。',
  '今天保持沉默。',
  '❤️',
];

test('R1-01 final content validation rejects bracketed silence with punctuation, NO_REPLY variants and invisible-only text', () => {
  for (const [text, detail] of INVALID_CONTENTS) {
    const result = validateContactContent(text);
    assert.equal(result.ok, false, JSON.stringify(text));
    assert.equal(result.code, 'no-valid-content', JSON.stringify(text));
    assert.equal(result.detail, detail, JSON.stringify(text));
  }
});

test('R1-01 validation preserves normal natural language, including prose that contains 沉默 or 保持沉默', () => {
  for (const text of VALID_NATURAL) {
    const result = validateContactContent(text);
    assert.equal(result.ok, true, JSON.stringify(text));
    assert.equal(result.text, text);
  }
  assert.equal(validateContactContent('👨‍👩‍👧').ok, true, 'emoji ZWJ sequences remain valid and unchanged');
  assert.equal(validateContactContent('👨‍👩‍👧').text, '👨‍👩‍👧');
});

test('R1-01 templates using placeholder or invisible-only content are rejected before a policy can be authorized', async (t) => {
  const env = await makeEnv(t);
  for (const invalid of ['（保持静默）。', 'NO_REPLY。', '\u200B\u200C']) {
    const preview = await env.service.previewPolicy(SCOPE, draft({
      templates: [{ id: 'bad-template', text: invalid, label: 'user-template' }],
    }));
    assert.equal(preview.ok, false, JSON.stringify(invalid));
    assert.equal(preview.code, 'invalid-contact-template');
    assert.equal(preview.detail, 'no-valid-content');
  }
  assert.equal((await env.service.status(SCOPE)).phase, 'off');
  assert.equal(env.sends.length, 0);
});

test('R1-01 inline candidate content and synthetic model output never reach the send channel', async (t) => {
  const inlineEnv = await makeEnv(t);
  await enable(inlineEnv.service);
  for (const [invalid, detail] of INVALID_CONTENTS) {
    const preview = await inlineEnv.service.previewCandidate(SCOPE, { source: 'greeting', content: invalid });
    assert.equal(preview.ok, false, JSON.stringify(invalid));
    assert.equal(preview.code, 'no-valid-content');
  }
  assert.equal(inlineEnv.sends.length, 0);
  assert.equal((await inlineEnv.service.view(SCOPE)).candidates.length, 0);

  for (const [invalid, detail] of [['（保持静默）。', 'no-reply-placeholder'], ['NO_REPLY。', 'no-reply-placeholder'], ['\u200B', 'empty-content']]) {
    let generateCalls = 0;
    const env = await makeEnv(t, {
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
      templates: [],
      model: { enabled: true, maxCallsPerDay: 10, timeoutMs: 2000 },
    });
    const result = await env.service.runOpportunity(SCOPE, { opportunityId: `r1-invalid-${detail}`, source: 'greeting' });
    assert.equal(result.outcome, 'contact-blocked', JSON.stringify(result));
    assert.equal(result.reasonCode, 'no-valid-content', JSON.stringify(result));
    assert.equal(result.reasonClass, 'system');
    assert.equal(result.candidate, null);
    assert.equal(result.decision?.decision, 'contact');
    assert.equal(generateCalls, 1);
    assert.equal(env.sends.length, 0, JSON.stringify(invalid));
    const view = await env.service.view(SCOPE);
    assert.equal(view.candidates.length, 0);
    assert.equal(view.localReminders.length, 0);
    const last = (await env.service.status(SCOPE)).lastDecision;
    assert.equal(last.reasonCode, 'no-valid-content');
    assert.equal(last.reasonClass, 'system');
    assert.equal(last.decision, null);
  }
});

test('R1-01 normal natural-language template and model content remain deliverable after the stricter gate', async (t) => {
  const templateEnv = await makeEnv(t);
  await enable(templateEnv.service, { templates: [{ ...VALID_TEMPLATE, text: '我选择沉默，但想陪着你。' }] });
  const templateResult = await templateEnv.service.runOpportunity(SCOPE, { opportunityId: 'r1-natural-template', source: 'greeting' });
  assert.equal(templateResult.outcome, 'contact-stored-local');
  assert.equal(templateResult.candidate.contentSource, 'user-template');
  assert.equal(templateEnv.sends.length, 1);
  assert.equal((await templateEnv.service.view(SCOPE)).localReminders[0].content, '我选择沉默，但想陪着你。');

  const modelEnv = await makeEnv(t, {
    decisionProvider: {
      hiddenOutput: true,
      async decide() { return { schemaVersion: 1, decision: 'contact', reasonCode: 'model-selected' }; },
    },
    contentProvider: {
      hiddenOutput: true,
      async generate() { return { text: 'No reply is needed, but I wanted to say good night.' }; },
    },
  });
  await enable(modelEnv.service, {
    templates: [], model: { enabled: true, maxCallsPerDay: 10, timeoutMs: 2000 },
  });
  const modelResult = await modelEnv.service.runOpportunity(SCOPE, { opportunityId: 'r1-natural-model', source: 'greeting' });
  assert.equal(modelResult.outcome, 'contact-stored-local');
  assert.equal(modelResult.candidate.contentSource, 'model');
  assert.equal(modelEnv.sends.length, 1);
  assert.equal((await modelEnv.service.view(SCOPE)).localReminders[0].content,
    'No reply is needed, but I wanted to say good night.');
});

test('R1-01 the local channel adapter itself refuses placeholder content without storing or delivering it', async () => {
  let deliverCalls = 0;
  const adapter = createLocalReminderCenterAdapter({ deliver: async () => { deliverCalls += 1; return { status: 'stored-local' }; } });
  for (const invalid of ['（保持静默）。', 'NO_REPLY。', '\u200B\u200C']) {
    const result = await adapter.send({ content: invalid, target: SCOPE });
    assert.equal(result.status, 'failed', JSON.stringify(invalid));
    assert.equal(result.reason, 'no-valid-content');
    assert.equal(result.definitelyNotSent, true);
    assert.equal(result.stored, false);
  }
  assert.equal(deliverCalls, 0);
});
