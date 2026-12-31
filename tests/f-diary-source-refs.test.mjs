import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService, F_DIARY_LIMITS, F_DIARY_SCHEMA_VERSION } from '../src/host/f-diary-service.js';

const T0 = Date.parse('2026-12-28T08:00:00.000Z');
const A = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
const F = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'friend:alice' };
const SESSION_B = { workspaceId: 'ws-a', sessionId: 'session-b', contextAudience: 'owner' };
const WS_B = { workspaceId: 'ws-b', sessionId: 'session-a', contextAudience: 'owner' };
const H_REF = Object.freeze({
  kind: 'h-memory', id: 'mem_11111111-1111-4111-8111-111111111111',
  versionNo: 2, revisionToken: 'a'.repeat(64), contentHash: 'b'.repeat(64),
});

async function fixture(t, options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-f-diary-refs-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  let clock = T0;
  const statePath = path.join(dir, 'f-diary.json');
  const service = createFDiaryService({ statePath, now: () => clock, ...options });
  return { dir, statePath, service, setNow: (value) => { clock = value; } };
}
const draft = (over = {}) => ({
  ...A, author: 'user', perspective: 'observation', body: '引用来源的日记',
  occurredAt: new Date(T0).toISOString(), sourceKind: 'manual', ...over,
});
async function add(service, over = {}) {
  const p = service.previewAction('add', draft(over));
  assert.equal(p.ok, true, JSON.stringify(p));
  const applied = service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview: p, applied, id: applied.entry.id };
}
async function apply(service, action, input) {
  const p = service.previewAction(action, input);
  assert.equal(p.ok, true, JSON.stringify(p));
  const applied = service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview: p, applied };
}
async function stateOf(h) {
  return JSON.parse(await fs.readFile(h.statePath, 'utf8'));
}

test('F diary source refs: absent refs preserve the old entry shape, exports and derivedFrom; the checker is never called', async (t) => {
  let calls = 0;
  const h = await fixture(t, { checkSourceFreshness: () => { calls += 1; return 'fresh'; } });
  const added = await add(h.service);
  assert.equal(calls, 0);
  assert.equal(Object.hasOwn(added.preview.preview, 'sourceRefs'), false);
  assert.equal(Object.hasOwn(added.applied.entry, 'sourceRefs'), false);
  const empty = await add(h.service, { body: '显式空引用', sourceRefs: [] });
  assert.equal(Object.hasOwn(empty.applied.entry, 'sourceRefs'), false);
  assert.equal(Object.hasOwn(empty.applied.entry, 'sourceStatus'), false);

  const view = h.service.view(A);
  assert.equal(view.entries.length, 2);
  for (const entry of view.entries) {
    assert.equal(Object.hasOwn(entry, 'sourceRefs'), false);
    assert.equal(Object.hasOwn(entry, 'sourceStatus'), false);
  }
  assert.equal(calls, 0);

  const state = await stateOf(h);
  assert.equal(state.schemaVersion, F_DIARY_SCHEMA_VERSION);
  for (const entry of state.entries) {
    assert.equal(Object.hasOwn(entry, 'sourceRefs'), false);
    assert.equal(Object.hasOwn(entry.revisions[0], 'sourceRefs'), false);
  }
  const markdown = h.service.exportDiary({ ...A, format: 'markdown' });
  assert.equal(markdown.ok, true);
  assert.equal(markdown.content.includes('Source refs'), false);

  const revise = h.service.previewAction('revise', { ...A, id: added.id, perspective: 'fact', body: '无引用修订' });
  assert.equal(revise.ok, true);
  assert.equal(Object.hasOwn(revise.preview, 'sourceRefs'), false);
  assert.equal(Object.hasOwn(revise.preview, 'sourceStatus'), false);
  assert.deepEqual(revise.preview.derivedFrom, []);
  const reflect = h.service.previewAction('reflect', { ...A, parentId: added.id, perspective: 'inference', body: '无引用理解' });
  assert.equal(reflect.ok, true);
  assert.equal(Object.hasOwn(reflect.preview, 'sourceRefs'), false);
  assert.deepEqual(reflect.preview.derivedFrom, [added.id]);
  assert.equal(calls, 0);
});

