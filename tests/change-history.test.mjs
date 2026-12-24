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
import { createPlanHistory } from '../src/host/plan-history.js';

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
    assert.equal(h.setupService.historyStatus().readWarning, 'history-unreadable');
    assert.equal(h.setupService.historyStatus().writeWarning, 'history-write-failed');
    assert.equal(h.setupService.historyWarning(), 'history-unreadable');
    assert.equal(h.changes.historyWarning(), 'history-unreadable');
    assert.equal(h.changes.list().find((plan) => plan.planId === preview.plan.planId).status, 'applied');
  });
});

test('plan history detects each corruption kind and refuses to overwrite the damaged file', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'plan-history.json');
    const validRecord = {
      planId: 'valid-plan', status: 'applied', createdAt: '2026-12-20T00:00:00.000Z',
      targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'ok' },
    };
    const cases = [
      ['history-invalid-json', '{"version":1,"plans":['],
      ['history-version-mismatch', JSON.stringify({ version: 999, plans: [] })],
      ['history-invalid-shape', JSON.stringify({ version: 1, plans: {} })],
      ['history-invalid-entry', JSON.stringify({ version: 1, plans: [validRecord, { planId: 'bad', status: 'unknown' }] })],
    ];
    for (const [expected, contents] of cases) {
      await fsp.writeFile(file, contents, 'utf8');
      const history = createPlanHistory(file);
      const loaded = history.load();
      assert.equal(history.warning(), expected);
      if (expected === 'history-invalid-entry') {
        assert.deepEqual(loaded.map((plan) => plan.planId), ['valid-plan']);
      } else {
        assert.deepEqual(loaded, []);
      }
      const before = await fsp.readFile(file, 'utf8');
      const blockedWrite = await history.runExclusive((tx) => tx.persist({ planId: 'new-plan', status: 'applied' }));
      assert.equal(blockedWrite.persisted, false);
      assert.equal(await fsp.readFile(file, 'utf8'), before, `${expected}: damaged bytes must be preserved`);
    }
    await fsp.rm(file, { force: true });
    await fsp.mkdir(file);
    const unreadable = createPlanHistory(file);
    assert.deepEqual(unreadable.load(), []);
    assert.equal(unreadable.warning(), 'history-unreadable');
    const unreadableWrite = await unreadable.runExclusive((tx) => tx.persist({ planId: 'new-plan', status: 'applied' }));
    assert.equal(unreadableWrite.persisted, false);
  });
});

test('a corrupt setup history warns after a successful state change and is not overwritten', async () => {
  await withTempDir(async (dir) => {
    const historyPath = path.join(dir, 'setup-plan-history.json');
    const damaged = '{"version":1,"plans":[\n';
    await fsp.writeFile(historyPath, damaged, 'utf8');
    const h = await harness(dir, { history: true, prefix: 'corrupt' });
    assert.equal(h.setupService.historyWarning(), 'history-invalid-json');
    assert.equal(h.changes.historyWarning(), 'history-invalid-json');
    const preview = await h.setupService.previewSafeDefault();
    const applied = await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal((await h.dataService.snapshot()).state.status, 'ok');
    assert.equal(h.setupService.historyWarning(), 'history-invalid-json');
    assert.equal(h.changes.historyWarning(), 'history-invalid-json');
    assert.equal(await fsp.readFile(historyPath, 'utf8'), damaged);
    assert.equal(h.changes.list().some((plan) => plan.planId === preview.plan.planId), true);
  });
});

