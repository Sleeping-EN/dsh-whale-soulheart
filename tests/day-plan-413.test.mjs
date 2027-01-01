import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDayPlanBookService } from '../src/host/day-plan-service.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
const OTHER = { workspaceId: 'ws-b', sessionId: 's-b', contextAudience: 'owner' };
const SAME_WORKSPACE_OTHER_SESSION = { workspaceId: 'ws-a', sessionId: 's-other', contextAudience: 'owner' };
const DAY = '2026-12-28';
const TZ = 'Asia/Shanghai';

async function setup(t, overrides = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-day-plan-'));
  t.after(async () => { await fsp.rm(dir, { recursive: true, force: true }); });
  const legacyPath = path.join(dir, 'rhythm.json');
  const legacyText = `${JSON.stringify({
    schema_version: 1, date: DAY, sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-12-28T04:00:00.000Z',
    today_plan: '旧计划', pending: ['甲的待办', '乙的待办'], next_question: '明天想问什么？',
  }, null, 2)}\n`;
  await fsp.writeFile(legacyPath, legacyText, 'utf8');
  const statePath = path.join(dir, 'day-plan-state.json');
  const clock = { t: Date.parse('2026-12-28T04:00:00.000Z') };
  const ids = { value: 0 };
  const makeId = (prefix) => `${prefix}-${++ids.value}`;
  const base = {
    statePath,
    now: () => clock.t,
    makeId,
    readLegacy: () => JSON.parse(fs.readFileSync(legacyPath, 'utf8')),
    verifyLocalEvidence: null,
    readLifeEntry: null,
    ...overrides,
  };
  const service = createDayPlanBookService(base);
  return {
    dir, statePath, legacyPath, legacyText, clock, ids, base, service,
    restart(extra = {}) { return createDayPlanBookService({ ...base, ...extra }); },
  };
}

async function run(h, action, input, scope = OWNER) {
  const preview = await h.service.preview(scope, action, input);
  assert.equal(preview.ok, true, `${action} preview failed: ${JSON.stringify(preview)}`);
  const applied = await h.service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, `${action} apply failed: ${JSON.stringify(applied)}`);
  return { preview, applied };
}

async function stateOf(h) {
  return JSON.parse(await fsp.readFile(h.statePath, 'utf8'));
}

function readPlan(view, planId) {
  const plan = view.plans.find((entry) => entry.planId === planId);
  assert.ok(plan, `plan ${planId} missing`);
  return plan;
}

test('preview is memory-only; apply requires confirm and token; readback/verify/cancel/expiry work', async (t) => {
  const h = await setup(t);
  const empty = await h.service.view(OWNER);
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.plans, []);
  assert.equal(fs.existsSync(h.statePath), false, 'construction/read must not create the state file');

  const preview = await h.service.preview(OWNER, 'create-plan', {
    subject: 'agent', title: '读完摄影手册', kind: 'learning', date: DAY, timeZone: TZ,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.after.title, '读完摄影手册');
  assert.equal(preview.preview.before, null);
  assert.ok(preview.preview.after.planId);
  assert.equal(fs.existsSync(h.statePath), false, 'preview writes no business state');
  const afterPreview = await h.service.view(OWNER);
  assert.deepEqual(afterPreview.plans, []);

  const noConfirm = await h.service.apply(OWNER, preview.previewId, {
    confirmationToken: preview.confirmationToken,
  });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  const badToken = await h.service.apply(OWNER, preview.previewId, {
    confirmationToken: 'wrong', confirm: true,
  });
  assert.equal(badToken.ok, false);
  assert.equal(badToken.code, 'confirmation-token-invalid');
  assert.equal(fs.existsSync(h.statePath), false);

  const applied = await h.service.apply(OWNER, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  assert.equal(applied.readBack, true);
  assert.equal(applied.action, 'create-plan');
  assert.ok(applied.actionId);
  assert.equal(applied.result.planId, preview.preview.after.planId);
  assert.equal(applied.result.plan.title, '读完摄影手册');
  assert.equal(applied.workspaceId, OWNER.workspaceId);
  assert.equal(applied.contextAudience, 'owner');
  assert.equal(applied.originSessionId, OWNER.sessionId);
  assert.equal(typeof applied.revision, 'number');
  assert.equal(fs.existsSync(h.statePath), true);
  const afterApply = await h.service.view(OWNER);
  assert.equal(afterApply.plans.length, 1);

  const verified = await h.service.verify(OWNER, applied.actionId);
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.verified, true);
  const reused = await h.service.apply(OWNER, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(reused.ok, false);
  assert.equal(reused.code, 'preview-not-found');

  const second = await h.service.preview(OWNER, 'edit-plan', {
    planId: applied.result.planId, title: '临时标题',
  });
  assert.equal(second.ok, true);
  const cancelled = h.service.cancelPreview(OWNER, second.previewId);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.cancelled, true);
  const cancelledApply = await h.service.apply(OWNER, second.previewId, {
    confirmationToken: second.confirmationToken, confirm: true,
  });
  assert.equal(cancelledApply.ok, false);
  assert.equal(cancelledApply.code, 'preview-not-found');

  const expiring = await h.service.preview(OWNER, 'edit-plan', {
    planId: applied.result.planId, title: '过期标题',
  });
  assert.equal(expiring.ok, true);
  h.clock.t += 11 * 60 * 1000;
  const expired = await h.service.apply(OWNER, expiring.previewId, {
    confirmationToken: expiring.confirmationToken, confirm: true,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');
  assert.equal((await h.service.view(OWNER)).plans[0].title, '读完摄影手册');
});

test('preview/apply reject a stale revision without overwriting the newer edit', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '原计划', date: DAY, timeZone: TZ,
  });
  const planId = created.applied.result.planId;
  const oldEdit = await h.service.preview(OWNER, 'edit-plan', { planId, title: '旧预览标题' });
  assert.equal(oldEdit.ok, true);
  await run(h, 'progress-plan', { planId, progress: { text: '先做了一半' } });
  const stale = await h.service.apply(OWNER, oldEdit.previewId, {
    confirmationToken: oldEdit.confirmationToken, confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'stale-preview');
  const plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.title, '原计划');
  assert.equal(plan.progress.text, '先做了一半');
});

