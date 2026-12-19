import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseStateText } from '../core/state.js';
import { selectSoulheartTasks } from '../core/heartbeat.js';
import { readSettings, defaultSettingsPath } from './settings-store.js';

function publicSource(source) {
  return { path: source.path, displayPath: source.displayPath, basis: source.basis };
}

/**
 * Resolve the user's rhythm.json. A saved preference or explicit environment
 * override is authoritative, even when its file is missing. Only when neither
 * exists does the 3.4-compatible auto discovery run. Auto candidates that do
 * not exist produce "unconfigured", not a fabricated default file.
 */
export async function resolveStateSource({
  ctx,
  packageRoot = null,
  env = process.env,
  stat = fsp.stat,
  cwd = null,
  configuredSourcePath = null,
} = {}) {
  const probeExplicit = async (sourcePath, basis) => {
    const absolute = path.resolve(sourcePath);
    const candidate = { path: absolute, displayPath: path.basename(absolute), basis };
    try {
      await stat(absolute);
      return { ...candidate, exists: true };
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { ...candidate, exists: false };
      // Let the read call report EACCES/EISDIR instead of hiding it as missing.
      return { ...candidate, exists: true };
    }
  };

  if (typeof configuredSourcePath === 'string' && configuredSourcePath.trim()) {
    return probeExplicit(configuredSourcePath.trim(), 'configured');
  }

  const explicit = typeof env.SOULHEART_STATE_FILE === 'string' ? env.SOULHEART_STATE_FILE.trim() : '';
  if (explicit) return probeExplicit(explicit, 'environment');

  const candidates = [];
  let defaultDirectory;
  try {
    defaultDirectory = ctx?.get?.('workingDirectory')?.defaultDirectory;
  } catch {
    defaultDirectory = undefined;
  }
  if (typeof defaultDirectory === 'string' && defaultDirectory.trim()) {
    candidates.push({
      path: path.join(defaultDirectory, 'rhythm.json'),
      displayPath: 'workspace/rhythm.json',
      basis: 'workspace-default',
    });
  }
  if (typeof packageRoot === 'string' && packageRoot.trim()) {
    candidates.push({
      path: path.resolve(packageRoot, '..', 'rhythm.json'),
      displayPath: 'workspace/rhythm.json',
      basis: 'checkout-parent',
    });
  }
  if (typeof cwd === 'string' && cwd.trim()) {
    candidates.push({ path: path.join(cwd, 'rhythm.json'), displayPath: 'rhythm.json', basis: 'cwd' });
  }

  const seen = new Set();
  for (const candidate of candidates) {
    const key = process.platform === 'win32' ? candidate.path.toLowerCase() : candidate.path;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const info = await stat(candidate.path);
      if (info.isFile()) return { ...candidate, exists: true };
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        continue;
      }
      // The path exists but cannot be inspected. Let the read call report the
      // concrete unreadable error instead of hiding it as "missing".
      return { ...candidate, exists: true };
    }
  }
  return null;
}

function statusForSource(source) {
  return source ? publicSource(source) : null;
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Read-only state access. It never writes and never substitutes defaults for
 * a file that is missing, invalid or inaccessible.
 */
export function createStateService({
  ctx,
  packageRoot = null,
  env = process.env,
  stat = fsp.stat,
  readFile = fsp.readFile,
  now = () => new Date(),
  settingsPath,
} = {}) {
  const activity = [];
  const settingsFile = settingsPath ?? defaultSettingsPath({ env });

  function record(kind, status) {
    activity.push({ at: now().toISOString(), kind, status });
    while (activity.length > 20) activity.shift();
  }

  async function readState() {
    const settingsLoaded = await readSettings(settingsFile);
    if (settingsLoaded.status === 'invalid' || settingsLoaded.status === 'unreadable') {
      record('state.read', 'settings-error');
      return { status: 'unconfigured', source: null, data: null, settings: settingsLoaded.status };
    }
    const configuredSourcePath = settingsLoaded.status === 'ok'
      && typeof settingsLoaded.settings?.sourcePath === 'string'
      ? settingsLoaded.settings.sourcePath
      : null;
    let source;
    try {
      source = await resolveStateSource({ ctx, packageRoot, env, stat, configuredSourcePath });
    } catch {
      record('state.read', 'unconfigured');
      return { status: 'unconfigured', source: null, data: null, settings: settingsLoaded.status };
    }
    if (!source) {
      record('state.read', 'unconfigured');
      return { status: 'unconfigured', source: null, data: null, settings: settingsLoaded.status };
    }

    const exposedSource = statusForSource(source);
    if (!source.exists) {
      record('state.read', 'missing');
      return { status: 'missing', source: exposedSource, data: null, settings: settingsLoaded.status };
    }

    let text;
    try {
      text = await readFile(source.path, 'utf8');
    } catch (error) {
      const status = error?.code === 'ENOENT' ? 'missing' : 'unreadable';
      record('state.read', status);
      return {
        status,
        source: exposedSource,
        data: null,
        errorCode: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
        settings: settingsLoaded.status,
      };
    }

    const parsed = parseStateText(text);
    const revision = sha256(text);
    if (parsed.status === 'ok') {
      record('state.read', 'ok');
      return { status: 'ok', source: exposedSource, data: parsed.data, revision, settings: settingsLoaded.status };
    }
    if (parsed.status === 'invalid-shape' || parsed.status === 'incompatible-version') {
      record('state.read', parsed.status);
      return { status: parsed.status, source: exposedSource, data: null, issues: parsed.issues, revision, settings: settingsLoaded.status };
    }
    record('state.read', 'invalid-json');
    return { status: 'invalid-json', source: exposedSource, data: null, revision, settings: settingsLoaded.status };
  }

  /**
   * Query only. `schedule.list` is host-wide because the public API has no
   * task-level ACL; we return summaries only for tasks that pass all three
   * Soulheart protocol signatures. Nothing is created, paused or edited.
   */
  async function readHeartbeat() {
    let schedule;
    try {
      schedule = ctx?.get?.('schedule');
    } catch {
      schedule = undefined;
    }
    if (!schedule || typeof schedule.list !== 'function') {
      record('heartbeat.read', 'unavailable');
      return { status: 'unavailable', tasks: [] };
    }

    try {
      const result = await schedule.list({ limit: 200 });
      const tasks = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : []);
      const selected = selectSoulheartTasks(tasks);
      record('heartbeat.read', selected.length > 0 ? 'ok' : 'unverified');
      return { status: selected.length > 0 ? 'ok' : 'unverified', tasks: selected };
    } catch {
      record('heartbeat.read', 'error');
      return { status: 'error', tasks: [] };
    }
  }

  async function snapshot() {
    const [state, heartbeat] = await Promise.all([readState(), readHeartbeat()]);
    return {
      fetchedAt: now().toISOString(),
      state,
      heartbeat,
      activity: [...activity],
    };
  }

  return { snapshot, readState, readHeartbeat };
}
