import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createAuthorizationCenterService } from '../src/host/authorization-center-service.js';
import { createIndividualLifecycleService } from '../src/host/individual-lifecycle-service.js';

const W = 'ws_test_workspace';
const S1 = 'sess-1';
const S2 = 'sess-2';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXsAAAAASUVORK5CYII=';

async function setup(probeOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-lifecycle418-'));
  const clock = { value: 1_800_000_000_000 };
  const viewsPath = path.join(dir, 'console-views.json');
  const createViews = () => createConsoleViewService({
    viewsPath,
    now: () => clock.value,
    verifyTarget: async (target) => ({
      ok: true,
      verified: { workspaceId: target.workspaceId, sessionId: target.sessionId, workspaceName: '测试工作区', sessionLabel: `会话 ${target.sessionId}` },
    }),
  });
  const views = createViews();
  const center = createAuthorizationCenterService({
    statePath: path.join(dir, 'authorization-center.json'),
    now: () => clock.value,
    directory: () => views.catalog(),
    verifyChannel: async () => ({ ok: true, valid: true }),
    pauseRuntime: async ({ scopes }) => ({
      ok: true,
      items: [{ key: 'G-proactive:test', module: 'G-proactive', status: 'paused', scope: scopes[0] ?? 'installation', versionAfter: 1 }],
    }),
    resumeRuntime: async ({ items }) => ({ ok: true, items: items.map((item) => ({ key: item.key, module: item.module, status: item.status === 'paused' ? 'resumed' : 'skipped' })) }),
  });
  const probes = {
    probeIndividualConfig: async () => ({ ok: true, present: false, settings: false, overrides: 0, templatesReferencing: 0 }),
    probeSessionRecords: async () => ({ ok: true, modules: [] }),
    probeWorkspaceShared: async () => ({ ok: true, modules: [{ module: 'h-memory', present: true, detail: 'shared' }] }),
    probeHeartbeat: async () => ({ ok: true, status: 'off', sessionId: null }),
    verifyTargets: async (targets) => ({ ok: true, results: targets.map(() => ({ ok: true })) }),
    ...probeOverrides,
  };
  const lifecycle = createIndividualLifecycleService({
    statePath: path.join(dir, 'individual-lifecycle.json'),
    now: () => clock.value,
    consoleViews: views,
    authorizationCenter: center,
    probes,
  });
  return { dir, clock, views, center, lifecycle, createViews };
}

async function bind(views, individualId, sessionId) {
  const preview = await views.bindChannelPreview({ individualId, target: { workspaceId: W, sessionId } });
  assert.equal(preview.ok, true);
  return await views.bindChannelApply({ previewId: preview.previewId });
}

test('Q644: create requires a non-empty name, preview, confirmation and is idempotent; refresh/cancel creates nothing', async () => {
  const h = await setup();
  const before = await h.views.catalog();
  assert.equal(before.individuals.length, 0);
  const blank = await h.views.createIndividualPreview({ label: '   ' });
  assert.equal(blank.ok, false);
  assert.equal(blank.code, 'individual-name-required');
  const preview = await h.views.createIndividualPreview({ label: '问号空个体', emoji: '❓', color: 'blue', avatar: 'whale' });
  assert.equal(preview.ok, true);
  assert.equal(preview.wrote, false);
  assert.equal((await h.views.catalog()).individuals.length, 0, 'opening/previewing the form creates nothing');
  assert.equal((await h.views.createIndividualApply({ previewId: preview.previewId, confirmationToken: 'bad', confirm: true })).ok, false);
  assert.equal((await h.views.createIndividualApply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false })).ok, false);
  assert.equal((await h.views.catalog()).individuals.length, 0, 'cancelling or unconfirmed creates nothing');
  const applied = await h.views.createIndividualApply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, operationId: 'op-create-1' });
  assert.equal(applied.ok, true);
  assert.equal(applied.individual.label, '问号空个体');
  const replay = await h.views.createIndividualApply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, operationId: 'op-create-1' });
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotent, true);
  assert.equal((await h.views.catalog()).individuals.length, 1, 'double submit and stale preview create no extra individual');
  // duplicate names are allowed; short ids distinguish
  const second = await h.views.createIndividualPreview({ label: '问号空个体' });
  const applied2 = await h.views.createIndividualApply({ previewId: second.previewId, confirmationToken: second.confirmationToken, confirm: true });
  assert.equal(applied2.ok, true);
  assert.equal(second.preview.sameNameCount, 1);
  const catalog = await h.views.catalog();
  const same = catalog.individuals.filter((item) => item.label === '问号空个体');
  assert.equal(same.length, 2);
  assert.notEqual(same[0].shortId, same[1].shortId);
  // rename does not change id
  const renamed = await h.views.setIndividualDisplay({ individualId: applied.individual.individualId, label: '改名了' });
  assert.equal(renamed.individual.individualId, applied.individual.individualId);
  // restart persistence
  const reopened = h.createViews();
  const catalog2 = await reopened.catalog();
  assert.equal(catalog2.individuals.length, 2);
  assert.equal(catalog2.individuals.some((item) => item.label === '改名了'), true);
});

