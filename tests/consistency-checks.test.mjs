import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModuleStatus, checkModuleStatusDocument, extractModuleStatus } from '../scripts/check-module-status.mjs';
import { checkReleaseMetadata } from '../scripts/check-release-metadata.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const CURRENT_WIKI_SNAPSHOT = `docs/${PACKAGE_VERSION.split('.').slice(0, 2).join('.')}/wiki-scope-and-status.md`;
const SOURCE_FILES = [
  'protocol/modules.json', 'README.md', 'README.en.md', 'docs/a-h-module-status.md',
  CURRENT_WIKI_SNAPSHOT, 'src/client/index.js', 'package.json',
  'locale/en.json', 'locale/zh.json', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/DETAIL.png', 'icon.png',
  'src/client/index.js', 'scripts/document-mode-mood-ui.mjs',
];

test('today\'s module status is consistent across Dashboard manifest, README (zh/en), module doc and Wiki snapshot', () => {
  const result = checkModuleStatus();
  assert.equal(result.ok, true, result.issues.join('\n'));
  assert.equal(Object.keys(result.expected).length, 10);
  assert.equal(result.expected.C, 'implemented');
  assert.equal(result.expected.H, 'partial');
  assert.equal(result.expected.I, 'implemented');
  assert.equal(result.expected.J, 'partial');
});

test('changing one status source without the manifest is caught as a consistency failure', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-module-status-check-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  for (const rel of SOURCE_FILES) await fsp.cp(path.join(ROOT, rel), path.join(dir, rel), { recursive: true });
  let result = checkModuleStatus({ root: dir });
  assert.equal(result.ok, true, result.issues.join('\n'));
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replace('C=implemented', 'C=partial'));
  result = checkModuleStatus({ root: dir });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.includes('README.md: C=partial')));
});

test('module status marker rejects a missing or duplicated block', () => {
  assert.equal(extractModuleStatus('no block').ok, false);
  assert.equal(extractModuleStatus('<!-- soulheart:module-status:v1\nA=implemented\n-->').ok, true);
  assert.equal(extractModuleStatus('<!-- soulheart:module-status:v1\nA=implemented\n-->\n<!-- soulheart:module-status:v1\nB=partial\n-->').ok, false);
});

test('module status document requires one continuous A–J table with three columns and manifest stages', () => {
  const expected = checkModuleStatus().expected;
  const original = fs.readFileSync(path.join(ROOT, 'docs/a-h-module-status.md'), 'utf8');
  assert.equal(checkModuleStatusDocument(original, expected).ok, true, checkModuleStatusDocument(original, expected).issues.join('\n'));

  const lines = original.split('\n');
  const moduleRow = (id) => lines.findIndex((line) => line.startsWith(`| **${id}.`));
  const jRow = lines[moduleRow('J')];
  const detached = `${lines.slice(0, moduleRow('J')).join('\n')}\n\n${lines.slice(moduleRow('J')).join('\n')}`;
  const detachedResult = checkModuleStatusDocument(detached, expected);
  assert.equal(detachedResult.ok, false);
  assert.ok(detachedResult.issues.some((issue) => issue.includes('表格连续')), detachedResult.issues.join('\n'));

  const duplicate = [
    ...lines.slice(0, moduleRow('J') + 1),
    jRow,
    ...lines.slice(moduleRow('J') + 1),
  ].join('\n');
  assert.equal(checkModuleStatusDocument(duplicate, expected).ok, false);

  const swapped = [...lines];
  const first = moduleRow('A');
  const second = moduleRow('B');
  [swapped[first], swapped[second]] = [swapped[second], swapped[first]];
  const swappedResult = checkModuleStatusDocument(swapped.join('\n'), expected);
  assert.equal(swappedResult.ok, false);
  assert.ok(swappedResult.issues.some((issue) => issue.includes('顺序')), swappedResult.issues.join('\n'));

  const wrongColumns = original.replace(/^(\| \*\*A\..*\|)$/m, '$1 extra |');
  const columnResult = checkModuleStatusDocument(wrongColumns, expected);
  assert.equal(columnResult.ok, false);
  assert.ok(columnResult.issues.some((issue) => issue.includes('3 列')), columnResult.issues.join('\n'));

  const wrongStage = original.replace(
    '| **J. 知识、按需核实与自主学习** | **部分实现** |',
    '| **J. 知识、按需核实与自主学习** | **已实现** |',
  );
  const stageResult = checkModuleStatusDocument(wrongStage, expected);
  assert.equal(stageResult.ok, false);
  assert.ok(stageResult.issues.some((issue) => issue.includes('J 阶段')), stageResult.issues.join('\n'));

  const fencedExample = [
    '```markdown',
    '| 模块 | 实现阶段 | 简短能力 |',
    '| --- | --- | --- |',
    '| **A. 示例** | **已实现** | 示例 |',
    '| **A. 重复** | **已实现** | 示例 |',
    '```',
    '',
    original,
  ].join('\n');
  assert.equal(checkModuleStatusDocument(fencedExample, expected).ok, true);

  const missingLabel = original.replace(/^- \*\*授权\*\*：.*\n/m, '');
  const labelResult = checkModuleStatusDocument(missingLabel, expected);
  assert.equal(labelResult.ok, false);
  assert.ok(labelResult.issues.some((issue) => issue.includes('缺少非空的「授权」标签')), labelResult.issues.join('\n'));
});

