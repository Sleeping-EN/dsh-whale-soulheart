import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8');
const built = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
function panelSource() {
  const start = source.indexOf('    function HMemory416Panel({ t, lang, call, data, onRefresh }) {');
  const end = source.indexOf('    function HMemoryPanel({ t, lang, call, data, onRefresh }) {', start);
  assert.ok(start > 0 && end > start, 'HMemory416Panel markers missing');
  return source.slice(start, end);
}
const panel = panelSource();

test('H 4.16 client panel exposes bilingual policy, recall, metadata, takeover and P000 archive surfaces', () => {
  for (const label of [
    '4.16 自主记忆策略与作用域授权', 'H 4.16 autonomy policy and scoped grants',
    '仅当前会话的独立授权', 'Independent grant for this session only',
    '自然回忆、准确查证与真实 Host 上下文', 'Natural recall, accurate lookup and real Host context',
    '4.16 原始记录、时间、权重映射与保护', 'H 4.16 raw record, times, weight mapping and protection',
    '多提供者共存与显式接管', 'Multiple providers and explicit takeover',
    'Q600 / P000 开放档案与离线重建', 'Q600 / P000 portable archive and offline rebuild',
    'H 不能观察外部旧插件是否仍在注入或运行', 'H cannot observe whether an external old plugin still injects or runs',
    '旧授权不会复活', 'old grants never become active',
    '不会自动反写', 'never written back automatically',
    '分享导出默认隐去工作区/会话', 'Share export redacts workspace/session',
  ]) assert.ok(panel.includes(label), `missing H 4.16 label: ${label}`);
  assert.ok(source.includes('h(HMemory416Panel, { t, lang, data, call, onRefresh })'));
  assert.ok(source.includes("call('h416.status'"));
});

test('H 4.16 owner writes use explicit policy/provider confirmation and all new RPC surfaces are wired', () => {
  for (const method of ['h416.policySet', 'h416.grantSession', 'h416.detail', 'h416.protectionSet', 'h416.timeSet',
    'h416.weightMappingSet', 'h416.emotionSet', 'h416.recall', 'h416.contextPreview', 'h416.understandingAdd',
    'h416.conflictAdd', 'h416.sameEventCreate', 'h416.providerObserve', 'h416.preauthorize', 'h416.takeoverPreview',
    'h416.takeoverApply', 'h416.restorePreview', 'h416.restoreApply', 'h416.portableExport', 'h416.portableVerify']) {
    assert.ok(panel.includes(`'${method}'`), `missing H 4.16 RPC flow: ${method}`);
  }
  assert.ok(panel.includes("call('h416.policySet', { ...scope, confirm: true"));
  assert.ok(panel.includes("call('h416.providerObserve', { ...scope, confirm: true"));
  assert.ok(panel.includes("call('h416.takeoverApply', { ...scope, previewId"));
  assert.ok(panel.includes("call('h416.restoreApply', { ...scope, previewId"));
  assert.ok(panel.includes('buildPolicy') === false);
  assert.equal(built.includes('h416.portableExport'), true, 'built client must contain the H 4.16 archive surface');
  assert.equal(built.includes('soulheart-h-memory-${suffix}.json'), true);
});
