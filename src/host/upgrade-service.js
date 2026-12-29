/**
 * Q619 — automatic upgrade carry-over foundation (4.16.1).
 *
 * Read-only preflight, consistent pre-upgrade snapshot, structural
 * reconciliation and an idempotent version marker/journal. Everything here is
 * synchronous and injectable so a Host entry can call it at the very top of
 * apply(), before any module service is constructed and before any service
 * opens a SQLite database or writes a state file.
 *
 * Safety contract:
 *   - This module never writes, deletes, restores or truncates a data component.
 *     It only writes installation.json, upgrade/journal.json and new snapshot
 *     directories under upgrade/snapshots/ (plus a short-lived run lock).
 *   - It never imports legacy libraries, scans third-party databases, calls an
 *     import/apply/authorize/stop/preview-token channel, or creates a task.
 *   - If a change cannot be verified it records a failure/blocked journal and
 *     keeps the old marker; it never "fixes" things by starting from an empty
 *     store and never restores an old snapshot over newer data.
 *   - Migration steps are supplied by the caller (there are none by default).
 *     Any changed field must be declared by the step; undeclared changes fail
 *     verification. Authorization-looking metadata must remain byte-for-byte
 *     equivalent unless the caller explicitly allows it for an explicit
 *     reconcile() report; runStartup() never allows it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import semver from 'semver';
import { DatabaseSync } from 'node:sqlite';
import { defaultSettingsPath } from './settings-store.js';
import {
  DATA_COMPONENTS, getDataComponent, isTreeLedgerFile,
  AUTHORIZATION_KEY_PATTERN, isAuthorizationTableName,
} from './data-layout.js';

export const UPGRADE_SERVICE_SCHEMA_VERSION = 1;
export const UPGRADE_MARKER_SCHEMA_VERSION = 1;
export const UPGRADE_JOURNAL_SCHEMA_VERSION = 1;
export const UPGRADE_SNAPSHOT_SCHEMA_VERSION = 1;
export const UPGRADE_LOCK_STALE_MS = 15 * 60 * 1000;

export const UPGRADE_JOURNAL_STATES = Object.freeze({
  PREPARED: 'prepared',
  SNAPSHOTTING: 'snapshotting',
  SNAPSHOT_READY: 'snapshot-ready',
  MIGRATING: 'migrating',
  VERIFYING: 'verifying',
  VERIFIED: 'verified',
  COMPLETE: 'complete',
  FAILED: 'failed',
  BLOCKED: 'blocked',
});

const JOURNAL_STATE_VALUES = new Set(Object.values(UPGRADE_JOURNAL_STATES));
const JOURNAL_STEP_KINDS = new Set(['snapshot', 'migration', 'verify', 'marker']);
const JOURNAL_STEP_STATUSES = new Set(['pending', 'running', 'done', 'skipped', 'failed']);
const MAX_AUTH_MATCHES = 2000;
const MAX_AUTH_DEPTH = 24;
const MAX_FIELD_CHANGES = 200;
const MAX_DIFF_DEPTH = 12;
const MAX_DIFF_ARRAY_ITEMS = 500;
const DEFAULT_PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const DISPLAY = Object.freeze({
  fresh: { zh: '已完成首次初始化', en: 'First-run initialization complete' },
  unchanged: { zh: '已沿用原设置', en: 'Existing settings were carried forward' },
  upgraded: { zh: '已沿用原设置', en: 'Existing settings were carried forward' },
  adopted: { zh: '已沿用原设置', en: 'Existing settings were carried forward' },
  resumed: { zh: '已沿用原设置', en: 'Existing settings were carried forward' },
  blocked: { zh: '升级检查未完成，原数据未改动', en: 'Upgrade check did not complete; original data was left unchanged' },
  failed: { zh: '升级检查失败，原数据未改动', en: 'Upgrade check failed; original data was left unchanged' },
});

// ---------------------------------------------------------------------------
// Small synchronous helpers
// ---------------------------------------------------------------------------

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const iso = (ms) => new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const sha256Text = (value) => sha256(Buffer.from(String(value), 'utf8'));
const stripBom = (text) => text.replace(/^\uFEFF/, '');
const errorCode = (error) => (typeof error?.code === 'string' ? error.code : null);
const nowMillis = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.getTime();
  return Date.now();
};

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (isRecord(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stableValue(value[key]);
    return out;
  }
  return value;
}

function stableStringify(value) {
  return JSON.stringify(stableValue(value));
}

function canonicalPath(target) {
  const absolute = path.resolve(target);
  try { return fs.realpathSync.native(absolute); } catch { return absolute; }
}

function comparablePath(target) {
  const canonical = canonicalPath(target);
  return process.platform === 'win32' ? canonical.toLowerCase() : canonical;
}

function samePath(left, right) {
  return comparablePath(left) === comparablePath(right);
}

function posixPath(relative) {
  return relative.split(path.sep).join('/');
}

function realStat(target) {
  try {
    const info = fs.statSync(target);
    return { exists: true, isFile: info.isFile(), isDirectory: info.isDirectory(), bytes: info.size, mtimeMs: info.mtimeMs };
  } catch (error) {
    return { exists: false, code: errorCode(error) };
  }
}

function fileExists(target) {
  const info = realStat(target);
  return info.exists === true && info.isFile === true;
}

function directoryExists(target) {
  const info = realStat(target);
  return info.exists === true && info.isDirectory === true;
}

function sameStat(left, right) {
  return left.exists && right.exists && left.bytes === right.bytes && left.mtimeMs === right.mtimeMs;
}

function readBufferSafe(target) {
  try { return fs.readFileSync(target); } catch { return null; }
}

function readJsonSafe(target) {
  let text;
  try { text = fs.readFileSync(target, 'utf8'); }
  catch (error) {
    if (errorCode(error) === 'ENOENT') return { status: 'missing' };
    return { status: 'unreadable', code: errorCode(error) };
  }
  try { return { status: 'ok', text, value: JSON.parse(stripBom(text)) }; }
  catch { return { status: 'invalid', code: 'invalid-json', text }; }
}

function writeBufferDurable(target, buffer) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const fd = fs.openSync(target, 'wx');
  try {
    fs.writeFileSync(fd, buffer);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function defaultAtomicWrite(target, text) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`);
  let fd = null;
  try {
    fd = fs.openSync(temp, 'wx');
    fs.writeFileSync(fd, text, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, target);
  } catch (error) {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* original error wins */ } }
    try { fs.unlinkSync(temp); } catch { /* best effort */ }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Authorization projection (hash only; no raw values are stored or returned)
// ---------------------------------------------------------------------------

function resolveSelector(value, selector) {
  let current = [value];
  for (const part of String(selector).split('.')) {
    const next = [];
    for (const item of current) {
      if (part === '*') {
        if (Array.isArray(item)) next.push(...item);
        else if (isRecord(item)) next.push(...Object.values(item));
      } else if (Array.isArray(item)) {
        const index = Number(part);
        if (Number.isInteger(index) && index >= 0 && index < item.length) next.push(item[index]);
      } else if (isRecord(item) && Object.hasOwn(item, part)) {
        next.push(item[part]);
      }
    }
    current = next;
  }
  return current;
}

function collectAuthMatches(parsed, selectors = []) {
  const matches = [];
  let truncated = false;
  const push = (matchPath, value) => {
    if (matches.length >= MAX_AUTH_MATCHES) { truncated = true; return; }
    matches.push({
      path: matchPath,
      hash: sha256Text(stableStringify(value)),
      shape: Array.isArray(value) ? 'array' : isRecord(value) ? 'object' : value === null ? 'null' : typeof value,
    });
  };
  const walk = (value, matchPath, depth) => {
    if (truncated) return;
    if (depth > MAX_AUTH_DEPTH) { truncated = true; return; }
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        walk(value[index], `${matchPath}[${index}]`, depth + 1);
        if (truncated) return;
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const key of Object.keys(value).sort()) {
      const nextPath = matchPath ? `${matchPath}.${key}` : key;
      if (AUTHORIZATION_KEY_PATTERN.test(key)) push(nextPath, value[key]);
      walk(value[key], nextPath, depth + 1);
      if (truncated) return;
    }
  };
  walk(parsed, '', 0);
  for (const selector of Array.isArray(selectors) ? selectors : []) {
    if (typeof selector !== 'string' || !selector) continue;
    const values = resolveSelector(parsed, selector);
    values.forEach((value, index) => push(`$selector:${selector}[${index}]`, value));
  }
  matches.sort((left, right) => left.path.localeCompare(right.path));
  return { matches, truncated };
}

function projectAuth(parsed, selectors = []) {
  const { matches, truncated } = collectAuthMatches(parsed, selectors);
  const byKey = {};
  for (const match of matches) {
    const key = match.path.startsWith('$selector:')
      ? '$selector'
      : (match.path.split('.').pop() ?? match.path).replace(/\[\d+\]$/, '');
    byKey[key] = (byKey[key] ?? 0) + 1;
  }
  return {
    digest: sha256Text(stableStringify(matches)),
    matches: matches.length,
    byKey,
    truncated,
  };
}

function diffAuthMatches(beforeDoc, afterDoc, selectors, componentId, filePath) {
  const before = collectAuthMatches(beforeDoc, selectors).matches;
  const after = collectAuthMatches(afterDoc, selectors).matches;
  const beforeMap = new Map(before.map((item) => [item.path, item.hash]));
  const afterMap = new Map(after.map((item) => [item.path, item.hash]));
  const paths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort();
  const out = [];
  for (const matchPath of paths) {
    if (out.length >= 50) break;
    const from = beforeMap.get(matchPath) ?? null;
    const to = afterMap.get(matchPath) ?? null;
    if (from === to) continue;
    out.push({
      componentId, filePath: filePath ?? null, path: matchPath,
      kind: from === null ? 'added' : to === null ? 'removed' : 'changed',
      fromHash: from, toHash: to,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// JSON / SQLite projections
// ---------------------------------------------------------------------------

function schemaOf(parsed) {
  if (!isRecord(parsed)) return { key: null, value: null };
  for (const key of ['schemaVersion', 'schema_version', 'version']) {
    if (Object.hasOwn(parsed, key)) return { key, value: parsed[key] };
  }
  return { key: null, value: null };
}

function countsOf(parsed) {
  if (!isRecord(parsed)) return {};
  const counts = {};
  for (const key of Object.keys(parsed).sort()) {
    const value = parsed[key];
    if (Array.isArray(value)) counts[key] = value.length;
    else if (isRecord(value)) counts[key] = Object.keys(value).length;
  }
  return counts;
}

function projectJsonBuffer(buffer, component) {
  const bytes = buffer.length;
  const digest = sha256(buffer);
  let parsed;
  try { parsed = JSON.parse(stripBom(buffer.toString('utf8'))); }
  catch {
    return {
      exists: true, bytes, sha256: digest,
      parse: { ok: false, code: 'invalid-json' },
      semanticHash: null, schema: { key: null, value: null }, counts: {}, auth: null,
    };
  }
  return {
    exists: true, bytes, sha256: digest, parse: { ok: true },
    semanticHash: sha256Text(stableStringify(parsed)),
    schema: schemaOf(parsed), counts: countsOf(parsed),
    auth: projectAuth(parsed, component?.authSelectors ?? []),
  };
}

function missingJsonProjection() {
  return { exists: false };
}

function projectJsonFile(absolutePath, component) {
  const info = realStat(absolutePath);
  if (!info.exists) return missingJsonProjection();
  if (!info.isFile) return { exists: true, parse: { ok: false, code: 'not-a-file' } };
  let buffer;
  try { buffer = fs.readFileSync(absolutePath); }
  catch (error) { return { exists: true, parse: { ok: false, code: 'unreadable' }, errorCode: errorCode(error) }; }
  return projectJsonBuffer(buffer, component);
}

function walkFiles(root, relative = '') {
  const out = [];
  const directory = relative ? path.join(root, ...relative.split('/')) : root;
  let entries;
  try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
  catch { return out; }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walkFiles(root, child));
    else if (entry.isFile()) out.push(child);
  }
  return out;
}

function projectJsonTree(root, component) {
  if (!directoryExists(root)) return { exists: false };
  const files = {};
  for (const relativePath of walkFiles(root)) {
    if (!isTreeLedgerFile(component, relativePath)) continue;
    const absolutePath = path.join(root, ...relativePath.split('/'));
    try {
      files[relativePath] = projectJsonBuffer(fs.readFileSync(absolutePath), component);
    } catch (error) {
      files[relativePath] = { exists: true, parse: { ok: false, code: 'unreadable' }, errorCode: errorCode(error) };
    }
  }
  return { exists: true, files };
}

function quoteIdentifier(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function listSqliteTables(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
    .map((row) => row.name);
}

function projectSqliteAuth(db, tableNames, component) {
  const authNames = new Set();
  for (const name of tableNames) if (isAuthorizationTableName(name)) authNames.add(name);
  for (const name of Array.isArray(component?.authTables) ? component.authTables : []) {
    if (tableNames.includes(name)) authNames.add(name);
  }
  const tables = [];
  for (const name of [...authNames].sort()) {
    try {
      const rows = db.prepare(`SELECT * FROM ${quoteIdentifier(name)}`).all();
      const rowHashes = rows.map((row) => sha256Text(stableStringify(row))).sort();
      tables.push({ name, rows: rows.length, hash: sha256Text(stableStringify(rowHashes)) });
    } catch (error) {
      tables.push({ name, rows: null, hash: null, error: errorCode(error) ?? 'query-failed' });
    }
  }
  return {
    digest: sha256Text(stableStringify(tables)),
    tables,
  };
}

function projectSqliteFile(absolutePath, component, openDatabase) {
  const info = realStat(absolutePath);
  if (!info.exists) return { exists: false };
  if (!info.isFile) return { exists: true, integrity: 'not-a-file' };
  if (info.bytes === 0) return { exists: true, integrity: 'empty-file', bytes: 0 };
  let db = null;
  try {
    db = openDatabase(absolutePath, { readOnly: true });
    try { db.exec('PRAGMA busy_timeout=5000'); } catch { /* best effort */ }
    const checkRow = db.prepare('PRAGMA quick_check').get();
    const checkValue = checkRow ? Object.values(checkRow)[0] : null;
    const checkOk = checkValue === 'ok';
    const names = listSqliteTables(db);
    const tables = {};
    for (const name of names) {
      try { tables[name] = db.prepare(`SELECT COUNT(*) AS n FROM ${quoteIdentifier(name)}`).get().n; }
      catch { tables[name] = null; }
    }
    const schemaRows = db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type,name").all();
    const schemaDigest = sha256Text(stableStringify(schemaRows));
    let meta = null;
    if (names.includes('meta')) {
      try {
        meta = {};
        for (const row of db.prepare('SELECT key,value FROM meta ORDER BY key').all()) meta[String(row.key)] = row.value;
      } catch { meta = null; }
    }
    return {
      exists: true, bytes: info.bytes, integrity: checkOk ? 'ok' : 'check-failed',
      integrityDetail: checkOk ? null : String(checkValue),
      tableCount: names.length, tables, schemaDigest, meta,
      auth: projectSqliteAuth(db, names, component),
    };
  } catch (error) {
    return { exists: true, bytes: info.bytes, integrity: 'error', error: errorCode(error) ?? 'sqlite-open-failed' };
  } finally {
    try { db?.close(); } catch { /* best effort */ }
  }
}

function sqliteSidecars(absolutePath) {
  const sidecars = {};
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const info = realStat(`${absolutePath}${suffix}`);
    sidecars[suffix] = info.exists ? { bytes: info.bytes, mtimeMs: info.mtimeMs, isFile: info.isFile } : null;
  }
  return sidecars;
}

// ---------------------------------------------------------------------------
// Context, marker and journal
// ---------------------------------------------------------------------------

function normalizeProfile(value) {
  if (!isRecord(value)) return null;
  const clean = (input) => (typeof input === 'string' && input.trim() ? path.resolve(input) : null);
  return {
    name: typeof value.name === 'string' && value.name ? value.name : null,
    dir: clean(value.dir),
    dshHome: clean(value.dshHome),
  };
}

function deriveProfile(env) {
  return normalizeProfile({
    name: env.DSH_PROFILE ?? null,
    dir: env.DSH_PROFILE_DIR ?? null,
    dshHome: env.DSH_HOME ?? null,
  });
}

function readPackageMetadata(packageRoot) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    return {
      name: typeof parsed.name === 'string' ? parsed.name : null,
      version: typeof parsed.version === 'string' ? parsed.version : null,
    };
  } catch {
    return { name: null, version: null };
  }
}

