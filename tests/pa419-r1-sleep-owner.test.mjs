import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import { createSoulheartBdeTools } from '../src/host/bde-tools.js';
import {
  SLEEP_DREAM_OWNED_EXPORT_VERSION, SLEEP_DREAM_OWNED_SCHEMA_VERSION,
  SLEEP_DREAM_EXPORT_FORMAT, SLEEP_DREAM_SCHEMA_VERSION,
  normalizeSleepDreamBundle, validateSleepDreamState,
} from '../src/core/sleep-dream.js';

const WS = 'ws-shared';
const FISH_A = 'fish-a';
const FISH_B = 'fish-b';
const T0 = Date.parse('2026-12-28T23:30:00+08:00');
const T_MORNING = Date.parse('2026-12-29T07:00:00+08:00');

const SCOPE_A = { workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner', ownerId: FISH_A };
const SCOPE_A2 = { workspaceId: WS, sessionId: 'sess-a2', contextAudience: 'owner', ownerId: FISH_A };
const SCOPE_B = { workspaceId: WS, sessionId: 'sess-b', contextAudience: 'owner', ownerId: FISH_B };
const REVIEW = { workspaceId: WS, sessionId: 'sess-owner', contextAudience: 'owner', ownerReview: true };

const ROUTINE = {
  status: 'valid',
  config: {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], updatedAt: '2026-12-01T00:00:00.000Z', revision: 'routine-rev-1',
  },
  revision: 'routine-rev-1',
};

function ownedOptions(extra = {}) {
  return { ownerIsolation: true, requireOwner: true, ...extra };
}

async function makeFixture(t, options = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r1-sleep-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { t: options.t0 ?? T0 };
  let sequence = 0;
  const statePath = path.join(dir, 'sleep-dream-state.json');
  function create(overrides = {}) {
    return createSleepDreamService({
      statePath,
      now: () => clock.t,
      makeId: () => `id-${++sequence}`,
      ...ownedOptions(),
      ...(options.service ?? {}),
      ...overrides,
    });
  }
  return { dir, statePath, clock, create, service: create(options.initial ?? {}) };
}

async function commit(service, scope, action, input = {}) {
  const preview = await service.preview(scope, action, input);
  assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
  const applied = await service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
  return { preview, applied };
}

async function readJson(file) {
  return JSON.parse(await fsp.readFile(file, 'utf8'));
}

