import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-31T10:00:00+08:00');
const AGENT = 'agent:session-s-a';
const SESSION = 'session:session-s-a';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-pa420-w3-hist-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

function searchAsAgent(service, query, includeHistory = false) {
  return service.store.searchMemory({
    actor: AGENT, query, purpose: 'chat', contextAudience: SESSION, includeHistory,
  });
}

function ownerHistory(service, query) {
  return service.store.searchMemory({ actor: 'ws-a', query, includeHistory: true });
}

function applyPatch(service, memoryId, patch) {
  const preview = service.correctPreview(OWNER, memoryId, patch);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = service.correctApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return preview;
}

test('W3 narrowing the audience withdraws old versions from includeHistory while the owner keeps full history', () => {
  const root = mkroot('narrow');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const added = service.addCandidate(OWNER, {
      content: '合成受众收窄记忆 海盐味', audience: ['owner', SESSION],
    });
    assert.equal(service.confirm(OWNER, added.memoryId).ok, true);
    assert.equal(service.grant(OWNER, { subjectId: AGENT, actions: ['read'], purposes: ['chat'], expiresAt: null }).ok, true);
    assert.equal(searchAsAgent(service, '海盐味').total, 1, 'session can read before narrowing');
    assert.equal(searchAsAgent(service, '海盐味', true).total, 2, 'both current versions are visible before narrowing');

    const preview = applyPatch(service, added.memoryId, { audience: ['owner'] });
    assert.equal(preview.after.audience.includes(SESSION), false);

    assert.equal(searchAsAgent(service, '海盐味').total, 0, 'current memory is no longer accessible');
    const afterNarrow = searchAsAgent(service, '海盐味', true);
    assert.equal(afterNarrow.ok, true);
    assert.equal(afterNarrow.total, 0, 'includeHistory must not resurrect old versions after audience narrowing');
    assert.deepEqual(afterNarrow.items, []);
    const historyAsAgent = service.store.getHistory({ memoryId: added.memoryId, actor: AGENT, purpose: 'chat', contextAudience: SESSION });
    assert.equal(historyAsAgent.code, 'not-found');
    const detailAsAgent = service.store.getMemory({ memoryId: added.memoryId, actor: AGENT, purpose: 'chat', contextAudience: SESSION });
    assert.equal(detailAsAgent.code, 'not-found');

    // The responsible owner is not harmed: full current + historical views.
    assert.equal(service.search(OWNER, { query: '海盐味' }).items.length, 1);
    const ownerSearch = ownerHistory(service, '海盐味');
    assert.equal(ownerSearch.ok, true);
    assert.equal(ownerSearch.total, 3, 'owner still sees all three versions');
    assert.deepEqual(new Set(ownerSearch.items.map((item) => item.versionNo)), new Set([1, 2, 3]));
    const ownerVersions = service.store.getHistory({ memoryId: added.memoryId, actor: 'ws-a' });
    assert.equal(ownerVersions.ok, true);
    assert.equal(ownerVersions.versions.length, 3);
    const ownerContext = service.store.getHistory({ memoryId: added.memoryId, actor: 'ws-a', contextAudience: 'owner' });
    assert.equal(ownerContext.ok, true);
    assert.equal(ownerContext.versions.length, 3, 'owner audience filter keeps the whole history');
    const detail = service.detail(OWNER, added.memoryId);
    assert.equal(detail.ok, true);
    assert.equal(detail.history.length, 3);

    // Revoking the read grant removes history for the agent as well.
    const grant = service.grants(OWNER).items.find((item) => item.subjectId === AGENT);
    assert.equal(service.revokeGrant(OWNER, grant.id).ok, true);
    assert.equal(searchAsAgent(service, '海盐味', true).total, 0);
    assert.equal(ownerHistory(service, '海盐味').total, 3, 'grant revocation never affects the owner');
  } finally { cleanup(service, root); }
});

test('W3 widening the audience never exposes an older, narrower version to the session', () => {
  const root = mkroot('widen');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const added = service.addCandidate(OWNER, { content: '合成受众扩宽记忆 星尘', audience: ['owner'] });
    assert.equal(service.confirm(OWNER, added.memoryId).ok, true);
    assert.equal(service.grant(OWNER, { subjectId: AGENT, actions: ['read'], purposes: ['chat'], expiresAt: null }).ok, true);
    assert.equal(searchAsAgent(service, '星尘').total, 0);
    assert.equal(searchAsAgent(service, '星尘', true).total, 0);

    applyPatch(service, added.memoryId, { audience: ['owner', SESSION] });
    assert.equal(searchAsAgent(service, '星尘').total, 1, 'current record is now shared');
    const widened = searchAsAgent(service, '星尘', true);
    assert.equal(widened.ok, true);
    assert.equal(widened.total, 1, 'only the version whose snapshot allows the session is returned');
    assert.deepEqual(widened.items.map((item) => item.versionNo), [3]);
    assert.equal(widened.items.some((item) => item.versionNo === 1 || item.versionNo === 2), false,
      'older owner-only snapshots stay hidden after widening');
    const history = service.store.getHistory({ memoryId: added.memoryId, actor: AGENT, purpose: 'chat', contextAudience: SESSION });
    assert.equal(history.ok, true);
    assert.deepEqual(history.versions.map((version) => version.versionNo), [3]);
    assert.equal(ownerHistory(service, '星尘').total, 3, 'owner still sees every snapshot');
  } finally { cleanup(service, root); }
});

test('W3 deleted memories leave no history reachable through includeHistory', () => {
  const root = mkroot('deleted');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const added = service.addCandidate(OWNER, {
      content: '合成删除历史记忆 松果', audience: ['owner', SESSION],
    });
    assert.equal(service.confirm(OWNER, added.memoryId).ok, true);
    assert.equal(service.grant(OWNER, { subjectId: AGENT, actions: ['read'], purposes: ['chat'], expiresAt: null }).ok, true);
    assert.equal(searchAsAgent(service, '松果', true).total, 2);
    const preview = service.deletePreview(OWNER, added.memoryId);
    assert.equal(preview.ok, true);
    const deleted = service.deleteMemory(OWNER, added.memoryId, { confirm: true, purgeSourceCopies: true });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    assert.equal(searchAsAgent(service, '松果', true).total, 0);
    assert.equal(ownerHistory(service, '松果').total, 0);
    assert.equal(service.store.getHistory({ memoryId: added.memoryId, actor: 'ws-a' }).code, 'not-found');
    assert.equal(service.detail(OWNER, added.memoryId).code, 'not-found');
  } finally { cleanup(service, root); }
});
