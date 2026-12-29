import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createUpgradeService } from '../src/host/upgrade-service.js';
import { DATA_COMPONENTS } from '../src/host/data-layout.js';

const FIXED_NOW = Date.parse('2026-12-30T00:00:00.000Z');
const WORKSPACE_ID = `ws_${'a'.repeat(32)}`;
const REGISTRY_ID = '11111111-1111-4111-8111-111111111111';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

async function tempRoot(t, prefix = 'soulheart-q619-') {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  return root;
}

function writeJson(root, relative, value) {
  const file = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

function writeRaw(root, relative, text) {
  const file = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function treeFingerprint(root) {
  const out = {};
  if (!fs.existsSync(root)) return out;
  const walk = (directory, relative = '') => {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute, child);
      else if (entry.isFile()) {
        const stat = fs.statSync(absolute);
        out[child] = {
          bytes: stat.size,
          mtimeMs: stat.mtimeMs,
          sha256: sha256(fs.readFileSync(absolute)),
        };
      }
    }
  };
  walk(root);
  return out;
}

function createSqlite(relativeOrAbsolute, statements, { wal = false } = {}) {
  const file = path.isAbsolute(relativeOrAbsolute) ? relativeOrAbsolute : relativeOrAbsolute;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    if (wal) db.exec('PRAGMA journal_mode=WAL;');
    db.exec(statements);
  } finally {
    db.close();
  }
  return file;
}

