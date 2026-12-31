import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { openHMemoryStore, H_MEMORY_SCHEMA_VERSION, H_MEMORY_STORAGE_VERSION } from '../src/host/h-memory-store.js';

const T0 = Date.parse('2026-12-28T10:00:00+08:00');
const EVENT_AT = '2026-12-26T10:00:00+08:00';
const SAME_DAY = Date.parse('2026-12-26T20:00:00+08:00');
const LATER = Date.parse('2026-12-28T10:00:00+08:00');
const scopeA = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
const scopeB = { workspaceId: 'ws-b', sessionId: 's-b', contextAudience: 'owner' };

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-h-identity-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }
function person(name, kind, id) { return { id, kind, displayName: name }; }
function claim({ actor, target, predicate = '夸', objectText = '好看', occurredAt = EVENT_AT, reported = false, layer = 0, id = undefined, roles } = {}) {
  return {
    ...(id ? { id } : {}), predicate, objectText, occurredAt, certainty: 'confirmed', reported, ...(layer ? { layer } : {}),
    roles: roles ?? [
      { role: 'actor', personId: actor, resolution: 'resolved' },
      { role: 'target', personId: target, resolution: 'resolved' },
    ],
  };
}
function setup(service, scope = scopeA) {
  const shengen = service.personAdd(scope, { kind: 'user', displayName: '晟恩' });
  const xx = service.personAdd(scope, { kind: 'agent', displayName: '小小汐' });
  const xi = service.personAdd(scope, { kind: 'other', displayName: '小汐' });
  const hx = service.personAdd(scope, { kind: 'other', displayName: '海星' });
  assert.equal(shengen.ok && xx.ok && xi.ok && hx.ok, true);
  return { shengen: shengen.personId, xx: xx.personId, xi: xi.personId, hx: hx.personId };
}

test('people: create/list/rename/alias, same-name candidates never auto-merge', () => {
  const root = mkroot('people');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const first = service.personAdd(scopeA, { kind: 'other', displayName: '小汐' });
    const second = service.personAdd(scopeA, { kind: 'other', displayName: '小汐' });
    assert.equal(first.ok && second.ok, true);
    assert.notEqual(first.personId, second.personId);
    const ambiguous = service.personResolve(scopeA, { name: '小汐' });
    assert.equal(ambiguous.ok, true);
    assert.equal(ambiguous.items.length, 2);
    assert.equal(ambiguous.ambiguous, true);
    assert.deepEqual(new Set(ambiguous.items.map((item) => item.personId)), new Set([first.personId, second.personId]));

    const renamed = service.personRename(scopeA, { personId: first.personId, name: '小小汐' });
    assert.equal(renamed.ok, true);
    assert.equal(renamed.personId, first.personId);
    assert.equal(renamed.previousDisplayName, '小汐');
    assert.equal(renamed.person.displayName, '小小汐');
    assert.equal(renamed.person.names.some((name) => name.name === '小汐' && name.isPrimary === false), true);
    assert.equal(service.personResolve(scopeA, { name: '小小汐' }).items[0].personId, first.personId);
    assert.equal(service.personResolve(scopeA, { name: '小汐' }).items[0].personId, second.personId);
    const alias = service.personAliasAdd(scopeA, { personId: first.personId, name: '汐汐', nameKind: 'nickname' });
    assert.equal(alias.ok, true);
    assert.equal(service.personResolve(scopeA, { name: '汐汐' }).items[0].personId, first.personId);
    assert.equal(service.persons(scopeA).items.length, 2);
    assert.equal(service.personRename(scopeB, { personId: first.personId, name: '越权' }).code, 'not-found');
    assert.equal(service.personAdd(scopeA, { kind: 'bogus', displayName: 'x' }).code, 'invalid-person-kind');
  } finally { cleanup(service, root); }
});

