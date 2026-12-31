import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createPortableArchive } from '../src/host/h-memory-416-archive.js';
import {
  H_TARGET_ENV_FORMAT, H_OWNER_MAP_FORMAT, H_RESTORE_PLAN_SCHEMA_VERSION, H_RECOVERY_REPORT_FORMAT,
  H_RECOVERY_REPORT_SCHEMA_VERSION, normalizeTargetEnvironment, validateOwnerMap, planOwnership, ownershipReport,
} from '../src/host/h-memory-restore-plan.js';

const WS = 'ws_w2_plan';
const PURPOSE = 'w2-plan-purpose';
const FISH_A = 'fish_w2_a';
const FISH_B = 'fish_w2_b';
const FISH_C = 'fish_w2_c';
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const OWNER_SCOPE = { workspaceId: WS, sessionId: 'owner-view', contextAudience: 'owner' };

function makeArchive(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-w2-plan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const resolutions = {
    'session-a': { ok: true, binding: { ownerId: FISH_A, workspaceId: WS, sessionId: 'session-a',
      channelKey: `${WS}|session-a`, channelId: 'ch-a', channelRevision: 1 } },
    'session-b': { ok: true, binding: { ownerId: FISH_B, workspaceId: WS, sessionId: 'session-b',
      channelKey: `${WS}|session-b`, channelId: 'ch-b', channelRevision: 1 } },
  };
  const service = createHMemoryService({
    dataDir: root, now: () => NOW, resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
  try {
    const h = service.h416;
    assert.equal(h.setPolicy(OWNER_SCOPE, {
      discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
      contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
    }).ok, true);
    for (const sessionId of ['session-a', 'session-b']) {
      assert.equal(service.grant(OWNER_SCOPE, {
        subjectId: `agent:${sessionId}`, actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
      }).ok, true);
    }
    const propose = (sessionId, content, evidence) => {
      const created = h.proposeCandidate({ workspaceId: WS, sessionId }, {
        actor: `agent:${sessionId}`, purpose: PURPOSE, sourceKind: 'conversation', content, evidenceText: evidence,
      });
      assert.equal(created.ok, true, JSON.stringify(created));
      assert.equal(service.confirm(OWNER_SCOPE, created.memoryId).ok, true);
      return created.memoryId;
    };
    const memA = propose('session-a', '合成W2记忆 鲸歌 不可泄露正文', '合成原句甲');
    const memB = propose('session-b', '合成W2记忆 浪花 不可泄露正文', '合成原句乙');
    const unowned = service.addCandidate(OWNER_SCOPE, { content: '合成W2无主记录 贝壳 不可泄露正文', audience: ['owner'] });
    assert.equal(unowned.ok, true, JSON.stringify(unowned));
    assert.equal(service.confirm(OWNER_SCOPE, unowned.memoryId).ok, true);
    const backup = createPortableArchive({ store: service.store, workspaceId: WS, mode: 'backup', now: () => NOW, ext: h }).archive;
    return { backup, memA, memB, unowned: unowned.memoryId };
  } finally { service.close(); }
}

function targetEnv(overrides = {}) {
  return {
    format: H_TARGET_ENV_FORMAT, schemaVersion: 1, environmentId: 'env_w2_target',
    workspaceId: WS, generatedAt: '2026-12-30T11:00:00.000Z',
    individuals: [
      { ownerId: FISH_A, workspaceId: WS, status: 'active', label: '甲鱼显示名' },
      { ownerId: FISH_B, workspaceId: WS, status: 'active', label: '乙鱼显示名' },
      { ownerId: FISH_C, workspaceId: WS, status: 'archived', label: '丙鱼显示名' },
    ],
    ...overrides,
  };
}
function mapFor(archive, entries, overrides = {}) {
  return {
    format: H_OWNER_MAP_FORMAT, schemaVersion: 1,
    archiveId: archive.archiveId, archiveSha256: archive.checksum.value, workspaceId: archive.scopeId,
    confirmed: { by: 'owner', at: '2026-12-30T11:05:00.000Z' }, entries, ...overrides,
  };
}

test('W2 restore-plan constants match the schema v1 contract', () => {
  assert.equal(H_TARGET_ENV_FORMAT, 'soulheart-h-target-env');
  assert.equal(H_OWNER_MAP_FORMAT, 'soulheart-h-owner-map');
  assert.equal(H_RESTORE_PLAN_SCHEMA_VERSION, 1);
  assert.equal(H_RECOVERY_REPORT_FORMAT, 'soulheart-h-recovery-report');
  assert.equal(H_RECOVERY_REPORT_SCHEMA_VERSION, 1);
});

test('W2 target environment normalization ignores labels/names, enforces unique owners and active/archived status', () => {
  const result = normalizeTargetEnvironment(targetEnv());
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.match(result.digest, /^[0-9a-f]{64}$/);
  assert.equal(result.environment.format, H_TARGET_ENV_FORMAT);
  assert.equal(result.environment.schemaVersion, 1);
  assert.equal(result.environment.individuals.length, 3);
  for (const individual of result.environment.individuals) {
    assert.deepEqual(Object.keys(individual).sort(), ['ownerId', 'status', 'workspaceId']);
    assert.equal('label' in individual, false);
    assert.equal('name' in individual, false);
  }
  // Reordering individuals and changing labels/names must not change the digest:
  // labels never participate in matching or verification.
  const reordered = targetEnv({
    individuals: [
      { ownerId: FISH_C, workspaceId: WS, status: 'archived', name: '改过的名字' },
      { ownerId: FISH_A, workspaceId: WS, status: 'active', label: '另一个标签' },
      { ownerId: FISH_B, workspaceId: WS, status: 'active' },
    ],
  });
  assert.equal(normalizeTargetEnvironment(reordered).digest, result.digest);

  const badCases = [
    [null, 'target-environment-invalid'],
    [targetEnv({ format: 'other-format' }), 'target-environment-format-mismatch'],
    [targetEnv({ schemaVersion: 2 }), 'target-environment-schema-unsupported'],
    [targetEnv({ environmentId: '' }), 'target-environment-field-required'],
    [targetEnv({ workspaceId: ' ' }), 'target-environment-field-required'],
    [targetEnv({ generatedAt: 'not-a-date' }), 'target-environment-generated-at-invalid'],
    [targetEnv({ individuals: 'nope' }), 'target-environment-individuals-invalid'],
    [targetEnv({ individuals: [{ ownerId: '', workspaceId: WS, status: 'active' }] }), 'target-environment-owner-invalid'],
    [targetEnv({ individuals: [{ ownerId: FISH_A, workspaceId: 'ws_other', status: 'active' }] }), 'target-environment-workspace-mismatch'],
    [targetEnv({ individuals: [{ ownerId: FISH_A, workspaceId: WS, status: 'paused' }] }), 'target-environment-status-invalid'],
    [targetEnv({ individuals: [
      { ownerId: FISH_A, workspaceId: WS, status: 'active' },
      { ownerId: FISH_A, workspaceId: WS, status: 'archived' },
    ] }), 'target-environment-owner-duplicate'],
  ];
  for (const [input, code] of badCases) {
    const bad = normalizeTargetEnvironment(input);
    assert.equal(bad.ok, false, `expected failure for ${code}`);
    assert.equal(bad.code, code);
  }
});

test('W2 owner map requires owner confirmation, exact archive identity, active same-workspace targets and rejects collisions', (t) => {
  const { backup } = makeArchive(t);
  const env = normalizeTargetEnvironment(targetEnv());
  assert.equal(env.ok, true);
  const valid = validateOwnerMap(mapFor(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }]), {
    archive: backup, targetEnvironment: env,
  });
  assert.equal(valid.ok, true, JSON.stringify(valid));
  assert.equal(valid.ownerMap.confirmed.by, 'owner');
  assert.equal(valid.ownerMap.entries.length, 1);
  assert.match(valid.digest, /^[0-9a-f]{64}$/);
  assert.equal(valid.targetEnvironmentDigest, env.digest);

  const reordered = validateOwnerMap(mapFor(backup, [
    { sourceOwnerId: FISH_B, targetOwnerId: FISH_A, label: 'ignore me' },
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B, name: 'ignore me too' },
  ]), { archive: backup, targetEnvironment: env });
  assert.equal(reordered.ok, true, JSON.stringify(reordered));
  assert.equal(reordered.ownerMap.entries[0].sourceOwnerId, FISH_A, 'entries are normalized by source owner id');

  const badCases = [
    [mapFor(backup, [], { confirmed: undefined }), 'owner-map-not-confirmed'],
    [mapFor(backup, [], { confirmed: { by: 'agent', at: '2026-12-30T11:05:00.000Z' } }), 'owner-map-not-confirmed'],
    [mapFor(backup, [], { confirmed: { by: 'owner', at: '' } }), 'owner-map-not-confirmed'],
    [mapFor(backup, [], { archiveId: 'other-archive' }), 'owner-map-archive-mismatch'],
    [mapFor(backup, [], { archiveSha256: '0'.repeat(64) }), 'owner-map-archive-sha256-mismatch'],
    [mapFor(backup, [], { workspaceId: 'ws_other' }), 'owner-map-workspace-mismatch'],
    [mapFor(backup, [
      { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
      { sourceOwnerId: FISH_A, targetOwnerId: FISH_A },
    ]), 'owner-map-source-duplicate'],
    [mapFor(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: 'fish_ghost' }]), 'owner-map-target-unknown'],
    [mapFor(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_C }]), 'owner-map-target-not-active'],
    [mapFor(backup, [
      { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
      { sourceOwnerId: 'fish_other', targetOwnerId: FISH_B },
    ]), 'owner-mapping-conflict'],
    [mapFor(backup, [{ sourceOwnerId: FISH_A, targetOwnerId: '乙鱼显示名' }]), 'owner-map-target-unknown'],
    [mapFor(backup, [{ sourceOwnerId: FISH_A }]), 'owner-map-entry-invalid'],
    [mapFor(backup, [], { format: 'other' }), 'owner-map-format-mismatch'],
    [mapFor(backup, [], { schemaVersion: 2 }), 'owner-map-schema-unsupported'],
  ];
  for (const [input, code] of badCases) {
    const bad = validateOwnerMap(input, { archive: backup, targetEnvironment: env });
    assert.equal(bad.ok, false, `expected failure for ${code}`);
    assert.equal(bad.code, code, JSON.stringify(bad));
  }
  const envOtherWorkspace = normalizeTargetEnvironment(targetEnv({ workspaceId: 'ws_other',
    individuals: [{ ownerId: FISH_A, workspaceId: 'ws_other', status: 'active' }] }));
  assert.equal(envOtherWorkspace.ok, true);
  const mismatch = validateOwnerMap(mapFor(backup, []), { archive: backup, targetEnvironment: envOtherWorkspace });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'owner-map-workspace-mismatch');
  assert.equal(mismatch.field, 'target-environment');
  const noEnv = validateOwnerMap(mapFor(backup, []), { archive: backup });
  assert.equal(noEnv.code, 'target-environment-required');
  const shareArchive = { ...backup, mode: 'share' };
  const shareMap = validateOwnerMap({
    ...mapFor(backup, []), archiveId: shareArchive.archiveId, archiveSha256: shareArchive.checksum.value,
  }, { archive: shareArchive, targetEnvironment: env });
  assert.equal(shareMap.ok, false);
  assert.equal(shareMap.code, 'owner-map-archive-not-backup');
});

