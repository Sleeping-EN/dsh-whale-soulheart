import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');
const habitsStart = source.indexOf('    function HabitsSection({ lang, call, data, onRefresh }) {');
const daysStart = source.indexOf('    function DaysPanel({ t, lang, data, call, onRefresh }) {');
const daysEnd = source.indexOf('    function bdeNewEventForm()', daysStart);
const moodStart = source.indexOf('    function MoodPanel({ t, lang, call, legacyMood, data }) {');
const startPanel = source.indexOf('    function StartPanel({ t, lang, data, loading, error, onRefresh, call, onSnapshot, onGo }) {');
assert.ok(habitsStart > 0 && daysStart > habitsStart && daysEnd > daysStart && moodStart > 0 && startPanel > moodStart);
const habitsSlice = source.slice(habitsStart, daysStart);
const daysSlice = source.slice(daysStart, daysEnd);
const moodSlice = source.slice(moodStart, startPanel);

// U11: fixed instant at which Asia/Shanghai is already 2027-01-01 while UTC is still 2026-12-31.
const CROSS_YEAR_INSTANT_UTC_MS = Date.parse('2026-12-31T16:30:00.000Z');

function fixedClockDate(nowMs) {
  return class FixedDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(nowMs);
      else super(...args);
    }
    static now() { return nowMs; }
  };
}

function fixedZoneIntl(defaultTimeZone) {
  if (!defaultTimeZone) return Intl;
  const RealDateTimeFormat = Intl.DateTimeFormat;
  return new Proxy(Intl, {
    get(target, property, receiver) {
      if (property !== 'DateTimeFormat') return Reflect.get(target, property, receiver);
      return function DateTimeFormat(locales, options) {
        const resolved = { ...(options || {}) };
        if (!resolved.timeZone) resolved.timeZone = defaultTimeZone;
        return new RealDateTimeFormat(locales, resolved);
      };
    },
  });
}

function makeHarness(callImplementation, options = {}) {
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
    console, setTimeout, clearTimeout,
    Intl: fixedZoneIntl(options.defaultTimeZone),
    Date: typeof options.now === 'number' ? fixedClockDate(options.now) : Date,
    Math, JSON, URL, Promise, structuredClone,
  };
  vm.runInNewContext(script, sandbox, { filename: 'client-r1-habits-mood-smoke.js' });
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

