import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import {
  createPortableArchive, rebuildPortableArchive, validatePortableArchive,
} from '../src/host/h-memory-416-archive.js';
import { openHMemoryStore, H_MEMORY_STORAGE_VERSION } from '../src/host/h-memory-store.js';
import {
  H416_SCHEMA_VERSION, H416_ARCHIVE_SCHEMA_VERSION, H416_ARCHIVE_FORMAT, H419_ATTRIBUTION_VERSION,
  purgeHMemory416ForMemory,
} from '../src/host/h-memory-416-schema.js';
import {
  H_TARGET_ENV_FORMAT, H_OWNER_MAP_FORMAT,
} from '../src/host/h-memory-restore-plan.js';

const WS = 'ws_w2_preserved';
const PURPOSE = 'w2-preserved-purpose';
const FISH_A = 'fish_w2_pa';
const FISH_B = 'fish_w2_pb';
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const OWNER_SCOPE = { workspaceId: WS, sessionId: 'owner-view', contextAudience: 'owner' };

function binding(ownerId, sessionId) {
  return { ok: true, binding: { ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
    channelId: `ch-${sessionId}`, channelRevision: 1 } };
}
function resolutions() {
  return { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-w2-preserved-'));
  const map = resolutions();
  const source = createHMemoryService({
    dataDir: path.join(root, 'source'), now: () => NOW,
    resolveBinding: (sessionId) => map[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
  t.after(() => {
    try { source.close(); } catch { /* ignore */ }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  });
  const h = source.h416;
  assert.equal(h.setPolicy(OWNER_SCOPE, {
    discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
    contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
  }).ok, true);
  for (const sessionId of ['session-a', 'session-b']) {
    assert.equal(source.grant(OWNER_SCOPE, {
      subjectId: `agent:${sessionId}`, actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
    }).ok, true);
  }
  const propose = (sessionId, content, evidence) => {
    const created = h.proposeCandidate({ workspaceId: WS, sessionId }, {
      actor: `agent:${sessionId}`, purpose: PURPOSE, sourceKind: 'conversation', content, evidenceText: evidence,
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(source.confirm(OWNER_SCOPE, created.memoryId).ok, true);
    return created.memoryId;
  };
  const memA = propose('session-a', '合成保留归属甲 海盐气泡', '合成原句甲');
  const memB = propose('session-b', '合成保留归属乙 珊瑚礁', '合成原句乙');
  const unowned = source.addCandidate(OWNER_SCOPE, { content: '合成保留归属无主 贝壳', audience: ['owner'] });
  assert.equal(unowned.ok, true, JSON.stringify(unowned));
  assert.equal(source.confirm(OWNER_SCOPE, unowned.memoryId).ok, true);
  const backup = createPortableArchive({ store: source.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h }).archive;
  return { root, source, backup, memA, memB, unowned: unowned.memoryId };
}

function targetEnv(individuals) {
  return {
    format: H_TARGET_ENV_FORMAT, schemaVersion: 1, environmentId: 'env_w2_preserved',
    workspaceId: WS, generatedAt: '2026-12-30T11:00:00.000Z', individuals: individuals ?? [
      { ownerId: FISH_A, workspaceId: WS, status: 'active' },
      { ownerId: FISH_B, workspaceId: WS, status: 'active' },
    ],
  };
}
function ownerMap(archive, entries) {
  return {
    format: H_OWNER_MAP_FORMAT, schemaVersion: 1, archiveId: archive.archiveId,
    archiveSha256: archive.checksum.value, workspaceId: archive.scopeId,
    confirmed: { by: 'owner', at: '2026-12-30T11:05:00.000Z' }, entries,
  };
}
function restoreService(root, target, map = resolutions()) {
  return createHMemoryService({
    dataDir: target, now: () => NOW,
    resolveBinding: (sessionId) => map[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
}
function setAudience(service, memoryId, audience) {
  const preview = service.correctPreview(OWNER_SCOPE, memoryId, { audience });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.correctApply(OWNER_SCOPE, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}
function grantRead(service, sessionId) {
  const grant = service.grant(OWNER_SCOPE, {
    subjectId: `agent:${sessionId}`, actions: ['read', 'context'], purposes: [PURPOSE],
  });
  assert.equal(grant.ok, true, JSON.stringify(grant));
}

test('W2 schema is additive and does not raise schema/storage/attribution versions', () => {
  assert.equal(H416_SCHEMA_VERSION, 1);
  assert.equal(H416_ARCHIVE_SCHEMA_VERSION, 1);
  assert.equal(H416_ARCHIVE_FORMAT, 'soulheart-h-memory-portable');
  assert.equal(H419_ATTRIBUTION_VERSION, 1);
  assert.equal(H_MEMORY_STORAGE_VERSION, 2);
});

test('W2 rebuild without target+map writes preserved-unverified rows outside the ownership gate and keeps them invisible to fish', (t) => {
  const { root, backup, memA, memB, unowned } = setup(t);
  const target = path.join(root, 'restored-no-map');
  const rebuild = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => NOW });
  assert.equal(rebuild.ok, true, JSON.stringify(rebuild));
  assert.equal(rebuild.verified, true);
  assert.equal(rebuild.ownership.mapping, 'preserved-unverified');
  assert.equal(rebuild.ownership.known, true);
  assert.equal(rebuild.ownership.importedRows, 0);
  assert.equal(rebuild.ownership.unassignedRows, 2);
  assert.equal(rebuild.ownership.verifiedRows, 0);
  assert.equal(rebuild.ownership.preservedRows, 2);
  assert.equal(rebuild.ownership.unownedMemories, 3);
  assert.equal(rebuild.ownership.environmentId, null);
  assert.equal(rebuild.ownership.fishVisible, false);
  assert.equal(rebuild.ownership.preservedFishVisible, false);
  assert.deepEqual(rebuild.ownership.codes, { 'target-environment-unverified': 2 });
  assert.equal(rebuild.grantBindingsImported, 0);
  assert.equal(rebuild.grantsInactive, true);
  assert.equal(rebuild.authorizationRestored, false);

  const restored = restoreService(root, target);
  try {
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
    // The new table is additive only: storage version stays 1 (no ownership or
    // grant-binding rows), the 4.16 schema version stays 1, and exports keep
    // their existing formats without the preserved table. Capture this before
    // any later grant (grant binding intentionally raises storage to 2).
    const meta = Object.fromEntries(restored.store.db.prepare('SELECT key,value FROM meta').all()
      .map((row) => [row.key, row.value]));
    assert.equal(meta.schema_version, '1');
    assert.equal(meta.h416_schema_version, '1');
  const preserved = restored.store.db.prepare('SELECT * FROM h419_ownership_preserved ORDER BY memory_id').all();
  assert.equal(preserved.length, 2);
  assert.deepEqual(preserved.map((row) => row.owner_id).sort(), [FISH_A, FISH_B]);
  assert.deepEqual(preserved.map((row) => row.resolution_code), ['target-environment-unverified', 'target-environment-unverified']);
  assert.equal(preserved.every((row) => row.state === 'preserved-unverified'), true);
  assert.equal(preserved.every((row) => row.archive_id === backup.archiveId), true);
  assert.equal(preserved.every((row) => row.archive_sha256 === backup.checksum.value), true);
  assert.equal(preserved.every((row) => row.target_environment_id === null), true);
  assert.equal(preserved.every((row) => row.preserved_at === new Date(NOW).toISOString()), true);
  assert.equal(preserved.some((row) => row.memory_id === unowned), false);
  assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0);
  assert.equal(restored.store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0);
  assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_A, workspaceId: WS }), false);
  assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_B, workspaceId: WS }), false);
  assert.equal(restored.h416.ownsMemory(memB, { ownerId: FISH_B, workspaceId: WS }), false);
  assert.equal(restored.h416.ownershipOf(memA), null);
  assert.ok(restored.search(OWNER_SCOPE, { query: '合成保留归属甲' }).items.some((item) => item.memory.id === memA),
    'preserved records stay visible for owner review');

  grantRead(restored, 'session-a'); grantRead(restored, 'session-b');
  setAudience(restored, memA, ['owner', 'session:session-a', 'session:session-b']);
  setAudience(restored, memB, ['owner', 'session:session-a', 'session:session-b']);
  for (const sessionId of ['session-a', 'session-b']) {
    const recall = restored.h416.recallMemory({ workspaceId: WS }, {
      actor: `agent:${sessionId}`, purpose: PURPOSE, action: 'read', contextAudience: `session:${sessionId}`,
      query: '合成保留归属', recordUsage: false,
    });
    assert.equal(recall.ok, true, JSON.stringify(recall));
    assert.equal(recall.items.some((item) => item.memoryId === memA || item.memoryId === memB), false,
      'no fish can read preserved-unverified ownership, even with a valid grant and audience');
  }

  const columns = restored.store.db.prepare('PRAGMA table_info(h419_ownership_preserved)').all().map((column) => column.name);
  assert.deepEqual(columns.sort(), ['archive_id', 'archive_sha256', 'assigned_at', 'assigned_by', 'memory_id', 'owner_id',
    'preserved_at', 'resolution_code', 'source_audience_json', 'source_conversation_json', 'state',
    'target_environment_id', 'workspace_id']);
  const exported = restored.store.exportPackage();
  assert.equal(Object.keys(exported.tables).includes('h419_ownership_preserved'), false);
  assert.equal((exported.tables.memoryOwnership ?? []).length, 0);
  const portable = createPortableArchive({ store: restored.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: restored.h416 });
  assert.equal(portable.ok, true, JSON.stringify(portable));
  assert.equal(portable.archive.manifest.attribution.ownershipRows, 0);
  assert.equal(portable.archive.manifest.attribution.owners, 0);
  assert.deepEqual(portable.archive.package.tables.memoryOwnership, []);
  assert.equal(JSON.stringify(portable.archive).includes('h419_ownership_preserved'), false);
  assert.equal(JSON.stringify(portable.archive.package.tables.memoryOwnership).includes(FISH_A), false);
  assert.equal(JSON.stringify(portable.archive.package.tables.memoryOwnership).includes(FISH_B), false);
  assert.equal(validatePortableArchive(portable.archive).ok, true);
  } finally { try { restored.close(); } catch { /* ignore */ } }
});

test('W2 deleting a restored memory purges its preserved ownership row', (t) => {
  const { root, backup, memA, memB } = setup(t);
  const target = path.join(root, 'restored-delete');
  const rebuild = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => NOW });
  assert.equal(rebuild.ok, true, JSON.stringify(rebuild));
  const restored = restoreService(root, target);
  try {
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n, 2);
    const deleted = restored.deleteMemory(OWNER_SCOPE, memA, { confirm: true });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    const remaining = restored.store.db.prepare('SELECT memory_id,resolution_code FROM h419_ownership_preserved').all();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].memory_id, memB);
    assert.equal(remaining[0].resolution_code, 'target-environment-unverified');
    // Directly exercise the purge helper for a second id as well.
    const store = openHMemoryStore({ rootDir: path.join(root, 'direct-purge'), now: () => NOW });
    try {
      store.db.prepare(`INSERT INTO h419_ownership_preserved(memory_id,workspace_id,owner_id,source_conversation_json,
        source_audience_json,assigned_at,assigned_by,state,resolution_code,archive_id,archive_sha256,target_environment_id,preserved_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('mem_direct', WS, FISH_A, null, '[]',
        new Date(NOW).toISOString(), 'agent:session-a', 'preserved-unverified', 'target-environment-unverified',
        backup.archiveId, backup.checksum.value, null, new Date(NOW).toISOString());
      assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n, 1);
      purgeHMemory416ForMemory(store.db, 'mem_direct', new Date(NOW).toISOString());
      assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n, 0);
    } finally { store.close(); }
  } finally { try { restored.close(); } catch { /* ignore */ } }
});

test('W2 rebuild with a valid confirmed owner map restores only verified ownership; unmapped rows stay preserved', (t) => {
  const { root, backup, memA, memB } = setup(t);
  const target = path.join(root, 'restored-mapped');
  const env = targetEnv();
  const map = ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]);
  const rebuild = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => NOW, targetEnvironment: env, ownerMap: map });
  assert.equal(rebuild.ok, true, JSON.stringify(rebuild));
  assert.equal(rebuild.verified, true);
  assert.equal(rebuild.ownership.mapping, 'target-resolved');
  assert.equal(rebuild.ownership.importedRows, 1);
  assert.equal(rebuild.ownership.unassignedRows, 1);
  assert.equal(rebuild.ownership.verifiedRows, 1);
  assert.equal(rebuild.ownership.preservedRows, 1);
  assert.equal(rebuild.ownership.unownedMemories, 2);
  assert.equal(rebuild.ownership.environmentId, 'env_w2_preserved');
  assert.equal(rebuild.ownership.fishVisible, true);
  assert.equal(rebuild.ownership.preservedFishVisible, false);
  assert.deepEqual(rebuild.ownership.codes, { 'owner-unmapped': 1 });
  assert.match(rebuild.ownership.ownerMapDigest, /^[0-9a-f]{64}$/);
  assert.match(rebuild.ownership.targetEnvironmentDigest, /^[0-9a-f]{64}$/);

  const restored = restoreService(root, target);
  try {
  const ownershipRows = restored.store.db.prepare('SELECT * FROM h419_memory_ownership').all();
  assert.equal(ownershipRows.length, 1);
  assert.equal(ownershipRows[0].memory_id, memA);
  assert.equal(ownershipRows[0].owner_id, FISH_B, 'ownership is restored to the confirmed target stable id');
  assert.equal(ownershipRows[0].workspace_id, WS);
  const preserved = restored.store.db.prepare('SELECT * FROM h419_ownership_preserved').all();
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].memory_id, memB);
  assert.equal(preserved[0].owner_id, FISH_B);
  assert.equal(preserved[0].resolution_code, 'owner-unmapped');
  assert.equal(preserved[0].state, 'preserved-unverified');
  assert.equal(preserved[0].target_environment_id, 'env_w2_preserved');
  assert.equal(preserved[0].archive_id, backup.archiveId);
  assert.equal(restored.store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0);
  assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0);
  assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_B, workspaceId: WS }), true);
  assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_A, workspaceId: WS }), false);
  assert.equal(restored.h416.ownsMemory(memB, { ownerId: FISH_B, workspaceId: WS }), false);

  grantRead(restored, 'session-a'); grantRead(restored, 'session-b');
  setAudience(restored, memA, ['owner', 'session:session-a', 'session:session-b']);
  setAudience(restored, memB, ['owner', 'session:session-a', 'session:session-b']);
  const recallB = restored.h416.recallMemory({ workspaceId: WS }, {
    actor: 'agent:session-b', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-b',
    query: '合成保留归属甲', recordUsage: false,
  });
  assert.equal(recallB.ok, true, JSON.stringify(recallB));
  assert.ok(recallB.items.some((item) => item.memoryId === memA), 'the mapped target fish can read the verified record');
  const recallA = restored.h416.recallMemory({ workspaceId: WS }, {
    actor: 'agent:session-a', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-a',
    query: '合成保留归属甲', recordUsage: false,
  });
  assert.equal(recallA.ok, true, JSON.stringify(recallA));
  assert.equal(recallA.items.some((item) => item.memoryId === memA), false,
    'the source fish loses access because the confirmed map assigns the record to another fish');
  } finally { try { restored.close(); } catch { /* ignore */ } }
});

test('W2 rebuild fails closed for incomplete/invalid mapping, tampered archives and existing targets', (t) => {
  const { root, backup } = setup(t);
  const env = targetEnv();
  const base = path.join(root, 'invalid');
  const onlyTarget = rebuildPortableArchive({ archive: backup, rootDir: path.join(base, 'only-target'), now: () => NOW, targetEnvironment: env });
  assert.equal(onlyTarget.ok, false);
  assert.equal(onlyTarget.code, 'target-environment-and-owner-map-required');
  assert.equal(fs.existsSync(path.join(base, 'only-target')), false);
  const onlyMap = rebuildPortableArchive({ archive: backup, rootDir: path.join(base, 'only-map'), now: () => NOW, ownerMap: ownerMap(backup, []) });
  assert.equal(onlyMap.ok, false);
  assert.equal(onlyMap.code, 'target-environment-and-owner-map-required');
  assert.equal(fs.existsSync(path.join(base, 'only-map')), false);

  const unconfirmed = ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]);
  unconfirmed.confirmed = { by: 'agent', at: '2026-12-30T11:05:00.000Z' };
  const badMapDir = path.join(base, 'unconfirmed');
  const badMap = rebuildPortableArchive({ archive: backup, rootDir: badMapDir, now: () => NOW, targetEnvironment: env, ownerMap: unconfirmed });
  assert.equal(badMap.ok, false);
  assert.equal(badMap.code, 'owner-map-not-confirmed');
  assert.equal(fs.existsSync(badMapDir), false, 'an invalid map never downgrades to preserving everything');

  const collision = ownerMap(backup, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
    { sourceOwnerId: FISH_B, targetOwnerId: FISH_B },
  ]);
  const collisionDir = path.join(base, 'collision');
  const conflict = rebuildPortableArchive({ archive: backup, rootDir: collisionDir, now: () => NOW, targetEnvironment: env, ownerMap: collision });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'owner-mapping-conflict');
  assert.equal(fs.existsSync(collisionDir), false);

  const archivedEnv = targetEnv([
    { ownerId: FISH_A, workspaceId: WS, status: 'archived' },
    { ownerId: FISH_B, workspaceId: WS, status: 'active' },
  ]);
  const archivedDir = path.join(base, 'archived');
  const archived = rebuildPortableArchive({ archive: backup, rootDir: archivedDir, now: () => NOW,
    targetEnvironment: archivedEnv, ownerMap: ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_A }]) });
  assert.equal(archived.ok, false);
  assert.equal(archived.code, 'owner-map-target-not-active');
  assert.equal(fs.existsSync(archivedDir), false);

  const tampered = JSON.parse(JSON.stringify(backup));
  tampered.package.tables.memories[0].content += '（篡改）';
  const tamperedDir = path.join(base, 'tampered');
  const badArchive = rebuildPortableArchive({ archive: tampered, rootDir: tamperedDir, now: () => NOW });
  assert.equal(badArchive.ok, false);
  assert.equal(badArchive.code, 'archive-checksum-mismatch');
  assert.equal(fs.existsSync(tamperedDir), false);

  const existing = path.join(base, 'existing');
  fs.mkdirSync(existing, { recursive: true });
  fs.writeFileSync(path.join(existing, 'sentinel.txt'), 'do-not-touch', 'utf8');
  const again = rebuildPortableArchive({ archive: backup, rootDir: existing, now: () => NOW, targetEnvironment: env,
    ownerMap: ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]) });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'target-already-exists');
  assert.equal(fs.readFileSync(path.join(existing, 'sentinel.txt'), 'utf8'), 'do-not-touch');

  const mapped = path.join(root, 'mapped-once');
  const first = rebuildPortableArchive({ archive: backup, rootDir: mapped, now: () => NOW, targetEnvironment: env,
    ownerMap: ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]) });
  assert.equal(first.ok, true, JSON.stringify(first));
  const second = rebuildPortableArchive({ archive: backup, rootDir: mapped, now: () => NOW, targetEnvironment: env,
    ownerMap: ownerMap(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]) });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'target-already-exists');
});
