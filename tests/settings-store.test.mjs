import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  clearSourcePath,
  defaultSettingsPath,
  readSettings,
  resetSettings,
  setSourcePath,
  updateSettings,
} from '../src/host/settings-store.js';
import { createStateService } from '../src/host/state-service.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-settings-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

test('settings path defaults inside DSH_HOME and supports an explicit test override', () => {
  assert.equal(
    defaultSettingsPath({ env: { DSH_HOME: 'C:\\example-dsh' }, home: 'C:\\home' }),
    path.join('C:\\example-dsh', 'soulheart', 'config.json'),
  );
  assert.equal(
    defaultSettingsPath({ env: { SOULHEART_CONFIG_FILE: 'C:\\tmp\\settings.json', DSH_HOME: 'C:\\example-dsh' } }),
    path.resolve('C:\\tmp\\settings.json'),
  );
});

test('settings can be saved and read without changing the source file', async () => {
  await withTempDir(async (dir) => {
    const settingsFile = path.join(dir, 'soulheart', 'config.json');
    const sourceFile = path.join(dir, 'rhythm.json');
    await fsp.writeFile(sourceFile, '{"untouched":true}', 'utf8');
    const saved = await setSourcePath(settingsFile, sourceFile);
    assert.equal(saved.ok, true);
    const loaded = await readSettings(settingsFile);
    assert.equal(loaded.status, 'ok');
    assert.equal(loaded.settings.sourcePath, path.resolve(sourceFile));
    assert.equal(await fsp.readFile(sourceFile, 'utf8'), '{"untouched":true}');
  });
});

test('unknown settings fields survive source changes and clearing', async () => {
  await withTempDir(async (dir) => {
    const settingsFile = path.join(dir, 'config.json');
    await fsp.writeFile(settingsFile, JSON.stringify({ schemaVersion: 1, userNote: 'keep me' }), 'utf8');
    const saved = await setSourcePath(settingsFile, path.join(dir, 'rhythm.json'));
    assert.equal(saved.ok, true);
    assert.equal((await readSettings(settingsFile)).settings.userNote, 'keep me');
    const cleared = await clearSourcePath(settingsFile);
    assert.equal(cleared.ok, true);
    const loaded = await readSettings(settingsFile);
    assert.equal(loaded.status, 'ok');
    assert.equal(loaded.settings.userNote, 'keep me');
    assert.equal('sourcePath' in loaded.settings, false);
  });
});

test('invalid settings are reported and not overwritten', async () => {
  await withTempDir(async (dir) => {
    const settingsFile = path.join(dir, 'config.json');
    await fsp.writeFile(settingsFile, '{"sourcePath": 7}', 'utf8');
    assert.equal((await readSettings(settingsFile)).status, 'invalid');
    const result = await updateSettings(settingsFile, (current) => current);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'settings-invalid');
    assert.equal(await fsp.readFile(settingsFile, 'utf8'), '{"sourcePath": 7}');
    const reset = await resetSettings(settingsFile);
    assert.equal(reset.ok, true);
    assert.equal((await readSettings(settingsFile)).status, 'ok');
  });
});

test('BOM-prefixed settings files are accepted', async () => {
  await withTempDir(async (dir) => {
    const settingsFile = path.join(dir, 'settings.json');
    const source = path.join(dir, 'rhythm.json');
    await fsp.writeFile(settingsFile, '\uFEFF' + JSON.stringify({ schemaVersion: 1, sourcePath: source }), 'utf8');
    const loaded = await readSettings(settingsFile);
    assert.equal(loaded.status, 'ok');
    assert.equal(loaded.settings.sourcePath, source);
  });
});

test('a saved data source is authoritative even when the file is missing', async () => {
  await withTempDir(async (dir) => {
    const defaultDir = path.join(dir, 'auto');
    await fsp.mkdir(defaultDir);
    await fsp.writeFile(path.join(defaultDir, 'rhythm.json'), JSON.stringify({
      date: '2026-01-01', sleep_at: '23:30', wake_at: '07:30',
      last_speak: '2026-01-01T08:00:00+08:00',
    }), 'utf8');
    const settingsFile = path.join(dir, 'settings.json');
    const chosenMissing = path.join(dir, 'chosen', 'rhythm.json');
    await setSourcePath(settingsFile, chosenMissing);
    const svc = createStateService({
      ctx: { get(name) { return name === 'workingDirectory' ? { defaultDirectory: defaultDir } : undefined; } },
      packageRoot: null, env: {}, settingsPath: settingsFile,
    });
    const state = (await svc.snapshot()).state;
    assert.equal(state.status, 'missing');
    assert.equal(state.source.basis, 'configured');
    assert.equal(state.source.path, path.resolve(chosenMissing));
    assert.equal(state.data, null);
  });
});

test('a saved valid file is read before the legacy auto-discovered file', async () => {
  await withTempDir(async (dir) => {
    const defaultDir = path.join(dir, 'auto');
    const chosenDir = path.join(dir, 'chosen');
    await fsp.mkdir(defaultDir); await fsp.mkdir(chosenDir);
    const valid = { date: '2026-01-01', sleep_at: '23:30', wake_at: '07:30', last_speak: '2026-01-01T08:00:00+08:00' };
    await fsp.writeFile(path.join(defaultDir, 'rhythm.json'), JSON.stringify({ ...valid, mood: 'auto' }), 'utf8');
    const chosen = path.join(chosenDir, 'rhythm.json');
    await fsp.writeFile(chosen, JSON.stringify({ ...valid, mood: 'chosen' }), 'utf8');
    const settingsFile = path.join(dir, 'settings.json');
    await setSourcePath(settingsFile, chosen);
    const svc = createStateService({
      ctx: { get(name) { return name === 'workingDirectory' ? { defaultDirectory: defaultDir } : undefined; } },
      packageRoot: null, env: {}, settingsPath: settingsFile,
    });
    const state = (await svc.snapshot()).state;
    assert.equal(state.status, 'ok');
    assert.equal(state.source.basis, 'configured');
    assert.equal(state.data.mood, 'chosen');
  });
});

test('without a saved source or existing auto candidate the state is unconfigured', async () => {
  await withTempDir(async (dir) => {
    const svc = createStateService({
      ctx: { get() { return { defaultDirectory: dir }; } },
      packageRoot: null, env: {}, settingsPath: path.join(dir, 'no-settings.json'),
    });
    const state = (await svc.snapshot()).state;
    assert.equal(state.status, 'unconfigured');
    assert.equal(state.source, null);
    assert.equal(state.data, null);
  });
});
