import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createLegacyClaimService } from '../src/host/legacy-claim-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { H_MEMORY_STORAGE_VERSION } from '../src/host/h-memory-store.js';

const H_WS = 'ws_w1_hc_h';
const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const PURPOSE = 'pa420-w1-hc-purpose';
const OWNER_SCOPE = { workspaceId: H_WS, sessionId: 'owner-view', contextAudience: 'owner' };
const EFFECTS = {
  ownershipOnly: true, authorizationGranted: false, audienceChanged: false, tasksChanged: false, autoInject: false,
};

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}
async function tempDir(t, prefix) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

function bindingFor(ownerId, sessionId, workspaceId = H_WS) {
  return {
    ok: true,
    binding: {
      ownerId, workspaceId, sessionId, channelKey: `${workspaceId}|${sessionId}`,
      channelId: `ch-${sessionId}`, channelRevision: 1,
    },
  };
}

function cLegacyLedger(wsIdentity) {
  const at = '2026-12-02T00:00:00.000Z';
  return {
    schema_version: 1, kind: 'c-agent-state', subject: 'agent',
    workspace: { id: wsIdentity.id, root: wsIdentity.root },
    enabled: true,
    settings: { baseline: { valence: 50, energy: 50, tension: 50 }, impactScale: 1, halfLifeMinutes: 720 },
    settings_revision: 0, epoch: 1, epoch_started_at: '2026-12-01T00:00:00.000Z',
    events: [{
      id: 'cev_w1_legacy', occurred_at: at, recorded_at: at, updated_at: at,
      summary: 'C 旧事件（合成）', appraisal: 'C 旧评估（合成）',
      impact: { valence: 12, energy: -4, tension: 0 },
      source: { kind: 'agent_self_appraisal', session_id: 'session-legacy' },
      status: 'active', epoch: 1, revision: 1,
    }],
  };
}

