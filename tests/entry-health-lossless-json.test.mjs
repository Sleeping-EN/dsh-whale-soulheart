import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEntryHealthService } from '../src/host/entry-health-service.js';
import { createSoulheartEntryHealthTools } from '../src/host/entry-health-tools.js';
import { createVersionStateService } from '../src/host/version-state-service.js';

const NOW = 1_800_000_000_000;
const STAGE_NAMES = ['installed', 'backgroundLoad', 'frontendRegistered', 'sidebarVisible', 'mainPanelAvailable'];
const TOOL_KEYS = ['actionsTaken', 'autoRepair', 'checkedAt', 'failedStages', 'guidance', 'ok', 'overall', 'redactedDiagnostics', 'stages', 'unknownStages'];

function fixture(version = '5.0.0') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-health-json-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'dsh-whale-soulheart', version }));
  return dir;
}

function undefinedPaths(value, base = '$', out = []) {
  if (value === undefined) { out.push(base); return out; }
  if (value === null || typeof value !== 'object') return out;
  if (Array.isArray(value)) { value.forEach((item, index) => undefinedPaths(item, `${base}[${index}]`, out)); return out; }
  for (const [key, item] of Object.entries(value)) undefinedPaths(item, `${base}.${key}`, out);
  return out;
}

// A value is losslessly JSON-serializable only when it has no undefined leaves and
// a JSON round trip reproduces it exactly (deepStrictEqual is prototype- and
// key-sensitive). This is the defect: JSON.stringify drops undefined values, so
// two different objects can share one JSON text.
function assertLosslessJson(label, value) {
  assert.deepEqual(undefinedPaths(value), [], `${label} must not contain undefined values`);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(value)), value, `${label} must survive a JSON round trip without loss`);
}

function isStageObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.status === 'string' && Object.hasOwn(value, 'detail') && typeof value.detail !== 'undefined'
    && Object.hasOwn(value, 'observedVia');
}

function toolDefinition(health) {
  const definition = createSoulheartEntryHealthTools({ entryHealth: health }).definitions
    .find((item) => item.name === 'soulheart_entry_health');
  assert.ok(definition, 'soulheart_entry_health definition is registered');
  return definition;
}

function runningBackground() {
  return { status: async () => ({ ok: true, background: { phase: 'running', started: true } }) };
}

test('entry health hostModuleLoaded is a lossless stage object when the plugin version is loaded', async (t) => {
  const dir = fixture('5.0.0');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const health = createEntryHealthService({
    packageRoot: dir,
    loadedPluginVersion: '5.0.0',
    backgroundStartup: runningBackground(),
    now: () => NOW,
  });
  const before = await health.health({});
  assert.equal(before.ok, true);
  // Existing five stages and their order/statuses are unchanged.
  assert.deepEqual(before.stagesOrder, STAGE_NAMES);
  for (const name of STAGE_NAMES) assert.equal(isStageObject(before.stages[name]), true, `${name} stays a stage object`);
  assert.equal(before.stages.installed.status, 'ok');
  assert.equal(before.stages.installed.installedVersion, '5.0.0');
  assert.equal(before.stages.backgroundLoad.status, 'ok');
  assert.equal(before.stages.frontendRegistered.status, 'unknown');
  assert.equal(before.stages.sidebarVisible.status, 'unknown');
  assert.equal(before.stages.mainPanelAvailable.status, 'unknown');
  assert.equal(before.overall, 'unknown');
  assert.deepEqual(before.failedStages, []);
  assert.deepEqual(before.unknownStages, ['frontendRegistered', 'sidebarVisible', 'mainPanelAvailable']);
  assert.equal(Object.keys(before.stages).length, 6);
  assert.equal(before.unknownStages.includes('hostModuleLoaded'), false, 'hostModuleLoaded is not one of the five counted stages');

  // hostModuleLoaded now has the same stage shape as the other stages.
  const loadedStage = before.stages.hostModuleLoaded;
  assert.equal(typeof loadedStage, 'object');
  assert.equal(isStageObject(loadedStage), true);
  assert.equal(loadedStage.status, 'ok');
  assert.equal(loadedStage.detail, null);
  assert.equal(loadedStage.observedVia, 'loaded-plugin-version');
  assert.equal(loadedStage.loadedVersion, '5.0.0');
  assert.deepStrictEqual(before.redactedDiagnostics.stages.hostModuleLoaded, { status: 'ok', detail: null });
  assert.deepEqual(Object.keys(before.redactedDiagnostics.stages).sort(), [...STAGE_NAMES, 'hostModuleLoaded'].sort());
  assertLosslessJson('health output with loaded plugin version', before);

  // Tool output keeps the exact same top-level field set and is lossless too.
  const result = await toolDefinition(health).execute({});
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result).sort(), TOOL_KEYS);
  assert.equal(isStageObject(result.stages.hostModuleLoaded), true);
  assert.equal(result.stages.hostModuleLoaded.status, 'ok');
  assert.equal(result.stages.hostModuleLoaded.loadedVersion, '5.0.0');
  assert.deepStrictEqual(result.redactedDiagnostics.stages.hostModuleLoaded, { status: 'ok', detail: null });
  assert.equal(result.redactedDiagnostics.plugin.loadedVersion, '5.0.0');
  assertLosslessJson('soulheart_entry_health tool result with loaded plugin version', result);
});

