import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');
const panelStart = source.indexOf('    function HMemory416Panel({ t, lang, call, data, onRefresh }) {');
const panelEnd = source.indexOf('    function HMemoryPanel({ t, lang, call, data, onRefresh }) {', panelStart);
assert.ok(panelStart > 0 && panelEnd > panelStart, 'HMemory416Panel slice missing');
const panel = source.slice(panelStart, panelEnd);

function makeHarness(callImplementation) {
  let script = source;
  const marker = 'return plugin;';
  const last = script.lastIndexOf(marker);
  script = script.slice(0, last) + 'plugin.__r1 = { HMemory416Panel, HabitsSection, MoodPanel }; ' + script.slice(last);
  let definition;
  const states = new Map();
  let currentKey = 'root';
  let cursor = 0;
  let effects = [];
  const React = {
    Fragment: Symbol('Fragment'),
    Component: class {},
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const key = `${currentKey}:${cursor++}`;
      if (!states.has(key)) states.set(key, typeof initial === 'function' ? initial() : initial);
      const set = (value) => states.set(key, typeof value === 'function' ? value(states.get(key)) : value);
      return [states.get(key), set];
    },
    useRef(initial) {
      const key = `${currentKey}:${cursor++}`;
      if (!states.has(key)) states.set(key, { current: initial });
      return states.get(key);
    },
    useEffect(fn, deps) {
      const key = `${currentKey}:effect:${cursor++}`;
      const previous = states.get(key);
      const changed = !previous || !deps || deps.length !== previous.deps.length || deps.some((value, index) => !Object.is(value, previous.deps[index]));
      if (changed) { states.set(key, { deps: deps || [] }); effects.push(fn); }
    },
    useCallback(fn) { return fn; },
    useMemo(fn) { return fn(); },
    useSyncExternalStore(_subscribe, get) { return get(); },
  };
  const sandbox = {
    window: { __ModuleLoader__: { load(value) { definition = value; } } },
    console, setTimeout, clearTimeout, Intl, Date, Math, JSON, URL, Promise, structuredClone,
  };
  vm.runInNewContext(script, sandbox, { filename: 'client-r1-provider-smoke.js' });
  assert.ok(definition && typeof definition.factory === 'function');
  const plugin = definition.factory((name) => {
    if (name === 'react') return React;
    throw new Error(`unexpected require ${name}`);
  });
  function flatten(tree, out = []) {
    if (!tree) return out;
    if (Array.isArray(tree)) { for (const item of tree) flatten(item, out); return out; }
    if (typeof tree === 'object') { out.push(tree); if (tree.children) flatten(tree.children, out); }
    return out;
  }
  function textOf(tree) {
    if (tree === null || tree === undefined || tree === false) return '';
    if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
    if (Array.isArray(tree)) return tree.map(textOf).join(' ');
    if (typeof tree === 'object') return textOf(tree.children || []);
    return '';
  }
  function findById(tree, id) { return flatten(tree).filter((node) => node.props && node.props.id === id); }
  function findButtonByText(tree, text) {
    return flatten(tree).find((node) => node.type === 'button' && String(textOf(node)).includes(text)) || null;
  }
  async function render(Component, props) {
    currentKey = Component.name;
    let tree = null;
    for (let round = 0; round < 7; round += 1) {
      cursor = 0; effects = [];
      tree = Component(props);
      const pending = effects; effects = [];
      for (const fn of pending) { try { fn(); } catch (error) { throw new Error(`effect error in ${Component.name}: ${error?.message || error}`); } }
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
    return tree;
  }
  async function invoke(tree, id, handler, arg) {
    const node = findById(tree, id)[0];
    assert.ok(node, `control not found: ${id}`);
    assert.equal(typeof node.props[handler], 'function', `${id} has no ${handler}`);
    node.props[handler](arg);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return { components: plugin.__r1, render, invoke, findById, findButtonByText, textOf, states };
}

function providerStatusFor(state) {
  const providers = [
    {
      providerId: 'soulheart', kind: 'local', status: 'standby', readable: false, writable: false, authorized: false,
      declaration: { status: 'standby' }, actualCapability: { observable: true, read: false, write: false },
      authorization: { authorized: false, autoGranted: false },
    },
    {
      providerId: 'dsh-memory-engine', kind: 'external', status: state.externalDeclaration, readable: false, writable: false, authorized: false,
      declaration: { status: state.externalDeclaration }, actualCapability: { observable: 'unknown', read: 'unknown', write: 'unknown' },
      authorization: { authorized: false, autoGranted: false },
    },
  ];
  return {
    ok: true, workspaceId: 'ws_1',
    primaryRead: state.primaryProvider, primaryWrite: state.primaryProvider,
    primaryUndecided: state.primaryProvider === null,
    primarySelection: state.primaryProvider === null
      ? { state: 'undecided', source: null, needsConfirmation: false, primaryUnavailable: false, undecided: true }
      : { state: state.selectionState, source: state.selectionSource, needsConfirmation: state.selectionState !== 'explicit',
        primaryUnavailable: state.primaryProvider === 'dsh-memory-engine' && !['active', 'restored'].includes(state.externalDeclaration), undecided: false },
    primaryUnavailable: state.primaryProvider === 'dsh-memory-engine' && !['active', 'restored'].includes(state.externalDeclaration),
    usableCopies: state.usableCopies,
    providers,
    externalInjectionObservable: false, globalDeduplicationGuaranteed: false,
    latestUsableCopyAt: null, recentEvents: [], activePreauth: [], lastReconciliation: null,
  };
}

test('R1-01 UI: H panel shows primary selection state, separated declaration/capability/authorization and explicit selection controls (bilingual)', () => {
  for (const label of [
    '主库状态：', 'Primary state: ',
    '主库未选择', 'No primary selected',
    '已明确选择主库', 'Primary explicitly selected',
    '历史自动选择（需确认）', 'Legacy automatic selection (needs confirmation)',
    '主库来源不明（需确认）', 'Primary source unknown (needs confirmation)',
    '当前主库不可用', 'The current primary is unavailable',
    '需要确认当前主库：', 'Current primary needs confirmation: ',
    '确认当前主库（先预览）', 'Confirm current primary (preview first)',
    '记录提供者状态只写声明，不选择、不更改主库；确认不等同于选择主库', 'Recording a provider state only writes the declaration; it does not select or change the primary, and confirming is not selecting a primary',
    '以下三个按钮只记录声明状态：不选择、不更改主库；确认不等同于选择主库', 'The three buttons below only record declared state: they do not select or change the primary',
    '外部声明（用户手动记录）', 'External declaration (owner-recorded)',
    '实际能力（不可探测=未知）', 'Actual capability (not probeable = unknown)',
    '授权（不自动授予）', 'Authorization (no automatic grant)',
    '选择主库', 'Select primary',
    '选择为主库（先预览）', 'Select as primary (preview first)',
    '选择主库预览（尚未写入）', 'Primary selection preview (nothing written yet)',
    '当前主库（预览时）：', 'Primary before: ',
    '目标声明状态：', 'Target declaration: ',
    '不迁移数据、不停用旧插件、不保证全局去重、不自动授予任何权限或授权', 'no data is migrated, no old plugin is disabled, global deduplication is not guaranteed and no permission or authorization is granted automatically',
    '明确确认：选择此主库（只改主库选择）', 'Explicitly confirm: select this primary (primary selection only)',
    '取消（不写入）', 'Cancel (write nothing)',
    '主库已选择并回读', 'Primary selected and read back',
    '只记录你声明的外部提供者状态：不选择、不更改主库；确认不等同于选择主库。当前主库未变。', 'Only your declared external provider state was recorded: this does not select or change the primary. Confirming is not selecting a primary; the current primary is unchanged.',
    '主读写来源在预览后变化，请重新生成预览后再确认。', 'The primary read/write source changed after the preview. Generate a new preview before confirming.',
    '写入后回读的主库与目标不一致，没有报告为成功；请刷新并核对当前主库。', 'The primary read back after writing does not match the target; this is not reported as success. Refresh and verify the current primary.',
    '主库来源不明（需确认）', 'Primary source unknown (needs confirmation)',
    '未授权', 'not authorized',
    '不自动授予', 'no automatic grant',
    '正常（用户声明）', 'active (owner-declared)',
    '已恢复（用户声明）', 'restored (owner-declared)',
    '不可用（用户声明）', 'unavailable (owner-declared)',
  ]) {
    assert.ok(panel.includes(label), `H panel missing copy: ${label}`);
    assert.ok(source.includes(label), `source missing copy: ${label}`);
  }
  for (const id of [
    'soulheart-h416-primary', 'soulheart-h416-primary-status', 'soulheart-h416-primary-explicit',
    'soulheart-h416-primary-undecided', 'soulheart-h416-primary-confirm-note', 'soulheart-h416-primary-confirm-current',
    'soulheart-h416-primary-unavailable', 'soulheart-h416-providers', 'soulheart-h416-primary-choose-',
    'soulheart-h416-primary-preview', 'soulheart-h416-primary-apply', 'soulheart-h416-primary-cancel',
    'soulheart-h416-observe-note',
  ]) {
    assert.ok(panel.includes(`id: '${id}'`) || panel.includes(`id: '${id.replace(/-$/, '')}`) || panel.includes(id), `missing control marker ${id}`);
    assert.ok(bundle.includes(id), `bundle missing ${id}`);
  }
  for (const field of ['primarySelection', 'needsConfirmation', 'primaryUnavailable', 'declaration', 'actualCapability', 'authorization', 'autoGranted', 'primaryBefore']) {
    assert.ok(panel.includes(field), `panel does not read ${field}`);
  }
  for (const method of ['h416.primarySelectPreview', 'h416.primarySelectApply', 'h416.providerObserve']) {
    assert.ok(panel.includes(`'${method}'`), `panel does not call ${method}`);
  }
  assert.ok(panel.includes("call('h416.primarySelectPreview', { ...scope, providerId })"));
  assert.ok(panel.includes("call('h416.primarySelectApply', { ...scope, previewId: primaryPreview.previewId"));
  assert.ok(panel.includes('previewFailureText'));
  for (const code of ['primary-changed-repreview-required', 'preview-expired', 'primary-readback-mismatch', 'preview-used']) {
    assert.ok(panel.includes(code), `panel does not handle ${code}`);
  }
  assert.ok(panel.includes('soulheart-provider-table'));
  assert.ok(panel.includes('soulheart-claim-table'));
  // Old required section copy and RPC flows are retained.
  for (const label of ['多提供者共存与显式接管', 'Multiple providers and explicit takeover', '记录旧提供者正常', 'Record old provider active']) {
    assert.ok(panel.includes(label), `old H panel copy lost: ${label}`);
  }
  // 390px layout and no implicit focus/submit.
  assert.ok(source.includes('.soulheart-provider-table{width:100%;border-collapse:collapse'));
  assert.ok(source.includes('@media (max-width:420px){.soulheart-provider-table{min-width:0;table-layout:fixed;width:100%}'));
  assert.equal(/autoFocus|onSubmit|dispatchEvent|new KeyboardEvent|requestSubmit|\.focus\(/.test(panel), false);
  assert.ok(bundle.includes('soulheart-h416-primary-preview'));
  assert.ok(bundle.includes('Primary selection preview (nothing written yet)'));
});

test('R1-01 UI smoke: legacy-auto status → explicit primary preview → confirm → read back; observe only records declaration', async () => {
  const calls = [];
  const state = { primaryProvider: 'dsh-memory-engine', selectionState: 'legacy-auto', selectionSource: 'provider-auto-primary', externalDeclaration: 'unavailable', usableCopies: 2 };
  const call = async (method, payload = {}) => {
    calls.push([method, payload]);
    if (method === 'h416.status') return { ok: true, schemaVersion: 1, policy: null, provider: providerStatusFor(state) };
    if (method === 'h.grants') return { ok: true, items: [] };
    if (method === 'h.legacyBatches') return { ok: true, items: [] };
    if (method === 'h416.providerObserve') return { ok: true, observation: { providerId: payload.providerId, status: payload.status } };
    if (method === 'h416.primarySelectPreview') {
      return {
        ok: true, previewId: 'psp_1', confirmationToken: 'tok_1', expiresAtUtcMs: Date.now() + 600000,
        providerId: payload.providerId,
        primaryBefore: { read: state.primaryProvider, write: state.primaryProvider, since: null },
        target: { providerId: payload.providerId, kind: 'local', declaration: { status: 'local-store' }, usableCopies: 2, copyAt: null },
        usableCopies: 2,
        actualCapability: { observable: true, read: false, write: false },
        authorization: { authorized: false, autoGranted: false },
        noDataMigration: true, noAutomaticDisable: true, selectionGrantsNoAuthorization: true,
      };
    }
    if (method === 'h416.primarySelectApply') {
      if (payload.confirm !== true || payload.previewId !== 'psp_1' || payload.confirmationToken !== 'tok_1') return { ok: false, code: 'confirmation-token-invalid' };
      state.primaryProvider = 'soulheart'; state.selectionState = 'explicit'; state.selectionSource = 'primary-select';
      return { ok: true, providerId: 'soulheart', readback: { primaryRead: 'soulheart', primaryWrite: 'soulheart' } };
    }
    return { ok: false, code: 'unknown-method' };
  };
  const harness = makeHarness(call);
  const props = { t: (key) => key, lang: 'zh', call, data: { diaryContext: { workspaceId: 'ws_1', sessionId: 'sess_1' } }, onRefresh: async () => {} };
  let tree = await harness.render(harness.components.HMemory416Panel, props);
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-status').length > 0);
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-confirm-note').length > 0, 'legacy-auto needs explicit confirmation note');
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-unavailable').length > 0, 'unavailable external primary must be flagged');
  assert.ok(harness.textOf(tree).includes('需要确认当前主库'));
  assert.ok(harness.textOf(tree).includes('外部声明（用户手动记录）'));
  assert.ok(harness.textOf(tree).includes('实际能力（不可探测=未知）'));
  assert.ok(harness.textOf(tree).includes('授权（不自动授予）'));
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-confirm-current')[0].props.disabled === true, 'unavailable external primary cannot be confirmed');

  // Recording the declaration does not call primarySelect* and explicitly says the primary is unchanged.
  const observeButton = harness.findButtonByText(tree, '记录旧提供者正常');
  assert.ok(observeButton);
  const beforePreviewCalls = calls.filter(([method]) => method.startsWith('h416.primarySelect')).length;
  observeButton.props.onClick();
  await new Promise((resolve) => setTimeout(resolve, 25));
  tree = await harness.render(harness.components.HMemory416Panel, props);
  assert.ok(calls.some(([method]) => method === 'h416.providerObserve'));
  assert.equal(calls.filter(([method]) => method.startsWith('h416.primarySelect')).length, beforePreviewCalls);
  assert.ok(harness.textOf(tree).includes('确认不等同于选择主库'));
  assert.ok(harness.textOf(tree).includes('当前主库未变'));

  // Explicitly choose native H: preview then confirm, read back.
  await harness.invoke(tree, 'soulheart-h416-primary-choose-soulheart', 'onClick');
  tree = await harness.render(harness.components.HMemory416Panel, props);
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-preview').length > 0, 'primary selection preview card must render');
  const previewText = harness.textOf(harness.findById(tree, 'soulheart-h416-primary-preview')[0]);
  assert.ok(previewText.includes('目标') && previewText.includes('原生 H'));
  assert.ok(previewText.includes('本地 H 存储'), 'preview reads target.declaration.status from the Host shape');
  assert.ok(previewText.includes('不迁移数据') || previewText.includes('不停用旧插件'));
  assert.ok(calls.some(([method, payload]) => method === 'h416.primarySelectPreview' && payload.providerId === 'soulheart'));
  const previewCall = calls.find(([method]) => method === 'h416.primarySelectPreview');
  assert.equal(previewCall[1].workspaceId, 'ws_1');
  assert.equal(previewCall[1].sessionId, 'sess_1');
  assert.equal(previewCall[1].contextAudience, 'owner');

  await harness.invoke(tree, 'soulheart-h416-primary-apply', 'onClick');
  tree = await harness.render(harness.components.HMemory416Panel, props);
  const applyCall = calls.find(([method]) => method === 'h416.primarySelectApply');
  assert.ok(applyCall);
  assert.equal(applyCall[1].confirm, true);
  assert.equal(applyCall[1].previewId, 'psp_1');
  assert.equal(applyCall[1].confirmationToken, 'tok_1');
  assert.ok(harness.textOf(tree).includes('主库已选择并回读'));
  assert.equal(harness.findById(tree, 'soulheart-h416-primary-preview').length, 0, 'preview closes after confirmation');
  // Status reloaded as explicit soulheart.
  const statusCalls = calls.filter(([method]) => method === 'h416.status');
  assert.ok(statusCalls.length >= 2);
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-h416-primary-status')[0]).includes('已明确选择主库'));
});

test('R1-01 UI smoke: primary selection errors show the code and clear the preview', async () => {
  const calls = [];
  const state = { primaryProvider: null, selectionState: 'undecided', selectionSource: null, externalDeclaration: 'active', usableCopies: 1 };
  const call = async (method, payload = {}) => {
    calls.push([method, payload]);
    if (method === 'h416.status') return { ok: true, schemaVersion: 1, policy: null, provider: providerStatusFor(state) };
    if (method === 'h.grants' || method === 'h.legacyBatches') return { ok: true, items: [] };
    if (method === 'h416.primarySelectPreview') {
      return { ok: true, previewId: 'psp_2', confirmationToken: 'tok_2', expiresAtUtcMs: Date.now() + 600000, providerId: payload.providerId,
        primaryBefore: null, declarationStatus: 'standby', noDataMigration: true, noAutomaticDisable: true, selectionGrantsNoAuthorization: true };
    }
    if (method === 'h416.primarySelectApply') return { ok: false, code: 'primary-readback-mismatch', wrote: true, previewConsumed: true };
    return { ok: false, code: 'unknown-method' };
  };
  const harness = makeHarness(call);
  const props = { t: (key) => key, lang: 'en', call, data: { diaryContext: { workspaceId: 'ws_1', sessionId: 'sess_1' } }, onRefresh: async () => {} };
  let tree = await harness.render(harness.components.HMemory416Panel, props);
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-undecided').length > 0, 'undecided status must be shown');
  assert.ok(harness.textOf(tree).includes('No primary is selected'));
  // Undecided: the host recommends H but requires explicit selection.
  await harness.invoke(tree, 'soulheart-h416-primary-choose-soulheart', 'onClick');
  tree = await harness.render(harness.components.HMemory416Panel, props);
  assert.ok(harness.findById(tree, 'soulheart-h416-primary-preview').length > 0);
  await harness.invoke(tree, 'soulheart-h416-primary-apply', 'onClick');
  tree = await harness.render(harness.components.HMemory416Panel, props);
  const text = harness.textOf(tree);
  assert.ok(text.includes('primary-readback-mismatch'), 'error code must be shown');
  assert.ok(text.includes('does not match the target') || text.includes('not reported as success'));
  assert.equal(harness.findById(tree, 'soulheart-h416-primary-preview').length, 0, 'error clears the preview');
  assert.equal(calls.some(([method]) => method === 'h416.providerObserve'), false, 'nothing auto-records a declaration');
  assert.equal(calls.some(([method]) => method === 'h416.primarySelectPreview' && calls.length > 0), true);
});
