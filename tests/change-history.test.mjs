import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createSetupPlanService } from '../src/host/setup-plan-service.js';
import { createSchedulePlanService } from '../src/host/schedule-plan-service.js';
import { createChangeService } from '../src/host/change-service.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-changes-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function harness(dir, { history = false, prefix = 'change' } = {}) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let id = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const setupHistory = history ? path.join(dir, 'setup-plan-history.json') : null;
  const scheduleHistory = history ? path.join(dir, 'schedule-plan-history.json') : null;
  const setupService = createSetupPlanService({ dataService, now, makeId: () => `${prefix}-${++id}`, historyPath: setupHistory });
  const scheduleService = createSchedulePlanService({ dataService, now, makeId: () => `${prefix}-${++id}`, historyPath: scheduleHistory });
  const changes = createChangeService({ setupService, scheduleService });
  return { dir, file, dataService, setupService, scheduleService, changes, advance: (ms) => { tick += ms; } };
}

test('Dashboard change list and user-confirmed undo cover setup and quiet-hours plans', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const preview = await h.setupService.previewSafeDefault();
    assert.equal((await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    let list = h.changes.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].kind, 'initialize-safe-default');
    assert.equal(list[0].status, 'applied');
    assert.equal(list[0].appliedAt !== undefined, true);

    const noConfirm = await h.changes.undo(list[0].planId, {});
    assert.equal(noConfirm.code, 'confirmation-required');
    assert.equal((await h.dataService.snapshot()).state.status, 'ok');

    const undone = await h.changes.undo(list[0].planId, { confirm: true });
    assert.equal(undone.ok, true);
    assert.equal(undone.undone, true);
    assert.equal((await h.dataService.snapshot()).state.status, 'unconfigured');
    list = h.changes.list();
    assert.equal(list[0].status, 'undone');
    assert.equal(list[0].undoneAt !== undefined, true);

    const setupAgain = await h.setupService.previewSafeDefault();
    assert.equal((await h.setupService.applyPlan(setupAgain.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const schedulePreview = await h.scheduleService.previewSchedule({ sleep_at: '22:15' });
    assert.equal((await h.scheduleService.applyPlan(schedulePreview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    list = h.changes.list();
    assert.equal(list.length, 3);
    const schedulePlan = list.find((plan) => plan.planId === schedulePreview.plan.planId);
    assert.equal(schedulePlan.kind, 'update-schedule');
    assert.equal(schedulePlan.status, 'applied');
    assert.deepEqual(schedulePlan.after, { sleep_at: '22:15', wake_at: '07:00' });

    const undoneSchedule = await h.changes.undo(schedulePlan.planId, { confirm: true });
    assert.equal(undoneSchedule.ok, true);
    const stateAfter = await h.dataService.snapshot();
    assert.equal(stateAfter.state.data.sleep_at, '23:00');
    assert.equal(h.changes.list().find((plan) => plan.planId === schedulePlan.planId).status, 'undone');
    assert.equal((await h.changes.undo('missing-plan', { confirm: true })).code, 'plan-not-found');
  });
});

test('applied plan history survives service restart and can still be undone safely', async () => {
  await withTempDir(async (dir) => {
    const first = await harness(dir, { history: true, prefix: 'first' });
    const setupPreview = await first.setupService.previewSafeDefault();
    assert.equal((await first.setupService.applyPlan(setupPreview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const schedulePreview = await first.scheduleService.previewSchedule({ sleep_at: '22:15' });
    assert.equal((await first.scheduleService.applyPlan(schedulePreview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const unapplied = await first.scheduleService.previewSchedule({ sleep_at: '21:00' });
    assert.equal(unapplied.ok, true);
    assert.equal(await fsp.stat(path.join(dir, 'setup-plan-history.json')).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(path.join(dir, 'schedule-plan-history.json')).then(() => true).catch(() => false), true);

    const second = await harness(dir, { history: true, prefix: 'second' });
    const restored = second.changes.list();
    assert.equal(restored.some((plan) => plan.planId === setupPreview.plan.planId && plan.status === 'applied'), true);
    assert.equal(restored.some((plan) => plan.planId === schedulePreview.plan.planId && plan.status === 'applied'), true);
    assert.equal(restored.some((plan) => plan.planId === unapplied.plan.planId), false);

    assert.equal((await second.changes.undo(schedulePreview.plan.planId, { confirm: true })).ok, true);
    assert.equal((await second.dataService.snapshot()).state.data.sleep_at, '23:00');
    assert.equal((await second.changes.undo(setupPreview.plan.planId, { confirm: true })).ok, true);
    assert.equal((await second.dataService.snapshot()).state.status, 'unconfigured');

    const third = await harness(dir, { history: true, prefix: 'third' });
    const persisted = third.changes.list();
    assert.equal(persisted.find((plan) => plan.planId === schedulePreview.plan.planId).status, 'undone');
    assert.equal(persisted.find((plan) => plan.planId === setupPreview.plan.planId).status, 'undone');
  });
});

test('history write failure leaves the applied change intact and is surfaced as a warning', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { history: true, prefix: 'bad-history' });
    await fsp.mkdir(path.join(dir, 'setup-plan-history.json'));
    const preview = await h.setupService.previewSafeDefault();
    const applied = await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal((await h.dataService.snapshot()).state.status, 'ok');
    assert.equal(h.setupService.historyWarning(), 'history-write-failed');
    assert.equal(h.changes.historyWarning(), 'history-write-failed');
    assert.equal(h.changes.list().find((plan) => plan.planId === preview.plan.planId).status, 'applied');
  });
});
