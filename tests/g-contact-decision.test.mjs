import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideByRules, parseContactDecisionOutput, validateContactContent, validateContactDecision,
} from '../src/core/g-contact-decision.js';

const T0 = Date.parse('2026-12-28T12:00:00Z');
const NOW = { nowUtcMs: T0 };

function valid(decision, reasonCode, extra = {}) {
  return { schemaVersion: 1, decision, reasonCode, ...extra };
}

test('Q500/Q502 decision contract accepts exactly the five decisions with bounded reasons', () => {
  for (const [decision, reasonCode] of [
    ['contact', 'configured-template'], ['rest', 'voluntary-rest'], ['keep-thought', 'keep-private'],
    ['abandon', 'no-longer-relevant'],
  ]) {
    const checked = validateContactDecision(valid(decision, reasonCode), NOW);
    assert.equal(checked.ok, true, JSON.stringify(checked));
    assert.equal(checked.decision.decision, decision);
  }
  const defer = validateContactDecision(valid('defer', 'later', { deferUntilUtcMs: T0 + 3600000 }), NOW);
  assert.equal(defer.ok, true);
  assert.equal(defer.decision.deferUntilUtcMs, T0 + 3600000);
});

test('Q502 strict validation rejects missing/extra fields, bad enums, bad reasons and bad defer bounds', () => {
  const invalid = [
    null, undefined, [], 'contact', 1,
    { decision: 'contact', reasonCode: 'configured-template' },
    { schemaVersion: 2, decision: 'contact', reasonCode: 'configured-template' },
    valid('speak', 'configured-template'),
    valid('contact', 'voluntary-rest'),
    valid('contact', 'configured-template', { extra: true }),
    valid('contact', 'configured-template', { deferUntilUtcMs: T0 + 1000 }),
    valid('defer', 'later'),
    valid('defer', 'later', { deferUntilUtcMs: T0 }),
    valid('defer', 'later', { deferUntilUtcMs: T0 + 8 * 24 * 3600000 }),
    { ...valid('contact', 'configured-template'), schemaVersion: '1' },
  ];
  for (const candidate of invalid) {
    const checked = validateContactDecision(candidate, NOW);
    assert.equal(checked.ok, false, JSON.stringify(candidate));
    assert.equal(checked.code, 'invalid-decision');
  }
});

test('Q502 raw model output is never coerced: blank, NO_REPLY, bracketed action, fenced, prose and malformed are invalid', () => {
  for (const raw of [
    '', '   ', 'NO_REPLY', 'no_reply', '(保持沉默)', '（保持沉默）', '[silence]',
    '```json\n{"schemaVersion":1,"decision":"rest","reasonCode":"voluntary-rest"}\n```',
    'I choose rest.', '{"schemaVersion":1,"decision":"rest","reasonCode":"voluntary-rest"',
    '[]', 'null', '"rest"',
  ]) {
    const checked = parseContactDecisionOutput(raw, NOW);
    assert.equal(checked.ok, false, raw);
    assert.equal(checked.code, 'invalid-decision');
  }
  const objectString = JSON.stringify(valid('rest', 'voluntary-rest'));
  const parsed = parseContactDecisionOutput(objectString, NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.decision.decision, 'rest');
});

test('Q502 content validation rejects placeholders/bracket actions but not normal prose containing 沉默', () => {
  assert.equal(validateContactContent('今天也来打个招呼。').ok, true);
  const prose = validateContactContent('今天听说你选择了沉默，我只是想问问你还好吗？');
  assert.equal(prose.ok, true);
  assert.equal(prose.text.includes('沉默'), true);
  for (const raw of ['', '   ', 'NO_REPLY', '(保持沉默)', '（保持沉默）', '(伸懒腰)', '[silence]', '```text\nhello\n```']) {
    const checked = validateContactContent(raw);
    assert.equal(checked.ok, false, raw);
    assert.equal(checked.code, 'no-valid-content');
  }
  assert.equal(validateContactContent('x'.repeat(1001)).ok, false);
  assert.equal(validateContactContent(123).ok, false);
});

test('rules fallback can only contact when content exists; missing content is a system reason, not autonomous refusal', () => {
  const none = decideByRules({ hasContent: false });
  assert.equal(none.ok, false);
  assert.equal(none.code, 'no-content-source');
  assert.equal(none.reasonClass, 'system');
  const template = decideByRules({ hasContent: true, reasonCode: 'configured-template' });
  assert.equal(template.ok, true);
  assert.equal(template.decisionSource, 'rules');
  assert.equal(template.decision.decision, 'contact');
  assert.equal(template.decision.reasonCode, 'configured-template');
  assert.equal(decideByRules({ hasContent: true, reasonCode: 'voluntary-rest' }).ok, false);
});