function seedSqliteStores(root, { h416 = false } = {}) {
  createSqlite(path.join(root, 'h-memory', 'h-memory.sqlite'), `
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO meta(key,value) VALUES ('schema_version','1'),('db_id','db_synthetic'),('created_at','2026-12-01T00:00:00.000Z');
    CREATE TABLE memories (id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, content TEXT NOT NULL, subject_kind TEXT, origin_kind TEXT, audience TEXT, recall_weight REAL, locked INTEGER, archived_at TEXT);
    INSERT INTO memories VALUES ('h1','${WORKSPACE_ID}','旧记忆','user','imported','["owner"]',0.5,0,NULL);
    CREATE TABLE grants (id TEXT PRIMARY KEY, memory_id TEXT, audience TEXT, status TEXT);
    INSERT INTO grants VALUES ('g1','h1','owner','active');
    CREATE TABLE tombstones (id TEXT PRIMARY KEY, scope_id TEXT, content_hash TEXT);
    INSERT INTO tombstones VALUES ('t1','${WORKSPACE_ID}','hash-1');
    CREATE TABLE identity_bindings (workspace_id TEXT, role TEXT, person_id TEXT, confirmed_by TEXT, confirmed_at TEXT, PRIMARY KEY(workspace_id, role));
    INSERT INTO identity_bindings VALUES ('${WORKSPACE_ID}','owner','person_1','owner','2026-12-01T00:00:00.000Z');
    ${h416 ? `
      CREATE TABLE h416_preauth (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, action TEXT NOT NULL, target_provider TEXT NOT NULL, expires_at TEXT, issued_by TEXT NOT NULL, issued_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', note TEXT);
      INSERT INTO h416_preauth(id,workspace_id,action,target_provider,issued_by,issued_at,status) VALUES ('p1','${WORKSPACE_ID}','memory-read','dsh-memory-engine','owner','2026-12-01T00:00:00.000Z','active');
      INSERT INTO meta(key,value) VALUES ('h416_schema_version','1');
    ` : ''}
  `);
  createSqlite(path.join(root, 'j-knowledge', 'j-knowledge.sqlite'), `
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO meta(key,value) VALUES ('schema_version','1');
    CREATE TABLE j_sources (id TEXT PRIMARY KEY, title TEXT);
    INSERT INTO j_sources VALUES ('js1','旧知识来源');
    CREATE TABLE j_grants (id TEXT PRIMARY KEY, status TEXT);
    INSERT INTO j_grants VALUES ('jg1','active');
    CREATE TABLE j_tombstones (id TEXT PRIMARY KEY);
    INSERT INTO j_tombstones VALUES ('jt1');
  `);
}

function seedLegacyData(root, { views = false, h416 = false } = {}) {
  writeJson(root, 'config.json', { schemaVersion: 1 });
  writeJson(root, 'a-routine.json', {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [],
  });
  writeJson(root, 'a-heartbeat-ledger.json', {
    version: 1, label: 'a-heartbeat', nextActivation: 2, nextTask: 1, nextCallback: 1,
    nextAuthorizationVersion: 2,
    activations: {
      'a3-activation-1': {
        activationId: 'a3-activation-1', hostIdentity: 'host-1', configIdentity: 'cfg-1',
        ledgerIdentity: 'ledger-1', authorizationVersion: 1, status: 'active',
        createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
      },
    },
    currentActivationId: 'a3-activation-1', tasks: {}, callbacks: {}, periods: {},
    sinkEvents: [], counters: { simulatedSinkCalls: 0, sinkClaims: 0, blocked: 0, missed: 0 }, audit: [],
  });
  writeJson(root, 'a-heartbeat-host-context.json', {
    version: 1, hostId: 'host-1',
    configs: { 'cfg-1': { configIdentity: 'cfg-1' } },
    activations: {
      'a3-activation-1': {
        activationId: 'a3-activation-1', hostIdentity: 'host-1', configIdentity: 'cfg-1',
        ledgerIdentity: 'ledger-1', authorizationVersion: 1, status: 'active',
      },
    },
    revoked: {},
  });
  writeJson(root, 'a-heartbeat-dynamic.json', {
    version: 1, revision: 0, plan: null, previous: null, lastSchedule: null,
    oneShot: null, lastOneShot: null, history: [],
  });
  writeJson(root, 'console-layouts.json', {
    schemaVersion: 1,
    scopes: {
      cl_legacy: {
        selectedCardIds: ['rhythm', 'today'], revision: 2,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    },
  });
  writeJson(root, 'workspace-bindings.json', {
    version: 1, defaultRegistryId: REGISTRY_ID,
    workspaces: { [REGISTRY_ID]: { id: WORKSPACE_ID, root: '/synthetic/workspace' } },
  });
  writeJson(root, 'workspace-selection.json', {
    schemaVersion: 1, revision: 1, workspaceId: WORKSPACE_ID, sessionId: 'session-1',
  });
  writeJson(root, 'persona/persona-state.json', {
    schemaVersion: 1, revision: 1, updatedAt: null,
    sources: [{ id: 'src_1', key: 'voice', label: '声音', text: '旧人设文本', scope: 'global', priority: 100, locked: false }],
    preferences: [{ id: 'pref_1', text: '旧偏好', scope: 'global' }], history: [],
  });
  writeJson(root, `c-mood/${WORKSPACE_ID}/c-user-mood.json`, {
    schema_version: 1, kind: 'c-user-mood', subject: 'user',
    workspace: { id: WORKSPACE_ID, root: '/synthetic/workspace' }, revision: 1, settings: null,
    records: [{ id: 'm1', occurred_date: '2026-12-01', text: '旧心情', status: 'active', revisions: [] }],
  });
  writeJson(root, `c-mood/${WORKSPACE_ID}/c-agent-state.json`, {
    schema_version: 1, kind: 'c-agent-state', subject: 'agent',
    workspace: { id: WORKSPACE_ID, root: '/synthetic/workspace' }, revision: 2, enabled: true,
    events: [{ id: 'e1', summary: '旧事件', appraisal: 'ok', impact: { valence: 1, energy: 0, tension: 0 }, at: '2026-12-01T00:00:00.000Z' }],
    settings: { baseline: { valence: 50, energy: 50, tension: 50 }, impactScale: 1, halfLifeMinutes: 720 },
    revisions: [],
  });
  writeJson(root, 'f-diary.json', {
    schemaVersion: 1, revision: 3,
    entries: [{
      id: 'f1', workspaceId: WORKSPACE_ID, sessionId: 'session-1', kind: 'diary',
      perspective: 'observation', body: '旧日记', audience: ['owner'], audienceState: 'verified',
      createdAt: '2026-12-01T00:00:00.000Z', revision: 1,
    }],
    revokedAudiences: [], revocations: [], timedReviews: [], deletedIds: ['f-deleted'],
  });
  writeJson(root, 'f-diary.json.revocation-guard.json', {
    schemaVersion: 1,
    revocations: [{ workspaceId: WORKSPACE_ID, sessionId: 'session-1', audience: 'private' }],
  });
  writeJson(root, 'f-autonomy.json', {
    schemaVersion: 1, revision: 1, policy: null,
    authorization: { status: 'paused', version: 2, updatedAtUtcMs: 5 },
    budget: { dayKey: null, calls: 0, tokens: 0, costMicros: 0, timeMs: 0, accountingPending: false },
    due: null, pending: null, restUntilUtcMs: 0, decisions: [], wishes: [],
  });
  writeJson(root, 'g-proactive.json', {
    schemaVersion: 1, revision: 1,
    policies: {
      [`${WORKSPACE_ID}/session-1`]: { authorization: { status: 'paused', version: 3 }, sources: { dates: false } },
    },
    reminders: [], reservations: [], events: [], usage: {}, terminalDecisions: [],
  });
  writeJson(root, 'g-contact.json', {
    schemaVersion: 1, revision: 1, policies: {}, candidates: [], localReminders: [],
    decisions: [], usage: {},
  });
  writeJson(root, 'g-evaluation.json', { schemaVersion: 1, revision: 0 });
  writeJson(root, 'g-ordinary-arbiter.json', { schemaVersion: 1, revision: 0 });
  writeJson(root, 'autonomous-life.json', {
    schemaVersion: 1, revision: 1, configured: false,
    authorization: { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null },
    policy: null, ledger: [], seenEventIds: [], pendingShares: [], drafts: [], dreams: [],
    wishes: [], lastLearning: null, lastChange: null, permissionRevocations: {},
  });
  writeJson(root, 'continuity-state.json', {
    schemaVersion: 1, storeId: 'cstore_synthetic', revision: 1, updatedAt: null,
    individuals: [], baselines: [], growthCandidates: [], snapshots: [], adaptations: [],
    marks: [], comparisons: [], tombstones: [], audit: [],
  });
  writeJson(root, 'integration-state.json', {
    schemaVersion: 1, revision: 0, updatedAt: null, onboarding: { byWorkspace: {} },
    plans: [], feedback: { events: [], suggestions: [], muted: [] },
    exit: { status: 'active', startedAt: null, completedAt: null, results: [], retryable: false },
  });
  if (views) {
    const viewId = `vw_${'1'.repeat(32)}`;
    const fishId = `fish_${'a'.repeat(16)}`;
    writeJson(root, 'console-views.json', {
      schemaVersion: 1, directoryRevision: 2, nextViewNumber: 2,
      views: {
        [viewId]: {
          viewId, number: 1, fishId,
          target: { workspaceId: WORKSPACE_ID, sessionId: 'session-1' }, targetRevision: 1,
          label: '主鱼', color: 'blue', avatar: 'whale', emoji: null, order: 10,
          hidden: false, removedAt: null,
          layout: {
            initialized: true, selectedCardIds: ['rhythm', 'today'], revision: 2,
            updatedAt: '2026-12-01T00:00:00.000Z', clearedAt: null, restoredLegacyAt: null,
            options: { compact: false },
          },
          origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z',
        },
      },
      fish: {
        [fishId]: {
          fishId, workspaceId: WORKSPACE_ID, workspaceNameHint: '合成工作区',
          label: '主鱼', color: 'blue', avatar: 'whale', emoji: null, addedAt: '2026-12-01T00:00:00.000Z',
        },
      },
      accesses: {},
      preferences: { lastSelectedViewId: viewId, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
      legacy: { initialized: true, imported: {} },
      proposals: [], displayGrants: [], operations: {},
    });
  }
  seedSqliteStores(root, { h416 });
}

function markerFor(root, version, generation = 1) {
  return {
    schemaVersion: 1,
    installationId: 'inst_synthetic',
    dataRoot: fs.realpathSync.native(root),
    profile: { name: 'test', dir: null, dshHome: null },
    packageName: 'dsh-whale-soulheart',
    packageVersion: version,
    firstRecordedAt: '2026-11-01T00:00:00.000Z',
    recordedAt: '2026-11-01T00:00:00.000Z',
    lastSeenVersion: version,
    previousVersion: null,
    previousVersionStatus: 'none',
    generation,
    lastUpgradeId: null,
    lastSnapshotId: null,
    lastJournalId: null,
  };
}

function writeMarker(root, marker) {
  fs.writeFileSync(path.join(root, 'installation.json'), `${JSON.stringify(marker, null, 2)}\n`, 'utf8');
}

function serviceFor(root, overrides = {}) {
  return createUpgradeService({
    dataRoot: root,
    settingsPath: path.join(root, 'config.json'),
    packageMetadata: { name: 'dsh-whale-soulheart', version: '4.16.1' },
    profile: { name: 'test', dir: path.join(root, 'profile'), dshHome: path.dirname(root) },
    now: () => FIXED_NOW,
    ...overrides,
  });
}

function assertFilesUnchanged(before, root) {
  for (const [relative, info] of Object.entries(before)) {
    const absolute = path.join(root, ...relative.split('/'));
    assert.equal(fs.existsSync(absolute), true, `missing ${relative}`);
    assert.equal(sha256(fs.readFileSync(absolute)), info.sha256, `changed ${relative}`);
  }
}

test('Q619 preflight: unmarked 4.15-shaped data is explicitly unknown and read-only', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  const before = treeFingerprint(root);
  const service = serviceFor(root);

  const first = service.preflight();
  assert.equal(first.ok, true);
  assert.equal(first.phase, 'upgrade-pending');
  assert.equal(first.readOnly, true);
  assert.equal(first.oldVersion.status, 'unknown');
  assert.equal(first.oldVersion.version, null);
  assert.ok(first.oldVersion.basis.includes('installation-marker-missing'));
  assert.equal(first.oldVersion.features.consoleLayouts, true);
  assert.equal(first.oldVersion.features.consoleViews, false);
  assert.equal(first.features.hMemorySqlite, true);

  const second = service.preflight();
  assert.equal(second.phase, 'upgrade-pending');
  assert.deepEqual(treeFingerprint(root), before);
  assert.equal(fs.existsSync(path.join(root, 'installation.json')), false);
  assert.equal(fs.existsSync(path.join(root, 'upgrade')), false);
});

test('Q619 preflight: 4.16-shaped data stays unknown by version but its 4.16 tables are visible', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: true, h416: true });
  const service = serviceFor(root);

  const pre = service.preflight();
  assert.equal(pre.phase, 'upgrade-pending');
  assert.equal(pre.oldVersion.status, 'unknown');
  assert.equal(pre.oldVersion.version, null);
  assert.equal(pre.features.consoleViews, true);
  assert.equal(pre.features.hMemorySqlite, true);

  const snapshot = service.snapshot({ label: 'shape-probe' });
  assert.equal(snapshot.ok, true);
  const h = snapshot.manifest.components.find((component) => component.id === 'h-memory');
  assert.equal(h.projection.tables.h416_preauth, 1);
  assert.equal(h.projection.meta.h416_schema_version, '1');
  assert.equal(h.projection.integrity, 'ok');
  const db = new DatabaseSync(path.join(snapshot.snapshotPath, 'sqlite', 'h-memory', 'h-memory.sqlite'), { readOnly: true });
  try {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h416_preauth').get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 1);
  } finally {
    db.close();
  }
});

