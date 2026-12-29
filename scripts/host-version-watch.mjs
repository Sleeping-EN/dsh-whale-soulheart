#!/usr/bin/env node
/**
 * Soulheart 4.17 Q638 Host version watch.
 *
 * A manual or externally scheduled entry point. It only reads the official
 * npm registry for @deepseek-ai/dsh, classifies channels (a `latest` tag that
 * points at a pre-release is NOT a stable release), deduplicates by exact
 * artifact identity and emits an isolated sandbox plan for new versions.
 * It never installs a Host, never changes the matrix and never touches the
 * user's daily profile. There is no internal timer.
 *
 * Usage:
 *   node scripts/host-version-watch.mjs --out <evidence-json> [--previous <previous.json>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

export const HOST_WATCH_SCHEMA_VERSION = 1;
export const HOST_PACKAGE = '@deepseek-ai/dsh';
export const DEFAULT_REGISTRY_URL = 'https://registry.npmjs.org/@deepseek-ai%2Fdsh';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const iso = (ms) => new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();

function classify(version) {
  const parsed = typeof version === 'string' ? semver.parse(version) : null;
  if (!parsed) return { prerelease: null, invalid: true };
  return { prerelease: parsed.prerelease.length > 0, invalid: false };
}

function artifactKey(name, version, integrity) {
  return `${name}@${version}#${integrity ?? 'no-integrity'}`;
}

/**
 * Pure-ish watch step with injectable fetch and clock. Network failures return
 * status "unknown" and preserve the previous seen/verified records unchanged.
 */
