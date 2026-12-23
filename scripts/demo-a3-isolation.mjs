#!/usr/bin/env node
/**
 * A3 isolation-only walkthrough. It never imports or calls the DSH schedule
 * service: only a fresh temp A config, a synthetic session id, a JSON ledger
 * and an in-memory simulated sink exist. Counts printed below are synthetic
 * unless they say "real host tasks" (which remain zero).
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRoutineService } from '../src/host/routine-service.js';
import { createA3Isolation } from '../src/host/a3-isolation.js';

const ZONE = 'Asia/Shanghai';
const SESSION = 'synthetic-session-a3-demo';
const text = (value) => String(value ?? '').replace('T', ' ').replace(/(\d{2}:\d{2}):\d{2}$/, '$1');

let dir;
let tick = Date.parse('2026-12-23T22:00:00+08:00');
const nowNumber = () => tick;
const nowDate = () => new Date(tick);
const setNow = (iso) => { tick = Date.parse(iso); };
const decisionText = (decisions) => decisions.map((item) => `${item.reason}${item.simulatedSinkCalled ? '→合成sink' : '→拦截'}`).join('; ');

try {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-a3-isolation-'));
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a3-isolation-ledger.json');
  console.log('A3 隔离验证（临时目录；合成会话；无真实 DSH 调度调用）');
  console.log('固定起点：2026-12-23 22:00 Asia/Shanghai\n');

  // First save a real A2 routine config in this temp area. Saving config is
  // not authorization: no A3 activation or task should exist after this step.
  const dataService = {
    snapshot: async () => ({ state: { status: 'missing', source: null, data: null }, heartbeat: { status: 'unavailable', tasks: [] } }),
  };
  const routine = createRoutineService({
    dataService, configPath, historyPath: path.join(dir, 'a-routine-plan-history.json'), now: nowDate,
    makeId: () => 'a3-demo-save',
  });
  const preview = await routine.previewRoutine({
    timeZone: ZONE, sleepAt: '23:00', wakeAt: '07:00',
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
  });
  if (!preview.ok) throw new Error(`A2 save preview failed: ${preview.code}`);
  const saved = await routine.applyPlanForUser(preview.plan.planId, { confirm: true });
  if (!saved.ok) throw new Error(`A2 save failed: ${saved.code}`);
  const afterSave = await routine.viewState();
  let harness = createA3Isolation({ configPath, ledgerPath, now: nowNumber, label: 'a3-demo' });
  let status = await harness.status();

  console.log('[1] 保存 A 配置（不授予调度权限）');
  console.log(`A2 保存成功=${saved.applied}; heartbeat.a2Activation=${afterSave.heartbeat.a2Activation}; schedulingAuthority=${afterSave.heartbeat.schedulingAuthority}`);
  console.log(`保存后隔离状态：activation=${status.activation}; taskCount=${status.taskCount}; simulatedSinkCalls=${status.queue.simulatedSinkCalls}`);
  console.log('真实 host 任务改动数：0（隔离 harness 未连接 schedule）\n');

  setNow('2026-12-23T22:05:00+08:00');
  const authorization = await harness.authorize({ sessionId: SESSION });
  if (!authorization.ok) throw new Error(`authorize failed: ${authorization.code}`);
  console.log('[2] 明确授权启用（合成）');
  console.log(`activation=${authorization.activation.activationId}; status=${authorization.activation.status}; authVersion=${authorization.activation.authorizationVersion}`);
  console.log(`session=${authorization.activation.sessionId}; anchorUtcMs=${authorization.activation.anchorUtcMs} (${new Date(authorization.activation.anchorUtcMs).toISOString()})`);
  console.log(`合成任务=${authorization.activation.taskId}; realScheduling=${authorization.realScheduling}; realHostTaskMutations=${authorization.realHostTaskMutations}\n`);

  setNow('2026-12-23T22:30:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  const afterEnqueue = await harness.status();
  console.log('[3] 内部触发入队（入队≠送达）');
  console.log(`queued=${afterEnqueue.queue.queued}; simulatedSinkCalls=${afterEnqueue.queue.simulatedSinkCalls}`);
  let processed = await harness.processDue();
  console.log(`到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}\n`);

  setNow('2026-12-23T22:31:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: Date.parse('2026-12-23T22:45:00+08:00') });
  setNow('2026-12-23T22:32:00+08:00');
  await harness.revoke();
  setNow('2026-12-23T22:45:00+08:00');
  processed = await harness.processDue();
  console.log('[4] 已入队后撤权（旧回调在可见投递前被拦截）');
  console.log(`撤销后到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}\n`);

  setNow('2026-12-23T22:46:00+08:00');
  const second = await harness.authorize({ sessionId: SESSION });
  await harness.enqueueTrigger({ dueAtUtcMs: Date.parse('2026-12-23T22:55:00+08:00') });
  setNow('2026-12-23T22:48:00+08:00');
  await harness.pause();
  setNow('2026-12-23T22:49:00+08:00');
  const resumed = await harness.resume();
  console.log('[5] 暂停后恢复（授权版本递增；旧回调失效）');
  console.log(`新 authVersion=${resumed.activation.authorizationVersion}; anchorUtcMs 仍=${resumed.activation.anchorUtcMs}`);
  setNow('2026-12-23T22:55:00+08:00');
  processed = await harness.processDue();
  console.log(`旧回调到期：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}`);
  setNow('2026-12-23T22:56:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  processed = await harness.processDue();
  console.log(`恢复后的新回调：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}\n`);

  setNow('2026-12-23T23:30:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  processed = await harness.processDue();
  console.log('[6] 静默窗口拦截');
  console.log(`到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}\n`);

  setNow('2026-12-23T23:31:00+08:00');
  await harness.simulateTaskPause(second.activation.taskId, { nowUtcMs: tick });
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  processed = await harness.processDue();
  console.log('[7] 手动停用合成任务（不是暂停授权；gate 发现 task-disabled）');
  console.log(`到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}`);
  await harness.simulateTaskResume(second.activation.taskId, { nowUtcMs: tick });

  setNow('2026-12-23T23:32:00+08:00');
  await harness.simulateTaskDeletion(second.activation.taskId, { nowUtcMs: tick });
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  processed = await harness.processDue();
  console.log('[8] 手动删除合成任务（gate 发现 task-missing，不自动重建）');
  console.log(`到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}`);
  await harness.pause();
  const resumeAfterDelete = await harness.resume();
  console.log(`resumeAfterDelete.code=${resumeAfterDelete.code}\n`);

  setNow('2026-12-23T23:33:00+08:00');
  await harness.revoke();
  setNow('2026-12-23T23:34:00+08:00');
  const third = await harness.authorize({ sessionId: SESSION });
  const configText = await fs.readFile(configPath, 'utf8');
  const changed = JSON.parse(configText);
  changed.preview.intervalMinutes = 30;
  await fs.writeFile(configPath, `${JSON.stringify(changed, null, 2)}\n`, 'utf8');
  setNow('2026-12-23T23:35:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: tick });
  processed = await harness.processDue();
  console.log('[9] 配置切换后旧配置绑定的激活回调');
  console.log(`到期处理：${decisionText(processed.decisions)}; simulatedSinkCalls=${processed.simulatedSinkCalls}\n`);

  setNow('2026-12-23T23:36:00+08:00');
  await harness.revoke();
  setNow('2026-12-23T23:37:00+08:00');
  const fourth = await harness.authorize({ sessionId: SESSION });
  const due = Date.parse('2026-12-24T07:05:00+08:00');
  await harness.enqueueTrigger({ dueAtUtcMs: due });
  console.log('[10] 重启对账（旧实例停止；新实例读同一隔离 ledger）');
  console.log(`重启前队列到期=${new Date(due).toISOString()}；重启前 simulatedSinkCalls=${(await harness.status()).queue.simulatedSinkCalls}`);

  setNow('2026-12-24T07:10:00+08:00');
  const restarted = createA3Isolation({ configPath, ledgerPath, now: nowNumber, label: 'a3-demo-restarted' });
  const reconciled = await restarted.reconcileAfterRestart();
  console.log(`对账结果：${decisionText(reconciled.decisions)}; overdueBlocked=${reconciled.overdueBlocked}; simulatedSinkCalls=${reconciled.simulatedSinkCalls}`);

  status = await restarted.status();
  console.log('\n[11] 只读状态与真实边界');
  console.log(JSON.stringify({
    isolationOnly: status.isolationOnly,
    realScheduling: status.realScheduling,
    realHostTaskMutations: status.realHostTaskMutations,
    taskCounts: status.taskCounts,
    queue: status.queue,
    callbacks: status.callbacks.map((item) => ({ status: item.status, reason: item.reason })),
  }, null, 2));
  console.log('以上 simulatedSinkCalls 是合成 sink 调用次数，不是用户收到消息的证明；没有真实投递。');
  console.log(`演示结束。临时目录会清理。真实 DSH 任务创建/修改/删除=0；仅合成状态。`);
  void third;
  void fourth;
} catch (error) {
  console.error(`A3 隔离演示失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (dir) await fs.rm(dir, { recursive: true, force: true });
}
