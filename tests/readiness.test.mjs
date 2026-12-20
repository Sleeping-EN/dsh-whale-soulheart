import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildReadiness, collectRuntimeInfo } from '../src/core/readiness.js';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';

function runtime(overrides = {}) {
  return {
    node: '24.21.0', electron: null, platform: 'win32', arch: 'x64',
    dshVersion: '0.3.0-rc.4', dshVersionSource: 'installation-manifest',
    npmVersion: '11.19.0', npmVersionSource: 'npm_config_user_agent',
    ...overrides,
  };
}

const engines = { node: '>=22', dsh: '0.3.0-rc.4' };

test('readiness reports ready for valid state and compatible runtime', () => {
  const value = buildReadiness({
    version: '4.1.0-dev', engines, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' },
    modes: { document: true, plugin: true },
    now: () => new Date('2026-12-20T12:00:00.000Z'),
  });
  assert.equal(value.overall, 'ready');
  assert.equal(value.nextStep.kind, 'view-overview');
  assert.match(value.nextStep.guidance, /先给我看预览/);
  assert.equal(value.runtime.node.supported, true);
  assert.equal(value.runtime.platform.tested, true);
  assert.equal(value.runtime.dsh.status, 'matches');
  assert.equal(value.modes.plugin.available, true);
  assert.equal(value.warnings.length, 0);
  assert.equal(value.checkedAt, '2026-12-20T12:00:00.000Z');
});

test('readiness offers safe initialization only for an absent target with a suggested absolute path', () => {
  const value = buildReadiness({
    engines, runtime: runtime(),
    state: { status: 'unconfigured', settings: 'ok' },
    modes: { document: true, plugin: true },
    suggestedPath: 'C:\\data\\rhythm.json',
  });
  assert.equal(value.overall, 'needs-setup');
  assert.equal(value.nextStep.kind, 'initialize-safe-default');
  assert.equal(value.initialize.available, true);
  assert.equal(value.initialize.suggestedPath, 'C:\\data\\rhythm.json');

  const noPath = buildReadiness({ engines, runtime: runtime(), state: { status: 'unconfigured', settings: 'ok' }, modes: { document: true, plugin: true } });
  assert.equal(noPath.nextStep.kind, 'choose-data-source');
  assert.equal(noPath.initialize.available, false);

  const damaged = buildReadiness({ engines, runtime: runtime(), state: { status: 'invalid-json', settings: 'ok' }, modes: { document: true, plugin: true }, suggestedPath: 'C:\\data\\rhythm.json' });
  assert.equal(damaged.overall, 'needs-attention');
  assert.equal(damaged.initialize.available, false);
  assert.equal(damaged.nextStep.kind, 'review-data-source');
});

test('readiness distinguishes settings failure and unsupported Node without pretending they are initialization', () => {
  const settings = buildReadiness({ engines, runtime: runtime(), state: { status: 'unconfigured', settings: 'invalid' }, modes: { plugin: true, document: true }, suggestedPath: 'C:\\data\\rhythm.json' });
  assert.equal(settings.overall, 'needs-attention');
  assert.equal(settings.nextStep.kind, 'review-settings');
  assert.equal(settings.initialize.available, false);

  const oldNode = buildReadiness({ engines, runtime: runtime({ node: '20.19.0' }), state: { status: 'ok', settings: 'ok' }, modes: { plugin: true, document: true } });
  assert.equal(oldNode.overall, 'blocked');
  assert.equal(oldNode.nextStep.kind, 'upgrade-node');
  assert.equal(oldNode.runtime.node.supported, false);
});

test('readiness reports unverified platforms as warnings, not compatibility claims', () => {
  const value = buildReadiness({ engines, runtime: runtime({ platform: 'linux' }), state: { status: 'ok', settings: 'ok' }, modes: { plugin: true, document: true } });
  assert.equal(value.runtime.platform.tested, false);
  assert.ok(value.warnings.includes('platform-untested'));
  assert.equal(value.overall, 'ready');
});

