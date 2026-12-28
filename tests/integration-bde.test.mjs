import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createIntegrationService } from '../src/host/integration-service.js';
import { createRoutineService } from '../src/host/routine-service.js';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import { createDayPlanBookService } from '../src/host/day-plan-service.js';
import { createDateOccasionService } from '../src/host/date-occasion-service.js';
import {
  INTEGRATION_CAPABILITIES,
  INTEGRATION_PHRASE_EXAMPLES,
  parseIntegrationWish,
} from '../src/core/integration.js';

const SCOPE = Object.freeze({
  workspaceId: 'ws-integration-bde',
  sessionId: 'session-integration-bde',
  contextAudience: 'owner',
});
const ZONE = 'Asia/Shanghai';
const T0 = Date.parse('2027-02-15T04:00:00Z'); // 2027-02-15 12:00 Asia/Shanghai
const T0_MULTI = Date.parse('2027-02-28T04:00:00Z'); // 2027-02-28 12:00 Asia/Shanghai
const T0_NONE = Date.parse('2027-03-31T04:00:00Z'); // 2027-03-31 12:00 Asia/Shanghai
const T0_LA = Date.parse('2027-01-01T04:00:00Z'); // 2026-12-31 20:00 America/Los_Angeles

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function routineConfig(overrides = {}) {
  return {
    schemaVersion: 1,
    timeZone: ZONE,
    sleepAt: '23:00',
    wakeAt: '07:00',
    overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '23:00' },
    updatedAt: '2027-02-14T18:00:00.000Z',
    ...overrides,
  };
}

async function harness(t, {
  now = T0,
  seedRoutine = true,
  legacy = null,
  omitSleep = false,
  omitDayPlan = false,
  omitDateOccasion = false,
} = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-integration-bde-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let clock = now;
  const nowNumber = () => clock;
  const configPath = path.join(dir, 'a-routine.json');
  if (seedRoutine) await fsp.writeFile(configPath, `${JSON.stringify(routineConfig(), null, 2)}\n`, 'utf8');
  const legacyData = legacy ? clone(legacy) : null;
  const snapshot = {
    state: {
      status: 'ok',
      data: legacyData,
      source: { path: path.join(dir, 'rhythm.json'), displayPath: 'rhythm.json' },
      revision: 'legacy-rev-1',
    },
    heartbeat: { status: 'unverified', tasks: [] },
  };
  const dataService = { snapshot: async () => clone(snapshot) };
  const routine = createRoutineService({
    dataService,
    configPath,
    historyPath: path.join(dir, 'a-routine-plan-history.json'),
    now: () => new Date(clock),
  });
  const sleepStatePath = path.join(dir, 'sleep-dream-state.json');
  const dayPlanStatePath = path.join(dir, 'day-plan-state.json');
  const dateOccasionStatePath = path.join(dir, 'date-occasion-state.json');
  const integrationStatePath = path.join(dir, 'integration-state.json');
  const sleep = omitSleep ? null : createSleepDreamService({
    statePath: sleepStatePath,
    now: nowNumber,
    readRoutine: async () => await routine.viewState(),
  });
  const dayPlan = omitDayPlan ? null : createDayPlanBookService({
    statePath: dayPlanStatePath,
    now: nowNumber,
  });
  const dateOccasion = omitDateOccasion ? null : createDateOccasionService({
    statePath: dateOccasionStatePath,
    now: nowNumber,
  });
  const makeIntegration = (overrides = {}) => createIntegrationService({
    statePath: integrationStatePath,
    now: nowNumber,
    routine,
    sleep,
    dayPlan,
    dateOccasion,
    dataService,
    ...overrides,
  });
  return {
    dir,
    configPath,
    sleepStatePath,
    dayPlanStatePath,
    dateOccasionStatePath,
    integrationStatePath,
    routine,
    sleep,
    dayPlan,
    dateOccasion,
    integration: makeIntegration(),
    makeIntegration,
    scope: SCOPE,
    nowNumber,
    advance(ms) { clock += ms; },
    legacySnapshot: snapshot,
    readLegacy: () => clone(snapshot.state.data),
    readIntegration: async () => JSON.parse(await fsp.readFile(integrationStatePath, 'utf8')),
  };
}

async function applyPreview(service, scope, preview) {
  return await service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken,
    confirm: true,
  });
}

