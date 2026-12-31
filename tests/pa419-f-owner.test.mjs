import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const WS = 'ws_pa419_f_owner';
const SESSION = 'sess-a';
const AUDIENCE = `session:${SESSION}`;

function scope(ownerId, extra = {}) {
  return { workspaceId: WS, sessionId: SESSION, contextAudience: AUDIENCE, ...(ownerId ? { ownerId } : {}), ...extra };
}

async function withService(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa419-f-'));
  const current = { ownerId: FISH_A };
  const service = createFDiaryService({
    statePath: path.join(dir, 'f-diary.json'), ownerIsolation: true,
    verifyPreviewScope: async (bindingScope) => {
      if (!current.ownerId) return { ok: true };
      if (!bindingScope.ownerId) return { ok: true };
      return bindingScope.ownerId === current.ownerId ? { ok: true } : { ok: false, code: 'owner-changed' };
    },
  });
  try { await run({ service, current, dir }); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

function addInput(ownerId, body, extra = {}) {
  return { ...scope(ownerId), author: 'agent', perspective: 'observation', body, sourceKind: 'manual', ...extra };
}

test('PA419-04/06: F diary entries are owned; another fish and unowned legacy rows are not visible or writable', async () => {
  await withService(async ({ service, current }) => {
    current.ownerId = null;
    const previewA = service.previewAction('add', addInput(FISH_A, '鱼甲的日记正文'));
    assert.equal(previewA.ok, true, JSON.stringify(previewA));
    assert.equal(previewA.preview.ownerId, FISH_A);
    const appliedA = await service.applyPreview({ previewId: previewA.previewId, confirmationToken: previewA.confirmationToken, confirm: true });
    assert.equal(appliedA.ok, true, JSON.stringify(appliedA));
    const entryA = appliedA.entry;

    const previewB = service.previewAction('add', addInput(FISH_B, '鱼乙的日记正文'));
    assert.equal(previewB.ok, true);
    const appliedB = await service.applyPreview({ previewId: previewB.previewId, confirmationToken: previewB.confirmationToken, confirm: true });
    assert.equal(appliedB.ok, true);

    const viewA = service.view(scope(FISH_A));
    assert.equal(viewA.entries.length, 1);
    assert.equal(viewA.entries[0].body, '鱼甲的日记正文');
    assert.equal(viewA.entries[0].ownerId, FISH_A);
    const viewB = service.view(scope(FISH_B));
    assert.equal(viewB.entries.length, 1);
    assert.equal(viewB.entries[0].body, '鱼乙的日记正文');

    // Same session, rebound to B: B cannot read A body/summary.
    const viewNoOwner = service.view(scope(null));
    assert.equal(viewNoOwner.entries.length, 0);
    const summaryA = service.summary(scope(FISH_A));
    assert.equal(summaryA.count, 1);
    const summaryB = service.summary(scope(FISH_B));
    assert.equal(summaryB.count, 1);
    assert.equal(service.search(scope(FISH_B), { query: '鱼甲' }).matches.length, 0);

    // Owner management review keeps old/ambiguous rows visible with owner tags.
    const legacy = service.previewAction('add', addInput(null, '归属未确认的旧日记'));
    assert.equal(legacy.ok, true);
    const legacyApplied = await service.applyPreview({ previewId: legacy.previewId, confirmationToken: legacy.confirmationToken, confirm: true });
    assert.equal(legacyApplied.ok, true);
    assert.equal(service.view(scope(FISH_A)).entries.length, 1, 'unowned row is not assigned to A');
    const review = service.view(scope(null, { ownerReview: true }));
    assert.equal(review.entries.length, 3);
    assert.ok(review.entries.some((entry) => entry.ownerId === null && entry.body === '归属未确认的旧日记'));
    assert.ok(review.entries.some((entry) => entry.ownerId === FISH_A));
    assert.ok(review.entries.some((entry) => entry.ownerId === FISH_B));

    // B cannot revise A's entry.
    const cross = service.previewAction('revise', {
      ...scope(FISH_B), id: entryA.id, perspective: 'observation', body: '越权改写',
    });
    assert.equal(cross.code, 'audience-denied');

    // Timed reviews are owner-scoped too.
    const timedA = service.previewAction('schedule-review', { ...scope(FISH_A), dueAtUtcMs: Date.now() + 60_000 });
    assert.equal(timedA.ok, true);
    assert.equal((await service.applyPreview({ previewId: timedA.previewId, confirmationToken: timedA.confirmationToken, confirm: true })).ok, true);
    assert.equal(service.view(scope(FISH_A)).timedReviews.length, 1);
    assert.equal(service.view(scope(FISH_B)).timedReviews.length, 0);
    assert.equal(service.view(scope(null)).timedReviews.length, 0);
    assert.equal(service.view(scope(null, { ownerReview: true })).timedReviews.length, 1);

    // Backup restore is refused across owners.
    const backup = service.exportBackup(scope(FISH_A));
    assert.equal(backup.ok, true);
    const restoreB = service.previewAction('restore', { ...scope(FISH_B), backup: backup.backup });
    assert.equal(restoreB.code, 'backup-owner-mismatch');
  });
});

test('PA419-02/04: an F preview is bound to the fish; rebinding before apply leaves the ledger unchanged', async () => {
  await withService(async ({ service, current, dir }) => {
    const preview = service.previewAction('add', addInput(FISH_A, '等待应用时换鱼'));
    assert.equal(preview.ok, true);
    current.ownerId = FISH_B;
    const changed = await service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(changed.code, 'owner-changed');
    const statePath = path.join(dir, 'f-diary.json');
    assert.equal(await fsp.stat(statePath).then(() => true).catch(() => false), false, 'failed apply never creates the state file');
    current.ownerId = FISH_A;
    const stale = await service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(stale.code, 'preview-not-found', 'the invalidated preview is discarded, not revived by switching back');
    const fresh = service.previewAction('add', addInput(FISH_A, '等待应用时换鱼'));
    const applied = await service.applyPreview({ previewId: fresh.previewId, confirmationToken: fresh.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(service.view(scope(FISH_A)).entries.length, 1);
    assert.equal(service.view(scope(FISH_B)).entries.length, 0);
  });
});
