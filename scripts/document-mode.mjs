#!/usr/bin/env node
/**
 * Soulheart Local Tools CLI. It runs on Node alone (no DSH plugin or host),
 * uses the shared protocol validator, and writes through the same canonical
 * path/lock/atomic-write primitive as the plugin. Unknown fields are retained.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseJsonText, parseStateText, validateStateObject } from '../protocol/validate-rhythm.mjs';
import { contentRevision, writeStateAtomically, writeStateTextAtomically } from '../src/host/state-file.js';
import { buildReadiness, collectRuntimeInfo } from '../src/core/readiness.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { defaultSettingsPath } from '../src/host/settings-store.js';

const MAX_IMPORT_BYTES = 1024 * 1024;
const packageMetadata = JSON.parse(await fsp.readFile(new URL('../package.json', import.meta.url), 'utf8'));
const USAGE = `Soulheart Local Tools — no DSH plugin required

Usage:
  node scripts/document-mode.mjs status [file] [--json]
  node scripts/document-mode.mjs read <file>
  node scripts/document-mode.mjs init <file> [--date YYYY-MM-DD] [--sleep-at HH:mm] [--wake-at HH:mm] [--last-speak ISO]
  node scripts/document-mode.mjs set <file> <field> <value> [--json-value] [--dry-run]
  node scripts/document-mode.mjs import <source> <destination>
  node scripts/document-mode.mjs export <source> <destination> [--overwrite]
  node scripts/document-mode.mjs backups <file> [--json]
  node scripts/document-mode.mjs restore <file> <backupName> [--dry-run]
  node scripts/document-mode.mjs mood <file> [--json] [--workspace-root DIR]
  node scripts/document-mode.mjs mood-action <file> <action> [json-input] [--confirm | --confirm-permanent-delete] [--workspace-root DIR]

Notes:
  - status never writes. It reports runtime, data state and a next step; --json prints the structured readiness.
  - read prints the validated raw JSON (including unknown fields) without changing it.
  - set replaces one top-level field; without --json-value the value is a string.
  - set/init/import/export use a backup + atomic write + readback for existing data.
  - import never overwrites; export only overwrites with the explicit --overwrite flag.
  - backups lists matching state backups; restore writes a validated backup back with a revision check and makes a new backup.
  - mood reads the shared C user mood ledger for the workspace rooted at the data file directory (or --workspace-root); Agent mood is per fish and reports owner-required here (manage it in the DSH C panel). mood-action previews without writing; rerun the same command with --confirm to apply, or --confirm-permanent-delete for user-purge only. Use the Local Tools UI for the full guided mood workflow.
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

async function statusCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length > 1 || [...flags].some((flag) => flag !== '--json')) { fail(USAGE, 2); return; }
  let state = { status: 'unconfigured', settings: null, source: null };
  let stateIssues = [];
  let target = null;
  if (positionals.length === 1) {
    target = path.resolve(positionals[0]);
    const source = { path: target, displayPath: path.basename(target), basis: 'argument' };
    try {
      const text = await fsp.readFile(target, 'utf8');
      const parsed = parseStateText(text);
      if (parsed.status === 'ok') state = { status: 'ok', source, settings: null };
      else {
        state = { status: parsed.status, source, settings: null };
        stateIssues = parsed.issues ?? [];
      }
    } catch (error) {
      state = { status: error?.code === 'ENOENT' || error?.code === 'ENOTDIR' ? 'missing' : 'unreadable', source, settings: null };
    }
  }

  const readiness = buildReadiness({
    version: packageMetadata.version,
    engines: packageMetadata.engines,
    peerDependencies: packageMetadata.peerDependencies,
    runtime: collectRuntimeInfo(),
    state,
    modes: { document: true, plugin: false },
    suggestedPath: target,
  });

  if (flags.has('--json')) {
    console.log(JSON.stringify(readiness, null, 2));
    return;
  }

  console.log('Soulheart Local Tools — readiness');
  console.log(`Overall: ${readiness.overall}`);
  console.log(`Data: ${readiness.data.status}${target ? ` — ${target}` : ' (no file supplied)'}`);
  if (stateIssues.length > 0) console.log(`Issues: ${shortIssues(stateIssues)}`);
  console.log(`Node: ${readiness.runtime.node.version ?? 'unknown'} (${readiness.runtime.node.supported ? 'supported' : 'needs Node 22 or newer'})`);
  console.log(`Platform: ${readiness.runtime.platform.name ?? 'unknown'} ${readiness.runtime.platform.arch ?? ''} (${readiness.runtime.platform.tested ? 'tested' : 'not yet verified'})`);
  console.log(`DSH: ${readiness.runtime.dsh?.detected ?? 'not detected'} (Local tools do not require DSH)`);
  console.log(`Next: ${readiness.nextStep.kind}`);
  if (readiness.initialize.available) {
    console.log(`Suggested command: node scripts/document-mode.mjs init "${readiness.initialize.suggestedPath}"`);
  } else if (readiness.nextStep.kind === 'choose-data-source') {
    console.log('Tip: supply a data file path, e.g. node scripts/document-mode.mjs status <file>');
  }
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

async function listBackupsFor(filePath) {
  const directory = path.dirname(filePath);
  const base = path.basename(filePath);
  const prefix = `${base}.bak-`;
  let entries;
  try {
    entries = await fsp.readdir(directory, { withFileTypes: true });
  } catch (error) {
    throw Object.assign(new Error(`backups-failed: cannot list ${directory} (${error?.code ?? 'UNKNOWN'})`), { exitCode: 2 });
  }
  const backups = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(prefix)) continue;
    try {
      const stat = await fsp.stat(path.join(directory, entry.name));
      backups.push({ name: entry.name, bytes: stat.size, modifiedAt: stat.mtime.toISOString() });
    } catch { /* vanished or unreadable entry: omit from listing */ }
  }
  backups.sort((left, right) => Date.parse(right.modifiedAt) - Date.parse(left.modifiedAt) || left.name.localeCompare(right.name));
  return backups;
}