async function createDayPlan(h, overrides = {}) {
  const input = {
    subject: 'agent',
    title: '她的计划',
    date: '2027-02-15',
    timeZone: ZONE,
    progress: '读到第二章',
    ...overrides,
  };
  const preview = await h.dayPlan.preview(SCOPE, 'create-plan', input);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await applyPreview(h.dayPlan, SCOPE, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied.result.planId;
}

async function planApply(h, planId, integration = h.integration) {
  return await integration.planApply(planId, { confirm: true, scope: SCOPE });
}

async function undoPlan(h, planId) {
  return await h.integration.planUndoApply(planId, { confirm: true, scope: SCOPE });
}

function combinedForm(h, overrides = {}) {
  return h.integration.wishFormPreview({
    scope: SCOPE,
    selectedModules: ['dream-pause', 'plan-move', 'anniversary'],
    dreamPause: { subject: 'agent', timeZone: ZONE },
    planMove: { subject: 'agent' },
    anniversary: { subject: 'agent', timeZone: ZONE },
    ...overrides,
  });
}

test('4.13 B/D/E vocabulary: deterministic phrases, clarifications and capability catalogue', () => {
  for (const phrase of ['今晚不记梦。', '把她的计划推到明天。', '记住今天是她的满月。']) {
    assert.ok(INTEGRATION_PHRASE_EXAMPLES.includes(phrase));
  }
  const capabilityIds = INTEGRATION_CAPABILITIES.map((entry) => entry.id);
  for (const id of ['sleep-dream', 'day-plan', 'dates']) assert.ok(capabilityIds.includes(id));
  for (const id of ['sleep-dream', 'day-plan', 'dates']) {
    const capability = INTEGRATION_CAPABILITIES.find((entry) => entry.id === id);
    assert.equal(capability.delivery, 'add-card');
    assert.equal(capability.separateAuthorization, false);
    assert.equal(capability.backgroundActivity, false);
    assert.equal(typeof capability.label.zh, 'string');
    assert.equal(typeof capability.label.en, 'string');
  }
  const b = parseIntegrationWish('今晚不记梦', { currentRoutine: { timeZone: ZONE } });
  assert.equal(b.ok, true);
  assert.equal(b.ready, false);
  assert.equal(b.dreamPause.subject, null);
  assert.equal(b.dreamPause.timeZone, ZONE);
  const bSubject = b.clarifications.find((item) => item.id === 'dream_pause_subject');
  assert.ok(bSubject);
  assert.equal(bSubject.kind, 'choice');
  assert.deepEqual(bSubject.options, ['agent']);
  assert.match(bSubject.question.en, /Agent/);
  assert.equal(b.clarifications.some((item) => item.id === 'dream_pause_timezone'), false);
  const bHers = parseIntegrationWish('她的今晚不记梦', { currentRoutine: { timeZone: ZONE } });
  assert.equal(bHers.ok, true);
  assert.equal(bHers.ready, true);
  assert.equal(bHers.dreamPause.subject, 'agent');
  assert.equal(bHers.clarifications.some((item) => item.id === 'dream_pause_subject'), false);
  const bFish = parseIntegrationWish('鱼今晚不记梦', { currentRoutine: { timeZone: ZONE } });
  assert.equal(bFish.ready, true);
  assert.equal(bFish.dreamPause.subject, 'agent');
  const bMine = parseIntegrationWish('我今晚不记梦', { currentRoutine: { timeZone: ZONE } });
  assert.equal(bMine.ready, false);
  assert.equal(bMine.dreamPause.subject, null);
  assert.ok(bMine.clarifications.some((item) => item.id === 'dream_pause_subject'));
  const bAnswered = parseIntegrationWish('今晚不记梦', {
    currentRoutine: { timeZone: ZONE }, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(bAnswered.ready, true);
  assert.equal(bAnswered.dreamPause.subject, 'agent');
  assert.equal(bAnswered.clarifications.some((item) => item.id === 'dream_pause_subject'), false);
  const bStructured = parseIntegrationWish('今晚不记梦', {
    currentRoutine: { timeZone: ZONE }, answers: { dreamPause: { subject: 'agent' } },
  });
  assert.equal(bStructured.ready, true);
  assert.equal(bStructured.clarifications.some((item) => item.id === 'dream_pause_subject'), false);
  const bMineAnswered = parseIntegrationWish('我今晚不记梦', {
    currentRoutine: { timeZone: ZONE }, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(bMineAnswered.ready, true);
  assert.equal(bMineAnswered.dreamPause.subject, 'agent');
  const bExplicitNonAgent = parseIntegrationWish('她的今晚不记梦', {
    currentRoutine: { timeZone: ZONE }, answers: { dreamPauseSubject: 'user' },
  });
  assert.equal(bExplicitNonAgent.ready, false);
  assert.equal(bExplicitNonAgent.dreamPause.subject, null);
  assert.ok(bExplicitNonAgent.clarifications.some((item) => item.id === 'dream_pause_subject'));
  const bNoZone = parseIntegrationWish('今晚不记梦', {});
  assert.equal(bNoZone.ready, false);
  assert.ok(bNoZone.clarifications.some((item) => item.id === 'dream_pause_subject'));
  assert.ok(bNoZone.clarifications.some((item) => item.id === 'dream_pause_timezone'));
  const bNoZoneOnly = parseIntegrationWish('她的今晚不记梦', {});
  assert.equal(bNoZoneOnly.ready, false);
  assert.equal(bNoZoneOnly.clarifications.some((item) => item.id === 'dream_pause_subject'), false);
  assert.ok(bNoZoneOnly.clarifications.some((item) => item.id === 'dream_pause_timezone'));
  const d = parseIntegrationWish('把她的计划推到明天', {});
  assert.equal(d.ok, true);
  assert.equal(d.ready, true);
  assert.equal(d.planMove.subject, 'agent');
  assert.equal(d.clarifications.some((item) => item.id === 'plan_move_subject'), false);
  const dFish = parseIntegrationWish('把鱼的计划推到明天', {});
  assert.equal(dFish.ready, true);
  assert.equal(dFish.planMove.subject, 'agent');
  const dPlain = parseIntegrationWish('把计划推到明天', {});
  assert.equal(dPlain.ok, true);
  assert.equal(dPlain.ready, false);
  assert.equal(dPlain.planMove.subject, null);
  const dSubject = dPlain.clarifications.find((item) => item.id === 'plan_move_subject');
  assert.ok(dSubject);
  assert.equal(dSubject.kind, 'choice');
  assert.deepEqual(dSubject.options, ['agent']);
  const dMine = parseIntegrationWish('把我的计划推到明天', {});
  assert.equal(dMine.ready, false);
  assert.equal(dMine.planMove.subject, null);
  assert.ok(dMine.clarifications.some((item) => item.id === 'plan_move_subject'));
  const dAnswered = parseIntegrationWish('把计划推到明天', { answers: { planMoveSubject: 'agent' } });
  assert.equal(dAnswered.ready, true);
  assert.equal(dAnswered.planMove.subject, 'agent');
  const dStructured = parseIntegrationWish('把计划推到明天', { answers: { planMove: { subject: 'agent' } } });
  assert.equal(dStructured.ready, true);
  assert.equal(dStructured.clarifications.some((item) => item.id === 'plan_move_subject'), false);
  const dMineAnswered = parseIntegrationWish('把我的计划推到明天', { answers: { planMoveSubject: 'agent' } });
  assert.equal(dMineAnswered.ready, true);
  assert.equal(dMineAnswered.planMove.subject, 'agent');
  const dExplicitNonAgent = parseIntegrationWish('把她的计划推到明天', { answers: { planMoveSubject: 'user' } });
  assert.equal(dExplicitNonAgent.ready, false);
  assert.equal(dExplicitNonAgent.planMove.subject, null);
  assert.ok(dExplicitNonAgent.clarifications.some((item) => item.id === 'plan_move_subject'));
  const e = parseIntegrationWish('记住今天是她的满月', { currentRoutine: { timeZone: ZONE } });
  assert.equal(e.ready, true);
  assert.equal(e.anniversary.subject, 'agent');
  assert.equal(e.anniversary.timeZone, ZONE);
  assert.equal(e.anniversary.rule.kind, 'monthly');
  const eMine = parseIntegrationWish('记住今天是我的满月', { currentRoutine: { timeZone: ZONE } });
  assert.equal(eMine.anniversary.subject, null);
  assert.ok(eMine.clarifications.some((item) => item.id === 'anniversary_subject'));
});

test('B wish: resolves tonight, previews without a write, applies, verifies and undoes', async (t) => {
  const h = await harness(t);
  const asked = await h.integration.wishPreview({
    text: '今晚不记梦', scope: SCOPE,
  });
  assert.equal(asked.ok, true, JSON.stringify(asked));
  assert.equal(asked.plan.ready, false);
  assert.equal(asked.plan.items.length, 0);
  const subjectAsk = asked.plan.clarifications.find((entry) => entry.id === 'dream_pause_subject');
  assert.ok(subjectAsk);
  assert.equal(subjectAsk.kind, 'choice');
  assert.deepEqual(subjectAsk.options, ['agent']);
  assert.match(subjectAsk.question.en, /Agent/);
  assert.equal(fs.existsSync(h.sleepStatePath), false, 'subject clarification must not create B state');
  const mine = await h.integration.wishPreview({ text: '我今晚不记梦', scope: SCOPE });
  assert.equal(mine.ok, true, JSON.stringify(mine));
  assert.equal(mine.plan.ready, false);
  assert.ok(mine.plan.clarifications.some((entry) => entry.id === 'dream_pause_subject'));
  assert.equal(mine.plan.items.length, 0);
  assert.equal(fs.existsSync(h.sleepStatePath), false, 'explicit “my” must not fall back to the Agent');
  const mineAnswered = await h.integration.wishPreview({
    text: '我今晚不记梦', scope: SCOPE, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(mineAnswered.ok, true, JSON.stringify(mineAnswered));
  assert.equal(mineAnswered.plan.ready, true);
  assert.equal(mineAnswered.plan.items[0].target.subject, 'agent');
  assert.equal(fs.existsSync(h.sleepStatePath), false);

  const preview = await h.integration.wishPreview({
    text: '今晚不记梦', scope: SCOPE, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, true);
  assert.equal(preview.plan.items.length, 1);
  const item = preview.plan.items[0];
  assert.equal(item.module, 'B');
  assert.equal(item.action, 'sleep.suppress-night');
  assert.equal(item.target.subject, 'agent');
  assert.equal(item.target.timeZone, ZONE);
  assert.equal(item.target.timeZoneSource, 'a-routine');
  assert.equal(item.target.nightDate, '2027-02-15');
  assert.equal(typeof item.label.zh, 'string');
  assert.equal(typeof item.label.en, 'string');
  assert.equal(fs.existsSync(h.sleepStatePath), false, 'preview must not create B state');
  let bView = await h.sleep.view(SCOPE);
  assert.equal(bView.activeSuppressions.length, 0);

  const applied = await planApply(h, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const bItem = applied.plan.items.find((entry) => entry.module === 'B');
  assert.equal(bItem.status, 'success');
  assert.equal(typeof bItem.moduleActionId, 'string');
  bView = await h.sleep.view(SCOPE);
  assert.equal(bView.activeSuppressions.length, 1);
  assert.equal(bView.activeSuppressions[0].nightDate, '2027-02-15');
  assert.equal(fs.existsSync(h.sleepStatePath), true);

  const undoPreview = await h.integration.planUndoPreview(preview.plan.planId, { scope: SCOPE });
  assert.equal(undoPreview.availableCount, 1);
  assert.equal(undoPreview.conflictCount, 0);
  const undone = await undoPlan(h, preview.plan.planId);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);

  const override = await h.integration.wishPreview({
    text: '今晚不记梦', scope: SCOPE, timeZone: 'America/Los_Angeles',
    answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(override.ok, true, JSON.stringify(override));
  assert.equal(override.plan.items[0].target.timeZone, 'America/Los_Angeles');
  assert.equal(override.plan.items[0].target.nightDate, '2027-02-14');
  assert.equal(override.plan.items[0].target.timeZoneSource, 'input');
});

test('B wish: missing A-routine time zone asks before writing; explicit input still works', async (t) => {
  const h = await harness(t, { seedRoutine: false });
  const preview = await h.integration.wishPreview({
    text: '今晚不记梦', scope: SCOPE, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, false);
  assert.equal(preview.plan.clarifications.some((entry) => entry.id === 'dream_pause_subject'), false);
  assert.ok(preview.plan.clarifications.some((entry) => entry.id === 'dream_pause_timezone'));
  assert.equal(preview.plan.items.length, 0);
  assert.equal(fs.existsSync(h.sleepStatePath), false);
  const blocked = await planApply(h, preview.plan.planId);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'clarification-required');
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);

  const explicit = await h.integration.wishPreview({
    text: '今晚不记梦', scope: SCOPE, timeZone: ZONE, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(explicit.ok, true, JSON.stringify(explicit));
  assert.equal(explicit.plan.ready, true);
  assert.equal(explicit.plan.items.length, 1);
  assert.equal(explicit.plan.items[0].target.timeZone, ZONE);
});

test('B form wish: missing or non-agent subject asks; explicit subject or answered agent proceeds', async (t) => {
  const h = await harness(t);
  const missing = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['dream-pause'], dreamPause: { timeZone: ZONE },
  });
  assert.equal(missing.ok, true, JSON.stringify(missing));
  assert.equal(missing.plan.ready, false);
  assert.equal(missing.plan.items.length, 0);
  const ask = missing.plan.clarifications.find((entry) => entry.id === 'dream_pause_subject');
  assert.ok(ask);
  assert.equal(ask.kind, 'choice');
  assert.deepEqual(ask.options, ['agent']);
  assert.equal(missing.plan.clarifications.some((entry) => entry.id === 'dream_pause_timezone'), false);
  assert.equal(fs.existsSync(h.sleepStatePath), false);

  const answered = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['dream-pause'], dreamPause: { timeZone: ZONE },
    answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(answered.ok, true, JSON.stringify(answered));
  assert.equal(answered.plan.ready, true);
  assert.equal(answered.plan.items.length, 1);
  assert.equal(answered.plan.items[0].target.subject, 'agent');
  assert.equal(fs.existsSync(h.sleepStatePath), false);

  const explicit = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['dream-pause'],
    dreamPause: { subject: 'agent', timeZone: ZONE },
  });
  assert.equal(explicit.ok, true, JSON.stringify(explicit));
  assert.equal(explicit.plan.ready, true);
  assert.equal(explicit.plan.clarifications.some((entry) => entry.id === 'dream_pause_subject'), false);
  assert.equal(explicit.plan.items[0].target.subject, 'agent');
  assert.equal(fs.existsSync(h.sleepStatePath), false);

  const invalid = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['dream-pause'],
    dreamPause: { subject: 'user', timeZone: ZONE },
    answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(invalid.ok, true, JSON.stringify(invalid));
  assert.equal(invalid.plan.ready, false);
  assert.ok(invalid.plan.clarifications.some((entry) => entry.id === 'dream_pause_subject'));
  assert.equal(invalid.plan.items.length, 0);
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);
});

test('D wish: only her plan today moves, in its own time zone; legacy today_plan is never used', async (t) => {
  const legacy = { date: '2027-02-15', today_plan: '旧计划不是她的 D 计划', pending: ['旧待办'] };
  const h = await harness(t, { legacy });
  const none = await h.integration.wishPreview({ text: '把她的计划推到明天', scope: SCOPE });
  assert.equal(none.ok, true, JSON.stringify(none));
  assert.equal(none.plan.ready, false);
  assert.equal(none.plan.items.length, 0);
  const noneClarification = none.plan.clarifications.find((entry) => entry.id === 'plan_move_target');
  assert.ok(noneClarification);
  assert.deepEqual(noneClarification.options, []);
  assert.equal((await planApply(h, none.plan.planId)).code, 'clarification-required');
  assert.deepEqual(h.readLegacy(), legacy);

  const agentId = await createDayPlan(h, {
    subject: 'agent', title: '陪她读书', progress: '读到第二章',
  });
  const userId = await createDayPlan(h, {
    subject: 'user', title: '我的计划', date: '2027-02-15', progress: '我的进度',
  });
  const agentTomorrowId = await createDayPlan(h, {
    subject: 'agent', title: '她明天的计划', date: '2027-02-16', progress: '明天',
  });
  const before = await h.dayPlan.view(SCOPE);
  const beforeAgent = before.plans.find((plan) => plan.planId === agentId);
  assert.equal(beforeAgent.date, '2027-02-15');
  assert.equal(beforeAgent.progress.text, '读到第二章');

  const preview = await h.integration.wishPreview({ text: '把她的计划推到明天', scope: SCOPE });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, true);
  assert.equal(preview.plan.items.length, 1);
  const item = preview.plan.items[0];
  assert.equal(item.module, 'D');
  assert.equal(item.action, 'day-plan.reschedule');
  assert.equal(item.target.planId, agentId);
  assert.equal(item.target.fromDate, '2027-02-15');
  assert.equal(item.target.toDate, '2027-02-16');
  assert.equal(item.target.timeZone, ZONE);
  assert.equal(item.target.progressBefore.text, '读到第二章');
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === agentId).date, '2027-02-15');
  assert.deepEqual(h.readLegacy(), legacy, 'preview never reads or writes legacy today_plan');

  const applied = await planApply(h, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const after = await h.dayPlan.view(SCOPE);
  const moved = after.plans.find((plan) => plan.planId === agentId);
  assert.equal(moved.date, '2027-02-16');
  assert.equal(moved.progress.text, '读到第二章');
  assert.equal(after.plans.find((plan) => plan.planId === userId).date, '2027-02-15');
  assert.equal(after.plans.find((plan) => plan.planId === agentTomorrowId).date, '2027-02-16');
  assert.deepEqual(h.readLegacy(), legacy, 'applying a guide plan never rewrites legacy today_plan');
  assert.equal(typeof applied.plan.items.find((entry) => entry.module === 'D').moduleActionId, 'string');

  const undoPreview = await h.integration.planUndoPreview(preview.plan.planId, { scope: SCOPE });
  assert.equal(undoPreview.availableCount, 1);
  const undone = await undoPlan(h, preview.plan.planId);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === agentId).date, '2027-02-15');
  assert.deepEqual(h.readLegacy(), legacy);
});

test('D wish: multiple plans yield plan options; explicit choice and form use the same target', async (t) => {
  const h = await harness(t);
  const firstId = await createDayPlan(h, { title: '她的第一条计划' });
  const secondId = await createDayPlan(h, { title: '她的第二条计划' });
  const ambiguous = await h.integration.wishPreview({ text: '把她的计划推到明天', scope: SCOPE });
  assert.equal(ambiguous.ok, true, JSON.stringify(ambiguous));
  assert.equal(ambiguous.plan.ready, false);
  assert.equal(ambiguous.plan.items.length, 0);
  const clarification = ambiguous.plan.clarifications.find((entry) => entry.id === 'plan_move_target');
  assert.ok(clarification);
  assert.deepEqual([...clarification.options].sort(), [firstId, secondId].sort());
  assert.equal(clarification.planOptions.length, 2);

  const chosen = await h.integration.wishPreview({
    text: '把她的计划推到明天', scope: SCOPE, answers: { planMovePlanId: firstId },
  });
  assert.equal(chosen.ok, true, JSON.stringify(chosen));
  assert.equal(chosen.plan.ready, true);
  assert.equal(chosen.plan.items[0].target.planId, firstId);

  const form = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['plan-move'], planMove: { subject: 'agent', planId: secondId },
  });
  assert.equal(form.ok, true, JSON.stringify(form));
  assert.equal(form.plan.ready, true);
  assert.equal(form.plan.items.length, 1);
  assert.equal(form.plan.items[0].target.planId, secondId);

  const la = await harness(t, { now: T0_LA });
  const laId = await createDayPlan(la, {
    subject: 'agent', title: 'LA plan', date: '2026-12-31', timeZone: 'America/Los_Angeles',
  });
  const moved = await la.integration.wishPreview({ text: '把她的计划推到明天', scope: SCOPE });
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(moved.plan.ready, true);
  assert.equal(moved.plan.items[0].target.planId, laId);
  assert.equal(moved.plan.items[0].target.timeZone, 'America/Los_Angeles');
  assert.equal(moved.plan.items[0].target.fromDate, '2026-12-31');
  assert.equal(moved.plan.items[0].target.toDate, '2027-01-01');
});

