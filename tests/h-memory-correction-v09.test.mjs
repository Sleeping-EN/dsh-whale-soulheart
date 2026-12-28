import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createSoulheartHMemoryTools } from '../src/host/h-memory-tools.js';

const T0 = Date.parse('2026-12-28T10:00:00+08:00');
const EVENT_AT = '2026-12-26T10:00:00+08:00';
const SAME_DAY = Date.parse('2026-12-26T20:00:00+08:00');
const LATER = Date.parse('2026-12-28T10:00:00+08:00');
const scopeA = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
const scopeB = { workspaceId: 'ws-b', sessionId: 's-b', contextAudience: 'owner' };

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-v09-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }
function claim(actor, target, overrides = {}) {
  return {
    predicate: '夸', objectText: '好看', occurredAt: EVENT_AT, certainty: 'confirmed',
    roles: [
      { role: 'actor', personId: actor, resolution: 'resolved' },
      { role: 'target', personId: target, resolution: 'resolved' },
    ],
    ...overrides,
  };
}
function setup(service) {
  const shengen = service.personAdd(scopeA, { kind: 'user', displayName: '晟恩' });
  const xx = service.personAdd(scopeA, { kind: 'agent', displayName: '小小汐' });
  const xi = service.personAdd(scopeA, { kind: 'other', displayName: '小汐' });
  assert.equal(shengen.ok && xx.ok && xi.ok, true);
  return { shengen: shengen.personId, xx: xx.personId, xi: xi.personId };
}
function addStructured(service, ids, { content = '晟恩夸小小汐好看', rawQuote = '你今天真好看', key = 'm1', audience = ['owner'] } = {}) {
  const added = service.addCandidate(scopeA, {
    content, idempotencyKey: key, audience,
    utterance: {
      quotePolicy: 'stored', rawText: rawQuote, speakerPersonId: ids.shengen,
      listenerPersonId: ids.xx, occurredAt: EVENT_AT, scene: 'chat',
    },
    claims: [claim(ids.shengen, ids.xx)],
  });
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
  return added.memoryId;
}
function addPlainActive(service, content, key, audience) {
  const added = service.addCandidate(scopeA, {
    content, idempotencyKey: key, ...(audience ? { audience } : {}),
  });
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
  return added.memoryId;
}

