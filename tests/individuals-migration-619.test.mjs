import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createUpgradeService } from '../src/host/upgrade-service.js';
import { individualIdentityMigration, INDIVIDUAL_MIGRATION_ID } from '../src/host/individual-migration.js';
import { fishIdForWorkspace } from '../src/host/console-view-service.js';

const FIXED_NOW = Date.parse('2026-12-30T00:00:00.000Z');
const W = `ws_${'a'.repeat(32)}`;
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

async function tempRoot(t) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-ind-mig-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  return root;
}

function writeJson(root, relative, value) {
  const file = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

function fingerprint(root) {
  const out = {};
  const walk = (directory, relative = '') => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute, child);
      else if (entry.isFile()) out[child] = sha256(fs.readFileSync(absolute));
    }
  };
  walk(root);
  return out;
}

function seedLegacy(root) {
  writeJson(root, 'config.json', { schemaVersion: 1 });
  const fishId = fishIdForWorkspace(W);
  const viewId = `vw_${'1'.repeat(32)}`;
  const views = {
    schemaVersion: 1, directoryRevision: 3, nextViewNumber: 2,
    views: {
      [viewId]: {
        viewId, number: 1, fishId,
        target: { workspaceId: W, sessionId: 'sess-1' }, targetRevision: 1,
        label: '旧主鱼', color: 'blue', avatar: 'whale', emoji: null, order: 10,
        hidden: false, removedAt: null,
        layout: { initialized: true, selectedCardIds: ['today'], revision: 1, updatedAt: null, clearedAt: null, restoredLegacyAt: null, options: { compact: false } },
        origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z',
      },
    },
    fish: {
      [fishId]: { fishId, workspaceId: W, workspaceNameHint: '合成工作区', label: '旧主鱼', color: 'blue', avatar: 'whale', emoji: null, addedAt: '2026-12-01T00:00:00.000Z' },
    },
    accesses: {}, preferences: { lastSelectedViewId: viewId, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
    legacy: { initialized: true, imported: {} },
    proposals: [], displayGrants: [], operations: {},
  };
  writeJson(root, 'console-views.json', views);
  writeJson(root, 'installation.json', {
    schemaVersion: 1, installationId: 'inst_synthetic', dataRoot: fs.realpathSync.native(root),
    profile: { name: 'test', dir: null, dshHome: null }, packageName: 'dsh-whale-soulheart',
    packageVersion: '4.16.1', firstRecordedAt: '2026-11-01T00:00:00.000Z', recordedAt: '2026-11-01T00:00:00.000Z',
    lastSeenVersion: '4.16.1', previousVersion: null, previousVersionStatus: 'none', generation: 2,
    lastUpgradeId: null, lastSnapshotId: null, lastJournalId: null,
  });
}

function serviceFor(root, migrations = [individualIdentityMigration]) {
  return createUpgradeService({
    dataRoot: root,
    settingsPath: path.join(root, 'config.json'),
    packageMetadata: { name: 'dsh-whale-soulheart', version: '4.17.0' },
    profile: { name: 'test', dir: path.join(root, 'profile'), dshHome: path.dirname(root) },
    now: () => FIXED_NOW,
    migrations,
  });
}

test('4.17 Q619: identity migration runs as a journaled step after snapshot and passes verification', async (t) => {
  const root = await tempRoot(t);
  seedLegacy(root);
  const service = serviceFor(root);
  const result = service.runStartup();
  assert.equal(result.ok, true, JSON.stringify(result.error ?? null));
  assert.equal(result.phase, 'upgraded');
  assert.equal(result.oldVersion.version, '4.16.1');
  const journal = JSON.parse(fs.readFileSync(path.join(root, 'upgrade', 'journal.json'), 'utf8'));
  const step = journal.steps.find((item) => item.id === INDIVIDUAL_MIGRATION_ID);
  assert.ok(step, 'the identity migration must be a declared journal step');
  assert.equal(step.status, 'done');
  assert.equal(journal.verify.ok, true);
  assert.equal(journal.declaredChanges.some((item) => item.component === 'console-views'), true);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'upgrade', 'snapshots', result.snapshotId, 'manifest.json'), 'utf8'));
  const snapshotViews = manifest.components.find((component) => component.id === 'console-views');
  assert.equal(snapshotViews.projection.parse.ok, true);
  assert.equal(snapshotViews.projection.counts.views, 1);
  assert.equal(snapshotViews.projection.counts.channels, undefined, 'the pre-upgrade snapshot must not contain migration output');
  const views = JSON.parse(fs.readFileSync(path.join(root, 'console-views.json'), 'utf8'));
  assert.equal(views.schemaVersion, 1, 'schema stays 1 so 4.16.1 can read the file');
  assert.equal(views.views[Object.keys(views.views)[0]].label, '旧主鱼');
  assert.deepEqual(views.views[Object.keys(views.views)[0]].layout.selectedCardIds, ['today']);
  assert.equal(views.channels[`${W}|sess-1`].individualId, fishIdForWorkspace(W));
  assert.equal(views.individualMigration.version, 1);
  const marker = JSON.parse(fs.readFileSync(path.join(root, 'installation.json'), 'utf8'));
  assert.equal(marker.lastSeenVersion, '4.17.0');
  assert.equal(marker.previousVersion, '4.16.1');
});