test('F diary source refs: add, revise and reflect accept bounded validated refs and preserve revision history', async (t) => {
  const h = await fixture(t);
  const generic = { kind: 'other', id: 'other:1', versionNo: 1 };
  const added = await add(h.service, { sourceRefs: [H_REF, generic] });
  assert.deepEqual(added.preview.preview.sourceRefs, [H_REF, generic]);
  assert.equal(Object.hasOwn(added.preview.preview, 'sourceStatus'), false);
  assert.deepEqual(added.applied.entry.sourceRefs, [H_REF, generic]);

  let view = h.service.view(A);
  assert.equal(view.entries[0].sourceStatus, 'unknown', 'no checker means unknown, never fresh');
  assert.deepEqual(view.entries[0].sourceRefs, [H_REF, generic]);
  assert.equal(view.entries[0].body, '引用来源的日记');
  assert.equal(view.entries[0].revision, 1);
  let state = await stateOf(h);
  assert.deepEqual(state.entries[0].sourceRefs, [H_REF, generic]);
  assert.deepEqual(state.entries[0].revisions[0].sourceRefs, [H_REF, generic]);
  assert.deepEqual(state.entries[0].derivedFrom, []);

  const nextRef = { ...H_REF, versionNo: 3, revisionToken: 'c'.repeat(64), contentHash: 'd'.repeat(64) };
  let result = await apply(h.service, 'revise', {
    ...A, id: added.id, perspective: 'inference', body: '修订后的正文', sourceRefs: [nextRef],
  });
  assert.deepEqual(result.applied.entry.sourceRefs, [nextRef]);
  view = h.service.view(A);
  assert.deepEqual(view.entries[0].sourceRefs, [nextRef]);
  state = await stateOf(h);
  assert.equal(state.entries[0].revision, 2);
  assert.equal(state.entries[0].revisions[0].body, '引用来源的日记');
  assert.deepEqual(state.entries[0].revisions[0].sourceRefs, [H_REF, generic]);
  assert.equal(state.entries[0].revisions[1].body, '修订后的正文');
  assert.deepEqual(state.entries[0].revisions[1].sourceRefs, [nextRef]);

  result = await apply(h.service, 'revise', { ...A, id: added.id, perspective: 'fact', body: '保留引用' });
  assert.deepEqual(result.applied.entry.sourceRefs, [nextRef], 'omitted refs on revise keep the current refs');
  state = await stateOf(h);
  assert.deepEqual(state.entries[0].revisions[2].sourceRefs, [nextRef]);

  result = await apply(h.service, 'revise', {
    ...A, id: added.id, perspective: 'fact', body: '清除引用', sourceRefs: [],
  });
  assert.equal(Object.hasOwn(result.applied.entry, 'sourceRefs'), false);
  view = h.service.view(A);
  assert.equal(Object.hasOwn(view.entries[0], 'sourceRefs'), false);
  assert.equal(Object.hasOwn(view.entries[0], 'sourceStatus'), false);
  state = await stateOf(h);
  assert.equal(Object.hasOwn(state.entries[0], 'sourceRefs'), false);
  assert.deepEqual(state.entries[0].revisions[0].sourceRefs, [H_REF, generic]);
  assert.deepEqual(state.entries[0].revisions[1].sourceRefs, [nextRef]);
  assert.deepEqual(state.entries[0].revisions[2].sourceRefs, [nextRef]);
  assert.equal(Object.hasOwn(state.entries[0].revisions[3], 'sourceRefs'), false);

  const parent = await add(h.service, { body: '反思的父记录' });
  result = await apply(h.service, 'reflect', {
    ...A, parentId: parent.id, perspective: 'inference', body: '引用来源的理解', sourceRefs: [H_REF, generic],
  });
  assert.deepEqual(result.applied.entry.derivedFrom, [parent.id], 'H refs never enter diary ancestry');
  assert.deepEqual(result.applied.entry.sourceRefs, [H_REF, generic]);
  state = await stateOf(h);
  const reflection = state.entries.find((entry) => entry.kind === 'reflection');
  assert.deepEqual(reflection.derivedFrom, [parent.id]);
  assert.deepEqual(reflection.sourceRefs, [H_REF, generic]);
  assert.deepEqual(reflection.revisions[0].sourceRefs, [H_REF, generic]);

  const restarted = createFDiaryService({ statePath: h.statePath, now: () => T0 + 5000, checkSourceFreshness: () => 'fresh' });
  const restored = restarted.view(A).entries.find((entry) => entry.kind === 'reflection');
  assert.equal(restored.sourceStatus, 'fresh');
  assert.deepEqual(restored.sourceRefs, [H_REF, generic]);
});