function buildContext(options = {}) {
  const env = options.env ?? process.env;
  const home = options.home ?? os.homedir();
  const settingsPath = typeof options.settingsPath === 'string' && options.settingsPath.trim()
    ? path.resolve(options.settingsPath)
    : defaultSettingsPath({ env, home });
  const dataRootInput = typeof options.dataRoot === 'string' && options.dataRoot.trim()
    ? path.resolve(options.dataRoot)
    : path.dirname(settingsPath);
  const dataRoot = canonicalPath(dataRootInput);
  const packageMetadata = isRecord(options.packageMetadata)
    ? { name: options.packageMetadata.name ?? null, version: options.packageMetadata.version ?? null }
    : readPackageMetadata(options.packageRoot ?? DEFAULT_PACKAGE_ROOT);
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
  const nowMs = nowMillis(nowFn());
  const profile = normalizeProfile(options.profile) ?? deriveProfile(env);
  return {
    env, home, dataRoot, settingsPath,
    packageName: typeof packageMetadata.name === 'string' ? packageMetadata.name : null,
    packageVersion: typeof packageMetadata.version === 'string' && packageMetadata.version ? packageMetadata.version : null,
    profile: profile ?? { name: null, dir: null, dshHome: null },
    nowMs,
    markerPath: path.join(dataRoot, 'installation.json'),
    upgradeDir: path.join(dataRoot, 'upgrade'),
    journalPath: path.join(dataRoot, 'upgrade', 'journal.json'),
    snapshotsDir: path.join(dataRoot, 'upgrade', 'snapshots'),
    lockPath: path.join(dataRoot, 'upgrade', 'run.lock'),
  };
}

function validateMarker(raw) {
  if (!isRecord(raw)) return 'invalid-shape';
  if (raw.schemaVersion !== UPGRADE_MARKER_SCHEMA_VERSION) return 'unsupported-version';
  if (typeof raw.lastSeenVersion !== 'string' || !raw.lastSeenVersion) return 'invalid-shape';
  if (typeof raw.dataRoot !== 'string' || !raw.dataRoot) return 'invalid-shape';
  if (!Number.isInteger(raw.generation) || raw.generation < 1) return 'invalid-shape';
  if (raw.installationId !== undefined && (typeof raw.installationId !== 'string' || !raw.installationId)) return 'invalid-shape';
  return null;
}

function validateJournal(raw) {
  if (!isRecord(raw)) return 'invalid-shape';
  if (raw.schemaVersion !== UPGRADE_JOURNAL_SCHEMA_VERSION) return 'unsupported-version';
  if (typeof raw.journalId !== 'string' || !raw.journalId) return 'invalid-shape';
  if (!JOURNAL_STATE_VALUES.has(raw.state)) return 'invalid-state';
  if (typeof raw.toVersion !== 'string' || !raw.toVersion) return 'invalid-shape';
  if (typeof raw.dataRoot !== 'string' || !raw.dataRoot) return 'invalid-shape';
  if (!Array.isArray(raw.steps)) return 'invalid-shape';
  for (const step of raw.steps) {
    if (!isRecord(step) || typeof step.id !== 'string' || !step.id) return 'invalid-shape';
    if (!JOURNAL_STEP_KINDS.has(step.kind)) return 'invalid-shape';
    if (!JOURNAL_STEP_STATUSES.has(step.status)) return 'invalid-shape';
  }
  if (raw.declaredChanges !== undefined && !Array.isArray(raw.declaredChanges)) return 'invalid-shape';
  return null;
}

function readMarker(ctx) {
  const read = readJsonSafe(ctx.markerPath);
  if (read.status === 'missing') return { status: 'missing', value: null };
  if (read.status !== 'ok') return { status: read.status === 'invalid' ? 'invalid' : 'unreadable', value: null, code: read.code ?? null };
  const problem = validateMarker(read.value);
  if (problem) return { status: 'invalid', value: null, code: problem };
  return { status: 'ok', value: read.value };
}

function readJournal(ctx) {
  const read = readJsonSafe(ctx.journalPath);
  if (read.status === 'missing') return { status: 'missing', value: null };
  if (read.status !== 'ok') return { status: read.status === 'invalid' ? 'invalid' : 'unreadable', value: null, code: read.code ?? null };
  const problem = validateJournal(read.value);
  if (problem) return { status: 'invalid', value: null, code: problem };
  return { status: 'ok', value: read.value };
}

function markerSummary(marker) {
  if (marker.status === 'ok') {
    const value = marker.value;
    return {
      status: 'ok', installationId: value.installationId ?? null,
      lastSeenVersion: value.lastSeenVersion, previousVersion: value.previousVersion ?? null,
      previousVersionStatus: value.previousVersionStatus ?? null,
      generation: value.generation, recordedAt: value.recordedAt ?? null,
      firstRecordedAt: value.firstRecordedAt ?? null,
      dataRoot: value.dataRoot, profile: value.profile ?? null,
    };
  }
  return { status: marker.status, code: marker.code ?? null };
}

function journalSummary(journal) {
  if (journal.status === 'ok') {
    const value = journal.value;
    return {
      status: 'ok', journalId: value.journalId, state: value.state,
      fromVersion: value.fromVersion ?? null, fromVersionStatus: value.fromVersionStatus ?? null,
      toVersion: value.toVersion, snapshotId: value.snapshotId ?? null,
      startedAt: value.createdAt ?? null, updatedAt: value.updatedAt ?? null,
      failure: value.failure ?? null,
      steps: value.steps.map((step) => ({ id: step.id, kind: step.kind, status: step.status })),
      verified: value.verify?.ok === true,
      postProjectionDigest: value.postProjectionDigest ?? null,
    };
  }
  return { status: journal.status, code: journal.code ?? null };
}

function effectiveRelativePath(ctx, component) {
  if (component.id === 'config') {
    const relative = path.relative(ctx.dataRoot, ctx.settingsPath);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) return posixPath(relative);
    return path.basename(ctx.settingsPath);
  }
  return component.relativePath;
}

function componentAbsolutePath(ctx, component) {
  if (component.id === 'config') return ctx.settingsPath;
  if (!component.relativePath) return null;
  return path.join(ctx.dataRoot, ...component.relativePath.split('/'));
}

function resolveRhythmPath(ctx, options) {
  if (typeof options.rhythmPath === 'string' && options.rhythmPath.trim()) {
    return { resolved: true, path: path.resolve(options.rhythmPath.trim()), basis: 'host-resolved' };
  }
  const settings = readJsonSafe(ctx.settingsPath);
  if (settings.status === 'invalid' || settings.status === 'unreadable') {
    return { resolved: false, reason: 'settings-invalid', basis: null };
  }
  if (settings.status === 'ok' && isRecord(settings.value)
    && typeof settings.value.sourcePath === 'string' && settings.value.sourcePath.trim()) {
    return { resolved: true, path: path.resolve(settings.value.sourcePath.trim()), basis: 'config-source-path' };
  }
  if (typeof ctx.env.SOULHEART_STATE_FILE === 'string' && ctx.env.SOULHEART_STATE_FILE.trim()) {
    return { resolved: true, path: path.resolve(ctx.env.SOULHEART_STATE_FILE.trim()), basis: 'environment' };
  }
  return { resolved: false, reason: 'needs-host-workspace', basis: null };
}

function legacyFeatures(ctx) {
  const has = (relative) => fileExists(path.join(ctx.dataRoot, ...relative.split('/')));
  return {
    consoleViews: has('console-views.json'),
    consoleLayouts: has('console-layouts.json'),
    hMemorySqlite: has('h-memory/h-memory.sqlite'),
    jKnowledgeSqlite: has('j-knowledge/j-knowledge.sqlite'),
    workspaceBindings: has('workspace-bindings.json'),
    aHeartbeatLedger: has('a-heartbeat-ledger.json'),
    cMoodDirectory: directoryExists(path.join(ctx.dataRoot, 'c-mood')),
  };
}

function inventoryComponents(ctx, options) {
  const rhythm = resolveRhythmPath(ctx, options);
  return DATA_COMPONENTS.map((component) => {
    if (component.external) {
      const exists = rhythm.resolved ? fileExists(rhythm.path) : false;
      return {
        id: component.id, group: component.group, kind: component.kind, label: component.label,
        relativePath: null, external: true, exists,
        resolved: rhythm.resolved, reason: rhythm.resolved ? null : rhythm.reason,
        sourcePath: rhythm.resolved ? rhythm.path : null,
      };
    }
    const absolutePath = componentAbsolutePath(ctx, component);
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath: effectiveRelativePath(ctx, component), external: false,
      exists: component.kind === 'json-tree' ? directoryExists(absolutePath) : fileExists(absolutePath),
    };
  });
}

function hasOtherData(ctx) {
  let entries;
  try { entries = fs.readdirSync(ctx.dataRoot); }
  catch { return false; }
  const ignored = new Set(['installation.json', 'upgrade']);
  return entries.some((name) => !ignored.has(name));
}

function identifyOldVersion(marker, dataPresent, features) {
  if (marker.status === 'ok') {
    return {
      status: 'known', version: marker.value.lastSeenVersion, basis: ['installation-marker'],
      explanation: 'installation.json 记录了上次运行版本。',
    };
  }
  if (marker.status === 'missing' && !dataPresent) {
    return {
      status: 'none', version: null, basis: ['no-prior-data'],
      explanation: '未发现旧数据，按首次安装处理。',
    };
  }
  return {
    status: 'unknown', version: null,
    basis: [marker.status === 'missing' ? 'installation-marker-missing' : 'installation-marker-invalid', 'existing-data-present'],
    explanation: '旧版本没有持久化安装版本标记，无法从文件名或数据结构可靠推断旧版本；因此标为 unknown，不伪造来源版本。',
    features,
  };
}

