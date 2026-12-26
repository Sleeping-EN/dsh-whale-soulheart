import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSoulheartRpc } from '../src/host/rpc.js';

function mount(service, changeService = null, routineService = null, heartbeatService = null) {
  let endpoint;
  let dispose;
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['connection']);
      callback({
        connection: { fetch: { register(value) { endpoint = value; return () => {}; } } },
        effect(setup) { dispose = setup(); },
      });
    },
  };
  registerSoulheartRpc(ctx, service, changeService, routineService, heartbeatService);
  assert.ok(endpoint);
  return { endpoint, dispose };
}

function call(endpoint, payload, overrides = {}) {
  const message = overrides.message ?? {
    type: 'client-request', method: 'soulheart', rpcId: 'test-rpc', payload,
  };
  const request = new Request('http://localhost/api/soulheart', {
    method: overrides.method ?? 'POST',
    headers: overrides.headers ?? { 'content-type': 'application/json' },
    body: overrides.body ?? JSON.stringify(message),
  });
  return endpoint.fetch(request);
}

test('RPC rejects non-POST and malformed envelopes before calling the service', async () => {
  let calls = 0;
  const { endpoint } = mount({ snapshot: async () => { calls += 1; return {}; } });
  assert.equal((await endpoint.fetch(new Request('http://localhost/api/soulheart'))).status, 405);
  const malformed = await call(endpoint, undefined, { body: '{' });
  assert.equal((await malformed.json()).result.error.code, 'soulheart/bad-request');
  const wrongType = await call(endpoint, undefined, { message: { type: 'other' } });
  assert.equal((await wrongType.json()).result.error.code, 'soulheart/bad-request');
  const arrayPayload = await call(endpoint, { method: 'snapshot', payload: [] });
  assert.equal((await arrayPayload.json()).result.error.code, 'soulheart/bad-request');
  assert.equal(calls, 0);
});

test('unknown and prototype-named RPC methods are rejected without calling a service', async () => {
  let calls = 0;
  const { endpoint } = mount({ snapshot: async () => { calls += 1; return {}; } });
  for (const method of ['unknown', 'toString', 'constructor', '__proto__']) {
    const response = await call(endpoint, { method });
    const result = (await response.json()).result;
    assert.equal(result.error.code, 'soulheart/unknown-method', method);
  }
  assert.equal(calls, 0);
});

test('raw rollback and arbitrary write/delete methods are not RPC handlers', async () => {
  let calls = 0;
  const { endpoint } = mount({ snapshot: async () => { calls += 1; return {}; } });
  const methods = [
    'state.writeRaw',
    'state.writeRollback',
    'state.removeForRollback',
    'state.writeStateTextAtomicallyForRollback',
    'state.removeStateFileForRollback',
    'backups.delete',
  ];
  for (const method of methods) {
    const response = await call(endpoint, { method, payload: { text: 'arbitrary bytes', path: 'C:\\secret' } });
    const result = (await response.json()).result;
    assert.equal(result.ok, false, method);
    assert.equal(result.error.code, 'soulheart/unknown-method', method);
  }
  assert.equal(calls, 0);
});

test('snapshot ignores payload path fields and returns only the service value', async () => {
  let received;
  const { endpoint } = mount({ snapshot: async (...args) => { received = args; return { state: 'ok' }; } });
  const response = await call(endpoint, { method: 'snapshot', payload: { path: 'C:\\anywhere\\secret.json' } });
  const body = await response.json();
  assert.deepEqual(body.result, { ok: true, value: { state: 'ok' } });
  assert.equal(received.length, 0);
});

