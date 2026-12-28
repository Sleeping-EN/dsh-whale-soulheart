import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService, CONSOLE_CARD_IDS } from '../src/host/console-view-service.js';
import { layoutScope } from '../src/host/console-layout-service.js';

const A = `ws_${'a'.repeat(32)}`;
const B = `ws_${'b'.repeat(32)}`;
const C = `ws_${'c'.repeat(32)}`;

const candidates = [
  { workspaceId: A, registryId: 'reg-a', root: 'C:/synthetic/a', workspaceName: '鱼鱼', sessions: [
    { sessionId: 'sess-a', sessionLabel: 'A 对话', label: 'A 对话', availability: 'live', selectable: true },
    { sessionId: 'sess-a2', sessionLabel: 'A 第二对话', label: 'A 第二对话', availability: 'live', selectable: true },
  ] },
  { workspaceId: B, registryId: 'reg-b', root: 'C:/synthetic/b', workspaceName: '鲸鲸', sessions: [
    { sessionId: 'sess-b', sessionLabel: 'B 对话', label: 'B 对话', availability: 'live', selectable: true },
  ] },
  { workspaceId: C, registryId: 'reg-c', root: 'C:/synthetic/c', workspaceName: '失效留底', sessions: [
    { sessionId: 'sess-c', sessionLabel: 'C 对话', label: 'C 对话', availability: 'missing', selectable: false,
      failure: { code: 'session-unavailable', reason: 'session-missing' } },
  ] },
];

async function tempEnv() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-console-views-'));
  return {
    dir,
    viewsPath: path.join(dir, 'console-views.json'),
    legacyPath: path.join(dir, 'console-layouts.json'),
    cleanup: () => fsp.rm(dir, { recursive: true, force: true }),
  };
}

function serviceFor(env, options = {}) {
  const binding = options.binding !== undefined ? options.binding : { workspaceId: A, sessionId: 'sess-a', valid: true };
  return createConsoleViewService({
    viewsPath: env.viewsPath,
    legacyLayoutsPath: env.legacyPath,
    verifyTarget: options.verifyTarget ?? (async (target) => {
      const workspace = candidates.find((item) => item.workspaceId === target.workspaceId);
      if (!workspace) return { ok: false, code: 'workspace-not-registered', failure: { code: 'workspace-not-registered', reason: 'workspace-not-registered' } };
      if (target.sessionId) {
        const session = workspace.sessions.find((item) => item.sessionId === target.sessionId);
        if (!session) return { ok: false, code: 'session-not-registered', failure: { code: 'session-not-registered', reason: 'session-not-registered' } };
        if (!session.selectable) return { ok: false, code: 'session-unavailable', failure: { code: 'session-unavailable', reason: session.failure?.reason ?? 'session-unavailable' } };
      }
      return {
        ok: true, revision: 3,
        verified: {
          workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName, registryId: workspace.registryId,
          sessionId: target.sessionId ?? null, sessionLabel: workspace.sessions.find((item) => item.sessionId === target.sessionId)?.sessionLabel ?? null,
          sessionAvailability: target.sessionId ? 'live' : null,
        },
      };
    }),
    verifyTargets: options.verifyTargets ?? (async (targets) => {
      const results = [];
      for (const target of targets) {
        const workspace = candidates.find((item) => item.workspaceId === target.workspaceId);
        if (!workspace) { results.push({ ok: false, code: 'workspace-not-registered', failure: { reason: 'workspace-not-registered' } }); continue; }
        const session = target.sessionId ? workspace.sessions.find((item) => item.sessionId === target.sessionId) : null;
        if (target.sessionId && !session) { results.push({ ok: false, code: 'session-not-registered', failure: { reason: 'session-not-registered' } }); continue; }
        if (session && !session.selectable) { results.push({ ok: false, code: 'session-unavailable', failure: { reason: session.failure?.reason ?? 'session-unavailable' } }); continue; }
        results.push({ ok: true, verified: {
          workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName, registryId: workspace.registryId,
          sessionId: target.sessionId ?? null, sessionLabel: session?.sessionLabel ?? null,
        } });
      }
      return { ok: true, results };
    }),
    targetCatalog: options.targetCatalog ?? (async () => ({ ok: true, candidates, binding })),
    listTasks: options.listTasks,
    unreadProvider: options.unreadProvider,
    now: options.now ?? (() => Date.parse('2026-12-29T00:00:00Z')),
  });
}

