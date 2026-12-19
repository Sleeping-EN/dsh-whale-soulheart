import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../scripts/document-mode.mjs', import.meta.url));

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-document-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

function run(dir, args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('Document Mode init/read/set works without DSH, preserves unknown fields, dry-runs, and backs up', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    const init = run(dir, ['init', file, '--date', '2026-02-03', '--sleep-at', '22:45', '--wake-at', '06:30', '--last-speak', '2026-02-03T20:00:00Z']);
    assert.equal(init.code, 0, init.stderr);
    const initial = JSON.parse(await fsp.readFile(file, 'utf8'));
    assert.deepEqual(initial, {
      schema_version: 1,
      date: '2026-02-03',
      sleep_at: '22:45',
      wake_at: '06:30',
      last_speak: '2026-02-03T20:00:00Z',
    });
    const again = run(dir, ['init', file]);
    assert.equal(again.code, 1);
    assert.match(again.stderr, /target-exists/);
    assert.deepEqual(JSON.parse(await fsp.readFile(file, 'utf8')), initial);

    const document = { ...initial, mood: '文档模式', user_extension: { keep: 'yes' }, pending: ['one'] };
    await fsp.writeFile(file, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    const read = run(dir, ['read', file]);
    assert.equal(read.code, 0, read.stderr);
    assert.deepEqual(JSON.parse(read.stdout), document);

    const before = await fsp.readFile(file, 'utf8');
    const dry = run(dir, ['set', file, 'mood', '预备', '--dry-run']);
    assert.equal(dry.code, 0, dry.stderr);
    assert.match(dry.stdout, /"dryRun": true/);
    assert.equal(await fsp.readFile(file, 'utf8'), before);

    const set = run(dir, ['set', file, 'mood', '更新后的文档心情']);
    assert.equal(set.code, 0, set.stderr);
    const result = JSON.parse(set.stdout);
    assert.equal(typeof result.backupPath, 'string');
    const after = JSON.parse(await fsp.readFile(file, 'utf8'));
    assert.equal(after.mood, '更新后的文档心情');
    assert.deepEqual(after.user_extension, { keep: 'yes' });
    assert.deepEqual(after.pending, ['one']);
    assert.equal(await fsp.readFile(result.backupPath, 'utf8'), before);

    const afterSet = await fsp.readFile(file, 'utf8');
    const invalid = run(dir, ['set', file, 'mood', '5', '--json-value']);
    assert.equal(invalid.code, 1);
    assert.match(invalid.stderr, /invalid-state/);
    assert.equal(await fsp.readFile(file, 'utf8'), afterSet);
  });
});

test('Document Mode import/export never overwrite by default and export --overwrite makes a backup', async () => {
  await withTempDir(async (dir) => {
    const source = path.join(dir, 'source.json');
    const original = {
      schema_version: 1,
      date: '2026-02-04',
      sleep_at: '23:00',
      wake_at: '07:00',
      last_speak: '2026-02-04T08:00:00+08:00',
      mood: 'document source',
      custom_keep: { nested: [1, 2, 3] },
    };
    await fsp.writeFile(source, `${JSON.stringify(original, null, 2)}\n`, 'utf8');
    const imported = path.join(dir, 'imported.json');
    const exported = path.join(dir, 'exported.json');

    const importResult = run(dir, ['import', source, imported]);
    assert.equal(importResult.code, 0, importResult.stderr);
    assert.deepEqual(JSON.parse(await fsp.readFile(imported, 'utf8')), original);
    const repeatedImport = run(dir, ['import', source, imported]);
    assert.equal(repeatedImport.code, 1);
    assert.match(repeatedImport.stderr, /target-exists/);

    const exportResult = run(dir, ['export', imported, exported]);
    assert.equal(exportResult.code, 0, exportResult.stderr);
    assert.deepEqual(await fsp.readFile(exported), await fsp.readFile(imported));
    const repeatedExport = run(dir, ['export', imported, exported]);
    assert.equal(repeatedExport.code, 1);
    assert.match(repeatedExport.stderr, /target-exists/);

    const changedSource = { ...original, mood: 'changed for export' };
    await fsp.writeFile(source, `${JSON.stringify(changedSource, null, 2)}\n`, 'utf8');
    const overwrite = run(dir, ['export', source, exported, '--overwrite']);
    assert.equal(overwrite.code, 0, overwrite.stderr);
    const overwriteResult = JSON.parse(overwrite.stdout);
    assert.equal(typeof overwriteResult.backupPath, 'string');
    assert.deepEqual(await fsp.readFile(overwriteResult.backupPath), await fsp.readFile(imported));
    assert.deepEqual(JSON.parse(await fsp.readFile(exported, 'utf8')), changedSource);
  });
});

test('Document Mode rejects invalid JSON, missing required fields, and incompatible versions without creating a target', async () => {
  await withTempDir(async (dir) => {
    const cases = {
      'bad-json.json': '{"date":',
      'missing.json': JSON.stringify({ schema_version: 1, date: '2026-02-04', sleep_at: '23:00' }),
      'version.json': JSON.stringify({ schema_version: 99, date: '2026-02-04', sleep_at: '23:00', wake_at: '07:00', last_speak: '2026-02-04T08:00:00Z' }),
    };
    for (const [name, text] of Object.entries(cases)) {
      const source = path.join(dir, name);
      const target = path.join(dir, `imported-${name}`);
      await fsp.writeFile(source, text, 'utf8');
      const result = run(dir, ['import', source, target]);
      assert.equal(result.code, 1, `${name}: ${result.stderr}`);
      assert.equal(await fsp.readFile(target).then(() => true).catch(() => false), false, `${name} target must not exist`);
    }
  });
});

test('Document Mode CLI source has no DSH/plugin runtime import', async () => {
  const source = await fsp.readFile(cli, 'utf8');
  assert.doesNotMatch(source, /@deepseek-ai|from ['"]cordis|process\.env\.DSH_/);
  assert.doesNotMatch(source, /from ['"].*src\/host\/index|plugin runtime/);
});