async function makeH(t, clock) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-hc-h-'));
  const resolutions = {
    'session-a': bindingFor(FISH_A, 'session-a'),
    'session-b': bindingFor(FISH_B, 'session-b'),
  };
  const service = createHMemoryService({
    dataDir: root, now: () => clock.t,
    resolveBinding: (sessionId) => resolutions[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
  t.after(() => {
    try { service.close(); } catch { /* the store may already be closed */ }
    fs.rmSync(root, { recursive: true, force: true });
  });
  const policy = service.h416.setPolicy(OWNER_SCOPE, {
    discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: false,
    contextEnabled: false, contextPurpose: PURPOSE, allowedSources: ['conversation'],
  });
  assert.equal(policy.ok, true, JSON.stringify(policy));
  for (const sessionId of ['session-a', 'session-b']) {
    const granted = service.grant(OWNER_SCOPE, {
      subjectId: `agent:${sessionId}`, actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
    });
    assert.equal(granted.ok, true, JSON.stringify(granted));
  }
  const target = service.addCandidate(OWNER_SCOPE, { content: 'W1旧H记忆-甲', audience: ['owner', 'session:session-a', 'session:session-b'] });
  assert.equal(target.ok, true, JSON.stringify(target));
  assert.equal(service.confirm(OWNER_SCOPE, target.memoryId).ok, true);
  const archived = service.addCandidate(OWNER_SCOPE, { content: 'W1归档H记忆', audience: ['owner', 'session:session-a'] });
  assert.equal(archived.ok, true, JSON.stringify(archived));
  assert.equal(service.confirm(OWNER_SCOPE, archived.memoryId).ok, true);
  assert.equal(service.archive(OWNER_SCOPE, archived.memoryId, true).ok, true);
  const deleted = service.addCandidate(OWNER_SCOPE, { content: 'W1已删除H记忆', audience: ['owner'] });
  assert.equal(deleted.ok, true, JSON.stringify(deleted));
  assert.equal(service.confirm(OWNER_SCOPE, deleted.memoryId).ok, true);
  assert.equal(service.deleteMemory(OWNER_SCOPE, deleted.memoryId, { confirm: true }).ok, true);
  const revokedAudience = service.addCandidate(OWNER_SCOPE, { content: 'W1撤权H记忆', audience: ['session:session-a'] });
  assert.equal(revokedAudience.ok, true, JSON.stringify(revokedAudience));
  assert.equal(service.confirm(OWNER_SCOPE, revokedAudience.memoryId).ok, true);
  const ownedCreate = service.h416.proposeCandidate(OWNER_SCOPE, {
    actor: 'agent:session-a', purpose: PURPOSE, sourceKind: 'conversation',
    content: '已归属H记忆-甲', evidenceText: '合成对话原句甲',
  });
  assert.equal(ownedCreate.ok, true, JSON.stringify(ownedCreate));
  assert.equal(ownedCreate.stored, true);
  assert.equal(service.confirm(OWNER_SCOPE, ownedCreate.memoryId).ok, true);
  return {
    root, service,
    ids: {
      target: target.memoryId, archived: archived.memoryId, deleted: deleted.memoryId,
      revokedAudience: revokedAudience.memoryId, owned: ownedCreate.memoryId,
    },
  };
}

async function makeC(t, clock) {
  const base = await tempDir(t, 'soulheart-w1-hc-c-');
  const dataRoot = path.join(base, 'c-mood');
  const workspaceRoot = path.join(base, 'workspace-root');
  await fsp.mkdir(workspaceRoot, { recursive: true });
  const wsIdentity = makeWorkspaceIdentity(workspaceRoot);
  assert.ok(wsIdentity, 'synthetic workspace identity');
  const wsDir = path.join(dataRoot, wsIdentity.id);
  const legacyPath = path.join(wsDir, 'c-agent-state.json');
  const userPath = path.join(wsDir, 'c-user-mood.json');
  const legacy = cLegacyLedger(wsIdentity);
  const user = {
    schema_version: 1, kind: 'c-user-mood', subject: 'user',
    workspace: { id: wsIdentity.id, root: wsIdentity.root }, records: [],
  };
  writeJson(legacyPath, legacy);
  writeJson(userPath, user);
  const legacyBytes = fs.readFileSync(legacyPath);
  const userBytes = fs.readFileSync(userPath);
  const service = createCMoodService({ dataRoot, now: () => clock.t, ownerMode: true });
  return {
    base, dataRoot, wsIdentity, wsId: wsIdentity.id, service,
    legacyPath, userPath, legacyBytes, userBytes, legacy,
    targetPath: (ownerId) => path.join(wsDir, 'agents', ownerId, 'c-agent-state.json'),
  };
}

async function buildWorld(t) {
  const clock = { t: T0 };
  const h = await makeH(t, clock);
  const c = await makeC(t, clock);
  const claimRoot = await tempDir(t, 'soulheart-w1-hc-claim-');
  const catalog = {
    ok: true, directoryRevision: 1,
    individuals: [
      { individualId: FISH_A, label: '甲鱼', status: 'active', workspaceId: c.wsId },
      { individualId: FISH_B, label: '乙鱼', status: 'active', workspaceId: c.wsId },
    ],
    channels: [], views: [],
  };
  const service = createLegacyClaimService({
    dataRoot: claimRoot, now: () => clock.t,
    consoleViews: { catalog: async () => catalog },
    hMemory: h.service, cMood: c.service,
  });
  return {
    clock, h, c, claimRoot, catalog, service,
    H_UNIT: `H:${H_WS}:${h.ids.target}`,
    H_ARCHIVED: `H:${H_WS}:${h.ids.archived}`,
    H_DELETED: `H:${H_WS}:${h.ids.deleted}`,
    H_REVOKED: `H:${H_WS}:${h.ids.revokedAudience}`,
    H_OWNED: `H:${H_WS}:${h.ids.owned}`,
    C_UNIT: `C:${c.wsId}`,
  };
}

function hRecallFishA(world, query = 'W1旧H记忆-甲') {
  return world.h.service.h416.recallMemory({ workspaceId: H_WS }, {
    actor: 'agent:session-a', purpose: PURPOSE, action: 'read',
    contextAudience: 'session:session-a', query, recordUsage: false,
  });
}
function hRecallFishB(world, query = 'W1旧H记忆-甲') {
  return world.h.service.h416.recallMemory({ workspaceId: H_WS }, {
    actor: 'agent:session-b', purpose: PURPOSE, action: 'read',
    contextAudience: 'session:session-b', query, recordUsage: false,
  });
}
function memoryRow(world, id) {
  return world.h.service.store.db.prepare('SELECT * FROM memories WHERE id=?').get(id) ?? null;
}
function ownershipRow(world, id) {
  return world.h.service.store.db.prepare('SELECT * FROM h419_memory_ownership WHERE memory_id=?').get(id) ?? null;
}

test('W1 H/C discovery: H ownerless/archived/deleted/revoked/owned rows and C legacy ledger are classified with reasons', async (t) => {
  const w = await buildWorld(t);
  const sources = await w.service.sources();
  assert.equal(sources.ok, true, JSON.stringify(sources));
  const bySource = Object.fromEntries(sources.sources.map((row) => [row.source, row]));
  assert.equal(bySource.H.state, 'available');
  assert.equal(bySource.H.count, 4, 'ownerless + archived + deleted tombstone + audience-revoked');
  assert.equal(bySource.H.claimableCount, 1);
  assert.equal(bySource.C.state, 'available');
  assert.equal(bySource.C.count, 1);
  assert.equal(bySource.C.claimableCount, 1);
  for (const key of ['F', 'B', 'continuity']) assert.equal(bySource[key].state, 'unsupported');

  const hCandidates = await w.service.candidates({ source: 'H' });
  assert.equal(hCandidates.ok, true, JSON.stringify(hCandidates));
  assert.equal(hCandidates.candidates.length, 4);
  const rowOf = (unitId) => hCandidates.candidates.find((row) => row.unitId === unitId);
  assert.ok(rowOf(w.H_UNIT), 'ownerless target row exists');
  assert.equal(rowOf(w.H_UNIT).claimable, true);
  assert.equal(rowOf(w.H_UNIT).reason, null);
  assert.equal(rowOf(w.H_UNIT).source, 'H');
  assert.equal(rowOf(w.H_UNIT).expected.revisionToken.length > 0, true);
  assert.deepEqual(rowOf(w.H_UNIT).originalAudience.sort(), ['owner', 'session:session-a', 'session:session-b'].sort());
  assert.deepEqual(rowOf(w.H_UNIT).effects, EFFECTS);
  assert.equal(rowOf(w.H_UNIT).oldTime.field, 'createdAt');
  assert.equal(rowOf(w.H_ARCHIVED).claimable, false);
  assert.equal(rowOf(w.H_ARCHIVED).reason, 'archived');
  assert.equal(rowOf(w.H_DELETED).claimable, false);
  assert.equal(rowOf(w.H_DELETED).reason, 'deleted');
  assert.equal(rowOf(w.H_REVOKED).claimable, false);
  assert.equal(rowOf(w.H_REVOKED).reason, 'audience-revoked');
  assert.equal(rowOf(w.H_OWNED), undefined, 'already-owned H rows are not offered as ownerless');
  assert.equal(hCandidates.candidates.some((row) => row.unitId === w.H_OWNED), false);

  const cCandidates = await w.service.candidates({ source: 'C' });
  assert.equal(cCandidates.ok, true, JSON.stringify(cCandidates));
  assert.equal(cCandidates.candidates.length, 1);
  const cRow = cCandidates.candidates[0];
  assert.equal(cRow.unitId, w.C_UNIT);
  assert.equal(cRow.claimable, true);
  assert.equal(cRow.ownerStatus, 'ownerless');
  assert.equal(cRow.expected.revision.length > 0, true);
  assert.equal(cRow.source, 'C');
  assert.equal(cRow.originalAudience, null);
  assert.equal(cRow.summary.includes('1 条事件'), true);

  const hDetail = await w.service.detail({ unitId: w.H_UNIT });
  assert.equal(hDetail.ok, true, JSON.stringify(hDetail));
  assert.equal(hDetail.detail.record.content, 'W1旧H记忆-甲');
  assert.equal(hDetail.detail.fieldMapping.id.status, 'preserved');
  assert.equal(hDetail.detail.fieldMapping.content.status, 'preserved');
  assert.equal(hDetail.detail.fieldMapping.createdAt.status, 'preserved');
  assert.equal(hDetail.detail.fieldMapping.origin.status, 'preserved');
  assert.equal(hDetail.detail.fieldMapping.ownerId.status, 'converted');
  assert.equal(hDetail.detail.fieldMapping.who.status, 'missing', 'a subject role is never fabricated into who');
  assert.equal(hDetail.detail.fieldMapping.pinned.status, 'missing');
  assert.equal(hDetail.detail.timeMapping.claimTimeIsNotEventTime, true);
  const cDetail = await w.service.detail({ unitId: w.C_UNIT });
  assert.equal(cDetail.ok, true, JSON.stringify(cDetail));
  assert.equal(cDetail.detail.record.schema_version, 1);
  assert.equal(cDetail.detail.record.owner, undefined, 'the legacy original has no owner binding');
  assert.equal(cDetail.detail.fieldMapping.owner.status, 'converted');
  assert.equal(cDetail.detail.fieldMapping.userLedger.status, 'missing');
  assert.equal(cDetail.detail.fieldMapping.who.status, 'missing');

  // Preview of conflicts: owned H row, archived, deleted and audience-revoked are skipped with reasons.
  const preview = await w.service.preview({
    target: { individualId: FISH_B },
    units: [w.H_OWNED, w.H_ARCHIVED, w.H_DELETED, w.H_REVOKED, w.H_UNIT, w.C_UNIT],
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 2);
  const itemOf = (unitId) => preview.items.find((row) => row.unitId === unitId);
  assert.equal(itemOf(w.H_OWNED).status, 'conflict');
  assert.equal(itemOf(w.H_OWNED).reason, 'already-owned');
  assert.equal(itemOf(w.H_ARCHIVED).status, 'conflict');
  assert.equal(itemOf(w.H_ARCHIVED).reason, 'archived');
  assert.equal(itemOf(w.H_DELETED).status, 'conflict');
  assert.equal(itemOf(w.H_DELETED).reason, 'deleted');
  assert.equal(itemOf(w.H_REVOKED).status, 'conflict');
  assert.equal(itemOf(w.H_REVOKED).reason, 'audience-revoked');
  assert.equal(itemOf(w.H_UNIT).status, 'claimable');
  assert.equal(itemOf(w.C_UNIT).status, 'claimable');
  assert.equal(itemOf(w.H_UNIT).undoLimits.blockedReasons.includes('revised-after-claim'), true);
  // The legacy original, user ledger and H storage are unchanged by preview/detail/candidates.
  assert.deepEqual(fs.readFileSync(w.c.legacyPath), w.c.legacyBytes);
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes);
  assert.equal(ownershipRow(w, w.h.ids.target), null);
});

test('W1 H/C claim: only ownership is written; audience/grants/policy preserved; target reads, other fish does not; C copy leaves originals intact; undo restores', async (t) => {
  const w = await buildWorld(t);
  const targetRowBefore = memoryRow(w, w.h.ids.target);
  const grantsBefore = w.h.service.grants(OWNER_SCOPE);
  const policyBefore = w.h.service.h416.policy(H_WS);
  const recallBeforeA = hRecallFishA(w);
  assert.equal(recallBeforeA.ok, true, JSON.stringify(recallBeforeA));
  assert.equal(recallBeforeA.items.some((item) => (item.memoryId ?? item.memory?.id) === w.h.ids.target), false, 'an ownerless H row is never injected before its claim');
  const cViewBefore = await w.c.service.legacyAgentView({ workspaceId: w.c.wsId });
  assert.equal(cViewBefore.ok, true, JSON.stringify(cViewBefore));
  const legacyRevision = cViewBefore.expected.revision;

  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [w.H_UNIT, w.C_UNIT] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 2);
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'w1-hc-1', confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.counts.claimed, 2);
  const batchId = applied.batchId;

  // H: exactly one ownership row; nothing else on the memory changed.
  const ownership = ownershipRow(w, w.h.ids.target);
  assert.ok(ownership, 'ownership row exists');
  assert.equal(ownership.owner_id, FISH_A);
  assert.equal(ownership.workspace_id, H_WS);
  assert.equal(ownership.assigned_by, `agent:${batchId}`);
  const conversation = JSON.parse(ownership.source_conversation_json);
  assert.equal(conversation.sessionId, batchId);
  assert.equal(conversation.channelKey, 'legacy-claim');
  assert.deepEqual(JSON.parse(ownership.source_audience_json), ['owner', 'session:session-a', 'session:session-b']);
  const targetRowAfter = memoryRow(w, w.h.ids.target);
  assert.deepEqual(targetRowAfter, targetRowBefore, 'memory row (content, audience, status, locked, times, subject…) is byte-for-byte unchanged');
  const schemaRow = w.h.service.store.db.prepare("SELECT value FROM meta WHERE key='schema_version'").get();
  assert.equal(schemaRow.value, String(H_MEMORY_STORAGE_VERSION), 'H storage barrier is raised by markOwnershipStorage');
  assert.deepEqual(w.h.service.grants(OWNER_SCOPE), grantsBefore, 'no grant was added or changed');
  assert.deepEqual(w.h.service.h416.policy(H_WS), policyBefore, 'h416 policy/contextEnabled unchanged');
  assert.equal(policyBefore.contextEnabled, false);
  const auditRow = w.h.service.store.db.prepare("SELECT * FROM audit_events WHERE action='legacy.owner-claim' AND object_id=?").get(w.h.ids.target);
  assert.ok(auditRow, 'claim is audited');
  assert.equal(auditRow.scope_id, H_WS);

  // Target fish reads the claimed memory; the other fish still cannot.
  const recallA = hRecallFishA(w);
  assert.equal(recallA.ok, true, JSON.stringify(recallA));
  assert.equal(recallA.items.some((item) => (item.memoryId ?? item.memory?.id) === w.h.ids.target), true, 'target fish can now read the claimed memory');
  const recallB = hRecallFishB(w);
  assert.equal(recallB.ok, true, JSON.stringify(recallB));
  assert.equal(recallB.items.some((item) => (item.memoryId ?? item.memory?.id) === w.h.ids.target), false, 'another fish with grant and audience still cannot read it');
  assert.equal(w.h.service.h416.ownsMemory(w.h.ids.target, { ownerId: FISH_B, workspaceId: H_WS }), false);
  assert.equal(w.h.service.h416.ownsMemory(w.h.ids.target, { ownerId: FISH_A, workspaceId: H_WS }), true);

  // C: whole-book copy to the target owner path, original + user ledger untouched.
  const targetPath = w.c.targetPath(FISH_A);
  assert.equal(fs.existsSync(targetPath), true, 'the whole legacy ledger was copied');
  const copy = readJson(targetPath);
  assert.deepEqual(copy.owner, { kind: 'individual', id: FISH_A });
  assert.equal(copy.legacyAdoption.sourceWorkspaceId, w.c.wsId);
  assert.equal(copy.legacyAdoption.sourceRevision, legacyRevision);
  assert.equal(copy.legacyAdoption.batchId, batchId);
  assert.equal(copy.legacyAdoption.adoptedBy, 'owner');
  assert.deepEqual(copy.events, w.c.legacy.events);
  assert.deepEqual(copy.settings, w.c.legacy.settings);
  assert.equal(copy.epoch, w.c.legacy.epoch);
  assert.equal(copy.epoch_started_at, w.c.legacy.epoch_started_at);
  assert.equal(copy.enabled, w.c.legacy.enabled);
  assert.deepEqual(copy.workspace, w.c.legacy.workspace);
  assert.deepEqual(fs.readFileSync(w.c.legacyPath), w.c.legacyBytes, 'legacy c-agent-state.json is preserved byte-for-byte');
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes, 'c-user-mood.json is never touched');
  const ownerView = await w.c.service.view(w.c.wsIdentity, { ownerId: FISH_A });
  assert.equal(ownerView.ok, true, JSON.stringify(ownerView));
  assert.equal(ownerView.agent.status, 'ok');
  assert.equal(ownerView.agent.events.some((event) => event.summary === 'C 旧事件（合成）'), true, 'target fish reads the adopted Agent ledger through the normal C view');
  assert.equal(ownerView.user.exists, true);

  // After the claim both rows are conflicts for any target and no longer ownerless.
  const afterClaim = await w.service.candidates({});
  assert.equal(afterClaim.candidates.some((row) => row.unitId === w.H_UNIT), false);
  assert.equal(afterClaim.candidates.some((row) => row.unitId === w.C_UNIT), false);
  const viewAfter = await w.c.service.legacyAgentView({ workspaceId: w.c.wsId });
  assert.equal(viewAfter.ok, true, JSON.stringify(viewAfter));
  assert.equal(viewAfter.claimable, false);
  assert.equal(viewAfter.reason, 'already-owned');
  assert.equal(viewAfter.ownerId, FISH_A);

  // Undo the whole batch: H ownership row removed, C copy removed; originals and data preserved.
  const undoPreview = await w.service.undoPreview({ batchId });
  assert.equal(undoPreview.ok, true, JSON.stringify(undoPreview));
  assert.equal(undoPreview.deletableCount, 2);
  const undone = await w.service.undoApply({
    batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true, operationId: 'w1-hc-undo-1',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.status, 'undone');
  assert.equal(undone.undoneCount, 2);
  assert.equal(ownershipRow(w, w.h.ids.target), null, 'undo removes only the ownership row');
  assert.deepEqual(memoryRow(w, w.h.ids.target), targetRowBefore, 'undo leaves the memory row untouched');
  assert.deepEqual(w.h.service.grants(OWNER_SCOPE), grantsBefore);
  assert.deepEqual(w.h.service.h416.policy(H_WS), policyBefore);
  assert.equal(w.h.service.store.db.prepare("SELECT value FROM meta WHERE key='schema_version'").get().value, String(H_MEMORY_STORAGE_VERSION), 'undo does not downgrade the storage barrier');
  const recallAfterUndo = hRecallFishA(w);
  assert.equal(recallAfterUndo.items.some((item) => (item.memoryId ?? item.memory?.id) === w.h.ids.target), false, 'the memory is ownerless again and no longer injected');
  assert.equal(fs.existsSync(targetPath), false, 'undo deletes the copied Agent ledger');
  assert.deepEqual(fs.readFileSync(w.c.legacyPath), w.c.legacyBytes);
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes);
  const afterUndo = await w.service.candidates({});
  assert.equal(afterUndo.candidates.some((row) => row.unitId === w.H_UNIT && row.claimable === true), true, 'H unit is ownerless again');
  assert.equal(afterUndo.candidates.some((row) => row.unitId === w.C_UNIT && row.claimable === true), true, 'C unit is ownerless again');
  const batch = (await w.service.batches({})).batches.find((row) => row.batchId === batchId);
  assert.equal(batch.status, 'undone');
});

