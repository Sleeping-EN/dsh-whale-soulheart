import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createIntegrationService } from '../src/host/integration-service.js';
import { createRoutineService } from '../src/host/routine-service.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createGProactiveService } from '../src/host/g-proactive-service.js';
import { createSoulheartIntegrationTools } from '../src/host/integration-tools.js';
import { attachPersonaPrompt } from '../src/host/persona-prompt.js';
import {
  INTEGRATION_CAPABILITIES, INTEGRATION_PRESETS, ONBOARDING_SCENARIOS,
  capabilityCatalogView, parseIntegrationWish,
} from '../src/core/integration.js';

const SCOPE = Object.freeze({ workspaceId: 'ws-integration', sessionId: 'session-integration', contextAudience: 'owner' });
const T0 = Date.parse('2026-12-28T03:00:00+08:00');
const ZONE = 'Asia/Shanghai';

function routineConfig(overrides = {}) {
  return {
    schemaVersion: 1, timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00', overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '23:00' },
    updatedAt: '2026-12-27T18:00:00.000Z', ...overrides,
  };
}

async function applyPersona(service, action, input, ownerId = null) {
  const ownerContext = ownerId
    ? { entry: 'dashboard', actor: 'user', ownerId, target: { individualId: ownerId } }
    : { entry: 'dashboard', actor: 'user' };
  const preview = await service.previewAction(action, input, ownerContext);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPlanFromDashboard(preview.planId, {
    confirmationToken: preview.confirmationToken, ...(ownerId ? { ownerId, target: { individualId: ownerId } } : {}),
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied };
}

async function harness(t, { seedRoutine = true, legacy = null, heartbeat = null, autonomy = null, life = null, probePrompt = null, resolvePersonaOwner = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-integration-'));
  let clock = T0;
  const nowNumber = () => clock;
  const advance = (ms) => { clock += ms; };
  const configPath = path.join(dir, 'a-routine.json');
  if (seedRoutine) await fsp.writeFile(configPath, `${JSON.stringify(routineConfig(), null, 2)}\n`, 'utf8');
  const snapshot = {
    state: legacy
      ? { status: 'ok', data: clone(legacy), source: { path: path.join(dir, 'rhythm.json'), displayPath: 'rhythm.json' }, revision: 'legacy-rev-1' }
      : { status: 'ok', data: null, source: { path: path.join(dir, 'rhythm.json'), displayPath: 'rhythm.json' }, revision: null },
    heartbeat: { status: 'unverified', tasks: [] },
  };
  const dataService = { snapshot: async () => JSON.parse(JSON.stringify(snapshot)) };
  const routine = createRoutineService({
    dataService, configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'),
    now: () => new Date(nowNumber()),
  });
  const persona = createPersonaService({
    statePath: path.join(dir, 'persona', 'persona-state.json'), now: nowNumber,
  });
  const fDiary = createFDiaryService({ statePath: path.join(dir, 'f-diary.json'), now: nowNumber });
  const hMemory = createHMemoryService({ dataDir: path.join(dir, 'h-memory'), now: nowNumber });
  const gProactive = createGProactiveService({
    statePath: path.join(dir, 'g-proactive.json'), now: nowNumber,
    listTimedReviewEvents: () => ({ ok: true, blocked: false, reviews: [] }),
    getAutonomyView: async () => ({ ok: true, phase: 'off' }),
  });
  const integration = createIntegrationService({
    statePath: path.join(dir, 'integration-state.json'), now: nowNumber,
    routine, persona, dataService, fDiary, hMemory, gProactive, heartbeat, autonomy, life, probePrompt, resolvePersonaOwner,
  });
  t.after(async () => { try { hMemory.close(); } catch {} await fsp.rm(dir, { recursive: true, force: true }); });
  return {
    dir, configPath, snapshot, nowNumber, advance, routine, persona, fDiary, hMemory, gProactive, integration,
    scope: SCOPE,
    readRoutine: async () => JSON.parse(await fsp.readFile(configPath, 'utf8')),
    readIntegration: async () => JSON.parse(await fsp.readFile(path.join(dir, 'integration-state.json'), 'utf8')),
  };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

test('4.12 core catalogue: four presets, honest delivery distinctions, scenarios and short-phrase parser', () => {
  assert.deepEqual(INTEGRATION_PRESETS.map((item) => item.id), ['minimal', 'daily', 'assistant', 'custom']);
  assert.equal(INTEGRATION_PRESETS.find((item) => item.id === 'minimal').backgroundActivity, false);
  assert.ok(INTEGRATION_CAPABILITIES.every((item) => ['included', 'enable-on-demand', 'add-card'].includes(item.delivery)));
  const heartbeat = capabilityCatalogView().find((item) => item.id === 'heartbeat');
  assert.equal(heartbeat.disabled === true, false);
  assert.equal(heartbeat.separateAuthorization, true);
  assert.equal(heartbeat.delivery, 'enable-on-demand');
  assert.ok(ONBOARDING_SCENARIOS.every((scenario) => scenario.outcomes.zh.length > 0 && scenario.permissions.zh.length > 0 && scenario.stop.zh.length > 0));
  const routine = { sleepAt: '23:00', wakeAt: '07:00', timeZone: ZONE };
  const first = parseIntegrationWish('把我的作息调晚一点，再把她的表达改得简短些。', { currentRoutine: routine, timeZone: ZONE });
  assert.equal(first.ok, true);
  assert.equal(first.ready, false);
  assert.deepEqual(first.clarifications.map((item) => item.id), ['routine_time']);
  assert.equal(first.routine.subject, 'user');
  assert.equal(first.persona.subject, 'agent');
  assert.match(first.persona.text, /简短/);
  const answered = parseIntegrationWish('把我的作息调晚一点，再把她的表达改得简短些。', {
    currentRoutine: routine, timeZone: ZONE, answers: { routineShiftMinutes: 30 },
  });
  assert.equal(answered.ready, true);
  assert.equal(answered.routine.sleepAt, '23:30');
  assert.equal(answered.routine.wakeAt, '07:30');
  assert.equal(parseIntegrationWish('把她的作息调晚30分钟。', { currentRoutine: routine, timeZone: ZONE }).routine.subject, 'agent');
  assert.equal(parseIntegrationWish('以后别这样了', {}).code, 'feedback-intent');
  assert.equal(parseIntegrationWish('撤销上次许愿', {}).code, 'wish-undo-intent');
});

test('Q427–Q432 / V01–V02: four previews, skip/reopen, for-you preview is read-only, minimal then one add does not duplicate A', async (t) => {
  const h = await harness(t, { seedRoutine: false });
  const { integration, scope } = h;
  const view = await integration.view(scope);
  assert.equal(view.ok, true);
  assert.equal(view.presets.length, 4);
  assert.match(view.install.shortPrompt.zh, /官方文档/);
  assert.equal(view.install.uninstallCommand, 'dsh plugin --profile <profile> remove dsh-whale-soulheart');
  assert.equal(view.catalog.every((item) => typeof item.available === 'boolean'), true);
  assert.equal(fs.existsSync(h.configPath), false);

  const previews = {};
  for (const preset of ['minimal', 'daily', 'assistant']) {
    previews[preset] = await integration.onboardingPreview({ presetId: preset, timeZone: ZONE });
    assert.equal(previews[preset].ok, true, JSON.stringify(previews[preset]));
    assert.equal(previews[preset].previewOnly, true);
    assert.equal(fs.existsSync(h.configPath), false);
  }
  assert.equal(previews.minimal.items.length, 1);
  assert.equal(previews.daily.items.length, 2);
  assert.equal(previews.assistant.items.length, 2);
  assert.ok(previews.assistant.unauthorized.some((item) => item.capability === 'heartbeat'));
  assert.ok(previews.assistant.unauthorized.some((item) => item.capability === 'autonomy'));
  assert.deepEqual(previews.minimal.items[0].target, { sleepAt: '23:00', wakeAt: '07:00', timeZone: ZONE });
  assert.equal((await integration.onboardingPreview({ presetId: 'custom', timeZone: ZONE })).code, 'preset-selection-empty');
  const customPreview = await integration.onboardingPreview({
    presetId: 'custom', capabilityIds: ['routine', 'persona'], timeZone: ZONE,
  });
  assert.equal(customPreview.ok, true, JSON.stringify(customPreview));
  assert.deepEqual(customPreview.items.map((item) => item.module), ['A', 'I']);
  assert.deepEqual(customPreview.items[0].target, { sleepAt: '23:00', wakeAt: '07:00', timeZone: ZONE });
  assert.equal(customPreview.items[1].target.text, '交流时语气温和、自然，先回应对方真正关心的重点。');

  const forYou = await integration.onboardingPlan({ mode: 'forYou', scenarioIds: ['rhythm', 'remember'], timeZone: ZONE, scope });
  assert.equal(forYou.ok, true);
  assert.equal(forYou.plan.kind, 'onboarding');
  assert.match(forYou.plan.summary.zh, /可编辑建议/);
  assert.match(forYou.plan.summary.en, /editable suggestion/);
  assert.equal(fs.existsSync(h.configPath), false);
  // The memory scenario only shows a card hint; the editable plan writes A, not H.
  assert.deepEqual(forYou.plan.items.map((item) => item.module), ['A']);
  const cancelled = await integration.planCancel(forYou.plan.planId, { scope });
  assert.equal(cancelled.ok, true);
  assert.equal(fs.existsSync(h.configPath), false);

  const skipped = await integration.onboardingSkip({ scope });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.pluginStillUsable, true);
  assert.equal(fs.existsSync(h.configPath), false);
  const reopened = await integration.onboardingReopen({ scope });
  assert.equal(reopened.reopened, true);
  assert.equal(reopened.moduleInitialization, 'not-run');
  assert.equal(reopened.historyCleared, false);

  const minimal = await integration.onboardingPlan({ presetId: 'minimal', timeZone: ZONE, scope });
  assert.equal(minimal.ok, true);
  const confirmed = await integration.planApply(minimal.plan.planId, { confirm: true, scope });
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  const afterMinimal = await h.readRoutine();
  assert.equal(afterMinimal.sleepAt, '23:00');
  assert.equal(afterMinimal.wakeAt, '07:00');
  assert.equal((await integration.view(scope)).onboarding.status, 'completed');

  const add = await integration.onboardingPlan({
    mode: 'add', capabilityId: 'persona', preference: { text: '只在需要时使用表情符号。' }, scope,
  });
  assert.equal(add.ok, true);
  assert.deepEqual(add.plan.items.map((item) => item.module), ['I']);
  const added = await integration.planApply(add.plan.planId, { confirm: true, scope });
  assert.equal(added.ok, true, JSON.stringify(added));
  const finalRoutine = await h.readRoutine();
  assert.equal(finalRoutine.updatedAt, afterMinimal.updatedAt);
  assert.equal(finalRoutine.revision ?? undefined, undefined);
  const personaView = await h.persona.view();
  assert.equal(personaView.preferences.length, 1);
  assert.equal(personaView.preferences[0].text, '只在需要时使用表情符号。');
  const finalView = await integration.view(scope);
  assert.equal(finalView.catalog.find((item) => item.id === 'heartbeat').summary, undefined);
  // No background activity is authorized by the guide.
  assert.equal((await h.readIntegration()).exit.status, 'active');
});

test('Q439–Q442 / V05–V06: clarify, preview both A+I, confirm once, idempotent retry, itemised undo and later-change conflict', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  const beforeRoutine = await fsp.readFile(h.configPath, 'utf8');
  const first = await integration.wishPreview({
    text: '把我的作息调晚一点，再把她的表达改得简短些。', timeZone: ZONE, scope,
  });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.plan.ready, false);
  assert.match(first.plan.summary.en, /Answer the key questions/);
  assert.deepEqual(first.plan.clarifications.map((item) => item.id), ['routine_time']);
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine);
  assert.equal((await h.persona.view()).preferences.length, 0);

  const preview = await integration.wishPreview({
    text: '把我的作息调晚一点，再把她的表达改得简短些。', timeZone: ZONE,
    answers: { routineShiftMinutes: 30 }, scope,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.ready, true);
  assert.match(preview.plan.summary.en, /2 editable write item/);
  assert.deepEqual(preview.plan.items.map((item) => item.module), ['A', 'I']);
  const stale = await integration.planApply(first.plan.planId, { confirm: true, scope });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'plan-superseded');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine);

  const noConfirm = await integration.planApply(preview.plan.planId, { confirm: false, scope });
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine);

  const applied = await integration.planApply(preview.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const afterRoutine = await h.readRoutine();
  assert.equal(afterRoutine.sleepAt, '23:30');
  assert.equal(afterRoutine.wakeAt, '07:30');
  const personaApplied = await h.persona.view();
  assert.equal(personaApplied.preferences.length, 1);
  assert.equal(personaApplied.revision, 1);
  const secondConfirm = await integration.planApply(preview.plan.planId, { confirm: true, scope });
  assert.equal(secondConfirm.ok, true);
  assert.equal(secondConfirm.idempotent, true);
  assert.equal((await h.persona.view()).revision, 1);
  assert.equal((await h.persona.view()).preferences.length, 1);

  const undoPreview = await integration.planUndoPreview(preview.plan.planId, { scope });
  assert.equal(undoPreview.ok, true);
  assert.equal(undoPreview.availableCount, 2);
  assert.equal(undoPreview.conflictCount, 0);
  const routineItem = preview.plan.items.find((item) => item.module === 'A');
  const personaItem = preview.plan.items.find((item) => item.module === 'I');

  const undoRoutine = await integration.planUndoApply(preview.plan.planId, {
    itemIds: [routineItem.id], confirm: true, scope,
  });
  assert.equal(undoRoutine.ok, true, JSON.stringify(undoRoutine));
  assert.deepEqual(await h.readRoutine(), clone(routineConfig()));
  assert.equal((await h.persona.view()).preferences.length, 1, 'itemised rollback must leave the other module intact');
  assert.equal(undoRoutine.plan.status, 'partially-undone');

  const undoRest = await integration.planUndoApply(preview.plan.planId, { confirm: true, scope });
  assert.equal(undoRest.ok, true, JSON.stringify(undoRest));
  assert.equal(undoRest.reverted, 1);
  assert.equal((await h.persona.view()).preferences.length, 0);
  assert.equal(undoRest.plan.status, 'undone');
  const repeatUndo = await integration.planUndoApply(preview.plan.planId, { confirm: true, scope });
  assert.equal(repeatUndo.ok, true);
  assert.equal(repeatUndo.reverted, 0);
  assert.equal((await h.persona.view()).preferences.length, 0, 'repeated undo never replays a write');

  // Apply a new A change after the next preview; the original plan cannot overwrite it.
  const next = await integration.wishFormPreview({
    selectedModules: ['routine'], routine: { sleepAt: '22:00', wakeAt: '06:00', timeZone: ZONE }, scope,
  });
  assert.equal(next.ok, true, JSON.stringify(next));
  assert.match(next.plan.summary.en, /Structured form preview/);
  const appliedNext = await integration.planApply(next.plan.planId, { confirm: true, scope });
  assert.equal(appliedNext.ok, true, JSON.stringify(appliedNext));
  const later = await integration.wishFormPreview({
    selectedModules: ['routine'], routine: { sleepAt: '21:30', wakeAt: '05:30', timeZone: ZONE }, scope,
  });
  assert.equal((await integration.planApply(later.plan.planId, { confirm: true, scope })).ok, true);
  const conflictPreview = await integration.planUndoPreview(next.plan.planId, { scope });
  assert.equal(conflictPreview.items[0].status, 'conflict');
  assert.equal(conflictPreview.items[0].reason, 'state-changed');
  const conflictUndo = await integration.planUndoApply(next.plan.planId, { confirm: true, scope });
  assert.equal(conflictUndo.ok, false);
  assert.equal(conflictUndo.code, 'undo-conflict');
  assert.equal((await h.readRoutine()).sleepAt, '21:30', 'later external edits must not be overwritten');
});

