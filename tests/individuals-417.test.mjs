import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService, CONSOLE_VIEW_SCHEMA_VERSION, fishIdForWorkspace } from '../src/host/console-view-service.js';
import { runIndividualIdentityMigration, individualIdentityMigration } from '../src/host/individual-migration.js';

const W = `ws_${'a'.repeat(32)}`;
const W2 = `ws_${'b'.repeat(32)}`;
const candidates = [
  { workspaceId: W, registryId: 'reg-a', root: 'C:/synthetic/a', workspaceName: '合成工作区', sessions: [
    { sessionId: 'sess-1', sessionLabel: '会话一', availability: 'live', selectable: true },
    { sessionId: 'sess-2', sessionLabel: '会话二', availability: 'live', selectable: true },
  ] },
  { workspaceId: W2, registryId: 'reg-b', root: 'C:/synthetic/b', workspaceName: '第二工作区', sessions: [
    { sessionId: 'sess-3', sessionLabel: '会话三', availability: 'live', selectable: true },
  ] },
];

async function tempEnv() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-individuals-'));
  return { dir, viewsPath: path.join(dir, 'console-views.json'), legacyPath: path.join(dir, 'console-layouts.json') };
}

function serviceFor(env, options = {}) {
  return createConsoleViewService({
    viewsPath: env.viewsPath,
    legacyLayoutsPath: env.legacyPath,
    verifyTarget: options.verifyTarget ?? (async (target) => {
      const workspace = candidates.find((item) => item.workspaceId === target.workspaceId);
      if (!workspace) return { ok: false, failure: { reason: 'workspace-not-registered' } };
      if (target.sessionId) {
        const session = workspace.sessions.find((item) => item.sessionId === target.sessionId);
        if (!session) return { ok: false, failure: { reason: 'session-not-registered' } };
      }
      return {
        ok: true,
        verified: {
          workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName,
          sessionId: target.sessionId ?? null,
          sessionLabel: workspace.sessions.find((item) => item.sessionId === target.sessionId)?.sessionLabel ?? null,
        },
      };
    }),
    targetCatalog: options.targetCatalog ?? (async () => ({ ok: true, candidates, binding: null })),
    now: options.now ?? (() => Date.parse('2026-12-30T00:00:00Z')),
  });
}

