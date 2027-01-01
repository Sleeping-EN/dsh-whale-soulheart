import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  releaseInfo,
  classifyReleaseStage,
  findPublicStableRelease,
  readmeEntryContext,
} from '../scripts/lib/release-info.mjs';
import { checkReleaseStatus } from '../scripts/check-release-status.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkReadme = (root) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-readme.mjs'), '--root', root], { encoding: 'utf8' });
const packageVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const packageInfo = releaseInfo(packageVersion);
const stableRecord = findPublicStableRelease({ root: ROOT });
if (!stableRecord) throw new Error('focused tests require a released public stable Release Notes pair');
const stableInfo = stableRecord.info;
const candidatePackage = packageInfo.version !== stableInfo.version;

async function makeFixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-readme-fixture-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const files = new Set([
    'package.json', 'README.md', 'README.en.md', 'CHANGELOG.md', 'docs/document-mode.md',
    packageInfo.releaseNotes, packageInfo.releaseNotesEn, packageInfo.userGuide, packageInfo.userGuideEn,
    stableInfo.releaseNotes, stableInfo.releaseNotesEn, stableInfo.userGuide, stableInfo.userGuideEn,
    '.github/assets/readme/soulheart-banner.png', '.github/assets/readme/soulheart-routine-preview.png', '.github/assets/readme/soulheart-mood-preview.png',
  ]);
  for (const rel of files) await fsp.cp(path.join(ROOT, rel), path.join(dir, rel), { recursive: true });
  return dir;
}

async function writeReleaseDocs(dir, version, stage) {
  const majorMinor = version.split('.').slice(0, 2).join('.');
  const folder = path.join(dir, 'docs', majorMinor);
  await fsp.mkdir(folder, { recursive: true });
  const zhStatus = stage === 'candidate' ? '状态：本地候选，尚未正式发布。' : '状态：已正式发布。';
  const enStatus = stage === 'candidate' ? 'Status: local candidate, not yet published.' : 'Status: Released.';
  const zhNotes = `# Soulheart ${version} Release Notes\n\n**版本：${version} · ${zhStatus}**\n`;
  const enNotes = `# Soulheart ${version} Release Notes\n\n**Version: ${version} · ${enStatus}**\n`;
  const zhGuide = `# Soulheart ${version} 用户指南\n\n\`dsh plugin --profile <profile> add dsh-whale-soulheart@${version}\`\n`;
  const enGuide = `# Soulheart ${version} User Guide\n\n\`dsh plugin --profile <profile> add dsh-whale-soulheart@${version}\`\n`;
  await fsp.writeFile(path.join(folder, `${version}-release-notes.md`), zhNotes);
  await fsp.writeFile(path.join(folder, `${version}-release-notes.en.md`), enNotes);
  await fsp.writeFile(path.join(folder, `${version}-user-guide.md`), zhGuide);
  await fsp.writeFile(path.join(folder, `${version}-user-guide.en.md`), enGuide);
  await fsp.writeFile(path.join(folder, `${version}-verification.md`), `# Soulheart ${version} verification\n`);
  await fsp.writeFile(path.join(folder, `${version}-verification.en.md`), `# Soulheart ${version} verification\n`);
}

async function removeCandidateBlock(dir) {
  const pattern = /<!-- candidate-status:start -->[\s\S]*?<!-- candidate-status:end -->\n?/g;
  for (const file of ['README.md', 'README.en.md']) {
    const target = path.join(dir, file);
    await fsp.writeFile(target, (await fsp.readFile(target, 'utf8')).replace(pattern, ''));
  }
}

async function retargetReadmes(dir, fromInfo, toInfo) {
  for (const file of ['README.md', 'README.en.md']) {
    const target = path.join(dir, file);
    let text = await fsp.readFile(target, 'utf8');
    text = text
      .replaceAll(`docs/${fromInfo.majorMinor}/${fromInfo.version}`, `docs/${toInfo.majorMinor}/${toInfo.version}`)
      .replaceAll(fromInfo.version, toInfo.version);
    await fsp.writeFile(target, text);
  }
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

test('candidate package keeps README on the derived public stable release while candidate docs exist', { skip: !candidatePackage }, async (t) => {
  const dir = await makeFixture(t);
  assert.equal(findPublicStableRelease({ root: dir }).version, stableInfo.version);
  const context = readmeEntryContext({ root: dir, packageVersion: packageInfo.version });
  assert.equal(context.ok, true, context.issues.join('\n'));
  assert.equal(context.stage, 'candidate');
  assert.equal(context.entryVersion, stableInfo.version);
  assert.equal(context.publicStableVersion, stableInfo.version);
  const result = checkReadme(dir);
  assert.equal(result.status, 0, result.stderr);
  const status = checkReleaseStatus({ root: dir });
  assert.equal(status.stage, 'candidate');
  assert.equal(status.ok, true, status.issues.join('\n'));
});

test('candidate README must not install or link the unpublished package version as stable', { skip: !candidatePackage }, async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(`dsh-whale-soulheart@${stableInfo.version}`, `dsh-whale-soulheart@${packageInfo.version}`));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /公开稳定版/);
  assert.match(result.stderr, new RegExp(packageInfo.version.replaceAll('.', '\\.')));
  const status = checkReleaseStatus({ root: dir });
  assert.equal(status.ok, false);
  assert.ok(status.issues.some((issue) => issue.includes('README.md') && issue.includes('installation command')));
});

