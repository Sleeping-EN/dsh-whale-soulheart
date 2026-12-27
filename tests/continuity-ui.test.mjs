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
  assert.match(source, /'header\.kicker': 'DSH 原生插件 · 4\.11 系列'/);
  assert.match(source, /'header\.kicker': 'Native DSH plugin · 4\.11 series'/);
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
