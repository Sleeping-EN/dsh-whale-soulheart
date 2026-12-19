import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { contentRevision } from '../src/host/state-file.js';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-release-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

function services(dir, overrides = {}) {
  const settingsPath = path.join(dir, 'settings.json');
  const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, ...overrides });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService });
  return { settingsPath, stateService, dataService };
}

const valid = {
  date: '2026-01-01', sleep_at: '23:00', wake_at: '07:00', last_speak: '2026-01-01T08:00:00Z',
};

test('new user without rhythm.json sees unconfigured and can initialize without overwrite', async () => {
  await withTempDir(async (dir) => {
    const h = services(dir);
    const file = path.join(dir, 'rhythm.json');
    assert.equal((await h.stateService.snapshot()).state.status, 'unconfigured');
    const initialized = await h.dataService.initialize({ path: file, confirm: true });
    assert.equal(initialized.ok, true);
    assert.equal(initialized.snapshot.state.status, 'ok');
    const original = await fsp.readFile(file, 'utf8');
    const repeated = await h.dataService.initialize({ path: file, confirm: true });
    assert.equal(repeated.code, 'target-exists');
    assert.equal(await fsp.readFile(file, 'utf8'), original);
  });
});

test('new user can import a file and preset fields/unknown fields survive', async () => {
  await withTempDir(async (dir) => {
    const h = services(dir);
    const source = path.join(dir, 'exported.json');
    const target = path.join(dir, 'imported.json');
    const payload = { ...valid, future_custom_field: 'keep', dates: [{ name: '测试', date: '2026-03-01', extra: 'keep-too' }] };
    await fsp.writeFile(source, JSON.stringify(payload), 'utf8');
    const imported = await h.dataService.importState({ path: target, text: await fsp.readFile(source, 'utf8'), confirm: true });
    assert.equal(imported.ok, true);
    const saved = JSON.parse(await fsp.readFile(target, 'utf8'));
    assert.equal(saved.future_custom_field, 'keep');
    assert.equal(saved.dates[0].extra, 'keep-too');
    assert.equal(imported.snapshot.state.source.basis, 'configured');
  });
});

test('old unversioned file migrates with preview, backup and unknown-field preservation', async () => {
  await withTempDir(async (dir) => {
    const h = services(dir);
    const file = path.join(dir, 'rhythm.json');
    const legacy = JSON.stringify({ ...valid, future_custom_field: 'keep', mood: '旧字段' }, null, 4);
    await fsp.writeFile(file, legacy, 'utf8');
    const before = await h.stateService.snapshot();
    assert.equal(before.state.status, 'ok');
    assert.equal(before.state.data.schemaVersion, 1);
    const preview = await h.dataService.previewMigration();
    assert.equal(preview.status, 'ready');
    assert.deepEqual(preview.preservedUnknownFields, ['future_custom_field']);
    assert.equal(await fsp.readFile(file, 'utf8'), legacy);
    const migrated = await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true });
    assert.equal(migrated.ok, true);
    const text = await fsp.readFile(file, 'utf8');
    const after = JSON.parse(text);
    assert.equal(after.schema_version, 1);
    assert.equal(after.future_custom_field, 'keep');
    assert.equal(after.mood, '旧字段');
    assert.equal(contentRevision(text), migrated.snapshot.state.revision);
    const backups = await h.dataService.listBackups();
    assert.equal(backups.backups.length, 1);
    const backupText = await fsp.readFile(path.join(dir, backups.backups[0].name), 'utf8');
    assert.equal(backupText, legacy);
  });
});

test('Document Mode validates the same file in a temp dir that has only protocol files', async () => {
  await withTempDir(async (dir) => {
    const protocolDir = path.join(dir, 'protocol');
    const scriptsDir = path.join(dir, 'scripts');
    const fixturesDir = path.join(dir, 'fixtures');
    await fsp.mkdir(protocolDir); await fsp.mkdir(scriptsDir); await fsp.mkdir(fixturesDir);
    for (const name of ['rhythm.schema.json', 'validate-rhythm.mjs']) {
      await fsp.copyFile(path.join(root, 'protocol', name), path.join(protocolDir, name));
    }
    await fsp.copyFile(path.join(root, 'scripts', 'check-rhythm.mjs'), path.join(scriptsDir, 'check-rhythm.mjs'));
    const good = path.join(fixturesDir, 'good.json');
    const bad = path.join(fixturesDir, 'bad.json');
    await fsp.writeFile(good, JSON.stringify(valid), 'utf8');
    await fsp.writeFile(bad, JSON.stringify({ ...valid, sleep_at: '24:00' }), 'utf8');
    assert.equal(await fsp.stat(path.join(dir, 'node_modules')).then(() => true).catch(() => false), false);
    const output = execFileSync(process.execPath, [path.join(scriptsDir, 'check-rhythm.mjs'), good, '--json'], { encoding: 'utf8' });
    assert.equal(JSON.parse(output).status, 'ok');
    assert.equal(await fsp.readFile(good, 'utf8'), JSON.stringify(valid));
    let invalidExit = 0;
    try { execFileSync(process.execPath, [path.join(scriptsDir, 'check-rhythm.mjs'), bad, '--json'], { encoding: 'utf8' }); }
    catch (error) { invalidExit = error.status; assert.equal(JSON.parse(error.stdout).status, 'invalid-shape'); }
    assert.equal(invalidExit, 1);
  });
});

test('a permission error is reported as unreadable without substituting defaults', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    await fsp.writeFile(file, JSON.stringify(valid), 'utf8');
    const ctx = { get(name) { return name === 'workingDirectory' ? { defaultDirectory: dir } : undefined; } };
    const h = createStateService({
      ctx, packageRoot: null, env: {}, settingsPath: path.join(dir, 'settings.json'),
      readFile: async () => { const error = new Error('injected permission error'); error.code = 'EACCES'; throw error; },
    });
    const state = (await h.snapshot()).state;
    assert.equal(state.status, 'unreadable');
    assert.equal(state.errorCode, 'EACCES');
    assert.equal(state.data, null);
  });
});