function preflight(options = {}) {
  try {
    const ctx = buildContext(options);
    const marker = readMarker(ctx);
    const journal = readJournal(ctx);
    const components = inventoryComponents(ctx, options);
    const dataPresent = components.some((component) => component.exists) || hasOtherData(ctx);
    const features = legacyFeatures(ctx);
    const oldVersion = identifyOldVersion(marker, dataPresent, features);
    const issues = [];
    let phase = 'fresh';
    let versionComparison = 'unknown';
    const addIssue = (code, severity, message, extra = {}) => issues.push({ code, severity, message, ...extra });

    if (!ctx.packageVersion) {
      addIssue('package-version-unavailable', 'error', '无法读取当前插件版本，停止升级判断。');
    }
    if (marker.status === 'ok' && marker.value.dataRoot && !samePath(marker.value.dataRoot, ctx.dataRoot)) {
      addIssue('data-root-changed', 'error', '安装标记记录的数据根与当前不同，禁止自动沿用。', {
        markerDataRoot: marker.value.dataRoot, dataRoot: ctx.dataRoot,
      });
    }
    if (marker.status === 'ok' && journal.status === 'ok' && !samePath(journal.value.dataRoot, ctx.dataRoot)) {
      addIssue('journal-data-root-mismatch', 'error', 'journal 记录的数据根与当前不同，不能自动续跑。', {
        journalDataRoot: journal.value.dataRoot, dataRoot: ctx.dataRoot,
      });
    }
    if (marker.status === 'ok' && marker.value.profile?.name && ctx.profile?.name
      && marker.value.profile.name !== ctx.profile.name) {
      addIssue('profile-changed', 'warning', '当前 DSH profile 与安装标记记录不同；数据根相同，仅记录提示。', {
        recorded: marker.value.profile.name, current: ctx.profile.name,
      });
    }

    if (marker.status === 'ok') {
      const recordedVersion = marker.value.lastSeenVersion;
      if (ctx.packageVersion) {
        if (recordedVersion === ctx.packageVersion) versionComparison = 'equal';
        else if (semver.valid(recordedVersion) && semver.valid(ctx.packageVersion)) {
          versionComparison = semver.gt(ctx.packageVersion, recordedVersion) ? 'upgrade' : 'downgrade';
        } else {
          versionComparison = 'unknown';
          addIssue('version-comparison-unknown', 'warning', '无法按 SemVer 比较记录版本与当前版本；将按升级处理并先取快照。', {
            recorded: recordedVersion, current: ctx.packageVersion,
          });
        }
      }
      if (issues.some((issue) => issue.severity === 'error')) phase = 'blocked';
      else if (versionComparison === 'downgrade') {
        phase = 'blocked';
        addIssue('downgrade-not-automatic', 'error', '当前版本低于安装标记记录版本；不自动降级，也不覆盖较新数据。', {
          recorded: recordedVersion, current: ctx.packageVersion,
        });
      } else if (versionComparison === 'equal') {
        if (journal.status === 'invalid') addIssue('journal-invalid', 'warning', 'journal 无法读取；当前版本未变化，数据读取不受影响。');
        if (journal.status === 'ok' && journal.value.toVersion === ctx.packageVersion
          && journal.value.state !== UPGRADE_JOURNAL_STATES.COMPLETE) {
          phase = 'resume';
        } else if (!issues.some((issue) => issue.severity === 'error')) phase = 'unchanged';
      } else {
        if (journal.status === 'invalid') {
          phase = 'blocked';
          addIssue('journal-invalid-needs-review', 'error', '存在无法读取的 journal，升级中断状态无法确认；保留原数据并阻止自动升级。', {
            detail: journal.code ?? null,
          });
        } else if (journal.status === 'ok' && journal.value.toVersion === ctx.packageVersion
          && journal.value.state !== UPGRADE_JOURNAL_STATES.COMPLETE) phase = 'resume';
        else phase = 'upgrade-pending';
      }
    } else if (marker.status === 'invalid') {
      phase = 'blocked';
      addIssue('installation-marker-invalid', 'error', 'installation.json 损坏或版本不受支持；不会覆盖它。', { detail: marker.code ?? null });
    } else {
      // marker missing
      if (journal.status === 'invalid') {
        phase = 'blocked';
        addIssue('journal-invalid-needs-review', 'error', '存在无法读取的 journal，旧数据升级中断状态无法确认；保留原数据并阻止自动升级。', {
          detail: journal.code ?? null,
        });
      } else if (journal.status === 'ok' && journal.value.toVersion === ctx.packageVersion
        && journal.value.state !== UPGRADE_JOURNAL_STATES.COMPLETE) phase = 'resume';
      else if (dataPresent) phase = 'upgrade-pending';
      else if (journal.status === 'ok' && journal.value.state !== UPGRADE_JOURNAL_STATES.COMPLETE) {
        phase = 'blocked';
        addIssue('journal-without-data', 'error', '存在未完成的 journal，但当前没有找到旧数据；不会按新库覆盖状态继续。');
      } else phase = 'fresh';
    }

    if (issues.some((issue) => issue.severity === 'error')) phase = 'blocked';
    if (phase === 'blocked') {
      // The version comparison remains useful; next actions stay generic.
    }
    const nextActions = phase === 'fresh' ? ['initialize-marker']
      : phase === 'unchanged' ? []
        : phase === 'upgrade-pending' ? ['run-startup']
          : phase === 'resume' ? ['retry-startup']
            : ['review-issues', 'retry-startup'];
    return {
      ok: phase !== 'blocked',
      readOnly: true,
      phase,
      at: iso(ctx.nowMs),
      package: { name: ctx.packageName, version: ctx.packageVersion },
      profile: ctx.profile,
      dataRoot: ctx.dataRoot,
      settingsPath: ctx.settingsPath,
      marker: markerSummary(marker),
      journal: journalSummary(journal),
      oldVersion,
      versionComparison,
      dataPresent,
      components,
      features,
      issues,
      nextActions,
    };
  } catch (error) {
    return {
      ok: false, readOnly: true, phase: 'blocked',
      issues: [{ code: 'preflight-failed', severity: 'error', message: error?.message ? String(error.message) : 'preflight-failed' }],
      nextActions: ['review-issues'],
    };
  }
}

// ---------------------------------------------------------------------------
// Snapshot (read-only copy of components; never modifies them)
// ---------------------------------------------------------------------------

function stampForId(ms) {
  return iso(ms).replace(/[-:.TZ]/g, '');
}

function snapshotJsonComponent(ctx, component, entry, snapshotDir, fileCollector) {
  if (component.external) {
    if (!entry.resolved) {
      return {
        id: component.id, group: component.group, kind: component.kind, label: component.label,
        relativePath: null, external: true, exists: false,
        projection: { exists: false, unresolved: true, reason: entry.reason ?? 'unresolved' },
        sourcePath: null,
      };
    }
    if (!entry.exists) {
      return {
        id: component.id, group: component.group, kind: component.kind, label: component.label,
        relativePath: null, external: true, exists: false,
        projection: missingJsonProjection(), sourcePath: entry.sourcePath,
      };
    }
    const infoBefore = realStat(entry.sourcePath);
    const buffer = readBufferSafe(entry.sourcePath);
    const infoAfter = realStat(entry.sourcePath);
    if (!buffer) {
      return {
        id: component.id, group: component.group, kind: component.kind, label: component.label,
        relativePath: null, external: true, exists: true,
        projection: { exists: true, parse: { ok: false, code: 'unreadable' } },
        sourcePath: entry.sourcePath, stable: false,
      };
    }
    const rawFile = 'external/rhythm.json';
    writeBufferDurable(path.join(snapshotDir, ...rawFile.split('/')), buffer);
    const stable = sameStat(infoBefore, infoAfter) && infoBefore.bytes === buffer.length;
    fileCollector.push({
      componentId: component.id, path: rawFile, bytes: buffer.length, sha256: sha256(buffer),
      kind: 'json', external: true, canonical: true, stable,
    });
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath: null, external: true, exists: true,
      projection: projectJsonBuffer(buffer, component), sourcePath: entry.sourcePath,
      rawFile, stable,
    };
  }
  const absolutePath = componentAbsolutePath(ctx, component);
  const relativePath = effectiveRelativePath(ctx, component);
  if (!entry.exists) {
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath, external: false, exists: false, projection: missingJsonProjection(),
    };
  }
  const infoBefore = realStat(absolutePath);
  const buffer = readBufferSafe(absolutePath);
  const infoAfter = realStat(absolutePath);
  if (!buffer) {
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath, external: false, exists: true,
      projection: { exists: true, parse: { ok: false, code: 'unreadable' } }, stable: false,
    };
  }
  const rawFile = `json/${relativePath}`;
  writeBufferDurable(path.join(snapshotDir, ...rawFile.split('/')), buffer);
  const stable = sameStat(infoBefore, infoAfter) && infoBefore.bytes === buffer.length;
  fileCollector.push({
    componentId: component.id, path: rawFile, bytes: buffer.length, sha256: sha256(buffer),
    kind: 'json', external: false, canonical: true, stable,
  });
  return {
    id: component.id, group: component.group, kind: component.kind, label: component.label,
    relativePath, external: false, exists: true,
    projection: projectJsonBuffer(buffer, component), rawFile, stable,
  };
}

function snapshotTreeComponent(ctx, component, entry, snapshotDir, fileCollector) {
  const relativePath = effectiveRelativePath(ctx, component);
  if (!entry.exists) {
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath, external: false, exists: false, projection: { exists: false },
    };
  }
  const root = componentAbsolutePath(ctx, component);
  const files = {};
  let stableAll = true;
  for (const relativeFile of walkFiles(root)) {
    const absolute = path.join(root, ...relativeFile.split('/'));
    const before = realStat(absolute);
    const buffer = readBufferSafe(absolute);
    const after = realStat(absolute);
    if (!buffer) continue;
    const rawFile = `json/${relativePath}/${relativeFile}`;
    writeBufferDurable(path.join(snapshotDir, ...rawFile.split('/')), buffer);
    const canonical = isTreeLedgerFile(component, relativeFile);
    const stable = sameStat(before, after) && before.bytes === buffer.length;
    stableAll = stableAll && stable;
    fileCollector.push({
      componentId: component.id, path: rawFile, bytes: buffer.length, sha256: sha256(buffer),
      kind: 'json', external: false, canonical, filePath: relativeFile, stable,
    });
    if (canonical) files[relativeFile] = projectJsonBuffer(buffer, component);
  }
  return {
    id: component.id, group: component.group, kind: component.kind, label: component.label,
    relativePath, external: false, exists: true,
    projection: { exists: true, files }, rawDir: `json/${relativePath}`, stable: stableAll,
  };
}

