import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { contentRevision } from '../src/host/state-file.js';

const valid = {
  date: '2026-01-01',
  sleep_at: '23:30',
  wake_at: '07:30',
  last_speak: '2026-01-01T08:00:00+08:00',
  mood: '平静',
  pending: ['一件小事'],
  dates: [{ name: '测试纪念日', date: '2026-02-01' }],
};

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-data-'));
  try {
    await run(dir);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

function harness(dir, overrides = {}) {
  const settingsPath = path.join(dir, 'settings.json');
  const file = path.join(dir, 'rhythm.json');
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: dir };
      return undefined;
    },
  };
  const stateService = createStateService({
    ctx, packageRoot: null, env: {}, settingsPath, now: () => new Date('2026-01-01T12:00:00.000Z'),
  });
  const dataService = createDataService({
    ctx, packageRoot: null, env: {}, settingsPath, stateService, ...overrides,
  });
  return { settingsPath, file, ctx, stateService, dataService };
}

test('initialize requires confirmation and never overwrites an existing file', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    assert.equal((await h.dataService.initialize({ path: h.file })).code, 'confirmation-required');
    await fsp.writeFile(h.file, 'existing', 'utf8');
    assert.equal((await h.dataService.initialize({ path: h.file, confirm: true })).code, 'target-exists');
    assert.equal(await fsp.readFile(h.file, 'utf8'), 'existing');
    assert.equal((await h.stateService.readState()).status, 'invalid-json');
  });
});

test('initialize creates a valid minimal file, selects it, and survives a new service instance', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const result = await h.dataService.initialize({ path: h.file, confirm: true });
    assert.equal(result.ok, true);
    assert.equal(result.snapshot.state.status, 'ok');
    assert.equal(result.snapshot.state.source.basis, 'configured');
    const created = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.equal(created.schema_version, 1);
    assert.equal(created.sleep_at, '23:00');
    const reloadedState = createStateService({ ctx: h.ctx, packageRoot: null, env: {}, settingsPath: h.settingsPath });
    assert.equal((await reloadedState.snapshot()).state.status, 'ok');
  });
});

test('source selection persists across a reload and rejects a missing path', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    const bad = await h.dataService.selectSource({ path: path.join(dir, 'missing.json'), confirm: true });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'file-not-found');
    const chosen = await h.dataService.selectSource({ path: h.file, confirm: true });
    assert.equal(chosen.ok, true);
    assert.equal(chosen.snapshot.state.source.basis, 'configured');
    const reloadedState = createStateService({ ctx: { get() {} }, packageRoot: null, env: {}, settingsPath: h.settingsPath });
    assert.equal((await reloadedState.snapshot()).state.status, 'ok');
    assert.equal((await reloadedState.snapshot()).state.source.basis, 'configured');
    const cleared = await h.dataService.clearSource({ confirm: true });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.snapshot.state.source?.basis, 'workspace-default');
  });
});

test('invalid import is rejected and a valid import preserves unknown fields', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const invalid = await h.dataService.importState({ path: h.file, text: '{"date":', confirm: true });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.code, 'invalid-json');
    await assert.rejects(fsp.access(h.file));

    const imported = { ...valid, future_custom_field: { keep: true }, dates: [{ name: '测试', date: '2026-02-01', extra: 'keep' }] };
    const result = await h.dataService.importState({ path: h.file, text: JSON.stringify(imported), confirm: true });
    assert.equal(result.ok, true);
    assert.equal(result.snapshot.state.data.mood, '平静');
    const stored = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.deepEqual(stored.future_custom_field, { keep: true });
    assert.equal(stored.dates[0].extra, 'keep');
    assert.equal((await h.dataService.importState({ path: h.file, text: JSON.stringify(valid), confirm: true })).code, 'target-exists');
  });
});

test('migration preview is read-only and detects a legacy unversioned file', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify({ ...valid, future: 'keep' }), 'utf8');
    const before = await fsp.stat(h.file);
    const preview = await h.dataService.previewMigration();
    assert.equal(preview.status, 'ready');
    assert.ok(preview.revision);
    assert.deepEqual(preview.preservedUnknownFields, ['future']);
    assert.equal((await fsp.stat(h.file)).mtimeMs, before.mtimeMs);
    assert.equal((await h.dataService.previewMigration()).status, 'ready');
  });
});

