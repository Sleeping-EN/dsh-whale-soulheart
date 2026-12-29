import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createSoulheartHMemory416Tools } from '../src/host/h-memory-416-tools.js';

test('H 4.16 agent tools only propose candidates and evidence-backed reinforcement under owner policy and session grants', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h416-tools-'));
  const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-29T10:00:00.000Z') });
  const owner = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
  try {
    const h = service.h416;
    const tools = createSoulheartHMemory416Tools({ hMemory: service, moodWorkspaces: { forSession: async (session) => ({ id: 'ws-a' }) } });
    const byName = (name) => tools.definitions.find((definition) => definition.name === name);
    assert.deepEqual(tools.definitions.map((definition) => definition.name), ['soulheart_h_memory_propose', 'soulheart_h_memory_reinforce']);
    const exec = (sessionId) => ({ agent: { session: { id: sessionId } } });
    assert.equal((await byName('soulheart_h_memory_propose').execute({ content: '合成工具候选', evidenceText: '合成证据', purpose: 'learn' }, exec('session-s-a'))).code, 'autonomy-disabled');
    h.setPolicy(owner, { discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true, allowedSources: ['conversation'] });
    assert.equal((await byName('soulheart_h_memory_propose').execute({ content: '合成工具候选', evidenceText: '合成证据', purpose: 'learn' }, exec('session-s-a'))).code, 'not-authorized');
    service.grant(owner, { subjectId: 'agent:session-s-a', actions: ['write', 'reinforce'], purposes: ['learn'], expiresAt: null });
    assert.equal((await byName('soulheart_h_memory_propose').execute({ content: '合成工具候选', evidenceText: '合成证据' }, exec('session-s-a'))).code, 'purpose-required');
    assert.equal((await byName('soulheart_h_memory_propose').execute({ content: '合成工具候选', evidenceText: '合成证据', purpose: 'other' }, exec('session-s-a'))).code, 'not-authorized');
    const proposed = await byName('soulheart_h_memory_propose').execute({ content: '合成工具候选', evidenceText: '合成证据，来源会话', sourceRef: 'turn:7', purpose: 'learn' }, exec('session-s-a'));
    assert.equal(proposed.ok, true, JSON.stringify(proposed));
    assert.equal(proposed.status, 'candidate');
    assert.equal(proposed.autoConfirmed, false);
    assert.equal(service.search(owner, { query: '合成工具候选' }).items.length, 0);

    const visible = service.addCandidate(owner, { content: '合成工具加强 只给会话甲', audience: ['owner', 'session:session-s-a'] });
    service.confirm(owner, visible.memoryId);
    service.grant(owner, { subjectId: 'agent:session-s-b', actions: ['reinforce'], purposes: ['learn'], expiresAt: null });
    const wrongSession = await byName('soulheart_h_memory_reinforce').execute({ memoryId: visible.memoryId, evidenceEventId: 'evt-b', basis: '无受众依据', purpose: 'learn' }, exec('session-s-b'));
    assert.equal(wrongSession.code, 'not-authorized', 'grant alone cannot reinforce a memory outside the session audience');
    const before = service.store.memoryRow(visible.memoryId);
    const reinforced = await byName('soulheart_h_memory_reinforce').execute({ memoryId: visible.memoryId, evidenceEventId: 'evt-a', basis: '会话甲合成依据', purpose: 'learn' }, exec('session-s-a'));
    assert.equal(reinforced.ok, true, JSON.stringify(reinforced));
    assert.equal(reinforced.changed, true);
    assert.equal(reinforced.after, 0.6);
    const after = service.store.memoryRow(visible.memoryId);
    assert.equal(after.content, before.content);
    assert.equal(after.confidence, before.confidence);
    const repeat = await byName('soulheart_h_memory_reinforce').execute({ memoryId: visible.memoryId, evidenceEventId: 'evt-a', basis: '会话甲合成依据', purpose: 'learn' }, exec('session-s-a'));
    assert.equal(repeat.deduplicated, true);
    assert.equal(service.store.memoryRow(visible.memoryId).recall_weight, 0.6);
    const evidence = service.store.db.prepare('SELECT * FROM reinforcement_events WHERE memory_id=?').all(visible.memoryId);
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].reason, '会话甲合成依据');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});