test('scope is workspace+owner: same-workspace sessions share records, other workspaces are denied, export is scoped', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '工作区 A 的计划', date: DAY, timeZone: TZ,
  });
  const planA = created.applied.result.planId;
  await run(h, 'create-plan', {
    subject: 'user', title: '工作区 B 的计划', date: DAY, timeZone: TZ,
  }, OTHER);

  const viewOther = await h.service.view(OTHER);
  assert.equal(viewOther.ok, true);
  assert.deepEqual(viewOther.plans.map((plan) => plan.title), ['工作区 B 的计划']);
  const denied = await h.service.preview(OTHER, 'edit-plan', { planId: planA, title: '越权' });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'plan-not-found');

  const wrongAudience = await h.service.preview({
    workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'shared',
  }, 'edit-plan', { planId: planA, title: '越权' });
  assert.equal(wrongAudience.ok, false);
  assert.equal(wrongAudience.code, 'owner-audience-required');

  const previewA = await h.service.preview(OWNER, 'edit-plan', { planId: planA, title: '同一工作区另一会话修改' });
  assert.equal(previewA.ok, true);
  const crossSessionDenied = await h.service.apply(OTHER, previewA.previewId, {
    confirmationToken: previewA.confirmationToken, confirm: true,
  });
  assert.equal(crossSessionDenied.ok, false);
  assert.equal(crossSessionDenied.code, 'preview-not-found');

  const previewB = await h.service.preview(SAME_WORKSPACE_OTHER_SESSION, 'edit-plan', {
    planId: planA, title: '同一工作区另一会话修改',
  });
  assert.equal(previewB.ok, true);
  const appliedB = await h.service.apply(SAME_WORKSPACE_OTHER_SESSION, previewB.previewId, {
    confirmationToken: previewB.confirmationToken, confirm: true,
  });
  assert.equal(appliedB.ok, true, JSON.stringify(appliedB));
  assert.equal(appliedB.originSessionId, SAME_WORKSPACE_OTHER_SESSION.sessionId);
  const sharedView = await h.service.view(SAME_WORKSPACE_OTHER_SESSION);
  assert.equal(readPlan(sharedView, planA).title, '同一工作区另一会话修改');
  assert.equal(readPlan(sharedView, planA).originSessionId, OWNER.sessionId, 'origin remains provenance');

  const exported = h.service.exportScope(OWNER);
  assert.equal(exported.ok, true);
  assert.equal(exported.bundle.format, 'soulheart-day-plan-export');
  assert.equal(exported.bundle.schemaVersion, 1);
  assert.equal(typeof exported.bundle.exportedAtUtcMs, 'number');
  assert.deepEqual(exported.bundle.plans.map((plan) => plan.planId), [planA]);
  assert.ok(exported.bundle.actions.every((action) => action.workspaceId === 'ws-a'));
});

test('legacy fields are read-only, unconfirmed and never imported as hers', async (t) => {
  const h = await setup(t);
  const view = await h.service.view(OWNER);
  assert.equal(view.legacy.available, true);
  assert.equal(view.legacy.readOnly, true);
  assert.equal(view.legacy.owner, 'unknown');
  assert.equal(view.legacy.subject, null);
  assert.equal(view.legacy.confirmation, 'unconfirmed');
  assert.equal(view.legacy.today_plan, '旧计划');
  assert.deepEqual(view.legacy.pending, ['甲的待办', '乙的待办']);
  assert.equal(view.legacy.next_question, '明天想问什么？');
  assert.deepEqual(view.plans, []);

  const created = await run(h, 'create-plan', {
    subject: 'agent', title: '她自己的新计划', date: DAY, timeZone: TZ,
  });
  await run(h, 'pause-plan', { planId: created.applied.result.planId, reason: '休息一下' });
  assert.equal(await fsp.readFile(h.legacyPath, 'utf8'), h.legacyText, 'legacy rhythm.json must never change');
  const after = await h.service.view(OWNER);
  assert.equal(after.plans.length, 1);
  assert.equal(after.plans[0].title, '她自己的新计划');
  assert.equal(after.legacy.today_plan, '旧计划');
  assert.equal(after.legacy.owner, 'unknown');

  const asyncService = createDayPlanBookService({
    ...h.base,
    readLegacy: async () => JSON.parse(await fsp.readFile(h.legacyPath, 'utf8')),
  });
  const asyncView = await asyncService.view(OWNER);
  assert.equal(asyncView.ok, true);
  assert.equal(asyncView.legacy.today_plan, '旧计划');
});

test('restart persists records and action log; missing previews are not restored; invalid state is never overwritten', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '重启后仍在', date: DAY, timeZone: TZ,
  });
  const planId = created.applied.result.planId;
  const pendingPreview = await h.service.preview(OWNER, 'edit-plan', { planId, title: '未确认' });
  assert.equal(pendingPreview.ok, true);
  const restarted = h.restart();
  const view = await restarted.view(OWNER);
  assert.equal(view.plans.length, 1);
  assert.equal(view.plans[0].title, '重启后仍在');
  assert.ok(view.plans[0].events.length >= 1);
  const oldPreview = await restarted.apply(OWNER, pendingPreview.previewId, {
    confirmationToken: pendingPreview.confirmationToken, confirm: true,
  });
  assert.equal(oldPreview.ok, false);
  assert.equal(oldPreview.code, 'preview-not-found');

  const state = await stateOf(h);
  assert.equal(state.actions.length, 1);
  const action = state.actions[0];
  assert.equal(action.actionId, created.applied.actionId);
  assert.equal(action.action, 'create-plan');
  assert.equal(action.status, 'applied');
  assert.equal(action.workspaceId, OWNER.workspaceId);
  assert.equal(action.contextAudience, 'owner');
  assert.equal(action.originSessionId, OWNER.sessionId);
  assert.equal(typeof action.appliedAtUtcMs, 'number');
  assert.ok(Array.isArray(action.changes) && action.changes.length > 0);
  assert.ok(action.before && action.after);

  const invalidPath = path.join(h.dir, 'invalid-day-plan.json');
  const invalidText = '{not valid json';
  await fsp.writeFile(invalidPath, invalidText, 'utf8');
  const invalidService = createDayPlanBookService({ statePath: invalidPath, now: () => h.clock.t });
  const invalidView = await invalidService.view(OWNER);
  assert.equal(invalidView.ok, false);
  assert.equal(invalidView.code, 'day-plan-state-invalid-json');
  const invalidPreview = await invalidService.preview(OWNER, 'create-plan', {
    subject: 'user', title: '不应写入', date: DAY, timeZone: TZ,
  });
  assert.equal(invalidPreview.ok, false);
  assert.equal(await fsp.readFile(invalidPath, 'utf8'), invalidText);

  const wrongShapePath = path.join(h.dir, 'wrong-shape.json');
  const wrongShape = `${JSON.stringify({ schemaVersion: 1, revision: 0, plans: {} })}\n`;
  await fsp.writeFile(wrongShapePath, wrongShape, 'utf8');
  const wrongShapeService = createDayPlanBookService({ statePath: wrongShapePath, now: () => h.clock.t });
  assert.equal((await wrongShapeService.view(OWNER)).ok, false);
  assert.equal(await fsp.readFile(wrongShapePath, 'utf8'), wrongShape);
});

