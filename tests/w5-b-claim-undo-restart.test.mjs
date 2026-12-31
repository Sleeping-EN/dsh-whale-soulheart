import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import { createLegacyClaimService } from '../src/host/legacy-claim-service.js';

// W5 B (W4 QA minimal repro): an ownerless legacy workspace with an open
// sleep session is claimed as one unit. Before the fix, restarting the Host
// normalized the session status open -> needs-confirmation in memory only,
// which changed ownershipDigestOfWorkspace() and made undo fail with
// edited-after-claim. These tests pin the invariant that the claim digest is
// stable across reloads for unedited data, while real edits still block undo.

const WS = 'ws-w5-b-restart';
const FISH = `fish_${'c'.repeat(32)}`;
const T0 = Date.parse('2026-12-30T10:00:00.000Z');
const OWNED_SCOPE = { workspaceId: WS, sessionId: 'sess-w5-owner', contextAudience: 'owner', ownerId: FISH };

async function tempDir(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w5-b-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

async function commit(service, scope, action, input = {}) {
  const preview = await service.preview(scope, action, input);
  assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
  const applied = await service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
  return applied;
}

async function makeClaimedLegacy(t) {
  const dir = await tempDir(t);
  const statePath = path.join(dir, 'sleep-dream-state.json');
  const clock = { t: T0 };
  let sequence = 0;
  const makeId = () => `w5-b-${++sequence}`;
  // Build a genuine legacy file: ownerIsolation off, one open sleep session.
  const legacy = createSleepDreamService({ statePath, now: () => clock.t, makeId });
  const legacyScope = { workspaceId: WS, sessionId: 'sess-w5-legacy', contextAudience: 'owner' };
  await commit(legacy, legacyScope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commit(legacy, legacyScope, 'save-dream', { text: 'W5-B-LEGACY-DREAM' });
  const before = readJson(statePath);
  assert.equal(before.workspaces[0].sessions[0].status, 'open');

  const iso = createSleepDreamService({
    statePath, now: () => clock.t, makeId, ownerIsolation: true, requireOwner: true,
  });
  const listed = iso.ownerlessWorkspaces();
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.workspaces.length, 1);
  assert.equal(listed.owned.length, 0);
  const row = listed.workspaces[0];
  assert.equal(row.sessions[0].status, 'open', 'ownerless review keeps the persisted open status');
  const claim = await iso.claimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: row.expected, actor: 'owner', batchId: 'batch-w5',
  });
  assert.equal(claim.ok, true, JSON.stringify(claim));
  const onDisk = readJson(statePath);
  assert.equal(onDisk.workspaces[0].ownerId, FISH);
  assert.equal(onDisk.workspaces[0].sessions[0].status, 'open', 'claim writes ownership only');
  return { dir, statePath, clock, makeId, before, iso, listed, row, claim, legacyScope };
}

function reopen(f, overrides = {}) {
  return createSleepDreamService({
    statePath: f.statePath,
    now: () => f.clock.t,
    makeId: f.makeId,
    ownerIsolation: true,
    requireOwner: true,
    ...overrides,
  });
}

