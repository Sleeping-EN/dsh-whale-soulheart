import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { parseStateText, validateStateObject } from '../core/state.js';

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
 * Public writers acquire the in-process queue; internal callers use the
 * unlocked text writer while they already hold it.
 */
export async function writeStateAtomically(filePath, nextState, options = {}) {
  const check = validateStateObject(nextState);
  if (!check.ok) return { ok: false, code: 'invalid-state', issues: check.issues };
  return withStateFileLock(filePath, () => writeStateTextAtomicallyUnlocked(filePath, formatJson(nextState), options));
}

export async function writeStateTextAtomically(filePath, text, options = {}) {
  const parsed = parseStateText(text);
  if (parsed.status !== 'ok') return { ok: false, code: 'invalid-state', issues: parsed.issues ?? [] };
  return withStateFileLock(filePath, () => writeStateTextAtomicallyUnlocked(filePath, text, options));
}

async function writeStateTextAtomicallyUnlocked(filePath, nextText, options = {}) {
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

    // Narrow the unprotected interval as much as the filesystem API allows:
    // re-read the target after the temporary file is fully written but before
    // replacing it. This still cannot eliminate the final check-to-rename race.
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
    const check = validateStateObject(next);
    if (!check.ok) return { ok: false, code: 'invalid-state', issues: check.issues };
    return writeStateTextAtomicallyUnlocked(filePath, formatJson(next), options);
  });
}
