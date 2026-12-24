import fs from 'node:fs';
import path from 'node:path';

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