test('user, agent and joint plans with the same title stay distinct and only the targeted plan changes', async (t) => {
  const h = await setup(t);
  const ids = {};
  for (const subject of ['user', 'agent', 'joint']) {
    const result = await run(h, 'create-plan', {
      subject, title: '同一标题', kind: 'activity', date: DAY, timeZone: TZ, tags: [subject],
    });
    ids[subject] = result.applied.result.planId;
  }
  assert.equal(new Set(Object.values(ids)).size, 3);
  const initial = await h.service.view(OWNER);
  assert.equal(initial.plans.length, 3);
  assert.deepEqual(new Set(initial.plans.map((plan) => plan.subject)), new Set(['user', 'agent', 'joint']));

  await run(h, 'edit-plan', { planId: ids.agent, title: '只改她的' });
  await run(h, 'pause-plan', { planId: ids.agent, reason: '暂停她的' });
  await run(h, 'reschedule-plan', { planId: ids.user, date: '2026-12-29' });
  const after = await h.service.view(OWNER);
  const userPlan = readPlan(after, ids.user);
  const agentPlan = readPlan(after, ids.agent);
  const jointPlan = readPlan(after, ids.joint);
  assert.equal(userPlan.title, '同一标题');
  assert.equal(userPlan.status, 'active');
  assert.equal(userPlan.date, '2026-12-29');
  assert.equal(agentPlan.title, '只改她的');
  assert.equal(agentPlan.status, 'paused');
  assert.equal(agentPlan.interrupt.reasonText, '暂停她的');
  assert.equal(agentPlan.date, DAY);
  assert.equal(jointPlan.title, '同一标题');
  assert.equal(jointPlan.status, 'active');
  assert.equal(jointPlan.date, DAY);

  const missingSubject = await h.service.preview(OWNER, 'create-plan', {
    title: '没有归属', date: DAY, timeZone: TZ,
  });
  assert.equal(missingSubject.ok, false);
  assert.equal(missingSubject.code, 'subject-required');
  const badSubject = await h.service.preview(OWNER, 'create-plan', {
    subject: 'someone-else', title: '无效归属', date: DAY, timeZone: TZ,
  });
  assert.equal(badSubject.ok, false);
  assert.equal(badSubject.code, 'invalid-subject');
  const immutable = await h.service.preview(OWNER, 'edit-plan', { planId: ids.joint, subject: 'user' });
  assert.equal(immutable.ok, false);
  assert.equal(immutable.code, 'plan-subject-immutable');
  assert.equal(readPlan(await h.service.view(OWNER), ids.joint).subject, 'joint');
});

test('moving across a day and a week preserves id, progress, links, ownership and history; blank days are empty', async (t) => {
  const h = await setup(t);
  const interest = await run(h, 'create-interest', { label: '摄影', tags: ['兴趣', '学习'] });
  const interestId = interest.applied.result.interestId;
  const created = await run(h, 'create-plan', {
    subject: 'agent', title: '读完第三章', kind: 'learning', date: DAY, timeZone: TZ,
    tags: ['阅读'], progress: { text: '读到第 12 页', done: 12, total: 40 }, interestId,
  });
  const planId = created.applied.result.planId;
  await run(h, 'link-j', { planId, noteId: 'jnote-1', directionId: 'jdir-1', content: '不应被复制' });
  await run(h, 'record-attempt', { planId, status: 'attempted', note: '试读' });
  await run(h, 'progress-plan', { planId, progress: { text: '读到第 20 页', done: 20, total: 40 } });
  const beforeMove = readPlan(await h.service.view(OWNER), planId);

  const dayMove = await run(h, 'reschedule-plan', { planId, date: '2026-12-29' });
  assert.equal(dayMove.applied.result.fromDate, DAY);
  assert.equal(dayMove.applied.result.toDate, '2026-12-29');
  const weekMove = await run(h, 'reschedule-plan', { planId, toDate: '2027-01-04' });
  assert.equal(weekMove.applied.result.fromDate, '2026-12-29');
  assert.equal(weekMove.applied.result.toDate, '2027-01-04');
  await run(h, 'edit-plan', { planId, tags: ['阅读', '摄影'], note: '改期后继续' });

  const moved = readPlan(await h.service.view(OWNER), planId);
  assert.equal(moved.planId, planId);
  assert.equal(moved.date, '2027-01-04');
  assert.equal(moved.subject, 'agent');
  assert.equal(moved.progress.text, '读到第 20 页');
  assert.equal(moved.progress.done, 20);
  assert.equal(moved.jLink.noteId, 'jnote-1');
  assert.equal(moved.interestId, interestId);
  assert.deepEqual(moved.tags, ['阅读', '摄影']);
  const actions = moved.events.map((event) => event.action);
  for (const action of ['create-plan', 'link-j', 'progress-plan', 'reschedule-plan', 'edit-plan']) {
    assert.ok(actions.includes(action), `missing event action ${action}`);
  }
  assert.ok(moved.events.filter((event) => event.action === 'reschedule-plan').length >= 2);
  assert.equal(beforeMove.planId, moved.planId);
  assert.equal(beforeMove.date, DAY);

  const oldDay = await h.service.view(OWNER, { date: DAY });
  assert.equal(oldDay.blank, true);
  assert.deepEqual(oldDay.plans, []);
  const blankDay = await h.service.view(OWNER, { date: '2026-12-30' });
  assert.equal(blankDay.blank, true);
  assert.deepEqual(blankDay.plans, []);
  assert.deepEqual(blankDay.attempts, []);
  assert.deepEqual(blankDay.results, []);
  const newDay = await h.service.view(OWNER, { date: '2027-01-04' });
  assert.equal(newDay.blank, false);
  assert.equal(newDay.plans.length, 1);

  const explicitBlank = await run(h, 'create-plan', {
    subject: 'agent', title: '留白日', kind: 'blank', date: '2026-12-30', timeZone: TZ,
  });
  const afterBlank = await h.service.view(OWNER, { date: '2026-12-30' });
  assert.equal(afterBlank.blank, false);
  assert.equal(afterBlank.plans.length, 1);
  assert.equal(afterBlank.plans[0].kind, 'blank');
  assert.equal(afterBlank.plans[0].planId, explicitBlank.applied.result.planId);
  const unfiltered = await h.service.view(OWNER);
  assert.equal(Object.hasOwn(unfiltered, 'blank'), false, 'unfiltered views omit blank instead of carrying undefined');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(unfiltered)), unfiltered, 'day-plan view is lossless JSON');
});