test('F diary source refs: limit boundaries are accepted and one-over-limit is rejected', async (t) => {
  const h = await fixture(t);
  const kind = `h${'k'.repeat(F_DIARY_LIMITS.sourceRefKindMax - 1)}`;
  const refs = Array.from({ length: F_DIARY_LIMITS.sourceRefsMax }, (_, index) => ({
    kind,
    id: `${'i'.repeat(F_DIARY_LIMITS.sourceRefIdMax - 3)}${String(index).padStart(3, '0')}`,
    versionNo: Number.MAX_SAFE_INTEGER,
    revisionToken: 't'.repeat(F_DIARY_LIMITS.sourceRefTokenMax),
    contentHash: 'h'.repeat(F_DIARY_LIMITS.sourceRefHashMax),
  }));
  const added = await add(h.service, { sourceRefs: refs });
  assert.equal(added.applied.entry.sourceRefs.length, F_DIARY_LIMITS.sourceRefsMax);
  assert.deepEqual(h.service.view(A).entries[0].sourceRefs, refs);
  assert.equal(added.applied.entry.revision, 1);
  const overLimit = h.service.previewAction('revise', {
    ...A, id: added.id, perspective: 'fact', body: '超出上限',
    sourceRefs: [...refs, { kind: 'other', id: 'one-more' }],
  });
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.code, 'invalid-source-refs');
  assert.equal(h.service.view(A).entries[0].sourceRefs.length, F_DIARY_LIMITS.sourceRefsMax);
});

