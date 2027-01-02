import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const partPath = path.join(root, 'src/client/parts/010-legacy-core.js');
const source = fs.readFileSync(partPath, 'utf8');

function loadPart() {
  let text = source
    .replace('/*__SOULHEART_MODULES__*/[]', '[]')
    .replace('/*__SOULHEART_FEATURE_DIRECTORY__*/[]', '[]')
    .replace('/*__SOULHEART_VERSION__*/""', '"5.1.0"')
    .replace('/*__SOULHEART_RELEASE_STAGE__*/""', '"candidate"');
  text += '\nglobalThis.__r2d1TestExports = { createContinuityReadController };\n';
  const React = {
    createElement: () => null, Component: class {},
    useState: (value) => [value, () => {}], useEffect: () => {}, useRef: (value) => ({ current: value }), useCallback: (fn) => fn,
  };
  const sandbox = { console, React, window: {}, document: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(text, sandbox, { filename: '010-legacy-core.js' });
  assert.equal(typeof sandbox.__r2d1TestExports.createContinuityReadController, 'function');
  return sandbox.__r2d1TestExports;
}

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function panelSource() {
  const start = source.indexOf('function ContinuityPanel(');
  const end = source.indexOf('function guideLocalized(', start);
  assert.ok(start > 0 && end > start);
  return source.slice(start, end);
}

test('R2 D1 client: the read controller reports loading→view, loading→error, retries the same scope read-only, and ignores stale/cancelled responses', async () => {
  const { createContinuityReadController } = loadPart();
  const states = [];
  const scopes = [];
  const calls = [];
  const controller = createContinuityReadController(async (scope) => {
    scopes.push(JSON.parse(JSON.stringify(scope)));
    calls.push(scope);
    return { ok: true, personaOwnerId: 'fish-a', baselines: [{ id: 'bl-1' }] };
  });
  const scope = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
  const first = await controller.load({ ...scope }, (state) => states.push(state));
  assert.equal(first.ok, true);
  assert.deepEqual(states.map((state) => state.loading), [true, false]);
  assert.deepEqual(states[0].error, null);
  assert.equal(states[1].view.personaOwnerId, 'fish-a');
  assert.deepEqual(scopes[0], scope, 'the controller must forward the original Host-issued scope unchanged');

  // Business failure: loading stops (no permanent loading state) and the error
  // carries the Host code/reason. A retry re-sends the same read-only call.
  const failureStates = [];
  const retryScopes = [];
  let attempt = 0;
  const reader = createContinuityReadController(async (requestScope) => {
    retryScopes.push(requestScope);
    attempt += 1;
    if (attempt === 1) return { ok: false, code: 'binding-changed', reason: 'view-owner-mismatch' };
    return { ok: true, personaOwnerId: 'fish-a' };
  });
  const failed = await reader.load({ ...scope }, (state) => failureStates.push(state));
  assert.equal(failed, null);
  assert.equal(failureStates.at(-1).loading, false);
  assert.equal(failureStates.at(-1).error.code, 'binding-changed');
  assert.equal(failureStates.at(-1).error.reason, 'view-owner-mismatch');
  assert.equal(failureStates.at(-1).view, null);
  const retried = await reader.load({ ...scope }, (state) => failureStates.push(state));
  assert.equal(retried.ok, true);
  assert.equal(retryScopes.length, 2);
  assert.deepEqual(retryScopes[0], retryScopes[1], 'retry must resend the same original scope');
  assert.deepEqual(retryScopes[0], scope);
  assert.equal(failureStates.at(-1).view.personaOwnerId, 'fish-a');
  assert.equal(failureStates.at(-1).error, null);

  // Transport-style rejection is reported as an error and also stops loading.
  const transportStates = [];
  const throwing = createContinuityReadController(async () => { throw new Error('connection lost'); });
  const thrown = await throwing.load({ ...scope }, (state) => transportStates.push(state));
  assert.equal(thrown, null);
  assert.equal(transportStates.at(-1).loading, false);
  assert.equal(transportStates.at(-1).error.code, 'transport');
  assert.match(transportStates.at(-1).error.message, /connection lost/);
  assert.equal(transportStates.filter((state) => state.loading).length, 1);

  // Two overlapping reads: the first (stale) response may never land after the
  // second one started. Only the newest result is reported.
  const firstDeferred = deferred();
  const secondDeferred = deferred();
  const requested = [];
  const staleController = createContinuityReadController((requestScope) => {
    requested.push(requestScope);
    return requested.length === 1 ? firstDeferred.promise : secondDeferred.promise;
  });
  const staleStates = [];
  const p1 = staleController.load({ ...scope, sessionId: 'old-scope' }, (state) => staleStates.push(state));
  const p2 = staleController.load({ ...scope, sessionId: 'new-scope' }, (state) => staleStates.push(state));
  secondDeferred.resolve({ ok: true, personaOwnerId: 'fish-new' });
  assert.equal((await p2).personaOwnerId, 'fish-new');
  firstDeferred.resolve({ ok: true, personaOwnerId: 'fish-old' });
  assert.equal(await p1, null, 'a late response from the previous request is ignored');
  assert.equal(staleStates.some((state) => state.view?.personaOwnerId === 'fish-old'), false);
  assert.equal(staleStates.at(-1).view.personaOwnerId, 'fish-new');

  // cancel() (unmount / scope change) invalidates an in-flight response.
  const cancelledDeferred = deferred();
  const cancelled = createContinuityReadController(() => cancelledDeferred.promise);
  const cancelledStates = [];
  const pending = cancelled.load({ ...scope }, (state) => cancelledStates.push(state));
  cancelled.cancel();
  cancelledDeferred.resolve({ ok: true, personaOwnerId: 'fish-late' });
  assert.equal(await pending, null);
  assert.equal(cancelledStates.some((state) => state.view), false);
});

test('R2 D1 client: ContinuityPanel stops loading after a read failure, shows code+reason with retry, and the retry path is read-only and scope-preserving', () => {
  const panel = panelSource();
  assert.match(source, /function createContinuityReadController\(read\)/);
  assert.match(panel, /const \[viewLoading, setViewLoading\] = React\.useState\(Boolean\(scope\)\)/);
  assert.match(panel, /const \[viewError, setViewError\] = React\.useState\(null\)/);
  assert.match(panel, /createContinuityReadController\(\(requestScope\) => call\('continuity\.view', \{ \.\.\.requestScope \}\)\)/);
  const loadStart = panel.indexOf('async function loadArchive()');
  const loadEnd = panel.indexOf('async function refreshView()', loadStart);
  assert.ok(loadStart > 0 && loadEnd > loadStart);
  const load = panel.slice(loadStart, loadEnd);
  assert.match(load, /readControllerRef\.current\.load\(\{ \.\.\.scope \}, \(state\) => \{/);
  assert.match(load, /if \(state\.loading\) \{ setViewLoading\(true\); return; \}/, 'retry keeps the error block (with its disabled button) mounted while loading');
  assert.equal(load.includes('if (state.loading) { setViewLoading(true); setViewError(null);'), false, 'retry must not hide the error block before its disabled state can be seen');
  assert.match(load, /if \(state\.view\) \{ setView\(state\.view\); setViewError\(null\); \}/, 'a successful read clears the previous error');
  assert.equal(/call\('(?!continuity\.view')/.test(load), false, 'loadArchive only reads via the read controller');
  assert.equal(/continuity\.(?:preview|apply|propose|decide|cancel|export|runComparison|record|buildModelContext|recall)/.test(load), false, 'the read path never invokes a continuity write/preview RPC');
  assert.equal(/onActivateView|console\.select|scope\.confirm|scope\.bind|console\.bind/.test(panel.slice(loadStart, loadEnd)), false, 'retry never switches fish or rebinds');
  assert.match(panel, /!view && viewLoading \? h\('p', \{ className: 'soulheart-source-copy', role: 'status' \}/);
  assert.match(panel, /viewError && !view \? h\('p', \{ className: 'soulheart-source-copy' \}/);
  assert.match(panel, /viewError \? h\('div', \{ className: 'soulheart-message soulheart-message-error', role: 'alert', id: 'continuity-read-error' \}/);
  assert.match(panel, /viewError\.message/);
  assert.match(panel, /readFailureHint\(viewError\.code, viewError\.reason\)/);
  assert.match(panel, /id: 'continuity-read-retry'/);
  assert.match(panel, /disabled: viewLoading/);
  assert.match(panel, /onClick: \(\) => \{ void loadArchive\(\); \}/);
  assert.match(panel, /viewLoading \? L\('正在重新读取…', 'Reading again…'\) : L\('重新读取', 'Read again'\)/);
  assert.match(panel, /failureText\(L\('读取档案', 'Load archive'\), \{ code \}\)\}\$\{state\.error\.reason \? ` \(\$\{state\.error\.reason\}\)` : ''\}`/);
  assert.match(panel, /readControllerRef\.current\.cancel\(\)/);
  assert.match(panel, /React\.useEffect\(\(\) => \{[\s\S]*?\[scope\?\.workspaceId, scope\?\.sessionId\]\);/);
  assert.match(panel, /view-owner-mismatch/);
  assert.match(panel, /persona-owner-unresolved/);
  assert.match(panel, /view-target-changed/);
  assert.match(panel, /scope-unbound/);
  assert.match(panel, /channel-not-bound/);
  assert.equal(/localStorage|sessionStorage/.test(panel), false, 'no new client persistence');
});

test('R2 D1 client: a missing Host-issued scope shows an explicit no-current-target alert and only offers a read-only recheck (snapshot refresh), never loading forever or guessing a fish', () => {
  const panel = panelSource();
  assert.match(panel, /!scope \? h\('div', \{ className: 'soulheart-message soulheart-message-error', role: 'alert', id: 'continuity-no-scope' \}/);
  assert.match(panel, /未检测到当前查看对象/);
  assert.match(panel, /没有读取任何档案，也不会猜测个体/);
  assert.match(panel, /id: 'continuity-scope-recheck'/);
  assert.match(panel, /onClick: \(\) => \{ void onRefresh\(\); \}/);
  assert.match(panel, /typeof onRefresh === 'function'/);
  assert.equal(/scope-recheck'[\s\S]{0,200}call\('/.test(panel), false, 'the no-scope recheck never issues a write or a scope RPC itself');
  // The legacy loading placeholder is gated on both a view being absent and an
  // actual read being in flight; it can no longer stay visible after an error.
  assert.match(panel, /!view && viewLoading \? h\('p', \{ className: 'soulheart-source-copy', role: 'status' \}, L\('正在读取本地连续性状态…', 'Loading local continuity state…'\)\) : null/);
  assert.equal(/!view \? h\('p', \{ className: 'soulheart-source-copy' \}, L\('正在读取本地连续性状态…'/.test(source), false, 'permanent loading placeholder removed');
});
