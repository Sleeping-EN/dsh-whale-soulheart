/**
 * C mood ledger file primitives.
 *
 * The lock covers the whole read -> revision check -> validate -> backup ->
 * temp write -> recheck -> atomic rename -> readback chain. C uses its own
 * schema, so the rhythm.json validator/atomic writer must not be substituted.
 * The cross-platform lock file here complements the existing per-path queue and
 * Windows named-pipe lock used by withStateFileLock.
 */
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { contentRevision, withStateFileLock } from './state-file.js';
import { canonicalStateFilePath } from './state-lock.js';
import {
  C_MOOD_SCHEMA_VERSION,
  C_USER_LEDGER_KIND,
  C_AGENT_LEDGER_KIND,
  validateUserLedger,
  validateAgentLedger,
} from '../core/c-mood.js';

const LOCK_TIMEOUT_MS = 5000;
const LOCK_RETRY_MS = 25;
export const C_MOOD_OWNER_ID = /^fish_[a-f0-9]{16,32}$/;

function errorCode(error) {
  return error && typeof error === 'object' && typeof error.code === 'string' ? error.code : 'UNKNOWN';
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function staleLock(lockPath, raw) {
  let owner = null;
  try { owner = JSON.parse(raw); } catch { owner = null; }
  if (owner && owner.pid === process.pid) return false;
  if (owner && Number.isInteger(owner.pid)) return !pidAlive(owner.pid);
  try {
    const info = await fsp.stat(lockPath);
    return Date.now() - info.mtimeMs > 2000;
  } catch {
    return true;
  }
}

/**
 * Cross-platform cooperative file mutex. O_EXCL file creation makes exactly
 * one process the holder; a dead owner's lock is moved aside before removal so
 * two reclaimers cannot both delete a fresh lock. The canonical file lock name
 * is supplied by the caller (already resolved once for the whole operation).
 */
export async function withCMoodLock(filePath, task, options = {}) {
  return withStateFileLock(filePath, async (canonical) => {
    const lockPath = `${canonical}.c-lock`;
    const timeoutMs = Number.isFinite(options.lockTimeoutMs) ? Math.max(0, options.lockTimeoutMs) : LOCK_TIMEOUT_MS;
    const retryMs = Number.isFinite(options.lockRetryMs) ? Math.max(1, options.lockRetryMs) : LOCK_RETRY_MS;
    const token = randomBytes(12).toString('hex');
    const started = Date.now();
    let acquired = false;
    while (!acquired) {
      let handle;
      try {
        handle = await fsp.open(lockPath, 'wx');
        await handle.writeFile(JSON.stringify({ pid: process.pid, token, at: Date.now() }) + '\n', 'utf8');
        await handle.sync();
        acquired = true;
      } catch (error) {
        if (error?.code === 'ENOENT') {
          try { await fsp.mkdir(path.dirname(canonical), { recursive: true }); } catch {}
        } else if (error?.code !== 'EEXIST') {
          return { ok: false, code: 'mood-lock-failed', detail: errorCode(error) };
        }
      } finally {
        if (handle) await handle.close().catch(() => {});
      }
      if (acquired) break;
      let raw = '';
      try { raw = await fsp.readFile(lockPath, 'utf8'); } catch {}
      if (raw && await staleLock(lockPath, raw)) {
        const stalePath = `${lockPath}.stale-${process.pid}-${randomBytes(5).toString('hex')}`;
        try {
          await fsp.rename(lockPath, stalePath);
          await fsp.unlink(stalePath).catch(() => {});
          continue;
        } catch {}
      }
      if (Date.now() - started >= timeoutMs) return { ok: false, code: 'mood-lock-timeout' };
      await sleep(retryMs);
    }
    try {
      return await task(canonical);
    } finally {
      try {
        const raw = await fsp.readFile(lockPath, 'utf8');
        let owner = null;
        try { owner = JSON.parse(raw); } catch {}
        if (owner?.token === token) await fsp.unlink(lockPath).catch(() => {});
      } catch {}
    }
  }, options);
}

export function cMoodLedgerPaths(dataRoot, workspace, ownerId = null) {
  if (!workspace || typeof workspace.id !== 'string' || !/^ws_[a-f0-9]{32}$/.test(workspace.id)) {
    throw new Error('invalid C mood workspace identity');
  }
  const base = path.join(path.resolve(dataRoot), workspace.id);
  const legacyAgent = path.join(base, 'c-agent-state.json');
  if (ownerId !== null && ownerId !== undefined) {
    if (typeof ownerId !== 'string' || !C_MOOD_OWNER_ID.test(ownerId)) {
      throw new Error('invalid C mood owner identity');
    }
    const dir = path.join(base, 'agents', ownerId);
    return {
      dir,
      user: path.join(base, 'c-user-mood.json'),
      agent: path.join(dir, 'c-agent-state.json'),
      legacyAgent,
    };
  }
  const dir = base;
  return {
    dir,
    user: path.join(dir, 'c-user-mood.json'),
    agent: legacyAgent,
    legacyAgent,
  };
}

function validatorFor(kind) {
  return kind === 'user' ? validateUserLedger : validateAgentLedger;
}

export async function readCMoodLedger(filePath, kind, workspace = null, ownerId = null) {
  let text;
  try {
    text = await fsp.readFile(filePath, 'utf8');
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return { status: 'missing', filePath, revision: null, text: null, value: null };
    return { status: 'unreadable', filePath, revision: null, text: null, code };
  }
  const revision = contentRevision(text);
  let value;
  try { value = JSON.parse(text); } catch { return { status: 'invalid-json', filePath, revision, text, value: null }; }
  if (value && typeof value === 'object' && !Array.isArray(value) && value.schema_version !== C_MOOD_SCHEMA_VERSION) {
    return { status: 'incompatible-version', filePath, revision, text, value: null };
  }
  if (workspace && value && typeof value === 'object' && value.workspace
    && (value.workspace.id !== workspace.id || value.workspace.root !== workspace.root)) {
    return { status: 'workspace-mismatch', filePath, revision, text, value: null };
  }
  const check = validatorFor(kind)(value, workspace, ownerId);
  if (!check.ok) {
    return { status: check.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-ledger', filePath, revision, text, value: null, issues: check.issues };
  }
  return { status: 'ok', filePath, revision, text, value };
}

export function formatCMoodLedger(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

export async function listCMoodBackups(filePath) {
  const dir = path.dirname(filePath);
  const prefix = path.basename(filePath) + '.bak-';
  let names;
  try { names = await fsp.readdir(dir); } catch (error) {
    if (errorCode(error) === 'ENOENT') return [];
    throw error;
  }
  const out = [];
  for (const name of names.filter((n) => n.startsWith(prefix))) {
    try {
      const stat = await fsp.stat(path.join(dir, name));
      if (stat.isFile()) out.push({ name, size: stat.size, mtimeMs: stat.mtimeMs });
    } catch {}
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
  return out;
}

/**
 * Commit one validated mutation. `mutate(currentOrNull)` runs inside the lock
 * and must return `{ok:true, value}`. Missing base must be spelled exactly as
 * `expectedRevision: null`.
 */
export async function commitCMoodLedger({ filePath, kind, workspace, expectedRevision, mutate, ownerId = null, now = () => Date.now(), random = () => randomBytes(5).toString('hex') }) {
  try { await fsp.mkdir(path.dirname(filePath), { recursive: true }); } catch (error) {
    return { ok: false, code: 'mkdir-failed', detail: errorCode(error) };
  }
  return withCMoodLock(filePath, async (canonical) => {
    const current = await readCMoodLedger(canonical, kind, workspace, ownerId);
    if (current.status === 'unreadable') return { ok: false, code: 'read-failed', detail: current.code };
    if (current.status !== 'ok' && current.status !== 'missing') {
      return { ok: false, code: current.status === 'invalid-ledger' ? 'ledger-invalid' : current.status, issues: current.issues ?? [] };
    }
    if ((current.status === 'missing' ? null : current.revision) !== expectedRevision) {
      return { ok: false, code: 'revision-conflict', currentRevision: current.status === 'missing' ? null : current.revision };
    }
    let next;
    try { next = await mutate(current.status === 'ok' ? current.value : null); }
    catch { return { ok: false, code: 'mutation-failed' }; }
    if (!next || next.ok !== true) return next ?? { ok: false, code: 'mutation-failed' };
    const check = validatorFor(kind)(next.value, workspace, ownerId);
    if (!check.ok) return { ok: false, code: 'invalid-ledger', issues: check.issues };
    const nextText = formatCMoodLedger(next.value);
    if (current.revision === contentRevision(nextText)) return { ok: false, code: 'no-change' };

    let backupPath = null;
    let tempPath = null;
    let tempCreated = false;
    try {
      if (current.status === 'ok') {
        backupPath = `${canonical}.bak-${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${random()}`;
        try { await fsp.copyFile(canonical, backupPath, fs.constants.COPYFILE_EXCL); }
        catch (error) { return { ok: false, code: 'backup-failed', detail: errorCode(error) }; }
      }
      tempPath = path.join(path.dirname(canonical), `.${path.basename(canonical)}.tmp-${process.pid}-${random()}`);
      let handle;
      try {
        handle = await fsp.open(tempPath, 'wx');
        tempCreated = true;
        await handle.writeFile(nextText, 'utf8');
        await handle.sync();
      } catch (error) {
        return { ok: false, code: 'write-failed', detail: errorCode(error), backupPath };
      } finally {
        if (handle) await handle.close().catch(() => {});
      }

      // Re-read before replacing. Other cooperative C writers are excluded by
      // the lock; this still detects an uncooperative external edit.
      const latest = await readCMoodLedger(canonical, kind, workspace, ownerId);
      const latestRevision = latest.status === 'missing' ? null : latest.revision;
      if (latestRevision !== expectedRevision) {
        return { ok: false, code: 'revision-conflict', currentRevision: latestRevision, stage: 'before-replace', backupPath };
      }
      try { await fsp.rename(tempPath, canonical); tempCreated = false; }
      catch (error) { return { ok: false, code: 'rename-failed', detail: errorCode(error), backupPath }; }
      const readback = await readCMoodLedger(canonical, kind, workspace, ownerId);
      if (readback.status !== 'ok' || readback.revision !== contentRevision(nextText)) {
        return { ok: false, code: 'verify-failed', revision: readback.revision ?? null, backupPath };
      }
      return { ok: true, value: next.value, revision: readback.revision, backupPath };
    } finally {
      if (tempCreated && tempPath) await fsp.unlink(tempPath).catch(() => {});
    }
  }, { lockTimeoutMs: 5000 });
}

export async function readCMoodBackup(filePath, kind, workspace, backupName, ownerId = null) {
  if (typeof backupName !== 'string' || backupName.length === 0 || path.basename(backupName) !== backupName
    || !backupName.startsWith(path.basename(filePath) + '.bak-')) {
    return { status: 'invalid-backup-name', value: null };
  }
  const backupPath = path.join(path.dirname(filePath), backupName);
  const read = await readCMoodLedger(backupPath, kind, workspace, ownerId);
  return read;
}