test('W1 H undo protection: revised, locked, reinforced, archived, deleted or audience-revoked records stay owned and block undo with a reason', async (t) => {
  const scenarios = [
    ['revised', (w) => w.h.service.correct(OWNER_SCOPE, w.h.ids.target, { content: '认领后独立改写' }), 'revised-after-claim'],
    ['locked', (w) => w.h.service.setLocked(OWNER_SCOPE, w.h.ids.target, true), 'locked-after-claim'],
    ['reinforced', (w) => w.h.service.reinforce(OWNER_SCOPE, w.h.ids.target, { evidenceEventId: 'w1-hc-evidence', confirm: true }), 'reinforced-after-claim'],
    ['archived', (w) => w.h.service.archive(OWNER_SCOPE, w.h.ids.target, true), 'archived-after-claim'],
    ['deleted', (w) => w.h.service.deleteMemory(OWNER_SCOPE, w.h.ids.target, { confirm: true }), 'deleted-after-claim'],
  ];
  for (const [name, mutate, expectedReason] of scenarios) {
    const w = await buildWorld(t);
    const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [w.H_UNIT] });
    assert.equal(preview.ok, true, `${name}: ${JSON.stringify(preview)}`);
    const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, `${name}: ${JSON.stringify(applied)}`);
    const changed = await mutate(w);
    assert.equal(changed.ok, true, `${name}: ${JSON.stringify(changed)}`);
    const undoPreview = await w.service.undoPreview({ batchId: applied.batchId });
    assert.equal(undoPreview.ok, false, `${name}: blocked undo preview`);
    assert.equal(undoPreview.code, 'no-reversible-items');
    const row = undoPreview.items.find((item) => item.unitId === w.H_UNIT);
    assert.equal(row.status, 'blocked', `${name}: ${JSON.stringify(row)}`);
    assert.equal(row.reason, expectedReason, `${name}: expected ${expectedReason}, got ${row.reason}`);
    const batch = (await w.service.batches({})).batches.find((entry) => entry.batchId === applied.batchId);
    assert.equal(batch.status, 'applied', `${name}: a refused undo preview leaves the batch untouched`);
    if (name === 'deleted') {
      assert.equal(memoryRow(w, w.h.ids.target), null);
      const tomb = w.h.service.store.db.prepare("SELECT * FROM tombstones WHERE kind='memory' AND object_id=?").get(w.h.ids.target);
      assert.ok(tomb);
      assert.equal(JSON.parse(tomb.meta_json).ownerId, FISH_A);
    } else {
      assert.equal(ownershipRow(w, w.h.ids.target).owner_id, FISH_A, `${name}: ownership remains with the fish`);
      assert.ok(memoryRow(w, w.h.ids.target), `${name}: the changed record is preserved`);
    }
    if (name === 'revised') assert.equal(memoryRow(w, w.h.ids.target).content, '认领后独立改写');
    if (name === 'locked') assert.equal(memoryRow(w, w.h.ids.target).locked, 1);
  }

  // Audience revoked after the claim ("撤权"): removing the owner audience blocks undo.
  const w = await buildWorld(t);
  const p = await w.service.preview({ target: { individualId: FISH_A }, units: [w.H_UNIT] });
  const applied = await w.service.apply({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  const share = w.h.service.correctPreview(OWNER_SCOPE, w.h.ids.target, { audience: ['session:session-a'] });
  assert.equal(share.ok, true, JSON.stringify(share));
  const shareApplied = w.h.service.correctApply(OWNER_SCOPE, { previewId: share.previewId, confirmationToken: share.confirmationToken, confirm: true });
  assert.equal(shareApplied.ok, true, JSON.stringify(shareApplied));
  const undoPreview = await w.service.undoPreview({ batchId: applied.batchId });
  assert.equal(undoPreview.ok, false);
  const row = undoPreview.items.find((item) => item.unitId === w.H_UNIT);
  assert.equal(row.status, 'blocked');
  assert.equal(row.reason, 'revoked-after-claim');
  assert.equal(ownershipRow(w, w.h.ids.target).owner_id, FISH_A);
});