test('4.17 Q619 migration step: schema 1 legacy records map unique owners, keep schema 1, and never guess conflicts', async () => {
  const env = await tempEnv();
  try {
    const legacyFish = fishIdForWorkspace(W);
    const secondFish = `fish_${'c'.repeat(32)}`;
    const viewId = `vw_${'1'.repeat(32)}`;
    const viewId2 = `vw_${'2'.repeat(32)}`;
    const legacyState = {
      schemaVersion: 1, directoryRevision: 4, nextViewNumber: 3,
      views: {
        [viewId]: {
          viewId, number: 1, fishId: legacyFish,
          target: { workspaceId: W, sessionId: 'sess-1' }, targetRevision: 1,
          label: '旧主鱼', color: 'blue', avatar: 'whale', emoji: null, order: 10,
          hidden: false, removedAt: null,
          layout: { initialized: true, selectedCardIds: ['today'], revision: 1, updatedAt: null, clearedAt: null, restoredLegacyAt: null, options: { compact: false } },
          origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z',
        },
        [viewId2]: {
          viewId: viewId2, number: 2, fishId: secondFish,
          target: { workspaceId: W, sessionId: 'sess-1' }, targetRevision: 1,
          label: '归属冲突', color: null, avatar: null, emoji: null, order: 20,
          hidden: false, removedAt: null,
          layout: { initialized: true, selectedCardIds: [], revision: 1, updatedAt: null, clearedAt: null, restoredLegacyAt: null, options: { compact: false } },
          origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z',
        },
      },
      fish: {
        [legacyFish]: { fishId: legacyFish, workspaceId: W, workspaceNameHint: '合成工作区', label: '旧主鱼', color: 'blue', avatar: 'whale', emoji: null, addedAt: '2026-12-01T00:00:00.000Z' },
        [secondFish]: { fishId: secondFish, workspaceId: W, workspaceNameHint: '合成工作区', label: '归属冲突', color: null, avatar: null, emoji: null, addedAt: '2026-12-01T00:00:00.000Z' },
      },
      accesses: {},
      preferences: { lastSelectedViewId: viewId, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
      legacy: { initialized: true, imported: {} },
      proposals: [], displayGrants: [], operations: {},
    };
    await fsp.writeFile(env.viewsPath, `${JSON.stringify(legacyState, null, 2)}\n`, 'utf8');
    const originalBytes = await fsp.readFile(env.viewsPath, 'utf8');
    assert.equal(individualIdentityMigration.id, 'individual-identity-v1');
    assert.equal(individualIdentityMigration.idempotent, true);
    assert.deepEqual(individualIdentityMigration.declaredChanges, [
      { component: 'console-views', kind: 'changed' },
      { component: 'console-views', kind: 'added' },
    ]);
    const migrated = runIndividualIdentityMigration({ dataRoot: env.dir, now: Date.parse('2026-12-30T00:00:00Z') });
    assert.equal(migrated.ok, true);
    assert.equal(migrated.changed, true);
    assert.equal(migrated.pending, 1);
    const migratedBytes = await fsp.readFile(env.viewsPath, 'utf8');
    assert.notEqual(migratedBytes, originalBytes);
    // A retry after a completed write is a no-op and never rewrites bytes.
    const retry = runIndividualIdentityMigration({ dataRoot: env.dir, now: Date.parse('2026-12-30T00:01:00Z') });
    assert.equal(retry.ok, true);
    assert.equal(retry.changed, false);
    assert.equal(await fsp.readFile(env.viewsPath, 'utf8'), migratedBytes);
    const svc = serviceFor(env);
    const first = await svc.catalog();
    assert.equal(first.ok, true);
    assert.equal(first.individualMigration.version, 1);
    // Same channel key attributed to two different fish by legacy records -> nothing is guessed.
    const conflicts = first.individualMigration.pending.filter((item) => item.kind === 'channel-conflict');
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].channelKey, `${W}|sess-1`);
    assert.deepEqual([...conflicts[0].individualIds].sort(), [legacyFish, secondFish].sort());
    assert.equal(first.channels.length, 0);
    const persisted = JSON.parse(await fsp.readFile(env.viewsPath, 'utf8'));
    assert.equal(persisted.schemaVersion, CONSOLE_VIEW_SCHEMA_VERSION);
    assert.equal(CONSOLE_VIEW_SCHEMA_VERSION, 1, 'console-views.json keeps schema 1 so 4.16.1 can still read it');
    assert.equal(persisted.directoryRevision, 4, 'the migration step must not bump the view directory revision');
    assert.equal(persisted.views[viewId].label, '旧主鱼');
    assert.equal(persisted.views[viewId].fishId, legacyFish);
    assert.deepEqual(persisted.views[viewId].layout.selectedCardIds, ['today']);
    const afterBytes = await fsp.readFile(env.viewsPath, 'utf8');
    const again = await svc.catalog();
    assert.equal(again.ok, true);
    assert.equal(again.directoryRevision, 4, 'second read must not rewrite');
    assert.equal(await fsp.readFile(env.viewsPath, 'utf8'), afterBytes);
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});