test('V09 correction: preview is read-only; token/scope/confirm/expiry are enforced; readback and history work', () => {
  const root = mkroot('preview'); const clock = { t: T0 };
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const ids = setup(service);
    const memoryId = addStructured(service, ids);
    const before = service.detail(scopeA, memoryId);
    const beforeCount = service.view(scopeA).summary.counts.all;
    const oldSearch = service.search(scopeA, { query: '小小汐' }).items.length;
    const preview = service.correctPreview(scopeA, memoryId, {
      content: '晟恩夸小汐好看', reason: 'role-fix',
      claims: [claim(ids.shengen, ids.xi)],
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.writes, false);
    assert.equal(preview.changed, true);
    assert.equal(preview.before.content, '晟恩夸小小汐好看');
    assert.equal(preview.after.content, '晟恩夸小汐好看');
    assert.equal(preview.after.neutralText, '晟恩夸小汐好看。');
    assert.equal(service.detail(scopeA, memoryId).memory.content, before.memory.content, 'preview must not write content');
    assert.equal(service.detail(scopeA, memoryId).revisionToken.versionNo, before.revisionToken.versionNo);
    assert.equal(service.detail(scopeA, memoryId).structured.claims[0].roles.find((r) => r.role === 'target').personId, ids.xx);
    assert.equal(service.search(scopeA, { query: '小小汐' }).items.length, oldSearch);
    assert.equal(service.view(scopeA).summary.counts.all, beforeCount);

    assert.equal(service.correctApply(scopeA, { previewId: preview.previewId, confirmationToken: preview.confirmationToken }).code, 'confirmation-required');
    assert.equal(service.correctApply(scopeA, { previewId: preview.previewId, confirmationToken: 'wrong', confirm: true }).code, 'confirmation-token-invalid');
    assert.equal(service.correctApply(scopeB, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true }).code, 'preview-scope-mismatch');
    const applied = service.correctApply(scopeA, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.versionNo, before.revisionToken.versionNo + 1);
    assert.equal(applied.revisionToken.versionNo, before.revisionToken.versionNo + 1);
    const after = service.detail(scopeA, memoryId);
    assert.equal(after.memory.content, '晟恩夸小汐好看');
    assert.equal(after.structured.claims[0].roles.find((r) => r.role === 'target').personId, ids.xi);
    assert.equal(after.structured.utterances[0].rawQuote, '你今天真好看');
    assert.equal(after.history.at(-1).reason, 'corrected');
    assert.equal(after.history.at(-1).snapshot.structured.claims[0].roles.find((r) => r.role === 'target').personId, ids.xi);
    assert.equal(after.history.some((version) => version.snapshot.structured?.claims?.some((item) => item.roles.some((r) => r.role === 'target' && r.personId === ids.xx))), true);
    assert.equal(service.correctApply(scopeA, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true }).code, 'preview-not-found');

    const empty = service.correctPreview(scopeA, memoryId, {});
    assert.equal(empty.code, 'no-changes');
    const expiring = service.correctPreview(scopeA, memoryId, { content: '预览过期内容' });
    assert.equal(expiring.ok, true);
    clock.t += 11 * 60 * 1000;
    assert.equal(service.correctApply(scopeA, { previewId: expiring.previewId, confirmationToken: expiring.confirmationToken, confirm: true }).code, 'preview-expired');
    assert.notEqual(service.detail(scopeA, memoryId).memory.content, '预览过期内容');
  } finally { cleanup(service, root); }
});

test('V09 correction: base revision conflict writes nothing and requires re-preview', () => {
  const root = mkroot('conflict');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const memoryId = addStructured(service, ids);
    const preview = service.correctPreview(scopeA, memoryId, { content: '预览中的修改' });
    assert.equal(preview.ok, true);
    assert.equal(service.correct(scopeA, memoryId, { content: '并发发生的修改', reason: 'concurrent' }).ok, true);
    const stale = service.correctApply(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'revision-conflict');
    assert.equal(stale.requiresRepreview, true);
    assert.equal(service.detail(scopeA, memoryId).memory.content, '并发发生的修改');
    assert.equal(service.correctApply(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    }).code, 'preview-not-found');
  } finally { cleanup(service, root); }
});

test('V09 role-only correction bumps version, regenerates neutral summary, and retains the old structured version', () => {
  const root = mkroot('role-only');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const memoryId = addStructured(service, ids);
    const before = service.detail(scopeA, memoryId);
    const preview = service.correctPreview(scopeA, memoryId, { claims: [claim(ids.shengen, ids.xi)] });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.after.content, '晟恩夸小汐好看。');
    assert.equal(preview.after.neutralText, '晟恩夸小汐好看。');
    assert.equal(before.memory.content, '晟恩夸小小汐好看');
    const applied = service.correctApply(scopeA, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true);
    const after = service.detail(scopeA, memoryId);
    assert.equal(after.revisionToken.versionNo, before.revisionToken.versionNo + 1);
    assert.equal(after.memory.content, '晟恩夸小汐好看。');
    assert.equal(after.structured.claims[0].roles.find((r) => r.role === 'target').personId, ids.xi);
    assert.equal(service.render(scopeA, { memoryId, mode: 'neutral', language: 'zh' }).text, '晟恩夸小汐好看。');
    assert.equal(service.render(scopeA, {
      memoryId, mode: 'recall', viewerPersonId: ids.xi, addresseePersonId: ids.shengen,
      language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER,
    }).text, '你那天夸我好看。');
    const oldVersion = after.history.find((version) => version.snapshot.structured?.claims?.length);
    assert.ok(oldVersion);
    assert.equal(after.history.at(-1).snapshot.content, '晟恩夸小汐好看。');
    assert.equal(service.render(scopeA, { memoryId, mode: 'quote', language: 'zh' }).text, '晟恩说“你今天真好看”。', 'raw quote stays exact after role correction');
    const bad = service.correctPreview(scopeA, memoryId, { rawText: '改写原话' });
    assert.equal(bad.code, 'invalid-correction-field');
    const rawQuoteAttempt = service.correctPreview(scopeA, memoryId, { utterance: { id: after.structured.utterances[0].id, rawText: '改写原话' } });
    assert.equal(rawQuoteAttempt.code, 'raw-quote-immutable');
  } finally { cleanup(service, root); }
});

