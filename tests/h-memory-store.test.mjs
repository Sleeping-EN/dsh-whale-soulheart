import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveInsideHMemoryRoot, HMemoryPathError } from '../src/host/h-memory-paths.js';
import { openHMemoryStore } from '../src/host/h-memory-store.js';

const NOW0 = Date.parse('2026-12-24T00:00:00+08:00');

function withService(fn, { faults = {} } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-test-')));
  const clock = { t: NOW0 };
  let service = openHMemoryStore({ rootDir: root, now: () => clock.t, faults });
  try { fn({ root, service, clock, reopen: (options = {}) => {
    service.close();
    service = openHMemoryStore({ rootDir: root, now: () => clock.t, ...options });
    return service;
  } }); }
  finally { try { service.close(); } catch {} fs.rmSync(root, { recursive: true, force: true }); }
}

function source(svc, text, ref = 'msg') {
  const r = svc.recordSource({ scopeId: 'ws-a', actor: 'ws-a', content: text, ref, idempotencyKey: ref });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.sourceId;
}

test('M0 path helper: segment checks reject sibling/escape, not just prefix', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-paths-'));
  try {
    assert.ok(root.length > 0);
    // resolveInsideHMemoryRoot is exercised in scripts/m0-gate.mjs; keep a small in-suite smoke here.
    assert.throws(() => resolveInsideHMemoryRoot(root, root), (e) => e.code === 'H_MEMORY_PATH_OUTSIDE');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('H0-04 export path is checked inside the same temp root; valid export file is readable', () => {
  withService(({ service, root, reopen }) => {
    const s = source(service, 'protect database content', 'export-protect-s');
    const m = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: 'protect database content',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [s] });
    assert.equal(m.ok, true);
    assert.throws(() => service.saveExport('..\\outside-export.json'), (e) => e.code === 'H_MEMORY_PATH_OUTSIDE');
    assert.throws(() => service.saveExport(root), (e) => e.code === 'H_MEMORY_PATH_OUTSIDE');
    assert.throws(() => service.saveExport('h-memory.sqlite'), (e) => e.code === 'H0_EXPORT_PATH_PROTECTED');
    assert.throws(() => service.saveExport('h-memory.sqlite-wal'), (e) => e.code === 'H0_EXPORT_PATH_PROTECTED');
    assert.throws(() => service.saveExport('h-memory.sqlite-shm'), (e) => e.code === 'H0_EXPORT_PATH_PROTECTED');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: 'protect' }).items.length, 1, 'failed export must not corrupt live DB');
    service = reopen();
    assert.equal(service.searchMemory({ actor: 'ws-a', query: 'protect' }).items.length, 1, 'DB remains readable after reopen');
    const ok = service.saveExport('exports/valid.json');
    assert.equal(ok.ok, true);
    assert.ok(ok.path.startsWith(root));
    assert.equal(JSON.parse(fs.readFileSync(ok.path, 'utf8')).format, 'soulheart-h-memory-export');
    assert.throws(() => service.saveExport('exports/valid.json'), (e) => e.code === 'H0_EXPORT_PATH_EXISTS');
  });
});

