import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerSoulheartRpc } from '../src/host/rpc.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import {
  G_EVALUATION_EXAMPLES, createGBehaviorEvaluationService,
} from '../src/host/g-behavior-evaluation-service.js';

const SCOPE = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-28T12:00:00Z');

const CONTACT_METHODS = [
  'view', 'status', 'previewPolicy', 'applyPolicyPreview', 'pause', 'resume',
  'previewCandidate', 'rejectCandidatePreview', 'submitCandidate', 'readbackCandidate', 'cancelCandidate',
  'previewContactControl', 'applyContactControl',
];
const EVALUATION_METHODS = ['view', 'status', 'previewPolicy', 'applyPolicyPreview', 'revoke', 'recordEvaluation'];

function makeSpy(names) {
  const calls = [];
  const service = { calls };
  for (const name of names) {
    service[name] = async (...args) => {
      calls.push({ name, args });
      return { ok: true, spy: name, args };
    };
  }
  return service;
}

function makeDiaryScope({ allow = true } = {}) {
  const calls = [];
  const fn = async (payload) => {
    calls.push(payload);
    if (!allow) return { ok: false, code: 'diary-scope-denied' };
    if (!payload || payload.workspaceId !== SCOPE.workspaceId || payload.sessionId !== SCOPE.sessionId
      || payload.contextAudience !== SCOPE.contextAudience) {
      return { ok: false, code: 'diary-scope-required' };
    }
    return { ok: true, scope: { ...SCOPE }, bindingRevision: 9 };
  };
  fn.calls = calls;
  return fn;
}

function mountRpc({ diaryScope, gContact = null, gEvaluation = null, scopeBinding = null } = {}) {
  let endpoint;
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['connection']);
      callback({
        connection: { fetch: { register(value) { endpoint = value; return () => {}; } } },
        effect(setup) { setup(); },
      });
    },
  };
  registerSoulheartRpc(ctx, { snapshot: async () => ({}) }, null, null, null, null, null, null,
    null, null, diaryScope, null, null, null, null, null, null, {}, scopeBinding, gContact, gEvaluation);
  assert.ok(endpoint);
  return endpoint;
}

async function call(endpoint, method, payload = {}) {
  const response = await endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'g-rpc', payload: { method, payload } }),
  }));
  const body = await response.json();
  assert.equal(body.type, 'server-response');
  return body.result;
}

test('G RPC: every contact/evaluation handler rejects missing, forged and nested scope before any service call', async () => {
  const diaryScope = makeDiaryScope();
  const gContact = makeSpy(CONTACT_METHODS);
  const gEvaluation = makeSpy(EVALUATION_METHODS);
  const endpoint = mountRpc({ diaryScope, gContact, gEvaluation });
  const contactPayloads = {
    'gContact.view': {}, 'gContact.status': {},
    'gContact.policyPreview': { policy: { enabled: true } },
    'gContact.policyApply': { previewId: 'p', confirmationToken: 't', confirm: true },
    'gContact.pause': { confirm: true }, 'gContact.resume': { confirm: true },
    'gContact.previewCandidate': { source: 'greeting', content: 'hi' },
    'gContact.rejectCandidatePreview': { previewId: 'p', confirmationToken: 't' },
    'gContact.submitCandidate': { previewId: 'p', confirmationToken: 't', confirm: true },
    'gContact.readbackCandidate': { candidateId: 'c1' },
    'gContact.cancelCandidate': { candidateId: 'c1', confirm: true },
    'gContact.previewControl': { text: '只留本地提醒' },
    'gContact.applyControl': { previewId: 'p', confirmationToken: 't', confirm: true },
  };
  const evaluationPayloads = {
    'gEvaluation.view': {}, 'gEvaluation.status': {},
    'gEvaluation.policyPreview': { policy: { enabled: false, behaviors: [] } },
    'gEvaluation.policyApply': { previewId: 'p', confirmationToken: 't', confirm: true },
    'gEvaluation.revoke': { confirm: true },
    'gEvaluation.record': { behavior: 'proactive-greeting', assessment: 'positive', classification: 'voluntary-choice' },
  };
  for (const [method, specific] of [...Object.entries(contactPayloads), ...Object.entries(evaluationPayloads)]) {
    for (const scopePayload of [
      {},
      { workspaceId: 'ws-forged', sessionId: 'sess-forged', contextAudience: 'owner' },
      { scope: { ...SCOPE } },
    ]) {
      const result = await call(endpoint, method, { ...specific, ...scopePayload });
      assert.equal(result.ok, true, `${method} envelope`);
      assert.equal(result.value.ok, false, `${method} must reject untrusted scope`);
      assert.equal(result.value.code, 'diary-scope-required', `${method} keeps the resolver failure code`);
    }
  }
  assert.equal(gContact.calls.length, 0, 'denied scope must never reach the contact service');
  assert.equal(gEvaluation.calls.length, 0, 'denied scope must never reach the evaluation service');

  const denied = makeDiaryScope({ allow: false });
  const deniedEndpoint = mountRpc({ diaryScope: denied, gContact, gEvaluation });
  for (const method of ['gContact.view', 'gContact.status', 'gContact.policyApply', 'gEvaluation.view', 'gEvaluation.revoke']) {
    const result = await call(deniedEndpoint, method, { ...SCOPE, confirm: true });
    assert.equal(result.value.ok, false);
    assert.equal(result.value.code, 'diary-scope-denied');
  }
  assert.equal(gContact.calls.length, 0);
  assert.equal(gEvaluation.calls.length, 0);
  assert.ok(diaryScope.calls.length > 0);
});

