import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerSoulheartRpc } from '../src/host/rpc.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const T0 = Date.parse('2026-12-28T10:00:00+08:00');
const EVENT_AT = '2026-12-26T10:00:00+08:00';
const SAME_DAY = Date.parse('2026-12-26T20:00:00+08:00');
const LATER = Date.parse('2026-12-28T10:00:00+08:00');
const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };

function mountH(hMemory, diaryScope) {
  let endpoint;
  let dispose;
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['connection']);
      callback({
        connection: { fetch: { register(value) { endpoint = value; return () => {}; } } },
        effect(setup) { dispose = setup(); },
      });
    },
  };
  registerSoulheartRpc(ctx, { snapshot: async () => ({}) }, null, null, null, null, null, null,
    null, null, diaryScope, null, hMemory);
  assert.ok(endpoint);
  return { endpoint, dispose };
}
async function call(endpoint, method, payload = {}) {
  const response = await endpoint.fetch(new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: 'h-rpc', payload: { method, payload } }),
  }));
  const body = await response.json();
  assert.equal(body.type, 'server-response');
  return body.result;
}
function makeHarness({ allow = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-rpc-'));
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  const diaryScope = async (payload) => {
    if (!allow) return { ok: false, code: 'diary-scope-denied' };
    if (!payload || payload.workspaceId !== scope.workspaceId || payload.sessionId !== scope.sessionId
      || payload.contextAudience !== scope.contextAudience) return { ok: false, code: 'diary-scope-denied' };
    return { ok: true, scope: { ...scope } };
  };
  const { endpoint } = mountH(service, diaryScope);
  return {
    root, service, endpoint,
    close() { try { service.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} },
  };
}
async function addPerson(endpoint, displayName, kind) {
  const result = await call(endpoint, 'h.personAdd', { ...scope, displayName, kind });
  assert.equal(result.value.ok, true, JSON.stringify(result));
  return result.value.personId;
}

test('H RPC: people, aliases, bindings, structured add, render, revision and confirmed correction flow', async () => {
  const h = makeHarness();
  try {
    const list = await call(h.endpoint, 'h.personList', scope);
    assert.equal(list.ok, true);
    assert.equal(list.value.items.length, 0);
    const aliasList = await call(h.endpoint, 'h.people', scope);
    assert.equal(aliasList.value.ok, true);
    const shengen = await addPerson(h.endpoint, '晟恩', 'user');
    const xx = await addPerson(h.endpoint, '小小汐', 'agent');
    const xi = await addPerson(h.endpoint, '小汐', 'other');
    const hx = await addPerson(h.endpoint, '海星', 'other');
    const renamed = await call(h.endpoint, 'h.personRename', { ...scope, personId: hx, name: '海星改' });
    assert.equal(renamed.value.ok, true);
    assert.equal(renamed.value.personId, hx);
    const alias = await call(h.endpoint, 'h.personAliasAdd', { ...scope, personId: hx, name: '海星', nameKind: 'alias' });
    assert.equal(alias.value.ok, true);
    assert.equal((await call(h.endpoint, 'h.personResolve', { ...scope, name: '海星' })).value.items[0].personId, hx);
    assert.equal((await call(h.endpoint, 'h.personRename', { ...scope, personId: hx, name: '海星' })).value.ok, true);
    assert.equal((await call(h.endpoint, 'h.identityBind', { ...scope, role: 'owner', personId: shengen })).value.ok, true);
    assert.equal((await call(h.endpoint, 'h.identityBind', { ...scope, role: 'agent', personId: xx })).value.ok, true);
    let bindings = await call(h.endpoint, 'h.identityBindings', scope);
    assert.equal(bindings.value.items.length, 2);
    assert.equal((await call(h.endpoint, 'h.identityUnbind', { ...scope, role: 'owner' })).value.ok, true);
    bindings = await call(h.endpoint, 'h.identityBindings', scope);
    assert.equal(bindings.value.items.length, 1);
    assert.equal((await call(h.endpoint, 'h.identityBind', { ...scope, role: 'owner', personId: shengen })).value.ok, true);

    const added = await call(h.endpoint, 'h.add', {
      ...scope, content: '晟恩夸小小汐好看', idempotencyKey: 'rpc-1',
      utterance: { quotePolicy: 'stored', rawText: '你今天真好看', speakerPersonId: shengen, listenerPersonId: xx, occurredAt: EVENT_AT },
      claims: [{ predicate: '夸', objectText: '好看', occurredAt: EVENT_AT, certainty: 'confirmed',
        roles: [{ role: 'actor', personId: shengen }, { role: 'target', personId: xx }] }],
    });
    assert.equal(added.value.ok, true, JSON.stringify(added));
    const memoryId = added.value.memoryId;
    assert.equal((await call(h.endpoint, 'h.confirm', { ...scope, memoryId })).value.ok, true);
    const detail = await call(h.endpoint, 'h.detail', { ...scope, memoryId });
    assert.equal(detail.value.structured.identityStatus, 'resolved');
    assert.equal(detail.value.structured.claims[0].roles[0].personId, shengen);
    assert.equal(detail.value.structured.utterances[0].quoteAvailable, true);

    assert.equal((await call(h.endpoint, 'h.render', { ...scope, memoryId, mode: 'neutral', language: 'zh' })).value.text, '晟恩夸小小汐好看。');
    assert.equal((await call(h.endpoint, 'h.render', {
      ...scope, memoryId, mode: 'recall', viewerPersonId: xx, addresseePersonId: shengen,
      language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER,
    })).value.text, '你那天夸我好看。');
    assert.equal((await call(h.endpoint, 'h.render', {
      ...scope, memoryId, mode: 'diary', viewerPersonId: xx, language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: SAME_DAY,
    })).value.text, '晟恩今天夸我好看了。');
    const quote = await call(h.endpoint, 'h.render', { ...scope, memoryId, mode: 'quote', language: 'zh' });
    assert.equal(quote.value.text, '晟恩说“你今天真好看”。');
    assert.equal(quote.value.quote.available, true);
    const revision = await call(h.endpoint, 'h.memoryRevision', { ...scope, memoryId });
    assert.equal(revision.value.ok, true);
    assert.equal(revision.value.revisionToken.versionNo >= 2, true);
    assert.equal((await call(h.endpoint, 'h.search', { ...scope, query: '夸' })).value.items.length, 1);

    const preview = await call(h.endpoint, 'h.correctPreview', {
      ...scope, memoryId, patch: { content: '晟恩夸小汐好看', claims: [{ predicate: '夸', objectText: '好看',
        occurredAt: EVENT_AT, roles: [{ role: 'actor', personId: shengen }, { role: 'target', personId: xi }] }] },
    });
    assert.equal(preview.value.ok, true, JSON.stringify(preview));
    assert.equal(preview.value.writes, false);
    assert.equal(preview.value.after.content, '晟恩夸小汐好看');
    assert.equal((await call(h.endpoint, 'h.detail', { ...scope, memoryId })).value.memory.content, '晟恩夸小小汐好看');
    assert.equal((await call(h.endpoint, 'h.correctApply', {
      ...scope, previewId: preview.value.previewId, confirmationToken: preview.value.confirmationToken,
    })).value.code, 'confirmation-required');
    assert.equal((await call(h.endpoint, 'h.correctApply', {
      ...scope, previewId: preview.value.previewId, confirmationToken: 'wrong', confirm: true,
    })).value.code, 'confirmation-token-invalid');
    const applied = await call(h.endpoint, 'h.correctApply', {
      ...scope, previewId: preview.value.previewId, confirmationToken: preview.value.confirmationToken, confirm: true,
    });
    assert.equal(applied.value.ok, true, JSON.stringify(applied));
    const after = await call(h.endpoint, 'h.detail', { ...scope, memoryId });
    assert.equal(after.value.memory.content, '晟恩夸小汐好看');
    assert.equal(after.value.structured.claims[0].roles.find((role) => role.role === 'target').personId, xi);
    assert.equal((await call(h.endpoint, 'h.correct', { ...scope, memoryId, content: '晟恩夸小汐好看。' })).value.ok, true);
  } finally { h.close(); }
});

test('H RPC: utteranceAdd/claimAdd, synthesis preview/apply, candidateForG exposure is preview-only', async () => {
  const h = makeHarness();
  try {
    const shengen = await addPerson(h.endpoint, '晟恩', 'user');
    const xx = await addPerson(h.endpoint, '小小汐', 'agent');
    const xi = await addPerson(h.endpoint, '小汐', 'other');
    const plain = await call(h.endpoint, 'h.add', { ...scope, content: '待补充结构的记录 甲', idempotencyKey: 'rpc-plain' });
    assert.equal(plain.value.ok, true);
    const plainId = plain.value.memoryId;
    assert.equal((await call(h.endpoint, 'h.confirm', { ...scope, memoryId: plainId })).value.ok, true);
    const utterance = await call(h.endpoint, 'h.utteranceAdd', {
      ...scope, memoryId: plainId, quotePolicy: 'stored', rawText: '原话', speakerPersonId: shengen,
      listenerPersonId: xx, occurredAt: EVENT_AT, scene: 'chat',
    });
    assert.equal(utterance.value.ok, true, JSON.stringify(utterance));
    const claim = await call(h.endpoint, 'h.claimAdd', {
      ...scope, memoryId: plainId, utteranceId: utterance.value.utteranceId, predicate: '夸', objectText: '好看',
      occurredAt: EVENT_AT, certainty: 'confirmed', roles: [
        { role: 'actor', personId: shengen }, { role: 'target', personId: xx },
      ],
    });
    assert.equal(claim.value.ok, true, JSON.stringify(claim));
    assert.equal((await call(h.endpoint, 'h.render', {
      ...scope, memoryId: plainId, mode: 'neutral', language: 'zh',
    })).value.text, '晟恩夸小小汐好看。');

    const second = await call(h.endpoint, 'h.add', { ...scope, content: '第二条记录 乙', idempotencyKey: 'rpc-plain-2' });
    assert.equal(second.value.ok, true);
    assert.equal((await call(h.endpoint, 'h.confirm', { ...scope, memoryId: second.value.memoryId })).value.ok, true);
    const beforeCount = (await call(h.endpoint, 'h.view', scope)).value.summary.counts.all;
    const synPreview = await call(h.endpoint, 'h.synthesisPreview', {
      ...scope, memoryIds: [plainId, second.value.memoryId], language: 'zh',
    });
    assert.equal(synPreview.value.ok, true, JSON.stringify(synPreview));
    assert.equal(synPreview.value.wrote, false);
    assert.equal((await call(h.endpoint, 'h.view', scope)).value.summary.counts.all, beforeCount);
    assert.equal((await call(h.endpoint, 'h.synthesisApply', {
      ...scope, previewId: synPreview.value.previewId, confirmationToken: synPreview.value.confirmationToken,
    })).value.code, 'confirmation-required');
    const synApply = await call(h.endpoint, 'h.synthesisApply', {
      ...scope, previewId: synPreview.value.previewId, confirmationToken: synPreview.value.confirmationToken, confirm: true,
    });
    assert.equal(synApply.value.ok, true, JSON.stringify(synApply));
    assert.equal(synApply.value.status, 'candidate');
    assert.equal((await call(h.endpoint, 'h.confirm', { ...scope, memoryId: synApply.value.memoryId })).value.ok, true);

    const candidate = await call(h.endpoint, 'h.candidateForG', {
      ...scope, memoryId: plainId, mode: 'neutral', language: 'zh', nowUtcMs: T0, authorizationVersion: 7,
    });
    assert.equal(candidate.value.ok, true, JSON.stringify(candidate));
    assert.equal(candidate.value.previewOnly, true);
    assert.equal(candidate.value.written, false);
    assert.equal(candidate.value.candidate.source, 'h-memory');
    assert.equal(candidate.value.candidate.summary, '晟恩夸小小汐好看。');
    assert.equal(candidate.value.candidate.authorizationVersion, 7);
    assert.equal((await call(h.endpoint, 'h.view', scope)).value.summary.counts.all, beforeCount + 1);
    const valid = await call(h.endpoint, 'h.validateCandidateForG', { ...scope, candidate: candidate.value.candidate });
    assert.equal(valid.value.ok, true);
    assert.equal(valid.value.valid, true);
    assert.equal((await call(h.endpoint, 'h.correct', { ...scope, memoryId: plainId, content: '新的内容' })).value.ok, true);
    const changed = await call(h.endpoint, 'h.validateCandidateForG', { ...scope, candidate: candidate.value.candidate });
    assert.equal(changed.value.ok, false);
    assert.equal(changed.value.code, 'source-changed');
    void xi;
  } finally { h.close(); }
});

test('H RPC: scope denial and service errors stay unchanged; no raw scope bypass', async () => {
  const denied = makeHarness({ allow: false });
  try {
    const view = await call(denied.endpoint, 'h.personList', scope);
    assert.equal(view.value.ok, false);
    assert.equal(view.value.code, 'diary-scope-denied');
    const add = await call(denied.endpoint, 'h.personAdd', { ...scope, displayName: '不应创建', kind: 'user' });
    assert.equal(add.value.ok, false);
    assert.equal(add.value.code, 'diary-scope-denied');
    const render = await call(denied.endpoint, 'h.render', { ...scope, memoryId: 'mem_missing', mode: 'neutral' });
    assert.equal(render.value.code, 'diary-scope-denied');
  } finally { denied.close(); }
  const h = makeHarness();
  try {
    const missing = await call(h.endpoint, 'h.personRename', { ...scope, personId: 'per_missing', name: 'x' });
    assert.equal(missing.value.ok, false);
    assert.equal(missing.value.code, 'not-found');
    const badScope = await call(h.endpoint, 'h.personList', { workspaceId: 'ws-b', sessionId: 's-b', contextAudience: 'owner' });
    assert.equal(badScope.value.ok, false);
    assert.equal(badScope.value.code, 'diary-scope-denied');
    const missingMethod = await call(h.endpoint, 'h.not-a-real-handler', {});
    assert.equal(missingMethod.ok, false);
    assert.equal(missingMethod.error?.code, 'soulheart/unknown-method');
  } finally { h.close(); }
});