test('candidate README must not point its identity or quickstart guide at the candidate guide', { skip: !candidatePackage }, async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(stableInfo.userGuide, packageInfo.userGuide));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /用户指南入口必须是公开稳定版/);
  assert.match(result.stderr, new RegExp(packageInfo.userGuide.replaceAll('.', '\\.')));
});

test('released package requires README to switch from the stable entry to the package version', { skip: !candidatePackage }, async (t) => {
  const dir = await makeFixture(t);
  await writeReleaseDocs(dir, packageInfo.version, 'released');
  await removeCandidateBlock(dir);
  const staleReadme = checkReadme(dir);
  assert.notEqual(staleReadme.status, 0);
  const staleStatus = checkReleaseStatus({ root: dir });
  assert.equal(staleStatus.stage, 'released');
  assert.equal(staleStatus.ok, false);
  assert.ok(staleStatus.issues.some((issue) => issue.includes('README.md')));

  await retargetReadmes(dir, stableInfo, packageInfo);
  const result = checkReadme(dir);
  assert.equal(result.status, 0, result.stderr);
  const status = checkReleaseStatus({ root: dir });
  assert.equal(status.ok, true, status.issues.join('\n'));
  const context = readmeEntryContext({ root: dir, packageVersion: packageInfo.version });
  assert.equal(context.ok, true, context.issues.join('\n'));
  assert.equal(context.entryVersion, packageInfo.version);
  assert.equal(context.publicStableVersion, packageInfo.version);
});

test('check-readme rejects an old installation command left in README', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(`dsh-whale-soulheart@${stableInfo.version}`, 'dsh-whale-soulheart@4.3.0'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /包含非公开稳定版的 DSH 安装命令/);
  assert.match(result.stderr, /4\.3\.0/);
});

test('check-readme rejects a wrong stable-guide link in the entry sections', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(stableInfo.userGuide, 'docs/4.2/4.2.0-user-guide.md'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /用户指南入口必须是公开稳定版/);
  assert.match(result.stderr, /docs\/4\.2\/4\.2\.0-user-guide\.md/);
});

test('check-readme rejects an old source-zip version in README', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  await fsp.writeFile(readme, (await fsp.readFile(readme, 'utf8')).replaceAll(`v${stableInfo.version}.zip`, 'v4.3.0.zip'));
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /包含非公开稳定版的源码 zip 链接/);
});

test('check-readme integrates the rolling-history and overlong-paragraph guards', async (t) => {
  const dir = await makeFixture(t);
  const readme = path.join(dir, 'README.md');
  const original = await fsp.readFile(readme, 'utf8');
  await fsp.writeFile(readme, `${original}\n\n**4.12.0 正式版新增单 PA 整合**：${'历史说明'.repeat(200)}\n`);
  const result = checkReadme(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /historical version/);
  assert.match(result.stderr, /overlong-paragraph|visible characters/);
});

test('released status rejects candidate wording left in README/user guide', () => {
  const candidateWording = new Map([
    ['README.md', '当前候选'],
    ['README.en.md', 'Current candidate'],
    [packageInfo.userGuide, '正式候选'],
    [packageInfo.userGuideEn, 'Release candidate'],
  ]);
  const releasedNotes = new Map([
    [packageInfo.releaseNotes, `# Soulheart ${packageInfo.version} Release Notes\n\n**版本：${packageInfo.version} · 状态：已正式发布。**\n`],
    [packageInfo.releaseNotesEn, `# Soulheart ${packageInfo.version} Release Notes\n\n**Version: ${packageInfo.version} · Status: Released.**\n`],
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
  for (const file of ['README.md', 'README.en.md', packageInfo.userGuide, packageInfo.userGuideEn]) {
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
  const versionParts = packageInfo.version.split('.');
  const wikiPath = `docs/${versionParts.slice(0, 2).join('.')}/wiki-scope-and-status.md`;
  const releasedNotes = new Map([
    [packageInfo.releaseNotes, `# Soulheart ${packageInfo.version} Release Notes\n\n**版本：${packageInfo.version} · 状态：已正式发布。**\n`],
    [packageInfo.releaseNotesEn, `# Soulheart ${packageInfo.version} Release Notes\n\n**Version: ${packageInfo.version} · Status: Released.**\n`],
  ]);
  const readFile = (file) => {
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');
    if (releasedNotes.has(rel)) return releasedNotes.get(rel);
    const text = fs.readFileSync(file, 'utf8');
    return rel === wikiPath ? text + '\n当前候选\n' : text;
  };
  const released = checkReleaseStatus({ readFile });
  assert.equal(released.stage, 'released');
  assert.equal(released.ok, false);
  assert.ok(released.issues.some((issue) => issue.includes(wikiPath) && issue.includes('candidate wording')));
});

test('candidate README note sits outside the identity block and carries only the unpublished status', { skip: !candidatePackage }, () => {
  for (const file of ['README.md', 'README.en.md']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const block = /<!-- candidate-status:start -->([\s\S]*?)<!-- candidate-status:end -->/.exec(text);
    assert.ok(block, `${file} must keep a candidate-status block while the package version is a candidate`);
    const experience = text.indexOf('<!-- readme:section experience -->');
    assert.ok(experience > 0, `${file} must keep the experience marker`);
    assert.ok(text.indexOf('<!-- candidate-status:start -->') > experience, `${file} candidate note must sit outside the identity block`);
    assert.equal(/控制中心重构|control-centre refactor|control center refactor/i.test(block[1]), false, `${file} candidate note must not summarise candidate capabilities`);
  }
});
