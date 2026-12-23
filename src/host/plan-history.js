/**
 * Small durable ledger for already-applied setup/schedule/daily plans.
 * Previews stay memory-only; history is separated from user state data.
 * Each plan service owns its own file so there is no cross-service write race.
 *
 * Mutating operations run through `runExclusive`, which takes the same
 * per-file lock used for state writes. Inside that lock the ledger is read
 * fresh and a single plan record is upserted (never a whole instance's stale
 * Map). This keeps two live services from overwriting each other's history.
 *
 * Clearing keeps the published contract: the history file is unlinked and a
 * later clear reports `cleared:false`. A small, content-free clear epoch
 * marker survives that unlink so a late operation from a pre-clear ledger
 * cannot write old records back. Ordinary commits do not bump that epoch.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { withStateFileLock } from './state-file.js';

export const PLAN_HISTORY_VERSION = 1;
export const PLAN_HISTORY_CLEAR_EPOCH_VERSION = 1;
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

function clearEpochPath(filePath) {
  return `${filePath}.clear-epoch.json`;
}

const RESET_PENDING_VERSION = 1;

function resetPendingPath(filePath) {
  return `${filePath}.reset-pending.json`;
}

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function readResetPending(filePath) {
  let text;
  try {
    text = fs.readFileSync(resetPendingPath(filePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    return { broken: true, reason: 'unreadable' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { broken: true, reason: 'invalid-json' };
  }
  const name = path.basename(filePath);
  if (!plainObject(parsed)
    || parsed.version !== RESET_PENDING_VERSION
    || !Number.isInteger(parsed.nextEpoch) || parsed.nextEpoch < 0
    || typeof parsed.quarantineName !== 'string' || path.basename(parsed.quarantineName) !== parsed.quarantineName
    || !parsed.quarantineName.startsWith(`${name}.corrupt-`)
    || typeof parsed.originalSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(parsed.originalSha256)
    || !Number.isInteger(parsed.originalSize) || parsed.originalSize < 0) {
    return { broken: true, reason: 'invalid-shape' };
  }
  return parsed;
}

function pruneQuarantines(canonical) {
  const removed = [];
  try {
    const directory = path.dirname(canonical);
    const prefix = `${path.basename(canonical)}.corrupt-`;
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
        removed.push(old.name);
      } catch { /* an old quarantine that cannot be removed is left in place */ }
    }
  } catch { /* quarantine pruning is best-effort and must not undo a successful reset */ }
  return removed;
}