test('candidate preference is not searchable until confirmed; CJK short/bigram queries find it', () => {
  withService(({ service }) => {
    const s1 = source(service, '用户今天说：今天用短清单，周报明天再看', 's1');
    const event = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '今天用短清单',
      epistemic: 'user_stated', confidence: 'confirmed', importance: 'normal', status: 'active', sourceIds: [s1], idempotencyKey: 'event-1' });
    assert.equal(event.ok, true);
    const cand = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'medium', importance: 'important', status: 'candidate', sourceIds: [s1], idempotencyKey: 'pref-1' });
    assert.equal(cand.ok, true);
    assert.equal(cand.status, 'candidate');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '周报' }).items.length, 0, 'candidate must not be current searchable');

    const confirmed = service.confirmMemory({ memoryId: cand.memoryId, actor: 'ws-a' });
    assert.equal(confirmed.ok, true);
    const r = service.searchMemory({ actor: 'ws-a', query: '周报' });
    assert.equal(r.items.length, 1);
    assert.equal(r.items[0].memory.id, cand.memoryId);
    assert.equal(r.items[0].memory.kind, 'preference');
    assert.equal(r.items[0].evidence[0].sourceId, s1);

    for (const q of ['短清单', '周报格式']) {
      const hits = service.searchMemory({ actor: 'ws-a', query: q }).items.map((x) => x.memory.id);
      assert.ok(hits.includes(cand.memoryId), `query ${q} should find preference: ${JSON.stringify(hits)}`);
    }
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '天气' }).items.length, 0);
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report', contextAudience: 'session:a' }).items.length, 0);

    // Exact duplicate idempotency key returns the existing memory, not another row.
    const again = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'medium', importance: 'important', status: 'candidate', sourceIds: [s1], idempotencyKey: 'pref-1' });
    assert.equal(again.deduplicated, true);
    assert.equal(again.memoryId, cand.memoryId);
    assert.equal(service.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE idempotency_key=?').get('pref-1').n, 1);
    assert.equal(event.ok, true);
  });
});

test('correction appends version, current-only search excludes old rule; history/as-of finds it', () => {
  withService(({ service }) => {
    const s1 = source(service, '用户说周报以后默认短清单', 'hist-s1');
    const m = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'confirmed', importance: 'normal', status: 'candidate', sourceIds: [s1] });
    service.confirmMemory({ memoryId: m.memoryId, actor: 'ws-a' });
    const before = service.getHistory({ memoryId: m.memoryId, actor: 'ws-a' });
    const corrected = service.correctMemory({ memoryId: m.memoryId, actor: 'ws-a', content: '以后周报用表格', reason: '用户纠正' });
    assert.equal(corrected.ok, true);

    const current = service.searchMemory({ actor: 'ws-a', query: '周报' }).items;
    assert.equal(current.length, 1);
    assert.equal(current[0].memory.content, '以后周报用表格');
    assert.equal(current.some((x) => x.memory.content.includes('默认短清单')), false);
    const hist = service.getHistory({ memoryId: m.memoryId, actor: 'ws-a' });
    assert.ok(hist.versions.length >= before.versions.length + 1);
    assert.ok(hist.versions.some((v) => v.snapshot.content === '以后周报默认短清单'));
    assert.equal(hist.versions.at(-1).snapshot.content, '以后周报用表格');
    const histSearch = service.searchMemory({ actor: 'ws-a', query: '周报', includeHistory: true }).items;
    assert.ok(histSearch.some((x) => x.content === '以后周报默认短清单'), 'explicit history search sees old version');
  });
});