test('Q645: preset, emoji and local image; format/size limits; persisted copy survives restart; reset clears', async () => {
  const h = await setup();
  const created = await h.views.createIndividualPreview({ label: '头像鱼', avatar: 'whale', emoji: '🐋' });
  const id = (await h.views.createIndividualApply({ previewId: created.previewId, confirmationToken: created.confirmationToken, confirm: true })).individual.individualId;
  const badMime = await h.views.previewIndividualAvatar({ individualId: id, dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' });
  assert.equal(badMime.ok, false);
  assert.equal(badMime.code, 'avatar-image-format-not-allowed');
  const fakePng = await h.views.previewIndividualAvatar({ individualId: id, dataUrl: 'data:image/png;base64,aGVsbG8=' });
  assert.equal(fakePng.ok, false);
  assert.equal(fakePng.code, 'avatar-image-content-mismatch');
  const tooBig = Buffer.alloc(96 * 1024 + 1, 0x41);
  const big = await h.views.previewIndividualAvatar({ individualId: id, dataUrl: `data:image/png;base64,${tooBig.toString('base64')}` });
  assert.equal(big.ok, false);
  assert.equal(big.code, 'avatar-image-too-large');
  const preview = await h.views.previewIndividualAvatar({ individualId: id, dataUrl: PNG });
  assert.equal(preview.ok, true);
  assert.equal(preview.limits.upload, false);
  const wrong = await h.views.applyIndividualAvatar({ previewId: preview.previewId, confirmationToken: 'nope', confirm: true });
  assert.equal(wrong.ok, false);
  const applied = await h.views.applyIndividualAvatar({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal(applied.individual.avatarImage, PNG);
  assert.equal(applied.individual.avatar, null);
  // persisted copy readable after restart
  const reopened = h.createViews();
  const afterRestart = (await reopened.catalog()).individuals.find((item) => item.individualId === id);
  assert.equal(afterRestart.avatarImage, PNG);
  // preset change clears local image
  const preset = await reopened.setIndividualDisplay({ individualId: id, avatar: 'wave' });
  assert.equal(preset.individual.avatar, 'wave');
  assert.equal(preset.individual.avatarImage, null);
  // set local image again then reset to default
  const preview2 = await reopened.previewIndividualAvatar({ individualId: id, dataUrl: PNG });
  await reopened.applyIndividualAvatar({ previewId: preview2.previewId, confirmationToken: preview2.confirmationToken, confirm: true });
  const reset = await reopened.resetIndividualAvatar({ individualId: id });
  assert.equal(reset.ok, true);
  assert.equal(reset.individual.avatarImage, null);
  assert.equal(reset.individual.avatar, null);
  // duplicate-name creation includes short ids for confirmation
  const dup = await reopened.createIndividualPreview({ label: '头像鱼' });
  assert.equal(dup.preview.warnings.includes('duplicate-name-allowed-short-id-distinguishes'), true);
  const beforeRestartLocal = await reopened.catalog();
  assert.equal(beforeRestartLocal.individuals.find((item) => item.individualId === id).avatarImage, null);
});

test('Q639/Q640: empty individual deletion previews associations/impact, requires confirmation and removes only its record and views', async () => {
  const h = await setup();
  const emptyCreated = await h.views.createIndividualPreview({ label: '问号', avatar: 'bubble' });
  const emptyId = (await h.views.createIndividualApply({ previewId: emptyCreated.previewId, confirmationToken: emptyCreated.confirmationToken, confirm: true })).individual.individualId;
  const otherCreated = await h.views.createIndividualPreview({ label: '乙鱼' });
  const otherId = (await h.views.createIndividualApply({ previewId: otherCreated.previewId, confirmationToken: otherCreated.confirmationToken, confirm: true })).individual.individualId;
  await bind(h.views, otherId, S2);
  // empty individual has a view (association), no data/config/grant/channel/history
  const viewAdded = await h.views.addView({ target: { workspaceId: W, sessionId: S1 }, individualId: emptyId });
  assert.equal(viewAdded.ok, true);
  const preview = await h.lifecycle.preview({ action: 'delete', individualId: emptyId });
  assert.equal(preview.ok, true);
  assert.equal(preview.canApply, true);
  assert.equal(preview.assessment.association.individual.shortId, emptyId.slice(-6));
  assert.equal(preview.assessment.association.views.length, 1);
  assert.equal(preview.assessment.association.channels.length, 0);
  assert.equal(preview.assessment.isolation.moduleWrites, 0);
  assert.equal(preview.assessment.workspaceShared[0].modules.length > 0, true, 'shared workspace data is reported but never attributed');
  // cancel / wrong token leaves everything unchanged
  const beforeText = fs.readFileSync(path.join(h.dir, 'console-views.json'), 'utf8');
  assert.equal((await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false })).ok, false);
  assert.equal((await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: 'wrong', confirm: true })).ok, false);
  assert.equal(fs.readFileSync(path.join(h.dir, 'console-views.json'), 'utf8'), beforeText);
  const applied = await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, operationId: 'op-delete-1' });
  assert.equal(applied.ok, true);
  assert.equal(applied.removedViewIds.length, 1);
  assert.equal(applied.dataTouched.moduleLedgers, false);
  const catalog = await h.views.catalog();
  assert.equal(catalog.individuals.some((item) => item.individualId === emptyId), false);
  assert.equal(catalog.views.some((item) => item.fishId === emptyId), false);
  // the other fish's data/channel/view remain unchanged
  const other = catalog.individuals.find((item) => item.individualId === otherId);
  assert.equal(other.label, '乙鱼');
  assert.equal(catalog.channels.filter((channel) => channel.individualId === otherId && channel.status === 'active').length, 1);
  // restart: deleted individual does not reappear
  const reopened = h.createViews();
  assert.equal((await reopened.catalog()).individuals.some((item) => item.individualId === emptyId), false);
});

