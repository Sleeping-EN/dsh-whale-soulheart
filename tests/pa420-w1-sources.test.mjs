import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import { createContinuityService } from '../src/host/continuity-service.js';

const WS = 'ws-w1-sources';
const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const FISH_C = `fish_${'c'.repeat(32)}`;
const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const ALL_AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };

async function tempDir(t, prefix = 'soulheart-w1-src-') {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function stripOwnership(value) {
  if (Array.isArray(value)) return value.map(stripOwnership);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'personaOwnerId' || key === 'ownerId') continue;
    out[key] = stripOwnership(item);
  }
  return out;
}

// ---------------------------------------------------------------------------
// F diary
// ---------------------------------------------------------------------------

function legacyDiaryEntry(overrides = {}) {
  const at = '2026-12-20T10:00:00.000Z';
  return {
    id: 'fd_legacy_1', kind: 'diary', author: 'user', createdAt: at, updatedAt: at,
    occurredAt: '2026-12-19T09:00:00.000Z', workspaceId: WS, sessionId: 'sess-legacy',
    source: { kind: 'manual' }, perspective: 'fact', body: '旧日记正文（原样保留）',
    audience: ['owner'], audienceState: 'verified', parentId: null, derivedFrom: [], revision: 1,
    revisions: [{ revision: 1, at, body: '旧日记正文（原样保留）', perspective: 'fact', author: 'user', source: { kind: 'manual' }, audience: ['owner'] }],
    ...overrides,
  };
}

async function makeFDiary(t, { entries, revision = 3, deletedIds = [] }) {
  const dir = await tempDir(t);
  const statePath = path.join(dir, 'f-diary.json');
  fs.writeFileSync(statePath, JSON.stringify({
    schemaVersion: 1, revision, entries, revokedAudiences: [], revocations: [], timedReviews: [], deletedIds,
  }, null, 2));
  const clock = { t: T0 };
  const service = createFDiaryService({ statePath, now: () => clock.t, ownerIsolation: true });
  return { dir, statePath, clock, service };
}

