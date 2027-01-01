import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OFFICIAL_MANAGEMENT_ENTRY,
  SOULHEART_PACKAGE_NAME,
  createUpdateService,
  pickLatestStable,
} from '../src/host/update-service.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = SOULHEART_PACKAGE_NAME;
const NOW = new Date('2026-12-30T01:02:03.000Z');

function version(overrides = {}) {
  return {
    version: '4.16.2',
    publishedAt: '2026-12-29T00:00:00.000Z',
    tags: ['latest'],
    prerelease: false,
    bundle: true,
    ...overrides,
  };
}

function listed(installed = '4.16.0', versions = [version()]) {
  return {
    status: 'listed',
    installed,
    registry: 'https://registry.npmjs.org',
    attempts: [{ registry: 'https://registry.npmjs.org' }],
    versions,
    omitted: 0,
  };
}

function makeHost(options = {}) {
  const calls = [];
  const state = { installed: options.installed ?? '4.16.0' };
  const manager = {
    async listBundles(payload) {
      calls.push({ method: 'listBundles', payload });
      if (options.listBundles) return await options.listBundles(payload, state);
      return [{
        name: NAME,
        official: false,
        availability: 'profile',
        version: state.installed,
        enabled: true,
        installed: true,
        update: 'registry',
        removable: true,
        rows: [],
        overrides: [],
      }];
    },
    async listVersions(name, payload, signal) {
      calls.push({ method: 'listVersions', name, payload, signal: Boolean(signal) });
      if (options.listVersions) return await options.listVersions(name, payload, signal, state);
      return listed(state.installed, [version()]);
    },
    async readBundleDetail(name, language) {
      calls.push({ method: 'readBundleDetail', name, language });
      if (options.readBundleDetail) return await options.readBundleDetail(name, language, state);
      return { status: 'found', origin: 'locale', path: 'detail.md', markdown: '# Detail' };
    },
    async updateBundle(name, target, payload) {
      calls.push({ method: 'updateBundle', name, version: target, payload });
      if (options.updateBundle) return await options.updateBundle(name, target, payload, state);
      const from = state.installed;
      state.installed = target;
      return {
        from,
        to: target,
        step: 'install',
        result: {
          changed: true,
          application: options.application ?? 'applied',
          stage: 'install',
          target: name,
          version: target,
          ...(options.restartReason ? { restartReason: options.restartReason } : {}),
        },
      };
    },
  };
  for (const method of options.omit ?? []) delete manager[method];
  return { manager, calls, state };
}

function ctxWith(manager) {
  return {
    get(name) {
      return name === 'pluginManager' ? manager : undefined;
    },
  };
}

function serviceFor(host, overrides = {}) {
  return createUpdateService({
    ctx: ctxWith(host.manager),
    packageRoot: ROOT,
    now: () => NOW,
    timeoutMs: 250,
    ...overrides,
  });
}

async function withoutNetwork(run) {
  const original = globalThis.fetch;
  let called = 0;
  globalThis.fetch = async () => {
    called += 1;
    throw new Error('test network is forbidden');
  };
  try {
    return await run(() => called);
  } finally {
    globalThis.fetch = original;
  }
}

test('Q611 pickLatestStable: only stable, prefers the latest tag, never prerelease', () => {
  const pick = pickLatestStable([
    version({ version: '4.17.0-rc.1', prerelease: true, tags: ['next'] }),
    version({ version: '4.16.3', tags: [] }),
    version({ version: '4.16.2', tags: ['latest'] }),
  ]);
  assert.equal(pick.version, '4.16.2');
  assert.equal(pick.selectedBy, 'tag:latest');
  assert.equal(pick.prerelease, false);
  const fallback = pickLatestStable([
    version({ version: '4.16.2', tags: [] }),
    version({ version: '4.16.3', tags: [] }),
  ]);
  assert.equal(fallback.version, '4.16.3');
  assert.equal(fallback.selectedBy, 'highest-stable');
  assert.equal(pickLatestStable([version({ version: '4.17.0-rc.1', prerelease: true })]), null);
});