async function backupsCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 1 || [...flags].some((flag) => flag !== '--json')) { fail(USAGE, 2); return; }
  const absolute = path.resolve(positionals[0]);
  const backups = await listBackupsFor(absolute);
  if (flags.has('--json')) {
    console.log(JSON.stringify({ ok: true, file: absolute, backups }, null, 2));
    return;
  }
  console.log(`Backups for ${absolute} (${backups.length})`);
  for (const backup of backups) console.log(`- ${backup.name} — ${backup.bytes} bytes — ${backup.modifiedAt}`);
  if (backups.length === 0) console.log('No backup files found.');
}

async function restoreCommand(args) {
  const { positionals, flags } = parseFlags(args);
  if (positionals.length !== 2 || [...flags].some((flag) => flag !== '--dry-run')) { fail(USAGE, 2); return; }
  const absolute = path.resolve(positionals[0]);
  const backupName = positionals[1];
  if (path.basename(backupName) !== backupName || !backupName.startsWith(`${path.basename(absolute)}.bak-`)) {
    fail(`invalid-backup-name: ${backupName}`, 2);
    return;
  }
  const backup = await readValidated(path.join(path.dirname(absolute), backupName));
  let expectedRevision = null;
  let currentExists = false;
  try {
    expectedRevision = contentRevision(await fsp.readFile(absolute, 'utf8'));
    currentExists = true;
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      fail(`read-failed: cannot inspect ${absolute} (${error?.code ?? 'UNKNOWN'})`, 2);
      return;
    }
  }
  if (flags.has('--dry-run')) {
    console.log(JSON.stringify({
      ok: true, dryRun: true, file: absolute, restoreFrom: backupName,
      currentExists, currentRevision: expectedRevision, backupRevision: backup.revision,
    }, null, 2));
    return;
  }
  const written = await writeStateTextAtomically(absolute, backup.text, { expectedRevision });
  if (!written.ok && written.code === 'revision-conflict') {
    fail('revision-conflict: the file changed; refusing to restore without overwriting it');
    return;
  }
  await verifyWrite(written, absolute);
  console.log(JSON.stringify({
    ok: true, file: absolute, restored: backupName,
    backupPath: written.backupPath, sha256: written.revision,
  }, null, 2));
}

