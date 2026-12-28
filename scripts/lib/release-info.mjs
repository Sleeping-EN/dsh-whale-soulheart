import fs from 'node:fs';
import path from 'node:path';
import { compare as compareSemver } from 'semver';

export const REPO_SLUG = 'Sleeping-EN/dsh-whale-soulheart';

/**
 * Derive every versioned document URL and installation command from package.json.
 * Keep historical versions in their original docs; only the current version uses
 * these paths. Nothing here should hardcode a particular release.
 */
export function releaseInfo(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`invalid release version: ${JSON.stringify(version)}`);
  }
  const majorMinor = version.split('.').slice(0, 2).join('.');
  const docDir = `docs/${majorMinor}`;
  return {
    version,
    majorMinor,
    releaseNotes: `${docDir}/${version}-release-notes.md`,
    releaseNotesEn: `${docDir}/${version}-release-notes.en.md`,
    userGuide: `${docDir}/${version}-user-guide.md`,
    userGuideEn: `${docDir}/${version}-user-guide.en.md`,
    releaseUrl: `https://github.com/${REPO_SLUG}/releases/tag/v${version}`,
    npmUrl: `https://www.npmjs.com/package/dsh-whale-soulheart/v/${version}`,
    sourceZipUrl: `https://github.com/${REPO_SLUG}/archive/refs/tags/v${version}.zip`,
    installCommand: `dsh plugin --profile <profile> add dsh-whale-soulheart@${version}`,
  };
}

export function releaseInfoFromRoot(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  return releaseInfo(pkg.version);
}

/**
 * Classify the Release Notes for one version using the same zh/en status rules
 * as check-release-status. Missing files or disagreeing statuses return null.
 */
export function releaseStageAtRoot({
  root,
  version,
  readFile = (file) => fs.readFileSync(file, 'utf8'),
  exists = (file) => fs.existsSync(file),
} = {}) {
  const info = releaseInfo(version);
  const zh = path.join(root, info.releaseNotes);
  const en = path.join(root, info.releaseNotesEn);
  if (!exists(zh) || !exists(en)) return { stage: null, info, missing: true };
  return { stage: classifyReleaseStage(readFile(zh), readFile(en)), info, missing: false };
}

/**
 * The public stable release is the highest version whose bilingual Release
 * Notes both say "released". This is derived from the shipped record rather
 * than stored twice in package.json. A branch may carry a higher candidate
 * package version while README continues to document this stable release.
 */
export function findPublicStableRelease({
  root,
  readFile = (file) => fs.readFileSync(file, 'utf8'),
  exists = (file) => fs.existsSync(file),
} = {}) {
  const docs = path.join(root, 'docs');
  if (!exists(docs)) return null;
  const versions = new Set();
  for (const entry of fs.readdirSync(docs, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d+\.\d+$/.test(entry.name)) continue;
    for (const file of fs.readdirSync(path.join(docs, entry.name), { withFileTypes: true })) {
      if (!file.isFile()) continue;
      const match = /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-release-notes\.md$/.exec(file.name);
      if (match) versions.add(match[1]);
    }
  }
  let best = null;
  for (const version of versions) {
    const state = releaseStageAtRoot({ root, version, readFile, exists });
    if (state.stage !== 'released') continue;
    if (!best || compareSemver(version, best) > 0) best = version;
  }
  return best ? { version: best, info: releaseInfo(best) } : null;
}

/**
 * Resolve the version that README's stable-facing links (release, npm, source
 * zip, installation command and current guide) must use.
 *
 * released package -> its own version
 * candidate package -> the derived public stable version
 * missing/disagreeing Release Notes -> fail closed; return the package version
 * only so later README diagnostics can still be reported.
 */
