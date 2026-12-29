import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createSoulheartHMemoryTools } from '../src/host/h-memory-tools.js';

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
function panelSource() {
  const start = source.indexOf('    function HMemoryPanel({ t, lang, call, data, onRefresh }) {');
  const end = source.indexOf('    function LifePanel({ t, lang, data, call, onRefresh }) {', start);
  assert.ok(start > 0 && end > start, 'HMemoryPanel markers missing');
  return source.slice(start, end);
}
const panel = panelSource();

test('H client panel is loaded with a bilingual identity, perspective and correction surface', () => {
  const plugin = loadPlugin();
  assert.ok(plugin);
  assert.match(source, /h\(HMemoryPanel, \{ t, lang, data, call, onRefresh \}\)/);
  for (const label of [
    '人物、别名与身份绑定', 'People, aliases and identity bindings',
    '显式身份绑定', 'Explicit identity bindings',
    '视角预览（确定性）', 'Perspective preview (deterministic)',
    '纠正（先预览后确认）', 'Correction (preview then confirm)',
    '确定性合成摘要（先预览后确认）', 'Deterministic synthesis (preview then confirm)',
    '修订历史（旧版本不是当前事实）', 'Revision history (old versions are not current facts)',
    '真实模型措辞与真实上下文压缩未在此验证', 'real model phrasing and real context compression are not verified here',
    '主体待确认：旧记录没有结构化主体/角色', 'Identity pending: this legacy record has no structured people/roles',
    '你夸我', '我夸你', 'you praised me', 'I praised you',
    '预览中仍有未确定主体', 'The preview still contains unresolved people',
  ]) {
    assert.ok(panel.includes(label), `missing bilingual H label: ${label}`);
  }
  for (const control of [
    'soulheart-h-person-name', 'soulheart-h-person-kind', 'soulheart-h-person-rename-target',
    'soulheart-h-person-alias-target', 'soulheart-h-person-alias-name', 'soulheart-h-binding-role',
    'soulheart-h-binding-person', 'soulheart-h-subject-person', 'soulheart-h-add-speaker',
    'soulheart-h-add-listener', 'soulheart-h-add-actor', 'soulheart-h-add-target',
    'soulheart-h-add-predicate', 'soulheart-h-add-object', 'soulheart-h-add-quote-policy',
    'soulheart-h-add-raw-quote', 'soulheart-h-perspective-mode', 'soulheart-h-perspective-viewer',
    'soulheart-h-perspective-addressee', 'soulheart-h-perspective-result',
    'soulheart-h-correction', 'soulheart-h-correction-subject', 'soulheart-h-correction-speaker',
    'soulheart-h-correction-actor', 'soulheart-h-correction-target', 'soulheart-h-correction-predicate',
    'soulheart-h-correction-object', 'soulheart-h-correction-confirm', 'soulheart-h-synth-content',
  ]) {
    assert.ok(panel.includes(control), `missing H control id: ${control}`);
  }
  assert.ok((panel.match(/htmlFor: 'soulheart-h-/g) || []).length >= 20, 'H controls should be labelled');
  assert.ok(panel.includes("role: 'status'"), 'rendered perspective result should expose a status region');
  assert.ok(panel.includes('aria-label'), 'H panel should keep accessible labels');
  assert.ok(panel.includes('soulheart-grid') && panel.includes('soulheart-input'), 'H panel should use existing responsive classes');
});

test('H panel uses preview-gated correction and never calls the legacy direct correction from UI', () => {
  assert.equal(/call\(\s*['"]h\.correct['"]/.test(panel), false, 'direct h.correct call must not remain in H UI');
  assert.equal(panel.includes("'h.correct'"), false);
  assert.equal(panel.includes('Subject ID'), false);
  assert.equal(panel.includes('主体 ID'), false);
  assert.ok(panel.includes("call('h.correctPreview'"));
  assert.ok(panel.includes("call('h.correctApply'"));
  assert.ok(panel.includes('disabled: busy || !correctionPreview'));
  assert.ok(panel.includes('setCorrectionPreview(result)'));
  assert.ok(panel.includes('setCorrectionPreview(null)'));
  assert.ok(panel.includes('确认写入纠正') && panel.includes('Confirm correction'));
  assert.ok(panel.includes('预览：尚未写入') && panel.includes('Preview: nothing written'));
  assert.ok(panel.includes('确认后有 ${correctionPreview.affectedMemoryIds.length} 条派生摘要将失效')
    || panel.includes('derived summary(ies) will become stale after confirm'));
  assert.ok(panel.includes('此处不改写原话文本') && panel.includes('Raw quote text is never rewritten here'));
  assert.ok(panel.includes('personSelect(') && panel.includes('people.map'), 'person choices should come from listed people, not free-text IDs');
});

test('H panel includes deterministic synthesis and preview-only flow controls', () => {
  assert.ok(panel.includes("call('h.synthesisPreview'"));
  assert.ok(panel.includes("call('h.synthesisApply'"));
  assert.ok(panel.includes('soulheart-h-synth-content'));
  assert.ok(panel.includes('确认创建合成候选') && panel.includes('Confirm synthesis candidate'));
  assert.ok(panel.includes('合成候选仍需在条目列表中确认') || panel.includes('confirm it in the entries list before it becomes current'));
  assert.ok(panel.includes('不调用模型') && panel.includes('calls no model'));
  assert.ok(panel.includes('deterministic') && panel.includes('确定性'));
});

test('H panel scope effect clears detail, results, previews and synthesis selection', () => {
  const effectStart = panel.indexOf('React.useEffect(() => {');
  assert.ok(effectStart > 0);
  const effectEnd = panel.indexOf('}, [hctx?.workspaceId, hctx?.sessionId]);', effectStart);
  assert.ok(effectEnd > effectStart);
  const effect = panel.slice(effectStart, effectEnd);
  for (const reset of ['setDetail(null)', 'setResults(null)', 'setCorrectionPreview(null)', 'setRenderResult(null)',
    'setSynthIds([])', 'setSynthPreview(null)', 'setSynthContent(\'\')', 'setDelPreview(null)']) {
    assert.ok(effect.includes(reset), `scope reset missing ${reset}`);
  }
  assert.ok(panel.includes('[hctx?.workspaceId, hctx?.sessionId]'));
});

test('H panel preserves existing search/detail/add/confirm/archive/delete/export/legacy/grant flows', () => {
  for (const method of ['h.view', 'h.search', 'h.detail', 'h.add', 'h.confirm', 'h.archive', 'h.deletePreview',
    'h.delete', 'h.export', 'h.importPreview', 'h.importApply', 'h.legacyPreview',
    'h.legacyApply', 'h.legacyUndoPreview', 'h.legacyUndoApply', 'h.legacyBatches', 'h.lock']) {
    assert.ok(panel.includes(`'${method}'`), `existing H flow missing: ${method}`);
  }
  assert.ok(panel.includes('h.personList') && panel.includes('h.identityBindings'));
  assert.ok(panel.includes('h.personAdd') && panel.includes('h.personRename') && panel.includes('h.personAliasAdd'));
  assert.ok(panel.includes('h.identityBind') && panel.includes('h.identityUnbind'));
  assert.ok(panel.includes('h.render'));
  assert.ok(source.includes("'h416.grantSession'"), 'the explicit H 4.16 grant flow replaces the one-click broad grant');
  assert.ok(source.includes("'soulheart-h416-grant-form'"));
});

test('H agent tools remain the three read-only tools; no new write tool was added by the H UI work', () => {
  const tools = createSoulheartHMemoryTools({ hMemory: { store: {} }, moodWorkspaces: {} });
  assert.deepEqual(tools.definitions.map((definition) => definition.name), [
    'soulheart_h_memory_search', 'soulheart_h_memory_context', 'soulheart_h_memory_get',
  ]);
  for (const definition of tools.definitions) {
    assert.match(definition.description, /read-only/i);
  }
});
