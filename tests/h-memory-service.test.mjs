import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const NOW0 = Date.parse('2026-12-27T02:00:00+08:00');
function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-service-${label}-`)); }
function cleanup(root) { fs.rmSync(root, { recursive: true, force: true }); }
const scopeA = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
const scopeB = { workspaceId: 'ws-b', sessionId: 's-b', contextAudience: 'owner' };

test('H service manual candidate flow requires confirmation, respects scoped export, and keeps history', () => {
  const root = mkroot('flow');
  const service = createHMemoryService({ dataDir: root });
  try {
    const empty = service.view(scopeA);
    assert.equal(empty.ok, true);
    assert.equal(empty.autoInject, false);
    assert.equal(empty.modelCall, false);
    assert.equal(empty.summary.counts.all, 0);
    const added = service.addCandidate(scopeA, { kind: 'preference', content: '周报默认短清单', subjectKind: 'user', originKind: 'live' });
    assert.equal(added.ok, true);
    assert.equal(added.status, 'candidate');
    assert.equal(service.search(scopeA, { query: '周报' }).items.length, 0);
    assert.equal(service.view(scopeA).summary.counts.candidate, 1);
    assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
    assert.equal(service.search(scopeA, { query: '周报' }).items.length, 1);
    assert.equal(service.detail(scopeA, added.memoryId).evidence.length, 1);
    assert.equal(service.correct(scopeA, added.memoryId, { content: '周报默认表格' }).ok, true);
    assert.equal(service.search(scopeA, { query: '周报' }).items[0].memory.content, '周报默认表格');
    assert.ok(service.detail(scopeA, added.memoryId).history.some((v) => v.snapshot.content === '周报默认短清单'));
    const exported = service.exportScope(scopeA);
    assert.equal(exported.ok, true);
    assert.equal(exported.package.scopeId, 'ws-a');
    assert.equal(exported.counts.memories, 1);
    assert.equal(JSON.stringify(exported.package).includes('周报默认表格'), true);
    assert.equal(service.archive(scopeA, added.memoryId, true).status, 'archived');
    assert.equal(service.search(scopeA, { query: '周报' }).items.length, 0);
    assert.equal(service.view(scopeA).summary.counts.archived, 1);
  } finally { service.close(); cleanup(root); }
});

test('H service export never crosses workspace even with same audience/name', () => {
  const root = mkroot('export-scope');
  const service = createHMemoryService({ dataDir: root });
  try {
    const a = service.addCandidate(scopeA, { content: '只属于甲区的秘密苹果', audience: ['same-audience'] });
    const b = service.addCandidate(scopeB, { content: '只属于乙区的秘密苹果', audience: ['same-audience'] });
    assert.equal(a.ok && b.ok, true);
    const outA = service.exportScope(scopeA);
    const text = JSON.stringify(outA.package);
    assert.equal(text.includes('只属于甲区的秘密苹果'), true);
    assert.equal(text.includes('只属于乙区的秘密苹果'), false, 'other workspace body absent from scoped export');
    assert.equal(outA.counts.memories, 1);
    assert.equal(service.view(scopeA).summary.counts.all, 1);
    assert.equal(service.view(scopeB).summary.counts.all, 1);
  } finally { service.close(); cleanup(root); }
});

test('H service isolated import keeps authorization inactive; preview is read-only', () => {
  const srcRoot = mkroot('import-src'); const dstRoot = mkroot('import-dst');
  const src = createHMemoryService({ dataDir: srcRoot });
  const dst = createHMemoryService({ dataDir: dstRoot });
  try {
    const m = src.addCandidate(scopeA, { content: '可移植的合成记忆 橙花' });
    src.confirm(scopeA, m.memoryId);
    const g = src.grant(scopeA, { subjectId: 'agent:s-a', actions: ['read'], purposes: ['audit'] });
    assert.equal(g.ok, true);
    const pkg = src.exportScope(scopeA).package;
    const preview = dst.importPreview(scopeA, pkg);
    assert.equal(preview.ok, true);
    assert.equal(dst.view(scopeA).summary.counts.all, 0, 'preview writes nothing');
    const applied = dst.importApply(scopeA, pkg, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.authorizationRestored, false);
    assert.equal(dst.view(scopeA).summary.counts.active, 1);
    assert.equal(dst.search(scopeA, { query: '橙花' }).items.length, 1);
    assert.ok(dst.grants(scopeA).items.every((item) => item.status === 'inactive-import'));
    assert.equal(dst.store.hasPermission('agent:s-a', 'ws-a', 'read', 'audit'), false, 'old grant not active');
  } finally { src.close(); dst.close(); cleanup(srcRoot); cleanup(dstRoot); }
});

test('H service storage open failure is local and explicit; other H methods fail closed', () => {
  const root = mkroot('unavailable');
  const service = createHMemoryService({ dataDir: root, openStore: () => { const e = new Error('injected'); e.code = 'storage-permission-denied'; throw e; } });
  try {
    const view = service.view(scopeA);
    assert.equal(view.ok, false);
    assert.equal(view.code, 'storage-permission-denied');
    assert.equal(service.available, false);
    assert.equal(service.addCandidate(scopeA, { content: '不会写入' }).ok, false);
    assert.equal(service.search(scopeA, { query: '不会写入' }).ok, false);
  } finally { service.close(); cleanup(root); }
});

test('H data portability: export/import preserves IDs, sources, subject, history, weight and lock', () => {
  const srcRoot = mkroot('portable-src'); const dstRoot = mkroot('portable-dst');
  const src = createHMemoryService({ dataDir: srcRoot, now: () => NOW0 }); const dst = createHMemoryService({ dataDir: dstRoot, now: () => NOW0 });
  try {
    const added = src.addCandidate(scopeA, { content: '可移植记录 桂花', subject: '小鱼', subjectKind: 'user', originKind: 'live' });
    src.confirm(scopeA, added.memoryId);
    src.setLocked(scopeA, added.memoryId, true);
    src.reinforce(scopeA, added.memoryId, { evidenceEventId: 'portable-ev-1', confirm: true });
    src.correct(scopeA, added.memoryId, { content: '可移植记录 桂花与月亮' });
    const before = src.store.memoryRow(added.memoryId);
    const beforeHist = src.detail(scopeA, added.memoryId).history.map((v) => ({ no: v.versionNo, reason: v.reason, content: v.snapshot.content, weight: v.snapshot.recall_weight, locked: v.snapshot.locked }));
    const beforeEvents = src.detail(scopeA, added.memoryId).reinforcements.map((e) => ({ id: e.id, evidence: e.evidenceEventId, before: e.before, after: e.after, revokedAt: e.revokedAt }));
    const pkg = src.exportScope(scopeA).package;
    const dstPreview = dst.importPreview(scopeA, pkg); assert.equal(dstPreview.ok, true);
    const dstApplied = dst.importApply(scopeA, pkg, { confirm: true, acknowledgeSnapshotRisk: true }); assert.equal(dstApplied.ok, true);
    const after = dst.store.memoryRow(added.memoryId);
    for (const field of ['id', 'kind', 'content', 'subject', 'subject_kind', 'origin_kind', 'audience', 'recall_weight', 'locked', 'status', 'epistemic', 'confidence', 'created_at']) assert.deepEqual(after[field], before[field], field);
    assert.equal(dst.detail(scopeA, added.memoryId).evidence[0].sourceId, src.detail(scopeA, added.memoryId).evidence[0].sourceId);
    assert.equal(dst.detail(scopeA, added.memoryId).evidence[0].content, '可移植记录 桂花');
    const afterHist = dst.detail(scopeA, added.memoryId).history.map((v) => ({ no: v.versionNo, reason: v.reason, content: v.snapshot.content, weight: v.snapshot.recall_weight, locked: v.snapshot.locked }));
    assert.deepEqual(afterHist, beforeHist);
    const afterEvents = dst.detail(scopeA, added.memoryId).reinforcements.map((e) => ({ id: e.id, evidence: e.evidenceEventId, before: e.before, after: e.after, revokedAt: e.revokedAt }));
    assert.deepEqual(afterEvents, beforeEvents);
    assert.equal(after.locked, 1);
    assert.equal(after.recall_weight, 0.6);
  } finally { src.close(); dst.close(); cleanup(srcRoot); cleanup(dstRoot); }
});

test('H authority binding: unselected stops auto-authority, conflict keeps old source until explicit replace', () => {
  const root = mkroot('authority'); const service = createHMemoryService({ dataDir: root, now: () => Date.parse('2026-12-27T02:00:00+08:00') });
  try {
    const key = { subjectKind: 'user', subjectId: '小鱼', category: 'preference' };
    assert.equal(service.authorityResolve(scopeA, key).code, 'authority-unselected');
    const chosen = service.authoritySelect(scopeA, { ...key, source: 'h-native' });
    assert.equal(chosen.ok, true);
    assert.equal(chosen.binding.source, 'h-native');
    assert.equal(service.authorityResolve(scopeA, key).binding.source, 'h-native');
    const conflict = service.authoritySelect(scopeA, { ...key, source: 'dsh-memory-engine-copy' });
    assert.equal(conflict.code, 'authority-conflict');
    assert.equal(conflict.existing.source, 'h-native');
    assert.equal(service.authorityResolve(scopeA, key).binding.source, 'h-native', 'conflict cannot silently overwrite');
    assert.equal(service.authorityList(scopeA).items.length, 1);
    const replaced = service.authoritySelect(scopeA, { ...key, source: 'dsh-memory-engine-copy', replace: true });
    assert.equal(replaced.ok, true);
    assert.equal(replaced.replaced, true);
    assert.equal(service.authorityResolve(scopeA, key).binding.source, 'dsh-memory-engine-copy');
    assert.equal(service.authorityResolve(scopeB, key).code, 'authority-unselected', 'binding is workspace-scoped');
    assert.equal(service.authoritySelect(scopeA, { ...key, category: 'not-a-kind', source: 'x' }).code, 'invalid-kind');
  } finally { service.close(); cleanup(root); }
});
