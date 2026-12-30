import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService, fishIdForWorkspace } from '../src/host/console-view-service.js';

const W1 = `ws_${'a'.repeat(32)}`;
const W2 = `ws_${'b'.repeat(32)}`;
const candidates = [
  { workspaceId: W1, registryId: 'reg-a', root: 'C:/synthetic/a', workspaceName: '甲工作区', sessions: [
    { sessionId: 's1', sessionLabel: '一的会话', availability: 'live', selectable: true },
  ] },
  { workspaceId: W2, registryId: 'reg-b', root: 'C:/synthetic/b', workspaceName: '乙工作区', sessions: [
    { sessionId: 's3', sessionLabel: '三的会话', availability: 'live', selectable: true },
  ] },
];
const NOW = () => Date.parse('2026-12-30T00:00:00Z');

async function setup(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-q636-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const viewsPath = path.join(dir, 'console-views.json');
  const make = () => createConsoleViewService({
    viewsPath, legacyLayoutsPath: path.join(dir, 'console-layouts.json'),
    verifyTarget: async (target) => {
      const workspace = candidates.find((item) => item.workspaceId === target.workspaceId);
      if (!workspace) return { ok: false, failure: { reason: 'workspace-not-registered' } };
      const session = workspace.sessions.find((item) => item.sessionId === target.sessionId);
      if (target.sessionId && !session) return { ok: false, failure: { reason: 'session-not-registered' } };
      return { ok: true, verified: {
        workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName,
        sessionId: target.sessionId ?? null, sessionLabel: session?.sessionLabel ?? null,
      } };
    },
    targetCatalog: async () => ({ ok: true, candidates, binding: null }),
    now: NOW,
  });
  return { dir, viewsPath, make, views: make() };
}

test('Q636: read-only individual migration impact lists old/new targets, retained, changed, pending and re-authorization', async (t) => {
  const env = await setup(t);
  const views = env.views;
  const individual = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  const bind = await views.bindChannelPreview({ individualId: individual, target: { workspaceId: W1, sessionId: 's1' } });
  await views.bindChannelApply({ previewId: bind.previewId });
  const added = await views.addView({ target: { workspaceId: W1, sessionId: 's1' } });
  assert.equal(added.ok, true);
  const viewId = added.view.viewId;
  await views.catalog(); // finish the one-time legacy initialization before the zero-write assertion
  const before = await fsp.readFile(env.viewsPath, 'utf8');

  const impact = await views.migrationImpact({ viewId, target: { workspaceId: W2, sessionId: 's3' } });
  assert.equal(impact.ok, true);
  assert.equal(impact.readOnly, true);
  assert.equal(impact.mode, 'preview-only');
  assert.equal(impact.viewRebindIsNotIndividualMigration, true);
  assert.deepEqual(impact.oldTarget, { workspaceId: W1, sessionId: 's1' });
  assert.deepEqual(impact.newTarget, { workspaceId: W2, sessionId: 's3' });
  assert.equal(impact.oldIndividualId, individual);
  assert.equal(impact.newIndividualId, fishIdForWorkspace(W2), 'unbound new target falls back to the workspace individual');
  assert.equal(impact.oldChannel.status, 'active');
  assert.equal(impact.oldChannel.individualId, individual);
  assert.equal(impact.newChannel, null);
  const retainedKeys = impact.retained.map((item) => item.key);
  for (const key of ['view-identity', 'individuals', 'old-target-data', 'old-authorizations', 'channel-bindings', 'channel-overrides']) {
    assert.equal(retainedKeys.includes(key), true, `retained item ${key}`);
  }
  assert.equal(impact.changes.some((item) => item.key === 'view-target' && item.to.workspaceId === W2), true);
  assert.equal(impact.reauthorizationRequired.some((item) => item.module === 'A 心跳'), true);
  assert.equal(impact.reauthorizationRequired.some((item) => item.module.startsWith('H 记忆')), true);
  assert.equal(impact.reauthorizationRequired.some((item) => item.module.startsWith('G 主动沟通')), true);
  assert.equal(impact.reauthorizationRequired.some((item) => item.module.startsWith('J 知识')), true);
  assert.equal(impact.noDataMoved, true);
  assert.equal(impact.noGrantsMoved, true);
  assert.equal(impact.noTasksStopped, true);
  assert.equal(impact.noTasksCreated, true);
  assert.equal(await fsp.readFile(env.viewsPath, 'utf8'), before, 'impact preview must not write');
  const again = await views.catalog();
  assert.equal(again.views.find((view) => view.viewId === viewId).target.workspaceId, W1);
});

