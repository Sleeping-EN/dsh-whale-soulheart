import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CLI = path.join(repo, 'scripts', 'h-memory-portable.mjs');
const READER = path.join(repo, 'examples', 'h-memory-portable-reader.mjs');
const WARNING_FILTER = new URL('../scripts/lib/sqlite-warning-filter.mjs', import.meta.url).href;
const scope = { workspaceId: 'ws-cli', sessionId: 'session-cli', contextAudience: 'owner' };
function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 60000, windowsHide: true });
}

test('H 4.16 offline CLI exports, verifies, reads without plugin imports and rebuilds into a brand-new directory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-h416-cli-'));
  const sourceDir = path.join(root, 'source');
  const now = Date.parse('2026-12-29T10:00:00.000Z');
  const service = createHMemoryService({ dataDir: sourceDir, now: () => now });
  let dbPath = null; let memoryId = null;
  try {
    const created = service.addCandidate(scope, { content: '合成离线经历 可读正文', audience: ['owner'] });
    assert.equal(service.confirm(scope, created.memoryId).ok, true);
    memoryId = created.memoryId;
    assert.equal(service.h416.setProtection(scope, memoryId, { pinned: true, protected: true, reason: '合成离线保护' }).ok, true);
    assert.equal(service.h416.setEventTime(scope, memoryId, { eventAt: '2026-12-28T22:00:00+08:00', timeZone: 'Asia/Shanghai', precision: 'minute' }).ok, true);
    dbPath = service.store.dbPath;
  } finally { service.close(); }
  try {
    const backupPath = path.join(root, 'backup.json');
    let result = run(CLI, ['export', '--db', dbPath, '--workspace', 'ws-cli', '--out', backupPath, '--mode', 'backup']);
    assert.equal(result.status, 0, result.stderr);
    const exported = JSON.parse(result.stdout);
    assert.equal(exported.ok, true);
    assert.equal(exported.summary.mode, 'backup');
    assert.equal(fs.existsSync(backupPath), true);
    assert.equal(fs.existsSync(path.join(root, 'backup.readable.md')), true);
    const archive = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(archive.checksum.algorithm, 'sha256');
    const readerResult = run(READER, [backupPath, memoryId]);
    assert.equal(readerResult.status, 0, readerResult.stderr);
    assert.ok(readerResult.stdout.includes('Archive verified: soulheart-h-memory-portable schema v1'));
    assert.ok(readerResult.stdout.includes('合成离线经历 可读正文'));
    assert.ok(readerResult.stdout.includes('2026-12-28T22:00:00+08:00'));
    assert.ok(readerResult.stdout.includes('合成离线保护'));
    result = run(CLI, ['inspect', '--archive', backupPath]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).summary.checksum, archive.checksum.value);
    result = run(CLI, ['read', '--archive', backupPath, '--memory', memoryId]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('合成离线经历 可读正文'));
    const target = path.join(root, 'new-target');
    result = run(CLI, ['rebuild', '--archive', backupPath, '--out', target]);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stderr).code, 'confirmation-required');
    assert.equal(fs.existsSync(target), false);
    result = run(CLI, ['rebuild', '--archive', backupPath, '--out', target, '--confirm']);
    assert.equal(result.status, 0, result.stderr);
    const rebuilt = JSON.parse(result.stdout);
    assert.equal(rebuilt.ok, true);
    assert.equal(rebuilt.verified, true);
    assert.equal(rebuilt.diff.identical, true);
    assert.equal(rebuilt.authorizationRestored, false);
    const reopened = createHMemoryService({ dataDir: target, now: () => now });
    try {
      assert.equal(reopened.store.memoryRow(memoryId).content, '合成离线经历 可读正文');
      assert.equal(reopened.h416.detail(scope, memoryId).meta.protected, true);
      assert.equal(reopened.h416.detail(scope, memoryId).times.eventAt, '2026-12-28T22:00:00+08:00');
    } finally { reopened.close(); }
    result = run(CLI, ['rebuild', '--archive', backupPath, '--out', target, '--confirm']);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stderr).code, 'target-already-exists');
    const sharePath = path.join(root, 'share.json');
    result = run(CLI, ['export', '--db', dbPath, '--workspace', 'ws-cli', '--out', sharePath, '--mode', 'share']);
    assert.equal(result.status, 0, result.stderr);
    const share = JSON.parse(fs.readFileSync(sharePath, 'utf8'));
    assert.equal(share.mode, 'share');
    assert.equal(share.manifest.rebuildable, false);
    assert.equal(fs.readFileSync(sharePath, 'utf8').includes('session-cli'), false);
    const tampered = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    tampered.checksum.value = '0'.repeat(64);
    const tamperedPath = path.join(root, 'tampered.json');
    fs.writeFileSync(tamperedPath, JSON.stringify(tampered), 'utf8');
    const readerBad = run(READER, [tamperedPath]);
    assert.notEqual(readerBad.status, 0);
    assert.match(readerBad.stderr, /Checksum mismatch/);
    const cliBad = run(CLI, ['inspect', '--archive', tamperedPath]);
    assert.equal(cliBad.status, 1);
    assert.equal(JSON.parse(cliBad.stderr).code, 'archive-checksum-mismatch');
  } finally {
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
});

test('H 4.16 offline CLI suppresses only the Node SQLite experimental warning before loading H modules', () => {
  const script = [
    `import { suppressSqliteExperimentalWarning } from ${JSON.stringify(WARNING_FILTER)};`,
    'suppressSqliteExperimentalWarning();',
    "process.emitWarning('SQLite is an experimental feature and might change at any time', 'ExperimentalWarning');",
    "process.emitWarning('Another experimental warning', 'ExperimentalWarning');",
    'await new Promise((resolve) => setTimeout(resolve, 25));',
  ].join('\n');
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr.includes('SQLite is an experimental feature'), false, child.stderr);
  assert.match(child.stderr, /Another experimental warning/);
  const cli = fs.readFileSync(CLI, 'utf8');
  assert.ok(cli.includes("from './lib/sqlite-warning-filter.mjs'"));
  const filterAt = cli.indexOf('suppressSqliteExperimentalWarning();');
  const storeAt = cli.indexOf("await import('../src/host/h-memory-store.js')");
  const archiveAt = cli.indexOf("await import('../src/host/h-memory-416-archive.js')");
  assert.ok(filterAt >= 0 && storeAt > filterAt && archiveAt > filterAt, 'H modules must load only after the warning filter is installed');
});
