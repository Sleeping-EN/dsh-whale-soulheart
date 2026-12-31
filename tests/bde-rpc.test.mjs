import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSoulheartRpc } from '../src/host/rpc.js';

function mount(services, diaryScope) {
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
  registerSoulheartRpc(
    ctx, { snapshot: async () => ({}) }, null, null, null, null, null, null, null, null,
    diaryScope, null, null, null, null, null, null, services,
  );
  assert.ok(endpoint);
  return endpoint;
}

function call(endpoint, method, payload = {}) {
  return endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'client-request', method: 'soulheart', rpcId: 'bde-rpc', payload: { method, payload },
    }),
  })).then((response) => response.json());
}

test('4.13 BDE RPC derives owner scope from Host, forwards explicit confirmations, and exposes no Agent propose shortcuts', async () => {
  const calls = [];
  const sleep = {
    view: async (scope, options) => { calls.push(['sleep.view', scope, options]); return { ok: true }; },
    preview: async (scope, action, input) => { calls.push(['sleep.preview', scope, action, input]); return { ok: true, previewId: 'sp' }; },
    apply: async (scope, planId, options) => { calls.push(['sleep.apply', scope, planId, options]); return { ok: true }; },
    cancelPreview: async (scope, planId) => { calls.push(['sleep.cancelPreview', scope, planId]); return { ok: true }; },
    undo: async (scope, actionId, options) => { calls.push(['sleep.undo', scope, actionId, options]); return { ok: true }; },
    verify: async (scope, actionId) => { calls.push(['sleep.verify', scope, actionId]); return { ok: true }; },
    exportScope: async (scope) => { calls.push(['sleep.export', scope]); return { ok: true }; },
  };
  const dayPlan = {
    view: async (scope, options) => { calls.push(['dayplan.view', scope, options]); return { ok: true }; },
    preview: async (scope, action, input) => { calls.push(['dayplan.preview', scope, action, input]); return { ok: true }; },
    apply: async (scope, planId, options) => { calls.push(['dayplan.apply', scope, planId, options]); return { ok: true }; },
    cancelPreview: async (scope, planId) => { calls.push(['dayplan.cancelPreview', scope, planId]); return { ok: true }; },
    undo: async (scope, actionId, options) => { calls.push(['dayplan.undo', scope, actionId, options]); return { ok: true }; },
    verify: async (scope, actionId) => { calls.push(['dayplan.verify', scope, actionId]); return { ok: true }; },
    exportScope: async (scope) => { calls.push(['dayplan.export', scope]); return { ok: true }; },
    acceptProposal: async (scope, proposalId, options) => { calls.push(['dayplan.acceptProposal', scope, proposalId, options]); return { ok: true }; },
    rejectProposal: async (scope, proposalId, options) => { calls.push(['dayplan.rejectProposal', scope, proposalId, options]); return { ok: true }; },
  };
  const dateOccasion = {
    view: async (scope, options) => { calls.push(['dates.view', scope, options]); return { ok: true }; },
    preview: async (scope, action, input) => { calls.push(['dates.preview', scope, action, input]); return { ok: true }; },
    apply: async (scope, planId, options) => { calls.push(['dates.apply', scope, planId, options]); return { ok: true }; },
    cancelPreview: async (scope, planId) => { calls.push(['dates.cancelPreview', scope, planId]); return { ok: true }; },
    undo: async (scope, actionId, options) => { calls.push(['dates.undo', scope, actionId, options]); return { ok: true }; },
    verify: async (scope, actionId) => { calls.push(['dates.verify', scope, actionId]); return { ok: true }; },
    exportScope: async (scope) => { calls.push(['dates.export', scope]); return { ok: true }; },
    listCandidates: async (scope, options) => { calls.push(['dates.listCandidates', scope, options]); return { ok: true }; },
    acceptCandidate: async (scope, candidateId, options) => { calls.push(['dates.acceptCandidate', scope, candidateId, options]); return { ok: true }; },
    rejectCandidate: async (scope, candidateId, options) => { calls.push(['dates.rejectCandidate', scope, candidateId, options]); return { ok: true }; },
  };
  const trusted = { workspaceId: 'ws-bde', sessionId: 'sess-bde', contextAudience: 'owner' };
  const forwarded = { ...trusted, ownerReview: true };
  let allow = true;
  const diaryScope = async (input) => {
    if (!allow) return { ok: false, code: 'diary-scope-denied' };
    if (input.workspaceId !== trusted.workspaceId || input.sessionId !== trusted.sessionId
      || input.contextAudience !== 'owner') return { ok: false, code: 'diary-scope-denied' };
    return { ok: true, scope: { ...trusted } };
  };
  const endpoint = mount({ sleep, dayPlan, dateOccasion }, diaryScope);

  let response = await call(endpoint, 'sleep.view', { ...trusted, contextAudience: 'friend:spoof', options: { reveal: true }, scope: { workspaceId: 'evil' } });
  assert.equal(response.result.ok, true);
  assert.equal(calls.at(-1)[0], 'sleep.view');
  assert.deepEqual(calls.at(-1)[1], forwarded);
  assert.deepEqual(calls.at(-1)[2], { reveal: true });

  await call(endpoint, 'sleep.preview', { ...trusted, action: 'suppress-night', input: { timeZone: 'Asia/Shanghai' } });
  assert.deepEqual(calls.at(-1), ['sleep.preview', forwarded, 'suppress-night', { timeZone: 'Asia/Shanghai' }]);
  await call(endpoint, 'sleep.apply', { ...trusted, previewId: 'sp', confirmationToken: 'tok', confirm: true });
  assert.deepEqual(calls.at(-1), ['sleep.apply', forwarded, 'sp', { confirmationToken: 'tok', confirm: true }]);
  await call(endpoint, 'sleep.undo', { ...trusted, actionId: 'act-1', confirm: true });
  assert.deepEqual(calls.at(-1)[2], 'act-1');
  assert.equal(calls.at(-1)[3].confirm, true);

  await call(endpoint, 'dayplan.acceptProposal', { ...trusted, proposalId: 'prop-1', confirm: true });
  assert.deepEqual(calls.at(-1), ['dayplan.acceptProposal', forwarded, 'prop-1', { confirm: true }]);
  await call(endpoint, 'dayplan.rejectProposal', { ...trusted, proposalId: 'prop-2', confirm: false, reason: 'not now' });
  assert.equal(calls.at(-1)[3].confirm, false);
  assert.equal(calls.at(-1)[3].reason, 'not now');

  await call(endpoint, 'dates.acceptCandidate', { ...trusted, candidateId: 'cand-1', confirm: true });
  assert.deepEqual(calls.at(-1), ['dates.acceptCandidate', forwarded, 'cand-1', { confirm: true }]);
  await call(endpoint, 'dates.rejectCandidate', { ...trusted, candidateId: 'cand-2', confirm: true, reason: 'wrong start' });
  assert.equal(calls.at(-1)[3].confirm, true);
  assert.equal(calls.at(-1)[3].reason, 'wrong start');
  await call(endpoint, 'dates.listCandidates', { ...trusted, options: { status: 'pending' } });
  assert.deepEqual(calls.at(-1)[2], { status: 'pending' });

  for (const method of ['sleep.propose', 'dayplan.propose', 'dayplan.proposePlan', 'dates.proposeEvent', 'dates.reminders']) {
    response = await call(endpoint, method, { ...trusted, confirm: true });
    assert.equal(response.result.error.code, 'soulheart/unknown-method', method);
  }
  response = await call(endpoint, 'sleep.apply', { previewId: 'sp', confirmationToken: 'tok', confirm: true });
  assert.equal(response.result.value.code, 'bde-scope-required');
  assert.equal(response.result.ok, true);

  const before = calls.length;
  allow = false;
  response = await call(endpoint, 'dayplan.preview', { ...trusted, action: 'create-plan', input: { title: 'x' } });
  assert.equal(response.result.value.code, 'diary-scope-denied');
  assert.equal(calls.length, before);
});
