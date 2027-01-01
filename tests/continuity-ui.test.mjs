import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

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

test('4.11 client exposes a bilingual optional continuity card and the dedicated continuity panel tab', () => {
  const plugin = loadPlugin();
  const cards = plugin.__consoleRegistry.cards;
  const card = cards.find((entry) => entry.id === 'continuity-status');
  assert.ok(card, 'continuity-status card missing');
  assert.equal(card.moduleId, 'core');
  assert.equal(card.titleKey, 'card.continuity');
  assert.equal(card.descriptionKey, 'console.card.continuity-status.desc');
  assert.equal(typeof card.read, 'function');
  for (const key of ['card.continuity', 'console.card.continuity-status.desc', 'tab.continuity']) {
    const matches = source.match(new RegExp(`'${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':`, 'g')) || [];
    assert.ok(matches.length >= 2, `${key} needs zh and en entries`);
  }
  assert.match(source, /'header\.kicker': 'DSH 原生插件 · Soulheart 控制中心'/);
  assert.match(source, /'header\.kicker': 'Native DSH plugin · Soulheart control centre'/);
  assert.equal(source.includes("'header.kicker': 'DSH 原生插件 · 4.16 系列'"), false, 'header kicker must not hardcode the 4.16 series');
  assert.equal(source.includes("'header.kicker': 'Native DSH plugin · 4.16 series'"), false, 'header kicker must not hardcode the 4.16 series');
  assert.match(source, /id: 'soulheart-tab-button-continuity'/);
  assert.match(source, /aria-controls': 'soulheart-tab-continuity'/);
  assert.match(source, /function ContinuityPanel/);
  assert.match(source, /h\(ContinuityPanel, \{ t, lang, data, call, onRefresh \}\)/);
  assert.match(source, /role: 'tabpanel', id: 'soulheart-tab-continuity'/);
  assert.match(source, /continuity\.previewBaseline/);
  assert.match(source, /continuity\.previewSnapshot/);
  assert.match(source, /continuity\.runComparison/);
  assert.match(source, /continuity\.applyRollback/);
  assert.match(source, /continuity\.previewRecovery/);
  assert.match(source, /soulheart-continuity-grid/);
});

test('4.11 continuity card reads real summary data and shows loading/error/unavailable without inventing values', () => {
  const plugin = loadPlugin();
  const card = plugin.__consoleRegistry.cards.find((entry) => entry.id === 'continuity-status');
  const t = (key) => key;
  const summary = {
    ok: true, activeBaselineId: 'bl_1', activeBaselineVersion: 2, activeBaselineItemCount: 3,
    pendingGrowthCount: 1, snapshotCount: 2, lastAdaptationStatus: 'applied',
  };
  const good = plugin.__consoleRegistry.readCard(card, { t, lang: 'zh', data: { continuitySummary: summary }, loading: false, error: null });
  assert.equal(good.ok, true);
  assert.equal(good.model.id, 'continuity-status');
  assert.match(good.model.value, /档案 v2 · 3 项/);
  assert.match(good.model.help, /待决定成长 1/);
  assert.match(good.model.help, /快照 2/);
  const empty = plugin.__consoleRegistry.readCard(card, { t, lang: 'en', data: { continuitySummary: { ok: true, activeBaselineId: null, snapshotCount: 0, pendingGrowthCount: 0 } }, loading: false, error: null });
  assert.equal(empty.model.value, 'No archive saved yet');
  const unavailable = plugin.__consoleRegistry.readCard(card, { t, lang: 'zh', data: {}, loading: false, error: null });
  assert.equal(unavailable.model.value, 'value.unavailable');
  const loading = plugin.__consoleRegistry.readCard(card, { t, lang: 'zh', data: null, loading: true, error: null });
  assert.equal(loading.model.value, 'value.loading');
  const error = plugin.__consoleRegistry.readCard(card, { t, lang: 'zh', data: null, loading: false, error: 'offline' });
  assert.equal(error.model.value, 'value.disconnected');
  const count = plugin.__consoleRegistry.readCard(card, { t, lang: 'zh', data: { continuitySummary: 'not-an-object' }, loading: false, error: null });
  assert.equal(count.ok, false);
});

test('continuity panel source has explicit local-only boundaries, no automatic collect/apply/inject and native controls for keyboard use', () => {
  const start = source.indexOf('function ContinuityPanel(');
  const end = source.indexOf('function Dashboard(', start);
  assert.ok(start > 0 && end > start);
  const panel = source.slice(start, end);
  assert.match(panel, /默认不采集/);
  assert.match(panel, /no collection by default/);
  assert.match(panel, /宿主没有自动切换模型/);
  assert.match(panel, /Host did not switch models automatically/);
  assert.match(panel, /createElement\('a'\)/);
  assert.match(panel, /type: 'checkbox'/);
  assert.match(panel, /type: 'file'/);
  assert.match(panel, /aria-live': 'polite'/);
  assert.match(panel, /role: 'alert'/);
  assert.doesNotMatch(panel, /child_process|node:child_process|\brequire\(/);
  assert.match(source, /function handleTabKeyDown/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /ArrowLeft/);
});

test('R1-02: natural-language quick phrases resolve locally to baseline, comparison and rollback preview intents', () => {
  const plugin = loadPlugin();
  assert.equal(typeof plugin.__continuityQuickIntent, 'function');
  const intent = plugin.__continuityQuickIntent;
  assert.equal(intent('帮她留一份现在的样子'), 'baseline');
  assert.equal(intent('换模型前先让我看看差异'), 'comparison');
  assert.equal(intent('撤销刚才的适配'), 'rollback');
  assert.equal(intent('Keep a copy of who she is now'), 'baseline');
  assert.equal(intent('Show me the differences before changing models'), 'comparison');
  assert.equal(intent('Undo the adaptation I just applied'), 'rollback');
  assert.equal(intent('明天早餐吃什么'), null);
  assert.equal(intent(''), null);
  assert.match(source, /id: 'continuity-quick-text'/);
  assert.match(source, /解析并预览/);
  assert.match(source, /Interpret and preview/);
  assert.match(source, /function runQuickPreview\(textValue = quickText\)/);
  assert.match(source, /resolveContinuityQuickIntent\(textValue\)/);
});

test('R1-01/R1-02/R1-03: continuity UI exposes real retention modes, per-item apply choices, cancellation/undo and optional timeline entry controls', () => {
  const start = source.indexOf('function ContinuityPanel(');
  const end = source.indexOf('function Dashboard(', start);
  assert.ok(start > 0 && end > start);
  const panel = source.slice(start, end);
  assert.match(panel, /continuity-apply-retention-mode/);
  assert.match(panel, /changeApplyRetentionMode/);
  assert.match(panel, /retentionPolicyText\(applyPlan\.retentionPolicy\)/);
  assert.match(panel, /retention-mode-relaxed/);
  assert.match(panel, /continuity-apply-item-/);
  assert.match(panel, /toggleApplyItem\(item\.itemId, event\.target\.checked\)/);
  assert.match(panel, /selectedItemIds/);
  assert.match(panel, /skipApplyConflicts/);
  assert.match(panel, /acknowledgeApplySource/);
  assert.match(panel, /确认应用（只写 I\/H）/);
  assert.match(panel, /Confirm apply \(I\/H only\)/);
  assert.match(panel, /取消预览/);
  assert.match(panel, /预览撤销此次适配/);
  assert.match(panel, /确认撤销此次适配/);
  assert.match(panel, /continuity-timeline-enabled/);
  assert.match(panel, /continuity-timeline-label/);
  assert.match(panel, /continuity-timeline-subject/);
  assert.match(panel, /continuity-timeline-at/);
  assert.match(panel, /continuity-timeline-source/);
  assert.match(panel, /添加到时间线/);
  assert.match(panel, /Add timeline entry/);
  assert.match(panel, /timelineEnabled, timeline: timelineEnabled \? timelineEntries : \[\]/);
  assert.match(panel, /type: 'datetime-local'/);
});

test('R2-01: failed re-preview invalidates the old apply plan (per-item, mode switch, conflict skip, transport/RPC failure), and only a successful retry can confirm the latest plan', () => {
  const plugin = loadPlugin();
  assert.equal(typeof plugin.__createApplyPreviewGuard, 'function');
  const guard = plugin.__createApplyPreviewGuard();
  const makePlan = (id) => ({ previewId: id, confirmationToken: `token-${id}`, readyToApply: true });
  const baseRequest = { snapshotId: 'snap-r2', mode: 'balanced', selectedItemIds: null, extra: {} };
  const planA = makePlan('A');
  const initialId = guard.start(baseRequest);
  assert.equal(guard.succeed(initialId, planA), true);
  assert.equal(guard.canSubmit(planA), true);

  const triggers = [
    { name: 'per-item selection', request: { ...baseRequest, selectedItemIds: ['item-1'] }, nextPlan: makePlan('B') },
    { name: 'retention mode switch', request: { ...baseRequest, mode: 'natural', selectedItemIds: null }, nextPlan: makePlan('C') },
    { name: 'skip conflicts', request: { ...baseRequest, selectedItemIds: ['item-2', 'item-3'] }, nextPlan: makePlan('D') },
  ];
  let previousPlan = planA;
  for (const trigger of triggers) {
    // Any changed selection/mode/conflict request synchronously invalidates the old confirmation.
    const requestId = guard.start(trigger.request);
    assert.equal(guard.canSubmit(previousPlan), false, `${trigger.name}: old plan cannot be confirmed while re-preview is pending`);
    assert.equal(guard.fail(requestId), true, `${trigger.name}: simulated re-preview failure`);
    assert.equal(guard.canSubmit(previousPlan), false, `${trigger.name}: old plan cannot be submitted after failed re-preview`);
    assert.deepEqual(guard.currentRequest(), trigger.request, `${trigger.name}: latest request is kept for retry`);
    // A failing retry still leaves no valid plan; a successful retry accepts only the latest plan object.
    const failedRetryId = guard.start(guard.currentRequest());
    assert.equal(guard.canSubmit(previousPlan), false);
    assert.equal(guard.fail(failedRetryId), true);
    assert.equal(guard.canSubmit(previousPlan), false);
    const retryId = guard.start(guard.currentRequest());
    assert.equal(guard.succeed(retryId, trigger.nextPlan), true);
    assert.equal(guard.canSubmit(previousPlan), false, `${trigger.name}: previous plan stays invalid after retry success`);
    assert.equal(guard.canSubmit(trigger.nextPlan), true, `${trigger.name}: only the latest plan may be confirmed`);
    previousPlan = trigger.nextPlan;
  }

  // A stale response from an older request can never become confirmable after a newer request started.
  const oldRequestId = guard.start({ ...baseRequest, selectedItemIds: ['stale'] });
  const newRequestId = guard.start({ ...baseRequest, selectedItemIds: ['latest'] });
  const stalePlan = makePlan('stale');
  const staleFailed = guard.succeed(oldRequestId, stalePlan);
  assert.equal(staleFailed, false);
  assert.equal(guard.canSubmit(stalePlan), false);
  assert.equal(guard.fail(oldRequestId), false);
  const latestPlan = makePlan('latest');
  assert.equal(guard.succeed(newRequestId, latestPlan), true);
  assert.equal(guard.canSubmit(previousPlan), false);
  assert.equal(guard.canSubmit(latestPlan), true);
  guard.reset();
  assert.equal(guard.canSubmit(latestPlan), false);
  assert.equal(guard.currentRequest(), null);

  const requestStart = source.indexOf('async function requestApplyPreview');
  const requestEnd = source.indexOf('function retryApplyPreview', requestStart);
  const requestSource = source.slice(requestStart, requestEnd);
  assert.match(requestSource, /const requestId = guard\.start\(request\)/);
  assert.match(requestSource, /setApplyPreviewValid\(false\)/);
  assert.match(requestSource, /guard\.fail\(requestId\)/);
  assert.match(requestSource, /if \(!guard\.succeed\(requestId, result\)\) return null/);
  const confirmStart = source.indexOf('async function confirmApply');
  const confirmEnd = source.indexOf('async function resumeAdaptation', confirmStart);
  const confirmSource = source.slice(confirmStart, confirmEnd);
  assert.match(confirmSource, /if \(!plan \|\| !applyPreviewValid \|\| !applyPreviewGuardRef\.current\.canSubmit\(plan\)\) return;/);
  assert.match(confirmSource, /if \(!applyPreviewGuardRef\.current\.canSubmit\(plan\)\) return;/);
  const panelStart = source.indexOf('function renderApplyPlan(');
  const panelEnd = source.indexOf('function renderRollbackPlan(', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /重新预览失败：旧应用预览已失效/);
  assert.match(panel, /应用预览已失效：逐条选择、保留模式、冲突排除或来源确认已改变/);
  assert.match(panel, /!stale && applyPlan\.readyToApply \? actionButton/);
  assert.match(panel, /function retryApplyPreview|retryApplyPreview/);
  assert.match(panel, /clearApplyPreview/);
});