test('migration adds only schema_version, keeps unknown fields, makes a backup, and reports conflict after external change', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify({ ...valid, future: 'keep' }), 'utf8');
    const preview = await h.dataService.previewMigration();
    const conflict = await h.dataService.migrate({ expectedRevision: 'older-revision', confirm: true });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'revision-conflict');
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).schema_version, undefined);

    const applied = await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true });
    assert.equal(applied.ok, true);
    const stored = JSON.parse(await fsp.readFile(h.file, 'utf8'));
    assert.equal(stored.schema_version, 1);
    assert.equal(stored.future, 'keep');
    const backups = await h.dataService.listBackups();
    assert.equal(backups.ok, true);
    assert.equal(backups.backups.length, 1);
    assert.equal((await h.dataService.previewMigration()).status, 'not-needed');
  });
});

test('a backup can be restored after in-process revalidation', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify({ ...valid, future: 'keep' }), 'utf8');
    const preview = await h.dataService.previewMigration();
    const migrated = await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true });
    assert.equal(migrated.ok, true);
    const rev = migrated.snapshot.state.revision;
    const backups = await h.dataService.listBackups();
    const restored = await h.dataService.restoreBackup({ name: backups.backups[0].name, confirm: true, expectedRevision: rev });
    assert.equal(restored.ok, true);
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).schema_version, undefined);
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).future, 'keep');
  });
});

test('a backup can restore a missing source when the client sends the explicit absent revision', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const missing = await h.stateService.readState();
    assert.equal(missing.status, 'missing');
    assert.equal(missing.source?.path, path.resolve(h.file));
    assert.equal(missing.revision, undefined);
    const restored = await h.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(restored.ok, true);
    assert.equal(restored.snapshot.state.status, 'ok');
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).schema_version, undefined);
  });
});

test('restoreBackup rolls back the pre-restore file when post-write verification fails', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const legacyText = JSON.stringify(valid, null, 4);
    await fsp.writeFile(h.file, legacyText, 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const beforeRestore = await fsp.readFile(h.file, 'utf8');
    const beforeRevision = (await h.stateService.readState()).revision;
    const backups = await h.dataService.listBackups();

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          const error = new Error('injected read failure');
          error.code = 'EIO';
          throw error;
        }
        return await fsp.readFile(...args);
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: beforeRevision,
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, true);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, true);
    assert.equal(result.originalState, 'file');
    assert.equal(typeof result.backupPath, 'string');
    assert.equal(await fsp.readFile(h.file, 'utf8'), beforeRestore);
    assert.equal(await fsp.readFile(result.backupPath, 'utf8'), beforeRestore);
    assert.equal((await h.stateService.readState()).revision, beforeRevision);
  });
});

test('restore rollback preserves an invalid pre-restore document byte-for-byte', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const invalidText = '{"date":';
    await fsp.writeFile(h.file, invalidText, 'utf8');
    const invalidState = await h.stateService.readState();
    assert.equal(invalidState.status, 'invalid-json');
    const backupName = 'rhythm.json.bak-valid-restore-source';
    await fsp.writeFile(path.join(dir, backupName), JSON.stringify({ ...valid, schema_version: 1 }), 'utf8');

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected read failure');
        }
        return await fsp.readFile(...args);
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backupName, confirm: true, expectedRevision: invalidState.revision,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, true);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, true);
    assert.equal(await fsp.readFile(h.file, 'utf8'), invalidText);
  });
});

test('restore rollback does not overwrite a concurrent newer write', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const originalText = JSON.stringify({ ...valid, schema_version: 1 }, null, 2);
    await fsp.writeFile(h.file, originalText, 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const backupName = 'rhythm.json.bak-old-valid';
    await fsp.writeFile(path.join(dir, backupName), originalText, 'utf8');
    const expectedRevision = contentRevision(originalText);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: '并发新写入' }, null, 2);

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          await fsp.writeFile(h.file, newerText, 'utf8');
          throw new Error('injected read failure after a concurrent write');
        }
        return await fsp.readFile(...args);
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backupName, confirm: true, expectedRevision,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'concurrent-change');
    assert.equal(await fsp.readFile(h.file, 'utf8'), newerText);
  });
});

test('restore of a missing source removes the created file when verification fails', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    const backupName = backups.backups[0].name;
    const backupText = await fsp.readFile(path.join(dir, backupName), 'utf8');
    await fsp.rm(h.file);
    const missing = await h.stateService.readState();
    assert.equal(missing.status, 'missing');

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure after creating a missing file');
        }
        return await fsp.readFile(...args);
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backupName, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, true);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, true);
    assert.equal(result.originalState, 'missing');
    assert.equal(result.backupPath, null);
    await assert.rejects(fsp.access(h.file), (error) => error.code === 'ENOENT');
    assert.equal(await fsp.readFile(path.join(dir, backupName), 'utf8'), backupText);
  });
});

