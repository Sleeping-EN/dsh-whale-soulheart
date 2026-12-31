import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CLI = path.join(repo, 'scripts', 'h-memory-portable.mjs');
const WS = 'ws_w2_cli';
const PURPOSE = 'w2-cli-purpose';
const FISH_A = 'fish_w2_cli_a';
const FISH_B = 'fish_w2_cli_b';
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const OWNER_SCOPE = { workspaceId: WS, sessionId: 'owner-view', contextAudience: 'owner' };

function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 120000, windowsHide: true });
}
function binding(ownerId, sessionId) {
  return { ok: true, binding: { ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
    channelId: `ch-${sessionId}`, channelRevision: 1 } };
}
function resolutions() {
  return { 'session-a': binding(FISH_A, 'session-a'), 'session-b': binding(FISH_B, 'session-b') };
}

function setupArchive(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-w2-cli-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const map = resolutions();
  const service = createHMemoryService({
    dataDir: path.join(root, 'source'), now: () => NOW,
    resolveBinding: (sessionId) => map[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
  let dbPath; let memA; let memB; let unowned;
  try {
    const h = service.h416;
    assert.equal(h.setPolicy(OWNER_SCOPE, {
      discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
      contextEnabled: true, contextPurpose: PURPOSE, allowedSources: ['conversation'],
    }).ok, true);
    for (const sessionId of ['session-a', 'session-b']) {
      assert.equal(service.grant(OWNER_SCOPE, {
        subjectId: `agent:${sessionId}`, actions: ['read', 'context', 'write', 'reinforce'], purposes: [PURPOSE],
      }).ok, true);
    }
    const propose = (sessionId, content, evidence) => {
      const created = h.proposeCandidate({ workspaceId: WS, sessionId }, {
        actor: `agent:${sessionId}`, purpose: PURPOSE, sourceKind: 'conversation', content, evidenceText: evidence,
      });
      assert.equal(created.ok, true, JSON.stringify(created));
      assert.equal(service.confirm(OWNER_SCOPE, created.memoryId).ok, true);
      return created.memoryId;
    };
    memA = propose('session-a', '合成CLI记忆 鲸歌 不可泄露正文', '合成原句甲');
    memB = propose('session-b', '合成CLI记忆 浪花 不可泄露正文', '合成原句乙');
    const created = service.addCandidate(OWNER_SCOPE, { content: '合成CLI无主记录 贝壳 不可泄露正文', audience: ['owner'] });
    assert.equal(created.ok, true);
    unowned = created.memoryId;
    assert.equal(service.confirm(OWNER_SCOPE, unowned).ok, true);
    dbPath = service.store.dbPath;
  } finally { service.close(); }
  const backupPath = path.join(root, 'backup.json');
  const exported = run(CLI, ['export', '--db', dbPath, '--workspace', WS, '--out', backupPath, '--mode', 'backup']);
  assert.equal(exported.status, 0, exported.stderr);
  const archive = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  return { root, backupPath, archive, memA, memB, unowned, map };
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}
function targetEnv(overrides = {}) {
  return {
    format: 'soulheart-h-target-env', schemaVersion: 1, environmentId: 'env_w2_cli',
    workspaceId: WS, generatedAt: '2026-12-30T11:00:00.000Z',
    individuals: [
      { ownerId: FISH_A, workspaceId: WS, status: 'active', label: '甲鱼显示名' },
      { ownerId: FISH_B, workspaceId: WS, status: 'active', label: '乙鱼显示名' },
    ],
    ...overrides,
  };
}
function ownerMap(archive, entries = [{ sourceOwnerId: FISH_A, targetOwnerId: FISH_B }], overrides = {}) {
  return {
    format: 'soulheart-h-owner-map', schemaVersion: 1, archiveId: archive.archiveId,
    archiveSha256: archive.checksum.value, workspaceId: archive.scopeId,
    confirmed: { by: 'owner', at: '2026-12-30T11:05:00.000Z' }, entries, ...overrides,
  };
}
function openRestored(target, map) {
  return createHMemoryService({
    dataDir: target, now: () => NOW,
    resolveBinding: (sessionId) => map[sessionId] ?? { ok: false, code: 'channel-not-bound' },
  });
}
function assertNoSecrets(text, { memA, memB, unowned }) {
  for (const secret of [FISH_A, FISH_B, memA, memB, unowned, '鲸歌', '浪花', '贝壳', '合成', 'session-a', 'session-b', 'owner-view', '甲鱼显示名', '乙鱼显示名']) {
    assert.equal(text.includes(secret), false, `redacted output must not contain ${secret}`);
  }
  assert.equal(text.includes('ownerId'), false);
}

test('W2 CLI preflight is read-only, repeatable, clears --out and reports preserved-unverified fishVisible:false', (t) => {
  const { root, backupPath, memA, memB, unowned } = setupArchive(t);
  const outDir = path.join(root, 'would-be-target');
  const reportPath = path.join(root, 'reports', 'preflight.json');
  const args = ['preflight', '--archive', backupPath, '--out', outDir, '--report', reportPath];
  const first = run(CLI, args);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(fs.existsSync(outDir), false, 'preflight never creates --out');
  const parsed = JSON.parse(first.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'preflight');
  assert.equal(parsed.readOnly, true);
  assert.equal(parsed.ownership.mapping, 'preserved-unverified');
  assert.equal(parsed.ownership.fishVisible, false);
  assert.equal(parsed.ownership.preservedFishVisible, false);
  assert.equal(parsed.ownership.verifiedRows, 0);
  assert.equal(parsed.ownership.preservedRows, 2);
  assert.equal(parsed.ownership.unownedMemories, 3);
  assert.deepEqual(parsed.ownership.codes, { 'target-environment-unverified': 2 });
  assert.equal(parsed.target, null);
  assert.equal(parsed.ownerMap, null);
  assert.equal(parsed.wouldWrite.directory, path.resolve(outDir));
  assert.equal(parsed.wouldWrite.exists, false);
  assert.equal(parsed.report.path, path.resolve(reportPath));
  assert.ok(parsed.recoverySteps.some((step) => step.includes('preserved-unverified')));
  assert.equal(fs.existsSync(reportPath), true);
  const reportText = fs.readFileSync(reportPath, 'utf8');
  const report = JSON.parse(reportText);
  assert.equal(report.format, 'soulheart-h-recovery-report');
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.kind, 'preflight');
  assert.equal('generatedAt' in report, false);
  assert.equal(report.ownership.fishVisible, false);
  assert.equal(report.ownership.preservedFishVisible, false);
  assert.equal(report.counts.memories, 3);
  assert.equal(report.counts.preservedRows, 2);
  assert.equal(report.counts.verifiedRows, 0);
  assert.equal(report.counts.grantsInactive, true);
  assert.equal(report.counts.grantBindingsImported, 0);
  assertNoSecrets(reportText, { memA, memB, unowned });
  const mtimeAfterFirst = fs.statSync(reportPath).mtimeMs;
  const firstStdout = first.stdout;

  const second = run(CLI, args);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(second.stdout, firstStdout, 'repeated preflight with the same inputs prints identical JSON');
  assert.equal(fs.readFileSync(reportPath, 'utf8'), reportText, 'identical report is reused without rewriting');
  assert.equal(fs.statSync(reportPath).mtimeMs, mtimeAfterFirst);
  assert.equal(fs.existsSync(outDir), false);
  assert.equal(fs.readdirSync(root).includes('would-be-target'), false);

  const reportMdPath = path.join(root, 'reports', 'preflight.md');
  const md = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir, '--report', reportMdPath]);
  assert.equal(md.status, 0, md.stderr);
  const mdText = fs.readFileSync(reportMdPath, 'utf8');
  assert.ok(mdText.includes('# Soulheart H 恢复报告（脱敏）'));
  assert.ok(mdText.includes('preserved-unverified'));
  assertNoSecrets(mdText, { memA, memB, unowned });
  assert.equal(fs.existsSync(outDir), false);

  const withoutOut = run(CLI, ['preflight', '--archive', backupPath]);
  assert.equal(withoutOut.status, 0, withoutOut.stderr);
  const noOut = JSON.parse(withoutOut.stdout);
  assert.equal(noOut.wouldWrite, null);
  assert.equal(noOut.ownership.mapping, 'preserved-unverified');
  assert.equal(noOut.ownership.fishVisible, false);
});