test('changes.undo requires explicit confirmation and delegates only when confirmed', async () => {
  const calls = [];
  const changeService = {
    undo: async (planId, payload) => {
      calls.push({ planId, payload });
      if (payload.confirm !== true) return { ok: false, code: 'confirmation-required' };
      return { ok: true, undone: true };
    },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, changeService);
  const denied = await (await call(endpoint, { method: 'changes.undo', payload: { planId: 'plan-1' } })).json();
  assert.equal(denied.result.value.ok, false);
  assert.equal(denied.result.value.code, 'confirmation-required');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].payload.confirm, undefined);

  const allowed = await (await call(endpoint, { method: 'changes.undo', payload: { planId: 'plan-1', confirm: true } })).json();
  assert.equal(allowed.result.value.undone, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].planId, 'plan-1');
  assert.equal(calls[1].payload.confirm, true);
});

test('changes.resetHistory requires explicit confirmation and delegates only when confirmed', async () => {
  const calls = [];
  const changeService = {
    resetHistory: (payload) => {
      calls.push(payload);
      if (payload.confirm !== true) return { ok: false, code: 'confirmation-required' };
      return { ok: true, reset: true, quarantined: [] };
    },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, changeService);
  const denied = await (await call(endpoint, { method: 'changes.resetHistory', payload: {} })).json();
  assert.equal(denied.result.value.ok, false);
  assert.equal(denied.result.value.code, 'confirmation-required');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].confirm, undefined);

  const allowed = await (await call(endpoint, { method: 'changes.resetHistory', payload: { confirm: true } })).json();
  assert.equal(allowed.result.value.reset, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].confirm, true);
});

test('changes.clearHistory requires explicit confirmation and delegates only when confirmed', async () => {
  const calls = [];
  const changeService = {
    clearHistory: (payload) => {
      calls.push(payload);
      if (payload.confirm !== true) return { ok: false, code: 'confirmation-required' };
      return { ok: true, cleared: true };
    },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, changeService);
  const denied = await (await call(endpoint, { method: 'changes.clearHistory', payload: {} })).json();
  assert.equal(denied.result.value.ok, false);
  assert.equal(denied.result.value.code, 'confirmation-required');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].confirm, undefined);

  const allowed = await (await call(endpoint, { method: 'changes.clearHistory', payload: { confirm: true } })).json();
  assert.equal(allowed.result.value.cleared, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].confirm, true);
});

test('mutation snapshots include the current change list when the Dashboard change service is mounted', async () => {
  const changeService = {
    list: () => [{ planId: 'p1', status: 'applied' }],
    undo: async () => ({ ok: true }),
  };
  const { endpoint } = mount({
    snapshot: async () => ({}),
    initialize: async () => ({ ok: true, snapshot: { state: { status: 'ok' } } }),
  }, changeService);
  const body = await (await call(endpoint, { method: 'state.initialize', payload: {} })).json();
  assert.deepEqual(body.result.value.snapshot, {
    state: { status: 'ok' },
    changes: [{ planId: 'p1', status: 'applied' }],
  });
});

test('mutation snapshots include the full live history warnings from changeService.viewState', async () => {
  const view = {
    changes: [{ planId: 'p1', status: 'applied' }],
    historyWarning: 'history-epoch-invalid',
    historyWarnings: [{ domain: 'daily', kind: 'read', code: 'history-epoch-invalid' }],
  };
  const changeService = {
    viewState: () => view,
    list: () => view.changes,
    undo: async () => ({ ok: true }),
  };
  const { endpoint } = mount({
    snapshot: async () => ({ state: { status: 'ok' }, ...view }),
    initialize: async () => ({ ok: true, snapshot: { state: { status: 'ok' } } }),
  }, changeService);
  const body = await (await call(endpoint, { method: 'state.initialize', payload: {} })).json();
  assert.deepEqual(body.result.value.snapshot, { state: { status: 'ok' }, ...view });
});

