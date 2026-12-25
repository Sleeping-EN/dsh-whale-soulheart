/**
 * Console phase 1: user-selected overview cards.
 *
 * The layout is deliberately separate from every business ledger. Only
 * stable identifiers and ordered card ids are stored; no titles, translations,
 * data, task state or permissions live here. A missing record means
 * "uninitialized". A record with clearedAt means the user explicitly cleared
 * their own layout. Both states are different and neither silently adopts the
 * legacy fixed overview.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const CONSOLE_LAYOUT_SCHEMA_VERSION = 1;
export const LEGACY_OVERVIEW_CARD_IDS = Object.freeze([
  'source', 'rhythm', 'today', 'heartbeat', 'delivery', 'heartbeat-details',
  'dream', 'legacy-mood', 'dates', 'modules', 'overview-notes',
]);

const CARD_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const fail = (code) => ({ ok: false, code });

function hash(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function normalizeWorkspace(workspace) {
  if (!workspace || typeof workspace !== 'object') return null;
  if (typeof workspace.id !== 'string' || workspace.id.length === 0) return null;
  if (typeof workspace.root !== 'string' || workspace.root.length === 0) return null;
  const workspaceId = typeof workspace.registryId === 'string' && workspace.registryId.length > 0
    ? workspace.registryId
    : workspace.id;
  return { id: workspace.id, root: workspace.root, workspaceId };
}

/**
 * The scope key binds the layout to the current DSH profile/config path, the
 * Host-listed workspace identity, and the stable workspace-root (fish) id.
 * Missing identity returns null; there is no global fallback that could reuse
 * another user's or another fish's layout.
 */
export function layoutScope(layoutsPath, workspace) {
  const ws = normalizeWorkspace(workspace);
  if (!ws || typeof layoutsPath !== 'string' || layoutsPath.length === 0) return null;
  const owner = hash(path.resolve(layoutsPath));
  const scopeKey = `cl_${hash([owner, ws.workspaceId, ws.id].join('\n')).slice(0, 32)}`;
  return { scopeKey, workspaceId: ws.id, fishId: ws.id, registryWorkspaceId: ws.workspaceId };
}

function normalizeStored(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.schemaVersion !== CONSOLE_LAYOUT_SCHEMA_VERSION) return null;
  if (!raw.scopes || typeof raw.scopes !== 'object' || Array.isArray(raw.scopes)) return null;
  for (const record of Object.values(raw.scopes)) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    if (!Array.isArray(record.selectedCardIds) || record.selectedCardIds.some((id) => typeof id !== 'string' || !CARD_ID.test(id))) return null;
    if (!Number.isInteger(record.revision) || record.revision < 1) return null;
    if (new Set(record.selectedCardIds).size !== record.selectedCardIds.length) return null;
  }
  return raw;
}

function layoutView(stored, scope) {
  if (!stored) {
    return {
      ok: true, scopeKey: scope.scopeKey, workspaceId: scope.workspaceId,
      initialized: false, state: 'uninitialized', revision: 0,
      selectedCardIds: [], legacyCardIds: [...LEGACY_OVERVIEW_CARD_IDS],
    };
  }
  return {
    ok: true, scopeKey: scope.scopeKey, workspaceId: scope.workspaceId,
    initialized: true,
    state: stored.clearedAt ? 'cleared' : stored.selectedCardIds.length > 0 ? 'active' : 'empty',
    revision: stored.revision, selectedCardIds: [...stored.selectedCardIds],
    updatedAt: stored.updatedAt ?? null, clearedAt: stored.clearedAt ?? null,
    legacyCardIds: [...LEGACY_OVERVIEW_CARD_IDS],
  };
}

