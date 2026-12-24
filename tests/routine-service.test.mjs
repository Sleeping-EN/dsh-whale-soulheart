import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createRoutineService, ROUTINE_PLAN_TTL_MS } from '../src/host/routine-service.js';
import { writeStateTextAtomicallyForRollback } from '../src/host/state-file.js';

const REQUEST = '以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点';
const ZONE = 'Asia/Shanghai';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-routine-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

function baseConfig(extra = {}) {
  return {
    schemaVersion: 1,
    timeZone: ZONE,
    sleepAt: '22:30',
    wakeAt: '06:30',
    overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
    updatedAt: '2026-12-22T15:00:00.000Z',
    ...extra,
  };
}

async function harness(dir, { legacySleepAt = '23:00', legacyWakeAt = '07:00' } = {}) {
  let tick = Date.parse('2026-12-23T23:15:00+08:00');
  let planned = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const stateFile = path.join(dir, 'rhythm.json');
  const configPath = path.join(dir, 'a-routine.json');
  const historyPath = path.join(dir, 'a-routine-plan-history.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const made = await dataService.initialize({
    path: stateFile, confirm: true, date: '2026-12-23', sleep_at: legacySleepAt, wake_at: legacyWakeAt,
    last_speak: '2026-12-23T21:10:00+08:00',
  });
  assert.equal(made.ok, true);
  const makeService = (options = {}) => createRoutineService({
    dataService, configPath, historyPath, now, makeId: () => `routine-${++planned}`, ...options,
  });
  return {
    dir, settingsPath, stateFile, configPath, historyPath, stateService, dataService, now,
    routine: makeService(), makeService,
    advance: (ms) => { tick += ms; },
    readStateFile: () => fsp.readFile(stateFile, 'utf8'),
  };
}

async function seedBase(h) {
  const text = `${JSON.stringify(baseConfig(), null, 2)}\n`;
  await fsp.writeFile(h.configPath, text, 'utf8');
  return text;
}

