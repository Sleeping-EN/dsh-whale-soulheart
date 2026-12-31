import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createUpgradeService } from '../src/host/upgrade-service.js';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CLI = path.join(repo, 'scripts', 'soulheart-restore-snapshot.mjs');
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const WS = 'ws_w2_snapshot';
const OWNER_SCOPE = { workspaceId: WS, sessionId: 'owner-view', contextAudience: 'owner' };

function run(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 120000, windowsHide: true });
}
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
}
function fingerprint(root) {
  const out = {};
  if (!fs.existsSync(root)) return out;
  const walk = (directory, relative = '') => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute, child);
      else if (entry.isFile()) {
        const stat = fs.statSync(absolute);
        out[child] = { bytes: stat.size, mtimeMs: stat.mtimeMs, sha256: sha256(fs.readFileSync(absolute)) };
      }
    }
  };
  walk(root);
  return out;
}

function setupSnapshot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-w2-snapshot-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dataRoot = path.join(root, 'soulheart-data');
  writeFile(path.join(dataRoot, 'config.json'), `${JSON.stringify({ dataSource: 'synthetic' })}\n`);
  writeFile(path.join(dataRoot, 'a-routine.json'), `${JSON.stringify({ version: 1, synthetic: true })}\n`);
  writeFile(path.join(dataRoot, 'c-mood', 'c-user-mood.json'), `${JSON.stringify({ mood: 'synthetic-calm' })}\n`);
  writeFile(path.join(dataRoot, 'workspace-bindings.json'), `${JSON.stringify({ workspaces: [] })}\n`);

  const hService = createHMemoryService({ dataDir: path.join(dataRoot, 'h-memory'), now: () => NOW });
  let memoryId;
  try {
    const created = hService.addCandidate(OWNER_SCOPE, { content: '合成快照记忆 海盐气泡', audience: ['owner'] });
    assert.equal(created.ok, true, JSON.stringify(created));
    memoryId = created.memoryId;
    assert.equal(hService.confirm(OWNER_SCOPE, memoryId).ok, true);
  } finally { hService.close(); }

  const rhythmPath = writeFile(path.join(root, 'workspace', 'rhythm.json'), `${JSON.stringify({ syntheticRhythm: true })}\n`);
  const upgrade = createUpgradeService({
    dataRoot, settingsPath: path.join(dataRoot, 'config.json'),
    packageMetadata: { name: 'dsh-whale-soulheart', version: '4.19.0' },
    profile: { name: 'synthetic', dir: path.join(root, 'profile'), dshHome: root },
    now: () => NOW, rhythmPath,
  });
  const snapshot = upgrade.snapshot({ label: 'w2-pre-upgrade', reason: 'synthetic-snapshot', snapshotId: 'snap_w2_test' });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  assert.equal(snapshot.manifest.sqlite.length, 1);
  assert.equal(snapshot.manifest.files.some((entry) => entry.external === true && entry.path === 'external/rhythm.json'), true);
  return { root, dataRoot, rhythmPath, snapshotId: snapshot.snapshotId, manifest: snapshot.manifest, memoryId,
    snapshotDir: snapshot.snapshotPath };
}

