import fs from 'node:fs';
import path from 'node:path';

/**
 * Diagnostic-only JSONL writer used by the CI investigation branch.
 * When SOULHEART_DIAGNOSTIC_DIR is not set this is a no-op and does not
 * create a file or change any write behavior. Diagnostic write failures are
 * swallowed so they cannot alter production/test results.
 */
let logFile = null;
let dirReady = false;

function safePart(value) {
  return String(value ?? '').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80) || 'unknown';
}

export function diagnosticEnabled() {
  return Boolean(process.env.SOULHEART_DIAGNOSTIC_DIR
    || (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_WORKSPACE));
}

export function diagnosticLog(event, fields = {}) {
  const explicitDirectory = process.env.SOULHEART_DIAGNOSTIC_DIR;
  // On this diagnostics-only branch, CI runs via the existing main workflow
  // (which uploads ci-windows-*.log) can collect JSONL without changing that
  // workflow. The default is still off for local/normal use.
  const directory = explicitDirectory
    || (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_WORKSPACE ? process.env.GITHUB_WORKSPACE : null);
  if (!directory) return;
  try {
    if (!dirReady) {
      fs.mkdirSync(directory, { recursive: true });
      dirReady = true;
    }
    if (!logFile) {
      const writer = safePart(process.env.SOULHEART_DIAGNOSTIC_WRITER);
      const trial = safePart(process.env.SOULHEART_DIAGNOSTIC_TRIAL);
      const runnerOs = String(process.env.RUNNER_OS || 'unknown').toLowerCase();
      logFile = explicitDirectory
        ? path.join(directory, `worker-${process.pid}-${writer}-${trial}.jsonl`)
        : path.join(directory, `ci-${runnerOs}-diag-${process.pid}-${writer}-${trial}.log`);
    }
    const record = {
      event,
      timeMs: Date.now(),
      at: new Date().toISOString(),
      pid: process.pid,
      writer: process.env.SOULHEART_DIAGNOSTIC_WRITER ?? null,
      trial: process.env.SOULHEART_DIAGNOSTIC_TRIAL ?? null,
      ...fields,
    };
    fs.appendFileSync(logFile, `${JSON.stringify(record)}\n`, 'utf8');
  } catch {
    // Diagnostics must never change write or test behavior.
  }
}

export function diagnosticFileSnapshot(filePath) {
  try {
    const info = fs.statSync(filePath);
    return { exists: true, size: info.size, ino: info.ino, dev: info.dev, mtimeMs: info.mtimeMs };
  } catch (error) {
    return { exists: false, errorCode: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
  }
}