test('entry health hostModuleLoaded is unknown (never failed) and lossless when no loaded version is known', async (t) => {
  const dir = fixture('5.0.0');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const services = [
    createEntryHealthService({ packageRoot: dir, loadedPluginVersion: null, backgroundStartup: runningBackground(), now: () => NOW }),
    // omitted loadedPluginVersion uses the same null default
    createEntryHealthService({ packageRoot: dir, backgroundStartup: runningBackground(), now: () => NOW }),
  ];
  for (const [index, health] of services.entries()) {
    const label = index === 0 ? 'explicit null loadedPluginVersion' : 'omitted loadedPluginVersion';
    const before = await health.health({});
    const unknownStage = before.stages.hostModuleLoaded;
    assert.equal(isStageObject(unknownStage), true, `${label}: hostModuleLoaded is a stage object`);
    assert.equal(unknownStage.status, 'unknown', `${label}: missing loaded version is unknown, not failed`);
    assert.equal(unknownStage.detail, 'loaded-plugin-version-unavailable', `${label}: detail is a defined reason code`);
    assert.equal(unknownStage.observedVia, 'loaded-plugin-version', `${label}: observedVia kept`);
    assert.equal(unknownStage.loadedVersion, null);
    assert.equal(before.overall, 'unknown');
    assert.deepEqual(before.failedStages, [], `${label}: hostModuleLoaded never contributes a failure`);
    assert.equal(before.unknownStages.includes('hostModuleLoaded'), false);
    assert.deepStrictEqual(before.redactedDiagnostics.stages.hostModuleLoaded, { status: 'unknown', detail: 'loaded-plugin-version-unavailable' });
    assertLosslessJson(`health output (${label})`, before);

    const result = await toolDefinition(health).execute({});
    assert.equal(result.ok, true);
    assert.deepEqual(Object.keys(result).sort(), TOOL_KEYS);
    assert.equal(result.stages.hostModuleLoaded.status, 'unknown');
    assert.equal(result.stages.hostModuleLoaded.detail, 'loaded-plugin-version-unavailable');
    assert.equal(result.redactedDiagnostics.stages.hostModuleLoaded.status, 'unknown');
    assertLosslessJson(`soulheart_entry_health tool result (${label})`, result);
  }
});

test('entry health with populated versions and a client report stays JSON-lossless', async (t) => {
  const dir = fixture('5.0.0');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hostDir = path.join(dir, 'dsh-host');
  fs.mkdirSync(hostDir);
  fs.writeFileSync(path.join(hostDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-rc.2' }));
  const versionState = createVersionStateService({
    ctx: { get: (name) => (name === 'profileContext' ? { runtimeVersion: '0.4.0-rc.2' } : undefined) },
    packageRoot: dir,
    loadedPluginVersion: '5.0.0',
    env: { DSH_INSTALL_DIR: hostDir },
    argv: [],
    resourcesPath: undefined,
    now: () => NOW,
  });
  const health = createEntryHealthService({
    packageRoot: dir,
    loadedPluginVersion: '5.0.0',
    backgroundStartup: runningBackground(),
    versionState,
    now: () => NOW,
  });
  assert.equal((await health.reportClient({
    clientId: 'client-json', pluginVersion: '5.0.0',
    stages: { frontendRegistered: true, sidebarVisible: true, mainPanelAvailable: true, sidebarObservation: 'visible', mainObservation: 'rendered' },
  })).ok, true);
  const before = await health.health({});
  assert.equal(before.overall, 'ok');
  assert.equal(before.versions.overallState, 'current');
  assert.equal(before.versions.reloadRequired, false);
  assert.equal(before.versions.plugin.loaded.version, '5.0.0');
  assert.equal(before.versions.host.loaded.version, '0.4.0-rc.2');
  assertLosslessJson('health output with populated versions and client report', before);

  const result = await toolDefinition(health).execute({});
  assert.deepEqual(Object.keys(result).sort(), TOOL_KEYS);
  assert.equal(result.redactedDiagnostics.host.loadedVersion, '0.4.0-rc.2');
  assert.equal(result.redactedDiagnostics.host.loadedSource, 'profile-context');
  assert.equal(result.redactedDiagnostics.clientReport.sidebarObservation, 'visible');
  assertLosslessJson('soulheart_entry_health tool result with populated versions and client report', result);
});
