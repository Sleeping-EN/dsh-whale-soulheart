/**
 * Small durable ledger for already-applied setup/schedule plans.
 * Previews stay memory-only; history is separation from user state data.
 * Each plan service owns its own file so there is no cross-service write race.
 */
import fs from 'node:fs';
import path from 'node:path';

export const PLAN_HISTORY_VERSION = 1;
export const PLAN_HISTORY_MAX_RECORDS = 100;
export const PLAN_HISTORY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const PLAN_HISTORY_MAX_QUARANTINES = 5;
const PERSISTED_STATUSES = new Set(['applied', 'undone', 'undo-partial']);

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validPersistedPlan(plan) {
  return plainObject(plan)
    && typeof plan.planId === 'string' && plan.planId.length > 0
    && PERSISTED_STATUSES.has(plan.status)
    && typeof plan.createdAt === 'string' && !Number.isNaN(Date.parse(plan.createdAt))
    && typeof plan.targetPath === 'string' && plan.targetPath.length > 0
    && plainObject(plan.after);
}

export function createPlanHistory(filePath = null) {
  if (!filePath) {
    return { enabled: false, load: () => [], save: () => true, warning: () => null };
  }
  let warning = null;
  let blockedByLoad = false;

  function load() {
    warning = null;
    blockedByLoad = false;
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      warning = 'history-unreadable';
      blockedByLoad = true;
      return [];
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      warning = 'history-invalid-json';
      blockedByLoad = true;
      return [];
    }
    if (!plainObject(parsed) || parsed.version !== PLAN_HISTORY_VERSION) {
      warning = 'history-version-mismatch';
      blockedByLoad = true;
      return [];
    }
    if (!Array.isArray(parsed.plans)) {
      warning = 'history-invalid-shape';
      blockedByLoad = true;
      return [];
    }
    const valid = [];
    const ids = new Set();
    let invalid = false;
    for (const plan of parsed.plans) {
      if (!validPersistedPlan(plan) || ids.has(plan.planId)) { invalid = true; continue; }
      ids.add(plan.planId);
      valid.push(plan);
    }
    if (invalid) {
      warning = 'history-invalid-entry';
      blockedByLoad = true;
    }
    return valid;
  }

  function save(plans) {
    if (blockedByLoad) return false;
    const temp = `${filePath}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      const cutoff = Date.now() - PLAN_HISTORY_MAX_AGE_MS;
      const items = [...plans.values()]
        .filter((plan) => PERSISTED_STATUSES.has(plan.status))
        .filter((plan) => {
          const created = Date.parse(plan.createdAt);
          return Number.isFinite(created) && created >= cutoff;
        })
        .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
        .slice(-PLAN_HISTORY_MAX_RECORDS);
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

  function reset() {
    if (!blockedByLoad) return { ok: true, reset: false };
    const base = `${filePath}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
    let quarantinedPath = base;
    for (let attempt = 1; fs.existsSync(quarantinedPath); attempt += 1) {
      if (attempt > 100) return { ok: false, code: 'history-reset-failed' };
      quarantinedPath = `${base}-${attempt}`;
    }
    try {
      fs.renameSync(filePath, quarantinedPath);
    } catch {
      return { ok: false, code: 'history-reset-failed' };
    }
    const removedQuarantines = [];
    try {
      const directory = path.dirname(filePath);
      const prefix = `${path.basename(filePath)}.corrupt-`;
      const entries = fs.readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.startsWith(prefix))
        .map((entry) => {
          const fullPath = path.join(directory, entry.name);
          return { name: entry.name, fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs };
        })
        .sort((left, right) => right.mtimeMs - left.mtimeMs || right.name.localeCompare(left.name));
      for (const old of entries.slice(PLAN_HISTORY_MAX_QUARANTINES)) {
        try {
          fs.unlinkSync(old.fullPath);
          removedQuarantines.push(old.name);
        } catch { /* an old quarantine that cannot be removed is left in place */ }
      }
    } catch { /* quarantine pruning is best-effort and must not undo a successful rename */ }
    blockedByLoad = false;
    warning = null;
    return { ok: true, reset: true, quarantinedPath, removedQuarantines };
  }

  function clear() {
    if (blockedByLoad) return { ok: false, code: 'history-corrupt' };
    let removed = false;
    try {
      fs.unlinkSync(filePath);
      removed = true;
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        warning = 'history-clear-failed';
        return { ok: false, code: 'history-clear-failed' };
      }
    }
    warning = null;
    return { ok: true, cleared: removed };
  }

  return { enabled: true, load, save, reset, clear, warning: () => warning };
}