test('W1 F: ownerless entries are listed with four-state conflicts; claim writes only ownership and history', async (t) => {
  const ownedEntry = legacyDiaryEntry({ id: 'fd_owned', ownerId: FISH_A, body: '已归属条目' });
  const quarantined = legacyDiaryEntry({ id: 'fd_quarantine', audienceState: 'quarantined', body: '已隔离条目' });
  const revokedAudience = legacyDiaryEntry({ id: 'fd_revoked', sessionId: 'sess-revoked', body: '受众已撤回条目' });
  const f = await makeFDiary(t, {
    entries: [legacyDiaryEntry(), ownedEntry, quarantined, revokedAudience],
    deletedIds: ['fd_deleted'],
  });
  // A legacy revocation record without ownerId applies to ownerless entries.
  const raw = readJson(f.statePath);
  raw.revocations.push({ workspaceId: WS, sessionId: 'sess-revoked', audience: 'owner', atUtcMs: T0 });
  fs.writeFileSync(f.statePath, JSON.stringify(raw, null, 2));
  const service = createFDiaryService({ statePath: f.statePath, now: () => f.clock.t, ownerIsolation: true });

  const listed = service.ownerlessEntries({ workspaceId: WS });
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.entries.length, 3, 'owned entries are not offered as ownerless');
  assert.equal(listed.owned.length, 1);
  assert.equal(listed.owned[0].id, 'fd_owned');
  assert.equal(listed.owned[0].ownerId, FISH_A);
  assert.equal(listed.owned[0].digest.length, 64);
  assert.equal(listed.deletedIds.includes('fd_deleted'), true);

  const claimable = listed.entries.find((item) => item.entry.id === 'fd_legacy_1');
  assert.equal(claimable.claimable, true);
  assert.equal(claimable.reason, null);
  assert.equal(claimable.expected.revision, 1);
  assert.equal(claimable.expected.digest.length, 64);
  const quarantinedRow = listed.entries.find((item) => item.entry.id === 'fd_quarantine');
  assert.equal(quarantinedRow.claimable, false);
  assert.equal(quarantinedRow.reason, 'not-verified');
  const revokedRow = listed.entries.find((item) => item.entry.id === 'fd_revoked');
  assert.equal(revokedRow.claimable, false);
  assert.equal(revokedRow.reason, 'audience-revoked');

  const before = readJson(f.statePath);
  const beforeEntry = before.entries.find((entry) => entry.id === 'fd_legacy_1');
  const claimed = service.claimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: claimable.expected }, actor: 'owner', batchId: 'batch-1',
  });
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const after = readJson(f.statePath);
  assert.equal(after.schemaVersion, 2, 'F save upgrades the owner-isolated schema barrier');
  assert.equal(after.revision, before.revision + 1);
  const afterEntry = after.entries.find((entry) => entry.id === 'fd_legacy_1');
  assert.equal(afterEntry.ownerId, FISH_A);
  for (const field of ['id', 'kind', 'author', 'createdAt', 'updatedAt', 'occurredAt', 'workspaceId', 'sessionId', 'source', 'perspective', 'body', 'audience', 'audienceState', 'parentId', 'derivedFrom']) {
    assert.deepEqual(afterEntry[field], beforeEntry[field], `${field} must be preserved`);
  }
  assert.equal(afterEntry.revision, beforeEntry.revision + 1);
  assert.equal(afterEntry.revisions.length, beforeEntry.revisions.length + 1);
  const claimRevision = afterEntry.revisions.at(-1);
  assert.equal(claimRevision.kind, 'owner-claim');
  assert.equal(claimRevision.batchId, 'batch-1');
  assert.equal(claimRevision.body, beforeEntry.body);
  assert.equal(afterEntry.occurredAt, beforeEntry.occurredAt, 'claim time is never written as event time');
  assert.equal(afterEntry.locked, undefined, 'claim never introduces a lock');
  // The other entries are untouched.
  assert.deepEqual(after.entries.find((entry) => entry.id === 'fd_quarantine'), before.entries.find((entry) => entry.id === 'fd_quarantine'));

  // Re-claiming the same unit is refused, with no write.
  const bytesBefore = fs.readFileSync(f.statePath, 'utf8');
  const again = service.claimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: claimable.expected }, actor: 'owner',
  });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'already-owned');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytesBefore);

  // Undo restores ownership and appends an undo history record.
  const afterRef = claimed.entries[0];
  const undone = service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } },
    actor: 'owner', batchId: 'batch-1',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const undoneRaw = readJson(f.statePath);
  const undoneEntry = undoneRaw.entries.find((entry) => entry.id === 'fd_legacy_1');
  assert.equal(undoneEntry.ownerId, null);
  assert.equal(undoneEntry.body, beforeEntry.body);
  assert.equal(undoneEntry.occurredAt, beforeEntry.occurredAt);
  assert.equal(undoneEntry.revisions.at(-1).kind, 'owner-claim-undo');
  assert.equal(undoneEntry.revisions.at(-1).batchId, 'batch-1');
  const undoneAgain = service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } },
    actor: 'owner',
  });
  assert.equal(undoneAgain.ok, false);
  assert.equal(undoneAgain.code, 'already-undone');
});