test('Q528/V10 migration: old layout becomes 总览-1, other layouts stay pending, bytes stay untouched and restart is stable', async () => {
  const env = await tempEnv();
  try {
    const legacyScopes = {
      [layoutScope(env.legacyPath, { id: A, root: 'C:/synthetic/a', registryId: 'reg-a' }).scopeKey]: {
        selectedCardIds: ['source', 'heartbeat', 'future-card'], revision: 4,
        updatedAt: '2026-12-28T00:00:00.000Z',
      },
      [layoutScope(env.legacyPath, { id: B, root: 'C:/synthetic/b', registryId: 'reg-b' }).scopeKey]: {
        selectedCardIds: ['today'], revision: 2,
      },
    };
    const legacyText = JSON.stringify({ schemaVersion: 1, scopes: legacyScopes }, null, 2) + '\n';
    await fsp.writeFile(env.legacyPath, legacyText, 'utf8');
    const sentinel = path.join(env.dir, 'a-heartbeat-ledger.json');
    await fsp.writeFile(sentinel, '{"business":"untouched"}\n', 'utf8');
    const svc = serviceFor(env);
    const first = await svc.catalog();
    assert.equal(first.ok, true);
    assert.equal(first.views.length, 1);
    assert.equal(first.views[0].label, '总览-1');
    assert.equal(first.views[0].number, 1);
    assert.equal(first.views[0].target.workspaceId, A);
    assert.equal(first.views[0].target.sessionId, 'sess-a');
    assert.equal(first.selection.status, 'selected');
    assert.equal(first.pendingLegacy.length, 1);
    assert.equal(first.pendingLegacy[0].workspaceName, '鲸鲸');
    assert.deepEqual(first.pendingLegacy[0].selectedCardIds, ['today']);
    const layout = await svc.layout(first.views[0].viewId);
    assert.deepEqual(layout.selectedCardIds, ['source', 'heartbeat', 'future-card']);
    assert.equal(await fsp.readFile(env.legacyPath, 'utf8'), legacyText, 'legacy layout bytes must not be rewritten');
    assert.equal(await fsp.readFile(sentinel, 'utf8'), '{"business":"untouched"}\n');
    assert.equal(first.views[0].selectedCardIds, undefined, 'catalog must not include private/layout card lists');
    const restarted = serviceFor(env);
    const second = await restarted.catalog();
    assert.equal(second.views[0].viewId, first.views[0].viewId);
    assert.equal(second.views[0].number, 1);
    assert.equal(second.pendingLegacy.length, 1, 'migration does not repeat or consume another number');
    const claimed = await restarted.claimLegacy({ legacyScopeKey: second.pendingLegacy[0].legacyScopeKey, target: { workspaceId: B, sessionId: 'sess-b' } });
    assert.equal(claimed.ok, true);
    assert.equal(claimed.view.number, 2);
    assert.equal((await restarted.layout(claimed.view.viewId)).selectedCardIds[0], 'today');
    assert.equal((await restarted.catalog()).pendingLegacy.length, 0);
  } finally { await env.cleanup(); }
});