test('legacy unresolved old summary can be manually supplemented only through preview/confirm', () => {
  const root = mkroot('legacy-correct');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const memoryId = addPlainActive(service, '他夸我好看', 'legacy-supplement');
    assert.equal(service.detail(scopeA, memoryId).structured.identityStatus, 'unresolved');
    const preview = service.correctPreview(scopeA, memoryId, {
      subjectPersonId: ids.xx, claims: [claim(ids.shengen, ids.xx)],
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.before.neutralText, '他夸我好看');
    assert.equal(preview.after.neutralText, '晟恩夸小小汐好看。');
    assert.equal(preview.after.content, '晟恩夸小小汐好看。');
    assert.equal(service.detail(scopeA, memoryId).memory.content, '他夸我好看', 'preview must not rewrite legacy content');
    const applied = service.correctApply(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const detail = service.detail(scopeA, memoryId);
    assert.equal(detail.structured.legacy, false);
    assert.equal(detail.structured.identityStatus, 'resolved');
    assert.equal(detail.memory.content, '晟恩夸小小汐好看。');
    assert.equal(detail.memory.subject, '小小汐');
    assert.equal(service.render(scopeA, {
      memoryId, mode: 'recall', viewerPersonId: ids.xx, addresseePersonId: ids.shengen,
      language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER,
    }).text, '你那天夸我好看。');
    assert.equal(detail.history.some((version) => version.snapshot.content === '他夸我好看'), true);
  } finally { cleanup(service, root); }
});

test('legacy h.correct and structure changes notify change hooks and remove old facts from current search', () => {
  const root = mkroot('legacy-hook');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    setup(service);
    const memoryId = addPlainActive(service, '旧唯一事实苹果', 'old-fact');
    const events = [];
    service.onChange((event) => events.push(event));
    assert.equal(service.search(scopeA, { query: '苹果' }).items.length, 1);
    const corrected = service.correct(scopeA, memoryId, { content: '新唯一事实香蕉', reason: 'user-corrected' });
    assert.equal(corrected.ok, true);
    assert.equal(service.search(scopeA, { query: '苹果' }).items.length, 0, 'old content is not current');
    assert.equal(service.search(scopeA, { query: '香蕉' }).items.length, 1);
    assert.equal(service.search(scopeA, { query: '苹果', includeHistory: true }).items.some((item) => item.content === '旧唯一事实苹果'), true);
    assert.equal(events.some((event) => event.type === 'memory-changed' && event.change === 'corrected' && event.memoryId === memoryId), true);
    assert.equal(service.detail(scopeA, memoryId).history.length >= 3, true);
  } finally { cleanup(service, root); }
});

