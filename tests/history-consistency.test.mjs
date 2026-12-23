import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createSetupPlanService } from '../src/host/setup-plan-service.js';
import { createSchedulePlanService } from '../src/host/schedule-plan-service.js';
import { createDailyPlanService } from '../src/host/daily-plan-service.js';
import { createChangeService } from '../src/host/change-service.js';
import { createPlanHistory } from '../src/host/plan-history.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-history-consistency-'));
  try {
    return await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function snapshotDirectory(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const out = {};
  for (const entry of entries) {
    if (entry.isDirectory()) out[entry.name] = '<directory>';
    else out[entry.name] = (await fsp.readFile(path.join(dir, entry.name))).toString('base64');
  }
  return out;
}

const R4_FIXED_NOW = Date.parse('2026-12-20T12:00:00.000Z');
async function seedPlanHistory(file, planId) {
  const history = createPlanHistory(file, { now: () => R4_FIXED_NOW });
  await history.runExclusive((tx) => tx.persist({
    planId, status: 'applied', createdAt: new Date(R4_FIXED_NOW).toISOString(),
    targetPath: path.join(path.dirname(file), 'rhythm.json'), after: { today_plan: planId },
  }));
}

async function harness(dir, { prefix = 'h', history = true } = {}) {
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let id = 0;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const historyPath = (name) => history ? path.join(dir, name) : null;
  const setupService = createSetupPlanService({
    dataService, now, makeId: () => `${prefix}-setup-${++id}`,
    historyPath: historyPath('setup-plan-history.json'),
  });
  const scheduleService = createSchedulePlanService({
    dataService, now, makeId: () => `${prefix}-schedule-${++id}`,
    historyPath: historyPath('schedule-plan-history.json'),
  });
  const dailyService = createDailyPlanService({
    dataService, now, makeId: () => `${prefix}-daily-${++id}`,
    historyPath: historyPath('daily-plan-history.json'),
  });
  const changes = createChangeService({ setupService, scheduleService, dailyService });
  async function initialize() {
    const made = await dataService.initialize({
      path: file, confirm: true, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
      last_speak: '2026-12-20T12:00:00.000Z',
    });
    assert.equal(made.ok, true);
  }
  return {
    dir, file, dataService, setupService, scheduleService, dailyService, changes,
    initialize, advance(ms) { tick += ms; },
  };
}

async function applyDailyPlan(h, todayPlan) {
  const preview = await h.dailyService.previewDailyPlan({ today_plan: todayPlan });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.dailyService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { planId: preview.plan.planId, applied };
}

function domainService(h, domain) {
  if (domain === 'setup') return h.setupService;
  if (domain === 'schedule') return h.scheduleService;
  return h.dailyService;
}

async function applyDomainPlan(h, domain, value, { scheduleSleepAt = '22:30' } = {}) {
  let preview;
  if (domain === 'setup') preview = await h.setupService.previewSafeDefault();
  else if (domain === 'schedule') preview = await h.scheduleService.previewSchedule({ sleep_at: scheduleSleepAt });
  else preview = await h.dailyService.previewDailyPlan({ today_plan: value });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await domainService(h, domain).applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { planId: preview.plan.planId, preview, applied };
}

test('two service instances keep both daily and schedule history records, without bumping clear epoch', async () => {
  await withTempDir(async (dir) => {
    const a = await harness(dir, { prefix: 'a' });
    const b = await harness(dir, { prefix: 'b' });
    await a.initialize();

    const dailyA = await applyDailyPlan(a, 'plan a');
    const dailyBPreview = await b.dailyService.previewDailyPlan({ today_plan: 'plan b' });
    assert.equal(dailyBPreview.ok, true);
    const dailyB = await b.dailyService.applyPlan(dailyBPreview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(dailyB.ok, true);

    let reloaded = await harness(dir, { prefix: 'daily-reload' });
    let items = reloaded.dailyService.listPlans(100);
    assert.deepEqual(items.map((x) => x.planId).sort(), [dailyA.planId, dailyBPreview.plan.planId].sort());
    assert.equal(await fsp.stat(path.join(dir, 'daily-plan-history.json.clear-epoch.json')).then(() => true).catch(() => false), false);

    const schedA = await a.scheduleService.previewSchedule({ sleep_at: '22:30' });
    assert.equal(schedA.ok, true);
    assert.equal((await a.scheduleService.applyPlan(schedA.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const schedB = await b.scheduleService.previewSchedule({ sleep_at: '22:45' });
    assert.equal(schedB.ok, true);
    assert.equal((await b.scheduleService.applyPlan(schedB.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);

    reloaded = await harness(dir, { prefix: 'schedule-reload' });
    items = reloaded.scheduleService.listPlans(100);
    assert.deepEqual(items.map((x) => x.planId).sort(), [schedA.plan.planId, schedB.plan.planId].sort());
    assert.equal(await fsp.stat(path.join(dir, 'schedule-plan-history.json.clear-epoch.json')).then(() => true).catch(() => false), false);
  });
});

test('clear from one live instance cannot be undone or resurrected by an old instance, but new post-clear work is kept', async () => {
  await withTempDir(async (dir) => {
    const h1 = await harness(dir, { prefix: 'one' });
    await h1.initialize();
    const before = await applyDailyPlan(h1, 'before clear');
    const h2 = await harness(dir, { prefix: 'two' });
    assert.equal(h2.dailyService.listPlans(100).some((x) => x.planId === before.planId), true);

    const cleared = await h2.dailyService.clearHistory();
    assert.equal(cleared.ok, true);
    assert.equal(cleared.cleared, true);
    assert.equal(await fsp.stat(path.join(dir, 'daily-plan-history.json')).then(() => true).catch(() => false), false);
    const marker = JSON.parse(await fsp.readFile(path.join(dir, 'daily-plan-history.json.clear-epoch.json'), 'utf8'));
    assert.equal(marker.clearEpoch, 1);
    assert.deepEqual(h1.dailyService.listPlans(100), []);

    const oldUndo = await h1.dailyService.undoPlanForUser(before.planId);
    assert.equal(oldUndo.ok, false);

    const after = await applyDailyPlan(h1, 'after clear');
    assert.equal(JSON.parse(await fsp.readFile(path.join(dir, 'daily-plan-history.json.clear-epoch.json'), 'utf8')).clearEpoch, 1);
    const h3 = await harness(dir, { prefix: 'three' });
    const ids = h3.dailyService.listPlans(100).map((x) => x.planId);
    assert.deepEqual(ids, [after.planId]);
    assert.equal(ids.includes(before.planId), false);
  });
});

test('clear waits for a transaction holding the same history lock and cannot leave a pre-clear record behind', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'history.json');
    const writer = createPlanHistory(file);
    const cleaner = createPlanHistory(file);
    let release;
    const started = new Promise((resolve) => { release = resolve; });
    const transaction = writer.runExclusive(async (tx) => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 80));
      return tx.persist({
        planId: 'pre-clear', status: 'applied', createdAt: new Date().toISOString(),
        targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'pre-clear' },
      });
    });
    await started;
    const clearing = cleaner.clear();
    const [persisted, cleared] = await Promise.all([transaction, clearing]);
    assert.equal(persisted.persisted, true);
    assert.equal(cleared.ok, true);
    assert.deepEqual(createPlanHistory(file).load(), []);
  });
});

test('a crash after bumping the clear epoch but before unlinking ignores the stale ledger and can recover', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'history.json');
    const history = createPlanHistory(file);
    const persisted = await history.runExclusive((tx) => tx.persist({
      planId: 'stale-before-clear', status: 'applied', createdAt: new Date().toISOString(),
      targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'stale' },
    }));
    assert.equal(persisted.persisted, true);
    // Simulate a crash in the middle of clear: epoch is durable, the old file is not yet unlinked.
    await fsp.writeFile(`${file}.clear-epoch.json`, JSON.stringify({ version: 1, clearEpoch: 1 }), 'utf8');
    const afterCrash = createPlanHistory(file);
    assert.deepEqual(afterCrash.load(), []);
    assert.equal(afterCrash.warning(), null);
    const cleared = await afterCrash.clear();
    assert.equal(cleared.ok, true);
    assert.equal(cleared.cleared, true);
    const fresh = await afterCrash.runExclusive((tx) => tx.persist({
      planId: 'after-crash', status: 'applied', createdAt: new Date().toISOString(),
      targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'fresh' },
    }));
    assert.equal(fresh.persisted, true);
    assert.deepEqual(createPlanHistory(file).load().map((x) => x.planId), ['after-crash']);
  });
});