test('Q619 startup: unmarked old data is adopted, snapshotted, old bytes kept, second start is zero-write', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  const before = treeFingerprint(root);
  const service = serviceFor(root);

  const first = service.runStartup();
  assert.equal(first.ok, true);
  assert.equal(first.phase, 'adopted');
  assert.equal(first.oldVersion.status, 'unknown');
  assert.equal(first.legacyAdopted, true);
  assert.equal(first.display.zh, '已沿用原设置');
  assert.equal(first.dataFilesModifiedByModule, false);
  assert.equal(typeof first.snapshotId, 'string');
  assertFilesUnchanged(before, root);

  const marker = readJsonFile(path.join(root, 'installation.json'));
  assert.equal(marker.lastSeenVersion, '4.16.1');
  assert.equal(marker.previousVersion, null);
  assert.equal(marker.previousVersionStatus, 'unknown');
  assert.equal(marker.generation, 1);
  assert.equal(marker.packageVersion, '4.16.1');
  assert.equal(marker.profile.name, 'test');

  const journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.state, 'complete');
  assert.equal(journal.fromVersion, null);
  assert.equal(journal.fromVersionStatus, 'unknown');
  assert.equal(journal.verify.ok, true);
  assert.equal(journal.snapshotId, first.snapshotId);
  assert.deepEqual(journal.declaredChanges, []);

  const snapshotDir = path.join(root, 'upgrade', 'snapshots', first.snapshotId);
  const manifest = readJsonFile(path.join(snapshotDir, 'manifest.json'));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.package.version, '4.16.1');
  assert.equal(manifest.profile.name, 'test');
  assert.equal(manifest.createdAt, new Date(FIXED_NOW).toISOString());
  assert.equal(manifest.oldVersion.status, 'unknown');
  assert.equal(manifest.dataRoot, fs.realpathSync.native(root));
  assert.ok(manifest.files.length >= 8);
  for (const file of manifest.files.filter((item) => item.external !== true)) {
    const copy = path.join(snapshotDir, ...file.path.split('/'));
    assert.equal(sha256(fs.readFileSync(copy)), file.sha256, file.path);
    const source = path.join(root, ...file.path.replace(/^json\//, '').split('/'));
    assert.equal(sha256(fs.readFileSync(source)), file.sha256, `source ${file.path}`);
  }
  const cMood = manifest.components.find((component) => component.id === 'c-mood');
  assert.equal(cMood.projection.exists, true);
  assert.equal(Object.keys(cMood.projection.files).length, 2);
  for (const relative of Object.keys(cMood.projection.files)) {
    assert.ok(relative.startsWith(`${WORKSPACE_ID}/`), relative);
    assert.match(relative, /c-(user-mood|agent-state)\.json$/);
  }

  assert.equal(manifest.sqlite.length, 2);
  for (const entry of manifest.sqlite) {
    const snapDb = new DatabaseSync(path.join(snapshotDir, ...entry.path.split('/')), { readOnly: true });
    try {
      for (const [table, count] of Object.entries(entry.counts)) {
        assert.equal(snapDb.prepare(`SELECT COUNT(*) AS n FROM "${table.replace(/"/g, '""')}"`).get().n, count, `${entry.componentId}.${table}`);
      }
      assert.equal(snapDb.prepare('PRAGMA quick_check').get().quick_check, 'ok');
    } finally {
      snapDb.close();
    }
  }
  const h = manifest.components.find((component) => component.id === 'h-memory');
  assert.equal(h.projection.tables.memories, 1);
  assert.equal(h.projection.tables.grants, 1);
  assert.equal(h.projection.tables.tombstones, 1);
  assert.equal(h.projection.meta.schema_version, '1');

  const afterFirst = treeFingerprint(root);
  const second = service.runStartup();
  assert.equal(second.ok, true);
  assert.equal(second.phase, 'unchanged');
  assert.equal(second.changed, false);
  assert.equal(second.display.zh, '已沿用原设置');
  assert.deepEqual(treeFingerprint(root), afterFirst);

  const preAfter = service.preflight();
  assert.equal(preAfter.phase, 'unchanged');
  assert.equal(preAfter.oldVersion.status, 'known');
  assert.equal(preAfter.oldVersion.version, '4.16.1');

  const reconcile = service.reconcile({ snapshotId: first.snapshotId });
  assert.equal(reconcile.ok, true);
  assert.equal(reconcile.summary.changedEntries, 0);
  assert.equal(reconcile.summary.missingEntries, 0);
  assert.equal(reconcile.summary.authChanges, 0);
});