test('V09 deterministic synthesis, stale-source suppression, re-synthesis and candidate confirmation guard', () => {
  const root = mkroot('synthesis');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    setup(service);
    const a = addPlainActive(service, 'A-旧错误苹果', 'syn-a', ['owner']);
    const b = addPlainActive(service, 'B-橙子', 'syn-b', ['owner']);
    const beforeCount = service.view(scopeA).summary.counts.all;
    const preview = service.synthesisPreview(scopeA, { memoryIds: [a, b] });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.wrote, false);
    assert.equal(preview.content, 'A-旧错误苹果；B-橙子。');
    assert.deepEqual(preview.audience, ['owner']);
    assert.equal(preview.sources.length, 2);
    assert.equal(service.view(scopeA).summary.counts.all, beforeCount, 'synthesis preview writes nothing');
    const applied = service.synthesisApply(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.status, 'candidate');
    assert.equal(service.detail(scopeA, applied.memoryId).derivedStatus.isDerived, true);
    assert.equal(service.detail(scopeA, applied.memoryId).derivedStatus.stale, false);
    assert.equal(service.confirm(scopeA, applied.memoryId).ok, true);
    assert.equal(service.search(scopeA, { query: '苹果' }).items.length, 2, 'source + derived summary are current before correction');
    assert.equal(service.search(scopeA, { query: '苹果' }).items.some((item) => item.memory.id === applied.memoryId), true);

    const events = [];
    service.onChange((event) => events.push(event));
    assert.equal(service.correct(scopeA, a, { content: 'A-新纠正香蕉', reason: 'source-fix' }).ok, true);
    const staleDetail = service.detail(scopeA, applied.memoryId);
    assert.equal(staleDetail.stale, true);
    assert.equal(staleDetail.derivedStatus.stale, true);
    assert.equal(staleDetail.derivedStatus.reasons.some((reason) => reason.includes(a)), true);
    assert.equal(events.some((event) => event.change === 'corrected' && event.memoryId === a && event.affectedMemoryIds.includes(applied.memoryId)), true);
    assert.equal(service.search(scopeA, { query: '苹果' }).items.length, 0, 'stale derived summary and old source fact are not current');
    assert.equal(service.search(scopeA, { query: '橙子' }).items.some((item) => item.memory.id === applied.memoryId), false);
    assert.equal(service.view(scopeA).items.find((item) => item.id === applied.memoryId).stale, true);
    assert.equal(service.view(scopeA).items.find((item) => item.id === applied.memoryId).usableAsCurrent, false);
    assert.equal(service.view(scopeA).summary.counts.staleDerived >= 1, true);
    assert.equal(service.confirm(scopeA, applied.memoryId).code, 'candidate-required', 'stale summary is not silently re-confirmable');

    const freshPreview = service.synthesisPreview(scopeA, { memoryIds: [a, b] });
    assert.equal(freshPreview.ok, true);
    assert.equal(freshPreview.content, 'A-新纠正香蕉；B-橙子。');
    const fresh = service.synthesisApply(scopeA, {
      previewId: freshPreview.previewId, confirmationToken: freshPreview.confirmationToken, confirm: true,
    });
    assert.equal(fresh.ok, true);
    assert.equal(service.confirm(scopeA, fresh.memoryId).ok, true);
    assert.equal(service.search(scopeA, { query: '香蕉' }).items.length, 2);
    assert.equal(service.search(scopeA, { query: '香蕉' }).items.some((item) => item.memory.id === fresh.memoryId), true);

    const c = addPlainActive(service, 'C-临时牛奶', 'syn-c', ['owner']);
    const d = addPlainActive(service, 'D-面包', 'syn-d', ['owner']);
    const pendingPreview = service.synthesisPreview(scopeA, { memoryIds: [c, d] });
    assert.equal(pendingPreview.ok, true);
    const pending = service.synthesisApply(scopeA, {
      previewId: pendingPreview.previewId, confirmationToken: pendingPreview.confirmationToken, confirm: true,
    });
    assert.equal(pending.ok, true);
    assert.equal(service.correct(scopeA, c, { content: 'C-临时修改' }).ok, true);
    const blocked = service.confirm(scopeA, pending.memoryId);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'derivation-stale');
  } finally { cleanup(service, root); }
});

