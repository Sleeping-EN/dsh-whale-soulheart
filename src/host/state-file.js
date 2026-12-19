import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { parseStateText, validateStateObject } from '../core/state.js';
import { acquireStateWriteLock, canonicalStateFilePath } from './state-lock.js';

/**
 * Per-path write queue plus a Windows named-pipe kernel mutex. Cooperative
 * Soulheart writers using the same canonical path (realpath, including
 * junctions and directory symlinks) are serialized across processes on
 * Windows. Programs that edit files without taking this lock (and other
 * platforms, which currently only have the in-process queue) are still
 * outside the lock; optimistic revision checks remain in place.
 */
const writeQueues = new Map();

export async function withStateFileLock(filePath, task, options = {}) {
  let canonical;
  try {
    canonical = canonicalStateFilePath(filePath);
  } catch (error) {
    return { ok: false, code: 'lock-failed', detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
  }
  const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical;
  const previous = writeQueues.get(key) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.then(() => gate, () => gate);
  writeQueues.set(key, tail);

  await previous.catch(() => {});
  try {
    // Resolve the alias once, then use that exact canonical target for both
    // the named pipe and the file operations. A junction retargeted after
    // this point cannot silently move the write to a different target.
    const crossProcess = await acquireStateWriteLock(canonical, options);
    if (!crossProcess.ok) return { ok: false, code: crossProcess.code, detail: crossProcess.detail };
    try {
      return await task(canonical);
    } finally {
      await crossProcess.release();
    }
  } finally {
    release();
    if (writeQueues.get(key) === tail) writeQueues.delete(key);
  }
}

function defaults() {
  return {
    readFile: fsp.readFile,
    copyFile: fsp.copyFile,
    open: fsp.open,
    rename: fsp.rename,
    unlink: fsp.unlink,
  };
}

function errorCode(error) {
  return error && typeof error === 'object' && typeof error.code === 'string'
    ? error.code
    : 'UNKNOWN';
}

async function unlinkQuietly(ops, filePath) {
  try {
    await ops.unlink(filePath);
  } catch {
    // The temporary file may not exist or may already be removed.
  }
}

function formatJson(state) {
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function contentRevision(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Validate, write to a same-directory temporary file, back up the previous
 * file, sync, and rename. The original file is never opened for writing.
 * Public writers acquire the in-process queue; internal callers use the
 * unlocked text writer while they already hold it.
 */
export async function writeStateAtomically(filePath, nextState, options = {}) {
  const check = validateStateObject(nextState);
  if (!check.ok) return { ok: false, code: 'invalid-state', issues: check.issues };
  return withStateFileLock(filePath, (canonical) => writeStateTextAtomicallyUnlocked(canonical, formatJson(nextState), options), options);
}

export async function writeStateTextAtomically(filePath, text, options = {}) {
  const parsed = parseStateText(text);
  if (parsed.status !== 'ok') return { ok: false, code: 'invalid-state', issues: parsed.issues ?? [] };
  return withStateFileLock(filePath, (canonical) => writeStateTextAtomicallyUnlocked(canonical, text, options), options);
}

/**
 * Host-internal rollback only. Restore may be replacing an invalid/unreadable
 * old document, so the bytes of the pre-restore state cannot be required to
 * pass the normal state validator. Never expose this as an RPC/RPC payload
 * path: callers must supply text read from a backup created by the very write
 * being rolled back, with that write's expectedRevision.
 */
export async function writeStateTextAtomicallyForRollback(filePath, text, options = {}) {
  return withStateFileLock(filePath, (canonical) => writeStateTextAtomicallyUnlocked(canonical, text, options), options);
}

/**
 * Host-internal rollback for the missing-source case. Delete only the file
 * created by the write being rolled back, under the same per-path lock, and
 * only while it still has that write's exact revision. Never expose this via
 * RPC or the public data-service object.
 */
export async function removeStateFileForRollback(filePath, expectedRevision, options = {}) {
  if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) {
    return { ok: false, code: 'revision-required' };
  }
  const ops = { readFile: fsp.readFile, unlink: fsp.unlink, ...(options.ops ?? {}) };
  return withStateFileLock(filePath, async (canonical) => {
    let text;
    try {
      text = await ops.readFile(canonical, 'utf8');
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return { ok: false, code: 'not-found' };
      return { ok: false, code: 'read-failed', detail: errorCode(error) };
    }
    if (contentRevision(text) !== expectedRevision) {
      return { ok: false, code: 'revision-conflict' };
    }
    try {
      await ops.unlink(canonical);
    } catch (error) {
      return { ok: false, code: 'delete-failed', detail: errorCode(error) };
    }
    return { ok: true };
  }, options);
}

async function writeStateTextAtomicallyUnlocked(filePath, nextText, options = {}) {
  const ops = { ...defaults(), ...(options.ops ?? {}) };
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? (() => randomBytes(4).toString('hex'));
  // The caller holds the lock for this already-canonical target. Do not
  // re-resolve aliases here: one resolution for the whole locked operation.
  const absolute = filePath;
  const directory = path.dirname(absolute);
  const suffix = `${process.pid}-${random()}`;
  const tempPath = path.join(directory, `.${path.basename(absolute)}.tmp-${suffix}`);
  const backupPath = `${absolute}.bak-${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${random()}`;
  let backupCreated = false;
  let tempCreated = false;

  try {
    let current = null;
    try {
      current = await ops.readFile(absolute, 'utf8');
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') {
        return { ok: false, code: 'read-failed', detail: errorCode(error) };
      }
    }

    const currentRevision = current === null ? null : contentRevision(current);
    const expectedCurrentRevision = options.expectedRevision !== undefined ? options.expectedRevision : currentRevision;
    if (options.expectedRevision !== undefined) {
      const expected = options.expectedRevision;
      const conflict = expected === null ? current !== null : expected !== currentRevision;
      if (conflict) {
        return { ok: false, code: 'revision-conflict', currentRevision };
      }
    }

    if (current !== null) {
      try {
        await ops.copyFile(absolute, backupPath, fs.constants.COPYFILE_EXCL);
        backupCreated = true;
      } catch (error) {
        return { ok: false, code: 'backup-failed', detail: errorCode(error) };
      }
    }

    let handle;
    try {
      handle = await ops.open(tempPath, 'wx');
      tempCreated = true;
      await handle.writeFile(nextText, 'utf8');
      await handle.sync();
    } catch (error) {
      return { ok: false, code: 'write-failed', detail: errorCode(error) };
    } finally {
      if (handle) await handle.close().catch(() => {});
    }

    // Re-read the target after the temporary file is fully written but before
    // replacing it. This still cannot stop an external program that ignores
    // the Soulheart lock from editing between this check and rename.
    let beforeReplace = null;
    try {
      beforeReplace = await ops.readFile(absolute, 'utf8');
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') {
        return { ok: false, code: 'read-failed', detail: errorCode(error) };
      }
    }
    const beforeReplaceRevision = beforeReplace === null ? null : contentRevision(beforeReplace);
    const changedBeforeReplace = expectedCurrentRevision === null
      ? beforeReplace !== null
      : expectedCurrentRevision !== beforeReplaceRevision;
    if (changedBeforeReplace) {
      return { ok: false, code: 'revision-conflict', currentRevision: beforeReplaceRevision, stage: 'before-replace' };
    }

    try {
      await ops.rename(tempPath, absolute);
      tempCreated = false;
    } catch (error) {
      return { ok: false, code: 'rename-failed', detail: errorCode(error) };
    }

    return {
      ok: true,
      backupPath: backupCreated ? backupPath : null,
      bytesWritten: Buffer.byteLength(nextText),
      revision: contentRevision(nextText),
    };
  } finally {
    if (tempCreated) await unlinkQuietly(ops, tempPath);
  }
}

/**
 * Serialized read-modify-write helper used by tests. The Dashboard RPC uses
 * the narrower, explicitly confirmed operations in data-service.js.
 */
export async function updateStateAtomically(filePath, update, options = {}) {
  return withStateFileLock(filePath, async (canonical) => {
    const ops = { ...defaults(), ...(options.ops ?? {}) };
    let text;
    try {
      text = await ops.readFile(canonical, 'utf8');
    } catch (error) {
      return { ok: false, code: 'read-failed', detail: errorCode(error) };
    }

    let current;
    try {
      current = JSON.parse(text);
    } catch {
      return { ok: false, code: 'invalid-json' };
    }
    const initial = validateStateObject(current);
    if (!initial.ok) {
      return { ok: false, code: initial.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-state', issues: initial.issues };
    }

    let next;
    try {
      next = await update(current, options);
    } catch {
      return { ok: false, code: 'update-failed' };
    }
    const check = validateStateObject(next);
    if (!check.ok) return { ok: false, code: 'invalid-state', issues: check.issues };
    return writeStateTextAtomicallyUnlocked(canonical, formatJson(next), options);
  }, options);
}