test('Q619 startup: known 4.15.0 marker upgrades to 4.16.1 and records the source version', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.15.0', 3));
  const service = serviceFor(root);

  const pre = service.preflight();
  assert.equal(pre.oldVersion.status, 'known');
  assert.equal(pre.oldVersion.version, '4.15.0');
  assert.equal(pre.versionComparison, 'upgrade');

  const result = service.runStartup();
  assert.equal(result.ok, true);
  assert.equal(result.phase, 'upgraded');
  assert.equal(result.oldVersion.version, '4.15.0');
  assert.equal(result.legacyAdopted, false);

  const marker = readJsonFile(path.join(root, 'installation.json'));
  assert.equal(marker.lastSeenVersion, '4.16.1');
  assert.equal(marker.previousVersion, '4.15.0');
  assert.equal(marker.previousVersionStatus, 'known');
  assert.equal(marker.generation, 4);
  assert.equal(marker.installationId, 'inst_synthetic');

  const journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.fromVersion, '4.15.0');
  assert.equal(journal.fromVersionStatus, 'known');
  assert.equal(journal.state, 'complete');
  const manifest = readJsonFile(path.join(root, 'upgrade', 'snapshots', result.snapshotId, 'manifest.json'));
  assert.equal(manifest.previousMarker.status, 'ok');
  assert.equal(manifest.oldVersion.version, '4.15.0');
  const status = service.status();
  assert.equal(status.package.version, '4.16.1');
  assert.equal(status.snapshots[0].oldVersion, '4.15.0');
});