function snapshotSqliteComponent(ctx, component, entry, snapshotDir, sqliteCollector, openDatabase) {
  const relativePath = effectiveRelativePath(ctx, component);
  const sourcePath = componentAbsolutePath(ctx, component);
  if (!entry.exists) {
    return {
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath, external: false, exists: false, projection: { exists: false },
    };
  }
  const sourceInfo = realStat(sourcePath);
  if (!sourceInfo.exists || !sourceInfo.isFile || sourceInfo.bytes === 0) {
    return { ok: false, code: 'sqlite-database-empty-or-invalid', componentId: component.id };
  }
  const sidecarsBefore = sqliteSidecars(sourcePath);
  const rawFile = `sqlite/${relativePath}`;
  const snapshotFile = path.join(snapshotDir, ...rawFile.split('/'));
  fs.mkdirSync(path.dirname(snapshotFile), { recursive: true });
  let sourceDb = null;
  try {
    sourceDb = openDatabase(sourcePath, { readOnly: true });
    try { sourceDb.exec('PRAGMA busy_timeout=5000'); } catch { /* best effort */ }
    const quoted = snapshotFile.replace(/'/g, "''");
    sourceDb.exec(`VACUUM INTO '${quoted}'`);
  } catch (error) {
    return { ok: false, code: 'sqlite-snapshot-failed', componentId: component.id, detail: errorCode(error) ?? 'sqlite' };
  } finally {
    try { sourceDb?.close(); } catch { /* best effort */ }
  }
  const snapshotInfo = realStat(snapshotFile);
  if (!snapshotInfo.exists || !snapshotInfo.isFile || snapshotInfo.bytes === 0) {
    return { ok: false, code: 'sqlite-snapshot-empty', componentId: component.id };
  }
  const projection = projectSqliteFile(snapshotFile, component, openDatabase);
  if (!projection.exists || projection.integrity !== 'ok') {
    return {
      ok: false, code: 'sqlite-snapshot-invalid', componentId: component.id,
      detail: projection.integrity ?? 'unknown',
    };
  }
  const snapshotSha256 = sha256(fs.readFileSync(snapshotFile));
  const sidecarsAfter = sqliteSidecars(sourcePath);
  const stable = JSON.stringify(sidecarsBefore) === JSON.stringify(sidecarsAfter);
  sqliteCollector.push({
    componentId: component.id, path: rawFile, bytes: snapshotInfo.bytes, sha256: snapshotSha256,
    counts: projection.tables, schemaDigest: projection.schemaDigest, meta: projection.meta,
    integrity: projection.integrity, sourceStable: stable,
  });
  return {
    id: component.id, group: component.group, kind: component.kind, label: component.label,
    relativePath, external: false, exists: true,
    projection: {
      ...projection,
      snapshot: { file: rawFile, bytes: snapshotInfo.bytes, sha256: snapshotSha256 },
      source: { bytes: sourceInfo.bytes, mtimeMs: sourceInfo.mtimeMs, sidecars: sidecarsAfter, stable },
    },
    rawFile, stable,
  };
}

function takeSnapshot(ctx, options, pre, openDatabase, snapshotId = null) {
  try { fs.mkdirSync(ctx.snapshotsDir, { recursive: true }); }
  catch (error) { return { ok: false, code: 'snapshot-root-failed', detail: errorCode(error) ?? 'unknown' }; }
  let id = snapshotId;
  let snapshotDir = null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = id ?? `snap-${stampForId(ctx.nowMs)}-${crypto.randomBytes(4).toString('hex')}`;
    const directory = path.join(ctx.snapshotsDir, candidate);
    try {
      fs.mkdirSync(directory);
      id = candidate;
      snapshotDir = directory;
      break;
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') return { ok: false, code: 'snapshot-dir-failed', detail: errorCode(error) ?? 'unknown' };
      if (snapshotId) return { ok: false, code: 'snapshot-exists' };
      id = null;
    }
  }
  if (!snapshotDir) return { ok: false, code: 'snapshot-id-collision' };

  const files = [];
  const sqlite = [];
  const components = [];
  try {
    const entries = inventoryComponents(ctx, options);
    for (const component of DATA_COMPONENTS) {
      const entry = entries.find((item) => item.id === component.id);
      let built;
      if (component.kind === 'sqlite') {
        built = snapshotSqliteComponent(ctx, component, entry, snapshotDir, sqlite, openDatabase);
        if (built.ok === false) {
          return { ok: false, code: built.code, componentId: built.componentId, detail: built.detail ?? null };
        }
      } else if (component.kind === 'json-tree') {
        built = snapshotTreeComponent(ctx, component, entry, snapshotDir, files);
      } else {
        built = snapshotJsonComponent(ctx, component, entry, snapshotDir, files);
      }
      if (component.kind !== 'sqlite' && built.stable === false) {
        return { ok: false, code: 'json-changed-during-snapshot', componentId: component.id };
      }
      components.push(built);
    }
    const manifest = {
      schemaVersion: UPGRADE_SNAPSHOT_SCHEMA_VERSION,
      snapshotId: id,
      createdAt: iso(ctx.nowMs),
      label: typeof options.label === 'string' && options.label ? options.label : 'pre-upgrade',
      reason: typeof options.reason === 'string' && options.reason
        ? options.reason
        : (pre.oldVersion.status === 'unknown' ? 'unmarked-existing-data' : 'version-change'),
      package: { name: ctx.packageName, version: ctx.packageVersion },
      profile: ctx.profile,
      dataRoot: ctx.dataRoot,
      settingsPath: ctx.settingsPath,
      previousMarker: pre.marker,
      oldVersion: pre.oldVersion,
      versionComparison: pre.versionComparison,
      components,
      files,
      sqlite,
      totals: {
        components: components.length,
        present: components.filter((component) => component.exists === true).length,
        jsonFiles: files.length,
        jsonBytes: files.reduce((sum, file) => sum + file.bytes, 0),
        sqliteDatabases: sqlite.length,
        sqliteBytes: sqlite.reduce((sum, item) => sum + item.bytes, 0),
      },
      notes: [
        '本快照只读取并复制数据；未调用导入、授权、停止任务或预览令牌通道。',
        'JSON 为原字节拷贝；SQLite 为在线一致性快照（VACUUM INTO），计数来自该快照。',
        '旧版本没有持久化版本标记时 oldVersion 为 unknown，不代表某个具体版本。',
        '本模块不自动恢复快照，也不会用旧快照覆盖当前数据。',
      ],
    };
    const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
    const manifestPath = path.join(snapshotDir, 'manifest.json');
    defaultAtomicWrite(manifestPath, manifestText);
    return {
      ok: true, snapshotId: id, snapshotDir, manifestPath, manifest,
      manifestSha256: sha256Text(manifestText),
    };
  } catch (error) {
    return { ok: false, code: 'snapshot-write-failed', detail: error?.message ? String(error.message) : 'snapshot-failed' };
  }
}

function listSnapshots(ctx) {
  let names;
  try { names = fs.readdirSync(ctx.snapshotsDir, { withFileTypes: true }); }
  catch { return []; }
  const snapshots = [];
  for (const entry of names) {
    if (!entry.isDirectory()) continue;
    const manifest = readJsonSafe(path.join(ctx.snapshotsDir, entry.name, 'manifest.json'));
    if (manifest.status !== 'ok' || !isRecord(manifest.value)
      || manifest.value.schemaVersion !== UPGRADE_SNAPSHOT_SCHEMA_VERSION
      || manifest.value.snapshotId !== entry.name) continue;
    snapshots.push({
      snapshotId: manifest.value.snapshotId,
      createdAt: manifest.value.createdAt ?? null,
      label: manifest.value.label ?? null,
      reason: manifest.value.reason ?? null,
      package: manifest.value.package ?? null,
      // The backup panel renders a plain version (or "old unknown"); detailed
      // evidence stays in the manifest and in the preflight result.
      oldVersion: manifest.value.oldVersion?.status === 'known' ? manifest.value.oldVersion.version : null,
      oldVersionStatus: manifest.value.oldVersion?.status ?? null,
      totals: manifest.value.totals ?? null,
      manifestSha256: sha256Text(`${JSON.stringify(manifest.value, null, 2)}\n`),
    });
  }
  snapshots.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  return snapshots;
}

// ---------------------------------------------------------------------------
// Current projection and reconciliation
// ---------------------------------------------------------------------------

function buildCurrentComponents(ctx, options, openDatabase, externalFallback = null) {
  const rhythm = resolveRhythmPath(ctx, options);
  const components = [];
  for (const component of DATA_COMPONENTS) {
    if (component.external) {
      let projection;
      let sourcePath = null;
      const fallback = typeof externalFallback?.get === 'function' ? externalFallback.get(component.id) ?? null : null;
      const resolvedPath = rhythm.resolved ? rhythm.path : (typeof fallback === 'string' && fallback ? fallback : null);
      if (!resolvedPath) projection = { exists: false, unresolved: true, reason: rhythm.reason ?? 'unresolved' };
      else {
        sourcePath = resolvedPath;
        if (!fileExists(resolvedPath)) projection = missingJsonProjection();
        else {
          const buffer = readBufferSafe(resolvedPath);
          projection = buffer ? projectJsonBuffer(buffer, component) : { exists: true, parse: { ok: false, code: 'unreadable' } };
        }
      }
      components.push({
        id: component.id, group: component.group, kind: component.kind, label: component.label,
        relativePath: null, external: true, exists: projection.exists === true, sourcePath, projection,
      });
      continue;
    }
    const relativePath = effectiveRelativePath(ctx, component);
    const absolutePath = componentAbsolutePath(ctx, component);
    let projection;
    if (component.kind === 'sqlite') {
      projection = projectSqliteFile(absolutePath, component, openDatabase);
    } else if (component.kind === 'json-tree') {
      projection = projectJsonTree(absolutePath, component);
    } else {
      projection = projectJsonFile(absolutePath, component);
    }
    components.push({
      id: component.id, group: component.group, kind: component.kind, label: component.label,
      relativePath, external: false, exists: projection.exists === true, projection,
    });
  }
  return components;
}

function projectionDigestOf(components) {
  const value = [...components]
    .map((component) => ({ id: component.id, kind: component.kind, exists: component.exists === true, projection: component.projection }))
    .sort((left, right) => left.id.localeCompare(right.id));
  return sha256Text(stableStringify(value));
}

function flattenEntries(components) {
  const entries = new Map();
  for (const component of components) {
    if (component.kind === 'json-tree') {
      const files = isRecord(component.projection?.files) ? component.projection.files : {};
      for (const [filePath, projection] of Object.entries(files)) {
        const key = `${component.id}#${filePath}`;
        entries.set(key, { key, componentId: component.id, component, filePath, kind: 'json', projection });
      }
    } else {
      entries.set(component.id, {
        key: component.id, componentId: component.id, component, filePath: null,
        kind: component.kind, projection: component.projection ?? { exists: false },
      });
    }
  }
  return entries;
}

function parseBuffer(buffer) {
  if (!buffer) return { ok: false };
  try { return { ok: true, value: JSON.parse(stripBom(buffer.toString('utf8'))) }; }
  catch { return { ok: false }; }
}

function diffJson(before, after, basePath, out, state, depth) {
  if (state.truncated) return;
  const emit = (change) => {
    if (out.length >= MAX_FIELD_CHANGES) { state.truncated = true; return; }
    out.push(change);
  };
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    for (const key of keys) {
      const nextPath = basePath ? `${basePath}.${key}` : key;
      if (!Object.hasOwn(before, key)) {
        emit({ path: nextPath, kind: 'added', toHash: sha256Text(stableStringify(after[key])) });
      } else if (!Object.hasOwn(after, key)) {
        emit({ path: nextPath, kind: 'removed', fromHash: sha256Text(stableStringify(before[key])) });
      } else if (depth >= MAX_DIFF_DEPTH) {
        if (sha256Text(stableStringify(before[key])) !== sha256Text(stableStringify(after[key]))) {
          emit({ path: nextPath, kind: 'changed', note: 'depth-limit' });
        }
      } else {
        diffJson(before[key], after[key], nextPath, out, state, depth + 1);
      }
    }
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) {
      emit({ path: basePath ? `${basePath}.length` : '.length', kind: 'changed', from: before.length, to: after.length });
    }
    const limit = Math.min(before.length, after.length, MAX_DIFF_ARRAY_ITEMS);
    if (Math.max(before.length, after.length) > MAX_DIFF_ARRAY_ITEMS) state.truncated = true;
    for (let index = 0; index < limit; index += 1) {
      diffJson(before[index], after[index], `${basePath}[${index}]`, out, state, depth + 1);
    }
    return;
  }
  const beforeHash = sha256Text(stableStringify(before));
  const afterHash = sha256Text(stableStringify(after));
  if (beforeHash !== afterHash) {
    emit({
      path: basePath || '@value', kind: 'changed', fromHash: beforeHash, toHash: afterHash,
      fromType: Array.isArray(before) ? 'array' : before === null ? 'null' : typeof before,
      toType: Array.isArray(after) ? 'array' : after === null ? 'null' : typeof after,
    });
  }
}

function matchesDeclared(declaredChanges, componentId, filePath, change) {
  for (const declared of Array.isArray(declaredChanges) ? declaredChanges : []) {
    if (!isRecord(declared) || declared.component !== componentId) continue;
    if (declared.kind && declared.kind !== change.kind) continue;
    if (!declared.path) return true;
    const targets = [change.path];
    if (filePath) targets.push(`${filePath}.${change.path}`, filePath);
    if (targets.some((target) => target === declared.path
      || target.startsWith(`${declared.path}.`)
      || target.startsWith(`${declared.path}[`))) return true;
  }
  return false;
}

function addedIsDeclared(declaredChanges, componentId, filePath) {
  for (const declared of Array.isArray(declaredChanges) ? declaredChanges : []) {
    if (!isRecord(declared) || declared.component !== componentId) continue;
    if (declared.kind !== 'added') continue;
    if (!declared.path) return true;
    if (filePath && (declared.path === filePath || filePath.startsWith(`${declared.path}.`))) return true;
  }
  return false;
}

