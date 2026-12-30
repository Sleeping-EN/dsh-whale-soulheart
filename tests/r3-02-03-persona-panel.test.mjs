import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8');
const start = source.indexOf('    function PersonaPanel({ t, lang, call, data }) {');
const end = source.indexOf('    function DiaryPanel({ t, lang, call, data, onRefresh }) {', start);
assert.ok(start > 0 && end > start, 'PersonaPanel boundaries not found');
const panel = source.slice(start, end);
function effectBlock() {
  const effectStart = panel.indexOf('React.useEffect(() => {');
  const effectEnd = panel.indexOf('}, [personaIndividualId, personaChannelKey, personaDirectoryScopeKey]);', effectStart);
  assert.ok(effectStart > 0 && effectEnd > effectStart, 'persona scope effect not found');
  return panel.slice(effectStart, effectEnd);
}
function functionBlock(name) {
  const functionStart = panel.indexOf(`async function ${name}(`);
  assert.ok(functionStart > 0, `${name} not found`);
  const next = panel.indexOf('\n      async function ', functionStart + 10);
  const fallback = panel.indexOf('\n      const disabled =', functionStart);
  const stop = next > 0 ? next : fallback;
  return panel.slice(functionStart, stop > functionStart ? stop : undefined);
}

test('R3-02 fish switch clears every persona draft and scope-dependent result', () => {
  const effect = effectBlock();
  for (const reset of [
    "setSourceDraft({ label: '', key: '', scope: 'global', priority: '100', text: '' })",
    "setPreferenceText('')", "setPreferenceScope('global')", "setWishText('')",
    "setView(null)", 'setPreview(null)', 'setWish(null)', "setMessage('')", "setError('')",
    'setExportVisible(false)', "setExportText('')", "setImportText('')", 'setBusy(false)',
  ]) assert.ok(effect.includes(reset), `switch effect must clear ${reset}`);
  assert.match(panel, /\}, \[personaIndividualId, personaChannelKey, personaDirectoryScopeKey\]\);/);
  assert.match(panel, /const personaStillCurrent = \(seq, owner\) => seq === personaRequestSeq\.current && owner === personaOwnerRef\.current;/);
});

test('R3-02 old preview, confirm, cancel, wish and export responses are guarded across A→B→A', () => {
  for (const name of ['review', 'confirmPreview', 'cancelPreview', 'analyzeWish', 'showExport', 'load']) {
    const block = functionBlock(name);
    assert.ok(block.includes('personaStillCurrent('), `${name} must check both request sequence and owner`);
    assert.match(block, /personaRequestSeq\.current/);
  }
  for (const name of ['review', 'confirmPreview', 'cancelPreview', 'analyzeWish', 'showExport']) {
    assert.ok(functionBlock(name).includes('const seq = personaRequestSeq.current;'), `${name} must capture the request sequence`);
  }
  const confirm = functionBlock('confirmPreview');
  assert.match(confirm, /activePreview = preview/);
  assert.match(confirm, /value\?\.code === 'scope-changed'/);
  assert.match(confirm, /setPreview\(null\).*await load\(\)/s);
  assert.match(panel, /previewScopeStale = Boolean\(previewScope\?\.signature && view\?\.scope\?\.signature/);
  assert.match(panel, /disabled: disabled \|\| previewScopeStale/);
});

test('R3-03 base persona shows the shared bound-conversation range, names and disambiguation', () => {
  assert.ok(panel.includes('soulheart-persona-scope-list'));
  assert.ok(panel.includes('soulheart-persona-preview-scope-list'));
  assert.ok(panel.includes('正在编辑') && panel.includes('基础人设。保存后'));
  assert.ok(panel.includes('条对话都会生效'));
  assert.ok(panel.includes("'s base persona. After saving, all"));
  assert.ok(panel.includes('基础人设由该个体的所有已绑定对话共享'));
  assert.ok(panel.includes('对话专属表达'));
  assert.ok(panel.includes('conversation-specific expression'));
  assert.ok(panel.includes('当前操作入口'));
  assert.ok(panel.includes('当前查看的总览没有绑定到这个个体'));
  assert.ok(panel.includes('conversationLabel') && panel.includes('nameConflict') && panel.includes('shortId') && panel.includes('workspaceName'));
  assert.equal(/生效范围[^`\n]{0,20}当前渠道|effective scope[^`\n]{0,20}current channel/.test(panel), false, 'base persona must not claim current-channel-only scope');
  assert.ok(panel.includes("if (code === 'history-ownership-ambiguous')"));
  assert.ok(panel.includes('当前状态和历史都保留') && panel.includes('current state and history were kept'));
});