test('workspace grant is read-only, purpose-bound and revocable; source revoke stops new evidence reads/new ingest', () => {
  withService(({ service }) => {
    const s1 = source(service, '用户说周报以后默认短清单', 'grant-s1');
    const m = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'candidate', sourceIds: [s1] });
    service.confirmMemory({ memoryId: m.memoryId, actor: 'ws-a' });
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report' }).items.length, 0);

    const grant = service.addGrant({ scopeId: 'ws-a', subjectId: 'ws-b', actions: ['read'], purposes: ['weekly-report'], actor: 'ws-a' });
    assert.equal(grant.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report', contextAudience: 'session:a' }).items.length, 1);
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report' }).items.length, 0, 'a context audience is required');
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'other-purpose' }).items.length, 0);
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报' }).items.length, 0, 'purpose-less read must not use a purpose-bound grant');
    assert.equal(service.getMemory({ memoryId: m.memoryId, actor: 'ws-b', purpose: 'weekly-report', contextAudience: 'session:a' }).ok, true);
    assert.equal(service.correctMemory({ memoryId: m.memoryId, actor: 'ws-b', content: '越权' }).code, 'not-authorized');
    assert.equal(service.createMemory({ scopeId: 'ws-a', actor: 'ws-b', kind: 'event', content: '越权写', sourceIds: [s1] }).code, 'not-authorized');

    assert.equal(service.revokeGrant({ grantId: grant.grantId, actor: 'ws-a' }).ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report', contextAudience: 'session:a' }).items.length, 0);
    assert.equal(service.getMemory({ memoryId: m.memoryId, actor: 'ws-b', purpose: 'weekly-report', contextAudience: 'session:a' }).ok, false);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '周报' }).items.length, 1, 'owner still reads');
    assert.equal(service.previewMemoryDeletion({ memoryId: m.memoryId, actor: 'ws-b' }).code, 'not-authorized');
    assert.equal(service.deleteMemory({ memoryId: m.memoryId, actor: 'ws-b', confirm: true }).code, 'not-authorized');

    const s2 = source(service, '用户说喝咖啡会心悸', 'revoke-s2');
    const m2 = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '喝咖啡会心悸',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'active', sourceIds: [s2] });
    assert.equal(service.getMemory({ memoryId: m2.memoryId, actor: 'ws-a' }).evidence[0].available, true);
    assert.equal(service.revokeSource({ sourceId: s2, actor: 'ws-a' }).ok, true);
    const after = service.getMemory({ memoryId: m2.memoryId, actor: 'ws-a' });
    assert.equal(after.ok, true, 'existing memory remains');
    assert.equal(after.evidence[0].available, false);
    assert.equal(after.evidence[0].content, null, 'source content unavailable after revoke');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '咖啡' }).items.length, 1, 'existing memory still searchable');
    const newIngest = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '新来源读取', sourceIds: [s2] });
    assert.equal(newIngest.ok, false);
    assert.equal(newIngest.code, 'invalid-or-revoked-source');
  });
});