test('R1-03: same-workspace fish keep sleep, settings, unresolved sleep, dreams and suppression independent', async (t) => {
  const f = await makeFixture(t);
  const service = f.service;

  // A sleeps, B is awake.
  const aStart = await commit(service, SCOPE_A, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(aStart.preview.ownerId, FISH_A);
  assert.equal(aStart.preview.scope.ownerId, FISH_A);
  const viewA = await service.view(SCOPE_A);
  assert.equal(viewA.currentSession.status, 'open');
  assert.equal(viewA.currentSession.originSessionId, 'sess-a');
  const viewB = await service.view(SCOPE_B);
  assert.equal(viewB.currentSession, null);
  assert.equal(viewB.sessions.length, 0);
  assert.equal(viewB.sleepTrackingEnabled, true);

  // B can start sleeping even though A has an unresolved sleep in the same workspace.
  const bStart = await commit(service, SCOPE_B, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(bStart.applied.result.existed, false);
  const bViewAfterStart = await service.view(SCOPE_B);
  assert.equal(bViewAfterStart.currentSession.status, 'open');
  assert.equal(bViewAfterStart.currentSession.id, bStart.applied.result.session.id);
  assert.notEqual(bViewAfterStart.currentSession.id, viewA.currentSession.id);

  // Dreams written under A never appear in B's history, card or export.
  await commit(service, SCOPE_A, 'save-dream', { text: 'FISH-A-DREAM-TEXT' });
  await commit(service, SCOPE_B, 'save-dream', { text: 'FISH-B-DREAM-TEXT' });
  const aDreams = await service.view(SCOPE_A);
  const bDreams = await service.view(SCOPE_B);
  assert.deepEqual(aDreams.dreams.map((dream) => dream.text), ['FISH-A-DREAM-TEXT']);
  assert.deepEqual(bDreams.dreams.map((dream) => dream.text), ['FISH-B-DREAM-TEXT']);
  assert.equal(JSON.stringify(bDreams).includes('FISH-A-DREAM-TEXT'), false);
  assert.equal(JSON.stringify(aDreams).includes('FISH-B-DREAM-TEXT'), false);
  assert.deepEqual(bViewAfterStart.sessions.map((session) => session.id), [bStart.applied.result.session.id]);
  assert.equal(JSON.stringify(bDreams).includes(viewA.currentSession.id), false, 'A sleep must not appear in B history');

  const exportA = service.exportScope(SCOPE_A);
  const exportB = service.exportScope(SCOPE_B);
  assert.equal(exportA.ok, true);
  assert.equal(exportA.bundle.workspaceId, WS);
  assert.equal(exportA.bundle.ownerId, FISH_A);
  assert.equal(exportA.bundle.schemaVersion, SLEEP_DREAM_OWNED_EXPORT_VERSION);
  assert.deepEqual(exportA.bundle.dreams.map((dream) => dream.text), ['FISH-A-DREAM-TEXT']);
  assert.equal(JSON.stringify(exportA.bundle).includes('FISH-B-DREAM-TEXT'), false);
  assert.deepEqual(exportB.bundle.dreams.map((dream) => dream.text), ['FISH-B-DREAM-TEXT']);
  assert.equal(JSON.stringify(exportB.bundle).includes('FISH-A-DREAM-TEXT'), false);

  // Per-fish settings: disabling A tracking never disables B.
  await commit(service, SCOPE_A, 'set-sleep-enabled', { enabled: false });
  const aDisabled = await service.view(SCOPE_A);
  const bStill = await service.view(SCOPE_B);
  assert.equal(aDisabled.sleepTrackingEnabled, false);
  assert.equal(aDisabled.sleepState.trackingEnabled, false);
  assert.equal(bStill.sleepTrackingEnabled, true);
  assert.equal(bStill.sleepState.trackingEnabled, true);

  // A unresolved sleep / suppression only affects A's life-side dream choice.
  const suppressA = await commit(service, SCOPE_A, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  assert.equal(suppressA.applied.result.directive.workspaceId, WS);
  const checkA = service.canRecordDream({ ...SCOPE_A, atUtcMs: T0 });
  const checkB = service.canRecordDream({ ...SCOPE_B, atUtcMs: T0 });
  assert.equal(checkA.allowed, false);
  assert.equal(checkA.reason, 'dream-suppressed-tonight');
  assert.equal(checkB.allowed, true, 'A suppression must never block B');
  const hookA = service.dreamRecordingAllowed({ ...SCOPE_A, atUtcMs: T0 });
  assert.deepEqual(hookA, checkA);

  // B wakes and starts again unaffected by A's still-open sleep.
  f.clock.t = T0 + 60_000;
  const bWake = await commit(service, SCOPE_B, 'wake-sleep', {});
  assert.equal(bWake.applied.result.session.status, 'closed');
  f.clock.t = T0 + 61_000;
  const bRestart = await commit(service, SCOPE_B, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(bRestart.applied.result.existed, false);
  const aStillOpen = await service.view(SCOPE_A);
  assert.equal(aStillOpen.currentSession.status, 'open');

  // After A ends its own sleep, its disabled tracking blocks only A's next start.
  f.clock.t = T0 + 62_000;
  const aWake = await commit(service, SCOPE_A, 'wake-sleep', {});
  assert.equal(aWake.applied.result.session.status, 'closed');
  const aBlocked = await service.preview(SCOPE_A, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(aBlocked.ok, false, 'A disabled its own tracking');
  assert.equal(aBlocked.code, 'sleep-tracking-disabled');
  assert.equal((await service.view(SCOPE_B)).currentSession.status, 'open', 'B keeps its own tracking and sleep');

  // B's view/actions never carry A's directive or actions.
  const bFinal = await service.view(SCOPE_B);
  assert.equal(bFinal.activeSuppressions.length, 0);
  assert.equal(JSON.stringify(bFinal).includes(suppressA.applied.result.directive.id), false);

  // Reviewer can see each fish separately, never a mixed workspace bucket.
  const reviewA = await service.view({ ...REVIEW, ownerId: FISH_A });
  const reviewB = await service.view({ ...REVIEW, ownerId: FISH_B });
  assert.equal(reviewA.currentSession, null);
  assert.equal(reviewA.sessions.length, 1);
  assert.equal(reviewA.sessions[0].status, 'closed');
  assert.equal(reviewA.dreams[0].text, 'FISH-A-DREAM-TEXT');
  assert.equal(reviewA.activeSuppressions.length, 1);
  assert.equal(reviewB.currentSession.status, 'open');
  assert.equal(reviewB.activeSuppressions.length, 0);
  assert.equal(reviewB.dreams[0].text, 'FISH-B-DREAM-TEXT');

  // Malformed owner ids fail closed instead of falling back to the workspace.
  const invalidOwner = await service.view({ ...SCOPE_A, ownerId: 42 });
  assert.equal(invalidOwner.ok, false);
  assert.equal(invalidOwner.code, 'invalid-owner');
  const noOwner = await service.view({ workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner' });
  assert.equal(noOwner.ok, false);
  assert.equal(noOwner.code, 'owner-required');
  const missingOwner = await service.view({ workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner', ownerId: '   ' });
  assert.equal(missingOwner.code, 'owner-required');
});

test('R1-03: a preview captured for one fish cannot be applied after switching to another fish (also import)', async (t) => {
  const f = await makeFixture(t);
  const service = f.service;

  const preview = await service.preview(SCOPE_A, 'save-dream', { text: 'SWITCH-PREVIEW-DREAM' });
  assert.equal(preview.ok, true);
  assert.equal(preview.scope.ownerId, FISH_A);

  const switched = await service.apply(SCOPE_B, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(switched.ok, false);
  assert.equal(switched.code, 'preview-scope-mismatch');
  const reviewApply = await service.apply(REVIEW, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(reviewApply.ok, false);
  assert.equal(reviewApply.code, 'legacy-ownerless-read-only');
  const cancelWrong = service.cancelPreview(SCOPE_B, preview.previewId);
  assert.equal(cancelWrong.ok, false);
  assert.equal(cancelWrong.code, 'preview-scope-mismatch');

  // Neither fish received the dream after the refused applies.
  assert.equal((await service.view(SCOPE_A)).dreams.length, 0);
  assert.equal((await service.view(SCOPE_B)).dreams.length, 0);

  // Same fish from its second conversation is still the same owner scope.
  const sameFish = await service.apply(SCOPE_A2, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(sameFish.ok, true, JSON.stringify(sameFish));
  const after = await service.view(SCOPE_A);
  assert.equal(after.dreams.length, 1);
  assert.equal(after.dreams[0].originSessionId, 'sess-a2', 'applying session becomes provenance');
  assert.equal((await service.view(SCOPE_B)).dreams.length, 0);

  // Import preview is likewise bound to the fish owner that made it.
  const bundle = service.exportScope(SCOPE_A).bundle;
  const fresh = await makeFixture(t);
  fresh.clock.t = T0 + 120_000;
  const importPreview = await fresh.service.previewImport(SCOPE_A, bundle);
  assert.equal(importPreview.ok, true, JSON.stringify(importPreview));
  const importSwitched = await fresh.service.applyImport(SCOPE_B, importPreview.previewId, {
    confirmationToken: importPreview.confirmationToken, confirm: true,
  });
  assert.equal(importSwitched.ok, false);
  assert.equal(importSwitched.code, 'preview-scope-mismatch');
  assert.equal((await fresh.service.view(SCOPE_B)).dreams.length, 0);
  assert.equal((await fresh.service.view(SCOPE_A)).dreams.length, 0);
  const importOk = await fresh.service.applyImport(SCOPE_A, importPreview.previewId, {
    confirmationToken: importPreview.confirmationToken, confirm: true,
  });
  assert.equal(importOk.ok, true, JSON.stringify(importOk));
  assert.equal((await fresh.service.view(SCOPE_A)).dreams.length, 1);
  assert.equal((await fresh.service.view(SCOPE_A)).dreams[0].originSessionId, 'sess-a2', 'import keeps original provenance');
  assert.equal((await fresh.service.view(SCOPE_B)).dreams.length, 0);
});

test('R1-03: a preview from an older channel generation is refused after same-fish rebind', async (t) => {
  const f = await makeFixture(t);
  const service = f.service;
  const oldGeneration = { ...SCOPE_A, ownerBindingRevision: 1 };
  const newGeneration = { ...SCOPE_A, ownerBindingRevision: 3 };

  const oldPreview = await service.preview(oldGeneration, 'save-dream', { text: 'OLD-GENERATION-DREAM' });
  assert.equal(oldPreview.ok, true, JSON.stringify(oldPreview));
  assert.equal(oldPreview.scope.ownerBindingRevision, 1);
  const staleApply = await service.apply(newGeneration, oldPreview.previewId, {
    confirmationToken: oldPreview.confirmationToken, confirm: true,
  });
  assert.equal(staleApply.ok, false);
  assert.equal(staleApply.code, 'binding-changed');
  assert.equal((await service.view(newGeneration)).dreams.length, 0);

  const currentPreview = await service.preview(newGeneration, 'save-dream', { text: 'CURRENT-GENERATION-DREAM' });
  assert.equal(currentPreview.ok, true, JSON.stringify(currentPreview));
  const oldApply = await service.apply(oldGeneration, currentPreview.previewId, {
    confirmationToken: currentPreview.confirmationToken, confirm: true,
  });
  assert.equal(oldApply.ok, false);
  assert.equal(oldApply.code, 'binding-changed');
  assert.equal((await service.view(newGeneration)).dreams.length, 0);

  const current = await service.preview(newGeneration, 'save-dream', { text: 'CURRENT-GENERATION-DREAM' });
  const applied = await service.apply(newGeneration, current.previewId, {
    confirmationToken: current.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal((await service.view(newGeneration)).dreams.length, 1);
});

test('R1-03: restart keeps fish workspaces separate and never re-opens per-fish state as shared', async (t) => {
  const f = await makeFixture(t);
  const first = f.service;
  await commit(first, SCOPE_A, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commit(first, SCOPE_A, 'save-dream', { text: 'A-RESTART-DREAM' });
  await commit(first, SCOPE_A, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  await commit(first, SCOPE_B, 'save-dream', { text: 'B-RESTART-DREAM' });

  f.clock.t = T0 + 30_000;
  // New instance with the Host-owned options.
  const second = f.create();
  assert.equal(second.ownerIsolation, true);
  const aView = await second.view(SCOPE_A);
  const bView = await second.view(SCOPE_B);
  assert.equal(aView.currentSession.status, 'needs-confirmation');
  assert.equal(aView.currentSession.needsConfirmation, true);
  assert.equal(aView.dreams[0].text, 'A-RESTART-DREAM');
  assert.equal(aView.activeSuppressions.length, 1);
  assert.equal(bView.currentSession, null);
  assert.deepEqual(bView.sessions, []);
  assert.equal(bView.dreams[0].text, 'B-RESTART-DREAM');
  assert.equal(bView.activeSuppressions.length, 0);
  assert.equal(JSON.stringify(bView).includes('A-RESTART-DREAM'), false);
  assert.equal(second.canRecordDream({ ...SCOPE_B, atUtcMs: T0 + 30_000 }).allowed, true);
  assert.equal(second.canRecordDream({ ...SCOPE_A, atUtcMs: T0 + 30_000 }).allowed, false);

  // Even a caller that forgets the options must not read this file as shared.
  const forgetful = f.create({ ownerIsolation: false, requireOwner: false });
  assert.equal(forgetful.ownerIsolation, true, 'persisted owner-aware state forces isolation');
  const forgetfulA = await forgetful.view(SCOPE_A);
  assert.equal(forgetfulA.dreams[0].text, 'A-RESTART-DREAM');
  assert.equal(JSON.stringify(await forgetful.view(SCOPE_B)).includes('A-RESTART-DREAM'), false);
  const noOwner = await forgetful.view({ workspaceId: WS, sessionId: 'sess-x', contextAudience: 'owner' });
  assert.equal(noOwner.ok, false);
  assert.equal(noOwner.code, 'owner-required');
  assert.equal(forgetful.canRecordDream({ workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner', atUtcMs: T0 }).allowed, false);

  const raw = await readJson(f.statePath);
  assert.equal(raw.schemaVersion, SLEEP_DREAM_OWNED_SCHEMA_VERSION);
  assert.deepEqual(raw.workspaces.map((workspace) => workspace.ownerId).sort(), [FISH_A, FISH_B]);
});

test('R1-03: legacy ownerless workspace stays untouched and never enters fish view, export, dream checks or unresolved sleep', async (t) => {
  const f = await makeFixture(t);
  // Build a genuine pre-R1 (enforcement off) state file: single workspace, no ownerId.
  const legacyPath = path.join(f.dir, 'legacy-state.json');
  const clock = { t: T0 };
  let sequence = 0;
  const legacy = createSleepDreamService({
    statePath: legacyPath, now: () => clock.t, makeId: () => `legacy-${++sequence}`,
  });
  const legacyScope = { workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner' };
  await commit(legacy, legacyScope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  await commit(legacy, legacyScope, 'save-dream', { text: 'LEGACY-DREAM-TEXT' });
  const legacySuppress = await commit(legacy, legacyScope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  const legacySetting = await commit(legacy, legacyScope, 'set-sleep-enabled', { enabled: false });
  const before = await readJson(legacyPath);
  assert.equal(before.schemaVersion, SLEEP_DREAM_SCHEMA_VERSION);
  assert.equal(Object.hasOwn(before.workspaces[0], 'ownerId'), false);
  assert.equal(before.workspaces[0].sessions[0].status, 'open');
  assert.equal(validateSleepDreamState(before).ok, true);

  // Host now enforces per-fish isolation.
  const service = createSleepDreamService({
    statePath: legacyPath, now: () => clock.t, makeId: () => `r1-${++sequence}`, ...ownedOptions(),
  });
  clock.t = T_MORNING;

  const aView = await service.view(SCOPE_A);
  assert.equal(aView.ok, true);
  assert.equal(aView.currentSession, null);
  assert.deepEqual(aView.sessions, []);
  assert.deepEqual(aView.dreams, []);
  assert.deepEqual(aView.directives, []);
  assert.deepEqual(aView.actions, []);
  assert.equal(aView.sleepTrackingEnabled, true, 'legacy disabled setting stays with the legacy bucket');
  const serializedA = JSON.stringify(aView);
  assert.equal(serializedA.includes('LEGACY-DREAM-TEXT'), false);
  assert.equal(serializedA.includes('sess-legacy'), false);
  const aExport = service.exportScope(SCOPE_A);
  assert.equal(aExport.ok, true);
  assert.equal(serializedA.includes(aExport.bundle.ownerId), true);
  assert.equal(JSON.stringify(aExport.bundle).includes('LEGACY-DREAM-TEXT'), false);
  assert.equal(aExport.bundle.sessions.length, 0);
  assert.equal(aExport.bundle.dreams.length, 0);

  // Legacy unresolved sleep/directive never blocks or satisfies a fish.
  const fishStart = await commit(service, SCOPE_A, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(fishStart.applied.ok, true, 'legacy open sleep must not block fish A');
  assert.notEqual(fishStart.applied.result.session.id, before.workspaces[0].sessions[0].id);
  const aCheck = service.canRecordDream({ ...SCOPE_A, atUtcMs: T_MORNING });
  assert.equal(aCheck.allowed, true, 'legacy suppression must not block fish A');
  const aVerifyLegacy = service.verify(SCOPE_A, before.workspaces[0].actions[0].actionId);
  assert.equal(aVerifyLegacy.ok, false);
  assert.equal(aVerifyLegacy.code, 'action-not-found');

  // Explicit owner review (ownerReview, no ownerId) is the only path to legacy data.
  const review = await service.view(REVIEW);
  assert.equal(review.ok, true);
  assert.equal(review.ownerReview, true);
  assert.equal(review.ownerId, null);
  assert.equal(review.currentSession.id, before.workspaces[0].sessions[0].id);
  assert.equal(review.currentSession.status, 'open');
  assert.equal(review.dreams[0].text, 'LEGACY-DREAM-TEXT');
  assert.equal(review.activeSuppressions.length, 1);
  assert.equal(review.sleepTrackingEnabled, false);
  // Reviewing a fish (ownerReview + ownerId) still addresses only that fish.
  const fishReview = await service.view({ ...REVIEW, ownerId: FISH_A });
  assert.equal(JSON.stringify(fishReview).includes('LEGACY-DREAM-TEXT'), false);
  assert.equal(fishReview.currentSession.id, fishStart.applied.result.session.id);

  // Legacy bucket is read-only under enforcement.
  const reviewWrite = await service.preview(REVIEW, 'save-dream', { text: 'NOPE' });
  assert.equal(reviewWrite.ok, false);
  assert.equal(reviewWrite.code, 'legacy-ownerless-read-only');
  const reviewUndo = await service.undo(REVIEW, legacySetting.applied.result.settings.updatedByActionId ?? before.workspaces[0].actions[0].actionId, { confirm: true });
  assert.equal(reviewUndo.ok, false);
  assert.equal(reviewUndo.code, 'legacy-ownerless-read-only');
  const reviewImport = await service.previewImport(REVIEW, service.exportScope(REVIEW).bundle);
  assert.equal(reviewImport.ok, false);
  assert.equal(reviewImport.code, 'legacy-ownerless-read-only');
  const legacyReviewExport = service.exportScope(REVIEW);
  assert.equal(legacyReviewExport.ok, true);
  assert.equal(legacyReviewExport.bundle.schemaVersion, SLEEP_DREAM_SCHEMA_VERSION);
  assert.equal(Object.hasOwn(legacyReviewExport.bundle, 'ownerId'), false);
  assert.equal(legacyReviewExport.bundle.dreams[0].text, 'LEGACY-DREAM-TEXT');

  // A legacy (ownerless) export bundle cannot be imported into a fish.
  const fishImport = await service.previewImport(SCOPE_A, legacyReviewExport.bundle);
  assert.equal(fishImport.ok, false);
  assert.equal(fishImport.code, 'import-ownerless-bundle');

  // Fish writes upgrade the file schema but leave the legacy workspace byte-for-byte equal.
  await commit(service, SCOPE_A, 'save-dream', { text: 'FISH-A-NEW-DREAM' });
  const after = await readJson(legacyPath);
  assert.equal(after.schemaVersion, SLEEP_DREAM_OWNED_SCHEMA_VERSION);
  assert.deepEqual(after.workspaces.find((workspace) => !workspace.ownerId), before.workspaces[0]);
  assert.equal(validateSleepDreamState(after).ok, true);
  const legacyAfter = after.workspaces.find((workspace) => !workspace.ownerId);
  assert.equal(legacyAfter.sessions[0].status, 'open', 'legacy open sleep stays untouched across R1 writes');
  const fishAfter = after.workspaces.find((workspace) => workspace.ownerId === FISH_A);
  assert.equal(fishAfter.dreams[0].text, 'FISH-A-NEW-DREAM');
  assert.equal(after.workspaces.some((workspace) => workspace.ownerId === FISH_B), false);

  // Restart: still isolated, legacy still reviewable and untouched.
  clock.t = T_MORNING + 60_000;
  const restarted = createSleepDreamService({
    statePath: legacyPath, now: () => clock.t, makeId: () => `r1r-${++sequence}`, ...ownedOptions(),
  });
  const restartedA = await restarted.view(SCOPE_A);
  assert.deepEqual(restartedA.dreams.map((dream) => dream.text), ['FISH-A-NEW-DREAM']);
  const restartedReview = await restarted.view(REVIEW);
  assert.equal(restartedReview.dreams[0].text, 'LEGACY-DREAM-TEXT');
  assert.equal(restartedReview.currentSession.id, before.workspaces[0].sessions[0].id);
  assert.equal(JSON.stringify(restartedA).includes('LEGACY-DREAM-TEXT'), false);
});

test('R1-03: cross-owner and ownerless imports are rejected; same-owner owned import works', async (t) => {
  const f = await makeFixture(t);
  const service = f.service;
  await commit(service, SCOPE_A, 'save-dream', { text: 'A-OWNED-IMPORT' });
  const exported = service.exportScope(SCOPE_A);
  assert.equal(exported.bundle.ownerId, FISH_A);
  assert.equal(exported.bundle.schemaVersion, SLEEP_DREAM_OWNED_EXPORT_VERSION);

  // Another fish in the same workspace cannot import A's bundle.
  const cross = await service.previewImport(SCOPE_B, exported.bundle);
  assert.equal(cross.ok, false);
  assert.equal(cross.code, 'import-owner-mismatch');
  assert.equal((await service.view(SCOPE_B)).dreams.length, 0);

  // An ownerless bundle (legacy export without ownerId) is never importable into a fish.
  const { ownerId: _dropped, ...unowned } = exported.bundle;
  const ownerless = await service.previewImport(SCOPE_A, { ...unowned, schemaVersion: 1 });
  assert.equal(ownerless.ok, false);
  assert.equal(ownerless.code, 'import-ownerless-bundle');

  // A v2 owned bundle must state its owner.
  const noOwnerV2 = await service.previewImport(SCOPE_A, exported.bundle.ownerId ? { ...exported.bundle, ownerId: undefined } : exported.bundle);
  assert.equal(noOwnerV2.ok, false);
  assert.equal(noOwnerV2.code, 'invalid-import-bundle');

  // Same owner can import into a fresh isolated store of the same workspace.
  const fresh = await makeFixture(t);
  fresh.clock.t = T0 + 120_000;
  const preview = await fresh.service.previewImport(SCOPE_A, exported.bundle);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.ownerId, FISH_A);
  assert.equal(preview.scope.ownerId, FISH_A);
  const applied = await fresh.service.applyImport(SCOPE_A, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.ownerId, FISH_A);
  const aView = await fresh.service.view(SCOPE_A);
  assert.deepEqual(aView.dreams.map((dream) => dream.text), ['A-OWNED-IMPORT']);
  assert.equal(aView.dreams[0].originSessionId, 'sess-a');
  assert.equal((await fresh.service.view(SCOPE_B)).dreams.length, 0);
  const raw = await readJson(fresh.statePath);
  assert.equal(raw.workspaces.length, 1);
  assert.equal(raw.workspaces[0].ownerId, FISH_A);
  assert.equal(raw.workspaces[0].actions[0].ownerId, FISH_A);
});

test('R1-03: user-shared routine settings keep their semantics and per-fish sleep settings never leak', async (t) => {
  const f = await makeFixture(t, {
    service: {
      readRoutine: async () => ROUTINE,
    },
  });
  const service = f.service;
  const aPreview = await service.preview(SCOPE_A, 'start-sleep', {});
  assert.equal(aPreview.ok, true, JSON.stringify(aPreview));
  assert.equal(aPreview.timeZone, 'Asia/Shanghai');
  assert.equal(aPreview.timeZoneSource, 'a-routine');
  const aApplied = await service.apply(SCOPE_A, aPreview.previewId, {
    confirmationToken: aPreview.confirmationToken, confirm: true,
  });
  assert.equal(aApplied.ok, true);

  const aView = await service.view(SCOPE_A);
  const bView = await service.view(SCOPE_B);
  assert.equal(aView.routineReference.status, 'valid');
  assert.equal(aView.routineReference.sleepAt, '23:00');
  assert.equal(bView.routineReference.sleepAt, '23:00', 'routine is user-shared');
  assert.equal(bView.routineReference.available, true);

  await commit(service, SCOPE_A, 'set-sleep-enabled', { enabled: false });
  assert.equal((await service.view(SCOPE_B)).sleepTrackingEnabled, true);
  const bPreview = await service.preview(SCOPE_B, 'start-sleep', {});
  assert.equal(bPreview.ok, true, JSON.stringify(bPreview));
  assert.equal(bPreview.timeZoneSource, 'a-routine');
  const bApplied = await service.apply(SCOPE_B, bPreview.previewId, {
    confirmationToken: bPreview.confirmationToken, confirm: true,
  });
  assert.equal(bApplied.ok, true, 'B keeps its own tracking setting');
});

test('R1-03: life-dream adapter entries must name the same fish; others are dropped and not copyable', async (t) => {
  const lifeDreams = [
    { id: 'life-a', ownerId: FISH_A, atUtcMs: T0 - 1000, createdAtUtcMs: T0 - 2000, text: 'LIFE-A-DREAM', simulated: true, basedOnTopic: 'a' },
    { id: 'life-b', ownerId: FISH_B, atUtcMs: T0 - 1000, createdAtUtcMs: T0 - 2000, text: 'LIFE-B-DREAM', simulated: true, basedOnTopic: 'b' },
    { id: 'life-legacy', atUtcMs: T0 - 1000, createdAtUtcMs: T0 - 2000, text: 'LIFE-LEGACY-DREAM', simulated: true, basedOnTopic: 'legacy' },
  ];
  const f = await makeFixture(t, {
    service: {
      readLifeDreams: async () => ({ ok: true, available: true, dreams: lifeDreams }),
    },
  });
  const service = f.service;
  const aView = await service.view(SCOPE_A);
  assert.equal(aView.lifeDreamsStatus.available, true);
  assert.deepEqual(aView.lifeDreams.map((dream) => dream.id), ['life-a']);
  assert.equal(aView.lifeDreamsStatus.skipped, 2);
  assert.equal(JSON.stringify(aView).includes('LIFE-B-DREAM'), false);
  assert.equal(JSON.stringify(aView).includes('LIFE-LEGACY-DREAM'), false);
  const bView = await service.view(SCOPE_B);
  assert.deepEqual(bView.lifeDreams.map((dream) => dream.id), ['life-b']);
  assert.equal(JSON.stringify(bView).includes('LIFE-A-DREAM'), false);
  const review = await service.view(REVIEW);
  assert.deepEqual(review.lifeDreams, []);
  assert.equal(review.lifeDreamsStatus.skipped, 3);

  // B's life dream cannot be copied into A's B store.
  const crossCopy = await service.preview(SCOPE_A, 'save-life-dream', { lifeDreamId: 'life-b' });
  assert.equal(crossCopy.ok, false);
  assert.equal(crossCopy.code, 'life-dream-not-found');
  const legacyCopy = await service.preview(SCOPE_A, 'save-life-dream', { lifeDreamId: 'life-legacy' });
  assert.equal(legacyCopy.ok, false);
  assert.equal(legacyCopy.code, 'life-dream-not-found');

  // A's own life dream copies only into A; B never sees it.
  const ownCopy = await commit(service, SCOPE_A, 'save-life-dream', { lifeDreamId: 'life-a' });
  assert.equal(ownCopy.applied.result.dream.text, 'LIFE-A-DREAM');
  assert.equal(ownCopy.applied.result.dream.source.id, 'life-a');
  const aAfter = await service.view(SCOPE_A);
  assert.equal(aAfter.savedDreams.length, 1);
  assert.equal(aAfter.savedDreams[0].text, 'LIFE-A-DREAM');
  assert.equal(aAfter.savedDreams[0].source.kind, 'life-simulated-dream');
  assert.equal((await service.view(SCOPE_B)).savedDreams.length, 0);
  assert.equal(JSON.stringify(service.exportScope(SCOPE_B).bundle).includes('LIFE-A-DREAM'), false);
});

test('R1-03: BDE agent tools resolve the fish owner from Host and fail closed when unbound', async () => {
  const calls = [];
  const makeTools = (overrides = {}) => createSoulheartBdeTools({
    dayPlan: {
      view: async (scope, options) => {
        calls.push(['dayplan.view', scope, options]);
        return { ok: true, plans: [], proposals: [], legacy: {} };
      },
      proposePlan: async (...args) => { calls.push(['dayplan.propose', ...args]); return { ok: true }; },
    },
    dateOccasion: {
      proposeEvent: async (...args) => { calls.push(['dates.propose', ...args]); return { ok: true }; },
    },
    moodWorkspaces: { forSession: async () => ({ id: WS }) },
    resolveOwner: async ({ workspaceId, sessionId }) => (
      workspaceId === WS && sessionId === 'sess-a'
        ? { ok: true, individualId: FISH_A }
        : { ok: false, code: 'owner-unbound' }
    ),
    requireOwner: true,
    ...overrides,
  });
  const byName = (tools) => Object.fromEntries(tools.definitions.map((tool) => [tool.name, tool]));
  const execA = { agent: { session: { id: 'sess-a' } } };
  const execUnbound = { agent: { session: { id: 'sess-x' } } };

  const tools = byName(makeTools());
  const listed = await tools.soulheart_dayplan_list.execute({ workspaceId: 'evil', ownerId: 'evil', ownerReview: true }, execA);
  assert.equal(listed.ok, true);
  const viewCall = calls.at(-1);
  assert.equal(viewCall[0], 'dayplan.view');
  assert.deepEqual(viewCall[1], { workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner', ownerId: FISH_A });
  assert.equal(Object.hasOwn(viewCall[1], 'ownerReview'), false);

  const proposed = await tools.soulheart_dayplan_propose.execute({
    action: 'pause-plan', planId: 'p1',
    input: { ownerId: 'evil', ownerReview: true, workspaceId: 'evil', confirm: true },
  }, execA);
  assert.equal(proposed.ok, true);
  const proposeCall = calls.at(-1);
  assert.equal(proposeCall[1].ownerId, FISH_A);
  assert.equal(Object.hasOwn(proposeCall[3].input, 'ownerId'), false);
  assert.equal(Object.hasOwn(proposeCall[3].input, 'ownerReview'), false);
  assert.equal(Object.hasOwn(proposeCall[3].input, 'workspaceId'), false);

  const anniversary = await tools.soulheart_anniversary_propose.execute({
    title: 'demo', subject: 'agent', startDate: '2026-11-25', startTimeZone: 'Asia/Shanghai',
    rule: { kind: 'monthly' }, ownerId: 'evil', ownerReview: true,
  }, execA);
  assert.equal(anniversary.ok, true);
  const dateCall = calls.at(-1);
  assert.equal(dateCall[1].ownerId, FISH_A);
  assert.equal(Object.hasOwn(dateCall[3], 'ownerId'), false);
  assert.equal(Object.hasOwn(dateCall[3], 'ownerReview'), false);

  const unbound = await tools.soulheart_dayplan_list.execute({}, execUnbound);
  assert.equal(unbound.ok, false);
  assert.equal(unbound.code, 'owner-unbound');
  const missingResolver = await byName(makeTools({ resolveOwner: null })).soulheart_dayplan_list.execute({}, execA);
  assert.equal(missingResolver.ok, false);
  assert.equal(missingResolver.code, 'owner-resolver-unavailable');
  const emptyOwner = await byName(makeTools({ resolveOwner: async () => ({ ok: true, individualId: '  ' }) }))
    .soulheart_dayplan_list.execute({}, execA);
  assert.equal(emptyOwner.ok, false);
  assert.equal(emptyOwner.code, 'owner-required');

  // Enforcement off keeps the legacy 4.13 fixture scope shape (no owner fields).
  const legacy = byName(makeTools({ resolveOwner: null, requireOwner: false }));
  const legacyListed = await legacy.soulheart_dayplan_list.execute({}, execA);
  assert.equal(legacyListed.ok, true);
  assert.deepEqual(calls.at(-1)[1], { workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner' });
});

test('R1-03: core state/bundle validation keys workspaces by (workspaceId, ownerId)', () => {
  const base = {
    format: SLEEP_DREAM_EXPORT_FORMAT, schemaVersion: SLEEP_DREAM_OWNED_EXPORT_VERSION,
    ownerId: FISH_A, workspaceId: WS, contextAudience: 'owner', exportedAtUtcMs: T0,
    sleepTrackingEnabled: true, settings: { sleepTrackingEnabled: true },
    sessions: [], dreams: [], directives: [],
  };
  assert.equal(normalizeSleepDreamBundle(base).ok, true);
  assert.equal(normalizeSleepDreamBundle({ ...base, ownerId: undefined }).ok, false, 'v2 bundle needs an owner');
  assert.equal(normalizeSleepDreamBundle({ ...base, schemaVersion: 1, ownerId: undefined }).ok, true, 'legacy bundle stays valid');
  assert.equal(normalizeSleepDreamBundle({ ...base, ownerId: 7 }).ok, false);
  assert.equal(normalizeSleepDreamBundle({ ...base, schemaVersion: 3 }).ok, false);

  const workspace = (ownerId) => ({
    workspaceId: WS, ...(ownerId ? { ownerId } : {}), contextAudience: 'owner',
    revision: 0, createdAtUtcMs: T0, updatedAtUtcMs: T0,
    settings: { sleepTrackingEnabled: true, updatedAtUtcMs: null, updatedByActionId: null },
    sessions: [], dreams: [], directives: [], actions: [],
  });
  const state = (workspaces) => ({ schemaVersion: SLEEP_DREAM_OWNED_SCHEMA_VERSION, revision: 0, workspaces });
  assert.equal(validateSleepDreamState(state([workspace(FISH_A), workspace(FISH_B)])).ok, true);
  assert.equal(validateSleepDreamState(state([workspace(null), workspace(FISH_A)])).ok, true);
  assert.equal(validateSleepDreamState(state([workspace(FISH_A), workspace(FISH_A)])).ok, false, 'duplicate fish key');
  assert.equal(validateSleepDreamState(state([workspace(null), workspace(null)])).ok, false, 'duplicate legacy key');
  assert.equal(validateSleepDreamState(state([workspace(FISH_A), workspace(null)])).ok, true);

  // A legacy (v1) workspace without ownerId remains valid for backward-compatible reads.
  assert.equal(validateSleepDreamState({ schemaVersion: SLEEP_DREAM_SCHEMA_VERSION, revision: 0, workspaces: [workspace(null)] }).ok, true);
  assert.equal(validateSleepDreamState({ schemaVersion: 3, revision: 0, workspaces: [] }).ok, false);

  // Workspace validation rejects an action credited to another fish.
  const crossed = workspace(FISH_A);
  crossed.actions.push({
    actionId: 'act-1', action: 'save-dream', ownerId: FISH_B,
    scope: { workspaceId: WS, sessionId: 'sess-a', contextAudience: 'owner' },
    workspaceId: WS, contextAudience: 'owner', originSessionId: 'sess-a',
    createdAtUtcMs: T0, appliedAtUtcMs: T0, status: 'applied',
    target: { type: 'dream', id: null }, beforeRevision: 0, afterRevision: 1,
    before: null, after: null, undo: { kind: 'none' }, result: null, undoneAtUtcMs: null,
  });
  assert.equal(validateSleepDreamState(state([crossed])).ok, false);
  crossed.actions[0].ownerId = FISH_A;
  assert.equal(validateSleepDreamState(state([crossed])).ok, true);
});