test('Q611 absent or broken pluginManager never throws and exposes the official entry', async () => {
  for (const ctx of [
    {},
    { get() { throw new Error('context disposed'); } },
    { get() { return {}; } },
  ]) {
    const service = createUpdateService({ ctx, packageRoot: ROOT, now: () => NOW });
    const check = await service.check();
    assert.equal(check.ok, false);
    assert.equal(check.status, 'unsupported');
    assert.equal(check.latestStable, null);
    assert.equal(check.upToDate, null);
    assert.equal(check.updateAvailable, null);
    assert.equal(check.updatable, null);
    assert.deepEqual(check.officialEntry, OFFICIAL_MANAGEMENT_ENTRY);
    const preview = await service.previewUpdate('4.16.2');
    assert.equal(preview.ok, false);
    assert.equal(preview.status, 'unsupported');
    assert.ok(preview.officialEntry);
    const update = await service.update('4.16.2');
    assert.equal(update.ok, false);
    assert.equal(update.status, 'unsupported');
    assert.ok(update.officialEntry);
    const readback = await service.readback({ expectedVersion: '4.16.2' });
    assert.equal(readback.ok, false);
    assert.equal(readback.status, 'unsupported');
    assert.ok(readback.officialEntry);
  }
});

test('Q611 check reports installed, latest stable, compatibility, updatability and timestamps', async () => {
  const host = makeHost({
    listVersions: async () => listed('4.16.0', [
      version({ version: '4.17.0-rc.1', prerelease: true, tags: ['next'] }),
      version({ version: '4.16.3', tags: [] }),
      version({ version: '4.16.2', tags: ['latest'] }),
      version({ version: '4.16.1', tags: [] }),
    ]),
  });
  const service = serviceFor(host);
  const result = await withoutNetwork(async (networkCalls) => {
    const value = await service.check({ language: 'zh-CN' });
    assert.equal(networkCalls(), 0, 'the check must not call global fetch');
    return value;
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'listed');
  assert.equal(result.installedVersion, '4.16.0');
  assert.equal(result.installed.source, 'pluginManager.listVersions');
  assert.equal(result.installed.bundle.version, '4.16.0');
  assert.equal(result.latestStable.version, '4.16.2');
  assert.equal(result.latestStable.selectedBy, 'tag:latest');
  assert.equal(result.latestStable.prerelease, false);
  assert.equal(result.versions.some((entry) => entry.version === '4.17.0-rc.1' && entry.prerelease), true);
  assert.equal(result.prereleaseAvailable, true);
  assert.equal(result.compatibility.status, 'compatible');
  assert.equal(result.compatibility.compatible, true);
  assert.equal(result.updateAvailable, true);
  assert.equal(result.updatable, true);
  assert.equal(result.upToDate, false);
  assert.equal(result.blockedReason, null);
  assert.equal(result.requiresSpec, false);
  assert.equal(result.registry, 'https://registry.npmjs.org');
  assert.equal(result.omitted, 0);
  assert.equal(result.checkedAt, NOW.toISOString());
  assert.equal(result.releaseNotes.current.source, 'local-docs');
  assert.equal(result.releaseNotes.current.available, true);
  assert.equal(result.releaseNotes.target.version, '4.16.2');
  assert.equal(result.releaseNotes.target.available, false);
  assert.equal(result.releaseNotes.target.markdown, null);
  assert.equal(result.releaseNotes.target.url, null);
  assert.equal(result.releaseNotes.target.reason, 'host-does-not-provide-target-version-release-notes');
  assert.equal(result.bundleDetail.status, 'found');
  assert.deepEqual(host.calls.map((entry) => entry.method), ['listBundles', 'listVersions', 'readBundleDetail']);
  assert.equal(host.calls[1].name, NAME);
  assert.equal(host.calls[1].signal, true);
  assert.equal(host.calls[2].language, 'zh-CN');
  assert.equal(host.calls.some((entry) => entry.method === 'updateBundle'), false);
});

test('Q611 check: network/unknown/offline/timeout refusals never become latest or up to date', async () => {
  const cases = [
    [{
      listVersions: async () => ({
        status: 'refused', problem: 'network', reason: 'registry unreachable',
        attempts: [{ registry: 'https://registry.npmjs.org', problem: 'network' }],
      }),
    }, 'network'],
    [{
      listVersions: async () => ({
        status: 'refused', problem: 'not-updatable', reason: 'official bundle',
        attempts: [],
      }),
    }, 'not-updatable'],
    [{
      listVersions: async () => ({
        status: 'refused', problem: 'unknown', reason: 'registry replied oddly', attempts: [],
      }),
    }, 'unknown'],
    [{ listVersions: async () => { const error = new Error('offline'); error.code = 'ENOTFOUND'; throw error; } }, 'offline'],
    [{ listVersions: async () => { throw new Error('registry client failed'); } }, 'unknown'],
    [{ listVersions: () => new Promise(() => {}) }, 'timeout'],
  ];
  for (const [options, expected] of cases) {
    const host = makeHost(options);
    const service = serviceFor(host, { timeoutMs: expected === 'timeout' ? 20 : 250 });
    const result = await service.check();
    assert.equal(result.ok, false, expected);
    assert.equal(result.status, expected, expected);
    assert.equal(result.latestStable, null, expected);
    assert.equal(result.updateAvailable, null, expected);
    assert.equal(result.updatable, null, expected);
    assert.equal(result.upToDate, null, expected);
    assert.equal(result.latestStable === null && result.upToDate === null, true, expected);
    if (expected === 'not-updatable') assert.ok(result.officialEntry, 'manual official entry for a not-updatable bundle');
  }
});

test('Q611 check reports incompatible, prerelease-only and diagnostic states without inventing latest', async () => {
  const incompatible = makeHost({
    listVersions: async () => listed('4.16.0', [
      version({
        version: '4.16.2',
        incompatible: {
          name: NAME, version: '4.16.2', runtimeVersion: '0.4.0-rc.1', requirements: { dsh: '^9.0.0' },
        },
      }),
    ]),
  });
  const incompatibleResult = await serviceFor(incompatible).check();
  assert.equal(incompatibleResult.ok, true);
  assert.equal(incompatibleResult.compatibility.status, 'incompatible');
  assert.equal(incompatibleResult.compatibility.compatible, false);
  assert.equal(incompatibleResult.updateAvailable, true);
  assert.equal(incompatibleResult.updatable, false);
  assert.equal(incompatibleResult.blockedReason, 'incompatible');
  assert.equal(incompatibleResult.latestStable.version, '4.16.2');

  const prereleaseOnly = makeHost({
    listVersions: async () => listed('4.16.0', [
      version({ version: '4.17.0-rc.1', prerelease: true, tags: ['next'] }),
    ]),
  });
  const prereleaseResult = await serviceFor(prereleaseOnly).check();
  assert.equal(prereleaseResult.ok, true);
  assert.equal(prereleaseResult.latestStable, null);
  assert.equal(prereleaseResult.prereleaseAvailable, true);
  assert.equal(prereleaseResult.updateAvailable, false);
  assert.equal(prereleaseResult.updatable, false);
  assert.equal(prereleaseResult.blockedReason, 'no-newer-stable');
  assert.equal(prereleaseResult.upToDate, true, 'stable install has no newer stable version');

  const prereleaseInstalled = makeHost({
    installed: '4.16.2-rc.1',
    listVersions: async () => listed('4.16.2-rc.1', [
      version({ version: '4.16.3-rc.1', prerelease: true, tags: ['next'] }),
    ]),
  });
  const prereleaseInstalledResult = await serviceFor(prereleaseInstalled).check();
  assert.equal(prereleaseInstalledResult.latestStable, null);
  assert.equal(prereleaseInstalledResult.upToDate, null, 'prerelease install is never declared stable-latest');
});

test('Q611 check tolerates bundle/detail failures and still reports the Host version list', async () => {
  const detailFailed = makeHost({
    readBundleDetail: async () => { throw new Error('detail unavailable'); },
  });
  const detailResult = await serviceFor(detailFailed).check();
  assert.equal(detailResult.ok, true);
  assert.equal(detailResult.status, 'listed');
  assert.equal(detailResult.latestStable.version, '4.16.2');
  assert.equal(detailResult.bundleDetail.status, 'unavailable');
  assert.ok(detailResult.warnings.includes('bundle-detail:unavailable'));

  const bundleFailed = makeHost({
    listBundles: async () => { throw new Error('profile unreadable'); },
    listVersions: async () => listed('4.16.0', [version()]),
  });
  const bundleResult = await serviceFor(bundleFailed).check();
  assert.equal(bundleResult.ok, true);
  assert.equal(bundleResult.status, 'listed');
  assert.equal(bundleResult.installedVersion, '4.16.0');
  assert.equal(bundleResult.installed.source, 'pluginManager.listVersions');
  assert.equal(bundleResult.installed.bundle, null);
  assert.equal(bundleResult.latestStable.version, '4.16.2');
  assert.equal(bundleResult.updatable, null);
  assert.equal(bundleResult.blockedReason, 'bundle-info-unavailable');
  assert.ok(bundleResult.warnings.some((warning) => warning.startsWith('bundle-lookup:')));

  const noUpdateMethod = makeHost({ omit: ['updateBundle'] });
  const noUpdateResult = await serviceFor(noUpdateMethod).check();
  assert.equal(noUpdateResult.ok, true);
  assert.equal(noUpdateResult.updatable, false);
  assert.equal(noUpdateResult.blockedReason, 'update-unavailable');
  assert.ok(noUpdateResult.officialEntry);
});

test('Q611 preview requires an exact version, stays read-only, and follows Host list results', async () => {
  const preflightCalls = [];
  const host = makeHost();
  const service = serviceFor(host, {
    preflight: async (input) => { preflightCalls.push(input); return { ok: true }; },
  });
  const invalid = [
    ['', 'version-required'],
    ['latest', 'exact-version-required'],
    ['^4.16.2', 'exact-version-required'],
    ['v4.16.2', 'exact-version-required'],
    ['4.16', 'exact-version-required'],
  ];
  for (const [bad, code] of invalid) {
    const result = await service.previewUpdate(bad);
    assert.equal(result.ok, false, bad);
    assert.equal(result.status, 'invalid', bad);
    assert.equal(result.code, code, bad);
  }
  assert.equal(host.calls.length, 0, 'invalid versions do not call Host');
  const preview = await service.previewUpdate('4.16.2');
  assert.equal(preview.ok, true);
  assert.equal(preview.status, 'preview');
  assert.equal(preview.from, '4.16.0');
  assert.equal(preview.to, '4.16.2');
  assert.equal(preview.updateMode, 'registry');
  assert.equal(preview.requiresSpec, false);
  assert.equal(preview.bundle.name, NAME);
  assert.equal(preview.targetVersion.version, '4.16.2');
  assert.equal(preview.targetVersion.bundle, true);
  assert.equal(preview.compatibility.status, 'compatible');
  assert.equal(preview.backup.required, true);
  assert.equal(preview.backup.preflightConfigured, true);
  assert.equal(preview.releaseNotes.target.version, '4.16.2');
  assert.equal(preview.releaseNotes.target.available, false);
  assert.equal(preview.releaseNotes.target.markdown, null);
  assert.equal(preflightCalls.length, 0, 'preview must not run the backup callback');
  assert.equal(host.calls.some((entry) => entry.method === 'updateBundle'), false, 'preview never updates');
  assert.deepEqual(host.calls.map((entry) => entry.method), ['listBundles', 'listVersions']);

  const notListed = makeHost({
    listVersions: async () => listed('4.16.0', [version({ version: '4.16.3' })]),
  });
  const missing = await serviceFor(notListed).previewUpdate('4.16.2');
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'version-not-listed');
  assert.equal(notListed.calls.some((entry) => entry.method === 'updateBundle'), false);
});