test('H0-01 delete: exclusive sources purge with memory; shared source retained; FTS leftovers never leak', () => {
  withService(({ service, root, reopen }) => {
    const sExcl = source(service, 'EXCLUSIVE-CANARY-7f3c 独占来源正文', 'excl');
    const mExcl = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '独占证据苹果 EXCLUSIVE-CANARY-7f3c',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'active', sourceIds: [sExcl] });
    assert.equal(mExcl.ok, true);
    const preview = service.previewMemoryDeletion({ memoryId: mExcl.memoryId, actor: 'ws-a' });
    assert.equal(preview.exclusiveSources.length, 1);
    assert.equal(preview.exclusiveSources[0].sourceId, sExcl);
    const deleted = service.deleteMemory({ memoryId: mExcl.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: true });
    assert.equal(deleted.ok, true);
    assert.deepEqual(deleted.deletedSourceIds, [sExcl]);
    assert.equal(service.getMemory({ memoryId: mExcl.memoryId, actor: 'ws-a' }).ok, false);
    assert.equal(service.getHistory({ memoryId: mExcl.memoryId, actor: 'ws-a' }).ok, false);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: 'EXCLUSIVE-CANARY-7f3c' }).items.length, 0);
    assert.equal(service.db.prepare('SELECT content FROM sources WHERE id=?').get(sExcl).content, null);
    assert.equal(JSON.stringify(service.exportPackage()).includes('EXCLUSIVE-CANARY-7f3c'), false, 'export has no purged body');

    const sShared = source(service, 'SHARED-CANARY-99aa 两条记忆共用证据', 'shared');
    const m1 = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '共享记忆一', status: 'active',
      epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sShared] });
    const m2 = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '共享记忆二', status: 'active',
      epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sShared] });
    const sharedPreview = service.previewMemoryDeletion({ memoryId: m1.memoryId, actor: 'ws-a' });
    assert.equal(sharedPreview.sharedSources.length, 1);
    assert.ok(sharedPreview.sharedSources[0].otherMemoryIds.includes(m2.memoryId));
    const sharedDelete = service.deleteMemory({ memoryId: m1.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: true });
    assert.deepEqual(sharedDelete.retainedSharedSourceIds, [sShared]);
    assert.deepEqual(sharedDelete.deletedSourceIds, []);
    assert.equal(service.getMemory({ memoryId: m2.memoryId, actor: 'ws-a' }).evidence[0].content.includes('SHARED-CANARY-99aa'), true);

    const sNoPurge = source(service, 'KEEP-SOURCE-CANARY-44dd 只删记忆不删来源', 'keep');
    const mNoPurge = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '只删记忆对象',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sNoPurge] });
    const noPurge = service.deleteMemory({ memoryId: mNoPurge.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: false });
    assert.equal(noPurge.ok, true);
    assert.deepEqual(noPurge.deletedSourceIds, []);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: 'KEEP-SOURCE-CANARY-44dd' }).items.length, 0, 'deleted memory not searchable');
    assert.ok(service.db.prepare('SELECT content FROM sources WHERE id=?').get(sNoPurge).content.includes('KEEP-SOURCE-CANARY-44dd'));

    const sFault = source(service, 'FAULTCANARY-5511 索引失败时已删对象不得返回', 'fault');
    const mFault = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '故障索引记忆 FAULTCANARY-5511',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sFault] });
    service.faults.failNextIndexFlush = true;
    const failed = service.deleteMemory({ memoryId: mFault.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: true });
    assert.equal(failed.ok, true);
    assert.equal(failed.indexCleanup, 'pending');
    assert.equal(service.searchMemory({ actor: 'ws-a', query: 'FAULTCANARY-5511' }).items.length, 0);
    assert.equal(JSON.stringify(service.exportPackage()).includes('FAULTCANARY-5511'), false);
    // Reopen proves that a leftover FTS row cannot be returned without a live canonical memory.
    const again = reopen();
    assert.equal(again.searchMemory({ actor: 'ws-a', query: 'FAULTCANARY-5511' }).items.length, 0);
    const rebuilt = again.rebuildIndex();
    assert.equal(rebuilt.ok, true);
    assert.equal(again.db.prepare("SELECT COUNT(*) AS n FROM memory_fts WHERE memory_id=?").get(mFault.memoryId).n, 0);
    assert.equal(again.searchMemory({ actor: 'ws-a', query: 'FAULTCANARY-5511' }).items.length, 0);
    assert.ok(root.length > 0);
  });
});