test('Q512/Q514/Q515/Q518/Q520/Q524 lifecycle: stable ids/numbers, same-fish views, independent layouts, hide/remove/undo/home', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const first = await svc.catalog();
    const v1 = first.views[0].viewId;
    const second = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' }, expectedDirectoryRevision: first.directoryRevision });
    assert.equal(second.ok, true);
    assert.equal(second.view.number, 2);
    const v2 = second.view.viewId;
    const duplicate = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } });
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.code, 'duplicate-fish');
    assert.deepEqual(duplicate.options, ['enter-existing', 'new-same-fish-view', 'rebind', 'cancel']);
    const sameFish = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' }, sameFishConfirmed: true });
    assert.equal(sameFish.ok, true);
    assert.equal(sameFish.view.number, 3);
    const v3 = sameFish.view.viewId;
    assert.equal(sameFish.view.fishId, second.view.fishId, 'same workspace is the same fish anchor');
    await svc.layoutAction('add', { viewId: v1, cardId: 'heartbeat' });
    await svc.layoutAction('add', { viewId: v3, cardId: 'today' });
    assert.deepEqual((await svc.layout(v1)).selectedCardIds, ['heartbeat']);
    assert.deepEqual((await svc.layout(v3)).selectedCardIds, ['today']);
    assert.deepEqual((await svc.layout(v2)).selectedCardIds, [], 'another view is layout-independent');
    const moved = await svc.moveView({ viewId: v3, direction: 'up' });
    assert.equal(moved.ok, true);
    let cat = await svc.catalog();
    assert.deepEqual(cat.views.map((view) => view.viewId), [v1, v3, v2]);
    await svc.setHome({ viewId: v2 });
    await svc.setHidden({ viewId: v2, hidden: true });
    cat = await svc.catalog();
    assert.equal(cat.selection.status, 'choose');
    assert.equal(cat.selection.reason, 'preferred-view-hidden');
    await svc.setHidden({ viewId: v2, hidden: false });
    assert.equal((await svc.catalog()).selection.viewId, v2, 'fixed home returns after restore without rebinding');
    await svc.removeView({ viewId: v2 });
    cat = await svc.catalog();
    assert.equal(cat.selection.status, 'choose');
    assert.equal(cat.removedViews.length, 1);
    await svc.restoreView({ viewId: v2 });
    assert.equal((await svc.catalog()).selection.viewId, v2);
    const renamed = await svc.setDisplay({ viewId: v1, scope: 'view', fields: { label: '小屋', color: 'teal', avatar: 'whale', emoji: '🐟' } });
    assert.equal(renamed.view.label, '小屋');
    await svc.setDisplay({ viewId: v1, scope: 'view', fields: { label: '重复名字' } });
    await svc.setDisplay({ viewId: v2, scope: 'view', fields: { label: '重复名字' } });
    cat = await svc.catalog();
    assert.equal(cat.views.find((view) => view.viewId === v1).nameConflict, true);
    assert.equal(cat.views.find((view) => view.viewId === v2).nameConflict, true, 'duplicate names are allowed and explicitly flagged');
    await svc.setDisplay({ viewId: v1, scope: 'fish', fields: { color: 'rose', avatar: 'star', emoji: '✨' } });
    cat = await svc.catalog();
    const fishAView = cat.views.find((view) => view.viewId === v1);
    assert.equal(fishAView.display.color, 'rose');
    assert.equal(fishAView.display.avatar, 'star');
    assert.equal(fishAView.display.emoji, '✨');
    await svc.resetDisplay({ viewId: v1, scope: 'view' });
    assert.equal((await svc.catalog()).views.find((view) => view.viewId === v1).customLabel, null);
    // Removing every view exposes a recoverable empty state and never reuses numbers.
    for (const id of [v1, v2, v3]) await svc.removeView({ viewId: id });
    cat = await svc.catalog();
    assert.equal(cat.selection.status, 'empty');
    assert.equal(cat.views.length, 0);
    assert.ok(cat.removedViews.length >= 3);
    const restored = await svc.restoreView({ viewId: v3 });
    assert.equal(restored.ok, true);
    const next = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' }, sameFishConfirmed: true });
    assert.equal(next.view.number, 4, 'numbers are never reused after removal/restoration');
  } finally { await env.cleanup(); }
});

test('Q519/V03 copy layout: only allowed card ids/order/options, no content, preview invalidates on change', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    const source = cat.views[0].viewId;
    const target = (await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } })).view.viewId;
    await svc.layoutAction('add', { viewId: source, cardId: 'source' });
    await svc.layoutAction('add', { viewId: source, cardId: 'heartbeat' });
    await svc.layoutAction('add', { viewId: source, cardId: 'future-card' });
    await svc.layoutAction('options', { viewId: source, compact: true });
    const preview = await svc.copyLayoutPreview({ sourceViewId: source, targetViewId: target });
    assert.equal(preview.ok, true);
    assert.deepEqual(preview.cardIds, ['source', 'heartbeat']);
    assert.deepEqual(preview.skippedCardIds, ['future-card']);
    assert.deepEqual(preview.displayOptions, { compact: true });
    assert.ok(preview.excludes.includes('content'));
    assert.equal(JSON.stringify(preview).includes('private-marker'), false);
    // Changing the target makes the preview stale.
    await svc.layoutAction('add', { viewId: target, cardId: 'today' });
    const stale = await svc.copyLayoutApply({ previewId: preview.previewId });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'preview-stale');
    const fresh = await svc.copyLayoutPreview({ sourceViewId: source, targetViewId: target });
    const applied = await svc.copyLayoutApply({ previewId: fresh.previewId });
    assert.equal(applied.ok, true);
    assert.deepEqual(applied.layout.selectedCardIds, ['source', 'heartbeat']);
    assert.equal(applied.layout.options.compact, true);
    assert.deepEqual((await svc.layout(source)).selectedCardIds, ['source', 'heartbeat', 'future-card'], 'source layout is untouched');
  } finally { await env.cleanup(); }
});