test('W1 F: stale expected, wrong owner and independent edits are refused without touching the entry', async (t) => {
  const f = await makeFDiary(t, { entries: [legacyDiaryEntry()] });
  const listed = f.service.ownerlessEntries({});
  const expected = listed.entries[0].expected;
  const bytesBefore = fs.readFileSync(f.statePath, 'utf8');
  const stale = f.service.claimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: expected.revision + 5, digest: expected.digest } },
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'record-changed');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytesBefore, 'a refused claim writes nothing');

  const claimed = f.service.claimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'], expected: { fd_legacy_1: expected }, batchId: 'b-edit',
  });
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const afterRef = claimed.entries[0];

  // Another fish cannot undo or re-claim this attribution.
  const otherOwner = f.service.claimOwnerless({
    workspaceId: WS, ownerId: FISH_B, ids: ['fd_legacy_1'], expected: { fd_legacy_1: expected },
  });
  assert.equal(otherOwner.ok, false);
  assert.equal(otherOwner.code, 'already-owned');
  const otherUndo = f.service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_B, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } },
  });
  assert.equal(otherUndo.ok, false);
  assert.equal(otherUndo.code, 'owner-changed');

  // A wrong batch id cannot undo ownership written by another batch.
  const wrongBatch = f.service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } }, batchId: 'b-other',
  });
  assert.equal(wrongBatch.ok, false);
  assert.equal(wrongBatch.code, 'ownership-not-from-claim');

  // An independent edit after the claim blocks undo and keeps both the edit and ownership.
  const revisePreview = f.service.previewAction('revise', {
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', ownerId: FISH_A,
    id: 'fd_legacy_1', perspective: 'fact', body: '认领后的独立编辑',
  });
  assert.equal(revisePreview.ok, true, JSON.stringify(revisePreview));
  const revised = f.service.applyPreview({ previewId: revisePreview.previewId, confirmationToken: revisePreview.confirmationToken, confirm: true });
  assert.equal(revised.ok, true, JSON.stringify(revised));
  const undoEdited = f.service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } }, batchId: 'b-edit',
  });
  assert.equal(undoEdited.ok, false);
  assert.equal(undoEdited.code, 'edited-after-claim');
  const raw = readJson(f.statePath);
  const entry = raw.entries.find((row) => row.id === 'fd_legacy_1');
  assert.equal(entry.ownerId, FISH_A, 'ownership stays with the fish after a blocked undo');
  assert.equal(entry.body, '认领后的独立编辑', 'the independent edit is preserved');

  // A deleted entry blocks undo.
  const deletePreview = f.service.previewAction('delete', {
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', ownerId: FISH_A, id: 'fd_legacy_1',
  });
  assert.equal(deletePreview.ok, true, JSON.stringify(deletePreview));
  const deleted = f.service.applyPreview({ previewId: deletePreview.previewId, confirmationToken: deletePreview.confirmationToken, confirm: true });
  assert.equal(deleted.ok, true, JSON.stringify(deleted));
  const undoDeleted = f.service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } }, batchId: 'b-edit',
  });
  assert.equal(undoDeleted.ok, false);
  assert.equal(undoDeleted.code, 'deleted-after-claim');
});

