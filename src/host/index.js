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
import { createSoulheartAgentTools } from './agent-tools.js';

export const name = 'soulheart-prototype';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageMetadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));

export function apply(ctx) {
  const env = process.env;
  const settingsPath = defaultSettingsPath({ env });
  const stateService = createStateService({ ctx, packageRoot, env, settingsPath });
  const dataService = createDataService({ ctx, packageRoot, packageMetadata, env, settingsPath, stateService });
  registerSoulheartRpc(ctx, dataService);

  const setupService = createSetupPlanService({ dataService });
  const scheduleService = createSchedulePlanService({ dataService });
  let tools;
  try {
    tools = ctx.get?.('tools');
  } catch {
    tools = undefined;
  }
  if (tools && typeof tools.register === 'function') {
    const agentTools = createSoulheartAgentTools({ ctx, setupService, scheduleService });
    const disposeTools = agentTools.register(tools);
    ctx.effect(() => () => disposeTools(), 'soulheart.agent-tools');
  }

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The RPC registration is a Cordis effect owned by ctx.
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
