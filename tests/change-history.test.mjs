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

async function harness(dir) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let id = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const setupService = createSetupPlanService({ dataService, now, makeId: () => `change-${++id}` });
  const scheduleService = createSchedulePlanService({ dataService, now, makeId: () => `change-${++id}` });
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