test('W2 planOwnership without target+map preserves every captured row and never verifies ownership', (t) => {
  const { backup, memA, memB } = makeArchive(t);
  const plan = planOwnership({ archive: backup });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.equal(plan.known, true);
  assert.equal(plan.mapping, 'preserved-unverified');
  assert.equal(plan.verifiedRows.length, 0);
  assert.equal(plan.preservedRows.length, 2);
  assert.equal(plan.preservedRows.every((row) => row.resolution_code === 'target-environment-unverified'), true);
  assert.deepEqual(plan.preservedRows.map((row) => row.owner_id).sort(), [FISH_A, FISH_B]);
  assert.deepEqual(plan.preservedRows.map((row) => row.memory_id).sort(), [memA, memB].sort());
  assert.deepEqual(plan.codes, { 'target-environment-unverified': 2 });
  assert.equal(plan.counts.ownershipRows, 2);
  assert.equal(plan.counts.verifiedRows, 0);
  assert.equal(plan.counts.preservedRows, 2);
  assert.equal(plan.counts.unownedMemories, 3);
  assert.equal(plan.counts.skippedTombstoned, 0);
  assert.equal(plan.targetEnvironment, null);
  assert.equal(plan.ownerMapDigest, null);

  const env = targetEnv();
  assert.equal(planOwnership({ archive: backup, targetEnvironment: env }).code, 'target-environment-and-owner-map-required');
  assert.equal(planOwnership({ archive: backup, ownerMap: mapFor(backup, []) }).code, 'target-environment-and-owner-map-required');

  const invalidTarget = planOwnership({ archive: backup, targetEnvironment: { ...env, format: 'bad' }, ownerMap: mapFor(backup, []) });
  assert.equal(invalidTarget.ok, false);
  assert.equal(invalidTarget.code, 'target-environment-format-mismatch');
  const invalidMap = planOwnership({ archive: backup, targetEnvironment: env, ownerMap: mapFor(backup, [], { confirmed: null }) });
  assert.equal(invalidMap.ok, false);
  assert.equal(invalidMap.code, 'owner-map-not-confirmed');
});

