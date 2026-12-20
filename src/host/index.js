/**
 * Soulheart prototype — Host half.
 *
 * Phase 1.5 adds a read-only state service and one package-private RPC read
 * endpoint. It still owns no tools, no schedule mutations, no Agent-scoped
 * prompt registrations and no memory storage. The actual data path and task
 * ownership rules live in state-service.js and core/heartbeat.js.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createStateService } from './state-service.js';
import { registerSoulheartRpc } from './rpc.js';
import { createDataService } from './data-service.js';
import { defaultSettingsPath } from './settings-store.js';

export const name = 'soulheart-prototype';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageMetadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));

export function apply(ctx) {
  const env = process.env;
  const settingsPath = defaultSettingsPath({ env });
  const stateService = createStateService({ ctx, packageRoot, env, settingsPath });
  const dataService = createDataService({ ctx, packageRoot, packageMetadata, env, settingsPath, stateService });
  registerSoulheartRpc(ctx, dataService);

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The RPC registration is a Cordis effect owned by ctx.
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
