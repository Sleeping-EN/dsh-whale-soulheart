import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-console-rpc-'));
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
    return {
      registeredTools, rpcRegistrations,
      disposeAll: async () => { for (const dispose of cleanups) await dispose(); },
    };
  } finally {
    if (previous === undefined) delete process.env.SOULHEART_CONFIG_FILE;
    else process.env.SOULHEART_CONFIG_FILE = previous;
  }
}

test('4.15 Host RPC: view target drives data without changing global selection, previews are bound to view/target, rebind lists tasks and changes no background target', async () => {
  await withTempDir(async (dir) => {
    const alphaDir = path.join(dir, 'alpha');
    const betaDir = path.join(dir, 'beta');
    await fsp.mkdir(alphaDir); await fsp.mkdir(betaDir);
    const rows = [
      { id: 'registry-alpha', path: alphaDir, title: 'A 鱼', sessionIds: ['session-a'] },
      { id: 'registry-beta', path: betaDir, title: 'B 鱼', sessionIds: ['session-b'] },
    ];
    const run = await callApply(dir, rows, alphaDir);
    let requestNumber = 0;
    async function call(method, payload = {}) {
      const response = await run.rpcRegistrations[0].fetch(new Request('http://localhost/api/soulheart', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', method: 'soulheart', rpcId: `console-rpc-${++requestNumber}`, payload: { method, payload } }),
      }));
      const envelope = await response.json();
      assert.equal(envelope.result.ok, true, JSON.stringify(envelope));
      return envelope.result.value;
    }
    try {
      const initial = await call('snapshot', { consoleViews: true });
      assert.equal(initial.consoleDirectory.ok, true);
      assert.equal(initial.consoleDirectory.views.length, 0);
      assert.equal(initial.diaryContext, null);

      const status = await call('scope.status');
      const alpha = status.candidates.find((item) => item.workspaceName === 'A 鱼');
      const beta = status.candidates.find((item) => item.workspaceName === 'B 鱼');
      assert.ok(alpha && beta);
      const confirmed = await call('scope.confirm', { workspaceId: alpha.workspaceId, sessionId: 'session-a' });
      assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
      let snap = await call('snapshot', { consoleViews: true });
      assert.equal(snap.consoleDirectory.views.length, 1, 'legacy-confirmed first view becomes 总览-1');
      assert.equal(snap.consoleDirectory.views[0].label, '总览-1');
      const vA = snap.consoleContext.viewId;
      assert.equal(snap.consoleContext.workspaceId, alpha.workspaceId);
      assert.equal(snap.diaryContext.sessionId, 'session-a');

      const inspected = await call('console.inspectTarget', { target: { workspaceId: beta.workspaceId, sessionId: 'session-b' } });
      assert.equal(inspected.ok, true);
      assert.equal(inspected.duplicate, false);
      assert.equal(inspected.target.reliableIndividualName, null, 'Host has no reliable fish name; never inferred');
      const added = await call('console.addView', {
        target: { workspaceId: beta.workspaceId, sessionId: 'session-b' },
        expectedDirectoryRevision: snap.consoleDirectory.directoryRevision,
      });
      assert.equal(added.ok, true, JSON.stringify(added));
      assert.equal(added.view.number, 2);
      const vB = added.view.viewId;
      const duplicate = await call('console.addView', { target: { workspaceId: beta.workspaceId, sessionId: 'session-b' } });
      assert.equal(duplicate.ok, false);
      assert.equal(duplicate.code, 'duplicate-fish');
      assert.deepEqual(duplicate.options, ['enter-existing', 'new-same-fish-view', 'rebind', 'cancel']);
      const sameFish = await call('console.addView', { target: { workspaceId: beta.workspaceId, sessionId: 'session-b' }, sameFishConfirmed: true });
      assert.equal(sameFish.ok, true);
      const vB2 = sameFish.view.viewId;
      assert.equal(sameFish.view.number, 3);
      assert.equal(sameFish.view.fishId, added.view.fishId, 'same workspace is one fish anchor');

      // Switching the foreground view does not change the global legacy selection.
      const selectedB = await call('console.select', { viewId: vB });
      assert.equal(selectedB.ok, true);
      snap = await call('snapshot', { consoleViews: true, viewId: vB, viewRevision: selectedB.targetRevision });
      assert.equal(snap.consoleContext.viewId, vB);
      assert.equal(snap.diaryContext.sessionId, 'session-b');
      const globalStatus = await call('scope.status');
      assert.equal(globalStatus.binding.sessionId, 'session-a', 'view focus never silently rebinds the global selection');

      // Legacy mode remains readable and still follows the old global selection.
      const legacySnap = await call('snapshot');
      assert.equal(legacySnap.diaryContext.sessionId, 'session-a');

      // A preview created on A cannot be applied from B, and the failed attempt invalidates it.
      const selectedA = await call('console.select', { viewId: vA });
      assert.equal(selectedA.ok, true);
      const alphaScope = { viewId: vA, viewRevision: selectedA.targetRevision, workspaceId: alpha.workspaceId, sessionId: 'session-a', contextAudience: 'owner' };
      const previewA = await call('diary.preview', {
        ...alphaScope, action: 'add', input: {
          ...alphaScope, author: 'user', perspective: 'observation', body: 'ALPHA-PRIVATE-DIARY-MARKER',
          occurredAt: '2026-12-29T09:00:00.000Z', sourceKind: 'manual',
        },
      });
      assert.equal(previewA.ok, true, JSON.stringify(previewA));
      const crossApply = await call('diary.apply', {
        viewId: vB, viewRevision: selectedB.targetRevision,
        previewId: previewA.previewId, confirmationToken: previewA.confirmationToken, confirm: true,
      });
      assert.equal(crossApply.ok, false, 'preview from A must not apply while viewing B');
      assert.ok(['preview-scope-changed', 'binding-changed'].includes(crossApply.code), JSON.stringify(crossApply));
      const repeatedA = await call('diary.apply', {
        viewId: vA, viewRevision: selectedA.targetRevision,
        previewId: previewA.previewId, confirmationToken: previewA.confirmationToken, confirm: true,
      });
      assert.equal(repeatedA.ok, false, 'failed cross-view attempt invalidates the old preview');
      assert.equal(repeatedA.code, 'binding-changed');
      const freshA = await call('diary.preview', {
        ...alphaScope, action: 'add', input: {
          ...alphaScope, author: 'user', perspective: 'observation', body: 'ALPHA-PRIVATE-DIARY-MARKER',
          occurredAt: '2026-12-29T09:00:00.000Z', sourceKind: 'manual',
        },
      });
      const applyA = await call('diary.apply', {
        viewId: vA, viewRevision: selectedA.targetRevision,
        previewId: freshA.previewId, confirmationToken: freshA.confirmationToken, confirm: true,
      });
      assert.equal(applyA.ok, true, JSON.stringify(applyA));
      const diaryA = await call('diary.view', alphaScope);
      assert.equal(diaryA.entries.some((entry) => entry.body === 'ALPHA-PRIVATE-DIARY-MARKER'), true);
      const betaScope = { viewId: vB, viewRevision: selectedB.targetRevision, workspaceId: beta.workspaceId, sessionId: 'session-b', contextAudience: 'owner' };
      const diaryB = await call('diary.view', betaScope);
      assert.equal(diaryB.entries.some((entry) => entry.body === 'ALPHA-PRIVATE-DIARY-MARKER'), false, 'B never sees A private diary data');

      // Fish-side proposal uses its own Host session; cross-fish viewId is rejected.
      const tool = run.registeredTools.find((item) => item.name === 'soulheart_propose_view_display');
      assert.ok(tool);
      const crossProposal = await tool.execute({ viewId: vB, fields: { label: '跨鱼篡改' } }, { agent: { session: { id: 'session-a' } } });
      assert.equal(crossProposal.ok, false);
      assert.equal(crossProposal.code, 'display-scope-not-allowed');
      const ownProposal = await tool.execute({ viewId: vA, fields: { label: '鱼鱼的新标签', color: 'teal' } }, { agent: { session: { id: 'session-a' } } });
      assert.equal(ownProposal.ok, true, JSON.stringify(ownProposal));
      assert.equal(ownProposal.proposal.status, 'pending-owner');
      const beforeApprove = await call('console.directory');
      assert.equal(beforeApprove.views.find((view) => view.viewId === vA).customLabel, null);
      const owner = await call('console.owner');
      assert.equal(owner.proposals.some((item) => item.proposalId === ownProposal.proposal.proposalId), true);
      const approved = await call('console.decideProposal', {
        proposalId: ownProposal.proposal.proposalId, decision: 'approve',
        expectedDirectoryRevision: beforeApprove.directoryRevision,
      });
      assert.equal(approved.ok, true, JSON.stringify(approved));
      const afterApprove = await call('console.directory');
      assert.equal(afterApprove.views.find((view) => view.viewId === vA).customLabel, '鱼鱼的新标签');

      // Q526 default off and unavailable never fake zero.
      const unreadOff = await call('console.unreadCounts');
      assert.equal(unreadOff.enabled, false);
      await call('console.setPreferences', { unreadCountsEnabled: true, expectedDirectoryRevision: afterApprove.directoryRevision });
      const unreadOn = await call('console.unreadCounts');
      assert.equal(unreadOn.enabled, true);
      assert.ok(unreadOn.counts.length > 0);
      assert.ok(unreadOn.counts.every((entry) => entry.available === false && entry.reason === 'unread-source-unavailable'));

      // Preview/apply rebind A → B. Host re-verifies target; no data or task is moved/stopped.
      const beforeRebind = await call('snapshot', { consoleViews: true, viewId: vA, viewRevision: selectedA.targetRevision });
      const heartbeatBefore = beforeRebind.heartbeatRuntime.phase;
      const rebindPreview = await call('console.rebindPreview', {
        viewId: vA, target: { workspaceId: beta.workspaceId, sessionId: 'session-b' },
      });
      assert.equal(rebindPreview.ok, true, JSON.stringify(rebindPreview));
      assert.equal(rebindPreview.noAutomaticAction.tasksStopped, false);
      assert.equal(rebindPreview.noAutomaticAction.dataMoved, false);
      assert.equal(Array.isArray(rebindPreview.tasks), true);
      const rebindApplied = await call('console.rebindApply', {
        previewId: rebindPreview.previewId, expectedDirectoryRevision: unreadOn ? (await call('console.directory')).directoryRevision : 0,
      });
      assert.equal(rebindApplied.ok, true, JSON.stringify(rebindApplied));
      assert.equal(rebindApplied.view.target.workspaceId, beta.workspaceId);
      assert.equal(rebindApplied.view.targetRevision, selectedA.targetRevision + 1);
      const staleViewRevision = await call('snapshot', { consoleViews: true, viewId: vA, viewRevision: selectedA.targetRevision });
      assert.equal(staleViewRevision.consoleResolution.ok, false);
      assert.equal(staleViewRevision.consoleResolution.code, 'view-target-changed');
      const reboundSnap = await call('snapshot', { consoleViews: true, viewId: vA, viewRevision: rebindApplied.view.targetRevision });
      assert.equal(reboundSnap.consoleResolution.ok, true);
      assert.equal(reboundSnap.diaryContext.sessionId, 'session-b');
      assert.equal(reboundSnap.heartbeatRuntime.phase, heartbeatBefore, 'rebind did not start or stop background heartbeat');
      const globalAfter = await call('scope.status');
      assert.equal(globalAfter.binding.sessionId, 'session-a', 'rebind never changes the global legacy target');

      // Remove/undo are console-only and keep background runtime untouched.
      const selectedB2 = await call('console.select', { viewId: vB2 });
      assert.equal(selectedB2.ok, true);
      const beforeRemoveDir = await call('console.directory');
      const removed = await call('console.removeView', { viewId: vB2, expectedDirectoryRevision: beforeRemoveDir.directoryRevision });
      assert.equal(removed.ok, true);
      assert.equal(removed.note, 'view-removed-only-no-data-or-task-change');
      const afterRemove = await call('console.directory');
      assert.equal(afterRemove.selection.status, 'choose', 'removing the preferred view asks for a choice instead of silently rebinding');
      const restored = await call('console.undoRemove', { viewId: vB2, expectedDirectoryRevision: afterRemove.directoryRevision });
      assert.equal(restored.ok, true);
      const afterRestore = await call('snapshot', { consoleViews: true });
      assert.equal(afterRestore.heartbeatRuntime.phase, heartbeatBefore);

      // Copy preview includes identifiers only and apply never touches B's business data.
      await call('console.layoutAction', { viewId: vB, cardId: 'heartbeat', action: 'add', expectedRevision: 0 });
      const copyPreview = await call('console.copyPreview', { sourceViewId: vB, targetViewId: vB2 });
      assert.equal(copyPreview.ok, true);
      assert.deepEqual(copyPreview.cardIds, ['heartbeat']);
      assert.equal(JSON.stringify(copyPreview).includes('ALPHA-PRIVATE-DIARY-MARKER'), false);
      const copyApply = await call('console.copyApply', { previewId: copyPreview.previewId });
      assert.equal(copyApply.ok, true);
      const layoutB2 = await call('console.layout', { viewId: vB2 });
      assert.deepEqual(layoutB2.selectedCardIds, ['heartbeat']);
      const diaryBAgain = await call('diary.view', { ...betaScope, viewId: vB2, viewRevision: 1 });
      assert.equal(diaryBAgain.entries.some((entry) => entry.body === 'ALPHA-PRIVATE-DIARY-MARKER'), false);
    } finally {
      await run.disposeAll();
    }
  });
});