test('Q440–Q442 / V06 storage guards: workspace switch invalidates preview, revoke before confirm blocks, partial failure retries only unfinished, restart does not replay', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  const otherScope = { ...scope, workspaceId: 'ws-other-workspace' };
  const p1 = await integration.wishFormPreview({
    selectedModules: ['routine'], routine: { sleepAt: '22:30', wakeAt: '06:30', timeZone: ZONE }, scope,
  });
  assert.equal(p1.ok, true);
  const applied = await integration.planApply(p1.plan.planId, { confirm: true, scope: otherScope });
  assert.equal(applied.code, 'plan-scope-changed');
  assert.equal((await h.readRoutine()).sleepAt, '23:00');
  const afterSwitch = await integration.planApply(p1.plan.planId, { confirm: true, scope });
  assert.equal(afterSwitch.code, 'plan-invalidated');
  // The plan was invalidated rather than replayed.
  assert.equal((await h.readRoutine()).sleepAt, '23:00');

  const p2 = await integration.wishFormPreview({
    selectedModules: ['persona'], preference: { text: '回复要简洁。' }, scope,
  });
  assert.equal(p2.ok, true);
  const revoked = await integration.planRevoke(p2.plan.planId, { scope });
  assert.equal(revoked.ok, true);
  const blocked = await integration.planApply(p2.plan.planId, { confirm: true, scope });
  assert.equal(blocked.code, 'plan-revoked');
  assert.equal((await h.persona.view()).preferences.length, 0);

  // Real A failure: make the target config unreadable before confirm. The independent I item still succeeds.
  const p3 = await integration.wishFormPreview({
    selectedModules: ['routine', 'persona'],
    routine: { sleepAt: '22:20', wakeAt: '06:20', timeZone: ZONE },
    preference: { text: '遇到不确定信息先说明。' }, scope,
  });
  assert.equal(p3.ok, true, JSON.stringify(p3));
  await fsp.writeFile(h.configPath, '{ broken', 'utf8');
  const partial = await integration.planApply(p3.plan.planId, { confirm: true, scope });
  assert.equal(partial.ok, false);
  assert.equal(partial.completed, false);
  assert.equal(partial.status, 'partial');
  const aItem = partial.plan.items.find((item) => item.module === 'A');
  const iItem = partial.plan.items.find((item) => item.module === 'I');
  assert.equal(aItem.status, 'failed');
  assert.equal(iItem.status, 'success');
  assert.equal((await h.persona.view()).preferences.length, 1);
  const personaRevision = (await h.persona.view()).revision;

  // Repair A, then retry the same plan. Only the unfinished A item executes.
  await fsp.writeFile(h.configPath, `${JSON.stringify(routineConfig({ sleepAt: '21:40', wakeAt: '05:40' }), null, 2)}\n`, 'utf8');
  const retried = await integration.planApply(p3.plan.planId, { confirm: true, scope });
  // A's original preview source version changed when the file was repaired, so it must conflict rather than overwrite.
  assert.equal(retried.ok, false);
  assert.equal(retried.plan.items.find((item) => item.module === 'A').status, 'conflict');
  assert.equal((await h.persona.view()).revision, personaRevision);
  assert.equal((await h.persona.view()).preferences.length, 1);

  // A clean partial path can retry when the failed source itself becomes readable without changing its revision.
  const h2 = await harness(t);
  const preview = await h2.integration.wishFormPreview({
    selectedModules: ['routine', 'persona'],
    routine: { sleepAt: '22:10', wakeAt: '06:10', timeZone: ZONE },
    preference: { text: '只回答被问到的事项。' }, scope: h2.scope,
  });
  // Pre-block the A preview while keeping the source revision identical: invalid module is a failed item, not a stale source.
  const savedRoutine = await fsp.readFile(h2.configPath, 'utf8');
  await fsp.writeFile(h2.configPath, savedRoutine, 'utf8');
  // Use a temporary hook through the integration service fixture to force A preview failure once.
  const h3 = await harness(t);
  let failRoutinePreviewOnce = true;
  const originalPreview = h3.routine.previewRoutine.bind(h3.routine);
  h3.routine.previewRoutine = async (input) => {
    if (failRoutinePreviewOnce) { failRoutinePreviewOnce = false; return { ok: false, code: 'simulated-routine-preview-failure' }; }
    return await originalPreview(input);
  };
  const p4 = await h3.integration.wishFormPreview({
    selectedModules: ['routine', 'persona'],
    routine: { sleepAt: '22:10', wakeAt: '06:10', timeZone: ZONE },
    preference: { text: '只回答被问到的事项。' }, scope: h3.scope,
  });
  assert.equal(p4.ok, true, JSON.stringify(p4));
  const firstAttempt = await h3.integration.planApply(p4.plan.planId, { confirm: true, scope: h3.scope });
  assert.equal(firstAttempt.ok, false);
  assert.equal(firstAttempt.plan.items.find((item) => item.module === 'A').status, 'failed');
  assert.equal(firstAttempt.plan.items.find((item) => item.module === 'A').error, 'simulated-routine-preview-failure');
  assert.equal(firstAttempt.plan.items.find((item) => item.module === 'I').status, 'success');
  const revisionAfterFirst = (await h3.persona.view()).revision;
  const restarted = createIntegrationService({
    statePath: path.join(h3.dir, 'integration-state.json'), now: h3.nowNumber,
    routine: h3.routine, persona: h3.persona, fDiary: h3.fDiary, hMemory: h3.hMemory,
    gProactive: h3.gProactive, dataService: { snapshot: async () => clone(h3.snapshot) },
  });
  const afterRestart = await restarted.planApply(p4.plan.planId, { confirm: true, scope: h3.scope });
  assert.equal(afterRestart.ok, true, JSON.stringify(afterRestart));
  assert.equal((await h3.persona.view()).revision, revisionAfterFirst, 'completed I item is not replayed');
  assert.equal((await h3.readRoutine()).sleepAt, '22:10');
});

