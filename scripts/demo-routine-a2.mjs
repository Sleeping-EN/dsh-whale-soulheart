#!/usr/bin/env node
/**
 * A2 isolated end-to-end demonstration. It runs only in a fresh temporary
 * directory (never the user's Soulheart config or DSH schedules), seeds a
 * baseline A config and rhythm.json, then prints the shared preview, cancel,
 * confirm/save, restart readback, Dashboard view and undo sequence.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createRoutineService } from '../src/host/routine-service.js';

const REQUEST = '以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点';
const ZONE = 'Asia/Shanghai';
const FIXED_NOW = Date.parse('2026-12-23T23:15:00+08:00');

const show = (label, value) => console.log(`${label}：${value}`);
const time = (value) => String(value ?? '').replace('T', ' ').replace(/(\d{2}:\d{2}):\d{2}$/, '$1');
const baselineConfig = {
  schemaVersion: 1, timeZone: ZONE, sleepAt: '22:30', wakeAt: '06:30', overrides: [],
  preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-22T15:00:00.000Z',
};

function printForecast(label, forecast) {
  console.log(`\n[${label}]`);
  show('时区', forecast.timeZone);
  show('本地日期/现在', `${forecast.localDate} / ${time(forecast.localDateTime)}`);
  show('常规作息', `${forecast.profile.sleepAt} 入睡 → ${forecast.profile.wakeAt} 醒来（${forecast.profile.crossDay ? '跨日' : '同日'}）`);
  show('当前计划', forecast.phase === 'sleep-window' ? '计划睡眠窗内（静默）' : '计划清醒时段');
  show('下一次边界', forecast.nextBoundary ? time(forecast.nextBoundary.localDateTime) : '无');
  show('下一次预计心跳', time(forecast.nextHeartbeat?.atLocal));
  show('睡眠窗跳过', `${forecast.nextHeartbeat?.skippedCount ?? 0} 个候选，不补发`);
  show('临时窗口', forecast.overrides.length
    ? forecast.overrides.map((entry) => `${time(entry.startLocal)} → ${time(entry.endLocal)}（覆盖 ${entry.windowStartDate} 开始的窗口）`).join('；')
    : '无');
  show('本轮生效窗口(今天起前2)', forecast.windows.filter((window) => window.windowStartDate >= forecast.localDate).slice(0, 2)
    .map((window) => `${window.source === 'override' ? '临时' : '常规'} ${time(window.startLocal)} → ${time(window.endLocal)}`).join('；'));
}

let dir;
try {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-a2-demo-'));
  let tick = FIXED_NOW;
  const now = () => new Date(tick);
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const settingsPath = path.join(dir, 'settings.json');
  const statePath = path.join(dir, 'rhythm.json');
  const configPath = path.join(dir, 'a-routine.json');
  const historyPath = path.join(dir, 'a-routine-plan-history.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const initialized = await dataService.initialize({
    path: statePath, confirm: true, date: '2026-12-23', sleep_at: '22:30', wake_at: '06:30',
    last_speak: '2026-12-23T21:10:00+08:00',
  });
  if (!initialized.ok) throw new Error(`demo state fixture failed: ${initialized.code}`);
  const baselineText = `${JSON.stringify(baselineConfig, null, 2)}\n`;
  await fs.writeFile(configPath, baselineText, 'utf8');
  const rhythmBefore = await fs.readFile(statePath, 'utf8');
  let planned = 0;
  const makeService = () => createRoutineService({
    dataService, configPath, historyPath, now, makeId: () => `demo-routine-${++planned}`,
  });
  const initial = makeService();

  console.log('A2 隔离演示（临时目录；固定时钟 2026-12-23 23:15 Asia/Shanghai；不连接真实调度）');
  console.log(`临时目录：${dir}`);
  const initialView = await initial.viewState();
  printForecast('修改前：已有 A 独立配置', initialView.forecast);
  show('A2 启用/授权标志', `a2Activation=${initialView.heartbeat.a2Activation}，schedulingAuthority=${initialView.heartbeat.schedulingAuthority}`);
  show('宿主现有心跳观测', `${initialView.heartbeat.observed.status}，任务数=${initialView.heartbeat.observed.taskCount ?? '—'}`);

  const preview = await initial.previewText({ request: REQUEST, timeZone: ZONE });
  if (!preview.ok) throw new Error(`natural-language preview failed: ${preview.code}`);
  show('自然语言', REQUEST);
  show('预览状态', '未保存；来源=natural-language / preview only');
  show('修改前常规', `${preview.plan.before.config.sleepAt}–${preview.plan.before.config.wakeAt}`);
  show('修改后常规', `${preview.plan.after.sleepAt}–${preview.plan.after.wakeAt}`);
  printForecast('自然语言预览（未保存）', preview.plan.preview);
  show('预览 flags', `grantsSchedulingAuthority=${preview.plan.grantsSchedulingAuthority}, heartbeatEnabled=${preview.plan.heartbeatEnabled}`);

  const cancelled = await initial.cancelPreview(preview.plan.planId);
  const afterCancel = await fs.readFile(configPath, 'utf8');
  show('取消预览', `${cancelled.cancelled === true ? '已取消' : cancelled.code}；配置字节未变=${afterCancel === baselineText}；changedFiles=${cancelled.changedFiles}`);
  const afterCancelRhythm = await fs.readFile(statePath, 'utf8');
  show('取消后 rhythm.json 未变', String(afterCancelRhythm === rhythmBefore));

  const preview2 = await initial.previewText({ request: REQUEST, timeZone: ZONE });
  if (!preview2.ok) throw new Error(`second preview failed: ${preview2.code}`);
  const applied = await initial.applyPlanForUser(preview2.plan.planId, { confirm: true });
  if (!applied.ok) throw new Error(`apply failed: ${applied.code}`);
  show('确认保存', `applied=${applied.applied}, readBack=${applied.verification.readBack}, revision=${applied.revision.slice(0, 12)}…`);
  show('保存 flags', `grantsSchedulingAuthority=${applied.grantsSchedulingAuthority}, heartbeatEnabled=${applied.heartbeatEnabled}`);

  const restarted = makeService();
  const readback = await restarted.viewState();
  show('重启读回', `配置存在=${readback.status === 'valid'}，常规=${readback.config.sleepAt}–${readback.config.wakeAt}，时区=${readback.config.timeZone}`);
  show('重启后临时覆盖', `${readback.forecast.overrides.length} 项；${readback.forecast.overrides.map((x) => `${time(x.startLocal)} → ${time(x.endLocal)}`).join('；')}`);
  printForecast('重启后的只读预测', readback.forecast);
  const dashboardPlan = readback.plans.find((entry) => entry.planId === preview2.plan.planId);
  show('Dashboard 核对', `最近计划=${dashboardPlan.status}；可撤销=${dashboardPlan.status === 'applied'}；持久化历史存在=${await fs.stat(historyPath).then(() => true).catch(() => false)}`);
  show('verifyPlan', String((await restarted.verifyPlan(preview2.plan.planId)).verified));

  const undone = await restarted.undoPlanForUser(preview2.plan.planId, { confirm: true });
  if (!undone.ok) throw new Error(`undo failed: ${undone.code}`);
  const restored = await fs.readFile(configPath, 'utf8');
  show('Dashboard 撤销', `undone=${undone.undone}；A 配置字节与修改前完全一致=${restored === baselineText}`);
  show('撤销 flags', `grantsSchedulingAuthority=${undone.grantsSchedulingAuthority}, heartbeatEnabled=${undone.heartbeatEnabled}`);
  show('最终 rhythm.json 未变', String((await fs.readFile(statePath, 'utf8')) === rhythmBefore));
  show('最终计划状态', (await restarted.viewState()).plans.find((entry) => entry.planId === preview2.plan.planId).status);
  console.log('\n演示结束：未连接真实 DSH schedule；没有创建任务、发送消息或启用调度授权。临时目录会被清理。');
} catch (error) {
  console.error(`演示失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (dir) await fs.rm(dir, { recursive: true, force: true });
}
