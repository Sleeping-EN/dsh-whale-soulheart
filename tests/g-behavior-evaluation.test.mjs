import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  G_EVALUATION_EXAMPLES, createGBehaviorEvaluationService,
} from '../src/host/g-behavior-evaluation-service.js';
import { createGContactService } from '../src/host/g-contact-service.js';

const T0 = Date.parse('2026-12-28T12:00:00Z');
const SCOPE = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };

async function makeEval(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-eval-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const service = createGBehaviorEvaluationService({
    statePath: path.join(dir, 'g-evaluation.json'), now: () => T0,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
  });
  return { dir, service, path: path.join(dir, 'g-evaluation.json') };
}

test('Q501 evaluation policy is neutral/off by default and has positive/negative preview examples', async (t) => {
  const { service, path: statePath } = await makeEval(t);
  const initial = await service.view(SCOPE);
  assert.equal(initial.ok, true);
  assert.equal(initial.policy.enabled, false);
  assert.deepEqual(initial.policy.behaviors, []);
  assert.equal(initial.recordsRetained, 0);
  assert.equal(G_EVALUATION_EXAMPLES.positive.enabled, true);
  assert.equal(G_EVALUATION_EXAMPLES.positive.behaviors[0].direction, 'positive');
  assert.equal(G_EVALUATION_EXAMPLES.negative.behaviors[0].direction, 'negative');
  assert.equal(G_EVALUATION_EXAMPLES.neutral.enabled, false);

  for (const [key, example] of [['positive', G_EVALUATION_EXAMPLES.positive], ['negative', G_EVALUATION_EXAMPLES.negative]]) {
    const preview = await service.previewPolicy(SCOPE, example);
    assert.equal(preview.ok, true, key);
    assert.equal(preview.preview.neutralDefault, true);
    assert.equal(preview.preview.policy.enabled, true);
    assert.deepEqual(preview.preview.examples.positive, G_EVALUATION_EXAMPLES.positive);
    assert.equal(preview.preview.note.includes('No permissions'), true);
    assert.equal((await service.view(SCOPE)).policy.enabled, false, 'preview must not change state');
  }
  assert.equal(await fsp.stat(statePath).then(() => true).catch(() => false), false, 'preview only must not write the store');
});

test('Q501 preview/confirm/revoke are explicit, reversible and retain real records', async (t) => {
  const { service } = await makeEval(t);
  const preview = await service.previewPolicy(SCOPE, G_EVALUATION_EXAMPLES.positive);
  assert.equal(preview.ok, true);
  assert.equal((await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false,
  })).code, 'confirm-required');
  assert.equal((await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: 'bad', confirm: true,
  })).code, 'preview-token-mismatch');
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.policy.enabled, true);
  assert.equal(applied.policy.version, 1);

  const before = await service.recordEvaluation(SCOPE, {
    behavior: 'proactive-greeting', assessment: 'positive', magnitude: 2,
    classification: 'explicit-user-feedback', executionRef: 'candidate-1',
  });
  assert.equal(before.ok, true, JSON.stringify(before));
  assert.equal(before.record.assessment, 'positive');
  assert.equal(before.record.executionRef, 'candidate-1');
  const negative = await service.recordEvaluation(SCOPE, {
    behavior: 'learning-share', assessment: 'negative', magnitude: 1,
    classification: 'voluntary-choice', executionRef: 'decision-2',
  });
  assert.equal(negative.ok, true);
  let view = await service.view(SCOPE);
  assert.equal(view.recordsRetained, 2);
  assert.equal(view.recentRecords.length, 2);

  const revoked = await service.revoke(SCOPE, { confirm: true });
  assert.equal(revoked.ok, true);
  assert.equal(revoked.changed, true);
  assert.equal(revoked.policy.enabled, false);
  assert.deepEqual(revoked.policy.behaviors, []);
  assert.equal(revoked.recordsRetained, 2);
  view = await service.view(SCOPE);
  assert.equal(view.policy.enabled, false);
  assert.equal(view.recordsRetained, 2);
  assert.deepEqual(view.recentRecords.map((record) => record.executionRef), ['candidate-1', 'decision-2']);
  assert.equal((await service.revoke(SCOPE, { confirm: false })).code, 'confirm-required');
});

