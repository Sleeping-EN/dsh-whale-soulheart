import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerSoulheartRpc } from '../src/host/rpc.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const T0 = Date.parse('2026-12-29T10:00:00.000Z');
const scope = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };

function mountH(hMemory, diaryScope) {
  let endpoint; let dispose;
  const ctx = { inject(names, callback) {
    assert.deepEqual(names, ['connection']);
    callback({ connection: { fetch: { register(value) { endpoint = value; return () => {}; } } }, effect(setup) { dispose = setup(); } });
  } };
  registerSoulheartRpc(ctx, { snapshot: async () => ({}) }, null, null, null, null, null, null,
    null, null, diaryScope, null, hMemory);
  assert.ok(endpoint);
  return { endpoint, dispose };
}
async function call(endpoint, method, payload = {}) {
  const response = await endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'h416-rpc', payload: { method, payload } }),
  }));
  const body = await response.json();
  assert.equal(body.type, 'server-response');
  return Object.prototype.hasOwnProperty.call(body.result, 'value') ? body.result.value : body.result;
}

test('H 4.16 RPC exposes status, policy confirm, session grants, details, takeover preview/apply and portable export', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h416-rpc-'));
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  const diaryScope = async (payload) => {
    if (!payload || payload.workspaceId !== scope.workspaceId || payload.sessionId !== scope.sessionId
      || payload.contextAudience !== scope.contextAudience) return { ok: false, code: 'diary-scope-denied' };
    return { ok: true, scope: { ...scope } };
  };
  const { endpoint } = mountH(service, diaryScope);
  try {
    let result = await call(endpoint, 'h416.status', scope);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.policy.discoveryEnabled, false);
    assert.equal(result.policy.autoMemoryEnabled, false);
    assert.equal(result.policy.contextEnabled, false);
    assert.equal(result.provider.primaryWrite, null);
    result = await call(endpoint, 'h416.policySet', { ...scope, discoveryEnabled: true });
    assert.equal(result.code, 'confirmation-required');
    result = await call(endpoint, 'h416.policySet', { ...scope, confirm: true, discoveryEnabled: true, autoMemoryEnabled: true,
      autoReinforceEnabled: true, contextEnabled: true, contextPurpose: 'chat', allowedSources: ['conversation'], revision: 0 });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.policy.revision, 1);
    assert.equal((await call(endpoint, 'h416.policySet', { ...scope, confirm: true, revision: 0, autoMemoryEnabled: false })).code, 'policy-revision-conflict');
    result = await call(endpoint, 'h416.grantSession', { ...scope, actions: ['read', 'context', 'write', 'reinforce'], purposes: ['chat', 'learn'] });
    assert.equal(result.ok, true, JSON.stringify(result));
    const grants = await call(endpoint, 'h.grants', scope);
    const grant = grants.items.find((item) => item.id === result.grantId);
    assert.deepEqual(grant.actions, ['read', 'context', 'write', 'reinforce']);
    assert.deepEqual(grant.purposes, ['chat', 'learn']);
    result = await call(endpoint, 'h416.grantSession', { ...scope, actions: ['delete'], purposes: ['*'] });
    assert.equal(result.code, 'invalid-grant-actions');
    const memory = service.addCandidate(scope, { content: '合成 RPC 记忆 星河', audience: ['owner', 'session:session-s-a'] });
    service.confirm(scope, memory.memoryId);
    result = await call(endpoint, 'h416.detail', { ...scope, memoryId: memory.memoryId });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.meta.layer, 'confirmed');
    assert.equal(result.times.eventAt, null);
    result = await call(endpoint, 'h416.protectionSet', { ...scope, memoryId: memory.memoryId, pinned: true, protected: true, reason: '合成 RPC 保护' });
    assert.equal(result.ok, true);
    assert.equal(service.store.memoryRow(memory.memoryId).locked, 0);
    result = await call(endpoint, 'h416.timeSet', { ...scope, memoryId: memory.memoryId, eventAt: '2026-12-01T10:00:00+08:00', timeZone: 'Asia/Shanghai', precision: 'minute' });
    assert.equal(result.ok, true, JSON.stringify(result));
    result = await call(endpoint, 'h416.emotionSet', { ...scope, memoryId: memory.memoryId, tags: ['正向', '平静'] });
    assert.equal(result.ok, true);
    result = await call(endpoint, 'h416.weightMappingSet', { ...scope, memoryId: memory.memoryId, enabled: false });
    assert.equal(result.ok, true);
    result = await call(endpoint, 'h416.recall', { ...scope, query: '星河', mode: 'accurate', recordUsage: false });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.items.length, 1);
    result = await call(endpoint, 'h416.portableExport', { ...scope, mode: 'backup' });
    assert.equal(result.ok, true, JSON.stringify(result).slice(0, 300));
    assert.equal(result.archive.mode, 'backup');
    assert.equal(typeof result.archive.checksum.value, 'string');
    assert.ok(result.archive.readable.markdown.includes('合成 RPC 记忆 星河'));
    result = await call(endpoint, 'h416.portableVerify', { ...scope, archive: result.archive });
    assert.equal(result.ok, true, JSON.stringify(result));
    result = await call(endpoint, 'h416.providerObserve', { ...scope, providerId: 'dsh-memory-engine', status: 'active' });
    assert.equal(result.code, 'confirmation-required');
    result = await call(endpoint, 'h416.providerObserve', { ...scope, confirm: true, providerId: 'dsh-memory-engine', status: 'active',
      copyAt: '2026-12-29T09:00:00.000Z', uncoveredScope: '合成未知范围' });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.primaryWrite, null, 'observing a provider never selects it as primary');
    assert.equal(result.primaryUndecided, true);
    assert.equal(result.autoPromotedPrimary, false);
    assert.equal(result.primarySelection.state, 'undecided');
    result = await call(endpoint, 'h416.providerObserve', { ...scope, confirm: true, providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(result.takeover.performed, false, 'no preauth, no switch');
    result = await call(endpoint, 'h416.takeoverPreview', scope);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.previewOnly, true);
    const preview = { previewId: result.previewId, confirmationToken: result.confirmationToken };
    result = await call(endpoint, 'h416.takeoverApply', { ...scope, ...preview, confirm: true });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.primaryWrite, 'soulheart');
    result = await call(endpoint, 'h416.providerObserve', { ...scope, confirm: true, providerId: 'dsh-memory-engine', status: 'restored' });
    assert.equal(result.primaryWrite, 'soulheart', 'restored old provider never silently switches back');
    result = await call(endpoint, 'h416.restorePreview', scope);
    assert.equal(result.ok, true, JSON.stringify(result));
    result = await call(endpoint, 'h416.preauthorize', { ...scope, confirm: true, note: '合成预授权' });
    assert.equal(result.ok, true);
    const authorizationId = result.authorizationId;
    result = await call(endpoint, 'h416.preauthorizeRevoke', { ...scope, authorizationId });
    assert.equal(result.ok, true);
    assert.equal(result.status, 'revoked');
    result = await call(endpoint, 'h416.contextPreview', { ...scope, query: '星河' });
    assert.equal(result.ok, true, JSON.stringify(result));
  } finally {
    try { service.close(); } catch {}
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
});