function writeAtomicSync(filePath, text) {
  const temp = `${filePath}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(temp, text, 'utf8');
    fs.renameSync(temp, filePath);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* no temp was created */ }
    throw error;
  }
}

/** A clear-epoch marker contains no user text: only a version and a number. */
function readClearEpoch(filePath) {
  let text;
  try {
    text = fs.readFileSync(clearEpochPath(filePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, epoch: 0 };
    return { ok: false, warning: 'history-epoch-unreadable' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, warning: 'history-epoch-invalid' };
  }
  if (!plainObject(parsed)
    || parsed.version !== PLAN_HISTORY_CLEAR_EPOCH_VERSION
    || !Number.isInteger(parsed.clearEpoch)
    || parsed.clearEpoch < 0) {
    return { ok: false, warning: 'history-epoch-invalid' };
  }
  return { ok: true, epoch: parsed.clearEpoch };
}

function writeClearEpoch(filePath, epoch) {
  writeAtomicSync(clearEpochPath(filePath), `${JSON.stringify({
    version: PLAN_HISTORY_CLEAR_EPOCH_VERSION,
    clearEpoch: epoch,
  }, null, 2)}\n`);
}

/**
 * Read the ledger without modifying closure warning state.
 * A valid file may have a different clearEpoch than the marker when a clear
 * was interrupted between bumping the marker and unlinking the old file.
 * Such a file is a stale generation and is ignored (not an error).
 */
function readLedgerState(filePath) {
  const pendingReset = readResetPending(filePath);
  if (pendingReset) {
    let markerEpoch = 0;
    const epochResult = readClearEpoch(filePath);
    if (epochResult.ok) markerEpoch = epochResult.epoch;
    return {
      warning: 'history-reset-incomplete', blocked: true, plans: [], epoch: markerEpoch,
      epochKnown: false, resetPending: true, pendingReset,
    };
  }
  const epochResult = readClearEpoch(filePath);
  if (!epochResult.ok) {
    return { warning: epochResult.warning, blocked: true, plans: [], epoch: 0, epochKnown: false };
  }
  const epoch = epochResult.epoch;

  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { warning: null, blocked: false, plans: [], epoch, epochKnown: true };
    return { warning: 'history-unreadable', blocked: true, plans: [], epoch, epochKnown: true };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { warning: 'history-invalid-json', blocked: true, plans: [], epoch, epochKnown: true };
  }
  if (!plainObject(parsed) || parsed.version !== PLAN_HISTORY_VERSION) {
    return { warning: 'history-version-mismatch', blocked: true, plans: [], epoch, epochKnown: true };
  }
  if (!Array.isArray(parsed.plans)) {
    return { warning: 'history-invalid-shape', blocked: true, plans: [], epoch, epochKnown: true };
  }

  const fileEpoch = parsed.clearEpoch === undefined ? 0 : parsed.clearEpoch;
  if (fileEpoch !== epoch) {
    return { warning: null, blocked: false, plans: [], epoch, epochKnown: true, stale: true };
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
    return { warning: 'history-invalid-entry', blocked: true, plans: valid, epoch, epochKnown: true };
  }
  return { warning: null, blocked: false, plans: valid, epoch, epochKnown: true };
}

function selectRetained(plans, nowMs = Date.now()) {
  const cutoff = nowMs - PLAN_HISTORY_MAX_AGE_MS;
  return [...plans]
    .filter((plan) => PERSISTED_STATUSES.has(plan.status))
    .filter((plan) => {
      const created = Date.parse(plan.createdAt);
      return Number.isFinite(created) && created >= cutoff;
    })
    .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
    .slice(-PLAN_HISTORY_MAX_RECORDS);
}

function writeLedgerFile(filePath, plans, epoch, nowMs = Date.now()) {
  try {
    const items = selectRetained(plans, nowMs);
    writeAtomicSync(filePath, `${JSON.stringify({
      version: PLAN_HISTORY_VERSION,
      clearEpoch: epoch,
      plans: items,
    }, null, 2)}\n`);
    return { ok: true, plans: items };
  } catch {
    return { ok: false, warning: 'history-write-failed' };
  }
}

function makeTransaction(state, targetPath, clockMs = Date.now) {
  const byId = new Map(state.plans.map((plan) => [plan.planId, plan]));
  return {
    enabled: true,
    blocked: state.blocked,
    epochKnown: state.epochKnown !== false,
    resetPending: state.resetPending === true,
    clearEpoch: state.epoch,
    get warning() { return state.warning; },
    get(planId) { return byId.get(planId); },
    all() { return [...byId.values()]; },
    persist(plan) {
      if (state.blocked) {
        // A readable-at-start ledger can become unreadable later (for
        // example a directory is placed at the history path). The old
        // writer reached write-failed in that case; report the attempt
        // consistently without overwriting the unreadable data.
        if (state.warning === 'history-unreadable') state.warning = 'history-write-failed';
        return { ok: false, persisted: false, status: 'blocked', warning: state.warning };
      }
      if (!validPersistedPlan(plan)) {
        state.warning = 'history-invalid-entry';
        return { ok: false, persisted: false, status: 'invalid-record', warning: state.warning };
      }
      byId.set(plan.planId, plan);
      const result = writeLedgerFile(targetPath, [...byId.values()], state.epoch, clockMs());
      if (!result.ok) {
        state.warning = result.warning;
        return { ok: false, persisted: false, status: 'failed', warning: result.warning };
      }
      state.wrote = true;
      state.warning = null;
      byId.clear();
      for (const item of result.plans) byId.set(item.planId, item);
      const persisted = byId.has(plan.planId);
      return { ok: true, persisted, status: persisted ? 'saved' : 'not-retained', warning: null };
    },
  };
}

export function createPlanHistory(filePath = null, { now = Date.now } = {}) {
  if (!filePath) {
    const disabled = {
      enabled: false,
      blocked: false,
      epochKnown: false,
      clearEpoch: 0,
      warning: null,
      get: () => undefined,
      all: () => [],
      persist: () => ({ ok: true, persisted: false, status: 'disabled', warning: null }),
    };
    return {
      enabled: false,
      load: () => [],
      loadDetailed: () => ({ warning: null, blocked: false, plans: [], epoch: 0, epochKnown: false }),
      warning: () => null,
      warningState: () => ({ readWarning: null, writeWarning: null, warning: null }),
      snapshot: () => ({ warning: null, blocked: false, plans: [], epoch: 0, epochKnown: false }),
      clear: async () => ({ ok: true, cleared: false }),
      reset: async () => ({ ok: true, reset: false }),
      runExclusive: async (task) => task(disabled),
    };
  }

  let readWarning = null;
  let writeWarning = null;
  const currentWarning = () => readWarning ?? writeWarning;
  const clockMs = () => {
    const value = now();
    if (value instanceof Date) return value.getTime();
    return typeof value === 'number' ? value : Date.parse(value);
  };

  function readAt(target = filePath) {
    const state = readLedgerState(target);
    return state;
  }

  function loadDetailed() {
    const state = readAt();
    readWarning = state.warning;
    return state;
  }

  function load() {
    return loadDetailed().plans;
  }

  function snapshot() {
    const state = readAt();
    readWarning = state.warning;
    return state;
  }

  async function runExclusive(task) {
    return await withStateFileLock(filePath, async (canonical) => {
      const state = readLedgerState(canonical);
      const tx = makeTransaction(state, canonical, clockMs);
      try {
        return await task(tx);
      } finally {
        if (state.warning === 'history-write-failed' || state.warning === 'history-invalid-entry') {
          writeWarning = state.warning;
        } else if (state.wrote === true) {
          writeWarning = null;
        }
        readWarning = readLedgerState(canonical).warning;
      }
    });
  }

  async function reset() {
    const outcome = await withStateFileLock(filePath, async (canonical) => {
      const state = readLedgerState(canonical);
      readWarning = state.warning;
      if (state.resetPending) {
        const pending = state.pendingReset;
        if (!pending || pending.broken) {
          writeWarning = 'history-reset-failed';
          return {
            ok: false, code: 'history-reset-failed', stage: 'pending-invalid',
            changedFiles: true, markerWritten: false, resetPending: true, warning: state.warning,
          };
        }
        const quarantinePath = path.join(path.dirname(canonical), pending.quarantineName);
        if (fs.existsSync(canonical)) {
          try {
            fs.renameSync(canonical, quarantinePath);
          } catch {
            writeWarning = 'history-reset-failed';
            return {
              ok: false, code: 'history-reset-failed', stage: 'quarantine-rename',
              changedFiles: true, markerWritten: false, quarantineRenamed: false, resetPending: true,
            };
          }
        }
        if (!fs.existsSync(quarantinePath)) {
          writeWarning = 'history-reset-failed';
          return {
            ok: false, code: 'history-reset-failed', stage: 'resume-verify',
            changedFiles: true, markerWritten: false, resetPending: true,
          };
        }
        let verified = false;
        try { verified = sha256File(quarantinePath) === pending.originalSha256; } catch { /* missing/unreadable */ }
        if (!verified) {
          writeWarning = 'history-reset-failed';
          return {
            ok: false, code: 'history-reset-failed', stage: 'resume-verify',
            changedFiles: true, markerWritten: false, resetPending: true,
          };
        }
        const marker = readClearEpoch(canonical);
        let markerWritten = false;
        if (!marker.ok || marker.epoch !== pending.nextEpoch) {
          try {
            writeClearEpoch(canonical, pending.nextEpoch);
            markerWritten = true;
          } catch {
            writeWarning = 'history-reset-failed';
            return {
              ok: false, code: 'history-reset-failed', stage: 'marker-write',
              changedFiles: true, markerWritten: false, quarantineRenamed: true, resetPending: true,
            };
          }
        }
        try {
          fs.unlinkSync(resetPendingPath(canonical));
        } catch {
          writeWarning = 'history-reset-failed';
          return {
            ok: false, code: 'history-reset-failed', stage: 'pending-cleanup',
            changedFiles: true, markerWritten, quarantineRenamed: true, resetPending: true,
            clearEpoch: pending.nextEpoch, quarantinedPath: quarantinePath,
          };
        }
        const removedQuarantines = pruneQuarantines(canonical);
        writeWarning = null;
        readWarning = null;
        return {
          ok: true, reset: true, resumed: true, quarantinedPath: quarantinePath, removedQuarantines,
          clearEpoch: pending.nextEpoch, changedFiles: true, markerWritten, quarantineRenamed: true,
        };
      }
      if (!state.epochKnown) {
        return {
          ok: false, code: 'history-epoch-unresolved', stage: 'preflight',
          changedFiles: false, markerWritten: false, quarantineRenamed: false, warning: state.warning,
        };
      }
      if (!state.blocked) return { ok: true, reset: false };

      let original;
      try {
        original = fs.readFileSync(canonical);
      } catch {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'read-original',
          changedFiles: false, markerWritten: false, quarantineRenamed: false,
        };
      }
      const nextEpoch = state.epoch + 1;
      const originalSha256 = createHash('sha256').update(original).digest('hex');
      const baseName = `${path.basename(canonical)}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
      let quarantineName = baseName;
      for (let attempt = 1; fs.existsSync(path.join(path.dirname(canonical), quarantineName)); attempt += 1) {
        if (attempt > 100) {
          writeWarning = 'history-reset-failed';
          return {
            ok: false, code: 'history-reset-failed', stage: 'quarantine-rename',
            changedFiles: false, markerWritten: false, quarantineRenamed: false,
          };
        }
        quarantineName = `${baseName}-${attempt}`;
      }
      const quarantinedPath = path.join(path.dirname(canonical), quarantineName);
      const pending = {
        version: RESET_PENDING_VERSION, nextEpoch, quarantineName,
        originalSha256, originalSize: original.length,
      };
      try {
        writeAtomicSync(resetPendingPath(canonical), `${JSON.stringify(pending, null, 2)}\n`);
      } catch {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'pending-write',
          changedFiles: false, markerWritten: false, quarantineRenamed: false,
        };
      }
      try {
        fs.renameSync(canonical, quarantinedPath);
      } catch {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'quarantine-rename',
          changedFiles: true, markerWritten: false, quarantineRenamed: false, resetPending: true, clearEpoch: state.epoch,
        };
      }
      let verified = false;
      try { verified = sha256File(quarantinedPath) === originalSha256; } catch { /* missing/unreadable */ }
      if (!verified) {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'verify-quarantine',
          changedFiles: true, markerWritten: false, quarantineRenamed: true, resetPending: true,
        };
      }
      try {
        writeClearEpoch(canonical, nextEpoch);
      } catch {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'marker-write',
          changedFiles: true, markerWritten: false, quarantineRenamed: true, resetPending: true, clearEpoch: state.epoch,
        };
      }
      try {
        fs.unlinkSync(resetPendingPath(canonical));
      } catch {
        writeWarning = 'history-reset-failed';
        return {
          ok: false, code: 'history-reset-failed', stage: 'pending-cleanup',
          changedFiles: true, markerWritten: true, quarantineRenamed: true, resetPending: true,
          clearEpoch: nextEpoch, quarantinedPath: quarantinedPath,
        };
      }
      const removedQuarantines = pruneQuarantines(canonical);
      writeWarning = null;
      readWarning = null;
      return {
        ok: true, reset: true, quarantinedPath, removedQuarantines, clearEpoch: nextEpoch,
        changedFiles: true, markerWritten: true, quarantineRenamed: true,
      };
    });
    return outcome;
  }

  async function clear() {
    const outcome = await withStateFileLock(filePath, async (canonical) => {
      const state = readLedgerState(canonical);
      readWarning = state.warning;
      if (state.resetPending) {
        return {
          ok: false, code: 'history-reset-incomplete', stage: 'preflight',
          changedFiles: false, markerWritten: false, resetPending: true, warning: state.warning,
        };
      }
      if (!state.epochKnown) {
        return {
          ok: false, code: 'history-epoch-unresolved', stage: 'preflight',
          changedFiles: false, markerWritten: false, warning: state.warning,
        };
      }
      if (state.blocked) {
        return {
          ok: false, code: 'history-corrupt', stage: 'preflight',
          changedFiles: false, markerWritten: false, warning: state.warning,
        };
      }
      const nextEpoch = state.epoch + 1;
      try {
        writeClearEpoch(canonical, nextEpoch);
      } catch {
        writeWarning = 'history-clear-failed';
        return {
          ok: false, code: 'history-clear-failed', stage: 'marker-write',
          changedFiles: false, markerWritten: false,
        };
      }
      let cleared = false;
      try {
        fs.unlinkSync(canonical);
        cleared = true;
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          writeWarning = 'history-clear-failed';
          return {
            ok: false, code: 'history-clear-failed', stage: 'unlink-history',
            changedFiles: true, markerWritten: true, historyFileRemoved: false, clearEpoch: nextEpoch,
          };
        }
      }
      writeWarning = null;
      readWarning = null;
      return {
        ok: true, cleared, clearEpoch: nextEpoch,
        changedFiles: true, markerWritten: true, historyFileRemoved: cleared,
      };
    });
    return outcome;
  }

  return {
    enabled: true, load, loadDetailed, snapshot,
    warning: currentWarning,
    warningState: () => ({ readWarning, writeWarning, warning: currentWarning() }),
    clear, reset, runExclusive,
  };
}