export function readmeEntryContext({
  root,
  packageVersion,
  readFile = (file) => fs.readFileSync(file, 'utf8'),
  exists = (file) => fs.existsSync(file),
} = {}) {
  const issues = [];
  const packageInfo = releaseInfo(packageVersion);
  const current = releaseStageAtRoot({ root, version: packageVersion, readFile, exists });
  const stable = findPublicStableRelease({ root, readFile, exists });
  const publicStableVersion = stable?.version ?? null;
  if (current.missing) {
    issues.push(`current Release Notes missing for package version ${packageVersion}`);
  } else if (!current.stage) {
    issues.push(`current Release Notes for ${packageVersion} do not have matching zh/en released or candidate status`);
  }

  if (current.stage === 'released') {
    if (!stable || stable.version !== packageVersion) {
      issues.push(`released package version ${packageVersion} is not the highest released version derived from docs (${stable?.version ?? 'none'})`);
    }
    return {
      ok: issues.length === 0,
      stage: 'released',
      entryVersion: packageVersion,
      entryInfo: packageInfo,
      packageVersion,
      packageInfo,
      publicStableVersion,
      issues,
    };
  }

  if (current.stage === 'candidate') {
    if (!stable) {
      issues.push(`candidate package version ${packageVersion} requires a released public stable Release Notes pair`);
    } else if (compareSemver(stable.version, packageVersion) >= 0) {
      issues.push(`candidate package version ${packageVersion} must be newer than public stable ${stable.version}`);
    } else {
      return {
        ok: issues.length === 0,
        stage: 'candidate',
        entryVersion: stable.version,
        entryInfo: stable.info,
        packageVersion,
        packageInfo,
        publicStableVersion,
        issues,
      };
    }
  }

  return {
    ok: false,
    stage: current.stage,
    entryVersion: packageVersion,
    entryInfo: packageInfo,
    packageVersion,
    packageInfo,
    publicStableVersion,
    issues,
  };
}

/**
 * The current release notes state is the in-tree source for release stage.
 * Return 'released', 'candidate', or null when both language copies disagree
 * or do not state a recognized status.
 */
export function classifyReleaseStage(zhText, enText) {
  const zhReleased = /状态：\s*[^。\n]*已正式发布/.test(zhText);
  const enReleased = /Status:\s*[^.\n]*\bReleased\b/i.test(enText);
  const zhCandidate = /状态：\s*[^。\n]*尚未(?:正式)?发布/.test(zhText);
  const enCandidate = /Status:\s*[^.\n]*not yet published/i.test(enText);
  if (zhReleased && enReleased && !zhCandidate && !enCandidate) return 'released';
  if (zhCandidate && enCandidate && !zhReleased && !enReleased) return 'candidate';
  return null;
}

/**
 * Candidate-only wording that would be stale after a release has shipped.
 * Keep this narrower than a bare word such as 候选 because heartbeat forecasts
 * legitimately show candidate times.
 */
export const STALE_CANDIDATE_PATTERNS = [
  /当前候选/,
  /正式候选/,
  /发布候选/,
  /候选版/,
  /尚未正式发布/,
  /尚未发布/,
  /not yet published/i,
  /not yet released/i,
  /current candidate/i,
  /release candidate/i,
];

export function staleCandidateHits(text, version = null) {
  const hits = [];
  for (const pattern of STALE_CANDIDATE_PATTERNS) {
    if (pattern.test(text)) hits.push(String(pattern));
  }
  if (version) {
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const versioned = new RegExp(`${escaped}\\s*(?:候选|候选版|candidate)`, 'i');
    if (versioned.test(text)) hits.push(`versioned candidate phrase: ${version}`);
  }
  return hits;
}

/** All version literals that appear in install commands / source-zip links. */
export function installCommandVersions(text) {
  const versions = [];
  for (const m of text.matchAll(/dsh plugin\b[^\n`]*dsh-whale-soulheart@([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)/g)) versions.push(m[1]);
  return versions;
}

export function sourceZipVersions(text) {
  const versions = [];
  for (const m of text.matchAll(/\/archive\/refs\/tags\/v([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)\.zip/g)) versions.push(m[1]);
  return versions;
}

export function userGuideLinks(text) {
  return [...text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)]
    .map((m) => m[1].replace(/^<|>$/g, '').split('#')[0].replace(/^\.\//, ''))
    .filter((target) => /^docs\/[^/]+\/[^/]+-user-guide(?:\.en)?\.md$/.test(target));
}