test('W2 CLI preflight validates target/map pairs and never creates --out on failures', (t) => {
  const { root, backupPath, archive, memA, memB, unowned } = setupArchive(t);
  const envPath = writeJson(path.join(root, 'target-env.json'), targetEnv());
  const mapPath = writeJson(path.join(root, 'owner-map.json'), ownerMap(archive));
  const outDir = path.join(root, 'target-with-map');
  const ok = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir, '--target', envPath, '--map', mapPath]);
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.ownership.mapping, 'target-resolved');
  assert.equal(parsed.ownership.fishVisible, true);
  assert.equal(parsed.ownership.preservedFishVisible, false);
  assert.equal(parsed.ownership.verifiedRows, 1);
  assert.equal(parsed.ownership.preservedRows, 1);
  assert.deepEqual(parsed.ownership.codes, { 'owner-unmapped': 1 });
  assert.equal(parsed.target.environmentId, 'env_w2_cli');
  assert.equal(parsed.target.workspaceId, WS);
  assert.match(parsed.target.digest, /^[0-9a-f]{64}$/);
  assert.equal(parsed.ownerMap.confirmedBy, 'owner');
  assert.match(parsed.ownerMap.digest, /^[0-9a-f]{64}$/);
  assert.equal(fs.existsSync(outDir), false, 'preflight with a map still never creates --out');
  assertNoSecrets(ok.stdout, { memA, memB, unowned });

  const onlyTarget = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir, '--target', envPath]);
  assert.equal(onlyTarget.status, 1);
  assert.equal(JSON.parse(onlyTarget.stderr).code, 'target-environment-and-owner-map-required');
  assert.equal(fs.existsSync(outDir), false);

  const unconfirmedPath = writeJson(path.join(root, 'unconfirmed.json'), ownerMap(archive, undefined, {
    confirmed: { by: 'agent', at: '2026-12-30T11:05:00.000Z' },
  }));
  const unconfirmed = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir, '--target', envPath, '--map', unconfirmedPath]);
  assert.equal(unconfirmed.status, 1);
  assert.equal(JSON.parse(unconfirmed.stderr).code, 'owner-map-not-confirmed');
  assert.equal(fs.existsSync(outDir), false);

  const missingMap = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir, '--target', envPath, '--map', path.join(root, 'missing-map.json')]);
  assert.equal(missingMap.status, 1);
  assert.equal(JSON.parse(missingMap.stderr).code, 'owner-map-not-found');
  assert.equal(fs.existsSync(outDir), false);

  const collisionPath = writeJson(path.join(root, 'collision.json'), ownerMap(archive, [
    { sourceOwnerId: FISH_A, targetOwnerId: FISH_B },
    { sourceOwnerId: FISH_B, targetOwnerId: FISH_B },
  ]));
  const collision = run(CLI, ['preflight', '--archive', backupPath, '--target', envPath, '--map', collisionPath]);
  assert.equal(collision.status, 1);
  assert.equal(JSON.parse(collision.stderr).code, 'owner-mapping-conflict');

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'sentinel.txt'), 'keep-me', 'utf8');
  const existing = run(CLI, ['preflight', '--archive', backupPath, '--out', outDir]);
  assert.equal(existing.status, 1);
  assert.equal(JSON.parse(existing.stderr).code, 'target-already-exists');
  assert.equal(fs.readFileSync(path.join(outDir, 'sentinel.txt'), 'utf8'), 'keep-me');
  assert.equal(fs.existsSync(path.join(outDir, 'reports')), false);
});