test('4.17 migration: a unique legacy view becomes a channel; a recorded access session is not auto-bound', async () => {
  const env = await tempEnv();
  try {
    const legacyFish = fishIdForWorkspace(W);
    const viewId = `vw_${'3'.repeat(32)}`;
    await fsp.writeFile(env.viewsPath, `${JSON.stringify({
      schemaVersion: 1, directoryRevision: 2, nextViewNumber: 2,
      views: {
        [viewId]: {
          viewId, number: 1, fishId: legacyFish,
          target: { workspaceId: W, sessionId: 'sess-1' }, targetRevision: 1,
          label: '旧主鱼', color: null, avatar: null, emoji: null, order: 10,
          hidden: false, removedAt: null,
          layout: { initialized: true, selectedCardIds: ['today'], revision: 1, updatedAt: null, clearedAt: null, restoredLegacyAt: null, options: { compact: false } },
          origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z',
        },
      },
      fish: {
        [legacyFish]: { fishId: legacyFish, workspaceId: W, workspaceNameHint: '合成工作区', label: '旧主鱼', color: null, avatar: null, emoji: null, addedAt: '2026-12-01T00:00:00.000Z' },
      },
      accesses: {
        [W]: { accessId: `acc_${'a'.repeat(24)}`, fishId: legacyFish, workspaceId: W, firstAccessedAt: '2026-12-01T00:00:00.000Z', lastAccessedAt: '2026-12-01T00:00:00.000Z', sessions: ['sess-2'] },
      },
      preferences: { lastSelectedViewId: viewId, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
      legacy: { initialized: true, imported: {} },
      proposals: [], displayGrants: [], operations: {},
    }, null, 2)}\n`, 'utf8');
    const migrated = runIndividualIdentityMigration({ dataRoot: env.dir });
    assert.equal(migrated.ok, true);
    assert.equal(migrated.changed, true);
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    assert.equal(cat.ok, true);
    assert.equal(cat.individualMigration.pending.length, 0);
    assert.equal(cat.individualMigration.version, 1);
    assert.equal(cat.channels.length, 1);
    for (const channel of cat.channels) {
      assert.equal(channel.individualId, legacyFish);
      assert.equal(channel.status, 'active');
    }
    assert.deepEqual(cat.channels.map((channel) => `${channel.workspaceId}|${channel.sessionId}`).sort(), [`${W}|sess-1`]);
    assert.equal(cat.channels.some((channel) => channel.sessionId === 'sess-2'), false,
      'an access record is not an explicit binding decision');
    assert.equal(cat.views[0].fishId, legacyFish);
    assert.equal(cat.views[0].individualId, legacyFish);
    assert.equal(JSON.parse(await fsp.readFile(env.viewsPath, 'utf8')).individualMigration.version, 1);
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});

test('4.17 V02: two individuals in one workspace keep stable ids, config and independent views across restart', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const fish = await svc.createIndividual({ label: '鱼鱼', color: 'blue', avatar: 'whale' });
    assert.equal(fish.ok, true);
    const whale = await svc.createIndividual({ label: '鲸鲸', color: 'teal', avatar: 'wave' });
    assert.equal(whale.ok, true);
    assert.notEqual(fish.individual.individualId, whale.individual.individualId);
    const renamed = await svc.setIndividualDisplay({ individualId: fish.individual.individualId, label: '鱼鱼改名' });
    assert.equal(renamed.individual.label, '鱼鱼改名');

    const bind1 = await svc.bindChannelPreview({ individualId: fish.individual.individualId, target: { workspaceId: W, sessionId: 'sess-1' } });
    assert.equal(bind1.ok, true);
    assert.equal(bind1.conflict, false);
    assert.equal((await svc.bindChannelApply({ previewId: bind1.previewId })).ok, true);
    const bind2 = await svc.bindChannelPreview({ individualId: whale.individual.individualId, target: { workspaceId: W, sessionId: 'sess-2' } });
    assert.equal((await svc.bindChannelApply({ previewId: bind2.previewId })).ok, true);

    const view1 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-1' } });
    const view2 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-2' } });
    assert.equal(view1.ok, true);
    assert.equal(view2.ok, true);
    assert.equal(view1.view.fishId, fish.individual.individualId);
    assert.equal(view2.view.fishId, whale.individual.individualId);
    assert.equal(view1.view.individualId, fish.individual.individualId);
    assert.deepEqual(view1.view.display.label, '鱼鱼改名');

    // Changing presentation order must not move data ownership.
    const moved = await svc.moveView({ viewId: view2.view.viewId, direction: 'up' });
    assert.equal(moved.ok, true);
    const cat = await svc.catalog();
    assert.equal(cat.views.find((view) => view.viewId === view1.view.viewId).fishId, fish.individual.individualId);
    assert.equal(cat.views.find((view) => view.viewId === view2.view.viewId).fishId, whale.individual.individualId);
    assert.equal(cat.individuals.length, 2);

    const restarted = serviceFor(env);
    const after = await restarted.catalog();
    assert.equal(after.ok, true);
    const byId = new Map(after.individuals.map((item) => [item.individualId, item]));
    assert.equal(byId.get(fish.individual.individualId).label, '鱼鱼改名');
    assert.equal(byId.get(whale.individual.individualId).label, '鲸鲸');
    assert.equal(after.views.find((view) => view.viewId === view1.view.viewId).fishId, fish.individual.individualId);
    assert.equal(after.views.find((view) => view.viewId === view2.view.viewId).fishId, whale.individual.individualId);
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});