test('D wish: unqualified or non-agent subject asks before target selection; answers and explicit form subject proceed', async (t) => {
  const h = await harness(t);
  const firstId = await createDayPlan(h, { title: '她的第一条计划' });
  const secondId = await createDayPlan(h, { title: '她的第二条计划' });
  const unqualified = await h.integration.wishPreview({ text: '把计划推到明天', scope: SCOPE });
  assert.equal(unqualified.ok, true, JSON.stringify(unqualified));
  assert.equal(unqualified.plan.ready, false);
  assert.equal(unqualified.plan.items.length, 0);
  const subjectAsk = unqualified.plan.clarifications.find((entry) => entry.id === 'plan_move_subject');
  assert.ok(subjectAsk);
  assert.equal(subjectAsk.kind, 'choice');
  assert.deepEqual(subjectAsk.options, ['agent']);
  assert.equal(unqualified.plan.clarifications.some((entry) => entry.id === 'plan_move_target'), false);

  const mine = await h.integration.wishPreview({ text: '把我的计划推到明天', scope: SCOPE });
  assert.equal(mine.ok, true, JSON.stringify(mine));
  assert.equal(mine.plan.ready, false);
  assert.ok(mine.plan.clarifications.some((entry) => entry.id === 'plan_move_subject'));
  assert.equal(mine.plan.items.length, 0);

  const mineAnswered = await h.integration.wishPreview({
    text: '把我的计划推到明天', scope: SCOPE,
    answers: { planMoveSubject: 'agent', planMovePlanId: firstId },
  });
  assert.equal(mineAnswered.ok, true, JSON.stringify(mineAnswered));
  assert.equal(mineAnswered.plan.ready, true);
  assert.equal(mineAnswered.plan.items[0].target.planId, firstId);

  const subjectAnswered = await h.integration.wishPreview({
    text: '把计划推到明天', scope: SCOPE, answers: { planMoveSubject: 'agent' },
  });
  assert.equal(subjectAnswered.ok, true, JSON.stringify(subjectAnswered));
  assert.equal(subjectAnswered.plan.ready, false);
  assert.equal(subjectAnswered.plan.clarifications.some((entry) => entry.id === 'plan_move_subject'), false);
  const targetAsk = subjectAnswered.plan.clarifications.find((entry) => entry.id === 'plan_move_target');
  assert.ok(targetAsk);
  assert.deepEqual([...targetAsk.options].sort(), [firstId, secondId].sort());
  assert.equal(targetAsk.planOptions.length, 2);
  assert.equal(subjectAnswered.plan.items.length, 0);

  const bothAnswered = await h.integration.wishPreview({
    text: '把计划推到明天', scope: SCOPE,
    answers: { planMoveSubject: 'agent', planMovePlanId: firstId },
  });
  assert.equal(bothAnswered.ok, true, JSON.stringify(bothAnswered));
  assert.equal(bothAnswered.plan.ready, true);
  assert.equal(bothAnswered.plan.items[0].target.planId, firstId);

  const formMissing = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['plan-move'], planMove: { planId: secondId },
  });
  assert.equal(formMissing.ok, true, JSON.stringify(formMissing));
  assert.equal(formMissing.plan.ready, false);
  assert.ok(formMissing.plan.clarifications.some((entry) => entry.id === 'plan_move_subject'));
  assert.equal(formMissing.plan.clarifications.some((entry) => entry.id === 'plan_move_target'), false);
  assert.equal(formMissing.plan.items.length, 0);

  const formAnswered = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['plan-move'], planMove: { planId: secondId },
    answers: { planMoveSubject: 'agent' },
  });
  assert.equal(formAnswered.ok, true, JSON.stringify(formAnswered));
  assert.equal(formAnswered.plan.ready, true);
  assert.equal(formAnswered.plan.items[0].target.planId, secondId);

  const formExplicit = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['plan-move'],
    planMove: { subject: 'agent', planId: secondId },
  });
  assert.equal(formExplicit.ok, true, JSON.stringify(formExplicit));
  assert.equal(formExplicit.plan.ready, true);
  assert.equal(formExplicit.plan.clarifications.some((entry) => entry.id === 'plan_move_subject'), false);
  assert.equal(formExplicit.plan.items[0].target.planId, secondId);

  const formInvalid = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['plan-move'],
    planMove: { subject: 'user', planId: secondId },
    answers: { planMoveSubject: 'agent' },
  });
  assert.equal(formInvalid.ok, true, JSON.stringify(formInvalid));
  assert.equal(formInvalid.plan.ready, false);
  assert.ok(formInvalid.plan.clarifications.some((entry) => entry.id === 'plan_move_subject'));
  assert.equal(formInvalid.plan.items.length, 0);

  const after = await h.dayPlan.view(SCOPE);
  assert.equal(after.plans.find((plan) => plan.planId === firstId).date, '2027-02-15');
  assert.equal(after.plans.find((plan) => plan.planId === secondId).date, '2027-02-15');
});

