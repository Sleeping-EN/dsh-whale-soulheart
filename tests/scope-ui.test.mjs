import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { registerSoulheartRpc } from '../src/host/rpc.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/client/index.js'), 'utf8');

function loadPlugin() {
  let definition;
  const React = { createElement: () => null, Component: class {} };
  const sandbox = { window: { __ModuleLoader__: { load(value) { definition = value; } } }, console };
  vm.runInNewContext(source, sandbox, { filename: 'src/client/index.js' });
  assert.ok(definition && typeof definition.factory === 'function');
  return definition.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name); });
}
function between(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `markers missing: ${startMarker} -> ${endMarker}`);
  return source.slice(start, end);
}
const banner = between('    function scopeLivenessLabel(', '    function GProactivePanel(');
const dashboard = between('    function Dashboard(', '    const plugin = {');
async function call(endpoint, method, payload = {}) {
  const response = await endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'scope-ui', payload: { method, payload } }),
  }));
  const body = await response.json();
  assert.equal(body.type, 'server-response');
  return body.result;
}
function mountScopeRpc(scopeBinding) {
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
    null, null, null, null, null, null, null, null, null, {}, scopeBinding);
  assert.ok(endpoint);
  return endpoint;
}

test('scope banner is loaded, bilingual and rendered above the tabs on every Dashboard tab', () => {
  const plugin = loadPlugin();
  assert.ok(plugin);
  assert.ok(source.includes('function ScopeBanner('));
  assert.ok(source.includes('h(ScopeBanner, { t, lang, data, call, onSnapshot, onRefresh })'));
  assert.ok(dashboard.indexOf("h('header'") < dashboard.indexOf('h(ScopeBanner,'));
  assert.ok(dashboard.indexOf('h(ScopeBanner,') < dashboard.indexOf("className: 'soulheart-tabs'"),
    'ScopeBanner must sit above the tab bar, not only inside overview');
  for (const label of [
    '可信作用域绑定（Q498）', 'Trusted scope binding (Q498)',
    '重新检测', 'Re-detect', '确认并保存绑定', 'Confirm and save binding',
    '解除绑定…', 'Remove binding…', '确认解除绑定', 'Confirm remove binding',
    '仅工作区（无会话，no session）', 'Workspace only (no session)',
    '更改绑定…', 'Change binding…',
    '绑定只解决定位，不授予权限', 'A binding only locates a target and grants no permission',
    '不会猜默认目录、不会自动选第一项，也不会回退到 4.13 的默认目录', 'The default directory is not guessed, the first candidate is not auto-picked, and there is no 4.13 default-directory fallback',
    '请选择工作区…', 'Choose a workspace…', '请选择会话…', 'Choose a session…',
  ]) {
    assert.ok(banner.includes(label), `missing scope label: ${label}`);
  }
  for (const id of [
    'soulheart-scope-banner', 'soulheart-scope-redetect', 'soulheart-scope-workspace',
    'soulheart-scope-session', 'soulheart-scope-confirm', 'soulheart-scope-unbind',
    'soulheart-scope-unbind-confirm',
  ]) {
    assert.ok(banner.includes(id), `missing scope control id: ${id}`);
  }
  assert.ok(banner.includes("htmlFor: 'soulheart-scope-workspace'"));
  assert.ok(banner.includes("htmlFor: 'soulheart-scope-session'"));
});

