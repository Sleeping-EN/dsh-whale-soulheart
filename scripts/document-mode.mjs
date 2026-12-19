#!/usr/bin/env node
/**
 * Soulheart Document Mode CLI. It runs on Node alone (no DSH plugin or host),
 * uses the shared protocol validator, and writes through the same canonical
 * path/lock/atomic-write primitive as the plugin. Unknown fields are retained.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseJsonText, parseStateText, validateStateObject } from '../protocol/validate-rhythm.mjs';
import { contentRevision, writeStateAtomically, writeStateTextAtomically } from '../src/host/state-file.js';

const MAX_IMPORT_BYTES = 1024 * 1024;
const USAGE = `Soulheart Document Mode — no DSH plugin required

Usage:
  node scripts/document-mode.mjs read <file>
  node scripts/document-mode.mjs init <file> [--date YYYY-MM-DD] [--sleep-at HH:mm] [--wake-at HH:mm] [--last-speak ISO]
  node scripts/document-mode.mjs set <file> <field> <value> [--json-value] [--dry-run]
  node scripts/document-mode.mjs import <source> <destination>
  node scripts/document-mode.mjs export <source> <destination> [--overwrite]

Notes:
  - read prints the validated raw JSON (including unknown fields) without changing it.
  - set replaces one top-level field; without --json-value the value is a string.
  - set/init/import/export use a backup + atomic write + readback for existing data.
  - import never overwrites; export only overwrites with the explicit --overwrite flag.
  - user extensions are validated separately: node scripts/check-extension.mjs <file>`;

function fail(message, code = 1) {
  console.error(message);
  process.exitCode = code;
}

function parseFlags(args) {
  const flags = new Set();
  const options = new Map();
  const positionals = [];
  const valueFlags = new Set(['--date', '--sleep-at', '--wake-at', '--last-speak']);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      if (valueFlags.has(arg)) {
        if (i + 1 >= args.length) throw new Error(`missing value for ${arg}`);
        options.set(arg, args[i + 1]);
        i += 1;
      } else {
        flags.add(arg);
      }
    } else {
      positionals.push(arg);
    }
  }
  return { flags, options, positionals };
}

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shortIssues(issues = []) {
  return issues.slice(0, 12).map((issue) => `- ${issue.path}: ${issue.code}`).join('\n');
}

async function readValidated(filePath) {
  const absolute = path.resolve(filePath);
  let text;
  try {
    text = await fsp.readFile(absolute, 'utf8');
  } catch (error) {
    throw Object.assign(new Error(`read-failed: cannot read ${absolute} (${error?.code ?? 'UNKNOWN'})`), { exitCode: 2 });
  }
  let document;
  try {
    document = parseJsonText(text);
  } catch {
    throw Object.assign(new Error(`invalid-json: ${absolute}`), { exitCode: 1 });
  }
  const validation = validateStateObject(document);
  if (!validation.ok) {
    const status = validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-shape';
    const detail = shortIssues(validation.issues);
    throw Object.assign(new Error(`${status}: ${absolute}${detail ? `\n${detail}` : ''}`), { exitCode: 1 });
  }
  return { absolute, text, document, revision: contentRevision(text) };
}

async function verifyWrite(result, absolute) {
  if (!result.ok) {
    const detail = result.code === 'revision-conflict'
      ? 'the file changed; the operation was refused without overwriting it'
      : result.code;
    throw Object.assign(new Error(`${result.code}: ${detail}`), { exitCode: 1 });
  }
  const text = await fsp.readFile(absolute, 'utf8');
  if (contentRevision(text) !== result.revision) {
    throw Object.assign(new Error(`verify-failed: written content did not read back identically (${absolute})`), { exitCode: 1 });
  }
  const parsed = parseStateText(text);
  if (parsed.status !== 'ok') {
    throw Object.assign(new Error(`verify-failed: written state no longer validates (${parsed.status})`), { exitCode: 1 });
  }
  return result;
}

async function readCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 1 || flags.size > 0) { fail(USAGE, 2); return; }
  const file = await readValidated(positionals[0]);
  console.log(JSON.stringify(file.document, null, 2));
}

async function initCommand(args) {
  const { positionals, options, flags } = parseFlags(args);
  if (positionals.length !== 1 || flags.size > 0) { fail(USAGE, 2); return; }
  const target = path.resolve(positionals[0]);
  const now = new Date();
  const state = {
    schema_version: 1,
    date: options.get('--date') ?? localDate(now),
    sleep_at: options.get('--sleep-at') ?? '23:00',
    wake_at: options.get('--wake-at') ?? '07:00',
    last_speak: options.get('--last-speak') ?? now.toISOString(),
  };
  const check = validateStateObject(state);
  if (!check.ok) {
    fail(`invalid-state: ${shortIssues(check.issues)}`);
    return;
  }
  const written = await writeStateAtomically(target, state, { expectedRevision: null });
  if (!written.ok && written.code === 'revision-conflict') {
    fail(`target-exists: ${target} already exists; refusing to overwrite`);
    return;
  }
  await verifyWrite(written, target);
  console.log(JSON.stringify({ ok: true, created: target, sha256: written.revision }, null, 2));
}

async function setCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 3) { fail(USAGE, 2); return; }
  const [fileArg, field, rawValue] = positionals;
  const current = await readValidated(fileArg);
  let value = rawValue;
  if (flags.has('--json-value')) {
    try { value = JSON.parse(rawValue); }
    catch { fail(`invalid-json-value: ${rawValue}`); return; }
  }
  const next = { ...current.document, [field]: value };
  const validation = validateStateObject(next);
  if (!validation.ok) {
    fail(`invalid-state: ${shortIssues(validation.issues)}`);
    return;
  }
  if (flags.has('--dry-run')) {
    console.log(JSON.stringify({ ok: true, dryRun: true, file: current.absolute, field, changed: JSON.stringify(next) !== JSON.stringify(current.document) }, null, 2));
    return;
  }
  const written = await writeStateAtomically(current.absolute, next, { expectedRevision: current.revision });
  await verifyWrite(written, current.absolute);
  console.log(JSON.stringify({
    ok: true,
    file: current.absolute,
    field,
    backupPath: written.backupPath,
    sha256: written.revision,
  }, null, 2));
}

async function importCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 2 || flags.size > 0) { fail(USAGE, 2); return; }
  const source = path.resolve(positionals[0]);
  const destination = path.resolve(positionals[1]);
  let text;
  try {
    text = await fsp.readFile(source, 'utf8');
  } catch (error) {
    fail(`read-failed: cannot read ${source} (${error?.code ?? 'UNKNOWN'})`, 2);
    return;
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_IMPORT_BYTES) { fail(`import-too-large: limit is ${MAX_IMPORT_BYTES} bytes`); return; }
  const parsed = parseStateText(text);
  if (parsed.status !== 'ok') {
    const issues = parsed.issues ? `\n${shortIssues(parsed.issues)}` : '';
    fail(`${parsed.status}: ${source}${issues}`);
    return;
  }
  const written = await writeStateTextAtomically(destination, text, { expectedRevision: null });
  if (!written.ok && written.code === 'revision-conflict') {
    fail(`target-exists: ${destination} already exists; refusing to overwrite`);
    return;
  }
  await verifyWrite(written, destination);
  console.log(JSON.stringify({ ok: true, imported: destination, source, sha256: written.revision }, null, 2));
}

async function exportCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 2 || [...flags].some((flag) => flag !== '--overwrite')) { fail(USAGE, 2); return; }
  const source = await readValidated(positionals[0]);
  const destination = path.resolve(positionals[1]);
  let expectedRevision = null;
  if (flags.has('--overwrite')) {
    try { expectedRevision = contentRevision(await fsp.readFile(destination, 'utf8')); }
    catch (error) {
      if (error?.code !== 'ENOENT') { fail(`read-failed: cannot inspect ${destination} (${error?.code ?? 'UNKNOWN'})`, 2); return; }
    }
  }
  const written = await writeStateTextAtomically(destination, source.text, { expectedRevision });
  if (!written.ok && written.code === 'revision-conflict') {
    fail(`target-exists: ${destination} already exists; use --overwrite to replace it (a backup is made)`);
    return;
  }
  await verifyWrite(written, destination);
  console.log(JSON.stringify({ ok: true, exported: destination, source: source.absolute, backupPath: written.backupPath, sha256: written.revision }, null, 2));
}

const [command, ...rest] = process.argv.slice(2);
try {
  switch (command) {
    case 'read': await readCommand(rest); break;
    case 'init': await initCommand(rest); break;
    case 'set': await setCommand(rest); break;
    case 'import': await importCommand(rest); break;
    case 'export': await exportCommand(rest); break;
    case 'help': case '--help': console.log(USAGE); break;
    default: fail(USAGE, 2);
  }
} catch (error) {
  fail(error?.message ?? String(error), error?.exitCode ?? 1);
}
