import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { contentRevision } from '../src/host/state-file.js';
import { acquireStateWriteLock, canonicalStateFilePath, stateLockPipeName } from '../src/host/state-lock.js';

const worker = fileURLToPath(new URL('./helpers/atomic-write-worker.mjs', import.meta.url));
const canonicalizeLoopWorker = fileURLToPath(new URL('./helpers/canonicalize-loop-worker.mjs', import.meta.url));
const windowsOnly = process.platform === 'win32'
  ? false
  : 'Windows named-pipe cross-process lock only; this platform uses the in-process queue only';

test('cross-process lock capability is reported explicitly for this platform', async () => {
  const dir = await tempDir();
  try {
    const lock = await acquireStateWriteLock(path.join(dir, 'rhythm.json'));
    try {
      assert.equal(lock.ok, true);
      assert.equal(lock.supported, process.platform === 'win32');
    } finally {
      await lock.release();
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Windows named-pipe lock name normalizes the same path case-insensitively', { skip: windowsOnly }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    assert.equal(stateLockPipeName(file), stateLockPipeName(file.toUpperCase()));
    assert.match(stateLockPipeName(file), /^\\\\\.\\pipe\\soulheart-state-[0-9a-f]{32}$/);
    const previousCwd = process.cwd();
    try {
      process.chdir(dir);
      assert.equal(stateLockPipeName('rhythm.json'), stateLockPipeName(file));
    } finally {
      process.chdir(previousCwd);
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Windows canonical path lookup avoids native realpath while another writer may hold the lock', { skip: windowsOnly }, async () => {
  const dir = await tempDir();
  const file = path.join(dir, 'rhythm.json');
  await fsp.writeFile(file, JSON.stringify(initialState('original')), 'utf8');
  const native = fs.realpathSync.native;
  let nativeCalls = 0;
  fs.realpathSync.native = (...args) => {
    nativeCalls += 1;
    return native.apply(fs.realpathSync, args);
  };
  try {
    assert.equal(await fsp.realpath(canonicalStateFilePath(file)), await fsp.realpath(file));
    assert.equal(nativeCalls, 0);
  } finally {
    fs.realpathSync.native = native;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Windows canonical path lookup does not block a concurrent atomic rename', { timeout: 20000 }, async (t) => {
  if (process.platform !== 'win32') { t.skip('Windows native realpath handle-sharing case'); return; }
  const dir = await tempDir();
  const file = path.join(dir, 'rhythm.json');
  const temp = path.join(dir, '.rhythm.json.tmp');
  const ready = path.join(dir, 'canonical-reader-ready');
  await fsp.writeFile(file, 'original', 'utf8');
  const reader = spawn(process.execPath, [canonicalizeLoopWorker, file, ready], { stdio: 'ignore' });
  try {
    await waitForFile(ready);
    await new Promise((resolve) => setTimeout(resolve, 50));
    let failures = 0;
    let firstFailure = null;
    for (let i = 0; i < 500; i += 1) {
      fs.writeFileSync(temp, 'original', 'utf8');
      try {
        fs.renameSync(temp, file);
      } catch (error) {
        failures += 1;
        if (!firstFailure) firstFailure = error;
        try { fs.unlinkSync(temp); } catch {}
      }
    }
    assert.equal(failures, 0, `atomic rename failed while canonical path was being read: ${firstFailure?.code} ${firstFailure?.message ?? ''}`);
  } finally {
    reader.kill();
    await new Promise((resolve) => reader.once('close', resolve));
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('canonical lock identity resolves a Windows directory junction for existing and future files', async (t) => {
  if (process.platform !== 'win32') { t.skip('Windows-only path alias case'); return; }
  const dir = await tempDir();
  const realDir = path.join(dir, 'real');
  const aliasDir = path.join(dir, 'alias');
  await fsp.mkdir(realDir);
  await fsp.symlink(realDir, aliasDir, 'junction');
  try {
    const file = path.join(realDir, 'rhythm.json');
    const aliasFile = path.join(aliasDir, 'rhythm.json');
    assert.equal(await fsp.realpath(canonicalStateFilePath(aliasDir)), await fsp.realpath(realDir));
    // Compare canonical forms: a Windows runner can expose its username via
    // an 8.3 short name (RUNNER~1), so raw `file` need not equal canonical text.
    assert.equal(canonicalStateFilePath(aliasFile), canonicalStateFilePath(file));
    assert.equal(stateLockPipeName(aliasFile), stateLockPipeName(file));
    await fsp.writeFile(file, JSON.stringify(initialState('original')), 'utf8');
    assert.equal(stateLockPipeName(aliasFile), stateLockPipeName(file));
  } finally {
    await fsp.rmdir(aliasDir).catch(() => {});
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('real-path and junction-alias writers share one lock: 8 barrier trials, always one winner and one conflict', { timeout: 45000 }, async (t) => {
  if (process.platform !== 'win32') { t.skip('Windows-only path alias case'); return; }
  for (let trial = 0; trial < 8; trial += 1) {
    const dir = await tempDir();
    const realDir = path.join(dir, 'real');
    const aliasDir = path.join(dir, 'alias');
    await fsp.mkdir(realDir);
    await fsp.symlink(realDir, aliasDir, 'junction');
    try {
      const file = path.join(realDir, 'rhythm.json');
      const aliasFile = path.join(aliasDir, 'rhythm.json');
      const original = JSON.stringify(initialState('original'));
      await fsp.writeFile(file, original, 'utf8');
      const readyA = path.join(dir, 'ready-a');
      const readyB = path.join(dir, 'ready-b');
      const go = path.join(dir, 'go');
      const a = runWorker(['barrier', file, contentRevision(original), 'writer-real', readyA, go]);
      const b = runWorker(['barrier', aliasFile, contentRevision(original), 'writer-alias', readyB, go]);
      await Promise.all([waitForFile(readyA), waitForFile(readyB)]);
      await fsp.writeFile(go, 'go', 'utf8');
      const [doneA, doneB] = await Promise.all([a.done, b.done]);
      assert.equal(doneA.code, 0);
      assert.equal(doneB.code, 0);
      const outcomes = [doneA.result, doneB.result];
      assert.equal(outcomes.filter((result) => result.ok === true).length, 1, JSON.stringify(outcomes));
      assert.equal(outcomes.filter((result) => result.code === 'revision-conflict').length, 1, JSON.stringify(outcomes));
      const winner = doneA.result.ok ? 'writer-real' : 'writer-alias';
      assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, winner);
      for (const name of await backupsOf(realDir, 'rhythm.json')) {
        assert.equal(await fsp.readFile(path.join(realDir, name), 'utf8'), original);
      }
      assert.equal((await fsp.readdir(realDir)).some((name) => name.includes('.tmp-')), false);
    } finally {
      await fsp.rmdir(aliasDir).catch(() => {});
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }
});

test('Windows named pipe: four independent barrier-started writers give one success and three revision conflicts', { timeout: 30000, skip: windowsOnly }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    const original = JSON.stringify(initialState('original'));
    await fsp.writeFile(file, original, 'utf8');
    const go = path.join(dir, 'go');
    const workers = ['A', 'B', 'C', 'D'].map((name) => {
      const ready = path.join(dir, `ready-${name}`);
      const worker = runWorker(['barrier', file, contentRevision(original), `writer-${name}`, ready, go]);
      return { name, ready, ...worker };
    });
    await Promise.all(workers.map((worker) => waitForFile(worker.ready)));
    await fsp.writeFile(go, 'go', 'utf8');
    const results = await Promise.all(workers.map((worker) => worker.done));
    for (const done of results) assert.equal(done.code, 0);
    const outcomes = results.map((done) => done.result);
    assert.equal(outcomes.filter((result) => result.ok === true).length, 1, JSON.stringify(outcomes));
    assert.equal(outcomes.filter((result) => result.code === 'revision-conflict').length, 3, JSON.stringify(outcomes));
    const winner = workers[outcomes.findIndex((result) => result.ok === true)].name;
    assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, `writer-${winner}`);
    for (const name of await backupsOf(dir, 'rhythm.json')) {
      assert.equal(await fsp.readFile(path.join(dir, name), 'utf8'), original);
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

async function tempDir() {
  return await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-ipc-'));
}

function initialState(mood = 'initial') {
  return {
    date: '2026-01-01', sleep_at: '23:00', wake_at: '07:00',
    last_speak: '2026-01-01T08:00:00Z', mood,
  };
}

function runWorker(args, env = {}) {
  const child = spawn(process.execPath, [worker, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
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

test('Windows named pipe: the second independent writer waits for the lock, then gets a revision conflict', { timeout: 15000, skip: windowsOnly }, async () => {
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
    let bFinished = false;
    b.done.then(() => { bFinished = true; }, () => { bFinished = true; });
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(bFinished, false, 'B must wait while A holds the cross-process lock');
    assert.equal(await fsp.readFile(file, 'utf8'), original);

    await fsp.writeFile(go, 'go', 'utf8');
    const doneA = await a.done;
    assert.equal(doneA.code, 0);
    assert.equal(doneA.result.ok, true);
    const afterA = await fsp.readFile(file, 'utf8');
    assert.equal(JSON.parse(afterA).mood, 'writer-A');
    const doneB = await b.done;
    assert.equal(doneB.code, 0);
    assert.equal(doneB.result.ok, false);
    assert.equal(doneB.result.code, 'revision-conflict');
    assert.equal(await fsp.readFile(file, 'utf8'), afterA);
    const backups = await backupsOf(dir, 'rhythm.json');
    assert.ok(backups.length >= 1);
    for (const name of backups) {
      assert.equal(await fsp.readFile(path.join(dir, name), 'utf8'), original);
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Windows named pipe: barrier-started independent writers are serialized (8 trials)', { timeout: 45000, skip: windowsOnly }, async () => {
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
      const outcomes = [doneA.result, doneB.result];
      assert.equal(outcomes.filter((result) => result.ok === true).length, 1, JSON.stringify(outcomes));
      assert.equal(outcomes.filter((result) => result.code === 'revision-conflict').length, 1, JSON.stringify(outcomes));
      const winner = doneA.result.ok ? 'writer-A' : 'writer-B';
      const finalText = await fsp.readFile(file, 'utf8');
      assert.equal(JSON.parse(finalText).mood, winner);
      const backupTexts = await Promise.all((await backupsOf(dir, 'rhythm.json')).map(async (name) => {
        return await fsp.readFile(path.join(dir, name), 'utf8');
      }));
      assert.ok(backupTexts.length >= 1);
      // The lock is acquired before the initial read. The waiting writer sees
      // the winner's revision at that first check and returns before making a
      // backup, so every backup in this ordered case is the original text.
      for (const text of backupTexts) assert.equal(text, original);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }
});

test('Windows named pipe: the OS releases the lock when a holding writer process is killed', { timeout: 15000, skip: windowsOnly }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    const original = JSON.stringify(initialState('original'));
    await fsp.writeFile(file, original, 'utf8');
    const ready = path.join(dir, 'ready');
    const go = path.join(dir, 'go');
    const holder = runWorker(['hold-at-open', file, contentRevision(original), 'holder', ready, go]);
    await waitForFile(ready);
    holder.child.kill();
    await holder.done.catch(() => {});
    const after = runWorker(['normal', file, contentRevision(original), 'after-crash']);
    const done = await after.done;
    assert.equal(done.code, 0);
    assert.equal(done.result.ok, true, JSON.stringify(done.result));
    assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).mood, 'after-crash');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Windows named pipe: a writer that cannot acquire the lock times out without touching the data', { timeout: 15000, skip: windowsOnly }, async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'rhythm.json');
    const original = JSON.stringify(initialState('original'));
    await fsp.writeFile(file, original, 'utf8');
    const ready = path.join(dir, 'ready');
    const go = path.join(dir, 'go');
    const holder = runWorker(['hold-at-open', file, contentRevision(original), 'holder', ready, go]);
    await waitForFile(ready);
    const blocked = await runWorker(['normal', file, contentRevision(original), 'blocked'], { SOULHEART_LOCK_TIMEOUT_MS: '250' }).done;
    assert.equal(blocked.code, 0);
    assert.equal(blocked.result.ok, false);
    assert.equal(blocked.result.code, 'lock-timeout');
    assert.equal(await fsp.readFile(file, 'utf8'), original);
    await fsp.writeFile(go, 'go', 'utf8');
    assert.equal((await holder.done).result.ok, true);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
