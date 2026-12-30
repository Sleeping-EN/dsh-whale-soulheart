import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseStateText, validateStateObject } from '../core/state.js';
import { buildReadiness, collectRuntimeInfo, detectDshVersions } from '../core/readiness.js';
import { buildHostCompatibility } from '../core/host-compatibility.js';
import { RHYTHM_SCHEMA, parseJsonText } from '../../protocol/validate-rhythm.mjs';
import {
  writeStateAtomically, writeStateTextAtomically, writeStateTextAtomicallyForRollback,
  removeStateFileForRollback, contentRevision,
} from './state-file.js';
import { setSourcePath, clearSourcePath, readSettings, resetSettings as resetSettingsFile } from './settings-store.js';

const MAX_IMPORT_BYTES = 1024 * 1024;
const knownFields = new Set(Object.keys(RHYTHM_SCHEMA.properties ?? {}));

function localDate(date) {
  const value = date ?? new Date();
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function unchangedSource(source) {
  return { path: source.path, displayPath: source.displayPath, basis: source.basis };
}

function validAbsolutePath(value) {
  return typeof value === 'string' && value.trim().length > 0 && path.isAbsolute(value.trim());
}

function samePath(left, right) {
  const key = (value) => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return key(left) === key(right);
}

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

async function verifyWrittenRevision(filePath, expectedRevision, readFile) {
  try {
    const text = await readFile(filePath, 'utf8');
    if (contentRevision(text) !== expectedRevision) return { ok: false, code: 'verify-failed' };
    const parsed = parseStateText(text);
    return parsed.status === 'ok' ? { ok: true, text, parsed } : { ok: false, code: 'verify-failed' };
  } catch {
    return { ok: false, code: 'verify-failed' };
  }
}

async function verifyRollbackState(filePath, originalState, originalRevision, readFile) {
  if (originalState === 'missing') {
    try {
      await readFile(filePath, 'utf8');
      return false;
    } catch (error) {
      return error?.code === 'ENOENT';
    }
  }
  try {
    return contentRevision(await readFile(filePath, 'utf8')) === originalRevision;
  } catch {
    return false;
  }
}

async function rollbackAfterVerificationFailure({ filePath, written, readFile, now, rollbackOps = {} }) {
  const base = { restored: false, rollbackWritten: false, rollbackVerified: false };
  if (!written.backupPath) {
    try {
      // The source was missing before the write. Roll "missing" back by
      // quarantining and inspecting only the file this write created.
      const removed = await removeStateFileForRollback(filePath, written.revision, { ops: rollbackOps });
      const removalMeta = {
        ...(removed.quarantinePath ? { quarantinePath: removed.quarantinePath } : {}),
        ...(removed.cleanupPending ? { cleanupPending: true } : {}),
        ...(removed.externalFileRestored ? { externalFileRestored: true } : {}),
        ...(removed.detail ? { rollbackDetail: removed.detail } : {}),
      };
      if (!removed.ok) {
        const reason = removed.code === 'revision-conflict' ? 'concurrent-change' : removed.code;
        return { ...base, originalState: 'missing', reason, ...removalMeta };
      }
      const verified = await verifyRollbackState(filePath, 'missing', null, readFile);
      if (!verified) {
        return {
          ...base, rollbackWritten: true, rollbackVerified: false,
          originalState: 'missing', reason: 'rollback-verify-failed', ...removalMeta,
        };
      }
      return {
        ...base, restored: true, rollbackWritten: true, rollbackVerified: true, originalState: 'missing',
        ...removalMeta,
      };
    } catch (error) {
      return {
        ...base, originalState: 'missing', reason: 'rollback-failed',
        rollbackDetail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
      };
    }
  }
  try {
    const backupText = await readFile(written.backupPath, 'utf8');
    const currentText = await readFile(filePath, 'utf8');
    if (contentRevision(currentText) !== written.revision) {
      // A newer concurrent write exists. Never clobber it with our rollback.
      return { ...base, originalState: 'file', reason: 'concurrent-change' };
    }
    const originalRevision = contentRevision(backupText);
    // The pre-write text can be invalid JSON when restoring a backup over a
    // damaged source. It is still the exact byte-for-byte state to preserve.
    const rollback = await writeStateTextAtomicallyForRollback(filePath, backupText, {
      expectedRevision: written.revision, now: () => now().getTime(),
    });
    if (!rollback.ok) {
      const reason = rollback.code === 'revision-conflict' ? 'concurrent-change' : rollback.code;
      return {
        ...base, originalState: 'file', reason,
        ...(rollback.detail ? { rollbackDetail: rollback.detail } : {}),
      };
    }
    const verified = await verifyRollbackState(filePath, 'file', originalRevision, readFile);
    if (!verified) {
      return {
        ...base, rollbackWritten: true, rollbackVerified: false,
        originalState: 'file', reason: 'rollback-verify-failed',
      };
    }
    return {
      ...base, restored: true, rollbackWritten: true, rollbackVerified: true, originalState: 'file',
    };
  } catch (error) {
    return {
      ...base, originalState: 'file', reason: 'rollback-failed',
      rollbackDetail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    };
  }
}

/**
 * User-initiated mutations for the local state adapter. Dashboard RPC methods
 * require an explicit confirm boolean. Agent-facing apply/undo reuses the
 * controlled methods here only after the native Host approval service grants
 * `allowed-once` (see setup-plan-service.js). Reads and writes remain separate.
 */
export function createDataService({
  ctx,
  packageRoot = null,
  packageMetadata = null,
  env = process.env,
  now = () => new Date(),
  settingsPath,
  stateService,
  readFile = fsp.readFile,
  stat = fsp.stat,
  readdir = fsp.readdir,
  rollbackOps = {},
} = {}) {
  if (!stateService) throw new Error('createDataService requires stateService');

  function proposedStatePath(stateSnapshot) {
    if (stateSnapshot?.state?.source?.path) return stateSnapshot.state.source.path;
    try {
      const directory = ctx?.get?.('workingDirectory')?.defaultDirectory;
      if (typeof directory === 'string' && directory.trim()) {
        return path.join(path.resolve(directory), 'rhythm.json');
      }
    } catch {
      // The host may not expose a working directory in a standalone test.
    }
    if (typeof packageRoot === 'string' && packageRoot.trim()) {
      return path.resolve(packageRoot, '..', 'rhythm.json');
    }
    return null;
  }

  async function snapshot() {
    const stateSnapshot = await stateService.snapshot();
    const hostVersions = detectDshVersions({
      getService: (name) => { try { return ctx?.get?.(name); } catch { return undefined; } },
    });
    const runtime = collectRuntimeInfo({ env, hostVersions });
    const readiness = buildReadiness({
      version: packageMetadata?.version ?? null,
      engines: packageMetadata?.engines ?? {},
      peerDependencies: packageMetadata?.peerDependencies,
      runtime,
      state: stateSnapshot.state,
      modes: { document: true, plugin: true },
      suggestedPath: proposedStatePath(stateSnapshot),
      now,
    });
    let compatibilityMatrix = null;
    let matrixError = null;
    try {
      const matrixPath = packageRoot ? path.join(packageRoot, 'maintenance', 'dsh-compatibility-matrix.json') : null;
      if (!matrixPath) matrixError = 'package-root-unavailable';
      else compatibilityMatrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    } catch (error) {
      matrixError = error?.code === 'ENOENT' ? 'metadata-not-found' : 'metadata-unreadable';
    }
    let compatibilityNowMs = Date.now();
    try {
      const observedNow = typeof now === 'function' ? now() : now;
      compatibilityNowMs = observedNow instanceof Date
        ? observedNow.getTime() : (Number.isFinite(observedNow) ? observedNow : Date.now());
    } catch { compatibilityNowMs = Date.now(); }
    const hostCompatibility = buildHostCompatibility({
      runtime,
      packageVersion: packageMetadata?.version ?? null,
      enginesDsh: packageMetadata?.engines?.dsh ?? null,
      matrix: compatibilityMatrix,
      matrixError,
      now: compatibilityNowMs,
    });
    return { ...stateSnapshot, readiness, hostCompatibility };
  }

  async function snapshotAfterChange() {
    return await snapshot();
  }

  async function selectSource({ path: rawPath, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    const absolute = path.resolve(rawPath.trim());
    let info;
    try {
      info = await stat(absolute);
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return failure('file-not-found');
      return failure('unreadable', { detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN' });
    }
    if (info.isFile?.() === false) return failure('not-a-file');
    const saved = await setSourcePath(settingsPath, absolute, { now });
    if (!saved.ok) return failure('settings-write-failed', { detail: saved.code });
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  async function clearSource({ confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    const cleared = await clearSourcePath(settingsPath, { now });
    if (!cleared.ok) return failure('settings-write-failed', { detail: cleared.code });
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  async function resetSettings({ confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    const reset = await resetSettingsFile(settingsPath, { now });
    if (!reset.ok) return failure('settings-write-failed', { detail: reset.code });
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  function starterState(input = {}) {
    const date = input.date ?? localDate(now());
    return {
      schema_version: 1,
      date,
      sleep_at: input.sleep_at ?? '23:00',
      wake_at: input.wake_at ?? '07:00',
      last_speak: input.last_speak ?? now().toISOString(),
    };
  }

  async function statTarget(absolute) {
    try {
      const info = await stat(absolute);
      return { exists: true, info };
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { exists: false };
      return { exists: true, error };
    }
  }

  async function previewInitialize({ path: rawPath, date, sleep_at, wake_at, last_speak } = {}) {
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    const absolute = path.resolve(rawPath.trim());
    const target = await statTarget(absolute);
    if (target.error) return failure('unreadable', { detail: typeof target.error.code === 'string' ? target.error.code : 'UNKNOWN' });
    if (target.exists) return failure('target-exists');
    const next = starterState({ date, sleep_at, wake_at, last_speak });
    const check = validateStateObject(next);
    if (!check.ok) return failure('invalid-state', { issues: check.issues });
    return { ok: true, path: absolute, next };
  }

  async function initialize({ path: rawPath, confirm, date, sleep_at, wake_at, last_speak } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    const proposal = await previewInitialize({ path: rawPath, date, sleep_at, wake_at, last_speak });
    if (!proposal.ok) return proposal;
    const absolute = proposal.path;

    const written = await writeStateAtomically(absolute, proposal.next, { expectedRevision: null, now: () => now().getTime() });
    if (!written.ok) return failure(written.code, written);

    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) return failure('verify-failed', { path: absolute, fileCreated: true, revision: written.revision });

    const selected = await setSourcePath(settingsPath, absolute, { now });
    if (!selected.ok) {
      return failure('settings-write-failed', { detail: selected.code, fileCreated: true, path: absolute });
    }
    return { ok: true, snapshot: await snapshotAfterChange(), created: absolute };
  }

  async function undoInitialize({ path: rawPath, expectedRevision, previousSource = null, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) return failure('revision-required');
    const absolute = path.resolve(rawPath.trim());
    const before = await stateService.snapshot();
    if (before.state.status !== 'ok') return failure('state-not-initialized');
    if (before.state.revision !== expectedRevision) return failure('revision-conflict');
    if (!before.state.source?.path || !samePath(before.state.source.path, absolute)) return failure('source-changed');

    const removed = await removeStateFileForRollback(absolute, expectedRevision);
    if (!removed.ok) return removed;

    const loaded = await readSettings(settingsPath);
    if (loaded.status === 'ok'
      && typeof loaded.settings?.sourcePath === 'string'
      && samePath(loaded.settings.sourcePath, absolute)) {
      const restoredSource = previousSource?.basis === 'configured' && typeof previousSource.path === 'string'
        ? await setSourcePath(settingsPath, previousSource.path, { now })
        : await clearSourcePath(settingsPath, { now });
      if (!restoredSource.ok) {
        return failure('settings-write-failed', {
          detail: restoredSource.code, fileRemoved: true,
          ...(removed.cleanupPending ? { cleanupPending: true, quarantinePath: removed.quarantinePath } : {}),
        });
      }
    }
    const after = await snapshot();
    if (after.state.status === 'ok') {
      return failure('undo-verify-failed', {
        ...(removed.cleanupPending ? { cleanupPending: true, quarantinePath: removed.quarantinePath } : {}),
      });
    }
    return {
      ok: true, snapshot: after,
      ...(removed.cleanupPending ? { cleanupPending: true, quarantinePath: removed.quarantinePath } : {}),
    };
  }

  async function readRawEditableState() {
    const state = await stateService.readState();
    if (state.status !== 'ok') return failure('state-not-ready', { stateStatus: state.status });
    let text;
    try {
      text = await readFile(state.source.path, 'utf8');
    } catch {
      return failure('unreadable');
    }
    let document;
    try {
      document = parseJsonText(text);
    } catch {
      return failure('invalid-json');
    }
    const validation = validateStateObject(document);
    if (!validation.ok) {
      return failure(validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-shape', { issues: validation.issues });
    }
    return { ok: true, state, document, revision: contentRevision(text) };
  }

  function nextScheduleDocument(document, { sleep_at, wake_at } = {}) {
    if (sleep_at === undefined && wake_at === undefined) return failure('no-change');
    const next = { ...document };
    if (sleep_at !== undefined) next.sleep_at = sleep_at;
    if (wake_at !== undefined) next.wake_at = wake_at;
    if (next.sleep_at === document.sleep_at && next.wake_at === document.wake_at) return failure('no-change');
    const validation = validateStateObject(next);
    if (!validation.ok) {
      return failure(validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-state', { issues: validation.issues });
    }
    return {
      ok: true, next,
      before: { sleep_at: document.sleep_at, wake_at: document.wake_at },
      after: { sleep_at: next.sleep_at, wake_at: next.wake_at },
    };
  }

  async function previewSchedule({ sleep_at, wake_at } = {}) {
    const current = await readRawEditableState();
    if (!current.ok) return current;
    const proposed = nextScheduleDocument(current.document, { sleep_at, wake_at });
    if (!proposed.ok) return proposed;
    return {
      ok: true, path: current.state.source.path, revision: current.revision,
      before: proposed.before, after: proposed.after,
    };
  }

  async function applySchedule({ path: rawPath, expectedRevision, sleep_at, wake_at, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) return failure('revision-required');
    const absolute = path.resolve(rawPath.trim());
    const current = await readRawEditableState();
    if (!current.ok) return current;
    if (!samePath(current.state.source.path, absolute)) return failure('source-changed');
    if (current.revision !== expectedRevision) return failure('revision-conflict');
    const proposed = nextScheduleDocument(current.document, { sleep_at, wake_at });
    if (!proposed.ok) return proposed;
    const written = await writeStateAtomically(absolute, proposed.next, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: absolute, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', {
        ...rollback, backupPath: written.backupPath, revision: written.revision,
      });
    }
    return {
      ok: true, snapshot: await snapshotAfterChange(),
      backupName: written.backupPath ? path.basename(written.backupPath) : null,
      revision: written.revision,
    };
  }

  async function undoSchedule({ path: rawPath, expectedRevision, backupName, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) return failure('revision-required');
    if (typeof backupName !== 'string' || path.basename(backupName) !== backupName) return failure('invalid-backup-name');
    const absolute = path.resolve(rawPath.trim());
    const current = await readRawEditableState();
    if (!current.ok) return current;
    if (!samePath(current.state.source.path, absolute)) return failure('source-changed');
    if (current.revision !== expectedRevision) return failure('revision-conflict');
    const base = path.basename(absolute);
    if (!backupName.startsWith(`${base}.bak-`)) return failure('invalid-backup-name');
    let backupText;
    try {
      backupText = await readFile(path.join(path.dirname(absolute), backupName), 'utf8');
    } catch {
      return failure('backup-not-found');
    }
    let backupDocument;
    try {
      backupDocument = parseJsonText(backupText);
    } catch {
      return failure('invalid-json');
    }
    const backupValidation = validateStateObject(backupDocument);
    if (!backupValidation.ok) return failure('invalid-state', { issues: backupValidation.issues });
    const written = await writeStateTextAtomically(absolute, backupText, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: absolute, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', {
        ...rollback, backupPath: written.backupPath, revision: written.revision,
      });
    }
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  function dailyFields(document) {
    return {
      today_plan: typeof document.today_plan === 'string' ? document.today_plan : '',
      pending: Array.isArray(document.pending) ? [...document.pending] : [],
    };
  }

  function nextDailyDocument(document, { today_plan, pending } = {}) {
    if (today_plan === undefined && pending === undefined) return failure('no-change');
    const next = { ...document };
    if (today_plan !== undefined) next.today_plan = today_plan;
    if (pending !== undefined) next.pending = pending;
    const validation = validateStateObject(next);
    if (!validation.ok) {
      return failure(validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-state', { issues: validation.issues });
    }
    const before = dailyFields(document);
    const after = dailyFields(next);
    if (JSON.stringify(before) === JSON.stringify(after)) return failure('no-change');
    return { ok: true, next, before, after };
  }

  async function previewDailyPlan({ today_plan, pending } = {}) {
    const current = await readRawEditableState();
    if (!current.ok) return current;
    const proposed = nextDailyDocument(current.document, { today_plan, pending });
    if (!proposed.ok) return proposed;
    return {
      ok: true, path: current.state.source.path, revision: current.revision,
      before: proposed.before, after: proposed.after,
    };
  }

  async function applyDailyPlan({ path: rawPath, expectedRevision, today_plan, pending, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) return failure('revision-required');
    const absolute = path.resolve(rawPath.trim());
    const current = await readRawEditableState();
    if (!current.ok) return current;
    if (!samePath(current.state.source.path, absolute)) return failure('source-changed');
    if (current.revision !== expectedRevision) return failure('revision-conflict');
    const proposed = nextDailyDocument(current.document, { today_plan, pending });
    if (!proposed.ok) return proposed;
    const written = await writeStateAtomically(absolute, proposed.next, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: absolute, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', {
        ...rollback, backupPath: written.backupPath, revision: written.revision,
      });
    }
    return {
      ok: true, snapshot: await snapshotAfterChange(),
      backupName: written.backupPath ? path.basename(written.backupPath) : null,
      revision: written.revision,
    };
  }

  async function undoDailyPlan({ path: rawPath, expectedRevision, backupName, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) return failure('revision-required');
    if (typeof backupName !== 'string' || path.basename(backupName) !== backupName) return failure('invalid-backup-name');
    const absolute = path.resolve(rawPath.trim());
    const current = await readRawEditableState();
    if (!current.ok) return current;
    if (!samePath(current.state.source.path, absolute)) return failure('source-changed');
    if (current.revision !== expectedRevision) return failure('revision-conflict');
    const base = path.basename(absolute);
    if (!backupName.startsWith(`${base}.bak-`)) return failure('invalid-backup-name');
    let backupText;
    try {
      backupText = await readFile(path.join(path.dirname(absolute), backupName), 'utf8');
    } catch {
      return failure('backup-not-found');
    }
    let backupDocument;
    try {
      backupDocument = parseJsonText(backupText);
    } catch {
      return failure('invalid-json');
    }
    const backupValidation = validateStateObject(backupDocument);
    if (!backupValidation.ok) return failure('invalid-state', { issues: backupValidation.issues });
    const written = await writeStateTextAtomically(absolute, backupText, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: absolute, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', {
        ...rollback, backupPath: written.backupPath, revision: written.revision,
      });
    }
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  async function importState({ path: rawPath, text, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (!validAbsolutePath(rawPath)) return failure('absolute-path-required');
    if (typeof text !== 'string') return failure('import-text-required');
    if (Buffer.byteLength(text, 'utf8') > MAX_IMPORT_BYTES) return failure('import-too-large');

    let document;
    try {
      document = parseJsonText(text);
    } catch {
      return failure('invalid-json');
    }
    const validation = validateStateObject(document);
    if (!validation.ok) return failure(validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-shape', { issues: validation.issues });

    const absolute = path.resolve(rawPath.trim());
    const target = await statTarget(absolute);
    if (target.error) return failure('unreadable');
    if (target.exists) return failure('target-exists');
    const written = await writeStateAtomically(absolute, document, { expectedRevision: null, now: () => now().getTime() });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(absolute, written.revision, readFile);
    if (!verified.ok) return failure('verify-failed', { path: absolute, fileCreated: true, revision: written.revision });
    const selected = await setSourcePath(settingsPath, absolute, { now });
    if (!selected.ok) return failure('settings-write-failed', { fileCreated: true, path: absolute });
    return { ok: true, snapshot: await snapshotAfterChange(), imported: absolute };
  }

  async function migrationDocument() {
    const state = await stateService.readState();
    if (state.status !== 'ok') {
      return { ok: false, state, status: state.status, issues: state.issues ?? [] };
    }
    let text;
    try {
      text = await readFile(state.source.path, 'utf8');
    } catch {
      return { ok: false, state, status: 'unreadable' };
    }
    let document;
    try {
      document = parseJsonText(text);
    } catch {
      return { ok: false, state, status: 'invalid-json' };
    }
    return { ok: true, state, text, document, revision: contentRevision(text) };
  }

  function unknownFields(document) {
    return Object.keys(document).filter((field) => !knownFields.has(field)).sort();
  }

  async function previewMigration() {
    const current = await migrationDocument();
    if (!current.ok) {
      return { ok: true, status: 'blocked', reason: current.status, issues: current.issues ?? [] };
    }
    const fields = unknownFields(current.document);
    if (Object.hasOwn(current.document, 'schema_version')) {
      return { ok: true, status: 'not-needed', revision: current.revision, preservedUnknownFields: fields };
    }
    return {
      ok: true,
      status: 'ready',
      revision: current.revision,
      changes: [{ path: 'schema_version', kind: 'add', to: 1 }],
      preservedUnknownFields: fields,
      summary: { legacyUnversioned: true, targetSchemaVersion: 1, preservedFieldCount: fields.length },
    };
  }

  async function migrate({ expectedRevision, confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (typeof expectedRevision !== 'string' || expectedRevision.length === 0) {
      return failure('revision-required');
    }
    const current = await migrationDocument();
    if (!current.ok) return failure('migration-blocked', { detail: current.status });
    if (Object.hasOwn(current.document, 'schema_version')) return failure('nothing-to-migrate');
    if (current.revision !== expectedRevision) {
      return failure('revision-conflict', { currentRevision: current.revision });
    }
    const next = { schema_version: 1, ...current.document };
    const validation = validateStateObject(next);
    if (!validation.ok) return failure('invalid-shape', { issues: validation.issues });
    const written = await writeStateAtomically(current.state.source.path, next, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(current.state.source.path, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: current.state.source.path, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', { ...rollback, backupPath: written.backupPath });
    }
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  async function listBackups() {
    const state = (await stateService.readState());
    if (!state.source) return { ok: true, backups: [] };
    const directory = path.dirname(state.source.path);
    const base = path.basename(state.source.path);
    let names;
    try {
      names = await readdir(directory);
    } catch {
      return { ok: false, code: 'read-failed' };
    }
    const backups = [];
    for (const name of names) {
      if (!name.startsWith(`${base}.bak-`)) continue;
      try {
        const info = await stat(path.join(directory, name));
        backups.push({ name, size: info.size, mtimeMs: info.mtimeMs });
      } catch {
        // A backup may disappear between readdir and stat; skip it.
      }
    }
    backups.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return { ok: true, backups };
  }

  async function restoreBackup({ name, confirm, expectedRevision } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    if (expectedRevision !== null && (typeof expectedRevision !== 'string' || expectedRevision.length === 0)) {
      return failure('revision-required');
    }
    if (typeof name !== 'string' || path.basename(name) !== name) return failure('invalid-backup-name');
    const state = await stateService.readState();
    if (!state.source) return failure('no-source');
    const base = path.basename(state.source.path);
    if (!name.startsWith(`${base}.bak-`)) return failure('invalid-backup-name');
    const directory = path.dirname(state.source.path);
    const backupPath = path.join(directory, name);
    let backupText;
    try {
      backupText = await readFile(backupPath, 'utf8');
    } catch {
      return failure('backup-not-found');
    }
    let backupDocument;
    try {
      backupDocument = parseJsonText(backupText);
    } catch {
      return failure('invalid-json');
    }
    const validation = validateStateObject(backupDocument);
    if (!validation.ok) return failure('invalid-state', { issues: validation.issues });
    const written = await writeStateTextAtomically(state.source.path, backupText, {
      expectedRevision, now: () => now().getTime(),
    });
    if (!written.ok) return failure(written.code, written);
    const verified = await verifyWrittenRevision(state.source.path, written.revision, readFile);
    if (!verified.ok) {
      const rollback = await rollbackAfterVerificationFailure({
        filePath: state.source.path, written, readFile, now, rollbackOps,
      });
      return failure('verify-failed', {
        ...rollback, backupPath: written.backupPath, revision: written.revision,
      });
    }
    return { ok: true, snapshot: await snapshotAfterChange() };
  }

  return {
    snapshot,
    selectSource,
    clearSource,
    resetSettings,
    previewInitialize,
    initialize,
    undoInitialize,
    previewSchedule,
    applySchedule,
    undoSchedule,
    previewDailyPlan,
    applyDailyPlan,
    undoDailyPlan,
    importState,
    previewMigration,
    migrate,
    listBackups,
    restoreBackup,
  };
}
