import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSoulheartRpc } from '../src/host/rpc.js';

const INTERNAL_FAILURE = {
  code: 'soulheart/internal',
  message: 'The state service could not complete this request.',
  details: {},
};

function captureLogger() {
  const entries = [];
  const logger = {
    warn: (...args) => entries.push(args),
    error: (...args) => entries.push(args),
    info: (...args) => entries.push(args),
    debug: (...args) => entries.push(args),
  };
  return { logger, entries };
}

function mount(service, { ctxExtra = {}, changeService = null } = {}) {
  let endpoint;
  let dispose;
  const ctx = {
    ...ctxExtra,
    inject(names, callback) {
      assert.deepEqual(names, ['connection']);
      callback({
        connection: { fetch: { register(value) { endpoint = value; return () => {}; } } },
        effect(setup) { dispose = setup(); },
      });
    },
  };
  registerSoulheartRpc(ctx, service, changeService);
  assert.ok(endpoint, 'RPC endpoint is registered');
  return { endpoint, dispose };
}

function call(endpoint, payload, rpcId = 'rpc-observability-1') {
  const message = { type: 'client-request', method: 'soulheart', rpcId, payload };
  const request = new Request('http://localhost/api/soulheart', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
  });
  return endpoint.fetch(request);
}

function expectClientFailure(body, rpcId) {
  assert.deepEqual(body, {
    type: 'server-response',
    rpcId,
    result: { ok: false, error: INTERNAL_FAILURE },
  }, 'the client-visible failure envelope stays generic and compatible');
}

test('RPC handler failure is logged with method/rpcId/error identity but the client response stays unchanged', async () => {
  const canary = 'RPC_SECRET_CANARY_4b9d2f0a';
  const token = 'rpc-token-canary-77c1';
  const diary = 'private diary body that must never be logged';
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({
    snapshot: async () => {
      const error = new Error(`could not read ${canary} at C:\\Users\\gse20\\.dsh\\profiles\\desktop\\state.json`);
      error.code = 'EACCES';
      throw error;
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, {
    method: 'snapshot',
    payload: { secret: canary, token, note: diary, nested: { workspaceId: 'ws_legacy' } },
  })).json();
  expectClientFailure(body, 'rpc-observability-1');
  assert.equal(JSON.stringify(body).includes(canary), false, 'response never carries the error text');

  assert.equal(entries.length, 1, 'one failure emits exactly one host log entry');
  const [label, line] = entries[0];
  assert.equal(label, '[soulheart.rpc] handler failed');
  assert.equal(typeof line, 'string');
  const record = JSON.parse(line);
  assert.equal(record.event, 'rpc-handler-failed');
  assert.equal(record.method, 'snapshot');
  assert.equal(record.rpcId, 'rpc-observability-1');
  assert.equal(record.errorName, 'Error');
  assert.equal(record.errorCode, 'EACCES');
  assert.equal(record.message, '[redacted: echoed request payload]',
    'a message echoing a request value is dropped rather than partially redacted');
  const logged = entries.flat().join(' ');
  for (const secret of [canary, token, diary, 'Users\\gse20', 'state.json']) {
    assert.equal(logged.includes(secret), false, `log must not contain ${secret}`);
  }
  assert.deepEqual(Object.keys(record).sort(), ['errorCode', 'errorName', 'event', 'message', 'method', 'rpcId']);
  assert.equal('stack' in record, false);
  assert.equal('payload' in record, false);
});

test('RPC handler failure log redacts host paths in an error message that does not echo the payload', async () => {
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({
    snapshot: async () => {
      const error = new Error('cannot open C:\\Users\\gse20\\.dsh\\profiles\\desktop\\state.json');
      error.name = 'StateReadError';
      throw error;
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, { method: 'snapshot', payload: { query: 'ordinary' } })).json();
  expectClientFailure(body, 'rpc-observability-1');
  assert.equal(entries.length, 1);
  const record = JSON.parse(entries[0][1]);
  assert.equal(record.method, 'snapshot');
  assert.equal(record.errorName, 'StateReadError');
  assert.equal(record.message, 'cannot open [path]');
  assert.equal(record.errorCode, undefined);
  assert.equal(entries.flat().join(' ').includes('gse20'), false);
});

test('RPC handler failure logging falls back to the ambient console when no logger is provided', async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => { warnings.push(args); };
  try {
    const canary = 'NO_LOGGER_SECRET_CANARY_19e3';
    const { endpoint } = mount({
      snapshot: async () => { throw new Error(`private details ${canary}`); },
    });
    const body = await (await call(endpoint, { method: 'snapshot', payload: { secret: canary } })).json();
    expectClientFailure(body, 'rpc-observability-1');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][0], '[soulheart.rpc] handler failed');
    const record = JSON.parse(warnings[0][1]);
    assert.equal(record.method, 'snapshot');
    assert.equal(record.rpcId, 'rpc-observability-1');
    assert.equal(record.errorName, 'Error');
    assert.equal(warnings.flat().join(' ').includes(canary), false);
  } finally {
    console.warn = originalWarn;
  }
});

test('RPC handler failure logging never changes the response when the logger or error getters throw', async () => {
  const { logger } = captureLogger();
  logger.warn = () => { throw new Error('logger sink failed'); };
  const { endpoint } = mount({
    snapshot: async () => {
      throw {
        get name() { throw new Error('hostile name getter'); },
        get code() { throw new Error('hostile code getter'); },
        get message() { throw new Error('hostile message getter'); },
      };
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, { method: 'snapshot', payload: {} })).json();
  expectClientFailure(body, 'rpc-observability-1');
});

test('RPC handler failure logging records non-Error throws and bounds the rpcId label', async () => {
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({
    snapshot: async () => { throw 'raw failure text'; },
  }, { ctxExtra: { logger } });
  const weirdId = `rpc\nid-${'x'.repeat(200)}`;
  const body = await (await call(endpoint, { method: 'snapshot', payload: {} }, weirdId)).json();
  // Response rpcId is still echoed verbatim; only the log label is sanitized.
  assert.deepEqual(body, {
    type: 'server-response',
    rpcId: weirdId,
    result: { ok: false, error: INTERNAL_FAILURE },
  });
  const record = JSON.parse(entries[0][1]);
  assert.equal(record.method, 'snapshot');
  assert.equal(record.errorName, 'string');
  assert.equal(record.message, 'raw failure text');
  assert.equal(record.rpcId.includes('\n'), false);
  assert.equal(record.rpcId.length <= 99, true);
});

test('successful RPC responses are byte-for-byte the legacy shape and emit no failure log', async () => {
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({ snapshot: async () => ({ state: 'ok' }) }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, { method: 'snapshot', payload: { anything: 'value' } })).json();
  assert.deepEqual(body, {
    type: 'server-response',
    rpcId: 'rpc-observability-1',
    result: { ok: true, value: { state: 'ok' } },
  });
  assert.equal(entries.length, 0);
});