test('Q611 preview blocks incompatible/prerelease targets unless explicitly allowed and propagates network refusal', async () => {
  const incompatible = makeHost({
    listVersions: async () => listed('4.16.0', [version({
      incompatible: { name: NAME, version: '4.16.2', runtimeVersion: '0.4.0-rc.1', requirements: { dsh: '^9.0.0' } },
    })]),
  });
  const blocked = await serviceFor(incompatible).previewUpdate('4.16.2');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'incompatible');
  assert.equal(blocked.compatibility.compatible, false);

  const prerelease = makeHost({
    listVersions: async () => listed('4.16.0', [
      version({ version: '4.17.0-rc.1', prerelease: true, tags: ['next'] }),
    ]),
  });
  const prereleaseService = serviceFor(prerelease);
  const noOptIn = await prereleaseService.previewUpdate('4.17.0-rc.1');
  assert.equal(noOptIn.ok, false);
  assert.equal(noOptIn.code, 'prerelease-requires-opt-in');
  const optedIn = await prereleaseService.previewUpdate('4.17.0-rc.1', { allowPrerelease: true });
  assert.equal(optedIn.ok, true);
  assert.equal(optedIn.targetVersion.prerelease, true);

  const offline = makeHost({
    listVersions: async () => {
      const error = new Error('network unreachable');
      error.code = 'ENETUNREACH';
      throw error;
    },
  });
  const preview = await serviceFor(offline).previewUpdate('4.16.2');
  assert.equal(preview.ok, false);
  assert.equal(preview.status, 'offline');
  assert.ok(preview.code.startsWith('version-list-offline'));
  assert.equal(offline.calls.some((entry) => entry.method === 'updateBundle'), false);
});

