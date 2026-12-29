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

function usage() {
  return [
    'Soulheart H 4.16 offline archive tool',
    '',
    '  node scripts/h-memory-portable.mjs export --db <h-memory.sqlite> --workspace <id> --out <archive.json> [--mode backup|share]',
    '  node scripts/h-memory-portable.mjs inspect --archive <archive.json> [--text]',
    '  node scripts/h-memory-portable.mjs read --archive <archive.json> [--memory <memoryId>]',
    '  node scripts/h-memory-portable.mjs rebuild --archive <archive.json> --out <brand-new-directory> --confirm',
    '',
    'export reads only the explicit H database path. rebuild writes only to a new directory and verifies every field.',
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
function printJson(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
function fail(code, extra = {}) {
  process.stderr.write(`${JSON.stringify({ ok: false, code, ...extra }, null, 2)}\n`);
  process.exitCode = 1;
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
  if (command === 'rebuild') {
    if (!args.archive || !args.out) { fail('rebuild-arguments-required'); return; }
    if (args.confirm !== true) { fail('confirmation-required', { hint: 'Pass --confirm to rebuild into the brand-new --out directory.' }); return; }
    const archive = readArchive(args.archive);
    const result = rebuildPortableArchive({ archive, rootDir: path.resolve(args.out) });
    if (!result.ok) { fail(result.code, result); return; }
    printJson({ ...result, command: 'rebuild' });
    return;
  }
  fail('unknown-command', { command });
}

await main();