test('synthesis audience uses H wildcard semantics and reports empty intersections', () => {
  const root = mkroot('synthesis-audience');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    setup(service);
    const a = addPlainActive(service, '甲-共同记忆', 'aud-a', ['owner', 'session:s1']);
    const b = addPlainActive(service, '乙-共同记忆', 'aud-b', ['owner', 'session:s2']);
    const preview = service.synthesisPreview(scopeA, { memoryIds: [a, b] });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.deepEqual(preview.audience, ['owner']);
    const c = addPlainActive(service, '丙-只给甲', 'aud-c', ['aud-a']);
    const d = addPlainActive(service, '丁-只给乙', 'aud-d', ['aud-b']);
    assert.equal(service.synthesisPreview(scopeA, { memoryIds: [c, d] }).code, 'empty-audience-intersection');
    const e = addPlainActive(service, '戊-公开', 'aud-e', ['*']);
    const f = addPlainActive(service, '己-公开', 'aud-f', ['*']);
    const publicPreview = service.synthesisPreview(scopeA, { memoryIds: [e, f] });
    assert.equal(publicPreview.ok, true);
    assert.deepEqual(publicPreview.audience, ['*']);
    const explicit = service.synthesisPreview(scopeA, { memoryIds: [e, f], content: '人工确定的摘要' });
    assert.equal(explicit.ok, true);
    assert.equal(explicit.content, '人工确定的摘要');
  } finally { cleanup(service, root); }
});

test('new export/import preserves identity, derivations and stale state; destination must be empty', () => {
  const srcRoot = mkroot('io-src'); const dstRoot = mkroot('io-dst'); const nonEmptyRoot = mkroot('io-nonempty');
  const src = createHMemoryService({ dataDir: srcRoot, now: () => T0 });
  const dst = createHMemoryService({ dataDir: dstRoot, now: () => T0 });
  const nonEmpty = createHMemoryService({ dataDir: nonEmptyRoot, now: () => T0 });
  try {
    const ids = setup(src);
    const structured = addStructured(src, ids, { key: 'io-structured' });
    const plain = addPlainActive(src, '导出源文-橙子', 'io-plain', ['owner']);
    const synPreview = src.synthesisPreview(scopeA, { memoryIds: [structured, plain] });
    assert.equal(synPreview.ok, true, JSON.stringify(synPreview));
    const syn = src.synthesisApply(scopeA, {
      previewId: synPreview.previewId, confirmationToken: synPreview.confirmationToken, confirm: true,
    });
    assert.equal(syn.ok, true);
    assert.equal(src.confirm(scopeA, syn.memoryId).ok, true);
    const grant = src.grant(scopeA, { subjectId: 'agent:s-a', actions: ['read'], purposes: ['audit'] });
    assert.equal(grant.ok, true);
    assert.equal(src.correct(scopeA, structured, { content: '晟恩夸小汐好看。' }).ok, true);
    const pkg = src.exportScope(scopeA).package;
    assert.equal(pkg.tables.persons.length >= 3, true);
    assert.equal(pkg.tables.persons.every((row) => row.workspace_id === 'ws-a'), true);
    assert.equal(pkg.tables.claims.length >= 1, true);
    assert.equal(pkg.tables.utteranceEvents.length >= 1, true);
    assert.equal(pkg.tables.memoryDerivations.some((row) => row.derived_memory_id === syn.memoryId), true);

    nonEmpty.personAdd(scopeA, { kind: 'user', displayName: '已有的人' });
    assert.equal(nonEmpty.importPreview(scopeA, pkg).ok, true);
    assert.equal(nonEmpty.importApply(scopeA, pkg, { confirm: true, acknowledgeSnapshotRisk: true }).code, 'destination-not-empty');

    const preview = dst.importPreview(scopeA, pkg);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(dst.view(scopeA).summary.counts.all, 0, 'H import preview is read-only');
    const applied = dst.importApply(scopeA, pkg, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.authorizationRestored, false);
    assert.equal(dst.grants(scopeA).items.every((item) => item.status === 'inactive-import'), true);
    const oldStructured = dst.detail(scopeA, structured);
    assert.equal(oldStructured.structured.legacy, false);
    assert.equal(oldStructured.structured.identityStatus, 'resolved');
    assert.equal(oldStructured.structured.utterances[0].rawQuote, '你今天真好看');
    assert.equal(oldStructured.memory.content, '晟恩夸小汐好看。');
    const stale = dst.detail(scopeA, syn.memoryId);
    assert.equal(stale.derivedStatus.isDerived, true);
    assert.equal(stale.stale, true);
    assert.equal(stale.derivedStatus.reasons.some((reason) => reason.includes(structured)), true);
    assert.equal(dst.search(scopeA, { query: '好看' }).items.some((item) => item.memory.id === syn.memoryId), false);
    assert.equal(dst.search(scopeA, { query: '好看' }).items.some((item) => item.memory.id === structured), true);
    assert.equal(dst.search(scopeA, { query: '橙子' }).items.length, 1);
  } finally {
    cleanup(src, srcRoot); cleanup(dst, dstRoot); cleanup(nonEmpty, nonEmptyRoot);
  }
});

