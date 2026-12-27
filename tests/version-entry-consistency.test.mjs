import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { releaseInfo, classifyReleaseStage } from '../scripts/lib/release-info.mjs';
import { checkReleaseStatus } from '../scripts/check-release-status.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkReadme = (root) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-readme.mjs'), '--root', root], { encoding: 'utf8' });
const info = releaseInfo(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);

async function makeFixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-readme-fixture-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const files = [
    'package.json', 'README.md', 'README.en.md', 'CHANGELOG.md', 'docs/document-mode.md',
    info.releaseNotes, info.releaseNotesEn, info.userGuide, info.userGuideEn,
    '.github/assets/readme/soulheart-banner.png', '.github/assets/readme/soulheart-routine-preview.png', '.github/assets/readme/soulheart-mood-preview.png',
  ];
  for (const rel of files) await fsp.cp(path.join(ROOT, rel), path.join(dir, rel), { recursive: true });
  return dir;
}

test('release info derives current guide, notes, URLs and install command from package.json version', () => {
  const a = releaseInfo('4.3.1');
  assert.equal(a.userGuide, 'docs/4.3/4.3.1-user-guide.md');
  assert.equal(a.userGuideEn, 'docs/4.3/4.3.1-user-guide.en.md');
  assert.equal(a.releaseNotes, 'docs/4.3/4.3.1-release-notes.md');
  assert.equal(a.sourceZipUrl, 'https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.3.1.zip');
  assert.equal(a.installCommand, 'dsh plugin --profile <profile> add dsh-whale-soulheart@4.3.1');
  const b = releaseInfo('5.2.7-rc.1');
  assert.equal(b.userGuide, 'docs/5.2/5.2.7-rc.1-user-guide.md');
  assert.equal(b.installCommand, 'dsh plugin --profile <profile> add dsh-whale-soulheart@5.2.7-rc.1');
  assert.notEqual(a.userGuide, b.userGuide);
  assert.equal(classifyReleaseStage('**版本：1.0.0 · 状态：已正式发布。**', '**Version: 1.0.0 · Status: Released.**'), 'released');
  assert.equal(classifyReleaseStage('**状态：1.0.0 文档与版本一致性候选，尚未发布。**', '**Status: documentation candidate, not yet published.**'), 'candidate');
  assert.equal(classifyReleaseStage('状态：已正式发布。', 'Status: not yet published.'), null);
});

test('check-readme dynamically expects the guide named by package version', async (t) => {
  const dir = await makeFixture(t);
  assert.equal(checkReadme(dir).status, 0, checkReadme(dir).stderr);
  const pkgPath = path.join(dir, 'package.json');
  const pkg = JSON.parse(await fsp.readFile(pkgPath, 'utf8'));
  pkg.version = '9.9.9';
  await fsp.writeFile(pkgPath, JSON.stringify(pkg, null, 2));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /docs\/9\.9\/9\.9\.9-user-guide\.md/);
  assert.match(result.stderr, /没有使用当前版本 dsh-whale-soulheart@9\.9\.9/);
});

test('check-readme rejects an old installation command left in README', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(`dsh-whale-soulheart@${info.version}`, 'dsh-whale-soulheart@4.3.0'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /包含非当前版本的 DSH 安装命令/);
  assert.match(result.stderr, /4\.3\.0/);
});

test('check-readme rejects a wrong current-guide link in the current entry sections', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(info.userGuide, 'docs/4.2/4.2.0-user-guide.md'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /用户指南入口必须是当前版本/);
  assert.match(result.stderr, /docs\/4\.2\/4\.2\.0-user-guide\.md/);
});

test('check-readme rejects an old source-zip version in README', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(`v${info.version}.zip`, 'v4.3.0.zip'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /包含非当前版本的源码 zip 链接/);
});

test('released status rejects candidate wording left in README/user guide', () => {
  const candidateWording = new Map([
    ['README.md', '当前候选'],
    ['README.en.md', 'Current candidate'],
    [info.userGuide, '正式候选'],
    [info.userGuideEn, 'Release candidate'],
  ]);
  const releasedNotes = new Map([
    [info.releaseNotes, `# Soulheart ${info.version} Release Notes\n\n**版本：${info.version} · 状态：已正式发布。**\n`],
    [info.releaseNotesEn, `# Soulheart ${info.version} Release Notes\n\n**Version: ${info.version} · Status: Released.**\n`],
  ]);
  const readFile = (file) => {
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');
    if (releasedNotes.has(rel)) return releasedNotes.get(rel);
    const text = fs.readFileSync(file, 'utf8');
    return candidateWording.has(rel) ? `${text}\n${candidateWording.get(rel)}\n` : text;
  };
  const released = checkReleaseStatus({ readFile });
  assert.equal(released.stage, 'released');
  assert.equal(released.ok, false);
  for (const file of ['README.md', 'README.en.md', info.userGuide, info.userGuideEn]) {
    assert.ok(released.issues.some((issue) => issue.includes(file) && issue.includes('candidate wording')), `missing candidate-wording failure for ${file}: ${released.issues.join('\n')}`);
  }
});

test('Document Mode must keep a DSH prompt even when standalone file tooling works', async (t) => {
  const dir = await makeFixture(t);
  await fsp.writeFile(path.join(dir, 'docs/document-mode.md'), '# Local CLI only');
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Document Mode 需要直接交给 DSH/);
});

test('released status checks the current Wiki snapshot for stale candidate wording', () => {
  const wikiFile = 'docs/4.12/wiki-scope-and-status.md';
  const releasedNotes = new Map([
    [info.releaseNotes, `# Soulheart ${info.version} Release Notes\n\n**版本：${info.version} · 状态：已正式发布。**\n`],
    [info.releaseNotesEn, `# Soulheart ${info.version} Release Notes\n\n**Version: ${info.version} · Status: Released.**\n`],
  ]);
  const readFile = (file) => {
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');
    if (releasedNotes.has(rel)) return releasedNotes.get(rel);
    const text = fs.readFileSync(file, 'utf8');
    return rel === wikiFile ? text + '\n当前候选\n' : text;
  };
  const released = checkReleaseStatus({ readFile });
  assert.equal(released.stage, 'released');
  assert.equal(released.ok, false);
  assert.ok(released.issues.some((issue) => issue.includes(wikiFile) && issue.includes('candidate wording')));
});