test('E wish: monthly milestone candidates, subject ambiguity, no-write preview and undo', async (t) => {
  const one = await harness(t);
  const preview = await one.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, true);
  assert.equal(preview.plan.items.length, 1);
  const item = preview.plan.items[0];
  assert.equal(item.module, 'E');
  assert.equal(item.action, 'dates.create-event');
  assert.equal(item.target.subject, 'agent');
  assert.equal(item.target.startDate, '2027-01-15');
  assert.equal(item.target.startTimeZone, ZONE);
  assert.equal(item.target.rule.kind, 'monthly');
  assert.equal(item.target.reminder.mode, 'record-only');
  assert.equal(fs.existsSync(one.dateOccasionStatePath), false, 'preview must not create E state');
  assert.equal((await one.dateOccasion.view(SCOPE)).events.length, 0);
  const applied = await planApply(one, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const event = (await one.dateOccasion.view(SCOPE)).events.find((entry) => entry.id === item.target.id);
  assert.ok(event);
  assert.equal(event.subject, 'agent');
  assert.equal(event.startDate, '2027-01-15');
  assert.equal(event.rule.kind, 'monthly');
  assert.equal(event.reminder.mode, 'record-only');
  assert.equal(typeof applied.plan.items.find((entry) => entry.module === 'E').moduleActionId, 'string');
  const undoPreview = await one.integration.planUndoPreview(preview.plan.planId, { scope: SCOPE });
  assert.equal(undoPreview.availableCount, 1);
  assert.equal((await undoPlan(one, preview.plan.planId)).ok, true);
  assert.equal((await one.dateOccasion.view(SCOPE)).events.length, 0);

  const multiple = await harness(t, { now: T0_MULTI });
  const ambiguous = await multiple.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE,
  });
  assert.equal(ambiguous.ok, true, JSON.stringify(ambiguous));
  assert.equal(ambiguous.plan.ready, false);
  assert.equal(ambiguous.plan.items.length, 0);
  const required = ambiguous.plan.clarifications.find((entry) => entry.id === 'anniversary_start');
  assert.ok(required);
  assert.deepEqual(required.options, ['2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31']);
  assert.equal(fs.existsSync(multiple.dateOccasionStatePath), false);
  const picked = await multiple.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE, answers: { anniversaryStart: '2027-01-31' },
  });
  assert.equal(picked.ok, true, JSON.stringify(picked));
  assert.equal(picked.plan.ready, true);
  assert.equal(picked.plan.items[0].target.startDate, '2027-01-31');

  const none = await harness(t, { now: T0_NONE });
  const unknown = await none.integration.wishPreview({ text: '记住今天是她的满月', scope: SCOPE });
  assert.equal(unknown.ok, true, JSON.stringify(unknown));
  assert.equal(unknown.plan.ready, false);
  const ask = unknown.plan.clarifications.find((entry) => entry.id === 'anniversary_start');
  assert.ok(ask);
  assert.equal(ask.kind, 'text');
  assert.deepEqual(ask.options, []);
  const explicit = await none.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE, answers: { anniversaryStart: '2027-01-31' },
  });
  assert.equal(explicit.ok, true, JSON.stringify(explicit));
  assert.equal(explicit.plan.ready, false);
  assert.equal(explicit.plan.items.length, 0);
  const explicitAsk = explicit.plan.clarifications.find((entry) => entry.id === 'anniversary_start');
  assert.ok(explicitAsk);
  assert.equal(explicitAsk.kind, 'text');
  assert.deepEqual(explicitAsk.options, []);
  assert.equal(fs.existsSync(none.dateOccasionStatePath), false);

  const mine = await one.integration.wishPreview({ text: '记住今天是我的满月', scope: SCOPE });
  assert.equal(mine.ok, true, JSON.stringify(mine));
  assert.equal(mine.plan.ready, false);
  assert.ok(mine.plan.clarifications.some((entry) => entry.id === 'anniversary_subject'));
  assert.equal(mine.plan.items.length, 0);
  const subjectFixed = await one.integration.wishPreview({
    text: '记住今天是我的满月', scope: SCOPE, answers: { anniversarySubject: 'agent' },
  });
  assert.equal(subjectFixed.ok, true, JSON.stringify(subjectFixed));
  assert.equal(subjectFixed.plan.ready, true);
  assert.equal(subjectFixed.plan.items[0].target.subject, 'agent');
});

