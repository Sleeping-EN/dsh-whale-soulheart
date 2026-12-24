/**
 * Soulheart prototype — Host half.
 *
 * Readiness and the user-confirmed Dashboard RPC remain in state/data services.
 * When the Host exposes its native tool registry, apply/undo also expose a
 * narrow Agent setup loop through the Host approval service. No schedule
 * mutation, memory storage or autonomous approval is provided.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createStateService } from './state-service.js';
import { registerSoulheartRpc } from './rpc.js';
import { createDataService } from './data-service.js';
import { defaultSettingsPath } from './settings-store.js';
import { createSetupPlanService } from './setup-plan-service.js';
import { createSchedulePlanService } from './schedule-plan-service.js';
import { createDailyPlanService } from './daily-plan-service.js';
import { createChangeService } from './change-service.js';
import { createSoulheartAgentTools } from './agent-tools.js';
import { createRoutineService, defaultRoutineConfigPath } from './routine-service.js';
import { createAHeartbeatService } from './a-heartbeat-service.js';
import { createHostSessionAccess } from './a-session-context.js';
import { createCMoodService } from './c-mood-service.js';
import { createHostCMoodWorkspaceAccess } from './c-mood-workspace.js';
import { createSoulheartMoodTools } from './c-mood-tools.js';
import { buildModuleStatusSnapshot } from '../core/module-capabilities.js';

export const name = 'soulheart-prototype';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageMetadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));

export function apply(ctx) {
  let alreadyProvided = false;
  try { alreadyProvided = Boolean(ctx.get?.('soulheartHeartbeat')); } catch { alreadyProvided = false; }
  if (alreadyProvided) return;
  const env = process.env;
  const settingsPath = defaultSettingsPath({ env });
  const stateService = createStateService({ ctx, packageRoot, env, settingsPath });
  const dataService = createDataService({ ctx, packageRoot, packageMetadata, env, settingsPath, stateService });
  const changeHistoryDir = path.dirname(settingsPath);
  const setupService = createSetupPlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'setup-plan-history.json'),
  });
  const scheduleService = createSchedulePlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'schedule-plan-history.json'),
  });
  const dailyService = createDailyPlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'daily-plan-history.json'),
  });
  const changeService = createChangeService({ setupService, scheduleService, dailyService });
  const routineConfigPath = defaultRoutineConfigPath({ settingsPath, env });
  const routineService = createRoutineService({
    dataService,
    configPath: routineConfigPath,
    historyPath: path.join(changeHistoryDir, 'a-routine-plan-history.json'),
  });
  const hostSessions = createHostSessionAccess(ctx);
  function timerTimeout(callback, delay) {
    const timer = ctx.get?.('timer');
    if (!timer || typeof timer.timeout !== 'function') {
      const error = new Error('host timer is unavailable');
      error.code = 'timer-unavailable';
      throw error;
    }
    return timer.timeout(callback, delay);
  }
  const heartbeatService = createAHeartbeatService({
    configPath: routineConfigPath,
    ledgerPath: path.join(changeHistoryDir, 'a-heartbeat-ledger.json'),
    hostContextPath: path.join(changeHistoryDir, 'a-heartbeat-host-context.json'),
    now: () => Date.now(),
    timerTimeout,
    isSessionValid: hostSessions.isSessionValid,
    listSessions: hostSessions.listSessions,
  });
  const cMoodWorkspaces = createHostCMoodWorkspaceAccess(ctx);
  const cMoodService = createCMoodService({
    dataRoot: path.join(changeHistoryDir, 'c-mood'),
    now: () => Date.now(),
  });
  if (typeof ctx.provide === 'function') ctx.provide('soulheartHeartbeat', heartbeatService);
  ctx.effect(() => () => heartbeatService.dispose(), 'soulheart.heartbeat-runtime');
  const rpcService = {
    ...dataService,
    snapshot: async () => {
      const data = await dataService.snapshot();
      const view = changeService.viewState();
      const routine = await routineService.viewState(data);
      const heartbeatRuntime = await heartbeatService.viewState();
      let cMoodView = null;
      try {
        const workspace = await cMoodWorkspaces.defaultWorkspace();
        if (workspace) {
          const result = await cMoodService.view(workspace);
          if (result?.ok) cMoodView = result;
        }
      } catch {}
      const moduleStatus = buildModuleStatusSnapshot({ heartbeatRuntime, cMood: cMoodView });
      return { ...data, ...view, routine, heartbeatRuntime, moduleStatus };
    },
  };
  registerSoulheartRpc(ctx, rpcService, changeService, routineService, heartbeatService, {
    service: cMoodService,
    workspaces: cMoodWorkspaces,
  });

  // Cordis may not have constructed the tools service yet while this plugin's
  // apply() is running. Register when the injected service scope is live;
  // looking it up immediately silently misses every tool.
  ctx.inject(['tools'], (scope) => {
    const tools = scope.tools ?? scope.get?.('tools');
    if (!tools || typeof tools.register !== 'function') return;
    const agentTools = createSoulheartAgentTools({
      ctx, setupService, scheduleService, dailyService, routineService, heartbeatService,
    });
    const disposeTools = agentTools.register(tools);
    scope.effect(() => () => disposeTools(), 'soulheart.agent-tools');
    const moodTools = createSoulheartMoodTools({
      ctx, moodService: cMoodService, moodWorkspaces: cMoodWorkspaces,
    });
    const disposeMoodTools = moodTools.register(tools);
    scope.effect(() => () => disposeMoodTools(), 'soulheart.mood-tools');
  });

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The formal heartbeat timer is disposed by the effect above.
  void heartbeatService.start().catch(() => {});
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
