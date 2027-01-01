import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionDirectoryService } from '../src/host/session-directory-service.js';
import { createVersionStateService } from '../src/host/version-state-service.js';
import { createEntryHealthService } from '../src/host/entry-health-service.js';
import { createScopeBindingService } from '../src/host/scope-binding-service.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Q660: unified session names prefer saved user name > host title > short id, merge live/persisted, add short id on conflicts, show workspace/online', async () => {
  const sessions = [
    { id: 'sess-aaaaaaaa-1111', live: true, persisted: true },
    { id: 'sess-bbbbbbbb-2222', live: false, persisted: true },
    { id: 'sess-cccccccc-3333', live: true, persisted: false },
    { id: 'sess-dddddddd-4444', live: false, persisted: false },
  ];
  const titles = new Map([
    ['sess-aaaaaaaa-1111', { title: '同名', sourceKind: 'user' }],
    ['sess-bbbbbbbb-2222', { title: '同名', sourceKind: 'provider' }],
    ['sess-cccccccc-3333', { title: '未归属', sourceKind: 'provider' }],
  ]);
  const directory = createSessionDirectoryService({
    sessionAccess: { inspectSessions: async () => ({ sessions, sources: { sessionQuery: 'unavailable', live: 'ok', persisted: 'ok' }, errors: [] }) },
    workspaceAccess: {
      list: async () => [{ id: 'ws_a', title: '工作区甲', root: 'C:/a' }],
      scopes: async () => [{ workspaceId: 'ws_a', sessionId: 'sess-aaaaaaaa-1111' }, { workspaceId: 'ws_a', sessionId: 'sess-bbbbbbbb-2222' }],
      forSession: async ({ id }) => (id === 'sess-aaaaaaaa-1111' || id === 'sess-bbbbbbbb-2222' ? { id: 'ws_a' } : null),
    },
    readTitles: async (ids) => ids.map((sessionId) => ({ sessionId, ...(titles.get(sessionId) ?? {}) })).filter((item) => item.title),
    listHostSessions: async () => [{ header: { id: 'sess-eeeeeeee-5555' }, live: true, persisted: false }],
    now: () => 1_800_000_000_000,
  });
  const listed = await directory.list({});
  assert.equal(listed.ok, true);
  assert.equal(listed.total, 5, 'live/persisted merged and deduped by stable id');
  assert.equal(listed.sessions.filter((row) => row.sessionId === 'sess-aaaaaaaa-1111').length, 1);
  const s1 = listed.sessions.find((row) => row.sessionId === 'sess-aaaaaaaa-1111');
  assert.equal(s1.customName, '同名');
  assert.equal(s1.hostTitle, null);
  assert.equal(s1.nameSource, 'user');
  assert.equal(s1.workspaceName, '工作区甲');
  assert.equal(s1.live, true);
  assert.equal(s1.nameConflict, true);
  assert.ok(s1.label.includes(s1.shortId), 'duplicate name adds short id');
  const s2 = listed.sessions.find((row) => row.sessionId === 'sess-bbbbbbbb-2222');
  assert.equal(s2.hostTitle, '同名');
  assert.equal(s2.customName, null);
  assert.equal(s2.nameConflict, true);
  assert.ok(s2.label.includes('离线/已持久化'));
  assert.ok(s2.label.includes(s2.shortId));
  const s3 = listed.sessions.find((row) => row.sessionId === 'sess-cccccccc-3333');
  assert.equal(s3.nameSource, 'host');
  assert.equal(s3.workspaceId, null);
  assert.equal(s3.membership, 'unknown');
  assert.equal(s3.nameConflict, false);
  assert.ok(s3.label.includes('未知工作区'));
  const s4 = listed.sessions.find((row) => row.sessionId === 'sess-dddddddd-4444');
  assert.equal(s4.selectable, false);
  assert.equal(s4.availability, 'unavailable');
  // search by name, workspace and id; empty query returns all
  assert.equal((await directory.list({ query: '同名' })).count, 2);
  assert.equal((await directory.list({ query: '工作区甲' })).count, 2);
  assert.equal((await directory.list({ query: 'sess-cccc' })).count, 1);
  const resolved = await directory.resolve('sess-aaaaaaaa-1111');
  assert.equal(resolved.ok, true);
  assert.equal(resolved.session.displayName, '同名');
  assert.equal((await directory.resolve('missing-id')).ok, false);
  const title = await directory.titleOf('sess-bbbbbbbb-2222');
  assert.equal(title.title, '同名');
  assert.equal(title.customName, null, 'provider title is not a user custom name');
  assert.equal(title.sourceKind, 'host');
});

