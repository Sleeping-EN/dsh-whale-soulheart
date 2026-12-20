import fsp from 'node:fs/promises';
import { writeStateAtomically } from '../../src/host/state-file.js';
import { diagnosticLog } from '../../src/host/diagnostic-log.js';

const [mode, file, expectedRevision, mood, readyFile, goFile] = process.argv.slice(2);
process.env.SOULHEART_DIAGNOSTIC_WRITER = mood;

async function exists(target) {
  try { await fsp.access(target); return true; } catch { return false; }
}

async function waitFor(target) {
  while (!(await exists(target))) await new Promise((resolve) => setTimeout(resolve, 5));
}

const state = {
  date: '2026-01-01',
  sleep_at: '23:00',
  wake_at: '07:00',
  last_speak: '2026-01-01T08:00:00Z',
  mood,
};

const options = { expectedRevision };
if (process.env.SOULHEART_LOCK_TIMEOUT_MS) options.lockTimeoutMs = Number(process.env.SOULHEART_LOCK_TIMEOUT_MS);
if (process.env.SOULHEART_LOCK_RETRY_MS) options.lockRetryMs = Number(process.env.SOULHEART_LOCK_RETRY_MS);

if (mode === 'hold-at-open') {
  options.ops = {
    open: async (...args) => {
      const handle = await fsp.open(...args);
      await fsp.writeFile(readyFile, 'ready', 'utf8');
      await waitFor(goFile);
      return handle;
    },
  };
}

if (mode === 'barrier') {
  await fsp.writeFile(readyFile, 'ready', 'utf8');
  await waitFor(goFile);
}

let result;
diagnosticLog('worker-start', { mode, file, expectedRevision });
try {
  result = await writeStateAtomically(file, state, options);
} catch (error) {
  diagnosticLog('worker-crash', { message: String(error), stack: error?.stack ?? null });
  result = { ok: false, code: 'worker-crash', message: String(error), stack: error?.stack };
}

diagnosticLog('worker-result', {
  ok: result?.ok === true,
  code: result?.code ?? null,
  backupPath: result?.backupPath ?? null,
  bytesWritten: result?.bytesWritten ?? null,
  revision: result?.revision ?? null,
});
process.stdout.write(`${JSON.stringify(result)}\n`);