test('structured candidate: stored speaker/listener/actor/target and exact quote; views match prototype', () => {
  const root = mkroot('structured');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const added = service.addCandidate(scopeA, {
      kind: 'event', content: '晟恩夸小小汐好看', idempotencyKey: 'proto-1',
      utterance: {
        quotePolicy: 'stored', rawText: '你今天真好看', speakerPersonId: ids.shengen,
        listenerPersonId: ids.xx, occurredAt: EVENT_AT, scene: 'chat', originModule: 'synthetic',
      },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(added.ok, true, JSON.stringify(added));
    assert.equal(added.status, 'candidate');
    assert.equal(service.search(scopeA, { query: '好看' }).items.length, 0, 'candidate not searchable');
    assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
    const detail = service.detail(scopeA, added.memoryId);
    assert.equal(detail.structured.identityStatus, 'resolved');
    assert.equal(detail.structured.legacy, false);
    assert.equal(detail.structured.claims.length, 1);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'actor').personId, ids.shengen);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'target').personId, ids.xx);
    assert.equal(detail.structured.utterances.length, 1);
    assert.equal(detail.structured.utterances[0].speakerPersonId, ids.shengen);
    assert.equal(detail.structured.utterances[0].listenerPersonId, ids.xx);
    assert.equal(detail.structured.utterances[0].quotePolicy, 'stored');
    assert.equal(detail.structured.utterances[0].quoteAvailable, true);
    assert.equal(detail.structured.utterances[0].rawQuote, '你今天真好看');
    assert.equal(detail.evidence[0].content, '你今天真好看');

    const view = (mode, extra = {}) => service.render(scopeA, {
      memoryId: added.memoryId, mode, language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER, ...extra,
    });
    assert.equal(view('neutral').text, '晟恩夸小小汐好看。');
    assert.equal(view('recall', { viewerPersonId: ids.xx, addresseePersonId: ids.shengen }).text, '你那天夸我好看。');
    assert.equal(service.render(scopeA, {
      memoryId: added.memoryId, mode: 'diary', viewerPersonId: ids.xx, language: 'zh',
      timeZone: 'Asia/Shanghai', nowUtcMs: SAME_DAY,
    }).text, '晟恩今天夸我好看了。');
    const quote = view('quote');
    assert.equal(quote.text, '晟恩说“你今天真好看”。');
    assert.equal(quote.quote.available, true);
    assert.equal(quote.quote.exact, true);
    assert.equal(quote.quote.texts[0], '你今天真好看');
    assert.equal(service.search(scopeA, { query: '夸' }).items.length, 1);
  } finally { cleanup(service, root); }
});

test('third-party reported speech preserves outer speaker/listener, inner actor/target, and 小汐 vs 小小汐', () => {
  const root = mkroot('reported');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const added = service.addCandidate(scopeA, {
      content: '海星夸小汐好看（晟恩转述）', idempotencyKey: 'reported-1',
      utterance: {
        quotePolicy: 'stored', rawText: '海星夸小汐好看', speakerPersonId: ids.shengen,
        listenerPersonId: ids.xx, occurredAt: EVENT_AT,
      },
      claims: [claim({ actor: ids.hx, target: ids.xi, reported: true, layer: 1 })],
    });
    assert.equal(added.ok, true, JSON.stringify(added));
    assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
    const quote = service.render(scopeA, { memoryId: added.memoryId, mode: 'quote', language: 'zh' });
    assert.equal(quote.text, '晟恩说“海星夸小汐好看”。');
    const recall = service.render(scopeA, {
      memoryId: added.memoryId, mode: 'recall', viewerPersonId: ids.xx,
      addresseePersonId: ids.shengen, language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER,
    });
    assert.equal(recall.text, '转述：海星夸小汐好看。');
    assert.equal(recall.usedPronouns.length, 0);
    assert.equal(recall.text.includes('小小汐'), false);
    const detail = service.detail(scopeA, added.memoryId);
    assert.equal(detail.structured.claims[0].reported, true);
    assert.equal(detail.structured.claims[0].layer, 1);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'actor').personId, ids.hx);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'target').personId, ids.xi);
  } finally { cleanup(service, root); }
});