test('missing-source restore rollback does not delete a concurrent newer file', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: '并发新写入' }, null, 2);

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          await fsp.writeFile(h.file, newerText, 'utf8');
          throw new Error('injected verification failure after a concurrent write');
        }
        return await fsp.readFile(...args);
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'concurrent-change');
    assert.equal(await fsp.readFile(h.file, 'utf8'), newerText);
  });
});

test('missing-source restore reports cleanupPending when the quarantined file cannot be deleted', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    const backupName = backups.backups[0].name;
    const backupText = await fsp.readFile(path.join(dir, backupName), 'utf8');
    await fsp.rm(h.file);

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        unlink: async () => {
          const error = new Error('injected unlink failure');
          error.code = 'EIO';
          throw error;
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backupName, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, true);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, true);
    assert.equal(result.cleanupPending, true);
    assert.equal(result.rollbackDetail, 'EIO');
    assert.equal(typeof result.quarantinePath, 'string');
    await assert.rejects(fsp.access(h.file), (error) => error.code === 'ENOENT');
    assert.equal(await fsp.readFile(result.quarantinePath, 'utf8'), backupText);
  });
});

test('missing-source rollback does not delete a file created after quarantine inspection and before unlink', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: '隔离检查后外部新写' }, null, 2);

    let failNextTargetRead = false;
    let replaced = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        unlink: async (target, ...rest) => {
          if (!replaced) {
            replaced = true;
            await fsp.writeFile(h.file, newerText, 'utf8');
          }
          return await fsp.unlink(target, ...rest);
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(replaced, true);
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, false);
    assert.equal(await fsp.readFile(h.file, 'utf8'), newerText);
  });
});

test('in-place rewrite before the quarantine rename is restored without overwriting it', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: 'rename 前外部替换' }, null, 2);

    let failNextTargetRead = false;
    let replaced = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        rename: async (from, to) => {
          if (!replaced) {
            replaced = true;
            await fsp.writeFile(h.file, newerText, 'utf8');
          }
          return await fsp.rename(from, to);
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(replaced, true);
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'concurrent-change');
    assert.equal(result.externalFileRestored, true);
    assert.equal(await fsp.readFile(h.file, 'utf8'), newerText);
    assert.equal((await fsp.readdir(dir)).some((name) => name.includes('rollback-quarantine')), false);
  });
});

test('external atomic rename replacement before quarantine is restored without overwriting it', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: 'rename 原子替换' }, null, 2);
    const replacementPath = path.join(dir, 'external-atomic-replacement.tmp');
    await fsp.writeFile(replacementPath, newerText, 'utf8');

    let failNextTargetRead = false;
    let replaced = false;
    let beforeReplacementStat;
    let afterReplacementStat;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        rename: async (from, to) => {
          if (!replaced) {
            replaced = true;
            beforeReplacementStat = await fsp.stat(from);
            // A real external editor: write a separate file, then atomically
            // rename it over the target (not an in-place writeFile on target).
            await fsp.rename(replacementPath, from);
            afterReplacementStat = await fsp.stat(from);
          }
          return await fsp.rename(from, to);
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(replaced, true);
    assert.notEqual(beforeReplacementStat.ino, afterReplacementStat.ino);
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'concurrent-change');
    assert.equal(result.externalFileRestored, true);
    assert.equal(await fsp.readFile(h.file, 'utf8'), newerText);
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).mood, 'rename 原子替换');
    await assert.rejects(fsp.access(replacementPath), (error) => error.code === 'ENOENT');
    assert.equal((await fsp.readdir(dir)).some((name) => name.includes('rollback-quarantine')), false);
  });
});

test('missing-source rollback reports quarantine failure and leaves the original path untouched', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    const backupName = backups.backups[0].name;
    const backupText = await fsp.readFile(path.join(dir, backupName), 'utf8');
    await fsp.rm(h.file);

    let failNextTargetRead = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        rename: async () => {
          const error = new Error('injected quarantine rename failure');
          error.code = 'EACCES';
          throw error;
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backupName, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'quarantine-failed');
    assert.equal(result.rollbackDetail, 'EACCES');
    assert.equal(await fsp.readFile(h.file, 'utf8'), backupText);
  });
});

