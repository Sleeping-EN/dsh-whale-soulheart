import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSoulheartRpc } from '../src/host/rpc.js';

function mount(service, changeService = null) {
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
  registerSoulheartRpc(ctx, service, changeService);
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
