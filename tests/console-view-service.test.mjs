import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService, CONSOLE_CARD_IDS } from '../src/host/console-view-service.js';
import { layoutScope } from '../src/host/console-layout-service.js';
import { parseConsoleCommand } from '../src/core/console-commands.js';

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

function parsedCommand(text, lang = 'zh') {
  const parsed = parseConsoleCommand(text, { lang });
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  return parsed.command;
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

test('R1-01: fixed home never replaces the actual foreground view for a current-view wish', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    const vA = cat.views[0].viewId;
    const added = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } });
    const vB = added.view.viewId;
    await svc.setDisplay({ viewId: vA, scope: 'view', fields: { label: '鱼鱼' } });
    await svc.setDisplay({ viewId: vB, scope: 'view', fields: { label: '鲸鲸' } });
    await svc.setHome({ viewId: vA });
    const selected = await svc.select(vB);
    const afterSelect = await svc.catalog();
    assert.equal(afterSelect.selection.viewId, vA, 'fixed home still wins startup selection');
    const preview = await svc.commandPreview({
      command: { type: 'rename-view', targetName: null, label: '鲸鲸的小屋' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.command.viewId, vB, 'current view must be the foreground B, not fixed home A');
    assert.equal(preview.context.viewId, vB);
    const applied = await svc.commandApply({
      previewId: preview.previewId, confirm: true, viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal((await svc.layout(vB)).label, '鲸鲸的小屋');
    assert.equal((await svc.layout(vA)).label, '鱼鱼', 'home A must remain untouched');
  } finally { await env.cleanup(); }
});

test('R1-02: add-card resolves an explicit target and rejects unknown or ambiguous targets without touching current page', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    const vA = cat.views[0].viewId;
    const added = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } });
    const vB = added.view.viewId;
    await svc.setDisplay({ viewId: vA, scope: 'view', fields: { label: '鱼鱼' } });
    await svc.setDisplay({ viewId: vB, scope: 'view', fields: { label: '鲸鲸' } });
    const selected = await svc.select(vB);
    const targetA = await svc.commandPreview({
      command: { type: 'add-card', targetName: '鱼鱼', cardId: 'f-diary-summary' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(targetA.ok, true, JSON.stringify(targetA));
    assert.equal(targetA.command.viewId, vA, 'explicit targetName must resolve to fish-A view');
    const applied = await svc.commandApply({
      previewId: targetA.previewId, confirm: true, viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.ok((await svc.layout(vA)).selectedCardIds.includes('f-diary-summary'));
    assert.equal((await svc.layout(vB)).selectedCardIds.includes('f-diary-summary'), false, 'current B page must stay unchanged');
    const unknown = await svc.commandPreview({
      command: { type: 'add-card', targetName: '不存在的鱼', cardId: 'heartbeat' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.code, 'unknown-target');
    assert.equal((await svc.layout(vA)).selectedCardIds.includes('heartbeat'), false);
    assert.equal((await svc.layout(vB)).selectedCardIds.includes('heartbeat'), false);
    const missingId = await svc.commandPreview({
      command: { type: 'add-card', viewId: 'vw_' + 'f'.repeat(32), cardId: 'heartbeat' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(missingId.ok, false);
    assert.equal(missingId.code, 'view-not-found');
    // Duplicate names must be clarified instead of falling back to current.
    const secondB = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' }, sameFishConfirmed: true });
    await svc.setDisplay({ viewId: secondB.view.viewId, scope: 'view', fields: { label: '鲸鲸' } });
    const ambiguous = await svc.commandPreview({
      command: { type: 'add-card', targetName: '鲸鲸', cardId: 'heartbeat' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(ambiguous.ok, false);
    assert.equal(ambiguous.code, 'ambiguous-view');
    assert.equal(ambiguous.candidates.length, 2);
    assert.equal((await svc.layout(vB)).selectedCardIds.includes('heartbeat'), false);
  } finally { await env.cleanup(); }
});

test('R1-03: wish preview binds initiating view, target and binding revision while explicit cross-view operations still work', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const cat = await svc.catalog();
    const vA = cat.views[0].viewId;
    const added = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' } });
    const vB = added.view.viewId;
    await svc.setDisplay({ viewId: vA, scope: 'view', fields: { label: '鱼鱼' } });
    await svc.setDisplay({ viewId: vB, scope: 'view', fields: { label: '鲸鲸' } });
    const selected = await svc.select(vB);
    const preview = await svc.commandPreview({
      command: { type: 'rename-view', targetName: null, label: '鲸鲸的小屋' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    // Same directory revision, different foreground view: must not confirm.
    const wrongView = await svc.commandApply({
      previewId: preview.previewId, viewId: vA, viewRevision: selected.targetRevision, confirm: true,
    });
    assert.equal(wrongView.ok, false);
    assert.equal(wrongView.code, 'preview-scope-changed');
    assert.equal(wrongView.reason, 'origin-view-mismatch');
    assert.equal((await svc.layout(vB)).label, '鲸鲸');
    assert.equal((await svc.layout(vA)).label, '鱼鱼');
    const afterConflict = await svc.commandApply({
      previewId: preview.previewId, viewId: vB, viewRevision: selected.targetRevision, confirm: true,
    });
    assert.equal(afterConflict.ok, false);
    assert.equal(afterConflict.code, 'preview-not-found', 'a cross-view confirmation attempt invalidates the preview');

    const bindingPreview = await svc.commandPreview({
      command: { type: 'rename-view', targetName: null, label: '另一名字' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    const staleBinding = await svc.commandApply({
      previewId: bindingPreview.previewId, viewId: vB, viewRevision: selected.targetRevision + 7, confirm: true,
    });
    assert.equal(staleBinding.ok, false);
    assert.equal(staleBinding.code, 'view-target-changed');
    assert.equal((await svc.layout(vB)).label, '鲸鲸');

    // Explicit cross-view operation previewed and confirmed from the same
    // initiating view remains legitimate.
    const explicit = await svc.commandPreview({
      command: { type: 'add-card', targetName: '鱼鱼', cardId: 'heartbeat' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(explicit.ok, true, JSON.stringify(explicit));
    assert.equal(explicit.command.viewId, vA);
    const explicitApplied = await svc.commandApply({
      previewId: explicit.previewId, viewId: vB, viewRevision: selected.targetRevision, confirm: true,
    });
    assert.equal(explicitApplied.ok, true, JSON.stringify(explicitApplied));
    assert.ok((await svc.layout(vA)).selectedCardIds.includes('heartbeat'));
    assert.equal((await svc.layout(vB)).selectedCardIds.includes('heartbeat'), false);

    // A target layout change between preview and confirmation also invalidates.
    const later = await svc.commandPreview({
      command: { type: 'add-card', targetName: '鱼鱼', cardId: 'dates' },
      viewId: vB, viewRevision: selected.targetRevision,
    });
    assert.equal(later.ok, true);
    await svc.layoutAction('add', { viewId: vA, cardId: 'source' });
    const staleLayout = await svc.commandApply({
      previewId: later.previewId, viewId: vB, viewRevision: selected.targetRevision, confirm: true,
    });
    assert.equal(staleLayout.ok, false);
    assert.equal(staleLayout.code, 'preview-stale');
    assert.equal((await svc.layout(vA)).selectedCardIds.includes('dates'), false);
  } finally { await env.cleanup(); }
});

test('R2-01: exact names win over grammar suffixes for wishes and forms, shared commands keep exact targets, and current-page words remain current', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const initial = await svc.catalog();
    const vForeground = initial.views[0].viewId;
    await svc.setDisplay({ viewId: vForeground, scope: 'view', fields: { label: '前台' } });
    const addLabeled = async (label) => {
      const added = await svc.addView({
        target: { workspaceId: B, sessionId: 'sess-b' }, label, sameFishConfirmed: true,
      });
      assert.equal(added.ok, true, JSON.stringify(added));
      return added.view.viewId;
    };
    const vWorkPage = await addLabeled('工作页');
    const vWork = await addLabeled('工作');
    const vWorkOverview = await addLabeled('工作总览');
    const vWorkView = await addLabeled('工作视图');
    const vWorkPageEn = await addLabeled('Work Page');
    const vWorkEn = await addLabeled('Work');
    const vCurrentLabel = await addLabeled('当前页');
    const selected = await svc.select(vForeground);
    assert.equal(selected.ok, true, JSON.stringify(selected));
    const viewRevision = selected.targetRevision;
    const previewWish = async (text, lang = 'zh') => await svc.commandPreview({
      command: parsedCommand(text, lang), source: 'wish', viewId: vForeground, viewRevision,
    });
    const previewForm = async (command) => await svc.commandPreview({
      command, source: 'form', viewId: vForeground, viewRevision,
    });
    const apply = async (preview) => await svc.commandApply({
      previewId: preview.previewId, confirm: true, viewId: vForeground, viewRevision,
    });

    const zhPage = await previewWish('把日记卡加到工作页');
    assert.equal(zhPage.ok, true, JSON.stringify(zhPage));
    assert.equal(zhPage.command.viewId, vWorkPage, 'the complete custom label must win over the "工作" base');
    assert.equal((await apply(zhPage)).ok, true);
    assert.ok((await svc.layout(vWorkPage)).selectedCardIds.includes('f-diary-summary'));
    assert.equal((await svc.layout(vWork)).selectedCardIds.includes('f-diary-summary'), false, 'non-target base must stay unchanged');

    const enPage = await previewWish('Add the heartbeat card to Work Page', 'en');
    assert.equal(enPage.ok, true, JSON.stringify(enPage));
    assert.equal(enPage.command.viewId, vWorkPageEn, 'the complete English label must win over "Work"');
    assert.equal((await apply(enPage)).ok, true);
    assert.ok((await svc.layout(vWorkPageEn)).selectedCardIds.includes('heartbeat'));
    assert.equal((await svc.layout(vWorkEn)).selectedCardIds.includes('heartbeat'), false, 'English non-target base must stay unchanged');

    const exactWishCases = [
      ['把日记卡加到工作总览', vWorkOverview],
      ['把日记卡加到工作视图', vWorkView],
      ['把日记卡加到「工作页」', vWorkPage],
      ['把日记卡加到“工作总览”', vWorkOverview],
      ['给工作页加一张日记卡', vWorkPage],
      ['Add the diary card to "Work Page"', vWorkPageEn, 'en'],
      ["Add the diary card to 'Work Page'", vWorkPageEn, 'en'],
      ['Add the diary card to the Work Page', vWorkPageEn, 'en'],
      ['Add the diary card to Work', vWorkEn, 'en'],
    ];
    for (const [text, expectedView, lang = 'zh'] of exactWishCases) {
      const preview = await previewWish(text, lang);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.command.viewId, expectedView, text);
    }

    const formCases = [
      [{ type: 'add-card', targetName: '工作页', cardId: 'dates' }, vWorkPage],
      [{ type: 'add-card', targetName: 'Work Page', cardId: 'dates' }, vWorkPageEn],
      [{ type: 'rename-view', targetName: '工作页', label: '新名字' }, vWorkPage],
      [{ type: 'move-view', targetName: '工作页', position: 'down' }, vWorkPage],
      [{ type: 'hide-view', targetName: '工作页' }, vWorkPage],
      [{ type: 'restore-view', targetName: '工作页' }, vWorkPage],
      [{ type: 'remove-card', targetName: '工作页', cardId: 'source' }, vWorkPage],
    ];
    for (const [command, expectedView] of formCases) {
      const preview = await previewForm(command);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.command.viewId, expectedView, JSON.stringify(command));
    }
    const copy = await previewForm({ type: 'copy-layout', sourceName: '工作页', targetName: 'Work Page' });
    assert.equal(copy.ok, true, JSON.stringify(copy));
    assert.equal(copy.command.sourceViewId, vWorkPage);
    assert.equal(copy.command.targetViewId, vWorkPageEn);

    // "当前页" and "current page" keep their grammar meaning even when a
    // view literally carries the custom label 当前页.
    const currentZh = await previewWish('把心跳卡加到当前页');
    assert.equal(currentZh.ok, true, JSON.stringify(currentZh));
    assert.equal(currentZh.command.viewId, vForeground);
    assert.notEqual(currentZh.command.viewId, vCurrentLabel);
    assert.equal((await apply(currentZh)).ok, true);
    assert.ok((await svc.layout(vForeground)).selectedCardIds.includes('heartbeat'));
    assert.equal((await svc.layout(vCurrentLabel)).selectedCardIds.includes('heartbeat'), false);
    const currentEn = await previewWish('Add the diary card to the current page', 'en');
    assert.equal(currentEn.ok, true, JSON.stringify(currentEn));
    assert.equal(currentEn.command.viewId, vForeground);
  } finally { await env.cleanup(); }
});

test('R2-01: suffix fallback happens only after an exact miss, rejects unknown and ambiguous bases, and is limited to wish grammar', async () => {
  const env = await tempEnv();
  try {
    const svc = serviceFor(env);
    const initial = await svc.catalog();
    const vForeground = initial.views[0].viewId;
    await svc.setDisplay({ viewId: vForeground, scope: 'view', fields: { label: '前台' } });
    const addLabeled = async (label) => {
      const added = await svc.addView({
        target: { workspaceId: B, sessionId: 'sess-b' }, label, sameFishConfirmed: true,
      });
      assert.equal(added.ok, true, JSON.stringify(added));
      return added.view.viewId;
    };
    const vWork = await addLabeled('工作');
    const vWorkEn = await addLabeled('Work');
    const selected = await svc.select(vForeground);
    assert.equal(selected.ok, true, JSON.stringify(selected));
    const viewRevision = selected.targetRevision;
    const previewWish = async (text, lang = 'zh') => await svc.commandPreview({
      command: parsedCommand(text, lang), source: 'wish', viewId: vForeground, viewRevision,
    });
    const previewForm = async (command) => await svc.commandPreview({
      command, source: 'form', viewId: vForeground, viewRevision,
    });
    const apply = async (preview) => await svc.commandApply({
      previewId: preview.previewId, confirm: true, viewId: vForeground, viewRevision,
    });
    const snapshots = async (ids) => await Promise.all(ids.map(async (id) => ({ id, cards: (await svc.layout(id)).selectedCardIds })));
    const ids = [vForeground, vWork, vWorkEn];

    const zhFallback = await previewWish('把日记卡加到工作页');
    assert.equal(zhFallback.ok, true, JSON.stringify(zhFallback));
    assert.equal(zhFallback.command.viewId, vWork, 'no exact 工作页 exists, so the 页 suffix may fall back to 工作');
    assert.equal((await apply(zhFallback)).ok, true);
    assert.ok((await svc.layout(vWork)).selectedCardIds.includes('f-diary-summary'));
    assert.equal((await svc.layout(vForeground)).selectedCardIds.includes('f-diary-summary'), false);
    const zhOverview = await previewWish('把心跳卡加到工作总览');
    const zhView = await previewWish('把纪念日卡加到工作视图');
    const zhAlternative = await previewWish('给工作页加一张日记卡');
    for (const preview of [zhOverview, zhView, zhAlternative]) {
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.command.viewId, vWork);
    }

    const enFallback = await previewWish('Add the heartbeat card to Work Page', 'en');
    assert.equal(enFallback.ok, true, JSON.stringify(enFallback));
    assert.equal(enFallback.command.viewId, vWorkEn, 'no exact Work Page exists, so the page suffix may fall back to Work');
    assert.equal((await apply(enFallback)).ok, true);
    assert.ok((await svc.layout(vWorkEn)).selectedCardIds.includes('heartbeat'));
    assert.equal((await svc.layout(vWork)).selectedCardIds.includes('heartbeat'), false, 'the base 工作 view must remain the non-target');
    const enExactWork = await previewWish('Add the diary card to Work', 'en');
    assert.equal(enExactWork.ok, true, JSON.stringify(enExactWork));
    assert.equal(enExactWork.command.viewId, vWorkEn);
    const zhExactWork = await previewWish('把日记卡加到工作');
    assert.equal(zhExactWork.ok, true, JSON.stringify(zhExactWork));
    assert.equal(zhExactWork.command.viewId, vWork);

    // The same resolver path is used by the other parsed target commands and
    // copy-layout; a wish may use a grammar suffix, while full names still win.
    const sharedWishCases = [
      ['把工作页改名为工作二', 'viewId', vWork],
      ['把工作页移到最前', 'viewId', vWork],
      ['隐藏工作页', 'viewId', vWork],
      ['恢复工作页', 'viewId', vWork],
    ];
    for (const [text, field, expected] of sharedWishCases) {
      const preview = await previewWish(text);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      assert.equal(preview.command[field], expected, text);
    }
    const copyWish = await previewWish('只复制工作页的布局给 Work');
    assert.equal(copyWish.ok, true, JSON.stringify(copyWish));
    assert.equal(copyWish.command.sourceViewId, vWork);
    assert.equal(copyWish.command.targetViewId, vWorkEn);

    // A form target is a literal full name, not a grammar string: a missing
    // suffixed name must not silently select a different base view.
    const formStrict = await previewForm({ type: 'add-card', targetName: '工作页', cardId: 'dream' });
    assert.equal(formStrict.ok, false);
    assert.equal(formStrict.code, 'unknown-target');

    const beforeUnknown = JSON.stringify(await snapshots(ids));
    for (const [text, lang] of [['把梦卡加到不存在页', 'zh'], ['Add the dream card to Missing Page', 'en']]) {
      const preview = await previewWish(text, lang);
      assert.equal(preview.ok, false, text);
      assert.equal(preview.code, 'unknown-target', text);
    }
    assert.equal(JSON.stringify(await snapshots(ids)), beforeUnknown, 'unknown targets must not change any layout');

    // Once the base name itself is duplicated, suffix fallback must clarify
    // rather than pick one of the matching views.
    const duplicateWork = await addLabeled('工作');
    const duplicateWorkEn = await addLabeled('Work');
    const ambiguousIds = [...ids, duplicateWork, duplicateWorkEn];
    const beforeAmbiguous = JSON.stringify(await snapshots(ambiguousIds));
    for (const [text, lang] of [['把梦卡加到工作页', 'zh'], ['Add the dream card to Work Page', 'en']]) {
      const preview = await previewWish(text, lang);
      assert.equal(preview.ok, false, text);
      assert.equal(preview.code, 'ambiguous-view', text);
      assert.equal(preview.candidates.length, 2, text);
    }
    assert.equal(JSON.stringify(await snapshots(ambiguousIds)), beforeAmbiguous, 'ambiguous suffixes must not change any layout');
  } finally { await env.cleanup(); }
});

test('allowed copy card registry is stable and every legacy card is present', () => {
  for (const id of ['source', 'rhythm', 'today', 'heartbeat', 'delivery', 'heartbeat-details', 'dream', 'legacy-mood', 'dates', 'modules', 'overview-notes']) {
    assert.ok(CONSOLE_CARD_IDS.includes(id), `missing legacy card ${id}`);
  }
});

test('R1-05: a verified native DSH UUID is stored as the canonical Soulheart ws_ id in views, duplicate checks and rebinding', async () => {
  const env = await tempEnv();
  try {
    const nativeA = '77777777-7777-4777-8777-777777777777';
    const canonical = (id) => id === nativeA ? A : id;
    const verify = async (target) => {
      const workspace = candidates.find((item) => item.workspaceId === canonical(target.workspaceId));
      if (!workspace) return { ok: false, code: 'workspace-not-registered', failure: { reason: 'workspace-not-registered' } };
      const session = target.sessionId ? workspace.sessions.find((item) => item.sessionId === target.sessionId) : null;
      if (target.sessionId && !session) return { ok: false, code: 'session-not-registered', failure: { reason: 'session-not-registered' } };
      if (session && !session.selectable) return { ok: false, code: 'session-unavailable', failure: { reason: 'session-unavailable' } };
      return { ok: true, revision: 3, verified: {
        workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName, registryId: workspace.registryId,
        sessionId: target.sessionId ?? null, sessionLabel: session?.sessionLabel ?? null,
      } };
    };
    const svc = serviceFor(env, {
      binding: null,
      verifyTarget: verify,
      verifyTargets: async (targets) => ({ ok: true, results: await Promise.all(targets.map((target) => verify(target))) }),
    });
    const before = await svc.catalog();
    const added = await svc.addView({ target: { workspaceId: nativeA, sessionId: 'sess-a' },
      expectedDirectoryRevision: before.directoryRevision });
    assert.equal(added.ok, true, JSON.stringify(added));
    assert.equal(added.view.target.workspaceId, A);
    assert.equal(added.view.target.sessionId, 'sess-a');
    const duplicate = await svc.addView({ target: { workspaceId: nativeA, sessionId: 'sess-a' } });
    assert.equal(duplicate.code, 'duplicate-fish', 'native UUID duplicate detection uses the canonical internal id');
    const inspected = await svc.inspectTarget({ target: { workspaceId: nativeA, sessionId: 'sess-a' } });
    assert.equal(inspected.ok, true);
    assert.equal(inspected.target.workspaceId, A);
    assert.equal(inspected.duplicate, true);
    const catB = await svc.catalog();
    const addB = await svc.addView({ target: { workspaceId: B, sessionId: 'sess-b' },
      expectedDirectoryRevision: catB.directoryRevision });
    assert.equal(addB.ok, true, JSON.stringify(addB));
    const preview = await svc.rebindPreview({ viewId: addB.view.viewId, target: { workspaceId: nativeA, sessionId: 'sess-a2' } });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.newTarget.workspaceId, A);
    const dir = await svc.catalog();
    const rebound = await svc.rebindApply({ previewId: preview.previewId, expectedDirectoryRevision: dir.directoryRevision });
    assert.equal(rebound.ok, true, JSON.stringify(rebound));
    const after = await svc.catalog();
    const view = after.views.find((item) => item.viewId === addB.view.viewId);
    assert.equal(view.target.workspaceId, A);
    assert.equal(view.target.sessionId, 'sess-a2');
  } finally { await env.cleanup(); }
});