async function addDiary(h, body) {
  const scope = h.scope;
  const preview = await h.fDiary.previewAction('add', {
    ...scope, author: 'user', perspective: 'feeling', body,
    occurredAt: '2026-12-28T02:10:00.000Z', sourceKind: 'manual',
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.fDiary.applyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied.entry;
}

function addMemory(h, content) {
  const added = h.hMemory.addCandidate(h.scope, { kind: 'preference', content, subjectKind: 'user', originKind: 'live' });
  assert.equal(added.ok, true, JSON.stringify(added));
  const confirmed = h.hMemory.confirm(h.scope, added.memoryId);
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  return added.memoryId;
}

test('Q433–Q438 / V03–V04: consent-gated scan states, manual fallback, locked persona preservation, additive config, rollback keeps new diary/memory', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  h.snapshot.heartbeat = {
    status: 'ok',
    tasks: [{
      id: 'old-doc-heartbeat', title: 'Soulheart document heartbeat', status: 'active',
      scheduledAt: '2026-12-28T12:00:00.000Z', matchedBy: ['own-id-in-prompt', 'rhythm-json-in-prompt', 'soulheart-name'],
      ownership: 'protocol-signature',
    }],
  };
  await applyPersona(h.persona, 'source-add', {
    label: '旧锁定核心', key: 'core', text: '不冒充人类，不伪造亲历。', locked: true, priority: 900,
  });
  await applyPersona(h.persona, 'preference-add', { text: '旧偏好：先听完再回答。', scope: 'global' });
  const oldSource = (await h.persona.view()).sources.find((source) => source.locked);
  assert.ok(oldSource);
  const oldDiary = await addDiary(h, '旧日记：今天看见一棵树。');
  const oldMemoryId = addMemory(h, '旧记忆：用户喜欢安静的海边。');

  const unauthorized = await integration.adoptionScan({ scope, allowedSources: [] });
  assert.equal(unauthorized.ok, true);
  for (const id of ['legacy-rhythm', 'persona', 'memory', 'schedules', 'preserved']) {
    assert.equal(unauthorized.results[id].status, 'unauthorized', id);
  }
  assert.equal(unauthorized.manualSelectionAvailable, true);

  const partial = await integration.adoptionScan({ scope, allowedSources: ['persona'] });
  assert.equal(partial.results.persona.status, 'ok');
  assert.equal(partial.results.persona.lockedSourceCount, 1);
  assert.equal(partial.results['legacy-rhythm'].status, 'unauthorized');
  assert.equal(partial.results.schedules.status, 'unauthorized');
  assert.equal(partial.results.memory.status, 'unauthorized');

  const allowed = await integration.adoptionScan({
    scope, allowedSources: ['legacy-rhythm', 'persona', 'memory', 'schedules', 'preserved'],
  });
  assert.equal(allowed.results['legacy-rhythm'].status, 'empty', 'confirmed read without legacy values is empty, not unauthorized');
  assert.equal(allowed.results.schedules.status, 'ok');
  assert.equal(allowed.results.schedules.tasks.length, 1);
  assert.equal(allowed.results.memory.status, 'ok');
  assert.equal(allowed.results.memory.externalMemory.status, 'unknown');
  assert.equal(allowed.results.preserved.modules.fDiary.status, 'ok');
  assert.equal(allowed.results.preserved.modules.hMemory.status, 'ok');

  h.snapshot.state.status = 'invalid';
  const failedRead = await integration.adoptionScan({ scope, allowedSources: ['legacy-rhythm'] });
  assert.equal(failedRead.results['legacy-rhythm'].status, 'read-failed');
  h.snapshot.state.status = 'ok';
  h.snapshot.heartbeat.status = 'unavailable';
  const unknown = await integration.adoptionScan({ scope, allowedSources: ['schedules'] });
  assert.equal(unknown.results.schedules.status, 'unknown');
  assert.equal(unknown.results.schedules.pluginHeartbeat.status, 'unknown');
  h.snapshot.heartbeat.status = 'ok';

  const candidate = {
    sources: [
      { candidateId: 'locked-edit', label: '模板核心', key: 'core', text: '模板绝不能覆盖锁定段落。', scope: 'global', priority: 1000 },
      { candidateId: 'duplicate', label: '旧锁定核心', key: 'new-key-with-same-text', text: oldSource.text, scope: 'global', priority: 100 },
      { candidateId: 'new-source', label: '接入的新表达来源', key: 'adopted-tone', text: '保持原来的温和，不改变真实经历。', scope: 'global', priority: 300 },
    ],
    preferences: [
      { candidateId: 'old-pref-dup', text: '旧偏好：先听完再回答。', scope: 'global' },
      { candidateId: 'new-pref', text: '新接入偏好：需要时给出简短步骤。', scope: 'global' },
    ],
  };

  // No scan consent is needed to manually supply a candidate; default selection keeps the old persona.
  const keepOld = await integration.adoptionPreview({ scope, personaCandidate: candidate });
  assert.equal(keepOld.ok, true);
  assert.equal(keepOld.noChange, true);
  assert.ok(keepOld.personaDiff.every((row) => row.selected === false));
  const lockedDiff = keepOld.personaDiff.find((row) => row.candidateId === 'locked-edit');
  assert.equal(lockedDiff.status, 'conflict');
  assert.equal(lockedDiff.reason, 'section-locked');
  assert.equal(lockedDiff.selectable, false);
  assert.equal(keepOld.personaDiff.find((row) => row.candidateId === 'duplicate').status, 'duplicate');
  assert.equal(keepOld.responsibility.heartbeatActivation.available, false);
  assert.equal(keepOld.responsibility.heartbeatActivation.blockedReason, 'existing-heartbeat-observed');
  const takeover = keepOld.responsibility.objects.find((entry) => entry.id === 'document-heartbeat')
    .options.find((entry) => entry.id === 'takeover');
  assert.equal(takeover.available, false);
  assert.equal(takeover.requiresVerification, true);
  assert.equal(keepOld.memory.autoWrite, false);
  assert.equal(keepOld.memory.autoSync, false);
  assert.equal(keepOld.memory.globalDedupeClaimed, false);

  const beforePersona = await h.persona.view();
  const beforeRoutine = await fsp.readFile(h.configPath, 'utf8');
  const plan = await integration.adoptionPlan({
    scope, personaCandidate: candidate,
    selectedCandidateIds: ['locked-edit', 'new-source', 'new-pref'],
    routine: { mode: 'keep' }, memoryMode: 'selected-copy',
  });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.match(plan.plan.summary.zh, /仅选中的 2 项/);
  assert.match(plan.plan.summary.en, /only the 2 selected item/);
  assert.deepEqual(plan.plan.items.map((item) => item.target.label ?? item.target.text), ['接入的新表达来源', '新接入偏好：需要时给出简短步骤。']);
  assert.ok(plan.plan.blocked.some((entry) => entry.reason.includes('locked-edit:section-locked')));
  assert.equal(JSON.stringify(await h.persona.view()), JSON.stringify(beforePersona), 'preview must not write a module');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine);

  const applied = await integration.planApply(plan.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  let afterPersona = await h.persona.view();
  assert.equal(afterPersona.sources.find((source) => source.id === oldSource.id).locked, true);
  assert.equal(afterPersona.sources.some((source) => source.label === '模板核心'), false);
  const adoptedSource = afterPersona.sources.find((source) => source.label === '接入的新表达来源');
  const adoptedPreference = afterPersona.preferences.find((preference) => preference.text.startsWith('新接入偏好'));
  assert.ok(adoptedSource && adoptedPreference);
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine, 'keep mode must not rewrite A');
  assert.equal(h.snapshot.heartbeat.tasks[0].id, 'old-doc-heartbeat', 'external timer is observed, never modified');
  assert.equal(JSON.stringify(h.snapshot.heartbeat.tasks), JSON.stringify([{
    id: 'old-doc-heartbeat', title: 'Soulheart document heartbeat', status: 'active',
    scheduledAt: '2026-12-28T12:00:00.000Z', matchedBy: ['own-id-in-prompt', 'rhythm-json-in-prompt', 'soulheart-name'],
    ownership: 'protocol-signature',
  }]));

  const newDiary = await addDiary(h, '接入后新写的一篇日记。');
  const newMemoryId = addMemory(h, '接入后新增的一条记忆。');
  const undoPreview = await integration.planUndoPreview(plan.plan.planId, { scope });
  assert.equal(undoPreview.availableCount, 2);
  assert.equal(undoPreview.conflictCount, 0);
  const undone = await integration.planUndoApply(plan.plan.planId, { confirm: true, scope });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  afterPersona = await h.persona.view();
  assert.equal(afterPersona.sources.some((source) => source.id === oldSource.id), true);
  assert.equal(afterPersona.sources.some((source) => source.id === adoptedSource.id), false);
  assert.equal(afterPersona.preferences.some((preference) => preference.id === adoptedPreference.id), false);
  assert.equal(afterPersona.preferences.some((preference) => preference.text === '旧偏好：先听完再回答。'), true);
  const diaryView = await h.fDiary.view(scope);
  assert.equal(diaryView.entries.some((entry) => entry.id === oldDiary.id), true);
  assert.equal(diaryView.entries.some((entry) => entry.id === newDiary.id), true);
  const hView = h.hMemory.view(scope);
  assert.equal(hView.items.some((item) => item.id === oldMemoryId), true);
  assert.equal(hView.items.some((item) => item.id === newMemoryId), true);
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), beforeRoutine);
});