test('W2 planOwnership verifies only uniquely mapped active same-workspace owners and preserves the rest', (t) => {
  const { backup, memA, memB } = makeArchive(t);
  const env = targetEnv();
  const plan = planOwnership({ archive: backup, targetEnvironment: env, ownerMap: mapFor(backup, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
  ]) });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.equal(plan.mapping, 'target-resolved');
  assert.equal(plan.verifiedRows.length, 1);
  assert.equal(plan.verifiedRows[0].memory_id, memA);
  assert.equal(plan.verifiedRows[0].owner_id, FISH_B, 'verified row uses the stable target owner id, not the display name');
  assert.equal(plan.verifiedRows[0].workspace_id, WS);
  assert.equal(plan.preservedRows.length, 1);
  assert.equal(plan.preservedRows[0].memory_id, memB);
  assert.equal(plan.preservedRows[0].owner_id, FISH_B);
  assert.equal(plan.preservedRows[0].resolution_code, 'owner-unmapped');
  assert.deepEqual(plan.decisions, [{ memoryId: memB, code: 'owner-unmapped' }]);
  assert.deepEqual(plan.codes, { 'owner-unmapped': 1 });
  assert.equal(plan.counts.verifiedRows, 1);
  assert.equal(plan.counts.preservedRows, 1);
  assert.equal(plan.counts.unownedMemories, 2);
  assert.equal(plan.targetEnvironment.environmentId, 'env_w2_target');
  assert.match(plan.ownerMapDigest, /^[0-9a-f]{64}$/);
  assert.equal(plan.resolverUsed, false);

  const swap = planOwnership({ archive: backup, targetEnvironment: env, ownerMap: mapFor(backup, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
    { sourceOwnerId: FISH_B, targetOwnerId: FISH_A },
  ]) });
  assert.equal(swap.ok, true, JSON.stringify(swap));
  assert.equal(swap.verifiedRows.length, 2);
  assert.deepEqual(swap.verifiedRows.map((row) => row.owner_id).sort(), [FISH_A, FISH_B]);
  assert.equal(swap.preservedRows.length, 0);
  assert.equal(swap.counts.unownedMemories, 1);
  assert.equal(swap.mapping, 'target-resolved');

  const conflict = planOwnership({ archive: backup, targetEnvironment: env, ownerMap: mapFor(backup, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
    { sourceOwnerId: FISH_B, targetOwnerId: FISH_B },
  ]) });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'owner-mapping-conflict');
});