test('Q619 startup: known 4.16.0 marker upgrades to 4.16.1 and keeps views plus H 4.16 tables', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: true, h416: true });
  writeMarker(root, markerFor(root, '4.16.0', 2));
  const before = treeFingerprint(root);
  const service = serviceFor(root);

  const result = service.runStartup();
  assert.equal(result.ok, true);
  assert.equal(result.phase, 'upgraded');
  assert.equal(result.oldVersion.version, '4.16.0');
  const { 'installation.json': _previousMarker, ...beforeData } = before;
  assertFilesUnchanged(beforeData, root);

  const manifest = readJsonFile(path.join(root, 'upgrade', 'snapshots', result.snapshotId, 'manifest.json'));
  const views = manifest.components.find((component) => component.id === 'console-views');
  assert.equal(views.projection.parse.ok, true);
  assert.equal(views.projection.counts.views, 1);
  assert.equal(views.projection.counts.fish, 1);
  const h = manifest.components.find((component) => component.id === 'h-memory');
  assert.equal(h.projection.tables.h416_preauth, 1);
  assert.equal(h.projection.meta.h416_schema_version, '1');

  const marker = readJsonFile(path.join(root, 'installation.json'));
  assert.equal(marker.previousVersion, '4.16.0');
  assert.equal(marker.generation, 3);
});

test('Q619 startup: fresh profile writes only a marker; a second start is zero-write', async (t) => {
  const root = await tempRoot(t);
  const service = serviceFor(root);
  const first = service.runStartup();
  assert.equal(first.ok, true);
  assert.equal(first.phase, 'fresh');
  assert.equal(first.changed, true);
  assert.equal(first.snapshotId, null);
  const marker = readJsonFile(path.join(root, 'installation.json'));
  assert.equal(marker.lastSeenVersion, '4.16.1');
  assert.equal(marker.previousVersionStatus, 'none');
  assert.equal(marker.generation, 1);
  assert.equal(fs.existsSync(path.join(root, 'upgrade', 'journal.json')), false);
  assert.equal(fs.existsSync(path.join(root, 'upgrade', 'snapshots')), false);

  const before = treeFingerprint(root);
  const second = service.runStartup();
  assert.equal(second.ok, true);
  assert.equal(second.phase, 'unchanged');
  assert.equal(second.changed, false);
  assert.deepEqual(treeFingerprint(root), before);
});

test('Q619 safety: a newer recorded version blocks automatic downgrade without writing', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.16.2', 2));
  const before = treeFingerprint(root);
  const service = serviceFor(root);

  const pre = service.preflight();
  assert.equal(pre.ok, false);
  assert.equal(pre.phase, 'blocked');
  assert.ok(pre.issues.some((issue) => issue.code === 'downgrade-not-automatic'));
  const result = service.runStartup();
  assert.equal(result.ok, false);
  assert.equal(result.phase, 'blocked');
  assert.deepEqual(treeFingerprint(root), before);
});

test('Q619 startup: failed migration leaves a recoverable journal and marker untouched; fixed retry succeeds', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.16.0', 2));
  const before = treeFingerprint(root);
  const service = serviceFor(root);
  let failedCalls = 0;
  const failing = {
    id: 'm1',
    apply() {
      failedCalls += 1;
      throw Object.assign(new Error('synthetic migration failure'), { code: 'synthetic-failure' });
    },
  };

  const first = service.runStartup({ migrations: [failing] });
  assert.equal(first.ok, false);
  assert.equal(first.phase, 'failed');
  assert.equal(first.error.code, 'synthetic-failure');
  assert.equal(first.error.step, 'm1');
  assert.equal(failedCalls, 1);
  assertFilesUnchanged(before, root);
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.0');
  let journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.state, 'failed');
  assert.equal(journal.steps.find((step) => step.id === 'm1').status, 'failed');
  assert.equal(fs.existsSync(path.join(root, 'upgrade', 'snapshots', first.snapshotId, 'manifest.json')), true);

  let fixedCalls = 0;
  const fixed = { id: 'm1', apply() { fixedCalls += 1; } };
  const second = service.runStartup({ migrations: [fixed] });
  assert.equal(second.ok, true);
  assert.equal(second.phase, 'resumed');
  assert.equal(failedCalls, 1);
  assert.equal(fixedCalls, 1);
  assert.equal(second.snapshotId, first.snapshotId);
  journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.state, 'complete');
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.1');
});