test('W2 CLI rebuild without a map succeeds with preserved-unverified rows kept outside the fish gate', (t) => {
  const { root, backupPath, archive, memA, memB, unowned, map } = setupArchive(t);
  const target = path.join(root, 'target-no-map');
  const reportPath = path.join(root, 'reports', 'rebuild.json');
  const result = run(CLI, ['rebuild', '--archive', backupPath, '--out', target, '--confirm', '--report', reportPath]);
  assert.equal(result.status, 0, result.stderr);
  const rebuilt = JSON.parse(result.stdout);
  assert.equal(rebuilt.ok, true);
  assert.equal(rebuilt.command, 'rebuild');
  assert.equal(rebuilt.verified, true);
  assert.equal(rebuilt.diff.identical, true);
  assert.equal(rebuilt.authorizationRestored, false);
  assert.equal(rebuilt.grantsInactive, true);
  assert.equal(rebuilt.ownership.mapping, 'preserved-unverified');
  assert.equal(rebuilt.ownership.fishVisible, false);
  assert.equal(rebuilt.ownership.preservedFishVisible, false);
  assert.equal(rebuilt.ownership.importedRows, 0);
  assert.equal(rebuilt.ownership.unassignedRows, 2);
  assert.equal(rebuilt.ownership.verifiedRows, 0);
  assert.equal(rebuilt.ownership.preservedRows, 2);
  assert.equal(rebuilt.ownership.unownedMemories, 3);
  assert.equal(rebuilt.ownership.environmentId, null);
  assert.deepEqual(rebuilt.ownership.codes, { 'target-environment-unverified': 2 });
  assert.equal(rebuilt.report.path, path.resolve(reportPath));
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  assert.equal(report.format, 'soulheart-h-recovery-report');
  assert.equal(report.kind, 'rebuild');
  assert.equal(report.generatedAt, rebuilt.verifiedAt);
  assert.equal(report.ownership.mapping, 'preserved-unverified');
  assert.equal(report.ownership.fishVisible, false);
  assert.equal(report.ownership.preservedFishVisible, false);
  assert.equal(report.counts.preservedRows, 2);
  assert.equal(report.counts.verifiedRows, 0);
  assertNoSecrets(fs.readFileSync(reportPath, 'utf8'), { memA, memB, unowned });

  const restored = openRestored(target, map);
  try {
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n, 2);
    assert.equal(restored.store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0);
    assert.equal(restored.store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n, 0);
    assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_A, workspaceId: WS }), false);
    assert.equal(restored.h416.ownsMemory(memB, { ownerId: FISH_B, workspaceId: WS }), false);
    assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_B, workspaceId: WS }), false);
    assert.ok(restored.search(OWNER_SCOPE, { query: '合成CLI记忆' }).items.some((item) => item.memory.id === memA),
      'owner search still sees preserved records');
  } finally { restored.close(); }

  const again = run(CLI, ['rebuild', '--archive', backupPath, '--out', target, '--confirm']);
  assert.equal(again.status, 1);
  assert.equal(JSON.parse(again.stderr).code, 'target-already-exists');

  const occupiedReport = path.join(root, 'occupied-report.json');
  fs.writeFileSync(occupiedReport, '{"old":true}\n', 'utf8');
  const newTarget = path.join(root, 'target-with-existing-report');
  const beforeReport = run(CLI, ['rebuild', '--archive', backupPath, '--out', newTarget, '--confirm', '--report', occupiedReport]);
  assert.equal(beforeReport.status, 1);
  assert.equal(JSON.parse(beforeReport.stderr).code, 'report-already-exists');
  assert.equal(fs.existsSync(newTarget), false);
  assert.equal(fs.readFileSync(occupiedReport, 'utf8'), '{"old":true}\n');

  const insideTarget = path.join(root, 'target-report-inside');
  const inside = run(CLI, ['rebuild', '--archive', backupPath, '--out', insideTarget, '--confirm',
    '--report', path.join(insideTarget, 'report.json')]);
  assert.equal(inside.status, 1);
  assert.equal(JSON.parse(inside.stderr).code, 'report-inside-target');
  assert.equal(fs.existsSync(insideTarget), false);
});