test('pause, reason, interruption snapshot, resume, cancel, restore, archive and undoable soft states', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '可暂停的计划', date: DAY, timeZone: TZ,
    progress: { text: '第三章' },
  });
  const planId = created.applied.result.planId;
  const paused = await run(h, 'pause-plan', {
    planId, reason: '出门旅行', reasonCode: 'break',
  });
  assert.equal(paused.applied.result.reason, '出门旅行');
  let plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.status, 'paused');
  assert.equal(plan.interrupt.reasonCode, 'break');
  assert.equal(plan.interrupt.reasonText, '出门旅行');
  assert.equal(plan.interrupt.reason, '出门旅行');
  assert.equal(plan.interrupt.progressBefore.text, '第三章');
  assert.equal(plan.interruptions.length, 1);

  await run(h, 'progress-plan', { planId, progress: { text: '第四章' } });
  plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.progress.text, '第四章');
  assert.equal(plan.interrupt.progressBefore.text, '第三章', 'pause snapshot must not be overwritten');
  const alreadyPaused = await h.service.preview(OWNER, 'pause-plan', { planId });
  assert.equal(alreadyPaused.ok, false);
  assert.equal(alreadyPaused.code, 'plan-already-paused');

  const resumed = await run(h, 'resume-plan', { planId, reason: '回来了' });
  assert.equal(resumed.applied.result.progressBeforeInterruption.text, '第三章');
  plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.status, 'active');
  assert.ok(plan.interrupt.resumedAtUtcMs);
  assert.equal(plan.interrupt.progressBefore.text, '第三章');
  assert.ok(plan.events.some((event) => event.action === 'pause-plan' && event.reasonText === '出门旅行'));

  const cancelled = await run(h, 'cancel-plan', { planId, reason: '不做了' });
  assert.equal(cancelled.applied.result.reason, '不做了');
  plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.status, 'cancelled');
  assert.equal(plan.cancelReason, '不做了');
  assert.equal(plan.interrupt.progressBefore.text, '第四章');
  const restored = await run(h, 'restore-plan', { planId });
  assert.equal(restored.applied.result.status, 'active');
  plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.status, 'active');
  assert.equal(plan.progress.text, '第四章');
  assert.equal(plan.id, undefined);
  assert.equal(plan.planId, planId);
  const restoreActive = await h.service.preview(OWNER, 'restore-plan', { planId });
  assert.equal(restoreActive.ok, false);
  assert.equal(restoreActive.code, 'plan-not-restorable');

  const archived = await run(h, 'archive-plan', { planId, reason: '收起来' });
  assert.equal(archived.applied.result.status, 'archived');
  const restoredArchive = await run(h, 'restore-plan', { planId });
  assert.equal(restoredArchive.applied.result.restoredFrom, 'archived');
  plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.status, 'active');
  assert.ok(plan.events.some((event) => event.action === 'cancel-plan'));
  assert.ok(plan.events.some((event) => event.action === 'archive-plan'));
  assert.ok(plan.events.some((event) => event.action === 'restore-plan'));
});

test('interests are independent records with editable labels/tags, progress, pause snapshot and J refs', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-interest', {
    label: '摄影', tags: ['兴趣'], progress: { text: '基础曝光' },
  });
  const interestId = created.applied.result.interestId;
  await run(h, 'edit-interest', { interestId, label: '摄影与光线', tags: ['兴趣', '长期'] });
  await run(h, 'link-j', { interestId, noteId: 'jnote-interest' });
  await run(h, 'progress-interest', { interestId, progress: { text: '开始练习' } });
  await run(h, 'pause-interest', { interestId, reason: '暂时搁置' });
  let interest = (await h.service.view(OWNER)).interests.find((item) => item.interestId === interestId);
  assert.equal(interest.label, '摄影与光线');
  assert.deepEqual(interest.tags, ['兴趣', '长期']);
  assert.equal(interest.status, 'paused');
  assert.equal(interest.interrupt.reasonText, '暂时搁置');
  assert.equal(interest.interrupt.progressBefore.text, '开始练习');
  assert.equal(interest.jLink.noteId, 'jnote-interest');
  assert.deepEqual(interest.tags, ['兴趣', '长期']);
  assert.ok(interest.revision >= 4);
  await run(h, 'progress-interest', { interestId, progress: { text: '继续练习' } });
  interest = (await h.service.view(OWNER)).interests.find((item) => item.interestId === interestId);
  assert.equal(interest.progress.text, '继续练习');
  assert.equal(interest.interrupt.progressBefore.text, '开始练习');
  await run(h, 'resume-interest', { interestId });
  interest = (await h.service.view(OWNER)).interests.find((item) => item.interestId === interestId);
  assert.equal(interest.status, 'active');
  assert.equal(interest.interrupt.progressBefore.text, '开始练习');
  assert.ok(interest.events.some((event) => event.action === 'edit-interest'));
  assert.ok(interest.events.some((event) => event.action === 'pause-interest'));

  const plan = await run(h, 'create-plan', {
    subject: 'agent', title: '练摄影', date: DAY, timeZone: TZ, interestId,
  });
  const planRecord = readPlan(await h.service.view(OWNER), plan.applied.result.planId);
  assert.equal(planRecord.interestId, interestId);
  const unknownInterest = await h.service.preview(OWNER, 'create-plan', {
    subject: 'agent', title: '未知兴趣', date: DAY, timeZone: TZ, interestId: 'missing-interest',
  });
  assert.equal(unknownInterest.ok, false);
  assert.equal(unknownInterest.code, 'interest-not-found');
});