test('Q660: scope binding merges a verified online session missing from registry sessionIds and shows the custom name', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-scope418-'));
  const wsId = 'ws_' + 'a'.repeat(32);
  const targetDir = path.join(dir, 'ws-a');
  fs.mkdirSync(targetDir, { recursive: true });
  const realDir = fs.realpathSync.native(targetDir);
  const sessionAccess = {
    inspectSessions: async () => ({ sessions: [
      { id: 'sess-owned-0001', live: true, persisted: true },
      { id: 'sess-live-only-0002', live: true, persisted: false },
    ], sources: { sessionQuery: 'unavailable', live: 'ok', persisted: 'ok' }, errors: [] }),
    listSessions: async () => [{ id: 'sess-owned-0001', live: true, persisted: true }, { id: 'sess-live-only-0002', live: true, persisted: false }],
    isSessionValid: async (id) => ({ valid: ['sess-owned-0001', 'sess-live-only-0002'].includes(id), via: 'live' }),
  };
  const workspaceAccess = {
    list: async () => [{ id: wsId, root: realDir, title: '合并工作区', registryId: 'reg-1' }],
    scopes: async () => [{ workspaceId: wsId, sessionId: 'sess-owned-0001' }],
    inspect: async () => ({ registry: { available: true }, workspaces: [{ registryId: 'reg-1', workspaceId: wsId, title: '合并工作区', root: realDir, directory: realDir, mapped: true, sessionIds: ['sess-owned-0001'] }], duplicateDirectories: [] }),
    forSession: async ({ id }) => (id === 'sess-live-only-0002' ? { id: wsId, title: '合并工作区' } : null),
  };
  const directory = createSessionDirectoryService({
    sessionAccess,
    workspaceAccess,
    readTitles: async (ids) => ids.map((id) => ({ sessionId: id, title: id === 'sess-live-only-0002' ? '实时在线' : '已登记', sourceKind: id === 'sess-live-only-0002' ? 'user' : 'provider' })),
  });
  const binding = createScopeBindingService({
    workspaceAccess,
    selectionPath: path.join(dir, 'workspace-selection.json'),
    sessionAccess,
    sessionMetadata: (sessionId) => directory.titleOf(sessionId),
    sessionDirectory: directory,
  });
  const listed = await binding.listChoices();
  assert.equal(listed.ok, true);
  const workspace = listed.candidates.find((item) => item.workspaceId === wsId);
  assert.ok(workspace, 'workspace mapped');
  assert.equal(workspace.sessions.some((session) => session.sessionId === 'sess-live-only-0002'), true, 'missing live session merged');
  const live = workspace.sessions.find((session) => session.sessionId === 'sess-live-only-0002');
  assert.equal(live.customName, '实时在线');
  assert.equal(live.availability, 'live');
  assert.ok(live.label.includes('实时在线'));
  assert.ok(live.label.includes('0002'), 'short id suffix keeps choices unique');
  const owned = workspace.sessions.find((session) => session.sessionId === 'sess-owned-0001');
  assert.equal(owned.hostTitle, '已登记');
  assert.equal(owned.label.includes('已登记'), true);
});

