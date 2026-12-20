/**
 * Small durable ledger for already-applied setup/schedule plans.
 * Previews stay memory-only; history is separation from user state data.
 * Each plan service owns its own file so there is no cross-service write race.
 */
import fs from 'node:fs';
import path from 'node:path';

export const PLAN_HISTORY_VERSION = 1;
const PERSISTED_STATUSES = new Set(['applied', 'undone', 'undo-partial']);

export function createPlanHistory(filePath = null) {
  if (!filePath) {
    return { enabled: false, load: () => [], save: () => true, warning: () => null };
  }
  let warning = null;

  function load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed?.version !== PLAN_HISTORY_VERSION || !Array.isArray(parsed.plans)) return [];
      return parsed.plans.filter((plan) => plan && typeof plan.planId === 'string' && PERSISTED_STATUSES.has(plan.status));
    } catch {
      return [];
    }
  }

  function save(plans) {
    const temp = `${filePath}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      const items = [...plans.values()].filter((plan) => PERSISTED_STATUSES.has(plan.status));
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(temp, `${JSON.stringify({ version: PLAN_HISTORY_VERSION, plans: items }, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, filePath);
      warning = null;
      return true;
    } catch {
      warning = 'history-write-failed';
      try { fs.unlinkSync(temp); } catch { /* no temp was created */ }
      return false;
    }
  }

  return { enabled: true, load, save, warning: () => warning };
}
