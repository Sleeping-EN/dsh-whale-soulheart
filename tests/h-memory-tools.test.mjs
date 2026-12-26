import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createSoulheartHMemoryTools } from '../src/host/h-memory-tools.js';

test('H agent tools are explicit, purpose+grant scoped, read-only and deny context without a context grant', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-tools-'));
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-27T02:00:00+08:00') });
  try {
    const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
    const added = service.addCandidate(scope, { content: '工具测试 紫藤花', audience: ['session:s-a'] });
    assert.equal(service.confirm(scope, added.memoryId).ok, true);
    const before = service.store.memoryRow(added.memoryId);
    const beforeVersions = service.store.db.prepare('SELECT COUNT(*) AS n FROM memory_versions WHERE memory_id=?').get(added.memoryId).n;
    const tools = createSoulheartHMemoryTools({ hMemory: service, moodWorkspaces: { forSession: async () => ({ id: 'ws-a' }) } });
    const def = (name) => tools.definitions.find((x) => x.name === name);
    const exec = { agent: { session: { id: 's-a' } } };
    assert.equal((await def('soulheart_h_memory_search').execute({ query: '紫藤花', purpose: 'check' }, exec)).code, 'not-authorized');
    assert.equal((await def('soulheart_h_memory_search').execute({ query: '紫藤花' }, exec)).code, 'purpose-required');
    service.grant(scope, { subjectId: 'agent:s-a', actions: ['read'], purposes: ['check'], expiresAt: null });
    assert.equal((await def('soulheart_h_memory_search').execute({ query: '紫藤花', purpose: 'other' }, exec)).code, 'not-authorized');
    const searched = await def('soulheart_h_memory_search').execute({ query: '紫藤花', purpose: 'check' }, exec);
    assert.equal(searched.ok, true);
    assert.equal((await def('soulheart_h_memory_context').execute({ query: '紫藤花', purpose: 'check' }, exec)).code, 'not-authorized', 'a read grant is not a context grant');
    service.grant(scope, { subjectId: 'agent:s-a', actions: ['context'], purposes: ['check'], expiresAt: null });
    const context = await def('soulheart_h_memory_context').execute({ query: '紫藤花', purpose: 'check' }, exec);
    assert.equal(context.ok, true);
    const got = await def('soulheart_h_memory_get').execute({ memoryId: added.memoryId, purpose: 'check' }, exec);
    assert.equal(got.ok, true);
    assert.equal(got.memory.id, added.memoryId);
    const after = service.store.memoryRow(added.memoryId);
    const afterVersions = service.store.db.prepare('SELECT COUNT(*) AS n FROM memory_versions WHERE memory_id=?').get(added.memoryId).n;
    assert.deepEqual(after, before, 'tool reads do not change content, weight, lock or status');
    assert.equal(afterVersions, beforeVersions);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});