export function createConsoleLayoutService({
  layoutsPath, now = () => Date.now(), readFile = fsp.readFile, writeFile = fsp.writeFile,
  rename = fsp.rename, mkdir = fsp.mkdir, randomToken = () => Math.random().toString(36).slice(2),
} = {}) {
  if (typeof layoutsPath !== 'string' || layoutsPath.length === 0) throw new Error('console layoutsPath is required');
  const absolutePath = path.resolve(layoutsPath);
  let queue = Promise.resolve();

  async function readStore() {
    let text;
    try { text = await readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, raw: { schemaVersion: CONSOLE_LAYOUT_SCHEMA_VERSION, scopes: {} } };
      return fail('layout-unreadable');
    }
    try {
      const raw = normalizeStored(JSON.parse(text));
      return raw ? { ok: true, raw } : fail('layout-invalid');
    } catch { return fail('layout-invalid'); }
  }

  async function writeStore(raw) {
    await mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${randomToken()}.tmp`;
    await writeFile(temp, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
    await rename(temp, absolutePath);
  }

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => {}, () => {});
    return run;
  }

  async function view(workspace) {
    const scope = layoutScope(absolutePath, workspace);
    if (!scope) return fail('identity-unavailable');
    const read = await readStore();
    if (!read.ok) return read;
    return layoutView(read.raw.scopes[scope.scopeKey], scope);
  }

  async function mutate(workspace, action, input = {}) {
    const scope = layoutScope(absolutePath, workspace);
    if (!scope) return fail('identity-unavailable');
    if (!['add', 'remove', 'move', 'clear', 'restore-legacy'].includes(action)) return fail('invalid-action');
    if (input?.expectedRevision !== undefined && !Number.isInteger(input.expectedRevision)) return fail('invalid-revision');
    return await serialized(async () => {
      const read = await readStore();
      if (!read.ok) return read;
      const current = read.raw.scopes[scope.scopeKey] ?? null;
      let selected = current?.selectedCardIds ? [...current.selectedCardIds] : [];
      let changed = false;
      let clearedAt = current?.clearedAt ?? null;
      const stamp = new Date(now()).toISOString();

      if (action === 'add' || action === 'remove' || action === 'move') {
        if (typeof input?.cardId !== 'string' || !CARD_ID.test(input.cardId)) return fail('invalid-card-id');
        if (action === 'add') {
          if (!selected.includes(input.cardId)) { selected.push(input.cardId); changed = true; clearedAt = null; }
        } else if (action === 'remove') {
          if (selected.includes(input.cardId)) { selected = selected.filter((id) => id !== input.cardId); changed = true; }
        } else {
          if (!['up', 'down'].includes(input.direction)) return fail('invalid-direction');
          const index = selected.indexOf(input.cardId);
          if (index < 0) return fail('card-not-selected');
          const target = input.direction === 'up' ? index - 1 : index + 1;
          if (target >= 0 && target < selected.length) {
            [selected[index], selected[target]] = [selected[target], selected[index]];
            changed = true;
          }
        }
      } else if (action === 'clear') {
        if (selected.length > 0 || !current || !current.clearedAt) changed = true;
        selected = [];
        clearedAt = stamp;
      } else if (action === 'restore-legacy') {
        selected = [...LEGACY_OVERVIEW_CARD_IDS];
        clearedAt = null;
        changed = true;
      }

      if (input?.expectedRevision !== undefined && input.expectedRevision !== (current?.revision ?? 0)) {
        return { ok: false, code: 'stale-layout', current: layoutView(current, scope) };
      }
      if (!changed && current) return { ok: true, changed: false, layout: layoutView(current, scope) };
      const nextRecord = { selectedCardIds: selected, revision: (current?.revision ?? 0) + 1, updatedAt: stamp };
      if (clearedAt) nextRecord.clearedAt = clearedAt;
      if (action === 'restore-legacy') nextRecord.restoredLegacyAt = stamp;
      const next = { ...read.raw, scopes: { ...read.raw.scopes, [scope.scopeKey]: nextRecord } };
      await writeStore(next);
      return { ok: true, changed: true, layout: layoutView(nextRecord, scope) };
    });
  }

  return {
    path: absolutePath,
    view,
    add: (workspace, cardId, options = {}) => mutate(workspace, 'add', { ...options, cardId }),
    remove: (workspace, cardId, options = {}) => mutate(workspace, 'remove', { ...options, cardId }),
    move: (workspace, cardId, direction, options = {}) => mutate(workspace, 'move', { ...options, cardId, direction }),
    clear: (workspace, options = {}) => mutate(workspace, 'clear', options),
    restoreLegacy: (workspace, options = {}) => mutate(workspace, 'restore-legacy', options),
    mutate,
  };
}