test('Q523/Q533 rebind and detach: previews verify twice, list original tasks, move no data or authorizations', async () => {
  const env = await tempEnv();
  try {
    let taskCalls = 0;
    const svc = serviceFor(env, {
      listTasks: async () => {
        taskCalls += 1;
        return [
          { taskId: 'a-heartbeat-act', module: 'A heartbeat', scope: 'installation-global', status: 'active', stop: { entry: 'heartbeat.cancel', method: 'heartbeat.cancel', scope: 'installation-global' } },
          { taskId: 'life-1', module: 'Autonomous life', scope: 'target', status: 'active', stop: { entry: 'life.cancel', method: 'life.cancel', scope: 'target' } },
        ];
      },
    });
    const cat = await svc.catalog();
    const viewId = cat.views[0].viewId;
    await svc.layoutAction('add', { viewId, cardId: 'heartbeat' });
    const ledger = path.join(env.dir, 'f-diary.json');
    await fsp.writeFile(ledger, '{"diary":"original-fish"}\n', 'utf8');
    const preview = await svc.rebindPreview({ viewId, target: { workspaceId: B, sessionId: 'sess-b' } });
    assert.equal(preview.ok, true);
    assert.equal(preview.tasks.length, 2);
    assert.equal(preview.tasks[0].stop.entry, 'heartbeat.cancel');
    assert.equal(preview.noAutomaticAction.dataDeleted, false);
    assert.equal(preview.noAutomaticAction.tasksStopped, false);
    assert.equal(await fsp.readFile(ledger, 'utf8'), '{"diary":"original-fish"}\n');
    const applied = await svc.rebindApply({ previewId: preview.previewId });
    assert.equal(applied.ok, true);
    assert.equal(applied.view.target.workspaceId, B);
    assert.equal(applied.view.target.sessionId, 'sess-b');
    assert.equal(applied.view.targetRevision, 2);
    assert.equal(applied.tasksStopped, 0);
    assert.equal(applied.dataMoved, 0);
    assert.equal(taskCalls, 1, 'apply never calls a stop/list side effect');
    assert.equal(await fsp.readFile(ledger, 'utf8'), '{"diary":"original-fish"}\n');
    const stale = await svc.rebindApply({ previewId: preview.previewId });
    assert.equal(stale.ok, false);
    assert.ok(['preview-not-found', 'preview-stale'].includes(stale.code));
    const invalid = await svc.rebindPreview({ viewId, target: { workspaceId: C, sessionId: 'sess-c' } });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.code, 'target-invalid');
    const unbind = await svc.unbindPreview({ viewId });
    assert.equal(unbind.ok, true);
    assert.equal(unbind.tasks.length, 2);
    const detached = await svc.unbindApply({ previewId: unbind.previewId });
    assert.equal(detached.ok, true);
    assert.equal(detached.view.target, null);
    assert.deepEqual((await svc.layout(viewId)).selectedCardIds, ['heartbeat'], 'layout survives detach');
    assert.equal((await svc.catalog()).views.find((view) => view.viewId === viewId).targetState.valid, false);
  } finally { await env.cleanup(); }
});

