import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openHMemoryStore } from '../src/host/h-memory-store.js';

const NOW0 = Date.parse('2026-12-27T02:00:00+08:00');

function workspace(label) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-${label}-`));
  const clock = { t: NOW0 };
  const service = openHMemoryStore({ rootDir: root, now: () => clock.t });
  return { root, clock, service, close() { try { service.close(); } catch {} fs.rmSync(root, { recursive: true, force: true }); } };
}

function source(service, scopeId = 'ws-a') {
  const r = service.recordSource({ scopeId, actor: scopeId, content: '合成来源：本地手动录入', ref: 'manual', idempotencyKey: `src-${scopeId}` });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.sourceId;
}

function addActive(service, sourceId, content, extra = {}) {
  return service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content, status: 'active',
    epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sourceId], ...extra });
}

test('PA1 audience/workspace separation, grant expiry and revocation enforce filtered reads', () => {
  const w = workspace('audience');
  try {
    const { service, clock } = w;
    const sa = source(service, 'ws-a');
    const sb = service.recordSource({ scopeId: 'ws-b', actor: 'ws-b', content: '合成来源 ws-b', ref: 'manual-b' }).sourceId;
    const ma = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '同名受众 猫叫约定',
      status: 'active', audience: ['shared-aud'], sourceIds: [sa] });
    const mb = service.createMemory({ scopeId: 'ws-b', actor: 'ws-b', kind: 'event', content: '同名受众 猫叫约定',
      status: 'active', audience: ['shared-aud'], sourceIds: [sb] });
    assert.equal(ma.ok && mb.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-a', scopeId: 'ws-a', query: '猫叫' }).items[0].memory.id, ma.memoryId);
    assert.equal(service.searchMemory({ actor: 'ws-b', scopeId: 'ws-b', query: '猫叫' }).items[0].memory.id, mb.memoryId);
    assert.equal(service.searchMemory({ actor: 'ws-a', scopeId: 'ws-b', query: '猫叫' }).items.length, 0, 'no cross-workspace read');
    const sg = service.addGrant({ scopeId: 'ws-a', subjectId: 'ws-c', actions: ['read'], purposes: ['audit'],
      expiresAt: new Date(clock.t + 1000).toISOString(), actor: 'ws-a' });
    assert.equal(sg.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'audit', contextAudience: 'shared-aud' }).items.length, 1);
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'audit' }).items.length, 0, 'context audience required');
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'audit', contextAudience: 'other-aud' }).items.length, 0, 'wrong audience denied');
    clock.t += 2000;
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'audit', contextAudience: 'shared-aud' }).items.length, 0, 'expired grant denied');
    const sg2 = service.addGrant({ scopeId: 'ws-a', subjectId: 'ws-c', actions: ['context'], purposes: ['contextual'], actor: 'ws-a' });
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'contextual', contextAudience: 'shared-aud' }).items.length, 0, 'context grant cannot be used as read');
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'contextual', contextAudience: 'shared-aud', action: 'context' }).items.length, 1);
    assert.equal(service.revokeGrant({ grantId: sg2.grantId, actor: 'ws-a' }).ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-c', query: '猫叫', scopeId: 'ws-a', purpose: 'contextual', contextAudience: 'shared-aud', action: 'context' }).items.length, 0, 'revoked grant denied immediately');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '猫叫' }).items.length, 1, 'owner still reads');
  } finally { w.close(); }
});

test('PA1 capacity full refuses new work without deleting; time, rebuild and reopen preserve IDs, bodies and history', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-capacity-'));
  const clock = { t: NOW0 };
  let service = openHMemoryStore({ rootDir: root, now: () => clock.t, capacity: 2 });
  try {
    const src = source(service);
    const first = addActive(service, src, '容量保留甲 苹果约定', { idempotencyKey: 'cap-a' });
    const second = addActive(service, src, '容量保留乙 柿子约定', { idempotencyKey: 'cap-b' });
    assert.equal(first.ok && second.ok, true);
    const before = [first.memoryId, second.memoryId].map((id) => ({ id, content: service.memoryRow(id).content, versions: service.getHistory({ memoryId: id, actor: 'ws-a' }).versions.length }));
    const third = addActive(service, src, '容量满不应写入 樱桃', { idempotencyKey: 'cap-c' });
    assert.equal(third.ok, false);
    assert.equal(third.code, 'memory-capacity-full');
    assert.equal(service.hasCapacity(), false);
    clock.t += 400 * 86400000;
    const rebuild = service.rebuildIndex();
    assert.equal(rebuild.ok, true);
    service.close();
    service = openHMemoryStore({ rootDir: root, now: () => clock.t, capacity: 2 });
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '苹果约定' }).items[0].memory.id, first.memoryId);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '柿子约定' }).items[0].memory.id, second.memoryId);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '樱桃' }).items.length, 0);
    for (const item of before) {
      assert.equal(service.memoryRow(item.id).content, item.content);
      assert.equal(service.getHistory({ memoryId: item.id, actor: 'ws-a' }).versions.length, item.versions);
    }
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 2, 'no automatic deletion');
  } finally { try { service.close(); } catch {} fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA1 archive, unarchive and lock preserve history; archived is not current searchable', () => {
  const w = workspace('archive');
  try {
    const { service } = w;
    const src = source(service);
    const m = addActive(service, src, '归档保留 柚子茶');
    const archived = service.archiveMemory({ memoryId: m.memoryId, actor: 'ws-a' });
    assert.equal(archived.status, 'archived');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '柚子茶' }).items.length, 0);
    assert.equal(service.listForScope({ actor: 'ws-a', scopeId: 'ws-a' }).items.length, 0);
    assert.equal(service.listForScope({ actor: 'ws-a', scopeId: 'ws-a', includeArchived: true }).items[0].status, 'archived');
    assert.ok(service.getHistory({ memoryId: m.memoryId, actor: 'ws-a' }).versions.some((v) => v.reason === 'archived'));
    assert.equal(service.archiveMemory({ memoryId: m.memoryId, actor: 'ws-a', archive: false }).status, 'active');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '柚子茶' }).items.length, 1);
    assert.equal(service.setMemoryLocked({ memoryId: m.memoryId, actor: 'ws-a', locked: true }).locked, true);
    assert.equal(service.memoryRow(m.memoryId).locked, 1);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '柚子茶' }).items[0].memory.locked, 1);
  } finally { w.close(); }
});

test('PA1 reads/rebuild add zero strength; controlled reinforcement is deduped, capped, cooldown-limited and revocable without touching content/confidence', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-boost-'));
  const clock = { t: NOW0 };
  const service = openHMemoryStore({ rootDir: root, now: () => clock.t, reinforcementPolicy: { dailyLimit: 3, cooldownMs: 1000, perEvent: 0.1 } });
  try {
    const src = source(service);
    const m = addActive(service, src, '偏好加强测试 玫瑰');
    const before = service.memoryRow(m.memoryId);
    for (let i = 0; i < 100; i += 1) service.searchMemory({ actor: 'ws-a', query: '玫瑰' });
    service.rebuildIndex();
    service.listForScope({ actor: 'ws-a', scopeId: 'ws-a' });
    assert.equal(service.memoryRow(m.memoryId).recall_weight, before.recall_weight);
    assert.equal(service.listReinforcements({ memoryId: m.memoryId, actor: 'ws-a' }).items.length, 0);
    assert.equal(service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-1' }).code, 'confirmation-required');
    const one = service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-1', confirm: true });
    assert.equal(one.ok, true);
    assert.ok(one.after > before.recall_weight);
    const dup = service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-1', confirm: true });
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.changed, false);
    clock.t += 1000;
    const two = service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-2', confirm: true });
    assert.equal(two.ok, true);
    assert.equal(service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-3', confirm: true }).code, 'reinforcement-cooldown');
    clock.t += 1000;
    const three = service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-3', confirm: true });
    assert.equal(three.ok, true);
    clock.t += 1000;
    assert.equal(service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-4', confirm: true }).code, 'reinforcement-daily-limit');
    const revoked = service.revokeReinforcement({ eventId: one.eventId, actor: 'ws-a' });
    assert.equal(revoked.ok, true);
    assert.equal(revoked.after, 0.7);
    const after = service.memoryRow(m.memoryId);
    assert.equal(after.content, before.content);
    assert.equal(after.confidence, before.confidence);
    assert.equal(service.listReinforcements({ memoryId: m.memoryId, actor: 'ws-a' }).items.find((x) => x.id === one.eventId).revokedAt !== null, true);
    assert.equal(service.listReinforcements({ memoryId: m.memoryId, actor: 'ws-a' }).items.length, 3);
    service.reinforcementPolicy.enabled = false;
    clock.t += 1000;
    assert.equal(service.reinforceMemory({ memoryId: m.memoryId, actor: 'ws-a', evidenceEventId: 'ev-5', confirm: true }).code, 'reinforcement-disabled');
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA1 V07: 60 records find the earliest; correction keeps old version; inferred candidate never auto-promotes', () => {
  const w = workspace('v07');
  try {
    const { service } = w;
    const src = source(service);
    let firstId = null;
    for (let i = 0; i < 60; i += 1) {
      const r = addActive(service, src, `历史记录第${i}条 独有锚点${i}`);
      assert.equal(r.ok, true);
      if (i === 0) firstId = r.memoryId;
    }
    const earliest = service.searchMemory({ actor: 'ws-a', query: '独有锚点0', limit: 100 });
    assert.equal(earliest.items[0].memory.id, firstId, 'the oldest record is not cut by a fixed recent window');
    assert.ok(earliest.total >= 1);
    const sPref = service.recordSource({ scopeId: 'ws-a', actor: 'ws-a', content: '周报偏好从短清单改成表格' });
    const cand = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '周报偏好：短清单',
      status: 'candidate', sourceIds: [sPref.sourceId] });
    service.confirmMemory({ memoryId: cand.memoryId, actor: 'ws-a' });
    service.correctMemory({ memoryId: cand.memoryId, actor: 'ws-a', content: '周报偏好：表格', reason: '用户后来纠正' });
    const current = service.searchMemory({ actor: 'ws-a', query: '周报偏好' }).items;
    assert.equal(current.length, 1);
    assert.equal(current[0].memory.content, '周报偏好：表格');
    const history = service.getHistory({ memoryId: cand.memoryId, actor: 'ws-a' }).versions;
    assert.ok(history.some((v) => v.snapshot.content === '周报偏好：短清单' && v.createdAt && v.reason));
    const invalidActive = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '推断不应自动 active',
      epistemic: 'inferred', status: 'active', sourceIds: [sPref.sourceId] });
    assert.equal(invalidActive.code, 'inferred-must-be-candidate');
    const inferred = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '推断候选 玫瑰花园',
      epistemic: 'inferred', confidence: 'low', status: 'candidate', sourceIds: [sPref.sourceId] });
    assert.equal(inferred.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '玫瑰花园' }).items.length, 0);
  } finally { w.close(); }
});

test('PA1 storage failure safety: empty/corrupt existing database is refused and unchanged', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-corrupt-'));
  try {
    const db = path.join(root, 'h-memory.sqlite');
    fs.writeFileSync(db, '');
    assert.throws(() => openHMemoryStore({ rootDir: root }), (error) => error.code === 'h-memory-store-invalid');
    assert.equal(fs.statSync(db).size, 0, 'a zero-byte database is not initialized over');
    const bytes = Buffer.from('not a sqlite database; preserve this evidence');
    fs.writeFileSync(db, bytes);
    assert.throws(() => openHMemoryStore({ rootDir: root }));
    assert.deepEqual(fs.readFileSync(db), bytes, 'corrupt old database is left byte-identical');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('PA1/V05 durable tombstone guard blocks an older snapshot from resurrecting a deleted memory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-guard-'));
  const clock = { t: NOW0 }; let service = openHMemoryStore({ rootDir: root, now: () => clock.t });
  try {
    const src = source(service);
    const m = addActive(service, src, '守卫旧快照 不可复活的玉兰花');
    const oldSnapshot = service.exportPackage();
    assert.equal(service.deleteMemory({ memoryId: m.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: true }).ok, true);
    service.close();
    for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(path.join(root, `h-memory.sqlite${suffix}`), { force: true }); } catch {} }
    assert.ok(fs.existsSync(path.join(root, 'tombstone-guard.json')));
    service = openHMemoryStore({ rootDir: root, now: () => clock.t });
    assert.equal(service.previewImport(oldSnapshot).ok, true);
    const restored = service.acceptImport(oldSnapshot, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(restored.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '玉兰花' }).items.length, 0, 'old snapshot cannot resurrect the deleted memory');
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0);
  } finally { try { service.close(); } catch {} fs.rmSync(root, { recursive: true, force: true }); }
});