test('W5 B: claim digest stays stable across restart and undo releases ownership', async (t) => {
  const f = await makeClaimedLegacy(t);
  assert.equal(f.claim.expected.revision, f.row.expected.revision + 1);
  assert.equal(f.claim.expected.digest.length, 64);

  // Simulated Host restart: a brand new service instance reads the file.
  const restarted = reopen(f);
  const ownedAfterReopen = restarted.ownerlessWorkspaces();
  assert.equal(ownedAfterReopen.ok, true, JSON.stringify(ownedAfterReopen));
  assert.equal(ownedAfterReopen.owned.length, 1);
  const reopenedRow = ownedAfterReopen.owned[0];
  assert.equal(reopenedRow.ownerId, FISH);
  assert.equal(reopenedRow.revision, f.claim.expected.revision);
  assert.equal(
    reopenedRow.digest, f.claim.expected.digest,
    'same unedited data must produce the same ownership digest after reload',
  );

  // B semantics preserved: the reloaded owned workspace still surfaces the
  // persisted open session as needing confirmation.
  const view = await restarted.view(OWNED_SCOPE);
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.equal(view.currentSession.status, 'needs-confirmation');
  assert.equal(view.currentSession.needsConfirmation, true);
  assert.equal(view.dreams.some((dream) => dream.text === 'W5-B-LEGACY-DREAM'), true);

  // Undo with the claim-time digest now succeeds after the restart.
  const undone = await restarted.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: f.claim.expected, actor: 'owner', batchId: 'batch-w5',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.expected.revision, f.claim.expected.revision + 1);
  assert.equal(undone.expected.digest.length, 64);

  const afterUndo = readJson(f.statePath);
  assert.equal(afterUndo.schemaVersion, 2, 'undo does not downgrade the owned storage marker');
  const restored = afterUndo.workspaces.find((item) => item.workspaceId === WS && !('ownerId' in item));
  assert.ok(restored, 'workspace ownership is released');
  assert.equal(restored.ownerId, undefined);
  assert.equal(restored.actions.every((action) => !('ownerId' in action)), true);
  assert.equal(restored.dreams.some((dream) => dream.text === 'W5-B-LEGACY-DREAM'), true);
  assert.equal(restored.sessions.length, 1);
  assert.equal(restored.sessions[0].id, f.before.workspaces[0].sessions[0].id);
  assert.equal(restored.sessions[0].startedAtUtcMs, f.before.workspaces[0].sessions[0].startedAtUtcMs);
  assert.equal(restored.sessions[0].endedAtUtcMs, null);
  assert.equal(restored.sessions[0].status, 'needs-confirmation',
    'the persisted runtime normalization from the restarted instance is kept, not reset to open');
  assert.equal(restored.revision, f.claim.expected.revision + 1);
  assert.equal(afterUndo.revision, f.before.revision + 2);

  // A fresh instance still sees the workspace as claimable with the digest the
  // undo reported; reloading again must not change the digest either.
  const afterRestart = reopen(f);
  const listedAgain = afterRestart.ownerlessWorkspaces();
  assert.equal(listedAgain.ok, true, JSON.stringify(listedAgain));
  assert.equal(listedAgain.owned.length, 0);
  assert.equal(listedAgain.workspaces.length, 1);
  assert.equal(listedAgain.workspaces[0].claimable, true);
  assert.equal(listedAgain.workspaces[0].ownerId, null);
  assert.equal(listedAgain.workspaces[0].expected.digest, undone.expected.digest,
    'undo digest stays stable across a further reload of the normalized state');

  // Whole-unit re-claim works again after undo.
  const reclaimed = await afterRestart.claimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: listedAgain.workspaces[0].expected, actor: 'owner', batchId: 'batch-w5-2',
  });
  assert.equal(reclaimed.ok, true, JSON.stringify(reclaimed));
});

test('W5 B: same-instance claim -> undo control still works and preserves the open session', async (t) => {
  const f = await makeClaimedLegacy(t);
  // Control: no restart between claim and undo (the QA same-instance case).
  const undone = await f.iso.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: f.claim.expected, actor: 'owner', batchId: 'batch-w5',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const restored = readJson(f.statePath).workspaces.find((item) => item.workspaceId === WS && !('ownerId' in item));
  assert.ok(restored);
  assert.deepEqual(restored.sessions, f.before.workspaces[0].sessions,
    'same-instance undo leaves the original sessions byte-for-byte intact');
  assert.deepEqual(restored.dreams, f.before.workspaces[0].dreams);
  assert.equal(restored.actions.every((action) => !('ownerId' in action)), true);
});