test('Q611 update: successful backup → Host updateBundle → Host readback; no fetch/exec', async () => {
  const preflightCalls = [];
  const host = makeHost();
  const service = serviceFor(host, {
    preflight: async (input) => {
      preflightCalls.push(input);
      return { ok: true, backupId: 'backup-1', verified: true };
    },
  });
  const result = await withoutNetwork(async (networkCalls) => {
    const value = await service.update('4.16.2', { registry: 'https://registry.npmjs.org' });
    assert.equal(networkCalls(), 0, 'update must not call global fetch');
    return value;
  });
  assert.equal(preflightCalls.length, 1);
  assert.equal(preflightCalls[0].name, NAME);
  assert.equal(preflightCalls[0].from, '4.16.0');
  assert.equal(preflightCalls[0].to, '4.16.2');
  assert.equal(preflightCalls[0].updateMode, 'registry');
  assert.equal(result.ok, true);
  assert.equal(result.status, 'applied');
  assert.equal(result.code, 'updated');
  assert.equal(result.from, '4.16.0');
  assert.equal(result.to, '4.16.2');
  assert.equal(result.changed, true);
  assert.equal(result.application, 'applied');
  assert.equal(result.restartRequired, false);
  assert.equal(result.verified, true);
  assert.equal(result.backup.status, 'ok');
  assert.equal(result.backup.ok, true);
  assert.equal(result.backup.result.backupId, 'backup-1');
  assert.equal(result.readback.status, 'matched');
  assert.equal(result.readback.installedVersion, '4.16.2');
  assert.equal(result.readback.reconciled, true);
  assert.equal(result.readback.pendingReadback, null);
  assert.deepEqual(host.calls.map((entry) => entry.method), [
    'listBundles', 'listVersions', 'updateBundle', 'listBundles',
  ]);
  assert.deepEqual(host.calls[2].payload, { registry: 'https://registry.npmjs.org' });
  assert.equal(host.calls.filter((entry) => entry.method === 'updateBundle').length, 1);
  const status = service.getStatus();
  assert.equal(status.lastUpdate.ok, true);
  assert.equal(status.lastUpdate.verified, true);
  assert.equal(status.pendingReadback, null);
  assert.equal(status.lastUpdate.backup.status, 'ok');
});