test('A2 natural language preview is read-only; cancel leaves config; save/restart/Dashboard-undo round trip', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const originalText = await seedBase(h);
    const originalState = await h.readStateFile();
    const filesBefore = (await fsp.readdir(dir)).sort();
    const preview = await h.routine.previewText({ request: REQUEST, timeZone: ZONE });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const plan = preview.plan;
    assert.equal(plan.kind, 'update-routine');
    assert.equal(plan.source, 'natural-language');
    assert.equal(plan.requestText, REQUEST);
    assert.equal(plan.before.exists, true);
    assert.equal(plan.before.config.sleepAt, '22:30');
    assert.equal(plan.after.sleepAt, '23:00');
    assert.equal(plan.after.wakeAt, '07:00');
    assert.equal(plan.after.overrides.length, 1);
    assert.equal(plan.after.overrides[0].windowStartDate, '2026-12-23');
    assert.equal(plan.after.overrides[0].startUtcMs, Date.parse('2026-12-24T01:00:00+08:00'));
    assert.equal(plan.after.overrides[0].endUtcMs, Date.parse('2026-12-24T09:00:00+08:00'));
    assert.equal(plan.preview.ok, true);
    assert.equal(plan.preview.timeZone, ZONE);
    assert.equal(plan.preview.localDate, '2026-12-23');
    assert.equal(plan.preview.phase, 'awake');
    assert.equal(plan.preview.nextBoundary.localDateTime, '2026-12-24T01:00:00');
    assert.equal(plan.preview.nextHeartbeat.atLocal, '2026-12-23T23:30:00');
    assert.equal(plan.preview.overrides[0].startLocal, '2026-12-24T01:00:00');
    assert.equal(plan.preview.overrides[0].endLocal, '2026-12-24T09:00:00');
    assert.equal(plan.preview.windows.some((window) => window.source === 'override'), true);
    assert.equal(plan.grantsSchedulingAuthority, false);
    assert.equal(plan.heartbeatEnabled, false);

    assert.equal(await fsp.readFile(h.configPath, 'utf8'), originalText);
    assert.equal(await h.readStateFile(), originalState);
    assert.deepEqual((await fsp.readdir(dir)).sort(), filesBefore, 'preview must not create history or config files');

    const cancelled = await h.routine.cancelPreview(plan.planId);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.configurationUnchanged, true);
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), originalText);
    assert.equal((await h.routine.describePlan(plan.planId)).code, 'plan-not-found');

    const preview2 = await h.routine.previewText({ request: REQUEST });
    const id = preview2.plan.planId;
    assert.equal((await h.routine.applyPlanForUser(id, {})).code, 'confirmation-required');
    assert.equal((await h.routine.applyPlan(id, { approvalOutcome: 'rejected' })).code, 'approval-not-granted');
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), originalText);

    const applied = await h.routine.applyPlanForUser(id, { confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.verification.readBack, true);
    assert.equal(applied.undoAvailable, true);
    assert.equal(applied.grantsSchedulingAuthority, false);
    assert.equal(applied.heartbeatEnabled, false);
    assert.equal((await h.routine.verifyPlan(id)).verified, true);
    assert.equal(await h.readStateFile(), originalState, 'saving routine never modifies rhythm.json');
    const saved = JSON.parse(await fsp.readFile(h.configPath, 'utf8'));
    assert.equal(saved.sleepAt, '23:00');
    assert.equal(saved.wakeAt, '07:00');
    assert.equal(saved.overrides.length, 1);
    assert.equal(saved.overrides[0].windowStartDate, '2026-12-23');

    // A fresh service is the restart: it reads the saved config and persisted plan.
    const restarted = h.makeService();
    const view = await restarted.viewState();
    assert.equal(view.status, 'valid');
    assert.equal(view.config.sleepAt, '23:00');
    assert.equal(view.config.overrides.length, 1);
    assert.equal(view.forecast.ok, true);
    assert.equal(view.forecast.phase, 'awake');
    assert.equal(view.forecast.nextHeartbeat.atLocal, '2026-12-23T23:30:00');
    assert.equal(view.heartbeat.a2Activation, false);
    assert.equal(view.heartbeat.schedulingAuthority, false);
    assert.equal(typeof view.heartbeat.observed.status, 'string');
    assert.equal(view.heartbeat.observed.taskCount === null || typeof view.heartbeat.observed.taskCount === 'number', true);
    const dashboardPlan = view.plans.find((entry) => entry.planId === id);
    assert.equal(dashboardPlan.status, 'applied');
    assert.equal(dashboardPlan.undoAvailable, true);
    assert.equal(dashboardPlan.preview.nextHeartbeat.atLocal, '2026-12-23T23:30:00');

    const undone = await restarted.undoPlanForUser(id, { confirm: true });
    assert.equal(undone.ok, true, JSON.stringify(undone));
    assert.equal(undone.undone, true);
    assert.equal(undone.grantsSchedulingAuthority, false);
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), originalText, 'undo restores exact previous config text');
    assert.equal(await h.readStateFile(), originalState);
    const afterUndo = await restarted.viewState();
    assert.equal(afterUndo.config.sleepAt, '22:30');
    assert.equal(afterUndo.plans.find((entry) => entry.planId === id).status, 'undone');
    assert.equal(afterUndo.heartbeat.a2Activation, false);
    assert.equal((await restarted.undoPlanForUser(id, { confirm: true })).code, 'plan-not-available');

    const afterUndoRestart = h.makeService();
    const finalView = await afterUndoRestart.viewState();
    assert.equal(finalView.config.sleepAt, '22:30');
    assert.equal(finalView.plans.find((entry) => entry.planId === id).status, 'undone');
  });
});

test('A2 shared validation rejects equal times for both structured and natural-language entry', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const structured = await h.routine.previewRoutine({ timeZone: ZONE, sleepAt: '23:00', wakeAt: '23:00' });
    const text = await h.routine.previewText({ request: '以后 23 点睡，23 点起', timeZone: ZONE });
    assert.equal(structured.ok, false);
    assert.equal(text.ok, false);
    assert.equal(structured.code, 'invalid-equal-sleep-wake');
    assert.equal(text.code, 'invalid-equal-sleep-wake');
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
  });
});