test('Q636: rebindPreview includes the impact and rebindApply changes only the view, not channels or individuals', async (t) => {
  const env = await setup(t);
  const views = env.views;
  const individual = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  const bind = await views.bindChannelPreview({ individualId: individual, target: { workspaceId: W1, sessionId: 's1' } });
  await views.bindChannelApply({ previewId: bind.previewId });
  const added = await views.addView({ target: { workspaceId: W1, sessionId: 's1' } });
  const viewId = added.view.viewId;
  const before = JSON.parse(await fsp.readFile(env.viewsPath, 'utf8'));

  const preview = await views.rebindPreview({ viewId, target: { workspaceId: W2, sessionId: 's3' } });
  assert.equal(preview.ok, true);
  assert.equal(preview.individualImpact.readOnly, true);
  assert.equal(preview.individualImpact.oldIndividualId, individual);
  assert.equal(preview.individualImpact.newIndividualId, fishIdForWorkspace(W2));
  const applied = await views.rebindApply({ previewId: preview.previewId });
  assert.equal(applied.ok, true);
  assert.equal(applied.view.target.workspaceId, W2);
  assert.equal(applied.view.fishId, fishIdForWorkspace(W2));
  assert.equal(applied.dataMoved, 0);
  assert.equal(applied.tasksStopped, 0);
  const after = JSON.parse(await fsp.readFile(env.viewsPath, 'utf8'));
  assert.deepEqual(after.channels, before.channels, 'channel bindings must not change when a view is rebound');
  assert.deepEqual(after.fish[individual], before.fish[individual], 'the existing individual record must not change when a view is rebound');
  const addedFish = Object.values(after.fish).filter((fish) => !before.fish[fish.fishId]);
  assert.equal(addedFish.every((fish) => fish.workspaceId === W2), true, 'only a display fallback for the new workspace may be added; no old individual is moved');
  assert.equal(after.individualMigration?.pending?.length ?? 0, before.individualMigration?.pending?.length ?? 0);
  assert.equal(after.views[viewId].fishId, fishIdForWorkspace(W2));
  assert.equal(after.views[viewId].number, before.views[viewId].number);
  assert.deepEqual(after.views[viewId].layout, before.views[viewId].layout);
});

test('Q636: unresolved migration pending for the new target is shown, and no preview or binding is created by the impact probe', async (t) => {
  const env = await setup(t);
  const views = env.views;
  const added = await views.addView({ target: { workspaceId: W1, sessionId: 's1' } });
  const viewId = added.view.viewId;
  const file = JSON.parse(await fsp.readFile(env.viewsPath, 'utf8'));
  file.individualMigration = {
    version: 1, appliedAt: '2026-12-30T00:00:00.000Z', mappedFish: 0, mappedChannels: 0,
    pending: [{
      kind: 'channel-conflict', channelKey: `${W2}|s3`, workspaceId: W2, sessionId: 's3', reason: 'unresolved-legacy-evidence',
      individualIds: [`fish_${'d'.repeat(16)}`, `fish_${'e'.repeat(16)}`], anomalies: [],
    }],
  };
  await fsp.writeFile(env.viewsPath, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
  const fresh = env.make();
  // Let the normal one-time legacy initialization finish first; the impact
  // probe itself must then be zero-write.
  await fresh.catalog();
  const before = await fsp.readFile(env.viewsPath, 'utf8');
  const impact = await fresh.migrationImpact({ viewId, target: { workspaceId: W2, sessionId: 's3' } });
  assert.equal(impact.ok, true);
  assert.equal(impact.pending.length, 1);
  assert.equal(impact.pending[0].channelKey, `${W2}|s3`);
  assert.equal(impact.pending[0].kind, 'channel-conflict');
  assert.equal(await fsp.readFile(env.viewsPath, 'utf8'), before, 'impact probe must not resolve or write pending records');
  const cat = await fresh.catalog();
  assert.equal(cat.pendingLegacy.length, 0);
  assert.equal(cat.channels.length, 0);
});