test('creating, viewing and linking J stores refs only and never calls local verifier, life reader or a learning service', async (t) => {
  const calls = { verify: 0, life: 0 };
  const h = await setup(t, {
    verifyLocalEvidence: async () => { calls.verify += 1; return { ok: true, verified: true }; },
    readLifeEntry: async () => { calls.life += 1; return { ok: false, code: 'should-not-be-called' }; },
  });
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '不触发任何服务', date: DAY, timeZone: TZ,
  });
  const planId = created.applied.result.planId;
  const linked = await run(h, 'link-j', {
    planId, noteId: 'jnote-ref', directionId: 'jdir-ref',
    content: '秘密正文', title: '秘密标题', note: '也不该保存',
  });
  assert.equal(linked.applied.result.link.noteId, 'jnote-ref');
  assert.equal(linked.applied.result.link.content, undefined);
  assert.equal(linked.applied.result.link.title, undefined);
  const plan = readPlan(await h.service.view(OWNER), planId);
  assert.equal(plan.jLink.noteId, 'jnote-ref');
  assert.equal(plan.jLink.content, undefined);
  assert.equal(plan.status, 'active');
  assert.equal(plan.jLink.title, undefined);
  await run(h, 'edit-plan', { planId, note: '普通备注' });
  await run(h, 'pause-plan', { planId, reason: '暂停' });
  await run(h, 'resume-plan', { planId });
  await h.service.view(OWNER);
  h.service.exportScope(OWNER);
  assert.equal(calls.verify, 0, 'no local evidence verifier without a verified result');
  assert.equal(calls.life, 0, 'no life dispatch or read without link-life');
  const raw = await fsp.readFile(h.statePath, 'utf8');
  assert.equal(raw.includes('秘密正文'), false);
  assert.equal(raw.includes('秘密标题'), false);
});

test('results matrix: attempted, failed, unknown, simulated, manual and verified local readback are distinct', async (t) => {
  const verifier = {
    calls: 0,
    answers: {
      'note-good': {
        ok: true, verified: true, service: 'j', noteId: 'note-good',
        directionId: 'jdir-good', sourceIds: 2, readAtUtcMs: 1_800_000_000_000,
        content: 'verifier must not leak this',
      },
      'note-bad': { ok: true, verified: false, invalidated: true, code: 'source-revoked' },
    },
  };
  const h = await setup(t, {
    verifyLocalEvidence: async (_scope, evidence) => {
      verifier.calls += 1;
      return verifier.answers[evidence.noteId] ?? { ok: false, code: 'not-found' };
    },
  });
  const makePlan = async (title) => (await run(h, 'create-plan', {
    subject: 'agent', title, kind: 'learning', date: DAY, timeZone: TZ,
  })).applied.result.planId;

  const planA = await makePlan('真实成功');
  const attemptA = await run(h, 'record-attempt', { planId: planA, status: 'attempted' });
  const attemptAId = attemptA.applied.result.attemptId;
  let view = await h.service.view(OWNER);
  assert.equal(view.attempts.find((item) => item.attemptId === attemptAId).status, 'attempted');
  assert.equal(view.results.length, 0);
  assert.equal(readPlan(view, planA).status, 'active');

  const success = await run(h, 'record-result', {
    planId: planA, attemptId: attemptAId, source: 'verified-local-readback', outcome: 'succeeded',
    evidence: { kind: 'j-note', noteId: 'note-good', content: '不应复制的正文' },
  });
  assert.equal(success.applied.result.countsAsSuccess, true);
  assert.equal(success.applied.result.verified, true);
  assert.equal(success.applied.result.outcome, 'succeeded');
  assert.equal(success.applied.result.evidence.content, undefined);
  assert.equal(success.applied.result.verification.service, 'j');
  assert.equal(success.applied.result.verification.noteId, 'note-good');
  assert.equal(success.applied.result.verification.directionId, 'jdir-good');
  assert.equal(success.applied.result.verification.sourceIds, 2);
  assert.equal(success.applied.result.verification.readAtUtcMs, 1_800_000_000_000);
  assert.equal(success.applied.result.verification.content, undefined);
  const successActionId = success.applied.actionId;
  assert.ok(verifier.calls >= 2, 'local verifier is called by preview and apply');
  view = await h.service.view(OWNER);
  let plan = readPlan(view, planA);
  assert.equal(plan.status, 'completed');
  assert.equal(plan.completedByResultId, success.applied.result.resultId);
  let attempt = view.attempts.find((item) => item.attemptId === attemptAId);
  assert.equal(attempt.status, 'completed');
  assert.deepEqual(attempt.resultIds, [success.applied.result.resultId]);
  assert.equal((await fsp.readFile(h.statePath, 'utf8')).includes('不应复制的正文'), false);

  const verifiedBeforeRevocation = await h.service.verify(OWNER, successActionId);
  assert.equal(verifiedBeforeRevocation.ok, true, JSON.stringify(verifiedBeforeRevocation));
  verifier.answers['note-good'] = { ok: true, verified: false, invalidated: true, code: 'source-revoked' };
  const verifiedAfterRevocation = await h.service.verify(OWNER, successActionId);
  assert.equal(verifiedAfterRevocation.ok, false);
  assert.equal(verifiedAfterRevocation.code, 'evidence-unavailable');
  assert.equal(verifiedAfterRevocation.verified, false);

  const planB = await makePlan('来源被撤销');
  const attemptB = await run(h, 'record-attempt', { planId: planB, status: 'attempted' });
  const revoked = await run(h, 'record-result', {
    planId: planB, attemptId: attemptB.applied.result.attemptId,
    source: 'verified-local-readback', outcome: 'succeeded',
    evidence: { kind: 'j-note', noteId: 'note-bad' },
  });
  assert.equal(revoked.applied.result.verified, false);
  assert.equal(revoked.applied.result.countsAsSuccess, false);
  assert.equal(revoked.applied.result.outcome, 'unknown');
  assert.equal(revoked.applied.result.verification.code, 'source-revoked');
  view = await h.service.view(OWNER);
  plan = readPlan(view, planB);
  assert.equal(plan.status, 'active');
  assert.equal(view.attempts.find((item) => item.attemptId === attemptB.applied.result.attemptId).status, 'unknown');

  const planC = await makePlan('人工完成');
  const manual = await run(h, 'record-result', {
    planId: planC, source: 'manual-confirmed', outcome: 'succeeded',
    confirmedBy: { kind: 'user', id: 'user-7' },
  });
  assert.equal(manual.applied.result.countsAsSuccess, true);
  assert.equal(manual.applied.result.verified, false);
  assert.equal(manual.applied.result.confirmedBy.kind, 'user');
  assert.equal(manual.applied.result.confirmedBy.id, 'user-7');
  assert.equal(readPlan(await h.service.view(OWNER), planC).status, 'completed');

  const planD = await makePlan('默认确认人');
  const manualDefault = await run(h, 'record-result', { planId: planD, source: 'manual-confirmed' });
  assert.equal(manualDefault.applied.result.countsAsSuccess, true);
  assert.equal(manualDefault.applied.result.confirmedBy.kind, 'user');
  assert.equal(manualDefault.applied.result.confirmedBy.id, 'owner');

  const agentManual = await h.service.preview(OWNER, 'record-result', {
    planId: planD, source: 'manual-confirmed', confirmedBy: { kind: 'agent', id: 'agent-1' },
  });
  assert.equal(agentManual.ok, false);
  assert.equal(agentManual.code, 'manual-confirmation-requires-user');

  const callsBeforeSimulation = verifier.calls;
  const planE = await makePlan('模拟');
  const simulated = await run(h, 'record-result', {
    planId: planE, source: 'simulated', outcome: 'succeeded',
    evidence: { noteId: 'note-good' },
  });
  assert.equal(simulated.applied.result.simulated, true);
  assert.equal(simulated.applied.result.countsAsSuccess, false);
  assert.equal(simulated.applied.result.outcome, 'unknown');
  assert.equal(verifier.calls, callsBeforeSimulation, 'simulation must not ask the local verifier');
  assert.equal(readPlan(await h.service.view(OWNER), planE).status, 'active');

  const planF = await makePlan('观察不是成功');
  const observed = await run(h, 'record-result', {
    planId: planF, source: 'observation', outcome: 'succeeded',
  });
  assert.equal(observed.applied.result.countsAsSuccess, false);
  assert.equal(observed.applied.result.outcome, 'unknown');
  assert.equal(readPlan(await h.service.view(OWNER), planF).status, 'active');

  const failed = await run(h, 'record-result', {
    planId: planF, source: 'observation', outcome: 'failed', note: '这次没做成',
  });
  assert.equal(failed.applied.result.outcome, 'failed');
  assert.equal(failed.applied.result.countsAsSuccess, false);
  assert.equal(readPlan(await h.service.view(OWNER), planF).status, 'active');
  const attemptUnknown = await run(h, 'record-attempt', { planId: planF, status: 'unknown' });
  assert.equal(attemptUnknown.applied.result.status, 'unknown');
  view = await h.service.view(OWNER);
  assert.ok(view.results.some((result) => result.outcome === 'failed'));
  assert.ok(view.results.some((result) => result.outcome === 'unknown'));
  assert.ok(view.results.some((result) => result.simulated === true && result.countsAsSuccess === false));
  assert.ok(view.results.filter((result) => result.countsAsSuccess).length === 3);
});

