import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { contentRevision } from '../src/host/state-file.js';

const worker = fileURLToPath(new URL('./helpers/atomic-write-worker.mjs', import.meta.url));

async function tempDir() {
  return await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-ipc-'));
}

function initialState(mood = 'initial') {
  return {
    date: '2026-01-01', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-01-01T08:00:00Z', mood,
  };
}

function runWorker(args) {
  const child = spawn(process.execPath, [worker, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const done = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      try { resolve({ code, stderr, result: JSON.parse(stdout.trim().split('\n').at(-1)) }); }
      catch (error) { reject(new Error(`worker exit ${code}: ${stderr}\n${stdout}\n${error}`)); }
    });
  });
  return { child, done };
}

async function waitForFile(file, timeoutMs = 5000) {
  const started = Date.now();
  while (!await fsp.access(file).then(() => true).catch(() => false)) {
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${path.basename(file)}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function backupsOf(dir, base) {
  return (await fsp.readdir(dir)).filter((name) => name.startsWith(`${base}.bak-`)).sort();
}

test('an external process write during temp preparation is detected before replacement', { timeout: 15000 }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    const original = JSON.stringify(initialState('original'));
    await fsp.writeFile(file, original, 'utf8');
    const ready = path.join(dir, 'ready');
    const go = path.join(dir, 'go');
    const a = runWorker(['hold-at-open', file, contentRevision(original), 'ours', ready, go]);
    await waitForFile(ready);
    const external = JSON.stringify(initialState('external-writer'));
    await fsp.writeFile(file, external, 'utf8');
    await fsp.writeFile(go, 'go', 'utf8');
    const done = await a.done;
    assert.equal(done.code, 0);
    assert.equal(done.result.ok, false);
    assert.equal(done.result.code, 'revision-conflict');
    assert.equal(done.result.stage, 'before-replace');
    assert.equal(await fsp.readFile(file, 'utf8'), external);
    for (const name of await backupsOf(dir, 'rhythm.json')) {
      assert.equal(await fsp.readFile(path.join(dir, name), 'utf8'), original);
    }
    assert.equal((await fsp.readdir(dir)).some((name) => name.includes('.tmp-')), false);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('two independent writer processes: a paused writer detects the winner without overwriting it', { timeout: 15000 }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    const original = JSON.stringify(initialState('original'));
    await fsp.writeFile(file, original, 'utf8');
    const ready = path.join(dir, 'ready-a');
    const go = path.join(dir, 'go-a');
    const a = runWorker(['hold-at-open', file, contentRevision(original), 'writer-A', ready, go]);
    await waitForFile(ready);

    const b = runWorker(['normal', file, contentRevision(original), 'writer-B']);
    const doneB = await b.done;
    assert.equal(doneB.code, 0);
    assert.equal(doneB.result.ok, true);
    const afterB = await fsp.readFile(file, 'utf8');
    assert.equal(JSON.parse(afterB).mood, 'writer-B');

    await fsp.writeFile(go, 'go', 'utf8');
    const doneA = await a.done;
    assert.equal(doneA.code, 0);
    assert.equal(doneA.result.ok, false);
    assert.equal(doneA.result.code, 'revision-conflict');
    assert.equal(doneA.result.stage, 'before-replace');
    assert.equal(await fsp.readFile(file, 'utf8'), afterB);
    const backups = await backupsOf(dir, 'rhythm.json');
    assert.ok(backups.length >= 1);
    for (const name of backups) {
      assert.equal(await fsp.readFile(path.join(dir, name), 'utf8'), original);
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('barrier-started writer processes can both report success — known unprotected window', { timeout: 45000 }, async (t) => {
  const counts = { bothOk: 0, oneOkOneError: 0, bothError: 0 };
  for (let trial = 0; trial < 8; trial += 1) {
    const dir = await tempDir();
    try {
      const file = path.join(dir, 'rhythm.json');
      const original = JSON.stringify(initialState('original'));
      await fsp.writeFile(file, original, 'utf8');
      const readyA = path.join(dir, 'ready-a');
      const readyB = path.join(dir, 'ready-b');
      const go = path.join(dir, 'go');
      const a = runWorker(['barrier', file, contentRevision(original), 'writer-A', readyA, go]);
      const b = runWorker(['barrier', file, contentRevision(original), 'writer-B', readyB, go]);
      await Promise.all([waitForFile(readyA), waitForFile(readyB)]);
      await fsp.writeFile(go, 'go', 'utf8');
      const [doneA, doneB] = await Promise.all([a.done, b.done]);
      assert.equal(doneA.code, 0);
      assert.equal(doneB.code, 0);
      for (const result of [doneA.result, doneB.result]) {
        assert.ok(result.ok === true || ['revision-conflict', 'rename-failed'].includes(result.code), JSON.stringify(result));
      }
      if (doneA.result.ok && doneB.result.ok) counts.bothOk += 1;
      else if (!doneA.result.ok && !doneB.result.ok) counts.bothError += 1;
      else counts.oneOkOneError += 1;

      const finalText = await fsp.readFile(file, 'utf8');
      assert.ok(['writer-A', 'writer-B'].includes(JSON.parse(finalText).mood));
      for (const name of await backupsOf(dir, 'rhythm.json')) {
        assert.equal(await fsp.readFile(path.join(dir, name), 'utf8'), original);
      }
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }
  t.diagnostic(`barrier-started writers: bothOk=${counts.bothOk}, oneOkOneError=${counts.oneOkOneError}, bothError=${counts.bothError}; bothOk is the documented check-to-rename window, not a passing concurrency guarantee.`);
});