test('explicit confirmed reset quarantines corrupt history, invalidates old undo, and allows future history writes', async () => {
  await withTempDir(async (dir) => {
    const historyPath = path.join(dir, 'setup-plan-history.json');
    const damaged = '{"version":1,"plans":[';
    await fsp.writeFile(historyPath, damaged, 'utf8');
    const h = await harness(dir, { history: true, prefix: 'quarantine' });
    const preview = await h.setupService.previewSafeDefault();
    assert.equal((await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    assert.equal(h.changes.historyWarning(), 'history-invalid-json');
    const stateBeforeReset = await fsp.readFile(h.file, 'utf8');

    const denied = await h.changes.resetHistory({});
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'confirmation-required');
    assert.equal(await fsp.readFile(historyPath, 'utf8'), damaged);

    const reset = await h.changes.resetHistory({ confirm: true });
    assert.equal(reset.ok, true);
    assert.equal(reset.reset, true);
    assert.equal(reset.quarantined.length, 1);
    assert.equal(reset.quarantined[0].service, 'setup');
    assert.equal(await fsp.readFile(reset.quarantined[0].quarantinedPath, 'utf8'), damaged);
    await assert.rejects(fsp.stat(historyPath), { code: 'ENOENT' });
    assert.equal(h.changes.historyWarning(), null);
    assert.equal(await fsp.readFile(h.file, 'utf8'), stateBeforeReset);

    const undone = await h.changes.undo(preview.plan.planId, { confirm: true });
    assert.equal(undone.ok, false);
    assert.equal(undone.code, 'plan-not-found');
    assert.equal(await fsp.readFile(h.file, 'utf8'), stateBeforeReset);
    await assert.rejects(fsp.stat(historyPath), { code: 'ENOENT' });

    const later = await h.scheduleService.previewSchedule({ sleep_at: '22:30' });
    assert.equal(later.ok, true);
    const laterApplied = await h.scheduleService.applyPlan(later.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(laterApplied.ok, true);
    const rewritten = JSON.parse(await fsp.readFile(path.join(dir, 'schedule-plan-history.json'), 'utf8'));
    assert.equal(rewritten.plans.some((plan) => plan.planId === later.plan.planId && plan.status === 'applied'), true);
  });
});

test('quarantine retention keeps the newest five corrupt history copies per domain', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'history.json');
    const quarantined = [];
    let lastRemoved = [];
    for (let i = 0; i < 6; i += 1) {
      await fsp.writeFile(file, `{"version":1,"plans":[${i}`, 'utf8');
      const history = createPlanHistory(file);
      assert.deepEqual(history.load(), []);
      const outcome = await history.reset();
      assert.equal(outcome.ok, true);
      quarantined.push(outcome.quarantinedPath);
      lastRemoved = outcome.removedQuarantines;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const left = (await fsp.readdir(dir)).filter((name) => name.startsWith('history.json.corrupt-'));
    assert.equal(left.length, 5);
    assert.equal(lastRemoved.includes(path.basename(quarantined[0])), true);
    assert.equal(left.includes(path.basename(quarantined[5])), true);
    assert.equal(await fsp.readFile(quarantined[5], 'utf8'), '{"version":1,"plans":[5');
  });
});

test('plan history retention keeps only the newest 100 records and drops records older than 30 days', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'retention.json');
    const fixed = Date.parse('2026-12-20T12:00:00.000Z');
    const history = createPlanHistory(file, { now: () => fixed });
    const plans = new Map();
    const now = fixed;
    for (let i = 0; i < 105; i += 1) {
      const plan = {
        planId: `plan-${i}`, status: 'applied', createdAt: new Date(now - i * 60_000).toISOString(),
        targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'private plan text' },
      };
      plans.set(plan.planId, plan);
    }
    plans.set('old-plan', {
      planId: 'old-plan', status: 'applied', createdAt: new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString(),
      targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'old private text' },
    });
    const snapshotResult = await history.runExclusive(async (tx) => {
      for (const plan of plans.values()) tx.persist(plan);
      return true;
    });
    assert.equal(snapshotResult, true);
    const saved = JSON.parse(await fsp.readFile(file, 'utf8'));
    assert.equal(saved.plans.length, 100);
    const ids = new Set(saved.plans.map((plan) => plan.planId));
    assert.equal(ids.has('old-plan'), false);
    assert.equal(ids.has('plan-100'), false);
    assert.equal(ids.has('plan-99'), true);
    assert.equal(ids.has('plan-0'), true);
    const reloaded = createPlanHistory(file);
    assert.equal(reloaded.load().length, 100);
    assert.equal(reloaded.warning(), null);
  });
});

