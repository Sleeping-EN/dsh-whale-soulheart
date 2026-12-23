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

export const name = 'soulheart-prototype';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageMetadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));

export function apply(ctx) {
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
  const routineService = createRoutineService({
    dataService,
    configPath: defaultRoutineConfigPath({ settingsPath, env }),
    historyPath: path.join(changeHistoryDir, 'a-routine-plan-history.json'),
  });
  const rpcService = {
    ...dataService,
    snapshot: async () => {
      const data = await dataService.snapshot();
      const view = changeService.viewState();
      const routine = await routineService.viewState(data);
      return { ...data, ...view, routine };
    },
  };
  registerSoulheartRpc(ctx, rpcService, changeService, routineService);

  // Cordis may not have constructed the tools service yet while this plugin's
  // apply() is running. Register when the injected service scope is live;
  // looking it up immediately silently misses every tool.
  ctx.inject(['tools'], (scope) => {
    const tools = scope.tools ?? scope.get?.('tools');
    if (!tools || typeof tools.register !== 'function') return;
    const agentTools = createSoulheartAgentTools({ ctx, setupService, scheduleService, dailyService, routineService });
    const disposeTools = agentTools.register(tools);
    scope.effect(() => () => disposeTools(), 'soulheart.agent-tools');
  });

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The RPC registration is a Cordis effect owned by ctx.
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