test('W2 planOwnership keeps the legacy resolver path compatible and still preserves rejected/conflicting rows', (t) => {
  const { backup, memA, memB } = makeArchive(t);
  const seenArgs = [];
  const mixed = planOwnership({
    archive: backup,
    resolveOwner: (args) => {
      seenArgs.push(args);
      if (args.sourceOwnerId === FISH_A) return { ok: true, ownerId: FISH_A, status: 'active' };
      return { ok: false, code: 'owner-archived' };
    },
  });
  assert.equal(mixed.ok, true, JSON.stringify(mixed));
  assert.equal(mixed.mapping, 'target-resolved');
  assert.equal(mixed.resolverUsed, true);
  assert.equal(mixed.verifiedRows.length, 1);
  assert.equal(mixed.verifiedRows[0].memory_id, memA);
  assert.equal(mixed.preservedRows.length, 1);
  assert.equal(mixed.preservedRows[0].memory_id, memB);
  assert.equal(mixed.preservedRows[0].resolution_code, 'owner-archived');
  assert.deepEqual(mixed.decisions, [{ memoryId: memB, code: 'owner-archived' }]);
  for (const args of seenArgs) {
    assert.deepEqual(Object.keys(args).sort(), ['archiveId', 'sourceOwnerId', 'workspaceId']);
    assert.equal(Object.values(args).some((value) => typeof value === 'string' && value.includes('合成')), false);
  }
  const conflict = planOwnership({ archive: backup, resolveOwner: () => ({ ok: true, ownerId: 'fish_merged', status: 'active' }) });
  assert.equal(conflict.ok, true);
  assert.equal(conflict.verifiedRows.length, 0);
  assert.equal(conflict.preservedRows.length, 2);
  assert.deepEqual(conflict.decisions.map((row) => row.code), ['owner-mapping-conflict', 'owner-mapping-conflict']);
  assert.equal(conflict.mapping, 'preserved-unverified');
});