test('Q433–Q438 legacy routine import and locked-after-adoption conflict do not overwrite independent data', async (t) => {
  const h = await harness(t, {
    seedRoutine: false,
    legacy: { date: '2026-12-27', sleep_at: '22:45', wake_at: '06:45', mood: '旧心情不迁移' },
  });
  const { integration, scope } = h;
  const legacyBefore = await fsp.readFile(path.join(h.dir, 'rhythm.json'), 'utf8').catch(() => null);
  // No legacy file is created by the fake snapshot; the plugin's migration never writes one.
  const scan = await integration.adoptionScan({ scope, allowedSources: ['legacy-rhythm'] });
  assert.equal(scan.results['legacy-rhythm'].status, 'ok');
  assert.equal(scan.results['legacy-rhythm'].data.sleepAt, '22:45');

  const plan = await integration.adoptionPlan({
    scope, routine: { mode: 'import-legacy', timeZone: ZONE }, memoryMode: 'native-h',
  });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.deepEqual(plan.plan.items.map((item) => item.action), ['routine.migrate-legacy']);
  assert.equal(fs.existsSync(h.configPath), false);
  const applied = await integration.planApply(plan.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const routine = await h.readRoutine();
  assert.equal(routine.sleepAt, '22:45');
  assert.equal(routine.wakeAt, '06:45');
  assert.equal(legacyBefore, null);

  // A locked source added by adoption cannot be silently removed by rollback.
  const sourcePlan = await integration.adoptionPlan({
    scope,
    personaCandidate: { sources: [{ candidateId: 'later-lock', label: '会锁定的接入来源', key: 'later-lock', text: '用户后来把这一人设来源锁定。', scope: 'global' }] },
    selectedCandidateIds: ['later-lock'],
  });
  assert.equal(sourcePlan.ok, true, JSON.stringify(sourcePlan));
  const sourceApplied = await integration.planApply(sourcePlan.plan.planId, { confirm: true, scope });
  assert.equal(sourceApplied.ok, true, JSON.stringify(sourceApplied));
  const addedSource = (await h.persona.view()).sources.find((source) => source.label === '会锁定的接入来源');
  await applyPersona(h.persona, 'source-lock', { sourceId: addedSource.id, locked: true });
  const lockedUndoPreview = await integration.planUndoPreview(sourcePlan.plan.planId, { scope });
  assert.equal(lockedUndoPreview.items[0].status, 'conflict');
  assert.equal(lockedUndoPreview.items[0].reason, 'section-locked');
  const lockedUndo = await integration.planUndoApply(sourcePlan.plan.planId, { confirm: true, scope });
  assert.equal(lockedUndo.ok, false);
  assert.equal((await h.persona.view()).sources.find((source) => source.id === addedSource.id).locked, true);

  const routineUndo = await integration.planUndoApply(plan.plan.planId, { confirm: true, scope });
  assert.equal(routineUndo.ok, true, JSON.stringify(routineUndo));
  assert.equal(fs.existsSync(h.configPath), false, 'rollback removes only the A config created by this adoption');
});

async function enableG(h, { quiet = false } = {}) {
  const policy = {
    workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, contextAudience: SCOPE.contextAudience,
    sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: ZONE,
    quiet: quiet
      ? { mode: 'absolute', windows: [{ start: '00:00', end: '23:59' }], exceptions: [] }
      : { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 20, weekly: 100, minIntervalMs: 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: true, mergeSameBatch: false,
  };
  const preview = await h.gProactive.previewPolicy(SCOPE, { policy });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.gProactive.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

function activeHeartbeatFixture() {
  let phase = 'active';
  const state = { phase: 'active', reason: 'authorized', authorization: { status: 'active' } };
  return {
    service: {
      viewState: async () => ({ ok: true, ...state, phase }),
      pause: async () => { phase = 'paused'; state.authorization = { status: 'paused' }; return { ok: true, phase: 'paused' }; },
    },
    get phase() { return phase; },
  };
}

test('Q441 / V07: “以后别这样了” locates one, several or no targets and only confirms one selected G reminder', async (t) => {
  const heartbeat = activeHeartbeatFixture();
  const h = await harness(t, { heartbeat: heartbeat.service });
  const { integration, scope } = h;
  const onlyHeartbeat = await integration.feedbackCandidates(scope, { text: '以后别这样了' });
  assert.equal(onlyHeartbeat.ok, true);
  assert.equal(onlyHeartbeat.candidates.length, 1);
  assert.equal(onlyHeartbeat.selected.id, 'heartbeat:current');
  assert.equal(heartbeat.phase, 'active', 'locating a target changes nothing');

  await enableG(h);
  const delivered = await h.gProactive.submitShareCandidate(scope, {
    id: 'g-target-reminder', eventId: 'evt-target-reminder', kind: 'learning-share',
    title: '提醒：周五一起整理桌面', summary: '合成的当前提醒', sourceIds: [],
    createdAtUtcMs: T0, dueAtUtcMs: T0, expiresAtUtcMs: T0 + 3_600_000,
  }, {});
  assert.equal(delivered.ok, true, JSON.stringify(delivered));
  assert.equal(delivered.delivered, true, JSON.stringify(delivered));
  const reminderId = delivered.reminderId;
  assert.ok(reminderId);

  const multiple = await integration.feedbackCandidates(scope, { text: '以后别这样了' });
  assert.equal(multiple.candidates.length, 2);
  assert.equal(multiple.needsSelection, true);
  assert.equal(multiple.selected, null);
  assert.equal(multiple.candidates.some((entry) => entry.id === `g-reminder:${reminderId}`), true);
  assert.equal(multiple.candidates.some((entry) => entry.id === 'heartbeat:current'), true);
  assert.equal((await h.gProactive.view(scope)).reminders.length, 1, 'listing candidates does not disable anything');
  assert.equal(heartbeat.phase, 'active');

  const filtered = await integration.feedbackCandidates(scope, { text: '别再这样提醒我了' });
  assert.equal(filtered.candidates.length, 1);
  assert.equal(filtered.candidates[0].type, 'g-reminder');
  assert.equal(filtered.needsSelection, false);
  const denied = await integration.feedbackAct({ scope, candidateId: `g-reminder:${reminderId}`, confirm: false });
  assert.equal(denied.code, 'confirmation-required');
  assert.equal((await h.gProactive.view(scope)).reminders.length, 1);
  const acted = await integration.feedbackAct({ scope, candidateId: `g-reminder:${reminderId}`, confirm: true });
  assert.equal(acted.ok, true, JSON.stringify(acted));
  assert.deepEqual(acted.changedModules, ['G']);
  assert.equal((await h.gProactive.view(scope)).phase, 'active', 'only the selected reminder is removed, not G wholesale');
  assert.equal((await h.gProactive.view(scope)).reminders.length, 0);
  assert.equal(heartbeat.phase, 'active');

  const empty = await harness(t);
  const none = await empty.integration.feedbackCandidates(empty.scope, { text: '以后别这样了' });
  assert.equal(none.ok, true);
  assert.equal(none.candidates.length, 0);
  assert.equal(none.reason, 'no-current-behaviour');
  assert.match(none.message.zh, /没有关闭任何模块/);
});

test('Q443 / V07: explicit repeated dissatisfaction yields an explainable suggestion through G; ignore/mute never change config and G quiet blocks delivery', async (t) => {
  const heartbeat = activeHeartbeatFixture();
  const h = await harness(t, { heartbeat: heartbeat.service });
  const { integration, scope } = h;
  await enableG(h);
  const beforePolicy = JSON.stringify((await h.gProactive.view(scope)).policy);
  const first = await integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '每次提醒都太频繁', explicit: true });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.count, 1);
  assert.equal(first.suggestion, null);
  const nonExplicit = await integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: 'x' });
  assert.equal(nonExplicit.code, 'explicit-user-feedback-required');
  const second = await integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '每次提醒都太频繁', explicit: true });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(second.count, 2);
  assert.equal(second.suggestion.status, 'delivered');
  assert.equal(second.suggestion.visibleProactively, true);
  assert.equal(second.suggestion.configChanged, false);
  assert.match(second.suggestion.explanation.zh, /2 次/);
  assert.match(second.suggestion.explanation.zh, /A 内部心跳/);
  assert.match(second.suggestion.explanation.en, /A internal heartbeat/);
  assert.doesNotMatch(second.suggestion.explanation.zh + second.suggestion.explanation.en, /\[object Object\]/);
  const gView = await h.gProactive.view(scope);
  assert.equal(JSON.stringify(gView.policy), beforePolicy, 'a suggestion is not a policy edit');
  const reminder = gView.reminders.find((entry) => entry.title?.startsWith('反馈建议'));
  assert.ok(reminder, 'the delivered suggestion is a local G reminder');
  assert.match(reminder.title, /A 内部心跳/);
  assert.doesNotMatch(reminder.title, /\[object Object\]/);
  const ignored = await integration.feedbackIgnore({ scope, suggestionId: second.suggestion.id, confirm: true });
  assert.equal(ignored.ok, true);
  assert.equal(ignored.suggestion.status, 'ignored');
  assert.equal((await h.gProactive.view(scope)).reminders.some((entry) => entry.id === reminder.id), false);
  const again = await integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '还是太频繁', explicit: true });
  assert.equal(again.suggestion, null);
  assert.equal(again.suppressed, 'existing-suggestion-ignored');
  assert.equal(JSON.stringify((await h.gProactive.view(scope)).policy), beforePolicy);
  assert.equal(heartbeat.phase, 'active');

  // -- Muting is persistent and future explicit feedback cannot re-suggest that rule.
  const h2 = await harness(t, { heartbeat: activeHeartbeatFixture().service });
  await enableG(h2);
  const beforePolicy2 = JSON.stringify((await h2.gProactive.view(scope)).policy);
  await h2.integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '不想收到这类建议', explicit: true });
  const made = await h2.integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '不想收到这类建议', explicit: true });
  assert.equal(made.suggestion.status, 'delivered');
  const muted = await h2.integration.feedbackMute({ scope, suggestionId: made.suggestion.id, confirm: true });
  assert.equal(muted.ok, true);
  assert.equal(muted.suggestion.status, 'muted');
  const afterMute = await h2.integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '还是不想', explicit: true });
  assert.equal(afterMute.suggestion, null);
  assert.equal(afterMute.suppressed, 'muted-by-owner');
  assert.equal(JSON.stringify((await h2.gProactive.view(scope)).policy), beforePolicy2);

  // -- Quiet G: the same twice-stated dissatisfaction creates a suggestion, but it is not delivered or shown proactively.
  const h3 = await harness(t, { heartbeat: activeHeartbeatFixture().service });
  await enableG(h3, { quiet: true });
  await h3.integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '安静时间也别提醒', explicit: true });
  const gated = await h3.integration.feedbackRecord({ scope, targetId: 'heartbeat:current', reason: '安静时间也别提醒', explicit: true });
  assert.equal(gated.ok, true, JSON.stringify(gated));
  assert.equal(gated.suggestion.status, 'gated');
  assert.equal(gated.suggestion.visibleProactively, false);
  assert.equal(gated.suggestion.configChanged, false);
  const quietG = await h3.gProactive.view(scope);
  assert.equal(quietG.reminders.length, 0, 'G quiet blocks proactive display');
  assert.equal(quietG.policy.quiet.mode, 'absolute');
});

