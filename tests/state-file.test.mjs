import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { writeStateAtomically, updateStateAtomically, contentRevision } from '../src/host/state-file.js';

function state() {
  return {
    date: '2026-01-01',
    sleep_at: '23:30',
    wake_at: '07:30',
    last_speak: '2026-01-01T08:00:00+08:00',
    mood: '平静',
    pending: [],
    dates: [],
  };
}

async function withTempFile(testBody) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-state-'));
  try {
    await testBody(path.join(dir, 'rhythm.json'), dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('a first atomic write creates valid JSON without a backup', async () => {
  await withTempFile(async (file, dir) => {
    const result = await writeStateAtomically(file, state(), { random: () => 'test1' });
    assert.equal(result.ok, true);
    assert.equal(result.backupPath, null);
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(parsed.date, '2026-01-01');
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.tmp-')), false);
  });
});

test('an update backs up the old text and keeps a valid state', async () => {
  await withTempFile(async (file) => {
    const first = await writeStateAtomically(file, state(), { random: () => 'first' });
    assert.equal(first.ok, true);
    const oldText = await fs.readFile(file, 'utf8');

    const updated = await updateStateAtomically(file, (current) => ({
      ...current,
      mood: '更换后的测试值',
    }), { random: () => 'second' });
    assert.equal(updated.ok, true);
    assert.equal(typeof updated.backupPath, 'string');
    assert.equal(await fs.readFile(updated.backupPath, 'utf8'), oldText);
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(parsed.mood, '更换后的测试值');
    assert.equal(parsed.date, '2026-01-01');
  });
});

test('invalid state is rejected before a file is created', async () => {
  await withTempFile(async (file, dir) => {
    const result = await writeStateAtomically(file, { date: '2026-01-01' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'invalid-state');
    assert.equal(await fs.readdir(dir).then((names) => names.includes('rhythm.json')), false);
  });
});

test('a failed rename leaves the original intact and removes the temporary file', async () => {
  await withTempFile(async (file, dir) => {
    assert.equal((await writeStateAtomically(file, state(), { random: () => 'before' })).ok, true);
    const original = await fs.readFile(file, 'utf8');
    const result = await writeStateAtomically(file, { ...state(), mood: 'must not land' }, {
      random: () => 'failed',
      ops: { rename: async () => { const error = new Error('injected rename failure'); error.code = 'EIO'; throw error; } },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'rename-failed');
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.tmp-')), false);
  });
});

test('a failed backup aborts before temporary-file creation and leaves the original intact', async () => {
  await withTempFile(async (file, dir) => {
    assert.equal((await writeStateAtomically(file, state(), { random: () => 'before' })).ok, true);
    const original = await fs.readFile(file, 'utf8');
    let openedForWrite = false;
    const result = await writeStateAtomically(file, { ...state(), mood: 'must not land' }, {
      random: () => 'backup-failure',
      ops: {
        copyFile: async () => { const error = new Error('injected backup failure'); error.code = 'EIO'; throw error; },
        open: async (...args) => { openedForWrite = true; return fs.open(...args); },
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'backup-failed');
    assert.equal(result.detail, 'EIO');
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal(openedForWrite, false);
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.tmp-')), false);
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.bak-')), false);
  });
});

test('a disk write failure reports write-failed, leaves the original intact, and removes the temporary file', async () => {
  await withTempFile(async (file, dir) => {
    assert.equal((await writeStateAtomically(file, state(), { random: () => 'before' })).ok, true);
    const original = await fs.readFile(file, 'utf8');
    let closed = false;
    const result = await writeStateAtomically(file, { ...state(), mood: 'must not land' }, {
      random: () => 'write-failure',
      ops: {
        open: async (...args) => {
          const handle = await fs.open(...args);
          return {
            writeFile: async () => { const error = new Error('injected no-space failure'); error.code = 'ENOSPC'; throw error; },
            sync: async () => {},
            close: async () => { closed = true; return handle.close(); },
          };
        },
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'write-failed');
    assert.equal(result.detail, 'ENOSPC');
    assert.equal(closed, true);
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.tmp-')), false);
  });
});

test('concurrent read-modify-write calls are serialized and lose no update', async () => {
  await withTempFile(async (file) => {
    assert.equal((await writeStateAtomically(file, { ...state(), count: 0 })).ok, true);
    const results = await Promise.all(Array.from({ length: 12 }, () => updateStateAtomically(file, async (current) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { ...current, count: (current.count || 0) + 1 };
    })));
    assert.ok(results.every((result) => result.ok));
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(parsed.count, 12);
  });
});

test('an external write during temporary-file preparation is detected before replace', async () => {
  await withTempFile(async (file, dir) => {
    assert.equal((await writeStateAtomically(file, { ...state(), mood: 'before' }, { random: () => 'first' })).ok, true);
    const original = await fs.readFile(file, 'utf8');
    const external = `${JSON.stringify({ ...state(), mood: 'external-writer' }, null, 2)}\n`;
    let injected = false;
    const result = await writeStateAtomically(file, { ...state(), mood: 'ours-must-not-land' }, {
      expectedRevision: contentRevision(original),
      random: () => 'race',
      ops: {
        open: async (...args) => {
          const handle = await fs.open(...args);
          if (!injected) {
            injected = true;
            await fs.writeFile(file, external, 'utf8');
          }
          return handle;
        },
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'revision-conflict');
    assert.equal(result.stage, 'before-replace');
    assert.equal(await fs.readFile(file, 'utf8'), external);
    const backups = (await fs.readdir(dir)).filter((name) => name.includes('.bak-'));
    assert.equal(backups.length, 1);
    assert.equal(await fs.readFile(path.join(dir, backups[0]), 'utf8'), original);
    assert.equal((await fs.readdir(dir)).some((name) => name.includes('.tmp-')), false);
  });
});

test('a file appearing during initialization preparation is not overwritten', async () => {
  await withTempFile(async (file) => {
    const external = `${JSON.stringify({ ...state(), mood: 'appeared' }, null, 2)}\n`;
    let injected = false;
    const result = await writeStateAtomically(file, { ...state(), mood: 'ours' }, {
      expectedRevision: null,
      random: () => 'newfile-race',
      ops: {
        open: async (...args) => {
          const handle = await fs.open(...args);
          if (!injected) {
            injected = true;
            await fs.writeFile(file, external, 'utf8');
          }
          return handle;
        },
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'revision-conflict');
    assert.equal(result.stage, 'before-replace');
    assert.equal(await fs.readFile(file, 'utf8'), external);
  });
});
