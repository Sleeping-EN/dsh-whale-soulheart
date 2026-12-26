import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-f-diary-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  let clock = Date.parse('2026-12-26T08:00:00.000Z');
  const statePath = path.join(dir, 'f-diary.json');
  const service = createFDiaryService({ statePath, now: () => clock });
  return { dir, statePath, service, setNow: (v) => { clock = v; } };
}

const draft = (over = {}) => ({
  contextAudience: 'owner', workspaceId: 'ws-a', sessionId: 'session-a',
  author: 'user', perspective: 'feeling', body: '今天把一件小事做完了。',
  occurredAt: '2026-12-26T07:30:00.000Z', sourceKind: 'manual', ...over,
});

async function add(service, over = {}) {
  const p = await service.previewAction('add', draft(over));
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return { preview: p, applied: a, id: a.entry.id };
}

test('F diary: preview writes nothing; explicit confirmation is required; metadata and revision are recorded', async (t) => {
  const h = await fixture(t);
  const before = await h.service.view({ contextAudience: 'owner' });
  assert.equal(before.entries.length, 0);
  const p = await h.service.previewAction('add', draft());
  assert.equal(p.ok, true);
  assert.equal(p.wrote, false);
  assert.equal((await h.service.view({ contextAudience: 'owner' })).entries.length, 0, 'preview must not write');
  const denied = await h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: false });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'confirm-required');
  const applied = await h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  const view = await h.service.view({ contextAudience: 'owner' });
  assert.equal(view.entries.length, 1);
  const e = view.entries[0];
  assert.equal(e.body, '今天把一件小事做完了。');
  assert.equal(e.author, 'user');
  assert.equal(e.workspaceId, 'ws-a');
  assert.equal(e.source.kind, 'manual');
  assert.equal(e.perspective, 'feeling');
  assert.deepEqual(e.audience, ['owner']);
  assert.equal(e.revision, 1);
  assert.equal(e.derivedFrom.length, 0);
});

test('F diary: audience-scoped reads, search, export and summary do not leak the friend marker to owner or other contexts', async (t) => {
  const h = await fixture(t);
  const marker = 'CANARY_FRIEND_PRIVATE_4_6_8F3D';
  await add(h.service, { contextAudience: 'owner', body: 'owner entry' });
  const friend = await add(h.service, {
    contextAudience: 'friend:alice', sessionId: 'session-friend', body: `朋友私聊里的秘密 ${marker}`,
  });
  const owner = await h.service.view({ contextAudience: 'owner' });
  assert.equal(owner.entries.some((e) => e.body.includes(marker)), false);
  const friendView = await h.service.view({ contextAudience: 'friend:alice' });
  assert.equal(friendView.entries.some((e) => e.body.includes(marker)), true);
  assert.equal((await h.service.view({ contextAudience: 'friend:bob' })).entries.length, 0);
  assert.equal((await h.service.search({ contextAudience: 'owner', query: marker })).matches.length, 0);
  assert.equal((await h.service.search({ contextAudience: 'friend:alice', query: marker })).matches.length, 1);
  const ownerExport = await h.service.exportDiary({ contextAudience: 'owner', format: 'json' });
  assert.equal(ownerExport.content.includes(marker), false);
  assert.equal(ownerExport.content.includes('owner entry'), true);
  const friendExport = await h.service.exportDiary({ contextAudience: 'friend:alice', format: 'markdown' });
  assert.equal(friendExport.content.includes(marker), true);
  const summary = await h.service.summary('owner');
  assert.equal(summary.count, 1);
  assert.equal(JSON.stringify(summary).includes(marker), false);
  const id = friend.id;
  assert.equal((await h.service.view({ contextAudience: 'friend:alice' })).entries.find((e) => e.id === id).body.includes(marker), true);
});

test('F diary: append-understanding preserves the original, links provenance and cannot widen or empty-intersect audiences', async (t) => {
  const h = await fixture(t);
  const original = await add(h.service, { contextAudience: 'friend:alice', body: '原始记录 4.6' });
  const p = await h.service.previewAction('reflect', {
    contextAudience: 'friend:alice', parentId: original.id, perspective: 'inference', body: '后来理解：这只是当时的想法。',
  });
  assert.equal(p.ok, true, JSON.stringify(p));
  const applied = await h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  const v = await h.service.view({ contextAudience: 'friend:alice' });
  assert.equal(v.entries.length, 2);
  const old = v.entries.find((e) => e.id === original.id);
  const derived = v.entries.find((e) => e.kind === 'reflection');
  assert.equal(old.body, '原始记录 4.6');
  assert.equal(old.revision, 1);
  assert.deepEqual(derived.derivedFrom, [original.id]);
  assert.equal(derived.parentId, original.id);
  assert.equal(derived.audience.includes('owner'), false);
  const widen = await h.service.previewAction('reflect', {
    contextAudience: 'friend:alice', parentId: original.id, perspective: 'inference', body: 'x', audience: ['owner'],
  });
  assert.equal(widen.ok, false);
  assert.equal(widen.code, 'audience-denied');
  const empty = await h.service.previewAction('reflect', {
    contextAudience: 'owner', parentId: original.id, perspective: 'inference', body: 'x',
  });
  assert.equal(empty.ok, false);
});