test('Q619 startup: an interrupted migration that already changed data is blocked, never replayed or overwritten', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.16.0', 2));
  const service = serviceFor(root);
  let calls = 0;
  const mutating = {
    id: 'm-mutate',
    apply() {
      calls += 1;
      writeJson(root, 'console-views.json', {
        schemaVersion: 1, directoryRevision: 1, nextViewNumber: 1,
        views: {}, fish: {}, accesses: {},
        preferences: { lastSelectedViewId: null, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
        legacy: { initialized: false, imported: {} }, proposals: [], displayGrants: [], operations: {},
      });
      throw Object.assign(new Error('partial write then failure'), { code: 'partial-failure' });
    },
  };

  const first = service.runStartup({ migrations: [mutating] });
  assert.equal(first.ok, false);
  assert.equal(first.error.code, 'partial-failure');
  assert.equal(calls, 1);
  const changedText = fs.readFileSync(path.join(root, 'console-views.json'), 'utf8');

  const second = service.runStartup({ migrations: [mutating] });
  assert.equal(second.ok, false);
  assert.equal(second.error.code, 'interrupted-migration-needs-review');
  assert.equal(second.error.step, 'm-mutate');
  assert.equal(calls, 1, 'the interrupted step must not be replayed');
  assert.equal(fs.readFileSync(path.join(root, 'console-views.json'), 'utf8'), changedText,
    'new-version data must not be overwritten by the old snapshot');
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.0');
});

test('Q619 startup: marker write failure after verification resumes without re-running migrations', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.16.0', 2));
  const service = serviceFor(root);
  let applyCalls = 0;
  let failMarker = true;
  const step = { id: 'm-pass', apply() { applyCalls += 1; } };
  const atomicWrite = (target, text) => {
    if (failMarker && target.endsWith('installation.json')) throw new Error('injected marker failure');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  };

  const first = service.runStartup({ migrations: [step], atomicWrite });
  assert.equal(first.ok, false);
  assert.equal(first.phase, 'failed');
  assert.equal(first.error.code, 'marker-write-failed');
  assert.equal(first.error.step, 'marker');
  assert.equal(applyCalls, 1);
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.0');
  let journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.verify.ok, true);
  assert.equal(journal.state, 'failed');
  assert.equal(journal.steps.find((entry) => entry.id === 'marker').status, 'failed');

  failMarker = false;
  const second = service.runStartup({ migrations: [step], atomicWrite });
  assert.equal(second.ok, true);
  assert.equal(second.phase, 'resumed');
  assert.equal(applyCalls, 1, 'verified migrations must not run again');
  assert.equal(second.snapshotId, first.snapshotId);
  journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.state, 'complete');
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.1');
});

test('Q619 safety: a tampered snapshot manifest blocks a verified resume instead of completing', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeMarker(root, markerFor(root, '4.16.0', 2));
  const service = serviceFor(root);
  let failMarker = true;
  const atomicWrite = (target, text) => {
    if (failMarker && target.endsWith('installation.json')) throw new Error('injected marker failure');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  };
  const failed = service.runStartup({ atomicWrite });
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'marker-write-failed');
  const manifestPath = path.join(root, 'upgrade', 'snapshots', failed.snapshotId, 'manifest.json');
  const original = readJsonFile(manifestPath);
  fs.writeFileSync(manifestPath, `${JSON.stringify({ ...original, label: 'tampered' }, null, 2)}\n`, 'utf8');

  failMarker = false;
  const resumed = service.runStartup({ atomicWrite });
  assert.equal(resumed.ok, false);
  assert.equal(resumed.phase, 'blocked');
  assert.equal(resumed.error.code, 'snapshot-manifest-mismatch');
  assert.equal(readJsonFile(path.join(root, 'installation.json')).lastSeenVersion, '4.16.0');
});