test('F diary source refs: malformed refs are rejected clearly without writing or echoing ref values', async (t) => {
  const secret = 'CANARY_REF_SECRET';
  const tooMany = Array.from({ length: F_DIARY_LIMITS.sourceRefsMax + 1 }, (_, index) => ({ kind: 'other', id: `id-${index}` }));
  const sparse = [];
  sparse[1] = { kind: 'other', id: 'id-sparse' };
  const cases = [
    ['not-an-array', { kind: 'h-memory', id: 'mem_1' }, 'invalid-source-refs', 'must be an array'],
    ['null', null, 'invalid-source-refs', 'must be an array'],
    ['too-many', tooMany, 'invalid-source-refs', 'at most'],
    ['non-object-item', ['h-memory'], 'invalid-source-ref', 'sourceRefs[0]'],
    ['sparse-array', sparse, 'invalid-source-ref', 'sourceRefs[0]'],
    ['unknown-field', [{ ...H_REF, extra: secret }], 'invalid-source-ref', 'sourceRefs[0].extra is not allowed'],
    ['kind-uppercase', [{ ...H_REF, kind: 'H-Memory' }], 'invalid-source-ref', 'sourceRefs[0].kind'],
    ['kind-empty', [{ ...H_REF, kind: '' }], 'invalid-source-ref', 'sourceRefs[0].kind'],
    ['kind-space', [{ ...H_REF, kind: 'h memory' }], 'invalid-source-ref', 'sourceRefs[0].kind'],
    ['kind-too-long', [{ ...H_REF, kind: `h${'a'.repeat(F_DIARY_LIMITS.sourceRefKindMax)}` }], 'invalid-source-ref', 'sourceRefs[0].kind'],
    ['kind-not-string', [{ ...H_REF, kind: 7 }], 'invalid-source-ref', 'sourceRefs[0].kind'],
    ['id-empty', [{ ...H_REF, id: '' }], 'invalid-source-ref', 'sourceRefs[0].id'],
    ['id-leading-space', [{ ...H_REF, id: ' mem_1' }], 'invalid-source-ref', 'sourceRefs[0].id'],
    ['id-newline', [{ ...H_REF, id: 'mem_1\nx' }], 'invalid-source-ref', 'sourceRefs[0].id'],
    ['id-too-long', [{ ...H_REF, id: 'm'.repeat(F_DIARY_LIMITS.sourceRefIdMax + 1) }], 'invalid-source-ref', 'sourceRefs[0].id'],
    ['id-not-string', [{ ...H_REF, id: 12 }], 'invalid-source-ref', 'sourceRefs[0].id'],
    ['version-zero', [{ ...H_REF, versionNo: 0 }], 'invalid-source-ref', 'sourceRefs[0].versionNo'],
    ['version-negative', [{ ...H_REF, versionNo: -1 }], 'invalid-source-ref', 'sourceRefs[0].versionNo'],
    ['version-fraction', [{ ...H_REF, versionNo: 1.5 }], 'invalid-source-ref', 'sourceRefs[0].versionNo'],
    ['version-string', [{ ...H_REF, versionNo: '2' }], 'invalid-source-ref', 'sourceRefs[0].versionNo'],
    ['version-null', [{ ...H_REF, versionNo: null }], 'invalid-source-ref', 'sourceRefs[0].versionNo'],
    ['token-empty', [{ ...H_REF, revisionToken: '' }], 'invalid-source-ref', 'sourceRefs[0].revisionToken'],
    ['token-too-long', [{ ...H_REF, revisionToken: 't'.repeat(F_DIARY_LIMITS.sourceRefTokenMax + 1) }], 'invalid-source-ref', 'sourceRefs[0].revisionToken'],
    ['token-number', [{ ...H_REF, revisionToken: 9 }], 'invalid-source-ref', 'sourceRefs[0].revisionToken'],
    ['token-space', [{ ...H_REF, revisionToken: 'a b' }], 'invalid-source-ref', 'sourceRefs[0].revisionToken'],
    ['hash-empty', [{ ...H_REF, contentHash: '' }], 'invalid-source-ref', 'sourceRefs[0].contentHash'],
    ['hash-too-long', [{ ...H_REF, contentHash: 'h'.repeat(F_DIARY_LIMITS.sourceRefHashMax + 1) }], 'invalid-source-ref', 'sourceRefs[0].contentHash'],
    ['hash-object', [{ ...H_REF, contentHash: {} }], 'invalid-source-ref', 'sourceRefs[0].contentHash'],
    ['hash-space', [{ ...H_REF, contentHash: 'a b' }], 'invalid-source-ref', 'sourceRefs[0].contentHash'],
  ];
  const h = await fixture(t);
  for (const [name, sourceRefs, code, detail] of cases) {
    const result = h.service.previewAction('add', draft({ sourceRefs }));
    assert.equal(result.ok, false, name);
    assert.equal(result.code, code, name);
    assert.ok(String(result.detail ?? '').includes(detail), `${name}: ${JSON.stringify(result)}`);
    assert.equal(JSON.stringify(result).includes(secret), false, `${name}: error must not echo ref values`);
  }
  assert.equal(h.service.view(A).entries.length, 0, 'rejected previews must not write');

  const valid = await add(h.service, { sourceRefs: [H_REF] });
  const before = await fs.readFile(h.statePath, 'utf8');
  for (const [name, sourceRefs, code, detail] of cases) {
    const revise = h.service.previewAction('revise', {
      ...A, id: valid.id, perspective: 'fact', body: '拒绝修订', sourceRefs,
    });
    assert.equal(revise.ok, false, `revise ${name}`);
    assert.equal(revise.code, code, `revise ${name}`);
    assert.ok(String(revise.detail ?? '').includes(detail), `revise ${name}`);
    const reflect = h.service.previewAction('reflect', {
      ...A, parentId: valid.id, perspective: 'inference', body: '拒绝理解', sourceRefs,
    });
    assert.equal(reflect.ok, false, `reflect ${name}`);
    assert.equal(reflect.code, code, `reflect ${name}`);
    assert.ok(String(reflect.detail ?? '').includes(detail), `reflect ${name}`);
  }
  assert.equal(await fs.readFile(h.statePath, 'utf8'), before, 'rejected refs must not change state');
  const view = h.service.view(A);
  assert.equal(view.entries[0].body, '引用来源的日记');
  assert.deepEqual(view.entries[0].sourceRefs, [H_REF]);
});

