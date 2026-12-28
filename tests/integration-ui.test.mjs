import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/client/index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function between(startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start);
  assert.ok(start > 0 && end > start, `${startToken} block not found`);
  return source.slice(start, end);
}

test('4.12 UI entry: Start CTA and permanent bilingual Guide tab', () => {
  assert.match(source, /'tab\.guide': '使用引导'/);
  assert.match(source, /'tab\.guide': 'Guide'/);
  assert.match(source, /id: 'soulheart-guide-open-from-start'/);
  assert.match(source, /const isGuide = activeTab === 'guide'/);
  assert.match(source, /id: 'soulheart-tab-button-guide'/);
  assert.match(source, /h\(GuidePanel, \{ t, lang, data, call, onGo: setTab \}\)/);
  assert.match(source, /const order = \['start', 'guide',/);
  assert.ok(bundle.includes(`const VERSION = "${version}"`), 'built client must embed the package version');
});

test('Guide exposes four sections, native controls, keyboard-safe form fields and no K module', () => {
  const panel = between('function GuidePlanBlock(', 'function Dashboard(');
  for (const id of [
    'guide-mode-normal', 'guide-mode-advanced', 'guide-plan-onboarding', 'guide-for-you', 'guide-skip', 'guide-reopen',
    'guide-wish-text', 'guide-wish-preview', 'guide-wish-form-routine', 'guide-wish-form-persona',
    'guide-wish-form-submit', 'guide-plan-confirm', 'guide-plan-cancel', 'guide-plan-revoke', 'guide-plan-undo-preview',
    'guide-feedback-locate', 'guide-feedback-act', 'guide-feedback-record', 'guide-exit-preview',
    'guide-exit-export', 'guide-exit-confirm', 'guide-exit-apply', 'guide-adoption-scan',
    'guide-adoption-add-source', 'guide-adoption-add-preference', 'guide-adoption-plan',
  ]) assert.ok(panel.includes(id), `missing native control ${id}`);
  for (const sectionId of ['first', 'protect', 'wish', 'exit']) assert.ok(panel.includes(`sectionButton('${sectionId}'`), `missing section ${sectionId}`);
  assert.match(panel, /id: `guide-preset-\$\{entry\.id\}`/);
  assert.match(panel, /id: `soulheart-tab-button-\$\{id\}`/);
  assert.equal(panel.includes("type: 'button'"), true);
  assert.equal(panel.includes('type: \'radio\''), true);
  assert.equal(panel.includes('type: \'checkbox\''), true);
  assert.equal(panel.includes('onKeyDown'), false, 'guide must rely on native keyboard behaviour, not a custom focus trap');
  assert.equal(panel.includes("'K'"), false);
  assert.equal(panel.includes('module K'), false);
  assert.equal(/fetch\(/.test(panel), false);
  assert.match(panel, /当前配置已保留，没有需要新写入的项目/);
  assert.match(panel, /Existing configuration is retained; nothing new needs to be written/);
  assert.match(panel, /这项已在当前配置中，未生成重复方案/);
  assert.match(panel, /previewToken: exitPreview\?\.previewToken/);
  assert.match(panel, /exit-preview-stale/);
});
