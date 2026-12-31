import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createLegacyClaimService, LEGACY_CLAIM_EFFECTS } from '../src/host/legacy-claim-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import { createContinuityService } from '../src/host/continuity-service.js';

const WS = 'ws-w1';
const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const T0 = Date.parse('2026-12-20T10:00:00.000Z');
const ALL_AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };
const F1 = `F:${WS}:fd_l1`;
const F2 = `F:${WS}:fd_l2`;
const F_OWNED = `F:${WS}:fd_owned`;
const F_QUARANTINED = `F:${WS}:fd_quarantine`;
const B_UNIT = `B:${WS}`;

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJson(file, value) { fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`); }

function legacyEntry({ id, body, ownerId, audienceState = 'verified', workspaceId = WS, sessionId = 'sess-legacy' }) {
  const at = '2026-12-20T10:00:00.000Z';
  return {
    id, kind: 'diary', author: 'user', createdAt: at, updatedAt: at,
    occurredAt: '2026-12-19T09:00:00.000Z', workspaceId, sessionId,
    ...(ownerId ? { ownerId } : {}),
    source: { kind: 'manual' }, perspective: 'fact', body, audience: ['owner'], audienceState,
    parentId: null, derivedFrom: [], revision: 1,
    revisions: [{ revision: 1, at, body, perspective: 'fact', author: 'user', source: { kind: 'manual' }, audience: ['owner'] }],
  };
}

async function commitSleep(service, scope, action, input = {}) {
  const preview = await service.preview(scope, action, input);
  assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
  const applied = await service.apply(scope, preview.previewId, { confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
  return applied;
}

async function buildWorld(t, options = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-claim-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { t: options.t0 ?? T0 };
  const fPath = path.join(dir, 'f-diary.json');
  const bPath = path.join(dir, 'sleep-dream-state.json');
  const cPath = path.join(dir, 'continuity-state.json');
  const claimPath = path.join(dir, 'legacy-claim.json');
  const fEntries = [
    legacyEntry({ id: 'fd_l1', body: '旧日记一（保留原文）' }),
    legacyEntry({ id: 'fd_l2', body: '旧日记二（保留原文）' }),
    legacyEntry({ id: 'fd_owned', body: '已归属的旧日记', ownerId: FISH_A }),
    legacyEntry({ id: 'fd_quarantine', body: '已隔离旧日记', audienceState: 'quarantined' }),
  ];
  writeJson(fPath, { schemaVersion: 1, revision: 7, entries: fEntries, revokedAudiences: [], revocations: [], timedReviews: [], deletedIds: [] });
  const fDiary = createFDiaryService({ statePath: fPath, now: () => clock.t, ownerIsolation: true });

  let seq = 0;
  const legacySleep = createSleepDreamService({ statePath: bPath, now: () => clock.t, makeId: () => `bl-${++seq}` });
  const legacySleepScope = { workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner' };
  await commitSleep(legacySleep, legacySleepScope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commitSleep(legacySleep, legacySleepScope, 'save-dream', { text: 'W1-旧梦' });
  const sleepDream = createSleepDreamService({
    statePath: bPath, now: () => clock.t, makeId: () => `bw-${++seq}`, ownerIsolation: true, requireOwner: true,
  });

  const legacyContinuity = createContinuityService({ statePath: cPath, now: () => clock.t, appVersion: '4.11.0' });
  const baselinePreview = await legacyContinuity.previewBaseline({
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', individualLabel: '旧档案',
    sourceGroups: [], authorize: ALL_AUTH,
    manualItems: [{
      group: 'persona', key: 'legacy', label: '旧人设条目', text: 'W1 旧基线文本（原样保留）',
      sampleKind: 'verbatim', subject: 'agent', audience: ['owner'], occurredAt: '2026-12-01T00:00:00.000Z',
    }],
    timelineEnabled: true, timeline: [{ label: 'W1 旧时间线', at: '2026-12-02T00:00:00.000Z', subject: 'user', source: 'manual' }],
  });
  assert.equal(baselinePreview.ok, true, JSON.stringify(baselinePreview));
  const baseline = await legacyContinuity.applyBaseline({ previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true });
  assert.equal(baseline.ok, true, JSON.stringify(baseline));
  const snapshotPreview = await legacyContinuity.previewSnapshot({ workspaceId: WS, baselineId: baseline.baselineId, includeCopies: true, title: 'W1 旧快照' });
  assert.equal(snapshotPreview.ok, true, JSON.stringify(snapshotPreview));
  const snapshot = await legacyContinuity.applySnapshot({ previewId: snapshotPreview.previewId, confirmationToken: snapshotPreview.confirmationToken, confirm: true });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  const continuity = createContinuityService({ statePath: cPath, now: () => clock.t, appVersion: '4.11.0', ownerIsolation: true });

  const catalog = {
    ok: true, directoryRevision: 5,
    individuals: [
      { individualId: FISH_A, label: '甲鱼', status: 'active', workspaceId: WS },
      { individualId: FISH_B, label: '乙鱼', status: 'active', workspaceId: WS },
    ],
    channels: [
      { channelId: 'ch_a', individualId: FISH_A, workspaceId: WS, sessionId: 'sess-fish-a', status: 'active', revision: 3 },
      { channelId: 'ch_b', individualId: FISH_B, workspaceId: WS, sessionId: 'sess-fish-b', status: 'active', revision: 1 },
    ],
    views: [],
  };
  const consoleViews = { catalog: async () => catalog };
  const world = {
    dir, clock, catalog, consoleViews, paths: { fPath, bPath, cPath, claimPath },
    deps: { fDiary, sleepDream, continuity },
    legacyContinuity, legacySleep,
    baselineId: baseline.baselineId, snapshotId: snapshot.snapshotId,
    C_SNAPSHOT: `continuity:snapshot:${snapshot.snapshotId}`,
    C_BASELINE: `continuity:baseline:${baseline.baselineId}`,
  };
  world.createService = () => createLegacyClaimService({
    dataRoot: dir, now: () => clock.t, consoleViews, ...world.deps,
  });
  world.service = world.createService();
  return world;
}
function fileSnapshot(world) {
  return {
    f: fs.readFileSync(world.paths.fPath, 'utf8'),
    b: fs.readFileSync(world.paths.bPath, 'utf8'),
    c: fs.readFileSync(world.paths.cPath, 'utf8'),
    claim: fs.existsSync(world.paths.claimPath) ? fs.readFileSync(world.paths.claimPath, 'utf8') : null,
  };
}
test('W1 claim: five sources report four states, H/C are unsupported, and candidates/details carry field and time mappings', async (t) => {
  const w = await buildWorld(t);
  const sources = await w.service.sources();
  assert.equal(sources.ok, true, JSON.stringify(sources));
  const bySource = Object.fromEntries(sources.sources.map((row) => [row.source, row]));
  for (const key of ['H', 'F', 'B', 'C', 'continuity']) assert.ok(bySource[key], `${key} row exists`);
  assert.equal(bySource.H.state, 'unsupported');
  assert.equal(bySource.H.code, 'source-unsupported');
  assert.equal(bySource.H.message, '暂不支持');
  assert.equal(bySource.C.state, 'unsupported');
  assert.equal(bySource.C.message, '暂不支持');
  assert.equal(bySource.F.state, 'available');
  assert.equal(bySource.F.count, 3, 'two ownerless entries plus the quarantined one');
  assert.equal(bySource.F.claimableCount, 2);
  assert.equal(bySource.B.state, 'available');
  assert.equal(bySource.B.count, 1);
  assert.equal(bySource.continuity.state, 'available');
  assert.equal(bySource.continuity.count, 3, 'snapshot, baseline and the unowned individual read-only row');
  assert.equal(bySource.continuity.claimableCount, 2);
  assert.deepEqual(bySource.F.label, { zh: 'F 日记', en: 'F diary' });
  assert.equal(bySource.F.module, 'F');

  const listed = await w.service.candidates({});
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.candidates.length, 7);
  const f1 = listed.candidates.find((row) => row.unitId === F1);
  assert.equal(f1.claimable, true);
  assert.equal(f1.ownerStatus, 'ownerless');
  assert.equal(f1.oldTime.field, 'occurredAt');
  assert.equal(f1.oldTime.value, '2026-12-19T09:00:00.000Z');
  assert.deepEqual(f1.originalAudience, ['owner']);
  assert.deepEqual(f1.effects, LEGACY_CLAIM_EFFECTS);
  assert.equal(f1.deferred, false);
  assert.equal(f1.expected.revision, 1);
  assert.equal(f1.expected.digest.length, 64);
  assert.equal(f1.effects.ownershipOnly, true);
  assert.equal(f1.effects.authorizationGranted, false);
  assert.equal(f1.effects.audienceChanged, false);
  assert.equal(f1.effects.tasksChanged, false);
  assert.equal(f1.effects.autoInject, false);
  const quarantined = listed.candidates.find((row) => row.unitId === F_QUARANTINED);
  assert.equal(quarantined.claimable, false);
  assert.equal(quarantined.reason, 'not-verified');
  const bRow = listed.candidates.find((row) => row.unitId === B_UNIT);
  assert.equal(bRow.source, 'B');
  assert.equal(bRow.oldTime.field, 'workspace.createdAtUtcMs');
  assert.deepEqual(bRow.originalAudience, ['owner']);
  const snapRow = listed.candidates.find((row) => row.unitId === w.C_SNAPSHOT);
  assert.equal(snapRow.unitKind, 'snapshot');
  assert.equal(snapRow.claimable, true);
  assert.equal(snapRow.workspaceId, WS);

  const filtered = await w.service.candidates({ source: 'F' });
  assert.equal(filtered.candidates.length, 3);
  assert.equal(filtered.candidates.every((row) => row.source === 'F'), true);
  const byModule = await w.service.candidates({ module: 'continuity' });
  assert.equal(byModule.candidates.length, 3);
  const byOwnerStatus = await w.service.candidates({ ownerStatus: 'ownerless' });
  assert.equal(byOwnerStatus.candidates.length, 6, 'two claimable and one quarantined F entry, B, snapshot and baseline');
  const byTime = await w.service.candidates({ oldTimeFrom: '2026-12-20T00:00:00.000Z' });
  assert.equal(byTime.candidates.some((row) => row.source === 'F'), false, 'F entries carry their own old occurredAt');
  assert.equal(byTime.candidates.some((row) => row.source === 'B'), true);
  const byUnsupported = await w.service.candidates({ source: 'H' });
  assert.equal(byUnsupported.ok, true);
  assert.equal(byUnsupported.candidates.length, 0);
  assert.equal(byUnsupported.sources.find((row) => row.source === 'H').state, 'unsupported');
  const invalidSource = await w.service.candidates({ source: 'Z' });
  assert.equal(invalidSource.ok, false);
  assert.equal(invalidSource.code, 'invalid-source');

  const detail = await w.service.detail({ unitId: F1 });
  assert.equal(detail.ok, true, JSON.stringify(detail));
  assert.equal(detail.detail.record.id, 'fd_l1');
  assert.equal(detail.detail.record.body, '旧日记一（保留原文）');
  assert.equal(detail.detail.body, '旧日记一（保留原文）');
  assert.deepEqual(detail.detail.originalAudience, ['owner']);
  assert.equal(detail.detail.fieldMapping.who.status, 'missing', 'a missing who is never fabricated');
  assert.equal(detail.detail.fieldMapping.origin.status, 'missing');
  assert.equal(detail.detail.fieldMapping.pinned.status, 'missing');
  assert.equal(detail.detail.fieldMapping.occurredAt.status, 'preserved');
  assert.equal(detail.detail.fieldMapping.ownerId.status, 'converted');
  assert.equal(detail.detail.timeMapping.claimTimeIsNotEventTime, true);
  assert.match(detail.detail.timeMapping.note, /认领时间/);
  assert.deepEqual(detail.detail.effects, LEGACY_CLAIM_EFFECTS);
  assert.match(detail.detail.undoLimits.note, /撤销/);
  assert.equal(detail.unit.expected.digest, f1.expected.digest);

  const bDetail = await w.service.detail({ unitId: B_UNIT });
  assert.equal(bDetail.ok, true, JSON.stringify(bDetail));
  assert.equal(bDetail.detail.record.workspaceId, WS);
  assert.equal(bDetail.detail.fieldMapping.pinned.status, 'missing');
  assert.equal(bDetail.detail.fieldMapping.ownerId.status, 'converted');
  assert.equal(bDetail.detail.fieldMapping.sessions.status, 'preserved');
  const cDetail = await w.service.detail({ unitId: w.C_SNAPSHOT });
  assert.equal(cDetail.ok, true, JSON.stringify(cDetail));
  assert.equal(cDetail.detail.fieldMapping.personaOwnerId.status, 'converted');
  assert.equal(cDetail.detail.fieldMapping.who.status, 'missing');
  assert.equal(cDetail.detail.originalAudience.includes('owner'), true);

  const ownedDetail = await w.service.detail({ unitId: F_OWNED });
  assert.equal(ownedDetail.ok, false);
  assert.equal(ownedDetail.code, 'already-owned');
  assert.equal(ownedDetail.ownerId, FISH_A);
  const missingDetail = await w.service.detail({ unitId: `F:${WS}:fd_missing` });
  assert.equal(missingDetail.ok, false);
  assert.equal(missingDetail.code, 'unit-not-found');
  const unsupportedDetail = await w.service.detail({ unitId: `H:${WS}:hm_1` });
  assert.equal(unsupportedDetail.ok, false);
  assert.equal(unsupportedDetail.code, 'source-unsupported');
});

test('W1 claim: no-ownerless, load-failed, unavailable and corrupted state are classified without throwing', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-claim-states-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { t: T0 };
  const emptyF = createFDiaryService({ statePath: path.join(dir, 'f-diary.json'), now: () => clock.t, ownerIsolation: true });
  const emptyB = createSleepDreamService({ statePath: path.join(dir, 'sleep-dream-state.json'), now: () => clock.t, ownerIsolation: true });
  const emptyC = createContinuityService({ statePath: path.join(dir, 'continuity-state.json'), now: () => clock.t, ownerIsolation: true });
  const empty = createLegacyClaimService({ dataRoot: dir, now: () => clock.t, fDiary: emptyF, sleepDream: emptyB, continuity: emptyC });
  const emptySources = await empty.sources();
  const stateOf = (result, source) => result.sources.find((row) => row.source === source).state;
  assert.equal(stateOf(emptySources, 'F'), 'no-ownerless');
  assert.equal(stateOf(emptySources, 'B'), 'no-ownerless');
  assert.equal(stateOf(emptySources, 'continuity'), 'no-ownerless');
  assert.equal(stateOf(emptySources, 'H'), 'unsupported');
  assert.equal(stateOf(emptySources, 'C'), 'unsupported');

  // Corrupted F state file: the F service loads with a durable error → load-failed.
  const badDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-claim-bad-'));
  t.after(() => fsp.rm(badDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(badDir, 'f-diary.json'), '{bad json');
  const badF = createFDiaryService({ statePath: path.join(badDir, 'f-diary.json'), now: () => clock.t, ownerIsolation: true });
  const corrupt = createLegacyClaimService({ dataRoot: badDir, now: () => clock.t, fDiary: badF });
  const corruptSources = await corrupt.sources();
  assert.equal(corruptSources.ok, true, JSON.stringify(corruptSources));
  assert.equal(stateOf(corruptSources, 'F'), 'load-failed');
  assert.equal(corruptSources.sources.find((row) => row.source === 'F').code, 'f-diary-state-invalid');
  assert.equal(stateOf(corruptSources, 'B'), 'unsupported', 'a missing dependency is unsupported, not an error');

  // A source whose read method throws is reported as unavailable.
  const throwingContinuity = {
    ownerlessUnits: () => { throw new Error('boom'); },
    claimOwnerlessUnit: async () => ({ ok: false, code: 'unused' }),
    undoClaimOwnerlessUnit: async () => ({ ok: false, code: 'unused' }),
  };
  const throwDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-claim-throw-'));
  t.after(() => fsp.rm(throwDir, { recursive: true, force: true }));
  const throwing = createLegacyClaimService({ dataRoot: throwDir, now: () => clock.t, continuity: throwingContinuity });
  const throwSources = await throwing.sources();
  assert.equal(throwSources.sources.find((row) => row.source === 'continuity').state, 'unavailable');
  assert.equal(throwSources.sources.find((row) => row.source === 'continuity').code, 'source-scan-failed');

  // Unsupported source rows never throw when asked for candidates or details.
  const unsupportedList = await throwing.candidates({ source: 'H' });
  assert.equal(unsupportedList.ok, true, JSON.stringify(unsupportedList));
  assert.equal(unsupportedList.candidates.length, 0);
  const unsupportedPreview = await throwing.preview({ target: { individualId: FISH_A }, units: [`F:${WS}:x`] });
  assert.equal(unsupportedPreview.ok, false);
  assert.ok(['directory-unavailable', 'invalid-target'].includes(unsupportedPreview.code), JSON.stringify(unsupportedPreview));

  // A corrupted legacy-claim.json fails closed without touching any source.
  writeJson(path.join(throwDir, 'legacy-claim.json'), { schemaVersion: 99, revision: 'x' });
  const corruptClaim = createLegacyClaimService({ dataRoot: throwDir, now: () => clock.t, continuity: throwingContinuity });
  const refused = await corruptClaim.sources();
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'legacy-claim-state-invalid');
});

test('W1 claim: preview then apply claims one F entry, only ownership changes, operationId replay is idempotent', async (t) => {
  const w = await buildWorld(t);
  const before = readJson(w.paths.fPath);
  const beforeEntry = before.entries.find((entry) => entry.id === 'fd_l1');
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.match(preview.previewId, /^lcp_/);
  assert.equal(typeof preview.confirmationToken, 'string');
  assert.equal(preview.expiresAtUtcMs, T0 + 10 * 60 * 1000);
  assert.equal(preview.directoryRevision, 5);
  assert.equal(preview.target.individualId, FISH_A);
  assert.equal(preview.target.status, 'active');
  assert.equal(preview.target.hasChannel, false);
  assert.equal(preview.applyAllowed, true);
  assert.equal(preview.claimableCount, 1);
  const item = preview.items[0];
  assert.equal(item.unitId, F1);
  assert.equal(item.status, 'claimable');
  assert.equal(item.claimable, true);
  assert.equal(item.reason, null);
  assert.deepEqual(item.effects, LEGACY_CLAIM_EFFECTS);
  assert.deepEqual(item.originalAudience, ['owner']);
  assert.equal(item.fieldMapping.occurredAt.status, 'preserved');
  assert.equal(item.timeMapping.claimTimeIsNotEventTime, true);
  assert.equal(typeof item.undoLimits.blockedReasons.includes('edited-after-claim'), 'boolean');
  assert.equal(preview.preview.units[0].unitId, F1);
  assert.equal(fs.existsSync(w.paths.claimPath), false, 'preview writes nothing to disk');

  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-1', confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.applied, true);
  assert.equal(applied.counts.claimed, 1);
  assert.equal(applied.counts.conflict, 0);
  assert.equal(applied.items[0].status, 'claimed');
  assert.equal(applied.items[0].action, 'claim');
  assert.equal(applied.items[0].expected.revision, 1);
  assert.equal(applied.items[0].sourcePreserved, true);
  assert.equal(typeof applied.items[0].claimedAtUtcMs, 'number');
  assert.ok(applied.batchId);
  assert.deepEqual(applied.effects, LEGACY_CLAIM_EFFECTS);

  const afterF = readJson(w.paths.fPath);
  assert.equal(afterF.schemaVersion, 2);
  const afterEntry = afterF.entries.find((entry) => entry.id === 'fd_l1');
  assert.equal(afterEntry.ownerId, FISH_A);
  assert.equal(afterEntry.body, beforeEntry.body);
  assert.equal(afterEntry.occurredAt, beforeEntry.occurredAt);
  assert.equal(afterEntry.createdAt, beforeEntry.createdAt);
  assert.equal(afterEntry.updatedAt, beforeEntry.updatedAt);
  assert.deepEqual(afterEntry.audience, beforeEntry.audience);
  assert.deepEqual(afterEntry.source, beforeEntry.source);
  assert.equal(afterEntry.revision, beforeEntry.revision + 1);
  const claimRevision = afterEntry.revisions.at(-1);
  assert.equal(claimRevision.kind, 'owner-claim');
  assert.equal(claimRevision.batchId, applied.batchId);
  assert.equal(afterEntry.occurredAt, '2026-12-19T09:00:00.000Z', 'claim time never becomes the event time');
  assert.equal(afterEntry.locked, undefined);
  // Other entries and other sources are untouched.
  for (const id of ['fd_l2', 'fd_owned', 'fd_quarantine']) {
    assert.deepEqual(afterF.entries.find((entry) => entry.id === id), before.entries.find((entry) => entry.id === id));
  }
  assert.equal(readJson(w.paths.bPath).schemaVersion, 1, 'B state is untouched by an F-only claim');

  const claimState = readJson(w.paths.claimPath);
  assert.equal(claimState.schemaVersion, 1);
  assert.ok(claimState.revision >= 1);
  assert.equal(claimState.batches.length, 1);
  const batch = claimState.batches[0];
  assert.equal(batch.batchId, applied.batchId);
  assert.equal(batch.status, 'applied');
  assert.equal(batch.target.individualId, FISH_A);
  assert.equal(batch.directoryRevision, 5);
  assert.equal(batch.items[0].unitId, F1);
  assert.equal(batch.items[0].action, 'claim');
  assert.equal(batch.items[0].status, 'claimed');
  assert.deepEqual(batch.items[0].expected, { revision: 1, digest: preview.items[0].expected.digest });
  assert.ok(batch.items[0].result);
  assert.equal(batch.items[0].after.revision, 2);
  assert.equal(claimState.operations['op-1'].method, 'apply');
  assert.equal(claimState.targetLocks[F1].batchId, applied.batchId);
  assert.equal(claimState.targetLocks[F1].ownerId, FISH_A);

  // Replaying the same operationId returns the stored result and writes nothing.
  const bytesAfter = fs.readFileSync(w.paths.claimPath, 'utf8');
  const fBytesAfter = fs.readFileSync(w.paths.fPath, 'utf8');
  const replay = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-1', confirm: true });
  assert.equal(replay.ok, true, JSON.stringify(replay));
  assert.equal(replay.idempotent, true);
  assert.equal(replay.batchId, applied.batchId);
  assert.equal(fs.readFileSync(w.paths.claimPath, 'utf8'), bytesAfter);
  assert.equal(fs.readFileSync(w.paths.fPath, 'utf8'), fBytesAfter);
  // The consumed preview cannot be applied again with a new operationId.
  const again = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-2', confirm: true });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'preview-not-found');

  const batches = await w.service.batches();
  assert.equal(batches.ok, true, JSON.stringify(batches));
  assert.equal(batches.batches.length, 1);
  assert.equal(batches.batches[0].batchId, applied.batchId);
  assert.equal(batches.batches[0].status, 'applied');
  assert.equal(batches.batches[0].counts.claimed, 1);
});

test('W1 claim: defer persists across restart; a batch across F/B/continuity claims all three and clears deferred marks', async (t) => {
  const w = await buildWorld(t);
  const fBefore = fs.readFileSync(w.paths.fPath, 'utf8');
  const deferred = await w.service.defer({ unitIds: [F2, B_UNIT], target: { individualId: FISH_A } });
  assert.equal(deferred.ok, true, JSON.stringify(deferred));
  assert.equal(deferred.added, 2);
  assert.equal(fs.readFileSync(w.paths.fPath, 'utf8'), fBefore, 'defer never touches business data');

  // Restart the claim service: the deferred marks are still there.
  w.service = w.createService();
  const candidatesAfterRestart = await w.service.candidates({});
  assert.equal(candidatesAfterRestart.candidates.find((row) => row.unitId === F2).deferred, true);
  assert.equal(candidatesAfterRestart.candidates.find((row) => row.unitId === B_UNIT).deferred, true);
  assert.equal(candidatesAfterRestart.candidates.find((row) => row.unitId === F1).deferred, false);
  const repeated = await w.service.defer({ unitIds: [F2] });
  assert.equal(repeated.added, 0, 'defer is idempotent');

  const preview = await w.service.preview({ target: { individualId: FISH_B }, units: [F2, B_UNIT, w.C_SNAPSHOT] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 3);
  for (const row of preview.items) assert.equal(row.status, 'claimable', `${row.unitId}: ${row.reason}`);
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-batch', confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.counts.claimed, 3);
  assert.equal(applied.items.every((row) => row.status === 'claimed'), true);

  const fAfter = readJson(w.paths.fPath);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l2').ownerId, FISH_B);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l1').ownerId, undefined, 'unselected F entry stays ownerless');
  const bAfter = readJson(w.paths.bPath);
  assert.equal(bAfter.schemaVersion, 2);
  const bWorkspace = bAfter.workspaces.find((row) => row.workspaceId === WS && row.ownerId === FISH_B);
  assert.ok(bWorkspace, 'B workspace is attributed to the target fish');
  assert.equal(bWorkspace.dreams[0].text, 'W1-旧梦');
  const cAfter = readJson(w.paths.cPath);
  assert.equal(cAfter.schemaVersion, 2);
  const snapshotRecord = cAfter.snapshots.find((row) => row.snapshotId === w.snapshotId);
  assert.equal(snapshotRecord.personaOwnerId, FISH_B);
  assert.equal(snapshotRecord.items.every((entry) => entry.personaOwnerId === FISH_B), true);
  assert.equal(snapshotRecord.items.every((entry) => !entry.item || entry.item.personaOwnerId === FISH_B), true);
  assert.equal(snapshotRecord.timeline.every((line) => line.personaOwnerId === FISH_B), true);
  assert.equal(cAfter.baselines[0].personaOwnerId ?? null, null, 'unselected baseline stays ownerless');

  const claimState = readJson(w.paths.claimPath);
  assert.deepEqual(claimState.deferred, [], 'claiming a deferred unit clears its mark');
  assert.equal(Object.keys(claimState.targetLocks).length, 3);

  const batches = await w.service.batches();
  assert.equal(batches.batches[0].items.length, 3);
  assert.equal(batches.batches[0].status, 'applied');
});

test('W1 claim: owned, quarantined and mixed-owner units are skipped with explanations; conflicts at apply time do not fake success', async (t) => {
  const w = await buildWorld(t);
  // Make the baseline mixed-owner after the fixture was built.
  const cRaw = readJson(w.paths.cPath);
  cRaw.baselines[0].items[0].personaOwnerId = FISH_A;
  writeJson(w.paths.cPath, cRaw);

  const preview = await w.service.preview({ target: { individualId: FISH_B }, units: [F_OWNED, F_QUARANTINED, w.C_BASELINE, F1] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.applyAllowed, true);
  assert.equal(preview.claimableCount, 1);
  assert.equal(preview.conflictCount, 3);
  assert.equal(preview.skipCount, 0);
  const rowOf = (unitId) => preview.items.find((row) => row.unitId === unitId);
  assert.equal(rowOf(F_OWNED).status, 'conflict');
  assert.equal(rowOf(F_OWNED).reason, 'already-owned');
  assert.equal(rowOf(F_OWNED).claimable, false);
  assert.equal(rowOf(F_QUARANTINED).status, 'conflict');
  assert.equal(rowOf(F_QUARANTINED).reason, 'not-verified');
  assert.equal(rowOf(w.C_BASELINE).status, 'conflict');
  assert.equal(rowOf(w.C_BASELINE).reason, 'mixed-owner');
  assert.equal(rowOf(w.C_BASELINE).claimable, false);
  assert.equal(rowOf(F1).status, 'claimable');

  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-conflicts', confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'partial');
  assert.equal(applied.counts.claimed, 1);
  assert.equal(applied.counts.conflict, 3);
  assert.equal(applied.counts.skipped, 0);
  const appliedOf = (unitId) => applied.items.find((row) => row.unitId === unitId);
  assert.equal(appliedOf(F_OWNED).status, 'conflict');
  assert.equal(appliedOf(F_OWNED).reason, 'already-owned');
  assert.equal(appliedOf(F1).status, 'claimed');
  // Conflicted units are not modified; the claimed one is.
  const fAfter = readJson(w.paths.fPath);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_owned').ownerId, FISH_A);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_quarantine').audienceState, 'quarantined');
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l1').ownerId, FISH_B);
  const cAfter = readJson(w.paths.cPath);
  assert.equal(cAfter.baselines[0].personaOwnerId ?? null, null);
  assert.equal(cAfter.baselines[0].items[0].personaOwnerId, FISH_A, 'a mixed-owner baseline is never rewritten');

  // A preview with no claimable unit records nothing and refuses to apply.
  const allConflict = await w.service.preview({ target: { individualId: FISH_B }, units: [F_OWNED] });
  assert.equal(allConflict.ok, true, JSON.stringify(allConflict));
  assert.equal(allConflict.applyAllowed, false);
  assert.equal(allConflict.claimableCount, 0);
  const claimBytes = fs.readFileSync(w.paths.claimPath, 'utf8');
  const claimRevisionBefore = readJson(w.paths.claimPath).revision;
  const refused = await w.service.apply({ previewId: allConflict.previewId, confirmationToken: allConflict.confirmationToken, confirm: true });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'no-claimable-units');
  assert.equal(readJson(w.paths.claimPath).revision, claimRevisionBefore, 'refused apply writes nothing');
  assert.equal(fs.readFileSync(w.paths.claimPath, 'utf8'), claimBytes);

  // Apply-time conflict: a unit previewed as claimable is claimed by another fish before apply.
  const preview2 = await w.service.preview({ target: { individualId: FISH_A }, units: [F2] });
  assert.equal(preview2.ok, true, JSON.stringify(preview2));
  const expected2 = preview2.items[0].expected;
  const otherClaim = w.deps.fDiary.claimOwnerless({ workspaceId: WS, ownerId: FISH_B, ids: ['fd_l2'], expected: { fd_l2: expected2 } });
  assert.equal(otherClaim.ok, true, JSON.stringify(otherClaim));
  const applied2 = await w.service.apply({ previewId: preview2.previewId, confirmationToken: preview2.confirmationToken, confirm: true });
  assert.equal(applied2.ok, false, 'the only claimable unit changed into a conflict, so nothing is claimable');
  assert.equal(applied2.code, 'no-claimable-units');
  assert.equal(readJson(w.paths.fPath).entries.find((entry) => entry.id === 'fd_l2').ownerId, FISH_B);
});

test('W1 claim: target, binding, directory, record and preview-validity checks refuse with zero writes', async (t) => {
  const w = await buildWorld(t);
  const baseBytes = fileSnapshot(w);

  // Preview-time target checks.
  const missingTarget = await w.service.preview({ target: { individualId: `fish_${'f'.repeat(32)}` }, units: [F1] });
  assert.equal(missingTarget.ok, false);
  assert.equal(missingTarget.code, 'individual-missing');
  const archivedTarget = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  assert.equal(archivedTarget.ok, true, JSON.stringify(archivedTarget));
  const staleChannel = await w.service.preview({
    target: { individualId: FISH_A, workspaceId: WS, sessionId: 'sess-fish-a', channelRevision: 2 }, units: [F1],
  });
  assert.equal(staleChannel.ok, false);
  assert.equal(staleChannel.code, 'binding-changed');
  const notBound = await w.service.preview({ target: { individualId: FISH_A, workspaceId: WS, sessionId: 'sess-unbound' }, units: [F1] });
  assert.equal(notBound.ok, false);
  assert.equal(notBound.code, 'channel-not-found');
  assert.deepEqual(fileSnapshot(w), baseBytes, 'preview refusals write nothing');

  // (a) Fish removed from the directory after preview.
  const p1 = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  w.catalog.individuals = w.catalog.individuals.filter((row) => row.individualId !== FISH_A);
  const a1 = await w.service.apply({ previewId: p1.previewId, confirmationToken: p1.confirmationToken, confirm: true });
  assert.equal(a1.ok, false);
  assert.equal(a1.code, 'individual-missing');
  assert.equal(a1.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), baseBytes);
  w.catalog.individuals.push({ individualId: FISH_A, label: '甲鱼', status: 'active', workspaceId: WS });

  // (b) Fish archived after preview.
  const p2 = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  w.catalog.individuals.find((row) => row.individualId === FISH_A).status = 'archived';
  const a2 = await w.service.apply({ previewId: p2.previewId, confirmationToken: p2.confirmationToken, confirm: true });
  assert.equal(a2.ok, false);
  assert.equal(a2.code, 'individual-archived');
  assert.equal(a2.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), baseBytes);
  w.catalog.individuals.find((row) => row.individualId === FISH_A).status = 'active';

  // (c) Channel binding revision changes after preview.
  const p3 = await w.service.preview({
    target: { individualId: FISH_A, workspaceId: WS, sessionId: 'sess-fish-a', channelKey: `${WS}|sess-fish-a` }, units: [F1],
  });
  assert.equal(p3.ok, true, JSON.stringify(p3));
  assert.equal(p3.target.channelRevision, 3);
  assert.equal(p3.target.channelKey, `${WS}|sess-fish-a`);
  w.catalog.channels.find((row) => row.channelId === 'ch_a').revision = 4;
  const a3 = await w.service.apply({ previewId: p3.previewId, confirmationToken: p3.confirmationToken, confirm: true });
  assert.equal(a3.ok, false);
  assert.equal(a3.code, 'binding-changed');
  assert.equal(a3.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), baseBytes);
  w.catalog.channels.find((row) => row.channelId === 'ch_a').revision = 3;

  // (d) Directory revision changes after preview.
  const p4 = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  w.catalog.directoryRevision = 6;
  const a4 = await w.service.apply({ previewId: p4.previewId, confirmationToken: p4.confirmationToken, confirm: true });
  assert.equal(a4.ok, false);
  assert.equal(a4.code, 'directory-changed');
  assert.equal(a4.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), baseBytes);
  w.catalog.directoryRevision = 5;

  // (e) The continuity snapshot is modified after preview → record-changed.
  const p5 = await w.service.preview({ target: { individualId: FISH_A }, units: [w.C_SNAPSHOT] });
  assert.equal(p5.ok, true, JSON.stringify(p5));
  const cEdited = readJson(w.paths.cPath);
  cEdited.snapshots[0].title = '预览后被改过的快照标题';
  writeJson(w.paths.cPath, cEdited);
  const editedBytes = fileSnapshot(w);
  const a5 = await w.service.apply({ previewId: p5.previewId, confirmationToken: p5.confirmationToken, confirm: true });
  assert.equal(a5.ok, false);
  assert.equal(a5.code, 'record-changed');
  assert.equal(a5.unitId, w.C_SNAPSHOT);
  assert.equal(a5.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), editedBytes, 'record-changed writes no evidence file and no business data');
  assert.equal(readJson(w.paths.cPath).snapshots[0].personaOwnerId ?? null, null);

  // A caller-supplied expected value that no longer matches is reported per unit at preview time.
  const staleExpected = await w.service.preview({
    target: { individualId: FISH_A }, units: [F1], expected: { [F1]: { revision: 99, digest: 'stale' } },
  });
  assert.equal(staleExpected.ok, true, JSON.stringify(staleExpected));
  assert.equal(staleExpected.items[0].status, 'conflict');
  assert.equal(staleExpected.items[0].reason, 'record-changed');
  assert.equal(staleExpected.items[0].requiresRepreview, true);
  assert.equal(staleExpected.applyAllowed, false);

  // (f) Preview expiry: the preview disappears and no business data is written.
  const p6 = await w.service.preview({ target: { individualId: FISH_A }, units: [F1] });
  assert.equal(p6.ok, true);
  const beforeExpiry = fileSnapshot(w);
  w.clock.t = T0 + 10 * 60 * 1000 + 1;
  const a6 = await w.service.apply({ previewId: p6.previewId, confirmationToken: p6.confirmationToken, confirm: true });
  assert.equal(a6.ok, false);
  assert.equal(a6.code, 'preview-expired');
  assert.equal(a6.requiresRepreview, true);
  assert.deepEqual(fileSnapshot(w), beforeExpiry);
  const a6again = await w.service.apply({ previewId: p6.previewId, confirmationToken: p6.confirmationToken, confirm: true });
  assert.equal(a6again.code, 'preview-not-found');
  w.clock.t = T0;

  // (g) Missing confirmation and wrong token are refused without writes.
  const p7 = await w.service.preview({ target: { individualId: FISH_B }, units: [F1] });
  const noConfirm = await w.service.apply({ previewId: p7.previewId, confirmationToken: p7.confirmationToken });
  assert.equal(noConfirm.code, 'confirmation-required');
  const wrongToken = await w.service.apply({ previewId: p7.previewId, confirmationToken: 'wrong', confirm: true });
  assert.equal(wrongToken.code, 'confirmation-token-invalid');
  assert.equal(fs.existsSync(w.paths.claimPath), false, 'no batch was recorded for refused applies');
});

test('W1 claim: an interrupted batch is reported after restart and retry finishes only unfinished steps', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [F1, F2] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, operationId: 'op-original', confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  const batchId = applied.batchId;

  // Simulate a crash after the first unit was written and the second was not:
  // reset fd_l2 in the F file and the batch in legacy-claim.json, then restart both services.
  const fRaw = readJson(w.paths.fPath);
  const fd2 = fRaw.entries.find((entry) => entry.id === 'fd_l2');
  delete fd2.ownerId;
  fd2.revision = 1;
  fd2.revisions = fd2.revisions.slice(0, 1);
  fRaw.revision = 7;
  writeJson(w.paths.fPath, fRaw);
  w.deps.fDiary = createFDiaryService({ statePath: w.paths.fPath, now: () => w.clock.t, ownerIsolation: true });

  const claimRaw = readJson(w.paths.claimPath);
  const batch = claimRaw.batches.find((row) => row.batchId === batchId);
  batch.status = 'applying';
  const item2 = batch.items.find((row) => row.unitId === F2);
  item2.status = 'pending';
  item2.result = null;
  item2.after = null;
  item2.claimedAt = null;
  item2.claimedAtUtcMs = null;
  item2.attempts = 0;
  item2.error = null;
  delete claimRaw.operations['op-original'];
  delete claimRaw.targetLocks[F2];
  writeJson(w.paths.claimPath, claimRaw);

  w.service = w.createService();
  const listed = await w.service.batches({});
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.batches[0].batchId, batchId);
  assert.equal(listed.batches[0].status, 'interrupted', 'a restart reports an applying batch as interrupted');
  assert.equal(listed.batches[0].items.find((row) => row.unitId === F1).status, 'claimed');
  assert.equal(listed.batches[0].items.find((row) => row.unitId === F2).status, 'pending');
  assert.equal(readJson(w.paths.claimPath).batches[0].status, 'interrupted', 'the interruption is persisted by batches()');
  const f1RevisionBeforeRetry = readJson(w.paths.fPath).entries.find((entry) => entry.id === 'fd_l1').revision;

  const retried = await w.service.retry({ batchId, confirm: true, operationId: 'op-retry' });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(retried.status, 'applied');
  assert.equal(retried.counts.claimed, 2);
  const fAfter = readJson(w.paths.fPath);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l1').revision, f1RevisionBeforeRetry, 'the already-claimed unit is not written twice');
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l2').ownerId, FISH_A);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l2').revision, 2);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l2').revisions.filter((entry) => entry.kind === 'owner-claim').length, 1);
  assert.equal(readJson(w.paths.claimPath).batches[0].status, 'applied');
  const replay = await w.service.retry({ batchId, confirm: true, operationId: 'op-retry' });
  assert.equal(replay.idempotent, true);
  assert.equal(replay.batchId, batchId);
  const notRetryable = await w.service.retry({ batchId, confirm: true });
  assert.equal(notRetryable.ok, false);
  assert.equal(notRetryable.code, 'batch-not-retryable');
  const missingBatch = await w.service.retry({ batchId: 'lcb_missing', confirm: true });
  assert.equal(missingBatch.ok, false);
  assert.equal(missingBatch.code, 'batch-not-found');
});

test('W1 claim: retry recovers a unit whose claim was persisted before the interruption without writing it again', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [F1, F2] });
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const batchId = applied.batchId;

  // Reset fd_l2 to ownerless, restart the F service, then claim it directly as
  // if the source write had succeeded before the crash that left the batch
  // item in "attempting".
  const fRaw = readJson(w.paths.fPath);
  const fd2 = fRaw.entries.find((entry) => entry.id === 'fd_l2');
  delete fd2.ownerId;
  fd2.revision = 1;
  fd2.revisions = fd2.revisions.slice(0, 1);
  fRaw.revision = 7;
  writeJson(w.paths.fPath, fRaw);
  w.deps.fDiary = createFDiaryService({ statePath: w.paths.fPath, now: () => w.clock.t, ownerIsolation: true });

  const claimRaw = readJson(w.paths.claimPath);
  const batch = claimRaw.batches.find((row) => row.batchId === batchId);
  const item2 = batch.items.find((row) => row.unitId === F2);
  const expected2 = { revision: 1, digest: item2.expected.digest };
  batch.status = 'applying';
  item2.status = 'attempting';
  item2.result = null;
  item2.after = null;
  item2.claimedAt = null;
  item2.claimedAtUtcMs = null;
  item2.attempts = 1;
  item2.error = null;
  claimRaw.operations = {};
  delete claimRaw.targetLocks[F2];
  writeJson(w.paths.claimPath, claimRaw);
  const sourceClaim = w.deps.fDiary.claimOwnerless({ workspaceId: WS, ownerId: FISH_A, ids: ['fd_l2'], expected: { fd_l2: expected2 }, actor: 'owner', batchId });
  assert.equal(sourceClaim.ok, true, JSON.stringify(sourceClaim));
  assert.equal(readJson(w.paths.fPath).entries.find((entry) => entry.id === 'fd_l2').revision, 2);

  w.service = w.createService();
  const retried = await w.service.retry({ batchId, confirm: true });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(retried.status, 'applied');
  const fAfter = readJson(w.paths.fPath);
  const fd2After = fAfter.entries.find((entry) => entry.id === 'fd_l2');
  assert.equal(fd2After.ownerId, FISH_A);
  assert.equal(fd2After.revision, 2, 'retry recovers the already-written claim instead of writing it again');
  assert.equal(fd2After.revisions.filter((entry) => entry.kind === 'owner-claim').length, 1);
  const batchItem = retried.items.find((row) => row.unitId === F2);
  assert.equal(batchItem.status, 'claimed');
  assert.equal(batchItem.result.recovered, true);
});

test('W1 claim: undo reverts only this batch, blocks after later edits, and a stale undo preview is refused', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [F1, F2] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const batchId = applied.batchId;

  // Independent edit of fd_l1 after the claim (fish scope, normal F flow).
  const revisePreview = w.deps.fDiary.previewAction('revise', {
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', ownerId: FISH_A,
    id: 'fd_l1', perspective: 'fact', body: '认领后的独立编辑',
  });
  assert.equal(revisePreview.ok, true, JSON.stringify(revisePreview));
  const revised = w.deps.fDiary.applyPreview({ previewId: revisePreview.previewId, confirmationToken: revisePreview.confirmationToken, confirm: true });
  assert.equal(revised.ok, true, JSON.stringify(revised));

  const undoPreview = await w.service.undoPreview({ batchId });
  assert.equal(undoPreview.ok, true, JSON.stringify(undoPreview));
  assert.match(undoPreview.undoPreviewId, /^lcu_/);
  assert.equal(typeof undoPreview.undoConfirmationToken, 'string');
  assert.equal(undoPreview.deletableCount, 1);
  assert.equal(undoPreview.blockedCount, 1);
  const undoRow = (unitId) => undoPreview.items.find((row) => row.unitId === unitId);
  assert.equal(undoRow(F1).status, 'blocked');
  assert.equal(undoRow(F1).reason, 'edited-after-claim');
  assert.equal(undoRow(F2).status, 'deletable');
  assert.equal((await w.service.batches()).batches[0].status, 'undo-previewed');

  const undone = await w.service.undoApply({
    batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true, operationId: 'op-undo',
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.status, 'partially-undone');
  assert.equal(undone.undoneCount, 1);
  assert.equal(undone.blockedCount, 1);
  assert.equal(undone.items.find((row) => row.unitId === F1).status, 'blocked');
  assert.equal(undone.items.find((row) => row.unitId === F2).status, 'undone');
  const fAfter = readJson(w.paths.fPath);
  const fd1 = fAfter.entries.find((entry) => entry.id === 'fd_l1');
  const fd2 = fAfter.entries.find((entry) => entry.id === 'fd_l2');
  assert.equal(fd1.ownerId, FISH_A, 'the edited entry keeps its ownership');
  assert.equal(fd1.body, '认领后的独立编辑', 'the independent edit is preserved');
  assert.equal(fd2.ownerId, null);
  assert.equal(fd2.body, '旧日记二（保留原文）');
  assert.equal(fd2.revisions.at(-1).kind, 'owner-claim-undo');
  assert.equal(fd2.revisions.at(-1).batchId, batchId);
  assert.equal(fAfter.entries.find((entry) => entry.id === 'fd_l2').revision, 3);
  const batches = await w.service.batches();
  assert.equal(batches.batches[0].status, 'partially-undone');
  assert.equal(batches.batches[0].undo.undoneCount, 1);
  assert.equal(readJson(w.paths.claimPath).targetLocks[F1].batchId, batchId, 'the blocked unit keeps its lock');
  assert.equal(readJson(w.paths.claimPath).targetLocks[F2], undefined, 'the undone unit releases its lock');
  const replay = await w.service.undoApply({
    batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true, operationId: 'op-undo',
  });
  assert.equal(replay.idempotent, true);
  assert.equal(replay.status, 'partially-undone');

  // Stale undo preview: edit after undoPreview but before undoApply → zero writes.
  const w2 = await buildWorld(t);
  const p2 = await w2.service.preview({ target: { individualId: FISH_B }, units: [F1, F2] });
  const a2 = await w2.service.apply({ previewId: p2.previewId, confirmationToken: p2.confirmationToken, confirm: true });
  const u2 = await w2.service.undoPreview({ batchId: a2.batchId });
  assert.equal(u2.ok, true, JSON.stringify(u2));
  assert.equal(u2.deletableCount, 2);
  const edit2 = w2.deps.fDiary.previewAction('revise', {
    workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', ownerId: FISH_B,
    id: 'fd_l1', perspective: 'fact', body: '撤销预览后的独立编辑',
  });
  const edit2Applied = w2.deps.fDiary.applyPreview({ previewId: edit2.previewId, confirmationToken: edit2.confirmationToken, confirm: true });
  assert.equal(edit2Applied.ok, true, JSON.stringify(edit2Applied));
  const bytesBefore = fs.readFileSync(w2.paths.fPath, 'utf8');
  const stale = await w2.service.undoApply({
    batchId: a2.batchId, undoPreviewId: u2.undoPreviewId,
    undoConfirmationToken: u2.undoConfirmationToken, confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'undo-preview-stale');
  assert.equal(stale.requiresRepreview, true);
  assert.equal(fs.readFileSync(w2.paths.fPath, 'utf8'), bytesBefore, 'a stale undo preview writes nothing');
  assert.equal(readJson(w2.paths.fPath).entries.find((entry) => entry.id === 'fd_l2').ownerId, FISH_B);
  // A fresh undo preview now blocks the edited entry and undoes the other.
  const u2b = await w2.service.undoPreview({ batchId: a2.batchId });
  assert.equal(u2b.ok, true, JSON.stringify(u2b));
  assert.equal(u2b.deletableCount, 1);
  assert.equal(u2b.items.find((row) => row.unitId === F1).reason, 'edited-after-claim');
  const undo2 = await w2.service.undoApply({
    batchId: a2.batchId, undoPreviewId: u2b.undoPreviewId,
    undoConfirmationToken: u2b.undoConfirmationToken, confirm: true,
  });
  assert.equal(undo2.ok, true, JSON.stringify(undo2));
  assert.equal(undo2.status, 'partially-undone');
  assert.equal(readJson(w2.paths.fPath).entries.find((entry) => entry.id === 'fd_l2').ownerId, null);
  assert.equal(readJson(w2.paths.fPath).entries.find((entry) => entry.id === 'fd_l1').ownerId, FISH_B);
});

test('W1 claim: after a claim, later B or continuity writes block undo and are preserved', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [B_UNIT, w.C_BASELINE] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 2);
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  const batchId = applied.batchId;

  // Independent B write by the target fish.
  const scopeA = { workspaceId: WS, sessionId: 'sess-fish-a', contextAudience: 'owner', ownerId: FISH_A };
  await commitSleep(w.deps.sleepDream, scopeA, 'save-dream', { text: '认领后新增的梦' });
  // Independent edit of the claimed baseline (withdrawing its item).
  const baselineItemId = readJson(w.paths.cPath).baselines.find((row) => row.id === w.baselineId).items[0].id;
  const editPreview = await w.legacyContinuity.previewItemAction({
    workspaceId: WS, baselineId: w.baselineId, itemId: baselineItemId, action: 'withdraw',
  });
  assert.equal(editPreview.ok, true, JSON.stringify(editPreview));
  const edited = await w.legacyContinuity.applyItemAction({ previewId: editPreview.previewId, confirmationToken: editPreview.confirmationToken, confirm: true });
  assert.equal(edited.ok, true, JSON.stringify(edited));

  const undoPreview = await w.service.undoPreview({ batchId });
  assert.equal(undoPreview.ok, false);
  assert.equal(undoPreview.code, 'no-reversible-items');
  const rowOf = (unitId) => undoPreview.items.find((row) => row.unitId === unitId);
  assert.equal(rowOf(B_UNIT).status, 'blocked');
  assert.equal(rowOf(B_UNIT).reason, 'edited-after-claim');
  assert.equal(rowOf(w.C_BASELINE).status, 'blocked');
  assert.equal(rowOf(w.C_BASELINE).reason, 'edited-after-claim');
  // Nothing was reverted and the later writes are preserved.
  const bState = readJson(w.paths.bPath);
  const bWorkspace = bState.workspaces.find((row) => row.workspaceId === WS && row.ownerId === FISH_A);
  assert.ok(bWorkspace);
  assert.equal(bWorkspace.dreams.map((dream) => dream.text).includes('认领后新增的梦'), true);
  assert.equal(bWorkspace.dreams.map((dream) => dream.text).includes('W1-旧梦'), true);
  const cState = readJson(w.paths.cPath);
  const baselineState = cState.baselines.find((row) => row.id === w.baselineId);
  assert.equal(baselineState.personaOwnerId, FISH_A);
  assert.equal(baselineState.items[0].status, 'withdrawn', 'the independent continuity edit is preserved');
  assert.equal((await w.service.batches()).batches[0].status, 'applied', 'a refused undo preview leaves the batch status untouched');
});

test('W1 claim: two continuity units in one batch are both claimed and undone, each checked by its own unit identity', async (t) => {
  const w = await buildWorld(t);
  const preview = await w.service.preview({ target: { individualId: FISH_A }, units: [w.C_SNAPSHOT, w.C_BASELINE] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 2);
  const applied = await w.service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.counts.claimed, 2);
  const before = readJson(w.paths.cPath);
  const snapshotBefore = before.snapshots.find((row) => row.snapshotId === w.snapshotId);
  const baselineBefore = before.baselines.find((row) => row.id === w.baselineId);
  assert.equal(snapshotBefore.personaOwnerId, FISH_A);
  assert.equal(baselineBefore.personaOwnerId, FISH_A);
  assert.equal(baselineBefore.items.every((item) => item.personaOwnerId === FISH_A), true);

  const undoPreview = await w.service.undoPreview({ batchId: applied.batchId });
  assert.equal(undoPreview.ok, true, JSON.stringify(undoPreview));
  assert.equal(undoPreview.deletableCount, 2);
  const undone = await w.service.undoApply({
    batchId: applied.batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true,
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.status, 'undone');
  assert.equal(undone.undoneCount, 2);
  const after = readJson(w.paths.cPath);
  const snapshotAfter = after.snapshots.find((row) => row.snapshotId === w.snapshotId);
  const baselineAfter = after.baselines.find((row) => row.id === w.baselineId);
  assert.equal((snapshotAfter.personaOwnerId ?? null), null);
  assert.equal((baselineAfter.personaOwnerId ?? null), null);
  assert.equal(baselineAfter.items.every((item) => !('personaOwnerId' in item)), true);
  assert.deepEqual(
    snapshotAfter.items.map((entry) => ({ sourceItemId: entry.sourceItemId, carryMode: entry.carryMode })),
    snapshotBefore.items.map((entry) => ({ sourceItemId: entry.sourceItemId, carryMode: entry.carryMode })),
  );
  assert.equal(after.baselines.length, 1);
  assert.equal((await w.service.batches()).batches[0].status, 'undone');
});

test('W1 claim: phase-two H/C interfaces are called through their documented contract when present, and stay unsupported when incomplete', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w1-claim-hc-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { t: T0 };
  // Minimal stand-ins implementing the contract documented in legacy-claim-service.js.
  const hRows = new Map([['hm_1', { id: 'hm_1', workspaceId: WS, ownerId: null, revisionToken: 'rt1', contentHash: 'h1', text: 'H 旧记忆' }]]);
  const hMemory = {
    ownerlessCandidates({ workspaceId } = {}) {
      const rows = [...hRows.values()];
      return {
        ok: true,
        items: rows.filter((row) => !row.ownerId && (!workspaceId || row.workspaceId === workspaceId)).map((row) => ({
          id: row.id, workspaceId: row.workspaceId,
          expected: { revisionToken: row.revisionToken, contentHash: row.contentHash },
          claimable: true, title: `H 记忆 ${row.id}`, summary: row.text,
          oldTime: { field: 'createdAt', value: '2026-12-01T00:00:00.000Z' },
          createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
          audience: ['owner'], record: { id: row.id, text: row.text },
        })),
        owned: rows.filter((row) => row.ownerId).map((row) => ({
          id: row.id, workspaceId: row.workspaceId, ownerId: row.ownerId,
          revision: row.revisionToken, digest: row.contentHash, audienceState: 'verified',
        })),
      };
    },
    claimOwnerless({ ownerId, ids, expected }) {
      const row = hRows.get(ids[0]);
      if (!row) return { ok: false, code: 'not-found' };
      if (row.ownerId) return { ok: false, code: 'already-owned' };
      if (row.revisionToken !== expected[ids[0]].revisionToken) return { ok: false, code: 'record-changed' };
      row.ownerId = ownerId;
      row.revisionToken = 'rt2';
      return { ok: true, results: [{ id: row.id, ownerId, after: { revision: row.revisionToken, digest: row.contentHash } }] };
    },
    undoClaimOwnerless({ ownerId, ids }) {
      const row = hRows.get(ids[0]);
      if (!row) return { ok: false, code: 'deleted-after-claim' };
      if (row.ownerId !== ownerId) return { ok: false, code: 'owner-changed' };
      row.ownerId = null;
      row.revisionToken = 'rt3';
      return { ok: true, results: [{ id: row.id, ownerId: null }] };
    },
  };
  const cLedgers = new Map([[WS, { id: WS, revision: 'r1', ownerId: null, records: 2 }]]);
  const cMood = {
    legacyAgentView({ workspaceId }) {
      const row = cLedgers.get(workspaceId);
      if (!row) return { ok: false, code: 'legacy-agent-missing' };
      if (row.ownerId) {
        return {
          ok: true, claimable: false, reason: 'already-owned', ownerId: row.ownerId,
          expected: { revision: row.revision }, unit: { id: row.id, createdAt: '2026-12-01T00:00:00.000Z', records: row.records },
        };
      }
      return {
        ok: true, claimable: true, expected: { revision: row.revision },
        title: 'C 旧 Agent 账本', summary: `${row.records} 条记录`,
        unit: { id: row.id, createdAt: '2026-12-01T00:00:00.000Z', records: row.records },
      };
    },
    claimLegacyAgent({ workspaceId, ownerId, expected }) {
      const row = cLedgers.get(workspaceId);
      if (!row) return { ok: false, code: 'legacy-agent-missing' };
      if (row.ownerId) return { ok: false, code: 'already-owned' };
      if (row.revision !== expected.revision) return { ok: false, code: 'record-changed' };
      row.ownerId = ownerId;
      row.revision = 'r2';
      return { ok: true, after: { revision: row.revision } };
    },
    undoClaimLegacyAgent({ workspaceId, ownerId }) {
      const row = cLedgers.get(workspaceId);
      if (!row || row.ownerId !== ownerId) return { ok: false, code: 'owner-changed' };
      row.ownerId = null;
      row.revision = 'r3';
      return { ok: true };
    },
  };
  const catalog = {
    ok: true, directoryRevision: 1,
    individuals: [{ individualId: FISH_A, label: '甲鱼', status: 'active', workspaceId: WS }],
    channels: [], views: [],
  };
  const service = createLegacyClaimService({
    dataRoot: dir, now: () => clock.t, consoleViews: { catalog: async () => catalog }, hMemory, cMood,
  });
  const sources = await service.sources();
  assert.equal(sources.sources.find((row) => row.source === 'H').state, 'available');
  assert.equal(sources.sources.find((row) => row.source === 'H').count, 1);
  assert.equal(sources.sources.find((row) => row.source === 'C').state, 'available');
  assert.equal(sources.sources.find((row) => row.source === 'F').state, 'unsupported');
  assert.equal(sources.sources.find((row) => row.source === 'B').state, 'unsupported');
  assert.equal(sources.sources.find((row) => row.source === 'continuity').state, 'unsupported');

  const listed = await service.candidates({});
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.deepEqual(listed.candidates.map((row) => row.source).sort(), ['C', 'H']);
  const hRow = listed.candidates.find((row) => row.source === 'H');
  assert.equal(hRow.unitId, `H:${WS}:hm_1`);
  assert.deepEqual(hRow.expected, { revisionToken: 'rt1', contentHash: 'h1' });
  const cRow = listed.candidates.find((row) => row.source === 'C');
  assert.equal(cRow.unitId, `C:${WS}`);
  assert.equal(cRow.claimable, true);
  const hDetail = await service.detail({ unitId: hRow.unitId });
  assert.equal(hDetail.ok, true, JSON.stringify(hDetail));
  assert.equal(hDetail.detail.fieldMapping.ownerId.status, 'converted');
  assert.equal(hDetail.detail.fieldMapping.who.status, 'missing');

  const preview = await service.preview({ target: { individualId: FISH_A }, units: [hRow.unitId, cRow.unitId] });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.claimableCount, 2);
  const applied = await service.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.counts.claimed, 2);
  assert.equal(hRows.get('hm_1').ownerId, FISH_A);
  assert.equal(cLedgers.get(WS).ownerId, FISH_A);
  assert.equal(hRows.get('hm_1').revisionToken, 'rt2');
  assert.equal(cLedgers.get(WS).revision, 'r2');

  const undoPreview = await service.undoPreview({ batchId: applied.batchId });
  assert.equal(undoPreview.ok, true, JSON.stringify(undoPreview));
  assert.equal(undoPreview.deletableCount, 2);
  const undone = await service.undoApply({
    batchId: applied.batchId, undoPreviewId: undoPreview.undoPreviewId,
    undoConfirmationToken: undoPreview.undoConfirmationToken, confirm: true,
  });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.status, 'undone');
  assert.equal(hRows.get('hm_1').ownerId, null);
  assert.equal(cLedgers.get(WS).ownerId, null);

  // A dependency with only some of the methods is reported as unsupported, never thrown on.
  const partialH = createLegacyClaimService({
    dataRoot: dir, now: () => clock.t,
    consoleViews: { catalog: async () => catalog },
    hMemory: { ownerlessCandidates: hMemory.ownerlessCandidates.bind(hMemory) },
    cMood: { legacyAgentView: cMood.legacyAgentView.bind(cMood) },
  });
  const partialSources = await partialH.sources();
  assert.equal(partialSources.sources.find((row) => row.source === 'H').state, 'unsupported');
  assert.equal(partialSources.sources.find((row) => row.source === 'C').state, 'unsupported');
});