test('4.17 V03: one individual uses two channels; unbinding one leaves the other working and records kept', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const fish = await svc.createIndividual({ label: '共用鱼' });
    const id = fish.individual.individualId;
    for (const sessionId of ['sess-1', 'sess-2']) {
      const preview = await svc.bindChannelPreview({ individualId: id, target: { workspaceId: W, sessionId } });
      assert.equal((await svc.bindChannelApply({ previewId: preview.previewId })).ok, true);
    }
    const v1 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-1' } });
    const v2 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-2' }, sameFishConfirmed: true });
    assert.equal(v1.view.fishId, id);
    assert.equal(v2.view.fishId, id);
    // Two views of the same individual do not create a second task.
    assert.equal(v1.view.viewId !== v2.view.viewId, true);

    const unbound = await svc.unbindChannel({ workspaceId: W, sessionId: 'sess-1' });
    assert.equal(unbound.ok, true);
    assert.equal(unbound.channel.status, 'unbound');
    assert.equal(unbound.dataDeleted, false);
    const cat = await svc.catalog();
    const ch1 = cat.channels.find((channel) => channel.sessionId === 'sess-1');
    const ch2 = cat.channels.find((channel) => channel.sessionId === 'sess-2');
    assert.equal(ch1.status, 'unbound');
    assert.equal(ch2.status, 'active');
    assert.equal(ch2.individualId, id);
    assert.equal(cat.views.find((view) => view.viewId === v1.view.viewId).fishId, id, 'unbind keeps the view and its records');
    assert.equal(cat.views.find((view) => view.viewId === v2.view.viewId).fishId, id);
    // The remaining channel still resolves new views to the individual.
    const v3 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-2' }, sameFishConfirmed: true });
    assert.equal(v3.view.fishId, id);
    // Unbinding twice is idempotent.
    const twice = await svc.unbindChannel({ workspaceId: W, sessionId: 'sess-1' });
    assert.equal(twice.ok, true);
    assert.equal(twice.changed, false);
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});

test('4.17 V03: reassigning a bound channel requires explicit confirmation and updates only that channel views', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const first = (await svc.createIndividual({ label: '甲鱼' })).individual.individualId;
    const second = (await svc.createIndividual({ label: '乙鱼' })).individual.individualId;
    const b1 = await svc.bindChannelPreview({ individualId: first, target: { workspaceId: W, sessionId: 'sess-1' } });
    await svc.bindChannelApply({ previewId: b1.previewId });
    const v1 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-1' } });
    assert.equal(v1.view.fishId, first);

    const preview = await svc.bindChannelPreview({ individualId: second, target: { workspaceId: W, sessionId: 'sess-1' } });
    assert.equal(preview.ok, true);
    assert.equal(preview.conflict, true);
    assert.equal(preview.requiresReassignConfirmation, true);
    const refused = await svc.bindChannelApply({ previewId: preview.previewId });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'channel-bound-to-other-individual');
    assert.equal((await svc.catalog()).channels[0].individualId, first, 'refused apply must not change the binding');
    const previewAgain = await svc.bindChannelPreview({ individualId: second, target: { workspaceId: W, sessionId: 'sess-1' } });
    const applied = await svc.bindChannelApply({ previewId: previewAgain.previewId, reassignConfirmed: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.channel.individualId, second);
    assert.equal(applied.viewsUpdated, 1);
    assert.equal(applied.previous.individualId, first);
    const cat = await svc.catalog();
    assert.equal(cat.views.find((view) => view.viewId === v1.view.viewId).fishId, second);
    assert.equal(cat.channels[0].previousBindings.length, 1);
    assert.equal(cat.channels[0].previousBindings[0].individualId, first);
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});

test('4.17 V02/V03: duplicate detection and fish-scoped display follow the channel individual', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const a = (await svc.createIndividual({ label: '甲' })).individual.individualId;
    const b = (await svc.createIndividual({ label: '乙' })).individual.individualId;
    const p1 = await svc.bindChannelPreview({ individualId: a, target: { workspaceId: W, sessionId: 'sess-1' } });
    await svc.bindChannelApply({ previewId: p1.previewId });
    const p2 = await svc.bindChannelPreview({ individualId: b, target: { workspaceId: W, sessionId: 'sess-2' } });
    await svc.bindChannelApply({ previewId: p2.previewId });
    const v1 = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-1' } });
    await svc.setDisplay({ viewId: v1.view.viewId, scope: 'fish', fields: { label: '甲的新名' } });
    const inspect = await svc.inspectTarget({ target: { workspaceId: W, sessionId: 'sess-2' } });
    assert.equal(inspect.ok, true);
    assert.equal(inspect.fishId, b);
    assert.equal(inspect.duplicate, false, 'another individual in the same workspace is not a duplicate');
    assert.equal(inspect.existingViews.length, 0);
    const inspectSame = await svc.inspectTarget({ target: { workspaceId: W, sessionId: 'sess-1' } });
    assert.equal(inspectSame.duplicate, true);
    assert.equal(inspectSame.fishId, a);
    const forced = await svc.addView({ target: { workspaceId: W, sessionId: 'sess-2' }, individualId: a, sameFishConfirmed: true });
    assert.equal(forced.ok, true);
    assert.equal(forced.view.fishId, a, 'an explicit individual wins for that view only');
    const cat = await svc.catalog();
    assert.equal(cat.individuals.find((item) => item.individualId === a).label, '甲的新名');
    assert.equal(cat.individuals.find((item) => item.individualId === b).label, '乙');
  } finally { await fsp.rm(env.dir, { recursive: true, force: true }); }
});
