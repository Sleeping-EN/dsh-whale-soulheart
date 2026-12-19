import fsp from 'node:fs/promises';
import { writeStateAtomically } from '../../src/host/state-file.js';

const [mode, file, expectedRevision, mood, readyFile, goFile] = process.argv.slice(2);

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
try {
  result = await writeStateAtomically(file, state, options);
} catch (error) {
  result = { ok: false, code: 'worker-crash', message: String(error), stack: error?.stack };
}

process.stdout.write(`${JSON.stringify(result)}\n`);