function compareJsonEntry(baseEntry, curEntry, context) {
  const {
    declaredChanges, allowAuthChanges, allowAdded,
    baseRawPath, curRawPath, selectors,
  } = context;
  const reference = baseEntry ?? curEntry;
  const result = {
    entryKey: reference.key, componentId: reference.componentId, filePath: reference.filePath ?? null,
    kind: 'json', status: 'unchanged', changes: [], countChanges: [],
    countsBefore: null, countsAfter: null, schemaBefore: null, schemaAfter: null,
    authChanged: false, authChanges: [], declared: false, unexpected: [], migrationClaim: 'none',
    note: null,
  };
  const base = baseEntry?.projection ?? null;
  const cur = curEntry?.projection ?? null;
  const baseExists = base?.exists === true;
  const curExists = cur?.exists === true;
  if (!baseExists && !curExists) { result.status = 'absent'; return result; }
  if (!baseExists && curExists) {
    result.status = 'added';
    result.countsAfter = cur.counts ?? null;
    result.declared = addedIsDeclared(declaredChanges, reference.componentId, reference.filePath ?? null);
    if (!result.declared && !allowAdded) result.unexpected.push({ code: 'unattributed-added', message: '新增条目未被迁移步骤声明，不计为迁移' });
    result.migrationClaim = result.declared ? 'declared-by-step' : 'not-claimed';
    return result;
  }
  if (baseExists && !curExists) {
    result.status = 'missing';
    result.unexpected.push({ code: 'missing', message: '快照中已有的数据本次未找到' });
    return result;
  }
  result.countsBefore = base.counts ?? null;
  result.countsAfter = cur.counts ?? null;
  if (!base.parse?.ok || !cur.parse?.ok) {
    if (!base.parse?.ok && !cur.parse?.ok && base.sha256 && base.sha256 === cur.sha256) {
      result.status = 'unknown';
      result.note = 'unparseable-unchanged';
      return result;
    }
    result.status = 'unknown';
    result.unexpected.push({ code: 'parse-state-changed', message: '文件无法完整解析或解析状态发生变化' });
    return result;
  }
  const changes = [];
  const diffState = { truncated: false };
  if (base.semanticHash !== cur.semanticHash) {
    const beforeDoc = parseBuffer(baseRawPath ? readBufferSafe(baseRawPath) : null);
    const afterDoc = parseBuffer(curRawPath ? readBufferSafe(curRawPath) : null);
    if (beforeDoc.ok && afterDoc.ok) diffJson(beforeDoc.value, afterDoc.value, '', changes, diffState, 0);
    else {
      changes.push({ path: '@content', kind: 'changed', note: 'raw-unavailable' });
      result.unexpected.push({ code: 'raw-unavailable', message: '字段比对所需的原字节不可读' });
    }
  } else if (base.sha256 !== cur.sha256) {
    changes.push({ path: '@bytes', kind: 'changed', note: 'bytes-only' });
  }
  if (base.semanticHash !== cur.semanticHash && changes.length === 0) {
    changes.push({
      path: '@content', kind: 'changed',
      note: diffState.truncated ? 'diff-truncated' : 'unclassified',
    });
  }
  const countKeys = [...new Set([...Object.keys(base.counts ?? {}), ...Object.keys(cur.counts ?? {})])].sort();
  for (const key of countKeys) {
    const from = base.counts?.[key] ?? null;
    const to = cur.counts?.[key] ?? null;
    if (from !== to) result.countChanges.push({ key, from, to });
  }
  result.schemaBefore = base.schema ?? null;
  result.schemaAfter = cur.schema ?? null;
  const authChanged = (base.auth?.digest ?? null) !== (cur.auth?.digest ?? null);
  if (authChanged) {
    result.authChanged = true;
    const beforeDoc = parseBuffer(baseRawPath ? readBufferSafe(baseRawPath) : null);
    const afterDoc = parseBuffer(curRawPath ? readBufferSafe(curRawPath) : null);
    if (beforeDoc.ok && afterDoc.ok) {
      result.authChanges = diffAuthMatches(
        beforeDoc.value, afterDoc.value, selectors, reference.componentId, reference.filePath ?? null,
      );
    }
    if (result.authChanges.length === 0) {
      result.authChanges = [{
        componentId: reference.componentId, filePath: reference.filePath ?? null,
        path: '@auth', kind: 'changed',
      }];
    }
    if (!allowAuthChanges) {
      result.unexpected.push({ code: 'authorization-changed', message: '授权相关元数据发生变化，不能被自动视为沿用' });
    }
  }
  let allDeclared = true;
  for (const change of changes) {
    const declared = matchesDeclared(declaredChanges, reference.componentId, reference.filePath ?? null, change);
    change.declared = declared;
    if (!declared) {
      allDeclared = false;
      result.unexpected.push({ code: 'undeclared-change', path: change.path, message: '数据变化未由迁移步骤声明' });
    }
  }
  result.changes = changes;
  if (changes.length > 0 || authChanged) {
    result.status = 'changed';
    result.declared = changes.length > 0 && allDeclared && !authChanged;
    result.migrationClaim = result.declared ? 'declared-by-step' : 'not-claimed';
  }
  if (diffState.truncated) result.note = 'diff-truncated';
  return result;
}

function compareSqliteEntry(baseEntry, curEntry, context) {
  const { declaredChanges, allowAuthChanges, allowAdded } = context;
  const reference = baseEntry ?? curEntry;
  const result = {
    entryKey: reference.key, componentId: reference.componentId, filePath: null,
    kind: 'sqlite', status: 'unchanged', changes: [], countChanges: [],
    countsBefore: null, countsAfter: null, schemaBefore: null, schemaAfter: null,
    authChanged: false, authChanges: [], declared: false, unexpected: [], migrationClaim: 'none',
    note: null,
  };
  const base = baseEntry?.projection ?? null;
  const cur = curEntry?.projection ?? null;
  const baseExists = base?.exists === true;
  const curExists = cur?.exists === true;
  if (!baseExists && !curExists) { result.status = 'absent'; return result; }
  if (!baseExists && curExists) {
    result.status = 'added';
    result.declared = addedIsDeclared(declaredChanges, reference.componentId, null);
    if (!result.declared && !allowAdded) result.unexpected.push({ code: 'unattributed-added', message: '新增数据库未被迁移步骤声明' });
    result.migrationClaim = result.declared ? 'declared-by-step' : 'not-claimed';
    return result;
  }
  if (baseExists && !curExists) {
    result.status = 'missing';
    result.unexpected.push({ code: 'missing', message: '快照中已有的数据库本次未找到' });
    return result;
  }
  result.countsBefore = base.tables ?? null;
  result.countsAfter = cur.tables ?? null;
  if (cur.integrity !== 'ok') {
    result.status = 'unknown';
    if (base.integrity !== cur.integrity) {
      result.unexpected.push({ code: 'sqlite-integrity-changed', message: '数据库完整性/可读性发生变化', from: base.integrity ?? null, to: cur.integrity ?? null });
    }
    result.note = `sqlite-integrity-${cur.integrity}`;
    return result;
  }
  if (base.integrity !== 'ok') {
    result.status = 'unknown';
    result.unexpected.push({ code: 'sqlite-baseline-invalid', message: '快照中的数据库标记不是 ok' });
    return result;
  }
  const changes = [];
  const tableKeys = [...new Set([...Object.keys(base.tables ?? {}), ...Object.keys(cur.tables ?? {})])].sort();
  for (const name of tableKeys) {
    const from = base.tables?.[name] ?? null;
    const to = cur.tables?.[name] ?? null;
    if (from !== to) changes.push({ path: `tables.${name}`, kind: 'changed', from, to });
  }
  if ((base.schemaDigest ?? null) !== (cur.schemaDigest ?? null)) {
    changes.push({ path: '@schema', kind: 'changed', fromHash: base.schemaDigest ?? null, toHash: cur.schemaDigest ?? null });
  }
  const baseMeta = isRecord(base.meta) ? base.meta : {};
  const curMeta = isRecord(cur.meta) ? cur.meta : {};
  const metaKeys = [...new Set([...Object.keys(baseMeta), ...Object.keys(curMeta)])].sort();
  for (const key of metaKeys) {
    if (stableStringify(baseMeta[key]) !== stableStringify(curMeta[key])) {
      changes.push({
        path: `meta.${key}`, kind: 'changed',
        fromHash: sha256Text(stableStringify(baseMeta[key])), toHash: sha256Text(stableStringify(curMeta[key])),
      });
    }
  }
  const baseTableAuth = new Map((base.auth?.tables ?? []).map((item) => [item.name, item]));
  const curTableAuth = new Map((cur.auth?.tables ?? []).map((item) => [item.name, item]));
  const authNames = [...new Set([...baseTableAuth.keys(), ...curTableAuth.keys()])].sort();
  const authChanges = [];
  for (const name of authNames) {
    const before = baseTableAuth.get(name);
    const after = curTableAuth.get(name);
    if (!before || !after) {
      authChanges.push({ componentId: reference.componentId, filePath: null, table: name, path: `auth.${name}`, kind: before ? 'removed' : 'added' });
    } else if (before.hash !== after.hash || before.rows !== after.rows) {
      authChanges.push({
        componentId: reference.componentId, filePath: null, table: name, path: `auth.${name}`,
        kind: 'changed', rowsBefore: before.rows ?? null, rowsAfter: after.rows ?? null,
        fromHash: before.hash ?? null, toHash: after.hash ?? null,
      });
    }
  }
  const authChanged = (base.auth?.digest ?? null) !== (cur.auth?.digest ?? null);
  if (authChanged) {
    result.authChanged = true;
    result.authChanges = authChanges.length > 0 ? authChanges : [{
      componentId: reference.componentId, filePath: null, path: '@auth', kind: 'changed',
    }];
    if (!allowAuthChanges) {
      result.unexpected.push({ code: 'authorization-changed', message: '授权相关表发生变化，不能被自动视为沿用' });
    }
  }
  let allDeclared = true;
  for (const change of changes) {
    const declared = matchesDeclared(declaredChanges, reference.componentId, null, change);
    change.declared = declared;
    if (!declared) {
      allDeclared = false;
      result.unexpected.push({ code: 'undeclared-change', path: change.path, message: '数据库结构/计数变化未由迁移步骤声明' });
    }
  }
  result.changes = changes;
  result.schemaBefore = base.schemaDigest ?? null;
  result.schemaAfter = cur.schemaDigest ?? null;
  if (changes.length > 0 || authChanged) {
    result.status = 'changed';
    result.declared = changes.length > 0 && allDeclared && !authChanged;
    result.migrationClaim = result.declared ? 'declared-by-step' : 'not-claimed';
  }
  return result;
}