test('reference-only utterance stores no raw text, has no quote, and cannot leak the raw input', () => {
  const root = mkroot('reference');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const raw = 'REFERENCE_ONLY_SECRET_原话_9f2c';
    const added = service.addCandidate(scopeA, {
      content: '晟恩夸小小汐好看', idempotencyKey: 'ref-1',
      utterance: {
        rawText: raw, quotePolicy: 'reference-only', speakerPersonId: ids.shengen,
        listenerPersonId: ids.xx, occurredAt: EVENT_AT, originRef: 'synthetic-source:42',
      },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(added.ok, true, JSON.stringify(added));
    assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
    const detail = service.detail(scopeA, added.memoryId);
    const utterance = detail.structured.utterances[0];
    assert.equal(utterance.quotePolicy, 'reference-only');
    assert.equal(utterance.quoteAvailable, false);
    assert.equal(utterance.rawQuote, null);
    assert.equal(detail.evidence[0].content, null);
    const quote = service.render(scopeA, { memoryId: added.memoryId, mode: 'quote', language: 'zh' });
    assert.equal(quote.quote.available, false);
    assert.equal(quote.quote.why, 'reference-only');
    assert.equal(quote.text.includes(raw), false);
    assert.equal(quote.text.includes('“'), false);
    assert.equal(JSON.stringify(service.exportScope(scopeA).package).includes(raw), false, 'reference-only raw input is not stored or exported');
    const tooLong = service.addCandidate(scopeA, {
      content: '过长原话不应保存', utterance: {
        quotePolicy: 'stored', rawText: '长'.repeat(4001), speakerPersonId: ids.shengen,
        listenerPersonId: ids.xx, occurredAt: EVENT_AT,
      },
    });
    assert.equal(tooLong.code, 'raw-quote-too-long');
  } finally { cleanup(service, root); }
});

test('plain legacy memories remain unchanged and unresolved; no automatic person backfill', () => {
  const root = mkroot('legacy-read');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    setup(service);
    const added = service.addCandidate(scopeA, { content: '他夸我好看', idempotencyKey: 'old-1' });
    assert.equal(added.ok, true);
    assert.equal(service.confirm(scopeA, added.memoryId).ok, true);
    assert.equal(service.store.memoryRow(added.memoryId).content, '他夸我好看');
    assert.equal(service.store.memoryRow(added.memoryId).subject, null);
    const detail = service.detail(scopeA, added.memoryId);
    assert.equal(detail.structured.legacy, true);
    assert.equal(detail.structured.identityStatus, 'unresolved');
    assert.equal(detail.memory.content, '他夸我好看');
    assert.equal(detail.structured.claims.length, 0);
    assert.equal(detail.structured.utterances.length, 0);
    const recall = service.render(scopeA, { memoryId: added.memoryId, mode: 'recall', language: 'zh' });
    assert.equal(recall.text, '他夸我好看');
    assert.equal(recall.identityStatus, 'unresolved');
    assert.equal(recall.usedPronouns.length, 0);
    assert.equal(recall.refused, true);
    assert.equal(recall.notice, '主体待确认');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM persons WHERE workspace_id=?').get('ws-a').n >= 4, true);
    assert.equal(service.persons(scopeA).items.some((item) => item.displayName === '他'), false);
  } finally { cleanup(service, root); }
});

test('workspace boundary: cross-workspace person, claim, rename, search and export are denied', () => {
  const root = mkroot('workspace');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const idsA = setup(service, scopeA);
    const pB = service.personAdd(scopeB, { kind: 'user', displayName: '晟恩' });
    assert.notEqual(pB.personId, idsA.shengen);
    const cross = service.addCandidate(scopeB, {
      content: '跨区引用失败', utterance: { quotePolicy: 'stored', rawText: '不应写入', speakerPersonId: idsA.shengen, listenerPersonId: pB.personId },
      claims: [claim({ actor: idsA.shengen, target: pB.personId })],
    });
    assert.equal(cross.ok, false);
    assert.equal(cross.code, 'invalid-person');
    const okB = service.addCandidate(scopeB, {
      content: '乙区成功', utterance: { quotePolicy: 'stored', rawText: '乙区原话', speakerPersonId: pB.personId, listenerPersonId: null },
      claims: [claim({ actor: pB.personId, target: null, roles: [{ role: 'actor', personId: pB.personId }] })],
    });
    assert.equal(okB.ok, true, JSON.stringify(okB));
    assert.equal(service.confirm(scopeB, okB.memoryId).ok, true);
    assert.equal(service.personRename(scopeA, { personId: pB.personId, name: '越权改名' }).code, 'not-found');
    assert.equal(service.detail(scopeA, okB.memoryId).code, 'not-found');
    const exportA = service.exportScope(scopeA);
    assert.equal(exportA.ok, true);
    assert.equal(JSON.stringify(exportA.package).includes('乙区成功'), false);
    assert.equal(exportA.package.tables.persons.every((row) => row.workspace_id === 'ws-a'), true);
    assert.equal(exportA.package.tables.persons.some((row) => row.id === pB.personId), false);
    assert.equal(service.search(scopeA, { query: '乙区成功' }).items.length, 0);
    assert.equal(service.search(scopeB, { query: '乙区成功' }).items.length, 1);
  } finally { cleanup(service, root); }
});