test('mismatched quarantine content is preserved and its path reported when restore fails', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const newerText = JSON.stringify({ ...valid, schema_version: 1, mood: '等待安全放回的外部文件' }, null, 2);

    let failNextTargetRead = false;
    let replaced = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        rename: async (from, to) => {
          if (!replaced) {
            replaced = true;
            await fsp.writeFile(h.file, newerText, 'utf8');
          }
          return await fsp.rename(from, to);
        },
        link: async () => {
          const error = new Error('injected quarantine restore failure');
          error.code = 'EACCES';
          throw error;
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, false);
    assert.equal(result.reason, 'quarantine-restore-failed');
    assert.equal(result.rollbackDetail, 'EACCES');
    assert.equal(typeof result.quarantinePath, 'string');
    assert.equal(await fsp.readFile(result.quarantinePath, 'utf8'), newerText);
    await assert.rejects(fsp.access(h.file), (error) => error.code === 'ENOENT');
  });
});

test('a new file created during quarantine restore is never overwritten and both versions are preserved', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);
    const quarantinedText = JSON.stringify({ ...valid, schema_version: 1, mood: '隔离中的外部文件' }, null, 2);
    const competingText = JSON.stringify({ ...valid, schema_version: 1, mood: '恢复期间又出现的新文件' }, null, 2);

    let failNextTargetRead = false;
    let replaced = false;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (failNextTargetRead && args[0] === h.file) {
          failNextTargetRead = false;
          throw new Error('injected verification failure');
        }
        return await fsp.readFile(...args);
      },
      rollbackOps: {
        rename: async (from, to) => {
          if (!replaced) {
            replaced = true;
            await fsp.writeFile(h.file, quarantinedText, 'utf8');
          }
          return await fsp.rename(from, to);
        },
        link: async (existingPath, newPath) => {
          await fsp.writeFile(h.file, competingText, 'utf8');
          return await fsp.link(existingPath, newPath);
        },
      },
    });
    failNextTargetRead = true;
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.reason, 'quarantine-restore-conflict');
    assert.equal(typeof result.quarantinePath, 'string');
    assert.equal(await fsp.readFile(result.quarantinePath, 'utf8'), quarantinedText);
    assert.equal(await fsp.readFile(h.file, 'utf8'), competingText);
  });
});

test('a rollback write that cannot be read back is not reported as restored', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    await fsp.rm(h.file);

    let targetReads = 0;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (args[0] === h.file) {
          targetReads += 1;
          if (targetReads === 1) throw new Error('injected verification failure');
          if (targetReads === 2) return JSON.stringify({ ...valid, schema_version: 1 });
        }
        return await fsp.readFile(...args);
      },
    });
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: null,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.reason, 'rollback-verify-failed');
    assert.equal(result.originalState, 'missing');
    await assert.rejects(fsp.access(h.file), (error) => error.code === 'ENOENT');
  });
});

test('a rollback that writes the old file back but fails read-back is not reported as restored', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const backups = await h.dataService.listBackups();
    const beforeRestore = await fsp.readFile(h.file, 'utf8');
    const beforeRevision = (await h.stateService.readState()).revision;

    let targetReads = 0;
    const gated = harness(dir, {
      readFile: async (...args) => {
        if (args[0] === h.file) {
          targetReads += 1;
          if (targetReads === 1) throw new Error('injected verification failure');
          if (targetReads === 3) return `${beforeRestore} `;
        }
        return await fsp.readFile(...args);
      },
    });
    const result = await gated.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: beforeRevision,
    });
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.restored, false);
    assert.equal(result.rollbackWritten, true);
    assert.equal(result.rollbackVerified, false);
    assert.equal(result.originalState, 'file');
    assert.equal(result.reason, 'rollback-verify-failed');
    assert.equal(await fsp.readFile(h.file, 'utf8'), beforeRestore);
  });
});

test('post-write verification compares the exact written revision', async () => {
  await withTempDir(async (dir) => {
    let reads = 0;
    const h = harness(dir, {
      readFile: async (...args) => {
        const text = await fsp.readFile(...args);
        reads += 1;
        return reads === 1 ? `${text} ` : text;
      },
    });
    const result = await h.dataService.initialize({ path: h.file, confirm: true });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'verify-failed');
    assert.equal(result.fileCreated, true);
    assert.equal(reads, 1);
    assert.equal(await fsp.stat(h.settingsPath).then(() => true).catch(() => false), false);
  });
});