test('Q444: Agent tool proposals stay pending and owner-only; a direct user stop/export never waits for Agent consent', async (t) => {
  const heartbeat = activeHeartbeatFixture();
  const h = await harness(t, { heartbeat: heartbeat.service });
  const { integration, scope } = h;
  await enableG(h);
  const definitions = [];
  const tools = {
    register(definition) { definitions.push(definition); return () => {}; },
  };
  const registry = createSoulheartIntegrationTools({
    integration,
    moodWorkspaces: { forSession: async () => ({ id: SCOPE.workspaceId }) },
  });
  const dispose = registry.register(tools);
  assert.deepEqual(definitions.map((item) => item.name), [
    'soulheart_propose_integration', 'soulheart_withdraw_integration_proposal',
  ]);
  const exec = { agent: { session: { id: SCOPE.sessionId } } };
  const proposalTool = definitions[0];
  assert.equal(proposalTool.parameters.properties.confirm, undefined);
  const result = await proposalTool.execute({
    title: '让作息更贴近我',
    rationale: '我观察到晚上更容易专注。',
    agentPreference: '比起更早睡，我倾向于把作息整体晚一些，但由你决定。',
    alternatives: ['保持原作息', '只把睡觉时间推迟 15 分钟'],
    items: [{ type: 'routine.update', sleepAt: '23:30', wakeAt: '07:30', timeZone: ZONE }],
  }, exec);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.ownerActionRequired, true);
  assert.equal(result.authorized, false);
  assert.equal(result.applied, false);
  assert.equal(result.agentCannotConfirm, true);
  assert.deepEqual(result.plan.items.map((item) => item.module), ['A']);
  assert.equal(result.plan.origin, 'agent-tool');
  assert.equal(result.plan.ownerActionRequired, true);
  assert.equal(result.plan.alternatives.length, 2);
  assert.equal(result.plan.agentPreference.includes('倾向于'), true);
  assert.equal(fs.existsSync(h.configPath), true);
  assert.equal((await h.readRoutine()).sleepAt, '23:00', 'the Agent proposal writes nothing');
  assert.equal((await integration.view(scope)).agentProposals.length, 1);

  // The owner may directly stop G / export without consulting or awaiting the pending Agent proposal.
  const stopped = await h.gProactive.stop(scope, { confirm: true });
  assert.equal(stopped.ok, true, JSON.stringify(stopped));
  assert.equal(stopped.phase, 'stopped');
  const exported = await integration.exitExport({ scope });
  assert.equal(exported.ok, true);
  assert.equal(exported.document.format, 'soulheart-exit-export');
  assert.equal(JSON.stringify((await integration.view(scope)).agentProposals[0].planId), JSON.stringify(result.plan.planId));
  assert.equal((await h.readRoutine()).sleepAt, '23:00');

  const rejected = await integration.planReject(result.plan.planId, { confirm: true, scope });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.applied, false);
  assert.equal((await h.readRoutine()).sleepAt, '23:00');

  const second = await proposalTool.execute({
    title: '撤回测试', rationale: '仅用于测试 Agent 只能撤回自己的待定提案。',
    items: [{ type: 'persona.preference', text: '待定测试偏好，不加入。', scope: 'global' }],
  }, exec);
  assert.equal(second.ok, true, JSON.stringify(second));
  const withdrawn = await definitions[1].execute({ planId: second.plan.planId }, exec);
  assert.equal(withdrawn.ok, true);
  assert.equal(withdrawn.applied, false);
  assert.equal((await h.persona.view()).preferences.length, 0);
  dispose();
});

