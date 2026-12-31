import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const WS = 'ws_r1_h_write';
const FISH_A = 'fish_a';
const FISH_B = 'fish_b';
const NOW = Date.parse('2026-12-30T11:00:00.000Z');

function binding(ownerId, sessionId, channelRevision = 1) {
  return {
    ok: true,
    binding: {
      ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
      channelId: `ch-${ownerId}`, channelRevision,
    },
  };
}

function mkroot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r1-h-write-'));
}

test('R1-01: owner-bound H writes receive live ownership; lookup, tombstones and G candidates stay fish-scoped', () => {
  const root = mkroot();
  const resolutions = {
    'session-a': binding(FISH_A, 'session-a'),
    'session-b': binding(FISH_B, 'session-b'),
  };
  const service = createHMemoryService({
    dataDir: root,
    now: () => NOW,
    resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
  try {
    const ownerScope = { workspaceId: WS, sessionId: 'session-a', contextAudience: 'owner' };
    const aScope = {
      ...ownerScope, ownerId: FISH_A, ownerBindingRevision: 1,
    };
    const bScope = {
      workspaceId: WS, sessionId: 'session-b', contextAudience: 'owner',
      ownerId: FISH_B, ownerBindingRevision: 1,
    };
    const legacy = service.addCandidate(aScope, {
      content: '合成旧库未归属 星空旧页', audience: ['owner'], idempotencyKey: 'legacy-key',
    });
    assert.equal(legacy.ok, true, JSON.stringify(legacy));
    assert.equal(service.store.db.prepare('SELECT 1 AS n FROM h419_memory_ownership WHERE memory_id=?').get(legacy.memoryId), undefined,
      'owner-management writes stay unowned even when the current conversation has a fish');
    assert.equal(service.store.meta('schema_version'), '1',
      'an H store with only owner-management legacy data stays readable by older builds');
    assert.equal(service.confirm(ownerScope, legacy.memoryId).ok, true);

    const owned = service.addCandidate(aScope, {
      content: '合成甲鱼新记忆 海风里的蓝鲸', audience: ['owner'], idempotencyKey: 'fish-a-key',
      ownerBoundWrite: true,
    });
    assert.equal(owned.ok, true, JSON.stringify(owned));
    const ownership = service.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(owned.memoryId);
    assert.equal(ownership.owner_id, FISH_A);
    assert.equal(ownership.workspace_id, WS);
    assert.deepEqual(JSON.parse(ownership.source_audience_json), ['owner']);
    const source = JSON.parse(ownership.source_conversation_json);
    assert.equal(source.sessionId, 'session-a');
    assert.equal(source.channelRevision, 1);
    assert.equal(service.confirm(aScope, owned.memoryId).ok, true);
    assert.equal(service.store.meta('schema_version'), '2',
      'the first owner-attributed row engages the downgrade barrier');

    assert.equal(service.continuityLookup({ workspaceId: WS, ownerId: FISH_A, idempotencyKey: 'fish-a-key' }).found, true);
    assert.equal(service.continuityLookup({ workspaceId: WS, ownerId: FISH_B, idempotencyKey: 'fish-a-key' }).found, false);
    assert.equal(service.continuityLookup({ workspaceId: WS, ownerId: FISH_B, idempotencyKey: 'legacy-key' }).found, false);
    assert.equal(service.continuityLookup({ workspaceId: WS, idempotencyKey: 'fish-a-key' }).code, 'owner-required');
    assert.equal(service.continuityMemoryById({ workspaceId: WS, ownerId: FISH_A, memoryId: owned.memoryId }).found, true);
    assert.equal(service.continuityMemoryById({ workspaceId: WS, ownerId: FISH_B, memoryId: owned.memoryId }).found, false);
    assert.equal(service.continuityMemoryById({ workspaceId: WS, ownerId: FISH_B, memoryId: legacy.memoryId }).found, false);
    assert.equal(service.continuityMemoryById({ workspaceId: WS, memoryId: owned.memoryId }).code, 'owner-required');

    assert.equal(service.candidateForG(aScope, { memoryId: owned.memoryId }).ok, true);
    assert.equal(service.candidateForG(bScope, { memoryId: owned.memoryId }).code, 'ownership-mismatch');
    assert.equal(service.candidateForG(aScope, { memoryId: legacy.memoryId }).code, 'ownership-mismatch');
    assert.equal(service.validateCandidateForG(aScope, { memoryId: owned.memoryId }).ok, true);
    assert.equal(service.validateCandidateForG(bScope, { memoryId: owned.memoryId }).code, 'ownership-mismatch');
    assert.equal(service.validateCandidateForG(aScope, { memoryId: legacy.memoryId }).code, 'ownership-mismatch');

    const before = service.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n;
    const wrongOwner = service.addCandidate({ ...aScope, ownerId: FISH_B }, {
      content: '合成错误归属，不应写入', audience: ['owner'], idempotencyKey: 'wrong-owner-key',
      ownerBoundWrite: true,
    });
    assert.equal(wrongOwner.ok, false);
    assert.equal(wrongOwner.code, 'persona-owner-changed');
    const oldGeneration = service.addCandidate({ ...aScope, ownerBindingRevision: 9 }, {
      content: '合成旧代次，不应写入', audience: ['owner'], idempotencyKey: 'old-generation-key',
      ownerBoundWrite: true,
    });
    assert.equal(oldGeneration.ok, false);
    assert.equal(oldGeneration.code, 'binding-changed');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, before,
      'failed binding checks leave no candidate row behind');

    assert.equal(service.deleteMemory(aScope, owned.memoryId, { confirm: true, reason: 'test-owned-tombstone' }).ok, true);
    const ownedTombstone = service.store.db.prepare(
      "SELECT content_hash FROM tombstones WHERE kind='memory' AND object_id=?",
    ).get(owned.memoryId);
    assert.ok(ownedTombstone?.content_hash);
    assert.equal(service.continuityTombstone({
      workspaceId: WS, ownerId: FISH_A, contentHash: ownedTombstone.content_hash,
    }).tombstoned, true);
    assert.equal(service.continuityTombstone({
      workspaceId: WS, ownerId: FISH_B, contentHash: ownedTombstone.content_hash,
    }).tombstoned, false);
    assert.equal(service.continuityTombstone({
      workspaceId: WS, contentHash: ownedTombstone.content_hash,
    }).code, 'owner-required');

    assert.equal(service.deleteMemory(ownerScope, legacy.memoryId, { confirm: true, reason: 'test-legacy-tombstone' }).ok, true);
    const legacyTombstone = service.store.db.prepare(
      "SELECT content_hash FROM tombstones WHERE kind='memory' AND object_id=?",
    ).get(legacy.memoryId);
    assert.ok(legacyTombstone?.content_hash);
    assert.equal(service.continuityTombstone({
      workspaceId: WS, ownerId: FISH_A, contentHash: legacyTombstone.content_hash,
    }).tombstoned, false, 'an unowned legacy tombstone never blocks a fish target');

    resolutions['session-a'] = binding(FISH_A, 'session-a', 2);
    const rebound = service.addCandidate(aScope, {
      content: '合成重新绑定后旧代次，不应写入', audience: ['owner'], idempotencyKey: 'rebound-key',
      ownerBoundWrite: true,
    });
    assert.equal(rebound.ok, false);
    assert.equal(rebound.code, 'binding-changed');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, before - 2);
  } finally {
    service.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