test('explicit identity bindings are owner-confirmed and never inferred from sessions or names', () => {
  const root = mkroot('bindings');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    assert.deepEqual(service.identityBindings(scopeA).items, []);
    assert.equal(service.identityBind(scopeA, { role: 'owner', personId: ids.shengen }).ok, true);
    assert.equal(service.identityBind(scopeA, { role: 'agent', personId: ids.xx }).ok, true);
    const list = service.identityBindings(scopeA).items;
    assert.equal(list.length, 2);
    assert.equal(list.find((item) => item.role === 'owner').personId, ids.shengen);
    assert.equal(list.find((item) => item.role === 'agent').displayName, '小小汐');
    assert.equal(service.identityBind(scopeA, { role: 'owner', personId: service.personAdd(scopeB, { displayName: '乙' }).personId }).code, 'invalid-identity-person');
    assert.equal(service.identityBind(scopeA, { role: 'other', personId: ids.shengen }).code, 'invalid-identity-role');
    assert.equal(service.identityUnbind(scopeA, { role: 'owner' }).ok, true);
    assert.equal(service.identityBindings(scopeA).items.length, 1);
  } finally { cleanup(service, root); }
});

test('store keeps schema_version 1 until ownership data exists, while the export schema and old-table columns stay unchanged', () => {
  const root = mkroot('schema');
  const store = openHMemoryStore({ rootDir: root, now: () => T0 });
  try {
    assert.equal(H_MEMORY_SCHEMA_VERSION, 1);
    assert.equal(H_MEMORY_STORAGE_VERSION, 2);
    assert.equal(store.meta('schema_version'), '1');
    assert.equal(store.meta('identity_schema'), '1');
    const columns = store.db.prepare('PRAGMA table_info(memories)').all().map((row) => row.name);
    for (const old of ['id', 'kind', 'content', 'subject', 'subject_kind', 'origin_kind', 'audience', 'epistemic', 'confidence', 'status', 'scope_id']) {
      assert.equal(columns.includes(old), true, old);
    }
    assert.equal(columns.includes('speaker_person_id'), false);
    assert.equal(columns.includes('person_id'), false);
    for (const table of ['persons', 'person_names', 'utterance_events', 'claims', 'claim_roles', 'memory_derivations', 'identity_bindings']) {
      const found = store.db.prepare("SELECT 1 AS n FROM sqlite_master WHERE type='table' AND name=?").get(table);
      assert.equal(found?.n, 1, table);
    }
    const source = store.recordSource({ scopeId: 'ws-a', actor: 'ws-a', content: 'plain old record', ref: 'schema' });
    const made = store.createMemory({
      scopeId: 'ws-a', actor: 'ws-a', kind: 'event', content: 'plain old record', status: 'active',
      epistemic: 'user_stated', confidence: 'confirmed', sourceIds: [source.sourceId],
    });
    assert.equal(made.ok, true);
    const detail = store.getMemory({ memoryId: made.memoryId, actor: 'ws-a' });
    assert.equal(detail.structured.legacy, true);
    assert.equal(detail.stale, false);
    store.close();
    const reopened = openHMemoryStore({ rootDir: root, now: () => T0 });
    try {
      assert.equal(reopened.meta('schema_version'), '1');
      assert.equal(reopened.meta('identity_schema'), '1');
      assert.equal(reopened.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 1);
      assert.equal(reopened.getMemory({ memoryId: made.memoryId, actor: 'ws-a' }).structured.legacy, true);
    } finally { reopened.close(); }
  } finally {
    try { store.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('old export packages without identity tables import as legacy/unresolved; new export carries identity data', () => {
  const srcRoot = mkroot('export-src'); const dstRoot = mkroot('export-dst'); const legacyDstRoot = mkroot('export-old-dst');
  const src = createHMemoryService({ dataDir: srcRoot, now: () => T0 });
  const dst = createHMemoryService({ dataDir: dstRoot, now: () => T0 });
  const legacyDst = createHMemoryService({ dataDir: legacyDstRoot, now: () => T0 });
  try {
    const ids = setup(src);
    const added = src.addCandidate(scopeA, {
      content: '晟恩夸小小汐好看', idempotencyKey: 'export-1',
      utterance: { quotePolicy: 'stored', rawText: '你今天真好看', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(added.ok, true);
    assert.equal(src.confirm(scopeA, added.memoryId).ok, true);
    const pkg = src.exportScope(scopeA).package;
    for (const table of ['persons', 'personNames', 'utteranceEvents', 'claims', 'claimRoles', 'memoryDerivations', 'identityBindings']) {
      assert.equal(Array.isArray(pkg.tables[table]), true, table);
      if (!['memoryDerivations', 'identityBindings'].includes(table)) {
        assert.equal(pkg.tables[table].length > 0, true, table);
      }
    }
    const oldPkg = JSON.parse(JSON.stringify(pkg));
    for (const table of ['persons', 'personNames', 'utteranceEvents', 'claims', 'claimRoles', 'memoryDerivations', 'identityBindings']) delete oldPkg.tables[table];
    assert.equal(legacyDst.importPreview(scopeA, oldPkg).ok, true);
    const appliedOld = legacyDst.importApply(scopeA, oldPkg, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(appliedOld.ok, true, JSON.stringify(appliedOld));
    const oldDetail = legacyDst.detail(scopeA, added.memoryId);
    assert.equal(oldDetail.structured.legacy, true);
    assert.equal(oldDetail.structured.identityStatus, 'unresolved');
    assert.equal(oldDetail.memory.content, '晟恩夸小小汐好看');
    assert.equal(oldDetail.evidence[0].content, '你今天真好看');

    assert.equal(dst.importPreview(scopeA, pkg).ok, true);
    assert.equal(dst.view(scopeA).summary.counts.all, 0, 'import preview writes nothing');
    const applied = dst.importApply(scopeA, pkg, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const newDetail = dst.detail(scopeA, added.memoryId);
    assert.equal(newDetail.structured.legacy, false);
    assert.equal(newDetail.structured.identityStatus, 'resolved');
    assert.equal(newDetail.structured.persons[ids.shengen].displayName, '晟恩');
    assert.equal(newDetail.structured.utterances[0].rawQuote, '你今天真好看');
    assert.equal(newDetail.structured.claims[0].roles[0].personId, ids.shengen);
    assert.ok(dst.grants(scopeA).items.length >= 0);
    const quote = dst.render(scopeA, { memoryId: added.memoryId, mode: 'quote', language: 'zh' });
    assert.equal(quote.text, '晟恩说“你今天真好看”。');
  } finally {
    cleanup(src, srcRoot); cleanup(dst, dstRoot); cleanup(legacyDst, legacyDstRoot);
  }
});

test('an existing 4.13-style store without identity tables opens and gains them additively; plain records survive', () => {
  const root = mkroot('old-db');
  const clock = { t: T0 };
  const first = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    const added = first.addCandidate(scopeA, { content: '旧库普通记忆 桂花', idempotencyKey: 'old-db-1' });
    assert.equal(added.ok, true);
    assert.equal(first.confirm(scopeA, added.memoryId).ok, true);
    first.store.db.exec('DROP TABLE identity_bindings; DROP TABLE memory_derivations; DROP TABLE claim_roles; DROP TABLE claims; DROP TABLE utterance_events; DROP TABLE person_names; DROP TABLE persons;');
    first.store.db.prepare("DELETE FROM meta WHERE key='identity_schema'").run();
    first.store.db.prepare("UPDATE meta SET value='1' WHERE key='schema_version'").run();
    assert.equal(first.store.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='persons'").get().n, 0);
    first.close();
  } catch (error) {
    try { first.close(); } catch {}
    throw error;
  }
  const reopened = createHMemoryService({ dataDir: root, now: () => clock.t });
  try {
    assert.equal(reopened.available, true);
    assert.equal(reopened.store.meta('schema_version'), '1');
    assert.equal(reopened.store.meta('identity_schema'), '1');
    for (const table of ['persons', 'person_names', 'utterance_events', 'claims', 'claim_roles', 'memory_derivations', 'identity_bindings']) {
      assert.equal(reopened.store.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name=?").get(table).n, 1, table);
    }
    const listed = reopened.view(scopeA);
    assert.equal(listed.summary.counts.active, 1);
    assert.equal(listed.items[0].usableAsCurrent, true);
    assert.equal(reopened.search(scopeA, { query: '桂花' }).items.length, 1);
    const person = reopened.personAdd(scopeA, { kind: 'user', displayName: '旧库新主体' });
    assert.equal(person.ok, true);
  } finally { cleanup(reopened, root); }
});

test('direct utteranceAdd/claimAdd bump versions and structured snapshot; change hooks report memory and person events', () => {
  const root = mkroot('direct');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const events = [];
    const unsubscribe = service.onChange((event) => events.push(event));
    const plain = service.addCandidate(scopeA, { content: '待结构化记录 苹果', idempotencyKey: 'direct-1' });
    assert.equal(plain.ok, true);
    assert.equal(service.confirm(scopeA, plain.memoryId).ok, true);
    const beforeVersion = service.detail(scopeA, plain.memoryId).revisionToken.versionNo;
    const utterance = service.utteranceAdd(scopeA, {
      memoryId: plain.memoryId, quotePolicy: 'stored', rawText: '原话逐字保留', speakerPersonId: ids.shengen,
      listenerPersonId: ids.xx, occurredAt: EVENT_AT, scene: 'test',
    });
    assert.equal(utterance.ok, true, JSON.stringify(utterance));
    assert.equal(utterance.versionNo, beforeVersion + 1);
    const claim1 = service.claimAdd(scopeA, {
      memoryId: plain.memoryId, utteranceId: utterance.utteranceId, predicate: '夸', objectText: '好看',
      occurredAt: EVENT_AT, certainty: 'confirmed', roles: [
        { role: 'actor', personId: ids.shengen }, { role: 'target', personId: ids.xx },
      ],
    });
    assert.equal(claim1.ok, true, JSON.stringify(claim1));
    assert.equal(claim1.versionNo, utterance.versionNo + 1);
    const detail = service.detail(scopeA, plain.memoryId);
    assert.equal(detail.structured.claims.length, 1);
    assert.equal(detail.structured.utterances.length, 1);
    assert.equal(detail.structured.identityStatus, 'resolved');
    assert.equal(service.render(scopeA, { memoryId: plain.memoryId, mode: 'neutral', language: 'zh' }).text, '晟恩夸小小汐好看。');
    assert.equal(service.render(scopeA, {
      memoryId: plain.memoryId, mode: 'recall', viewerPersonId: ids.xx, addresseePersonId: ids.shengen,
      language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER,
    }).text, '你那天夸我好看。');
    assert.ok(service.detail(scopeA, plain.memoryId).history.some((version) => version.snapshot.structured?.claims?.length === 1));
    assert.equal(service.claimAdd(scopeA, {
      memoryId: plain.memoryId, predicate: 'x', roles: [{ role: 'actor', personId: null, resolution: 'resolved' }],
    }).code, 'resolved-role-requires-person');
    const renamed = service.personRename(scopeA, { personId: ids.xx, name: '小汐改' });
    assert.equal(renamed.ok, true);
    assert.ok(events.some((event) => event.type === 'person-changed' && event.change === 'renamed'));
    assert.ok(events.some((event) => event.type === 'memory-changed' && event.change === 'utterance-added'));
    assert.ok(events.some((event) => event.type === 'memory-changed' && event.change === 'claim-added'));
    unsubscribe();
    const count = events.length;
    service.personAliasAdd(scopeA, { personId: ids.xx, name: '别名' });
    assert.equal(events.length, count, 'unsubscribed listener must stop receiving events');
  } finally { cleanup(service, root); }
});

test('delete removes identity rows; source revoke makes quote unavailable; listing marks stale derived summaries', () => {
  const root = mkroot('delete');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setup(service);
    const a = service.addCandidate(scopeA, {
      content: '晟恩夸小小汐好看', idempotencyKey: 'del-a',
      utterance: { quotePolicy: 'stored', rawText: '原话', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(a.ok, true);
    assert.equal(service.confirm(scopeA, a.memoryId).ok, true);
    const sourceId = service.detail(scopeA, a.memoryId).structured.utterances[0].sourceId;
    assert.equal(service.revokeSource(scopeA, sourceId).ok, true);
    const revoked = service.render(scopeA, { memoryId: a.memoryId, mode: 'quote', language: 'zh' });
    assert.equal(revoked.quote.available, false);
    assert.equal(revoked.quote.why, 'source-revoked');
    const stillCorrectable = service.correctPreview(scopeA, a.memoryId, { claims: [claim({ actor: ids.shengen, target: ids.xi })] });
    assert.equal(stillCorrectable.ok, true, 'revoking raw quote availability must not block correction of structured roles');
    assert.equal(service.deleteMemory(scopeA, a.memoryId, { confirm: true, purgeSourceCopies: true }).ok, true);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE memory_id=?').get(a.memoryId).n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM utterance_events WHERE memory_id=?').get(a.memoryId).n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memory_versions WHERE memory_id=?').get(a.memoryId).n, 0);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM tombstones WHERE kind='memory' AND object_id=?").get(a.memoryId).n, 1);
    assert.equal(service.render(scopeA, { memoryId: a.memoryId, mode: 'neutral' }).code, 'not-found');
  } finally { cleanup(service, root); }
});