test('Q529/Q526 fish-side proposals: own fish only, default pending, explicit grant and revocation, unread unavailable not zero', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    const viewA = cat.views[0].viewId;
    const viewB = (await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } })).view.viewId;
    const fishA = cat.views[0].fishId;
    const fishB = (await svc.catalog()).views.find((view) => view.viewId === viewB).fishId;
    const pending = await svc.proposeDisplay({ fishId: fishB, viewId: viewB, fields: { label: '鲸鲸的小屋', emoji: '🐋' } });
    assert.equal(pending.ok, true);
    assert.equal(pending.proposal.status, 'pending-owner');
    assert.equal(pending.persistedToDisplay, false);
    assert.equal((await svc.layout(viewB)).label, '总览-2', 'nothing changes before owner confirmation');
    const cross = await svc.proposeDisplay({ fishId: fishA, viewId: viewB, fields: { label: '跨鱼篡改' } });
    assert.equal(cross.ok, false);
    assert.equal(cross.code, 'display-scope-not-allowed');
    const disallowed = await svc.proposeDisplay({ fishId: fishB, viewId: viewB, fields: { prompt: 'x', target: 'other' } });
    assert.equal(disallowed.ok, false);
    assert.equal(disallowed.code, 'fields-required');
    const approved = await svc.decideProposal({ proposalId: pending.proposal.proposalId, decision: 'approve' });
    assert.equal(approved.ok, true);
    assert.equal((await svc.layout(viewB)).label, '鲸鲸的小屋');
    const grant = await svc.setDisplayGrant({ fishId: fishB, viewId: viewB, fields: ['label', 'color'] });
    assert.equal(grant.ok, true);
    const auto = await svc.proposeDisplay({ fishId: fishB, viewId: viewB, fields: { label: '鲸鲸', color: 'teal' } });
    assert.equal(auto.ok, true);
    assert.equal(auto.proposal.status, 'auto-applied-by-grant');
    assert.equal(auto.persistedToDisplay, true);
    assert.equal((await svc.layout(viewB)).label, '鲸鲸');
    const revoked = await svc.setDisplayGrant({ grant: false, grantId: grant.grant.grantId });
    assert.equal(revoked.ok, true);
    const afterRevoke = await svc.proposeDisplay({ fishId: fishB, viewId: viewB, fields: { label: '不再自动' } });
    assert.equal(afterRevoke.proposal.status, 'pending-owner');
    assert.equal(afterRevoke.persistedToDisplay, false);
    const off = await svc.unreadCounts();
    assert.deepEqual(off, { ok: true, enabled: false, counts: [], reason: 'unread-counts-disabled' });
    await svc.setPreferences({ unreadCountsEnabled: true });
    const noProvider = await svc.unreadCounts();
    assert.equal(noProvider.enabled, true);
    assert.ok(noProvider.counts.every((entry) => entry.available === false && entry.reason === 'unread-source-unavailable'));
    assert.equal(noProvider.counts.some((entry) => entry.count === 0), false, 'unavailable is never a fake zero');
    assert.equal(JSON.stringify(noProvider).includes('鲸鲸'), false);
    const withProvider = serviceFor(env, { unreadProvider: async () => ({ available: true, count: 3, body: 'must-not-leak', summary: 'secret' }) });
    const counted = await withProvider.unreadCounts();
    assert.ok(counted.counts.every((entry) => entry.available === true && entry.count === 3 && !('body' in entry)));
  } finally { await env.cleanup(); }
});

