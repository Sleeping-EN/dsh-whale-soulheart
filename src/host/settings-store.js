import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { parseJsonText } from '../../protocol/validate-rhythm.mjs';
import { withStateFileLock } from './state-file.js';

export const SETTINGS_SCHEMA_VERSION = 1;

/**
 * Soulheart's own adapter settings, separate from the user's rhythm.json and
 * from DSH's profile patch. It stores only a source path and no state content.
 */
export function defaultSettingsPath({ env = process.env, home = os.homedir() } = {}) {
  const explicit = typeof env.SOULHEART_CONFIG_FILE === 'string' ? env.SOULHEART_CONFIG_FILE.trim() : '';
  if (explicit) return path.resolve(explicit);
  const dshHome = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()
    ? env.DSH_HOME.trim()
    : path.join(home, '.dsh');
  return path.join(dshHome, 'soulheart', 'config.json');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateSettings(value) {
  if (!isPlainObject(value)) return { ok: false, code: 'not-object' };
  if (Object.hasOwn(value, 'schemaVersion') && value.schemaVersion !== SETTINGS_SCHEMA_VERSION) {
    return { ok: false, code: 'incompatible-version' };
  }
  if (Object.hasOwn(value, 'sourcePath')
    && (typeof value.sourcePath !== 'string' || value.sourcePath.trim().length === 0)) {
    return { ok: false, code: 'invalid-source-path' };
  }
  return { ok: true };
}

export async function readSettings(filePath, { readFile = fsp.readFile } = {}) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    return error?.code === 'ENOENT'
      ? { status: 'missing', settings: null }
      : { status: 'unreadable', settings: null, code: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
  }

  let parsed;
  try {
    parsed = parseJsonText(text);
  } catch {
    return { status: 'invalid', settings: null, code: 'invalid-json' };
  }
  const validation = validateSettings(parsed);
  if (!validation.ok) return { status: 'invalid', settings: null, code: validation.code };
  return { status: 'ok', settings: parsed };
}

async function writeSettingsAtomic(filePath, settings, { fsOps = {}, now = () => new Date(), random = () => randomBytes(4).toString('hex') } = {}) {
  const ops = { mkdir: fsp.mkdir, open: fsp.open, rename: fsp.rename, unlink: fsp.unlink, ...fsOps };
  const target = path.resolve(filePath);
  const directory = path.dirname(target);
  const temp = path.join(directory, `.${path.basename(target)}.tmp-${process.pid}-${random()}`);
  const text = `${JSON.stringify(settings, null, 2)}\n`;
  let created = false;
  let handle;
  try {
    await ops.mkdir(directory, { recursive: true });
    handle = await ops.open(temp, 'wx');
    created = true;
    await handle.writeFile(text, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    await ops.rename(temp, target);
    created = false;
    return { ok: true, bytesWritten: Buffer.byteLength(text) };
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    if (created) await ops.unlink(temp).catch(() => {});
    return { ok: false, code: typeof error?.code === 'string' ? error.code : 'UNKNOWN' };
  }
}

/**
 * Update the settings object without rewriting the user's state file. If an
 * existing settings file is invalid, refuse to overwrite it.
 */
export async function updateSettings(filePath, mutate, options = {}) {
  return withStateFileLock(filePath, async () => {
    const loaded = await readSettings(filePath, options);
    if (loaded.status === 'unreadable') return { ok: false, code: 'settings-unreadable' };
    if (loaded.status === 'invalid') return { ok: false, code: 'settings-invalid', detail: loaded.code };
    const current = loaded.status === 'ok' ? loaded.settings : { schemaVersion: SETTINGS_SCHEMA_VERSION };
    let next;
    try {
      next = mutate(structuredClone(current), options);
    } catch {
      return { ok: false, code: 'settings-update-failed' };
    }
    const validation = validateSettings(next);
    if (!validation.ok) return { ok: false, code: 'invalid-settings', detail: validation.code };
    return writeSettingsAtomic(filePath, next, options);
  });
}

export async function setSourcePath(filePath, sourcePath, options = {}) {
  if (typeof sourcePath !== 'string' || sourcePath.trim().length === 0) {
    return { ok: false, code: 'invalid-source-path' };
  }
  const absolute = path.resolve(sourcePath.trim());
  return updateSettings(filePath, (current) => ({
    ...current,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    sourcePath: absolute,
    sourceSelectedAt: (options.now ?? (() => new Date()))().toISOString(),
  }), options);
}

export async function clearSourcePath(filePath, options = {}) {
  return updateSettings(filePath, (current) => {
    const { sourcePath: _sourcePath, sourceSelectedAt: _sourceSelectedAt, ...rest } = current;
    return { ...rest, schemaVersion: SETTINGS_SCHEMA_VERSION };
  }, options);
}

/** Explicit user-confirmed recovery for an invalid/unreadable settings file. */
export async function resetSettings(filePath, options = {}) {
  return withStateFileLock(filePath, () => writeSettingsAtomic(
    filePath,
    { schemaVersion: SETTINGS_SCHEMA_VERSION },
    options,
  ));
}