function parseMoodArgs(args) {
  const flags = new Set();
  const positionals = [];
  let workspaceRoot = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--confirm' || arg === '--json' || arg === '--confirm-permanent-delete') flags.add(arg);
    else if (arg === '--workspace-root') {
      workspaceRoot = args[++i];
      if (!workspaceRoot) throw new Error('missing value for --workspace-root');
    } else if (arg.startsWith('--')) throw new Error(`unknown option: ${arg}`);
    else positionals.push(arg);
  }
  return { flags, positionals, workspaceRoot };
}

function moodWorkspaceFor(file, workspaceRoot) {
  const root = workspaceRoot ? path.resolve(workspaceRoot) : path.dirname(path.resolve(file));
  const workspace = makeWorkspaceIdentity(root, path.basename(root));
  if (!workspace) throw new Error(`workspace-unavailable: ${root}`);
  return workspace;
}

function moodDataRootFor() {
  return path.join(path.dirname(defaultSettingsPath({ env: process.env })), 'c-mood');
}

async function moodCommand(args) {
  const parsed = parseMoodArgs(args);
  if (parsed.positionals.length !== 1) { fail(USAGE, 2); return; }
  const file = path.resolve(parsed.positionals[0]);
  const workspace = moodWorkspaceFor(file, parsed.workspaceRoot);
  const service = createCMoodService({ dataRoot: moodDataRootFor(), ownerMode: true });
  const view = await service.view(workspace);
  if (!view.ok) { fail(view.code ?? 'mood-unavailable', 1); return; }
  const backups = await service.listBackups(workspace);
  console.log(JSON.stringify({ ...view, backups }, null, 2));
}

async function moodActionCommand(args) {
  const parsed = parseMoodArgs(args);
  if (parsed.positionals.length < 2 || parsed.positionals.length > 3) { fail(USAGE, 2); return; }
  const file = path.resolve(parsed.positionals[0]);
  const action = parsed.positionals[1];
  let input = {};
  if (parsed.positionals[2]) {
    try { input = JSON.parse(parsed.positionals[2]); } catch { fail('invalid-input-json', 2); return; }
  }
  const workspace = moodWorkspaceFor(file, parsed.workspaceRoot);
  const service = createCMoodService({ dataRoot: moodDataRootFor(), ownerMode: true });
  const preview = await service.previewAction(workspace, action, input, { entry: 'document-mode', actor: 'user' });
  if (!preview.ok) { fail(preview.code ?? 'preview-failed', 1); return; }
  const wantsConfirm = parsed.flags.has('--confirm');
  const wantsPermanent = parsed.flags.has('--confirm-permanent-delete');
  if (preview.plan.requiresHardDelete ? !wantsPermanent : wantsPermanent) {
    console.log(JSON.stringify({ ok: true, preview: preview.plan, wrote: false, message: preview.plan.requiresHardDelete ? 'Permanent deletion requires --confirm-permanent-delete; nothing written.' : 'This action is not a permanent deletion; use --confirm; nothing written.' }, null, 2));
    return;
  }
  if (!wantsConfirm && !wantsPermanent) {
    console.log(JSON.stringify({ ok: true, preview: preview.plan, wrote: false, message: 'Preview only. Re-run the same command with --confirm to apply (or --confirm-permanent-delete for a user-purge plan).' }, null, 2));
    return;
  }
  const applied = await service.applyPlanFromDocumentMode(preview.planId, {
    workspace, confirmationToken: preview.confirmationToken, hardDelete: preview.plan.requiresHardDelete,
  });
  if (!applied.ok) { fail(applied.code ?? 'apply-failed', 1); return; }
  console.log(JSON.stringify({ ok: true, applied: true, action, view: applied.view, backupPath: applied.backupPath ?? null }, null, 2));
}

const [command, ...rest] = process.argv.slice(2);
try {
  switch (command) {
    case 'status': await statusCommand(rest); break;
    case 'read': await readCommand(rest); break;
    case 'init': await initCommand(rest); break;
    case 'set': await setCommand(rest); break;
    case 'import': await importCommand(rest); break;
    case 'export': await exportCommand(rest); break;
    case 'backups': await backupsCommand(rest); break;
    case 'restore': await restoreCommand(rest); break;
    case 'mood': await moodCommand(rest); break;
    case 'mood-action': await moodActionCommand(rest); break;
    case 'help': case '--help': console.log(USAGE); break;
    default: fail(USAGE, 2);
  }
} catch (error) {
  fail(error?.message ?? String(error), error?.exitCode ?? 1);
}