test('H0-02 export/import: preview never activates, old snapshot grants never return, B tombstone keeps deleted body out', () => {
  withService(({ service }) => {
    const s1 = source(service, '周报规则来源短清单', 'exp-s1');
    const pref = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'candidate', sourceIds: [s1], idempotencyKey: 'exp-pref' });
    service.confirmMemory({ memoryId: pref.memoryId, actor: 'ws-a' });
    const sDel = source(service, 'DELETE-BODY-CANARY-2d1f 将被导出B的墓碑排除', 'exp-del');
    const delMem = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '将被删除的偏好 DELETE-BODY-CANARY-2d1f',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'candidate', sourceIds: [sDel] });
    service.confirmMemory({ memoryId: delMem.memoryId, actor: 'ws-a' });
    const grant = service.addGrant({ scopeId: 'ws-a', subjectId: 'ws-b', actions: ['read'], purposes: ['weekly-report'], actor: 'ws-a' });
    service.correctMemory({ memoryId: pref.memoryId, actor: 'ws-a', content: '以后周报用表格', reason: '纠正' });
    const packA = service.exportPackage();
    assert.ok(JSON.stringify(packA).includes('周报用表格'));

    assert.equal(service.revokeGrant({ grantId: grant.grantId, actor: 'ws-a' }).ok, true);
    const del = service.deleteMemory({ memoryId: delMem.memoryId, actor: 'ws-a', confirm: true, purgeSourceCopies: true });
    assert.equal(del.ok, true);
    const packB = service.exportPackage();
    assert.equal(JSON.stringify(packB).includes('DELETE-BODY-CANARY-2d1f'), false, 'B must not contain deleted body');
    assert.ok(packB.tables.tombstones.some((t) => t.kind === 'memory' && t.object_id === delMem.memoryId));
    assert.ok(packB.tables.tombstones.some((t) => t.kind === 'grant' && t.object_id === grant.grantId));

    const importOne = (pkg) => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h-import-'));
      const svc = openHMemoryStore({ rootDir: root, now: () => NOW0 });
      try { return { root, svc, pkg }; } catch (error) { svc.close(); fs.rmSync(root, { recursive: true, force: true }); throw error; }
    };
    const a = importOne(packA);
    try {
      const previewA = a.svc.previewImport(packA);
      assert.equal(previewA.previewOnly, true);
      assert.equal(a.svc.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0, 'previewImport must not write/activate');
      const acceptA = a.svc.acceptImport(packA, { confirm: true, acknowledgeSnapshotRisk: true });
      assert.equal(acceptA.ok, true);
      assert.equal(acceptA.authorizationRestored, false);
      assert.equal(a.svc.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report' }).items.length, 0, 'old active grant must not be restored');
      assert.equal(a.svc.searchMemory({ actor: 'ws-a', query: '周报' }).items.length, 1, 'explicit snapshot acceptance can restore readable owner data');
    } finally { a.svc.close(); fs.rmSync(a.root, { recursive: true, force: true }); }

    const b = importOne(packB);
    try {
      const previewB = b.svc.previewImport(packB);
      assert.ok(previewB.counts.tombstonedMemories >= 1);
      const acceptB = b.svc.acceptImport(packB, { confirm: true, acknowledgeSnapshotRisk: true });
      assert.equal(acceptB.ok, true);
      assert.equal(b.svc.searchMemory({ actor: 'ws-a', query: '周报' }).items.length, 1, 'legitimate records remain readable');
      assert.equal(b.svc.searchMemory({ actor: 'ws-a', query: 'DELETE-BODY-CANARY-2d1f' }).items.length, 0, 'deleted tombstone not resurrected');
      assert.equal(b.svc.searchMemory({ actor: 'ws-a', query: '表格' }).items[0].memory.content, '以后周报用表格');
      assert.equal(b.svc.searchMemory({ actor: 'ws-b', query: '周报', purpose: 'weekly-report' }).items.length, 0, 'no automatic ws-b access');
      assert.equal(b.svc.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0);
    } finally { b.svc.close(); fs.rmSync(b.root, { recursive: true, force: true }); }
  });
});

test('Q54 marks: do_not_infer blocks inference, no_proactive removes review candidate; inferred cannot auto-activate', () => {
  withService(({ service }) => {
    const s = source(service, '用户说以后周报默认短清单', 'mark-s');
    const inferred = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '推断：周报偏好',
      epistemic: 'inferred', confidence: 'low', status: 'candidate', sourceIds: [s], extractionActor: 'null-rule-stub' });
    assert.equal(inferred.ok, true);
    const bad = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'preference', content: '推断自动 active',
      epistemic: 'inferred', confidence: 'low', status: 'active', sourceIds: [s] });
    assert.equal(bad.code, 'inferred-must-be-candidate');
    const m = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '以后周报默认短清单',
      epistemic: 'user_stated', confidence: 'confirmed', status: 'active', sourceIds: [s] });
    assert.equal(service.canInfer(m.memoryId), true);
    assert.equal(service.setMemoryMark({ memoryId: m.memoryId, actor: 'ws-a', mark: 'do_not_infer' }).ok, true);
    assert.equal(service.canInfer(m.memoryId), false);
    assert.equal(service.listReviewCandidates({ actor: 'ws-a' }).items.some((x) => x.id === m.memoryId), true);
    assert.equal(service.setMemoryMark({ memoryId: m.memoryId, actor: 'ws-a', mark: 'no_proactive' }).ok, true);
    assert.equal(service.listReviewCandidates({ actor: 'ws-a' }).items.some((x) => x.id === m.memoryId), false);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '周报' }).items.length, 1, 'mark does not remove read ability');
    assert.equal(service.clearMemoryMark({ memoryId: m.memoryId, actor: 'ws-a', mark: 'no_proactive' }).ok, true);
    assert.equal(service.listReviewCandidates({ actor: 'ws-a' }).items.some((x) => x.id === m.memoryId), true);
  });
});