test('W2 planOwnership skips tombstoned ownership and maps legacy archives to legacy-archive-unowned', (t) => {
  const { backup, memA, memB } = makeArchive(t);
  const withTombstone = JSON.parse(JSON.stringify(backup));
  withTombstone.package.tables.tombstones.push({
    id: 'tomb_w2_synthetic', kind: 'memory', object_id: memB, scope_id: WS,
    content_hash: '0'.repeat(64), deleted_at: '2026-12-30T10:30:00.000Z', reason: 'synthetic-delete', meta_json: null,
  });
  const plan = planOwnership({ archive: withTombstone, targetEnvironment: targetEnv(), ownerMap: mapFor(withTombstone, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
  ]) });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.equal(plan.skippedTombstoned, 1);
  assert.equal(plan.verifiedRows.length, 1);
  assert.equal(plan.verifiedRows[0].memory_id, memA);
  assert.equal(plan.preservedRows.length, 0);
  assert.equal(plan.counts.ownershipRows, 2);
  assert.equal(plan.counts.unownedMemories, 1);
  assert.equal(plan.preservedRows.some((row) => row.memory_id === memB), false);

  const legacy = JSON.parse(JSON.stringify(backup));
  delete legacy.package.tables.memoryOwnership;
  delete legacy.manifest.attribution;
  const legacyPlan = planOwnership({ archive: legacy });
  assert.equal(legacyPlan.ok, true, JSON.stringify(legacyPlan));
  assert.equal(legacyPlan.known, false);
  assert.equal(legacyPlan.mapping, 'legacy-archive-unowned');
  assert.equal(legacyPlan.verifiedRows.length, 0);
  assert.equal(legacyPlan.preservedRows.length, 0);
  assert.equal(legacyPlan.counts.unownedMemories, 3);
});