export async function buildHostVersionWatch({
  fetchImpl = globalThis.fetch, now = Date.now(), registryUrl = DEFAULT_REGISTRY_URL,
  previous = null, packageName = HOST_PACKAGE, selectLimit = 12,
} = {}) {
  const previousSeen = isRecord(previous?.seen) ? previous.seen : {};
  const previousVerified = Array.isArray(previous?.previousVerified) ? previous.previousVerified : [];
  const checkedAt = iso(now);
  if (typeof fetchImpl !== 'function') {
    return {
      schemaVersion: HOST_WATCH_SCHEMA_VERSION, status: 'unknown', checkedAt,
      source: { kind: 'npm-registry', url: registryUrl, package: packageName },
      error: { code: 'fetch-unavailable', message: 'no fetch implementation' },
      channels: {}, candidates: [], sandboxPlan: [],
      seen: previousSeen, previousVerified,
      note: 'unknown is never treated as latest, stable or verified',
    };
  }
  let packument;
  try {
    const response = await fetchImpl(registryUrl, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(30000) : undefined,
    });
    if (!response || typeof response.ok !== 'boolean' || response.ok !== true) {
      throw Object.assign(new Error(`registry responded with ${response?.status ?? 'no status'}`), { code: 'registry-http-error' });
    }
    packument = await response.json();
    if (!isRecord(packument) || !isRecord(packument.versions) || !isRecord(packument['dist-tags'])) {
      throw Object.assign(new Error('registry packument has an unexpected shape'), { code: 'registry-invalid-json' });
    }
  } catch (error) {
    return {
      schemaVersion: HOST_WATCH_SCHEMA_VERSION, status: 'unknown', checkedAt,
      source: { kind: 'npm-registry', url: registryUrl, package: packageName },
      error: { code: error?.code ?? 'registry-unavailable', message: error?.message ? String(error.message) : 'registry unavailable' },
      channels: {}, candidates: [], sandboxPlan: [],
      seen: previousSeen, previousVerified,
      note: 'Network failure is unknown. The previous seen/verified records are preserved; nothing here is "latest" or "verified".',
    };
  }
  const versions = packument.versions;
  const allVersions = Object.keys(versions);
  const time = isRecord(packument.time) ? packument.time : {};
  const sorted = [...allVersions].sort((a, b) => {
    const ta = Date.parse(time[a] ?? '') || 0;
    const tb = Date.parse(time[b] ?? '') || 0;
    return tb - ta || semver.rcompare(a, b);
  });
  const channels = {};
  for (const [tag, version] of Object.entries(packument['dist-tags'])) {
    if (typeof version !== 'string') continue;
    const kind = classify(version);
    channels[tag] = {
      version, prerelease: kind.prerelease,
      classification: kind.invalid ? 'invalid' : kind.prerelease ? 'prerelease' : 'stable',
    };
  }
  const stableVersions = allVersions.filter((version) => semver.parse(version)?.prerelease?.length === 0);
  const prereleaseVersions = allVersions.filter((version) => {
    const parsed = semver.parse(version);
    return parsed && parsed.prerelease.length > 0;
  });
  const highestStable = stableVersions.length > 0
    ? stableVersions.sort((a, b) => semver.rcompare(a, b))[0] : null;
  const newestPrerelease = prereleaseVersions.length > 0
    ? prereleaseVersions.sort((a, b) => semver.rcompare(a, b))[0] : null;
  const selected = new Set();
  for (const tag of Object.keys(channels)) if (typeof channels[tag].version === 'string') selected.add(channels[tag].version);
  for (const version of sorted.slice(0, Math.max(1, selectLimit))) selected.add(version);
  const seen = { ...previousSeen };
  const candidates = [];
  const sandboxPlan = [];
  for (const version of [...selected].filter((item) => versions[item]).sort((a, b) => semver.rcompare(a, b))) {
    const manifest = versions[version];
    const dist = isRecord(manifest?.dist) ? manifest.dist : {};
    const kind = classify(version);
    const integrity = typeof dist.integrity === 'string' ? dist.integrity : null;
    const key = artifactKey(packageName, version, integrity);
    const known = isRecord(previousSeen[key]) ? previousSeen[key] : null;
    const artifactChanged = [...Object.keys(previousSeen)].some((oldKey) => oldKey.startsWith(`${packageName}@${version}#`) && oldKey !== key);
    const entry = {
      version, prerelease: kind.prerelease, invalid: kind.invalid,
      channel: kind.prerelease ? 'prerelease' : 'stable',
      publishedAt: typeof time[version] === 'string' ? time[version] : null,
      artifact: {
        tarball: typeof dist.tarball === 'string' ? dist.tarball : null,
        integrity, shasum: typeof dist.shasum === 'string' ? dist.shasum : null,
        fileCount: Number.isInteger(dist.fileCount) ? dist.fileCount : null,
        enginesNode: typeof manifest?.engines?.node === 'string' ? manifest.engines.node : null,
      },
      seenBefore: Boolean(known), artifactChanged,
    };
    candidates.push(entry);
    if (!known) {
      const nodeRange = entry.artifact.enginesNode;
      const nodeSatisfied = nodeRange ? semver.satisfies(process.versions.node, nodeRange, { includePrerelease: true }) : null;
      sandboxPlan.push({
        version, integrity, tarball: entry.artifact.tarball, prerelease: kind.prerelease,
        requiresIsolatedProfile: true,
        hostNodeEngines: nodeRange, currentNode: process.versions.node, currentNodeSatisfied: nodeSatisfied,
        steps: ['create isolated DSH_HOME/profile/port/data dir', 'run published 4.16.1 as control', 'run the 4.17.0 candidate package with the same cases', 'record load/tools/approval/heartbeat/H recall/I prompt/G pause/console/restart/rollback', 'never upgrade the daily DSH'],
      });
      seen[key] = { firstSeenAt: checkedAt, version, channel: entry.channel, integrity };
    } else if (artifactChanged) {
      entry.artifactChanged = true;
    }
  }
  const verified = [...new Set([
    ...previousVerified,
    ...Object.keys(previousSeen).filter((key) => isRecord(previousSeen[key]) && previousSeen[key].verified === true),
  ])];
  const seenKeys = Object.keys(seen);
  if (seenKeys.length > 200) {
    for (const key of seenKeys.slice(0, seenKeys.length - 200)) delete seen[key];
  }
  return {
    schemaVersion: HOST_WATCH_SCHEMA_VERSION,
    status: 'ok',
    checkedAt,
    source: { kind: 'npm-registry', url: registryUrl, package: packageName },
    channels,
    latestTagIsPrerelease: channels.latest?.prerelease === true,
    highestStableVersion: highestStable,
    newestPrereleaseVersion: newestPrerelease,
    candidates,
    sandboxPlan,
    seen,
    previousVerified: verified,
    note: 'A dist-tag named latest may point at a pre-release. Channel membership, engines acceptance and recorded verification are separate facts.',
  };
}

function parseArgs(argv) {
  const args = { out: null, previous: null };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--out') args.out = argv[index + 1] ?? null;
    else if (argv[index] === '--previous') args.previous = argv[index + 1] ?? null;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let previous = null;
  if (args.previous) {
    try { previous = JSON.parse(fs.readFileSync(path.resolve(args.previous), 'utf8')); }
    catch { previous = null; }
  }
  const output = await buildHostVersionWatch({ previous });
  const text = `${JSON.stringify(output, null, 2)}\n`;
  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(path.resolve(args.out), text, 'utf8');
  }
  process.stdout.write(text);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath.toLowerCase() === modulePath.toLowerCase()) {
  main().catch((error) => {
    process.stderr.write(`${error?.message ?? String(error)}\n`);
    process.exitCode = 1;
  });
}