test('4.17 Q619: a second startup is zero-write and the identity migration stays idempotent', async (t) => {
  const root = await tempRoot(t);
  seedLegacy(root);
  const service = serviceFor(root);
  assert.equal(service.runStartup().ok, true);
  const before = fingerprint(root);
  const second = service.runStartup();
  assert.equal(second.ok, true);
  assert.equal(second.phase, 'unchanged');
  assert.deepEqual(fingerprint(root), before);
  // Running the step directly again reports a no-op and keeps bytes.
  const direct = individualIdentityMigration.apply({ dataRoot: root, now: FIXED_NOW });
  assert.equal(direct.ok, true);
  assert.equal(direct.changed, false);
  assert.deepEqual(fingerprint(root), before);
});

test('4.17 Q619: a crash after the idempotent identity write can be retried without duplicate writes', async (t) => {
  const root = await tempRoot(t);
  seedLegacy(root);
  const crashing = {
    ...individualIdentityMigration,
    apply: (context) => {
      individualIdentityMigration.apply(context);
      const error = new Error('simulated crash after write');
      error.code = 'simulated-crash';
      throw error;
    },
  };
  const first = serviceFor(root, [crashing]).runStartup();
  assert.equal(first.ok, false);
  assert.equal(first.phase, 'failed');
  const afterCrash = JSON.parse(fs.readFileSync(path.join(root, 'console-views.json'), 'utf8'));
  assert.equal(afterCrash.individualMigration.version, 1, 'the write landed before the simulated crash');
  const markerAfterCrash = JSON.parse(fs.readFileSync(path.join(root, 'installation.json'), 'utf8'));
  assert.equal(markerAfterCrash.lastSeenVersion, '4.16.1', 'the marker must stay on the old version until verification');
  const crashJournal = JSON.parse(fs.readFileSync(path.join(root, 'upgrade', 'journal.json'), 'utf8'));
  assert.equal(crashJournal.steps.find((item) => item.id === INDIVIDUAL_MIGRATION_ID).status, 'failed');

  const retry = serviceFor(root).runStartup();
  assert.equal(retry.ok, true, JSON.stringify(retry.error ?? null));
  assert.equal(retry.phase, 'resumed');
  const journal = JSON.parse(fs.readFileSync(path.join(root, 'upgrade', 'journal.json'), 'utf8'));
  assert.equal(journal.steps.find((item) => item.id === INDIVIDUAL_MIGRATION_ID).status, 'done');
  assert.equal(journal.verify.ok, true);
  const finalViews = JSON.parse(fs.readFileSync(path.join(root, 'console-views.json'), 'utf8'));
  assert.equal(Object.keys(finalViews.channels).length, 1);
  assert.equal(finalViews.individualMigration.addedChannels, 1);
  const marker = JSON.parse(fs.readFileSync(path.join(root, 'installation.json'), 'utf8'));
  assert.equal(marker.lastSeenVersion, '4.17.0');
});

test('4.17 Q619: a non-idempotent interrupted migration that already changed data is still blocked', async (t) => {
  const root = await tempRoot(t);
  seedLegacy(root);
  const spec = {
    id: 'non-idempotent-test', idempotent: false,
    declaredChanges: [{ component: 'console-views', kind: 'changed' }],
    apply: (context) => { individualIdentityMigration.apply(context); throw Object.assign(new Error('crash'), { code: 'crash' }); },
  };
  assert.equal(serviceFor(root, [spec]).runStartup().ok, false);
  const retry = serviceFor(root, [spec]).runStartup();
  assert.equal(retry.ok, false);
  assert.equal(retry.phase, 'blocked');
  assert.equal(retry.error.code, 'interrupted-migration-needs-review');
});