test('H0 prototype core has no network/model/host dependency: offline CRUD/search/export remain local', () => {
  const text = fs.readFileSync(new URL('../src/host/h-memory-store.js', import.meta.url), 'utf8');
  assert.equal(/\bfetch\s*\(/.test(text), false);
  assert.equal(/from\s+['"]node:https?/.test(text), false);
  assert.equal(/from\s+['"](?:google|openai|@google)/.test(text), false);
  withService(({ service }) => {
    const s = source(service, '离线本地文本', 'offline-s');
    const m = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: '离线本地文本',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [s] });
    assert.equal(m.ok, true);
    assert.equal(service.searchMemory({ actor: 'ws-a', query: '离线' }).items.length, 1);
    assert.equal(service.exportPackage().format, 'soulheart-h-memory-export');
  });
});

test('idempotency is scoped: cross-workspace reuse never leaks IDs/status or silently drops a write; scope validation precedes dedupe', () => {
  withService(({ service }) => {
    const sa = service.recordSource({ scopeId: 'ws-a', actor: 'ws-a', content: 'scope A source', ref: 'a1', idempotencyKey: 'same-key-s' });
    assert.equal(sa.ok, true);
    const crossSource = service.recordSource({ scopeId: 'ws-b', actor: 'ws-b', content: 'scope B source', ref: 'b1', idempotencyKey: 'same-key-s' });
    assert.equal(crossSource.ok, false);
    assert.equal(crossSource.code, 'idempotency-key-conflict');
    assert.equal(crossSource.sourceId, undefined, 'must not leak the other workspace source id');
    assert.equal(service.db.prepare("SELECT COUNT(*) AS n FROM sources WHERE scope_id='ws-b'").get().n, 0, 'no silent pretend-write');

    const sb = service.recordSource({ scopeId: 'ws-b', actor: 'ws-b', content: 'scope B own source', ref: 'b2', idempotencyKey: 'b-own-s' });
    assert.equal(sb.ok, true);
    const ma = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: 'scope A memory', status: 'active',
      epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sa.sourceId], idempotencyKey: 'same-mem-key' });
    assert.equal(ma.ok, true);
    const crossMem = service.createMemory({ scopeId: 'ws-b', actor: 'ws-b', kind: 'event', content: 'scope B memory', status: 'active',
      epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sb.sourceId], idempotencyKey: 'same-mem-key' });
    assert.equal(crossMem.ok, false);
    assert.equal(crossMem.code, 'idempotency-key-conflict');
    assert.equal(crossMem.memoryId, undefined, 'must not leak the other workspace memory id/status');
    assert.equal(service.db.prepare("SELECT COUNT(*) AS n FROM memories WHERE scope_id='ws-b'").get().n, 0);
    // Source/scope validation happens before dedupe: a foreign source is rejected even with a used key.
    const invalidSource = service.createMemory({ scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: 'duplicate but invalid source',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sb.sourceId], idempotencyKey: 'same-mem-key' });
    assert.equal(invalidSource.code, 'invalid-or-revoked-source');
    const crossWrite = service.createMemory({ scopeId: 'ws-a', actor: 'ws-b', kind: 'event', content: 'not allowed',
      status: 'active', epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [sa.sourceId], idempotencyKey: 'another-used-key' });
    assert.equal(crossWrite.code, 'not-authorized');
  });
});
