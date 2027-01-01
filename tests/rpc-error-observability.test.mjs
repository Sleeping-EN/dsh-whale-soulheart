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

function mount(service, { ctxExtra = {}, changeService = null, next } = {}) {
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
  const args = [ctx, service, changeService];
  while (args.length < 22) args.push(undefined);
  if (next !== undefined) args.push(next);
  registerSoulheartRpc(...args);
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

function expectClientFailure(body, rpcId = 'rpc-observability-1') {
  assert.deepEqual(body, {
    type: 'server-response',
    rpcId,
    result: { ok: false, error: INTERNAL_FAILURE },
  }, 'the client-visible failure envelope stays generic and compatible');
}

function loggedRecord(entries) {
  assert.equal(entries.length, 1, 'one failure emits exactly one host log entry');
  assert.equal(entries[0][0], '[soulheart.rpc] handler failed');
  assert.equal(typeof entries[0][1], 'string');
  return JSON.parse(entries[0][1]);
}

function assertNoLeak(entries, secrets) {
  const logged = entries.flat().join(' ');
  for (const secret of secrets) {
    assert.equal(logged.includes(secret), false, `log must not contain ${secret}`);
  }
  assert.equal(/[\u3400-\u9fff]/.test(logged), false, 'log must not contain Chinese private text');
}

test('RPC handler failure logs only fixed event, verified method, error class and allow-listed code', async () => {
  const canary = 'RPC_SECRET_CANARY_4b9d2f0a';
  const token = 'rpc-token-canary-77c1';
  const diary = '今天他让我别熬夜，可我还是想再陪他一会儿。这是私人的日记正文。';
  const windowsPath = 'C:\\Users\\gse20\\My Private Documents\\日记 2027\\state.json';
  const posixPath = '/home/gse20/private notes/diary.md';
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({
    snapshot: async () => {
      const error = new Error(`读取失败：${diary} ${windowsPath} ${posixPath} token=${token}`);
      error.name = 'PrivateDiaryError';
      error.code = 'EACCES';
      throw error;
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, {
    method: 'snapshot',
    payload: { secret: canary, token, note: diary, path: windowsPath, posixPath },
  })).json();
  expectClientFailure(body);
  assert.equal(JSON.stringify(body).includes(canary), false, 'response never carries the error text');

  const record = loggedRecord(entries);
  assert.deepEqual(record, {
    event: 'rpc-handler-failed',
    method: 'snapshot',
    errorClass: 'error',
    errorCode: 'EACCES',
  });
  assert.deepEqual(Object.keys(record).sort(), ['errorClass', 'errorCode', 'event', 'method']);
  assertNoLeak(entries, [canary, token, diary, 'gse20', 'state.json', 'PrivateDiaryError', 'private notes', '日记 2027']);
  assert.equal('message' in record, false, 'free-form error messages are never logged');
  assert.equal('rpcId' in record, false, 'request identifiers are not part of the fixed record');
  assert.equal('stack' in record, false);
  assert.equal('payload' in record, false);
});

test('RPC handler failure never logs non-request-sourced private exception text, custom names or unlisted codes', async () => {
  const privateText = '这是从本地数据库读出的私人正文，与本次请求参数无关。';
  const privatePath = 'D:\\私人 资料\\带 空格的路径\\日记.txt';
  const privatePosixPath = '/var/lib/private notes/内心记录.md';
  const { logger, entries } = captureLogger();
  const { endpoint } = mount({
    snapshot: async () => {
      const error = new Error(`${privateText} ${privatePath} ${privatePosixPath}`);
      error.name = '私人日记内容Error';
      error.code = `PRIVATE_CODE_${privateText}`;
      throw error;
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(endpoint, { method: 'snapshot', payload: {} })).json();
  expectClientFailure(body);

  const record = loggedRecord(entries);
  assert.deepEqual(record, {
    event: 'rpc-handler-failed',
    method: 'snapshot',
    errorClass: 'error',
  });
  assert.equal('errorCode' in record, false, 'only allow-listed codes may be logged');
  assertNoLeak(entries, [privateText, privatePath, privatePosixPath, 'PRIVATE_CODE', '私人日记内容', '日记.txt']);
  assert.equal(JSON.stringify(record).includes(privateText), false);
});

test('RPC handler failure drops path-like or numeric codes and keeps allow-listed codes only', async () => {
  for (const [code, expected] of [
    ['ENOENT', 'ENOENT'],
    ['C:\\Users\\gse20\\My Private Documents\\state.json', undefined],
    ['/home/gse20/private notes/diary.md', undefined],
    [13, undefined],
    [`EACCES ${'x'.repeat(40)}`, undefined],
  ]) {
    const { logger, entries } = captureLogger();
    const { endpoint } = mount({
      snapshot: async () => {
        const error = new Error('private message that is never logged');
        if (code !== undefined) error.code = code;
        throw error;
      },
    }, { ctxExtra: { logger } });
    const body = await (await call(endpoint, { method: 'snapshot', payload: {} })).json();
    expectClientFailure(body);
    const record = loggedRecord(entries);
    assert.equal(record.errorCode, expected, `code ${String(code)} -> ${String(expected)}`);
    if (expected === undefined) assert.equal('errorCode' in record, false);
    assert.equal('message' in record, false);
  }
});

test('RPC handler failure classification is fixed vocabulary and ignores raw custom error names', async () => {
  const privateText = '私人正文：不要把这段话写进日志';
  const cases = [
    [() => new TypeError(privateText), 'type-error'],
    [() => new RangeError(privateText), 'range-error'],
    [() => new SyntaxError(privateText), 'syntax-error'],
    [() => new ReferenceError(privateText), 'reference-error'],
    [() => new Error(privateText), 'error'],
    [() => { const error = new Error(privateText); error.name = '私密日记错误'; return error; }, 'error'],
    [() => { const error = new Error(privateText); error.name = 'TypeError'; return error; }, 'error'],
  ];
  for (const [make, expected] of cases) {
    const { logger, entries } = captureLogger();
    const { endpoint } = mount({
      snapshot: async () => { throw make(); },
    }, { ctxExtra: { logger } });
    const body = await (await call(endpoint, { method: 'snapshot', payload: {} })).json();
    expectClientFailure(body);
    const record = loggedRecord(entries);
    assert.equal(record.errorClass, expected);
    assert.deepEqual(Object.keys(record).sort(), ['errorClass', 'event', 'method']);
    assertNoLeak(entries, [privateText, '私密日记错误']);
  }
});

test('RPC handler failure records only the type for non-Error throws and never the thrown content', async () => {
  const privateText = '非 Error 抛出：/home/gse20/private notes/带 空格.txt 私人正文';
  const cases = [
    [() => { throw privateText; }, 'string'],
    [() => { throw 4242; }, 'number'],
    [() => { throw true; }, 'boolean'],
    [() => { throw null; }, 'null'],
    [() => { throw undefined; }, 'undefined'],
    [() => { throw { message: privateText, name: '私密异常', code: 'PRIVATE_CODE_私密' }; }, 'object'],
  ];
  for (const [make, expected] of cases) {
    const { logger, entries } = captureLogger();
    const { endpoint } = mount({
      snapshot: async () => { make(); },
    }, { ctxExtra: { logger } });
    const body = await (await call(endpoint, { method: 'snapshot', payload: { secret: privateText } })).json();
    expectClientFailure(body);
    const record = loggedRecord(entries);
    assert.equal(record.errorClass, expected);
    assert.deepEqual(Object.keys(record).sort(), ['errorClass', 'event', 'method']);
    assertNoLeak(entries, [privateText, '私密异常', '4242', 'gse20']);
  }
});

test('RPC handler failure logs method unknown when dispatch never matched a registered handler', async () => {
  const { logger, entries } = captureLogger();
  const privateText = '构造处理表时的异常：/home/gse20/private notes/日记.md';
  const next = new Proxy({}, {
    get() { throw new Error(privateText); },
  });
  const { endpoint } = mount({
    snapshot: async () => ({ state: 'ok' }),
  }, { ctxExtra: { logger }, next });
  const weirdMethod = `snapshot ${privateText}`;
  const body = await (await call(endpoint, { method: weirdMethod, payload: {} })).json();
  expectClientFailure(body);
  const record = loggedRecord(entries);
  assert.equal(record.method, 'unknown', 'an unverified method string is never logged');
  assert.equal(record.errorClass, 'error');
  assert.deepEqual(Object.keys(record).sort(), ['errorClass', 'event', 'method']);
  assertNoLeak(entries, [privateText, 'snapshot ', 'gse20', '日记.md']);
});

test('RPC handler failure logging falls back to the ambient console with the same minimal record', async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => { warnings.push(args); };
  try {
    const canary = 'NO_LOGGER_SECRET_CANARY_19e3';
    const diary = '中文私人正文不应当出现在日志中';
    const { endpoint } = mount({
      snapshot: async () => { throw new Error(`private details ${canary} ${diary} /home/gse20/private notes/x.txt`); },
    });
    const body = await (await call(endpoint, { method: 'snapshot', payload: { secret: canary } })).json();
    expectClientFailure(body);
    const record = loggedRecord(warnings);
    assert.deepEqual(record, {
      event: 'rpc-handler-failed',
      method: 'snapshot',
      errorClass: 'error',
    });
    assertNoLeak(warnings, [canary, diary, 'gse20', 'private notes']);
  } finally {
    console.warn = originalWarn;
  }
});

test('RPC handler failure logging never changes the response when logger or error getters throw', async () => {
  const { logger, entries } = captureLogger();
  const { endpoint: hostileErrorEndpoint } = mount({
    snapshot: async () => {
      throw {
        get name() { throw new Error('hostile name getter'); },
        get code() { throw new Error('hostile code getter'); },
        get message() { throw new Error('hostile message getter'); },
      };
    },
  }, { ctxExtra: { logger } });
  const body = await (await call(hostileErrorEndpoint, { method: 'snapshot', payload: {} })).json();
  expectClientFailure(body);
  const record = loggedRecord(entries);
  assert.equal(record.errorClass, 'object');
  assert.equal('errorCode' in record, false);
  assert.equal('message' in record, false);

  const throwingLogger = { warn: () => { throw new Error('logger sink failed'); } };
  const { endpoint: throwingLoggerEndpoint } = mount({
    snapshot: async () => { throw new Error('never reaches the response'); },
  }, { ctxExtra: { logger: throwingLogger } });
  const body2 = await (await call(throwingLoggerEndpoint, { method: 'snapshot', payload: {} })).json();
  expectClientFailure(body2);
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