test('F diary: explicit deletion removes the entry and its descendants; revoke hides affected content after restart', async (t) => {
  const h = await fixture(t);
  const marker = 'CANARY_DELETE_4_6_6A4E';
  const original = await add(h.service, { contextAudience: 'owner', body: `待删除 ${marker}` });
  const p = await h.service.previewAction('reflect', { contextAudience: 'owner', parentId: original.id, perspective: 'observation', body: '派生记录' });
  assert.equal(p.ok, true);
  await h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal((await h.service.view({ contextAudience: 'owner' })).entries.length, 2);
  const del = await h.service.previewAction('delete', { contextAudience: 'owner', id: original.id });
  assert.equal(del.ok, true);
  const applied = await h.service.applyPreview({ previewId: del.previewId, confirmationToken: del.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal((await h.service.view({ contextAudience: 'owner' })).entries.length, 0);
  const disk = await fs.readFile(h.statePath, 'utf8');
  assert.equal(disk.includes(marker), false);
  assert.equal(disk.includes('派生记录'), false);
  await add(h.service, { contextAudience: 'friend:alice', body: 'friend secret after delete' });
  const revoked = await h.service.revokeAudience({ audience: 'friend:alice', confirm: true });
  assert.equal(revoked.ok, true);
  assert.equal((await h.service.view({ contextAudience: 'friend:alice' })).entries.length, 0);
  const restarted = createFDiaryService({ statePath: h.statePath, now: () => Date.parse('2026-12-26T09:00:00.000Z') });
  assert.equal((await restarted.view({ contextAudience: 'friend:alice' })).entries.length, 0);
});

test('F diary: review-only is read-only; autonomous writes remain off unless separately allowed', async (t) => {
  const h = await fixture(t);
  const one = await add(h.service, { contextAudience: 'owner', body: '供回顾的正文' });
  const before = await h.service.view({ contextAudience: 'owner' });
  const review = await h.service.review({ contextAudience: 'owner', id: one.id });
  assert.equal(review.ok, true);
  assert.equal(review.wrote, false);
  assert.equal(review.body, '供回顾的正文');
  const after = await h.service.view({ contextAudience: 'owner' });
  assert.equal(after.revision, before.revision);
  assert.equal(after.entries.length, before.entries.length);
  const autonomous = await h.service.previewAction('add', draft({ sourceKind: 'autonomous', body: '不经许可的自主写入' }));
  assert.equal(autonomous.ok, false);
  assert.equal(autonomous.code, 'autonomous-write-unauthorized');
});

test('F diary: revise appends a revision without losing the original text, and another audience cannot revise it', async (t) => {
  const h = await fixture(t);
  const original = await add(h.service, { contextAudience: 'owner', body: '第一版正文' });
  const crossAudience = await h.service.previewAction('revise', {
    contextAudience: 'friend:alice', id: original.id, perspective: 'inference', body: '越权修订',
  });
  assert.equal(crossAudience.ok, false);
  assert.equal(crossAudience.code, 'audience-denied');
  const preview = await h.service.previewAction('revise', {
    contextAudience: 'owner', id: original.id, perspective: 'inference', body: '第二版理解',
  });
  assert.equal(preview.ok, true);
  assert.equal((await h.service.view({ contextAudience: 'owner' })).entries[0].body, '第一版正文');
  const applied = await h.service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal(applied.entry.revision, 2);
  const view = await h.service.view({ contextAudience: 'owner' });
  assert.equal(view.entries.length, 1);
  assert.equal(view.entries[0].body, '第二版理解');
  const state = JSON.parse(await fs.readFile(h.statePath, 'utf8'));
  assert.equal(state.entries[0].revisions.length, 2);
  assert.equal(state.entries[0].revisions[0].body, '第一版正文');
  assert.equal(state.entries[0].revisions[1].body, '第二版理解');
});