test('proposals are pending-owner, have no plan side effects, dedupe, accept explicitly and reject safely', async (t) => {
  const h = await setup(t);
  const beforeView = await h.service.view(OWNER);
  const input = {
    action: 'create-plan',
    input: { subject: 'agent', title: '她提议的读书计划', kind: 'learning', date: DAY, timeZone: TZ },
  };
  const proposed = await h.service.proposePlan(OWNER, 'agent-1', input);
  assert.equal(proposed.ok, true, JSON.stringify(proposed));
  assert.equal(proposed.pendingOwner, true);
  assert.equal(proposed.applied, false);
  assert.equal(proposed.agentCannotConfirm, true);
  assert.equal(proposed.proposal.status, 'pending-owner');
  assert.equal(proposed.proposal.action, 'create-plan');
  assert.equal(proposed.proposal.actionType, 'create-plan');
  assert.equal(proposed.proposal.proposedBy.kind, 'agent');
  assert.equal(proposed.proposal.proposedBy.id, 'agent-1');
  assert.equal(proposed.proposal.provenance.originSessionId, OWNER.sessionId);
  const proposalId = proposed.proposal.proposalId;
  assert.equal(proposed.proposal.workspaceId, OWNER.workspaceId);
  assert.equal(proposed.proposal.contextAudience, 'owner');

  const afterProposeView = await h.service.view(OWNER);
  assert.deepEqual(afterProposeView.plans.map((plan) => plan.planId), beforeView.plans.map((plan) => plan.planId));
  assert.equal(afterProposeView.proposals.length, 1);
  const duplicate = await h.service.proposePlan(OWNER, 'agent-1', input);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.proposal.proposalId, proposalId);
  assert.equal((await stateOf(h)).proposals.length, 1);

  const noConfirm = await h.service.acceptProposal(OWNER, proposalId, { confirm: false });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal((await h.service.view(OWNER)).plans.length, 0);
  const accepted = await h.service.acceptProposal(OWNER, proposalId, { confirm: true });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.applied, true);
  assert.equal(accepted.proposal.status, 'accepted');
  assert.equal(accepted.proposal.workspaceId, OWNER.workspaceId);
  assert.equal(accepted.planId, accepted.result.planId);
  const afterAcceptView = await h.service.view(OWNER);
  assert.equal(afterAcceptView.plans.length, 1);
  assert.equal(afterAcceptView.plans[0].subject, 'agent');
  assert.equal(afterAcceptView.plans[0].proposedBy.id, 'agent-1');
  assert.equal(afterAcceptView.plans[0].proposalId, proposalId);
  assert.equal(afterAcceptView.proposals[0].resultPlanId, accepted.planId);
  const acceptedPlanId = afterAcceptView.plans[0].planId;

  const editProposal = await h.service.proposePlan(OWNER, 'agent-1', {
    action: 'edit-plan', input: { planId: acceptedPlanId, title: 'Agent 想改的标题' },
  });
  assert.equal(editProposal.ok, true, JSON.stringify(editProposal));
  const rejected = await h.service.rejectProposal(OWNER, editProposal.proposal.proposalId, {
    confirm: true, reason: '暂时不改',
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.rejected, true);
  assert.equal(rejected.proposal.status, 'rejected');
  assert.equal(rejected.proposal.decisionReason, '暂时不改');
  assert.equal(readPlan(await h.service.view(OWNER), acceptedPlanId).title, '她提议的读书计划');

  const staleProposal = await h.service.proposePlan(OWNER, 'agent-1', {
    action: 'edit-plan', input: { planId: acceptedPlanId, title: '旧提案标题' },
  });
  assert.equal(staleProposal.ok, true);
  await run(h, 'edit-plan', { planId: acceptedPlanId, title: '用户后改的标题' });
  const staleAccept = await h.service.acceptProposal(OWNER, staleProposal.proposal.proposalId, { confirm: true });
  assert.equal(staleAccept.ok, false);
  assert.equal(staleAccept.code, 'proposal-stale');
  assert.equal(readPlan(await h.service.view(OWNER), acceptedPlanId).title, '用户后改的标题');
  const listed = h.service.listProposals(OWNER);
  assert.equal(listed.ok, true);
  assert.ok(listed.proposals.some((proposal) => proposal.proposalId === staleProposal.proposal.proposalId && proposal.status === 'pending-owner'));

  const overlappingOne = await h.service.proposePlan(OWNER, 'agent-1', {
    action: 'edit-plan', input: { planId: acceptedPlanId, title: '重叠提案一' },
  });
  const overlappingTwo = await h.service.proposePlan(OWNER, 'agent-1', {
    action: 'edit-plan', input: { planId: acceptedPlanId, title: '重叠提案二' },
  });
  assert.equal(overlappingOne.ok, true);
  assert.equal(overlappingTwo.ok, true);
  const acceptOne = await h.service.acceptProposal(OWNER, overlappingOne.proposal.proposalId, { confirm: true });
  assert.equal(acceptOne.ok, true);
  const acceptTwo = await h.service.acceptProposal(OWNER, overlappingTwo.proposal.proposalId, { confirm: true });
  assert.equal(acceptTwo.ok, false);
  assert.equal(acceptTwo.code, 'proposal-stale');
  assert.equal(readPlan(await h.service.view(OWNER), acceptedPlanId).title, '重叠提案一');

  const undoProposal = await h.service.proposePlan(OWNER, 'agent-1', {
    action: 'create-plan', input: { subject: 'joint', title: '可撤销的提案计划', date: DAY, timeZone: TZ },
  });
  const acceptUndoable = await h.service.acceptProposal(OWNER, undoProposal.proposal.proposalId, { confirm: true });
  assert.equal(acceptUndoable.ok, true);
  const undoAcceptance = await h.service.undo(OWNER, acceptUndoable.actionId, { confirm: true });
  assert.equal(undoAcceptance.ok, true, JSON.stringify(undoAcceptance));
  const afterUndoAcceptance = await h.service.view(OWNER);
  assert.equal(afterUndoAcceptance.plans.some((plan) => plan.planId === acceptUndoable.planId), false);
  assert.equal(afterUndoAcceptance.proposals.find((proposal) => proposal.proposalId === undoProposal.proposal.proposalId).status, 'pending-owner');
  assert.equal((await h.service.verify(OWNER, acceptUndoable.actionId)).code, 'action-undone');

  const actions = (await stateOf(h)).actions;
  const acceptance = actions.find((action) => action.proposalId === proposalId);
  assert.ok(acceptance, 'proposal acceptance is in the durable action log');
  assert.equal(acceptance.actionType, 'accept-proposal');
  assert.equal(acceptance.proposalId, proposalId);
});