test('W2 CLI rebuild with a valid confirmed map restores verified ownership and rejects invalid maps', (t) => {
  const { root, backupPath, archive, memA, memB, map } = setupArchive(t);
  const envPath = writeJson(path.join(root, 'target-env.json'), targetEnv());
  const mapPath = writeJson(path.join(root, 'owner-map.json'), ownerMap(archive));
  const target = path.join(root, 'target-mapped');
  const result = run(CLI, ['rebuild', '--archive', backupPath, '--out', target, '--confirm',
    '--target', envPath, '--map', mapPath]);
  assert.equal(result.status, 0, result.stderr);
  const rebuilt = JSON.parse(result.stdout);
  assert.equal(rebuilt.ok, true);
  assert.equal(rebuilt.ownership.mapping, 'target-resolved');
  assert.equal(rebuilt.ownership.fishVisible, true);
  assert.equal(rebuilt.ownership.preservedFishVisible, false);
  assert.equal(rebuilt.ownership.importedRows, 1);
  assert.equal(rebuilt.ownership.unassignedRows, 1);
  assert.equal(rebuilt.ownership.verifiedRows, 1);
  assert.equal(rebuilt.ownership.preservedRows, 1);
  assert.equal(rebuilt.ownership.unownedMemories, 2);
  assert.equal(rebuilt.ownership.environmentId, 'env_w2_cli');
  assert.deepEqual(rebuilt.ownership.codes, { 'owner-unmapped': 1 });
  assert.match(rebuilt.ownership.ownerMapDigest, /^[0-9a-f]{64}$/);
  const restored = openRestored(target, map);
  try {
    const ownership = restored.store.db.prepare('SELECT memory_id,owner_id FROM h419_memory_ownership').all();
    assert.equal(ownership.length, 1);
    assert.equal(ownership[0].memory_id, memA);
    assert.equal(ownership[0].owner_id, FISH_B);
    const preserved = restored.store.db.prepare('SELECT memory_id,owner_id,resolution_code,target_environment_id FROM h419_ownership_preserved').all();
    assert.equal(preserved.length, 1);
    assert.equal(preserved[0].memory_id, memB);
    assert.equal(preserved[0].owner_id, FISH_B);
    assert.equal(preserved[0].resolution_code, 'owner-unmapped');
    assert.equal(preserved[0].target_environment_id, 'env_w2_cli');
    assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_B, workspaceId: WS }), true);
    assert.equal(restored.h416.ownsMemory(memA, { ownerId: FISH_A, workspaceId: WS }), false);
    assert.equal(restored.h416.ownsMemory(memB, { ownerId: FISH_B, workspaceId: WS }), false);
  } finally { restored.close(); }

  const unconfirmedPath = writeJson(path.join(root, 'unconfirmed.json'), ownerMap(archive, undefined, {
    confirmed: { by: 'owner', at: '' },
  }));
  const badTarget = path.join(root, 'target-bad-map');
  const bad = run(CLI, ['rebuild', '--archive', backupPath, '--out', badTarget, '--confirm',
    '--target', envPath, '--map', unconfirmedPath]);
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stderr).code, 'owner-map-not-confirmed');
  assert.equal(fs.existsSync(badTarget), false, 'invalid map never downgrades or leaves a partial target');

  const onlyMap = run(CLI, ['rebuild', '--archive', backupPath, '--out', badTarget, '--confirm', '--map', mapPath]);
  assert.equal(onlyMap.status, 1);
  assert.equal(JSON.parse(onlyMap.stderr).code, 'target-environment-and-owner-map-required');
  assert.equal(fs.existsSync(badTarget), false);

  const tampered = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  tampered.checksum.value = '0'.repeat(64);
  const tamperedPath = path.join(root, 'tampered.json');
  fs.writeFileSync(tamperedPath, JSON.stringify(tampered), 'utf8');
  const tamperedTarget = path.join(root, 'target-tampered');
  const badArchive = run(CLI, ['rebuild', '--archive', tamperedPath, '--out', tamperedTarget, '--confirm']);
  assert.equal(badArchive.status, 1);
  assert.equal(JSON.parse(badArchive.stderr).code, 'archive-checksum-mismatch');
  assert.equal(fs.existsSync(tamperedTarget), false);
  const badPreflight = run(CLI, ['preflight', '--archive', tamperedPath]);
  assert.equal(badPreflight.status, 1);
  assert.equal(JSON.parse(badPreflight.stderr).code, 'archive-checksum-mismatch');
});

test('W2 CLI help documents preflight, target/map pairing, reports and preserved-unverified isolation', () => {
  const help = run(CLI, ['--help']);
  assert.equal(help.status, 0, help.stderr);
  for (const needle of ['preflight', '--target <target-env.json>', '--map <owner-map.json>', '--report',
    'preserved-unverified', 'fishVisible:false', 'never silently downgraded',
    '--mode backup is a portable archive']) {
    assert.ok(help.stdout.includes(needle), `help should mention ${needle}`);
  }
});