test('E wish: an explicit start date must make today the one-month milestone', async (t) => {
  const h = await harness(t, { now: T0 });
  const invalidText = await h.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE, answers: { anniversaryStart: '2027-01-16' },
  });
  assert.equal(invalidText.ok, true, JSON.stringify(invalidText));
  assert.equal(invalidText.plan.ready, false);
  assert.equal(invalidText.plan.items.length, 0);
  const textAsk = invalidText.plan.clarifications.find((entry) => entry.id === 'anniversary_start');
  assert.ok(textAsk);
  assert.equal(textAsk.kind, 'choice');
  assert.deepEqual(textAsk.options, ['2027-01-15']);
  assert.equal(fs.existsSync(h.dateOccasionStatePath), false, 'invalid text answer must not create E state');

  const invalidFlat = await h.integration.wishPreview({
    text: '记住今天是她的满月', scope: SCOPE, anniversaryStart: '2027-01-16',
  });
  assert.equal(invalidFlat.ok, true, JSON.stringify(invalidFlat));
  assert.equal(invalidFlat.plan.ready, false);
  assert.equal(invalidFlat.plan.items.length, 0);

  const invalidForm = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['anniversary'],
    anniversary: { subject: 'agent', startDate: '2027-01-16', timeZone: ZONE },
  });
  assert.equal(invalidForm.ok, true, JSON.stringify(invalidForm));
  assert.equal(invalidForm.plan.ready, false);
  assert.equal(invalidForm.plan.items.length, 0);
  const formAsk = invalidForm.plan.clarifications.find((entry) => entry.id === 'anniversary_start');
  assert.ok(formAsk);
  assert.equal(formAsk.kind, 'choice');
  assert.deepEqual(formAsk.options, ['2027-01-15']);
  assert.equal(fs.existsSync(h.dateOccasionStatePath), false, 'invalid form answer must not create E state');

  const validForm = await h.integration.wishFormPreview({
    scope: SCOPE, selectedModules: ['anniversary'],
    anniversary: { subject: 'agent', startDate: '2027-01-15', timeZone: ZONE },
  });
  assert.equal(validForm.ok, true, JSON.stringify(validForm));
  assert.equal(validForm.plan.ready, true);
  assert.equal(validForm.plan.items.length, 1);
  assert.equal(validForm.plan.items[0].target.startDate, '2027-01-15');
  assert.equal(fs.existsSync(h.dateOccasionStatePath), false);
});