test('61+ records and durable events survive restart without trimming', async (t) => {
  const h = await setup(t);
  const createdIds = [];
  for (let index = 0; index < 65; index += 1) {
    const result = await run(h, 'create-plan', {
      subject: index % 3 === 0 ? 'user' : index % 3 === 1 ? 'agent' : 'joint',
      title: `记录 ${index}`, kind: 'activity', date: DAY, timeZone: TZ,
    });
    createdIds.push(result.applied.result.planId);
  }
  for (let index = 0; index < 3; index += 1) {
    await run(h, 'progress-plan', { planId: createdIds[0], progress: { text: `第 ${index} 次进展` } });
  }
  const state = await stateOf(h);
  assert.equal(state.plans.length, 65);
  assert.equal(state.actions.length, 65 + 3);
  assert.ok(state.plans[0].events.length >= 4);
  const restarted = h.restart();
  const view = await restarted.view(OWNER);
  assert.equal(view.plans.length, 65);
  assert.equal(view.plans.find((plan) => plan.planId === createdIds[0]).events.length, state.plans[0].events.length);
  assert.equal(view.plans.find((plan) => plan.planId === createdIds[64]).title, '记录 64');
});

test('undo requires confirmation and only reverts unchanged actions; conflicts preserve later edits and records', async (t) => {
  const h = await setup(t);
  const created = await run(h, 'create-plan', {
    subject: 'user', title: '可撤销', date: DAY, timeZone: TZ, progress: { text: '开始' },
  });
  const planId = created.applied.result.planId;
  const createActionId = created.applied.actionId;
  const renamed = await run(h, 'edit-plan', { planId, title: '第一版' });
  const renameActionId = renamed.applied.actionId;
  const later = await run(h, 'edit-plan', { planId, title: '第二版' });
  const conflict = await h.service.undo(OWNER, renameActionId, { confirm: true });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'state-changed');
  assert.equal(readPlan(await h.service.view(OWNER), planId).title, '第二版');

  const noConfirm = await h.service.undo(OWNER, later.applied.actionId, { confirm: false });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  const undone = await h.service.undo(OWNER, later.applied.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.undone, true);
  assert.equal(readPlan(await h.service.view(OWNER), planId).title, '第一版');
  assert.ok(readPlan(await h.service.view(OWNER), planId).events.some((event) => event.action === 'undo'));
  const verifyUndone = await h.service.verify(OWNER, later.applied.actionId);
  assert.equal(verifyUndone.ok, false);
  assert.equal(verifyUndone.code, 'action-undone');

  const attempt = await run(h, 'record-attempt', { planId, status: 'attempted' });
  assert.equal(attempt.applied.ok, true);
  const createUndo = await h.service.undo(OWNER, createActionId, { confirm: true });
  assert.equal(createUndo.ok, false);
  assert.equal(createUndo.code, 'state-changed');
  const view = await h.service.view(OWNER);
  assert.ok(readPlan(view, planId), 'later records keep the plan');
  assert.ok(view.attempts.some((entry) => entry.planId === planId));

  const clean = await run(h, 'create-plan', { subject: 'agent', title: '无后续', date: DAY, timeZone: TZ });
  const cleanUndo = await h.service.undo(OWNER, clean.applied.actionId, { confirm: true });
  assert.equal(cleanUndo.ok, true);
  assert.equal((await h.service.view(OWNER)).plans.some((plan) => plan.planId === clean.applied.result.planId), false);

  const referenced = await run(h, 'create-plan', { subject: 'agent', title: '有后续记录', date: DAY, timeZone: TZ });
  const referencedId = referenced.applied.result.planId;
  await run(h, 'record-attempt', { planId: referencedId, status: 'attempted' });
  const referencedUndo = await h.service.undo(OWNER, referenced.applied.actionId, { confirm: true });
  assert.equal(referencedUndo.ok, true, JSON.stringify(referencedUndo));
  const afterReferencedUndo = await h.service.view(OWNER);
  assert.equal(readPlan(afterReferencedUndo, referencedId).status, 'archived');
  assert.ok(afterReferencedUndo.attempts.some((entry) => entry.planId === referencedId));

  const resultAction = await run(h, 'record-result', {
    planId, source: 'manual-confirmed', outcome: 'succeeded', confirmedBy: { kind: 'user', id: 'u1' },
  });
  assert.equal(readPlan(await h.service.view(OWNER), planId).status, 'completed');
  const undoResult = await h.service.undo(OWNER, resultAction.applied.actionId, { confirm: true });
  assert.equal(undoResult.ok, true, JSON.stringify(undoResult));
  const afterUndoResult = await h.service.view(OWNER);
  assert.equal(readPlan(afterUndoResult, planId).status, 'active');
  assert.equal(afterUndoResult.results.some((result) => result.resultId === resultAction.applied.result.resultId), false);
  assert.ok(readPlan(afterUndoResult, planId).events.some((event) => event.action === 'record-result'));
});