test('Q640: permanent delete is blocked for config, channels, authorizations and history; archive is the default', async () => {
  const h = await setup();
  const made = await h.views.createIndividualPreview({ label: '有数据鱼' });
  const id = (await h.views.createIndividualApply({ previewId: made.previewId, confirmationToken: made.confirmationToken, confirm: true })).individual.individualId;
  await bind(h.views, id, S1);
  const channelBlocked = await h.lifecycle.preview({ action: 'delete', individualId: id });
  assert.equal(channelBlocked.ok, false);
  assert.equal(channelBlocked.code, 'delete-blocked');
  assert.ok(channelBlocked.blockers.some((item) => item.code === 'individual-channels-present'));
  // authorization rule also blocks
  const rule = await h.center.preview({ kind: 'set-rule', individualId: id, operation: 'f.diary.autonomous-write', mode: 'session', channelKey: `${W}|${S1}` });
  const appliedRule = await h.center.apply({ previewId: rule.previewId, confirmationToken: rule.confirmationToken, confirm: true });
  assert.equal(appliedRule.ok, true);
  const authBlocked = await h.lifecycle.preview({ action: 'delete', individualId: id });
  assert.equal(authBlocked.ok, false);
  assert.ok(authBlocked.blockers.some((item) => item.code === 'authorization-references'));
  // config probe present blocks another individual
  const h2 = await setup({ probeIndividualConfig: async () => ({ ok: true, present: true, settings: true, overrides: 1, templatesReferencing: 0 }) });
  const made2 = await h2.views.createIndividualPreview({ label: '配置鱼' });
  const id2 = (await h2.views.createIndividualApply({ previewId: made2.previewId, confirmationToken: made2.confirmationToken, confirm: true })).individual.individualId;
  const configBlocked = await h2.lifecycle.preview({ action: 'delete', individualId: id2 });
  assert.equal(configBlocked.ok, false);
  assert.ok(configBlocked.blockers.some((item) => item.code === 'individual-config-present'));
  // unreadable config blocks too (never assume zero)
  const h3 = await setup({ probeIndividualConfig: async () => ({ ok: false, code: 'config-unreadable' }) });
  const made3 = await h3.views.createIndividualPreview({ label: '读不到鱼' });
  const id3 = (await h3.views.createIndividualApply({ previewId: made3.previewId, confirmationToken: made3.confirmationToken, confirm: true })).individual.individualId;
  const unreadable = await h3.lifecycle.preview({ action: 'delete', individualId: id3 });
  assert.equal(unreadable.ok, false);
  assert.ok(unreadable.blockers.some((item) => item.code === 'individual-config-unreadable'));
});