test('two concurrent undo attempts on the same record succeed at most once', async () => {
  await withTempDir(async (dir) => {
    const h1 = await harness(dir, { prefix: 'one' });
    await h1.initialize();
    const initialTodayPlan = (await h1.dataService.snapshot()).state.data?.today_plan;
    const applied = await applyDailyPlan(h1, 'one undo only');
    const h2 = await harness(dir, { prefix: 'two' });

    const outcomes = await Promise.all([
      h1.dailyService.undoPlanForUser(applied.planId),
      h2.dailyService.undoPlanForUser(applied.planId),
    ]);
    assert.equal(outcomes.filter((x) => x.ok).length, 1);
    assert.equal(outcomes.filter((x) => !x.ok).length, 1);
    const h3 = await harness(dir, { prefix: 'three' });
    assert.equal(h3.dailyService.describePlan(applied.planId).plan.status, 'undone');
    assert.equal((await h3.dataService.snapshot()).state.data.today_plan, initialTodayPlan);
  });
});

test('apply receipts distinguish saved, corrupt, disabled and missing backups', async () => {
  await withTempDir(async (dir) => {
    const good = await harness(dir, { prefix: 'good' });
    await good.initialize();
    const ok = await applyDailyPlan(good, 'good history');
    assert.equal(ok.applied.history.status, 'saved');
    assert.equal(ok.applied.history.persisted, true);
    assert.equal(ok.applied.undo.availableNow, true);
    assert.equal(ok.applied.undo.survivesRestart, true);
    assert.equal(ok.applied.undoAvailable, true);

    const historyFile = path.join(dir, 'daily-plan-history.json');
    const persisted = JSON.parse(await fsp.readFile(historyFile, 'utf8'));
    const record = persisted.plans.find((x) => x.planId === ok.planId);
    assert.equal(typeof record.appliedBackupName, 'string');
    await fsp.unlink(path.join(dir, record.appliedBackupName));
    const noBackup = await good.dailyService.undoPlanForUser(ok.planId);
    assert.equal(noBackup.ok, false);
    assert.equal(noBackup.code, 'undo-unavailable');
  });

  await withTempDir(async (dir) => {
    const corrupt = await harness(dir, { prefix: 'corrupt' });
    await fsp.writeFile(path.join(dir, 'daily-plan-history.json'), '{"version":1,"plans":[', 'utf8');
    await corrupt.initialize();
    const preview = await corrupt.dailyService.previewDailyPlan({ today_plan: 'corrupt history' });
    const applied = await corrupt.dailyService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal(applied.history.status, 'blocked');
    assert.equal(applied.history.persisted, false);
    assert.equal(applied.history.warning, 'history-invalid-json');
    assert.equal(applied.undo.availableNow, true);
    assert.equal(applied.undo.survivesRestart, false);
  });

  await withTempDir(async (dir) => {
    const noHistory = await harness(dir, { prefix: 'none', history: false });
    await noHistory.initialize();
    const preview = await noHistory.dailyService.previewDailyPlan({ today_plan: 'no history' });
    const applied = await noHistory.dailyService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(applied.ok, true);
    assert.equal(applied.history.status, 'disabled');
    assert.equal(applied.history.persisted, false);
    assert.equal(applied.undo.availableNow, true);
    assert.equal(applied.undo.survivesRestart, false);
    assert.deepEqual(await noHistory.dailyService.clearHistory(), { ok: true, cleared: true });
    assert.deepEqual(await noHistory.dailyService.resetHistory(), { ok: true, reset: false });
  });
});

test('persisting a record that is filtered by the retention window reports not-retained', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'history.json');
    const history = createPlanHistory(file);
    const result = await history.runExclusive((tx) => tx.persist({
      planId: 'too-old', status: 'applied', createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
      targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'old' },
    }));
    assert.equal(result.ok, true);
    assert.equal(result.persisted, false);
    assert.equal(result.status, 'not-retained');
    const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
    assert.equal(parsed.plans.length, 0);
  });
});

test('expired previews are pruned from list/describe and active previews have a cap', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { prefix: 'ttl' });
    await h.initialize();
    const p = await h.dailyService.previewDailyPlan({ today_plan: 'expires' });
    h.advance(11 * 60 * 1000);
    assert.deepEqual(h.dailyService.listPlans(100), []);
    assert.equal(h.dailyService.describePlan(p.plan.planId).code, 'plan-not-found');

    let accepted = 0;
    for (let i = 0; i < 100; i += 1) {
      const attempt = await h.dailyService.previewDailyPlan({ today_plan: `bucket-${i}` });
      if (attempt.ok) accepted += 1;
    }
    assert.equal(accepted, 100);
    const over = await h.dailyService.previewDailyPlan({ today_plan: 'one too many' });
    assert.equal(over.ok, false);
    assert.equal(over.code, 'preview-limit-reached');

    h.advance(11 * 60 * 1000);
    assert.deepEqual(h.dailyService.listPlans(100), []);
    const fresh = await h.dailyService.previewDailyPlan({ today_plan: 'after emptying' });
    assert.equal(fresh.ok, true);
  });
});

test('expired previews are pruned in setup and schedule services too', async () => {
  await withTempDir(async (dir) => {
    const a = await harness(dir, { prefix: 'expired-setup' });
    const setupPreview = await a.setupService.previewSafeDefault();
    assert.equal(setupPreview.ok, true);
    a.advance(11 * 60 * 1000);
    assert.deepEqual(a.setupService.listPlans(100), []);
    const setupApply = await a.setupService.applyPlan(setupPreview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(setupApply.code, 'plan-not-found');
  });

  await withTempDir(async (dir) => {
    const a = await harness(dir, { prefix: 'expired-schedule' });
    await a.initialize();
    const schedulePreview = await a.scheduleService.previewSchedule({ sleep_at: '22:30' });
    assert.equal(schedulePreview.ok, true);
    a.advance(11 * 60 * 1000);
    assert.deepEqual(a.scheduleService.listPlans(100), []);
    const scheduleApply = await a.scheduleService.applyPlan(schedulePreview.plan.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(scheduleApply.code, 'plan-not-found');
  });
});

test('R3-03 concurrent preview submissions cannot exceed the cap in any domain', async () => {
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const h = await harness(dir, { prefix: `concurrent-${domain}` });
      if (domain !== 'setup') await h.initialize();
      const previews = Array.from({ length: 105 }, (_, i) => {
        if (domain === 'setup') return h.setupService.previewSafeDefault();
        if (domain === 'schedule') return h.scheduleService.previewSchedule({ sleep_at: '22:30' });
        return h.dailyService.previewDailyPlan({ today_plan: `concurrent-${i}` });
      });
      const results = await Promise.all(previews);
      const accepted = results.filter((x) => x.ok);
      const rejected = results.filter((x) => !x.ok);
      assert.equal(accepted.length, 100, `${domain}: accepted concurrent previews`);
      assert.equal(rejected.length, 5, `${domain}: rejected concurrent previews`);
      assert.equal(rejected.every((x) => x.code === 'preview-limit-reached'), true, `${domain}: rejection code`);
      assert.equal(domainService(h, domain).listPlans(300).length, 100, `${domain}: active preview count`);

      h.advance(11 * 60 * 1000);
      assert.deepEqual(domainService(h, domain).listPlans(300), [], `${domain}: previews expired`);
      const fresh = domain === 'setup'
        ? await h.setupService.previewSafeDefault()
        : domain === 'schedule'
          ? await h.scheduleService.previewSchedule({ sleep_at: '22:40' })
          : await h.dailyService.previewDailyPlan({ today_plan: 'after cap reset' });
      assert.equal(fresh.ok, true, `${domain}: slot reusable after expiry and cleanup`);
    });
  }
});

test('R3-04 an unknown epoch blocks reset and clear, preserving healthy history and the marker', async () => {
  async function snapshotDir(dir) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    return Promise.all(entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      return [entry.name, entry.isDirectory() ? '<directory>' : await fsp.readFile(full, 'utf8')];
    }));
  }
  for (const markerKind of ['invalid', 'unreadable']) {
    for (const ledgerKind of ['normal', 'missing', 'corrupt']) {
      await withTempDir(async (dir) => {
        const file = path.join(dir, 'plan-history.json');
        if (ledgerKind === 'normal') {
          const fixed = Date.parse('2026-12-20T12:00:00.000Z');
          const history = createPlanHistory(file, { now: () => fixed });
          await history.runExclusive((tx) => tx.persist({
            planId: 'healthy-record', status: 'applied', createdAt: new Date(fixed).toISOString(),
            targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'keep me' },
          }));
        } else if (ledgerKind === 'corrupt') {
          await fsp.writeFile(file, '{', 'utf8');
        }
        const marker = `${file}.clear-epoch.json`;
        if (markerKind === 'invalid') await fsp.writeFile(marker, '{', 'utf8');
        else await fsp.mkdir(marker);
        const warning = markerKind === 'invalid' ? 'history-epoch-invalid' : 'history-epoch-unreadable';
        const before = await snapshotDir(dir);

        const history = createPlanHistory(file);
        assert.deepEqual(history.load(), []);
        assert.equal(history.warning(), warning);
        assert.equal(history.snapshot().epochKnown, false);
        const reset = await history.reset();
        assert.equal(reset.ok, false);
        assert.equal(reset.code, 'history-epoch-unresolved');
        assert.equal(reset.changedFiles, false);
        const cleared = await history.clear();
        assert.equal(cleared.ok, false);
        assert.equal(cleared.code, 'history-epoch-unresolved');
        assert.equal(cleared.changedFiles, false);
        const blockedPersist = await history.runExclusive((tx) => tx.persist({
          planId: 'must-not-write', status: 'applied', createdAt: new Date().toISOString(),
          targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'blocked' },
        }));
        assert.equal(blockedPersist.ok, false);
        assert.equal(blockedPersist.status, 'blocked');
        assert.deepEqual(await snapshotDir(dir), before, `${markerKind}/${ledgerKind}: files untouched`);

        const restarted = createPlanHistory(file);
        assert.deepEqual(restarted.load(), []);
        assert.equal(restarted.warning(), warning);
        assert.equal((await restarted.reset()).code, 'history-epoch-unresolved');
        assert.deepEqual(await snapshotDir(dir), before, `${markerKind}/${ledgerKind}: unchanged after second load`);
      });
    }
  }
});