test('A2 preview expires; stale apply and later-edit undo are refused without overwriting config', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await seedBase(h);
    const expired = await h.routine.previewRoutine({ timeZone: ZONE, sleepAt: '22:00', wakeAt: '06:00' });
    assert.equal(expired.ok, true);
    h.advance(ROUTINE_PLAN_TTL_MS + 1);
    const expiry = await h.routine.applyPlanForUser(expired.plan.planId, { confirm: true });
    assert.equal(expiry.code, 'plan-expired');
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), original);

    const stale = await h.routine.previewRoutine({ timeZone: ZONE, sleepAt: '22:00', wakeAt: '06:00' });
    const external = baseConfig({ sleepAt: '22:45' });
    const externalText = `${JSON.stringify(external, null, 2)}\n`;
    await fsp.writeFile(h.configPath, externalText, 'utf8');
    const staleResult = await h.routine.applyPlanForUser(stale.plan.planId, { confirm: true });
    assert.equal(staleResult.code, 'stale-plan');
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), externalText);

    const live = await h.routine.previewRoutine({ timeZone: ZONE, sleepAt: '21:00', wakeAt: '05:00' });
    assert.equal((await h.routine.applyPlanForUser(live.plan.planId, { confirm: true })).ok, true);
    const afterApply = JSON.parse(await fsp.readFile(h.configPath, 'utf8'));
    afterApply.sleepAt = '20:30';
    const changedText = `${JSON.stringify(afterApply, null, 2)}\n`;
    await fsp.writeFile(h.configPath, changedText, 'utf8');
    const conflict = await h.routine.undoPlanForUser(live.plan.planId, { confirm: true });
    assert.equal(conflict.code, 'state-changed');
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), changedText, 'stale undo must not overwrite the later config');
  });
});

test('A2 write failure leaves the previous config intact and reports a clear failed state', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    const original = await seedBase(h);
    const failing = h.makeService({ writeConfig: async () => ({ ok: false, code: 'EIO' }) });
    const preview = await failing.previewRoutine({ timeZone: ZONE, sleepAt: '22:00', wakeAt: '06:00' });
    assert.equal(preview.ok, true);
    const failed = await failing.applyPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'routine-write-failed');
    assert.equal(failed.detail, 'EIO');
    assert.equal(await fsp.readFile(h.configPath, 'utf8'), original);
    assert.equal((await failing.describePlan(preview.plan.planId)).plan.status, 'previewed');
    assert.equal((await failing.listPlans()).some((plan) => plan.status === 'applied'), false);
  });
});

test('A2 cancel cannot succeed concurrently with an apply that has started writing', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    await seedBase(h);
    let enteredWrite;
    const writeStarted = new Promise((resolve) => { enteredWrite = resolve; });
    let releaseWrite;
    const gate = new Promise((resolve) => { releaseWrite = resolve; });
    const slow = h.makeService({
      writeConfig: async (filePath, text, expectedRevision) => {
        enteredWrite();
        await gate;
        return await writeStateTextAtomicallyForRollback(filePath, text, {
          expectedRevision, now: () => h.now().getTime(),
        });
      },
    });
    const preview = await slow.previewRoutine({ timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00' });
    const planId = preview.plan.planId;
    const applying = slow.applyPlanForUser(planId, { confirm: true });
    await writeStarted;
    let cancelSettled = false;
    const cancelling = slow.cancelPreview(planId).then((value) => { cancelSettled = true; return value; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(cancelSettled, false, 'cancel must wait for the in-flight apply');
    releaseWrite();
    const [applied, cancelled] = await Promise.all([applying, cancelling]);
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, true);
    assert.equal(cancelled.ok, false);
    assert.notEqual(cancelled.cancelled, true);
    assert.equal(cancelled.code, 'plan-not-available');
    assert.equal(JSON.parse(await fsp.readFile(h.configPath, 'utf8')).sleepAt, '23:00');
  });
});