test('plan history retention uses the injected clock at the exact 30-day boundary across host dates', async () => {
  const day = 24 * 60 * 60 * 1000;
  const dates = ['2026-12-20T12:00:00.000Z', '2031-07-04T12:00:00.000Z'];
  for (const date of dates) {
    const fixed = Date.parse(date);
    await withTempDir(async (dir) => {
      const cases = [
        ['one-ms-before-cutoff', fixed - 30 * day - 1, 0],
        ['at-cutoff', fixed - 30 * day, 1],
        ['one-ms-after-cutoff', fixed - 30 * day + 1, 1],
      ];
      for (const [name, createdAt, expected] of cases) {
        const file = path.join(dir, `${name}.json`);
        const history = createPlanHistory(file, { now: () => fixed });
        const result = await history.runExclusive((tx) => tx.persist({
          planId: name, status: 'applied', createdAt: new Date(createdAt).toISOString(),
          targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: name },
        }));
        assert.equal(result.ok, true, name);
        assert.equal(history.load().length, expected, `${date} ${name}`);
      }
    });
  }
});

test('explicit confirmed clear deletes saved history records and files but leaves state intact', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { history: true, prefix: 'clear' });
    const preview = await h.setupService.previewSafeDefault();
    assert.equal((await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const historyPath = path.join(dir, 'setup-plan-history.json');
    assert.equal(await fsp.stat(historyPath).then(() => true).catch(() => false), true);
    const stateBefore = await fsp.readFile(h.file, 'utf8');

    const denied = await h.changes.clearHistory({});
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'confirmation-required');
    assert.equal(await fsp.stat(historyPath).then(() => true).catch(() => false), true);

    const cleared = await h.changes.clearHistory({ confirm: true });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.cleared, true);
    await assert.rejects(fsp.stat(historyPath), { code: 'ENOENT' });
    assert.equal(h.changes.list().some((plan) => plan.planId === preview.plan.planId), false);
    assert.equal(await fsp.readFile(h.file, 'utf8'), stateBefore);
    assert.equal(h.changes.historyWarning(), null);
    const again = await h.changes.clearHistory({ confirm: true });
    assert.equal(again.ok, true);
    assert.equal(again.cleared, false);
  });
});

test('quarantine reset confirmation discloses newest-5 retention and older-copy deletion in both locales', async () => {
  const source = await fsp.readFile(new URL('../src/client/index.js', import.meta.url), 'utf8');
  assert.match(source, /最近 5 份损坏副本/);
  assert.match(source, /更旧的副本会被永久删除/);
  assert.match(source, /newest 5 damaged copies/);
  assert.match(source, /older copies are permanently deleted/);
});

test('epoch-marker corruption has a separate locale warning and hidden quarantine action', async () => {
  const source = await fsp.readFile(new URL('../src/client/index.js', import.meta.url), 'utf8');
  assert.match(source, /'start\.historyEpochBroken': '最近修改历史的“清空代次”标记损坏或无法读取/);
  assert.match(source, /'start\.historyEpochBroken': 'The recent-change history clear-epoch marker is damaged or unreadable/);
  assert.match(source, /isEpochWarning = \(code\) => code === 'history-epoch-invalid' \|\| code === 'history-epoch-unreadable' \|\| code === 'history-epoch-unresolved'/);
  assert.match(source, /const showHistoryReset = hasReadDamage && !hasEpochWarning && !hasPendingInvalidWarning;/);
  assert.match(source, /const showHistoryClear = changes\.some\(\(plan\) => plan\.status !== 'previewed'\) && !hasReadProblem;/);
  assert.match(source, /historyWarnings: data\.historyWarnings/);
  assert.match(source, /'start\.historyPartialFailed':/);
  assert.match(source, /'start\.historyPreflightFailed':/);
  assert.match(source, /'start\.historyResetIncomplete':/);
  assert.match(source, /'start\.historyResetPendingInvalid':/);
  assert.match(source, /'start\.historyResetNeedsInspection':/);
  assert.match(source, /warning\.code === 'history-reset-incomplete'/);
  assert.match(source, /const hasPendingInvalidWarning = warningsList\.some\(\(warning\) => warning\.code === 'history-reset-pending-invalid'\);/);
});

test('R5-03 history operation results are set before the independent snapshot refresh', async () => {
  const source = await fsp.readFile(new URL('../src/client/index.js', import.meta.url), 'utf8');
  assert.match(source, /'start\.historyRefreshAfterSuccess':/);
  assert.match(source, /'start\.historyRefreshAfterFailure':/);
  const setResult = /if \(operationError\) setError\(operationError\); else setMessage\(successMessage\);/g;
  assert.equal((source.match(setResult) ?? []).length, 2);
  assert.match(source, /setError\(operationError \? `\$\{operationError\} \$\{suffix\}` : suffix\);/);
});