test('R3-05 service createdAt and history pruning share the injected harness clock', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { prefix: 'clock-shared' });
    await h.initialize();
    const old = await applyDailyPlan(h, 'a-month-old');
    h.advance(31 * 24 * 60 * 60 * 1000);
    const fresh = await applyDailyPlan(h, 'in-the-new-window');
    const ledger = JSON.parse(await fsp.readFile(path.join(dir, 'daily-plan-history.json'), 'utf8'));
    assert.equal(ledger.plans.some((x) => x.planId === fresh.planId), true);
    assert.equal(ledger.plans.some((x) => x.planId === old.planId), false);
    const reloaded = await harness(dir, { prefix: 'clock-shared-reload' });
    assert.deepEqual(reloaded.dailyService.listPlans(100).map((x) => x.planId), [fresh.planId]);
  });
});

test('a corrupt-history reset invalidates the pre-reset local cache for all domains', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { prefix: 'reset-undo' });
    const preview = await h.setupService.previewSafeDefault();
    assert.equal((await h.setupService.applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' })).ok, true);
    const hist = path.join(dir, 'setup-plan-history.json');
    const stateBeforeReset = await fsp.readFile(h.file, 'utf8');
    await fsp.writeFile(hist, '{"version":1,"plans":[', 'utf8');

    const reset = await h.changes.resetHistory({ confirm: true });
    assert.equal(reset.ok, true);
    assert.equal(reset.reset, true);
    const undo = await h.changes.undo(preview.plan.planId, { confirm: true });
    assert.equal(undo.ok, false, JSON.stringify(undo));
    assert.equal(undo.code, 'plan-not-found');
    assert.equal(await fsp.readFile(h.file, 'utf8'), stateBeforeReset);
    await assert.rejects(fsp.stat(hist), { code: 'ENOENT' });
  });
});

test('same-generation corruption still allows this live instance to undo its own applied plan', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { prefix: 'same-generation' });
    await h.initialize();
    const initial = (await h.dataService.snapshot()).state.data.today_plan;
    const before = await applyDailyPlan(h, 'same-generation-memory');
    const hist = path.join(dir, 'daily-plan-history.json');
    await fsp.writeFile(hist, '{', 'utf8');

    const listed = h.dailyService.listPlans(100);
    assert.equal(listed.some((x) => x.planId === before.planId), true);
    const undo = await h.dailyService.undoPlan(before.planId, { approvalOutcome: 'allowed-once' });
    assert.equal(undo.ok, true, JSON.stringify(undo));
    assert.equal(undo.history.status, 'blocked');
    assert.equal(await fsp.readFile(hist, 'utf8'), '{');
    assert.equal((await h.dataService.snapshot()).state.data.today_plan, initial);
  });
});

test('R3-01 external clear followed by corrupt ledger invalidates old caches in all three domains', async () => {
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const old = await harness(dir, { prefix: `old-${domain}` });
      if (domain !== 'setup') await old.initialize();
      const first = await applyDomainPlan(old, domain, `old-${domain}`);
      const clearing = await harness(dir, { prefix: `clear-${domain}` });
      const cleared = await domainService(clearing, domain).clearHistory();
      assert.equal(cleared.ok, true, `${domain}: clear`);
      assert.equal(cleared.cleared, true);
      const hist = path.join(dir, `${domain}-plan-history.json`);
      assert.equal(JSON.parse(await fsp.readFile(`${hist}.clear-epoch.json`, 'utf8')).clearEpoch, 1);
      await fsp.writeFile(hist, '{', 'utf8');
      const stateBefore = await fsp.readFile(old.file, 'utf8');

      const directUndo = await domainService(old, domain).undoPlan(first.planId, { approvalOutcome: 'allowed-once' });
      assert.equal(directUndo.ok, false, `${domain}: direct old undo after clear+corrupt`);
      assert.equal(directUndo.code, 'plan-not-found');
      assert.equal(await fsp.readFile(old.file, 'utf8'), stateBefore);
      assert.deepEqual(domainService(old, domain).listPlans(100), [], `${domain}: list after clear+corrupt`);
      assert.equal(domainService(old, domain).describePlan(first.planId).code, 'plan-not-found');
      assert.equal((await domainService(old, domain).verifyPlan(first.planId)).ok, false);
      assert.equal(await fsp.readFile(old.file, 'utf8'), stateBefore);

      const reloaded = await harness(dir, { prefix: `reload-${domain}` });
      assert.deepEqual(domainService(reloaded, domain).listPlans(100), [], `${domain}: list after restart`);
      assert.equal(domainService(reloaded, domain).describePlan(first.planId).code, 'plan-not-found');
      assert.equal(await fsp.readFile(hist, 'utf8'), '{');
      if (domain !== 'setup') {
        const fresh = await applyDomainPlan(reloaded, domain, 'fresh-after-restart-without-reset', { scheduleSleepAt: '22:45' });
        assert.equal(fresh.applied.history.status, 'blocked');
        const idsAfter = domainService(reloaded, domain).listPlans(100).map((x) => x.planId);
        assert.deepEqual(idsAfter, [fresh.planId], `${domain}: new write does not bring back the old record`);
        const afterFreshRestart = await harness(dir, { prefix: `fresh-reload-${domain}` });
        assert.deepEqual(domainService(afterFreshRestart, domain).listPlans(100), [], `${domain}: corrupt ledger still yields no old text`);
      }
    });
  }
});

test('R3-01 reset after external clear does not re-trust old caches; future writes stay in the new generation', async () => {
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const old = await harness(dir, { prefix: `old-${domain}` });
      if (domain !== 'setup') await old.initialize();
      const first = await applyDomainPlan(old, domain, `old-${domain}`);
      const clearing = await harness(dir, { prefix: `clear-${domain}` });
      assert.equal((await domainService(clearing, domain).clearHistory()).ok, true);
      const hist = path.join(dir, `${domain}-plan-history.json`);
      await fsp.writeFile(hist, '{', 'utf8');
      const stateBefore = await fsp.readFile(old.file, 'utf8');

      const reset = await old.changes.resetHistory({ confirm: true });
      assert.equal(reset.ok, true, `${domain}: reset`);
      assert.equal(reset.reset, true);
      assert.equal(await fsp.readFile(old.file, 'utf8'), stateBefore);
      assert.deepEqual(domainService(old, domain).listPlans(100), []);
      const undo = await domainService(old, domain).undoPlan(first.planId, { approvalOutcome: 'allowed-once' });
      assert.equal(undo.ok, false, `${domain}: old undo after reset`);
      assert.equal(undo.code, 'plan-not-found');
      assert.equal(await fsp.readFile(old.file, 'utf8'), stateBefore);

      if (domain !== 'setup') {
        const fresh = await applyDomainPlan(old, domain, 'fresh-after-reset', { scheduleSleepAt: '22:45' });
        assert.equal(fresh.applied.history.status, 'saved');
        const reread = await harness(dir, { prefix: `fresh-reload-${domain}` });
        const ids = domainService(reread, domain).listPlans(100).map((x) => x.planId);
        assert.deepEqual(ids, [fresh.planId], `${domain}: only post-reset record survives`);
        assert.equal(ids.includes(first.planId), false);
      } else {
        const reread = await harness(dir, { prefix: 'fresh-reload-setup' });
        assert.deepEqual(reread.setupService.listPlans(100), []);
      }
    });
  }
});