function jsonOut(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('W2 snapshot list and plan are read-only, verify hashes and never create the target', (t) => {
  const { root, dataRoot, snapshotId, manifest, rhythmPath } = setupSnapshot(t);
  const beforeData = fingerprint(dataRoot);
  const beforeRhythm = fingerprint(path.dirname(rhythmPath));
  const target = path.join(root, 'isolated-target');
  const list = jsonOut(run(['list', '--data-root', dataRoot]));
  assert.equal(list.ok, true);
  assert.equal(list.command, 'list');
  assert.equal(list.readOnly, true);
  assert.equal(list.exists, true);
  const listed = list.snapshots.find((entry) => entry.snapshotId === snapshotId);
  assert.ok(listed, 'the new snapshot is listed');
  assert.equal(listed.valid, true);
  assert.equal(listed.hashesVerified, true);
  assert.equal(listed.sqliteCount, 1);
  assert.equal(listed.externalFiles, 1);
  assert.equal(listed.fileCount, manifest.files.length);
  assert.match(listed.manifestSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(fingerprint(dataRoot), beforeData, 'list is read-only');
  assert.deepEqual(fingerprint(path.dirname(rhythmPath)), beforeRhythm);

  const plan = jsonOut(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target]));
  assert.equal(plan.ok, true);
  assert.equal(plan.command, 'plan');
  assert.equal(plan.readOnly, true);
  assert.equal(plan.snapshot.snapshotId, snapshotId);
  assert.equal(plan.target.acceptable, true);
  assert.equal(plan.target.exists, false);
  assert.equal(plan.includeExternal, false);
  assert.equal(fs.existsSync(target), false, 'plan never creates the target');
  const configEntry = plan.entries.find((entry) => entry.snapshotPath === 'json/config.json');
  assert.ok(configEntry);
  assert.equal(configEntry.action, 'restore');
  assert.equal(configEntry.targetPath, 'soulheart/config.json');
  const sqliteEntry = plan.entries.find((entry) => entry.snapshotPath === 'sqlite/h-memory/h-memory.sqlite');
  assert.ok(sqliteEntry);
  assert.equal(sqliteEntry.targetPath, 'soulheart/h-memory/h-memory.sqlite');
  const externalEntry = plan.entries.find((entry) => entry.snapshotPath === 'external/rhythm.json');
  assert.ok(externalEntry);
  assert.equal(externalEntry.action, 'skip');
  assert.equal(externalEntry.reason, 'external-not-included');
  assert.equal(plan.skippedExternalCount, 1);
  assert.equal(plan.entries.some((entry) => entry.targetPath?.startsWith('soulheart/upgrade')), false);
  assert.equal(plan.entries.some((entry) => entry.targetPath?.includes('journal')), false);
  assert.equal(Array.isArray(plan.nextSteps), true);
  assert.ok(plan.nextSteps.some((step) => step.includes('不是原 profile 的替换')));
  assert.ok(plan.restoreCommand.includes('restore'));
  assert.deepEqual(fingerprint(dataRoot), beforeData, 'plan is read-only');
  assert.equal(fs.existsSync(target), false);

  const withExternal = jsonOut(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId,
    '--target-dsh-home', target, '--include-external']));
  const externalIncluded = withExternal.entries.find((entry) => entry.snapshotPath === 'external/rhythm.json');
  assert.equal(externalIncluded.action, 'restore');
  assert.equal(externalIncluded.targetPath, 'restored-external/rhythm.json');
  assert.equal(withExternal.skippedExternalCount, 0);
  assert.equal(fs.existsSync(target), false);

  const noConfirm = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target]);
  assert.equal(noConfirm.status, 1);
  assert.equal(JSON.parse(noConfirm.stderr).code, 'confirmation-required');
  assert.equal(fs.existsSync(target), false);
});