test('collectRuntimeInfo reads the installed DSH manifest and npm user agent without requiring network', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-readiness-runtime-'));
  try {
    await fsp.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.3.0-rc.4' }), 'utf8');
    const info = collectRuntimeInfo({ env: { DSH_INSTALL_DIR: dir, npm_config_user_agent: 'npm/11.19.0 node/v24.21.0 win32 x64' } });
    assert.equal(info.dshVersion, '0.3.0-rc.4');
    assert.equal(info.dshVersionSource, 'installation-manifest');
    assert.equal(info.npmVersion, '11.19.0');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('data service snapshot turns from needs-setup to ready after the confirmed safe initialize', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-readiness-host-'));
  try {
    const settingsPath = path.join(dir, 'settings.json');
    const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
    const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now: () => new Date('2026-12-20T12:00:00.000Z') });
    const dataService = createDataService({
      ctx, packageRoot: null, packageMetadata: { version: '4.0.3', engines }, env: {}, settingsPath, stateService,
      now: () => new Date('2026-12-20T12:00:00.000Z'),
    });
    const before = await dataService.snapshot();
    assert.equal(before.state.status, 'unconfigured');
    assert.equal(before.readiness.overall, 'needs-setup');
    assert.equal(before.readiness.initialize.available, true);
    assert.equal(before.readiness.initialize.suggestedPath, path.join(dir, 'rhythm.json'));
    assert.equal(before.readiness.packageVersion, '4.0.3');

    const made = await dataService.initialize({ path: before.readiness.initialize.suggestedPath, confirm: true });
    assert.equal(made.ok, true);
    assert.equal(made.snapshot.state.status, 'ok');
    assert.equal(made.snapshot.readiness.overall, 'ready');
    assert.equal(made.snapshot.readiness.nextStep.kind, 'view-overview');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('readiness judges engines.dsh with DSH-style semver ranges including prereleases', () => {
  const value = buildReadiness({
    engines: { node: '>=22', dsh: '>=0.2.0 <0.4.0' }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(value.runtime.dsh.status, 'matches');
  assert.equal(value.runtime.dsh.requirementSource, 'engines.dsh');
  assert.equal(value.runtime.dsh.required, '>=0.2.0 <0.4.0');
  assert.deepEqual(value.runtime.dsh.requirements, { 'engines.dsh': '>=0.2.0 <0.4.0' });
  assert.deepEqual(value.runtime.dsh.unmet, {});
  assert.equal(value.warnings.includes('dsh-version-mismatch'), false);

  const mismatch = buildReadiness({
    engines: { dsh: '^0.3.0' }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(mismatch.runtime.dsh.status, 'mismatch');
  assert.deepEqual(mismatch.runtime.dsh.unmet, { 'engines.dsh': '^0.3.0' });
  assert.ok(mismatch.warnings.includes('dsh-version-mismatch'));
});

test('readiness falls back to DSH peers only when engines.dsh is absent, matching DSH rules', () => {
  const peers = {
    '@deepseek-ai/dsh': '^0.3.0-rc.4',
    '@deepseek-ai/dsh-api-remotes': '>=0.3.0-rc.1 <0.4.0',
    'unrelated-peer': '0.0.0',
  };
  const fallback = buildReadiness({
    engines: { node: '>=22' }, peerDependencies: peers, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(fallback.runtime.dsh.status, 'matches');
  assert.equal(fallback.runtime.dsh.requirementSource, 'peerDependencies');
  assert.deepEqual(Object.keys(fallback.runtime.dsh.requirements), ['@deepseek-ai/dsh', '@deepseek-ai/dsh-api-remotes']);
  assert.equal(fallback.runtime.dsh.requirements['unrelated-peer'], undefined);

  const precedence = buildReadiness({
    engines: { dsh: '^0.4.0' }, peerDependencies: { '@deepseek-ai/dsh': '0.3.0-rc.4' }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(precedence.runtime.dsh.status, 'mismatch');
  assert.deepEqual(precedence.runtime.dsh.requirements, { 'engines.dsh': '^0.4.0' });

  const workspacePeer = buildReadiness({
    engines: { node: '>=22' }, peerDependencies: { '@deepseek-ai/dsh': 'workspace:^' }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(workspacePeer.runtime.dsh.status, 'matches');
  assert.deepEqual(workspacePeer.runtime.dsh.unmet, {});
});

test('readiness reports unverifiable or malformed DSH compatibility conservatively', () => {
  const noRuntime = buildReadiness({
    engines, runtime: runtime({ dshVersion: null }),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(noRuntime.runtime.dsh.status, 'unverified');
  assert.ok(noRuntime.warnings.includes('dsh-version-unknown'));

  const invalidRuntime = buildReadiness({
    engines, runtime: runtime({ dshVersion: 'not-a-semver' }),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(invalidRuntime.runtime.dsh.status, 'unverified');
  assert.ok(invalidRuntime.warnings.includes('dsh-version-unknown'));

  const malformed = buildReadiness({
    engines: { dsh: 42 }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: true },
  });
  assert.equal(malformed.runtime.dsh.status, 'invalid-manifest');
  assert.ok(malformed.warnings.includes('dsh-requirement-invalid'));

  const documentOnly = buildReadiness({
    engines: { dsh: '^0.4.0' }, runtime: runtime(),
    state: { status: 'ok', settings: 'ok' }, modes: { document: true, plugin: false },
  });
  assert.equal(documentOnly.warnings.includes('dsh-version-mismatch'), false);
  assert.equal(documentOnly.runtime.dsh.status, 'mismatch');
});