test('Q611 update: restart-required is kept pending and readback reconciles the exact version', async () => {
  const host = makeHost({ application: 'restart-required', restartReason: 'no-hmr' });
  const service = serviceFor(host, { preflight: async () => ({ ok: true }) });
  const result = await service.update('4.16.2');
  assert.equal(result.ok, true);
  assert.equal(result.status, 'restart-required');
  assert.equal(result.restartRequired, true);
  assert.equal(result.restartReason, 'no-hmr');
  assert.equal(result.verified, false);
  assert.equal(result.readback.status, 'pending-restart');
  assert.equal(result.readback.expectedVersion, '4.16.2');
  assert.equal(host.calls.filter((entry) => entry.method === 'listBundles').length, 1, 'no pre-restart readback');
  const pending = service.getStatus().pendingReadback;
  assert.equal(pending.expectedVersion, '4.16.2');
  assert.equal(pending.reason, 'restart-required');
  const readback = await service.readback();
  assert.equal(readback.ok, true);
  assert.equal(readback.status, 'matched');
  assert.equal(readback.expectedVersion, '4.16.2');
  assert.equal(readback.installedVersion, '4.16.2');
  assert.equal(readback.matched, true);
  assert.equal(readback.reconciled, true);
  assert.equal(readback.pendingReadback, null);
  assert.equal(service.getStatus().pendingReadback, null);
});