test('F diary source refs: freshness annotations cover fresh/corrected/deleted/unavailable/unknown and fail safe', async (t) => {
  let reply = 'fresh';
  let calls = 0;
  const h = await fixture(t, {
    checkSourceFreshness: (refs, context) => {
      calls += 1;
      return typeof reply === 'function' ? reply(refs, context) : reply;
    },
  });
  const refs = [H_REF, { kind: 'other', id: 'other-2', versionNo: 1 }];
  const added = await add(h.service, { body: '状态测试正文', sourceRefs: refs });
  const beforeState = await fs.readFile(h.statePath, 'utf8');
  const beforeEntry = h.service.view(A).entries[0];
  assert.equal(beforeEntry.sourceStatus, 'fresh');

  const cases = [
    ['fresh-string', 'fresh', 'fresh'],
    ['corrected-string', 'corrected', 'corrected'],
    ['deleted-string', 'deleted', 'deleted'],
    ['unavailable-string', 'unavailable', 'unavailable'],
    ['unknown-string', 'unknown', 'unknown'],
    ['object-status', { status: 'corrected' }, 'corrected'],
    ['array-all-fresh', ['fresh', 'fresh'], 'fresh'],
    ['array-with-deleted', ['fresh', 'deleted'], 'deleted'],
    ['array-of-objects', [{ status: 'fresh', reason: 'same' }, { status: 'corrected' }], 'corrected'],
    ['object-statuses', { statuses: ['fresh', 'unknown'] }, 'unknown'],
    ['object-refs', { refs: ['fresh', { status: 'unavailable' }] }, 'unavailable'],
    ['precedence-deleted', { statuses: ['corrected', 'deleted'] }, 'deleted'],
    ['precedence-corrected', { statuses: ['fresh', 'corrected'] }, 'corrected'],
    ['precedence-unavailable', { statuses: ['unknown', 'unavailable'] }, 'unavailable'],
    ['unknown-null', null, 'unknown'],
    ['unknown-undefined', undefined, 'unknown'],
    ['failure-ok-false', { ok: false, code: 'not-found' }, 'unavailable'],
    ['failure-unrecognized-object', { ok: true, revisionToken: {} }, 'unavailable'],
    ['failure-bogus-string', 'bogus', 'unavailable'],
    ['failure-wrong-count', ['fresh'], 'unavailable'],
    ['failure-bad-per-ref', { statuses: ['fresh', 'bogus'] }, 'unavailable'],
    ['failure-number', 42, 'unavailable'],
    ['failure-promise', Promise.resolve('fresh'), 'unavailable'],
    ['failure-throw', () => { throw new Error('CANARY_CHECKER_ERROR'); }, 'unavailable'],
  ];
  for (const [name, value, expected] of cases) {
    reply = value;
    const view = h.service.view(A);
    assert.equal(view.ok, true, `${name}: view must not throw`);
    assert.equal(view.entries.length, 1, name);
    assert.equal(view.entries[0].sourceStatus, expected, `${name}: ${JSON.stringify(value)}`);
    assert.equal(view.entries[0].body, '状态测试正文', name);
    assert.equal(view.entries[0].revision, 1, name);
    assert.equal(view.entries[0].updatedAt, beforeEntry.updatedAt, name);
    assert.deepEqual(view.entries[0].sourceRefs, refs, name);
  }
  assert.ok(calls > cases.length, 'checker was exercised');
  assert.equal(await fs.readFile(h.statePath, 'utf8'), beforeState, 'reads and checker failures never write state');
  const addedAfter = h.service.view(A);
  assert.equal(addedAfter.revision, 1, 'viewing does not bump the store revision');
  assert.equal(addedAfter.entries[0].id, added.id);

  const noChecker = await fixture(t);
  await add(noChecker.service, { sourceRefs: [H_REF] });
  assert.equal(noChecker.service.view(A).entries[0].sourceStatus, 'unknown');
  assert.equal(noChecker.service.review({ ...A, id: noChecker.service.view(A).entries[0].id }).sourceStatus, 'unknown');
  const nonFunction = await fixture(t, { checkSourceFreshness: 'not-a-function' });
  await add(nonFunction.service, { sourceRefs: [H_REF] });
  assert.equal(nonFunction.service.view(A).entries[0].sourceStatus, 'unknown');
});

