import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { individualIdentityMigration } from '../src/host/individual-migration.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r2-d1-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function callApply(dir, rows, workingDirectory) {
  const { apply } = await import('../src/host/index.js');
  const previous = process.env.SOULHEART_CONFIG_FILE;
  process.env.SOULHEART_CONFIG_FILE = path.join(dir, 'settings.json');
  const cleanups = [];
  const registeredTools = [];
  const rpcRegistrations = [];
  const tools = { register(definition) { registeredTools.push(definition); return () => {}; } };
  const scope = { effect(callback) { const dispose = callback(); if (typeof dispose === 'function') cleanups.push(dispose); } };
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: workingDirectory };
      if (name === 'workspaceRegistry') return {
        list: () => rows,
        resolveByPath: async (target) => rows.find((row) => path.resolve(row.path) === path.resolve(target)),
        resolveBySession: (sessionId) => rows.find((row) => Array.isArray(row.sessionIds) && row.sessionIds.includes(sessionId)),
      };
      return undefined;
    },
    inject(names, callback) {
      return callback({
        ...scope,
        ...(names.includes('tools') ? { tools } : {}),
        ...(names.includes('connection') ? { connection: { fetch: { register(registration) { rpcRegistrations.push(registration); return () => {}; } } } } : {}),
      });
    },
    effect(callback) { const dispose = callback(); if (typeof dispose === 'function') cleanups.push(dispose); },
  };
  try {
    apply(ctx);
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `r2-d1-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    return {
      registeredTools, rpcRegistrations, call,
      disposeAll: async () => { for (const dispose of cleanups) await dispose(); },
    };
  } finally {
    if (previous === undefined) delete process.env.SOULHEART_CONFIG_FILE;
    else process.env.SOULHEART_CONFIG_FILE = previous;
  }
}

async function twoWorkspaceRows(dir) {
  const alphaDir = path.join(dir, 'alpha');
  const betaDir = path.join(dir, 'beta');
  await fsp.mkdir(alphaDir, { recursive: true });
  await fsp.mkdir(betaDir, { recursive: true });
  return {
    alphaDir, betaDir,
    rows: [
      { id: 'registry-r2d1-alpha', path: alphaDir, title: 'R2D1 甲工作区', sessionIds: ['r2d1-session-a'] },
      { id: 'registry-r2d1-beta', path: betaDir, title: 'R2D1 乙工作区', sessionIds: ['r2d1-session-b'] },
    ],
  };
}

async function createIndividual(call, label) {
  const preview = await call('console.createIndividualPreview', { label });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await call('console.createIndividualApply', {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied.individual.individualId;
}

async function bindChannel(call, individualId, target, reassign = false) {
  const preview = await call('console.bindChannelPreview', { individualId, target });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await call('console.bindChannelApply', {
    previewId: preview.previewId, ...(reassign ? { reassignConfirmed: true } : {}),
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function directoryOf(call) {
  const dir = await call('console.directory');
  assert.equal(dir.ok, true, JSON.stringify(dir));
  return dir;
}

function viewOf(dir, viewId) {
  const view = (dir.views ?? []).find((entry) => entry.viewId === viewId);
  assert.ok(view, `view ${viewId} missing from directory`);
  return view;
}

async function setupTwoFish(dir) {
  const { alphaDir, rows } = await twoWorkspaceRows(dir);
  const run = await callApply(dir, rows, alphaDir);
  const call = run.call;
  const status = await call('scope.status');
  const alpha = status.candidates.find((item) => item.workspaceName === 'R2D1 甲工作区');
  const beta = status.candidates.find((item) => item.workspaceName === 'R2D1 乙工作区');
  assert.ok(alpha && beta, JSON.stringify(status));
  const confirmed = await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' });
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  let snap = await call('snapshot', { consoleViews: true });
  const vA = snap.consoleContext.viewId;
  const fishA = await createIndividual(call, 'R2D1 甲鱼');
  await bindChannel(call, fishA, { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' });
  const fishB = await createIndividual(call, 'R2D1 乙鱼');
  await bindChannel(call, fishB, { workspaceId: beta.workspaceId, sessionId: 'r2d1-session-b' });
  let dirNow = await directoryOf(call);
  const addB = await call('console.addView', {
    target: { workspaceId: beta.workspaceId, sessionId: 'r2d1-session-b' },
    expectedDirectoryRevision: dirNow.directoryRevision,
  });
  assert.equal(addB.ok, true, JSON.stringify(addB));
  const vB = addB.view.viewId;
  dirNow = await directoryOf(call);
  const viewA = viewOf(dirNow, vA);
  const viewB = viewOf(dirNow, vB);
  assert.equal(viewA.fishId, fishA, 'the first view follows the channel binding of its session');
  assert.equal(viewB.fishId, fishB, 'B view is anchored to the fish bound to its session');
  assert.equal(viewA.targetRevision, 1);
  assert.equal(viewB.targetRevision, 1);
  return {
    run, call, alpha, beta, dirNow, viewA, viewB, vA, vB, fishA, fishB,
    scopeA: { ...snap.diaryContext, viewId: vA, viewRevision: viewA.targetRevision, contextAudience: 'owner' },
    scopeB: { workspaceId: beta.workspaceId, sessionId: 'r2d1-session-b', viewId: vB, viewRevision: viewB.targetRevision, contextAudience: 'owner' },
    selectionA: { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a', contextAudience: 'owner' },
    selectionB: { workspaceId: beta.workspaceId, sessionId: 'r2d1-session-b', contextAudience: 'owner' },
  };
}

const ALL_AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };

function markerItem(key, text) {
  return {
    group: 'expression', key, label: key, text, sampleKind: 'verbatim', subject: 'agent', audience: ['owner'],
  };
}

function viewContextOf(scope) {
  return { viewId: scope.viewId, viewRevision: scope.viewRevision };
}

async function saveBaseline(call, scope, label, marker) {
  const preview = await call('continuity.previewBaseline', {
    ...scope, individualLabel: label, authorize: ALL_AUTH,
    manualItems: [markerItem(`${marker}-key`, marker)],
  });
  assert.equal(preview.ok, true, `previewBaseline failed: ${JSON.stringify(preview)}`);
  assert.equal(preview.wrote, false);
  const applied = await call('continuity.applyBaseline', {
    ...viewContextOf(scope),
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, `applyBaseline failed: ${JSON.stringify(applied)}`);
  return applied;
}

test('R2 D1: a legal view reads its own fish archive even when workspace-selection revision differs from view.targetRevision; A/B stays isolated', async () => {
  await withTempDir(async (dir) => {
    const f = await setupTwoFish(dir);
    try {
      // A second explicit selection confirmation bumps workspace-selection.revision
      // while the already-created view keeps targetRevision = 1. This is the
      // exact R0/R1 failure condition (2027-01-02 synthetic QA runs).
      const confirmAgain = await f.call('scope.confirm', { workspaceId: f.alpha.workspaceId, sessionId: 'r2d1-session-a' });
      assert.equal(confirmAgain.ok, true, JSON.stringify(confirmAgain));
      const status = await f.call('scope.status');
      assert.equal(status.revision, 2);
      const dirNow = await directoryOf(f.call);
      assert.equal(viewOf(dirNow, f.vA).targetRevision, 1, 'view target revision is a separate counter');
      assert.equal(status.binding.sessionId, 'r2d1-session-a', 'foreground view never changes the global selection');

      const baselineA = await saveBaseline(f.call, f.scopeA, '甲鱼档案', 'ALPHA-CONTINUITY-MARKER-ONLY-A');
      const baselineB = await saveBaseline(f.call, f.scopeB, '乙鱼档案', 'BETA-CONTINUITY-MARKER-ONLY-B');
      assert.notEqual(baselineA.baselineId, baselineB.baselineId);

      const viewA = await f.call('continuity.view', f.scopeA);
      assert.equal(viewA.ok, true, JSON.stringify(viewA));
      assert.equal(viewA.personaOwnerId, f.fishA);
      assert.equal(viewA.baselines.length, 1);
      assert.equal(viewA.baselines[0].id, baselineA.baselineId);
      assert.equal(JSON.stringify(viewA.individuals).includes('甲鱼档案'), true);
      assert.equal(JSON.stringify(viewA.individuals).includes('乙鱼档案'), false);
      assert.equal(JSON.stringify(viewA).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), true);
      assert.equal(JSON.stringify(viewA).includes('BETA-CONTINUITY-MARKER-ONLY-B'), false, 'A view must never carry B marker');
      assert.equal(JSON.stringify(viewA).includes(baselineB.baselineId), false);

      const viewB = await f.call('continuity.view', f.scopeB);
      assert.equal(viewB.ok, true, JSON.stringify(viewB));
      assert.equal(viewB.personaOwnerId, f.fishB);
      assert.equal(viewB.baselines.length, 1);
      assert.equal(viewB.baselines[0].id, baselineB.baselineId);
      assert.equal(JSON.stringify(viewB).includes('BETA-CONTINUITY-MARKER-ONLY-B'), true);
      assert.equal(JSON.stringify(viewB).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false, 'B view must never carry A marker');
      assert.equal(JSON.stringify(viewB).includes(baselineA.baselineId), false);

      const summaryA = await f.call('continuity.summary', f.scopeA);
      assert.equal(summaryA.ok, true, JSON.stringify(summaryA));
      assert.equal(summaryA.personaOwnerId, f.fishA);
      assert.equal(summaryA.activeBaselineId, baselineA.baselineId);
      const summaryB = await f.call('continuity.summary', f.scopeB);
      assert.equal(summaryB.ok, true, JSON.stringify(summaryB));
      assert.equal(summaryB.personaOwnerId, f.fishB);
      assert.equal(summaryB.activeBaselineId, baselineB.baselineId);

      // The snapshot-embedded summary follows the foreground view too.
      const snapB = await f.call('snapshot', { consoleViews: true, viewId: f.vB, viewRevision: 1 });
      assert.equal(snapB.diaryContext.sessionId, 'r2d1-session-b');
      assert.equal(snapB.continuitySummary.ok, true, JSON.stringify(snapB.continuitySummary));
      assert.equal(snapB.continuitySummary.personaOwnerId, f.fishB);
      assert.equal(snapB.continuitySummary.activeBaselineId, baselineB.baselineId);

      // Legacy selection-scoped reads keep their revision semantics.
      const selectedA = await f.call('continuity.view', f.selectionA);
      assert.equal(selectedA.ok, true, JSON.stringify(selectedA));
      assert.equal(selectedA.personaOwnerId, f.fishA);
      assert.equal(JSON.stringify(selectedA).includes('BETA-CONTINUITY-MARKER-ONLY-B'), false);

      // A stale view revision, a cross-view workspace mismatch and an unknown
      // view fail closed without returning archive rows.
      const staleRevision = await f.call('continuity.view', { ...f.scopeA, viewRevision: 2 });
      assert.equal(staleRevision.ok, false);
      assert.equal(staleRevision.code, 'view-target-changed');
      assert.equal(Array.isArray(staleRevision.baselines), false);
      const crossView = await f.call('continuity.view', {
        viewId: f.vA, viewRevision: 1, workspaceId: f.beta.workspaceId, sessionId: 'r2d1-session-b', contextAudience: 'owner',
      });
      assert.equal(crossView.ok, false);
      assert.equal(crossView.code, 'binding-changed');
      assert.equal(crossView.reason, 'view-workspace-mismatch');
      const missingView = await f.call('continuity.view', { ...f.scopeA, viewId: 'vw_missing' });
      assert.equal(missingView.ok, false);
      assert.equal(missingView.code, 'view-not-found');
    } finally { await f.run.disposeAll(); }
  });
});

test('R2 D1: no binding, unbound channel and no selection fail closed with explicit codes and never guess another fish', async () => {
  await withTempDir(async (dir) => {
    const { alphaDir, rows } = await twoWorkspaceRows(dir);
    const run = await callApply(dir, rows, alphaDir);
    try {
      const call = run.call;
      const status = await call('scope.status');
      const alpha = status.candidates.find((item) => item.workspaceName === 'R2D1 甲工作区');
      assert.ok(alpha);
      // No selection at all: legacy scope needs an explicit confirmed selection.
      const legacyUnbound = await call('continuity.view', {
        workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a', contextAudience: 'owner',
      });
      assert.equal(legacyUnbound.ok, false);
      assert.equal(legacyUnbound.code, 'scope-unbound');

      const confirmed = await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' });
      assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
      const snap = await call('snapshot', { consoleViews: true });
      const vA = snap.consoleContext.viewId;
      const viewScope = { ...snap.diaryContext, viewId: vA, viewRevision: 1, contextAudience: 'owner' };
      // The view exists, but its session is not bound to any individual.
      const unbound = await call('continuity.view', viewScope);
      assert.equal(unbound.ok, false, 'an unbound session must not be guessed as the only fish');
      assert.equal(unbound.code, 'persona-owner-unresolved');
      assert.equal(Array.isArray(unbound.baselines), false);

      const fishA = await createIndividual(call, 'R2D1 单鱼');
      await bindChannel(call, fishA, { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' });
      const bound = await call('continuity.view', viewScope);
      assert.equal(bound.ok, true, JSON.stringify(bound));
      assert.equal(bound.personaOwnerId, fishA);

      // Unbinding the channel keeps the view and its fish anchor, but the read
      // must fail closed until the owner binds a fish again.
      const unboundChannel = await call('console.unbindChannel', {
        target: { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' }, expectedDirectoryRevision: (await directoryOf(call)).directoryRevision,
      });
      assert.equal(unboundChannel.ok, true, JSON.stringify(unboundChannel));
      const afterUnbind = await call('continuity.view', viewScope);
      assert.equal(afterUnbind.ok, false);
      assert.equal(afterUnbind.code, 'persona-owner-unresolved');
      assert.equal(Array.isArray(afterUnbind.baselines), false);
    } finally { await run.disposeAll(); }
  });
});

test('R2 D1: a view whose recorded fish disagrees with the session channel owner fails closed (view-owner-mismatch)', async () => {
  await withTempDir(async (dir) => {
    const f = await setupTwoFish(dir);
    try {
      await saveBaseline(f.call, f.scopeA, '甲鱼档案', 'ALPHA-CONTINUITY-MARKER-ONLY-A');
      await saveBaseline(f.call, f.scopeB, '乙鱼档案', 'BETA-CONTINUITY-MARKER-ONLY-B');
      const viewsFile = path.join(dir, 'console-views.json');
      const state = JSON.parse(fs.readFileSync(viewsFile, 'utf8'));
      // Simulate an inconsistent state where the view still records fish A while
      // its session's active channel is owned by fish B. Shared console services
      // normally keep both in sync (bindChannelApply syncs view.fishId); this
      // fixture proves continuity refuses to pick either side when they diverge.
      const channelKey = `${f.alpha.workspaceId}|r2d1-session-a`;
      assert.equal(state.channels[channelKey].individualId, f.fishA);
      state.channels[channelKey].individualId = f.fishB;
      state.channels[channelKey].revision = (state.channels[channelKey].revision ?? 0) + 1;
      state.views[f.vA].fishId = f.fishA;
      fs.writeFileSync(viewsFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      const mismatch = await f.call('continuity.view', { ...f.scopeA, viewRevision: 1 });
      assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
      assert.equal(mismatch.code, 'binding-changed');
      assert.equal(mismatch.reason, 'view-owner-mismatch');
      assert.equal(Array.isArray(mismatch.baselines), false);
      assert.equal(JSON.stringify(mismatch).includes('BETA-CONTINUITY-MARKER-ONLY-B'), false);
      assert.equal(JSON.stringify(mismatch).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false);
      // The other, consistent view still reads only its own fish.
      const viewB = await f.call('continuity.view', f.scopeB);
      assert.equal(viewB.ok, true, JSON.stringify(viewB));
      assert.equal(viewB.personaOwnerId, f.fishB);
      assert.equal(JSON.stringify(viewB).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false);
    } finally { await f.run.disposeAll(); }
  });
});

test('R2 D1: same-session rebind and A→B→A follow the verified channel owner, reject stale previews, and keep A/B archives isolated', async () => {
  await withTempDir(async (dir) => {
    const f = await setupTwoFish(dir);
    try {
      const fishC = await createIndividual(f.call, 'R2D1 丙鱼');
      const baselineA = await saveBaseline(f.call, f.scopeA, '甲鱼档案', 'ALPHA-CONTINUITY-MARKER-ONLY-A');
      await saveBaseline(f.call, f.scopeB, '乙鱼档案', 'BETA-CONTINUITY-MARKER-ONLY-B');

      // Preview an apply (writes plan.ownerCheck with the view context) before
      // any rebind so the stale-preview checks can be exercised.
      const snapA = await f.call('continuity.previewSnapshot', { ...f.scopeA, baselineId: baselineA.baselineId, includeCopies: true });
      assert.equal(snapA.ok, true, JSON.stringify(snapA));
      const appliedSnap = await f.call('continuity.applySnapshot', {
        ...viewContextOf(f.scopeA),
        previewId: snapA.previewId, confirmationToken: snapA.confirmationToken, confirm: true,
      });
      assert.equal(appliedSnap.ok, true, JSON.stringify(appliedSnap));
      const applyPreview = await f.call('continuity.previewApply', { ...f.scopeA, snapshotId: appliedSnap.snapshotId });
      assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
      assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));

      const channelKeyA = `${f.alpha.workspaceId}|r2d1-session-a`;
      const before = await directoryOf(f.call);
      assert.equal(before.channels.find((entry) => entry.channelKey === channelKeyA).revision, 1);
      assert.equal(viewOf(before, f.vA).targetRevision, 1);

      // Same-session rebind to fish C: console-view-service updates the view's
      // fish anchor for the rebound channel (shared semantics, unchanged). The
      // continuity read follows the new verified owner and never returns A's
      // archive for that session any more.
      const reboundToC = await bindChannel(f.call, fishC, { workspaceId: f.alpha.workspaceId, sessionId: 'r2d1-session-a' }, true);
      assert.equal(reboundToC.ok, true, JSON.stringify(reboundToC));
      const afterRebind = await directoryOf(f.call);
      const channelAfter = afterRebind.channels.find((entry) => entry.channelKey === channelKeyA);
      assert.equal(channelAfter.individualId, fishC);
      assert.equal(channelAfter.revision, 2, 'channelRevision changes on rebind while view.targetRevision does not');
      assert.equal(viewOf(afterRebind, f.vA).targetRevision, 1);
      assert.equal(viewOf(afterRebind, f.vA).fishId, fishC, 'shared console semantics keeps the view anchor in sync with the channel owner');

      const readAfterRebind = await f.call('continuity.view', f.scopeA);
      assert.equal(readAfterRebind.ok, true, JSON.stringify(readAfterRebind));
      assert.equal(readAfterRebind.personaOwnerId, fishC);
      assert.equal(readAfterRebind.baselines.length, 0, 'fish C has no archive; A archive is not leaked');
      assert.equal(JSON.stringify(readAfterRebind).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false);
      assert.equal(JSON.stringify(readAfterRebind).includes('BETA-CONTINUITY-MARKER-ONLY-B'), false);

      // The apply preview created for fish A before the rebind is stale: the
      // owner changed, so it must be rejected and nothing may be written.
      const staleApply = await f.call('continuity.applyAdaptation', {
        ...viewContextOf(f.scopeA),
        previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true,
      });
      assert.equal(staleApply.ok, false, JSON.stringify(staleApply));
      assert.ok(['persona-owner-changed', 'persona-owner-target-changed', 'binding-changed'].includes(staleApply.code), JSON.stringify(staleApply));

      // B's view still reads B only.
      const readB = await f.call('continuity.view', f.scopeB);
      assert.equal(readB.ok, true, JSON.stringify(readB));
      assert.equal(readB.personaOwnerId, f.fishB);
      assert.equal(JSON.stringify(readB).includes('BETA-CONTINUITY-MARKER-ONLY-B'), true);
      assert.equal(JSON.stringify(readB).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false);

      // A→B→A on the same session: bind back to fish A. Views return to fish A;
      // the continuity read works again and the pre-rebind preview is still
      // stale because the channel binding generation (channelRevision) changed.
      const reboundToA = await bindChannel(f.call, f.fishA, { workspaceId: f.alpha.workspaceId, sessionId: 'r2d1-session-a' }, true);
      assert.equal(reboundToA.ok, true, JSON.stringify(reboundToA));
      const afterReturn = await directoryOf(f.call);
      const channelReturn = afterReturn.channels.find((entry) => entry.channelKey === channelKeyA);
      assert.equal(channelReturn.individualId, f.fishA);
      assert.equal(channelReturn.revision, 3);
      assert.equal(viewOf(afterReturn, f.vA).targetRevision, 1);
      assert.equal(viewOf(afterReturn, f.vA).fishId, f.fishA);
      const readReturnA = await f.call('continuity.view', f.scopeA);
      assert.equal(readReturnA.ok, true, JSON.stringify(readReturnA));
      assert.equal(readReturnA.personaOwnerId, f.fishA);
      assert.equal(readReturnA.baselines.length, 1);
      assert.equal(JSON.stringify(readReturnA).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), true);
      assert.equal(JSON.stringify(readReturnA).includes('BETA-CONTINUITY-MARKER-ONLY-B'), false);
      const staleAfterReturn = await f.call('continuity.applyAdaptation', {
        ...viewContextOf(f.scopeA),
        previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true,
      });
      assert.equal(staleAfterReturn.ok, false, 'A→B→A does not revive a preview created before the rebind');
      assert.ok(['persona-owner-changed', 'persona-owner-target-changed', 'binding-changed', 'preview-scope-changed', 'preview-not-found'].includes(staleAfterReturn.code), JSON.stringify(staleAfterReturn));
      const viewBAfter = await f.call('continuity.view', f.scopeB);
      assert.equal(viewBAfter.ok, true);
      assert.equal(viewBAfter.personaOwnerId, f.fishB);
      assert.equal(JSON.stringify(viewBAfter).includes('ALPHA-CONTINUITY-MARKER-ONLY-A'), false);
    } finally { await f.run.disposeAll(); }
  });
});

test('R2 D1: historical legacy-view migration binds each view to its own fish and view-scoped continuity reads work across restart without cross-fish data', async () => {
  await withTempDir(async (dir) => {
    const { alphaDir, rows } = await twoWorkspaceRows(dir);
    let run = await callApply(dir, rows, alphaDir);
    let viewId;
    let targetRevision;
    let fishId;
    try {
      const call = run.call;
      const status = await call('scope.status');
      const alpha = status.candidates.find((item) => item.workspaceName === 'R2D1 甲工作区');
      assert.ok(alpha);
      assert.equal((await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' })).ok, true);
      // A second confirmation only changes workspace-selection.revision.
      assert.equal((await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a' })).ok, true);
      const snap = await call('snapshot', { consoleViews: true });
      viewId = snap.consoleContext.viewId;
      targetRevision = snap.consoleContext.targetRevision;
      fishId = viewOf(await directoryOf(call), viewId).fishId;
      assert.equal(targetRevision, 1);
      const scope = { workspaceId: alpha.workspaceId, sessionId: 'r2d1-session-a', viewId, viewRevision: targetRevision, contextAudience: 'owner' };
      // Before migration the workspace view fish has no channel binding.
      const before = await call('continuity.view', scope);
      assert.equal(before.ok, false);
      assert.equal(before.code, 'persona-owner-unresolved');
      // Q619 legacy-view migration adds the channel for the view's fish.
      const migrated = individualIdentityMigration.apply({ dataRoot: dir, now: Date.parse('2027-01-02T10:00:00.000Z') });
      assert.equal(migrated.ok, true, JSON.stringify(migrated));
      const viewsAfter = JSON.parse(fs.readFileSync(path.join(dir, 'console-views.json'), 'utf8'));
      assert.equal(viewsAfter.channels[`${alpha.workspaceId}|r2d1-session-a`].source, 'legacy-view-migration');
      assert.equal(viewsAfter.channels[`${alpha.workspaceId}|r2d1-session-a`].individualId, fishId);
      assert.equal(viewsAfter.views[viewId].targetRevision, targetRevision, 'migration does not bump the view target revision');
      const afterMigration = await call('continuity.view', scope);
      assert.equal(afterMigration.ok, true, JSON.stringify(afterMigration));
      assert.equal(afterMigration.personaOwnerId, fishId);
      const saved = await saveBaseline(call, scope, '迁移后档案', 'MIGRATED-CONTINUITY-MARKER');
      const read = await call('continuity.view', scope);
      assert.equal(read.ok, true, JSON.stringify(read));
      assert.equal(read.baselines.some((entry) => entry.id === saved.baselineId), true);
      assert.equal(JSON.stringify(read).includes('MIGRATED-CONTINUITY-MARKER'), true);
    } finally { await run.disposeAll(); }

    // Restart: rebuild the whole Host on the same isolated data directory.
    run = await callApply(dir, rows, alphaDir);
    try {
      const scope = { workspaceId: (await run.call('scope.status')).binding.workspaceId, sessionId: 'r2d1-session-a', viewId, viewRevision: targetRevision, contextAudience: 'owner' };
      const view = await run.call('continuity.view', scope);
      assert.equal(view.ok, true, JSON.stringify(view));
      assert.equal(view.personaOwnerId, fishId);
      assert.equal(view.baselines.length, 1);
      assert.equal(JSON.stringify(view).includes('MIGRATED-CONTINUITY-MARKER'), true);
      const status = await run.call('scope.status');
      assert.equal(status.revision, 2, 'selection revision survives restart and still differs from view.targetRevision');
    } finally { await run.disposeAll(); }
  });
});

test('R2 D1: a view-scoped adaptation records the verified view target, survives restart and still rejects rollback after the view target changes', async () => {
  await withTempDir(async (dir) => {
    const { alphaDir, rows } = await twoWorkspaceRows(dir);
    function alphaScopeOf(viewId, workspaceId, targetRevision = 1) {
      return { workspaceId, sessionId: 'r2d1-session-a', viewId, viewRevision: targetRevision, contextAudience: 'owner' };
    }
    let run = await callApply(dir, rows, alphaDir);
    let workspaceId;
    let viewId;
    let adaptationId;
    let baselineId;
    try {
      const call = run.call;
      const status = await call('scope.status');
      const alpha = status.candidates.find((item) => item.workspaceName === 'R2D1 甲工作区');
      workspaceId = alpha.workspaceId;
      assert.equal((await call('scope.confirm', { workspaceId, sessionId: 'r2d1-session-a' })).ok, true);
      assert.equal((await call('scope.confirm', { workspaceId, sessionId: 'r2d1-session-a' })).ok, true);
      const snap = await call('snapshot', { consoleViews: true });
      viewId = snap.consoleContext.viewId;
      assert.equal(snap.consoleContext.targetRevision, 1);
      const fish = await createIndividual(call, 'R2D1 重启鱼');
      await bindChannel(call, fish, { workspaceId, sessionId: 'r2d1-session-a' });
      const scope = alphaScopeOf(viewId, workspaceId);
      const baseline = await saveBaseline(call, scope, '重启档案', 'RESTART-ADAPTATION-MARKER');
      baselineId = baseline.baselineId;
      const snapPreview = await call('continuity.previewSnapshot', { ...scope, baselineId, includeCopies: true });
      assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
      const snapApplied = await call('continuity.applySnapshot', {
        ...viewContextOf(scope),
        previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true,
      });
      assert.equal(snapApplied.ok, true, JSON.stringify(snapApplied));
      const applyPreview = await call('continuity.previewApply', { ...scope, snapshotId: snapApplied.snapshotId });
      assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
      assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
      const applied = await call('continuity.applyAdaptation', {
        ...viewContextOf(scope),
        previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true,
      });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      assert.equal(applied.status, 'applied');
      adaptationId = applied.adaptationId;
      const state = JSON.parse(fs.readFileSync(path.join(dir, 'continuity-state.json'), 'utf8'));
      const adaptation = state.adaptations.find((entry) => entry.id === adaptationId);
      assert.equal(adaptation.ownerViewId, viewId, 'view-scoped adaptation records the verified view id');
      assert.equal(adaptation.ownerViewRevision, 1);
      assert.equal(adaptation.ownerBindingRevision, 1);
    } finally { await run.disposeAll(); }

    // Restart: the stored view target lets the rollback preview/really verify
    // the same owner binding instead of falling back to the global selection.
    run = await callApply(dir, rows, alphaDir);
    try {
      const scope = alphaScopeOf(viewId, workspaceId);
      const view = await run.call('continuity.view', scope);
      assert.equal(view.ok, true, JSON.stringify(view));
      assert.ok(view.adaptations.some((entry) => entry.adaptationId === adaptationId));
      const rollbackPreview = await run.call('continuity.previewRollback', { ...scope, adaptationId });
      assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
      const rolledBack = await run.call('continuity.applyRollback', {
        ...viewContextOf(scope),
        previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true,
      });
      assert.equal(rolledBack.ok, true, JSON.stringify(rolledBack));
      assert.equal(rolledBack.status, 'rolled-back');

      // Retargeting the same view (targetRevision 1 → 2) invalidates the
      // stored view context: a second adaptation cannot reuse it.
      const dirNow = await directoryOf(run.call);
      const before = await run.call('console.rebindPreview', {
        viewId, target: { workspaceId, sessionId: 'r2d1-session-a' },
      });
      assert.equal(before.ok, true, JSON.stringify(before));
      const rebound = await run.call('console.rebindApply', {
        previewId: before.previewId, expectedDirectoryRevision: dirNow.directoryRevision,
      });
      assert.equal(rebound.ok, true, JSON.stringify(rebound));
      assert.equal(rebound.view.targetRevision, 2);
      // A new view-scoped read works at the new revision.
      const readAtTwo = await run.call('continuity.view', alphaScopeOf(viewId, workspaceId, 2));
      assert.equal(readAtTwo.ok, true, JSON.stringify(readAtTwo));
      // The old preview created at targetRevision 1 is rejected, not silently
      // applied against a different target generation.
      const oldRevision = await run.call('continuity.previewRollback', {
        ...alphaScopeOf(viewId, workspaceId, 1), adaptationId,
      });
      assert.equal(oldRevision.ok, false);
      assert.equal(oldRevision.code, 'view-target-changed');
      assert.equal(JSON.stringify(oldRevision).includes('RESTART-ADAPTATION-MARKER'), false);
    } finally { await run.disposeAll(); }
  });
});

test('R2 D1 data compatibility: a legacy selection-scoped adaptation has no new view fields, keeps the selection verification path and remains rollbackable after view-scoped reads', async () => {
  await withTempDir(async (dir) => {
    const f = await setupTwoFish(dir);
    try {
      // No viewId/viewRevision: the same calls a pre-R2 UI or agent tool made.
      const baseline = await saveBaseline(f.call, f.selectionA, '旧记录档案', 'LEGACY-SELECTION-MARKER');
      const snapPreview = await f.call('continuity.previewSnapshot', { ...f.selectionA, baselineId: baseline.baselineId, includeCopies: true });
      assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
      const snapApplied = await f.call('continuity.applySnapshot', {
        ...f.selectionA, previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true,
      });
      assert.equal(snapApplied.ok, true, JSON.stringify(snapApplied));
      const applyPreview = await f.call('continuity.previewApply', { ...f.selectionA, snapshotId: snapApplied.snapshotId });
      assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
      assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
      const applied = await f.call('continuity.applyAdaptation', {
        ...f.selectionA, previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true,
      });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      assert.equal(applied.status, 'applied');
      const state = JSON.parse(fs.readFileSync(path.join(dir, 'continuity-state.json'), 'utf8'));
      const adaptation = state.adaptations.find((entry) => entry.id === applied.adaptationId);
      assert.ok(adaptation);
      assert.equal('ownerViewId' in adaptation, false, 'selection-scoped records do not add view fields');
      assert.equal('ownerViewRevision' in adaptation, false);
      assert.equal(adaptation.ownerBindingRevision, 1, 'legacy selection revision stays in ownerBindingRevision, unchanged by R2');

      // New view-scoped reads still show the old record for its owner...
      const view = await f.call('continuity.view', f.scopeA);
      assert.equal(view.ok, true, JSON.stringify(view));
      assert.ok(view.adaptations.some((entry) => entry.adaptationId === applied.adaptationId));
      assert.equal(JSON.stringify(view).includes('ownerViewId'), false, 'internal view fields are not exposed by the read API');

      // ...and the rollback path keeps verifying it through the legacy
      // selection resolver (no viewId on the stored record), then succeeds.
      const rollbackPreview = await f.call('continuity.previewRollback', { ...f.selectionA, adaptationId: applied.adaptationId });
      assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
      const rolledBack = await f.call('continuity.applyRollback', {
        ...f.selectionA, previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true,
      });
      assert.equal(rolledBack.ok, true, JSON.stringify(rolledBack));
      assert.equal(rolledBack.status, 'rolled-back');
    } finally { await f.run.disposeAll(); }
  });
});
