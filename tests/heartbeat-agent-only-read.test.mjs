import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-heartbeat-agent-only-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

function routineConfig() {
  return {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

test('Host heartbeat dynamic authorization reads only the C agent ledger while a user mood ledger exists', async () => {
  await withTempDir(async (dir) => {
    const previous = process.env.SOULHEART_CONFIG_FILE;
    process.env.SOULHEART_CONFIG_FILE = path.join(dir, 'settings.json');
    const cleanups = [];
    const rpcRegistrations = [];
    let rpcId = 0;
    const ctx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: dir, get: () => dir };
        if (name === 'workspaceRegistry') return {
          // R2-02 requires the Host to verify workspace ownership for a
          // heartbeat session. This DSH 0.3-shaped fixture now exposes the
          // registry list that carries sessionIds, as the real Host does.
          list: () => [{ id: 'registry-ws', path: dir, title: 'Test workspace', sessionIds: ['session-a'] }],
          resolveByPath: async (p) => path.resolve(p) === path.resolve(dir) ? { id: 'registry-ws', path: dir, title: 'Test workspace' } : null,
        };
        if (name === 'sessions') return { list: () => [{ id: 'session-a' }], get: (id) => id === 'session-a' ? { id: 'session-a' } : undefined };
        if (name === 'timer') return { timeout: () => () => {} };
        return undefined;
      },
      inject(names, callback) {
        return callback({
          effect(cb) { const dispose = cb(); if (typeof dispose === 'function') cleanups.push(dispose); },
          ...(names.includes('connection') ? { connection: { fetch: {
            register(registration) { rpcRegistrations.push(registration); return () => {}; },
          } } } : {}),
        });
      },
      effect(cb) { const dispose = cb(); if (typeof dispose === 'function') cleanups.push(dispose); },
    };
    try {
      await fsp.writeFile(path.join(dir, 'a-routine.json'), `${JSON.stringify(routineConfig(), null, 2)}\n`);
      const workspace = makeWorkspaceIdentity(dir, 'Test workspace');
      const fishId = `fish_${'a'.repeat(32)}`;
      await fsp.writeFile(path.join(dir, 'console-views.json'), `${JSON.stringify({
        schemaVersion: 1, directoryRevision: 0, nextViewNumber: 1, views: {},
        fish: { [fishId]: { fishId, workspaceId: workspace.id, workspaceNameHint: 'Test workspace', label: '甲', addedAt: '2026-12-30T00:00:00.000Z' } },
        channels: {
          [`${workspace.id}|session-a`]: {
            channelId: 'ch_heartbeat_test', workspaceId: workspace.id, sessionId: 'session-a',
            individualId: fishId, status: 'active', source: 'test', createdAt: '2026-12-30T00:00:00.000Z',
            updatedAt: '2026-12-30T00:00:00.000Z', revision: 1, previousBindings: [],
          },
        },
        accesses: {},
        preferences: { lastSelectedViewId: null, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
        legacy: { initialized: true, imported: {} },
        proposals: [], displayGrants: [], operations: {},
      }, null, 2)}\n`);
      const dataRoot = path.join(dir, 'c-mood');
      const cmood = createCMoodService({ dataRoot, now: () => Date.now(), ownerMode: true });
      const enable = await cmood.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard', ownerId: fishId });
      assert.equal(enable.ok, true, JSON.stringify(enable));
      assert.equal((await cmood.applyPlanFromDashboard(enable.planId, { workspace, confirmationToken: enable.confirmationToken, ownerId: fishId })).ok, true);
      const user = await cmood.previewAction(workspace, 'user-add', {
        occurred_date: '2026-12-24', occurred_time: '09:00', time_zone: 'Asia/Shanghai', text: '合成用户自述：不应被心跳读取',
      }, { entry: 'dashboard', ownerId: fishId });
      assert.equal(user.ok, true, JSON.stringify(user));
      assert.equal((await cmood.applyPlanFromDashboard(user.planId, { workspace, confirmationToken: user.confirmationToken, ownerId: fishId })).ok, true);
      const userLedger = path.join(dataRoot, workspace.id, 'c-user-mood.json');
      const agentLedger = path.join(dataRoot, workspace.id, 'agents', fishId, 'c-agent-state.json');
      const legacyAgentLedger = path.join(dataRoot, workspace.id, 'c-agent-state.json');
      assert.ok((await fsp.stat(userLedger)).isFile());
      assert.ok((await fsp.stat(agentLedger)).isFile());
      assert.equal(await fsp.stat(legacyAgentLedger).then(() => true).catch(() => false), false);

      const { apply } = await import('../src/host/index.js');
      apply(ctx);
      assert.equal(rpcRegistrations.length, 1);
      async function rpc(method, payload = {}) {
        const response = await rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `review-${++rpcId}`, payload: { method, payload } }),
        }));
        const body = await response.json();
        assert.equal(body.result.ok, true, JSON.stringify(body));
        return body.result.value;
      }
      const plan = {
        baseMinutes: 60, minMinutes: 40, maxMinutes: 90, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0,
        stateRule: { enabled: true, direction: 'earlier', maxMinutes: 10, dimension: 'energy' }, pauseDuringSleep: true,
      };
      const preview = await rpc('heartbeat.dynamicPreview', plan);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const saved = await rpc('heartbeat.dynamicSave', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
      assert.equal(saved.ok, true, JSON.stringify(saved));

      const userBefore = await fsp.readFile(userLedger, 'utf8');
      const originalReadFile = fsp.readFile;
      const originalWriteFile = fsp.writeFile;
      const originalAppendFile = fsp.appendFile;
      const originalRename = fsp.rename;
      const originalCopyFile = fsp.copyFile;
      const reads = [];
      const writes = [];
      fsp.readFile = async function spyReadFile(filePath, ...args) {
        reads.push(path.resolve(String(filePath)));
        return originalReadFile.call(this, filePath, ...args);
      };
      fsp.writeFile = async function spyWriteFile(filePath, ...args) {
        writes.push(path.resolve(String(filePath)));
        return originalWriteFile.call(this, filePath, ...args);
      };
      fsp.appendFile = async function spyAppendFile(filePath, ...args) {
        writes.push(path.resolve(String(filePath)));
        return originalAppendFile.call(this, filePath, ...args);
      };
      fsp.rename = async function spyRename(oldPath, newPath) {
        writes.push(path.resolve(String(oldPath)), path.resolve(String(newPath)));
        return originalRename.call(this, oldPath, newPath);
      };
      fsp.copyFile = async function spyCopyFile(sourcePath, destinationPath) {
        writes.push(path.resolve(String(sourcePath)), path.resolve(String(destinationPath)));
        return originalCopyFile.call(this, sourcePath, destinationPath);
      };
      let authorized;
      try {
        authorized = await rpc('heartbeat.dynamicAuthorize', { sessionId: 'session-a', planRevision: saved.revision, confirm: true });
      } finally {
        fsp.readFile = originalReadFile;
        fsp.writeFile = originalWriteFile;
        fsp.appendFile = originalAppendFile;
        fsp.rename = originalRename;
        fsp.copyFile = originalCopyFile;
      }
      assert.equal(authorized.ok, true, JSON.stringify(authorized));
      assert.equal(authorized.activation.mode, 'dynamic');
      assert.equal(authorized.activation.status, 'active');
      assert.ok(Number.isFinite(authorized.nextDueAtUtcMs));
      assert.ok(reads.includes(path.resolve(agentLedger)), 'heartbeat authorization must read the C agent ledger');
      assert.equal(reads.includes(path.resolve(userLedger)), false, 'heartbeat authorization must never read the C user mood ledger');
      assert.ok(reads.some((p) => p === path.resolve(agentLedger)));
      assert.equal(writes.some((p) => p.includes('c-user-mood')), false, 'heartbeat authorization must never write the C user mood ledger');
      assert.equal(await fsp.readFile(userLedger, 'utf8'), userBefore, 'the user ledger bytes are unchanged after authorization');
    } finally {
      for (const dispose of cleanups.reverse()) await dispose();
      if (previous === undefined) delete process.env.SOULHEART_CONFIG_FILE; else process.env.SOULHEART_CONFIG_FILE = previous;
    }
  });
});