test('routine RPC routes preview, cancel, apply, verify and undo to the shared routine service with confirmation', async () => {
  const calls = [];
  const routineService = {
    previewText: async (payload) => { calls.push(['previewText', payload]); return { ok: true, plan: { planId: 'routine-1' } }; },
    previewRoutine: async (payload) => { calls.push(['preview', payload]); return { ok: true, plan: { planId: 'routine-2' } }; },
    previewMigration: async (payload) => { calls.push(['migrationPreview', payload]); return { ok: true, plan: { planId: 'routine-3' } }; },
    describePlan: async (planId) => { calls.push(['describe', planId]); return { ok: true, plan: { planId } }; },
    cancelPreview: async (planId) => { calls.push(['cancel', planId]); return { ok: true, cancelled: true }; },
    verifyPlan: async (planId) => { calls.push(['verify', planId]); return { ok: true, verified: true }; },
    applyPlanForUser: async (planId, options) => {
      calls.push(['apply', planId, options]);
      if (options?.confirm !== true) return { ok: false, code: 'confirmation-required' };
      return { ok: true, applied: true };
    },
    undoPlanForUser: async (planId, options) => {
      calls.push(['undo', planId, options]);
      if (options?.confirm !== true) return { ok: false, code: 'confirmation-required' };
      return { ok: true, undone: true };
    },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, null, routineService);
  const preview = await (await call(endpoint, { method: 'routine.previewText', payload: { request: '以后 23 点睡，早上 7 点起', timeZone: 'Asia/Shanghai' } })).json();
  assert.equal(preview.result.value.plan.planId, 'routine-1');
  await (await call(endpoint, { method: 'routine.preview', payload: { timeZone: 'Asia/Shanghai' } })).json();
  await (await call(endpoint, { method: 'routine.migrationPreview', payload: { timeZone: 'Asia/Shanghai' } })).json();
  await (await call(endpoint, { method: 'routine.describe', payload: { planId: 'routine-1' } })).json();
  await (await call(endpoint, { method: 'routine.cancel', payload: { planId: 'routine-1' } })).json();
  await (await call(endpoint, { method: 'routine.verify', payload: { planId: 'routine-1' } })).json();
  const denied = await (await call(endpoint, { method: 'routine.apply', payload: { planId: 'routine-1' } })).json();
  assert.equal(denied.result.value.code, 'confirmation-required');
  const applied = await (await call(endpoint, { method: 'routine.apply', payload: { planId: 'routine-1', confirm: true } })).json();
  assert.equal(applied.result.value.applied, true);
  const undo = await (await call(endpoint, { method: 'routine.undo', payload: { planId: 'routine-1', confirm: true } })).json();
  assert.equal(undo.result.value.undone, true);
  assert.deepEqual(calls, [
    ['previewText', { request: '以后 23 点睡，早上 7 点起', timeZone: 'Asia/Shanghai' }],
    ['preview', { timeZone: 'Asia/Shanghai' }],
    ['migrationPreview', { timeZone: 'Asia/Shanghai' }],
    ['describe', 'routine-1'],
    ['cancel', 'routine-1'],
    ['verify', 'routine-1'],
    ['apply', 'routine-1', { confirm: undefined }],
    ['apply', 'routine-1', { confirm: true }],
    ['undo', 'routine-1', { confirm: true }],
  ]);
});

test('routine RPC methods are unknown when no routine service is mounted', async () => {
  const { endpoint } = mount({ snapshot: async () => ({}) });
  const body = await (await call(endpoint, { method: 'routine.previewText', payload: {} })).json();
  assert.equal(body.result.error.code, 'soulheart/unknown-method');
});

test('handler failures are returned as generic internal errors without leaking details', async () => {
  const { endpoint } = mount({ snapshot: async () => { throw new Error('private details 123'); } });
  const body = await (await call(endpoint, { method: 'snapshot' })).json();
  assert.equal(body.result.ok, false);
  assert.equal(body.result.error.code, 'soulheart/internal');
  assert.equal(JSON.stringify(body).includes('private details 123'), false);
});

test('RPC internal errors do not echo sensitive plan text', async () => {
  const canary = 'PRIVATE_TODAY_PLAN_CANARY_7f4a9c';
  const { endpoint } = mount({
    snapshot: async () => { throw new Error(`could not read ${canary}`); },
  });
  const body = await (await call(endpoint, { method: 'snapshot' })).json();
  assert.equal(body.result.ok, false);
  assert.equal(body.result.error.code, 'soulheart/internal');
  assert.equal(JSON.stringify(body).includes(canary), false);
  assert.equal(JSON.stringify(body).includes('could not read'), false);
});