test('R3-01 a clear waits when business state is written but the history transaction has not committed', async () => {
  const businessMethod = { setup: 'initialize', schedule: 'applySchedule', daily: 'applyDailyPlan' };
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const h = await harness(dir, { prefix: `inflight-${domain}` });
      if (domain !== 'setup') await h.initialize();
      const preview = domain === 'setup'
        ? await h.setupService.previewSafeDefault()
        : domain === 'schedule'
          ? await h.scheduleService.previewSchedule({ sleep_at: '22:30' })
          : await h.dailyService.previewDailyPlan({ today_plan: 'business-written-before-clear' });
      assert.equal(preview.ok, true);

      const method = businessMethod[domain];
      const original = h.dataService[method];
      let reachedBusinessWritten;
      const businessWritten = new Promise((resolve) => { reachedBusinessWritten = resolve; });
      let releaseGate;
      const gate = new Promise((resolve) => { releaseGate = resolve; });
      h.dataService[method] = async function (...args) {
        const result = await original.apply(this, args);
        reachedBusinessWritten();
        await gate;
        return result;
      };
      const applyPromise = domainService(h, domain).applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
      await businessWritten;
      const clearing = await harness(dir, { prefix: `inflight-clear-${domain}` });
      let clearSettled = false;
      const clearPromise = domainService(clearing, domain).clearHistory().then((result) => {
        clearSettled = true;
        return result;
      });
      await new Promise((resolve) => setTimeout(resolve, 80));
      assert.equal(clearSettled, false, `${domain}: clear must wait for the in-flight history transaction`);
      releaseGate();
      const [applied, cleared] = await Promise.all([applyPromise, clearPromise]);
      h.dataService[method] = original;
      assert.equal(applied.ok, true, `${domain}: apply result ${JSON.stringify(applied)}`);
      assert.equal(cleared.ok, true, `${domain}: clear result ${JSON.stringify(cleared)}`);
      assert.equal(cleared.cleared, true);
      assert.deepEqual(domainService(h, domain).listPlans(100), [], `${domain}: cleared record cannot return`);
    });
  }
});

test('R4-02 receipts match direct, query, Dashboard and restart undo paths in all three domains', async () => {
  const expectations = {
    saved: { status: 'saved', availableNow: true, survivesRestart: true },
    failed: { status: 'failed', availableNow: true, survivesRestart: false },
    'not-retained': { status: 'not-retained', availableNow: false, survivesRestart: false },
    blocked: { status: 'blocked', availableNow: true, survivesRestart: false },
    'epoch-unknown': { status: 'blocked', availableNow: false, survivesRestart: false },
    disabled: { status: 'disabled', availableNow: true, survivesRestart: false },
  };
  async function prepareCase(dir, domain, mode) {
    const historyFile = path.join(dir, `${domain}-plan-history.json`);
    if (mode === 'not-retained') {
      const fixed = Date.parse('2026-12-20T12:00:00.000Z');
      const filled = createPlanHistory(historyFile, { now: () => fixed });
      await filled.runExclusive(async (tx) => {
        for (let i = 0; i < 100; i += 1) {
          tx.persist({
            planId: `${domain}-newer-filler-${i}`, status: 'applied',
            createdAt: new Date(fixed + (i + 1) * 1000).toISOString(),
            targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: `filler-${i}` },
          });
        }
      });
    }
    const h = await harness(dir, { prefix: `r402-${domain}-${mode}`, history: mode !== 'disabled' });
    if (domain !== 'setup') await h.initialize();
    if (mode === 'blocked') await fsp.writeFile(historyFile, '{', 'utf8');
    const preview = domain === 'setup'
      ? await h.setupService.previewSafeDefault()
      : domain === 'schedule'
        ? await h.scheduleService.previewSchedule({ sleep_at: '22:30' })
        : await h.dailyService.previewDailyPlan({ today_plan: `receipt-${mode}` });
    assert.equal(preview.ok, true, `${domain}/${mode} preview: ${JSON.stringify(preview)}`);
    if (mode === 'epoch-unknown') await fsp.writeFile(`${historyFile}.clear-epoch.json`, '{', 'utf8');

    const originalRename = fs.renameSync;
    if (mode === 'failed') {
      fs.renameSync = function (from, to) {
        if (path.resolve(String(to)) === path.resolve(historyFile)) throw new Error('injected history rename failure');
        return originalRename.call(this, from, to);
      };
    }
    let applied;
    try {
      applied = await domainService(h, domain).applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
    } finally {
      if (mode === 'failed') fs.renameSync = originalRename;
    }
    assert.equal(applied.ok, true, `${domain}/${mode} apply: ${JSON.stringify(applied)}`);
    return { h, planId: preview.plan.planId, applied };
  }
  for (const domain of ['setup', 'schedule', 'daily']) {
    for (const [mode, expected] of Object.entries(expectations)) {
      for (const undoPath of ['direct', 'query-then-direct', 'dashboard', 'restart']) {
        await withTempDir(async (dir) => {
          const made = await prepareCase(dir, domain, mode);
          const { h, planId, applied } = made;
          assert.equal(applied.history.status, expected.status, `${domain}/${mode}/${undoPath} history status`);
          assert.equal(applied.undoAvailable, applied.undo.availableNow, `${domain}/${mode}/${undoPath} legacy availability`);
          assert.equal(applied.undo.availableNow, expected.availableNow, `${domain}/${mode}/${undoPath} availableNow`);
          assert.equal(applied.undo.survivesRestart, expected.survivesRestart, `${domain}/${mode}/${undoPath} survivesRestart`);

          let undo;
          if (undoPath === 'direct') {
            undo = await domainService(h, domain).undoPlan(planId, { approvalOutcome: 'allowed-once' });
          } else if (undoPath === 'query-then-direct') {
            domainService(h, domain).listPlans(300);
            domainService(h, domain).describePlan(planId);
            undo = await domainService(h, domain).undoPlan(planId, { approvalOutcome: 'allowed-once' });
          } else if (undoPath === 'dashboard') {
            undo = await h.changes.undo(planId, { confirm: true });
          } else {
            const restarted = await harness(dir, { prefix: `r402-restart-${domain}-${mode}` });
            undo = await restarted.changes.undo(planId, { confirm: true });
          }
          const shouldUndo = undoPath === 'restart' ? expected.survivesRestart : expected.availableNow;
          assert.equal(undo.ok, shouldUndo, `${domain}/${mode}/${undoPath}: ${JSON.stringify(undo)}`);
        });
      }
    }
  }
});

test('R3-02 a missing backup makes immediate undo unavailable in both backup-backed domains', async () => {
  for (const domain of ['schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const h = await harness(dir, { prefix: `missing-backup-${domain}` });
      await h.initialize();
      const made = await applyDomainPlan(h, domain, `missing-backup-${domain}`);
      assert.equal(made.applied.undo.availableNow, true);
      const ledger = JSON.parse(await fsp.readFile(path.join(dir, `${domain}-plan-history.json`), 'utf8'));
      const record = ledger.plans.find((x) => x.planId === made.planId);
      assert.equal(typeof record.appliedBackupName, 'string');
      await fsp.unlink(path.join(dir, record.appliedBackupName));
      const undo = await domainService(h, domain).undoPlan(made.planId, { approvalOutcome: 'allowed-once' });
      assert.equal(undo.ok, false);
      assert.equal(undo.code, 'undo-unavailable');
    });
  }
});

test('R4-01 clear/reset preflight rejects an invalid or unreadable epoch in any domain without touching files', async () => {
  const domains = ['setup', 'schedule', 'daily'];
  for (const operation of ['clear', 'reset']) {
    for (const target of domains) {
      for (const markerKind of ['invalid', 'unreadable']) {
        await withTempDir(async (dir) => {
          for (const domain of domains) {
            const file = path.join(dir, `${domain}-plan-history.json`);
            if (operation === 'reset') await fsp.writeFile(file, '{', 'utf8');
            else await seedPlanHistory(file, `${domain}-before`);
            await fsp.writeFile(`${file}.corrupt-seed`, `KEEP-${domain}`, 'utf8');
          }
          const h = await harness(dir, { prefix: `r401-pre-${operation}-${target}-${markerKind}` });
          const marker = path.join(dir, `${target}-plan-history.json.clear-epoch.json`);
          if (markerKind === 'invalid') await fsp.writeFile(marker, '{', 'utf8');
          else await fsp.mkdir(marker);
          const before = await snapshotDirectory(dir);
          const result = operation === 'clear'
            ? await h.changes.clearHistory({ confirm: true })
            : await h.changes.resetHistory({ confirm: true });
          assert.equal(result.ok, false, `${operation}/${target}/${markerKind}`);
          assert.equal(result.stage, 'preflight');
          assert.equal(result.code, 'history-epoch-unresolved');
          assert.equal(result.changedFiles, false);
          assert.equal(result.partial, false);
          assert.equal(result.blockedDomains.some((x) => x.domain === target), true);
          assert.equal(result.results.every((x) => x.executed === false), true);
          assert.equal(result.notAttemptedDomains.includes(target), true);
          assert.deepEqual(await snapshotDirectory(dir), before, `${operation}/${target}/${markerKind}: all bytes unchanged`);
        });
      }
    }
  }
});

