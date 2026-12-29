/**
 * 4.16.1 appearance preferences and the unified read-only feature directory.
 * Preferences are display-only: they never pause activity, change a grant or
 * mutate business state. The directory is built from the shared catalogue and
 * may be extended in memory by tests.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createFeatureDirectory, FEATURE_GROUPS, FEATURE_PAGES } from '../core/feature-directory.js';

export const UI_PREFERENCES_SCHEMA_VERSION = 1;
export const UI_PREFERENCES_DEFAULTS = Object.freeze({
  schemaVersion: UI_PREFERENCES_SCHEMA_VERSION,
  mode: 'simple', hiddenPages: [], hiddenCards: [],
});
const PROTECTED_PAGES = new Set(['console', 'permissions', 'backup']);
const PAGE_IDS = new Set(FEATURE_PAGES.map((page) => page.id));

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function uniqueStrings(value, predicate, limit = 100) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item) => typeof item === 'string' && predicate(item)))].slice(0, limit);
}

export function validateUiPreferences(input) {
  if (!isRecord(input)) return { ok: false, code: 'preferences-not-object' };
  if (input.schemaVersion !== undefined && input.schemaVersion !== UI_PREFERENCES_SCHEMA_VERSION) {
    return { ok: false, code: 'incompatible-preferences-version' };
  }
  const mode = input.mode === undefined ? 'simple' : input.mode;
  if (mode !== 'simple' && mode !== 'pro') return { ok: false, code: 'invalid-mode' };
  const hiddenPages = uniqueStrings(input.hiddenPages, (id) => PAGE_IDS.has(id) && !PROTECTED_PAGES.has(id));
  const hiddenCards = uniqueStrings(input.hiddenCards, (id) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(id), 60);
  return { ok: true, preferences: { schemaVersion: UI_PREFERENCES_SCHEMA_VERSION, mode, hiddenPages, hiddenCards } };
}

export function createPlatformService({
  preferencesPath, directory = createFeatureDirectory(), now = () => Date.now(),
} = {}) {
  if (typeof preferencesPath !== 'string' || !preferencesPath) throw new TypeError('preferencesPath is required');
  let cache = null;

  function normalizeStored(raw) {
    const checked = validateUiPreferences(raw);
    return checked.ok ? checked.preferences : { ...UI_PREFERENCES_DEFAULTS, hiddenPages: [], hiddenCards: [] };
  }

  async function readPreferences() {
    if (cache) return cache;
    try {
      const raw = JSON.parse(await fsp.readFile(preferencesPath, 'utf8'));
      cache = normalizeStored(raw);
    } catch (error) {
      cache = { ...UI_PREFERENCES_DEFAULTS, hiddenPages: [], hiddenCards: [], readStatus: error?.code === 'ENOENT' ? 'default' : 'invalid-reset' };
    }
    return cache;
  }

  async function writePreferences(next) {
    await fsp.mkdir(path.dirname(preferencesPath), { recursive: true });
    const temp = `${preferencesPath}.${process.pid}.${now()}.tmp`;
    const text = `${JSON.stringify(next, null, 2)}\n`;
    await fsp.writeFile(temp, text, 'utf8');
    try {
      await fsp.copyFile(preferencesPath, `${preferencesPath}.bak`).catch(() => {});
      await fsp.rename(temp, preferencesPath);
    } catch (error) {
      await fsp.unlink(temp).catch(() => {});
      throw error;
    }
    cache = next;
  }

  async function getPreferences() {
    const prefs = await readPreferences();
    const { readStatus, ...value } = prefs;
    return { ok: true, preferences: value, ...(prefs.readStatus === 'invalid-reset' ? { warning: 'preferences-were-invalid-and-reset-in-memory' } : {}) };
  }

  async function setPreferences(payload = {}) {
    if (!isRecord(payload)) return { ok: false, code: 'preferences-not-object' };
    const current = await readPreferences();
    const candidate = {
      mode: payload.mode === undefined ? current.mode : payload.mode,
      hiddenPages: payload.hiddenPages === undefined ? current.hiddenPages : payload.hiddenPages,
      hiddenCards: payload.hiddenCards === undefined ? current.hiddenCards : payload.hiddenCards,
    };
    // Protected recovery entries cannot be hidden even if a caller asks.
    if (Array.isArray(candidate.hiddenPages)) {
      candidate.hiddenPages = candidate.hiddenPages.filter((id) => !PROTECTED_PAGES.has(id));
    }
    const checked = validateUiPreferences(candidate);
    if (!checked.ok) return checked;
    if (JSON.stringify(checked.preferences) === JSON.stringify({ ...current, readStatus: undefined })) {
      const { readStatus, ...unchanged } = current;
      return { ok: true, changed: false, preferences: unchanged };
    }
    try {
      await writePreferences(checked.preferences);
      return { ok: true, changed: true, preferences: checked.preferences };
    } catch (error) {
      return { ok: false, code: 'preferences-write-failed', reason: error?.code ?? String(error?.message ?? error) };
    }
  }

  function featureDirectory(language = 'zh') {
    const lang = language === 'en' ? 'en' : 'zh';
    const built = directory.directory();
    return { ...built, language: lang, protectedPages: [...PROTECTED_PAGES] };
  }

  function registerPage(page) { return directory.registerPage(page); }
  function registerModule(module) { return directory.registerModule(module); }

  return {
    getPreferences, setPreferences, featureDirectory, registerPage, registerModule,
    dispose() {},
  };
}

export { FEATURE_GROUPS, FEATURE_PAGES };