test('Q501 system constraints, no-candidate, blocked and failures cannot be recorded as autonomous refusal', async (t) => {
  const { service } = await makeEval(t);
  for (const classification of ['system-constraint', 'no-candidate', 'blocked', 'model-error', 'model-timeout', 'invalid-decision', 'delivery-failure', 'fault', 'unknown']) {
    const result = await service.recordEvaluation(SCOPE, {
      behavior: 'quiet-choice', assessment: 'negative', magnitude: 1, classification,
    });
    assert.equal(result.ok, false, classification);
    assert.equal(result.code, 'non-voluntary-not-evaluated', classification);
  }
  assert.equal((await service.view(SCOPE)).recordsRetained, 0);
  assert.equal((await service.recordEvaluation(SCOPE, {
    behavior: 'quiet-choice', assessment: 'negative', magnitude: 1,
  })).code, 'invalid-evaluation-classification');
  assert.equal((await service.recordEvaluation(SCOPE, {
    behavior: 'quiet-choice', assessment: 'negative', magnitude: 1, classification: 'voluntary-choice',
  })).ok, true);
});

test('Q501 validation bounds behavior, direction, magnitude, exceptions and policy fields', async (t) => {
  const { service } = await makeEval(t);
  for (const bad of [
    { enabled: true, behaviors: [{ behavior: 'unknown-behavior', direction: 'positive', magnitude: 1 }] },
    { enabled: true, behaviors: [{ behavior: 'proactive-greeting', direction: 'sideways', magnitude: 1 }] },
    { enabled: true, behaviors: [{ behavior: 'proactive-greeting', direction: 'positive', magnitude: 0 }] },
    { enabled: true, behaviors: [{ behavior: 'proactive-greeting', direction: 'positive', magnitude: 4 }] },
    { enabled: true, behaviors: [{ behavior: 'proactive-greeting', direction: 'positive', magnitude: 1, exceptions: [''] }] },
    { enabled: false, behaviors: [{ behavior: 'proactive-greeting', direction: 'positive', magnitude: 1 }] },
    { enabled: true, behaviors: [], extra: true },
    { enabled: 'yes', behaviors: [] },
  ]) {
    const preview = await service.previewPolicy(SCOPE, bad);
    assert.equal(preview.ok, false, JSON.stringify(bad));
  }
  const unchecked = await service.recordEvaluation(SCOPE, {
    behavior: 'proactive-greeting', assessment: 'positive', magnitude: 1, classification: 'voluntary-choice',
  });
  assert.equal(unchecked.ok, true);
});

test('Q501 has no permission or affection coupling: changing it does not alter G contact authorization', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-eval-g-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const verifyScope = async () => ({ ok: true, bindingRevision: 1 });
  const contact = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => T0, verifyScope,
    channelRegistry: (await import('../src/host/g-channel-adapters.js')).createGChannelRegistry({}),
  });
  const policy = await contact.previewPolicy(SCOPE, {
    timeZone: 'Asia/Shanghai', channel: 'local-reminder-center', sources: { greeting: true },
    templates: [{ id: 't', text: '你好。', label: 'user-template' }],
    quiet: { mode: 'none', windows: [], exceptions: [] }, limits: { daily: 10, weekly: 100, minIntervalMs: 0 },
  });
  await contact.applyPolicyPreview({ previewId: policy.previewId, confirmationToken: policy.confirmationToken, confirm: true });
  const contactBefore = await fsp.readFile(path.join(dir, 'g-contact.json'), 'utf8');
  const evaluation = createGBehaviorEvaluationService({
    statePath: path.join(dir, 'g-evaluation.json'), now: () => T0, verifyScope,
  });
  const preview = await evaluation.previewPolicy(SCOPE, {
    enabled: true, behaviors: [{ behavior: 'proactive-greeting', direction: 'negative', magnitude: 3, exceptions: [] }],
  });
  await evaluation.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  await evaluation.recordEvaluation(SCOPE, {
    behavior: 'proactive-greeting', assessment: 'negative', magnitude: 3, classification: 'explicit-user-feedback',
  });
  await evaluation.revoke(SCOPE, { confirm: true });
  assert.equal(await fsp.readFile(path.join(dir, 'g-contact.json'), 'utf8'), contactBefore);
  assert.equal((await contact.status(SCOPE)).phase, 'active');
  assert.equal((await evaluation.view(SCOPE)).recordsRetained, 1);
  assert.equal((await evaluation.status(SCOPE)).note.includes('No affection score'), true);
});