test('W1 F: revoking the audience after a claim blocks undo and leaves the quarantine in place', async (t) => {
  const f = await makeFDiary(t, { entries: [legacyDiaryEntry()] });
  const expected = f.service.ownerlessEntries({}).entries[0].expected;
  const claimed = f.service.claimOwnerless({ workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'], expected: { fd_legacy_1: expected }, batchId: 'b-revoke' });
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const afterRef = claimed.entries[0];
  const revoked = f.service.revokeAudience({
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', ownerId: FISH_A, audience: 'owner', confirm: true,
  });
  assert.equal(revoked.ok, true, JSON.stringify(revoked));
  assert.equal(revoked.affectedCount, 1);
  const undo = f.service.undoClaimOwnerless({
    workspaceId: WS, ownerId: FISH_A, ids: ['fd_legacy_1'],
    expected: { fd_legacy_1: { revision: afterRef.revision, digest: afterRef.digest } }, batchId: 'b-revoke',
  });
  assert.equal(undo.ok, false);
  assert.equal(undo.code, 'revoked-after-claim');
  const raw = readJson(f.statePath);
  const entry = raw.entries.find((row) => row.id === 'fd_legacy_1');
  assert.equal(entry.audienceState, 'quarantined');
  assert.equal(entry.ownerId, FISH_A);
});

// ---------------------------------------------------------------------------
// B sleep / dreams
// ---------------------------------------------------------------------------

async function makeLegacyB(t) {
  const dir = await tempDir(t);
  const statePath = path.join(dir, 'sleep-dream-state.json');
  const clock = { t: T0 };
  let seq = 0;
  const legacy = createSleepDreamService({
    statePath, now: () => clock.t, makeId: () => `legacy-${++seq}`,
  });
  const scope = { workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner' };
  async function commit(service, targetScope, action, input = {}) {
    const preview = await service.preview(targetScope, action, input);
    assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
    const applied = await service.apply(targetScope, preview.previewId, { confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
    return applied;
  }
  await commit(legacy, scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commit(legacy, scope, 'save-dream', { text: 'LEGACY-W1-DREAM' });
  await commit(legacy, scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  await commit(legacy, scope, 'set-sleep-enabled', { enabled: false });
  const before = readJson(statePath);
  const isolated = createSleepDreamService({
    statePath, now: () => clock.t, makeId: () => `owned-${++seq}`, ownerIsolation: true, requireOwner: true,
  });
  return { dir, statePath, clock, legacy, isolated, before, seq: () => `owned-${++seq}` };
}

test('W1 B: the legacy workspace is one unit; claiming only adds ownerId and upgrades the schema', async (t) => {
  const f = await makeLegacyB(t);
  const listed = f.isolated.ownerlessWorkspaces();
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.workspaces.length, 1);
  assert.equal(listed.owned.length, 0);
  const row = listed.workspaces[0];
  assert.equal(row.ownerId, null);
  assert.equal(row.claimable, true);
  assert.equal(row.counts.sessions, 1);
  assert.equal(row.counts.dreams, 1);
  assert.equal(row.counts.directives, 1);
  assert.equal(row.counts.actions, 4);
  assert.equal(row.expected.revision, f.before.workspaces[0].revision);
  assert.equal(row.expected.digest.length, 64);
  const beforeWorkspace = f.before.workspaces[0];

  // A stale expected revision is refused with zero writes.
  const bytesBefore = fs.readFileSync(f.statePath, 'utf8');
  const stale = await f.isolated.claimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH_A, expected: { revision: row.expected.revision + 9, digest: row.expected.digest }, actor: 'owner',
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'record-changed');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytesBefore);

  const claimed = await f.isolated.claimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH_A, expected: row.expected, actor: 'owner', batchId: 'batch-b1',
  });
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const after = readJson(f.statePath);
  assert.equal(after.schemaVersion, 2, 'claiming a workspace writes the owned schema barrier');
  assert.equal(after.revision, f.before.revision + 1);
  const workspace = after.workspaces.find((item) => item.workspaceId === WS && item.ownerId === FISH_A);
  assert.ok(workspace, 'workspace is now keyed by the target owner');
  assert.deepEqual(workspace.sessions, beforeWorkspace.sessions, 'sessions and their timestamps are preserved');
  assert.deepEqual(workspace.dreams, beforeWorkspace.dreams);
  assert.deepEqual(workspace.directives, beforeWorkspace.directives);
  assert.deepEqual(workspace.settings, beforeWorkspace.settings);
  assert.equal(workspace.createdAtUtcMs, beforeWorkspace.createdAtUtcMs);
  assert.equal(workspace.updatedAtUtcMs, beforeWorkspace.updatedAtUtcMs, 'claim does not rewrite original timestamps');
  assert.equal(workspace.revision, beforeWorkspace.revision + 1);
  assert.equal(workspace.actions.length, beforeWorkspace.actions.length);
  for (const action of workspace.actions) assert.equal(action.ownerId, FISH_A);
  assert.deepEqual(workspace.actions.map((action) => ({ ...action, ownerId: undefined })), beforeWorkspace.actions.map((action) => ({ ...action, ownerId: undefined })));

  // The fish now sees its claimed history through the normal owned view.
  const view = await f.isolated.view({ workspaceId: WS, sessionId: 'sess-fish', contextAudience: 'owner', ownerId: FISH_A });
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.equal(view.dreams[0].text, 'LEGACY-W1-DREAM');

  // A second claim is refused.
  const again = await f.isolated.claimOwnerlessWorkspace({ workspaceId: WS, ownerId: FISH_A, expected: row.expected, actor: 'owner' });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'already-owned');

  // Undo restores the ownerless workspace and preserves every record.
  const undone = await f.isolated.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH_A, expected: claimed.expected, batchId: 'batch-b1', actor: 'owner',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const restored = readJson(f.statePath);
  const restoredWorkspace = restored.workspaces.find((item) => item.workspaceId === WS && !('ownerId' in item));
  assert.ok(restoredWorkspace);
  assert.deepEqual(restoredWorkspace.sessions, beforeWorkspace.sessions);
  assert.deepEqual(restoredWorkspace.dreams, beforeWorkspace.dreams);
  assert.deepEqual(restoredWorkspace.directives, beforeWorkspace.directives);
  assert.deepEqual(restoredWorkspace.settings, beforeWorkspace.settings);
  assert.equal(restoredWorkspace.actions.every((action) => !('ownerId' in action)), true);
  assert.equal(restored.schemaVersion, 2, 'undo does not downgrade the storage marker');
  assert.equal((await f.isolated.ownerlessWorkspaces()).workspaces.length, 1);
});

test('W1 B: a target workspace conflict and a post-claim edit both block writes/undo without losing data', async (t) => {
  const f = await makeLegacyB(t);
  // Fish A already owns a workspace with the same workspaceId.
  const scopeA = { workspaceId: WS, sessionId: 'sess-fish', contextAudience: 'owner', ownerId: FISH_A };
  const preview = await f.isolated.preview(scopeA, 'save-dream', { text: 'FISH-A-OWN-DREAM' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await f.isolated.apply(scopeA, preview.previewId, { confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const listed = f.isolated.ownerlessWorkspaces();
  assert.equal(listed.owned.some((row) => row.workspaceId === WS && row.ownerId === FISH_A), true);
  const bytes = fs.readFileSync(f.statePath, 'utf8');
  const conflict = await f.isolated.claimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH_A, expected: listed.workspaces[0].expected,
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'target-workspace-exists');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytes);

  // Fish C has no workspace yet: claim works, then an independent edit blocks undo.
  const scopeC = { workspaceId: WS, sessionId: 'sess-fish-c', contextAudience: 'owner', ownerId: FISH_C };
  const claimC = await f.isolated.claimOwnerlessWorkspace({ workspaceId: WS, ownerId: FISH_C, expected: listed.workspaces[0].expected, batchId: 'batch-c' });
  assert.equal(claimC.ok, true, JSON.stringify(claimC));
  const editPreview = await f.isolated.preview(scopeC, 'save-dream', { text: 'INDEPENDENT-AFTER-CLAIM' });
  assert.equal(editPreview.ok, true, JSON.stringify(editPreview));
  const edit = await f.isolated.apply(scopeC, editPreview.previewId, { confirmationToken: editPreview.confirmationToken, confirm: true });
  assert.equal(edit.ok, true, JSON.stringify(edit));
  const undo = await f.isolated.undoClaimOwnerlessWorkspace({
    workspaceId: WS, ownerId: FISH_C, expected: claimC.expected, batchId: 'batch-c',
  });
  assert.equal(undo.ok, false);
  assert.equal(undo.code, 'edited-after-claim');
  const viewC = await f.isolated.view(scopeC);
  assert.equal(viewC.dreams.some((dream) => dream.text === 'INDEPENDENT-AFTER-CLAIM'), true);
  assert.equal(viewC.dreams.some((dream) => dream.text === 'LEGACY-W1-DREAM'), true, 'the claimed legacy dream stays with the fish');
});

// ---------------------------------------------------------------------------
// Continuity
// ---------------------------------------------------------------------------

async function makeLegacyContinuity(t) {
  const dir = await tempDir(t, 'soulheart-w1-src-cont-');
  const statePath = path.join(dir, 'continuity-state.json');
  const clock = { t: T0 };
  const legacy = createContinuityService({ statePath, now: () => clock.t, appVersion: '4.11.0' });
  const baselinePreview = await legacy.previewBaseline({
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', individualLabel: '旧档案',
    sourceGroups: [], authorize: ALL_AUTH,
    manualItems: [{
      group: 'persona', key: 'legacy-key', label: '旧条目', text: '旧基线文本（原样保留）',
      sampleKind: 'verbatim', subject: 'agent', audience: ['owner'], occurredAt: '2026-12-01T00:00:00.000Z',
    }],
    timelineEnabled: true, timeline: [{ label: '旧时间线', at: '2026-12-02T00:00:00.000Z', subject: 'user', source: 'manual' }],
  });
  assert.equal(baselinePreview.ok, true, JSON.stringify(baselinePreview));
  const baseline = await legacy.applyBaseline({ previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true });
  assert.equal(baseline.ok, true, JSON.stringify(baseline));
  const snapshotPreview = await legacy.previewSnapshot({
    workspaceId: WS, baselineId: baseline.baselineId, includeCopies: true, title: '旧快照',
  });
  assert.equal(snapshotPreview.ok, true, JSON.stringify(snapshotPreview));
  const snapshot = await legacy.applySnapshot({ previewId: snapshotPreview.previewId, confirmationToken: snapshotPreview.confirmationToken, confirm: true });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  const before = readJson(statePath);
  assert.equal((before.baselines[0].personaOwnerId ?? null), null);
  assert.equal((before.snapshots[0].personaOwnerId ?? null), null);
  const isolated = createContinuityService({ statePath, now: () => clock.t, appVersion: '4.11.0', ownerIsolation: true });
  return { dir, statePath, clock, legacy, isolated, before, baselineId: baseline.baselineId, snapshotId: snapshot.snapshotId };
}

test('W1 continuity: whole snapshot/baseline units are claimable only when every inner slot is ownerless', async (t) => {
  const f = await makeLegacyContinuity(t);
  const listed = await f.isolated.ownerlessUnits({ workspaceId: WS });
  assert.equal(listed.ok, true, JSON.stringify(listed));
  const snapshotUnit = listed.units.find((unit) => unit.unitKind === 'snapshot');
  const baselineUnit = listed.units.find((unit) => unit.unitKind === 'baseline');
  assert.ok(snapshotUnit, 'snapshot unit is listed');
  assert.ok(baselineUnit, 'baseline unit is listed');
  for (const unit of [snapshotUnit, baselineUnit]) {
    assert.equal(unit.claimable, true);
    assert.equal(unit.reason, null);
    assert.equal(unit.expected.revision, f.before.revision);
    assert.equal(unit.expected.digest.length, 64);
  }
  const beforeSnapshot = f.before.snapshots[0];
  const beforeBaseline = f.before.baselines[0];

  // Stale state revision is refused with zero writes.
  const bytes = fs.readFileSync(f.statePath, 'utf8');
  const stale = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'snapshot', unitId: snapshotUnit.unitId,
    expected: { ...snapshotUnit.expected, digest: '0'.repeat(64) }, actor: 'owner',
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'record-changed');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytes);

  // Claim the snapshot: only personaOwnerId is added on every ownership slot.
  const claimedSnapshot = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'snapshot', unitId: snapshotUnit.unitId,
    expected: snapshotUnit.expected, actor: 'owner', batchId: 'batch-cont',
  });
  assert.equal(claimedSnapshot.ok, true, JSON.stringify(claimedSnapshot));
  const after = readJson(f.statePath);
  assert.equal(after.schemaVersion, 2, 'owner isolation writes the continuity v2 storage marker');
  assert.equal(after.revision, f.before.revision + 1);
  const claimedSnapshotRecord = after.snapshots[0];
  assert.equal(claimedSnapshotRecord.personaOwnerId, FISH_A);
  assert.equal(claimedSnapshotRecord.items.every((entry) => entry.personaOwnerId === FISH_A), true);
  assert.equal(claimedSnapshotRecord.items.every((entry) => !entry.item || entry.item.personaOwnerId === FISH_A), true);
  assert.equal(claimedSnapshotRecord.markers.every((marker) => marker.personaOwnerId === FISH_A), true);
  assert.equal(claimedSnapshotRecord.timeline.every((line) => line.personaOwnerId === FISH_A), true);
  assert.deepEqual(stripOwnership(claimedSnapshotRecord), stripOwnership(beforeSnapshot), 'content/audience/time/ids are unchanged');
  assert.equal(after.audit.at(-1).action, 'legacy.owner-claim');
  // The baseline is still ownerless and untouched.
  assert.deepEqual(after.baselines[0], beforeBaseline);

  // The fish-side view now sees only its own claimed snapshot, never the unowned baseline.
  const view = await f.isolated.view({ workspaceId: WS, ownerId: FISH_A, bindingRevision: 1 });
  assert.equal(view.ok, false, 'no Host binding resolver: isolated view fails closed');
  assert.equal(view.code, 'owner-binding-unavailable');

  // Mixed ownership: an inner item owned while the outer record is unowned → read-only.
  const mixed = readJson(f.statePath);
  mixed.baselines[0].items[0].personaOwnerId = FISH_B;
  fs.writeFileSync(f.statePath, JSON.stringify(mixed, null, 2));
  const listedMixed = await f.isolated.ownerlessUnits({ workspaceId: WS });
  const mixedBaseline = listedMixed.units.find((unit) => unit.unitKind === 'baseline');
  assert.equal(mixedBaseline.claimable, false);
  assert.equal(mixedBaseline.reason, 'mixed-owner');
  const bytesMixed = fs.readFileSync(f.statePath, 'utf8');
  const mixedClaim = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'baseline', unitId: mixedBaseline.unitId,
    expected: mixedBaseline.expected, actor: 'owner',
  });
  assert.equal(mixedClaim.ok, false);
  assert.equal(mixedClaim.code, 'mixed-owner');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytesMixed, 'a mixed-owner unit stays read-only');

  // Outer owner only with ownerless inner records → read-only, never completed.
  const outerOnly = readJson(f.statePath);
  outerOnly.baselines[0].personaOwnerId = FISH_B;
  outerOnly.baselines[0].items[0].personaOwnerId = undefined;
  delete outerOnly.baselines[0].items[0].personaOwnerId;
  fs.writeFileSync(f.statePath, JSON.stringify(outerOnly, null, 2));
  const listedOuter = await f.isolated.ownerlessUnits({ workspaceId: WS });
  const outerBaseline = listedOuter.units.find((unit) => unit.unitKind === 'baseline');
  assert.equal(outerBaseline.claimable, false);
  assert.equal(outerBaseline.reason, 'incomplete-ownership');
  const bytesOuter = fs.readFileSync(f.statePath, 'utf8');
  const outerClaim = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'baseline', unitId: outerBaseline.unitId,
    expected: outerBaseline.expected, actor: 'owner',
  });
  assert.equal(outerClaim.ok, false);
  assert.equal(outerClaim.code, 'incomplete-ownership');
  assert.equal(fs.readFileSync(f.statePath, 'utf8'), bytesOuter);

  // Undo the snapshot claim, then undo again reports already-undone.
  const undone = await f.isolated.undoClaimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'snapshot', unitId: snapshotUnit.unitId,
    expected: claimedSnapshot.expected, actor: 'owner', batchId: 'batch-cont',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const restored = readJson(f.statePath);
  const restoredSnapshot = restored.snapshots[0];
  assert.equal(restoredSnapshot.personaOwnerId, undefined);
  assert.equal(restoredSnapshot.items.every((entry) => !('personaOwnerId' in entry)), true);
  assert.equal(restoredSnapshot.items.every((entry) => !entry.item || !('personaOwnerId' in entry.item)), true);
  assert.equal(restoredSnapshot.timeline.every((line) => !('personaOwnerId' in line)), true);
  assert.deepEqual(stripOwnership(restoredSnapshot), stripOwnership(beforeSnapshot));
  assert.equal(restored.audit.at(-1).action, 'legacy.owner-claim-undo');
  const undoneAgain = await f.isolated.undoClaimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'snapshot', unitId: snapshotUnit.unitId,
    expected: claimedSnapshot.expected, actor: 'owner',
  });
  assert.equal(undoneAgain.ok, false);
  assert.equal(undoneAgain.code, 'already-undone');
});