test('Q611 update: failed/missing preflight blocks updateBundle and never claims backup success', async () => {
  const failureHost = makeHost();
  const failed = await serviceFor(failureHost, {
    preflight: async () => ({ ok: false, code: 'disk-full' }),
  }).update('4.16.2');
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 'preflight-failed');
  assert.equal(failed.code, 'backup-preflight-failed');
  assert.equal(failed.backup.status, 'failed');
  assert.equal(failed.backup.ok, false);
  assert.equal(failureHost.calls.some((entry) => entry.method === 'updateBundle'), false);

  const thrownHost = makeHost();
  const thrown = await serviceFor(thrownHost, {
    preflight: async () => { throw new Error('backup writer failed'); },
  }).update('4.16.2');
  assert.equal(thrown.ok, false);
  assert.equal(thrown.status, 'preflight-failed');
  assert.equal(thrown.backup.status, 'failed');
  assert.equal(thrownHost.calls.some((entry) => entry.method === 'updateBundle'), false);

  const unverifiedHost = makeHost();
  const unverified = await serviceFor(unverifiedHost, {
    preflight: async () => ({ ok: true, verified: false }),
  }).update('4.16.2');
  assert.equal(unverified.ok, false);
  assert.equal(unverified.code, 'backup-preflight-failed');
  assert.equal(unverifiedHost.calls.some((entry) => entry.method === 'updateBundle'), false);

  const missingHost = makeHost();
  const missing = await serviceFor(missingHost).update('4.16.2');
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'backup-preflight-unavailable');
  assert.equal(missing.backup.status, 'unavailable');
  assert.equal(missingHost.calls.some((entry) => entry.method === 'updateBundle'), false);

  const optOutHost = makeHost();
  const optOut = await serviceFor(optOutHost, { requireBackup: false }).update('4.16.2');
  assert.equal(optOut.ok, true);
  assert.equal(optOut.backup.status, 'skipped');
  assert.equal(optOut.backup.ok, null);
  assert.equal(optOutHost.calls.filter((entry) => entry.method === 'updateBundle').length, 1);
});

test('Q611 update: Host failures/cancellations/unknown outcomes never report verified success', async () => {
  const preflight = async () => ({ ok: true });
  const failedHost = makeHost({
    updateBundle: async () => ({
      from: '4.16.0',
      to: '4.16.2',
      step: 'install',
      result: {
        changed: false,
        application: 'failed',
        stage: 'install',
        target: NAME,
        error: { code: 'incompatible-version', diagnostic: 'Host rejected the target' },
      },
      restore: { changed: false, application: 'failed', stage: 'install', target: NAME },
    }),
  });
  const failed = await serviceFor(failedHost, { preflight }).update('4.16.2');
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.code, 'update-failed');
  assert.equal(failed.application, 'failed');
  assert.equal(failed.error.code, 'incompatible-version');
  assert.equal(failed.restore.stage, 'install');
  assert.equal(failed.verified, false);
  assert.equal(failed.readback.status, 'not-verified');
  assert.equal(failedHost.calls.filter((entry) => entry.method === 'updateBundle').length, 1);

  const cancelledHost = makeHost({
    updateBundle: async () => ({
      from: '4.16.0', to: '4.16.2', step: 'remove',
      result: { changed: false, application: 'cancelled', stage: 'remove', target: NAME },
    }),
  });
  const cancelled = await serviceFor(cancelledHost, { preflight }).update('4.16.2');
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.verified, false);

  const thrownHost = makeHost({
    updateBundle: async () => {
      const error = new Error('connection reset');
      error.code = 'ECONNRESET';
      throw error;
    },
  });
  const thrownService = serviceFor(thrownHost, { preflight });
  const thrown = await thrownService.update('4.16.2');
  assert.equal(thrown.ok, false);
  assert.equal(thrown.status, 'unknown');
  assert.equal(thrown.code, 'update-result-unknown');
  assert.equal(thrown.failureKind, 'network');
  assert.equal(thrown.verified, false);
  assert.equal(thrown.readback.status, 'not-verified');
  assert.equal(thrownService.getStatus().pendingReadback.reason, 'result-unknown');
  assert.equal(thrownService.getStatus().pendingReadback.expectedVersion, '4.16.2');
  const status = thrownHost.calls.filter((entry) => entry.method === 'updateBundle').length;
  assert.equal(status, 1);

  const invalidHost = makeHost({ updateBundle: async () => ({ from: '4.16.0', to: '4.16.2' }) });
  const invalidService = serviceFor(invalidHost, { preflight });
  const invalid = await invalidService.update('4.16.2');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.status, 'unknown');
  assert.equal(invalid.code, 'update-result-invalid');
  assert.equal(invalid.verified, false);
  assert.equal(invalidService.getStatus().pendingReadback.expectedVersion, '4.16.2');
  assert.equal(invalidService.getStatus().pendingReadback.reason, 'result-unknown');
});