test('G RPC: handlers pass the trusted resolver scope and only whitelisted payload fields', async () => {
  const diaryScope = makeDiaryScope();
  const gContact = makeSpy(CONTACT_METHODS);
  const gEvaluation = makeSpy(EVALUATION_METHODS);
  const endpoint = mountRpc({ diaryScope, gContact, gEvaluation });
  const last = (service, name) => service.calls.filter((item) => item.name === name).at(-1).args;

  assert.equal((await call(endpoint, 'gContact.view', SCOPE)).value.ok, true);
  assert.deepEqual(last(gContact, 'view'), [{ ...SCOPE }]);
  assert.equal((await call(endpoint, 'gContact.status', { ...SCOPE, forged: true })).value.ok, true);
  assert.deepEqual(last(gContact, 'status'), [{ ...SCOPE }]);

  const policy = { channel: 'local-reminder-center', sources: { greeting: true } };
  await call(endpoint, 'gContact.policyPreview', { ...SCOPE, policy, text: 'ignored' });
  assert.deepEqual(last(gContact, 'previewPolicy'), [{ ...SCOPE }, policy]);
  assert.deepEqual(diaryScope.calls.at(-1).workspaceId, SCOPE.workspaceId);

  await call(endpoint, 'gContact.policyApply', {
    ...SCOPE, previewId: 'p1', confirmationToken: 't1', confirm: 'true', extra: 'ignored',
  });
  assert.deepEqual(last(gContact, 'applyPolicyPreview')[0], { previewId: 'p1', confirmationToken: 't1', confirm: false });
  await call(endpoint, 'gContact.policyApply', { ...SCOPE, previewId: 'p1', confirmationToken: 't1', confirm: true });
  assert.deepEqual(last(gContact, 'applyPolicyPreview')[0], { previewId: 'p1', confirmationToken: 't1', confirm: true });

  await call(endpoint, 'gContact.pause', { ...SCOPE, confirm: true, expectedVersion: 4 });
  assert.deepEqual(last(gContact, 'pause')[1], { confirm: true, expectedVersion: 4 });
  await call(endpoint, 'gContact.pause', { ...SCOPE, confirm: true, authorizationVersion: 6 });
  assert.deepEqual(last(gContact, 'pause')[1], { confirm: true, expectedVersion: 6 });
  await call(endpoint, 'gContact.pause', { ...SCOPE, confirm: 'yes' });
  assert.equal(last(gContact, 'pause')[1].confirm, false);
  await call(endpoint, 'gContact.resume', { ...SCOPE, confirm: true });
  assert.deepEqual(last(gContact, 'resume')[1], { confirm: true });

  // Candidate preview: the raw payload/scope is never forwarded as a source ref.
  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'greeting', content: '早安', contentSource: 'user-template', contentLabel: 'greeting',
    preferTemplate: true, templateId: 'tpl-1', sourceVersion: 'v1', trigger: 'manual', unknown: 'drop',
    sourceRef: { kind: 'inline', id: 'content', workspaceId: 'ws-forged', sessionId: 'sess-forged', extra: 'drop' },
    target: { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner', hostWorkspaceId: 'host-a', extra: 'drop' },
  });
  const greetingRequest = last(gContact, 'previewCandidate')[1];
  assert.deepEqual(greetingRequest, {
    source: 'greeting', sourceRef: { kind: 'inline', id: 'content' },
    content: '早安', contentSource: 'user-template', contentLabel: 'greeting', preferTemplate: true,
    templateId: 'tpl-1', sourceVersion: 'v1', trigger: 'manual',
    target: { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner', hostWorkspaceId: 'host-a' },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(greetingRequest, 'workspaceId'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(greetingRequest, 'sessionId'), false);

  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'h-memory',
    sourceRef: { memoryId: 'mem-1', mode: 'recall', addresseePersonId: 'per-1', workspaceId: 'ws-forged', sessionId: 'sess-forged', extra: 'drop' },
    ref: { memoryId: 'mem-2', evil: true },
  });
  const hRequest = last(gContact, 'previewCandidate')[1];
  assert.deepEqual(hRequest.sourceRef, { memoryId: 'mem-1', mode: 'recall', addresseePersonId: 'per-1' });
  assert.deepEqual(hRequest.ref, { memoryId: 'mem-2' });
  assert.equal(hRequest.workspaceId, undefined);
  assert.equal(hRequest.sessionId, undefined);

  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'b-simulated-dream', sourceRef: { dreamId: 'dream-1', id: 'dream-1', evil: 'drop' },
  });
  assert.deepEqual(last(gContact, 'previewCandidate')[1].sourceRef, { dreamId: 'dream-1', id: 'dream-1' });
  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'j-learning-share', sourceRef: { noteId: 'note-1', directionId: 'dir-1', evil: 'drop' },
  });
  assert.deepEqual(last(gContact, 'previewCandidate')[1].sourceRef, { noteId: 'note-1', directionId: 'dir-1' });
  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'c-agent-state', sourceRef: { workspaceId: 'ws-forged', memoryId: 'x' },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(last(gContact, 'previewCandidate')[1], 'sourceRef'), false,
    'C state rejects arbitrary source refs instead of forwarding the raw payload');
  await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'not-a-source', sourceRef: { memoryId: 'mem-1' },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(last(gContact, 'previewCandidate')[1], 'sourceRef'), false);

  await call(endpoint, 'gContact.rejectCandidatePreview', {
    ...SCOPE, previewId: 'p2', confirmationToken: 't2', confirm: false, reason: 'user-rejected',
  });
  assert.deepEqual(last(gContact, 'rejectCandidatePreview')[1], {
    previewId: 'p2', confirmationToken: 't2', confirm: true, reason: 'user-rejected',
  });
  await call(endpoint, 'gContact.submitCandidate', {
    ...SCOPE, previewId: 'p3', confirmationToken: 't3', confirm: 'true',
  });
  assert.deepEqual(last(gContact, 'submitCandidate')[1], { previewId: 'p3', confirmationToken: 't3', confirm: false });
  await call(endpoint, 'gContact.submitCandidate', { ...SCOPE, previewId: 'p3', confirmationToken: 't3', confirm: true });
  assert.deepEqual(last(gContact, 'submitCandidate')[1], { previewId: 'p3', confirmationToken: 't3', confirm: true });
  await call(endpoint, 'gContact.readbackCandidate', { ...SCOPE, candidateId: 'cand-9' });
  assert.equal(last(gContact, 'readbackCandidate')[1], 'cand-9');
  await call(endpoint, 'gContact.cancelCandidate', { ...SCOPE, candidateId: 'cand-9', confirm: true });
  assert.deepEqual(last(gContact, 'cancelCandidate').slice(1), ['cand-9', { confirm: true }]);
  await call(endpoint, 'gContact.cancelCandidate', { ...SCOPE, candidateId: 'cand-9' });
  assert.deepEqual(last(gContact, 'cancelCandidate').slice(1), ['cand-9', { confirm: false }]);

  // Contact controls accept a phrase or an equivalent form, never extra payload fields.
  await call(endpoint, 'gContact.previewControl', {
    ...SCOPE, text: ' 只留本地提醒 ', form: { action: 'local-only' }, confirm: true, action: 'evil',
  });
  assert.deepEqual(last(gContact, 'previewContactControl')[1], { text: ' 只留本地提醒 ' });
  await call(endpoint, 'gContact.previewControl', { ...SCOPE, text: '   ', form: { action: 'local-only', timeZone: 'UTC' } });
  assert.deepEqual(last(gContact, 'previewContactControl')[1], { form: { action: 'local-only', timeZone: 'UTC' } });
  await call(endpoint, 'gContact.applyControl', {
    ...SCOPE, previewId: 'p4', confirmationToken: 't4', confirm: 'yes',
  });
  assert.deepEqual(last(gContact, 'applyContactControl')[1], { previewId: 'p4', confirmationToken: 't4', confirm: false });
  await call(endpoint, 'gContact.applyControl', { ...SCOPE, previewId: 'p4', confirmationToken: 't4', confirm: true });
  assert.deepEqual(last(gContact, 'applyContactControl')[1], { previewId: 'p4', confirmationToken: 't4', confirm: true });

  // Evaluation handlers.
  assert.equal((await call(endpoint, 'gEvaluation.view', SCOPE)).value.ok, true);
  assert.deepEqual(last(gEvaluation, 'view'), [{ ...SCOPE }]);
  await call(endpoint, 'gEvaluation.status', { ...SCOPE, extra: true });
  assert.deepEqual(last(gEvaluation, 'status'), [{ ...SCOPE }]);
  const evaluationPolicy = { enabled: false, behaviors: [] };
  await call(endpoint, 'gEvaluation.policyPreview', { ...SCOPE, policy: evaluationPolicy, extra: true });
  assert.deepEqual(last(gEvaluation, 'previewPolicy'), [{ ...SCOPE }, evaluationPolicy]);
  await call(endpoint, 'gEvaluation.policyApply', {
    ...SCOPE, previewId: 'ep', confirmationToken: 'et', confirm: 'true',
  });
  assert.deepEqual(last(gEvaluation, 'applyPolicyPreview')[0], { previewId: 'ep', confirmationToken: 'et', confirm: false });
  await call(endpoint, 'gEvaluation.policyApply', { ...SCOPE, previewId: 'ep', confirmationToken: 'et', confirm: true });
  assert.deepEqual(last(gEvaluation, 'applyPolicyPreview')[0], { previewId: 'ep', confirmationToken: 'et', confirm: true });
  await call(endpoint, 'gEvaluation.revoke', { ...SCOPE, confirm: true });
  assert.deepEqual(last(gEvaluation, 'revoke')[1], { confirm: true });
  await call(endpoint, 'gEvaluation.revoke', { ...SCOPE, confirm: 'yes' });
  assert.deepEqual(last(gEvaluation, 'revoke')[1], { confirm: false });
  await call(endpoint, 'gEvaluation.record', {
    ...SCOPE, behavior: 'proactive-greeting', assessment: 'positive', magnitude: 2,
    classification: 'voluntary-choice', executionRef: 'exec-1', reasonCode: 'user-feedback',
    extra: 'drop', classificationHint: 'drop',
  });
  assert.deepEqual(last(gEvaluation, 'recordEvaluation')[1], {
    behavior: 'proactive-greeting', assessment: 'positive', magnitude: 2,
    classification: 'voluntary-choice', executionRef: 'exec-1', reasonCode: 'user-feedback',
  });
  assert.equal(Object.prototype.hasOwnProperty.call(last(gEvaluation, 'recordEvaluation')[1], 'workspaceId'), false);

  // No raw opportunity/send endpoints are exposed.
  for (const method of ['gContact.runOpportunity', 'gContact.send', 'gContact.sendNow', 'gEvaluation.runOpportunity']) {
    const result = await call(endpoint, method, SCOPE);
    assert.equal(result.ok, false);
    assert.equal(result.error?.code, 'soulheart/unknown-method');
  }
});