test('life link observes an existing entry, never counts acted as success and dedupes attempts by occurrence + event id', async (t) => {
  let lifeCalls = 0;
  let verifyCalls = 0;
  const h = await setup(t, {
    readLifeEntry: async (_scope, ref) => {
      lifeCalls += 1;
      assert.equal(typeof ref.planId, 'string');
      if (ref.eventId === 'evt-1') {
        return {
          ok: true,
          entry: {
            id: 'lifelog-1', eventId: 'evt-1', kind: 'learning', status: 'complete',
            outcome: 'completed', acted: true, details: { private: '不应复制的细节' },
          },
        };
      }
      return { ok: false, code: 'life-entry-unavailable' };
    },
    verifyLocalEvidence: async () => { verifyCalls += 1; return { ok: true, verified: true }; },
  });
  const created = await run(h, 'create-plan', {
    subject: 'agent', title: '观察已有 life 活动', kind: 'learning', date: DAY, timeZone: TZ,
  });
  const planId = created.applied.result.planId;
  const linked = await run(h, 'link-life', { planId, eventId: 'evt-1', entryId: 'lifelog-1' });
  assert.equal(linked.applied.result.link.eventId, 'evt-1');
  assert.equal(linked.applied.result.lifeObservation.acted, true);
  assert.equal(linked.applied.result.lifeObservation.outcome, 'completed');
  assert.ok(lifeCalls >= 2, 'preview and apply read the existing entry');
  assert.equal(verifyCalls, 0);
  let view = await h.service.view(OWNER);
  let plan = readPlan(view, planId);
  assert.equal(plan.status, 'active');
  assert.equal(plan.lifeLink.eventId, 'evt-1');
  assert.equal(plan.lifeLink.observation.private, undefined);
  assert.equal((await fsp.readFile(h.statePath, 'utf8')).includes('不应复制的细节'), false);
  assert.equal(view.results.length, 0, 'observing life does not create a result or success');

  const duplicateLink = await h.service.preview(OWNER, 'link-life', { planId, eventId: 'evt-1', entryId: 'lifelog-1' });
  assert.equal(duplicateLink.ok, true);
  const duplicateLinkApply = await h.service.apply(OWNER, duplicateLink.previewId, {
    confirmationToken: duplicateLink.confirmationToken, confirm: true,
  });
  assert.equal(duplicateLinkApply.ok, true);
  assert.equal(duplicateLinkApply.applied, false);
  assert.equal(duplicateLinkApply.duplicate, true);

  lifeCalls = 0;
  const attemptsBefore = (await h.service.view(OWNER)).attempts.length;
  const firstAttempt = await run(h, 'record-attempt', {
    planId, occurrenceDate: DAY, trigger: 'life-existing-opportunity', sourceEventId: 'evt-1',
  });
  assert.equal(firstAttempt.applied.result.status, 'attempted');
  const secondPreview = await h.service.preview(OWNER, 'record-attempt', {
    planId, occurrenceDate: DAY, trigger: 'life-existing-opportunity', sourceEventId: 'evt-1',
  });
  assert.equal(secondPreview.ok, true);
  const secondApply = await h.service.apply(OWNER, secondPreview.previewId, {
    confirmationToken: secondPreview.confirmationToken, confirm: true,
  });
  assert.equal(secondApply.ok, true);
  assert.equal(secondApply.applied, false);
  assert.equal(secondApply.duplicate, true);
  view = await h.service.view(OWNER);
  assert.equal(view.attempts.length, attemptsBefore + 1);
  assert.equal(view.attempts.filter((attempt) => attempt.planId === planId && attempt.sourceEventId === 'evt-1').length, 1);
  assert.equal(lifeCalls, 0, 'attempt recording does not consume or dispatch a life opportunity');
  plan = readPlan(view, planId);
  assert.equal(plan.status, 'active');
  assert.equal(view.results.length, 0);
});

test('export bundle can be imported into an empty workspace through preview and explicit confirmation', async (t) => {
  const source = await setup(t);
  const created = await run(source, 'create-plan', {
    subject: 'agent', title: '可导出的计划', date: DAY, timeZone: TZ, tags: ['导出'],
  });
  const exported = source.service.exportScope(OWNER);
  assert.equal(exported.ok, true);
  const target = await setup(t);
  const preview = await target.service.previewImport(OWNER, exported.bundle);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.action, 'import');
  assert.equal(fs.existsSync(target.statePath), false);
  const denied = await target.service.applyImport(OWNER, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: false,
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'confirmation-required');
  assert.equal(fs.existsSync(target.statePath), false);
  const applied = await target.service.applyImport(OWNER, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  const view = await target.service.view(OWNER);
  assert.equal(view.plans.length, 1);
  assert.equal(view.plans[0].title, '可导出的计划');
  assert.equal(view.plans[0].planId, created.applied.result.planId);
  assert.equal(view.plans[0].originSessionId, OWNER.sessionId);
  const undoImport = await target.service.undo(OWNER, applied.actionId, { confirm: true });
  assert.equal(undoImport.ok, true, JSON.stringify(undoImport));
  assert.equal((await target.service.view(OWNER)).plans.length, 0);
});