test('Q661: installed vs loaded version separates plugin and host, detects reload-required, stays unknown without reliable sources, never auto-restarts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-version418-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'dsh-whale-soulheart', version: '4.18.0' }));
  const hostDir = path.join(dir, 'dsh-host');
  fs.mkdirSync(hostDir);
  fs.writeFileSync(path.join(hostDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-rc.1' }));
  const ctx = { get: (name) => (name === 'profileContext' ? { runtimeVersion: '0.4.0-rc.2' } : undefined) };
  const state = createVersionStateService({ ctx, packageRoot: dir, loadedPluginVersion: '4.17.0', env: { DSH_INSTALL_DIR: hostDir } });
  const status = state.status();
  assert.equal(status.ok, true);
  assert.equal(status.autoRestart, false);
  assert.equal(status.components.plugin.state, 'reload-required');
  assert.equal(status.components.plugin.installed.version, '4.18.0');
  assert.equal(status.components.plugin.loaded.version, '4.17.0');
  assert.equal(status.components.host.state, 'reload-required');
  assert.equal(status.components.host.loaded.version, '0.4.0-rc.2');
  assert.equal(status.components.host.loaded.source, 'profile-context');
  assert.equal(status.components.host.installed.version, '0.4.0-rc.1');
  assert.equal(status.reloadRequired, true);
  assert.equal(status.overallState, 'reload-required');
  assert.equal(status.prompt.zh, '更新已安装，请保存工作并完整退出、重新启动 DSH。');
  assert.equal(status.followUps[0].id, 'miruo-update-readback');
  assert.equal(status.followUps[0].status, 'pending-revisit');
  assert.equal(status.followUps[0].confirmedDefect, false);
  // after restart both are freshly read as equal
  const restarted = createVersionStateService({ ctx, packageRoot: dir, loadedPluginVersion: '4.18.0', env: { DSH_INSTALL_DIR: hostDir } });
  const hostAfter = createVersionStateService({ ctx: { get: (name) => (name === 'profileContext' ? { runtimeVersion: '0.4.0-rc.1' } : undefined) }, packageRoot: dir, loadedPluginVersion: '4.18.0', env: { DSH_INSTALL_DIR: hostDir } });
  assert.equal(restarted.status().components.plugin.state, 'current');
  assert.equal(hostAfter.status().overallState, 'current');
  assert.equal(hostAfter.status().reloadRequired, false);
  // no reliable sources -> unknown, not failure
  const unknown = createVersionStateService({ ctx: { get: () => undefined }, packageRoot: path.join(dir, 'missing-root'), loadedPluginVersion: '4.18.0', env: {}, argv: [], resourcesPath: undefined });
  const unknownStatus = unknown.status();
  assert.equal(unknownStatus.components.plugin.state, 'unknown');
  assert.equal(unknownStatus.components.host.state, 'unknown');
  assert.equal(unknownStatus.overallState, 'unknown');
  assert.equal(unknownStatus.failure, null);
  assert.ok(unknownStatus.prompt.zh.includes('待核实'));
  assert.equal(unknownStatus.components.plugin.installedError, 'installed-plugin-manifest-missing');
});

test('Q662: five entry stages are separate; missing observations are unknown; failures are explicit; guidance is read-only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-entry418-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'dsh-whale-soulheart', version: '4.18.0' }));
  let background = { phase: 'running', started: true };
  const health = createEntryHealthService({
    packageRoot: dir,
    loadedPluginVersion: '4.18.0',
    backgroundStartup: { status: async () => ({ ok: true, background }) },
    now: () => 1_800_000_000_000,
  });
  const before = await health.health({});
  assert.equal(before.ok, true);
  assert.equal(before.stages.installed.status, 'ok');
  assert.equal(before.stages.hostModuleLoaded, 'ok', 'hostModuleLoaded keeps the original public string type');
  assert.deepEqual(before.redactedDiagnostics.stages.hostModuleLoaded, { status: 'ok', detail: null });
  assert.equal(before.redactedDiagnostics.plugin.loadedVersion, '4.18.0');
  assert.equal(before.stages.backgroundLoad.status, 'ok');
  assert.equal(before.stages.frontendRegistered.status, 'unknown');
  assert.equal(before.stages.sidebarVisible.status, 'unknown');
  assert.equal(before.stages.mainPanelAvailable.status, 'unknown');
  assert.equal(before.overall, 'unknown');
  assert.deepEqual(before.actionsTaken, []);
  assert.equal(before.autoRepair.reinstall, false);
  assert.equal(before.autoRepair.resetConfig, false);
  assert.equal(before.autoRepair.restart, false);
  assert.equal(before.guidance.readmeTroubleshooting, 'docs/5.1/5.1.0-user-guide.md');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/5.1/5.1.0-user-guide.md')), 'entry health troubleshooting guide must exist');
  assert.equal(before.guidance.agentTool, 'soulheart_entry_health');
  assert.equal(before.guidance.orderedSteps.length, 4);
  assert.equal((await health.reportClient({ clientId: 'x', stages: { mainPanelAvailable: true } })).ok, false, 'client id validation');
  assert.equal((await health.reportClient({ clientId: 'client-1', stages: { frontendRegistered: true, sidebarVisible: true, mainPanelAvailable: true, sidebarObservation: 'visible' } })).ok, true);
  const after = await health.health({});
  assert.equal(after.overall, 'ok');
  assert.equal(after.stages.frontendRegistered.status, 'ok');
  assert.equal(after.stages.frontendRegistered.observedVia, 'client-self-report');
  assert.equal(after.stages.sidebarVisible.status, 'ok');
  assert.equal(after.latestClientReport.clientId, 'client-1');
  // a later report with hidden sidebar degrades; main panel still ok
  await health.reportClient({ clientId: 'client-2', pluginVersion: '4.18.0', stages: { frontendRegistered: true, sidebarVisible: false, mainPanelAvailable: true, sidebarObservation: 'zero-size' } });
  const degraded = await health.health({});
  assert.equal(degraded.overall, 'degraded');
  assert.deepEqual(degraded.failedStages, ['sidebarVisible']);
  assert.equal(degraded.stages.mainPanelAvailable.status, 'ok');
  // background failure is explicit, not a frontend guess
  background = { phase: 'failed', started: false, lastError: 'heartbeat:start-failed', restartRequired: true };
  const failed = await health.health({});
  assert.equal(failed.stages.backgroundLoad.status, 'failed');
  assert.equal(failed.stages.backgroundLoad.detail, 'heartbeat:start-failed');
  assert.equal(failed.overall, 'degraded');
  // frontend render error is recorded (redacted fields only)
  await health.reportClient({ clientId: 'client-3', stages: { frontendRegistered: true, sidebarVisible: true, mainPanelAvailable: false, renderError: 'Error: boom', secret: 'should-not-store' } });
  const errored = await health.health({});
  assert.equal(errored.stages.mainPanelAvailable.status, 'failed');
  assert.equal(errored.clientReportRenderError, 'Error: boom');
  assert.equal(JSON.stringify(errored).includes('should-not-store'), false);
});
