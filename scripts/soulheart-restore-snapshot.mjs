#!/usr/bin/env node
/**
 * 4.20.0 W2 — isolated restore of pre-upgrade snapshots.
 *
 * list / plan are read-only. restore writes ONLY into a brand-new (or empty)
 * target DSH home under <target>/soulheart, verifies every file's SHA-256 and
 * writes <target>/restore-receipt.json. It never writes the source data root,
 * never copies upgrade/snapshots or the upgrade journal, never starts DSH and
 * never switches the live profile. External rhythm.json is not restored by
 * default; --include-external places it under <target>/restored-external/.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SNAPSHOT_SCHEMA_VERSION = 1; // matches UPGRADE_SNAPSHOT_SCHEMA_VERSION
const RECEIPT_FORMAT = 'soulheart-restore-receipt';
const RECEIPT_SCHEMA_VERSION = 1;

function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function bad(code, extra = {}) { return { ok: false, code, ...extra }; }
function fail(code, extra = {}) {
  process.stderr.write(`${JSON.stringify(bad(code, extra), null, 2)}\n`);
  process.exitCode = 1;
  return bad(code, extra);
}
function printJson(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function usage() {
  return [
    'Soulheart pre-upgrade snapshot restore (isolated, offline)',
    '',
    '  node scripts/soulheart-restore-snapshot.mjs list --data-root <soulheartDataRoot>',
    '  node scripts/soulheart-restore-snapshot.mjs plan --data-root <soulheartDataRoot> --snapshot <snapshotId> [--target-dsh-home <dir>] [--include-external]',
    '  node scripts/soulheart-restore-snapshot.mjs restore --data-root <soulheartDataRoot> --snapshot <snapshotId> --target-dsh-home <brand-new-dir> --confirm [--include-external]',
    '',
    'Snapshots live in <dataRoot>/upgrade/snapshots/<snapshotId>/manifest.json (schemaVersion 1).',
    'list and plan are read-only and verify manifest schema, snapshotId and every file/sqlite SHA-256.',
    'restore accepts only a brand-new or empty --target-dsh-home, copies only manifest-listed files into <target>/soulheart, verifies each SHA-256,',
    'writes <target>/restore-receipt.json, and never writes the source data root, starts DSH or switches the live profile.',
    'External rhythm.json is skipped by default; --include-external restores it to <target>/restored-external/ only.',
  ].join('\n');
}
function argsOf(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2);
    if (key === 'confirm' || key === 'help' || key === 'include-external') { out[key] = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    out[key] = value; i += 1;
  }
  return out;
}
function safeParts(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) return null;
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;
  return parts;
}
function isWithin(base, target) {
  const relative = path.relative(base, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
function snapshotsDirOf(dataRoot) { return path.join(path.resolve(dataRoot), 'upgrade', 'snapshots'); }

function validateManifestShape(manifest, snapshotId) {
  if (!isRecord(manifest)) return bad('snapshot-manifest-invalid');
  if (manifest.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    return bad('snapshot-schema-unsupported', { schemaVersion: manifest.schemaVersion ?? null, supported: [SNAPSHOT_SCHEMA_VERSION] });
  }
  if (manifest.snapshotId !== snapshotId) {
    return bad('snapshot-id-mismatch', { expected: snapshotId, actual: manifest.snapshotId ?? null });
  }
  if (!Array.isArray(manifest.files)) return bad('snapshot-files-invalid');
  if (!Array.isArray(manifest.sqlite)) return bad('snapshot-sqlite-invalid');
  if (!isRecord(manifest.totals)) return bad('snapshot-manifest-invalid', { field: 'totals' });
  const seen = new Set();
  const checkEntry = (entry, kind) => {
    if (!isRecord(entry)) return bad('snapshot-entry-invalid', { table: kind });
    const parts = safeParts(entry.path);
    if (!parts) return bad('snapshot-entry-invalid', { table: kind, path: String(entry.path ?? '').slice(0, 200) });
    if (!/^[0-9a-f]{64}$/.test(String(entry.sha256 ?? ''))) return bad('snapshot-entry-invalid', { table: kind, path: entry.path, field: 'sha256' });
    if (!Number.isInteger(entry.bytes) || entry.bytes < 0) return bad('snapshot-entry-invalid', { table: kind, path: entry.path, field: 'bytes' });
    if (seen.has(entry.path)) return bad('snapshot-duplicate-entry', { path: entry.path });
    seen.add(entry.path);
    if (kind === 'sqlite') {
      if (parts[0] !== 'sqlite') return bad('snapshot-entry-invalid', { table: kind, path: entry.path });
    } else if (parts[0] === 'json') {
      if (entry.external === true) return bad('snapshot-entry-invalid', { table: kind, path: entry.path });
    } else if (parts[0] === 'external') {
      if (entry.external !== true) return bad('snapshot-entry-invalid', { table: kind, path: entry.path });
    } else {
      return bad('snapshot-entry-invalid', { table: kind, path: entry.path });
    }
    const rest = parts.slice(1);
    if (rest.length === 0 || rest[0] === 'upgrade'
      || (rest.length === 1 && rest[0] === 'installation.json')) {
      return bad('snapshot-unsafe-path', { path: entry.path });
    }
    return { ok: true };
  };
  for (const entry of manifest.files) {
    const checked = checkEntry(entry, 'files');
    if (!checked.ok) return checked;
  }
  for (const entry of manifest.sqlite) {
    const checked = checkEntry(entry, 'sqlite');
    if (!checked.ok) return checked;
  }
  const jsonBytes = manifest.files.reduce((sum, entry) => sum + entry.bytes, 0);
  const sqliteBytes = manifest.sqlite.reduce((sum, entry) => sum + entry.bytes, 0);
  if (manifest.totals.jsonFiles !== manifest.files.length || manifest.totals.jsonBytes !== jsonBytes
    || manifest.totals.sqliteDatabases !== manifest.sqlite.length || manifest.totals.sqliteBytes !== sqliteBytes) {
    return bad('snapshot-totals-mismatch', { declared: manifest.totals,
      actual: { jsonFiles: manifest.files.length, jsonBytes, sqliteDatabases: manifest.sqlite.length, sqliteBytes } });
  }
  return { ok: true };
}

function loadSnapshot(dataRootInput, snapshotId) {
  if (typeof snapshotId !== 'string' || !snapshotId || snapshotId !== path.basename(snapshotId)
    || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(snapshotId)) return bad('snapshot-id-invalid');
  const dataRoot = path.resolve(dataRootInput);
  const snapshotsDir = snapshotsDirOf(dataRoot);
  const snapshotDir = path.join(snapshotsDir, snapshotId);
  const manifestPath = path.join(snapshotDir, 'manifest.json');
  if (!fs.existsSync(snapshotsDir) || !fs.existsSync(snapshotDir) || !fs.existsSync(manifestPath)) {
    return bad('snapshot-not-found', { snapshotId, snapshotsDir });
  }
  const realBase = fs.realpathSync.native(snapshotsDir);
  const realDir = fs.realpathSync.native(snapshotDir);
  if (realDir === realBase || !isWithin(realBase, realDir)) return bad('snapshot-path-invalid', { snapshotId });
  let text;
  try { text = fs.readFileSync(manifestPath, 'utf8'); }
  catch (error) { return bad('snapshot-manifest-unreadable', { detail: String(error?.message ?? error).slice(0, 200) }); }
  let manifest;
  try { manifest = JSON.parse(text.replace(/^\uFEFF/u, '')); }
  catch { return bad('snapshot-manifest-invalid-json'); }
  const shape = validateManifestShape(manifest, snapshotId);
  if (!shape.ok) return shape;
  return { ok: true, dataRoot, snapshotsDir, snapshotDir: realDir, manifestPath, manifest, manifestSha256: sha256(text) };
}

function entryAbsolute(snapshotDir, entryPath) {
  const parts = safeParts(entryPath);
  if (!parts) return null;
  const absolute = path.join(snapshotDir, ...parts);
  if (!isWithin(snapshotDir, absolute)) return null;
  return absolute;
}
function verifySnapshotFiles(loaded) {
  const all = [...loaded.manifest.files, ...loaded.manifest.sqlite];
  for (const entry of all) {
    const absolute = entryAbsolute(loaded.snapshotDir, entry.path);
    if (!absolute) return bad('snapshot-entry-invalid', { path: String(entry.path ?? '').slice(0, 200) });
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) return bad('snapshot-file-missing', { path: entry.path });
    let buffer;
    try { buffer = fs.readFileSync(absolute); }
    catch (error) { return bad('snapshot-file-unreadable', { path: entry.path, detail: String(error?.message ?? error).slice(0, 200) }); }
    if (buffer.length !== entry.bytes) {
      return bad('snapshot-file-size-mismatch', { path: entry.path, expected: entry.bytes, actual: buffer.length });
    }
    const digest = sha256(buffer);
    if (digest !== entry.sha256) return bad('snapshot-file-sha256-mismatch', { path: entry.path, expected: entry.sha256, actual: digest });
  }
  return { ok: true };
}

function inspectTarget(targetDshHomeInput, loaded) {
  const resolved = path.resolve(targetDshHomeInput);
  const dataRoot = path.resolve(loaded.dataRoot);
  const exists = fs.existsSync(resolved);
  let isDirectory = false; let isEmpty = false;
  if (exists) {
    const stat = fs.lstatSync(resolved);
    isDirectory = stat.isDirectory();
    if (isDirectory) isEmpty = fs.readdirSync(resolved).length === 0;
  }
  const insideSource = isWithin(dataRoot, resolved);
  const containsSource = isWithin(resolved, dataRoot);
  let code = null;
  if (exists && !isDirectory) code = 'target-not-directory';
  else if (exists && !isEmpty) code = 'target-not-empty';
  else if (insideSource || containsSource) code = 'target-inside-source';
  const soulheartDataRoot = path.join(resolved, 'soulheart');
  return {
    dshHome: resolved, exists, isEmpty, acceptable: code === null, code,
    soulheartDataRoot, soulheartExists: fs.existsSync(soulheartDataRoot),
  };
}

function destinationFor(entry, includeExternal) {
  const parts = safeParts(entry.path);
  if (!parts) return null;
  const kind = parts[0];
  if (kind === 'external') {
    if (!includeExternal) return { skip: 'external-not-included' };
    const rest = parts.slice(1);
    if (rest.length === 0) return null;
    return { relative: ['restored-external', ...rest].join('/'), group: 'external' };
  }
  const rest = parts.slice(1);
  if (rest.length === 0 || rest[0] === 'upgrade'
    || (rest.length === 1 && rest[0] === 'installation.json')) return null;
  return { relative: ['soulheart', ...rest].join('/'), group: kind === 'sqlite' ? 'sqlite' : 'json' };
}

function buildPlan(loaded, { includeExternal = false } = {}) {
  const verified = verifySnapshotFiles(loaded);
  if (!verified.ok) return verified;
  const entries = [];
  for (const entry of loaded.manifest.files) {
    const base = { snapshotPath: entry.path, bytes: entry.bytes, sha256: entry.sha256, kind: entry.kind ?? 'json', external: entry.external === true };
    const destination = destinationFor(entry, includeExternal);
    if (!destination) return bad('snapshot-unsafe-path', { path: entry.path });
    if (destination.skip) entries.push({ ...base, action: 'skip', reason: destination.skip });
    else entries.push({ ...base, action: 'restore', targetPath: destination.relative, group: destination.group });
  }
  for (const entry of loaded.manifest.sqlite) {
    const destination = destinationFor(entry, includeExternal);
    if (!destination || destination.skip) return bad('snapshot-entry-invalid', { path: entry.path });
    entries.push({ snapshotPath: entry.path, action: 'restore', targetPath: destination.relative, group: 'sqlite',
      bytes: entry.bytes, sha256: entry.sha256, kind: 'sqlite', external: false });
  }
  return { ok: true, entries };
}

function snapshotSummary(loaded) {
  const manifest = loaded.manifest;
  const externalFiles = manifest.files.filter((entry) => entry.external === true).length;
  return {
    snapshotId: manifest.snapshotId,
    manifestPath: loaded.manifestPath,
    manifestSha256: loaded.manifestSha256,
    createdAt: manifest.createdAt ?? null,
    label: manifest.label ?? null,
    reason: manifest.reason ?? null,
    package: manifest.package ?? null,
    oldVersion: manifest.oldVersion?.version ?? null,
    oldVersionStatus: manifest.oldVersion?.status ?? null,
    fileCount: manifest.files.length,
    sqliteCount: manifest.sqlite.length,
    externalFiles,
    totals: manifest.totals,
  };
}
function restoreNextSteps({ snapshotId, dataRoot, targetDshHome, includeExternal }) {
  const target = path.resolve(targetDshHome);
  const steps = [
    `这是隔离恢复目录（${target}），不是原 profile 的替换；不要把现有 profile 或 DSH_HOME 指向这里。`,
    `用隔离的 DSH_HOME=${target} 启动旧版 Soulheart，先离线核对 C/H/F/A/B 等数据；本工具没有启动 DSH，也没有自动切换。`,
    `恢复的数据根是 ${path.join(target, 'soulheart')}；H 数据库位于 ${path.join(target, 'soulheart', 'h-memory', 'h-memory.sqlite')}。`,
    '核对恢复到的时间点：快照是升级前状态，升级后发生的删除、撤权、新增都不在该快照里；升级后新增资料应另存到保留区，不能覆盖。',
    '直接降级被版本屏障拒绝只证明屏障生效，不等于安全恢复；本流程才是隔离恢复。确认无误后再由负责人手动决定是否切换。',
    `升级前快照默认不还原 external rhythm.json；本次${includeExternal ? '已按 --include-external 放到 restored-external/，不会写回真实 workspace 文件' : '未还原外部 rhythm.json（未指定 --include-external）'}。`,
    `源快照目录 ${path.join(path.resolve(dataRoot), 'upgrade', 'snapshots', snapshotId)} 与源数据根未被修改。`,
  ];
  return steps;
}

async function main() {
  let args;
  try { args = argsOf(process.argv.slice(2)); } catch (error) { fail('invalid-arguments', { detail: error.message }); return; }
  const command = args._[0];
  if (!command || args.help) { process.stdout.write(`${usage()}\n`); return; }

  if (command === 'list') {
    if (!args['data-root']) { fail('data-root-required'); return; }
    const dataRoot = path.resolve(args['data-root']);
    const snapshotsDir = snapshotsDirOf(dataRoot);
    if (!fs.existsSync(snapshotsDir)) {
      printJson({ ok: true, command: 'list', readOnly: true, dataRoot, snapshotsDir, exists: false, snapshots: [] });
      return;
    }
    const snapshots = [];
    for (const entry of fs.readdirSync(snapshotsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const snapshotId = entry.name;
      const loaded = loadSnapshot(dataRoot, snapshotId);
      if (!loaded.ok) {
        snapshots.push({ snapshotId, valid: false, code: loaded.code, manifestPath: path.join(snapshotsDir, snapshotId, 'manifest.json') });
        continue;
      }
      const verified = verifySnapshotFiles(loaded);
      if (!verified.ok) {
        snapshots.push({ snapshotId, valid: false, code: verified.code, manifestPath: loaded.manifestPath });
        continue;
      }
      snapshots.push({ ...snapshotSummary(loaded), valid: true, hashesVerified: true });
    }
    snapshots.sort((left, right) => String(right.createdAt ?? '').localeCompare(String(left.createdAt ?? ''))
      || String(left.snapshotId ?? '').localeCompare(String(right.snapshotId ?? '')));
    printJson({ ok: true, command: 'list', readOnly: true, dataRoot, snapshotsDir, exists: true, snapshots });
    return;
  }

  if (command === 'plan' || command === 'restore') {
    if (!args['data-root']) { fail('data-root-required'); return; }
    if (!args.snapshot) { fail('snapshot-required'); return; }
    const loaded = loadSnapshot(args['data-root'], args.snapshot);
    if (!loaded.ok) { fail(loaded.code, loaded); return; }
    const includeExternal = args['include-external'] === true;
    const targetInput = args['target-dsh-home'] ?? null;
    const plan = buildPlan(loaded, { includeExternal });
    if (!plan.ok) { fail(plan.code, plan); return; }
    const target = targetInput ? inspectTarget(targetInput, loaded) : null;
    const restoreCommand = `node scripts/soulheart-restore-snapshot.mjs restore --data-root ${path.resolve(args['data-root'])} --snapshot ${loaded.manifest.snapshotId} --target-dsh-home <brand-new-dir> --confirm${includeExternal ? ' --include-external' : ''}`;
    const nextSteps = restoreNextSteps({ snapshotId: loaded.manifest.snapshotId, dataRoot: args['data-root'],
      targetDshHome: target?.dshHome ?? '<brand-new-dir>', includeExternal });
    if (command === 'plan') {
      printJson({
        ok: true, command: 'plan', readOnly: true, dataRoot: loaded.dataRoot,
        snapshot: snapshotSummary(loaded), target,
        includeExternal, entries: plan.entries,
        restoredFileCount: plan.entries.filter((entry) => entry.action === 'restore').length,
        skippedExternalCount: plan.entries.filter((entry) => entry.action === 'skip').length,
        risks: [
          '快照是升级前时间点，升级后发生的删除、撤权、新增不在快照内。',
          '目标必须是全新的或空的目录；不能指向源数据根或其子目录。',
          '本工具不启动 DSH、不自动切换 profile；旧任务是否执行需在隔离环境中另行核对。',
        ],
        restoreCommand, nextSteps,
      });
      return;
    }
    // restore
    if (!args['target-dsh-home']) { fail('target-dsh-home-required'); return; }
    if (args.confirm !== true) {
      fail('confirmation-required', { hint: 'Pass --confirm to write the isolated restore into --target-dsh-home.' });
      return;
    }
    if (!target.acceptable) { fail(target.code, { target }); return; }
    const targetRoot = target.dshHome;
    const existedEmpty = target.exists === true;
    try {
      fs.mkdirSync(targetRoot, { recursive: true });
      fs.mkdirSync(path.join(targetRoot, 'soulheart'), { recursive: true });
      const restoredFiles = [];
      for (const item of plan.entries) {
        if (item.action !== 'restore') continue;
        const source = entryAbsolute(loaded.snapshotDir, item.snapshotPath);
        if (!source) throw Object.assign(new Error('invalid snapshot entry'), { code: 'snapshot-entry-invalid' });
        const destination = path.join(targetRoot, ...item.targetPath.split('/'));
        if (!isWithin(targetRoot, destination) || destination === targetRoot) {
          throw Object.assign(new Error('target path escapes the isolated directory'), { code: 'restore-path-invalid' });
        }
        if (fs.existsSync(destination)) {
          throw Object.assign(new Error('destination already exists'), { code: 'target-not-empty' });
        }
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
        const digest = sha256(fs.readFileSync(destination));
        if (digest !== item.sha256) {
          throw Object.assign(new Error(`restored file sha256 mismatch: ${item.targetPath}`), { code: 'restore-file-sha256-mismatch' });
        }
        restoredFiles.push({
          targetPath: item.targetPath, snapshotPath: item.snapshotPath,
          bytes: item.bytes, sha256: item.sha256, verified: true, external: item.external === true,
        });
      }
      const restoredAt = new Date().toISOString();
      const receipt = {
        format: RECEIPT_FORMAT, schemaVersion: RECEIPT_SCHEMA_VERSION, restoredAt,
        snapshot: {
          snapshotId: loaded.manifest.snapshotId, manifestSha256: loaded.manifestSha256,
          sourceDataRoot: loaded.dataRoot, createdAt: loaded.manifest.createdAt ?? null,
          label: loaded.manifest.label ?? null, reason: loaded.manifest.reason ?? null,
        },
        target: { dshHome: targetRoot, soulheartDataRoot: path.join(targetRoot, 'soulheart') },
        sourceTouched: false, autoSwitch: false, autoStartDsh: false,
        external: {
          includeExternal,
          restored: restoredFiles.filter((file) => file.external === true).map((file) => file.targetPath),
          note: includeExternal
            ? 'External files were restored only under restored-external/ and were not written back to any real workspace path.'
            : 'External rhythm.json was not restored; pass --include-external to place it under restored-external/.',
        },
        files: restoredFiles,
        counts: {
          files: restoredFiles.length,
          jsonFiles: restoredFiles.filter((file) => file.external !== true && file.targetPath.endsWith('.sqlite') === false).length,
          sqliteDatabases: restoredFiles.filter((file) => file.targetPath.endsWith('.sqlite')).length,
          externalFiles: restoredFiles.filter((file) => file.external === true).length,
          bytes: restoredFiles.reduce((sum, file) => sum + file.bytes, 0),
        },
        notes: [
          '仅恢复升级前快照列出的 JSON/SQLite 原始字节；未复制 upgrade/ 快照、journal 或安装标记。',
          '逐文件 SHA-256 已在写入前后校验；源数据根与快照目录只读、未被修改。',
          '本工具不启动 DSH、不自动切换、不删除任何表；目标为隔离恢复，不是原 profile 的替换。',
        ],
        nextSteps: restoreNextSteps({ snapshotId: loaded.manifest.snapshotId, dataRoot: args['data-root'],
          targetDshHome: targetRoot, includeExternal }),
      };
      const receiptFile = path.join(targetRoot, 'restore-receipt.json');
      fs.writeFileSync(receiptFile, `${JSON.stringify(receipt, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
      printJson({ ok: true, command: 'restore', receiptPath: receiptFile, ...receipt });
      return;
    } catch (error) {
      // The target was brand-new/empty before this run; remove only what this
      // run created and restore the original empty state.
      try { fs.rmSync(targetRoot, { recursive: true, force: true }); } catch { /* best effort */ }
      if (existedEmpty) { try { fs.mkdirSync(targetRoot, { recursive: true }); } catch { /* best effort */ } }
      fail(error?.code || 'restore-failed', { detail: String(error?.message ?? error).slice(0, 300), targetRemoved: true });
      return;
    }
  }
  fail('unknown-command', { command });
}

await main();