test('W5 B: a real edit after claim still blocks undo (edited-after-claim)', async (t) => {
  const f = await makeClaimedLegacy(t);
  // An independent user edit after the claim: a new dream is saved.
  await commit(f.iso, OWNED_SCOPE, 'save-dream', { text: 'W5-B-EDIT-AFTER-CLAIM' });

  // Even after a restart (which normalizes the open session), undo is refused.
  const restarted = reopen(f);
  const view = await restarted.view(OWNED_SCOPE);
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.match(view.currentSession?.status ?? '', /^needs-confirmation$/);
  const undo = await restarted.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: f.claim.expected, actor: 'owner', batchId: 'batch-w5',
  });
  assert.equal(undo.ok, false);
  assert.equal(undo.code, 'edited-after-claim');
  assert.notEqual(undo.current.digest, f.claim.expected.digest,
    'the digest must change on a real content edit');
  assert.equal(undo.current.revision, f.claim.expected.revision + 1);
  const onDisk = readJson(f.statePath);
  assert.equal(onDisk.workspaces[0].ownerId, FISH, 'blocked undo leaves ownership unchanged');
  assert.equal(onDisk.workspaces[0].dreams.some((dream) => dream.text === 'W5-B-EDIT-AFTER-CLAIM'), true);
  assert.equal(onDisk.workspaces[0].dreams.some((dream) => dream.text === 'W5-B-LEGACY-DREAM'), true);
});

test('W5 B: a real session status change after restart still blocks undo', async (t) => {
  const f = await makeClaimedLegacy(t);
  f.clock.t = T0 + 8 * 60 * 60 * 1000;
  const restarted = reopen(f);
  // Closing the sleep (needs-confirmation -> closed with an end time) is a real
  // user change and must invalidate the claim digest, unlike load normalization.
  const wake = await commit(restarted, OWNED_SCOPE, 'wake-sleep', {
    endedAtUtcMs: T0 + 7 * 60 * 60 * 1000, quality: 'good',
  });
  assert.equal(wake.result.session.status, 'closed');
  const undo = await restarted.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH, expected: f.claim.expected, actor: 'owner', batchId: 'batch-w5',
  });
  assert.equal(undo.ok, false);
  assert.equal(undo.code, 'edited-after-claim');
  assert.notEqual(undo.current.digest, f.claim.expected.digest,
    'closing an unresolved sleep must change the digest');
  const onDisk = readJson(f.statePath);
  const workspace = onDisk.workspaces.find((item) => item.ownerId === FISH);
  assert.equal(workspace.ownerId, FISH);
  assert.equal(workspace.sessions[0].status, 'closed');
  assert.equal(workspace.sessions[0].endedAtUtcMs, T0 + 7 * 60 * 60 * 1000);
});

// ---------------------------------------------------------------------------
// QA product path: legacy-claim-service batch claim -> reopen -> batch undo.
// ---------------------------------------------------------------------------