test('combined B/D/E form: preview, apply, read-back, export, no adoption recovery and itemised undo', async (t) => {
  const legacy = { date: '2027-02-15', today_plan: '旧计划保留', pending: ['旧待办'] };
  const h = await harness(t, { legacy });
  const planId = await createDayPlan(h, { title: '陪她读书', progress: '读到第二章' });
  const preview = await combinedForm(h);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, true);
  assert.deepEqual(preview.plan.items.map((item) => item.module), ['B', 'D', 'E']);
  for (const item of preview.plan.items) {
    assert.equal(typeof item.label.zh, 'string');
    assert.equal(typeof item.label.en, 'string');
  }
  const bItem = preview.plan.items.find((item) => item.module === 'B');
  const dItem = preview.plan.items.find((item) => item.module === 'D');
  const eItem = preview.plan.items.find((item) => item.module === 'E');
  assert.equal(bItem.target.nightDate, '2027-02-15');
  assert.equal(dItem.target.planId, planId);
  assert.equal(dItem.target.toDate, '2027-02-16');
  assert.equal(eItem.target.startDate, '2027-01-15');
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === planId).date, '2027-02-15');
  assert.equal((await h.dateOccasion.view(SCOPE)).events.length, 0);
  assert.deepEqual(h.readLegacy(), legacy);

  const view = await h.integration.view(SCOPE);
  assert.equal(view.health.find((entry) => entry.id === 'sleep-dream').ok, true);
  assert.equal(view.health.find((entry) => entry.id === 'day-plan').ok, true);
  assert.equal(view.health.find((entry) => entry.id === 'dates').ok, true);
  assert.equal(view.catalog.find((entry) => entry.id === 'sleep-dream').available, true);
  assert.equal(view.catalog.find((entry) => entry.id === 'day-plan').available, true);
  assert.equal(view.catalog.find((entry) => entry.id === 'dates').available, true);

  const applied = await planApply(h, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.plan.status, 'applied');
  for (const module of ['B', 'D', 'E']) {
    const item = applied.plan.items.find((entry) => entry.module === module);
    assert.equal(item.status, 'success');
    assert.equal(typeof item.moduleActionId, 'string');
  }
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions[0].nightDate, '2027-02-15');
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === planId).date, '2027-02-16');
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === planId).progress.text, '读到第二章');
  assert.equal((await h.dateOccasion.view(SCOPE)).events[0].startDate, '2027-01-15');
  assert.deepEqual(h.readLegacy(), legacy);

  const exported = await h.integration.exitExport({ scope: SCOPE });
  assert.equal(exported.ok, true, JSON.stringify(exported));
  assert.ok(exported.document.modules.sleep?.bundle);
  assert.ok(exported.document.modules.dayPlan?.bundle);
  assert.ok(exported.document.modules.dateOccasion?.bundle);
  assert.equal(exported.document.modules.sleep.bundle.directives.length, 1);
  assert.ok(exported.document.modules.dayPlan.bundle.plans.some((plan) => plan.planId === planId && plan.date === '2027-02-16'));
  assert.equal(exported.document.modules.dateOccasion.bundle.events.length, 1);
  assert.deepEqual(h.readLegacy(), legacy);

  const exitPreview = await h.integration.exitPreview({ scope: SCOPE });
  assert.equal(exitPreview.ok, true, JSON.stringify(exitPreview));
  assert.equal(exitPreview.restorablePlans.length, 0, 'B/D/E wish plans are not adoption recovery records');
  assert.equal(exitPreview.actions.some((action) => ['stop-sleep', 'stop-day-plan', 'stop-dates'].includes(action.id)), false);
  for (const id of ['sleep-dream', 'day-plan', 'dates']) {
    assert.ok(exitPreview.retained.some((entry) => entry.id === id));
  }
  assert.equal(exitPreview.restorablePlans.some((plan) => (plan.items ?? []).some((item) => ['B', 'D', 'E'].includes(item.module))), false);

  const undoPreview = await h.integration.planUndoPreview(preview.plan.planId, { scope: SCOPE });
  assert.equal(undoPreview.availableCount, 3);
  assert.equal(undoPreview.conflictCount, 0);
  const undone = await undoPlan(h, preview.plan.planId);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.reverted, 3);
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === planId).date, '2027-02-15');
  assert.equal((await h.dateOccasion.view(SCOPE)).events.length, 0);
  assert.deepEqual(h.readLegacy(), legacy);
});

