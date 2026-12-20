import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createHash } from 'node:crypto';

const DEFAULT_LOCK_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_MS = 15;

/**
 * A per-file, Windows-only cross-process mutex implemented as a named-pipe
 * listener. The kernel releases the name when the owning process exits, so
 * there is no stale lock file to reap. It only coordinates cooperating
 * Soulheart writers that resolve to the same real path (including junctions
 * and directory symlinks). The file need not exist yet: the deepest existing
 * ancestor is resolved, then the missing suffix is appended. External editors
 * do not acquire it, and non-Windows platforms currently fall back to the
 * in-process queue only.
 */
export function canonicalStateFilePath(filePath) {
  const absolute = path.resolve(filePath);
  const missingSuffix = [];
  let probe = absolute;
  for (;;) {
    try {
      // This runs before the state lock is acquired. On Windows the native
      // realpath opens the target with libuv's CreateFileW share mode 0,
      // which temporarily blocks another writer's rename (EPERM). Node's JS
      // realpath uses lstat/readlink (with FILE_SHARE_DELETE) instead.
      const real = process.platform === 'win32'
        ? fs.realpathSync(probe)
        : fs.realpathSync.native(probe);
      return missingSuffix.length === 0 ? real : path.join(real, ...missingSuffix);
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error;
      const parent = path.dirname(probe);
      if (parent === probe) return absolute;
      missingSuffix.unshift(path.basename(probe));
      probe = parent;
    }
  }
}

export function stateLockPipeName(filePath) {
  const key = canonicalStateFilePath(filePath).toLowerCase();
  const digest = createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32);
  return `\\\\.\\pipe\\soulheart-state-${digest}`;
}

function listenPipe(pipeName) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.destroy());
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      server.on('error', () => {});
      resolve(server);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try {
      server.listen(pipeName);
    } catch (error) {
      server.removeListener('error', onError);
      server.removeListener('listening', onListening);
      reject(error);
    }
  });
}

export async function acquireStateWriteLock(filePath, options = {}) {
  if (process.platform !== 'win32') {
    return { ok: true, supported: false, release: async () => {} };
  }

  const timeoutMs = Number.isFinite(options.lockTimeoutMs)
    ? Math.max(0, options.lockTimeoutMs)
    : DEFAULT_LOCK_TIMEOUT_MS;
  const retryMs = Number.isFinite(options.lockRetryMs)
    ? Math.max(1, options.lockRetryMs)
    : DEFAULT_RETRY_MS;
  let pipeName;
  try {
    pipeName = stateLockPipeName(filePath);
  } catch (error) {
    return { ok: false, code: 'lock-failed', detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
  }
  const started = Date.now();

  for (;;) {
    try {
      const server = await listenPipe(pipeName);
      return {
        ok: true,
        supported: true,
        pipeName,
        release: () => new Promise((resolve) => server.close(() => resolve())),
      };
    } catch (error) {
      if (error?.code !== 'EADDRINUSE') {
        return { ok: false, code: 'lock-failed', detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
      }
      if (Date.now() - started >= timeoutMs) {
        return { ok: false, code: 'lock-timeout', detail: 'another Soulheart writer holds this state file' };
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
}