test('Q611 update stops at Host network refusal before preflight and updateBundle', async () => {
  const preflightCalls = [];
  const host = makeHost({
    listVersions: async () => {
      const error = new Error('socket closed');
      error.code = 'ECONNREFUSED';
      throw error;
    },
  });
  const result = await serviceFor(host, {
    preflight: async () => { preflightCalls.push(1); return { ok: true }; },
  }).update('4.16.2');
  assert.equal(result.ok, false);
  assert.equal(result.status, 'network');
  assert.equal(result.backup.status, 'not-run');
  assert.equal(preflightCalls.length, 0);
  assert.equal(host.calls.some((entry) => entry.method === 'updateBundle'), false);
});

test('Q611 readback: unsupported service, exact match/mismatch and read-only behavior', async () => {
  const noService = await createUpdateService({ ctx: {}, now: () => NOW }).readback({ expectedVersion: '4.16.2' });
  assert.equal(noService.ok, false);
  assert.equal(noService.status, 'unsupported');
  assert.ok(noService.officialEntry);

  const host = makeHost({ installed: '4.16.2' });
  const service = serviceFor(host);
  const matched = await service.readback({ expectedVersion: '4.16.2' });
  assert.equal(matched.ok, true);
  assert.equal(matched.status, 'matched');
  assert.equal(matched.installedVersion, '4.16.2');
  assert.equal(matched.matched, true);
  const mismatch = await service.readback({ expectedVersion: '4.16.3' });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.status, 'mismatch');
  assert.equal(mismatch.installedVersion, '4.16.2');
  assert.equal(mismatch.matched, false);
  const plain = await service.readback();
  assert.equal(plain.ok, true);
  assert.equal(plain.status, 'read');
  assert.equal(plain.expectedVersion, null);
  assert.equal(plain.matched, null);
  assert.equal(plain.installedVersion, '4.16.2');
  assert.equal(host.calls.every((entry) => entry.method === 'listBundles'), true);
  assert.deepEqual(host.calls[0].payload, { names: [NAME] });
});

test('Q611 readback stays structured when Host listBundles fails', async () => {
  const host = makeHost({
    listBundles: async () => { throw new Error('profile listing failed'); },
  });
  const result = await serviceFor(host).readback({ expectedVersion: '4.16.2' });
  assert.equal(result.ok, false);
  assert.equal(result.installedVersion, null);
  assert.equal(result.matched, null);
  assert.equal(result.status, 'unknown');
});

test('Q611 source boundary: only the Host service is used; no child_process/http/fetch/write path', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'host', 'update-service.js'), 'utf8');
  assert.equal(/from ['"]node:child_process['"]|require\(['"]child_process['"]\)/.test(source), false);
  assert.equal(/from ['"]node:(?:http|https|net|tls)['"]/.test(source), false);
  assert.equal(/\bfetch\s*\(/.test(source), false);
  assert.equal(/\bexecSync\s*\(|\bexecFile(?:Sync)?\s*\(|\bspawn(?:Sync)?\s*\(/.test(source), false);
  assert.equal(/\bwriteFile(?:Sync)?\s*\(/.test(source), false);
  assert.match(source, /manager\.listVersions\(/);
  assert.match(source, /manager\.updateBundle\(/);
  assert.match(source, /manager\.listBundles\(/);
  assert.match(source, /manager\.readBundleDetail\(/);
});

test('Q611 official management entry points to the current candidate guide (copy-only link correction)', () => {
  assert.equal(OFFICIAL_MANAGEMENT_ENTRY.documentation, 'docs/5.1/5.1.0-user-guide.md');
  assert.ok(fs.existsSync(path.join(ROOT, OFFICIAL_MANAGEMENT_ENTRY.documentation)), 'official management entry documentation must exist');
  assert.equal(OFFICIAL_MANAGEMENT_ENTRY.kind, 'dsh-plugin-manager');
  assert.equal(OFFICIAL_MANAGEMENT_ENTRY.tool, 'plugin_manager');
  assert.match(OFFICIAL_MANAGEMENT_ENTRY.commandHint, /dsh plugin --profile <profile> add dsh-whale-soulheart@<version>/);
});