test('R4-01 clear preflight refuses an ordinary blocked ledger before clearing other domains', async () => {
  await withTempDir(async (dir) => {
    for (const domain of ['setup', 'schedule', 'daily']) {
      await seedPlanHistory(path.join(dir, `${domain}-plan-history.json`), `${domain}-before`);
    }
    const h = await harness(dir, { prefix: 'r401-clear-blocked' });
    await fsp.writeFile(path.join(dir, 'schedule-plan-history.json'), '{', 'utf8');
    const before = await snapshotDirectory(dir);
    const result = await h.changes.clearHistory({ confirm: true });
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'preflight');
    assert.equal(result.code, 'history-corrupt');
    assert.equal(result.changedFiles, false);
    assert.equal(result.partial, false);
    assert.equal(result.blockedDomains.some((x) => x.domain === 'schedule'), true);
    assert.equal(result.results.every((x) => x.executed === false), true);
    assert.deepEqual(await snapshotDirectory(dir), before);
  });
});

test('R4-01 clear reports partial completion and unexecuted domains when the second domain marker write fails', async () => {
  await withTempDir(async (dir) => {
    for (const domain of ['setup', 'schedule', 'daily']) {
      await seedPlanHistory(path.join(dir, `${domain}-plan-history.json`), `${domain}-before`);
    }
    const h = await harness(dir, { prefix: 'r401-clear-partial' });
    const scheduleHistory = path.join(dir, 'schedule-plan-history.json');
    const scheduleMarker = `${scheduleHistory}.clear-epoch.json`;
    const originalRename = fs.renameSync;
    fs.renameSync = function (from, to) {
      if (path.resolve(String(to)) === path.resolve(scheduleMarker)) throw new Error('injected marker write failure');
      return originalRename.call(this, from, to);
    };
    let result;
    try {
      result = await h.changes.clearHistory({ confirm: true });
    } finally {
      fs.renameSync = originalRename;
    }
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'execute');
    assert.equal(result.code, 'history-clear-failed');
    assert.equal(result.failedDomain, 'schedule');
    assert.equal(result.partial, true);
    assert.equal(result.changedFiles, true);
    assert.deepEqual(result.changedDomains, ['setup']);
    assert.deepEqual(result.notAttemptedDomains, ['daily']);
    assert.equal(result.results.find((x) => x.domain === 'setup').changedFiles, true);
    assert.equal(result.results.find((x) => x.domain === 'schedule').stage, 'marker-write');
    assert.equal(result.results.find((x) => x.domain === 'daily').executed, false);
    assert.equal(result.retry.safe, true);
    assert.equal(await fsp.stat(path.join(dir, 'setup-plan-history.json')).then(() => true).catch(() => false), false);
    assert.equal((JSON.parse(await fsp.readFile(path.join(dir, 'setup-plan-history.json.clear-epoch.json'), 'utf8'))).clearEpoch, 1);
    assert.equal(await fsp.stat(scheduleHistory).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(scheduleMarker).then(() => true).catch(() => false), false);
    assert.equal(await fsp.stat(path.join(dir, 'daily-plan-history.json')).then(() => true).catch(() => false), true);
    const warnings = h.changes.historyWarnings();
    assert.equal(warnings.some((x) => x.domain === 'schedule' && x.code === 'history-clear-failed'), true);
    const retry = await h.changes.clearHistory({ confirm: true });
    assert.equal(retry.ok, true, JSON.stringify(retry));
    assert.equal(retry.cleared, true);
    for (const domain of ['setup', 'schedule', 'daily']) {
      assert.equal(await fsp.stat(path.join(dir, `${domain}-plan-history.json`)).then(() => true).catch(() => false), false);
      assert.equal(await fsp.stat(path.join(dir, `${domain}-plan-history.json.clear-epoch.json`)).then(() => true).catch(() => false), true);
    }
  });
});

test('R4-01 clear keeps changedFiles true when the marker was written but unlinking the history fails', async () => {
  await withTempDir(async (dir) => {
    for (const domain of ['setup', 'schedule', 'daily']) {
      await seedPlanHistory(path.join(dir, `${domain}-plan-history.json`), `${domain}-before`);
    }
    const h = await harness(dir, { prefix: 'r401-clear-unlink' });
    const setupHistory = path.join(dir, 'setup-plan-history.json');
    const originalUnlink = fs.unlinkSync;
    fs.unlinkSync = function (file) {
      if (path.resolve(String(file)) === path.resolve(setupHistory)) throw new Error('injected history unlink failure');
      return originalUnlink.call(this, file);
    };
    let result;
    try {
      result = await h.changes.clearHistory({ confirm: true });
    } finally {
      fs.unlinkSync = originalUnlink;
    }
    assert.equal(result.ok, false);
    assert.equal(result.code, 'history-clear-failed');
    assert.equal(result.failedDomain, 'setup');
    assert.equal(result.partial, true);
    assert.equal(result.changedFiles, true);
    assert.deepEqual(result.changedDomains, ['setup']);
    assert.deepEqual(result.notAttemptedDomains, ['schedule', 'daily']);
    const setup = result.results.find((x) => x.domain === 'setup');
    assert.equal(setup.stage, 'unlink-history');
    assert.equal(setup.markerWritten, true);
    assert.equal(setup.changedFiles, true);
    assert.equal(setup.historyFileRemoved, false);
    assert.equal(JSON.parse(await fsp.readFile(`${setupHistory}.clear-epoch.json`, 'utf8')).clearEpoch, 1);
    assert.equal(await fsp.stat(setupHistory).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(path.join(dir, 'schedule-plan-history.json')).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(path.join(dir, 'daily-plan-history.json')).then(() => true).catch(() => false), true);
    const restarted = await harness(dir, { prefix: 'r401-clear-unlink-restart' });
    const ids = restarted.changes.list(100).map((x) => x.planId);
    assert.equal(ids.includes('setup-before'), false);
    assert.equal(restarted.changes.historyWarning(), null);
    const retry = await restarted.changes.clearHistory({ confirm: true });
    assert.equal(retry.ok, true, JSON.stringify(retry));
    assert.equal(await fsp.stat(setupHistory).then(() => true).catch(() => false), false);
  });
});

test('R4-01 reset reports pending recovery when quarantining the second domain fails', async () => {
  await withTempDir(async (dir) => {
    for (const domain of ['setup', 'schedule', 'daily']) {
      await fsp.writeFile(path.join(dir, `${domain}-plan-history.json`), '{', 'utf8');
    }
    const h = await harness(dir, { prefix: 'r401-reset-partial' });
    const originalRename = fs.renameSync;
    fs.renameSync = function (from, to) {
      if (String(to).includes('schedule-plan-history.json.corrupt-')) throw new Error('injected quarantine rename failure');
      return originalRename.call(this, from, to);
    };
    let result;
    try {
      result = await h.changes.resetHistory({ confirm: true });
    } finally {
      fs.renameSync = originalRename;
    }
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'execute');
    assert.equal(result.code, 'history-reset-failed');
    assert.equal(result.failedDomain, 'schedule');
    assert.equal(result.partial, true);
    assert.equal(result.changedFiles, true);
    assert.deepEqual(result.changedDomains, ['setup', 'schedule']);
    assert.deepEqual(result.notAttemptedDomains, ['daily']);
    assert.equal(result.quarantined.length, 1);
    const failed = result.results.find((x) => x.domain === 'schedule');
    assert.equal(failed.stage, 'quarantine-rename');
    assert.equal(failed.markerWritten, false);
    assert.equal(failed.resetPending, true);
    assert.equal(failed.changedFiles, true);
    assert.equal(await fsp.stat(path.join(dir, 'schedule-plan-history.json.reset-pending.json')).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(path.join(dir, 'schedule-plan-history.json.clear-epoch.json')).then(() => true).catch(() => false), false);
    const retry = await h.changes.resetHistory({ confirm: true });
    assert.equal(retry.ok, true, JSON.stringify(retry));
    assert.equal(retry.reset, true);
  });
});

test('R4-03 a live service refreshes epoch warnings and repaired state without restart or a new write', async () => {
  await withTempDir(async (dir) => {
    const h = await harness(dir, { prefix: 'r403-live' });
    await h.initialize();
    const saved = await applyDailyPlan(h, 'r403-live-record');
    const marker = path.join(dir, 'daily-plan-history.json.clear-epoch.json');
    await fsp.writeFile(marker, '{', 'utf8');
    assert.deepEqual(h.changes.list(100), []);
    assert.equal(h.changes.historyWarning(), 'history-epoch-invalid');
    const warnings = h.changes.historyWarnings();
    assert.equal(warnings.some((x) => x.domain === 'daily' && x.code === 'history-epoch-invalid' && x.kind === 'read'), true);
    assert.equal(h.changes.viewState(100).historyWarning, 'history-epoch-invalid');

    await fsp.rm(marker, { force: true });
    assert.equal(h.changes.list(100).some((x) => x.planId === saved.planId), true);
    assert.equal(h.changes.historyWarning(), null);
    assert.deepEqual(h.changes.historyWarnings(), []);
    assert.equal(h.changes.viewState(100).changes.length, 1);
  });
});