test('Q641/Q642: archive blocks new bindings, pauses exclusive tasks, keeps data; restore requires explicit re-confirmation and does not revive revoked items', async () => {
  const h = await setup({
    probeHeartbeat: async () => ({ ok: true, status: 'active', sessionId: S1 }),
    probeSessionRecords: async ({ sessionId }) => ({
      ok: true,
      modules: sessionId === S1
        ? [{ id: 'f-diary', module: 'F', present: true, count: 2, task: false }, { id: 'g-proactive', module: 'G', present: true, count: 1, task: true }]
        : [],
    }),
  });
  const made = await h.views.createIndividualPreview({ label: '甲乙鱼' });
  const id = (await h.views.createIndividualApply({ previewId: made.previewId, confirmationToken: made.confirmationToken, confirm: true })).individual.individualId;
  await bind(h.views, id, S1);
  // one live rule and one revoked rule; one extra rule to be paused by center
  const live = await h.center.preview({ kind: 'set-rule', individualId: id, channelKey: `${W}|${S1}`, operation: 'f.diary.autonomous-write', mode: 'longterm' });
  await h.center.apply({ previewId: live.previewId, confirmationToken: live.confirmationToken, confirm: true });
  const revokedRule = await h.center.preview({ kind: 'set-rule', individualId: id, channelKey: `${W}|${S1}`, operation: 'life.share', mode: 'longterm' });
  await h.center.apply({ previewId: revokedRule.previewId, confirmationToken: revokedRule.confirmationToken, confirm: true });
  await h.center.revoke({ individualId: id, channelKey: `${W}|${S1}`, operation: 'life.share', confirm: true });
  const preview = await h.lifecycle.preview({ action: 'archive', individualId: id });
  assert.equal(preview.ok, true);
  assert.equal(preview.assessment.data.some((item) => item.id === 'f-diary' && item.count === 2), true);
  assert.equal(preview.assessment.checks.heartbeat.installationGlobal, true);
  assert.equal(preview.assessment.tasks.some((item) => item.id === 'a-heartbeat' && item.status === 'not-stopped-installation-global'), true);
  const applied = await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal(applied.archived.status, 'archived');
  assert.equal(applied.pause.ok, true);
  assert.equal(applied.pause.items[0].status, 'paused');
  assert.equal(applied.dataPreserved, true);
  const afterArchive = await h.views.catalog();
  assert.equal(afterArchive.individuals.find((item) => item.individualId === id).status, 'archived');
  assert.equal(afterArchive.channels.filter((channel) => channel.individualId === id && channel.status === 'active').length, 1, 'binding record kept');
  // new activity is blocked
  const newBind = await h.views.bindChannelPreview({ individualId: id, target: { workspaceId: W, sessionId: S2 } });
  assert.equal(newBind.ok, false);
  assert.equal(newBind.code, 'individual-archived');
  const screened = await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 });
  assert.equal(screened.allow, false);
  assert.equal(screened.code, 'authorization-archived');
  const archivedView = await h.center.view({ individualId: id, channelKey: `${W}|${S1}` });
  assert.equal(archivedView.pause.individual.active, true);
  assert.equal(archivedView.rules.find((rule) => rule.operation === 'f.diary.autonomous-write').status, 'suspended');
  // restore preview and apply
  const restorePreview = await h.lifecycle.preview({ action: 'restore', individualId: id });
  assert.equal(restorePreview.ok, true);
  assert.equal(restorePreview.assessment.checks.targetChecks.length, 1);
  const restored = await h.lifecycle.apply({ previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true });
  assert.equal(restored.ok, true);
  assert.equal(restored.restored, true);
  assert.equal(restored.tasksResumed, 0);
  assert.equal(restored.missedEventsReplayed, 0);
  assert.equal(restored.authorizationReconfirmRequired, true);
  assert.equal(restored.pauseStillActive, true, 'archive pause remains until an explicit centre resume');
  const afterRestore = await h.views.catalog();
  assert.equal(afterRestore.individuals.find((item) => item.individualId === id).status, 'active');
  // revoked rule stays revoked; live rule stays but paused until explicit resume
  const restoredCenter = await h.center.view({ individualId: id, channelKey: `${W}|${S1}` });
  assert.equal(restoredCenter.rules.some((rule) => rule.operation === 'life.share' && !rule.revokedAt), false);
  assert.equal(restoredCenter.rules.find((rule) => rule.operation === 'f.diary.autonomous-write').status, 'paused');
  // explicit resume after restore is required
  const resume = await h.center.resume({ scope: 'individual', individualId: id, confirm: true });
  assert.equal(resume.ok, true);
  const liveAfter = await h.center.view({ individualId: id, channelKey: `${W}|${S1}` });
  assert.equal(liveAfter.rules.find((rule) => rule.operation === 'f.diary.autonomous-write').status, 'active');
  // view-level binding conflicts on restore are reported, not auto-rebound
  const h2 = await setup({ verifyTargets: async (targets) => ({ ok: true, results: targets.map(() => ({ ok: false, failure: { reason: 'session-missing' } })) }) });
  const x = await h2.views.createIndividualPreview({ label: '冲突鱼' });
  const xid = (await h2.views.createIndividualApply({ previewId: x.previewId, confirmationToken: x.confirmationToken, confirm: true })).individual.individualId;
  await bind(h2.views, xid, S1);
  const ap = await h2.lifecycle.preview({ action: 'archive', individualId: xid });
  assert.equal((await h2.lifecycle.apply({ previewId: ap.previewId, confirmationToken: ap.confirmationToken, confirm: true })).ok, true);
  const rp = await h2.lifecycle.preview({ action: 'restore', individualId: xid });
  const restored2 = await h2.lifecycle.apply({ previewId: rp.previewId, confirmationToken: rp.confirmationToken, confirm: true });
  assert.equal(restored2.ok, true);
  assert.equal(restored2.conflicts.length, 1);
  assert.equal(restored2.conflicts[0].conflict, true);
});