function reconcileWithManifest(ctx, options, manifest, snapshotDir, openDatabase, settings = {}) {
  const declaredChanges = Array.isArray(settings.declaredChanges)
    ? settings.declaredChanges
    : (Array.isArray(options.declaredChanges) ? options.declaredChanges : []);
  const allowAuthChanges = settings.allowAuthChanges === true;
  const allowAdded = settings.allowAdded === true;
  const baselineComponents = Array.isArray(manifest.components) ? manifest.components : [];
  const externalFallback = new Map(baselineComponents
    .filter((component) => component.external === true && typeof component.sourcePath === 'string' && component.sourcePath)
    .map((component) => [component.id, component.sourcePath]));
  const currentComponents = buildCurrentComponents(ctx, options, openDatabase, externalFallback);
  const baseEntries = flattenEntries(baselineComponents);
  const curEntries = flattenEntries(currentComponents);
  const currentById = new Map(currentComponents.map((component) => [component.id, component]));
  const baseById = new Map(baselineComponents.map((component) => [component.id, component]));
  const keys = [...new Set([...baseEntries.keys(), ...curEntries.keys()])].sort();
  const entryResults = [];
  for (const key of keys) {
    const baseEntry = baseEntries.get(key) ?? null;
    const curEntry = curEntries.get(key) ?? null;
    const componentId = (baseEntry ?? curEntry).componentId;
    const component = getDataComponent(componentId);
    const kind = (baseEntry ?? curEntry).kind;
    let baseRawPath = null;
    let curRawPath = null;
    if (baseEntry) {
      const baseComponent = baseEntry.component;
      if (baseComponent.rawFile) baseRawPath = path.join(snapshotDir, ...baseComponent.rawFile.split('/'));
      else if (baseComponent.rawDir && baseEntry.filePath) {
        baseRawPath = path.join(snapshotDir, ...baseComponent.rawDir.split('/'), ...baseEntry.filePath.split('/'));
      }
    }
    if (curEntry) {
      const curComponent = curEntry.component;
      if (curComponent.external && curComponent.sourcePath) curRawPath = curComponent.sourcePath;
      else if (curComponent.relativePath) {
        const root = path.join(ctx.dataRoot, ...curComponent.relativePath.split('/'));
        curRawPath = curEntry.filePath ? path.join(root, ...curEntry.filePath.split('/')) : root;
      }
    }
    const context = {
      declaredChanges, allowAuthChanges, allowAdded,
      baseRawPath, curRawPath,
      selectors: component?.authSelectors ?? [],
    };
    const compared = kind === 'sqlite'
      ? compareSqliteEntry(baseEntry, curEntry, context)
      : compareJsonEntry(baseEntry, curEntry, context);
    entryResults.push(compared);
  }

  // Build per-component summaries (including components without canonical entries).
  const componentIds = [...new Set([
    ...baselineComponents.map((component) => component.id),
    ...currentComponents.map((component) => component.id),
  ])].sort();
  const components = [];
  for (const id of componentIds) {
    const baseComponent = baseById.get(id) ?? null;
    const curComponent = currentById.get(id) ?? null;
    const entries = entryResults.filter((entry) => entry.componentId === id);
    let status = 'unchanged';
    let note = null;
    if (entries.length === 0) {
      const basePresent = baseComponent?.exists === true;
      const curPresent = curComponent?.exists === true;
      if (!basePresent && !curPresent) status = 'absent';
      else if (!basePresent && curPresent) {
        status = 'added';
        entries.push({
          entryKey: id, componentId: id, filePath: null, kind: baseComponent?.kind ?? curComponent?.kind ?? 'json',
          status: 'added', changes: [], countChanges: [], countsBefore: null, countsAfter: null,
          schemaBefore: null, schemaAfter: null, authChanged: false, authChanges: [],
          declared: addedIsDeclared(declaredChanges, id, null),
          unexpected: addedIsDeclared(declaredChanges, id, null) || allowAdded ? [] : [{ code: 'unattributed-added', message: '新增组件未被迁移步骤声明' }],
          migrationClaim: addedIsDeclared(declaredChanges, id, null) ? 'declared-by-step' : 'not-claimed',
          note: null,
        });
      } else if (basePresent && !curPresent) {
        status = 'missing';
        entries.push({
          entryKey: id, componentId: id, filePath: null, kind: baseComponent?.kind ?? curComponent?.kind ?? 'json',
          status: 'missing', changes: [], countChanges: [], countsBefore: null, countsAfter: null,
          schemaBefore: null, schemaAfter: null, authChanged: false, authChanges: [],
          declared: false, unexpected: [{ code: 'missing', message: '快照中已有的组件本次未找到' }],
          migrationClaim: 'not-claimed', note: null,
        });
      } else {
        status = 'unchanged';
      }
    } else if (entries.some((entry) => entry.status === 'missing')) status = 'missing';
    else if (entries.some((entry) => entry.status === 'unknown')) status = 'unknown';
    else if (entries.some((entry) => entry.status === 'added')) {
      status = entries.some((entry) => entry.status === 'unchanged' || entry.status === 'changed') ? 'changed' : 'added';
    } else if (entries.some((entry) => entry.status === 'changed')) status = 'changed';
    else if (entries.every((entry) => entry.status === 'absent')) status = 'absent';

    const unexpected = entries.flatMap((entry) => entry.unexpected.map((issue) => ({
      componentId: entry.componentId, entryKey: entry.entryKey, filePath: entry.filePath ?? null, ...issue,
    })));
    const authChanges = entries.flatMap((entry) => entry.authChanges ?? []);
    const declaredEntries = entries.filter((entry) => entry.declared).map((entry) => entry.entryKey);
    const attribution = status === 'changed' || status === 'added' || status === 'missing' || status === 'unknown'
      ? (unexpected.length === 0 && declaredEntries.length > 0 && status !== 'missing' ? 'declared' : 'unattributed')
      : 'none';
    if (entries.some((entry) => entry.note)) note = entries.find((entry) => entry.note)?.note ?? null;
    components.push({
      id, group: baseComponent?.group ?? curComponent?.group ?? null,
      label: baseComponent?.label ?? curComponent?.label ?? null,
      kind: baseComponent?.kind ?? curComponent?.kind ?? null,
      status, attribution, note, entries, authChanges: authChanges.length,
    });
  }

  const addedEntries = entryResults.filter((entry) => entry.status === 'added').map(slimEntry);
  const missingEntries = entryResults.filter((entry) => entry.status === 'missing').map(slimEntry);
  const changedEntries = entryResults.filter((entry) => entry.status === 'changed').map(slimEntry);
  const unknownEntries = entryResults.filter((entry) => entry.status === 'unknown').map(slimEntry);
  const absentEntries = entryResults.filter((entry) => entry.status === 'absent').map(slimEntry);
  const authChanges = entryResults.flatMap((entry) => entry.authChanges ?? []);
  const unexpectedEntries = entryResults.flatMap((entry) => entry.unexpected.map((issue) => ({
    componentId: entry.componentId, entryKey: entry.entryKey, filePath: entry.filePath ?? null, ...issue,
  })));
  const authUnexpected = allowAuthChanges ? [] : authChanges.map((change) => ({
    componentId: change.componentId, entryKey: change.componentId, filePath: change.filePath ?? null,
    code: 'authorization-changed', path: change.path ?? null, table: change.table ?? null,
    message: '授权相关元数据发生变化，不能被自动视为沿用',
  }));
  const effectiveUnexpected = [...unexpectedEntries, ...authUnexpected];
  const ok = missingEntries.length === 0 && effectiveUnexpected.length === 0;
  const declaredEntries = entryResults.filter((entry) => entry.declared).map((entry) => entry.entryKey);
  const unattributed = entryResults.filter((entry) => entry.migrationClaim === 'not-claimed'
    && (['changed', 'added', 'missing'].includes(entry.status)
      || (entry.status === 'unknown' && entry.unexpected.length > 0))).length;
  const summary = {
    entries: entryResults.length,
    components: components.length,
    unchangedEntries: entryResults.filter((entry) => entry.status === 'unchanged').length,
    changedEntries: changedEntries.length,
    addedEntries: addedEntries.length,
    missingEntries: missingEntries.length,
    unknownEntries: unknownEntries.length,
    absentEntries: absentEntries.length,
    unexpectedEntries: effectiveUnexpected.length,
    authChanges: authChanges.length,
    declaredEntries: declaredEntries.length,
    unattributedEntries: unattributed,
  };
  const warnings = [];
  if (entryResults.some((entry) => entry.note === 'unparseable-unchanged')) warnings.push({ code: 'unparseable-unchanged', message: '部分数据文件在快照与当前均无法解析，但原字节未变；标为未知。' });
  if (entryResults.some((entry) => entry.note === 'diff-truncated')) warnings.push({ code: 'diff-truncated', message: '字段差异数量过多，列表已截断；请查看摘要与哈希。' });
  if (entryResults.some((entry) => entry.note === 'unparseable-unchanged') === false && unknownEntries.length > 0) warnings.push({ code: 'unknown-entries', message: '存在无法确认的数据条目，详见 unknownEntries。' });
  const warningsDedup = [...new Map(warnings.map((warning) => [warning.code, warning])).values()];
  const currentDigest = projectionDigestOf(currentComponents);
  return {
    ok,
    readOnly: true,
    snapshotId: settings.snapshotId ?? manifest.snapshotId ?? null,
    comparedAt: iso(ctx.nowMs),
    dataRoot: ctx.dataRoot,
    projectionDigest: currentDigest,
    allowAuthChanges,
    allowAdded,
    summary,
    components,
    entries: entryResults,
    changedEntries,
    addedEntries,
    missingEntries,
    unknownEntries,
    absentEntries,
    authChanges,
    unexpected: effectiveUnexpected,
    undeclaredChanges: effectiveUnexpected,
    declaredEntries,
    migration: {
      claimedEntries: declaredEntries,
      declaredChangeCount: declaredEntries.length,
      unattributedChangeCount: summary.unattributedEntries,
      note: '只有迁移步骤声明的变化才计为已迁移；未声明的新增、缺失、未知和授权变化均不计为迁移。',
    },
    warnings: warningsDedup,
  };
}

function slimEntry(entry) {
  return {
    entryKey: entry.entryKey, componentId: entry.componentId, filePath: entry.filePath ?? null,
    kind: entry.kind, status: entry.status, declared: entry.declared,
    migrationClaim: entry.migrationClaim,
    changes: Array.isArray(entry.changes) ? entry.changes.slice(0, 50) : [],
    countChanges: entry.countChanges ?? [],
    note: entry.note ?? null,
  };
}

function verifySummary(reconcile) {
  return {
    ok: reconcile.ok === true,
    at: reconcile.comparedAt,
    summary: reconcile.summary,
    unexpected: reconcile.unexpected.slice(0, 25),
    missing: reconcile.missingEntries.slice(0, 25),
    added: reconcile.addedEntries.slice(0, 25),
    changed: reconcile.changedEntries.slice(0, 25),
    authChanges: reconcile.authChanges.slice(0, 25),
    warnings: reconcile.warnings.slice(0, 25),
    truncated: (reconcile.unexpected.length > 25 || reconcile.missingEntries.length > 25
      || reconcile.addedEntries.length > 25 || reconcile.changedEntries.length > 25),
  };
}

function loadSnapshotManifest(ctx, snapshotId) {
  if (typeof snapshotId !== 'string' || !snapshotId || snapshotId !== path.basename(snapshotId)) return null;
  const snapshotDir = path.join(ctx.snapshotsDir, snapshotId);
  const manifestPath = path.join(snapshotDir, 'manifest.json');
  let text;
  try { text = fs.readFileSync(manifestPath, 'utf8'); } catch { return null; }
  let manifest;
  try { manifest = JSON.parse(stripBom(text)); } catch { return null; }
  if (!isRecord(manifest)) return null;
  if (manifest.schemaVersion !== UPGRADE_SNAPSHOT_SCHEMA_VERSION || manifest.snapshotId !== snapshotId) return null;
  if (!Array.isArray(manifest.components)) return null;
  return { manifest, snapshotDir, manifestSha256: sha256Text(text) };
}

// ---------------------------------------------------------------------------
// Migration step and journal orchestration
// ---------------------------------------------------------------------------

function normalizeDeclaredChanges(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(isRecord).map((item) => ({
    component: typeof item.component === 'string' ? item.component
      : (typeof item.componentId === 'string' ? item.componentId : ''),
    path: typeof item.path === 'string' && item.path ? item.path : null,
    kind: ['changed', 'added', 'removed'].includes(item.kind) ? item.kind : 'changed',
  })).filter((item) => item.component);
}

function normalizeMigrations(migrations) {
  if (migrations === undefined || migrations === null) return [];
  if (!Array.isArray(migrations)) throw new Error('migrations must be an array');
  const seen = new Set();
  return migrations.map((migration, index) => {
    if (!isRecord(migration) || typeof migration.id !== 'string' || !migration.id || typeof migration.apply !== 'function') {
      throw new Error(`migrations[${index}] must have a string id and a synchronous apply function`);
    }
    if (seen.has(migration.id)) throw new Error(`duplicate migration id: ${migration.id}`);
    if (['snapshot', 'verify', 'marker'].includes(migration.id)) {
      throw new Error(`migration id is reserved: ${migration.id}`);
    }
    seen.add(migration.id);
    return {
      id: migration.id,
      apply: migration.apply,
      declaredChanges: normalizeDeclaredChanges(migration.declaredChanges),
      label: typeof migration.label === 'string' ? migration.label : null,
      // Only an explicitly declared idempotent step may be retried after an
      // interrupted attempt whose write already changed data. The step itself
      // must verify its on-disk record and turn a completed retry into a no-op.
      idempotent: migration.idempotent === true,
    };
  });
}

function buildMarker(ctx, options, previousMarker, oldVersion, journal) {
  const existing = previousMarker?.status === 'ok' ? (previousMarker.value ?? previousMarker) : null;
  const recordedAt = iso(ctx.nowMs);
  return {
    schemaVersion: UPGRADE_MARKER_SCHEMA_VERSION,
    installationId: existing?.installationId ?? `inst_${crypto.randomUUID()}`,
    dataRoot: ctx.dataRoot,
    profile: ctx.profile,
    packageName: ctx.packageName,
    packageVersion: ctx.packageVersion,
    firstRecordedAt: existing?.firstRecordedAt ?? existing?.recordedAt ?? recordedAt,
    recordedAt,
    lastSeenVersion: ctx.packageVersion,
    previousVersion: oldVersion?.status === 'known' ? oldVersion.version : null,
    previousVersionStatus: oldVersion?.status ?? 'unknown',
    generation: (Number.isInteger(existing?.generation) ? existing.generation : 0) + 1,
    lastUpgradeId: journal?.journalId ?? null,
    lastSnapshotId: journal?.snapshotId ?? null,
    lastJournalId: journal?.journalId ?? null,
  };
}

function buildJournal(ctx, pre, migrations) {
  return {
    schemaVersion: UPGRADE_JOURNAL_SCHEMA_VERSION,
    journalId: `upg_${crypto.randomUUID()}`,
    state: UPGRADE_JOURNAL_STATES.PREPARED,
    createdAt: iso(ctx.nowMs),
    updatedAt: iso(ctx.nowMs),
    fromVersion: pre.oldVersion.status === 'known' ? pre.oldVersion.version : null,
    fromVersionStatus: pre.oldVersion.status,
    toVersion: ctx.packageVersion,
    dataRoot: ctx.dataRoot,
    profile: ctx.profile,
    previousMarker: pre.marker.status === 'ok' ? {
      lastSeenVersion: pre.marker.lastSeenVersion ?? pre.marker.value?.lastSeenVersion ?? null,
      generation: pre.marker.generation ?? pre.marker.value?.generation ?? null,
      installationId: pre.marker.installationId ?? pre.marker.value?.installationId ?? null,
    } : null,
    snapshotId: null,
    snapshotManifestSha256: null,
    steps: [
      { id: 'snapshot', kind: 'snapshot', status: 'pending' },
      ...migrations.map((migration) => ({ id: migration.id, kind: 'migration', status: 'pending' })),
      { id: 'verify', kind: 'verify', status: 'pending' },
      { id: 'marker', kind: 'marker', status: 'pending' },
    ],
    declaredChanges: migrations.flatMap((migration) => migration.declaredChanges),
    verify: null,
    postProjectionDigest: null,
    failure: null,
  };
}

function writeJournal(ctx, journal, options) {
  const atomicWrite = typeof options.atomicWrite === 'function' ? options.atomicWrite : defaultAtomicWrite;
  journal.updatedAt = iso(ctx.nowMs);
  atomicWrite(ctx.journalPath, `${JSON.stringify(journal, null, 2)}\n`);
}

function writeMarker(ctx, marker, options) {
  const atomicWrite = typeof options.atomicWrite === 'function' ? options.atomicWrite : defaultAtomicWrite;
  atomicWrite(ctx.markerPath, `${JSON.stringify(marker, null, 2)}\n`);
}

function setStep(journal, id, status) {
  const step = journal.steps.find((item) => item.id === id);
  if (step) step.status = status;
  return step;
}

function stepHasKind(journal, kind, statuses = null) {
  return journal.steps.some((step) => step.kind === kind && (!statuses || statuses.includes(step.status)));
}

function hasAttemptedMigration(journal) {
  return journal.verify != null || journal.steps.some((step) => step.kind === 'migration'
    && ['running', 'done', 'failed'].includes(step.status));
}

function migrationSpecsOf(options) {
  const migrations = normalizeMigrations(options.migrations);
  return {
    list: migrations,
    map: new Map(migrations.map((migration) => [migration.id, migration])),
  };
}