test('tombstoned memory/claims/utterances are not resurrected by an old export snapshot', () => {
  const srcRoot = mkroot('tomb-src');
  const src = createHMemoryService({ dataDir: srcRoot, now: () => T0 });
  let reopened = null;
  try {
    const ids = setup(src);
    const memoryId = addStructured(src, ids, { key: 'tomb-1' });
    const snapshot = src.exportScope(scopeA).package;
    assert.equal(src.deleteMemory(scopeA, memoryId, { confirm: true, purgeSourceCopies: true }).ok, true);
    assert.equal(src.store.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE memory_id=?').get(memoryId).n, 0);
    src.close();
    for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(path.join(srcRoot, `h-memory.sqlite${suffix}`), { force: true }); } catch {} }
    assert.equal(fs.existsSync(path.join(srcRoot, 'tombstone-guard.json')), true);
    reopened = createHMemoryService({ dataDir: srcRoot, now: () => T0 });
    assert.equal(reopened.importApply(scopeA, snapshot, { confirm: true, acknowledgeSnapshotRisk: true }).ok, true);
    assert.equal(reopened.view(scopeA).summary.counts.all, 0);
    assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE memory_id=?').get(memoryId).n, 0);
    assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM utterance_events WHERE memory_id=?').get(memoryId).n, 0);
    assert.equal(JSON.stringify(reopened.exportScope(scopeA).package).includes('今天真好看'), false);
    assert.equal(reopened.detail(scopeA, memoryId).code, 'not-found');
  } finally {
    try { src.close(); } catch {}
    try { reopened?.close(); } catch {}
    try { fs.rmSync(srcRoot, { recursive: true, force: true }); } catch {}
  }
});