test('A2 migration apply refuses a stale legacy rhythm source and writes no A config', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { legacySleepAt: '22:30', legacyWakeAt: '06:30' });
    const preview = await h.routine.previewMigration({ timeZone: ZONE });
    assert.equal(preview.ok, true);
    assert.equal(typeof preview.plan.legacy.sourceRevision, 'string');
    const changed = JSON.parse(await h.readStateFile());
    changed.sleep_at = '21:00';
    changed.wake_at = '05:00';
    const changedText = `${JSON.stringify(changed, null, 2)}\n`;
    await fsp.writeFile(h.stateFile, changedText, 'utf8');
    const stale = await h.routine.applyPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'stale-migration-source');
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
    assert.equal(await h.readStateFile(), changedText);
    const fresh = await h.routine.previewMigration({ timeZone: ZONE });
    assert.equal(fresh.ok, true);
    assert.equal(fresh.plan.after.sleepAt, '21:00');
    assert.equal(fresh.plan.after.wakeAt, '05:00');
  });
});

test('A2 migration apply rolls back if the legacy rhythm changes during the A-config write window', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { legacySleepAt: '22:30', legacyWakeAt: '06:30' });
    const duringWrite = h.makeService({
      writeConfig: async (filePath, text, expectedRevision) => {
        const state = JSON.parse(await h.readStateFile());
        state.sleep_at = '21:00';
        state.wake_at = '05:00';
        await fsp.writeFile(h.stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
        return await writeStateTextAtomicallyForRollback(filePath, text, {
          expectedRevision, now: () => h.now().getTime(),
        });
      },
    });
    const preview = await duringWrite.previewMigration({ timeZone: ZONE });
    assert.equal(preview.ok, true);
    const result = await duringWrite.applyPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'stale-migration-source');
    assert.equal(result.rolledBack, true);
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
    assert.equal(JSON.parse(await h.readStateFile()).sleep_at, '21:00');
    assert.equal((await duringWrite.listPlans()).some((plan) => plan.status === 'applied'), false);
  });
});

test('A2 first save from missing config and undo to missing; A config is the only effective preview source', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { legacySleepAt: '22:30', legacyWakeAt: '06:30' });
    const stateBefore = await h.readStateFile();
    const preview = await h.routine.previewRoutine({
      timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00',
      preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
    });
    assert.equal(preview.ok, true);
    assert.equal(preview.plan.before.exists, false);
    assert.equal(preview.plan.baseRevision, null);
    const applied = await h.routine.applyPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(applied.ok, true);
    const view = await h.routine.viewState();
    assert.equal(view.status, 'valid');
    assert.equal(view.forecast.ok, true);
    assert.equal(view.forecast.profile.sleepAt, '23:00');
    assert.equal(view.forecast.profile.wakeAt, '07:00');

    // Editing the legacy rhythm must not alter A's effective forecast once A config exists.
    const legacy = JSON.parse(await h.readStateFile());
    legacy.sleep_at = '01:00';
    legacy.wake_at = '03:00';
    await fsp.writeFile(h.stateFile, `${JSON.stringify(legacy, null, 2)}\n`, 'utf8');
    const afterLegacyEdit = await h.routine.viewState();
    assert.equal(afterLegacyEdit.config.sleepAt, '23:00');
    assert.equal(afterLegacyEdit.forecast.profile.sleepAt, '23:00');
    assert.equal(afterLegacyEdit.legacy.sleepAt, '01:00');
    // That external change to rhythm.json does not touch the independent routine config.
    assert.equal(JSON.parse(await fsp.readFile(h.configPath, 'utf8')).sleepAt, '23:00');

    const undone = await h.routine.undoPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(undone.ok, true);
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
    assert.equal(JSON.parse(await h.readStateFile()).sleep_at, '01:00');
    const afterUndo = await h.routine.viewState();
    assert.equal(afterUndo.status, 'missing');
    assert.equal(afterUndo.heartbeat.a2Activation, false);
    assert.equal(afterUndo.heartbeat.schedulingAuthority, false);
    void stateBefore;
  });
});

