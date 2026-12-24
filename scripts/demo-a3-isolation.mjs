#!/usr/bin/env node
/**
 * A3 isolation-only walkthrough, now driven by the authorization anchor.
 *
 * No DSH schedule import/call. Only a temp A config, host-owned identity
 * context, synthetic session id, JSON ledger and in-memory simulated sink.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRoutineService } from '../src/host/routine-service.js';
import { createA3Isolation } from '../src/host/a3-isolation.js';
import { createA3HostContext } from '../src/host/a3-host-context.js';

const ZONE = 'Asia/Shanghai';
const SESSION = 'synthetic-session-a3-demo';
const iso = (ms) => new Date(ms).toISOString();
const short = (value) => String(value ?? '').slice(0, 12) + (String(value ?? '').length > 12 ? '…' : '');
const decisionText = (decisions) => decisions.map((item) => `${item.reason}${item.simulatedSinkCalled ? '→合成sink' : '→拦截'}`).join('; ');

let dir;
let tick = Date.parse('2026-12-23T21:15:00+08:00');
const nowNumber = () => tick;
const nowDate = () => new Date(tick);
const setNow = (isoText) => { tick = Date.parse(isoText); };

try {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-a3-anchor-'));
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a3-isolation-ledger.json');
  const hostStatePath = path.join(dir, 'host-owned', 'a3-host-context.json');
  console.log('A3 隔离验证（anchor 自动算周期；临时配置；合成会话；无真实 DSH 调度调用）');
  console.log('固定起点：2026-12-23 21:15 Asia/Shanghai；常规睡眠 23:00–07:00\n');

  const dataService = {
    snapshot: async () => ({ state: { status: 'missing', source: null, data: null }, heartbeat: { status: 'unavailable', tasks: [] } }),
  };
  const routine = createRoutineService({
    dataService, configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'), now: nowDate,
    makeId: () => 'a3-anchor-save',
  });
  const preview = await routine.previewRoutine({
    timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00',
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
  });
  if (!preview.ok) throw new Error(`A2 save preview failed: ${preview.code}`);
  const saved = await routine.applyPlanForUser(preview.plan.planId, { confirm: true });
  if (!saved.ok) throw new Error(`A2 save failed: ${saved.code}`);
  const afterSave = await routine.viewState();

  let hostContext = createA3HostContext({ statePath: hostStatePath });
  let harness = createA3Isolation({ configPath, ledgerPath, now: nowNumber, hostContext, label: 'anchor-demo' });
  let status = await harness.status();
  console.log('[1] 保存 A 配置（不授予调度权限）');
  console.log(`A2 saved=${saved.applied}; heartbeat.a2Activation=${afterSave.heartbeat.a2Activation}; schedulingAuthority=${afterSave.heartbeat.schedulingAuthority}`);
  console.log(`保存后：activation=${status.activation}; syntheticTaskCount=${status.taskCount}; simulatedSinkCalls=${status.queue.simulatedSinkCalls}; host-owned context exists=true\n`);

  setNow('2026-12-23T21:30:00+08:00');
  const firstAuth = await harness.authorize({ sessionId: SESSION, intervalMinutes: 30 });
  if (!firstAuth.ok) throw new Error(`authorize failed: ${firstAuth.code}`);
  const firstDue = await harness.nextDueAt({ afterUtcMs: tick });
  console.log('[2] 明确授权（合成）——anchor 生成下一个周期');
  console.log(`anchorUtcMs=${iso(firstAuth.activation.anchorUtcMs)}; intervalMinutes=${firstAuth.activation.intervalMinutes}; nextDue=${iso(firstDue.dueAtUtcMs)}`);
  console.log(`下一步由 anchor+cadence 算出，不是调用方给的 due；hostIdentity=${short(firstAuth.activation.hostIdentity)}; configIdentity=${short(firstAuth.activation.configIdentity)}; authVersion=${firstAuth.activation.authorizationVersion}\n`);

  const firstQueued = await harness.scheduleNextPeriod({ afterUtcMs: tick });
  const duplicate = await harness.scheduleNextPeriod({ afterUtcMs: tick });
  const secondHost = createA3HostContext({ statePath: hostStatePath });
  const restartedForDedupe = createA3Isolation({ configPath, ledgerPath, now: nowNumber, hostContext: secondHost, label: 'dedupe-restart' });
  const duplicateAfterRestart = await restartedForDedupe.enqueueTrigger({ dueAtUtcMs: firstDue.dueAtUtcMs });
  console.log('[3] 同一周期重复入队（含重启后的重复提交）');
  console.log(`第一次 queued=${firstQueued.queued}; due=${iso(firstQueued.dueAtUtcMs)}; periodId=${short(firstQueued.periodId)}`);
  console.log(`同实例再次 queued=${duplicate.queued}, duplicate=${duplicate.duplicate}; 重启后重复 queued=${duplicateAfterRestart.queued}, duplicate=${duplicateAfterRestart.duplicate}; 同 periodId=${duplicateAfterRestart.periodId === firstQueued.periodId}\n`);

  setNow('2026-12-23T22:00:00+08:00');
  let processed = await harness.processDue();
  console.log('[4] anchor 算出的 22:00 到期，正常处理一次');
  console.log(`decisions=${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}`);
  const again = await harness.processDue();
  console.log(`重复 processDue 本 run decisions=${again.decisions.length}, sink=${again.simulatedSinkCallsThisRun}（不重复）\n`);

  const nextPeriod = await harness.scheduleNextPeriod({ afterUtcMs: tick });
  setNow('2026-12-23T22:01:00+08:00');
  await harness.revoke();
  setNow('2026-12-23T22:30:00+08:00');
  processed = await harness.processDue();
  console.log('[5] 下一周期 22:30 先入队，之后撤权');
  console.log(`nextDue=${iso(nextPeriod.dueAtUtcMs)}; 撤权后到期 ${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}（不增）\n`);

  setNow('2026-12-23T22:32:00+08:00');
  const secondAuth = await harness.authorize({ sessionId: SESSION, intervalMinutes: 10 });
  if (!secondAuth.ok) throw new Error(`reauthorize failed: ${secondAuth.code}`);
  const secondPeriod = await harness.scheduleNextPeriod({ afterUtcMs: tick });
  const copyConfigPath = path.join(dir, 'a-routine-copy.json');
  const copyLedgerPath = path.join(dir, 'a3-isolation-ledger-copy.json');
  await fs.copyFile(configPath, copyConfigPath);
  await fs.copyFile(ledgerPath, copyLedgerPath);
  const copyHarness = createA3Isolation({
    configPath: copyConfigPath, ledgerPath: copyLedgerPath, now: nowNumber,
    hostContext: createA3HostContext({ statePath: hostStatePath }), label: 'copied-config-ledger',
  });
  setNow('2026-12-23T22:42:00+08:00');
  const copyResult = await copyHarness.processDue();
  console.log('[6] 重新授权 interval=10 后，下一周期由 anchor 算到 22:42；复制配置与账本到新路径');
  console.log(`同源 due=${iso(secondPeriod.dueAtUtcMs)}; 复制后到期 ${decisionText(copyResult.decisions)}; 复制实例本次新 sink=${copyResult.simulatedSinkCallsThisRun}（累计台账值=${copyResult.simulatedSinkCalls}）`);
  const originalAtDue = await harness.processDue();
  console.log(`原配置授权到期 ${decisionText(originalAtDue.decisions)}; simulatedSinkCalls=${originalAtDue.simulatedSinkCalls}\n`);

  const backupLedger = await harness.scheduleNextPeriod({ afterUtcMs: tick });
  setNow('2026-12-23T22:43:00+08:00');
  const oldLedger = await fs.readFile(ledgerPath, 'utf8');
  await harness.revoke();
  await fs.writeFile(ledgerPath, oldLedger, 'utf8');
  const restored = createA3Isolation({
    configPath, ledgerPath, now: nowNumber,
    hostContext: createA3HostContext({ statePath: hostStatePath }), label: 'old-ledger-restored',
  });
  setNow('2026-12-23T22:52:00+08:00');
  processed = await restored.processDue();
  const restoredStatus = await restored.status();
  console.log('[7] 保存旧账本备份 → 撤权 → 把旧账本恢复回同一路径');
  console.log(`旧备份下一 due=${iso(backupLedger.dueAtUtcMs)}; 恢复后到期 ${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}`);
  console.log(`恢复账本 activation.status=${restoredStatus.activation.status}; host-owned activationTombstoned=${restoredStatus.hostContext.activationTombstoned}（宿主墓碑胜出）\n`);

  await restored.revoke({ nowUtcMs: tick });
  const thirdAuth = await restored.authorize({ sessionId: SESSION, intervalMinutes: 10 });
  if (!thirdAuth.ok) throw new Error(`post-tombstone authorize failed: ${thirdAuth.code}`);
  const afterRestartDue = await restored.scheduleNextPeriod({ afterUtcMs: tick });
  setNow('2026-12-23T23:03:00+08:00');
  const restarted = createA3Isolation({
    configPath, ledgerPath, now: nowNumber,
    hostContext: createA3HostContext({ statePath: hostStatePath }), label: 'restart-overdue',
  });
  const reconciled = await restarted.reconcileAfterRestart();
  console.log('[8] 重新确认授权后，下一次 23:02 到期；23:03 重启对账');
  console.log(`新 anchor=${iso(thirdAuth.activation.anchorUtcMs)}; 下一 due=${iso(afterRestartDue.dueAtUtcMs)}; 重启对账 ${decisionText(reconciled.decisions)}; overdueBlocked=${reconciled.overdueBlocked}; simulatedSinkCalls=${reconciled.simulatedSinkCalls}\n`);

  status = await restarted.status();
  console.log('[9] 只读状态与真实边界');
  console.log(JSON.stringify({
    isolationOnly: status.isolationOnly,
    realScheduling: status.realScheduling,
    realHostTaskMutations: status.realHostTaskMutations,
    queue: status.queue,
    activationTombstoned: status.hostContext.activationTombstoned,
    taskCounts: status.taskCounts,
  }, null, 2));
  console.log('simulatedSinkCalls 是合成 sink 调用次数，不是用户收到消息；没有真实投递。');
  console.log('真实 DSH 任务创建/修改/删除=0；未连接真实 schedule；仅合成状态。');
} catch (error) {
  console.error(`A3 隔离演示失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (dir) await fs.rm(dir, { recursive: true, force: true });
}