test('module status template follows the same continuous table, stages and detail labels', () => {
  const expected = checkModuleStatus().expected;
  const template = fs.readFileSync(path.join(ROOT, 'docs/maintenance/module-status-template.md'), 'utf8');
  const result = checkModuleStatusDocument(template, expected);
  assert.equal(result.ok, true, result.issues.join('\n'));
});

test('release metadata check passes without spawning npm pack; check pipeline permanently includes both checks', () => {
  const result = checkReleaseMetadata({ runPack: false });
  assert.equal(result.ok, true, result.issues.join('\n'));
  const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
  for (const command of ['check-module-status.mjs', 'check-release-metadata.mjs']) assert.ok(scripts.check.includes(command));
  assert.ok(scripts['module:status:check'].includes('check-module-status.mjs'));
  assert.ok(scripts['release:metadata:check'].includes('check-release-metadata.mjs'));
});

test('4.14 contact metadata is honest about the native notice, default-off grants and unverified model limits', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale/zh.json'), 'utf8')).meta;
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale/en.json'), 'utf8')).meta;
  assert.equal(pkg.description, zh.description);
  for (const phrase of ['主动联系默认关闭', '原生会话通知', '无已读回执', '视角', '尚未验证']) {
    assert.ok(zh.description.includes(phrase), `zh description lacks ${phrase}`);
  }
  for (const phrase of ['proactive contact is off by default', 'native session notice', 'no read receipt', 'perspective', 'unverified']) {
    assert.ok(en.description.includes(phrase), `en description lacks ${phrase}`);
  }
  assert.equal(zh.description.includes('不发送主动消息'), false);
  assert.equal(en.description.includes('sends no external proactive messages'), false);
});

test('5.1.0 candidate metadata is synchronized across package and both locales without claiming a release', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale/zh.json'), 'utf8')).meta.description;
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale/en.json'), 'utf8')).meta.description;
  assert.equal(pkg.description, zh, 'package.json description must equal locale/zh.json meta.description');
  assert.ok(zh.includes('5.1.0 为本地候选，尚未正式发布'), 'zh description should state the 5.1.0 local candidate status');
  assert.ok(en.includes('Soulheart 5.1.0 is a local candidate (not yet published'), 'en description should state the 5.1.0 local candidate status');
  assert.ok(zh.includes('5.0.1 为当前公开稳定版'), 'zh description should name 5.0.1 as the current public stable release');
  assert.ok(en.includes('Soulheart 5.0.1 is the current public stable release'), 'en description should name 5.0.1 as the current public stable release');
  assert.equal(zh.includes('5.1 项另列，不提前实施'), false, 'old 5.1 deferral wording must be removed from the zh description');
  assert.equal(en.includes('5.1 items are listed separately and not started early'), false, 'old 5.1 deferral wording must be removed from the en description');
});