function baseResult(ctx, phase, pre, extra = {}) {
  return {
    ok: phase !== 'blocked' && phase !== 'failed',
    phase,
    changed: false,
    readOnly: false,
    display: DISPLAY[phase] ?? null,
    oldVersion: pre.oldVersion,
    newVersion: ctx.packageVersion,
    package: { name: ctx.packageName, version: ctx.packageVersion },
    profile: ctx.profile,
    dataRoot: ctx.dataRoot,
    preflight: pre,
    dataFilesModifiedByModule: false,
    ...extra,
  };
}

function blockedResult(ctx, pre, issue, extra = {}) {
  return baseResult(ctx, 'blocked', pre, {
    ok: false,
    error: { code: issue.code, message: issue.message ?? issue.code, retryable: issue.retryable !== false, step: issue.step ?? null },
    issues: [issue],
    ...extra,
  });
}

function failedResult(ctx, pre, issue, extra = {}) {
  return baseResult(ctx, 'failed', pre, {
    ok: false,
    error: { code: issue.code, message: issue.message ?? issue.code, retryable: issue.retryable !== false, step: issue.step ?? null },
    issues: [issue],
    ...extra,
  });
}

function acquireLock(ctx) {
  try { fs.mkdirSync(ctx.upgradeDir, { recursive: true }); }
  catch (error) { return { ok: false, code: 'upgrade-dir-unwritable', message: error?.message ? String(error.message) : 'upgrade-dir-unwritable' }; }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = fs.openSync(ctx.lockPath, 'wx');
      fs.writeFileSync(fd, `${JSON.stringify({ pid: process.pid, at: Date.now() })}\n`, 'utf8');
      fs.closeSync(fd);
      return {
        ok: true,
        release: () => { try { fs.unlinkSync(ctx.lockPath); } catch { /* best effort */ } },
      };
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') return { ok: false, code: 'upgrade-lock-failed', message: errorCode(error) ?? 'upgrade-lock-failed' };
      let owner = null;
      const info = realStat(ctx.lockPath);
      const raw = readJsonSafe(ctx.lockPath);
      if (raw.status === 'ok') owner = raw.value;
      let alive = false;
      if (Number.isInteger(owner?.pid)) {
        if (owner.pid === process.pid) alive = true;
        else {
          try { process.kill(owner.pid, 0); alive = true; }
          catch (killError) { alive = errorCode(killError) === 'EPERM'; }
        }
      }
      const stale = !alive || !info.exists || (Date.now() - (Number.isFinite(owner?.at) ? owner.at : info.mtimeMs ?? 0) > UPGRADE_LOCK_STALE_MS);
      if (!stale) return { ok: false, code: 'upgrade-in-progress', message: '另一个升级检查正在运行。' };
      try { fs.unlinkSync(ctx.lockPath); } catch { return { ok: false, code: 'upgrade-lock-stale-unlink-failed' }; }
    }
  }
  return { ok: false, code: 'upgrade-in-progress', message: '无法取得升级检查锁。' };
}

