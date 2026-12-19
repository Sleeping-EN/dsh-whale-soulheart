import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService, resolveStateSource } from '../src/host/state-service.js';

const valid = {
  date: '2026-01-01',
  sleep_at: '23:30',
  wake_at: '07:30',
  last_speak: '2026-01-01T08:00:00+08:00',
  mood: '平静',
  dream: '测试梦境',
  dates: [{ name: '一个测试日子', date: '2026-02-01' }],
};

async function withTempDir(run) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-service-'));
  try {
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function ctxWithDirectory(dir, schedule) {
  return {
    get(name) {
      if (name === 'workingDirectory') return dir ? { defaultDirectory: dir } : undefined;
      if (name === 'schedule') return schedule;
      return undefined;
    },
  };
}

async function serviceWith(content, dir, schedule, options = {}) {
  if (content !== null) await fs.writeFile(path.join(dir, 'rhythm.json'), content, 'utf8');
  return createStateService({
    ctx: ctxWithDirectory(dir, schedule),
    packageRoot: null,
    env: options.env ?? {},
    settingsPath: path.join(dir, 'settings.json'),
  });
}

test('a valid real file is read through the configured workspace with normalized fields', async () => {
  await withTempDir(async (dir) => {
    const svc = await serviceWith(JSON.stringify(valid), dir);
    const snapshot = await svc.snapshot();
    assert.equal(snapshot.state.status, 'ok');
    assert.equal(snapshot.state.source.basis, 'workspace-default');
    assert.equal(snapshot.state.source.displayPath, 'workspace/rhythm.json');
    assert.equal(snapshot.state.data.date, '2026-01-01');
    assert.equal('future_field' in snapshot.state.data, false);
    assert.equal(snapshot.heartbeat.status, 'unavailable');
  });
});

test('the reader distinguishes missing, unconfigured, malformed, invalid, and incompatible files', async () => {
  await withTempDir(async (dir) => {
    const missing = await serviceWith(null, dir, undefined, {
      env: { SOULHEART_STATE_FILE: path.join(dir, 'rhythm.json') },
    });
    assert.equal((await missing.snapshot()).state.status, 'missing');

    const malformed = await serviceWith('{"date":', dir);
    assert.equal((await malformed.snapshot()).state.status, 'invalid-json');

    const invalid = await serviceWith(JSON.stringify({ ...valid, date: 'not-a-date' }), dir);
    assert.equal((await invalid.snapshot()).state.status, 'invalid-shape');

    const incompatible = await serviceWith(JSON.stringify({ ...valid, schema_version: 2 }), dir);
    assert.equal((await incompatible.snapshot()).state.status, 'incompatible-version');

    const unconfigured = createStateService({
      ctx: ctxWithDirectory(null), packageRoot: null, env: {},
      settingsPath: path.join(dir, 'absent-settings.json'),
    });
    assert.equal((await unconfigured.snapshot()).state.status, 'unconfigured');
  });
});

test('a read failure is reported without substituting defaults', async () => {
  await withTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'rhythm.json'), JSON.stringify(valid), 'utf8');
    const svc = createStateService({
      ctx: ctxWithDirectory(dir),
      packageRoot: null,
      env: {},
      settingsPath: path.join(dir, 'settings.json'),
      readFile: async () => { const error = new Error('injected'); error.code = 'EACCES'; throw error; },
    });
    const snapshot = await svc.snapshot();
    assert.equal(snapshot.state.status, 'unreadable');
    assert.equal(snapshot.state.data, null);
    assert.equal(snapshot.state.source.displayPath, 'workspace/rhythm.json');
  });
});

test('state reads do not change the source file', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    await fs.writeFile(file, JSON.stringify(valid), 'utf8');
    const before = await fs.stat(file);
    const svc = createStateService({
      ctx: ctxWithDirectory(dir), packageRoot: null, env: {},
      settingsPath: path.join(dir, 'settings.json'),
    });
    await svc.snapshot();
    const after = await fs.stat(file);
    assert.equal(after.size, before.size);
    assert.equal(after.mtimeMs, before.mtimeMs);
  });
});

test('only tasks passing all Soulheart signatures are returned, without prompt content', async () => {
  const match = {
    id: 'schedule-test-own-1',
    title: '测试的Soulheart',
    prompt: '读取 workspace/rhythm.json，并续期 schedule-test-own-1。',
    status: 'active',
    scheduledAtLocal: '2026-01-01T08:00:00+08:00',
    lastDelivery: { deliveredAt: '2026-01-01T08:00:01.000Z', targetSessionId: 'session-hidden' },
  };
  const unrelated = { id: 'schedule-test-other-2', title: '普通提醒', prompt: '迟到也要提醒。', status: 'active' };
  await withTempDir(async (dir) => {
    const svc = await serviceWith(JSON.stringify(valid), dir, { list: async () => ({ items: [match, unrelated] }) });
    const snapshot = await svc.snapshot();
    assert.equal(snapshot.heartbeat.status, 'ok');
    assert.equal(snapshot.heartbeat.tasks.length, 1);
    assert.equal(snapshot.heartbeat.tasks[0].id, match.id);
    assert.equal('prompt' in snapshot.heartbeat.tasks[0], false);
  });
});

test('schedule missing, empty, and failing are separate heartbeat states', async () => {
  await withTempDir(async (dir) => {
    const none = await serviceWith(JSON.stringify(valid), dir);
    assert.equal((await none.snapshot()).heartbeat.status, 'unavailable');

    const empty = await serviceWith(JSON.stringify(valid), dir, { list: async () => ({ items: [] }) });
    assert.equal((await empty.snapshot()).heartbeat.status, 'unverified');

    const broken = await serviceWith(JSON.stringify(valid), dir, { list: async () => { throw new Error('nope'); } });
    assert.equal((await broken.snapshot()).heartbeat.status, 'error');
  });
});

test('the environment override takes priority in source resolution', async () => {
  await withTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'rhythm.json'), JSON.stringify(valid), 'utf8');
    const explicit = path.join(dir, 'rhythm.json');
    const source = await resolveStateSource({
      ctx: ctxWithDirectory(null), packageRoot: null, env: { SOULHEART_STATE_FILE: explicit },
    });
    assert.equal(source.path, explicit);
    assert.equal(source.basis, 'environment');
    assert.equal(source.exists, true);
  });
});

test('invalid settings fail closed instead of showing another auto-discovered source', async () => {
  await withTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'rhythm.json'), JSON.stringify(valid), 'utf8');
    const settingsFile = path.join(dir, 'settings.json');
    await fs.writeFile(settingsFile, '{"sourcePath": 7}', 'utf8');
    const svc = createStateService({ ctx: ctxWithDirectory(dir), packageRoot: null, env: {}, settingsPath: settingsFile });
    const state = (await svc.snapshot()).state;
    assert.equal(state.status, 'unconfigured');
    assert.equal(state.settings, 'invalid');
    assert.equal(state.source, null);
    assert.equal(state.data, null);
  });
});
