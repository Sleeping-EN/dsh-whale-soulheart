import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModuleStatus, extractModuleStatus } from '../scripts/check-module-status.mjs';
import { checkReleaseMetadata } from '../scripts/check-release-metadata.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_FILES = [
  'protocol/modules.json', 'README.md', 'README.en.md', 'docs/a-h-module-status.md',
  'docs/4.10/wiki-scope-and-status.md', 'src/client/index.js', 'package.json',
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

test('release metadata check passes without spawning npm pack; check pipeline permanently includes both checks', () => {
  const result = checkReleaseMetadata({ runPack: false });
  assert.equal(result.ok, true, result.issues.join('\n'));
  const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
  for (const command of ['check-module-status.mjs', 'check-release-metadata.mjs']) assert.ok(scripts.check.includes(command));
  assert.ok(scripts['module:status:check'].includes('check-module-status.mjs'));
  assert.ok(scripts['release:metadata:check'].includes('check-release-metadata.mjs'));
});