test('A2 legacy rhythm migration previews without writes; apply and undo never modify rhythm.json or revive authorization', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { legacySleepAt: '22:30', legacyWakeAt: '06:30' });
    const stateBefore = await h.readStateFile();
    const initial = await h.routine.viewState();
    assert.equal(initial.status, 'missing');
    assert.equal(initial.legacy.available, true);
    assert.equal(initial.legacy.sleepAt, '22:30');
    assert.equal(initial.legacy.wakeAt, '06:30');
    assert.equal((await h.routine.previewMigration({})).code, 'invalid-timezone');

    const preview = await h.routine.previewMigration({ timeZone: ZONE });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.plan.kind, 'migrate-rhythm-routine');
    assert.equal(preview.plan.after.sleepAt, '22:30');
    assert.equal(preview.plan.after.wakeAt, '06:30');
    assert.equal(preview.plan.after.timeZone, ZONE);
    assert.equal(preview.plan.legacy.sourcePath, h.stateFile);
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
    assert.equal(await h.readStateFile(), stateBefore);

    const applied = await h.routine.applyPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.heartbeatEnabled, false);
    assert.equal(await h.readStateFile(), stateBefore, 'migration never edits the old rhythm file');
    assert.equal(JSON.parse(await fsp.readFile(h.configPath, 'utf8')).sleepAt, '22:30');
    assert.equal((await h.routine.previewMigration({ timeZone: ZONE })).code, 'routine-config-exists');

    const undone = await h.routine.undoPlanForUser(preview.plan.planId, { confirm: true });
    assert.equal(undone.ok, true);
    assert.equal(await h.readStateFile(), stateBefore);
    assert.equal(await fsp.stat(h.configPath).then(() => true).catch(() => false), false);
    const finalView = await h.routine.viewState();
    assert.equal(finalView.heartbeat.a2Activation, false);
    assert.equal(finalView.heartbeat.schedulingAuthority, false);
  });
});

test('A2 damaged routine history is surfaced while current config readback remains independent', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir);
    await seedBase(h);
    await fsp.writeFile(h.historyPath, '{', 'utf8');
    const viewed = await h.makeService().viewState();
    assert.equal(viewed.status, 'valid');
    assert.equal(viewed.config.sleepAt, '22:30');
    assert.equal(typeof viewed.historyWarning, 'string');
    assert.match(viewed.historyWarning, /history/);
  });
});

test('A2-04 invalid history epoch never claims immediate or restart undo is available', async () => {
  for (const pathName of ['direct', 'after-view', 'after-restart']) {
    await withTempDir(async (dir) => {
      const h = await harness(dir);
      await seedBase(h);
      await fsp.writeFile(`${h.historyPath}.clear-epoch.json`, '{', 'utf8');
      const bad = h.makeService();
      const preview = await bad.previewRoutine({ timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00' });
      assert.equal(preview.ok, true, pathName);
      const applied = await bad.applyPlanForUser(preview.plan.planId, { confirm: true });
      assert.equal(applied.ok, true, pathName);
      assert.equal(applied.undoAvailable, false, pathName);
      assert.equal(applied.undo.availableNow, false, pathName);
      assert.equal(applied.undo.survivesRestart, false, pathName);
      assert.equal(applied.history.warning, 'history-epoch-invalid', pathName);
      assert.equal(JSON.parse(await fsp.readFile(h.configPath, 'utf8')).sleepAt, '23:00', pathName);

      if (pathName === 'after-view') {
        const viewed = await bad.viewState();
        assert.match(viewed.historyWarning, /history-epoch-invalid/);
        const listed = viewed.plans.find((plan) => plan.planId === preview.plan.planId);
        assert.equal(listed === undefined || listed.undoAvailable === false, true);
      }
      const chooser = pathName === 'after-restart' ? h.makeService() : bad;
      if (pathName === 'after-restart') await chooser.viewState();
      const undo = await chooser.undoPlanForUser(preview.plan.planId, { confirm: true });
      assert.equal(undo.ok, false, pathName);
      assert.equal(undo.code, 'plan-not-found', pathName);
      assert.equal(JSON.parse(await fsp.readFile(h.configPath, 'utf8')).sleepAt, '23:00', pathName);
    });
  }
});