test('Q619 reconcile: field, count, authorization and missing changes are visible (not hidden by a hash)', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: true, h416: true });
  const service = serviceFor(root);
  const startup = service.runStartup();
  assert.equal(startup.ok, true);

  const viewsPath = path.join(root, 'console-views.json');
  const views = readJsonFile(viewsPath);
  const firstViewId = Object.keys(views.views)[0];
  views.views[firstViewId].label = '改名的鱼';
  views.views[firstViewId].order = 99;
  views.views[firstViewId].hidden = true;
  views.views[`vw_${'2'.repeat(32)}`] = {
    ...views.views[firstViewId],
    viewId: `vw_${'2'.repeat(32)}`, number: 2, label: '第二个视图', order: 100,
    layout: { ...views.views[firstViewId].layout, selectedCardIds: ['today'] },
  };
  writeJson(root, 'console-views.json', views);

  const hostContextPath = path.join(root, 'a-heartbeat-host-context.json');
  const hostContext = readJsonFile(hostContextPath);
  hostContext.revoked['a3-activation-9'] = { activationId: 'a3-activation-9', at: '2026-12-30T00:00:00.000Z' };
  writeJson(root, 'a-heartbeat-host-context.json', hostContext);

  const diaryPath = path.join(root, 'f-diary.json');
  const diary = readJsonFile(diaryPath);
  diary.deletedIds = [];
  writeJson(root, 'f-diary.json', diary);

  const reconcile = service.reconcile({ snapshotId: startup.snapshotId });
  assert.equal(reconcile.ok, false);
  assert.equal(reconcile.readOnly, true);
  assert.ok(Array.isArray(reconcile.undeclaredChanges));
  assert.equal(reconcile.undeclaredChanges.length >= 1, true);

  const viewsResult = reconcile.components.find((component) => component.id === 'console-views');
  assert.equal(viewsResult.status, 'changed');
  const viewEntry = viewsResult.entries[0];
  assert.equal(viewEntry.status, 'changed');
  const changePaths = viewEntry.changes.map((change) => change.path);
  assert.ok(changePaths.some((entry) => entry.endsWith('.label')), 'label change is visible');
  assert.ok(changePaths.some((entry) => entry.endsWith('.hidden')), 'hidden change is visible');
  assert.ok(changePaths.some((entry) => entry.endsWith('.order')), 'order change is visible');
  assert.ok(viewEntry.countChanges.some((item) => item.key === 'views' && item.from === 1 && item.to === 2), 'count change is visible');
  assert.equal(viewEntry.declared, false);
  assert.equal(viewEntry.migrationClaim, 'not-claimed');

  const hostResult = reconcile.components.find((component) => component.id === 'a-heartbeat-host-context');
  assert.equal(hostResult.entries[0].authChanged, true);
  assert.ok(reconcile.authChanges.length >= 1, 'authorization change is visible');
  assert.ok(reconcile.unexpected.some((entry) => entry.code === 'authorization-changed'));

  const diaryResult = reconcile.components.find((component) => component.id === 'f-diary');
  assert.equal(diaryResult.status, 'changed');
  assert.ok(diaryResult.entries[0].changes.some((change) => change.path === 'deletedIds' || change.path.startsWith('deletedIds')),
    'deletedIds resurrection is visible');

  fs.unlinkSync(path.join(root, 'console-layouts.json'));
  const afterDelete = service.reconcile({ snapshotId: startup.snapshotId });
  assert.equal(afterDelete.ok, false);
  assert.ok(afterDelete.missingEntries.some((entry) => entry.componentId === 'console-layouts'));
  assert.equal(afterDelete.summary.missingEntries >= 1, true);
});

test('Q619 reconcile: added UI state is reported as unattributed, not falsely counted as migrated', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  const service = serviceFor(root);
  const startup = service.runStartup();
  assert.equal(startup.ok, true);
  assert.equal(startup.oldVersion.status, 'unknown');

  writeJson(root, 'console-views.json', {
    schemaVersion: 1, directoryRevision: 0, nextViewNumber: 1,
    views: {}, fish: {}, accesses: {},
    preferences: { lastSelectedViewId: null, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
    legacy: { initialized: false, imported: {} }, proposals: [], displayGrants: [], operations: {},
  });

  const reconcile = service.reconcile({ snapshotId: startup.snapshotId });
  assert.equal(reconcile.ok, false, 'unattributed added state is not silently accepted');
  assert.ok(reconcile.addedEntries.some((entry) => entry.componentId === 'console-views'));
  const added = reconcile.entries.find((entry) => entry.componentId === 'console-views');
  assert.equal(added.status, 'added');
  assert.equal(added.declared, false);
  assert.equal(added.migrationClaim, 'not-claimed');
  assert.ok(reconcile.unexpected.some((entry) => entry.code === 'unattributed-added'));
  assert.deepEqual(reconcile.migration.claimedEntries, []);
  assert.equal(reconcile.migration.declaredChangeCount, 0);
  assert.equal(reconcile.migration.unattributedChangeCount >= 1, true);
  const component = reconcile.components.find((entry) => entry.id === 'console-views');
  assert.equal(component.status, 'added');
  assert.equal(component.attribution, 'unattributed');
});