function exitFakes() {
  let heartbeat = { phase: 'active', reason: 'authorized', authorization: { status: 'active' } };
  let autonomy = { phase: 'active', reason: 'authorized', authorization: { status: 'active' }, timerArmed: true };
  let life = { configured: true, phase: 'active', authorization: { status: 'active' }, policy: { activities: { share: false } } };
  return {
    heartbeat: {
      viewState: async () => ({ ok: true, ...clone(heartbeat) }),
      cancel: async () => { heartbeat = { phase: 'off', reason: 'authorization-revoked', authorization: { status: 'revoked' } }; return { ok: true, status: 'revoked' }; },
    },
    autonomy: {
      viewState: () => ({ ok: true, ...clone(autonomy) }),
      cancel: async () => { autonomy = { phase: 'off', authorization: { status: 'revoked' }, timerArmed: false, reason: 'authorization-revoked' }; return { ok: true, authorization: { status: 'revoked' }, persisted: true }; },
    },
    life: {
      viewState: async () => ({ ok: true, ...clone(life) }),
      cancel: async () => { life = { configured: true, phase: 'off', authorization: { status: 'off' }, policy: null }; return { ok: true, phase: 'off', view: clone(life) }; },
    },
    snapshot: () => ({ heartbeat: clone(heartbeat), autonomy: clone(autonomy), life: clone(life) }),
  };
}

test('Q445–Q450 / V08–V09: exit preview/export, stop injection and owned activities, restore only adoption writes, preserve new records and non-Soulheart tasks, reinstall stays off', async (t) => {
  const fakes = exitFakes();
  let probeImpl = async () => ({ available: false, injected: null });
  const h = await harness(t, {
    seedRoutine: false, heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
    probePrompt: () => probeImpl(),
    resolvePersonaOwner: async (scope) => ({ ok: true, individualId: 'fish-exit', workspaceId: scope?.workspaceId ?? SCOPE.workspaceId, sessionId: scope?.sessionId ?? SCOPE.sessionId, channelKey: `${SCOPE.workspaceId}|${SCOPE.sessionId}` }),
  });
  const { integration, scope } = h;
  h.snapshot.heartbeat = {
    status: 'ok', tasks: [{ id: 'external-native-task', title: '与 Soulheart 无关的合成宿主任务' }],
  };
  h.snapshot.externalSentinel = { taskId: 'external-native-task', value: 'must survive' };
  await applyPersona(h.persona, 'source-add', {
    label: '要保留的旧人设', key: 'old-core', text: '旧人设核心保留，不因退出删除。', locked: true, priority: 800,
  }, 'fish-exit');
  await applyPersona(h.persona, 'preference-add', { text: '旧偏好也保留。', scope: 'global' }, 'fish-exit');
  await enableG(h);

  const sections = new Map();
  const promptService = {
    section(definition) { sections.set(definition.name, definition.text); return () => sections.delete(definition.name); },
    async assemble(context = {}) { return { sections: [...sections.entries()].map(([name, getter]) => ({ name, text: getter(context) })) }; },
  };
  const exitResolver = (sessionId) => sessionId === 'session-exit' ? { ok: true, individualId: 'fish-exit' } : { ok: false, code: 'channel-not-bound' };
  const bridge = attachPersonaPrompt(promptService, h.persona, { isEnabled: () => !integration.isExitActive(), resolveOwner: exitResolver });
  assert.equal(bridge.attached, true);
  probeImpl = async () => {
    const assembly = await promptService.assemble({ session: { id: 'session-exit' } });
    const matching = (assembly.sections ?? []).filter((section) => section.name === 'soulheart_persona');
    return { available: true, injected: matching.length > 0, sectionCount: matching.length };
  };
  const probeName = [...sections.keys()][0];
  assert.equal(probeName, 'soulheart.persona');
  // The real Host probe uses the same section name; this test reads the shared prompt argument and keeps its production name.
  probeImpl = async () => {
    const assembly = await promptService.assemble({ session: { id: 'session-exit' } });
    const matching = (assembly.sections ?? []).filter((section) => section.name === 'soulheart.persona');
    return { available: true, injected: matching.some((section) => String(section.text).trim().length > 0), sectionCount: matching.length };
  };
  assert.equal((await probeImpl()).injected, true);

  const adoption = await integration.adoptionPlan({
    scope,
    routine: { mode: 'manual', sleepAt: '22:30', wakeAt: '06:30', timeZone: ZONE },
    personaCandidate: { preferences: [{ candidateId: 'new-pref', text: '接入后加入的新偏好。', scope: 'global' }] },
    selectedCandidateIds: ['new-pref'], memoryMode: 'selected-copy',
  });
  assert.equal(adoption.ok, true, JSON.stringify(adoption));
  const adopted = await integration.planApply(adoption.plan.planId, { confirm: true, scope });
  assert.equal(adopted.ok, true, JSON.stringify(adopted));
  assert.equal((await h.readRoutine()).sleepAt, '22:30');
  assert.equal((await h.persona.view('fish-exit')).preferences.some((preference) => preference.text === '接入后加入的新偏好。'), true);
  const newDiary = await addDiary(h, '退出前新写的日记必须留下。');
  const newMemory = addMemory(h, '退出前新增的记忆必须留下。');
  assert.equal((await h.gProactive.submitShareCandidate(scope, {
    eventId: 'exit-reminder', id: 'exit-reminder-candidate', kind: 'learning-share', title: '退出前待处理提醒', sourceIds: [],
  }, {})).delivered, true);

  const exportBefore = await integration.exitExport({ scope });
  assert.equal(exportBefore.ok, true);
  assert.equal(exportBefore.writesBusinessState, false);
  assert.equal(exportBefore.document.format, 'soulheart-exit-export');
  assert.ok(exportBefore.document.modules.integration);
  assert.ok(exportBefore.document.modules.persona.sources.some((source) => source.label === '要保留的旧人设'));
  assert.ok(exportBefore.document.modules.fDiary.entries.some((entry) => entry.id === newDiary.id));
  assert.equal(exportBefore.document.modules.routine.config.sleepAt, '22:30');
  assert.equal(JSON.stringify(exportBefore.document).includes('_authToken'), false);

  const preview = await integration.exitPreview({ scope });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.actions.some((action) => action.id === 'suppress-prompt'), true);
  assert.equal(preview.actions.some((action) => action.id === 'stop-heartbeat'), true);
  assert.equal(preview.actions.some((action) => action.id === 'stop-g'), true);
  assert.equal(preview.restorablePlans.length, 1);
  assert.equal(preview.restorablePlans[0].items.every((item) => item.status === 'available'), true);
  assert.equal(preview.officialUninstall.command, 'dsh plugin --profile <profile> remove dsh-whale-soulheart');
  assert.equal(preview.noDataDeletion, true);
  const routineBeforeDecline = await fsp.readFile(h.configPath, 'utf8');
  const declined = await integration.exitApply({ scope, confirm: false });
  assert.equal(declined.code, 'confirmation-required');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), routineBeforeDecline);
  assert.equal(integration.isExitActive(), false);
  assert.equal((await probeImpl()).injected, true);

  const exited = await integration.exitApply({ scope, confirm: true, restoreConfig: true, previewToken: preview.previewToken });
  assert.equal(exited.ok, true, JSON.stringify(exited));
  assert.equal(exited.status, 'exited');
  assert.equal(exited.verification.find((entry) => entry.id === 'prompt-injection').ok, true);
  assert.equal(exited.verification.find((entry) => entry.id === 'prompt-injection').detail.injected, false);
  assert.equal(exited.verification.find((entry) => entry.id === 'heartbeat').ok, true);
  assert.equal(exited.verification.find((entry) => entry.id === 'autonomy').ok, true);
  assert.equal(exited.verification.find((entry) => entry.id === 'g-proactive').ok, true);
  assert.equal(exited.verification.find((entry) => entry.id === 'life').ok, true);
  assert.equal(exited.restores.length, 1);
  assert.equal(exited.restores[0].reverted, 2);
  assert.equal(integration.isExitActive(), true);
  assert.equal((await probeImpl()).injected, false);
  assert.equal(fs.existsSync(h.configPath), false, 'restored adoption removes the A config it created');
  const personaAfter = await h.persona.view('fish-exit');
  assert.equal((await h.persona.view()).preferences.some((preference) => preference.text === '接入后加入的新偏好。'), false);
  assert.equal(personaAfter.preferences.some((preference) => preference.text === '接入后加入的新偏好。'), false);
  assert.equal(personaAfter.preferences.some((preference) => preference.text === '旧偏好也保留。'), true);
  assert.equal(personaAfter.sources.some((source) => source.label === '要保留的旧人设' && source.locked), true);
  assert.equal((await h.fDiary.view(scope)).entries.some((entry) => entry.id === newDiary.id), true);
  assert.equal(h.hMemory.view(scope).items.some((item) => item.id === newMemory), true);
  assert.equal(h.snapshot.heartbeat.tasks[0].id, 'external-native-task');
  assert.equal(h.snapshot.externalSentinel.value, 'must survive');
  assert.equal((await h.gProactive.view(scope)).phase, 'stopped');
  assert.equal(fakes.snapshot().heartbeat.phase, 'off');
  assert.equal(fakes.snapshot().autonomy.phase, 'off');
  assert.equal(fakes.snapshot().life.phase, 'off');
  assert.equal(exited.retained.some((item) => item.id === 'diary-memory-knowledge'), true);
  assert.match(exited.officialUninstall.command, /remove dsh-whale-soulheart/);
  bridge.dispose();

  // Simulated reload / reinstall: persisted exit intent keeps the prompt gate closed and revoked grants off.
  const reloaded = createIntegrationService({
    statePath: path.join(h.dir, 'integration-state.json'), now: h.nowNumber,
    routine: h.routine, persona: h.persona, dataService: h.snapshot ? { snapshot: async () => clone(h.snapshot) } : null,
    fDiary: h.fDiary, hMemory: h.hMemory, gProactive: h.gProactive,
    heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
  });
  assert.equal(reloaded.isExitActive(), true);
  const reopenedSections = new Map();
  const reloadedPrompt = {
    section(definition) { reopenedSections.set(definition.name, definition.text); return () => reopenedSections.delete(definition.name); },
  };
  const reloadedBridge = attachPersonaPrompt(reloadedPrompt, h.persona, { isEnabled: () => !reloaded.isExitActive(), resolveOwner: exitResolver });
  assert.equal(reloadedBridge.attached, true);
  assert.equal(reopenedSections.get('soulheart.persona')({ session: { id: 'session-exit' } }), '', 'old persona must not return merely because the plugin reloaded/reinstalled');
  const blockedNewPlan = await reloaded.onboardingPlan({ presetId: 'minimal', timeZone: ZONE, scope });
  assert.equal(blockedNewPlan.code, 'exit-active');
  const idempotentExit = await reloaded.exitApply({ scope, confirm: true });
  assert.equal(idempotentExit.idempotent, true);
  assert.equal((await reloaded.view(scope)).exit.status, 'exited');
  const resumed = await reloaded.exitResume({ scope, confirm: true });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.restoredGrants, false);
  assert.equal(reloaded.isExitActive(), false);
  assert.match(reopenedSections.get('soulheart.persona')({ session: { id: 'session-exit' } }), /旧人设核心保留/);
  assert.equal((await h.gProactive.view(scope)).phase, 'stopped', 'resuming the guide does not restore revoked G');
  assert.equal(fakes.snapshot().heartbeat.phase, 'off');
  reloadedBridge.dispose();
});