test('R4-03 historyWarnings includes every damaged domain and puts an epoch warning above earlier body corruption', async () => {
  await withTempDir(async (dir) => {
    const setupFile = path.join(dir, 'setup-plan-history.json');
    const dailyFile = path.join(dir, 'daily-plan-history.json');
    await fsp.writeFile(setupFile, '{', 'utf8');
    await seedPlanHistory(dailyFile, 'daily-before');
    const h = await harness(dir, { prefix: 'r403-multi' });
    await fsp.writeFile(`${dailyFile}.clear-epoch.json`, '{', 'utf8');
    const warnings = h.changes.historyWarnings();
    assert.equal(warnings.some((x) => x.domain === 'setup' && x.code === 'history-invalid-json'), true);
    assert.equal(warnings.some((x) => x.domain === 'daily' && x.code === 'history-epoch-invalid'), true);
    assert.equal(warnings[0].code, 'history-epoch-invalid');
    assert.equal(h.changes.historyWarning(), 'history-epoch-invalid');
    const view = h.changes.viewState(100);
    assert.equal(view.historyWarning, 'history-epoch-invalid');
    assert.equal(view.historyWarnings.some((x) => x.domain === 'setup' && x.code === 'history-invalid-json'), true);

    await fsp.rm(`${dailyFile}.clear-epoch.json`, { force: true });
    assert.equal(h.changes.historyWarning(), 'history-invalid-json');
    await fsp.rm(setupFile, { force: true });
    assert.equal(h.changes.historyWarning(), null);
  });
});

test('R5-01 failed quarantine stays blocked after restart and retry preserves the original ledger in quarantine', async () => {
  const domainsForR5 = ['setup', 'schedule', 'daily'];
  const kinds = ['invalid-json', 'invalid-entry', 'duplicate-id'];
  for (const domain of domainsForR5) {
    for (const kind of kinds) {
      await withTempDir(async (dir) => {
        const file = path.join(dir, `${domain}-plan-history.json`);
        const record = {
          planId: `${domain}-valid-record`, status: 'applied', createdAt: new Date(R4_FIXED_NOW).toISOString(),
          targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: kind },
        };
        let content;
        if (kind === 'invalid-json') content = '{';
        else if (kind === 'invalid-entry') content = JSON.stringify({ version: 1, clearEpoch: 0, plans: [record, { planId: 'bad-entry', status: 'unknown' }] });
        else content = JSON.stringify({ version: 1, clearEpoch: 0, plans: [record, record] });
        await fsp.writeFile(file, content, 'utf8');
        const original = await fsp.readFile(file);
        const h = await harness(dir, { prefix: `r501-${domain}-${kind}` });
        const originalRename = fs.renameSync;
        fs.renameSync = function (from, to) {
          if (String(to).includes(`${domain}-plan-history.json.corrupt-`)) throw new Error('injected quarantine rename failure');
          return originalRename.call(this, from, to);
        };
        let first;
        try {
          first = await domainService(h, domain).resetHistory();
        } finally {
          fs.renameSync = originalRename;
        }
        assert.equal(first.ok, false);
        assert.equal(first.code, 'history-reset-failed');
        assert.equal(first.stage, 'quarantine-rename');
        assert.equal(first.changedFiles, true);
        assert.equal(first.markerWritten, false);
        assert.equal(first.resetPending, true);
        assert.deepEqual(await fsp.readFile(file), original, 'original ledger bytes remain in place');
        const pendingPath = `${file}.reset-pending.json`;
        assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), true);
        assert.equal(await fsp.stat(`${file}.clear-epoch.json`).then(() => true).catch(() => false), false);
        const entries = await fsp.readdir(dir);
        assert.equal(entries.some((name) => name.startsWith(`${domain}-plan-history.json.corrupt-`)), false);

        const restarted = await harness(dir, { prefix: `r501-restarted-${domain}-${kind}` });
        const status = domainService(restarted, domain).historyStatus();
        assert.equal(status.warning, 'history-reset-incomplete');
        assert.equal(status.readWarning, 'history-reset-incomplete');
        assert.equal(status.resetPending, true);
        assert.equal(status.epochKnown, false);
        assert.equal(status.blocked, true);
        assert.equal(restarted.changes.historyWarning(), 'history-reset-incomplete');
        assert.deepEqual(domainService(restarted, domain).listPlans(100), []);

        const direct = await createPlanHistory(file).runExclusive((tx) => tx.persist({
          planId: `${domain}-blocked-new`, status: 'applied', createdAt: new Date(R4_FIXED_NOW).toISOString(),
          targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'must not overwrite' },
        }));
        assert.equal(direct.ok, false);
        assert.equal(direct.status, 'blocked');
        assert.deepEqual(await fsp.readFile(file), original);
        const clear = await restarted.changes.clearHistory({ confirm: true });
        assert.equal(clear.ok, false);
        assert.equal(clear.stage, 'preflight');
        assert.equal(clear.code, 'history-reset-incomplete');
        assert.equal(clear.changedFiles, false);
        assert.deepEqual(await fsp.readFile(file), original);

        const retry = await domainService(restarted, domain).resetHistory();
        assert.equal(retry.ok, true, JSON.stringify(retry));
        assert.equal(retry.reset, true);
        assert.equal(retry.resumed, true);
        assert.equal(await fsp.stat(file).then(() => true).catch(() => false), false);
        assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), false);
        assert.deepEqual(await fsp.readFile(retry.quarantinedPath), original, 'quarantine file contains the original bytes');
        const fresh = createPlanHistory(file);
        assert.deepEqual(fresh.load(), []);
        assert.equal(fresh.warning(), null);
      });
    }
  }
});

test('R5-01 a pending reset survives an interruption after the epoch write and completes on the retry', async () => {
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const file = path.join(dir, `${domain}-plan-history.json`);
      await fsp.writeFile(file, '{', 'utf8');
      const original = await fsp.readFile(file);
      const h = await harness(dir, { prefix: `r501-crash-${domain}` });
      const pendingPath = `${file}.reset-pending.json`;
      const originalUnlink = fs.unlinkSync;
      fs.unlinkSync = function (filePath) {
        if (path.resolve(String(filePath)) === path.resolve(pendingPath)) throw new Error('injected pending cleanup interruption');
        return originalUnlink.call(this, filePath);
      };
      let first;
      try {
        first = await domainService(h, domain).resetHistory();
      } finally {
        fs.unlinkSync = originalUnlink;
      }
      assert.equal(first.ok, false);
      assert.equal(first.code, 'history-reset-failed');
      assert.equal(first.stage, 'pending-cleanup');
      assert.equal(first.markerWritten, true);
      assert.equal(first.quarantineRenamed, true);
      assert.equal(await fsp.stat(file).then(() => true).catch(() => false), false);
      assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), true);
      assert.equal(JSON.parse(await fsp.readFile(`${file}.clear-epoch.json`, 'utf8')).clearEpoch, 1);
      assert.deepEqual(await fsp.readFile(first.quarantinedPath), original);

      const restarted = await harness(dir, { prefix: `r501-crash-restart-${domain}` });
      assert.equal(domainService(restarted, domain).historyStatus().warning, 'history-reset-incomplete');
      assert.equal(domainService(restarted, domain).historyStatus().resetPending, true);
      const retry = await domainService(restarted, domain).resetHistory();
      assert.equal(retry.ok, true, JSON.stringify(retry));
      assert.equal(retry.reset, true);
      assert.equal(retry.resumed, true);
      assert.equal(retry.markerWritten, false);
      assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), false);
      assert.deepEqual(await fsp.readFile(retry.quarantinedPath), original);
      assert.deepEqual(createPlanHistory(file).load(), []);
      assert.equal(createPlanHistory(file).warning(), null);
    });
  }
});