test('W2 snapshot restore writes only a brand-new isolated target, verifies every hash and leaves the source untouched', (t) => {
  const { root, dataRoot, snapshotId, manifest, memoryId, rhythmPath } = setupSnapshot(t);
  const beforeData = fingerprint(dataRoot);
  const beforeRhythm = fingerprint(path.dirname(rhythmPath));
  const target = path.join(root, 'isolated-restore');
  const list = jsonOut(run(['list', '--data-root', dataRoot]));
  const manifestSha = list.snapshots.find((entry) => entry.snapshotId === snapshotId).manifestSha256;
  const restored = jsonOut(run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId,
    '--target-dsh-home', target, '--confirm']));
  assert.equal(restored.ok, true);
  assert.equal(restored.command, 'restore');
  assert.equal(restored.sourceTouched, false);
  assert.equal(restored.autoSwitch, false);
  assert.equal(restored.autoStartDsh, false);
  assert.equal(restored.snapshot.snapshotId, snapshotId);
  assert.equal(restored.snapshot.manifestSha256, manifestSha);
  assert.equal(restored.target.dshHome, path.resolve(target));
  assert.equal(restored.target.soulheartDataRoot, path.join(path.resolve(target), 'soulheart'));
  assert.equal(restored.external.includeExternal, false);
  assert.deepEqual(restored.external.restored, []);
  assert.equal(restored.files.every((file) => file.verified === true), true);
  assert.equal(restored.files.some((file) => file.external === true), false);
  assert.ok(restored.nextSteps.some((step) => step.includes('隔离')));
  assert.ok(restored.nextSteps.some((step) => step.includes('不自动切换') || step.includes('没有自动切换')));
  const receiptPath = path.join(target, 'restore-receipt.json');
  assert.equal(restored.receiptPath, receiptPath);
  assert.equal(fs.existsSync(receiptPath), true);
  const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  assert.equal(receipt.format, 'soulheart-restore-receipt');
  assert.equal(receipt.schemaVersion, 1);
  assert.equal(receipt.sourceTouched, false);
  assert.equal(receipt.autoSwitch, false);
  assert.equal(receipt.snapshot.snapshotId, snapshotId);
  assert.equal(receipt.snapshot.manifestSha256, manifestSha);
  assert.equal(receipt.files.length,
    manifest.files.filter((entry) => entry.external !== true).length + manifest.sqlite.length);
  for (const file of receipt.files) {
    const absolute = path.join(target, ...file.targetPath.split('/'));
    assert.equal(fs.existsSync(absolute), true, `restored ${file.targetPath}`);
    assert.equal(sha256(fs.readFileSync(absolute)), file.sha256, `hash of ${file.targetPath}`);
    assert.equal(fs.statSync(absolute).size, file.bytes);
  }
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'config.json')), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'soulheart', 'config.json'), 'utf8')).dataSource, 'synthetic');
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'h-memory', 'h-memory.sqlite')), true);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'a-routine.json')), true);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'c-mood', 'c-user-mood.json')), true);
  const sqliteEntry = manifest.sqlite.find((entry) => entry.path === 'sqlite/h-memory/h-memory.sqlite');
  assert.equal(sha256(fs.readFileSync(path.join(target, 'soulheart', 'h-memory', 'h-memory.sqlite'))), sqliteEntry.sha256);
  // upgrade/ snapshots, journal and external rhythm are never copied.
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'upgrade')), false);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'upgrade', 'snapshots')), false);
  assert.equal(fs.existsSync(path.join(target, 'restored-external')), false);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'rhythm.json')), false);

  const restoredService = createHMemoryService({ dataDir: path.join(target, 'soulheart', 'h-memory'), now: () => NOW });
  try {
    assert.equal(restoredService.store.memoryRow(memoryId).content, '合成快照记忆 海盐气泡');
  } finally { restoredService.close(); }
  assert.deepEqual(fingerprint(dataRoot), beforeData, 'restore never writes the source data root or snapshot dir');
  assert.deepEqual(fingerprint(path.dirname(rhythmPath)), beforeRhythm, 'restore never writes the external workspace file');

  const again = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target, '--confirm']);
  assert.equal(again.status, 1);
  assert.equal(JSON.parse(again.stderr).code, 'target-not-empty');
  const occupied = path.join(root, 'occupied');
  writeFile(path.join(occupied, 'keep.txt'), 'keep');
  const reject = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', occupied, '--confirm']);
  assert.equal(reject.status, 1);
  assert.equal(JSON.parse(reject.stderr).code, 'target-not-empty');
  assert.equal(fs.readFileSync(path.join(occupied, 'keep.txt'), 'utf8'), 'keep');
  assert.equal(fs.existsSync(path.join(occupied, 'soulheart')), false);

  const empty = path.join(root, 'empty-target');
  fs.mkdirSync(empty);
  const intoEmpty = jsonOut(run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', empty, '--confirm']));
  assert.equal(intoEmpty.ok, true);
  assert.equal(fs.existsSync(path.join(empty, 'soulheart', 'config.json')), true);
});

test('W2 snapshot restore --include-external places rhythm only under restored-external and marks the receipt', (t) => {
  const { root, dataRoot, snapshotId, rhythmPath, memoryId } = setupSnapshot(t);
  const beforeRhythm = fingerprint(path.dirname(rhythmPath));
  const beforeData = fingerprint(dataRoot);
  const target = path.join(root, 'isolated-with-external');
  const restored = jsonOut(run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId,
    '--target-dsh-home', target, '--confirm', '--include-external']));
  assert.equal(restored.external.includeExternal, true);
  assert.deepEqual(restored.external.restored, ['restored-external/rhythm.json']);
  assert.equal(fs.existsSync(path.join(target, 'restored-external', 'rhythm.json')), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'restored-external', 'rhythm.json'), 'utf8')).syntheticRhythm, true);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'rhythm.json')), false);
  assert.equal(fs.existsSync(path.join(target, 'soulheart', 'restored-external')), false);
  assert.ok(restored.external.note.includes('restored-external/'));
  const receipt = JSON.parse(fs.readFileSync(path.join(target, 'restore-receipt.json'), 'utf8'));
  assert.equal(receipt.external.includeExternal, true);
  assert.deepEqual(receipt.external.restored, ['restored-external/rhythm.json']);
  assert.equal(receipt.files.filter((file) => file.external === true).length, 1);
  assert.deepEqual(fingerprint(path.dirname(rhythmPath)), beforeRhythm, 'external source file is untouched');
  assert.deepEqual(fingerprint(dataRoot), beforeData);
  const restoredService = createHMemoryService({ dataDir: path.join(target, 'soulheart', 'h-memory'), now: () => NOW });
  try { assert.equal(restoredService.store.memoryRow(memoryId).status, 'active'); } finally { restoredService.close(); }
});

