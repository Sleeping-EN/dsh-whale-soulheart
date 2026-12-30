/**
 * Soulheart 4.15 multi-fish console directory.
 *
 * A view is presentation only. It stores an explicitly confirmed Host target
 * (workspace + optional session), display metadata, order/visibility and its
 * own card layout. It never stores a business entity, permission, task,
 * conversation content, cache or private source reference.
 *
 * The legacy `console-layouts.json` file stays untouched and readable by
 * 4.14. This service writes a sidecar (`console-views.json`). A legacy view is
 * imported only after an exact Host-verified mapping; unattributable legacy
 * layouts remain listed as pending choices and are never guessed.
 *
 * "Current view" is a foreground reading target. Background heartbeat, G,
 * autonomy and life services keep their own authorization targets and never
 * consult this directory.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { layoutScope, LEGACY_OVERVIEW_CARD_IDS } from './console-layout-service.js';

export const CONSOLE_VIEW_SCHEMA_VERSION = 1;
export const CONSOLE_CARD_IDS = Object.freeze([
  'source', 'rhythm', 'today', 'routine-summary', 'heartbeat', 'delivery',
  'heartbeat-details', 'dream', 'legacy-mood', 'dates', 'mood-summary',
  'f-diary-summary', 'autonomy-status', 'life-status', 'continuity-status',
  'g-proactive', 'j-knowledge', 'persona-status', 'modules', 'sleep-summary',
  'day-summary', 'dates-summary', 'overview-notes',
]);
export const CONSOLE_PALETTE = Object.freeze(['blue', 'teal', 'violet', 'amber', 'rose', 'slate', 'green']);
export const CONSOLE_AVATARS = Object.freeze(['whale', 'shell', 'star', 'bubble', 'spark', 'wave']);
export const CONSOLE_DISPLAY_FIELDS = Object.freeze(['label', 'color', 'avatar', 'emoji']);
export const CONSOLE_DEFAULT_NAME = Object.freeze({ zh: '总览', en: 'Overview' });

const CARD_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const VIEW_ID = /^vw_[a-f0-9]{32}$/;
const FISH_ID = /^fish_[a-f0-9]{16,32}$/;
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const MAX_LABEL = 60;
const MAX_OPERATIONS = 40;
const MAX_REMOVED = 30;
const MAX_PROPOSALS = 50;
const MAX_AVATAR_BYTES = 96 * 1024;
const MAX_AVATAR_DATA_URL_CHARS = 140 * 1024;

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => structuredClone(value);
const hashHex = (value, length = 32) => createHash('sha256').update(value, 'utf8').digest('hex').slice(0, length);
export const fishIdForWorkspace = (workspaceId) => `fish_${hashHex(workspaceId, 16)}`;
const newId = (prefix) => `${prefix}_${randomUUID().replace(/-/g, '')}`;
const channelKey = (workspaceId, sessionId) => `${workspaceId}|${sessionId ?? ''}`;
function channelView(channel, state) {
  const fish = state.fish[channel.individualId] ?? null;
  return {
    channelId: channel.channelId,
    channelKey: channelKey(channel.workspaceId, channel.sessionId),
    individualId: channel.individualId,
    fishId: channel.individualId,
    workspaceId: channel.workspaceId,
    sessionId: channel.sessionId,
    status: channel.status,
    source: channel.source ?? null,
    createdAt: channel.createdAt ?? null,
    updatedAt: channel.updatedAt ?? null,
    revision: channel.revision ?? 0,
    previousBindings: Array.isArray(channel.previousBindings) ? channel.previousBindings.slice(-10) : [],
    label: fish?.label ?? null,
    display: { color: fish?.color ?? null, avatar: fish?.avatar ?? null, emoji: fish?.emoji ?? null },
  };
}
function fishSummary(fish) {
  return {
    individualId: fish.fishId,
    fishId: fish.fishId,
    shortId: fish.fishId.slice(-6),
    workspaceId: fish.workspaceId ?? null,
    label: fish.label ?? null,
    display: {
      label: fish.label ?? null, color: fish.color ?? null, avatar: fish.avatar ?? null, emoji: fish.emoji ?? null,
      avatarImage: typeof fish.avatarImage === 'string' ? fish.avatarImage : null,
    },
    avatar: fish.avatar ?? null,
    emoji: fish.emoji ?? null,
    color: fish.color ?? null,
    avatarImage: typeof fish.avatarImage === 'string' ? fish.avatarImage : null,
    avatarMime: fish.avatarMime ?? null,
    avatarUpdatedAt: fish.avatarUpdatedAt ?? null,
    status: fish.status === 'archived' ? 'archived' : 'active',
    archivedAt: fish.archivedAt ?? null,
    restoredAt: fish.restoredAt ?? null,
    labels: { default: null },
    workspaceNameHint: fish.workspaceNameHint ?? null,
    addedAt: fish.addedAt ?? null,
    origin: fish.origin ?? null,
  };
}
function fishIdForTarget(state, target) {
  if (target && typeof target.workspaceId === 'string' && target.workspaceId
    && typeof target.sessionId === 'string' && target.sessionId) {
    const binding = state.channels?.[channelKey(target.workspaceId, target.sessionId)] ?? null;
    if (binding?.status === 'active' && typeof binding.individualId === 'string' && state.fish[binding.individualId]) {
      return binding.individualId;
    }
  }
  return fishIdForWorkspace(target?.workspaceId ?? '');
}

function cleanLabel(value) {
  if (value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false, code: 'invalid-label' };
  if (/[\u0000-\u001f\u007f]/.test(value)) return { ok: false, code: 'invalid-label' };
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (!collapsed) return { ok: true, value: null };
  if (Array.from(collapsed).length > MAX_LABEL) return { ok: false, code: 'label-too-long' };
  return { ok: true, value: collapsed };
}

function cleanColor(value) {
  if (value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string' || !CONSOLE_PALETTE.includes(value)) return { ok: false, code: 'invalid-color' };
  return { ok: true, value };
}

function cleanAvatar(value) {
  if (value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string' || !CONSOLE_AVATARS.includes(value)) return { ok: false, code: 'invalid-avatar' };
  return { ok: true, value };
}

function cleanEmoji(value) {
  if (value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false, code: 'invalid-emoji' };
  const compact = value.trim();
  if (!compact || compact.length > 32 || /[\u0000-\u001f\u007f]/.test(compact)) return { ok: false, code: 'invalid-emoji' };
  if (/[<>/\\]|https?:/i.test(compact)) return { ok: false, code: 'invalid-emoji' };
  const chars = Array.from(compact);
  if (chars.length < 1 || chars.length > 4) return { ok: false, code: 'invalid-emoji' };
  return { ok: true, value: compact };
}

function cleanDisplayPatch(input = {}) {
  const out = {};
  if (Object.prototype.hasOwnProperty.call(input, 'label')) {
    const checked = cleanLabel(input.label); if (!checked.ok) return checked; out.label = checked.value;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'color')) {
    const checked = cleanColor(input.color); if (!checked.ok) return checked; out.color = checked.value;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'avatar')) {
    const checked = cleanAvatar(input.avatar); if (!checked.ok) return checked; out.avatar = checked.value;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'emoji')) {
    const checked = cleanEmoji(input.emoji); if (!checked.ok) return checked; out.emoji = checked.value;
  }
  return { ok: true, value: out };
}

function cleanTarget(target) {
  if (!isRecord(target)) return { ok: false, code: 'target-required' };
  if (typeof target.workspaceId !== 'string' || !target.workspaceId) return { ok: false, code: 'target-required' };
  const sessionId = target.sessionId === null || target.sessionId === undefined || target.sessionId === ''
    ? null : target.sessionId;
  if (sessionId !== null && typeof sessionId !== 'string') return { ok: false, code: 'target-invalid' };
  return { ok: true, value: { workspaceId: target.workspaceId, sessionId } };
}
function canonicalTarget(verified, fallback = {}) {
  return { workspaceId: verified?.verified?.workspaceId ?? fallback.workspaceId ?? null,
    sessionId: verified?.verified?.sessionId ?? fallback.sessionId ?? null };
}

function cleanFields(fields) {
  if (!Array.isArray(fields) || fields.length === 0) return { ok: false, code: 'fields-required' };
  const unique = [...new Set(fields)];
  if (unique.some((field) => !CONSOLE_DISPLAY_FIELDS.includes(field))) return { ok: false, code: 'display-field-not-allowed' };
  return { ok: true, value: unique };
}

function cleanOperationId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(value) ? value : null;
}

function parseAvatarImageDataUrl(value) {
  if (typeof value !== 'string' || !value) return fail('avatar-image-required');
  if (value.length > MAX_AVATAR_DATA_URL_CHARS) return fail('avatar-image-too-large', { maxBytes: MAX_AVATAR_BYTES });
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(value);
  if (!match) return fail('avatar-image-format-not-allowed', { allowed: ['png', 'jpeg', 'webp'] });
  let bytes;
  try { bytes = Buffer.from(match[2].replace(/\r?\n/g, ''), 'base64'); } catch { return fail('avatar-image-invalid'); }
  if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES) return fail('avatar-image-too-large', { maxBytes: MAX_AVATAR_BYTES, bytes: bytes.length });
  const png = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  const detected = png ? 'png' : jpeg ? 'jpeg' : webp ? 'webp' : null;
  if (!detected || detected !== match[1]) return fail('avatar-image-content-mismatch', { declared: match[1], detected });
  return { ok: true, mime: `image/${detected}`, bytes: bytes.length, base64: match[2].replace(/\r?\n/g, '') };
}

function defaultState() {
  return {
    schemaVersion: CONSOLE_VIEW_SCHEMA_VERSION,
    directoryRevision: 0,
    nextViewNumber: 1,
    views: {},
    fish: {},
    channels: {},
    individualMigration: { version: 1, appliedAt: null, mappedFish: 0, mappedChannels: 0, pending: [] },
    accesses: {},
    preferences: {
      lastSelectedViewId: null,
      homeViewId: null,
      tabBarHidden: false,
      unreadCountsEnabled: false,
    },
    legacy: { initialized: false, imported: {} },
    proposals: [],
    displayGrants: [],
    operations: {},
  };
}

function normalizeState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== CONSOLE_VIEW_SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.directoryRevision) || raw.directoryRevision < 0) return null;
  if (!Number.isInteger(raw.nextViewNumber) || raw.nextViewNumber < 1) return null;
  if (!isRecord(raw.views) || !isRecord(raw.fish) || !isRecord(raw.accesses)) return null;
  const state = { ...defaultState(), ...raw };
  state.preferences = { ...defaultState().preferences, ...(isRecord(raw.preferences) ? raw.preferences : {}) };
  state.legacy = { initialized: raw.legacy?.initialized === true, imported: isRecord(raw.legacy?.imported) ? raw.legacy.imported : {} };
  state.proposals = Array.isArray(raw.proposals) ? raw.proposals : [];
  state.displayGrants = Array.isArray(raw.displayGrants) ? raw.displayGrants : [];
  state.operations = isRecord(raw.operations) ? raw.operations : {};
  state.channels = isRecord(raw.channels) ? raw.channels : {};
  if (!isRecord(raw.individualMigration)) {
    state.individualMigration = { version: 0, appliedAt: null, mappedFish: 0, mappedChannels: 0, pending: [] };
  }
  for (const [id, view] of Object.entries(state.views)) {
    if (!VIEW_ID.test(id) || !isRecord(view) || view.viewId !== id) return null;
    if (!Number.isInteger(view.number) || view.number < 1) return null;
    if (!isRecord(view.layout) || !Array.isArray(view.layout.selectedCardIds)) return null;
    if (view.layout.selectedCardIds.some((card) => typeof card !== 'string' || !CARD_ID.test(card))) return null;
    if (!Number.isInteger(view.targetRevision) || view.targetRevision < 1) return null;
    if (!Number.isInteger(view.order)) return null;
  }
  for (const [id, fish] of Object.entries(state.fish)) {
    if (!FISH_ID.test(id) || !isRecord(fish) || !(fish.workspaceId === null || typeof fish.workspaceId === 'string')) return null;
    if (fish.status !== undefined && fish.status !== 'active' && fish.status !== 'archived') return null;
    if (fish.avatarImage !== undefined && fish.avatarImage !== null
      && (typeof fish.avatarImage !== 'string' || fish.avatarImage.length > MAX_AVATAR_DATA_URL_CHARS)) return null;
  }
  for (const [key, channel] of Object.entries(state.channels)) {
    if (!isRecord(channel)) return null;
    if (typeof channel.workspaceId !== 'string' || typeof channel.sessionId !== 'string'
      || typeof channel.individualId !== 'string' || !FISH_ID.test(channel.individualId)) return null;
    if (channelKey(channel.workspaceId, channel.sessionId) !== key) return null;
    if (!['active', 'unbound'].includes(channel.status)) return null;
    if (!state.fish[channel.individualId]) return null;
  }
  return state;
}

function defaultLabel(view, lang) {
  return `${CONSOLE_DEFAULT_NAME[lang === 'en' ? 'en' : 'zh']}-${view.number}`;
}

function defaultLabelPair(number) {
  return { zh: `总览-${number}`, en: `Overview ${number}` };
}

function layoutState(layout) {
  if (!layout.initialized) return 'uninitialized';
  if (layout.clearedAt) return 'cleared';
  return layout.selectedCardIds.length > 0 ? 'active' : 'empty';
}

function layoutView(view) {
  const layout = view.layout;
  const state = layoutState(layout);
  return {
    ok: true,
    viewId: view.viewId,
    targetRevision: view.targetRevision,
    workspaceId: view.target?.workspaceId ?? null,
    initialized: layout.initialized === true,
    state,
    revision: layout.revision,
    selectedCardIds: [...layout.selectedCardIds],
    legacyCardIds: [...LEGACY_OVERVIEW_CARD_IDS],
    updatedAt: layout.updatedAt ?? null,
    clearedAt: layout.clearedAt ?? null,
    restoredLegacyAt: layout.restoredLegacyAt ?? null,
    options: { compact: layout.options?.compact === true },
  };
}

function emptyLayout() {
  return {
    initialized: false, selectedCardIds: [], revision: 0, updatedAt: null,
    clearedAt: null, restoredLegacyAt: null, options: { compact: false },
  };
}

function safeTaskList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((task) => ({
    taskId: typeof task.taskId === 'string' ? task.taskId : null,
    module: typeof task.module === 'string' ? task.module : 'unknown',
    scope: task.scope === 'installation-global' ? 'installation-global' : 'target',
    status: typeof task.status === 'string' ? task.status : 'unknown',
    target: isRecord(task.target) ? {
      workspaceId: typeof task.target.workspaceId === 'string' ? task.target.workspaceId : null,
      sessionId: typeof task.target.sessionId === 'string' ? task.target.sessionId : null,
    } : null,
    stop: isRecord(task.stop) ? {
      entry: typeof task.stop.entry === 'string' ? task.stop.entry : null,
      method: typeof task.stop.method === 'string' ? task.stop.method : null,
      scope: task.stop.scope === 'installation-global' ? 'installation-global' : 'target',
      requiresConfirmation: true,
    } : null,
    note: typeof task.note === 'string' ? task.note.slice(0, 240) : null,
  }));
}

export function createConsoleViewService({
  viewsPath,
  legacyLayoutsPath = null,
  now = () => Date.now(),
  verifyTarget,
  verifyTargets = null,
  targetCatalog = null,
  listTasks = null,
  unreadProvider = null,
} = {}) {
  if (typeof viewsPath !== 'string' || !viewsPath) throw new Error('console viewsPath is required');
  if (typeof verifyTarget !== 'function') throw new Error('console view service requires verifyTarget');
  const absolutePath = path.resolve(viewsPath);
  const legacyPath = legacyLayoutsPath ? path.resolve(legacyLayoutsPath) : path.join(path.dirname(absolutePath), 'console-layouts.json');
  let queue = Promise.resolve();
  const previews = new Map();
  const commandPreviews = new Map();
  let catalogCache = { candidates: [], binding: null, ok: false };
  let legacyRuntime = { status: 'absent', code: null };

  function stamp() { const value = now(); return new Date(Number.isFinite(value) ? value : Date.now()).toISOString(); }

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function readState() {
    let text;
    try { text = await fsp.readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultState(), fresh: true };
      return fail('views-unreadable');
    }
    try {
      const state = normalizeState(JSON.parse(text));
      return state ? { ok: true, state, fresh: false } : fail('views-invalid');
    } catch { return fail('views-invalid'); }
  }

  async function writeState(state) {
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      await fsp.rename(temp, absolutePath);
    } catch (error) {
      try { await fsp.rm(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  async function readLegacy() {
    let text;
    try { text = await fsp.readFile(legacyPath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') { legacyRuntime = { status: 'absent', code: null }; return { ok: true, raw: null, scopes: {} }; }
      legacyRuntime = { status: 'invalid', code: 'legacy-layout-unreadable' };
      return fail('legacy-layout-unreadable');
    }
    try {
      const raw = JSON.parse(text);
      if (!isRecord(raw) || raw.schemaVersion !== 1 || !isRecord(raw.scopes)) throw new Error('shape');
      for (const record of Object.values(raw.scopes)) {
        if (!isRecord(record) || !Array.isArray(record.selectedCardIds)
          || record.selectedCardIds.some((id) => typeof id !== 'string' || !CARD_ID.test(id))
          || !Number.isInteger(record.revision) || record.revision < 1) throw new Error('record');
      }
      legacyRuntime = { status: 'ok', code: null };
      return { ok: true, raw, scopes: raw.scopes };
    } catch {
      legacyRuntime = { status: 'invalid', code: 'legacy-layout-invalid' };
      return fail('legacy-layout-invalid');
    }
  }

  function viewSummary(view, state, duplicateNames = new Set(), targetInfo = null) {
    const fish = state.fish[view.fishId] ?? null;
    const label = view.label ?? fish?.label ?? null;
    const display = {
      label,
      color: view.color ?? fish?.color ?? null,
      avatar: view.avatar ?? fish?.avatar ?? null,
      emoji: view.emoji ?? fish?.emoji ?? null,
    };
    const labels = defaultLabelPair(view.number);
    const effectiveZh = label ?? labels.zh;
    return {
      viewId: view.viewId,
      number: view.number,
      fishId: view.fishId,
      individualId: view.fishId,
      label: effectiveZh,
      customLabel: label,
      labels,
      display,
      override: { label: view.label ?? null, color: view.color ?? null, avatar: view.avatar ?? null, emoji: view.emoji ?? null },
      order: view.order,
      hidden: view.hidden === true,
      removed: Boolean(view.removedAt),
      removedAt: view.removedAt ?? null,
      target: view.target ?? null,
      targetRevision: view.targetRevision,
      targetState: targetInfo?.ok === true
        ? {
          valid: true,
          workspaceId: targetInfo.verified.workspaceId,
          workspaceName: targetInfo.verified.workspaceName,
          sessionId: targetInfo.verified.sessionId ?? null,
          sessionLabel: targetInfo.verified.sessionLabel ?? null,
          reliableIndividualName: null,
          reliableNameSource: 'host-unavailable',
        }
        : {
          valid: false,
          workspaceId: view.target?.workspaceId ?? null,
          sessionId: view.target?.sessionId ?? null,
          reason: targetInfo ? (targetInfo.failure?.reason ?? targetInfo.code ?? 'target-invalid') : 'target-verification-unavailable',
        },
      layoutRevision: view.layout.revision,
      layoutState: layoutState(view.layout),
      nameConflict: duplicateNames.has(effectiveZh),
      origin: view.origin ?? null,
    };
  }

  async function ensureLegacy() {
    return serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const previousRevision = state.directoryRevision;
      const legacy = await readLegacy();
      let catalog = null;
      if (typeof targetCatalog === 'function') {
        try {
          const value = await targetCatalog();
          if (isRecord(value) && value.ok !== false && Array.isArray(value.candidates)) {
            catalog = { ok: true, candidates: value.candidates, binding: value.binding ?? null };
          } else {
            catalog = { ok: false, candidates: [], binding: null };
          }
        } catch { catalog = { ok: false, candidates: [], binding: null }; }
      } else {
        catalog = { ok: true, candidates: [], binding: null };
      }
      catalogCache = catalog;
      if (!catalog.ok) return { ok: true, changed: false, directoryRevision: previousRevision, legacy: legacyRuntime };
      const activeViews = Object.values(state.views).filter((view) => !view.removedAt);
      const binding = isRecord(catalog.binding) ? catalog.binding : null;
      let changed = false;
      const bindingValid = binding && typeof binding.workspaceId === 'string' && (binding.valid === true || binding.workspaceValid === true);
      if (!state.legacy.initialized && bindingValid) {
        if (activeViews.length === 0) {
          const candidate = catalog.candidates.find((item) => item.workspaceId === binding.workspaceId) ?? null;
          if (candidate) {
            let importedScopeKey = null;
            let legacyRecord = null;
            if (legacy.ok) {
              const scope = layoutScope(legacyPath, {
                id: candidate.workspaceId, root: candidate.root, registryId: candidate.registryId,
              });
              if (scope && legacy.scopes[scope.scopeKey]) {
                importedScopeKey = scope.scopeKey;
                legacyRecord = legacy.scopes[scope.scopeKey];
              }
            }
            const sessionId = typeof binding.sessionId === 'string' && binding.sessionId ? binding.sessionId : null;
            const view = makeView(state, { workspaceId: candidate.workspaceId, sessionId }, {
              origin: importedScopeKey
                ? { kind: 'legacy-layout', scopeKey: importedScopeKey, legacyRevision: legacyRecord.revision }
                : { kind: 'first-confirmed-binding' },
            });
            if (legacyRecord) {
              view.layout = {
                initialized: true,
                selectedCardIds: [...legacyRecord.selectedCardIds],
                revision: legacyRecord.revision,
                updatedAt: legacyRecord.updatedAt ?? null,
                clearedAt: legacyRecord.clearedAt ?? null,
                restoredLegacyAt: legacyRecord.restoredLegacyAt ?? null,
                options: { compact: false },
              };
              state.legacy.imported[importedScopeKey] = { viewId: view.viewId, importedAt: stamp() };
            }
            state.views[view.viewId] = view;
            ensureFish(state, candidate.workspaceId, candidate.workspaceName ?? null);
            ensureAccess(state, candidate.workspaceId, sessionId);
            state.preferences.lastSelectedViewId = view.viewId;
            changed = true;
          }
        }
        if (!state.legacy.initialized) { state.legacy.initialized = true; changed = true; }
      } else if (!state.legacy.initialized && activeViews.length > 0) {
        state.legacy.initialized = true; changed = true;
      }
      if (!changed) return { ok: true, changed: false, directoryRevision: previousRevision, legacy: legacyRuntime };
      state.directoryRevision = previousRevision + 1;
      state.updatedAt = stamp();
      try { await writeState(state); }
      catch { return fail('views-write-failed', { currentRevision: previousRevision }); }
      return { ok: true, changed: true, directoryRevision: state.directoryRevision, legacy: legacyRuntime };
    });
  }

  function ensureFish(state, workspaceId, workspaceNameHint = null, fishIdOverride = null) {
    const fishId = fishIdOverride ?? fishIdForWorkspace(workspaceId);
    if (!state.fish[fishId]) {
      state.fish[fishId] = {
        fishId, workspaceId, workspaceNameHint: workspaceNameHint ?? null,
        label: null, color: null, avatar: null, emoji: null, addedAt: stamp(),
      };
    }
    return state.fish[fishId];
  }

  function ensureAccess(state, workspaceId, sessionId = null) {
    const fishId = fishIdForWorkspace(workspaceId);
    enterFish(state, workspaceId, sessionId);
    return fishId;
  }

  function enterFish(state, workspaceId, sessionId = null) {
    const fishId = fishIdForWorkspace(workspaceId);
    const existing = state.accesses[workspaceId] ?? {
      accessId: `acc_${hashHex(workspaceId, 24)}`,
      fishId, workspaceId, firstAccessedAt: stamp(), sessions: [],
    };
    if (sessionId && !existing.sessions.includes(sessionId)) existing.sessions.push(sessionId);
    existing.lastAccessedAt = stamp();
    state.accesses[workspaceId] = existing;
    return existing;
  }

  function makeView(state, target, extra = {}) {
    const fishId = extra.fishId ?? fishIdForWorkspace(target.workspaceId);
    const maxOrder = Object.values(state.views).reduce((max, view) => Math.max(max, Number.isInteger(view.order) ? view.order : 0), 0);
    const viewId = newId('vw');
    const view = {
      viewId,
      number: state.nextViewNumber,
      fishId,
      target: { workspaceId: target.workspaceId, sessionId: target.sessionId ?? null },
      targetRevision: 1,
      label: null, color: null, avatar: null, emoji: null,
      order: maxOrder + 10,
      hidden: false,
      removedAt: null,
      layout: emptyLayout(),
      origin: extra.origin ?? { kind: 'created' },
      createdAt: stamp(),
    };
    state.nextViewNumber += 1;
    ensureFish(state, target.workspaceId, null, fishId);
    enterFish(state, target.workspaceId, target.sessionId ?? null);
    return view;
  }

  async function readWithMigration() {
    const migrated = await ensureLegacy();
    if (!migrated.ok) return migrated;
    return await readState();
  }

  async function catalog() {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const legacy = await readLegacy();
    const active = Object.values(state.views).filter((view) => !view.removedAt).sort((a, b) => a.order - b.order);
    const uniqueTargets = [];
    const seenTargets = new Set();
    for (const view of active) {
      if (!view.target?.workspaceId) continue;
      const key = `${view.target.workspaceId}|${view.target.sessionId ?? ''}`;
      if (!seenTargets.has(key)) { seenTargets.add(key); uniqueTargets.push(view.target); }
    }
    let targetMap = new Map();
    if (typeof verifyTargets === 'function' && uniqueTargets.length > 0) {
      try {
        const batch = await verifyTargets(uniqueTargets);
        if (batch?.ok && Array.isArray(batch.results)) {
          batch.results.forEach((result, index) => targetMap.set(`${uniqueTargets[index].workspaceId}|${uniqueTargets[index].sessionId ?? ''}`, result));
        }
      } catch { /* classified as unavailable below */ }
    } else {
      for (const target of uniqueTargets) {
        try { targetMap.set(`${target.workspaceId}|${target.sessionId ?? ''}`, await verifyTarget(target)); }
        catch { /* unavailable */ }
      }
    }
    const nameCounts = new Map();
    const summaries = [];
    for (const view of active) {
      const key = `${view.target?.workspaceId ?? ''}|${view.target?.sessionId ?? ''}`;
      const info = view.target?.workspaceId ? (targetMap.get(key) ?? fail('target-verification-unavailable')) : fail('target-missing');
      const summary = viewSummary(view, state, new Set(), info);
      nameCounts.set(summary.label, (nameCounts.get(summary.label) ?? 0) + 1);
      summaries.push(summary);
    }
    const duplicates = new Set([...nameCounts.entries()].filter(([, count]) => count > 1).map(([name]) => name));
    for (const summary of summaries) summary.nameConflict = duplicates.has(summary.label);
    const removed = Object.values(state.views).filter((view) => view.removedAt)
      .sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt))).slice(0, MAX_REMOVED)
      .map((view) => viewSummary(view, state, duplicates, null));
    const pendingLegacy = [];
    if (legacy.ok) {
      const byScope = new Map();
      for (const candidate of catalogCache.candidates ?? []) {
        const scope = layoutScope(legacyPath, {
          id: candidate.workspaceId, root: candidate.root, registryId: candidate.registryId,
        });
        if (scope) byScope.set(scope.scopeKey, candidate);
      }
      for (const [scopeKey, record] of Object.entries(legacy.scopes)) {
        if (state.legacy.imported[scopeKey]) continue;
        const candidate = byScope.get(scopeKey) ?? null;
        pendingLegacy.push({
          legacyScopeKey: scopeKey,
          workspaceKnown: Boolean(candidate),
          workspaceId: candidate?.workspaceId ?? null,
          workspaceName: candidate?.workspaceName ?? null,
          selectedCardIds: [...record.selectedCardIds],
          revision: record.revision,
          state: record.clearedAt ? 'cleared' : record.selectedCardIds.length > 0 ? 'active' : 'empty',
          reason: candidate ? 'legacy-attribution-unconfirmed' : 'legacy-workspace-not-registered',
        });
      }
    }
    const selection = selectionOf(state, summaries);
    const individualRows = Object.values(state.fish).map((fish, index) => {
      const viewRows = Object.values(state.views).filter((view) => view.fishId === fish.fishId);
      const channelRows = Object.values(state.channels).filter((channel) => channel.individualId === fish.fishId);
      return {
        ...fishSummary(fish),
        ordinal: index + 1,
        viewCount: viewRows.filter((view) => !view.removedAt).length,
        removedViewCount: viewRows.filter((view) => view.removedAt).length,
        channelCount: channelRows.length,
        activeChannelCount: channelRows.filter((channel) => channel.status === 'active').length,
      };
    });
    return {
      ok: true,
      directoryRevision: state.directoryRevision,
      nextViewNumber: state.nextViewNumber,
      preferences: { ...state.preferences },
      views: summaries,
      removedViews: removed,
      pendingLegacy,
      legacy: { ...legacyRuntime, initialized: state.legacy.initialized === true, importedCount: Object.keys(state.legacy.imported).length },
      selection,
      selectedViewId: selection.status === 'selected' ? selection.viewId : null,
      fish: individualRows,
      individuals: individualRows,
      channels: Object.values(state.channels).map((channel) => channelView(channel, state)),
      individualMigration: {
        version: state.individualMigration?.version ?? 0,
        appliedAt: state.individualMigration?.appliedAt ?? null,
        mappedFish: state.individualMigration?.mappedFish ?? 0,
        mappedChannels: state.individualMigration?.mappedChannels ?? 0,
        pending: Array.isArray(state.individualMigration?.pending) ? state.individualMigration.pending : [],
      },
      accesses: Object.values(state.accesses).map((access) => ({
        accessId: access.accessId, fishId: access.fishId, workspaceId: access.workspaceId,
        firstAccessedAt: access.firstAccessedAt, sessionCount: access.sessions.length,
      })),
    };
  }

  function selectionOf(state, summaries) {
    const prefs = state.preferences;
    const visible = summaries.filter((view) => !view.hidden);
    const byId = new Map(summaries.map((view) => [view.viewId, view]));
    if (summaries.length === 0) {
      return { status: 'empty', reason: prefs.lastSelectedViewId ? 'no-visible-views' : 'no-views', viewId: null };
    }
    const preferredId = prefs.homeViewId ?? prefs.lastSelectedViewId;
    if (preferredId) {
      const preferred = byId.get(preferredId) ?? null;
      if (!preferred) return { status: 'choose', reason: 'preferred-view-removed', viewId: null, requestedViewId: preferredId };
      if (preferred.removed) return { status: 'choose', reason: 'preferred-view-removed', viewId: null, requestedViewId: preferredId };
      if (preferred.hidden) return { status: 'choose', reason: 'preferred-view-hidden', viewId: null, requestedViewId: preferredId };
      if (!preferred.targetState.valid) {
        return {
          status: 'invalid', reason: preferred.targetState.reason ?? 'view-target-invalid', viewId: preferred.viewId,
          requestedViewId: preferred.viewId, targetRevision: preferred.targetRevision,
        };
      }
      return { status: 'selected', viewId: preferred.viewId, targetRevision: preferred.targetRevision };
    }
    const validVisible = visible.filter((view) => view.targetState.valid);
    if (validVisible.length === 1) return { status: 'selected', viewId: validVisible[0].viewId, targetRevision: validVisible[0].targetRevision };
    if (validVisible.length === 0) return { status: 'choose', reason: visible.length > 0 ? 'no-valid-target' : 'all-views-hidden', viewId: null };
    return { status: 'choose', reason: 'choose-a-view', viewId: null };
  }

  async function layout(viewId) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const view = state.views[viewId];
    if (!view) return fail('view-not-found');
    return {
      ...layoutView(view),
      directoryRevision: state.directoryRevision,
      label: view.label ?? state.fish[view.fishId]?.label ?? defaultLabel(view, 'zh'),
      fishId: view.fishId,
      individualId: view.fishId,
      hidden: view.hidden === true,
      removed: Boolean(view.removedAt),
    };
  }

  async function resolveView(viewId, options = {}) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const view = typeof viewId === 'string' ? state.views[viewId] ?? null : null;
    if (!view) return fail('view-not-found');
    if (view.removedAt) return fail('view-removed', { viewId });
    if (view.hidden) return fail('view-hidden', { viewId });
    if (Number.isInteger(options.targetRevision) && options.targetRevision !== view.targetRevision) {
      return fail('view-target-changed', { viewId, currentTargetRevision: view.targetRevision });
    }
    if (!view.target?.workspaceId) return fail('view-target-missing', { viewId });
    let verified;
    try { verified = await verifyTarget(view.target); }
    catch { verified = fail('target-verification-unavailable'); }
    if (!verified?.ok) {
      return fail('view-target-invalid', {
        viewId, reason: verified?.failure?.reason ?? verified?.code ?? 'target-invalid',
        failure: verified?.failure ?? null, currentTargetRevision: view.targetRevision,
      });
    }
    return {
      ok: true, viewId, individualId: view.fishId, target: clone(view.target), targetRevision: view.targetRevision,
      workspaceId: view.target.workspaceId, sessionId: view.target.sessionId ?? null,
      directoryRevision: state.directoryRevision, summary: viewSummary(view, state, new Set(), verified),
      verified,
    };
  }

  async function activeResolution(query = {}) {
    if (typeof query.viewId === 'string' && query.viewId) {
      return await resolveView(query.viewId, {
        ...(Number.isInteger(query.viewRevision) ? { targetRevision: query.viewRevision } : {}),
      });
    }
    const cat = await catalog();
    if (!cat.ok) return cat;
    if (cat.selection.status !== 'selected') {
      return fail(cat.selection.status === 'empty' ? 'console-empty' : `console-${cat.selection.status}`, {
        selection: cat.selection, reason: cat.selection.reason, viewId: cat.selection.viewId ?? null,
      });
    }
    return await resolveView(cat.selection.viewId, {});
  }

  async function guarded(expectedDirectoryRevision) {
    const read = await readState();
    if (!read.ok) return read;
    if (Number.isInteger(expectedDirectoryRevision) && expectedDirectoryRevision !== read.state.directoryRevision) {
      return fail('stale-directory', { currentRevision: read.state.directoryRevision });
    }
    return read;
  }

  async function persist(state, previousRevision, result, op = {}) {
    if (!result.ok) return result;
    if (result.changed) {
      state.directoryRevision = previousRevision + 1;
      state.updatedAt = stamp();
      if (op.operationId) {
        state.operations[op.operationId] = { method: op.method ?? null, at: stamp(), result: clone({ ...result, changed: undefined, directoryRevision: state.directoryRevision }) };
        const keys = Object.keys(state.operations);
        while (keys.length > MAX_OPERATIONS) { const key = keys.shift(); delete state.operations[key]; }
      }
      try { await writeState(state); }
      catch { return fail('views-write-failed', { currentRevision: previousRevision }); }
    }
    return { ...result, directoryRevision: state.directoryRevision };
  }

  function storedOperation(state, operationId) {
    if (!operationId) return null;
    return isRecord(state.operations[operationId]) ? state.operations[operationId] : null;
  }

  async function select(viewId, payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      const view = state.views[viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      if (view.hidden) return fail('view-hidden');
      const verified = await verifyTarget(view.target ?? {});
      if (!verified?.ok) return fail('view-target-invalid', { viewId, reason: verified?.failure?.reason ?? 'target-invalid' });
      if (state.preferences.lastSelectedViewId !== viewId) {
        state.preferences.lastSelectedViewId = viewId;
        return await persist(state, prev, { ok: true, changed: true, selectedViewId: viewId, targetRevision: view.targetRevision }, { operationId: op, method: 'console.select' });
      }
      return { ok: true, changed: false, selectedViewId: viewId, targetRevision: view.targetRevision, directoryRevision: prev };
    });
  }

  async function inspectTarget(payload = {}) {
    const checked = cleanTarget(payload.target ?? payload);
    if (!checked.ok) return checked;
    let verified;
    try { verified = await verifyTarget(checked.value); }
    catch { verified = fail('target-verification-unavailable'); }
    if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? verified?.code ?? 'target-invalid', failure: verified?.failure ?? null });
    const cat = await catalog();
    if (!cat.ok) return cat;
    const canonical = canonicalTarget(verified, checked.value);
    const workspaceId = canonical.workspaceId;
    const activeChannel = (cat.channels ?? []).find((channel) => channel.status === 'active'
      && channel.workspaceId === workspaceId && (channel.sessionId ?? '') === (canonical.sessionId ?? '')) ?? null;
    const fishId = activeChannel?.individualId ?? fishIdForWorkspace(workspaceId);
    const existingViews = cat.views.filter((view) => view.target?.workspaceId === workspaceId && view.fishId === fishId);
    const exactViews = existingViews.filter((view) => (view.target?.sessionId ?? null) === (canonical.sessionId ?? null));
    const duplicate = existingViews.length > 0;
    return {
      ok: true,
      target: {
        workspaceId, sessionId: canonical.sessionId,
        workspaceName: verified.verified.workspaceName,
        registryId: verified.verified.registryId ?? null,
        sessionLabel: verified.verified.sessionLabel ?? null,
        sessionAvailability: verified.verified.sessionAvailability ?? null,
        reliableIndividualName: null,
        reliableNameSource: 'host-unavailable',
      },
      fishId,
      individualId: fishId,
      channelBound: Boolean(activeChannel),
      channel: activeChannel ? { channelId: activeChannel.channelId, individualId: activeChannel.individualId } : null,
      duplicate,
      sameWorkspaceDifferentSession: existingViews.length > 0 && exactViews.length === 0,
      existingViews: existingViews.map((view) => ({
        viewId: view.viewId, number: view.number, label: view.label, labels: view.labels,
        target: view.target, hidden: view.hidden, targetState: view.targetState,
      })),
      existingBindings: exactViews.map((view) => view.viewId),
      conflicts: existingViews.length > 0 ? ['same-fish-already-added'] : [],
      options: duplicate ? ['enter-existing', 'new-same-fish-view', 'rebind', 'cancel'] : ['new-view', 'cancel'],
      directoryRevision: cat.directoryRevision,
    };
  }

  async function addView(payload = {}) {
    const checked = cleanTarget(payload.target ?? payload);
    if (!checked.ok) return checked;
    let verified;
    try { verified = await verifyTarget(checked.value); }
    catch { verified = fail('target-verification-unavailable'); }
    if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? 'target-invalid' });
    const canonical = canonicalTarget(verified, checked.value);
    const labelCheck = cleanDisplayPatch({ ...(payload.label !== undefined ? { label: payload.label } : {}) });
    if (!labelCheck.ok) return labelCheck;
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      if (typeof payload.individualId === 'string' && !state.fish[payload.individualId]) return fail('fish-not-found');
      const fishId = typeof payload.individualId === 'string' && state.fish[payload.individualId]
        ? payload.individualId : fishIdForTarget(state, canonical);
      const sameFish = Object.values(state.views).filter((view) => !view.removedAt
        && view.target?.workspaceId === canonical.workspaceId && view.fishId === fishId);
      if (sameFish.length > 0 && payload.sameFishConfirmed !== true) {
        return fail('duplicate-fish', {
          duplicate: true,
          options: ['enter-existing', 'new-same-fish-view', 'rebind', 'cancel'],
          existingViews: sameFish.map((view) => ({
            viewId: view.viewId, number: view.number, label: view.label ?? state.fish[view.fishId]?.label ?? defaultLabel(view, 'zh'),
            target: view.target, hidden: view.hidden, numberLabel: view.number,
          })),
        });
      }
      const view = makeView(state, canonical, { origin: { kind: payload.origin ?? 'created' }, fishId });
      if (labelCheck.value.label !== undefined) view.label = labelCheck.value.label;
      state.views[view.viewId] = view;
      state.preferences.lastSelectedViewId = view.viewId;
      const result = { ok: true, changed: true, view: viewSummary(view, state, new Set(), verified), duplicate: sameFish.length > 0 };
      return await persist(state, prev, result, { operationId: op, method: 'console.addView' });
    });
  }

  async function enterExisting(payload = {}) {
    const cat = await catalog();
    if (!cat.ok) return cat;
    if (typeof payload.viewId === 'string' && payload.viewId) {
      const view = cat.views.find((item) => item.viewId === payload.viewId);
      if (!view) return fail('view-not-found');
      if (payload.workspaceId && view.target?.workspaceId !== payload.workspaceId) return fail('view-target-mismatch');
      return await select(payload.viewId, { expectedDirectoryRevision: payload.expectedDirectoryRevision, operationId: payload.operationId });
    }
    if (payload.workspaceId) {
      const matches = cat.views.filter((view) => view.target?.workspaceId === payload.workspaceId);
      if (matches.length === 0) return fail('view-not-found');
      if (matches.length > 1) return fail('choose-existing-view', { views: matches });
      return await select(matches[0].viewId, { expectedDirectoryRevision: payload.expectedDirectoryRevision, operationId: payload.operationId });
    }
    return fail('workspace-id-required');
  }

  async function setDisplay(payload = {}) {
    const fields = payload.fields && typeof payload.fields === 'object' ? payload.fields : payload;
    const checked = cleanDisplayPatch(fields);
    if (!checked.ok) return checked;
    const scope = payload.scope === 'fish' ? 'fish' : 'view';
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      const fish = state.fish[view.fishId];
      const target = scope === 'fish' ? fish : view;
      if (!target) return fail('fish-not-found');
      for (const field of CONSOLE_DISPLAY_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(checked.value, field)) continue;
        target[field] = checked.value[field];
        if (scope === 'fish' && field !== 'label') view[field] = null;
      }
      const result = { ok: true, changed: true, view: viewSummary(view, state, new Set(), null), scope };
      return await persist(state, prev, result, { operationId: op, method: 'console.setDisplay' });
    });
  }

  async function resetDisplay(payload = {}) {
    const scope = payload.scope === 'fish' ? 'fish' : 'view';
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      if (scope === 'fish') {
        const fish = state.fish[view.fishId]; if (!fish) return fail('fish-not-found');
        fish.label = null; fish.color = null; fish.avatar = null; fish.emoji = null;
      } else {
        view.label = null; view.color = null; view.avatar = null; view.emoji = null;
      }
      return await persist(state, prev, { ok: true, changed: true, view: viewSummary(view, state, new Set(), null), scope }, { operationId: cleanOperationId(payload.operationId), method: 'console.resetDisplay' });
    });
  }

  async function moveView(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      const ordered = Object.values(state.views).sort((a, b) => a.order - b.order);
      const visibleOrder = ordered.filter((item) => !item.removedAt);
      const index = visibleOrder.findIndex((item) => item.viewId === view.viewId);
      if (index < 0) return fail('view-not-found');
      let targetIndex = index;
      if (payload.beforeViewId || payload.afterViewId) {
        const reference = state.views[payload.beforeViewId ?? payload.afterViewId];
        if (!reference || reference.removedAt) return fail('view-not-found');
        const refIdx = visibleOrder.findIndex((item) => item.viewId === reference.viewId);
        if (payload.beforeViewId) targetIndex = refIdx;
        else targetIndex = refIdx + 1;
        if (targetIndex > index) targetIndex -= 1;
      } else if (payload.direction === 'up' || payload.direction === 'down') {
        targetIndex = index + (payload.direction === 'up' ? -1 : 1);
      } else if (Number.isInteger(payload.index)) {
        targetIndex = Math.max(0, Math.min(visibleOrder.length - 1, payload.index));
      } else {
        return fail('direction-required');
      }
      if (targetIndex < 0 || targetIndex >= visibleOrder.length || targetIndex === index) {
        return { ok: true, changed: false, view: viewSummary(view, state, new Set(), null), directoryRevision: prev };
      }
      const reordered = [...visibleOrder];
      reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, view);
      const removed = ordered.filter((item) => item.removedAt);
      [...reordered, ...removed].forEach((item, i) => { item.order = (i + 1) * 10; });
      return await persist(state, prev, {
        ok: true, changed: true, view: viewSummary(view, state, new Set(), null),
        order: reordered.map((item) => item.viewId),
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.moveView' });
    });
  }

  async function setHidden(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      const hidden = payload.hidden !== false;
      if (view.hidden === hidden) return { ok: true, changed: false, view: viewSummary(view, state, new Set(), null), directoryRevision: prev };
      view.hidden = hidden;
      return await persist(state, prev, { ok: true, changed: true, view: viewSummary(view, state, new Set(), null) }, { operationId: cleanOperationId(payload.operationId), method: 'console.hideView' });
    });
  }

  async function removeView(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return { ok: true, changed: false, removed: true, viewId: view.viewId, directoryRevision: prev };
      view.removedAt = stamp();
      return await persist(state, prev, {
        ok: true, changed: true, removed: true, viewId: view.viewId, number: view.number,
        note: 'view-removed-only-no-data-or-task-change',
      }, { operationId: op, method: 'console.removeView' });
    });
  }

  async function restoreView(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (!view.removedAt) return { ok: true, changed: false, view: viewSummary(view, state, new Set(), null), directoryRevision: prev };
      view.removedAt = null;
      return await persist(state, prev, { ok: true, changed: true, view: viewSummary(view, state, new Set(), null) }, { operationId: cleanOperationId(payload.operationId), method: 'console.restoreView' });
    });
  }

  async function setHome(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      if (payload.viewId !== null && payload.viewId !== undefined) {
        const view = state.views[payload.viewId];
        if (!view) return fail('view-not-found');
        if (view.removedAt) return fail('view-removed');
      }
      state.preferences.homeViewId = payload.viewId ?? null;
      return await persist(state, prev, { ok: true, changed: true, homeViewId: state.preferences.homeViewId }, { operationId: cleanOperationId(payload.operationId), method: 'console.setHome' });
    });
  }

  async function setPreferences(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      if (typeof payload.tabBarHidden === 'boolean') state.preferences.tabBarHidden = payload.tabBarHidden;
      if (typeof payload.unreadCountsEnabled === 'boolean') state.preferences.unreadCountsEnabled = payload.unreadCountsEnabled;
      return await persist(state, prev, { ok: true, changed: true, preferences: { ...state.preferences } }, { operationId: cleanOperationId(payload.operationId), method: 'console.setPreferences' });
    });
  }

  async function claimLegacy(payload = {}) {
    const legacy = await readLegacy();
    if (!legacy.ok) return legacy;
    const record = legacy.scopes[payload.legacyScopeKey];
    if (!record) return fail('legacy-layout-not-found');
    const checked = cleanTarget(payload.target ?? {});
    if (!checked.ok) return checked;
    const verified = await verifyTarget(checked.value);
    if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? 'target-invalid' });
    const canonical = canonicalTarget(verified, checked.value);
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      if (state.legacy.imported[payload.legacyScopeKey]) return fail('legacy-layout-already-claimed', { viewId: state.legacy.imported[payload.legacyScopeKey].viewId });
      const view = makeView(state, canonical, { origin: { kind: 'legacy-layout', scopeKey: payload.legacyScopeKey, legacyRevision: record.revision } });
      view.layout = {
        initialized: true, selectedCardIds: [...record.selectedCardIds], revision: record.revision,
        updatedAt: record.updatedAt ?? null, clearedAt: record.clearedAt ?? null,
        restoredLegacyAt: record.restoredLegacyAt ?? null, options: { compact: false },
      };
      state.views[view.viewId] = view;
      state.legacy.imported[payload.legacyScopeKey] = { viewId: view.viewId, importedAt: stamp() };
      state.preferences.lastSelectedViewId = view.viewId;
      return await persist(state, prev, { ok: true, changed: true, view: viewSummary(view, state, new Set(), verified) }, { operationId: cleanOperationId(payload.operationId), method: 'console.claimLegacy' });
    });
  }

  async function layoutAction(action, payload = {}) {
    return serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const prevDirectory = state.directoryRevision;
      const view = state.views[payload.viewId];
      if (!view) return fail('view-not-found');
      if (view.removedAt) return fail('view-removed');
      if (Number.isInteger(payload.expectedDirectoryRevision) && payload.expectedDirectoryRevision !== prevDirectory) {
        return fail('stale-directory', { currentRevision: prevDirectory });
      }
      if (Number.isInteger(payload.expectedTargetRevision) && payload.expectedTargetRevision !== view.targetRevision) {
        return fail('view-target-changed', { currentTargetRevision: view.targetRevision });
      }
      if (payload.expectedRevision !== undefined && payload.expectedRevision !== view.layout.revision) {
        return fail('stale-layout', { current: layoutView(view), directoryRevision: prevDirectory });
      }
      const layout = clone(view.layout);
      let selected = [...layout.selectedCardIds];
      let changed = false;
      let clearedAt = layout.clearedAt ?? null;
      const timestamp = stamp();
      if (action === 'add' || action === 'remove' || action === 'move') {
        if (typeof payload.cardId !== 'string' || !CARD_ID.test(payload.cardId)) return fail('invalid-card-id');
        if (action === 'add') {
          if (!selected.includes(payload.cardId)) { selected.push(payload.cardId); changed = true; clearedAt = null; }
        } else if (action === 'remove') {
          if (selected.includes(payload.cardId)) { selected = selected.filter((id) => id !== payload.cardId); changed = true; }
        } else {
          if (!['up', 'down'].includes(payload.direction)) return fail('invalid-direction');
          const index = selected.indexOf(payload.cardId);
          if (index < 0) return fail('card-not-selected');
          const target = index + (payload.direction === 'up' ? -1 : 1);
          if (target >= 0 && target < selected.length) { [selected[index], selected[target]] = [selected[target], selected[index]]; changed = true; }
        }
      } else if (action === 'clear') {
        if (selected.length > 0 || !layout.initialized || !layout.clearedAt) changed = true;
        selected = []; clearedAt = timestamp; layout.initialized = true;
      } else if (action === 'restore-legacy') {
        selected = [...LEGACY_OVERVIEW_CARD_IDS]; clearedAt = null; layout.initialized = true; changed = true;
      } else if (action === 'options') {
        const compact = payload.compact === true;
        if (layout.options.compact !== compact) { layout.options.compact = compact; changed = true; }
      } else return fail('invalid-action');
      if (payload.expectedRevision !== undefined && payload.expectedRevision !== view.layout.revision) {
        return fail('stale-layout', { current: layoutView(view), directoryRevision: prevDirectory });
      }
      if (!changed && view.layout.initialized) return { ok: true, changed: false, layout: layoutView(view), directoryRevision: prevDirectory };
      layout.selectedCardIds = selected;
      layout.clearedAt = clearedAt;
      layout.initialized = true;
      layout.revision = view.layout.revision + 1;
      layout.updatedAt = timestamp;
      if (action === 'restore-legacy') layout.restoredLegacyAt = timestamp;
      view.layout = layout;
      return await persist(state, prevDirectory, {
        ok: true, changed: true, layout: layoutView(view),
      }, { operationId: cleanOperationId(payload.operationId), method: `console.layout.${action}` });
    });
  }

  async function copyLayoutPreview(payload = {}) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const source = state.views[payload.sourceViewId];
    const target = state.views[payload.targetViewId];
    if (!source || !target) return fail('view-not-found');
    if (source.removedAt || target.removedAt) return fail('view-removed');
    if (source.viewId === target.viewId) return fail('copy-same-view');
    const allowed = new Set(Array.isArray(payload.allowedCardIds) && payload.allowedCardIds.length > 0
      ? payload.allowedCardIds.filter((id) => CONSOLE_CARD_IDS.includes(id)) : CONSOLE_CARD_IDS);
    const sourceIds = source.layout.selectedCardIds;
    const cardIds = sourceIds.filter((id) => allowed.has(id));
    const skipped = sourceIds.filter((id) => !allowed.has(id));
    const options = { compact: source.layout.options?.compact === true };
    const previewId = newId('cpy');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    previews.set(previewId, {
      kind: 'copy-layout', previewId, expiresAtUtcMs,
      sourceViewId: source.viewId, targetViewId: target.viewId,
      sourceLayoutRevision: source.layout.revision, targetLayoutRevision: target.layout.revision,
      targetRevision: target.targetRevision,
      directoryRevision: state.directoryRevision,
      cardIds: [...cardIds], skipped: [...skipped], options,
    });
    const sourceLabel = source.label ?? state.fish[source.fishId]?.label ?? defaultLabel(source, 'zh');
    const targetLabel = target.label ?? state.fish[target.fishId]?.label ?? defaultLabel(target, 'zh');
    return {
      ok: true, previewId, expiresAtUtcMs,
      source: { viewId: source.viewId, label: sourceLabel, number: source.number, fishId: source.fishId },
      target: { viewId: target.viewId, label: targetLabel, number: target.number, fishId: target.fishId },
      cardIds, skippedCardIds: skipped, displayOptions: options,
      copies: ['card-identifiers', 'card-order', 'display-options'],
      excludes: ['content', 'cache', 'identity', 'authorization', 'tasks', 'private-source-references'],
      directoryRevision: state.directoryRevision,
    };
  }

  async function copyLayoutApply(payload = {}) {
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'copy-layout') return fail('preview-not-found');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) {
        previews.delete(preview.previewId);
        return read.code === 'stale-directory' ? fail('preview-stale', { reason: 'directory-changed' }) : read;
      }
      const state = read.state;
      const source = state.views[preview.sourceViewId];
      const target = state.views[preview.targetViewId];
      if (!source || !target) return fail('preview-stale', { reason: 'view-missing' });
      if (source.removedAt || target.removedAt) return fail('preview-stale', { reason: 'view-removed' });
      if (source.layout.revision !== preview.sourceLayoutRevision || target.layout.revision !== preview.targetLayoutRevision
        || target.targetRevision !== preview.targetRevision) {
        previews.delete(preview.previewId);
        return fail('preview-stale', { reason: 'layout-changed' });
      }
      const previousRevision = state.directoryRevision;
      target.layout = {
        ...target.layout,
        initialized: true,
        selectedCardIds: [...preview.cardIds],
        options: { compact: preview.options.compact === true },
        clearedAt: null,
        revision: target.layout.revision + 1,
        updatedAt: stamp(),
      };
      previews.delete(preview.previewId);
      return await persist(state, previousRevision, {
        ok: true, changed: true, layout: layoutView(target),
        sourceUntouched: true, copiedCardCount: preview.cardIds.length, skippedCardCount: preview.skipped.length,
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.copyLayoutApply' });
    });
  }

  async function rebindPreview(payload = {}) {
    if (!VIEW_ID.test(payload.viewId ?? '')) return fail('view-not-found');
    const checked = cleanTarget(payload.target ?? {});
    if (!checked.ok) return checked;
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const view = state.views[payload.viewId];
    if (!view) return fail('view-not-found');
    if (view.removedAt) return fail('view-removed');
    let verified;
    try { verified = await verifyTarget(checked.value); }
    catch { verified = fail('target-verification-unavailable'); }
    if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? 'target-invalid' });
    const canonical = canonicalTarget(verified, checked.value);
    const oldTarget = clone(view.target);
    const resolvedFishId = fishIdForTarget(state, canonical);
    let tasks = [];
    if (typeof listTasks === 'function') {
      try { tasks = safeTaskList(await listTasks({ previous: oldTarget, next: canonical })); } catch { tasks = []; }
    }
    const previewId = newId('rbd');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    previews.set(previewId, {
      kind: 'rebind', previewId, expiresAtUtcMs, viewId: view.viewId,
      oldTarget, newTarget: canonical, targetRevision: view.targetRevision,
      individualId: resolvedFishId,
      directoryRevision: state.directoryRevision, tasks, verifiedTarget: {
        workspaceId: verified.verified.workspaceId, workspaceName: verified.verified.workspaceName,
        sessionId: verified.verified.sessionId ?? null, sessionLabel: verified.verified.sessionLabel ?? null,
      },
    });
    return {
      ok: true, previewId, expiresAtUtcMs, viewId: view.viewId, number: view.number,
      label: view.label ?? state.fish[view.fishId]?.label ?? defaultLabel(view, 'zh'),
      oldTarget, newTarget: canonical, target: previews.get(previewId).verifiedTarget,
      individualId: resolvedFishId,
      targetRevision: view.targetRevision, directoryRevision: state.directoryRevision,
      tasks, noAutomaticAction: {
        dataDeleted: false, dataMoved: false, authorizationGranted: false,
        tasksStopped: false, tasksCreated: false, globalSelectionChanged: false,
      },
      individualImpact: individualImpactReport(state, oldTarget, canonical, view),
      notice: 'Only this view will point at the new target. Existing data, authorizations and tasks stay where they are; stop them separately in their original owner.',
    };
  }

  /**
   * Q636 read-only migration impact for a view target change. It never moves
   * data, channel bindings, expression overrides, grants or tasks. Rebinding a
   * view is explicitly NOT an individual migration.
   */
  function individualImpactReport(state, oldTarget, newTarget, view = null) {
    const oldKey = oldTarget?.workspaceId && typeof oldTarget?.sessionId === 'string' && oldTarget.sessionId
      ? channelKey(oldTarget.workspaceId, oldTarget.sessionId) : null;
    const newKey = newTarget?.workspaceId && typeof newTarget?.sessionId === 'string' && newTarget.sessionId
      ? channelKey(newTarget.workspaceId, newTarget.sessionId) : null;
    const simplifyChannel = (channel) => channel ? {
      channelId: channel.channelId ?? null, workspaceId: channel.workspaceId ?? null,
      sessionId: channel.sessionId ?? null, individualId: channel.individualId ?? null,
      status: channel.status ?? null,
    } : null;
    const oldChannel = oldKey ? state.channels[oldKey] ?? null : null;
    const newChannel = newKey ? state.channels[newKey] ?? null : null;
    const oldIndividualId = view?.fishId ?? oldChannel?.individualId ?? null;
    const newIndividualId = (newChannel && newChannel.status === 'active' ? newChannel.individualId : null)
      ?? (newTarget?.workspaceId ? fishIdForWorkspace(newTarget.workspaceId) : null);
    const pending = (Array.isArray(state.individualMigration?.pending) ? state.individualMigration.pending : [])
      .filter((item) => isRecord(item) && !item.resolvedAt
        && ((oldKey && item.channelKey === oldKey) || (newKey && item.channelKey === newKey)))
      .map((item) => ({
        kind: item.kind ?? null, channelKey: item.channelKey ?? null, reason: item.reason ?? null,
        individualIds: Array.isArray(item.individualIds) ? [...item.individualIds] : [],
        anomalies: Array.isArray(item.anomalies) ? clone(item.anomalies) : [],
      }));
    return {
      ok: true, readOnly: true, mode: 'preview-only', viewRebindIsNotIndividualMigration: true,
      oldTarget: oldTarget ? clone(oldTarget) : null,
      newTarget: newTarget ? clone(newTarget) : null,
      oldIndividualId, newIndividualId,
      oldChannel: simplifyChannel(oldChannel), newChannel: simplifyChannel(newChannel),
      retained: [
        { key: 'view-identity', label: { zh: '视图 ID、编号、名称与布局', en: 'View id, number, name and layout' }, value: view ? { viewId: view.viewId, number: view.number } : null },
        { key: 'individuals', label: { zh: '全部个体档案与个体表达设置', en: 'All individual records and individual expression settings' }, value: 'unchanged' },
        { key: 'old-target-data', label: { zh: '旧目标的工作区/会话记录、日记、记忆与布局', en: 'Records, diaries, memory and layouts at the old target' }, value: oldTarget ? clone(oldTarget) : null },
        { key: 'old-authorizations', label: { zh: '旧目标的既有授权与后台任务', en: 'Existing authorizations and background tasks at the old target' }, value: 'not moved, not stopped' },
        { key: 'channel-bindings', label: { zh: '渠道绑定（改绑视图不会修改渠道绑定）', en: 'Channel bindings (rebinding a view never changes them)' }, value: 'unchanged' },
        { key: 'channel-overrides', label: { zh: '各渠道表达覆盖（按个体 + 渠道拥有）', en: 'Channel expression overrides (owned per individual + channel)' }, value: 'unchanged' },
      ],
      changes: [
        { key: 'view-target', label: { zh: '视图目标', en: 'View target' }, from: oldTarget ? clone(oldTarget) : null, to: newTarget ? clone(newTarget) : null },
        { key: 'view-individual', label: { zh: '视图显示的个体（由渠道绑定解析，否则回退工作区个体）', en: 'Displayed individual (resolved from channel binding, else workspace individual)' }, from: oldIndividualId, to: newIndividualId },
        { key: 'new-target-channel', label: { zh: '新目标的渠道绑定', en: 'Channel binding at the new target' }, from: null, to: simplifyChannel(newChannel) },
      ],
      pending,
      noDataMoved: true, noGrantsMoved: true, noTasksStopped: true, noTasksCreated: true,
      reauthorizationRequired: [
        { module: 'A 心跳', scope: 'installation single slot', zh: '心跳是安装级单槽；改绑视图不会改目标、复制或重新授权。', en: 'Heartbeat is an installation single slot; rebinding never retargets, copies or re-grants it.' },
        { module: 'F 自主行为 / 自主生活', scope: 'installation single slot', zh: '策略与授权原样保留；新目标不会自动获得授权。', en: 'Policy and grants stay as-is; the new target gains no grant automatically.' },
        { module: 'H 记忆（读取/上下文）', scope: 'workspace/session + audience', zh: '旧授权不迁移；新工作区/会话需使用 H 自己的预览与授权。', en: 'Existing grants do not move; the new workspace/session needs H own preview and grant.' },
        { module: 'F 日记', scope: 'session + audience', zh: '旧日记留在原来源会话与受众；新目标不继承。', en: 'Old diaries stay with their originating session and audience; the new target does not inherit them.' },
        { module: 'G 主动沟通 / 联系', scope: 'session + audience', zh: '主动投递资格不迁移；需在 G 按新目标另行预览确认。', en: 'Proactive delivery eligibility does not move; preview and confirm it separately in G for the new target.' },
        { module: 'J 知识 / 学习', scope: 'workspace / session', zh: '资料来源与学习方向随原作用域；新工作区/会话按自身授权处理。', en: 'Sources and learning directions stay with their original scope; the new workspace/session uses its own authorization.' },
      ],
      notice: 'View rebind only changes what this view looks at. It is not an individual migration: no individual, channel binding, expression override, record, authorization or task is moved, copied, deleted, stopped or created.',
    };
  }

  /** Read-only Q636 impact probe. Accepts {viewId?, target}. No preview is stored. */
  async function migrationImpact(payload = {}) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    let view = null;
    let oldTarget = null;
    if (typeof payload.viewId === 'string' && payload.viewId) {
      view = state.views[payload.viewId] ?? null;
      if (!view) return fail('view-not-found');
      oldTarget = view.target ? clone(view.target) : null;
    }
    let newTarget;
    if (payload.target && typeof payload.target === 'object') {
      const checked = cleanTarget(payload.target);
      if (!checked.ok) return checked;
      let verified;
      try { verified = await verifyTarget(checked.value); }
      catch { verified = fail('target-verification-unavailable'); }
      if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? verified?.code ?? 'target-invalid' });
      newTarget = canonicalTarget(verified, checked.value);
    } else if (oldTarget) {
      newTarget = clone(oldTarget);
    } else {
      return fail('target-required');
    }
    return { directoryRevision: state.directoryRevision, ...individualImpactReport(state, oldTarget, newTarget, view) };
  }

  async function rebindApply(payload = {}) {
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'rebind') return fail('preview-not-found');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) {
        previews.delete(preview.previewId);
        return read.code === 'stale-directory' ? fail('preview-stale', { reason: 'directory-changed' }) : read;
      }
      const state = read.state;
      const view = state.views[preview.viewId];
      if (!view) return fail('preview-stale', { reason: 'view-missing' });
      if (view.removedAt) return fail('preview-stale', { reason: 'view-removed' });
      if (view.targetRevision !== preview.targetRevision) {
        previews.delete(preview.previewId);
        return fail('view-target-changed', { currentTargetRevision: view.targetRevision });
      }
      // Re-verify at confirmation. A preview alone never authorizes the move.
      let verified;
      try { verified = await verifyTarget(preview.newTarget); }
      catch { verified = fail('target-verification-unavailable'); }
      if (!verified?.ok) {
        previews.delete(preview.previewId);
        return fail('target-invalid', { reason: verified?.failure?.reason ?? 'target-invalid' });
      }
      const previousRevision = state.directoryRevision;
      view.target = clone(preview.newTarget);
      view.targetRevision += 1;
      const resolvedFishId = typeof preview.individualId === 'string' && state.fish[preview.individualId]
        ? preview.individualId : fishIdForTarget(state, view.target);
      view.fishId = resolvedFishId;
      ensureFish(state, view.target.workspaceId, verified.verified.workspaceName ?? null, resolvedFishId);
      enterFish(state, view.target.workspaceId, view.target.sessionId ?? null);
      previews.delete(preview.previewId);
      return await persist(state, previousRevision, {
        ok: true, changed: true, view: viewSummary(view, state, new Set(), verified),
        action: 'view-rebound-only', tasksStopped: 0, tasksCreated: 0, dataMoved: 0,
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.rebindApply' });
    });
  }

  async function unbindPreview(payload = {}) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const view = state.views[payload.viewId];
    if (!view) return fail('view-not-found');
    if (view.removedAt) return fail('view-removed');
    let tasks = [];
    if (typeof listTasks === 'function') {
      try { tasks = safeTaskList(await listTasks({ previous: view.target, next: null })); } catch { tasks = []; }
    }
    const previewId = newId('ubd');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    previews.set(previewId, {
      kind: 'unbind', previewId, expiresAtUtcMs, viewId: view.viewId,
      oldTarget: clone(view.target), targetRevision: view.targetRevision,
      directoryRevision: state.directoryRevision, tasks,
    });
    return {
      ok: true, previewId, expiresAtUtcMs, viewId: view.viewId, oldTarget: view.target,
      tasks, directoryRevision: state.directoryRevision,
      notice: 'The view and its layout are kept, but it will show no fish data until rebound. Data and background tasks are not deleted or stopped.',
    };
  }

  async function unbindApply(payload = {}) {
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'unbind') return fail('preview-not-found');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) { previews.delete(preview.previewId); return read.code === 'stale-directory' ? fail('preview-stale') : read; }
      const state = read.state;
      const view = state.views[preview.viewId];
      if (!view) return fail('preview-stale');
      if (view.removedAt) return fail('view-removed');
      if (view.targetRevision !== preview.targetRevision) return fail('view-target-changed');
      const previousRevision = state.directoryRevision;
      view.target = null;
      view.targetRevision += 1;
      previews.delete(preview.previewId);
      return await persist(state, previousRevision, {
        ok: true, changed: true, view: viewSummary(view, state, new Set(), fail('target-missing')),
        action: 'view-unbound-only', tasksStopped: 0, dataDeleted: 0,
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.unbindApply' });
    });
  }

  async function createIndividualPreview(payload = {}) {
    const name = cleanLabel(payload.label);
    if (!name.ok) return name;
    if (!name.value) return fail('individual-name-required');
    const checked = cleanDisplayPatch({
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.avatar !== undefined ? { avatar: payload.avatar } : {}),
      ...(payload.emoji !== undefined ? { emoji: payload.emoji } : {}),
    });
    if (!checked.ok) return checked;
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const previewId = newId('indprev');
    const confirmationToken = randomUUID().replace(/-/g, '');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    const workspaceId = typeof payload.workspaceId === 'string' && payload.workspaceId ? payload.workspaceId : '';
    previews.set(previewId, {
      kind: 'create-individual', previewId, confirmationToken, expiresAtUtcMs,
      directoryRevision: state.directoryRevision,
      draft: {
        label: name.value, color: checked.value.color ?? null, avatar: checked.value.avatar ?? null,
        emoji: checked.value.emoji ?? null, workspaceId,
        workspaceNameHint: typeof payload.workspaceNameHint === 'string' ? payload.workspaceNameHint.slice(0, 120) : null,
      },
    });
    const sameName = Object.values(state.fish).filter((fish) => fish.status !== 'archived' && fish.label === name.value);
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, wrote: false,
      directoryRevision: state.directoryRevision,
      preview: {
        kind: 'create-individual', label: name.value, color: checked.value.color ?? null,
        avatar: checked.value.avatar ?? null, emoji: checked.value.emoji ?? null,
        sameNameCount: sameName.length,
        sameNameShortIds: sameName.map((fish) => fish.fishId.slice(-6)),
        warnings: sameName.length > 0 ? ['duplicate-name-allowed-short-id-distinguishes'] : [],
        createsActivity: false, grantsPermissions: false,
      },
      note: '打开表单、取消、双击或刷新都不会创建；只有携带此预览的确认才会写入。',
    };
  }

  async function createIndividualApply(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    return serialized(async () => {
      const op = cleanOperationId(payload.operationId);
      if (op) {
        const prior = await readState();
        if (prior.ok) {
          const saved = storedOperation(prior.state, op);
          if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prior.state.directoryRevision };
        }
      }
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'create-individual') return fail('preview-not-found');
      if (preview.confirmationToken !== payload.confirmationToken) return fail('confirmation-token-invalid');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) { previews.delete(preview.previewId); return read.code === 'stale-directory' ? fail('preview-stale') : read; }
      const state = read.state;
      const prev = state.directoryRevision;
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      const fishId = `fish_${hashHex(randomUUID(), 32)}`;
      const fish = {
        fishId, workspaceId: preview.draft.workspaceId,
        workspaceNameHint: preview.draft.workspaceNameHint,
        label: preview.draft.label, color: preview.draft.color, avatar: preview.draft.avatar, emoji: preview.draft.emoji,
        addedAt: stamp(), status: 'active', origin: { kind: 'created-individual' },
      };
      state.fish[fishId] = fish;
      previews.delete(preview.previewId);
      return await persist(state, prev, {
        ok: true, changed: true, individual: fishSummary(fish), previewId: preview.previewId,
      }, { operationId: op, method: 'console.createIndividualApply' });
    });
  }

  async function previewIndividualAvatar(payload = {}) {
    const fish = (await readWithMigration());
    if (!fish.ok) return fish;
    if (!fish.state.fish[payload.individualId]) return fail('fish-not-found');
    const parsed = parseAvatarImageDataUrl(payload.dataUrl);
    if (!parsed.ok) return parsed;
    const previewId = newId('avprev');
    const confirmationToken = randomUUID().replace(/-/g, '');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    previews.set(previewId, {
      kind: 'individual-avatar', previewId, confirmationToken, expiresAtUtcMs,
      directoryRevision: fish.state.directoryRevision, individualId: payload.individualId,
      mime: parsed.mime, base64: parsed.base64, bytes: parsed.bytes,
      dataUrl: `data:${parsed.mime};base64,${parsed.base64}`,
    });
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, wrote: false,
      individualId: payload.individualId, mime: parsed.mime, bytes: parsed.bytes,
      previewDataUrl: `data:${parsed.mime};base64,${parsed.base64}`,
      limits: { maxBytes: MAX_AVATAR_BYTES, formats: ['png', 'jpeg', 'webp'], upload: false },
      note: '图片只在本地预览；确认后保存本地副本，不上传。',
    };
  }

  async function applyIndividualAvatar(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'individual-avatar') return fail('preview-not-found');
      if (preview.confirmationToken !== payload.confirmationToken) return fail('confirmation-token-invalid');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) { previews.delete(preview.previewId); return read.code === 'stale-directory' ? fail('preview-stale') : read; }
      const state = read.state;
      const fish = state.fish[preview.individualId];
      if (!fish) { previews.delete(preview.previewId); return fail('fish-not-found'); }
      const prev = state.directoryRevision;
      fish.avatarImage = preview.dataUrl;
      fish.avatarMime = preview.mime;
      fish.avatarUpdatedAt = stamp();
      fish.avatar = null; // a local image replaces the preset avatar
      previews.delete(preview.previewId);
      return await persist(state, prev, {
        ok: true, changed: true, individual: fishSummary(fish), previewId: preview.previewId,
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.applyIndividualAvatar' });
    });
  }

  async function resetIndividualAvatar(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const fish = state.fish[payload.individualId];
      if (!fish) return fail('fish-not-found');
      const prev = state.directoryRevision;
      const changed = Boolean(fish.avatarImage || fish.avatar);
      if (!changed) return { ok: true, changed: false, individual: fishSummary(fish), directoryRevision: prev };
      fish.avatarImage = null; fish.avatarMime = null; fish.avatar = null; fish.avatarUpdatedAt = stamp();
      return await persist(state, prev, {
        ok: true, changed: true, individual: fishSummary(fish),
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.resetIndividualAvatar' });
    });
  }

  async function individualLifecycleSnapshot(payload = {}) {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    const fish = state.fish[payload.individualId];
    if (!fish) return fail('fish-not-found');
    const views = Object.values(state.views).filter((view) => view.fishId === fish.fishId)
      .sort((a, b) => a.order - b.order)
      .map((view) => ({
        viewId: view.viewId, number: view.number, label: view.label ?? fish.label ?? null,
        hidden: view.hidden === true, removed: Boolean(view.removedAt), removedAt: view.removedAt ?? null,
        target: view.target ?? null,
      }));
    const channels = Object.values(state.channels).filter((channel) => channel.individualId === fish.fishId).map((channel) => channelView(channel, state));
    const displayGrants = (state.displayGrants ?? []).filter((grant) => grant.fishId === fish.fishId && !grant.revokedAt)
      .map((grant) => ({ grantId: grant.grantId, viewId: grant.viewId ?? null, fields: Object.keys(grant.fields ?? {}) }));
    const pendingProposals = (state.proposals ?? []).filter((proposal) => proposal.fishId === fish.fishId && proposal.status === 'pending-owner')
      .map((proposal) => ({ proposalId: proposal.proposalId, fields: Object.keys(proposal.fields ?? {}) }));
    const channelKeys = channels.map((channel) => channel.channelKey);
    const migrationPending = (Array.isArray(state.individualMigration?.pending) ? state.individualMigration.pending : [])
      .filter((item) => isRecord(item)
        && ((Array.isArray(item.individualIds) && item.individualIds.includes(fish.fishId))
          || (typeof item.individualId === 'string' && item.individualId === fish.fishId)
          || (typeof item.channelKey === 'string' && channelKeys.includes(item.channelKey))))
      .map((item) => ({
        kind: item.kind ?? null, channelKey: item.channelKey ?? null, reason: item.reason ?? null,
        resolvedAt: item.resolvedAt ?? null, individualIds: Array.isArray(item.individualIds) ? [...item.individualIds] : [],
      }));
    return {
      ok: true, directoryRevision: state.directoryRevision,
      individual: fishSummary(fish), views, channels, displayGrants, pendingProposals, migrationPending,
    };
  }

  async function applyIndividualLifecycle(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    if (!['archive', 'restore', 'delete'].includes(payload.action)) return fail('lifecycle-action-invalid');
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const fish = state.fish[payload.individualId];
      if (!fish) return fail('fish-not-found');
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      if (payload.action === 'archive') {
        if (fish.status === 'archived') return { ok: true, changed: false, individual: fishSummary(fish), directoryRevision: prev };
        fish.status = 'archived'; fish.archivedAt = stamp(); fish.archivedBy = typeof payload.actor === 'string' ? payload.actor.slice(0, 60) : 'owner';
        return await persist(state, prev, {
          ok: true, changed: true, action: 'archive', individual: fishSummary(fish),
        }, { operationId: op, method: 'console.applyIndividualLifecycle' });
      }
      if (payload.action === 'restore') {
        if (fish.status !== 'archived') return { ok: true, changed: false, individual: fishSummary(fish), directoryRevision: prev };
        fish.status = 'active'; fish.restoredAt = stamp(); fish.archivedAt = null;
        return await persist(state, prev, {
          ok: true, changed: true, action: 'restore', individual: fishSummary(fish),
        }, { operationId: op, method: 'console.applyIndividualLifecycle' });
      }
      // Permanent delete: only the individual record and its presentation
      // references are removed here. Any channel must already be unbound and
      // the caller re-checks all data probes; this primitive never touches
      // another individual or any module ledger.
      const channels = Object.values(state.channels).filter((channel) => channel.individualId === fish.fishId);
      if (channels.length > 0) return fail('individual-channels-present', { channelKeys: channels.map((channel) => channelKey(channel.workspaceId, channel.sessionId)) });
      const currentViews = Object.values(state.views).filter((view) => view.fishId === fish.fishId).map((view) => view.viewId).sort();
      if (Array.isArray(payload.expectedViewIds)) {
        const expected = [...new Set(payload.expectedViewIds)].sort();
        if (JSON.stringify(expected) !== JSON.stringify(currentViews)) return fail('preview-stale', { reason: 'view-set-changed' });
      }
      const removedViewIds = [];
      for (const view of Object.values(state.views)) {
        if (view.fishId !== fish.fishId) continue;
        removedViewIds.push(view.viewId);
        delete state.views[view.viewId];
      }
      const removedGrantIds = [];
      state.displayGrants = (state.displayGrants ?? []).filter((grant) => {
        if (grant.fishId !== fish.fishId) return true;
        removedGrantIds.push(grant.grantId);
        return false;
      });
      const removedProposalIds = [];
      state.proposals = (state.proposals ?? []).filter((proposal) => {
        if (proposal.fishId !== fish.fishId) return true;
        removedProposalIds.push(proposal.proposalId);
        return false;
      });
      if (state.preferences?.homeViewId && removedViewIds.includes(state.preferences.homeViewId)) state.preferences.homeViewId = null;
      if (state.preferences?.lastSelectedViewId && removedViewIds.includes(state.preferences.lastSelectedViewId)) state.preferences.lastSelectedViewId = null;
      delete state.fish[fish.fishId];
      return await persist(state, prev, {
        ok: true, changed: true, action: 'delete', individualId: fish.fishId,
        removedViewIds, removedGrantIds, removedProposalIds,
        dataTouched: { otherIndividuals: false, moduleLedgers: false, legacyWorkspaceData: false },
      }, { operationId: op, method: 'console.applyIndividualLifecycle' });
    });
  }

  async function createIndividual(payload = {}) {
    const checked = cleanDisplayPatch({
      ...(payload.label !== undefined ? { label: payload.label } : {}),
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.avatar !== undefined ? { avatar: payload.avatar } : {}),
      ...(payload.emoji !== undefined ? { emoji: payload.emoji } : {}),
    });
    if (!checked.ok) return checked;
    // 4.16.1 validates every fish.workspaceId as a string. An individual is
    // not owned by a workspace, so use the empty string instead of null; this
    // keeps console-views.json readable by the previous release.
    const workspaceId = typeof payload.workspaceId === 'string' && payload.workspaceId ? payload.workspaceId : '';
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const op = cleanOperationId(payload.operationId);
      const saved = storedOperation(state, op);
      if (saved) return { ...clone(saved.result), idempotent: true, directoryRevision: prev };
      const fishId = `fish_${hashHex(randomUUID(), 32)}`;
      const fish = {
        fishId, workspaceId,
        workspaceNameHint: typeof payload.workspaceNameHint === 'string' ? payload.workspaceNameHint.slice(0, 120) : null,
        label: checked.value.label ?? null, color: checked.value.color ?? null,
        avatar: checked.value.avatar ?? null, emoji: checked.value.emoji ?? null,
        addedAt: stamp(), origin: { kind: 'created-individual' },
      };
      state.fish[fishId] = fish;
      return await persist(state, prev, {
        ok: true, changed: true, individual: fishSummary(fish),
      }, { operationId: op, method: 'console.createIndividual' });
    });
  }

  async function setIndividualDisplay(payload = {}) {
    const checked = cleanDisplayPatch({
      ...(payload.label !== undefined ? { label: payload.label } : {}),
      ...(payload.color !== undefined ? { color: payload.color } : {}),
      ...(payload.avatar !== undefined ? { avatar: payload.avatar } : {}),
      ...(payload.emoji !== undefined ? { emoji: payload.emoji } : {}),
    });
    if (!checked.ok) return checked;
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const prev = state.directoryRevision;
      const fish = state.fish[payload.individualId];
      if (!fish) return fail('fish-not-found');
      for (const field of CONSOLE_DISPLAY_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(checked.value, field)) {
          fish[field] = checked.value[field];
          if (field === 'avatar') {
            fish.avatarImage = null; fish.avatarMime = null; fish.avatarUpdatedAt = stamp();
          }
        }
      }
      return await persist(state, prev, {
        ok: true, changed: true, individual: fishSummary(fish),
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.setIndividualDisplay' });
    });
  }

  async function bindChannelPreview(payload = {}) {
    const individualId = payload.individualId;
    if (typeof individualId !== 'string' || !FISH_ID.test(individualId)) return fail('fish-not-found');
    const checked = cleanTarget(payload.target ?? {});
    if (!checked.ok) return checked;
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    if (!state.fish[individualId]) return fail('fish-not-found');
    if (state.fish[individualId].status === 'archived') return fail('individual-archived');
    let verified;
    try { verified = await verifyTarget(checked.value); }
    catch { verified = fail('target-verification-unavailable'); }
    if (!verified?.ok) return fail('target-invalid', { reason: verified?.failure?.reason ?? 'target-invalid' });
    const canonical = canonicalTarget(verified, checked.value);
    if (!canonical.sessionId) return fail('session-required');
    const key = channelKey(canonical.workspaceId, canonical.sessionId);
    const existing = state.channels[key] ?? null;
    const conflict = existing && existing.status === 'active' && existing.individualId !== individualId;
    const previewId = newId('bnd');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    previews.set(previewId, {
      kind: 'bind-channel', previewId, expiresAtUtcMs, individualId, target: canonical,
      directoryRevision: state.directoryRevision, previous: existing ? clone(existing) : null,
      conflict: Boolean(conflict),
    });
    return {
      ok: true, previewId, expiresAtUtcMs, individualId, target: canonical,
      existing: existing ? channelView(existing, state) : null,
      conflict: Boolean(conflict),
      conflictKind: conflict ? 'channel-bound-to-other-individual' : null,
      requiresReassignConfirmation: Boolean(conflict),
      directoryRevision: state.directoryRevision,
      dataMoved: false, dataDeleted: false, authorizationGranted: false, tasksChanged: false,
      notice: 'Binding a session to an individual routes only this session\'s display and per-individual settings. Records, grants and background tasks keep their own scopes and are not moved or duplicated.',
    };
  }

  async function bindChannelApply(payload = {}) {
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview || preview.kind !== 'bind-channel') return fail('preview-not-found');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = await guarded(preview.directoryRevision);
      if (!read.ok) {
        previews.delete(preview.previewId);
        return read.code === 'stale-directory' ? fail('preview-stale', { reason: 'directory-changed' }) : read;
      }
      const state = read.state;
      if (!state.fish[preview.individualId]) {
        previews.delete(preview.previewId);
        return fail('fish-not-found');
      }
      if (state.fish[preview.individualId].status === 'archived') {
        previews.delete(preview.previewId);
        return fail('individual-archived');
      }
      const key = channelKey(preview.target.workspaceId, preview.target.sessionId);
      const existing = state.channels[key] ?? null;
      if (existing && existing.status === 'active' && existing.individualId !== preview.individualId && payload.reassignConfirmed !== true) {
        return fail('channel-bound-to-other-individual', {
          channel: channelView(existing, state), requiresReassignConfirmation: true,
        });
      }
      if (existing && existing.status === 'active' && existing.individualId === preview.individualId) {
        previews.delete(preview.previewId);
        return { ok: true, changed: false, channel: channelView(existing, state), directoryRevision: state.directoryRevision };
      }
      const previousRevision = state.directoryRevision;
      const at = stamp();
      const previousBindings = Array.isArray(existing?.previousBindings) ? existing.previousBindings.slice(-9) : [];
      if (existing) previousBindings.push({
        individualId: existing.individualId, status: existing.status,
        unboundAt: existing.status === 'unbound' ? (existing.updatedAt ?? null) : null, replacedAt: at,
      });
      const channel = {
        channelId: existing?.channelId ?? newId('ch'),
        workspaceId: preview.target.workspaceId, sessionId: preview.target.sessionId,
        individualId: preview.individualId, status: 'active',
        source: typeof payload.source === 'string' && payload.source ? payload.source.slice(0, 64) : 'owner-confirmed',
        createdAt: existing?.createdAt ?? at, updatedAt: at,
        revision: (existing?.revision ?? 0) + 1, previousBindings,
      };
      state.channels[key] = channel;
      if (state.individualMigration && Array.isArray(state.individualMigration.pending)) {
        for (const item of state.individualMigration.pending) {
          if (!isRecord(item) || item.resolvedAt || item.channelKey !== key) continue;
          // Keep the original pending record; only add the owner's confirmed
          // resolution so a restart never re-asks or re-binds it.
          item.resolvedAt = at;
          item.resolvedBy = preview.individualId;
          item.resolution = 'owner-confirmed-binding';
        }
      }
      let viewsUpdated = 0;
      for (const view of Object.values(state.views)) {
        if (view.removedAt || !view.target) continue;
        if (view.target.workspaceId !== channel.workspaceId) continue;
        if ((view.target.sessionId ?? null) !== channel.sessionId) continue;
        if (view.fishId !== preview.individualId) { view.fishId = preview.individualId; viewsUpdated += 1; }
      }
      previews.delete(preview.previewId);
      return await persist(state, previousRevision, {
        ok: true, changed: true, channel: channelView(channel, state),
        previous: existing ? channelView(existing, state) : null,
        viewsUpdated,
        dataMoved: false, dataDeleted: false, tasksChanged: false,
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.bindChannelApply' });
    });
  }

  async function unbindChannel(payload = {}) {
    const target = cleanTarget(payload.target ?? payload);
    if (!target.ok) return target;
    if (!target.value.sessionId) return fail('session-required');
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const key = channelKey(target.value.workspaceId, target.value.sessionId);
      const channel = state.channels[key];
      if (!channel) return fail('channel-not-found');
      if (channel.status !== 'active') {
        return { ok: true, changed: false, channel: channelView(channel, state), directoryRevision: state.directoryRevision };
      }
      const previousRevision = state.directoryRevision;
      channel.status = 'unbound';
      channel.updatedAt = stamp();
      channel.revision = (channel.revision ?? 0) + 1;
      return await persist(state, previousRevision, {
        ok: true, changed: true, channel: channelView(channel, state),
        dataMoved: false, dataDeleted: false, tasksStopped: false,
        note: 'channel-unbound-only-records-kept',
      }, { operationId: cleanOperationId(payload.operationId), method: 'console.unbindChannel' });
    });
  }

  function summarizeFields(fields) {
    return CONSOLE_DISPLAY_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(fields, field));
  }

  function applyProposalFields(state, proposal) {
    const fish = state.fish[proposal.fishId];
    if (!fish) return fail('fish-not-found');
    if (proposal.viewId) {
      const view = state.views[proposal.viewId];
      if (!view || view.removedAt) return fail('view-not-found');
      if (view.fishId !== proposal.fishId) return fail('display-scope-not-allowed');
      for (const field of proposal.fields) {
        if (!Object.prototype.hasOwnProperty.call(proposal.patch, field)) continue;
        view[field] = proposal.patch[field];
      }
    } else {
      for (const field of proposal.fields) {
        if (!Object.prototype.hasOwnProperty.call(proposal.patch, field)) continue;
        fish[field] = proposal.patch[field];
        if (field !== 'label') {
          for (const view of Object.values(state.views)) {
            if (view.fishId === proposal.fishId) view[field] = null;
          }
        }
      }
    }
    return { ok: true };
  }

  /**
   * Fish-side display proposal. The Agent tool resolves the caller's own
   * workspace/session from the Host session before calling this method. Other
   * fish, identity, prompts, targets and permissions are outside the schema.
   */
  async function proposeDisplay(input = {}) {
    const viewId = input.viewId ?? null;
    if (viewId !== null && !VIEW_ID.test(viewId)) return fail('view-not-found');
    const fields = summarizeFields(isRecord(input.fields) ? input.fields : {});
    if (fields.length === 0) return fail('fields-required');
    const checked = cleanDisplayPatch(input.fields);
    if (!checked.ok) return checked;
    // Migration and the proposal write are separate serialized operations so
    // this method never waits on its own queue.
    const prepared = await ensureLegacy();
    if (!prepared.ok) return prepared;
    return serialized(async () => {
      const read = await readState();
      if (!read.ok) return read;
      const state = read.state;
      const previousRevision = state.directoryRevision;
      const fish = state.fish[input.fishId];
      if (!fish) return fail('fish-not-found');
      if (viewId) {
        const view = state.views[viewId];
        if (!view) return fail('view-not-found');
        if (view.fishId !== input.fishId) return fail('display-scope-not-allowed');
      }
      const grant = state.displayGrants.find((item) => !item.revokedAt
        && item.fishId === input.fishId
        && (item.viewId === null || item.viewId === viewId)
        && fields.every((field) => item.fields.includes(field)));
      const proposal = {
        proposalId: newId('prp'), fishId: input.fishId, viewId,
        fields, patch: checked.value, status: 'pending-owner',
        source: 'self-display-proposal', createdAt: stamp(), updatedAt: stamp(),
        viaGrantId: grant?.grantId ?? null,
      };
      if (grant) {
        const applied = applyProposalFields(state, proposal);
        if (!applied.ok) return applied;
        proposal.status = 'auto-applied-by-grant';
        proposal.updatedAt = stamp();
      }
      state.proposals.push(proposal);
      while (state.proposals.length > MAX_PROPOSALS) state.proposals.shift();
      return await persist(state, previousRevision, {
        ok: true, changed: true, proposal: clone(proposal), persistedToDisplay: proposal.status === 'auto-applied-by-grant',
        allowedFields: [...CONSOLE_DISPLAY_FIELDS],
        notice: grant ? 'Applied under an explicit owner grant for own display fields.' : 'Waiting for the owner to confirm. Nothing was changed yet.',
      });
    });
  }

  async function decideProposal(payload = {}) {
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const previousRevision = state.directoryRevision;
      const proposal = state.proposals.find((item) => item.proposalId === payload.proposalId);
      if (!proposal) return fail('proposal-not-found');
      if (proposal.status !== 'pending-owner') return { ok: true, changed: false, proposal: clone(proposal), directoryRevision: previousRevision };
      if (payload.decision === 'reject') {
        proposal.status = 'rejected'; proposal.updatedAt = stamp();
      } else if (payload.decision === 'approve') {
        const applied = applyProposalFields(state, proposal);
        if (!applied.ok) return applied;
        proposal.status = 'approved'; proposal.updatedAt = stamp();
      } else return fail('decision-required');
      return await persist(state, previousRevision, { ok: true, changed: true, proposal: clone(proposal) }, { operationId: cleanOperationId(payload.operationId), method: 'console.decideProposal' });
    });
  }

  async function setDisplayGrant(payload = {}) {
    const fields = payload.fields !== undefined ? cleanFields(payload.fields) : { ok: false, code: 'fields-required' };
    return serialized(async () => {
      const read = await guarded(payload.expectedDirectoryRevision);
      if (!read.ok) return read;
      const state = read.state;
      const previousRevision = state.directoryRevision;
      if (payload.grant === false || payload.revoke === true) {
        if (typeof payload.grantId !== 'string') return fail('grant-id-required');
        const grant = state.displayGrants.find((item) => item.grantId === payload.grantId && !item.revokedAt);
        if (!grant) return fail('grant-not-found');
        grant.revokedAt = stamp();
        return await persist(state, previousRevision, { ok: true, changed: true, grant: clone(grant) }, { operationId: cleanOperationId(payload.operationId), method: 'console.revokeDisplayGrant' });
      }
      if (!fields.ok) return fields;
      const fish = state.fish[payload.fishId];
      if (!fish) return fail('fish-not-found');
      const viewId = payload.viewId ?? null;
      if (viewId !== null) {
        const view = state.views[viewId];
        if (!view) return fail('view-not-found');
        if (view.fishId !== payload.fishId) return fail('display-scope-not-allowed');
      }
      const grant = {
        grantId: newId('grt'), fishId: payload.fishId, viewId, fields: fields.value,
        createdAt: stamp(), revokedAt: null,
      };
      state.displayGrants.push(grant);
      return await persist(state, previousRevision, { ok: true, changed: true, grant: clone(grant) }, { operationId: cleanOperationId(payload.operationId), method: 'console.setDisplayGrant' });
    });
  }

  async function ownerView() {
    const read = await readWithMigration();
    if (!read.ok) return read;
    const state = read.state;
    return {
      ok: true, directoryRevision: state.directoryRevision,
      proposals: clone(state.proposals.filter((item) => item.status === 'pending-owner' || item.status === 'approved' || item.status === 'rejected' || item.status === 'auto-applied-by-grant').slice(-30)),
      displayGrants: clone(state.displayGrants),
    };
  }

  async function unreadCounts(payload = {}) {
    const cat = await catalog();
    if (!cat.ok) return cat;
    if (cat.preferences.unreadCountsEnabled !== true) return { ok: true, enabled: false, counts: [], reason: 'unread-counts-disabled' };
    const requested = Array.isArray(payload.viewIds) ? new Set(payload.viewIds.filter((id) => typeof id === 'string')) : null;
    const views = cat.views.filter((view) => !view.hidden && (!requested || requested.has(view.viewId)));
    const counts = [];
    for (const view of views) {
      if (!view.targetState.valid) {
        counts.push({ viewId: view.viewId, available: false, reason: 'target-invalid' });
        continue;
      }
      if (typeof unreadProvider !== 'function') {
        counts.push({ viewId: view.viewId, available: false, reason: 'unread-source-unavailable' });
        continue;
      }
      try {
        const value = await unreadProvider({ ...view.target });
        if (value && value.available === true && Number.isInteger(value.count) && value.count >= 0) {
          counts.push({ viewId: view.viewId, available: true, count: value.count });
        } else {
          counts.push({ viewId: view.viewId, available: false, reason: 'unread-source-unavailable' });
        }
      } catch { counts.push({ viewId: view.viewId, available: false, reason: 'unread-source-failed' }); }
    }
    return { ok: true, enabled: true, counts, source: 'authorized-count-provider', contentIncluded: false };
  }

  function resolveNamedView(cat, name) {
    if (!name) return { ok: false, code: 'unknown-target' };
    const normalized = String(name).replace(/[「」“”"'《》]/g, '').trim();
    const exact = cat.views.filter((view) => view.label === normalized || view.labels?.zh === normalized || view.labels?.en === normalized);
    const byNumber = /^(?:第|page\s*)?([零〇一二两三四五六七八九十百\d]+)(?:页|个|号)?$/i.exec(normalized);
    const parsedNumber = byNumber ? numberOf(byNumber[1]) : null;
    const matches = parsedNumber !== null ? cat.views.filter((view) => view.number === parsedNumber) : exact;
    return { ok: true, matches };
  }

  function suffixStrippedViewName(name) {
    const normalized = String(name ?? '').replace(/[「」“”"'《》]/g, '').trim();
    const stripped = normalized
      .replace(/(?:页|总览|视图)$/u, '')
      .replace(/\s+page$/iu, '')
      .trim();
    return stripped && stripped !== normalized ? stripped : null;
  }

  function numberOf(text) {
    if (/^\d+$/.test(text)) return Number(text);
    const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    if (text === '十') return 10;
    if (text.includes('百')) {
      const [hundreds, rest] = text.split('百');
      const high = digits[hundreds] ?? 1;
      return high * 100 + (rest ? numberOf(rest) : 0);
    }
    if (text.includes('十')) {
      const [tens, ones] = text.split('十');
      return (tens ? (digits[tens] ?? 0) : 1) * 10 + (ones ? (digits[ones] ?? 0) : 0);
    }
    let value = 0;
    for (const ch of text) {
      if (digits[ch] === undefined) return null;
      value = value * 10 + digits[ch];
    }
    return value;
  }

  function resolveFishTarget(cat, name, preferredViewId = null) {
    const normalized = String(name ?? '').replace(/[「」“”"'《》]/g, '').trim();
    if (!normalized) return { ok: false, code: 'target-required' };
    const fishMatches = new Set();
    for (const fish of cat.fish) {
      if (fish.label === normalized) fishMatches.add(fish.fishId);
    }
    for (const view of cat.views) {
      if (view.label === normalized || view.customLabel === normalized || view.targetState?.workspaceName === normalized) fishMatches.add(view.fishId);
    }
    if (fishMatches.size === 0) return { ok: false, code: 'unknown-target' };
    if (fishMatches.size > 1) {
      return { ok: false, code: 'ambiguous-target', candidates: cat.fish.filter((fish) => fishMatches.has(fish.fishId)).map((fish) => ({ fishId: fish.fishId, label: fish.label })) };
    }
    const fishId = [...fishMatches][0];
    const views = cat.views.filter((view) => view.fishId === fishId);
    const matchedView = views.find((view) => view.viewId === preferredViewId) ?? views.find((view) => view.label === normalized || view.customLabel === normalized) ?? null;
    const sessionCandidates = [...new Set(views.map((view) => view.target?.sessionId).filter(Boolean))];
    const sessionId = matchedView?.target?.sessionId ?? (sessionCandidates.length === 1 ? sessionCandidates[0] : null);
    const workspaceId = matchedView?.target?.workspaceId ?? views[0]?.target?.workspaceId ?? cat.fish.find((fish) => fish.fishId === fishId)?.workspaceId ?? null;
    if (!workspaceId) return { ok: false, code: 'target-unavailable' };
    return { ok: true, fishId, workspaceId, sessionId, views, matchedView };
  }

  function resolveSingleViewExact(cat, name, preferredViewId = null) {
    const named = resolveNamedView(cat, name);
    if (!named.ok) return named;
    if (named.matches.length === 0) {
      const fish = resolveFishTarget(cat, name, preferredViewId);
      if (!fish.ok) return fish;
      if (fish.views.length === 1) return { ok: true, view: fish.views[0], viaFish: true };
      return { ok: false, code: 'ambiguous-view', candidates: fish.views.map((view) => ({ viewId: view.viewId, label: view.label, number: view.number })) };
    }
    if (named.matches.length > 1) {
      return { ok: false, code: 'ambiguous-view', candidates: named.matches.map((view) => ({ viewId: view.viewId, label: view.label, number: view.number })) };
    }
    return { ok: true, view: named.matches[0], viaFish: false };
  }

  function resolveSingleView(cat, name, preferredViewId = null, options = {}) {
    // R2-01: try the complete target first. Only when no full view/fish target
    // exists may wish grammar strip a trailing 页/总览/视图/page and retry.
    const exact = resolveSingleViewExact(cat, name, preferredViewId);
    if (exact.ok || exact.code !== 'unknown-target' || options.allowSuffix !== true) return exact;
    const base = suffixStrippedViewName(name);
    if (!base) return exact;
    return resolveSingleViewExact(cat, base, preferredViewId);
  }

  async function commandPreview(payload = {}) {
    const source = payload.command && typeof payload.command === 'object' ? payload.command : null;
    if (!source) return fail('command-required');
    const cat = await catalog();
    if (!cat.ok) return cat;
    const sourceKind = payload.source === 'form' ? 'form' : 'wish';
    // Published wish grammar may use 页/总览/视图/page as a suffix. Form
    // targets are literal names, so the suffix fallback is opt-in only for
    // the one-sentence command path.
    const allowTargetSuffix = sourceKind === 'wish';
    // The actual foreground view, supplied by the window that initiated the
    // wish. A fixed home is only a startup/default selection and must never
    // replace the view the owner is currently operating on.
    let currentView = null;
    let originExplicit = false;
    if (typeof payload.viewId === 'string' && payload.viewId) {
      originExplicit = true;
      const viewed = cat.views.find((view) => view.viewId === payload.viewId) ?? null;
      if (!viewed) return fail('view-not-found');
      if (viewed.hidden) return fail('view-hidden');
      if (!viewed.targetState?.valid) return fail('view-target-invalid', { viewId: viewed.viewId, reason: viewed.targetState?.reason ?? 'target-invalid' });
      if (Number.isInteger(payload.viewRevision) && payload.viewRevision !== viewed.targetRevision) {
        return fail('view-target-changed', { reason: 'current-view-target-changed', currentTargetRevision: viewed.targetRevision });
      }
      currentView = viewed;
    } else if (cat.selection.status === 'selected') {
      currentView = cat.views.find((view) => view.viewId === cat.selection.viewId) ?? null;
    }
    const command = { type: source.type };
    let targetView = null;
    let targetFish = null;
    const resolveCommandView = (input) => {
      if (input.viewId !== undefined && input.viewId !== null && input.viewId !== '') {
        if (typeof input.viewId !== 'string') return fail('view-not-found');
        const found = cat.views.find((view) => view.viewId === input.viewId) ?? null;
        return found ? { ok: true, view: found, explicit: true } : fail('view-not-found');
      }
      if (typeof input.targetName === 'string' && input.targetName.trim()) {
        const resolved = resolveSingleView(cat, input.targetName, currentView?.viewId ?? null, { allowSuffix: allowTargetSuffix });
        if (!resolved.ok) return resolved;
        return { ok: true, view: resolved.view, explicit: true };
      }
      if (!currentView) return fail('current-view-required');
      return { ok: true, view: currentView, explicit: false };
    };
    if (source.type === 'add-view') {
      const resolved = resolveFishTarget(cat, source.targetName ?? source.target, null);
      if (!resolved.ok) return resolved;
      // For the destination fish, reuse a unique existing view's session.
      const sessionId = resolved.sessionId ?? null;
      targetFish = resolved;
      command.target = { fishId: resolved.fishId, workspaceId: resolved.workspaceId, sessionId, label: source.targetName };
      if (source.label) command.label = source.label;
      // Saying "add an overview for X" is itself the explicit
      // "new view for the same fish" choice. The preview still shows the
      // target and requires confirmation; attach-flow duplicate detection is
      // unchanged when no such sentence was given.
      command.sameFishConfirmed = cat.views.some((view) => view.fishId === resolved.fishId);
    } else if (source.type === 'rename-view') {
      const resolved = resolveCommandView(source);
      if (!resolved.ok) return resolved;
      targetView = resolved.view;
      const checked = cleanLabel(source.label ?? source.newLabel);
      if (!checked.ok) return checked;
      command.viewId = targetView.viewId; command.label = checked.value;
    } else if (source.type === 'move-view') {
      const resolved = resolveCommandView(source);
      if (!resolved.ok) return resolved;
      targetView = resolved.view;
      if (!['front', 'back', 'up', 'down'].includes(source.position)) return fail('position-required');
      command.viewId = targetView.viewId; command.position = source.position;
    } else if (source.type === 'hide-view' || source.type === 'restore-view') {
      const resolved = resolveCommandView(source);
      if (!resolved.ok) return resolved;
      targetView = resolved.view;
      command.viewId = targetView.viewId;
    } else if (source.type === 'copy-layout') {
      let actualSource = null;
      let actualTarget = null;
      if (source.sourceViewId !== undefined && source.sourceViewId !== null && source.sourceViewId !== '') {
        if (typeof source.sourceViewId !== 'string') return fail('view-not-found');
        actualSource = cat.views.find((view) => view.viewId === source.sourceViewId) ?? null;
        if (!actualSource) return fail('view-not-found');
      } else if (typeof source.sourceName === 'string' && source.sourceName.trim()) {
        const resolved = resolveSingleView(cat, source.sourceName, null, { allowSuffix: allowTargetSuffix });
        if (!resolved.ok) return resolved;
        actualSource = resolved.view;
      }
      if (source.targetViewId !== undefined && source.targetViewId !== null && source.targetViewId !== '') {
        if (typeof source.targetViewId !== 'string') return fail('view-not-found');
        actualTarget = cat.views.find((view) => view.viewId === source.targetViewId) ?? null;
        if (!actualTarget) return fail('view-not-found');
      } else if (typeof source.targetName === 'string' && source.targetName.trim()) {
        const resolved = resolveSingleView(cat, source.targetName, null, { allowSuffix: allowTargetSuffix });
        if (!resolved.ok) return resolved;
        actualTarget = resolved.view;
      }
      if (!actualSource || !actualTarget) return fail('copy-views-required');
      if (actualSource.viewId === actualTarget.viewId) return fail('copy-same-view');
      command.sourceViewId = actualSource.viewId; command.targetViewId = actualTarget.viewId;
      command.sourceLabel = actualSource.label; command.targetLabel = actualTarget.label;
    } else if (source.type === 'add-card') {
      const resolved = resolveCommandView(source);
      if (!resolved.ok) return resolved;
      targetView = resolved.view;
      if (typeof source.cardId !== 'string' || !CONSOLE_CARD_IDS.includes(source.cardId)) return fail('unknown-card');
      command.viewId = targetView.viewId; command.cardId = source.cardId;
    } else if (source.type === 'remove-card') {
      const resolved = resolveCommandView(source);
      if (!resolved.ok) return resolved;
      targetView = resolved.view;
      if (typeof source.cardId !== 'string' || !CONSOLE_CARD_IDS.includes(source.cardId)) return fail('unknown-card');
      command.viewId = targetView.viewId; command.cardId = source.cardId;
    } else return fail('command-unknown');
    // Pin the concrete target snapshots as well as the initiating foreground
    // context. This permits an explicitly named cross-view operation from the
    // view where it was previewed, but rejects a confirmation arriving from a
    // different view or after a target/layout/binding revision changed.
    const targets = [];
    const pinTarget = (viewId) => {
      if (!viewId || targets.some((entry) => entry.viewId === viewId)) return;
      const target = cat.views.find((view) => view.viewId === viewId) ?? null;
      if (!target) return;
      targets.push({
        viewId: target.viewId, targetRevision: target.targetRevision, layoutRevision: target.layoutRevision,
      });
    };
    pinTarget(command.viewId);
    pinTarget(command.sourceViewId);
    pinTarget(command.targetViewId);
    const previewId = newId('cmd');
    const expiresAtUtcMs = now() + PREVIEW_TTL_MS;
    const preview = {
      previewId, expiresAtUtcMs, command, directoryRevision: cat.directoryRevision,
      originViewId: currentView?.viewId ?? null,
      originViewRevision: currentView?.targetRevision ?? null,
      originExplicit,
      targets,
      summary: commandSummary(command, cat),
    };
    commandPreviews.set(previewId, preview);
    return {
      ok: true, previewId, expiresAtUtcMs, command: clone(command), summary: preview.summary,
      directoryRevision: cat.directoryRevision, wrote: false,
      context: {
        viewId: preview.originViewId, viewRevision: preview.originViewRevision,
        targets: clone(targets), enforced: originExplicit,
      },
      source: sourceKind,
    };
  }

  function commandSummary(command, cat) {
    const name = (viewId) => cat.views.find((view) => view.viewId === viewId)?.label ?? viewId;
    switch (command.type) {
      case 'add-view': return { zh: `给 ${command.target.label} 新建一个总览`, en: `Add an overview for ${command.target.label}` };
      case 'rename-view': return { zh: `把「${name(command.viewId)}」改名为「${command.label ?? ''}」`, en: `Rename ${name(command.viewId)} to ${command.label ?? ''}` };
      case 'move-view': return { zh: `移动「${name(command.viewId)}」`, en: `Move ${name(command.viewId)}` };
      case 'hide-view': return { zh: `隐藏「${name(command.viewId)}」`, en: `Hide ${name(command.viewId)}` };
      case 'restore-view': return { zh: `恢复「${name(command.viewId)}」`, en: `Restore ${name(command.viewId)}` };
      case 'copy-layout': return { zh: `只复制「${command.sourceLabel}」的布局给「${command.targetLabel}」`, en: `Copy only the layout from ${command.sourceLabel} to ${command.targetLabel}` };
      case 'add-card': return { zh: `把卡片 ${command.cardId} 加到「${name(command.viewId)}」`, en: `Add card ${command.cardId} to ${name(command.viewId)}` };
      case 'remove-card': return { zh: `从「${name(command.viewId)}」移除卡片 ${command.cardId}`, en: `Remove card ${command.cardId} from ${name(command.viewId)}` };
      default: return { zh: '总览调整', en: 'Overview change' };
    }
  }

  async function commandApply(payload = {}) {
    const preview = commandPreviews.get(payload.previewId);
    if (!preview) return fail('preview-not-found');
    if (now() > preview.expiresAtUtcMs) { commandPreviews.delete(preview.previewId); return fail('preview-expired'); }
    if (payload.confirm !== true) return fail('confirmation-required');
    const cat = await catalog();
    if (!cat.ok) return cat;
    if (cat.directoryRevision !== preview.directoryRevision) {
      commandPreviews.delete(preview.previewId);
      return fail('preview-stale', { reason: 'directory-changed' });
    }
    // Confirmation must come from the same foreground view that previewed
    // the command. Explicit cross-view operations remain valid because their
    // target was already resolved and pinned in `preview.targets`; what is
    // rejected is a confirmation carried in from another view context.
    const incomingViewId = typeof payload.viewId === 'string' && payload.viewId ? payload.viewId : null;
    if (incomingViewId) {
      const incoming = cat.views.find((view) => view.viewId === incomingViewId) ?? null;
      if (!incoming) {
        commandPreviews.delete(preview.previewId);
        return fail('view-not-found');
      }
      if (incoming.hidden) {
        commandPreviews.delete(preview.previewId);
        return fail('preview-scope-changed', { reason: 'origin-view-hidden', expectedViewId: preview.originViewId });
      }
      if (preview.originViewId && incomingViewId !== preview.originViewId) {
        commandPreviews.delete(preview.previewId);
        return fail('preview-scope-changed', {
          reason: 'origin-view-mismatch', expectedViewId: preview.originViewId, receivedViewId: incomingViewId,
        });
      }
      if (preview.originViewId && incomingViewId === preview.originViewId) {
        if (Number.isInteger(payload.viewRevision) && payload.viewRevision !== preview.originViewRevision) {
          commandPreviews.delete(preview.previewId);
          return fail('view-target-changed', { reason: 'origin-target-changed', currentTargetRevision: incoming.targetRevision });
        }
        if (incoming.targetRevision !== preview.originViewRevision) {
          commandPreviews.delete(preview.previewId);
          return fail('view-target-changed', { reason: 'origin-target-changed', currentTargetRevision: incoming.targetRevision });
        }
      }
    } else if (preview.originExplicit === true) {
      commandPreviews.delete(preview.previewId);
      return fail('preview-scope-changed', { reason: 'origin-view-required' });
    }
    for (const pinned of Array.isArray(preview.targets) ? preview.targets : []) {
      const target = cat.views.find((view) => view.viewId === pinned.viewId) ?? null;
      if (!target) {
        commandPreviews.delete(preview.previewId);
        return fail('preview-stale', { reason: 'target-view-missing', targetViewId: pinned.viewId });
      }
      if (target.targetRevision !== pinned.targetRevision) {
        commandPreviews.delete(preview.previewId);
        return fail('view-target-changed', { reason: 'target-binding-changed', targetViewId: pinned.viewId });
      }
      if (target.layoutRevision !== pinned.layoutRevision) {
        commandPreviews.delete(preview.previewId);
        return fail('preview-stale', { reason: 'target-layout-changed', targetViewId: pinned.viewId });
      }
    }
    const command = preview.command;
    const expectedDirectoryRevision = preview.directoryRevision;
    commandPreviews.delete(preview.previewId);
    if (command.type === 'add-view') {
      return await addView({
        target: { workspaceId: command.target.workspaceId, sessionId: command.target.sessionId },
        sameFishConfirmed: command.sameFishConfirmed === true,
        origin: 'wish-or-form', expectedDirectoryRevision,
      });
    }
    if (command.type === 'rename-view') return await setDisplay({ viewId: command.viewId, fields: { label: command.label }, scope: 'view', expectedDirectoryRevision });
    if (command.type === 'move-view') {
      if (command.position === 'front' || command.position === 'back') {
        const ordered = cat.views.filter((view) => !view.removed).sort((a, b) => a.order - b.order);
        const index = command.position === 'front' ? 0 : ordered.length - 1;
        return await moveView({ viewId: command.viewId, index, expectedDirectoryRevision });
      }
      return await moveView({ viewId: command.viewId, direction: command.position, expectedDirectoryRevision });
    }
    if (command.type === 'hide-view') return await setHidden({ viewId: command.viewId, hidden: true, expectedDirectoryRevision });
    if (command.type === 'restore-view') return await setHidden({ viewId: command.viewId, hidden: false, expectedDirectoryRevision });
    if (command.type === 'add-card') return await layoutAction('add', { viewId: command.viewId, cardId: command.cardId, expectedDirectoryRevision });
    if (command.type === 'remove-card') return await layoutAction('remove', { viewId: command.viewId, cardId: command.cardId, expectedDirectoryRevision });
    if (command.type === 'copy-layout') {
      const previewResult = await copyLayoutPreview({ sourceViewId: command.sourceViewId, targetViewId: command.targetViewId });
      if (!previewResult.ok) return previewResult;
      return await copyLayoutApply({ previewId: previewResult.previewId });
    }
    return fail('command-unknown');
  }

  async function stats() {
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    return {
      ok: true, directoryRevision: state.directoryRevision,
      viewCount: Object.values(state.views).filter((view) => !view.removedAt).length,
      removedCount: Object.values(state.views).filter((view) => view.removedAt).length,
      fishCount: Object.keys(state.fish).length,
      accessCount: Object.keys(state.accesses).length,
      nextViewNumber: state.nextViewNumber,
    };
  }

  return {
    path: absolutePath,
    legacyPath,
    catalog,
    ensureLegacy,
    layout,
    layoutAction,
    resolveView,
    activeResolution,
    select,
    inspectTarget,
    addView,
    enterExisting,
    setDisplay,
    resetDisplay,
    moveView,
    setHidden,
    removeView,
    restoreView,
    setHome,
    setPreferences,
    claimLegacy,
    copyLayoutPreview,
    copyLayoutApply,
    rebindPreview,
    rebindApply,
    migrationImpact,
    unbindPreview,
    unbindApply,
    createIndividual,
    createIndividualPreview,
    createIndividualApply,
    setIndividualDisplay,
    previewIndividualAvatar,
    applyIndividualAvatar,
    resetIndividualAvatar,
    individualLifecycleSnapshot,
    applyIndividualLifecycle,
    bindChannelPreview,
    bindChannelApply,
    unbindChannel,
    proposeDisplay,
    decideProposal,
    setDisplayGrant,
    ownerView,
    unreadCounts,
    commandPreview,
    commandApply,
    stats,
  };
}