async function makeLegacyClaimWorld(t) {
  const dir = await tempDir(t);
  const statePath = path.join(dir, 'sleep-dream-state.json');
  const clock = { t: T0 };
  let sequence = 0;
  const makeId = () => `w5-lc-${++sequence}`;
  const legacy = createSleepDreamService({ statePath, now: () => clock.t, makeId });
  const legacyScope = { workspaceId: WS, sessionId: 'sess-w5-legacy', contextAudience: 'owner' };
  await commit(legacy, legacyScope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commit(legacy, legacyScope, 'save-dream', { text: 'W5-B-LEGACY-CLAIM-DREAM' });
  const before = readJson(statePath);
  const bUnit = `B:${WS}`;
  const catalog = {
    ok: true, directoryRevision: 1,
    individuals: [{ individualId: FISH, label: 'W5 鱼', status: 'active', workspaceId: WS }],
    channels: [], views: [],
  };
  const consoleViews = { catalog: async () => catalog };
  function createWiring() {
    // A fresh B service plus a fresh legacy-claim Host service: this is what a
    // Host restart does to both in-memory instances.
    const sleepDream = createSleepDreamService({
      statePath, now: () => clock.t, makeId, ownerIsolation: true, requireOwner: true,
    });
    const legacyClaim = createLegacyClaimService({
      dataRoot: dir, now: () => clock.t, consoleViews, sleepDream,
    });
    return { sleepDream, legacyClaim };
  }
  return { dir, statePath, clock, makeId, before, bUnit, createWiring, ...createWiring() };
}

test('W5 B: legacy-claim batch undo of a B unit succeeds after a Host restart', async (t) => {
  const f = await makeLegacyClaimWorld(t);
  const preview = await f.legacyClaim.preview({ target: { individualId: FISH }, units: [f.bUnit] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 1);
  const applied = await f.legacyClaim.apply({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.counts.claimed, 1);
  const batchId = applied.batchId;
  assert.equal(readJson(f.statePath).workspaces[0].ownerId, FISH);

  // Restart: both the B service and the legacy-claim service are new
  // instances reading only their persisted files.
  const afterRestart = f.createWiring();
  const undoPreview = await afterRestart.legacyClaim.undoPreview({ batchId });
  assert.equal(undoPreview.ok, true, JSON.stringify(undoPreview));
  assert.equal(undoPreview.deletableCount, 1);
  const row = undoPreview.items.find((item) => item.unitId === f.bUnit);
  assert.equal(row.status, 'deletable');
  assert.equal(row.reason, null);

  const undone = await afterRestart.legacyClaim.undoApply({
    batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true,
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.status, 'undone');
  assert.equal(undone.undoneCount, 1);
  assert.equal(undone.blockedCount, 0);

  const afterUndo = readJson(f.statePath);
  const restored = afterUndo.workspaces.find((item) => item.workspaceId === WS && !('ownerId' in item));
  assert.ok(restored, 'the B workspace is ownerless again');
  assert.equal(restored.actions.every((action) => !('ownerId' in action)), true);
  assert.equal(restored.dreams.some((dream) => dream.text === 'W5-B-LEGACY-CLAIM-DREAM'), true);
  assert.equal(restored.sessions.length, f.before.workspaces[0].sessions.length);
  const batch = (await afterRestart.legacyClaim.batches()).batches.find((item) => item.batchId === batchId);
  assert.equal(batch.status, 'undone');
});

test('W5 B: legacy-claim batch undo stays blocked when a B edit happens after restart', async (t) => {
  const f = await makeLegacyClaimWorld(t);
  const preview = await f.legacyClaim.preview({ target: { individualId: FISH }, units: [f.bUnit] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await f.legacyClaim.apply({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const batchId = applied.batchId;

  // Restart, then a real user edit: the fish saves a new dream after the
  // reload (the session was normalized to needs-confirmation in memory).
  const afterRestart = f.createWiring();
  const view = await afterRestart.sleepDream.view(OWNED_SCOPE);
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.equal(view.currentSession.status, 'needs-confirmation');
  await commit(afterRestart.sleepDream, OWNED_SCOPE, 'save-dream', { text: 'W5-B-CLAIM-EDIT-AFTER-RESTART' });

  const undoPreview = await afterRestart.legacyClaim.undoPreview({ batchId });
  assert.equal(undoPreview.ok, false);
  assert.equal(undoPreview.code, 'no-reversible-items');
  const row = undoPreview.items.find((item) => item.unitId === f.bUnit);
  assert.equal(row.status, 'blocked');
  assert.equal(row.reason, 'edited-after-claim');
  const onDisk = readJson(f.statePath);
  const workspace = onDisk.workspaces.find((item) => item.ownerId === FISH);
  assert.ok(workspace, 'blocked undo preview leaves ownership in place');
  assert.equal(workspace.dreams.some((dream) => dream.text === 'W5-B-CLAIM-EDIT-AFTER-RESTART'), true);
  assert.equal(workspace.dreams.some((dream) => dream.text === 'W5-B-LEGACY-CLAIM-DREAM'), true);
  const batch = (await afterRestart.legacyClaim.batches()).batches.find((item) => item.batchId === batchId);
  assert.equal(batch.status, 'applied');
});