test('W2 snapshot plan/restore reject tampered files, bad manifests, unsafe paths and targets inside the source', (t) => {
  const { root, dataRoot, snapshotId, snapshotDir } = setupSnapshot(t);
  const configPath = path.join(snapshotDir, 'json', 'config.json');
  const manifestPath = path.join(snapshotDir, 'manifest.json');
  const originalConfig = fs.readFileSync(configPath);
  const originalManifest = fs.readFileSync(manifestPath);
  const target = path.join(root, 'should-not-exist');

  fs.appendFileSync(configPath, 'tamper');
  let plan = run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target]);
  assert.equal(plan.status, 1);
  assert.equal(JSON.parse(plan.stderr).code, 'snapshot-file-size-mismatch');
  let restore = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target, '--confirm']);
  assert.equal(restore.status, 1);
  assert.equal(JSON.parse(restore.stderr).code, 'snapshot-file-size-mismatch');
  assert.equal(fs.existsSync(target), false);
  const listedBad = jsonOut(run(['list', '--data-root', dataRoot]));
  assert.equal(listedBad.snapshots.find((entry) => entry.snapshotId === snapshotId).valid, false);

  // Same length, different bytes -> sha256 mismatch.
  const altered = Buffer.from(originalConfig);
  altered[0] = altered[0] === 0x7b ? 0x5b : 0x7b;
  fs.writeFileSync(configPath, altered);
  plan = run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId]);
  assert.equal(plan.status, 1);
  assert.equal(JSON.parse(plan.stderr).code, 'snapshot-file-sha256-mismatch');
  restore = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId, '--target-dsh-home', target, '--confirm']);
  assert.equal(restore.status, 1);
  assert.equal(JSON.parse(restore.stderr).code, 'snapshot-file-sha256-mismatch');
  assert.equal(fs.existsSync(target), false);
  fs.writeFileSync(configPath, originalConfig);

  const tamperManifest = (mutate) => {
    const manifest = JSON.parse(originalManifest.toString('utf8'));
    mutate(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  };
  tamperManifest((manifest) => { manifest.snapshotId = 'other-snapshot'; });
  assert.equal(JSON.parse(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId]).stderr).code, 'snapshot-id-mismatch');
  tamperManifest((manifest) => { manifest.schemaVersion = 2; });
  assert.equal(JSON.parse(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId]).stderr).code, 'snapshot-schema-unsupported');
  tamperManifest((manifest) => { manifest.files[0].path = 'json/upgrade/journal.json'; });
  assert.equal(JSON.parse(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId]).stderr).code, 'snapshot-unsafe-path');
  tamperManifest((manifest) => { manifest.files[0].path = 'json/installation.json'; });
  assert.equal(JSON.parse(run(['plan', '--data-root', dataRoot, '--snapshot', snapshotId]).stderr).code, 'snapshot-unsafe-path');
  fs.writeFileSync(manifestPath, originalManifest);

  const inside = run(['restore', '--data-root', dataRoot, '--snapshot', snapshotId,
    '--target-dsh-home', path.join(dataRoot, 'nested-target'), '--confirm']);
  assert.equal(inside.status, 1);
  assert.equal(JSON.parse(inside.stderr).code, 'target-inside-source');
  assert.equal(fs.existsSync(path.join(dataRoot, 'nested-target')), false);

  const missing = run(['plan', '--data-root', dataRoot, '--snapshot', 'snap_does_not_exist']);
  assert.equal(missing.status, 1);
  assert.equal(JSON.parse(missing.stderr).code, 'snapshot-not-found');
  const unsafeId = run(['plan', '--data-root', dataRoot, '--snapshot', '..']);
  assert.equal(unsafeId.status, 1);
  assert.equal(JSON.parse(unsafeId.stderr).code, 'snapshot-id-invalid');

  const emptyRoot = path.join(root, 'no-snapshots-data-root');
  fs.mkdirSync(emptyRoot);
  const emptyList = jsonOut(run(['list', '--data-root', emptyRoot]));
  assert.equal(emptyList.ok, true);
  assert.equal(emptyList.exists, false);
  assert.deepEqual(emptyList.snapshots, []);
});
