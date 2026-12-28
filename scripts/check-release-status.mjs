#!/usr/bin/env node
/**
 * Version-entry consistency: current guide, release-notes and installation
 * commands must follow package.json, never a historical version. Once the
 * current release notes declare a release, current-facing pages may not keep
 * candidate wording.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare as compareSemver } from 'semver';
import {
  releaseInfoFromRoot,
  classifyReleaseStage,
  findPublicStableRelease,
  staleCandidateHits,
  installCommandVersions,
  sourceZipVersions,
  userGuideLinks,
} from './lib/release-info.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function checkReleaseStatus({ root = ROOT, readFile = (file) => fs.readFileSync(file, 'utf8'), exists = (file) => fs.existsSync(file) } = {}) {
  const issues = [];
  const info = releaseInfoFromRoot(root);
  const globalDocs = [
    'README.md', 'README.en.md', 'docs/README.md', 'docs/versioning.md', 'ROADMAP.md',
    'docs/a-h-module-status.md', `docs/${info.majorMinor}/wiki-scope-and-status.md`,
  ];
  const rel = path.join(root, info.releaseNotes);
  const relEn = path.join(root, info.releaseNotesEn);
  if (!exists(rel) || !exists(relEn)) {
    issues.push(`current Release Notes missing: ${info.releaseNotes} / ${info.releaseNotesEn}`);
    return { ok: false, issues, stage: null, info };
  }
  const notesZh = readFile(rel);
  const notesEn = readFile(relEn);
  const stage = classifyReleaseStage(notesZh, notesEn);
  if (!stage) issues.push('current Release Notes do not have matching zh/en candidate or released status');
  let readmeInfo = info;
  if (stage === 'candidate') {
    const stable = findPublicStableRelease({ root, readFile, exists });
    if (!stable) issues.push(`candidate version ${info.version} requires a released public stable Release Notes pair`);
    else if (compareSemver(stable.version, info.version) >= 0) issues.push(`candidate version ${info.version} must be newer than public stable ${stable.version}`);
    else readmeInfo = stable.info;
  }
  const currentDocs = [
    ...globalDocs,
    info.releaseNotes, info.releaseNotesEn, info.userGuide, info.userGuideEn,
  ];
  for (const file of [info.userGuide, info.userGuideEn]) {
    if (!exists(path.join(root, file))) issues.push(`current user guide missing: ${file}`);
  }
  for (const file of currentDocs) {
    if (!exists(path.join(root, file))) continue;
    const text = readFile(path.join(root, file));
    if (stage === 'released') {
      const hits = staleCandidateHits(text, info.version);
      if (hits.length > 0) issues.push(`${file}: released version still contains candidate wording (${hits.join(', ')})`);
    }
  }
  if (stage === 'candidate') {
    for (const file of ['README.md', 'README.en.md']) {
      const text = readFile(path.join(root, file));
      if (staleCandidateHits(text, info.version).length === 0) issues.push(`${file}: candidate version must say it is not yet released`);
    }
  }

  const versionedDocs = ['README.md', 'README.en.md', info.userGuide, info.userGuideEn];
  for (const file of versionedDocs) {
    const filePath = path.join(root, file);
    if (!exists(filePath)) continue;
    const text = readFile(filePath);
    // README is the current entry point and may only install the current
    // version. The user guide intentionally includes old-version rollback
    // commands, so there we require the current command without forbidding
    // those historical rollback examples.
    const isReadme = file === 'README.md' || file === 'README.en.md';
    const expected = isReadme ? readmeInfo : info;
    if (isReadme) {
      const wrongInstall = installCommandVersions(text).filter((v) => v !== expected.version);
      if (wrongInstall.length > 0) issues.push(`${file}: installation command points at non-stable-readme version(s) ${JSON.stringify([...new Set(wrongInstall)])}`);
    }
    const wrongZip = sourceZipVersions(text).filter((v) => v !== expected.version);
    if (wrongZip.length > 0) issues.push(`${file}: source zip link points at ${isReadme ? 'a non-stable-readme' : 'a non-current'} version(s) ${JSON.stringify([...new Set(wrongZip)])}`);
    const guideLinks = userGuideLinks(text);
    const wrongGuides = guideLinks.filter((link) => link !== expected.userGuide && link !== expected.userGuideEn);
    if (wrongGuides.length > 0) issues.push(`${file}: links a ${isReadme ? 'non-stable' : 'non-current'} user guide ${JSON.stringify([...new Set(wrongGuides)])}`);
    if (file === info.userGuide && !text.includes(info.installCommand)) issues.push(`${file}: missing current DSH install command`);
    if (file === info.userGuideEn && !text.includes(info.installCommand)) issues.push(`${file}: missing current DSH install command`);
  }
  return { ok: issues.length === 0, issues, stage, info };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkReleaseStatus();
  if (!result.ok) {
    console.error('release status/version-entry consistency failed：');
    for (const issue of result.issues) console.error('- ' + issue);
    process.exitCode = 1;
  } else {
    console.log(`release status/version-entry consistency: package ${result.info.version} ${result.stage}; current guide ${result.info.userGuide}; README stable entry, install commands, source zips and candidate wording are consistent.`);
  }
}