test('a disposed RPC returns reloading instead of invoking the service', async () => {
  let calls = 0;
  const { endpoint, dispose } = mount({ snapshot: async () => { calls += 1; return {}; } });
  dispose();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const body = await (await call(endpoint, { method: 'snapshot' })).json();
  assert.equal(body.result.error.code, 'soulheart/reloading');
  assert.equal(calls, 0);
});

test('heartbeat RPC methods delegate to the shared service and only pass a dashboard confirmation after confirm:true', async () => {
  const calls = [];
  const heartbeatService = {
    viewState: async () => ({ ok: true, phase: 'off' }),
    authorize: async (input) => {
      calls.push(['authorize', input]);
      return input.confirmation?.kind === 'dashboard' && input.confirmation.confirm === true
        ? { ok: true, phase: 'active' }
        : { ok: false, code: 'confirmation-required' };
    },
    pause: async (input) => { calls.push(['pause', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    resume: async (input) => { calls.push(['resume', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    cancel: async (input) => { calls.push(['cancel', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, null, null, heartbeatService);
  const view = await (await call(endpoint, { method: 'heartbeat.view', payload: {} })).json();
  assert.deepEqual(view.result.value, { ok: true, phase: 'off' });

  const denied = await (await call(endpoint, { method: 'heartbeat.authorize', payload: {
    sessionId: 'session-a', intervalMinutes: 60,
  } })).json();
  assert.equal(denied.result.value.code, 'confirmation-required');
  assert.equal(calls.at(-1)[1].confirmation, null);

  const allowed = await (await call(endpoint, { method: 'heartbeat.authorize', payload: {
    sessionId: 'session-a', intervalMinutes: 60, confirm: true,
  } })).json();
  assert.equal(allowed.result.value.phase, 'active');
  assert.deepEqual(calls.at(-1)[1].confirmation, { kind: 'dashboard', confirm: true });
  assert.equal(calls.at(-1)[1].sessionId, 'session-a');
  assert.equal(calls.at(-1)[1].intervalMinutes, 60);

  for (const method of ['pause', 'resume', 'cancel']) {
    const before = calls.length;
    const no = await (await call(endpoint, { method: `heartbeat.${method}`, payload: {} })).json();
    assert.equal(no.result.value.code, 'confirmation-required');
    assert.equal(calls[before][1].confirmation, null);
    const yes = await (await call(endpoint, { method: `heartbeat.${method}`, payload: { confirm: true } })).json();
    assert.equal(yes.result.value.ok, true);
    assert.deepEqual(calls.at(-1)[1].confirmation, { kind: 'dashboard', confirm: true });
  }
});

test('dynamic heartbeat RPC routes preview, save, authorize and undo through the shared service with explicit confirmation', async () => {
  const calls = [];
  const withConfirmation = (name) => async (input) => {
    calls.push([name, input]);
    return input?.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' };
  };
  const heartbeatService = {
    viewState: async () => ({ ok: true, phase: 'off' }),
    previewDynamic: async (input) => { calls.push(['previewDynamic', input]); return { ok: true, previewId: 'preview-1' }; },
    saveDynamicPlan: withConfirmation('saveDynamicPlan'),
    authorizeDynamic: withConfirmation('authorizeDynamic'),
    undoDynamicPlan: withConfirmation('undoDynamicPlan'),
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, null, null, heartbeatService);
  const preview = await (await call(endpoint, {
    method: 'heartbeat.dynamicPreview', payload: { plan: { baseMinutes: 60, minMinutes: 40, maxMinutes: 90 } },
  })).json();
  assert.equal(preview.result.value.previewId, 'preview-1');
  assert.equal(calls.at(-1)[0], 'previewDynamic');
  assert.equal(calls.at(-1)[1].baseMinutes, 60);

  for (const [method, serviceName, payload] of [
    ['heartbeat.dynamicSave', 'saveDynamicPlan', { previewId: 'preview-1', confirmationToken: 'tok' }],
    ['heartbeat.dynamicAuthorize', 'authorizeDynamic', { sessionId: 'session-a', planRevision: 3 }],
    ['heartbeat.dynamicUndo', 'undoDynamicPlan', {}],
  ]) {
    const denied = await (await call(endpoint, { method, payload })).json();
    assert.equal(denied.result.value.code, 'confirmation-required');
    assert.equal(calls.at(-1)[1].confirmation, null);
    const allowed = await (await call(endpoint, { method, payload: { ...payload, confirm: true } })).json();
    assert.equal(allowed.result.value.ok, true);
    assert.deepEqual(calls.at(-1)[1].confirmation, { kind: 'dashboard', confirm: true });
    assert.equal(calls.at(-1)[0], serviceName);
  }
  assert.equal(calls.find(([name]) => name === 'authorizeDynamic')[1].sessionId, 'session-a');
  assert.equal(calls.find(([name]) => name === 'authorizeDynamic')[1].planRevision, 3);
});

test('one-shot heartbeat RPC routes preview and reject without confirm, but accept requires confirm:true', async () => {
  const calls = [];
  const heartbeatService = {
    viewState: async () => ({ ok: true, phase: 'off' }),
    previewDynamicOneShot: async (input) => { calls.push(['previewDynamicOneShot', input]); return { ok: true, proposalId: 'proposal-1' }; },
    acceptDynamicOneShot: async (input) => { calls.push(['acceptDynamicOneShot', input]); return input.confirmation ? { ok: true } : { ok: false, code: 'confirmation-required' }; },
    rejectDynamicOneShot: async (input) => { calls.push(['rejectDynamicOneShot', input]); return { ok: true, rejected: true }; },
    closeDynamicOneShot: async (input) => { calls.push(['closeDynamicOneShot', input]); return input.confirmation ? { ok: true, closed: true, outcome: 'closed' } : { ok: false, code: 'confirmation-required' }; },
  };
  const { endpoint } = mount({ snapshot: async () => ({}) }, null, null, heartbeatService);
  const preview = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotPreview', payload: { deltaMinutes: 15, expiresInMinutes: 180 } })).json();
  assert.equal(preview.result.value.proposalId, 'proposal-1');
  assert.equal(calls.at(-1)[1].deltaMinutes, 15);
  assert.equal(calls.at(-1)[1].proposedBy, 'dashboard');
  const rejected = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotReject', payload: { proposalId: 'proposal-1' } })).json();
  assert.equal(rejected.result.value.rejected, true);
  assert.equal(calls.at(-1)[0], 'rejectDynamicOneShot');
  const denied = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotAccept', payload: { proposalId: 'proposal-1', confirmationToken: 'tok' } })).json();
  assert.equal(denied.result.value.code, 'confirmation-required');
  assert.equal(calls.at(-1)[1].confirmation, null);
  const allowed = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotAccept', payload: { proposalId: 'proposal-1', confirmationToken: 'tok', confirm: true } })).json();
  assert.equal(allowed.result.value.ok, true);
  assert.deepEqual(calls.at(-1)[1].confirmation, { kind: 'dashboard', confirm: true });
  assert.equal(calls.at(-1)[1].proposalId, 'proposal-1');
  const closeDenied = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotClose', payload: {} })).json();
  assert.equal(closeDenied.result.value.code, 'confirmation-required');
  const closed = await (await call(endpoint, { method: 'heartbeat.dynamicOneShotClose', payload: { confirm: true } })).json();
  assert.equal(closed.result.value.closed, true);
  assert.equal(calls.at(-1)[0], 'closeDynamicOneShot');
  assert.deepEqual(calls.at(-1)[1].confirmation, { kind: 'dashboard', confirm: true });
});