test('R6-01 recovery preserves both files and refuses to overwrite a verified quarantine copy', async () => {
  const variants = ['target-only', 'original-only-match', 'both-same', 'both-different', 'original-only-mismatch', 'neither'];
  for (const domain of ['setup', 'schedule', 'daily']) {
    for (const variant of variants) {
      await withTempDir(async (dir) => {
        const file = path.join(dir, `${domain}-plan-history.json`);
        const record = {
          planId: `${domain}-r601-valid`, status: 'applied', createdAt: new Date(R4_FIXED_NOW).toISOString(),
          targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: 'r601' },
        };
        const original = JSON.stringify({ version: 1, clearEpoch: 0, plans: [record, { planId: 'invalid', status: 'unknown' }] });
        await fsp.writeFile(file, original, 'utf8');
        const h = await harness(dir, { prefix: `r601-${domain}-${variant}` });
        const markerPath = `${file}.clear-epoch.json`;
        const originalRename = fs.renameSync;
        fs.renameSync = function (from, to) {
          if (path.resolve(String(to)) === path.resolve(markerPath)) throw new Error('injected marker write failure after verified quarantine');
          return originalRename.call(this, from, to);
        };
        let first;
        try {
          first = await domainService(h, domain).resetHistory();
        } finally {
          fs.renameSync = originalRename;
        }
        assert.equal(first.ok, false);
        assert.equal(first.stage, 'marker-write');
        assert.equal(first.quarantineRenamed, true);
        assert.equal(first.resetPending, true);
        const quarantinePath = first.quarantinedPath;
        const pendingPath = `${file}.reset-pending.json`;
        assert.equal(await fsp.stat(quarantinePath).then(() => true).catch(() => false), true);
        assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), true);
        assert.equal(await fsp.stat(file).then(() => true).catch(() => false), false);
        assert.equal(await fsp.stat(markerPath).then(() => true).catch(() => false), false);
        const originalBytes = Buffer.from(original, 'utf8');
        assert.deepEqual(await fsp.readFile(quarantinePath), originalBytes);

        if (variant === 'original-only-match') {
          await fsp.rename(quarantinePath, file);
        } else if (variant === 'both-same') {
          await fsp.copyFile(quarantinePath, file);
        } else if (variant === 'both-different') {
          await fsp.writeFile(file, 'externally restored different bytes', 'utf8');
        } else if (variant === 'original-only-mismatch') {
          await fsp.unlink(quarantinePath);
          await fsp.writeFile(file, 'externally restored different bytes', 'utf8');
        } else if (variant === 'neither') {
          await fsp.unlink(quarantinePath);
        }
        const before = await snapshotDirectory(dir);
        const restarted = await harness(dir, { prefix: `r601-restart-${domain}-${variant}` });
        const retry = await domainService(restarted, domain).resetHistory();
        if (variant === 'target-only' || variant === 'original-only-match') {
          assert.equal(retry.ok, true, JSON.stringify(retry));
          assert.equal(retry.resumed, true);
          assert.deepEqual(await fsp.readFile(retry.quarantinedPath), originalBytes);
          assert.equal(await fsp.stat(file).then(() => true).catch(() => false), false);
          assert.equal(await fsp.stat(pendingPath).then(() => true).catch(() => false), false);
          assert.equal(JSON.parse(await fsp.readFile(markerPath, 'utf8')).clearEpoch, 1);
        } else {
          assert.equal(retry.ok, false);
          if (variant === 'neither') {
            assert.equal(retry.code, 'history-reset-failed');
            assert.equal(retry.stage, 'recovery-missing');
          } else {
            assert.equal(retry.code, 'history-reset-conflict');
            assert.equal(retry.stage, 'recovery-conflict');
          }
          assert.equal(retry.changedFiles, false, `${domain}/${variant}: no writes on conflict`);
          assert.deepEqual(await snapshotDirectory(dir), before, `${domain}/${variant}: conflict leaves both files untouched`);
          const again = await domainService(restarted, domain).resetHistory();
          assert.equal(again.ok, false);
          assert.deepEqual(await snapshotDirectory(dir), before, `${domain}/${variant}: immediate retry cannot overwrite`);
          const restartedAgain = await harness(dir, { prefix: `r601-restart-again-${domain}-${variant}` });
          const afterRestart = await domainService(restartedAgain, domain).resetHistory();
          assert.equal(afterRestart.ok, false);
          assert.deepEqual(await snapshotDirectory(dir), before, `${domain}/${variant}: restart cannot overwrite`);
        }
      });
    }
  }
});

test('R6-02 quarantine retention follows isolation event order, not restored file mtimes, for normal and resumed resets', async () => {
  const stamp = (date) => new Date(date);
  const mtimes = [
    stamp('2040-01-01T00:00:00.000Z'), stamp('2025-01-01T00:00:00.000Z'), stamp('2025-01-01T00:00:00.000Z'),
    stamp('2001-01-01T00:00:00.000Z'), stamp('2010-01-01T00:00:00.000Z'), stamp('2002-01-01T00:00:00.000Z'),
    stamp('1990-01-01T00:00:00.000Z'),
  ];
  for (const domain of ['setup', 'schedule', 'daily']) {
    await withTempDir(async (dir) => {
      const file = path.join(dir, `${domain}-plan-history.json`);
      const h = await harness(dir, { prefix: `r602-${domain}` });
      const entries = [];
      for (let i = 0; i < 6; i += 1) {
        const text = `R6-02 ${domain} corrupt payload ${i}`;
        await fsp.writeFile(file, text, 'utf8');
        await fsp.utimes(file, mtimes[i], mtimes[i]);
        const reset = await domainService(h, domain).resetHistory();
        assert.equal(reset.ok, true, `${domain} reset ${i}: ${JSON.stringify(reset)}`);
        assert.equal(await fsp.stat(reset.quarantinedPath).then(() => true).catch(() => false), true);
        assert.equal(reset.removedQuarantines.includes(path.basename(reset.quarantinedPath)), false);
        assert.equal(await fsp.readFile(reset.quarantinedPath, 'utf8'), text);
        entries.push({ path: reset.quarantinedPath, text });
      }
      assert.equal(await fsp.stat(entries[0].path).then(() => true).catch(() => false), false, `${domain}: oldest event removed`);
      for (let i = 1; i < 6; i += 1) {
        assert.equal(await fsp.stat(entries[i].path).then(() => true).catch(() => false), true, `${domain}: event ${i} kept`);
      }

      const seventhText = `R6-02 ${domain} resumed quarantine`;
      await fsp.writeFile(file, seventhText, 'utf8');
      await fsp.utimes(file, mtimes[6], mtimes[6]);
      const markerPath = `${file}.clear-epoch.json`;
      const originalRename = fs.renameSync;
      fs.renameSync = function (from, to) {
        if (path.resolve(String(to)) === path.resolve(markerPath)) throw new Error('injected marker write failure before prune');
        return originalRename.call(this, from, to);
      };
      let first;
      try {
        first = await domainService(h, domain).resetHistory();
      } finally {
        fs.renameSync = originalRename;
      }
      assert.equal(first.ok, false);
      assert.equal(first.stage, 'marker-write');
      assert.equal(first.quarantineRenamed, true);
      assert.equal(await fsp.readFile(first.quarantinedPath, 'utf8'), seventhText);
      const restarted = await harness(dir, { prefix: `r602-restart-${domain}` });
      const retry = await domainService(restarted, domain).resetHistory();
      assert.equal(retry.ok, true, `${domain} resumed: ${JSON.stringify(retry)}`);
      assert.equal(retry.resumed, true);
      assert.equal(await fsp.stat(entries[1].path).then(() => true).catch(() => false), false, `${domain}: next oldest removed after seventh event`);
      for (let i = 2; i < 6; i += 1) {
        assert.equal(await fsp.stat(entries[i].path).then(() => true).catch(() => false), true, `${domain}: event ${i} kept after seventh`);
      }
      assert.equal(await fsp.stat(first.quarantinedPath).then(() => true).catch(() => false), true);
      assert.equal(retry.removedQuarantines.includes(path.basename(first.quarantinedPath)), false);
      assert.equal(await fsp.readFile(first.quarantinedPath, 'utf8'), seventhText);
    });
  }
});