test('G-facing H hooks: candidate preview, no write, validation detects content/role/person changes and stale derivations', () => {
  const root = mkroot('g-hooks');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const memoryId = addStructured(service, ids);
    const beforeCount = service.view(scopeA).summary.counts.all;
    const candidateView = service.candidateForG(scopeA, {
      memoryId, mode: 'neutral', language: 'zh', nowUtcMs: T0, dueAtUtcMs: T0,
    });
    assert.equal(candidateView.ok, true, JSON.stringify(candidateView));
    assert.equal(candidateView.previewOnly, true);
    assert.equal(candidateView.written, false);
    assert.equal(candidateView.candidate.source, 'h-memory');
    assert.equal(candidateView.candidate.summary, '晟恩夸小小汐好看。');
    assert.equal(candidateView.candidate.workspaceId, 'ws-a');
    assert.equal(candidateView.candidate.sessionId, 's-a');
    assert.equal(candidateView.candidate.sourceRef.kind, 'h-memory');
    assert.equal(candidateView.candidate.sourceRef.id, memoryId);
    assert.equal(candidateView.candidate.authorizationVersion, undefined);
    assert.equal(service.candidateForG({ ...scopeA, contextAudience: 'other-audience' }, {
      memoryId, mode: 'neutral', nowUtcMs: T0,
    }).code, 'audience-denied');
    assert.equal(service.view(scopeA).summary.counts.all, beforeCount);
    const valid = service.validateCandidateForG(scopeA, candidateView.candidate);
    assert.equal(valid.ok, true);
    assert.equal(valid.valid, true);

    assert.equal(service.correct(scopeA, memoryId, { content: '晟恩夸小汐好看。' }).ok, true);
    const changed = service.validateCandidateForG(scopeA, candidateView.candidate);
    assert.equal(changed.ok, false);
    assert.equal(changed.valid, false);
    assert.equal(changed.code, 'source-changed');

    const second = addStructured(service, ids, { key: 'g-hooks-2', content: '晟恩夸小汐好看' });
    const secondCandidate = service.candidateForG(scopeA, { memoryId: second, mode: 'neutral' });
    assert.equal(secondCandidate.ok, true);
    assert.equal(service.personRename(scopeA, { personId: ids.xx, name: '小小汐新名' }).ok, true);
    const afterRename = service.validateCandidateForG(scopeA, secondCandidate.candidate);
    assert.equal(afterRename.ok, false);
    assert.equal(afterRename.code, 'source-changed');
    assert.equal(afterRename.reason, 'revision-changed');

    const sourceA = addPlainActive(service, 'G-摘要甲', 'g-src-a', ['owner']);
    const sourceB = addPlainActive(service, 'G-摘要乙', 'g-src-b', ['owner']);
    const synPreview = service.synthesisPreview(scopeA, { memoryIds: [sourceA, sourceB] });
    const syn = service.synthesisApply(scopeA, {
      previewId: synPreview.previewId, confirmationToken: synPreview.confirmationToken, confirm: true,
    });
    assert.equal(syn.ok, true);
    // A candidate summary cannot produce a G candidate until confirmed active.
    assert.equal(service.candidateForG(scopeA, { memoryId: syn.memoryId, mode: 'neutral' }).code, 'active-required');
    assert.equal(service.confirm(scopeA, syn.memoryId).ok, true);
    const summaryCandidate = service.candidateForG(scopeA, { memoryId: syn.memoryId, mode: 'neutral' });
    assert.equal(summaryCandidate.ok, true);
    assert.equal(service.correct(scopeA, sourceA, { content: 'G-摘要甲已改' }).ok, true);
    const summaryCandidateInvalid = service.validateCandidateForG(scopeA, summaryCandidate.candidate);
    assert.equal(summaryCandidateInvalid.code, 'source-stale');
    assert.equal(service.candidateForG(scopeA, { memoryId: syn.memoryId, mode: 'neutral' }).code, 'stale-derived');
  } finally { cleanup(service, root); }
});

test('read-only H agent get refuses stale derived summaries instead of returning them as current facts', async () => {
  const root = mkroot('tool-stale');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    setup(service);
    const a = addPlainActive(service, '工具测试甲', 'tool-a', ['owner', 'session:s-a']);
    const b = addPlainActive(service, '工具测试乙', 'tool-b', ['owner', 'session:s-a']);
    const preview = service.synthesisPreview(scopeA, { memoryIds: [a, b] });
    const summary = service.synthesisApply(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(service.confirm(scopeA, summary.memoryId).ok, true);
    assert.equal(service.correct(scopeA, a, { content: '工具测试甲已修改' }).ok, true);
    assert.equal(service.grant(scopeA, { subjectId: 'agent:s-a', actions: ['read'], purposes: ['check'] }).ok, true);
    const tools = createSoulheartHMemoryTools({
      hMemory: service,
      moodWorkspaces: { forSession: async () => ({ id: 'ws-a' }) },
    });
    const getTool = tools.definitions.find((definition) => definition.name === 'soulheart_h_memory_get');
    const result = await getTool.execute({ memoryId: summary.memoryId, purpose: 'check' }, { agent: { session: { id: 's-a' } } });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'stale-derived');
    assert.equal(result.derivedStatus.stale, true);
    assert.equal(result.memory, undefined);
  } finally { cleanup(service, root); }
});