test('W1 continuity: read-only legacy kinds are listed but never claimable; a later state change blocks undo', async (t) => {
  const f = await makeLegacyContinuity(t);
  // Add an ownerless growth candidate and a directly-owned snapshot marker check.
  const raw = readJson(f.statePath);
  raw.growthCandidates.push({ id: 'gc_legacy', workspaceId: WS, status: 'proposed', createdAt: '2026-12-03T00:00:00.000Z' });
  fs.writeFileSync(f.statePath, JSON.stringify(raw, null, 2));
  const listed = await f.isolated.ownerlessUnits({ workspaceId: WS });
  const candidate = listed.units.find((unit) => unit.unitKind === 'growth-candidate');
  assert.ok(candidate, 'ownerless growth candidate is visible read-only');
  assert.equal(candidate.claimable, false);
  assert.equal(candidate.reason, 'read-only-unit-kind');
  const refused = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'growth-candidate', unitId: 'gc_legacy',
    expected: candidate.expected, actor: 'owner',
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'unsupported-unit-kind');

  const baselineUnit = listed.units.find((unit) => unit.unitKind === 'baseline');
  const claimed = await f.isolated.claimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'baseline', unitId: baselineUnit.unitId,
    expected: baselineUnit.expected, actor: 'owner', batchId: 'batch-cont-2',
  });
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  // A later independent edit of the claimed baseline (withdrawing its item)
  // changes the unit and blocks undo.
  const baselineItemId = readJson(f.statePath).baselines.find((entry) => entry.id === baselineUnit.unitId).items[0].id;
  const editPreview = await f.legacy.previewItemAction({
    workspaceId: WS, baselineId: baselineUnit.unitId, itemId: baselineItemId, action: 'withdraw',
  });
  assert.equal(editPreview.ok, true, JSON.stringify(editPreview));
  const edited = await f.legacy.applyItemAction({ previewId: editPreview.previewId, confirmationToken: editPreview.confirmationToken, confirm: true });
  assert.equal(edited.ok, true, JSON.stringify(edited));
  const undo = await f.isolated.undoClaimOwnerlessUnit({
    workspaceId: WS, ownerId: FISH_A, unitKind: 'baseline', unitId: baselineUnit.unitId,
    expected: claimed.expected, actor: 'owner', batchId: 'batch-cont-2',
  });
  assert.equal(undo.ok, false);
  assert.equal(undo.code, 'edited-after-claim');
  const state = readJson(f.statePath);
  const baseline = state.baselines.find((entry) => entry.id === baselineUnit.unitId);
  assert.equal(baseline.personaOwnerId, FISH_A, 'ownership stays with the fish after a blocked undo');
  assert.equal(baseline.items[0].status, 'withdrawn', 'the later independent edit is preserved');
});