function continueJournal(ctx, options, pre, journal, specs, openDatabase, resumed) {
  // Case 1: verification already succeeded in a previous run. Only finish marker/journal.
  if (journal.verify?.ok === true && typeof journal.postProjectionDigest === 'string') {
    const verifiedSnapshot = journal.snapshotId ? loadSnapshotManifest(ctx, journal.snapshotId) : null;
    if (!verifiedSnapshot) {
      return blockedResult(ctx, pre, {
        code: 'snapshot-missing-needs-review', retryable: false, step: 'verify',
        message: '验证记录引用的快照缺失；不会仅凭旧记录完成升级。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
    }
    if (journal.snapshotManifestSha256 && verifiedSnapshot.manifestSha256 !== journal.snapshotManifestSha256) {
      return blockedResult(ctx, pre, {
        code: 'snapshot-manifest-mismatch', retryable: false, step: 'verify',
        message: '快照清单哈希与 journal 记录不一致；不会继续或覆盖数据。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
    }
    const externalFallback = new Map((verifiedSnapshot.manifest.components ?? [])
      .filter((component) => component.external === true && typeof component.sourcePath === 'string' && component.sourcePath)
      .map((component) => [component.id, component.sourcePath]));
    const currentComponents = buildCurrentComponents(ctx, options, openDatabase, externalFallback);
    const currentDigest = projectionDigestOf(currentComponents);
    if (currentDigest !== journal.postProjectionDigest) {
      const blocked = blockedResult(ctx, pre, {
        code: 'post-migration-state-changed', retryable: true, step: 'verify',
        message: '已验证后的数据又发生了变化；不会重复迁移，也不会覆盖当前数据。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
      try { journal.state = UPGRADE_JOURNAL_STATES.BLOCKED; journal.failure = { step: 'verify', code: 'post-migration-state-changed', retryable: true, at: iso(ctx.nowMs) }; writeJournal(ctx, journal, options); } catch { /* keep original result */ }
      return blocked;
    }
    return finishMarker(ctx, options, pre, journal, resumed, null);
  }

  let snapshot = null;
  if (journal.snapshotId) {
    snapshot = loadSnapshotManifest(ctx, journal.snapshotId);
    if (!snapshot) {
      if (hasAttemptedMigration(journal)) {
        return blockedResult(ctx, pre, {
          code: 'snapshot-missing-needs-review', retryable: false, step: 'snapshot',
          message: '升级快照缺失但已有迁移尝试记录；不会重新迁移或覆盖当前数据。',
        }, { journal: journalSummary({ status: 'ok', value: journal }) });
      }
      journal.snapshotId = null;
      journal.snapshotManifestSha256 = null;
    }
  }
  if (snapshot && journal.snapshotManifestSha256 && snapshot.manifestSha256 !== journal.snapshotManifestSha256) {
    return blockedResult(ctx, pre, {
      code: 'snapshot-manifest-mismatch', retryable: false, step: 'snapshot',
      message: '快照清单哈希与 journal 记录不一致；不会继续或覆盖数据。',
    }, { journal: journalSummary({ status: 'ok', value: journal }) });
  }
  if (!snapshot) {
    if (hasAttemptedMigration(journal)) {
      return blockedResult(ctx, pre, {
        code: 'snapshot-missing-needs-review', retryable: false, step: 'snapshot',
        message: '升级快照缺失但已有迁移尝试记录；不会重新迁移或覆盖当前数据。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
    }
    journal.state = UPGRADE_JOURNAL_STATES.SNAPSHOTTING;
    setStep(journal, 'snapshot', 'running');
    try { writeJournal(ctx, journal, options); }
    catch (error) { return failedResult(ctx, pre, { code: 'journal-write-failed', message: '无法写入升级 journal。' }, { detail: errorCode(error) }); }
    const taken = takeSnapshot(ctx, options, pre, openDatabase);
    if (!taken.ok) {
      journal.state = UPGRADE_JOURNAL_STATES.FAILED;
      setStep(journal, 'snapshot', 'failed');
      journal.failure = { step: 'snapshot', code: taken.code ?? 'snapshot-failed', detail: taken.detail ?? null, retryable: true, at: iso(ctx.nowMs) };
      try { writeJournal(ctx, journal, options); } catch { /* keep failure visible */ }
      return failedResult(ctx, pre, {
        code: taken.code ?? 'snapshot-failed', step: 'snapshot', retryable: true,
        message: '升级前快照失败；原数据未被本模块改动。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
    }
    snapshot = { manifest: taken.manifest, snapshotDir: taken.snapshotDir };
    journal.snapshotId = taken.snapshotId;
    journal.snapshotManifestSha256 = taken.manifestSha256;
    journal.state = UPGRADE_JOURNAL_STATES.SNAPSHOT_READY;
    setStep(journal, 'snapshot', 'done');
    try { writeJournal(ctx, journal, options); }
    catch (error) {
      return failedResult(ctx, pre, { code: 'journal-write-failed', message: '快照已完成但升级 journal 无法写入。' }, { snapshotId: taken.snapshotId, detail: errorCode(error) });
    }
  } else if (setStep(journal, 'snapshot', 'done')) {
    try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
  }

  // Pre-verify safety for interrupted migration attempts.
  const preVerify = reconcileWithManifest(ctx, options, snapshot.manifest, snapshot.snapshotDir, openDatabase, {
    declaredChanges: journal.declaredChanges,
    allowAuthChanges: false,
    allowAdded: false,
    snapshotId: journal.snapshotId,
  });
  if (!preVerify.ok && preVerify.summary.changedEntries === 0 && preVerify.summary.addedEntries === 0
    && preVerify.summary.missingEntries === 0 && preVerify.summary.unknownEntries === 0) {
    // Only unexpected auth/meta reasons; treat as blocked below.
  }
  const uncertainSteps = journal.steps.filter((step) => step.kind === 'migration' && ['running', 'failed'].includes(step.status));
  if (uncertainSteps.length > 0) {
    const noDataChanged = preVerify.summary.changedEntries === 0 && preVerify.summary.addedEntries === 0
      && preVerify.summary.missingEntries === 0 && preVerify.summary.unknownEntries === 0
      && preVerify.summary.authChanges === 0;
    const allIdempotent = uncertainSteps.every((step) => specs.map.get(step.id)?.idempotent === true);
    if (!noDataChanged && !allIdempotent) {
      journal.state = UPGRADE_JOURNAL_STATES.BLOCKED;
      journal.failure = {
        step: uncertainSteps[0].id, code: 'interrupted-migration-needs-review', retryable: false,
        at: iso(ctx.nowMs), message: '上次迁移中断且数据已发生变化；不会重放步骤，也不会用旧快照覆盖现状。',
      };
      try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
      return blockedResult(ctx, pre, {
        code: 'interrupted-migration-needs-review', retryable: false, step: uncertainSteps[0].id,
        message: '上次迁移中断且数据已发生变化；不会重放步骤，也不会用旧快照覆盖现状。',
      }, { journal: journalSummary({ status: 'ok', value: journal }), snapshotId: journal.snapshotId });
    }
    for (const step of uncertainSteps) step.status = 'pending';
    try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
  }
  if (!preVerify.ok) {
    const failure = {
      step: 'verify', code: 'unexpected-changes-needs-review', retryable: true,
      at: iso(ctx.nowMs), message: '升级前后核对发现未声明变化、缺失或授权变化；未写 marker。',
    };
    journal.state = UPGRADE_JOURNAL_STATES.BLOCKED;
    journal.failure = failure;
    try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
    return blockedResult(ctx, pre, {
      code: failure.code, retryable: true, step: 'verify', message: failure.message,
    }, {
      snapshotId: journal.snapshotId,
      reconcile: preVerify,
      journal: journalSummary({ status: 'ok', value: journal }),
    });
  }

  // Execute pending migration steps in order. A step's own changes must be declared.
  for (const step of journal.steps.filter((item) => item.kind === 'migration' && item.status === 'pending')) {
    const spec = specs.map.get(step.id);
    if (!spec) {
      journal.state = UPGRADE_JOURNAL_STATES.BLOCKED;
      journal.failure = { step: step.id, code: 'migration-step-unavailable', retryable: true, at: iso(ctx.nowMs) };
      try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
      return blockedResult(ctx, pre, {
        code: 'migration-step-unavailable', retryable: true, step: step.id,
        message: 'journal 中记录的迁移步骤在当前调用中不可用；未继续写入。',
      }, { journal: journalSummary({ status: 'ok', value: journal }) });
    }
    journal.state = UPGRADE_JOURNAL_STATES.MIGRATING;
    step.status = 'running';
    try { writeJournal(ctx, journal, options); }
    catch (error) { return failedResult(ctx, pre, { code: 'journal-write-failed', message: '无法写入升级 journal。' }, { detail: errorCode(error) }); }
    try {
      const outcome = spec.apply({
        dataRoot: ctx.dataRoot, snapshotId: journal.snapshotId,
        snapshotDir: snapshot.snapshotDir, oldVersion: pre.oldVersion,
        newVersion: ctx.packageVersion, package: { name: ctx.packageName, version: ctx.packageVersion },
        profile: ctx.profile, now: ctx.nowMs,
      });
      if (outcome && typeof outcome.then === 'function') throw Object.assign(new Error('async migration is not supported'), { code: 'async-migration-not-supported' });
      if (isRecord(outcome) && outcome.ok === false) throw Object.assign(new Error(outcome.message ?? outcome.code ?? 'migration-failed'), { code: outcome.code ?? 'migration-failed' });
    } catch (error) {
      step.status = 'failed';
      journal.state = UPGRADE_JOURNAL_STATES.FAILED;
      journal.failure = {
        step: step.id, code: errorCode(error) ?? 'migration-failed',
        message: error?.message ? String(error.message) : 'migration-failed', retryable: true, at: iso(ctx.nowMs),
      };
      try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
      return failedResult(ctx, pre, {
        code: journal.failure.code, step: step.id, retryable: true,
        message: '迁移步骤失败；快照保留，原数据未被本模块覆盖。',
      }, { journal: journalSummary({ status: 'ok', value: journal }), snapshotId: journal.snapshotId });
    }
    step.status = 'done';
    try { writeJournal(ctx, journal, options); } catch { /* the next verification will still fail closed if journal is stale */ }
  }

  // Verify and read back.
  setStep(journal, 'verify', 'running');
  journal.state = UPGRADE_JOURNAL_STATES.VERIFYING;
  try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
  const rec = reconcileWithManifest(ctx, options, snapshot.manifest, snapshot.snapshotDir, openDatabase, {
    declaredChanges: journal.declaredChanges,
    allowAuthChanges: false,
    allowAdded: false,
    snapshotId: journal.snapshotId,
  });
  journal.verify = verifySummary(rec);
  journal.postProjectionDigest = rec.projectionDigest;
  if (!rec.ok) {
    journal.state = UPGRADE_JOURNAL_STATES.BLOCKED;
    journal.failure = {
      step: 'verify', code: 'verification-failed', retryable: true, at: iso(ctx.nowMs),
      message: '升级后核对未通过；未写 marker，快照保留。',
    };
    setStep(journal, 'verify', 'failed');
    try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
    return blockedResult(ctx, pre, {
      code: 'verification-failed', retryable: true, step: 'verify',
      message: '升级后核对未通过；未写 marker，快照保留。',
    }, { snapshotId: journal.snapshotId, reconcile: rec, journal: journalSummary({ status: 'ok', value: journal }) });
  }
  setStep(journal, 'verify', 'done');
  journal.state = UPGRADE_JOURNAL_STATES.VERIFIED;
  try { writeJournal(ctx, journal, options); }
  catch (error) { return failedResult(ctx, pre, { code: 'journal-write-failed', message: '验证通过但 journal 无法写入；下次可从快照重试。' }, { snapshotId: journal.snapshotId, detail: errorCode(error) }); }
  return finishMarker(ctx, options, pre, journal, resumed, rec);
}

function finishMarker(ctx, options, pre, journal, resumed, rec) {
  const recordedMarkerVersion = pre.marker.status === 'ok'
    ? (pre.marker.lastSeenVersion ?? pre.marker.value?.lastSeenVersion ?? null)
    : null;
  const markerAlreadyCurrent = recordedMarkerVersion === ctx.packageVersion;
  setStep(journal, 'marker', 'running');
  try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
  if (!markerAlreadyCurrent) {
    const marker = buildMarker(ctx, options, pre.marker, pre.oldVersion, journal);
    try { writeMarker(ctx, marker, options); }
    catch (error) {
      journal.state = UPGRADE_JOURNAL_STATES.FAILED;
      setStep(journal, 'marker', 'failed');
      journal.failure = { step: 'marker', code: 'marker-write-failed', retryable: true, at: iso(ctx.nowMs) };
      try { writeJournal(ctx, journal, options); } catch { /* best effort */ }
      return failedResult(ctx, pre, {
        code: 'marker-write-failed', step: 'marker', retryable: true,
        message: '首次校验已通过，但安装标记无法写入；旧 marker 保留，下次启动可重试。',
      }, { snapshotId: journal.snapshotId, reconcile: rec ?? undefined, journal: journalSummary({ status: 'ok', value: journal }) });
    }
  }
  setStep(journal, 'marker', 'done');
  journal.state = UPGRADE_JOURNAL_STATES.COMPLETE;
  journal.completedAt = iso(ctx.nowMs);
  journal.updatedAt = iso(ctx.nowMs);
  try { writeJournal(ctx, journal, options); } catch { /* marker is current; next start will see verified/complete-pending */ }
  const markerRead = readMarker(ctx);
  const phase = resumed ? 'resumed' : (pre.oldVersion.status === 'known' ? 'upgraded' : 'adopted');
  return baseResult(ctx, phase, pre, {
    ok: true, changed: true,
    snapshotId: journal.snapshotId,
    snapshotPath: path.join(ctx.snapshotsDir, journal.snapshotId),
    journalId: journal.journalId,
    marker: markerSummary(markerRead),
    journal: journalSummary({ status: 'ok', value: journal }),
    reconcile: rec ?? undefined,
    legacyAdopted: pre.oldVersion.status === 'unknown',
    notes: pre.oldVersion.status === 'unknown'
      ? ['旧版本未知：旧版本没有持久化安装版本标记，本次只做结构快照与对账，未声称来自某个具体版本。']
      : [],
  });
}

function runStartupInternal(options = {}) {
  let lock = null;
  try {
    const first = preflight(options);
    if (first.phase === 'blocked') {
      return {
        ok: false, phase: 'blocked', changed: false, display: DISPLAY.blocked,
        error: { code: first.issues.find((issue) => issue.severity === 'error')?.code ?? 'preflight-blocked', retryable: true, step: null },
        issues: first.issues, oldVersion: first.oldVersion ?? null, preflight: first,
        dataFilesModifiedByModule: false, nextActions: first.nextActions,
      };
    }
    if (first.phase === 'unchanged') {
      return {
        ok: true, phase: 'unchanged', changed: false, readOnly: true,
        display: DISPLAY.unchanged, oldVersion: first.oldVersion,
        newVersion: first.package?.version ?? null, preflight: first,
        dataFilesModifiedByModule: false, notes: [],
      };
    }
    const ctx = buildContext(options);
    let specs;
    try { specs = migrationSpecsOf(options); }
    catch (error) {
      return {
        ok: false, phase: 'blocked', changed: false, display: DISPLAY.blocked,
        error: { code: 'invalid-migrations', retryable: false, step: null, message: error?.message ? String(error.message) : 'invalid-migrations' },
        issues: [{ code: 'invalid-migrations', severity: 'error', message: '迁移步骤定义无效。' }],
        oldVersion: first.oldVersion ?? null, preflight: first, dataFilesModifiedByModule: false,
      };
    }
    lock = acquireLock(ctx);
    if (!lock.ok) {
      return {
        ok: false, phase: 'blocked', changed: false, display: DISPLAY.blocked,
        error: { code: lock.code, retryable: true, step: null, message: lock.message ?? lock.code },
        issues: [{ code: lock.code, severity: 'error', message: lock.message ?? lock.code }],
        oldVersion: first.oldVersion ?? null, preflight: first, dataFilesModifiedByModule: false,
      };
    }
    const pre = preflight(options);
    if (pre.phase === 'blocked') {
      return {
        ok: false, phase: 'blocked', changed: false, display: DISPLAY.blocked,
        error: { code: pre.issues.find((issue) => issue.severity === 'error')?.code ?? 'preflight-blocked', retryable: true, step: null },
        issues: pre.issues, oldVersion: pre.oldVersion ?? null, preflight: pre,
        dataFilesModifiedByModule: false, nextActions: pre.nextActions,
      };
    }
    if (pre.phase === 'unchanged') {
      return {
        ok: true, phase: 'unchanged', changed: false, readOnly: true,
        display: DISPLAY.unchanged, oldVersion: pre.oldVersion,
        newVersion: pre.package?.version ?? null, preflight: pre,
        dataFilesModifiedByModule: false, notes: [],
      };
    }
    if (pre.phase === 'fresh') {
      const marker = buildMarker(ctx, options, pre.marker, pre.oldVersion, null);
      writeMarker(ctx, marker, options);
      return baseResult(ctx, 'fresh', pre, {
        ok: true, changed: true, marker: markerSummary(readMarker(ctx)),
        snapshotId: null, journalId: null, notes: [],
      });
    }
    // upgrade-pending or resume
    let journal = null;
    let resumed = false;
    if (pre.phase === 'resume') {
      const read = readJournal(ctx);
      if (read.status !== 'ok' || read.value.toVersion !== ctx.packageVersion || read.value.state === UPGRADE_JOURNAL_STATES.COMPLETE) {
        return blockedResult(ctx, pre, {
          code: 'journal-unavailable', retryable: true, step: null,
          message: '无法读取需要续跑的 journal；原数据未改动。',
        });
      }
      journal = read.value;
      resumed = true;
    } else {
      journal = buildJournal(ctx, pre, specs.list);
      try { writeJournal(ctx, journal, options); }
      catch (error) {
        return failedResult(ctx, pre, {
          code: 'journal-write-failed', message: '无法写入升级 journal；未开始迁移。',
        }, { detail: errorCode(error) });
      }
    }
    const openDatabase = typeof options.openDatabase === 'function'
      ? options.openDatabase
      : (filePath, dbOptions) => new DatabaseSync(filePath, dbOptions);
    const result = continueJournal(ctx, options, pre, journal, specs, openDatabase, resumed);
    return result;
  } catch (error) {
    return {
      ok: false, phase: 'failed', changed: false, display: DISPLAY.failed,
      error: { code: errorCode(error) ?? 'upgrade-unknown-error', retryable: true, step: null, message: error?.message ? String(error.message) : 'upgrade failed' },
      issues: [{ code: 'upgrade-unknown-error', severity: 'error', message: '升级检查内部错误；原数据未改动。' }],
      dataFilesModifiedByModule: false,
    };
  } finally {
    try { lock?.release?.(); } catch { /* best effort */ }
  }
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------

export function createUpgradeService(defaults = {}) {
  const base = isRecord(defaults) ? { ...defaults } : {};
  const merged = (options) => ({ ...base, ...(isRecord(options) ? options : {}) });
  const contextOf = (options) => buildContext(merged(options));
  const openDatabase = typeof base.openDatabase === 'function'
    ? base.openDatabase
    : (filePath, dbOptions) => new DatabaseSync(filePath, dbOptions);

  function snapshot(options = {}) {
    try {
      const opts = merged(options);
      const db = typeof opts.openDatabase === 'function' ? opts.openDatabase : openDatabase;
      const ctx = contextOf(opts);
      if (!ctx.packageVersion) return { ok: false, code: 'package-version-unavailable' };
      const pre = preflight(opts);
      const taken = takeSnapshot(ctx, opts, pre, db, typeof opts.snapshotId === 'string' ? opts.snapshotId : null);
      if (!taken.ok) return taken;
      return { ok: true, snapshotId: taken.snapshotId, snapshotPath: taken.snapshotDir, manifestPath: taken.manifestPath, manifest: taken.manifest };
    } catch (error) {
      return { ok: false, code: errorCode(error) ?? 'snapshot-failed', message: error?.message ? String(error.message) : 'snapshot-failed' };
    }
  }

  function reconcile(options = {}) {
    try {
      const opts = merged(options);
      const db = typeof opts.openDatabase === 'function' ? opts.openDatabase : openDatabase;
      const ctx = contextOf(opts);
      const snapshotId = typeof opts.snapshotId === 'string' && opts.snapshotId
        ? opts.snapshotId
        : (listSnapshots(ctx)[0]?.snapshotId ?? null);
      if (!snapshotId) return { ok: false, code: 'snapshot-not-found' };
      const loaded = loadSnapshotManifest(ctx, snapshotId);
      if (!loaded) return { ok: false, code: 'snapshot-not-found' };
      return reconcileWithManifest(ctx, opts, loaded.manifest, loaded.snapshotDir, db, {
        snapshotId,
        declaredChanges: Array.isArray(opts.declaredChanges) ? normalizeDeclaredChanges(opts.declaredChanges) : undefined,
        allowAuthChanges: opts.allowAuthChanges === true,
        allowAdded: opts.allowAdded === true,
      });
    } catch (error) {
      return { ok: false, code: errorCode(error) ?? 'reconcile-failed', message: error?.message ? String(error.message) : 'reconcile-failed' };
    }
  }

  function runStartup(options = {}) {
    const opts = merged(options);
    if (typeof opts.openDatabase !== 'function') opts.openDatabase = openDatabase;
    return runStartupInternal(opts);
  }

  function status(options = {}) {
    try {
      const opts = merged(options);
      const ctx = contextOf(opts);
      const pre = preflight(opts);
      return {
        ok: true, service: 'soulheart-upgrade',
        schemaVersion: UPGRADE_SERVICE_SCHEMA_VERSION,
        readOnly: true,
        phase: pre.phase,
        package: pre.package ?? null,
        oldVersion: pre.oldVersion ?? null,
        preflight: pre,
        marker: pre.marker,
        journal: pre.journal,
        snapshots: listSnapshots(ctx),
        notes: [
          '本模块只评估升级，不改写业务数据；恢复快照不会自动进行。',
          '未声明的变化、缺失和授权元数据变化不会被报告为已迁移。',
        ],
      };
    } catch (error) {
      return { ok: false, code: errorCode(error) ?? 'status-failed', message: error?.message ? String(error.message) : 'status-failed', readOnly: true };
    }
  }

  return {
    service: 'soulheart-upgrade',
    schemaVersion: UPGRADE_SERVICE_SCHEMA_VERSION,
    preflight: (options = {}) => preflight(merged(options)),
    snapshot,
    reconcile,
    runStartup,
    status,
    listSnapshots: (options = {}) => listSnapshots(contextOf(merged(options))),
    paths: (options = {}) => {
      const ctx = contextOf(merged(options));
      return {
        dataRoot: ctx.dataRoot, settingsPath: ctx.settingsPath,
        markerPath: ctx.markerPath, journalPath: ctx.journalPath,
        snapshotsDir: ctx.snapshotsDir, lockPath: ctx.lockPath,
        profile: ctx.profile,
      };
    },
    dataLayout: () => DATA_COMPONENTS.map((component) => ({
      id: component.id, group: component.group, kind: component.kind,
      relativePath: component.relativePath, external: component.external === true,
    })),
  };
}

export default createUpgradeService;
