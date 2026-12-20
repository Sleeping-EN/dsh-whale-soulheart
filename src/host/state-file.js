import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { parseStateText, validateStateObject } from '../core/state.js';
import { acquireStateWriteLock, canonicalStateFilePath } from './state-lock.js';
import {
  diagnosticEnabled, diagnosticLog, diagnosticFileSnapshot, diagnosticCaptureHandles,
} from './diagnostic-log.js';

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
  const diagnosticStartedAt = Date.now();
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
    if (!crossProcess.ok) {
      diagnosticLog('lock-wait-failed', {
        filePath: canonical, code: crossProcess.code, detail: crossProcess.detail,
        waitedMs: Date.now() - diagnosticStartedAt,
      });
      return { ok: false, code: crossProcess.code, detail: crossProcess.detail };
    }
    const diagnosticAcquiredAt = Date.now();
    diagnosticLog('lock-acquired', {
      filePath: canonical, pipeName: crossProcess.pipeName ?? null,
      waitedMs: diagnosticAcquiredAt - diagnosticStartedAt,
    });
    try {
      return await task(canonical);
    } finally {
      await crossProcess.release();
      diagnosticLog('lock-released', {
        filePath: canonical, heldMs: Date.now() - diagnosticAcquiredAt,
      });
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

async function restoreQuarantinedFile(originalPath, quarantinePath, movedText, ops) {
  // link() is an atomic create-if-absent: it refuses to overwrite a newer file
  // that an external writer may have created at the original path meanwhile.
  try {
    await ops.link(quarantinePath, originalPath);
  } catch (error) {
    if (errorCode(error) === 'EEXIST') {
      return { ok: false, code: 'quarantine-restore-conflict', quarantinePath };
    }
    return { ok: false, code: 'quarantine-restore-failed', detail: errorCode(error), quarantinePath };
  }
  try {
    const current = await ops.readFile(originalPath, 'utf8');
    if (contentRevision(current) !== contentRevision(movedText)) {
      return { ok: false, code: 'quarantine-restore-verify-failed', quarantinePath };
    }
  } catch (error) {
    return { ok: false, code: 'quarantine-restore-verify-failed', detail: errorCode(error), quarantinePath };
  }
  try {
    await ops.unlink(quarantinePath);
  } catch (error) {
    return { ok: false, code: 'quarantine-restore-cleanup-failed', detail: errorCode(error), quarantinePath };
  }
  return { ok: true };
}

/**
 * Host-internal rollback for the missing-source case. The target is first
 * atomically renamed to a fresh same-directory quarantine name; the content
 * check is performed on the moved file, not on the original path. This closes
 * the read-then-unlink window against external path replacement: a newer file
 * that appears is either moved to quarantine, detected by revision, and
 * restored with link() without overwriting, or left in quarantine and
 * reported. Never expose this via RPC or the public data-service object.
 *
 * Boundary: this is not an atomic compare-and-delete primitive. A process that
 * already holds an open writable handle to the quarantined file can still
 * change it after the check, and a process that keeps replacing the original
 * path may force the quarantine-preserve path. Those cases are reported, not
 * hidden.
 */
export async function removeStateFileForRollback(filePath, expectedRevision, options = {}) {
  if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) {
    return { ok: false, code: 'revision-required' };
  }
  const ops = {
    readFile: fsp.readFile, rename: fsp.rename, link: fsp.link, unlink: fsp.unlink,
    ...(options.ops ?? {}),
  };
  const random = options.random ?? (() => randomBytes(8).toString('hex'));
  return withStateFileLock(filePath, async (canonical) => {
    const quarantinePath = `${canonical}.rollback-quarantine-${process.pid}-${random()}`;
    try {
      await ops.rename(canonical, quarantinePath);
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return { ok: false, code: 'not-found' };
      return { ok: false, code: 'quarantine-failed', detail: errorCode(error) };
    }
    let movedText;
    try {
      movedText = await ops.readFile(quarantinePath, 'utf8');
    } catch (error) {
      return { ok: false, code: 'quarantine-read-failed', detail: errorCode(error), quarantinePath };
    }
    if (contentRevision(movedText) !== expectedRevision) {
      const restored = await restoreQuarantinedFile(canonical, quarantinePath, movedText, ops);
      if (restored.ok) return { ok: false, code: 'revision-conflict', externalFileRestored: true };
      return restored;
    }
    try {
      await ops.unlink(quarantinePath);
    } catch (error) {
      // The original path is already absent; the created file is only in
      // quarantine. Do not report a failure that might prompt a retry which
      // could confuse the next writer. The caller verifies the original path
      // and gets cleanupPending + quarantinePath.
      return { ok: true, cleanupPending: true, detail: errorCode(error), quarantinePath };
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
  let renameFailed = false;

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
      if (handle) await handle.close().catch((closeError) => {
        diagnosticLog('temp-close-failed', {
          sourcePath: tempPath,
          error: {
            name: closeError?.name ?? null,
            code: closeError?.code ?? null,
            errno: closeError?.errno ?? null,
            syscall: closeError?.syscall ?? null,
            message: closeError?.message ?? String(closeError),
          },
        });
      });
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

    if (diagnosticEnabled()) {
      diagnosticLog('rename-attempt', {
        sourcePath: tempPath, targetPath: absolute,
        sourceSnapshot: diagnosticFileSnapshot(tempPath),
        targetSnapshot: diagnosticFileSnapshot(absolute),
        expectedRevision: options.expectedRevision ?? null,
        currentRevision,
        beforeReplaceRevision,
        backupPath, backupCreated,
      });
    }
    try {
      await ops.rename(tempPath, absolute);
      tempCreated = false;
      diagnosticLog('rename-ok', { sourcePath: tempPath, targetPath: absolute });
    } catch (error) {
      renameFailed = true;
      if (diagnosticEnabled()) {
        let targetAfter = null;
        try {
          const afterText = fs.readFileSync(absolute, 'utf8');
          targetAfter = {
            targetRevisionAfter: contentRevision(afterText),
            targetMatchesNext: contentRevision(afterText) === contentRevision(nextText),
            targetMatchesBeforeReplace: contentRevision(afterText) === beforeReplaceRevision,
          };
        } catch (readError) {
          targetAfter = { targetReadError: typeof readError?.code === 'string' ? readError.code : 'UNKNOWN' };
        }
        diagnosticLog('rename-failed', {
          error: {
            name: error?.name ?? null,
            code: error?.code ?? null,
            errno: error?.errno ?? null,
            syscall: error?.syscall ?? null,
            path: error?.path ?? null,
            dest: error?.dest ?? null,
            message: error?.message ?? String(error),
          },
          sourcePath: tempPath,
          targetPath: absolute,
          sourceSnapshotAfter: diagnosticFileSnapshot(tempPath),
          targetSnapshotAfter: diagnosticFileSnapshot(absolute),
          ...targetAfter,
          expectedRevision: options.expectedRevision ?? null,
          currentRevision,
          beforeReplaceRevision,
          backupPath, backupCreated, tempCreated,
        });
        diagnosticCaptureHandles([
          ['temp', tempPath],
          ['target', absolute],
        ]);
      }
      return { ok: false, code: 'rename-failed', detail: errorCode(error) };
    }

    return {
      ok: true,
      backupPath: backupCreated ? backupPath : null,
      bytesWritten: Buffer.byteLength(nextText),
      revision: contentRevision(nextText),
    };
  } finally {
    if (tempCreated) {
      await unlinkQuietly(ops, tempPath);
      if (renameFailed) {
        diagnosticLog('temp-cleanup-after-rename-failed', {
          sourcePath: tempPath, targetPath: absolute,
          sourceSnapshotAfterCleanup: diagnosticFileSnapshot(tempPath),
          targetSnapshotAfterCleanup: diagnosticFileSnapshot(absolute),
        });
      }
    }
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