test('R6-03 recovery only accepts the predecessor or target epoch and checks both size and digest', async () => {
  async function pendingFromMarkerFailure(dir, domain, startEpoch) {
    const file = path.join(dir, `${domain}-plan-history.json`);
    const markerPath = `${file}.clear-epoch.json`;
    const originalBytes = Buffer.from('{', 'utf8');
    await fsp.writeFile(file, originalBytes);
    if (startEpoch > 0) await fsp.writeFile(markerPath, JSON.stringify({ version: 1, clearEpoch: startEpoch }), 'utf8');
    const h = await harness(dir, { prefix: `r603-${domain}-${startEpoch}` });
    const originalRename = fs.renameSync;
    fs.renameSync = function (from, to) {
      if (path.resolve(String(to)) === path.resolve(markerPath)) throw new Error('injected marker write failure');
      return originalRename.call(this, from, to);
    };
    let first;
    try {
      first = await domainService(h, domain).resetHistory();
    } finally {
      fs.renameSync = originalRename;
    }
    assert.equal(first.ok, false);
    assert.equal(first.stage, 'marker-write');
    assert.equal(first.quarantineRenamed, true);
    assert.equal(first.resetPending, true);
    assert.equal(await fsp.stat(first.quarantinedPath).then(() => true).catch(() => false), true);
    assert.equal(await fsp.stat(`${file}.reset-pending.json`).then(() => true).catch(() => false), true);
    return { file, markerPath, quarantinePath: first.quarantinedPath, pendingPath: `${file}.reset-pending.json`, originalBytes };
  }
  const scenarios = [
    { name: 'predecessor', startEpoch: 0, markerEpoch: null, expectSuccess: true, expectedEpoch: 1, markerWritten: true },
    { name: 'target', startEpoch: 0, markerEpoch: 1, expectSuccess: true, expectedEpoch: 1, markerWritten: false },
    { name: 'higher', startEpoch: 0, markerEpoch: 4, expectConflict: true, conflictStage: 'epoch-conflict' },
    { name: 'nonadjacent-old', startEpoch: 2, markerEpoch: 0, expectConflict: true, conflictStage: 'epoch-conflict' },
    { name: 'invalid', startEpoch: 0, markerInvalid: true, expectConflict: true, conflictStage: 'epoch-conflict' },
    { name: 'length-mismatch', startEpoch: 0, markerEpoch: null, mutatePending: true, expectConflict: true, conflictStage: 'recovery-conflict' },
  ];
  for (const domain of ['setup', 'schedule', 'daily']) {
    for (const scenario of scenarios) {
      await withTempDir(async (dir) => {
        const made = await pendingFromMarkerFailure(dir, domain, scenario.startEpoch);
        let markerBefore;
        if (scenario.markerEpoch !== null) {
          markerBefore = JSON.stringify({ version: 1, clearEpoch: scenario.markerEpoch });
          await fsp.writeFile(made.markerPath, markerBefore, 'utf8');
        } else if (scenario.markerInvalid) {
          markerBefore = '{';
          await fsp.writeFile(made.markerPath, markerBefore, 'utf8');
        } else {
          markerBefore = await fsp.stat(made.markerPath).then(() => 'exists').catch(() => null);
        }
        let pendingBefore;
        if (scenario.mutatePending) {
          const pending = JSON.parse(await fsp.readFile(made.pendingPath, 'utf8'));
          pending.originalSize += 50;
          pendingBefore = JSON.stringify(pending);
          await fsp.writeFile(made.pendingPath, pendingBefore, 'utf8');
        } else {
          pendingBefore = await fsp.readFile(made.pendingPath, 'utf8');
        }
        const before = await snapshotDirectory(dir);
        const restarted = await harness(dir, { prefix: `r603-restart-${domain}-${scenario.name}` });
        const retry = await domainService(restarted, domain).resetHistory();
        if (scenario.expectSuccess) {
          assert.equal(retry.ok, true, `${domain}/${scenario.name}: ${JSON.stringify(retry)}`);
          assert.equal(retry.resumed, true);
          assert.equal(retry.clearEpoch, scenario.expectedEpoch);
          assert.equal(retry.markerWritten, scenario.markerWritten);
          assert.equal(JSON.parse(await fsp.readFile(made.markerPath, 'utf8')).clearEpoch, scenario.expectedEpoch);
          assert.equal(await fsp.stat(made.pendingPath).then(() => true).catch(() => false), false);
          assert.deepEqual(await fsp.readFile(made.quarantinePath), made.originalBytes);
        } else {
          assert.equal(retry.ok, false);
          assert.equal(retry.code, 'history-reset-conflict');
          assert.equal(retry.stage, scenario.conflictStage, `${domain}/${scenario.name}`);
          assert.equal(retry.changedFiles, false, `${domain}/${scenario.name}: conflict makes no write`);
          assert.deepEqual(await snapshotDirectory(dir), before, `${domain}/${scenario.name}: files unchanged`);
          assert.equal(await fsp.readFile(made.markerPath, 'utf8').then((text) => text).catch(() => null), markerBefore, `${domain}/${scenario.name}: marker untouched`);
          assert.equal(await fsp.readFile(made.pendingPath, 'utf8'), pendingBefore, `${domain}/${scenario.name}: pending untouched`);
          assert.deepEqual(await fsp.readFile(made.quarantinePath), made.originalBytes);
        }
      });
    }
  }
});

test('R6-04 invalid pending or failed recovery counts only files written by this attempt', async () => {
  const variants = ['invalid-json', 'missing-fields', 'unreadable', 'copy-mismatch'];
  for (const domain of ['setup', 'schedule', 'daily']) {
    for (const variant of variants) {
      await withTempDir(async (dir) => {
        const file = path.join(dir, `${domain}-plan-history.json`);
        const pendingPath = `${file}.reset-pending.json`;
        if (variant === 'invalid-json') await fsp.writeFile(pendingPath, '{', 'utf8');
        else if (variant === 'missing-fields') await fsp.writeFile(pendingPath, JSON.stringify({ version: 1 }), 'utf8');
        else if (variant === 'unreadable') await fsp.mkdir(pendingPath);
        else {
          const qName = `${path.basename(file)}.corrupt-manual`;
          await fsp.writeFile(pendingPath, JSON.stringify({
            version: 1, nextEpoch: 1, quarantineName: qName,
            originalSha256: '0'.repeat(64), originalSize: 1,
          }), 'utf8');
          await fsp.writeFile(path.join(dir, qName), 'X', 'utf8');
        }
        const h = await harness(dir, { prefix: `r604-${domain}-${variant}` });
        assert.equal(
          h.changes.historyWarning(),
          variant === 'copy-mismatch' ? 'history-reset-incomplete' : 'history-reset-pending-invalid',
          `${domain}/${variant}: live warning`,
        );
        const before = await snapshotDirectory(dir);
        const clear = await h.changes.clearHistory({ confirm: true });
        assert.equal(clear.ok, false);
        assert.equal(clear.stage, 'preflight');
        assert.equal(clear.changedFiles, false);
        assert.deepEqual(await snapshotDirectory(dir), before);

        const result = await h.changes.resetHistory({ confirm: true });
        assert.equal(result.ok, false);
        assert.equal(result.stage, 'execute');
        assert.equal(result.failedDomain, domain);
        assert.equal(result.partial, false);
        assert.equal(result.changedFiles, false);
        assert.deepEqual(result.changedDomains, []);
        if (variant === 'copy-mismatch') {
          assert.equal(result.code, 'history-reset-conflict');
          assert.equal(result.results.find((x) => x.domain === domain).stage, 'recovery-conflict');
          assert.equal(result.failureStage, 'recovery-conflict');
        } else {
          assert.equal(result.code, 'history-reset-failed');
          assert.equal(result.results.find((x) => x.domain === domain).stage, 'pending-invalid');
          assert.equal(result.failureStage, 'pending-invalid');
        }
        assert.equal(result.results.find((x) => x.domain === domain).changedFiles, false);
        assert.deepEqual(await snapshotDirectory(dir), before);
      });
    }
  }
});

test('R6-04 aggregate still reports earlier real changes when a later domain has an invalid pending file', async () => {
  await withTempDir(async (dir) => {
    const setupFile = path.join(dir, 'setup-plan-history.json');
    const scheduleFile = path.join(dir, 'schedule-plan-history.json');
    await fsp.writeFile(setupFile, '{', 'utf8');
    await fsp.writeFile(`${scheduleFile}.reset-pending.json`, '{', 'utf8');
    const h = await harness(dir, { prefix: 'r604-partial-invalid' });
    const before = await snapshotDirectory(dir);
    const result = await h.changes.resetHistory({ confirm: true });
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'execute');
    assert.equal(result.failedDomain, 'schedule');
    assert.equal(result.partial, true);
    assert.equal(result.changedFiles, true);
    assert.deepEqual(result.changedDomains, ['setup']);
    assert.deepEqual(result.notAttemptedDomains, ['daily']);
    assert.equal(result.quarantined.length, 1);
    assert.equal(result.results.find((x) => x.domain === 'schedule').changedFiles, false);
    assert.equal(result.results.find((x) => x.domain === 'daily').executed, false);
    const after = await snapshotDirectory(dir);
    assert.equal(after['schedule-plan-history.json.reset-pending.json'], before['schedule-plan-history.json.reset-pending.json']);
    assert.equal(Object.keys(after).some((name) => name.startsWith('setup-plan-history.json.corrupt-')), true);
  });
});

const workerFile = fileURLToPath(new URL('./helpers/history-worker.mjs', import.meta.url));

async function waitForFile(file, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (!await fsp.stat(file).then(() => true).catch(() => false)) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${file}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function runHistoryWorker(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [workerFile, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`history worker timed out; stderr=${stderr}`));
    }, 20_000);
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

test('separate OS processes keep both history records for setup, schedule and daily on Windows', {
  skip: process.platform !== 'win32',
}, async () => {
  await withTempDir(async (dir) => {
    for (const name of ['setup-plan-history.json', 'schedule-plan-history.json', 'daily-plan-history.json']) {
      const historyFile = path.join(dir, name);
      const gateFile = path.join(dir, `${name}.gate`);
      const readyA = path.join(dir, `${name}.ready-a`);
      const readyB = path.join(dir, `${name}.ready-b`);
      const targetPath = path.join(dir, 'rhythm.json');
      const first = runHistoryWorker([historyFile, `${name}-a`, gateFile, readyA, targetPath]);
      const second = runHistoryWorker([historyFile, `${name}-b`, gateFile, readyB, targetPath]);
      await Promise.all([waitForFile(readyA), waitForFile(readyB)]);
      await fsp.writeFile(gateFile, 'go', 'utf8');
      const [a, b] = await Promise.all([first, second]);
      assert.equal(a.code, 0, a.stderr);
      assert.equal(b.code, 0, b.stderr);
      assert.equal(JSON.parse(a.stdout).persisted, true);
      assert.equal(JSON.parse(b.stdout).persisted, true);
      const loaded = createPlanHistory(historyFile).load().map((x) => x.planId).sort();
      assert.deepEqual(loaded, [`${name}-a`, `${name}-b`]);
    }
  });
});