test('Q619 snapshot: SQLite snapshot includes committed WAL rows and matches source read-only counts', async (t) => {
  const root = await tempRoot(t);
  writeJson(root, 'config.json', { schemaVersion: 1 });
  const hFile = path.join(root, 'h-memory', 'h-memory.sqlite');
  fs.mkdirSync(path.dirname(hFile), { recursive: true });
  const writer = new DatabaseSync(hFile);
  try {
    writer.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta(key,value) VALUES ('schema_version','1');
      CREATE TABLE memories (id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, content TEXT NOT NULL);
      INSERT INTO memories VALUES ('h1','${WORKSPACE_ID}','a');
      INSERT INTO memories VALUES ('h2','${WORKSPACE_ID}','b');
    `);
    assert.equal(writer.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 2);
    assert.equal(fs.existsSync(`${hFile}-wal`), true, 'synthetic setup should have an uncheckpointed WAL');

    const service = serviceFor(root);
    const result = service.runStartup();
    assert.equal(result.ok, true);
    const manifest = readJsonFile(path.join(root, 'upgrade', 'snapshots', result.snapshotId, 'manifest.json'));
    const h = manifest.sqlite.find((entry) => entry.componentId === 'h-memory');
    assert.equal(h.counts.memories, 2);
    assert.equal(h.integrity, 'ok');
    const snapDb = new DatabaseSync(path.join(root, 'upgrade', 'snapshots', result.snapshotId, ...h.path.split('/')), { readOnly: true });
    try {
      assert.equal(snapDb.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 2);
      assert.equal(snapDb.prepare("SELECT COUNT(*) AS n FROM memories WHERE id IN ('h1','h2')").get().n, 2);
    } finally {
      snapDb.close();
    }
    assert.equal(writer.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 2);
  } finally {
    writer.close();
  }
});

test('Q619 safety: an empty existing SQLite file blocks without overwriting it or writing a marker', async (t) => {
  const root = await tempRoot(t);
  writeJson(root, 'config.json', { schemaVersion: 1 });
  const emptySqlite = path.join(root, 'h-memory', 'h-memory.sqlite');
  fs.mkdirSync(path.dirname(emptySqlite), { recursive: true });
  fs.writeFileSync(emptySqlite, Buffer.alloc(0));
  const service = serviceFor(root);
  const result = service.runStartup();
  assert.equal(result.ok, false);
  assert.equal(result.phase, 'failed');
  assert.equal(result.error.code, 'sqlite-database-empty-or-invalid');
  assert.equal(fs.existsSync(path.join(root, 'installation.json')), false);
  assert.equal(fs.statSync(emptySqlite).size, 0);
  const journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.state, 'failed');
  assert.equal(journal.steps.find((step) => step.id === 'snapshot').status, 'failed');
  const pre = service.preflight();
  assert.equal(pre.oldVersion.status, 'unknown');
  assert.equal(pre.phase, 'resume');
});

test('Q619 unknown: unparseable JSON is reported unknown while its bytes stay untouched', async (t) => {
  const root = await tempRoot(t);
  seedLegacyData(root, { views: false, h416: false });
  writeRaw(root, 'f-diary.json', '{this is not valid json');
  const beforeDiary = fs.readFileSync(path.join(root, 'f-diary.json'), 'utf8');
  const service = serviceFor(root);
  const result = service.runStartup();
  assert.equal(result.ok, true);
  assert.equal(result.phase, 'adopted');
  assert.equal(fs.readFileSync(path.join(root, 'f-diary.json'), 'utf8'), beforeDiary);
  const reconcile = service.reconcile({ snapshotId: result.snapshotId });
  assert.ok(reconcile.unknownEntries.some((entry) => entry.componentId === 'f-diary'));
  const diaryEntry = reconcile.entries.find((entry) => entry.componentId === 'f-diary');
  assert.equal(diaryEntry.status, 'unknown');
  assert.equal(diaryEntry.note, 'unparseable-unchanged');
  const journal = readJsonFile(path.join(root, 'upgrade', 'journal.json'));
  assert.equal(journal.verify.ok, true);
});

test('Q619 external: rhythm.json resolved from config.json is snapshotted with its hash and left untouched', async (t) => {
  const root = await tempRoot(t);
  const externalDir = await tempRoot(t, 'soulheart-q619-rhythm-');
  seedLegacyData(root, { views: false, h416: false });
  const rhythm = writeJson(externalDir, 'rhythm.json', {
    schema_version: 1, date: '2026-12-01', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-12-01T00:00:00.000Z', mood: '旧状态',
  });
  writeJson(root, 'config.json', { schemaVersion: 1, sourcePath: rhythm });
  const before = treeFingerprint(root);
  const beforeRhythm = sha256(fs.readFileSync(rhythm));
  const service = serviceFor(root);
  const result = service.runStartup();
  assert.equal(result.ok, true);
  assertFilesUnchanged(before, root);
  assert.equal(sha256(fs.readFileSync(rhythm)), beforeRhythm);

  const manifest = readJsonFile(path.join(root, 'upgrade', 'snapshots', result.snapshotId, 'manifest.json'));
  const rhythmComponent = manifest.components.find((component) => component.id === 'rhythm');
  assert.equal(rhythmComponent.exists, true);
  assert.equal(rhythmComponent.sourcePath, path.resolve(rhythm));
  assert.equal(rhythmComponent.projection.parse.ok, true);
  assert.equal(rhythmComponent.projection.schema.value, 1);
  const file = manifest.files.find((entry) => entry.componentId === 'rhythm');
  assert.equal(file.bytes, fs.statSync(rhythm).size);
  assert.equal(sha256(fs.readFileSync(path.join(root, 'upgrade', 'snapshots', result.snapshotId, ...file.path.split('/')))), beforeRhythm);
  assert.equal(service.reconcile({ snapshotId: result.snapshotId }).ok, true);
});

test('Q619 layout: declared components cover the Q619 groups and SQLite stores', () => {
  const groups = new Set(DATA_COMPONENTS.map((component) => component.group));
  for (const group of ['overview', 'A', 'C', 'I', 'B', 'D', 'E', 'F', 'G', 'H', 'J']) {
    assert.ok(groups.has(group), `missing group ${group}`);
  }
  const sqlite = DATA_COMPONENTS.filter((component) => component.kind === 'sqlite').map((component) => component.id);
  assert.deepEqual(sqlite.sort(), ['h-memory', 'j-knowledge']);
  assert.ok(DATA_COMPONENTS.some((component) => component.id === 'a-heartbeat-host-context' && component.authSelectors.includes('hostId')));
  assert.ok(DATA_COMPONENTS.some((component) => component.id === 'h-memory' && component.authTables.includes('grants')));
  const ids = DATA_COMPONENTS.map((component) => component.id);
  assert.equal(new Set(ids).size, ids.length);
});