test('B/D/E undo conflicts when a later module edit changed any item', async (t) => {
  const h = await harness(t);
  const planId = await createDayPlan(h, { title: '陪她读书' });
  const preview = await combinedForm(h);
  const applied = await planApply(h, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const items = applied.plan.items;
  const bItem = items.find((item) => item.module === 'B');
  const dItem = items.find((item) => item.module === 'D');
  const eItem = items.find((item) => item.module === 'E');

  const bView = await h.sleep.view(SCOPE);
  const directive = bView.activeSuppressions[0];
  assert.ok(directive);
  const bPreview = await h.sleep.preview(SCOPE, 'unsuppress-night', { directiveId: directive.id });
  assert.equal(bPreview.ok, true, JSON.stringify(bPreview));
  assert.equal((await applyPreview(h.sleep, SCOPE, bPreview)).ok, true);
  const dPreview = await h.dayPlan.preview(SCOPE, 'reschedule-plan', {
    planId: dItem.target.planId, date: '2027-02-17',
  });
  assert.equal(dPreview.ok, true, JSON.stringify(dPreview));
  assert.equal((await applyPreview(h.dayPlan, SCOPE, dPreview)).ok, true);
  const ePreview = await h.dateOccasion.preview(SCOPE, 'edit-event', {
    id: eItem.target.id, title: '外部修订',
  });
  assert.equal(ePreview.ok, true, JSON.stringify(ePreview));
  assert.equal((await applyPreview(h.dateOccasion, SCOPE, ePreview)).ok, true);

  const undoPreview = await h.integration.planUndoPreview(preview.plan.planId, { scope: SCOPE });
  assert.equal(undoPreview.availableCount, 0);
  assert.equal(undoPreview.conflictCount, 3);
  assert.ok(undoPreview.items.every((entry) => entry.status === 'conflict'));
  const attempt = await undoPlan(h, preview.plan.planId);
  assert.equal(attempt.ok, false);
  assert.equal(attempt.code, 'undo-conflict');
  assert.equal(attempt.reverted, 0);
  assert.equal(attempt.conflicts, 3);
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 0);
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === dItem.target.planId).date, '2027-02-17');
  assert.equal((await h.dateOccasion.view(SCOPE)).events.find((event) => event.id === eItem.target.id).title, '外部修订');
  assert.equal(planId, dItem.target.planId);
});