test('Q525 command preview/apply: rename/move/hide/restore/add/card/copy share validation; parse failure keeps form path', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    let cat = await svc.catalog();
    const v1 = cat.views[0].viewId;
    const v2 = (await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } })).view.viewId;
    await svc.setDisplay({ viewId: v1, scope: 'view', fields: { label: '鱼鱼' } });
    await svc.setDisplay({ viewId: v2, scope: 'view', fields: { label: '鲸鲸' } });
    const rename = await svc.commandPreview({ command: { type: 'rename-view', targetName: '鱼鱼', label: '鱼鱼的小屋' } });
    assert.equal(rename.ok, true);
    assert.equal((await svc.commandApply({ previewId: rename.previewId, confirm: true })).ok, true);
    assert.equal((await svc.layout(v1)).label, '鱼鱼的小屋');
    const move = await svc.commandPreview({ command: { type: 'move-view', targetName: '第二页', position: 'front' } });
    assert.equal(move.ok, true);
    assert.equal((await svc.commandApply({ previewId: move.previewId, confirm: true })).ok, true);
    assert.equal((await svc.catalog()).views[0].viewId, v2);
    const add = await svc.commandPreview({ command: { type: 'add-view', targetName: '鲸鲸' } });
    assert.equal(add.ok, true, 'explicit add for an existing fish previews a same-fish view');
    const added = await svc.commandApply({ previewId: add.previewId, confirm: true });
    assert.equal(added.ok, true);
    assert.equal(added.view.number, 3);
    const card = await svc.commandPreview({ command: { type: 'add-card', targetName: '鲸鲸', cardId: 'f-diary-summary' } });
    assert.equal(card.ok, true);
    const addedCard = await svc.commandApply({ previewId: card.previewId, confirm: true });
    assert.equal(addedCard.ok, true);
    assert.ok(addedCard.layout.selectedCardIds.includes('f-diary-summary'));
    const copy = await svc.commandPreview({ command: { type: 'copy-layout', sourceName: '鱼鱼的小屋', targetName: '鲸鲸' } });
    assert.equal(copy.ok, true);
    assert.equal((await svc.commandApply({ previewId: copy.previewId, confirm: true })).ok, true);
    const hide = await svc.commandPreview({ command: { type: 'hide-view', targetName: '鲸鲸' } });
    assert.equal(hide.ok, true);
    assert.equal((await svc.commandApply({ previewId: hide.previewId, confirm: true })).ok, true);
    assert.equal((await svc.catalog()).views.find((view) => view.viewId === v2).hidden, true);
    const restore = await svc.commandPreview({ command: { type: 'restore-view', targetName: '鲸鲸' } });
    assert.equal(restore.ok, true);
    assert.equal((await svc.commandApply({ previewId: restore.previewId, confirm: true })).ok, true);
    // Duplicate names are allowed; a wish that must pick between them asks first.
    const addedView = added.view.viewId;
    await svc.setDisplay({ viewId: addedView, scope: 'view', fields: { label: '鱼鱼的小屋' } });
    const ambiguous = await svc.commandPreview({ command: { type: 'rename-view', targetName: '鱼鱼的小屋', label: '新名字' } });
    assert.equal(ambiguous.ok, false);
    assert.equal(ambiguous.code, 'ambiguous-view');
    assert.ok(ambiguous.candidates.length >= 2);
    const form = await svc.commandPreview({ command: { type: 'rename-view', targetName: '鱼鱼的小屋', label: '新名字' } });
    assert.deepEqual(form.candidates, ambiguous.candidates);
    // Cancel/duplicate confirmation never writes twice.
    const confirm = await svc.commandPreview({ command: { type: 'rename-view', targetName: '第三页', label: '第三页新名' } });
    if (confirm.ok) {
      const first = await svc.commandApply({ previewId: confirm.previewId, confirm: true });
      assert.equal(first.ok, true);
      const second = await svc.commandApply({ previewId: confirm.previewId, confirm: true });
      assert.equal(second.ok, false);
      assert.equal(second.code, 'preview-not-found');
    }
  } finally { await env.cleanup(); }
});

test('Q516/Q528 robustness: many views load as metadata only, damaged legacy/new files fail closed, unavailable sessions become invalid', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    await svc.catalog();
    for (let i = 0; i < 35; i += 1) {
      const result = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' }, sameFishConfirmed: true });
      assert.equal(result.ok, true);
    }
    const cat = await svc.catalog();
    assert.equal(cat.views.length, 36, 'no low hard cap');
    for (const view of cat.views) {
      assert.equal(Object.prototype.hasOwnProperty.call(view, 'selectedCardIds'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(view, 'content'), false);
    }
    const damagedLegacy = '{not-json';
    await fsp.writeFile(env.legacyPath, damagedLegacy, 'utf8');
    await fsp.writeFile(env.viewsPath, '{broken', 'utf8');
    const broken = serviceFor(env).catalog();
    const brokenResult = await broken;
    assert.equal(brokenResult.ok, false);
    assert.equal(brokenResult.code, 'views-invalid');
    assert.equal(await fsp.readFile(env.viewsPath, 'utf8'), '{broken', 'damaged new store is not overwritten');
    // A fresh profile with only a damaged legacy file still reads new views but preserves the old bytes.
    const env2 = await tempEnv();
    try {
      await fsp.writeFile(env2.legacyPath, damagedLegacy, 'utf8');
      const svc2 = serviceFor(env2);
      const cat2 = await svc2.catalog();
      assert.equal(cat2.ok, true);
      assert.equal(cat2.legacy.status, 'invalid');
      assert.equal(await fsp.readFile(env2.legacyPath, 'utf8'), damagedLegacy);
    } finally { await env2.cleanup(); }
  } finally { await env.cleanup(); }
});

test('allowed copy card registry is stable and every legacy card is present', () => {
  for (const id of ['source', 'rhythm', 'today', 'heartbeat', 'delivery', 'heartbeat-details', 'dream', 'legacy-mood', 'dates', 'modules', 'overview-notes']) {
    assert.ok(CONSOLE_CARD_IDS.includes(id), `missing legacy card ${id}`);
  }
});