test('R1-01 repeated complete exit rechecks live owned activities instead of trusting the previous exited status', async (t) => {
  const fakes = exitFakes();
  const h = await harness(t, {
    seedRoutine: false, heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
  });
  const { integration, scope } = h;
  await enableG(h);
  const first = await integration.exitApply({ scope, confirm: true, restoreConfig: true });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.status, 'exited');
  assert.equal((await h.gProactive.view(scope)).phase, 'stopped');

  // Reauthorising G while the persisted exit intent says "exited" must not
  // make the next complete-exit confirmation trust that stale receipt.
  await enableG(h);
  assert.equal((await h.gProactive.view(scope)).phase, 'active');
  const second = await integration.exitApply({ scope, confirm: true, restoreConfig: true });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(second.status, 'exited');
  assert.equal(second.idempotent, false, 'a live activity was stopped during this recheck');
  assert.equal(second.verification.find((entry) => entry.id === 'g-proactive').ok, true);
  assert.equal((await h.gProactive.view(scope)).phase, 'stopped');
});

test('R1-02 applied adoption recovery survives more than the ordinary plan-history cap', async (t) => {
  const fakes = exitFakes();
  const h = await harness(t, {
    seedRoutine: false, heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
  });
  const { integration, scope } = h;
  const adoption = await integration.adoptionPlan({
    scope,
    routine: { mode: 'manual', sleepAt: '21:45', wakeAt: '05:45', timeZone: ZONE },
    personaCandidate: {
      preferences: [{ candidateId: 'durable-recovery-pref', text: '长期保留下来的接入恢复偏好。', scope: 'global' }],
    },
    selectedCandidateIds: ['durable-recovery-pref'],
    memoryMode: 'keep-external',
  });
  assert.equal(adoption.ok, true, JSON.stringify(adoption));
  const applied = await integration.planApply(adoption.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(fs.existsSync(h.configPath), true);
  assert.equal((await h.persona.view()).preferences.some((item) => item.text === '长期保留下来的接入恢复偏好。'), true);

  for (let index = 0; index < 42; index += 1) {
    h.advance(1000);
    const temporary = await integration.wishFormPreview({
      selectedModules: ['persona'],
      preference: { text: `用于历史上限测试的临时许愿 ${index}。`, scope: 'global' },
      scope,
    });
    assert.equal(temporary.ok, true, JSON.stringify(temporary));
    const cancelled = await integration.planCancel(temporary.plan.planId, { scope });
    assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  }
  const state = await h.readIntegration();
  assert.ok(state.plans.some((plan) => plan.id === adoption.plan.planId && plan.kind === 'adoption'),
    'the applied adoption recovery record must not be evicted with ordinary cancelled history');

  const preview = await integration.exitPreview({ scope });
  assert.equal(preview.restorablePlans.some((plan) => plan.planId === adoption.plan.planId), true,
    'exit preview must still find the adoption recovery basis after long history');
  const exited = await integration.exitApply({ scope, confirm: true, restoreConfig: true, previewToken: preview.previewToken });
  assert.equal(exited.ok, true, JSON.stringify(exited));
  assert.equal(exited.status, 'exited');
  assert.equal(fs.existsSync(h.configPath), false);
  assert.equal((await h.persona.view()).preferences.some((item) => item.text === '长期保留下来的接入恢复偏好。'), false);
});

test('R1-03 adoption recovery is workspace-owned and follows a session switch, not a workspace change', async (t) => {
  const fakes = exitFakes();
  const h = await harness(t, {
    seedRoutine: false, heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
  });
  const { integration, scope } = h;
  const adoption = await integration.adoptionPlan({
    scope,
    routine: { mode: 'manual', sleepAt: '22:05', wakeAt: '06:05', timeZone: ZONE },
    personaCandidate: {
      preferences: [{ candidateId: 'cross-session-pref', text: '跨会话仍可恢复的长期接入偏好。', scope: 'global' }],
    },
    selectedCandidateIds: ['cross-session-pref'],
    memoryMode: 'keep-external',
  });
  assert.equal(adoption.ok, true, JSON.stringify(adoption));
  assert.equal((await integration.planApply(adoption.plan.planId, { confirm: true, scope })).ok, true);

  const otherSession = { ...scope, sessionId: 'session-r1-other' };
  const otherWorkspace = { ...scope, workspaceId: 'ws-r1-foreign' };
  const foreignPreview = await integration.exitPreview({ scope: otherWorkspace });
  assert.equal(foreignPreview.restorablePlans.length, 0, 'a workspace exit cannot recover another workspace record');
  const preview = await integration.exitPreview({ scope: otherSession });
  const record = preview.restorablePlans.find((plan) => plan.planId === adoption.plan.planId);
  assert.ok(record, 'same-workspace recovery must be visible from the second session');
  assert.equal(record.ownership, 'workspace');
  assert.deepEqual(record.originalScope, scope);
  const exited = await integration.exitApply({
    scope: otherSession, confirm: true, restoreConfig: true, previewToken: preview.previewToken,
  });
  assert.equal(exited.ok, true, JSON.stringify(exited));
  assert.equal(exited.status, 'exited');
  const restored = exited.restores.find((entry) => entry.planId === adoption.plan.planId);
  assert.ok(restored);
  assert.deepEqual(restored.originalScope, scope);
  assert.equal(fs.existsSync(h.configPath), false);
  assert.equal((await h.persona.view()).preferences.some((item) => item.text === '跨会话仍可恢复的长期接入偏好。'), false);
});

test('R1-04 exit confirmation is bound to an effective recovery preview; stale recovery is skipped while activities still stop', async (t) => {
  const fakes = exitFakes();
  const h = await harness(t, {
    seedRoutine: false, heartbeat: fakes.heartbeat, autonomy: fakes.autonomy, life: fakes.life,
  });
  const { integration, scope } = h;
  await enableG(h);
  const preview = await integration.exitPreview({ scope });
  assert.equal(preview.restorablePlans.length, 0);
  assert.equal(typeof preview.previewToken, 'string');
  assert.ok(preview.previewToken.length >= 16);

  // The owner adds adoption configuration after seeing the zero-restore preview,
  // then confirms the original preview. The new recovery must not run unseen.
  const adoption = await integration.adoptionPlan({
    scope,
    routine: { mode: 'manual', sleepAt: '22:15', wakeAt: '06:15', timeZone: ZONE },
    personaCandidate: {
      preferences: [{ candidateId: 'post-preview-pref', text: '预览之后才加入的接入偏好。', scope: 'global' }],
    },
    selectedCandidateIds: ['post-preview-pref'],
    memoryMode: 'keep-external',
  });
  assert.equal(adoption.ok, true, JSON.stringify(adoption));
  assert.equal((await integration.planApply(adoption.plan.planId, { confirm: true, scope })).ok, true);

  const stale = await integration.exitApply({
    scope, confirm: true, restoreConfig: true, previewToken: preview.previewToken,
  });
  assert.equal(stale.ok, false, JSON.stringify(stale));
  assert.equal(stale.code, 'exit-preview-stale');
  assert.equal(stale.status, 'needs-review');
  assert.equal(stale.restores.length, 0);
  assert.equal(fs.existsSync(h.configPath), true, 'an unreviewed adoption routine must stay untouched');
  assert.equal((await h.persona.view()).preferences.some((item) => item.text === '预览之后才加入的接入偏好。'), true);
  assert.equal((await h.gProactive.view(scope)).phase, 'stopped', 'stopping activities is still allowed immediately');
  assert.equal(stale.verification.find((entry) => entry.id === 'prompt-injection').ok, true);
  const pending = stale.unfinished.find((entry) => entry.type === 'adoption-recovery' && entry.planId === adoption.plan.planId);
  assert.ok(pending, 'unreviewed recovery is reported as an unfinished item');
  assert.deepEqual(pending.originalScope, scope);
  assert.equal(pending.recoveryEntry.surface, 'plan-history');

  const fresh = await integration.exitPreview({ scope });
  assert.equal(fresh.restorablePlans.some((plan) => plan.planId === adoption.plan.planId), true);
  const completed = await integration.exitApply({
    scope, confirm: true, restoreConfig: true, previewToken: fresh.previewToken,
  });
  assert.equal(completed.ok, true, JSON.stringify(completed));
  assert.equal(completed.status, 'exited');
  assert.equal(completed.restores.some((entry) => entry.planId === adoption.plan.planId && entry.reverted > 0), true);
  assert.equal(fs.existsSync(h.configPath), false);
});

test('Q446–Q447 / V08: one failed module read stays local, other independent items remain operable, and inactivity never disables/deletes', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  h.persona.view = async () => ({ ok: false, code: 'persona-invalid' });
  const view = await integration.view(scope);
  assert.equal(view.ok, true);
  const personaCard = view.health.find((entry) => entry.id === 'persona');
  const routineCard = view.health.find((entry) => entry.id === 'routine');
  assert.equal(personaCard.ok, false);
  assert.equal(personaCard.code, 'persona-invalid');
  assert.equal(routineCard.ok, true);
  assert.equal(view.catalog.find((item) => item.id === 'persona').available, false);
  assert.equal(view.catalog.find((item) => item.id === 'routine').available, true);
  assert.match(view.catalog.find((item) => item.id === 'persona').blockedReason, /module-read-failed/);
  assert.equal(view.modes.changesBehaviour, false);
  assert.equal(view.noAutomaticDisableOrDelete, true);
  assert.equal(view.unaddedCardsRemainSilent, true);

  const preview = await integration.wishFormPreview({
    selectedModules: ['routine', 'persona'],
    routine: { sleepAt: '22:20', wakeAt: '06:20', timeZone: ZONE },
    preference: { text: '这段不会写入，因为 I 当前读失败。' }, scope,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.plan.items.length, 1);
  assert.equal(preview.plan.items[0].module, 'A');
  assert.equal(preview.plan.blocked[0].module, 'I');
  const applied = await integration.planApply(preview.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal((await h.readRoutine()).sleepAt, '22:20');
  const personaFile = path.join(h.dir, 'persona', 'persona-state.json');
  assert.equal(fs.existsSync(personaFile), false, 'the failed/blocked I item wrote nothing');

  const routineBefore = await fsp.readFile(h.configPath, 'utf8');
  const integrationBefore = await fsp.readFile(path.join(h.dir, 'integration-state.json'), 'utf8');
  h.advance(120 * 24 * 60 * 60 * 1000);
  const later = await integration.view(scope);
  assert.equal(later.ok, true);
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), routineBefore);
  assert.equal(await fsp.readFile(path.join(h.dir, 'integration-state.json'), 'utf8'), integrationBefore);
  assert.equal(later.health.find((entry) => entry.id === 'routine').ok, true);
  assert.equal(later.health.find((entry) => entry.id === 'persona').ok, false);
});