test('R1-02 UI (habits): HabitsSection is mounted on the small-days page with view/today/preview/apply/cancel and no A-routine calls', () => {
  assert.ok(daysSlice.includes('h(HabitsSection, { lang, call, data, onRefresh })'), 'HabitsSection must be mounted in DaysPanel');
  assert.ok(habitsSlice.includes('function HabitsSection({ lang, call, data, onRefresh })'));
  for (const label of [
    '习惯与单日例外（不修改 A 作息）', 'Habits and single-day exceptions (A routine untouched)',
    '长期习惯与单日例外分开保存', 'Long-term habits and single-day exceptions are stored separately',
    '单日例外只在其明确日期生效，到期次日自动恢复长期习惯', 'an exception applies only on its explicit date and the long-term habit resumes the next day',
    '这里不会修改 A 作息、A 授权，也不会创建定时器、自动注入或发送消息', 'A routine, A authorization, timers, automatic injection and sending are untouched',
    '疑问或假设句不会被落成已确认例外', 'a question or hypothesis never becomes a confirmed exception',
    '今日窗口与次日恢复', 'Today’s windows and next-day resumption',
    '次日窗口（到期恢复核对）', 'Next-day windows (resumption check)',
    '长期习惯', 'Long-term habits',
    '单日例外', 'Single-day exceptions',
    '新增长期习惯', 'Add a long-term habit',
    '新增单日例外', 'Add a single-day exception',
    '确认预览（尚未写入）', 'Confirmation preview (nothing written yet)',
    '确认写入（只写本模块）', 'Confirm and write (this module only)',
    '取消预览（不写入）', 'Cancel preview (write nothing)',
    '取消例外（先预览）', 'Cancel exception (preview first)',
    '这是疑问或假设句，不会被落成已确认的习惯或例外', 'This looks like a question or hypothesis; it will not become a confirmed habit or exception',
    '需要明确的本地日历日期（YYYY-MM-DD）', 'An explicit local calendar date (YYYY-MM-DD) is required',
    '只保存为本模块的习惯记录，不写入 a-routine.json、不改 A 授权、不创建调度', 'Saved only as a habit record in this module; a-routine.json, A authorization and scheduling are untouched',
    '主体/负责人', 'Subject/owner',
    '生效范围', 'Applies to',
    '日期范围', 'Date range',
    '本地时间窗', 'Local window',
    '天/每日', 'Days',
    '时区', 'Time zone',
    '周日', 'Sun',
    '周一', 'Mon',
  ]) {
    assert.ok(habitsSlice.includes(label), `HabitsSection missing copy: ${label}`);
    assert.ok(source.includes(label), `source missing copy: ${label}`);
  }
  for (const id of [
    'soulheart-habits', 'soulheart-habits-workspace', 'soulheart-habits-owner', 'soulheart-habits-unavailable',
    'soulheart-habit-today', 'soulheart-habit-today-timezone', 'soulheart-habit-today-date', 'soulheart-habit-today-refresh',
    'soulheart-habit-today-list', 'soulheart-habit-tomorrow', 'soulheart-habit-reconfirm', 'soulheart-habit-list',
    'soulheart-habit-exceptions', 'soulheart-habit-form', 'soulheart-habit-title', 'soulheart-habit-start',
    'soulheart-habit-end', 'soulheart-habit-days-mode', 'soulheart-habit-timezone', 'soulheart-habit-preview-habit',
    'soulheart-habit-exception-form', 'soulheart-habit-exception-date', 'soulheart-habit-exception-kind',
    'soulheart-habit-exception-habit', 'soulheart-habit-exception-timezone', 'soulheart-habit-exception-text',
    'soulheart-habit-preview-exception', 'soulheart-habit-preview-card', 'soulheart-habit-confirm',
    'soulheart-habit-cancel-preview', 'soulheart-habit-preview-error', 'soulheart-habit-exception-cancel-',
  ]) {
    assert.ok(habitsSlice.includes(`id: '${id}'`) || habitsSlice.includes(`id: \`${id}`) || habitsSlice.includes(id), `missing habit control ${id}`);
    assert.ok(bundle.includes(id), `bundle missing habit marker ${id}`);
  }
  for (const method of ['habit.view', 'habit.todayWindows', 'habit.preview', 'habit.apply', 'habit.cancelPreview']) {
    assert.ok(habitsSlice.includes(`'${method}'`), `HabitsSection does not call ${method}`);
  }
  assert.ok(habitsSlice.includes('call(\'habit.view\', habitScope())'));
  assert.ok(habitsSlice.includes("contextAudience: 'owner'"));
  assert.ok(habitsSlice.includes('ownerId: ownerId || \'owner\''));
  assert.ok(habitsSlice.includes("call('habit.preview', { ...habitScope(), action, input })"));
  assert.ok(habitsSlice.includes("call('habit.apply', {"));
  assert.ok(habitsSlice.includes('confirmationToken: preview.confirmationToken'));
  assert.ok(habitsSlice.includes('confirm: true, expectedRevision: preview.baseRevision'));
  assert.ok(habitsSlice.includes('call(\'habit.cancelPreview\', { ...habitScope(), previewId: preview.previewId })'));
  assert.ok(habitsSlice.includes("'add-habit'") && habitsSlice.includes("'add-exception'") && habitsSlice.includes("'cancel-exception'") && habitsSlice.includes("'reconfirm-timezone'"));
  assert.equal(/call\('routine\./.test(habitsSlice), false, 'habits UI must not call A routine RPCs');
  assert.equal(/call\('heartbeat\./.test(habitsSlice), false);
  assert.equal(/autoFocus|onSubmit|dispatchEvent|new KeyboardEvent|requestSubmit|\.focus\(/.test(habitsSlice), false);
  assert.ok(source.includes('.soulheart-habit-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))'));
  assert.ok(source.includes('@media (max-width:420px){.soulheart-provider-table{min-width:0;table-layout:fixed;width:100%}.soulheart-provider-table th,.soulheart-provider-table td{padding:5px 4px;overflow-wrap:anywhere;word-break:break-word}.soulheart-provider-table .soulheart-button{white-space:normal;max-width:100%;padding-left:6px;padding-right:6px}.soulheart-habit-form{grid-template-columns:1fr}'));
  assert.ok(bundle.includes('soulheart-habit-preview-exception'));
  assert.ok(bundle.includes('HabitsSection'));
});

test('R1-02 UI smoke (habits): view/today windows + next-day recovery, preview/confirm, clarification-required and cancel preview', async () => {
  const calls = [];
  const events = [];
  const habits = [{
    habitId: 'habit_1', title: '平日出门', localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: 'Asia/Shanghai',
    ownerId: 'fish_a', workspaceId: 'ws1', status: 'active', revision: 1, crossesMidnight: false,
  }];
  const exceptions = [{
    exceptionId: 'exc_1', kind: 'leave', date: '2026-12-31', timeZone: 'Asia/Shanghai', status: 'confirmed',
    ownerId: 'fish_a', workspaceId: 'ws1', habitId: 'habit_1', revision: 1,
  }];
  let lastPreview = null;
  const call = async (method, payload = {}) => {
    calls.push([method, payload]);
    if (method === 'habit.view') {
      return { ok: true, schemaVersion: 1, revision: 1, workspaceId: payload.workspaceId, ownerId: payload.ownerId, contextAudience: 'owner', habits, exceptions, capabilities: { scheduler: false, timer: false, autoInject: false, touchesARoutine: false, touchesAAuthorization: false } };
    }
    if (method === 'habit.todayWindows') {
      const date = payload.date;
      if (date === '2026-12-31') {
        return { ok: true, revision: 1, date, timeZone: payload.timeZone, windows: [], exceptions: exceptions.filter((item) => item.date === date), needsReconfirmation: [], reconfirmationRequired: false };
      }
      return { ok: true, revision: 1, date, timeZone: payload.timeZone,
        windows: [{ windowId: `habit_1-${date}`, habitId: 'habit_1', title: '平日出门', startClock: '11:25', endClock: '11:40', timeZone: payload.timeZone, date, source: 'habit', crossesMidnight: false }],
        exceptions: [], needsReconfirmation: [], reconfirmationRequired: false };
    }
    if (method === 'habit.preview') {
      if (payload.action === 'add-exception' && typeof payload.input?.text === 'string' && /[?？]|吗|如果/.test(payload.input.text)) {
        return { ok: false, code: 'clarification-required', clarificationRequired: true, persisted: false, text: payload.input.text };
      }
      if (payload.action === 'add-habit') {
        lastPreview = { previewId: 'dhp_habit', confirmationToken: 'tok_habit', baseRevision: 1, action: 'add-habit' };
        return { ok: true, ...lastPreview, expiresAtUtcMs: Date.now() + 600000, preview: { action: 'add-habit', before: null, after: { ...habits[0], habitId: 'habit_2', title: payload.input.title }, duplicate: false, warnings: [] } };
      }
      if (payload.action === 'add-exception') {
        lastPreview = { previewId: 'dhp_exc', confirmationToken: 'tok_exc', baseRevision: 1, action: 'add-exception' };
        return { ok: true, ...lastPreview, expiresAtUtcMs: Date.now() + 600000, preview: { action: 'add-exception', before: null, after: { exceptionId: 'exc_2', ...payload.input, status: 'confirmed', ownerId: 'fish_a', workspaceId: 'ws1', revision: 1 }, duplicate: false, warnings: [] } };
      }
      if (payload.action === 'cancel-exception') {
        const existing = exceptions.find((item) => item.exceptionId === payload.input.exceptionId);
        lastPreview = { previewId: 'dhp_cancel', confirmationToken: 'tok_cancel', baseRevision: 1, action: 'cancel-exception' };
        return { ok: true, ...lastPreview, expiresAtUtcMs: Date.now() + 600000, preview: { action: 'cancel-exception', before: existing, after: { ...existing, status: 'cancelled' }, duplicate: false, warnings: [] } };
      }
      return { ok: false, code: 'action-unsupported' };
    }
    if (method === 'habit.apply') {
      if (payload.confirm !== true || payload.confirmationToken !== lastPreview?.confirmationToken || payload.expectedRevision !== lastPreview?.baseRevision) {
        return { ok: false, code: 'confirmation-token-invalid' };
      }
      events.push(lastPreview.action);
      return { ok: true, applied: true, readBack: true, revision: 2, action: lastPreview.action, recordId: 'rec_2' };
    }
    if (method === 'habit.cancelPreview') return { ok: true, cancelled: true };
    return { ok: true };
  };
  const harness = makeHarness(call, { now: CROSS_YEAR_INSTANT_UTC_MS, defaultTimeZone: 'Asia/Shanghai' });
  const data = {
    consoleContext: { workspaceId: 'ws1', sessionId: 's1' },
    diaryContext: { workspaceId: 'ws1', sessionId: 's1' },
    consoleDirectory: {
      individuals: [{ individualId: 'fish_a', label: '甲一', shortId: 'aaaaaa', status: 'active' }],
      channels: [{ workspaceId: 'ws1', sessionId: 's1', individualId: 'fish_a', status: 'active', revision: 1 }],
    },
  };
  let onRefreshCount = 0;
  const props = { lang: 'zh', call, data, onRefresh: async () => { onRefreshCount += 1; } };
  let tree = await harness.render(harness.components.HabitsSection, props);
  assert.ok(harness.findById(tree, 'soulheart-habits').length > 0);
  assert.equal(harness.findById(tree, 'soulheart-habit-exception-date')[0].props.value, '2027-01-01', 'default exception date must be derived from the fixed clock, not the real runtime date');
  const viewCall = calls.find(([method]) => method === 'habit.view');
  assert.ok(viewCall);
  assert.equal(viewCall[1].workspaceId, 'ws1');
  assert.equal(viewCall[1].ownerId, 'fish_a', 'owner should default to the current context binding');
  assert.equal(viewCall[1].contextAudience, 'owner');
  assert.ok(harness.textOf(tree).includes('平日出门'));
  assert.ok(harness.textOf(tree).includes('休假'));

  // Today = 2026-12-31 (leave exception) and next day = 2027-01-01 (habit resumes).
  await harness.invoke(tree, 'soulheart-habit-today-timezone', 'onChange', { target: { value: 'Asia/Shanghai' } });
  tree = await harness.render(harness.components.HabitsSection, props);
  await harness.invoke(tree, 'soulheart-habit-today-date', 'onChange', { target: { value: '2026-12-31' } });
  tree = await harness.render(harness.components.HabitsSection, props);
  await harness.invoke(tree, 'soulheart-habit-today-refresh', 'onClick');
  tree = await harness.render(harness.components.HabitsSection, props);
  const todayText = harness.textOf(harness.findById(tree, 'soulheart-habit-today')[0]);
  assert.ok(todayText.includes('今天没有生效窗口'), 'leave exception must remove today’s window');
  const tomorrowText = harness.textOf(harness.findById(tree, 'soulheart-habit-tomorrow')[0]);
  assert.ok(tomorrowText.includes('平日出门'), 'long-term habit must resume the next day');
  assert.ok(tomorrowText.includes('11:25') && tomorrowText.includes('11:40'));
  const todayCall = calls.filter(([method]) => method === 'habit.todayWindows');
  assert.ok(todayCall.some(([, payload]) => payload.date === '2026-12-31' && payload.timeZone === 'Asia/Shanghai'));
  assert.ok(todayCall.some(([, payload]) => payload.date === '2027-01-01'));
  assert.equal(harness.findById(tree, 'soulheart-habit-exception-date')[0].props.value, '2027-01-01', 'the schedule query date must not overwrite the exception date input');

  // Preview and confirm a new habit.
  await harness.invoke(tree, 'soulheart-habit-title', 'onChange', { target: { value: '新的习惯' } });
  tree = await harness.render(harness.components.HabitsSection, props);
  await harness.invoke(tree, 'soulheart-habit-preview-habit', 'onClick');
  tree = await harness.render(harness.components.HabitsSection, props);
  assert.ok(harness.findById(tree, 'soulheart-habit-preview-card').length > 0);
  await harness.invoke(tree, 'soulheart-habit-confirm', 'onClick');
  tree = await harness.render(harness.components.HabitsSection, props);
  const applyCall = calls.find(([method]) => method === 'habit.apply');
  assert.ok(applyCall);
  assert.equal(applyCall[1].previewId, 'dhp_habit');
  assert.equal(applyCall[1].confirmationToken, 'tok_habit');
  assert.equal(applyCall[1].confirm, true);
  assert.equal(applyCall[1].expectedRevision, 1);
  assert.ok(harness.textOf(tree).includes('已确认并回读'));
  assert.ok(onRefreshCount >= 1);

  // Clarification-required from a question/hypothesis is shown, not confirmed.
  // Set the exception date explicitly to a value different from both the fixed default day and the schedule query date, so a date mix-up is detected.
  await harness.invoke(tree, 'soulheart-habit-exception-date', 'onChange', { target: { value: '2027-01-02' } });
  tree = await harness.render(harness.components.HabitsSection, props);
  await harness.invoke(tree, 'soulheart-habit-exception-text', 'onChange', { target: { value: '今天休假吗？' } });
  tree = await harness.render(harness.components.HabitsSection, props);
  await harness.invoke(tree, 'soulheart-habit-preview-exception', 'onClick');
  tree = await harness.render(harness.components.HabitsSection, props);
  const clarificationText = harness.textOf(harness.findById(tree, 'soulheart-habit-preview-error')[0]);
  assert.ok(clarificationText.includes('这是疑问或假设句'));
  assert.ok(clarificationText.includes('clarification-required'));
  assert.equal(events.includes('add-exception'), false, 'clarification-required must not apply');
  const previewCall = calls.filter(([method]) => method === 'habit.preview').at(-1);
  assert.equal(previewCall[1].action, 'add-exception');
  assert.equal(previewCall[1].input.date, '2027-01-02');
  assert.equal(previewCall[1].input.kind, 'leave');
  assert.equal(previewCall[1].input.ownerId, undefined, 'ownerId stays in scope, not in the action input');

  // Cancel exception: preview, then cancel the preview without applying.
  tree = await harness.render(harness.components.HabitsSection, props);
  const cancelButton = harness.findById(tree, 'soulheart-habit-exception-cancel-exc_1')[0];
  assert.ok(cancelButton);
  cancelButton.props.onClick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  tree = await harness.render(harness.components.HabitsSection, props);
  assert.ok(harness.findById(tree, 'soulheart-habit-preview-card').length > 0);
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-habit-preview-card')[0]).includes('取消单日例外'));
  await harness.invoke(tree, 'soulheart-habit-cancel-preview', 'onClick');
  tree = await harness.render(harness.components.HabitsSection, props);
  const cancelPreviewCall = calls.find(([method]) => method === 'habit.cancelPreview');
  assert.ok(cancelPreviewCall);
  assert.equal(cancelPreviewCall[1].previewId, 'dhp_cancel');
  assert.equal(events.includes('cancel-exception'), false, 'cancelling the preview must not write');
  // No A routine / heartbeat / authorization call anywhere.
  assert.equal(calls.some(([method]) => /^(routine\.|heartbeat\.|authorization\.)/.test(method)), false);
});

test('R1-02 UI smoke (habits): default-day resolution uses the clock and time zone at the year boundary (Asia/Shanghai vs UTC)', async () => {
  for (const expected of [
    { zone: 'Asia/Shanghai', today: '2027-01-01', tomorrow: '2027-01-02' },
    { zone: 'UTC', today: '2026-12-31', tomorrow: '2027-01-01' },
  ]) {
    const calls = [];
    const call = async (method, payload = {}) => {
      calls.push([method, payload]);
      if (method === 'habit.view') {
        return { ok: true, schemaVersion: 1, revision: 1, workspaceId: payload.workspaceId, ownerId: payload.ownerId, contextAudience: 'owner', habits: [], exceptions: [], capabilities: { scheduler: false, timer: false, autoInject: false, touchesARoutine: false, touchesAAuthorization: false } };
      }
      if (method === 'habit.todayWindows') {
        return { ok: true, revision: 1, date: payload.date, timeZone: payload.timeZone, windows: [], exceptions: [], needsReconfirmation: [], reconfirmationRequired: false };
      }
      return { ok: true };
    };
    const harness = makeHarness(call, { now: CROSS_YEAR_INSTANT_UTC_MS, defaultTimeZone: expected.zone });
    const data = {
      consoleContext: { workspaceId: 'ws1', sessionId: 's1' },
      diaryContext: { workspaceId: 'ws1', sessionId: 's1' },
      consoleDirectory: {
        individuals: [{ individualId: 'fish_a', label: '甲一', shortId: 'aaaaaa', status: 'active' }],
        channels: [{ workspaceId: 'ws1', sessionId: 's1', individualId: 'fish_a', status: 'active', revision: 1 }],
      },
    };
    const props = { lang: 'zh', call, data, onRefresh: async () => {} };
    let tree = await harness.render(harness.components.HabitsSection, props);
    assert.equal(harness.findById(tree, 'soulheart-habit-exception-date')[0].props.value, expected.today, `default exception date must follow ${expected.zone} at the fixed instant`);
    const initialTodayCalls = calls.filter(([method]) => method === 'habit.todayWindows');
    assert.ok(initialTodayCalls.some(([, payload]) => payload.date === expected.today && payload.timeZone === expected.zone));
    assert.ok(initialTodayCalls.some(([, payload]) => payload.date === expected.tomorrow && payload.timeZone === expected.zone));
    // Refresh with a blank query date: today/tomorrow must still come from the fixed clock and zone.
    await harness.invoke(tree, 'soulheart-habit-today-refresh', 'onClick');
    tree = await harness.render(harness.components.HabitsSection, props);
    const refreshedCalls = calls.filter(([method]) => method === 'habit.todayWindows').slice(initialTodayCalls.length);
    assert.ok(refreshedCalls.some(([, payload]) => payload.date === expected.today && payload.timeZone === expected.zone));
    assert.ok(refreshedCalls.some(([, payload]) => payload.date === expected.tomorrow && payload.timeZone === expected.zone));
    assert.equal(harness.findById(tree, 'soulheart-habit-exception-date')[0].props.value, expected.today);
  }
});

test('R1-02 UI (C mood): conversation sharing panel calls conversationView/setConversationSharing, reads back, and avoids "独立账本"', () => {
  assert.ok(moodSlice.includes('const [conversationView, setConversationView] = React.useState(null)'));
  for (const label of [
    '对话共享读写例外（C 心情）', 'Conversation sharing exceptions (C mood)',
    '关闭只针对“这条鱼 × 这个对话”的共享读写；其他对话和其他鱼不受影响', 'Turning it off affects only this fish × this conversation. Other conversations and fish are unaffected',
    '不会复制、删除或迁移任何记录，用户账本不受影响', 'No record is copied, deleted or migrated, and the user ledger is unaffected',
    '当前鱼', 'Current fish',
    '当前对话', 'Current conversation',
    '共享状态', 'Sharing state',
    '关闭本对话共享读写', 'Turn off sharing for this conversation',
    '恢复共享', 'Restore sharing',
    '共享（默认）', 'Shared (default)',
    '已关闭共享读写', 'Sharing off',
    '该鱼在当前工作区的活跃对话', 'Active conversations for this fish in this workspace',
    '默认共享；只有明确关闭的对话才会暂停共享读写。恢复共享不会复制或删除记录；重启后从同一份状态回读。', 'Shared by default; only conversations explicitly turned off pause shared read/write. Restoring sharing copies or deletes nothing; the same state is read back after restart.',
    '请先选择工作区和鱼（owner），才能读取对话共享状态。', 'Choose a workspace and a fish (owner) first to read conversation sharing status.',
    '更改已提交，但回读失败；请刷新核对。', 'The change was submitted but read-back failed; refresh to verify.',
  ]) {
    assert.ok(moodSlice.includes(label), `MoodPanel missing copy: ${label}`);
    assert.ok(source.includes(label), `source missing copy: ${label}`);
  }
  for (const id of [
    'soulheart-mood-conversations', 'soulheart-mood-conversation-current', 'soulheart-mood-conversation-status',
    'soulheart-mood-conversation-unavailable', 'soulheart-mood-conversation-error', 'soulheart-mood-conversation-session',
    'soulheart-mood-conversation-disable', 'soulheart-mood-conversation-restore', 'soulheart-mood-conversation-refresh',
    'soulheart-mood-conversation-list',
  ]) {
    assert.ok(moodSlice.includes(`id: '${id}'`) || moodSlice.includes(`id: ${id.includes('restore') || id.includes('disable') ? "conversationDisabled ? 'soulheart-mood-conversation-restore' : 'soulheart-mood-conversation-disable'" : "'" + id + "'"}`) || moodSlice.includes(id), `missing mood control ${id}`);
  }
  assert.ok(moodSlice.includes("call('mood.conversationView', { workspaceId, ownerId })"));
  assert.ok(moodSlice.includes("call('mood.setConversationSharing', { workspaceId, ownerId, sessionId: currentSessionId, disabled: nextDisabled === true, confirm: true })"));
  assert.equal(moodSlice.includes('独立账本'), false, 'prohibited copy must not appear');
  assert.equal(source.includes('独立账本'), false);
  assert.ok(source.includes('function MoodPanel({ t, lang, call, legacyMood, data })'));
  assert.ok(source.includes('h(MoodPanel, { t, lang, call, legacyMood: data?.state?.data?.mood ?? null, data })'));
  assert.ok(source.includes('.soulheart-conversation-card{'));
  assert.ok(source.includes('@media (max-width:420px){.soulheart-provider-table{min-width:0;table-layout:fixed;width:100%}.soulheart-provider-table th,.soulheart-provider-table td{padding:5px 4px;overflow-wrap:anywhere;word-break:break-word}.soulheart-provider-table .soulheart-button{white-space:normal;max-width:100%;padding-left:6px;padding-right:6px}.soulheart-habit-form{grid-template-columns:1fr}.soulheart-conversation-row{flex-direction:column;align-items:stretch}'));
  assert.equal(/autoFocus|onSubmit|dispatchEvent|new KeyboardEvent|requestSubmit|\.focus\(/.test(moodSlice), false);
  assert.ok(bundle.includes('soulheart-mood-conversation-disable'));
  assert.ok(bundle.includes('soulheart-mood-conversation-restore'));
});

test('R1-02 UI smoke (C mood): disable/restore with read-back; other conversation and other fish unaffected; switch fish re-reads', async () => {
  const calls = [];
  const sharing = new Map();
  const baseView = () => ({ ok: true, user: { status: 'ok', records: [] }, agent: { status: 'owner-required' } });
  const conversations = (payload) => {
    const exceptions = [];
    for (const [key, disabled] of sharing.entries()) {
      const [ownerId, sessionId] = key.split('|');
      if (ownerId !== payload.ownerId) continue;
      exceptions.push({ channel_key: `${payload.workspaceId}|${sessionId}`, session_id: sessionId, owner_id: ownerId, sharing: disabled ? 'disabled' : 'shared', disabled, updated_at: '2026-12-31T12:00:00.000Z', updated_by: 'owner' });
    }
    return { ok: true, workspaceId: payload.workspaceId, ownerId: payload.ownerId, revision: exceptions.length, defaultSharing: 'shared', exceptions,
      disabledSessionIds: exceptions.filter((entry) => entry.disabled).map((entry) => entry.session_id),
      sharedSessionIds: exceptions.filter((entry) => !entry.disabled).map((entry) => entry.session_id) };
  };
  const call = async (method, payload = {}) => {
    calls.push([method, payload]);
    if (method === 'mood.overview') {
      return { ok: true,
        workspaces: [{ id: 'ws1', title: '工作区一', owners: [{ individualId: 'fish_a', label: '甲一' }, { individualId: 'fish_b', label: '乙一' }] }],
        defaultWorkspaceId: 'ws1', defaultOwnerId: 'fish_a', view: baseView() };
    }
    if (method === 'mood.view') return baseView();
    if (method === 'mood.conversationView') return conversations(payload);
    if (method === 'mood.setConversationSharing') {
      if (payload.confirm !== true) return { ok: false, code: 'confirm-required' };
      sharing.set(`${payload.ownerId}|${payload.sessionId}`, payload.disabled === true);
      return { ok: true, workspaceId: payload.workspaceId, ownerId: payload.ownerId, sessionId: payload.sessionId, disabled: payload.disabled === true, changed: true };
    }
    return { ok: true };
  };
  const harness = makeHarness(call);
  const data = {
    consoleContext: { workspaceId: 'ws1', sessionId: 's1' },
    diaryContext: { workspaceId: 'ws1', sessionId: 's1' },
    consoleDirectory: {
      individuals: [
        { individualId: 'fish_a', label: '甲一', shortId: 'aaaaaa', status: 'active' },
        { individualId: 'fish_b', label: '乙一', shortId: 'bbbbbb', status: 'active' },
      ],
      channels: [
        { workspaceId: 'ws1', sessionId: 's1', individualId: 'fish_a', status: 'active', revision: 1 },
        { workspaceId: 'ws1', sessionId: 's2', individualId: 'fish_a', status: 'active', revision: 1 },
        { workspaceId: 'ws1', sessionId: 's3', individualId: 'fish_b', status: 'active', revision: 1 },
      ],
      views: [],
    },
  };
  const props = { t: (key) => key, lang: 'zh', call, data, legacyMood: null };
  let tree = await harness.render(harness.components.MoodPanel, props);
  assert.ok(harness.findById(tree, 'soulheart-mood-conversations').length > 0);
  const currentText = harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-current')[0]);
  assert.ok(currentText.includes('甲一'));
  assert.ok(currentText.includes('对话 #s1'));
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-status')[0]).includes('共享（默认）'));
  assert.ok(calls.some(([method, payload]) => method === 'mood.conversationView' && payload.workspaceId === 'ws1' && payload.ownerId === 'fish_a'));
  const listText = harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-list')[0]);
  assert.ok(listText.includes('对话 #s1') && listText.includes('对话 #s2'), 'all active conversations of the fish must be listed');

  // Turn off sharing for s1 (fish_a). s2 (same fish) stays shared.
  await harness.invoke(tree, 'soulheart-mood-conversation-disable', 'onClick');
  tree = await harness.render(harness.components.MoodPanel, props);
  const disableCall = calls.find(([method]) => method === 'mood.setConversationSharing');
  assert.ok(disableCall);
  assert.deepEqual(JSON.parse(JSON.stringify(disableCall[1])), { workspaceId: 'ws1', ownerId: 'fish_a', sessionId: 's1', disabled: true, confirm: true });
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-status')[0]).includes('已关闭共享读写'));
  assert.ok(harness.findById(tree, 'soulheart-mood-conversation-restore').length > 0);
  const afterDisableList = harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-list')[0]);
  assert.ok(afterDisableList.includes('对话 #s1 · 已关闭共享读写'));
  assert.ok(afterDisableList.includes('对话 #s2 · 共享'));
  assert.ok(calls.filter(([method]) => method === 'mood.conversationView').length >= 2, 'conversationView must be read again after the change');

  // Restore sharing.
  await harness.invoke(tree, 'soulheart-mood-conversation-restore', 'onClick');
  tree = await harness.render(harness.components.MoodPanel, props);
  const restoreCall = calls.filter(([method]) => method === 'mood.setConversationSharing').at(-1);
  assert.equal(restoreCall[1].disabled, false);
  assert.equal(restoreCall[1].confirm, true);
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-status')[0]).includes('共享（默认）'));
  assert.ok(harness.findById(tree, 'soulheart-mood-conversation-disable').length > 0);

  // Switch fish to fish_b: read back conversations for fish_b; s3 is shared (unaffected).
  await harness.invoke(tree, 'soulheart-mood-owner', 'onChange', { target: { value: 'fish_b' } });
  tree = await harness.render(harness.components.MoodPanel, props);
  assert.ok(calls.some(([method, payload]) => method === 'mood.view' && payload.ownerId === 'fish_b'));
  assert.ok(calls.some(([method, payload]) => method === 'mood.conversationView' && payload.ownerId === 'fish_b'));
  const fishBText = harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-current')[0]);
  assert.ok(fishBText.includes('乙一'));
  assert.ok(fishBText.includes('对话 #s3'));
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-status')[0]).includes('共享（默认）'));

  // Switch conversation within the fish: selecting s2 triggers a read-back.
  await harness.invoke(tree, 'soulheart-mood-owner', 'onChange', { target: { value: 'fish_a' } });
  tree = await harness.render(harness.components.MoodPanel, props);
  const beforeSwitchCalls = calls.filter(([method]) => method === 'mood.conversationView').length;
  await harness.invoke(tree, 'soulheart-mood-conversation-session', 'onChange', { target: { value: 's2' } });
  tree = await harness.render(harness.components.MoodPanel, props);
  assert.ok(calls.filter(([method]) => method === 'mood.conversationView').length > beforeSwitchCalls);
  assert.ok(harness.textOf(harness.findById(tree, 'soulheart-mood-conversation-current')[0]).includes('对话 #s2'));
  // No user-ledger or copy/delete calls were made.
  assert.equal(calls.some(([method]) => method === 'mood.setConversationSharing' && (method === 'mood.apply' || method === 'mood.preview')), false);
  assert.equal(calls.some(([method]) => /mood\.(apply|preview|purgeApply|cancel)$/.test(method)), false);
});
