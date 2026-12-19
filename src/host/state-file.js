import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { validateStateObject } from '../core/state.js';

/**
 * In-process write queue. It only serializes code that calls this module; it
 * cannot stop generic DSH file tools or another process from writing the same
 * file. That boundary is intentional and documented for the prototype.
 */
const writeQueues = new Map();

export async function withStateFileLock(filePath, task) {
  const resolved = path.resolve(filePath);
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  const previous = writeQueues.get(key) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.then(() => gate, () => gate);
  writeQueues.set(key, tail);

  await previous.catch(() => {});
  try {
    return await task();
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
 * `writeStateAtomically` acquires the in-process queue; internal callers use
 * `writeStateAtomicallyUnlocked` while they already hold it.
 */
export async function writeStateAtomically(filePath, nextState, options = {}) {
  return withStateFileLock(filePath, () => writeStateAtomicallyUnlocked(filePath, nextState, options));
}

async function writeStateAtomicallyUnlocked(filePath, nextState, options = {}) {
  const check = validateStateObject(nextState);
  if (!check.ok) return { ok: false, code: 'invalid-state', issues: check.issues };

  const ops = { ...defaults(), ...(options.ops ?? {}) };
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? (() => randomBytes(4).toString('hex'));
  const absolute = path.resolve(filePath);
  const directory = path.dirname(absolute);
  const suffix = `${process.pid}-${random()}`;
  const tempPath = path.join(directory, `.${path.basename(absolute)}.tmp-${suffix}`);
  const backupPath = `${absolute}.bak-${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${random()}`;
  let backupCreated = false;
  let tempCreated = false;
  const nextText = formatJson(nextState);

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
 * Serialized read-modify-write used only by tests in this phase. No client
 * endpoint exposes it, so the real user's rhythm.json remains write-only in
 * future design, never from the current Dashboard.
 */
export async function updateStateAtomically(filePath, update, options = {}) {
  return withStateFileLock(filePath, async () => {
    const ops = { ...defaults(), ...(options.ops ?? {}) };
    let text;
    try {
      text = await ops.readFile(filePath, 'utf8');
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
    return writeStateAtomicallyUnlocked(filePath, next, options);
  });
}
