import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSoulheartRpc } from '../src/host/rpc.js';

function mount(integration, diaryScope) {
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
  registerSoulheartRpc(ctx, { snapshot: async () => ({}) }, null, null, null, null, null, null, null, null, diaryScope, null, null, null, null, null, integration);
  assert.ok(endpoint);
  return endpoint;
}
function call(endpoint, method, payload = {}) {
  return endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'integration-rpc', payload: { method, payload } }),
  })).then((response) => response.json());
}

test('4.12 integration RPC derives scope from the Host registry, maps confirmations, and does not expose Agent-only propose/confirm shortcuts', async () => {
  const calls = [];
  const integration = {
    view: async (...args) => { calls.push(['view', args]); return { ok: true, view: {} }; },
    onboardingPlan: async (input) => { calls.push(['onboardingPlan', input]); return { ok: true, plan: { planId: 'p1' } }; },
    onboardingPreview: async (input) => { calls.push(['onboardingPreview', input]); return { ok: true }; },
    wishPreview: async (input) => { calls.push(['wishPreview', input]); return { ok: true, plan: { planId: 'w2' } }; },
    planApply: async (planId, options) => { calls.push(['planApply', planId, options]); return { ok: true }; },
    planReject: async (planId, options) => { calls.push(['planReject', planId, options]); return { ok: true }; },
    planUndoApply: async (planId, options) => { calls.push(['planUndoApply', planId, options]); return { ok: true }; },
    feedbackRecord: async (input) => { calls.push(['feedbackRecord', input]); return { ok: true }; },
    exitApply: async (input) => { calls.push(['exitApply', input]); return { ok: true }; },
  };
  const trusted = { workspaceId: 'ws-trusted', sessionId: 'session-trusted', contextAudience: 'owner' };
  let allow = true;
  const diaryScope = async (input) => {
    if (!allow) return { ok: false, code: 'diary-scope-denied' };
    if (input.workspaceId !== trusted.workspaceId || input.sessionId !== trusted.sessionId) return { ok: false, code: 'diary-scope-denied' };
    assert.equal(input.contextAudience, 'owner', 'the integration entry always binds the owner audience');
    return { ok: true, scope: { ...trusted, contextAudience: 'owner' } };
  };
  const endpoint = mount(integration, diaryScope);

  let result = await call(endpoint, 'integration.view');
  assert.equal(result.result.ok, true);
  assert.equal(calls.at(-1)[0], 'view');
  assert.equal(calls.at(-1)[1][0], null, 'view without a trusted scope passes null, never a payload path/scope');

  result = await call(endpoint, 'integration.wishPreview', {
    workspaceId: trusted.workspaceId, sessionId: trusted.sessionId, contextAudience: 'friend:spoof', text: '把我的作息调晚 30 分钟。',
    scope: { workspaceId: 'ws-evil', sessionId: 'session-evil', contextAudience: 'friend' },
  });
  assert.equal(result.result.ok, true);
  const previewCall = calls.at(-1);
  assert.equal(previewCall[0], 'wishPreview');
  assert.equal(previewCall[1].scope.workspaceId, trusted.workspaceId);
  assert.equal(previewCall[1].scope.sessionId, trusted.sessionId);
  assert.equal(previewCall[1].scope.contextAudience, 'owner');
  assert.equal(previewCall[1].text, '把我的作息调晚 30 分钟。');

  result = await call(endpoint, 'integration.planApply', {
    planId: 'p1', confirm: false, workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[0], 'planApply');
  assert.equal(calls.at(-1)[1], 'p1');
  assert.equal(calls.at(-1)[2].confirm, false);
  assert.deepEqual(calls.at(-1)[2].scope, trusted);
  result = await call(endpoint, 'integration.planApply', {
    planId: 'p1', confirm: true, workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[2].confirm, true);

  await call(endpoint, 'integration.planReject', {
    planId: 'agent-plan', confirm: true, workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[0], 'planReject');
  assert.equal(calls.at(-1)[2].confirm, true);

  await call(endpoint, 'integration.feedbackRecord', {
    targetId: 'heartbeat:current', reason: '太频繁', workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[1].explicit, false, 'a caller must explicitly mark user feedback');
  await call(endpoint, 'integration.feedbackRecord', {
    targetId: 'heartbeat:current', reason: '太频繁', explicit: true,
    workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[1].explicit, true);

  await call(endpoint, 'integration.exitApply', {
    confirm: true, previewToken: 'exit-preview-token-rpc', workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(calls.at(-1)[0], 'exitApply');
  assert.equal(calls.at(-1)[1].confirm, true);
  assert.equal(calls.at(-1)[1].restoreConfig, true);
  assert.equal(calls.at(-1)[1].previewToken, 'exit-preview-token-rpc');

  for (const method of ['integration.agentPropose', 'integration.agentWithdraw', 'integration.forceApply', 'integration.confirmWithoutScope']) {
    const response = await call(endpoint, method, { workspaceId: trusted.workspaceId, sessionId: trusted.sessionId, confirm: true });
    assert.equal(response.result.error.code, 'soulheart/unknown-method', method);
  }
  const before = calls.length;
  allow = false;
  result = await call(endpoint, 'integration.onboardingPlan', {
    presetId: 'minimal', workspaceId: trusted.workspaceId, sessionId: trusted.sessionId,
  });
  assert.equal(result.result.value.code, 'diary-scope-denied');
  assert.equal(calls.length, before, 'denied scope reaches no integration operation');
});