test('W1 C conflicts: an existing target ledger is a conflict; direct claim refuses it; bad/missing legacy files are classified with codes', async (t) => {
  // Target ledger already exists (a valid per-owner ledger for fish A).
  const w = await buildWorld(t);
  const cleanView = await w.c.service.legacyAgentView({ workspaceId: w.c.wsId });
  assert.equal(cleanView.ok, true, JSON.stringify(cleanView));
  const legacyRevision = cleanView.expected.revision;
  const existing = { ...readJson(w.c.legacyPath), owner: { kind: 'individual', id: FISH_A } };
  writeJson(w.c.targetPath(FISH_A), existing);
  const targetBytes = fs.readFileSync(w.c.targetPath(FISH_A));
  const viewWithTarget = await w.c.service.legacyAgentView({ workspaceId: w.c.wsId });
  assert.equal(viewWithTarget.ok, true, JSON.stringify(viewWithTarget));
  assert.equal(viewWithTarget.claimable, false);
  assert.equal(viewWithTarget.reason, 'already-owned');
  assert.equal(viewWithTarget.ownerId, FISH_A);
  const direct = await w.c.service.claimLegacyAgent({ workspaceId: w.c.wsId, ownerId: FISH_A, expected: { revision: legacyRevision }, batchId: 'b-x' });
  assert.equal(direct.ok, false);
  assert.equal(direct.code, 'already-owned');
  assert.deepEqual(fs.readFileSync(w.c.targetPath(FISH_A)), targetBytes, 'an existing target ledger is never overwritten');
  assert.deepEqual(fs.readFileSync(w.c.legacyPath), w.c.legacyBytes);
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [w.C_UNIT] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 0);
  assert.equal(preview.items[0].status, 'conflict');
  assert.equal(preview.items[0].reason, 'already-owned');
  const refused = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'no-claimable-units');
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes);

  // Missing legacy file → no ownerless C data (not an error).
  const w2 = await buildWorld(t);
  fs.rmSync(w2.c.legacyPath, { force: true });
  const missingView = await w2.c.service.legacyAgentView({ workspaceId: w2.c.wsId });
  assert.equal(missingView.ok, false);
  assert.equal(missingView.code, 'legacy-agent-missing');
  const missingSources = await w2.service.sources();
  assert.equal(missingSources.sources.find((row) => row.source === 'C').state, 'no-ownerless');
  assert.equal(missingSources.sources.find((row) => row.source === 'C').count, 0);

  // Corrupted JSON → load-failed.
  const w3 = await buildWorld(t);
  fs.writeFileSync(w3.c.legacyPath, '{not json');
  const jsonView = await w3.c.service.legacyAgentView({ workspaceId: w3.c.wsId });
  assert.equal(jsonView.ok, false);
  assert.equal(jsonView.code, 'invalid-json');
  const jsonSources = await w3.service.sources();
  assert.equal(jsonSources.sources.find((row) => row.source === 'C').state, 'load-failed');
  assert.equal(jsonSources.sources.find((row) => row.source === 'C').code, 'invalid-json');

  // Incompatible schema version → load-failed.
  const w4 = await buildWorld(t);
  writeJson(w4.c.legacyPath, { ...readJson(w4.c.legacyPath), schema_version: 99 });
  const versionView = await w4.c.service.legacyAgentView({ workspaceId: w4.c.wsId });
  assert.equal(versionView.ok, false);
  assert.equal(versionView.code, 'incompatible-version');
  const versionSources = await w4.service.sources();
  assert.equal(versionSources.sources.find((row) => row.source === 'C').state, 'load-failed');

  // Structurally invalid ledger → load-failed.
  const w5 = await buildWorld(t);
  const broken = readJson(w5.c.legacyPath);
  broken.events[0].summary = '';
  writeJson(w5.c.legacyPath, broken);
  const invalidView = await w5.c.service.legacyAgentView({ workspaceId: w5.c.wsId });
  assert.equal(invalidView.ok, false);
  assert.equal(invalidView.code, 'ledger-invalid');
  const invalidSources = await w5.service.sources();
  assert.equal(invalidSources.sources.find((row) => row.source === 'C').state, 'load-failed');
  assert.deepEqual(fs.readFileSync(w5.c.userPath), w5.c.userBytes);

  // H storage that cannot be opened is reported "unavailable" (never thrown).
  const badHPath = path.join(w5.c.base, 'h-memory-not-a-directory');
  fs.writeFileSync(badHPath, 'not a directory');
  const badH = createHMemoryService({ dataDir: badHPath });
  t.after(() => { try { badH.close(); } catch { /* no store */ } });
  const unavailableClaim = createLegacyClaimService({
    dataRoot: path.join(w5.c.base, 'claim-bad-h'), now: () => w5.clock.t, hMemory: badH,
  });
  const unavailableSources = await unavailableClaim.sources();
  assert.equal(unavailableSources.ok, true, JSON.stringify(unavailableSources));
  const badHRow = unavailableSources.sources.find((row) => row.source === 'H');
  assert.equal(badHRow.state, 'unavailable');
  assert.equal(badHRow.code, 'EEXIST');
});