test('scope picker never auto-selects or auto-confirms; confirm requires an explicit choice', () => {
  assert.ok(banner.includes("const [workspaceId, setWorkspaceId] = React.useState('');"));
  assert.ok(banner.includes("const [sessionChoice, setSessionChoice] = React.useState('');"));
  assert.equal(banner.includes('candidates[0]'), false, 'first candidate must not be auto-picked');
  assert.equal(banner.includes('sessions[0]'), false, 'first session must not be auto-picked');
  assert.equal(/useState\([^)]*candidates/.test(banner), false, 'candidate state must not be initialised from a candidate');
  assert.ok(banner.includes("setWorkspaceId(''); setSessionChoice(''); setUnbindArm(false);"));
  assert.ok(banner.includes('const workspaceOnlyAllowed = Boolean(selectedWorkspace) && selectableSessions.length === 0;'));
  assert.ok(banner.includes('const canConfirm = Boolean(selectedWorkspace) && Boolean(sessionChoice)'));
  assert.ok(banner.includes('disabled: busy || !canConfirm'));
  assert.ok(banner.includes('workspaceOnlyAllowed ? h(\'option\', { value: WORKSPACE_ONLY }'));
  // Workspace-only is only offered when there are no selectable sessions.
  assert.ok(banner.includes('workspaceOnlyAllowed ? h(\'option\''));
  const confirmFn = between('      async function confirmScope() {', '      async function unbindScope() {');
  assert.ok(confirmFn.includes("call('scope.confirm', payload)"));
  assert.ok(confirmFn.includes("{ workspaceId: selectedWorkspace.workspaceId }"));
  assert.ok(confirmFn.includes("sessionId: sessionChoice.slice('session:'.length)"));
  assert.equal(confirmFn.includes('contextAudience'), false, 'scope.confirm passes only workspaceId/sessionId');
  assert.equal(confirmFn.includes('target:'), false);
  assert.equal(confirmFn.includes('...fields'), false);
  assert.ok(confirmFn.includes('if (seq !== seqRef.current) return;'));
  assert.ok(confirmFn.includes('await refreshSnapshot();'));
  const redetectFn = between('      async function redetect() {', '      async function resolveWorkspaceRef() {');
  assert.ok(redetectFn.includes("call('scope.detect', {})"));
  assert.equal(redetectFn.includes('setWorkspaceId'), false, 'redetect must not select a suggestion');
  assert.equal(redetectFn.includes('setSessionChoice'), false, 'redetect must not select a session');
  assert.equal(redetectFn.includes('scope.confirm'), false, 'redetect must never confirm');
  assert.ok(redetectFn.includes('await refreshSnapshot();'));
  const resolveRefFn = between('      async function resolveWorkspaceRef() {', '      async function confirmScope() {');
  assert.ok(resolveRefFn.includes("call('scope.resolve', { workspaceId: value })"));
  assert.ok(resolveRefFn.includes('尚未写入'), 'native UUID resolution is a preview, never a write');
  assert.ok(banner.includes("id: 'soulheart-scope-ref-input'"));
  assert.ok(banner.includes("id: 'soulheart-scope-ref-resolve'"));
  const unbindFn = between('      async function unbindScope() {', '      const bindingWorkspace =');
  assert.ok(unbindFn.includes('if (!unbindArm) { setUnbindArm(true); return; }'));
  assert.ok(unbindFn.includes("call('scope.unbind', {})"));
  assert.ok(unbindFn.includes('await refreshSnapshot();'));
  assert.equal(unbindFn.includes('confirm:'), false, 'unbind is a locator reset and takes no confirmation payload');
  assert.ok(banner.includes("...candidates.map((workspace) => h('option'"));
  assert.ok(banner.includes("...sessions.map((session) => h('option'"));
});

test('scope banner shows liveness exactly and localises failure codes, reasons and next actions', () => {
  for (const token of ["case 'live'", "case 'persisted'", "case 'missing'", "case 'unavailable'", "case 'unknown'"]) {
    assert.ok(banner.includes(token), `liveness case missing: ${token}`);
  }
  for (const label of ['live（在线）', 'saved（已保存）', 'missing（缺失）', 'unavailable（不可用）', 'unknown（未知）',
    "L('live（在线）', 'live')", "L('saved（已保存）', 'saved (persisted)')"]) {
    assert.ok(source.includes(label), `liveness label missing: ${label}`);
  }
  for (const code of ['scope-unbound', 'scope-required', 'scope-stale', 'workspace-not-registered',
    'session-not-registered', 'session-unavailable', 'binding-changed', 'registry-unavailable',
    'bindings-invalid', 'multiple-scopes', 'selection-write-failed', 'workspace-directory-unmatched']) {
    assert.ok(banner.includes(`'${code}'`), `scope failure code missing: ${code}`);
  }
  for (const action of ['redetect', 'choose-workspace', 'choose-session', 'confirm-binding', 'register-workspace', 'repair-registry', 'retry']) {
    assert.ok(banner.includes(action), `scope next action missing: ${action}`);
  }
  assert.ok(banner.includes("failure.nextActions.map((action) => scopeNextActionLabel(action, lang))"));
  assert.ok(banner.includes('binding.sessionAvailability ?? \'unknown\''));
  assert.ok(banner.includes('binding.sessionName || binding.sessionLabel'));
});

test('scope-dependent panels are remounted by binding revision plus scope ids; C mood stays independent', () => {
  assert.ok(dashboard.includes("const scopeRevision = scopeStatus?.revision ?? 'none';"));
  assert.ok(dashboard.includes('const scopeKey = `${scopeRevision}|${data?.diaryContext?.workspaceId ?? \'\'}|${data?.diaryContext?.sessionId ?? \'\'}'));
  assert.ok(dashboard.includes('data?.workspaceContext?.workspaceId'));
  assert.ok(dashboard.includes("const scoped = (name, panel) => h(React.Fragment, { key: `${name}:${scopeKey}` }, panel);"));
  for (const [name, panel] of [
    ['diary', 'DiaryPanel'], ['g', 'GProactivePanel'], ['h', 'HMemoryPanel'], ['j', 'JKnowledgePanel'],
    ['life', 'LifePanel'], ['sleep', 'SleepPanel'], ['days', 'DaysPanel'], ['dates', 'DatesPanel'],
    ['continuity', 'ContinuityPanel'], ['guide', 'GuidePanel'], ['autonomy', 'AutonomyPanel'],
  ]) {
    assert.ok(dashboard.includes(`scoped('${name}', h(${panel},`), `${panel} must be remounted by the scope key`);
  }
  assert.ok(dashboard.includes("h(MoodPanel, { t, lang, call, legacyMood: data?.state?.data?.mood ?? null, data })"));
  assert.equal(dashboard.includes("scoped('mood'"), false, 'the C mood workspace selector must stay independent');
  // In-flight G/evaluation responses are ignored after a scope change, and the
  // G panel's initial load never triggers candidate generation.
  const gPanel = between('    function GContactPanel(', '    function GEvaluationPanel(');
  const evalPanel = between('    function GEvaluationPanel(', '    function JKnowledgePanel(');
  for (const panel of [gPanel, evalPanel]) {
    assert.ok(panel.includes('const loadSeq = React.useRef(0);'));
    assert.ok(panel.includes('scopeKeyRef.current !== startedScope'));
    assert.ok(panel.includes('seq !== loadSeq.current'));
  }
  const effect = gPanel.slice(gPanel.indexOf('React.useEffect(() => {'), gPanel.indexOf('async function run(task)'));
  assert.ok(effect.includes('void load();'));
  assert.equal(effect.includes('loadHMemories'), false, 'H memory must not be auto-scanned on load');
  assert.equal(effect.includes('loadDreams'), false, 'B dreams must not be auto-scanned on load');
  assert.equal(effect.includes('loadLearningNotes'), false, 'J notes must not be auto-scanned on load');
  assert.equal(gPanel.includes('runOpportunity'), false, 'the page never invokes a raw opportunity');
  assert.equal(gPanel.includes("call('gContact.send'"), false, 'there is no raw send RPC on the page');
  assert.equal(source.includes("'gContact.runOpportunity'"), false);
});