test('Q439/Q442 / V06: selection re-preview invalidates the old plan; failed re-preview also invalidates; an unknown in-flight write is never blindly replayed', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  const full = await integration.wishFormPreview({
    selectedModules: ['routine', 'persona'],
    routine: { sleepAt: '22:40', wakeAt: '06:40', timeZone: ZONE },
    preference: { text: '先给结论。' }, scope,
  });
  assert.equal(full.ok, true, JSON.stringify(full));
  const fullPlanId = full.plan.planId;
  const personaItem = full.plan.items.find((item) => item.module === 'I');
  const selected = await integration.planSelectionPreview(fullPlanId, { itemIds: [personaItem.id], scope });
  assert.equal(selected.ok, true, JSON.stringify(selected));
  assert.deepEqual(selected.plan.items.map((item) => item.module), ['I']);
  const oldConfirm = await integration.planApply(fullPlanId, { confirm: true, scope });
  assert.equal(oldConfirm.code, 'plan-superseded');
  assert.equal((await h.readRoutine()).updatedAt, routineConfig().updatedAt);
  assert.equal((await h.persona.view()).preferences.length, 0);
  const selectedApplied = await integration.planApply(selected.plan.planId, { confirm: true, scope });
  assert.equal(selectedApplied.ok, true, JSON.stringify(selectedApplied));
  assert.equal((await h.readRoutine()).updatedAt, routineConfig().updatedAt, 'deselected A item was not written');
  assert.equal((await h.persona.view()).preferences.some((preference) => preference.text === '先给结论。'), true);

  const doomed = await integration.wishFormPreview({
    selectedModules: ['routine'], routine: { sleepAt: '22:55', wakeAt: '06:55', timeZone: ZONE }, scope,
  });
  assert.equal(doomed.ok, true);
  const invalidated = await integration.wishPreview({ text: '这句话不在确定性支持范围里。', scope });
  assert.equal(invalidated.ok, false);
  assert.equal(invalidated.code, 'wish-not-understood');
  const doomedConfirm = await integration.planApply(doomed.plan.planId, { confirm: true, scope });
  assert.equal(doomedConfirm.code, 'plan-superseded');
  assert.equal((await h.readRoutine()).sleepAt, '23:00');

  // Simulate a crash after marking an item "executing" but after the external file changed.
  // The restarted service can see neither an applied module plan nor the source revision, so it must not replay.
  const pending = await integration.wishFormPreview({
    selectedModules: ['routine'], routine: { sleepAt: '22:35', wakeAt: '06:35', timeZone: ZONE }, scope,
  });
  assert.equal(pending.ok, true);
  const integrationPath = path.join(h.dir, 'integration-state.json');
  const stored = JSON.parse(await fsp.readFile(integrationPath, 'utf8'));
  const storedPlan = stored.plans.find((entry) => entry.id === pending.plan.planId);
  storedPlan.status = 'executing';
  storedPlan.items[0].status = 'executing';
  storedPlan.items[0].attempts = 1;
  await fsp.writeFile(integrationPath, `${JSON.stringify(stored, null, 2)}\n`, 'utf8');
  await fsp.writeFile(h.configPath, `${JSON.stringify(routineConfig({ sleepAt: '21:15', wakeAt: '05:15' }), null, 2)}\n`, 'utf8');
  const external = await fsp.readFile(h.configPath, 'utf8');
  const restarted = createIntegrationService({
    statePath: integrationPath, now: h.nowNumber, routine: h.routine, persona: h.persona,
    fDiary: h.fDiary, hMemory: h.hMemory, gProactive: h.gProactive,
    dataService: { snapshot: async () => clone(h.snapshot) },
  });
  const unknownResult = await restarted.planApply(pending.plan.planId, { confirm: true, scope });
  assert.equal(unknownResult.ok, false);
  assert.equal(unknownResult.code, 'needs-review');
  assert.equal(unknownResult.plan.items[0].status, 'needs-review');
  assert.equal(unknownResult.plan.items[0].error, 'write-outcome-unknown');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), external, 'unknown in-flight write is never replayed or overwritten');
  const repeated = await restarted.planApply(pending.plan.planId, { confirm: true, scope });
  assert.equal(repeated.code, 'needs-review');
  assert.equal(await fsp.readFile(h.configPath, 'utf8'), external);
});

test('Q433 diagnostic status: a confirmed missing source is distinct from unauthorized/read-failed/empty/unknown', async (t) => {
  const h = await harness(t);
  const { integration, scope } = h;
  h.snapshot.state.status = 'unconfigured';
  const missing = await integration.adoptionScan({ scope, allowedSources: ['legacy-rhythm'] });
  assert.equal(missing.results['legacy-rhythm'].status, 'not-found');
  h.snapshot.state.status = 'ok';
  h.snapshot.state.data = null;
  const empty = await integration.adoptionScan({ scope, allowedSources: ['legacy-rhythm'] });
  assert.equal(empty.results['legacy-rhythm'].status, 'empty');
  const emptyPersona = createIntegrationService({
    statePath: path.join(h.dir, 'integration-empty-state.json'), now: h.nowNumber,
    routine: h.routine, persona: createPersonaService({ statePath: path.join(h.dir, 'empty-persona.json'), now: h.nowNumber }),
    fDiary: h.fDiary, hMemory: h.hMemory, gProactive: h.gProactive,
    dataService: { snapshot: async () => clone(h.snapshot) },
  });
  const emptyScan = await emptyPersona.adoptionScan({ scope, allowedSources: ['persona'] });
  assert.equal(emptyScan.results.persona.status, 'empty');
});

test('Q438 guide health honours real persona content even when persona.view omits the summary-only hasContent flag', async (t) => {
  const h = await harness(t);
  const before = await h.integration.view(h.scope);
  assert.equal(before.health.find((entry) => entry.id === 'persona').status, 'empty');
  const preview = await h.persona.previewAction('preference-add', {
    text: '健康卡应显示已有偏好。', scope: 'global',
  }, { entry: 'dashboard', actor: 'user' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const rawView = await h.persona.view();
  assert.equal('hasContent' in rawView, false, 'persona.view exposes effectivePrompt rather than the summary-only flag');
  assert.ok(rawView.effectivePrompt.length > 0);
  const after = await h.integration.view(h.scope);
  const card = after.health.find((entry) => entry.id === 'persona');
  assert.equal(card.ok, true);
  assert.equal(card.status, 'ready');
  assert.equal(card.summary.sourceCount, 0);
  assert.equal(card.summary.preferenceCount, 1);
});