test('W2 ownershipReport is redacted, deterministic and reflects fish visibility', (t) => {
  const { backup, memA, memB, unowned } = makeArchive(t);
  const plan = planOwnership({ archive: backup });
  const first = ownershipReport({ archive: backup, plan, mode: 'preflight', paths: { archive: 'archive.json', out: 'new-dir' } });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.report.format, 'soulheart-h-recovery-report');
  assert.equal(first.report.schemaVersion, 1);
  assert.equal(first.report.kind, 'preflight');
  assert.equal('generatedAt' in first.report, false, 'preflight reports stay deterministic across runs');
  assert.equal(first.report.target, null);
  assert.equal(first.report.ownerMap, null);
  assert.equal(first.report.ownership.mapping, 'preserved-unverified');
  assert.equal(first.report.ownership.fishVisible, false);
  assert.equal(first.report.ownership.preservedFishVisible, false);
  assert.equal(first.report.ownership.counts.ownershipRows, 2);
  assert.equal(first.report.ownership.counts.verifiedRows, 0);
  assert.equal(first.report.ownership.counts.preservedRows, 2);
  assert.deepEqual(first.report.codes, { 'target-environment-unverified': 2 });
  assert.equal(first.report.counts.memories, 3);
  assert.equal(first.report.counts.ownershipRows, 2);
  assert.equal(first.report.counts.verifiedRows, 0);
  assert.equal(first.report.counts.preservedRows, 2);
  assert.equal(first.report.counts.unownedMemories, 3);
  assert.equal(first.report.counts.grantsInactive, true);
  assert.equal(first.report.counts.grantBindingsImported, 0);
  assert.equal(first.report.checks.grantsActive, 0);
  assert.equal(first.report.checks.grantBindings, 0);
  assert.equal(Array.isArray(first.report.recoverySteps), true);
  assert.ok(first.report.recoverySteps.some((step) => step.includes('preflight')));
  assert.ok(first.report.recoverySteps.some((step) => step.includes('rebuild')));
  assert.ok(first.report.recoverySteps.some((step) => step.includes('preserved-unverified')));
  const serialized = JSON.stringify(first.report);
  for (const secret of [FISH_A, FISH_B, FISH_C, memA, memB, unowned, '鲸歌', '浪花', '贝壳', '合成', 'session-a', 'session-b', 'owner-view', '甲鱼显示名', '乙鱼显示名']) {
    assert.equal(serialized.includes(secret), false, `report must not contain ${secret}`);
  }
  assert.equal(serialized.includes('ownerId'), false);
  assert.equal(serialized.includes('"decisions"'), false);
  const second = ownershipReport({ archive: backup, plan, mode: 'preflight', paths: { archive: 'archive.json', out: 'new-dir' } });
  assert.equal(second.digest, first.digest);
  assert.deepEqual(second.report, first.report);

  const envPlan = planOwnership({ archive: backup, targetEnvironment: targetEnv(), ownerMap: mapFor(backup, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
  ]) });
  const withMap = ownershipReport({ archive: backup, plan: envPlan, mode: 'preflight' });
  assert.equal(withMap.ok, true);
  assert.equal(withMap.report.ownership.mapping, 'target-resolved');
  assert.equal(withMap.report.ownership.fishVisible, true);
  assert.equal(withMap.report.ownership.preservedFishVisible, false);
  assert.equal(withMap.report.ownership.counts.verifiedRows, 1);
  assert.equal(withMap.report.ownership.counts.preservedRows, 1);
  assert.equal(withMap.report.target.environmentId, 'env_w2_target');
  assert.equal(withMap.report.target.workspaceId, WS);
  assert.match(withMap.report.target.digest, /^[0-9a-f]{64}$/);
  assert.equal(withMap.report.ownerMap.confirmedBy, 'owner');
  assert.equal(withMap.report.ownerMap.digest, envPlan.ownerMapDigest);
  assert.deepEqual(withMap.report.codes, { 'owner-unmapped': 1 });
  const withMapSerialized = JSON.stringify(withMap.report);
  for (const secret of [FISH_A, FISH_B, FISH_C, memA, memB, '鲸歌', 'session-a', 'session-b']) {
    assert.equal(withMapSerialized.includes(secret), false, `mapped report must not contain ${secret}`);
  }
});
