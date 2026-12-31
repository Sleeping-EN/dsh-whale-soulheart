import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import {
  createPortableArchive, validatePortableArchive, rebuildPortableArchive,
} from '../src/host/h-memory-416-archive.js';

const WS = 'ws_r1_archive';
const PURPOSE = 'r1-archive-purpose';
const FISH_A = 'fish_a';
const FISH_B = 'fish_b';
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const OWNER_SCOPE = { workspaceId: WS, sessionId: 'owner-view', contextAudience: 'owner' };
const A_SCOPE = { workspaceId: WS, sessionId: 'session-a', contextAudience: 'owner', ownerId: FISH_A };

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-r1-h-${label}-`)); }
function binding(ownerId, sessionId) {
  return {
    ok: true,
    binding: {
      ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
      channelId: `ch-${ownerId}`, channelRevision: 1,
    },
  };
}
function makeService(root, resolutions) {
  return createHMemoryService({ dataDir: root, now: () => NOW, resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' } });
}
function enable(h, service, sessions = ['session-a', 'session-b']) {
  const policy = h.setPolicy(OWNER_SCOPE, {
    discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
    contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
  });
  assert.equal(policy.ok, true, JSON.stringify(policy));
  for (const sessionId of sessions) {
    const grant = service.grant(OWNER_SCOPE, {
      subjectId: `agent:${sessionId}`, actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
    });
    assert.equal(grant.ok, true, JSON.stringify(grant));
  }
}
function proposeFish(h, service, sessionId, content, evidence) {
  const created = h.proposeCandidate({ workspaceId: WS, sessionId }, {
    actor: `agent:${sessionId}`, purpose: PURPOSE, sourceKind: 'conversation', content, evidenceText: evidence,
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(service.confirm(OWNER_SCOPE, created.memoryId).ok, true);
  return created.memoryId;
}
function setAudience(service, memoryId, audience) {
  const preview = service.correctPreview(OWNER_SCOPE, memoryId, { audience });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.correctApply(OWNER_SCOPE, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}
function recomputeChecksum(archive) {
  const payload = {
    format: archive.format, schemaVersion: archive.schemaVersion, archiveId: archive.archiveId,
    exportedAt: archive.exportedAt, scopeId: archive.scopeId, generator: archive.generator,
    mode: archive.mode, privacy: archive.privacy, fieldDocs: archive.fieldDocs, manifest: archive.manifest,
    limitations: archive.limitations, package: archive.package, extensions: archive.extensions, readable: archive.readable,
  };
  archive.checksum = {
    algorithm: 'sha256',
    value: crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex'),
  };
}
function cleanup(services, root) {
  for (const service of services) { try { service?.close(); } catch { /* ignore */ } }
  try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* ignore */ }
}

test('R1-06 portable archive keeps captured ownership in quarantine on a same-workspace round trip; preserved-unverified stays invisible to every fish', () => {
  const root = mkroot('roundtrip');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
  const service = makeService(path.join(root, 'source'), resolutions);
  let restored = null;
  try {
    const h = service.h416;
    enable(h, service);
    const owned = proposeFish(h, service, 'session-a', '合成同鱼档案 海盐气泡', '合成原句甲');
    const otherFish = proposeFish(h, service, 'session-b', '合成另一条鱼 珊瑚礁', '合成原句乙');
    const unowned = service.addCandidate(OWNER_SCOPE, { content: '合成无归属旧记录 贝壳', audience: ['owner'] });
    assert.equal(unowned.ok, true, JSON.stringify(unowned));
    assert.equal(service.confirm(OWNER_SCOPE, unowned.memoryId).ok, true);
    const sourceOwnership = service.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(owned);
    assert.equal(sourceOwnership.owner_id, FISH_A);
    const grantBindingsBefore = service.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n;
    assert.equal(grantBindingsBefore, 2);

    const backupResult = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h });
    assert.equal(backupResult.ok, true, JSON.stringify(backupResult));
    const backup = backupResult.archive;
    assert.equal(validatePortableArchive(backup).ok, true);
    assert.equal(backup.manifest.attribution.version, 1);
    assert.equal(backup.manifest.attribution.ownershipRows, 2);
    assert.equal(backup.manifest.attribution.owners, 2);
    assert.equal(backup.manifest.attribution.unownedMemories, 1);
    assert.equal(backup.package.tables.memoryOwnership.length, 2);
    const backupJson = JSON.stringify(backup);
    assert.ok(backupJson.includes(FISH_A) && backupJson.includes(FISH_B), 'local backup keeps ownership');
    assert.ok(backupJson.includes('session-a'), 'local backup keeps the source conversation for validation');
    assert.equal(backup.manifest.classification.archiveKind, 'portable-archive');
    assert.equal(backup.manifest.classification.wholeDatabaseBackup, false);
    assert.equal(backup.manifest.classification.grantBindingsIncluded, false);

    const target = path.join(root, 'restored');
    const rebuild = rebuildPortableArchive({ archive: backup, rootDir: target, now: () => NOW });
    assert.equal(rebuild.ok, true, JSON.stringify(rebuild));
    assert.equal(rebuild.verified, true);
    assert.equal(rebuild.ownership.known, true);
    assert.equal(rebuild.ownership.mapping, 'preserved-unverified');
    // W2 4.20: without a confirmed target environment + owner map, preserved
    // ownership is never written into h419_memory_ownership. Every surviving
    // memory therefore has no verified owner, and all captured rows stay in
    // the separate preserved-unverified table.
    assert.equal(rebuild.ownership.importedRows, 0);
    assert.equal(rebuild.ownership.unassignedRows, 2);
    assert.equal(rebuild.ownership.verifiedRows, 0);
    assert.equal(rebuild.ownership.preservedRows, 2);
    assert.equal(rebuild.ownership.unownedMemories, 3);
    assert.equal(rebuild.ownership.fishVisible, false);
    assert.equal(rebuild.ownership.preservedFishVisible, false);
    assert.equal(rebuild.ownership.environmentId, null);
    assert.equal(rebuild.grantBindingsImported, 0);
    assert.equal(rebuild.authorizationRestored, false);
    assert.equal(rebuild.grantsInactive, true);

    restored = createHMemoryService({
      dataDir: target, now: () => NOW, resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' },
    });
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0,
      'preserved-unverified rows are never written into the H ownership gate');
    const preservedOwnership = restored.store.db.prepare('SELECT * FROM h419_ownership_preserved WHERE memory_id=?').get(owned);
    assert.ok(preservedOwnership, 'unverified ownership is retained for owner review only');
    assert.equal(preservedOwnership.workspace_id, WS);
    assert.equal(preservedOwnership.owner_id, FISH_A);
    assert.equal(preservedOwnership.source_conversation_json, sourceOwnership.source_conversation_json);
    assert.equal(preservedOwnership.source_audience_json, sourceOwnership.source_audience_json);
    assert.equal(preservedOwnership.assigned_by, 'agent:session-a');
    assert.equal(preservedOwnership.state, 'preserved-unverified');
    assert.equal(preservedOwnership.resolution_code, 'target-environment-unverified');
    assert.equal(preservedOwnership.archive_id, backup.archiveId);
    assert.equal(preservedOwnership.archive_sha256, backup.checksum.value);
    assert.equal(preservedOwnership.target_environment_id, null);
    assert.ok(restored.store.db.prepare('SELECT 1 AS n FROM h419_ownership_preserved WHERE memory_id=?').get(otherFish),
      'the second fish ownership row is preserved too');
    assert.equal(restored.store.db.prepare('SELECT 1 AS n FROM h419_memory_ownership WHERE memory_id=?').get(unowned.memoryId), undefined,
      'records without attribution stay unowned after the round trip');
    assert.equal(restored.store.db.prepare('SELECT 1 AS n FROM h419_ownership_preserved WHERE memory_id=?').get(unowned.memoryId), undefined,
      'records without captured attribution are never invented');
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0,
      'import never copies grant bindings');
    assert.equal(restored.store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0,
      'import never activates old grants');
    assert.ok(restored.store.db.prepare('SELECT COUNT(*) AS n FROM grants').get().n >= 2, 'grant rows are retained inactive for transparency');
    assert.equal(restored.h416.ownsMemory(owned, { ownerId: FISH_A, workspaceId: WS }), false,
      'preserved-unverified ownership does not grant the source fish (or any fish) access');
    assert.equal(restored.h416.ownsMemory(owned, { ownerId: FISH_B, workspaceId: WS }), false);
    assert.equal(restored.h416.ownsMemory(unowned.memoryId, { ownerId: FISH_A, workspaceId: WS }), false);
    assert.equal(restored.h416.ownsMemory(otherFish, { ownerId: FISH_B, workspaceId: WS }), false);
    assert.ok(restored.search(OWNER_SCOPE, { query: '合成同鱼档案' }).items.some((item) => item.memory.id === owned),
      'owner-side search stays workspace-wide');
    assert.ok(restored.search(OWNER_SCOPE, { query: '合成无归属旧记录' }).items.some((item) => item.memory.id === unowned.memoryId),
      'unowned records remain visible for owner review');
    assert.equal(restored.h416.agentGateEnabled(), true);

    for (const sessionId of ['session-a', 'session-b']) {
      assert.equal(restored.grant(OWNER_SCOPE, {
        subjectId: `agent:${sessionId}`, actions: ['read', 'context'], purposes: [PURPOSE],
      }).ok, true);
    }
    setAudience(restored, owned, ['owner', 'session:session-a', 'session:session-b']);
    const recallA = restored.h416.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-a', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-a',
      query: '合成同鱼档案', recordUsage: false,
    });
    assert.equal(recallA.ok, true, JSON.stringify(recallA));
    assert.equal(recallA.items.some((item) => item.memoryId === owned), false,
      'even the same stable fish id with a valid grant and audience cannot read a preserved-unverified record');
    const recallB = restored.h416.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-b', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-b',
      query: '合成同鱼档案', recordUsage: false,
    });
    assert.equal(recallB.ok, true, JSON.stringify(recallB));
    assert.equal(recallB.items.some((item) => item.memoryId === owned), false,
      'another fish with a valid grant and audience still cannot read the owned record');
  } finally {
    cleanup([restored, service], root);
  }
});

test('R1-06 mixed-owner archives keep per-record attribution; unknown, archived and conflicting target owners stay isolated', () => {
  const root = mkroot('mixed');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
  const service = makeService(path.join(root, 'source'), resolutions);
  const opened = [];
  try {
    const h = service.h416;
    enable(h, service);
    const memoryA = proposeFish(h, service, 'session-a', '合成混合档案 鲸歌', '合成原句甲');
    const memoryB = proposeFish(h, service, 'session-b', '合成混合档案 浪花', '合成原句乙');
    const backup = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h }).archive;
    assert.equal(validatePortableArchive(backup).ok, true);
    assert.equal(backup.manifest.attribution.owners, 2);

    const seenResolverArgs = [];
    const isolatedTarget = path.join(root, 'isolated');
    const isolated = rebuildPortableArchive({
      archive: backup, rootDir: isolatedTarget, now: () => NOW,
      resolveOwner: (args) => {
        seenResolverArgs.push(args);
        if (args.sourceOwnerId === FISH_A) return { ok: true, ownerId: FISH_A, status: 'active' };
        if (args.sourceOwnerId === FISH_B) return { ok: false, code: 'owner-archived' };
        return { ok: false, code: 'owner-missing' };
      },
    });
    assert.equal(isolated.ok, true, JSON.stringify(isolated));
    assert.equal(isolated.ownership.mapping, 'target-resolved');
    assert.equal(isolated.ownership.importedRows, 1);
    assert.equal(isolated.ownership.unassignedRows, 1);
    assert.equal(isolated.ownership.decisions.length, 1);
    assert.equal(isolated.ownership.decisions[0].memoryId, memoryB);
    assert.equal(isolated.ownership.decisions[0].code, 'owner-archived');
    assert.ok(seenResolverArgs.length >= 2);
    for (const args of seenResolverArgs) {
      assert.deepEqual(Object.keys(args).sort(), ['archiveId', 'sourceOwnerId', 'workspaceId']);
      assert.equal(Object.values(args).some((value) => typeof value === 'string' && value.includes('合成')), false,
        'the resolver never receives display names or record content');
    }
    const restoredIsolated = createHMemoryService({ dataDir: isolatedTarget, now: () => NOW });
    opened.push(restoredIsolated);
    assert.equal(restoredIsolated.store.db.prepare('SELECT owner_id FROM h419_memory_ownership WHERE memory_id=?').get(memoryA)?.owner_id, FISH_A);
    assert.equal(restoredIsolated.store.db.prepare('SELECT 1 AS n FROM h419_memory_ownership WHERE memory_id=?').get(memoryB), undefined,
      'an archived/missing target owner is not guessed or matched by name');
    assert.ok(restoredIsolated.search(OWNER_SCOPE, { query: '合成混合档案 浪花' }).items.some((item) => item.memory.id === memoryB),
      'the unassigned record remains available for owner review');
    assert.equal(restoredIsolated.h416.ownsMemory(memoryB, { ownerId: FISH_B, workspaceId: WS }), false);
    assert.equal(restoredIsolated.h416.ownsMemory(memoryB, { ownerId: FISH_A, workspaceId: WS }), false);

    const conflictTarget = path.join(root, 'conflict');
    const conflict = rebuildPortableArchive({
      archive: backup, rootDir: conflictTarget, now: () => NOW,
      resolveOwner: () => ({ ok: true, ownerId: 'fish_merged', status: 'active' }),
    });
    assert.equal(conflict.ok, true, JSON.stringify(conflict));
    assert.equal(conflict.ownership.importedRows, 0, 'two fish never collapse into one target fish');
    assert.equal(conflict.ownership.unassignedRows, 2);
    assert.deepEqual(conflict.ownership.decisions.map((row) => row.code), ['owner-mapping-conflict', 'owner-mapping-conflict']);
    assert.equal(conflict.ownership.unownedMemories, 2);
    const restoredConflict = createHMemoryService({ dataDir: conflictTarget, now: () => NOW });
    opened.push(restoredConflict);
    assert.equal(restoredConflict.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
    assert.ok(restoredConflict.search(OWNER_SCOPE, { query: '合成混合档案 鲸歌' }).items.some((item) => item.memory.id === memoryA));
    assert.ok(restoredConflict.search(OWNER_SCOPE, { query: '合成混合档案 浪花' }).items.some((item) => item.memory.id === memoryB));

    const archivedTarget = path.join(root, 'archived-target');
    const archived = rebuildPortableArchive({
      archive: backup, rootDir: archivedTarget, now: () => NOW,
      resolveOwner: ({ sourceOwnerId }) => ({ ok: true, ownerId: sourceOwnerId, status: 'archived' }),
    });
    assert.equal(archived.ok, true, JSON.stringify(archived));
    assert.equal(archived.ownership.importedRows, 0);
    assert.deepEqual(archived.ownership.decisions.map((row) => row.code).sort(), ['owner-archived', 'owner-archived']);
  } finally {
    cleanup(opened, root);
    try { service.close(); } catch { /* ignore */ }
  }
});

test('R1-06 legacy archives without ownership import as unowned and stay invisible to every fish', () => {
  const root = mkroot('legacy');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a') };
  const service = makeService(path.join(root, 'source'), resolutions);
  let restored = null;
  try {
    const h = service.h416;
    enable(h, service, ['session-a']);
    const first = service.addCandidate(OWNER_SCOPE, { content: '合成旧档案记忆 月光', audience: ['owner'] });
    const second = service.addCandidate(OWNER_SCOPE, { content: '合成旧档案记忆 潮汐', audience: ['owner'] });
    assert.equal(service.confirm(OWNER_SCOPE, first.memoryId).ok, true);
    assert.equal(service.confirm(OWNER_SCOPE, second.memoryId).ok, true);
    const legacy = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h }).archive;
    // Simulate a pre-4.19 archive: no ownership table, no attribution metadata,
    // and no attribution count in the manifest.
    delete legacy.package.tables.memoryOwnership;
    delete legacy.manifest.attribution;
    delete legacy.manifest.counts.memoryOwnership;
    delete legacy.manifest.classification;
    delete legacy.manifest.missing.memoriesWithoutOwnerAttribution;
    delete legacy.manifest.versionEvolution.attributionVersion;
    delete legacy.manifest.versionEvolution.attributionSupport;
    recomputeChecksum(legacy);
    assert.equal(validatePortableArchive(legacy).ok, true, JSON.stringify(validatePortableArchive(legacy)));
    assert.equal(validatePortableArchive(legacy).summary.attribution.known, false);

    const target = path.join(root, 'restored');
    const rebuilt = rebuildPortableArchive({ archive: legacy, rootDir: target, now: () => NOW });
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
    assert.equal(rebuilt.ownership.known, false);
    assert.equal(rebuilt.ownership.mapping, 'legacy-archive-unowned');
    assert.equal(rebuilt.ownership.importedRows, 0);
    assert.equal(rebuilt.ownership.unownedMemories, 2);
    restored = makeService(target, resolutions);
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
    assert.equal(restored.h416.ownsMemory(first.memoryId, { ownerId: FISH_A, workspaceId: WS }), false);
    assert.ok(restored.search(OWNER_SCOPE, { query: '合成旧档案记忆 月光' }).items.some((item) => item.memory.id === first.memoryId),
      'legacy records stay readable for owner review');
    assert.equal(restored.grant(OWNER_SCOPE, {
      subjectId: 'agent:session-a', actions: ['read', 'context'], purposes: [PURPOSE],
    }).ok, true);
    setAudience(restored, first.memoryId, ['owner', 'session:session-a']);
    const recall = restored.h416.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-a', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-a',
      query: '合成旧档案记忆 月光', recordUsage: false,
    });
    assert.equal(recall.ok, true, JSON.stringify(recall));
    assert.equal(recall.items.some((item) => item.memoryId === first.memoryId), false,
      'unowned legacy records never enter an agent read path');
  } finally {
    cleanup([restored], root);
    try { service.close(); } catch { /* ignore */ }
  }
});

test('R1-06 synthesis requires verified same-owner sources, preserves audience intersection and blocks other fish', () => {
  const root = mkroot('synthesis');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
  const service = makeService(root, resolutions);
  try {
    const h = service.h416;
    enable(h, service);
    const sharedAudience = ['owner', 'session:session-a', 'session:session-b'];
    const a1 = proposeFish(h, service, 'session-a', '合成综合甲一', '合成原句一');
    const a2 = proposeFish(h, service, 'session-a', '合成综合甲二', '合成原句二');
    setAudience(service, a1, sharedAudience);
    setAudience(service, a2, sharedAudience);
    const preview = service.synthesisPreview(A_SCOPE, { memoryIds: [a1, a2] });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.deepEqual(preview.audience, sharedAudience);
    assert.deepEqual(preview.ownership, { required: true, ownerId: FISH_A });
    const applied = service.synthesisApply(A_SCOPE, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.ownership.ownerId, FISH_A);
    const derived = applied.memoryId;
    const derivedOwnership = service.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(derived);
    assert.ok(derivedOwnership, 'the derived summary inherits the source ownership');
    assert.equal(derivedOwnership.owner_id, FISH_A);
    assert.equal(derivedOwnership.assigned_by, 'synthesis');
    const provenance = JSON.parse(derivedOwnership.source_conversation_json);
    assert.equal(provenance.kind, 'derivation');
    assert.deepEqual(provenance.sourceMemoryIds, [a1, a2]);
    assert.equal(JSON.parse(derivedOwnership.source_audience_json).includes('session:session-b'), true,
      'the summary keeps the exact audience intersection, including the other session audience');
    assert.equal(service.confirm(OWNER_SCOPE, derived).ok, true);
    assert.equal(service.store.derivedStatus(derived).stale, false);

    const recallB = h.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-b', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-b',
      query: '合成综合甲一', recordUsage: false,
    });
    assert.equal(recallB.ok, true, JSON.stringify(recallB));
    assert.equal(recallB.items.some((item) => item.memoryId === derived), false,
      'another fish cannot read the derived summary even with matching audience and grant');
    const recallA = h.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-a', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-a',
      query: '合成综合甲一', recordUsage: false,
    });
    assert.equal(recallA.ok, true, JSON.stringify(recallA));
    assert.ok(recallA.items.some((item) => item.memoryId === derived), 'the owning fish can read its derived summary');

    const b1 = proposeFish(h, service, 'session-b', '合成综合乙一', '合成原句三');
    const mixed = service.synthesisPreview(A_SCOPE, { memoryIds: [a1, b1] });
    assert.equal(mixed.ok, false);
    assert.equal(mixed.code, 'owner-mismatch');
    const unknown = service.addCandidate(OWNER_SCOPE, { content: '合成综合无归属', audience: ['owner'] });
    assert.equal(unknown.ok, true, JSON.stringify(unknown));
    assert.equal(service.confirm(OWNER_SCOPE, unknown.memoryId).ok, true);
    const unknownPreview = service.synthesisPreview(A_SCOPE, { memoryIds: [a1, unknown.memoryId] });
    assert.equal(unknownPreview.ok, false);
    assert.equal(unknownPreview.code, 'ownership-unknown');
    const noOwner = service.synthesisPreview(OWNER_SCOPE, { memoryIds: [a1, a2] });
    assert.equal(noOwner.ok, false);
    assert.equal(noOwner.code, 'owner-required');

    const a3 = proposeFish(h, service, 'session-a', '合成综合甲三', '合成原句四');
    const a4 = proposeFish(h, service, 'session-a', '合成综合甲四', '合成原句五');
    setAudience(service, a3, sharedAudience);
    setAudience(service, a4, sharedAudience);
    const a3Source = service.store.sourceLinkIds(a3)[0];
    assert.equal(service.revokeSource(OWNER_SCOPE, a3Source).ok, true);
    const revoked = service.synthesisPreview(A_SCOPE, { memoryIds: [a3, a4] });
    assert.equal(revoked.ok, false);
    assert.equal(revoked.code, 'source-unavailable');

    const a5 = proposeFish(h, service, 'session-a', '合成综合甲五', '合成原句六');
    const a6 = proposeFish(h, service, 'session-a', '合成综合甲六', '合成原句七');
    setAudience(service, a5, sharedAudience);
    setAudience(service, a6, sharedAudience);
    const pending = service.synthesisPreview(A_SCOPE, { memoryIds: [a5, a6] });
    assert.equal(pending.ok, true, JSON.stringify(pending));
    assert.equal(service.revokeSource(OWNER_SCOPE, service.store.sourceLinkIds(a5)[0]).ok, true);
    const blocked = service.synthesisApply(A_SCOPE, {
      previewId: pending.previewId, confirmationToken: pending.confirmationToken, confirm: true,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'source-changed');
    assert.equal(blocked.reason, 'source-unavailable');

    const a7 = proposeFish(h, service, 'session-a', '合成综合甲七', '合成原句八');
    const a8 = proposeFish(h, service, 'session-a', '合成综合甲八', '合成原句九');
    setAudience(service, a7, sharedAudience);
    setAudience(service, a8, sharedAudience);
    const pendingDelete = service.synthesisPreview(A_SCOPE, { memoryIds: [a7, a8] });
    assert.equal(pendingDelete.ok, true, JSON.stringify(pendingDelete));
    assert.equal(service.deleteMemory(OWNER_SCOPE, a7, { confirm: true }).ok, true);
    const deleted = service.synthesisApply(A_SCOPE, {
      previewId: pendingDelete.previewId, confirmationToken: pendingDelete.confirmationToken, confirm: true,
    });
    assert.equal(deleted.ok, false);
    assert.equal(deleted.code, 'source-changed');
    assert.equal(service.synthesisPreview(A_SCOPE, { memoryIds: [a7, a8] }).code, 'not-found');

    service.store.db.prepare('UPDATE h419_memory_ownership SET owner_id=? WHERE memory_id=?').run(FISH_B, a2);
    const mismatch = service.store.derivedStatus(derived);
    assert.equal(mismatch.stale, true);
    assert.ok(mismatch.reasons.includes(`source-owner-mismatch:${a2}`), JSON.stringify(mismatch));
    const staleSource = service.synthesisPreview(A_SCOPE, { memoryIds: [derived, a1] });
    assert.equal(staleSource.ok, false);
    assert.equal(staleSource.code, 'source-stale-derived');
    service.store.db.prepare('UPDATE h419_memory_ownership SET owner_id=? WHERE memory_id=?').run(FISH_A, a2);
    assert.equal(service.store.derivedStatus(derived).stale, false);
  } finally {
    cleanup([service], root);
  }
});

test('R1-06 whole-database backup carries ownership but never grant bindings, and old packages import unowned', () => {
  const root = mkroot('wholedb');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a') };
  const service = makeService(path.join(root, 'source'), resolutions);
  const targets = [];
  try {
    const h = service.h416;
    enable(h, service, ['session-a']);
    const memory = proposeFish(h, service, 'session-a', '合成整库备份记忆 星图', '合成整库原句');
    const exported = service.exportScope(OWNER_SCOPE);
    assert.equal(exported.ok, true, JSON.stringify(exported));
    assert.equal(exported.package.manifest.exportKind, 'whole-db-backup');
    assert.equal(exported.package.manifest.ownershipVersion, 1);
    assert.equal(exported.package.tables.memoryOwnership.length, 1);
    assert.equal(exported.package.tables.memoryOwnership[0].owner_id, FISH_A);
    assert.equal(Object.prototype.hasOwnProperty.call(exported.package.tables, 'grantBindings'), false);

    const targetRoot = path.join(root, 'target');
    const target = createHMemoryService({ dataDir: targetRoot, now: () => NOW });
    targets.push(target);
    const applied = target.importApply(OWNER_SCOPE, exported.package, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const ownership = target.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(memory);
    assert.ok(ownership);
    assert.equal(ownership.owner_id, FISH_A);
    assert.equal(ownership.workspace_id, WS);
    assert.equal(target.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0);
    assert.equal(target.store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0);
    assert.equal(target.h416.ownsMemory(memory, { ownerId: FISH_A, workspaceId: WS }), true);
    assert.equal(target.h416.ownsMemory(memory, { ownerId: FISH_B, workspaceId: WS }), false);

    const oldPackage = JSON.parse(JSON.stringify(exported.package));
    delete oldPackage.tables.memoryOwnership;
    delete oldPackage.manifest.ownershipVersion;
    const legacyRoot = path.join(root, 'legacy-target');
    const legacy = createHMemoryService({ dataDir: legacyRoot, now: () => NOW });
    targets.push(legacy);
    const legacyApplied = legacy.importApply(OWNER_SCOPE, oldPackage, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(legacyApplied.ok, true, JSON.stringify(legacyApplied));
    assert.equal(legacy.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
    assert.equal(legacy.h416.ownsMemory(memory, { ownerId: FISH_A, workspaceId: WS }), false);
  } finally {
    cleanup(targets, root);
    try { service.close(); } catch { /* ignore */ }
  }
});

test('R1-06 share export redacts owner, channel/session, source conversation and grant bindings', () => {
  const root = mkroot('share');
  const resolutions = { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
  const service = makeService(root, resolutions);
  try {
    const h = service.h416;
    enable(h, service);
    const memory = proposeFish(h, service, 'session-a', '合成分享档案记忆 灯塔', '合成分享原句');
    const second = proposeFish(h, service, 'session-b', '合成分享档案记忆 海鸥', '合成分享原句二');
    const grants = service.store.db.prepare('SELECT id FROM grants').all().map((row) => row.id);
    assert.equal(grants.length >= 2, true);
    const bindingRow = service.store.db.prepare('SELECT * FROM h419_grant_binding LIMIT 1').get();
    assert.ok(bindingRow);
    const backup = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h }).archive;
    const backupJson = JSON.stringify(backup);
    assert.ok(backupJson.includes(FISH_A) && backupJson.includes('session-a'), 'the local backup does carry the private attribution');

    const shareResult = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'share', now: () => NOW, ext: h });
    assert.equal(shareResult.ok, true, JSON.stringify(shareResult));
    const share = shareResult.archive;
    assert.equal(validatePortableArchive(share).ok, true, JSON.stringify(validatePortableArchive(share)));
    assert.equal(share.mode, 'share');
    assert.equal(share.manifest.rebuildable, false);
    assert.equal(share.manifest.attribution.redacted, true);
    assert.equal(share.manifest.attribution.owners, null);
    assert.equal(share.manifest.attribution.ownershipRows, 0);
    assert.equal(share.manifest.classification.archiveKind, 'share-export');
    assert.equal(share.package.tables.memoryOwnership.length, 0);
    assert.equal(share.package.tables.grants.length, 0);
    const shareJson = JSON.stringify(share);
    for (const secret of [
      FISH_A, FISH_B, 'session-a', 'session-b', `${WS}|session-a`, 'ch-fish_a', 'agent:session-a',
      'source_conversation_json', ...grants,
    ]) {
      assert.equal(shareJson.includes(secret), false, `share export must not contain ${secret}`);
    }
    assert.equal(shareJson.includes('h416-auto:'), false, 'owner-embedded idempotency keys are redacted');
    assert.ok(shareJson.includes('合成分享档案记忆 灯塔'), 'share keeps the experience text');
    const target = path.join(root, 'share-target');
    const rebuild = rebuildPortableArchive({ archive: share, rootDir: target, now: () => NOW });
    assert.equal(rebuild.code, 'redacted-archive-not-rebuildable');
    assert.equal(fs.existsSync(target), false);

    const forged = JSON.parse(JSON.stringify(share));
    forged.package.tables.memoryOwnership = [
      { memory_id: memory, workspace_id: WS, owner_id: FISH_A, source_conversation_json: null,
        source_audience_json: '[]', assigned_at: '2026-12-30T10:00:00.000Z', assigned_by: 'agent:session-a' },
    ];
    forged.manifest.counts.memoryOwnership = 1;
    recomputeChecksum(forged);
    assert.equal(validatePortableArchive(forged).code, 'share-ownership-not-redacted');
    assert.ok(second);
  } finally {
    cleanup([service], root);
  }
});