test('every file/settings mutation requires the boolean confirmation flag', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const calls = [
      h.dataService.selectSource({ path: h.file, confirm: 'true' }),
      h.dataService.clearSource({ confirm: 1 }),
      h.dataService.resetSettings({ confirm: false }),
      h.dataService.initialize({ path: h.file, confirm: 'yes' }),
      h.dataService.importState({ path: h.file, text: JSON.stringify(valid), confirm: null }),
      h.dataService.migrate({ expectedRevision: 'abc', confirm: 'true' }),
      h.dataService.restoreBackup({ name: 'x', confirm: 'true', expectedRevision: null }),
    ];
    for (const result of await Promise.all(calls)) {
      assert.equal(result.ok, false);
      assert.equal(result.code, 'confirmation-required');
    }
    assert.equal(await fsp.stat(h.file).then(() => true).catch(() => false), false);
    assert.equal(await fsp.stat(h.settingsPath).then(() => true).catch(() => false), false);
  });
});

test('the data service public surface exposes no raw rollback or delete primitives', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const exposed = new Set(Object.keys(h.dataService));
    for (const name of [
      'writeStateTextAtomicallyForRollback',
      'removeStateFileForRollback',
      'writeRaw',
      'deleteFile',
    ]) {
      assert.equal(exposed.has(name), false, name);
    }
  });
});

test('rejecting a repeated initialize and rejecting arbitrary backup names', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    assert.equal((await h.dataService.initialize({ path: h.file, confirm: true })).ok, true);
    assert.equal((await h.dataService.initialize({ path: h.file, confirm: true })).code, 'target-exists');
    const before = await fsp.readFile(h.file, 'utf8');
    for (const name of ['../rhythm.json.bak-x', 'sub/rhythm.json.bak-x', 'rhythm.json']) {
      assert.equal((await h.dataService.restoreBackup({
        name, confirm: true, expectedRevision: null,
      })).code, 'invalid-backup-name', name);
    }
    assert.equal(await fsp.readFile(h.file, 'utf8'), before);
  });
});

test('replayed migrate/restore requests do not silently repeat destructive writes', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    const legacyText = JSON.stringify(valid, null, 4);
    await fsp.writeFile(h.file, legacyText, 'utf8');
    assert.equal((await h.dataService.selectSource({ path: h.file, confirm: true })).ok, true);
    const preview = await h.dataService.previewMigration();
    assert.equal((await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true })).ok, true);
    const migratedText = await fsp.readFile(h.file, 'utf8');
    const migratedRevision = (await h.stateService.readState()).revision;
    const repeatedMigrate = await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true });
    assert.equal(repeatedMigrate.code, 'nothing-to-migrate');
    assert.equal(await fsp.readFile(h.file, 'utf8'), migratedText);
    const backups = await h.dataService.listBackups();
    assert.equal((await h.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: migratedRevision,
    })).ok, true);
    const restoredText = await fsp.readFile(h.file, 'utf8');
    assert.equal(restoredText, legacyText);
    const replayedRestore = await h.dataService.restoreBackup({
      name: backups.backups[0].name, confirm: true, expectedRevision: migratedRevision,
    });
    assert.equal(replayedRestore.code, 'revision-conflict');
    assert.equal(await fsp.readFile(h.file, 'utf8'), restoredText);
  });
});

test('choosing an existing malformed file does not crash the plugin; it is displayed as invalid', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, '{"date":', 'utf8');
    const chosen = await h.dataService.selectSource({ path: h.file, confirm: true });
    assert.equal(chosen.ok, true);
    assert.equal(chosen.snapshot.state.status, 'invalid-json');
    assert.equal(chosen.snapshot.state.data, null);
  });
});

test('a BOM-prefixed legacy file can be previewed, migrated, and used by import', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, '\uFEFF' + JSON.stringify(valid), 'utf8');
    const preview = await h.dataService.previewMigration();
    assert.equal(preview.status, 'ready');
    const importedPath = path.join(dir, 'imported.json');
    const imported = await h.dataService.importState({
      path: importedPath, text: '\uFEFF' + JSON.stringify(valid), confirm: true,
    });
    assert.equal(imported.ok, true);
    assert.equal(imported.snapshot.state.status, 'ok');
  });
});

test('an external modification after preview causes a revision conflict and is not overwritten', async () => {
  await withTempDir(async (dir) => {
    const h = harness(dir);
    await fsp.writeFile(h.file, JSON.stringify(valid), 'utf8');
    const preview = await h.dataService.previewMigration();
    await fsp.writeFile(h.file, JSON.stringify({ ...valid, mood: '外部程序修改' }, null, 2), 'utf8');
    const conflict = await h.dataService.migrate({ expectedRevision: preview.revision, confirm: true });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'revision-conflict');
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).mood, '外部程序修改');
    assert.equal(JSON.parse(await fsp.readFile(h.file, 'utf8')).schema_version, undefined);
  });
});