test('scope RPC forwards only trusted ids and keeps the existing root handlers intact', async () => {
  const calls = [];
  const scopeBinding = {
    status: async () => { calls.push(['status']); return { ok: true, status: 'unbound' }; },
    listChoices: async () => { calls.push(['candidates']); return { ok: true, candidates: [] }; },
    detect: async () => { calls.push(['detect']); return { ok: false, code: 'scope-unbound' }; },
    resolveSelection: async (input) => { calls.push(['resolve', input]); return { ok: true, previewOnly: true, persisted: false }; },
    confirmSelection: async (input) => { calls.push(['confirm', input]); return { ok: true, status: 'bound' }; },
    unbind: async (...args) => { calls.push(['unbind', args]); return { ok: true, changed: true }; },
    verifyScope: async (scope, options) => { calls.push(['verify', scope, options]); return { ok: true }; },
  };
  const endpoint = mountScopeRpc(scopeBinding);
  assert.equal((await call(endpoint, 'scope.status')).value.ok, true);
  assert.equal((await call(endpoint, 'scope.candidates')).value.ok, true);
  assert.equal((await call(endpoint, 'scope.detect')).value.ok, false);
  assert.equal((await call(endpoint, 'scope.resolve', {
    workspaceId: '77777777-7777-4777-8777-777777777777', sessionId: 'sess-1', hostile: true,
  })).value.ok, true);
  assert.deepEqual(calls.find((item) => item[0] === 'resolve')[1],
    { workspaceId: '77777777-7777-4777-8777-777777777777', sessionId: 'sess-1' },
    'scope.resolve forwards only the explicit workspace reference and optional session');
  assert.equal((await call(endpoint, 'scope.confirm', {
    workspaceId: 'ws_a', sessionId: 'sess-1', contextAudience: 'owner', confirm: true, target: 'forged',
  })).value.ok, true);
  const confirmCall = calls.filter((item) => item[0] === 'confirm');
  assert.deepEqual(confirmCall[0][1], { workspaceId: 'ws_a', sessionId: 'sess-1' },
    'scope.confirm must pass only workspaceId/sessionId');
  assert.equal((await call(endpoint, 'scope.confirm', { workspaceId: 'ws_a' })).value.ok, true);
  assert.deepEqual(calls.filter((item) => item[0] === 'confirm')[1][1], { workspaceId: 'ws_a' },
    'workspace-only confirmation omits sessionId');
  assert.equal((await call(endpoint, 'scope.unbind', { confirm: true, workspaceId: 'ws_a' })).value.ok, true);
  assert.deepEqual(calls.find((item) => item[0] === 'unbind')[1], [], 'unbind takes no confirm or scope payload');
  assert.equal((await call(endpoint, 'scope.verify', {
    scope: { workspaceId: 'ws_a', sessionId: 'sess-1', hostile: true }, expectedRevision: 3.5,
  })).value.ok, true);
  const verifyCall = calls.find((item) => item[0] === 'verify');
  assert.deepEqual(verifyCall[1], { workspaceId: 'ws_a', sessionId: 'sess-1' });
  assert.deepEqual(verifyCall[2], { needSession: true });
  assert.equal((await call(endpoint, 'scope.verify', {
    workspaceId: 'ws_a', sessionId: 'sess-1', expectedRevision: 7,
  })).value.ok, true);
  const verifyCalls = calls.filter((item) => item[0] === 'verify');
  assert.deepEqual(verifyCalls[1][2], { needSession: true, expectedRevision: 7 });
  assert.equal((await call(endpoint, 'scope.verify', { workspaceId: 'ws_a' })).value.ok, true);
  assert.deepEqual(calls.filter((item) => item[0] === 'verify')[2][2], { needSession: false });
  assert.equal((await call(endpoint, 'scope.not-a-real-method')).ok, false);
});
