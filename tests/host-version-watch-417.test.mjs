import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHostVersionWatch } from '../scripts/host-version-watch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = Date.parse('2026-12-30T04:43:06+08:00');

function packument(overrides = {}) {
  const versions = {
    '0.4.0-rc.1': {
      dist: { integrity: 'sha512-rc1', shasum: '111', tarball: 'https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.4.0-rc.1.tgz', fileCount: 947 },
      engines: { node: '^24.22.3 || >=26.13.1' },
    },
    '0.4.0-rc.2': {
      dist: { integrity: 'sha512-rc2', shasum: '222', tarball: 'https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.4.0-rc.2.tgz', fileCount: 949 },
      engines: { node: '^24.22.3 || >=26.13.1' },
    },
    '0.4.1-alpha.1': {
      dist: { integrity: 'sha512-alpha', shasum: '333', tarball: 'https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.4.1-alpha.1.tgz', fileCount: 950 },
      engines: { node: '^24.22.3 || >=26.13.1' },
    },
    ...(overrides.versions ?? {}),
  };
  return {
    name: '@deepseek-ai/dsh',
    'dist-tags': { latest: '0.4.0-rc.2', next: '0.4.0-rc.2', alpha: '0.4.1-alpha.1', ...(overrides.tags ?? {}) },
    versions,
    time: {
      '0.4.0-rc.1': '2026-12-26T16:31:22.367Z',
      '0.4.0-rc.2': '2026-12-29T11:51:58.925Z',
      '0.4.1-alpha.1': '2026-12-29T14:00:00.000Z',
      ...(overrides.time ?? {}),
    },
  };
}

function fetchReturning(body) {
  return async () => ({ ok: true, status: 200, json: async () => body });
}

test('Q638 watch: a latest tag pointing at a pre-release is not called stable, and new versions produce a sandbox plan', async () => {
  const result = await buildHostVersionWatch({ fetchImpl: fetchReturning(packument()), now: NOW });
  assert.equal(result.status, 'ok');
  assert.equal(result.channels.latest.version, '0.4.0-rc.2');
  assert.equal(result.channels.latest.classification, 'prerelease');
  assert.equal(result.latestTagIsPrerelease, true);
  assert.equal(result.highestStableVersion, null, 'no stable version exists in this fixture');
  assert.equal(result.newestPrereleaseVersion, '0.4.1-alpha.1');
  assert.equal(result.candidates.length, 3);
  assert.equal(result.sandboxPlan.length, 3);
  assert.equal(result.sandboxPlan.every((item) => item.requiresIsolatedProfile === true), true);
  assert.equal(result.sandboxPlan.every((item) => item.currentNode === process.versions.node), true);
  assert.equal(result.sandboxPlan.find((item) => item.version === '0.4.0-rc.2').integrity, 'sha512-rc2');
  assert.equal(Object.keys(result.seen).length, 3);
});

test('Q638 watch: repeated detection deduplicates by version and artifact integrity; changed integrity is visible', async () => {
  const first = await buildHostVersionWatch({ fetchImpl: fetchReturning(packument()), now: NOW });
  const second = await buildHostVersionWatch({ fetchImpl: fetchReturning(packument()), now: NOW + 60000, previous: first });
  assert.equal(second.status, 'ok');
  assert.equal(second.sandboxPlan.length, 0, 'already-seen versions do not re-enter the verification queue');
  assert.deepEqual(Object.keys(second.seen).sort(), Object.keys(first.seen).sort());
  const changed = packument();
  changed.versions['0.4.0-rc.2'].dist.integrity = 'sha512-rc2-rebuilt';
  const third = await buildHostVersionWatch({ fetchImpl: fetchReturning(changed), now: NOW + 120000, previous: first });
  const rc2 = third.candidates.find((item) => item.version === '0.4.0-rc.2');
  assert.equal(rc2.artifactChanged, true);
  assert.equal(rc2.artifact.integrity, 'sha512-rc2-rebuilt');
  assert.equal(third.sandboxPlan.some((item) => item.version === '0.4.0-rc.2' && item.integrity === 'sha512-rc2-rebuilt'), true);
});

test('Q638 watch: network or registry failure is unknown and preserves the previous seen records', async () => {
  const first = await buildHostVersionWatch({ fetchImpl: fetchReturning(packument()), now: NOW });
  const failed = await buildHostVersionWatch({
    fetchImpl: async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }); },
    now: NOW + 1000, previous: first,
  });
  assert.equal(failed.status, 'unknown');
  assert.equal(failed.error.code, 'ENOTFOUND');
  assert.deepEqual(failed.seen, first.seen);
  assert.equal(failed.candidates.length, 0);
  assert.equal('highestStableVersion' in failed, false, 'unknown must not report a latest stable version');
  assert.equal('latestTagIsPrerelease' in failed, false);
  const httpFailed = await buildHostVersionWatch({
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    now: NOW + 2000, previous: first,
  });
  assert.equal(httpFailed.status, 'unknown');
  assert.equal(httpFailed.error.code, 'registry-http-error');
  assert.deepEqual(httpFailed.seen, first.seen);
  const invalid = await buildHostVersionWatch({
    fetchImpl: fetchReturning({ unexpected: true }), now: NOW + 3000, previous: first,
  });
  assert.equal(invalid.status, 'unknown');
  assert.equal(invalid.error.code, 'registry-invalid-json');
  assert.deepEqual(invalid.seen, first.seen);
});

test('Q638 watch: the script never imports process spawning or installs a Host', () => {
  const source = fs.readFileSync(path.join(root, 'scripts', 'host-version-watch.mjs'), 'utf8');
  assert.equal(source.includes('child_process'), false);
  assert.equal(source.includes('spawn('), false);
  assert.equal(source.includes('writeFileSync(path.resolve(args.out)'), true, 'only the requested evidence file is written');
});