test('restart reconciliation recovers committed B/D/E writes from effects without replaying them', async (t) => {
  const h = await harness(t);
  const planId = await createDayPlan(h, { title: '重启恢复计划' });
  const preview = await combinedForm(h);
  const applied = await planApply(h, preview.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const originalIds = Object.fromEntries(applied.plan.items
    .filter((item) => ['B', 'D', 'E'].includes(item.module))
    .map((item) => [item.module, item.moduleActionId]));
  const bBefore = await h.sleep.view(SCOPE);
  const dBefore = await h.dayPlan.view(SCOPE, { includeActions: true });
  const eBefore = await h.dateOccasion.view(SCOPE);
  const bActionCount = bBefore.actions.length;
  const dActionCount = dBefore.actions.length;
  const eActionCount = eBefore.actions.length;

  const state = await h.readIntegration();
  const plan = state.plans.find((entry) => entry.id === preview.plan.planId);
  plan.status = 'executing';
  delete plan.completedAt;
  for (const item of plan.items) {
    if (!['B', 'D', 'E'].includes(item.module)) continue;
    item.status = 'executing';
    delete item.moduleActionId;
    delete item.undo;
    item.result = null;
  }
  await fsp.writeFile(h.integrationStatePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');

  const restarted = h.makeIntegration();
  const recovered = await planApply(h, preview.plan.planId, restarted);
  assert.equal(recovered.ok, true, JSON.stringify(recovered));
  assert.equal(recovered.plan.status, 'applied');
  for (const item of recovered.plan.items) {
    if (!['B', 'D', 'E'].includes(item.module)) continue;
    assert.equal(item.status, 'success');
    assert.equal(item.moduleActionId, originalIds[item.module]);
  }
  const bAfter = await h.sleep.view(SCOPE);
  const dAfter = await h.dayPlan.view(SCOPE, { includeActions: true });
  const eAfter = await h.dateOccasion.view(SCOPE);
  assert.equal(bAfter.actions.length, bActionCount, 'no duplicate B action');
  assert.equal(dAfter.actions.length, dActionCount, 'no duplicate D action');
  assert.equal(eAfter.actions.length, eActionCount, 'no duplicate E action');
  assert.equal(bAfter.activeSuppressions.length, 1);
  assert.equal(dAfter.plans.find((plan) => plan.planId === planId).date, '2027-02-16');
  assert.equal(eAfter.events.length, 1);
});

test('plan selection re-preview preserves a B/D/E target and resets module apply references', async (t) => {
  const h = await harness(t);
  const planId = await createDayPlan(h, { title: '选择预览中的计划' });
  const preview = await combinedForm(h);
  const bItem = preview.plan.items.find((item) => item.module === 'B');
  const selected = await h.integration.planSelectionPreview(preview.plan.planId, {
    itemIds: [bItem.id], scope: SCOPE,
  });
  assert.equal(selected.ok, true, JSON.stringify(selected));
  assert.equal(selected.plan.items.length, 1);
  assert.equal(selected.plan.items[0].module, 'B');
  assert.equal(selected.plan.items[0].moduleActionId, null);
  const view = await h.integration.view(SCOPE);
  assert.equal(view.plans.find((plan) => plan.planId === preview.plan.planId).status, 'superseded');
  const applied = await planApply(h, selected.plan.planId);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal((await h.sleep.view(SCOPE)).activeSuppressions.length, 1);
  assert.equal((await h.dayPlan.view(SCOPE)).plans.find((plan) => plan.planId === planId).date, '2027-02-15');
  assert.equal((await h.dateOccasion.view(SCOPE)).events.length, 0);
});

test('guide readiness: missing services block with no fake plan; corrupt service state stays local', async (t) => {
  const missing = await harness(t, { omitSleep: true, omitDayPlan: true, omitDateOccasion: true });
  const blocked = await missing.integration.wishFormPreview({
    scope: SCOPE,
    selectedModules: ['dream-pause', 'plan-move', 'anniversary'],
    dreamPause: { subject: 'agent', timeZone: ZONE },
    planMove: { subject: 'agent' },
    anniversary: { subject: 'agent', timeZone: ZONE },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'no-available-items');
  assert.deepEqual(blocked.blocked.map((entry) => entry.module).sort(), ['B', 'D', 'E']);
  assert.equal(blocked.plan, undefined);
  const missingView = await missing.integration.view(SCOPE);
  for (const id of ['sleep-dream', 'day-plan', 'dates']) {
    assert.equal(missingView.health.find((entry) => entry.id === id).ok, false);
    assert.equal(missingView.catalog.find((entry) => entry.id === id).available, false);
  }
  assert.equal(fs.existsSync(missing.sleepStatePath), false);
  assert.equal(fs.existsSync(missing.dayPlanStatePath), false);
  assert.equal(fs.existsSync(missing.dateOccasionStatePath), false);

  const corrupt = await harness(t);
  await fsp.writeFile(corrupt.sleepStatePath, '{broken', 'utf8');
  const brokenSleep = createSleepDreamService({
    statePath: corrupt.sleepStatePath,
    now: corrupt.nowNumber,
    readRoutine: async () => await corrupt.routine.viewState(),
  });
  const corruptIntegration = corrupt.makeIntegration({ sleep: brokenSleep });
  const failed = await corruptIntegration.wishPreview({
    text: '今晚不记梦', scope: SCOPE, timeZone: ZONE, answers: { dreamPauseSubject: 'agent' },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'no-available-items');
  assert.equal(failed.blocked.some((entry) => entry.module === 'B' && /invalid/.test(entry.reason)), true);
  assert.equal(failed.plan, undefined);
});

test('feedback candidate discovery excludes date-reminder G entries and redacts their titles', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-integration-feedback-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const gStub = {
    view: async () => ({
      ok: true, phase: 'active',
      reminders: [
        {
          id: 'r-date-kind', kind: 'date-reminder', status: 'stored-local',
          title: 'SECRET-DATE-TITLE', summary: 'SECRET-DATE-SUMMARY',
          sourceRefs: [{ kind: 'dates-occasion', id: 'date-1' }],
        },
        {
          id: 'r-date-ref', kind: 'synthetic', status: 'stored-local',
          title: 'SECRET-DATE-TITLE-2', summary: 'SECRET-DATE-SUMMARY-2',
          sourceRefs: [{ kind: 'dates-occasion', id: 'date-2' }],
        },
        {
          id: 'r-other', kind: 'timed-review-due', status: 'stored-local',
          title: '普通提醒', summary: '普通详情', sourceRefs: [{ kind: 'f-timed-review', id: 'f-1' }],
        },
      ],
    }),
  };
  const integration = createIntegrationService({
    statePath: path.join(dir, 'integration-state.json'),
    now: () => T0,
    gProactive: gStub,
  });
  const result = await integration.feedbackCandidates(SCOPE, { text: '以后别这样了' });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].id, 'g-reminder:r-other');
  assert.equal(JSON.stringify(result).includes('SECRET'), false);
});
