import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const WS = 'ws_pa419_h_owner';
const OWNER = { workspaceId: WS, sessionId: 'session-a', contextAudience: 'owner' };
const PURPOSE = 'pa419-purpose';

function binding(ownerId, sessionId, revision = 1) {
  return {
    ok: true,
    binding: {
      ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
      channelId: `ch-${ownerId}`, channelRevision: revision,
    },
  };
}

test('PA419-04/05: H ownership records source; other fish and unowned legacy rows never inject or authorize', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-pa419-h-'));
  const resolutions = {
    'session-a': binding('fish_a', 'session-a', 1),
    'session-b': binding('fish_b', 'session-b', 1),
  };
  const service = createHMemoryService({ dataDir: root, resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' } });
  try {
    const h = service.h416;
    const owner = OWNER;
    const policy = h.setPolicy(owner, {
      discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
      contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
    });
    assert.equal(policy.ok, true, JSON.stringify(policy));
    const grantA = service.grant(owner, {
      subjectId: 'agent:session-a', actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
    });
    assert.equal(grantA.ok, true, JSON.stringify(grantA));
    assert.ok(h.grantBindingFor === undefined); // no accidental public row dump
    const bindingRow = service.store.db.prepare('SELECT * FROM h419_grant_binding WHERE grant_id=?').get(grantA.grantId);
    assert.equal(bindingRow.owner_id, 'fish_a');
    assert.equal(Number(bindingRow.channel_revision), 1);

    const created = h.proposeCandidate(owner, {
      actor: 'agent:session-a', purpose: PURPOSE, sourceKind: 'conversation',
      content: '合成海盐记忆', evidenceText: '合成对话原句甲',
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.stored, true);
    assert.equal(service.confirm(owner, created.memoryId).ok, true);
    const ownership = service.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(created.memoryId);
    assert.equal(ownership.owner_id, 'fish_a');
    assert.equal(ownership.workspace_id, WS);
    assert.equal(JSON.parse(ownership.source_conversation_json).sessionId, 'session-a');
    assert.deepEqual(JSON.parse(ownership.source_audience_json), ['owner']);

    // A pre-4.19 / owner-added row stays unowned: agents never see it, the owner still does.
    const legacy = service.addCandidate(owner, { content: '合成旧库记忆', audience: ['owner', 'session:session-a'] });
    assert.equal(legacy.ok, true, JSON.stringify(legacy));
    assert.equal(service.confirm(owner, legacy.memoryId).ok, true);
    assert.equal(service.store.db.prepare('SELECT 1 AS n FROM h419_memory_ownership WHERE memory_id=?').get(legacy.memoryId), undefined);

    // Re-share the owned memory to B's session audience. Ownership must still block B.
    const shareB = service.correctPreview(owner, created.memoryId, { audience: ['owner', 'session:session-b'] });
    assert.equal(shareB.ok, true, JSON.stringify(shareB));
    assert.equal(service.correctApply(owner, {
      previewId: shareB.previewId, confirmationToken: shareB.confirmationToken, confirm: true,
    }).ok, true);
    const grantB = service.grant(owner, {
      subjectId: 'agent:session-b', actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
    });
    assert.equal(grantB.ok, true, JSON.stringify(grantB));

    const ctxB = h.contextForSession('session-b', '合成海盐记忆');
    assert.equal(ctxB.items.length, 0, 'B has a grant and an audience match, but not ownership');
    const recallB = h.recallMemory({ workspaceId: WS }, {
      actor: 'agent:session-b', purpose: PURPOSE, action: 'read', contextAudience: 'session:session-b', query: '合成海盐记忆',
      recordUsage: false,
    });
    assert.equal(recallB.items.length, 0);
    assert.equal(h.authorizeAgent('session-b', WS, 'read', PURPOSE).ok, true, 'grant itself is valid; memory ownership is separate');
    assert.equal(h.ownsMemory(created.memoryId, { ownerId: 'fish_b', workspaceId: WS }), false);

    // B's identical proposal creates its own memory instead of attaching to A's.
    const createdB = h.proposeCandidate(owner, {
      actor: 'agent:session-b', purpose: PURPOSE, sourceKind: 'conversation',
      content: '合成海盐记忆', evidenceText: '合成对话原句乙',
    });
    assert.equal(createdB.ok, true, JSON.stringify(createdB));
    assert.equal(createdB.stored, true);
    assert.notEqual(createdB.memoryId, created.memoryId);

    // Same audience for A now: A gets own memory but never the unowned legacy row.
    const shareA = service.correctPreview(owner, created.memoryId, { audience: ['owner', 'session:session-a'] });
    assert.equal(service.correctApply(owner, {
      previewId: shareA.previewId, confirmationToken: shareA.confirmationToken, confirm: true,
    }).ok, true);
    const ctxA = h.contextForSession('session-a', '合成海盐记忆');
    assert.equal(ctxA.items.length, 1);
    assert.equal(ctxA.items[0].memoryId, created.memoryId);
    const ctxLegacy = h.contextForSession('session-a', '合成旧库记忆');
    assert.equal(ctxLegacy.items.some((item) => item.memoryId === legacy.memoryId), false, 'legacy ownerless row is not injected');
    assert.ok(service.search(owner, { query: '合成旧库记忆' }).items.some((item) => (item.memoryId ?? item.memory?.id) === legacy.memoryId), 'owner can still review the preserved row');
  } finally {
    service.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('PA419-04: a changed channel generation invalidates the old grant; unbound sessions get no recall or write', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-pa419-h-rev-'));
  const resolutions = { 'session-a': binding('fish_a', 'session-a', 1) };
  const service = createHMemoryService({ dataDir: root, resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' } });
  try {
    const h = service.h416;
    const owner = OWNER;
    h.setPolicy(owner, {
      discoveryEnabled: true, autoMemoryEnabled: true, contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
    });
    assert.equal(service.grant(owner, {
      subjectId: 'agent:session-a', actions: ['read', 'context', 'write'], purposes: [PURPOSE],
    }).ok, true);
    const created = h.proposeCandidate(owner, {
      actor: 'agent:session-a', purpose: PURPOSE, sourceKind: 'conversation',
      content: '合成授权代次记忆', evidenceText: '合成原句',
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(service.confirm(owner, created.memoryId).ok, true);
    const share = service.correctPreview(owner, created.memoryId, { audience: ['owner', 'session:session-a'] });
    assert.equal(service.correctApply(owner, { previewId: share.previewId, confirmationToken: share.confirmationToken, confirm: true }).ok, true);
    assert.equal(h.contextForSession('session-a', '合成授权代次记忆').items.length, 1);

    resolutions['session-a'] = binding('fish_a', 'session-a', 2);
    assert.equal(h.hasContextCandidate('session-a'), false, 'old grant binding is not valid at revision 2');
    assert.equal(h.contextForSession('session-a', '合成授权代次记忆').items.length, 0);
    const denied = h.proposeCandidate(owner, {
      actor: 'agent:session-a', purpose: PURPOSE, sourceKind: 'conversation',
      content: '合成授权代次新写', evidenceText: '合成原句二',
    });
    assert.equal(denied.code, 'not-authorized');

    const regrant = service.grant(owner, {
      subjectId: 'agent:session-a', actions: ['read', 'context', 'write'], purposes: [PURPOSE],
    });
    assert.equal(regrant.ok, true, JSON.stringify(regrant));
    assert.equal(h.contextForSession('session-a', '合成授权代次记忆').items.length, 1);

    resolutions['session-a'] = { ok: false, code: 'channel-not-bound' };
    assert.equal(h.contextForSession('session-a', '合成授权代次记忆').items.length, 0);
    assert.equal(h.hasContextCandidate('session-a'), false);
    const unbound = h.proposeCandidate(owner, {
      actor: 'agent:session-a', purpose: PURPOSE, sourceKind: 'conversation',
      content: '合成未绑定写入', evidenceText: '合成原句三',
    });
    assert.equal(unbound.code, 'channel-not-bound');
  } finally {
    service.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