test('F diary source refs: annotations are read-only, pass copied refs and scope context, and never pass the body', async (t) => {
  const seen = [];
  const h = await fixture(t, {
    checkSourceFreshness: (refs, context) => {
      seen.push({ refs: JSON.parse(JSON.stringify(refs)), context: JSON.parse(JSON.stringify(context)) });
      refs[0].id = 'MUTATED';
      refs.push({ kind: 'other', id: 'injected' });
      refs[0].kind = 'MUTATED';
      context.workspaceId = 'MUTATED';
      context.entryId = 'MUTATED';
      return 'fresh';
    },
  });
  const body = 'CANARY_BODY_NEVER_SENT_TO_CHECKER';
  const added = await add(h.service, { body, sourceRefs: [H_REF] });
  const stateBefore = await fs.readFile(h.statePath, 'utf8');
  const view = h.service.view(A);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].refs, [H_REF]);
  assert.deepEqual(seen[0].context, {
    entryId: added.id, kind: 'diary', revision: 1,
    workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner',
  });
  assert.equal(JSON.stringify(seen[0]).includes('CANARY_BODY_NEVER_SENT_TO_CHECKER'), false);
  const entry = view.entries[0];
  assert.deepEqual(entry.sourceRefs, [H_REF], 'checker mutations cannot change stored refs');
  assert.equal(entry.sourceStatus, 'fresh');
  assert.equal(entry.body, body);
  assert.equal(entry.revision, 1);
  assert.equal(entry.createdAt, added.applied.entry.createdAt);
  assert.equal(entry.updatedAt, added.applied.entry.updatedAt);
  assert.deepEqual(entry.audience, ['owner']);
  assert.equal(await fs.readFile(h.statePath, 'utf8'), stateBefore, 'view is read-only');

  const review = h.service.review({ ...A, id: added.id });
  assert.equal(review.wrote, false);
  assert.equal(review.sourceStatus, 'fresh');
  assert.deepEqual(review.sourceRefs, [H_REF]);
  assert.equal(review.body, body);
  assert.equal(await fs.readFile(h.statePath, 'utf8'), stateBefore, 'review is read-only');
  const state = await stateOf(h);
  assert.equal(Object.hasOwn(state.entries[0], 'sourceStatus'), false, 'annotations are never persisted');
});

test('F diary source refs: refs do not widen workspace/session/audience access and the checker only sees visible entries', async (t) => {
  const calls = [];
  const h = await fixture(t, {
    checkSourceFreshness: (refs, context) => { calls.push(context); return 'fresh'; },
  });
  const ownerRef = { kind: 'h-memory', id: 'mem_owner', versionNo: 1 };
  const friendRef = { kind: 'h-memory', id: 'mem_friend', versionNo: 1 };
  const sessionRef = { kind: 'h-memory', id: 'mem_session', versionNo: 1 };
  const workspaceRef = { kind: 'h-memory', id: 'mem_workspace', versionNo: 1 };
  await add(h.service, { ...A, body: 'OWNER_DIARY_CANARY', sourceRefs: [ownerRef] });
  const friend = await add(h.service, { ...F, body: 'FRIEND_DIARY_CANARY', sourceRefs: [friendRef] });
  await add(h.service, { ...SESSION_B, body: 'SESSION_DIARY_CANARY', sourceRefs: [sessionRef] });
  await add(h.service, { ...WS_B, body: 'WORKSPACE_DIARY_CANARY', sourceRefs: [workspaceRef] });
  calls.length = 0;

  const ownerView = h.service.view(A);
  assert.equal(ownerView.entries.length, 1);
  assert.equal(ownerView.entries[0].body, 'OWNER_DIARY_CANARY');
  assert.deepEqual(ownerView.entries[0].sourceRefs, [ownerRef]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].entryId, ownerView.entries[0].id);
  assert.equal(calls[0].workspaceId, 'ws-a');
  assert.equal(calls[0].sessionId, 'session-a');
  assert.equal(calls[0].contextAudience, 'owner');

  const ownerSearch = h.service.search({ ...A, query: 'FRIEND_DIARY_CANARY' });
  assert.equal(ownerSearch.matches.length, 0);
  assert.equal(JSON.stringify(ownerSearch).includes('mem_friend'), false);
  const ownerExport = h.service.exportDiary({ ...A, format: 'json' });
  assert.equal(ownerExport.content.includes('FRIEND_DIARY_CANARY'), false);
  assert.equal(ownerExport.content.includes('mem_friend'), false);
  assert.equal(JSON.stringify(h.service.exportBackup(A).backup).includes('mem_friend'), false);
  assert.equal(JSON.stringify(h.service.view({ ...F, contextAudience: 'friend:bob' })).includes('FRIEND_DIARY_CANARY'), false);

  assert.equal(h.service.view(SESSION_B).entries[0].body, 'SESSION_DIARY_CANARY');
  assert.equal(h.service.view(WS_B).entries[0].body, 'WORKSPACE_DIARY_CANARY');
  const friendView = h.service.view(F);
  assert.equal(friendView.entries[0].sourceRefs[0].id, 'mem_friend');
  assert.equal(calls.some((context) => context.entryId === friend.id && context.workspaceId === 'ws-a'
    && context.sessionId === 'session-a' && context.contextAudience === 'owner'), false,
  'the owner read must never check or reveal the friend entry');
  assert.equal(calls.some((context) => context.entryId === friend.id && context.contextAudience === 'friend:alice'), true);
});