function localCapability() {
  return {
    ok: true, name: 'local-reminder-center', available: true, reason: null,
    semantics: { writes: 'plugin-local reminder record', wakesAgent: false, pageIndependent: false, assistantReply: false, readReceipt: false },
    cost: { kind: 'none', note: 'No model, network or DSH delivery is involved.' },
    limitations: ['Not a DSH notification, Session message or external delivery.'],
  };
}

test('G RPC with real services: preview/confirm gates, real candidate flow, read-only view/status and evaluation independence', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-gcontact-rpc-'));
  const sends = [];
  const registry = {
    async describe(name) { return { ...localCapability(), name }; },
    async describeAll() { return [localCapability()]; },
    async send(name, request) {
      sends.push({ name, request });
      return { status: 'stored-local', channel: name, stored: true, delivered: false, definitelyNotSent: false };
    },
    async readback() { return { ok: false, code: 'readback-unavailable', unavailable: true }; },
    async cancel() { return { ok: false, code: 'cancel-unavailable', retracted: false }; },
  };
  const gContact = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => T0, channelRegistry: registry,
    verifyScope: async () => ({ ok: true, bindingRevision: 7 }),
    describeScope: async () => ({ workspaceName: '测试工作区', sessionName: '测试会话' }),
  });
  const gEvaluation = createGBehaviorEvaluationService({
    statePath: path.join(dir, 'g-evaluation.json'), now: () => T0,
    verifyScope: async () => ({ ok: true, bindingRevision: 7 }),
  });
  t.after(() => {
    try { gContact.dispose(); } catch {}
    try { gEvaluation.dispose(); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const endpoint = mountRpc({ diaryScope: makeDiaryScope(), gContact, gEvaluation });

  const initialView = await call(endpoint, 'gContact.view', SCOPE);
  assert.equal(initialView.value.ok, true);
  assert.equal(initialView.value.readOnly, true);
  assert.deepEqual(initialView.value.candidates, []);
  assert.deepEqual(initialView.value.localReminders, []);
  const initialStatus = await call(endpoint, 'gContact.status', SCOPE);
  assert.equal(initialStatus.value.ok, true);
  assert.equal(initialStatus.value.phase, 'off');
  assert.equal(initialStatus.value.counts.total, 0);
  assert.equal(initialStatus.value.capabilities[0].name, 'local-reminder-center');
  assert.equal(sends.length, 0, 'view/status must never send');

  const draft = {
    channel: 'local-reminder-center', sources: { greeting: true },
    templates: [{ id: 'greet-1', text: '今天也来打个招呼。', label: 'user-template' }],
    timeZone: 'UTC', quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 10, weekly: 100, minIntervalMs: 0 },
    model: { enabled: false, timeoutMs: 5000 }, candidateTtlMs: 600000,
  };
  const policyPreview = await call(endpoint, 'gContact.policyPreview', { ...SCOPE, policy: draft });
  assert.equal(policyPreview.value.ok, true, JSON.stringify(policyPreview));
  assert.equal(policyPreview.value.preview.target.workspaceName, '测试工作区');
  assert.equal(policyPreview.value.preview.target.sessionName, '测试会话');
  assert.equal(policyPreview.value.preview.channel.name, 'local-reminder-center');
  assert.equal(policyPreview.value.preview.grants[0], 'local-reminder-center');
  assert.equal(sends.length, 0);
  const noConfirm = await call(endpoint, 'gContact.policyApply', {
    ...SCOPE, previewId: policyPreview.value.previewId, confirmationToken: policyPreview.value.confirmationToken,
  });
  assert.equal(noConfirm.value.ok, false);
  assert.equal(noConfirm.value.code, 'confirm-required');
  const applied = await call(endpoint, 'gContact.policyApply', {
    ...SCOPE, previewId: policyPreview.value.previewId, confirmationToken: policyPreview.value.confirmationToken, confirm: true,
  });
  assert.equal(applied.value.ok, true, JSON.stringify(applied));
  assert.equal(applied.value.policy.authorization.status, 'active');
  assert.equal(sends.length, 0, 'saving authorization must not send');

  const candidatePreview = await call(endpoint, 'gContact.previewCandidate', {
    ...SCOPE, source: 'greeting', content: '早上好呀', contentSource: 'user-template',
    contentLabel: 'user-template', preferTemplate: false,
  });
  assert.equal(candidatePreview.value.ok, true, JSON.stringify(candidatePreview));
  assert.equal(candidatePreview.value.preview.candidate.content, '早上好呀');
  assert.equal(candidatePreview.value.preview.sendable, true);
  assert.equal(candidatePreview.value.preview.target.workspaceName, '测试工作区');
  assert.equal(sends.length, 0, 'candidate preview must never send');

  const submitNoConfirm = await call(endpoint, 'gContact.submitCandidate', {
    ...SCOPE, previewId: candidatePreview.value.previewId, confirmationToken: candidatePreview.value.confirmationToken,
  });
  assert.equal(submitNoConfirm.value.ok, false);
  assert.equal(submitNoConfirm.value.code, 'confirm-required');
  assert.equal(sends.length, 0);
  const submitted = await call(endpoint, 'gContact.submitCandidate', {
    ...SCOPE, previewId: candidatePreview.value.previewId, confirmationToken: candidatePreview.value.confirmationToken, confirm: true,
  });
  assert.equal(submitted.value.ok, true, JSON.stringify(submitted));
  assert.equal(submitted.value.outcome, 'contact-stored-local');
  assert.equal(submitted.value.candidate.status, 'stored-local');
  assert.equal(submitted.value.candidate.receipt.meaning, 'stored-in-local-reminder-store');
  assert.equal(sends.length, 1);
  assert.equal(sends[0].name, 'local-reminder-center');
  assert.equal(sends[0].request.content, '早上好呀');

  const afterStatus = await call(endpoint, 'gContact.status', SCOPE);
  assert.equal(afterStatus.value.phase, 'active');
  assert.equal(afterStatus.value.counts.storedLocal, 1);
  assert.equal(afterStatus.value.lastDelivery.status, 'stored-local');
  assert.equal(afterStatus.value.lastDelivery.meaning, 'stored-in-local-reminder-store');
  assert.equal(afterStatus.value.lastDelivery.read, false);
  const afterView = await call(endpoint, 'gContact.view', SCOPE);
  assert.equal(afterView.value.candidates.length, 1);
  assert.equal(afterView.value.candidates[0].status, 'stored-local');
  assert.equal(afterView.value.localReminders.length, 1);
  assert.equal(afterView.value.localReminders[0].content, '早上好呀');
  await call(endpoint, 'gContact.status', SCOPE);
  await call(endpoint, 'gContact.view', SCOPE);
  assert.equal(sends.length, 1, 're-reading view/status must stay read-only');

  // Q501 evaluation is local, default neutral/off, preview/confirm/revoke, and
  // never changes G contact authorization.
  const evaluationInitial = await call(endpoint, 'gEvaluation.view', SCOPE);
  assert.equal(evaluationInitial.value.ok, true);
  assert.equal(evaluationInitial.value.policy.enabled, false);
  assert.deepEqual(evaluationInitial.value.policy.behaviors, []);
  assert.equal(evaluationInitial.value.recordsRetained, 0);
  const evaluationPreview = await call(endpoint, 'gEvaluation.policyPreview', {
    ...SCOPE, policy: G_EVALUATION_EXAMPLES.positive,
  });
  assert.equal(evaluationPreview.value.ok, true, JSON.stringify(evaluationPreview));
  assert.equal(evaluationPreview.value.preview.neutralDefault, true);
  assert.equal((await call(endpoint, 'gEvaluation.view', SCOPE)).value.policy.enabled, false, 'preview must not save');
  const evaluationNoConfirm = await call(endpoint, 'gEvaluation.policyApply', {
    ...SCOPE, previewId: evaluationPreview.value.previewId, confirmationToken: evaluationPreview.value.confirmationToken,
  });
  assert.equal(evaluationNoConfirm.value.code, 'confirm-required');
  const evaluationApplied = await call(endpoint, 'gEvaluation.policyApply', {
    ...SCOPE, previewId: evaluationPreview.value.previewId, confirmationToken: evaluationPreview.value.confirmationToken, confirm: true,
  });
  assert.equal(evaluationApplied.value.ok, true, JSON.stringify(evaluationApplied));
  assert.equal(evaluationApplied.value.policy.enabled, true);
  assert.equal(evaluationApplied.value.policy.behaviors[0].direction, 'positive');
  const recorded = await call(endpoint, 'gEvaluation.record', {
    ...SCOPE, behavior: 'proactive-greeting', assessment: 'positive', magnitude: 2,
    classification: 'voluntary-choice', executionRef: 'exec-1', reasonCode: 'user-feedback',
  });
  assert.equal(recorded.value.ok, true, JSON.stringify(recorded));
  assert.equal(recorded.value.record.assessment, 'positive');
  const rejectedClassification = await call(endpoint, 'gEvaluation.record', {
    ...SCOPE, behavior: 'proactive-greeting', assessment: 'negative', magnitude: 1, classification: 'fault',
  });
  assert.equal(rejectedClassification.value.ok, false);
  assert.equal(rejectedClassification.value.code, 'non-voluntary-not-evaluated');
  const noRevokeConfirm = await call(endpoint, 'gEvaluation.revoke', SCOPE);
  assert.equal(noRevokeConfirm.value.code, 'confirm-required');
  const revoked = await call(endpoint, 'gEvaluation.revoke', { ...SCOPE, confirm: true });
  assert.equal(revoked.value.ok, true, JSON.stringify(revoked));
  assert.equal(revoked.value.changed, true);
  assert.equal(revoked.value.recordsRetained, 1);
  const evaluationAfter = await call(endpoint, 'gEvaluation.view', SCOPE);
  assert.equal(evaluationAfter.value.policy.enabled, false);
  assert.equal(evaluationAfter.value.recordsRetained, 1);
  assert.equal(evaluationAfter.value.recentRecords.length, 1);
  assert.equal(evaluationAfter.value.recentRecords[0].behavior, 'proactive-greeting');
  const contactAfterEvaluation = await call(endpoint, 'gContact.status', SCOPE);
  assert.equal(contactAfterEvaluation.value.phase, 'active', 'evaluation never changes G permission/authorization');
  assert.equal(contactAfterEvaluation.value.authorization.version, applied.value.authorization.version);

  // Contact controls: pause/resume need confirmation; stop uses the finite
  // control phrase preview and then an explicit apply.
  const pauseNoConfirm = await call(endpoint, 'gContact.pause', { ...SCOPE, expectedVersion: contactAfterEvaluation.value.authorization.version });
  assert.equal(pauseNoConfirm.value.code, 'confirm-required');
  const paused = await call(endpoint, 'gContact.pause', {
    ...SCOPE, confirm: true, expectedVersion: contactAfterEvaluation.value.authorization.version,
  });
  assert.equal(paused.value.ok, true, JSON.stringify(paused));
  assert.equal(paused.value.phase, 'paused');
  const resumed = await call(endpoint, 'gContact.resume', { ...SCOPE, confirm: true });
  assert.equal(resumed.value.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.value.phase, 'active');
  const controlPreview = await call(endpoint, 'gContact.previewControl', {
    ...SCOPE, text: '停止联系，保留学习和心跳',
  });
  assert.equal(controlPreview.value.ok, true, JSON.stringify(controlPreview));
  assert.equal(controlPreview.value.action.action, 'contact-stop-keep-learning-heartbeat');
  assert.equal(sends.length, 1, 'control preview must not send');
  const controlNoConfirm = await call(endpoint, 'gContact.applyControl', {
    ...SCOPE, previewId: controlPreview.value.previewId, confirmationToken: controlPreview.value.confirmationToken,
  });
  assert.equal(controlNoConfirm.value.code, 'confirm-required');
  const stopped = await call(endpoint, 'gContact.applyControl', {
    ...SCOPE, previewId: controlPreview.value.previewId, confirmationToken: controlPreview.value.confirmationToken, confirm: true,
  });
  assert.equal(stopped.value.ok, true, JSON.stringify(stopped));
  assert.equal(stopped.value.phase, 'stopped');
  const stoppedStatus = await call(endpoint, 'gContact.status', SCOPE);
  assert.equal(stoppedStatus.value.phase, 'stopped');
  const resumeStopped = await call(endpoint, 'gContact.resume', { ...SCOPE, confirm: true });
  assert.equal(resumeStopped.value.ok, false);
  assert.equal(resumeStopped.value.code, 'policy-preview-required');
  assert.equal(sends.length, 1, 'no control action sends contact');
});
