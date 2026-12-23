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

test('R3-02 receipts match actual immediate undo and restart availability in all three domains', async () => {
  const modes = ['saved', 'failed', 'not-retained', 'blocked', 'disabled'];
  for (const domain of ['setup', 'schedule', 'daily']) {
    for (const mode of modes) {
      await withTempDir(async (dir) => {
        const historyFile = path.join(dir, `${domain}-plan-history.json`);
        if (mode === 'not-retained') {
          const filled = createPlanHistory(historyFile, { now: () => Date.parse('2026-12-20T12:00:00.000Z') });
          const fixed = Date.parse('2026-12-20T12:00:00.000Z');
          const seed = await filled.runExclusive(async (tx) => {
            for (let i = 0; i < 100; i += 1) {
              tx.persist({
                planId: `${domain}-newer-filler-${i}`, status: 'applied',
                createdAt: new Date(fixed + (i + 1) * 1000).toISOString(),
                targetPath: path.join(dir, 'rhythm.json'), after: { today_plan: `filler-${i}` },
              });
            }
            return true;
          });
          assert.equal(seed, true);
        }
        const h = await harness(dir, { prefix: `r302-${domain}-${mode}`, history: mode !== 'disabled' });
        if (domain !== 'setup') await h.initialize();
        if (mode === 'blocked') await fsp.writeFile(historyFile, '{', 'utf8');
        const preview = domain === 'setup'
          ? await h.setupService.previewSafeDefault()
          : domain === 'schedule'
            ? await h.scheduleService.previewSchedule({ sleep_at: '22:30' })
            : await h.dailyService.previewDailyPlan({ today_plan: `receipt-${mode}` });
        assert.equal(preview.ok, true, `${domain}/${mode} preview: ${JSON.stringify(preview)}`);

        const originalRename = fs.renameSync;
        if (mode === 'failed') {
          const damage = function (from, to) {
            if (path.resolve(String(to)) === path.resolve(historyFile)) throw new Error('injected history rename failure');
            return originalRename.call(this, from, to);
          };
          fs.renameSync = damage;
        }
        let applied;
        try {
          applied = await domainService(h, domain).applyPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
        } finally {
          if (mode === 'failed') fs.renameSync = originalRename;
        }
        assert.equal(applied.ok, true, `${domain}/${mode} apply: ${JSON.stringify(applied)}`);
        const expectedStatus = mode === 'saved' ? 'saved' : mode === 'failed' ? 'failed'
          : mode === 'not-retained' ? 'not-retained' : mode === 'blocked' ? 'blocked' : 'disabled';
        assert.equal(applied.history.status, expectedStatus, `${domain}/${mode} history status`);
        assert.equal(applied.undoAvailable, applied.undo.availableNow, `${domain}/${mode} legacy/local availability`);
        assert.equal(applied.undo.availableNow, true, `${domain}/${mode} immediate undo`);
        assert.equal(applied.undo.survivesRestart, mode === 'saved', `${domain}/${mode} restart availability`);

        const probe = await harness(dir, { prefix: `r302-probe-${domain}-${mode}` });
        const probeIds = domainService(probe, domain).listPlans(300).map((x) => x.planId);
        assert.equal(probeIds.includes(preview.plan.planId), mode === 'saved', `${domain}/${mode} record after reload`);

        const undo = await domainService(h, domain).undoPlan(preview.plan.planId, { approvalOutcome: 'allowed-once' });
        assert.equal(undo.ok, true, `${domain}/${mode} immediate undo: ${JSON.stringify(undo)}`);
      });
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
