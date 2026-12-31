#!/usr/bin/env node
/**
 * Offline H 4.16 archive tool. Only Node built-ins and the local H modules are
 * used: no DSH Host, old plugin, model, network or live profile is touched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { suppressSqliteExperimentalWarning } from './lib/sqlite-warning-filter.mjs';

// Install the filter before loading modules that import node:sqlite so Node 22's
// SQLite ExperimentalWarning cannot corrupt machine-readable stderr JSON.
suppressSqliteExperimentalWarning();
const { openHMemoryStore } = await import('../src/host/h-memory-store.js');
const {
  createPortableArchive, validatePortableArchive, rebuildPortableArchive, portableArchiveSummary,
} = await import('../src/host/h-memory-416-archive.js');
const { planOwnership, ownershipReport } = await import('../src/host/h-memory-restore-plan.js');

function usage() {
  return [
    'Soulheart H 4.16 offline archive tool',
    '',
    '  node scripts/h-memory-portable.mjs export --db <h-memory.sqlite> --workspace <id> --out <archive.json> [--mode backup|share]',
    '  node scripts/h-memory-portable.mjs inspect --archive <archive.json> [--text]',
    '  node scripts/h-memory-portable.mjs read --archive <archive.json> [--memory <memoryId>]',
    '  node scripts/h-memory-portable.mjs preflight --archive <archive.json> [--out <brand-new-directory>] [--target <target-env.json>] [--map <owner-map.json>] [--report <report.json|report.md>]',
    '  node scripts/h-memory-portable.mjs rebuild --archive <archive.json> --out <brand-new-directory> --confirm [--target <target-env.json>] [--map <owner-map.json>] [--report <report.json|report.md>]',
    '',
    'export reads only the explicit H database path. --mode backup is a portable archive, NOT a whole-database backup; whole-database backups use the Host h.export RPC.',
    'preflight is read-only: it never creates --out and never modifies the archive. Repeated runs with the same inputs print identical JSON.',
    'Without --target and --map every captured ownership row stays preserved-unverified: it is stored only in h419_ownership_preserved and is NOT visible to any fish (fishVisible:false).',
    '--target and --map must be given together. A provided target/map that fails validation makes preflight/rebuild fail; it is never silently downgraded.',
    'rebuild writes only to a new directory, verifies every field, never activates old grants and never resurrects deleted/revoked content.',
    'share mode redacts private locators by default and is intentionally not rebuildable.',
  ].join('\n');
}
function argsOf(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2);
    if (key === 'text' || key === 'confirm' || key === 'help') { out[key] = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    out[key] = value; i += 1;
  }
  return out;
}
function readArchive(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
}
function readJsonFileSafe(file, missingCode, invalidCode) {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return { ok: false, code: missingCode, file: resolved };
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(resolved, 'utf8').replace(/^\uFEFF/u, '')), file: resolved };
  } catch (error) {
    return { ok: false, code: invalidCode, file: resolved, detail: String(error?.message ?? error).slice(0, 200) };
  }
}
function printJson(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function fail(code, extra = {}) {
  process.stderr.write(`${JSON.stringify({ ok: false, code, ...extra }, null, 2)}\n`);
  process.exitCode = 1;
}
function renderReportMarkdown(report) {
  const lines = [
    '# Soulheart H 恢复报告（脱敏）',
    '',
    `- 格式：${report.format} / schema v${report.schemaVersion}`,
    `- 类型：${report.kind}`,
    ...(report.generatedAt ? [`- 生成时间：${report.generatedAt}`] : []),
    `- 档案：${report.archive.archiveId}（模式 ${report.archive.mode}，工作区 ${report.archive.scopeId}）`,
    `- 档案 SHA-256：${report.archive.sha256}`,
    `- 目标环境：${report.target ? `${report.target.environmentId}（工作区 ${report.target.workspaceId}，digest ${report.target.digest}）` : '未提供（仅保留归属）'}`,
    `- Owner map：${report.ownerMap ? `已确认 by ${report.ownerMap.confirmedBy} at ${report.ownerMap.confirmedAt}（digest ${report.ownerMap.digest}）` : '未提供'}`,
    `- 归属映射：${report.ownership.mapping}；fishVisible=${report.ownership.fishVisible}；preservedFishVisible=${report.ownership.preservedFishVisible}`,
    '',
    '## 计数',
    '',
    ...Object.entries(report.counts).map(([key, value]) => `- ${key}: ${value}`),
    '',
    '## 归属处置代码',
    '',
    ...(Object.keys(report.codes).length ? Object.entries(report.codes).map(([key, value]) => `- ${key}: ${value}`) : ['- （无）']),
    '',
    '## 恢复步骤',
    '',
    ...report.recoverySteps.map((step) => `- ${step}`),
    '',
    '## 说明',
    '',
    ...report.notes.map((note) => `- ${note}`),
    '',
  ];
  return lines.join('\n');
}
function writeReportFile(file, report) {
  const resolved = path.resolve(file);
  const content = /\.md$/i.test(resolved)
    ? renderReportMarkdown(report)
    : `${JSON.stringify(report, null, 2)}\n`;
  try {
    if (fs.existsSync(resolved)) {
      const current = fs.readFileSync(resolved, 'utf8');
      if (current === content) return { ok: true, path: resolved, written: false, unchanged: true };
      return { ok: false, code: 'report-already-exists', report: resolved,
        hint: 'Refusing to overwrite a different report; keep the earlier evidence or choose a new --report path.' };
    }
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, content, { encoding: 'utf8', flag: 'wx' });
    return { ok: true, path: resolved, written: true, unchanged: false };
  } catch (error) {
    return { ok: false, code: error?.code === 'EEXIST' ? 'report-already-exists' : 'report-write-failed',
      report: resolved, detail: String(error?.message ?? error).slice(0, 300) };
  }
}
function reportInsideTarget(reportPath, outDir) {
  if (!reportPath || !outDir) return false;
  const relative = path.relative(outDir, reportPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
function readTargetAndMap(args) {
  const hasTarget = Boolean(args.target); const hasMap = Boolean(args.map);
  if (hasTarget !== hasMap) {
    return { ok: false, code: 'target-environment-and-owner-map-required',
      hint: 'Provide both --target and --map, or neither. Ownership is never restored from only one of them.' };
  }
  if (!hasTarget) return { ok: true, targetEnvironment: null, ownerMap: null, targetPath: null, mapPath: null };
  const targetPath = path.resolve(args.target);
  const targetRead = readJsonFileSafe(targetPath, 'target-environment-not-found', 'target-environment-invalid-json');
  if (!targetRead.ok) return targetRead;
  const mapPath = path.resolve(args.map);
  const mapRead = readJsonFileSafe(mapPath, 'owner-map-not-found', 'owner-map-invalid-json');
  if (!mapRead.ok) return mapRead;
  return { ok: true, targetEnvironment: targetRead.value, ownerMap: mapRead.value, targetPath, mapPath };
}

async function main() {
  let args;
  try { args = argsOf(process.argv.slice(2)); } catch (error) { fail('invalid-arguments', { detail: error.message }); return; }
  const command = args._[0];
  if (!command || args.help) { process.stdout.write(`${usage()}\n`); return; }
  if (command === 'export') {
    if (!args.db || !args.workspace || !args.out) { fail('export-arguments-required'); return; }
    if (args.mode && !['backup', 'share'].includes(args.mode)) { fail('invalid-archive-mode'); return; }
    const db = path.resolve(args.db);
    if (!fs.existsSync(db) || !fs.statSync(db).isFile()) { fail('h-database-not-found', { db }); return; }
    const out = path.resolve(args.out);
    const readablePath = out.endsWith('.json') ? out.replace(/\.json$/i, '.readable.md') : `${out}.readable.md`;
    if (fs.existsSync(out) || fs.existsSync(readablePath)) { fail('output-already-exists', { out, readablePath }); return; }
    let store = null;
    try {
      store = openHMemoryStore({ rootDir: path.dirname(db), dbFile: path.basename(db) });
      const result = createPortableArchive({ store, workspaceId: args.workspace, mode: args.mode ?? 'backup' });
      if (!result.ok) { fail(result.code, result); return; }
      fs.writeFileSync(out, `${JSON.stringify(result.archive, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
      fs.writeFileSync(readablePath, result.archive.readable.markdown, { encoding: 'utf8', flag: 'wx' });
      printJson({ ok: true, command: 'export', archive: out, readable: readablePath, summary: result.summary });
    } catch (error) {
      if (fs.existsSync(out)) { try { fs.unlinkSync(out); } catch { /* best effort */ } }
      if (fs.existsSync(readablePath)) { try { fs.unlinkSync(readablePath); } catch { /* best effort */ } }
      fail(error?.code || 'export-failed', { detail: String(error?.message ?? error).slice(0, 500) });
    } finally { try { store?.close(); } catch { /* ignore */ } }
    return;
  }
  if (command === 'inspect' || command === 'read' || command === 'verify') {
    if (!args.archive) { fail('archive-required'); return; }
    const archive = readArchive(args.archive);
    const valid = validatePortableArchive(archive);
    if (!valid.ok) { fail(valid.code, valid); return; }
    if (command === 'inspect' || command === 'verify') {
      if (args.text) process.stdout.write(archive.readable.markdown);
      else printJson({ ok: true, command: 'inspect', archive: args.archive, summary: portableArchiveSummary(archive) });
      return;
    }
    const markdown = archive.readable.markdown;
    if (!args.memory) { process.stdout.write(markdown); return; }
    const needle = `## 记忆 ${args.memory}`;
    const start = markdown.indexOf(needle);
    if (start < 0) { fail('memory-not-found', { memoryId: args.memory }); return; }
    const next = markdown.indexOf('\n## 记忆 ', start + needle.length);
    process.stdout.write(markdown.slice(start, next < 0 ? undefined : next));
    return;
  }
  if (command === 'preflight') {
    if (!args.archive) { fail('archive-required'); return; }
    const archivePath = path.resolve(args.archive);
    const archiveRead = readJsonFileSafe(archivePath, 'archive-not-found', 'archive-invalid-json');
    if (!archiveRead.ok) { fail(archiveRead.code, archiveRead); return; }
    const archive = archiveRead.value;
    const valid = validatePortableArchive(archive);
    if (!valid.ok) { fail(valid.code, valid); return; }
    const outDir = args.out ? path.resolve(args.out) : null;
    if (outDir && fs.existsSync(outDir)) {
      fail('target-already-exists', { out: outDir, hint: 'preflight is read-only and never creates, empties or overwrites --out; choose a brand-new directory.' });
      return;
    }
    const loaded = readTargetAndMap(args);
    if (!loaded.ok) { fail(loaded.code, loaded); return; }
    const plan = planOwnership({ archive, targetEnvironment: loaded.targetEnvironment, ownerMap: loaded.ownerMap });
    if (!plan.ok) { fail(plan.code, plan); return; }
    const reportPath = args.report ? path.resolve(args.report) : null;
    if (reportInsideTarget(reportPath, outDir)) {
      fail('report-inside-target', { report: reportPath, out: outDir, hint: 'preflight must not create anything under --out.' });
      return;
    }
    const reportResult = ownershipReport({
      archive, plan, mode: 'preflight',
      paths: { archive: archivePath, out: outDir, target: loaded.targetPath, map: loaded.mapPath, report: reportPath },
    });
    if (!reportResult.ok) { fail(reportResult.code, reportResult); return; }
    const report = reportResult.report;
    if (reportPath) {
      const written = writeReportFile(reportPath, report);
      if (!written.ok) { fail(written.code, written); return; }
    }
    printJson({
      ok: true, command: 'preflight', readOnly: true,
      archive: { archiveId: archive.archiveId, sha256: archive.checksum.value, scopeId: archive.scopeId, mode: archive.mode },
      target: report.target, ownerMap: report.ownerMap,
      ownership: {
        mapping: plan.mapping,
        fishVisible: plan.verifiedRows.length > 0,
        preservedFishVisible: false,
        verifiedRows: plan.verifiedRows.length,
        preservedRows: plan.preservedRows.length,
        unownedMemories: plan.unownedMemories,
        skippedTombstoned: plan.skippedTombstoned,
        codes: plan.codes,
      },
      counts: report.counts,
      wouldWrite: outDir ? { directory: outDir, dbFile: path.join(outDir, 'h-memory.sqlite'), exists: false } : null,
      report: reportPath ? { path: reportPath, digest: reportResult.digest } : null,
      recoverySteps: report.recoverySteps,
      notes: report.notes,
    });
    return;
  }
  if (command === 'rebuild') {
    if (!args.archive || !args.out) { fail('rebuild-arguments-required'); return; }
    if (args.confirm !== true) { fail('confirmation-required', { hint: 'Pass --confirm to rebuild into the brand-new --out directory.' }); return; }
    const archivePath = path.resolve(args.archive);
    const archiveRead = readJsonFileSafe(archivePath, 'archive-not-found', 'archive-invalid-json');
    if (!archiveRead.ok) { fail(archiveRead.code, archiveRead); return; }
    const archive = archiveRead.value;
    const loaded = readTargetAndMap(args);
    if (!loaded.ok) { fail(loaded.code, loaded); return; }
    const outDir = path.resolve(args.out);
    const reportPath = args.report ? path.resolve(args.report) : null;
    if (reportInsideTarget(reportPath, outDir)) {
      fail('report-inside-target', { report: reportPath, out: outDir, hint: 'Keep the report outside the rebuilt directory.' });
      return;
    }
    if (reportPath && fs.existsSync(reportPath)) {
      fail('report-already-exists', { report: reportPath, hint: 'Choose a new --report path; an earlier report is not overwritten.' });
      return;
    }
    const result = rebuildPortableArchive({
      archive, rootDir: outDir, targetEnvironment: loaded.targetEnvironment, ownerMap: loaded.ownerMap,
    });
    if (!result.ok) { fail(result.code, result); return; }
    let reportInfo = null;
    if (reportPath) {
      const plan = planOwnership({ archive, targetEnvironment: loaded.targetEnvironment, ownerMap: loaded.ownerMap });
      if (!plan.ok) {
        fail(plan.code, { targetDirectory: outDir, hint: 'Rebuild succeeded but the redacted report could not be planned; no report was written.' });
        return;
      }
      const reportResult = ownershipReport({
        archive, plan, mode: 'rebuild', generatedAt: result.verifiedAt,
        paths: { archive: archivePath, out: outDir, target: loaded.targetPath, map: loaded.mapPath, report: reportPath },
      });
      if (!reportResult.ok) {
        fail(reportResult.code, { targetDirectory: outDir, hint: 'Rebuild succeeded but the redacted report could not be built.' });
        return;
      }
      const written = writeReportFile(reportPath, reportResult.report);
      if (!written.ok) {
        fail(written.code, { ...written, targetDirectory: outDir, hint: 'Rebuild succeeded but the report was not written.' });
        return;
      }
      reportInfo = { path: reportPath, digest: reportResult.digest };
    }
    printJson({ ...result, command: 'rebuild', ...(reportInfo ? { report: reportInfo } : {}) });
    return;
  }
  fail('unknown-command', { command });
}

await main();