test('F diary source refs: export JSON/Markdown and backup keep refs; restore preserves them and recomputes annotations', async (t) => {
  let state = 'fresh';
  const source = await fixture(t, { checkSourceFreshness: () => state });
  const refs = [
    { ...H_REF, id: 'mem_restore_1', versionNo: 4, revisionToken: 'e'.repeat(64), contentHash: 'f'.repeat(64) },
    { kind: 'other', id: 'other-restore' },
  ];
  const added = await add(source.service, { body: '备份里的日记', sourceRefs: refs });

  const jsonExport = source.service.exportDiary({ ...A, format: 'json' });
  assert.equal(jsonExport.ok, true);
  const parsed = JSON.parse(jsonExport.content);
  assert.deepEqual(parsed.entries[0].sourceRefs, refs);
  assert.equal(parsed.entries[0].sourceStatus, 'fresh');
  const markdown = source.service.exportDiary({ ...A, format: 'markdown' });
  assert.equal(markdown.ok, true);
  assert.equal(markdown.content.includes(JSON.stringify(refs)), true);
  assert.equal(markdown.content.includes('sourceStatus: fresh'), true);

  const backup = source.service.exportBackup(A);
  assert.equal(backup.ok, true);
  assert.deepEqual(backup.backup.entries[0].sourceRefs, refs);
  assert.deepEqual(backup.backup.entries[0].revisions[0].sourceRefs, refs);
  assert.equal(Object.hasOwn(backup.backup.entries[0], 'sourceStatus'), false);

  const target = await fixture(t, { checkSourceFreshness: () => 'corrected' });
  const preview = target.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.acceptedCount, 1);
  assert.equal(target.service.view(A).entries.length, 0, 'restore preview must not write');
  const applied = target.service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const restored = target.service.view(A).entries[0];
  assert.equal(restored.id, added.id);
  assert.equal(restored.body, '备份里的日记');
  assert.deepEqual(restored.sourceRefs, refs);
  assert.equal(restored.sourceStatus, 'corrected', 'annotation is recomputed against the target checker, not copied');
  assert.equal(restored.revision, 1);
  assert.equal(restored.audience[0], 'owner');

  state = 'deleted';
  const after = source.service.view(A).entries[0];
  assert.equal(after.sourceStatus, 'deleted');
  assert.equal(after.body, '备份里的日记');
  assert.equal(after.revision, 1);

  const deletedTarget = await fixture(t, { checkSourceFreshness: () => 'deleted' });
  const restoreDeleted = deletedTarget.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(restoreDeleted.preview.acceptedCount, 1);
  assert.equal(deletedTarget.service.applyPreview({
    previewId: restoreDeleted.previewId, confirmationToken: restoreDeleted.confirmationToken, confirm: true,
  }).ok, true);
  assert.equal(deletedTarget.service.view(A).entries[0].sourceStatus, 'deleted');

  const tampered = JSON.parse(JSON.stringify(backup.backup));
  tampered.entries[0].id = 'fd_tampered';
  tampered.entries[0].sourceRefs = [{ kind: 'h-memory', id: 'bad id' }];
  const tamperTarget = await fixture(t);
  const denied = tamperTarget.service.previewAction('restore', { ...A, backup: tampered });
  assert.equal(denied.ok, true, JSON.stringify(denied));
  assert.equal(denied.preview.acceptedCount, 0);
  assert.ok(denied.preview.rejected.some((item) => item.reason === 'invalid-source-refs'));

  const crossScopeTarget = await fixture(t);
  const cross = crossScopeTarget.service.previewAction('restore', { ...SESSION_B, backup: backup.backup });
  assert.equal(cross.ok, false);
  assert.equal(cross.code, 'backup-scope-mismatch');
});