test('W1 C undo protection: a later C write or a pre-existing target blocks undo and never deletes the target or the original', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [w.C_UNIT] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const targetPath = w.c.targetPath(FISH_A);
  assert.equal(fs.existsSync(targetPath), true);

  // Fish A appends a new Agent event through the normal C conversation path.
  const eventResult = await w.c.service.recordAgentEvent(w.c.wsIdentity, {
    summary: '认领后新增事件', appraisal: '认领后新评估', impact: { valence: 5, energy: 0, tension: 0 },
  }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-fish-a', ownerId: FISH_A, bindingRevision: 1 });
  assert.equal(eventResult.ok, true, JSON.stringify(eventResult));
  const targetAfter = readJson(targetPath);
  assert.equal(targetAfter.events.some((event) => event.summary === '认领后新增事件'), true);
  assert.equal(targetAfter.events.some((event) => event.summary === 'C 旧事件（合成）'), true, 'the claimed legacy event is still present');
  const targetBytes = fs.readFileSync(targetPath);
  const backupNames = fs.readdirSync(path.dirname(targetPath)).filter((name) => name.startsWith('c-agent-state.json.bak-'));
  assert.equal(backupNames.length > 0, true, 'the normal C write created its own backup');

  const undoPreview = await w.service.undoPreview({ batchId: applied.batchId });
  assert.equal(undoPreview.ok, false, JSON.stringify(undoPreview));
  assert.equal(undoPreview.code, 'no-reversible-items');
  assert.equal(undoPreview.items[0].status, 'blocked');
  assert.equal(undoPreview.items[0].reason, 'edited-after-claim');
  assert.deepEqual(fs.readFileSync(targetPath), targetBytes, 'the edited target ledger is kept');
  assert.deepEqual(fs.readFileSync(w.c.legacyPath), w.c.legacyBytes, 'the legacy original is never touched');
  assert.deepEqual(fs.readFileSync(w.c.userPath), w.c.userBytes, 'the user ledger is never touched');

  // The source-level undo with the old claim expectation is also blocked.
  const undoItem = applied.items.find((item) => item.unitId === w.C_UNIT);
  const directUndo = await w.c.service.undoClaimLegacyAgent({
    workspaceId: w.c.wsId, ownerId: FISH_A, expected: undoItem.after, batchId: applied.batchId,
  });
  assert.equal(directUndo.ok, false);
  assert.equal(directUndo.code, 'edited-after-claim');
  assert.deepEqual(fs.readFileSync(targetPath), targetBytes);

  // A wrong batch id cannot undo the copy even when the target is unchanged.
  const w2 = await buildWorld(t);
  const p2 = await w2.service.preview({ target: { individualId: FISH_A }, units: [w2.C_UNIT] });
  const a2 = await w2.service.apply({ previewId: p2.previewId, confirmationToken: p2.confirmationToken, confirm: true });
  assert.equal(a2.ok, true, JSON.stringify(a2));
  const item2 = a2.items.find((item) => item.unitId === w2.C_UNIT);
  const wrongBatch = await w2.c.service.undoClaimLegacyAgent({
    workspaceId: w2.c.wsId, ownerId: FISH_A, expected: item2.after, batchId: 'lcb_other',
  });
  assert.equal(wrongBatch.ok, false);
  assert.equal(wrongBatch.code, 'ownership-not-from-claim');
  assert.equal(fs.existsSync(w2.c.targetPath(FISH_A)), true);
});