test('F diary source refs: refs are never diary ancestry; derivedFrom and delete/restore closure semantics are unchanged', async (t) => {
  const h = await fixture(t);
  const first = await add(h.service, { body: 'A 记录' });
  const referencing = await add(h.service, {
    body: 'B 记录（用 sourceRefs 指向 A 的 ID）',
    sourceRefs: [{ kind: 'diary-entry', id: first.id }],
  });
  let preview = h.service.previewAction('delete', { ...A, id: first.id });
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.preview.removedIds, [first.id], 'a sourceRef must not pull the referencing entry into the delete closure');
  assert.equal(h.service.applyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  }).ok, true);
  let view = h.service.view(A);
  assert.deepEqual(view.entries.map((entry) => entry.id), [referencing.id]);
  assert.deepEqual(view.entries[0].sourceRefs, [{ kind: 'diary-entry', id: first.id }]);
  assert.equal(view.entries[0].sourceStatus, 'unknown', 'a dangling ref without a checker is unknown, not fresh or deleted');

  const parent = await add(h.service, { body: 'C 父记录' });
  const reflection = await apply(h.service, 'reflect', {
    ...A, parentId: parent.id, perspective: 'inference', body: 'C 的反思',
    sourceRefs: [{ kind: 'h-memory', id: 'mem_independent_of_parent' }],
  });
  assert.deepEqual(reflection.applied.entry.derivedFrom, [parent.id]);
  preview = h.service.previewAction('delete', { ...A, id: parent.id });
  assert.deepEqual([...preview.preview.removedIds].sort(), [parent.id, reflection.applied.entry.id].sort());
  assert.equal(h.service.applyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  }).ok, true);
  view = h.service.view(A);
  assert.deepEqual(view.entries.map((entry) => entry.id), [referencing.id], 'diary ancestry still removes the reflection, unrelated entries survive');

  const backupSource = await fixture(t);
  await add(backupSource.service, {
    body: '独立条目', sourceRefs: [{ kind: 'h-memory', id: 'mem_external_missing', versionNo: 9 }],
  });
  const backup = backupSource.service.exportBackup(A);
  const restoreTarget = await fixture(t);
  const restorePreview = restoreTarget.service.previewAction('restore', { ...A, backup: backup.backup });
  assert.equal(restorePreview.ok, true, JSON.stringify(restorePreview));
  assert.equal(restorePreview.preview.acceptedCount, 1, 'refs pointing outside the diary do not require a diary ancestor');
  assert.equal(restorePreview.preview.rejected.length, 0);

  const pairSource = await fixture(t);
  const parentEntry = await add(pairSource.service, { body: '父' });
  await apply(pairSource.service, 'reflect', {
    ...A, parentId: parentEntry.id, perspective: 'inference', body: '子',
    sourceRefs: [{ kind: 'h-memory', id: 'mem_child_source' }],
  });
  const pairBackup = pairSource.service.exportBackup(A);
  const childOnly = JSON.parse(JSON.stringify(pairBackup.backup));
  childOnly.entries = childOnly.entries.filter((entry) => entry.id !== parentEntry.id);
  const orphanTarget = await fixture(t);
  const orphanPreview = orphanTarget.service.previewAction('restore', { ...A, backup: childOnly });
  assert.equal(orphanPreview.ok, true, JSON.stringify(orphanPreview));
  assert.equal(orphanPreview.preview.acceptedCount, 0);
  assert.ok(orphanPreview.preview.rejected.some((item) => item.reason === 'ancestor-missing'),
    'diary parent closure still wins even when the child has valid sourceRefs');
});
