/**
 * Workspace binding for the C mood ledgers and the other Host services.
 *
 * DSH 0.3 identifies a workspace by one directory and exposes `path`. DSH
 * 0.4 keeps a stable workspace id while its directories live in a separate
 * environment record, so `path` is gone and membership no longer follows a
 * Session's directory.
 *
 * Existing Soulheart data is keyed by the hash of a canonical workspace
 * directory. To preserve that data across the DSH 0.4 migration, the first
 * 0.4 workspace association is derived from the default environment's main
 * directory. A small durable binding then ties that logical id and root to
 * DSH's stable workspace id. Later directory additions, removals and reorders
 * therefore cannot rename the logical workspace or create a second archive.
 * DSH 0.3 keeps its previous path-based behavior unchanged.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const BINDING_SCHEMA_VERSION = 1;

export function canonicalWorkspaceRoot(root) {
  if (typeof root !== 'string' || root.trim().length === 0) return null;
  try {
    // Node's JS realpath can preserve a Windows 8.3 short name (for example
    // RUNNER~1) while the promises/native APIs return the long canonical path.
    // Use the native result so one workspace has one stable root and hash.
    const real = fs.realpathSync.native(root);
    if (!fs.statSync(real).isDirectory()) return null;
    return path.resolve(real);
  } catch {
    return null;
  }
}

export function workspaceRootKey(root) {
  const canonical = canonicalWorkspaceRoot(root);
  if (!canonical) return null;
  const keyText = process.platform === 'win32' ? canonical.toLowerCase() : canonical;
  return `ws_${createHash('sha256').update(keyText, 'utf8').digest('hex').slice(0, 32)}`;
}

export function makeWorkspaceIdentity(root, title = null) {
  const canonical = canonicalWorkspaceRoot(root);
  if (!canonical) return null;
  return {
    id: workspaceRootKey(canonical),
    root: canonical,
    ...(typeof title === 'string' && title.length > 0 ? { title } : {}),
  };
}

/**
 * Read the main directory of a DSH workspace across both registry shapes.
 * DSH 0.4 exposes it through the workspace's default environment; DSH 0.3
 * exposes the old single directory as `path`.
 */
export function workspaceMainDirectory(registry, workspace) {
  const environmentId = workspace?.defaultEnvironmentId;
  if (typeof environmentId === 'string' && environmentId.length > 0
    && typeof registry?.environments?.mainDirectory === 'function') {
    try {
      const directory = registry.environments.mainDirectory(environmentId);
      if (typeof directory === 'string' && directory.length > 0) return directory;
    } catch {
      // A broken environment is an unavailable identity, never a fallback.
      return null;
    }
  }
  return typeof workspace?.path === 'string' && workspace.path.length > 0 ? workspace.path : null;
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function usesEnvironmentWorkspaces(registry) {
  return Boolean(registry) && typeof registry.environments?.mainDirectory === 'function';
}

/**
 * Host-only access. Workspace records always come from DSH's registry and
 * current Session. The dashboard may select one of these server-listed
 * workspaces; no raw path is accepted from the client or the model.
 */
export function createHostCMoodWorkspaceAccess(ctx, options = {}) {
  const get = (name) => {
    try { return ctx?.get?.(name); } catch { return undefined; }
  };
  const registry = () => get('workspaceRegistry');
  const bindingsPath = typeof options?.bindingsPath === 'string' && options.bindingsPath.trim().length > 0
    ? path.resolve(options.bindingsPath)
    : null;
  let bindingState = null;
  let bindingFailed = false;

  function rawList() {
    try {
      const rows = registry()?.list?.();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function loadBindings() {
    if (bindingState || bindingFailed) return;
    if (!bindingsPath) {
      bindingState = { version: BINDING_SCHEMA_VERSION, workspaces: new Map() };
      return;
    }
    try {
      if (!fs.existsSync(bindingsPath)) {
        bindingState = { version: BINDING_SCHEMA_VERSION, workspaces: new Map() };
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(bindingsPath, 'utf8'));
      if (!isRecord(parsed) || parsed.version !== BINDING_SCHEMA_VERSION || !isRecord(parsed.workspaces)) {
        throw new Error('unsupported workspace binding file');
      }
      if (parsed.defaultRegistryId !== undefined
        && (typeof parsed.defaultRegistryId !== 'string' || parsed.defaultRegistryId.length === 0)) {
        throw new Error('invalid default workspace binding');
      }
      const workspaces = new Map();
      const ids = new Set();
      for (const [registryId, value] of Object.entries(parsed.workspaces)) {
        if (registryId.length === 0 || !isRecord(value) || typeof value.id !== 'string'
          || !/^ws_[a-f0-9]{32}$/.test(value.id) || typeof value.root !== 'string'
          || !path.isAbsolute(value.root) || ids.has(value.id)) {
          throw new Error('invalid workspace binding entry');
        }
        workspaces.set(registryId, { id: value.id, root: value.root });
        ids.add(value.id);
      }
      bindingState = {
        version: BINDING_SCHEMA_VERSION,
        workspaces,
        ...(parsed.defaultRegistryId ? { defaultRegistryId: parsed.defaultRegistryId } : {}),
      };
    } catch {
      // A damaged binding must never silently create a second workspace archive.
      // Fail closed: workspace-dependent reads and automatic activities pause.
      bindingFailed = true;
      bindingState = null;
    }
  }

  function serializedBindings() {
    const workspaces = {};
    for (const [registryId, binding] of [...bindingState.workspaces.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      workspaces[registryId] = { id: binding.id, root: binding.root };
    }
    return JSON.stringify({
      version: BINDING_SCHEMA_VERSION,
      ...(bindingState.defaultRegistryId ? { defaultRegistryId: bindingState.defaultRegistryId } : {}),
      workspaces,
    }, null, 2) + '\n';
  }

  function persistBindings() {
    if (!bindingsPath) return true;
    let temp = null;
    try {
      fs.mkdirSync(path.dirname(bindingsPath), { recursive: true });
      temp = `${bindingsPath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
      fs.writeFileSync(temp, serializedBindings(), 'utf8');
      fs.renameSync(temp, bindingsPath);
      return true;
    } catch {
      if (temp) {
        try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      }
      return false;
    }
  }

  function ensureEnvironmentBindings() {
    const reg = registry();
    if (!usesEnvironmentWorkspaces(reg)) return true;
    loadBindings();
    if (bindingFailed || !bindingState) return false;
    const rows = rawList();
    const occupiedIds = new Set([...bindingState.workspaces.values()].map((binding) => binding.id));
    const pending = [];
    rows.forEach((row, index) => {
      const registryId = typeof row?.id === 'string' && row.id.length > 0 ? row.id : null;
      if (!registryId || bindingState.workspaces.has(registryId)) return;
      const directory = workspaceMainDirectory(reg, row);
      const identity = makeWorkspaceIdentity(directory, row?.title);
      if (!identity) return;
      const createdAt = Date.parse(row?.createdAt ?? '');
      pending.push({
        registryId,
        identity,
        index,
        createdAt: Number.isFinite(createdAt) ? createdAt : Number.POSITIVE_INFINITY,
      });
    });
    // If two DSH workspaces share the same main directory, only the oldest gets
    // the legacy root hash. The duplicate stays unbound (fail closed) rather than
    // sharing another workspace's archive or inventing an identity the existing
    // ledger validators cannot safely represent.
    pending.sort((left, right) => left.createdAt - right.createdAt || left.index - right.index);
    let changed = false;
    for (const item of pending) {
      if (occupiedIds.has(item.identity.id)) continue;
      bindingState.workspaces.set(item.registryId, { id: item.identity.id, root: item.identity.root });
      occupiedIds.add(item.identity.id);
      changed = true;
    }
    if (changed && !persistBindings()) {
      // Using an in-memory binding would split data on the next start. Fail closed.
      bindingFailed = true;
      return false;
    }
    return true;
  }

  function rememberDefault(registryId) {
    if (!usesEnvironmentWorkspaces(registry()) || !bindingState || bindingFailed) return;
    if (typeof registryId !== 'string' || registryId.length === 0 || bindingState.defaultRegistryId === registryId) return;
    const previous = bindingState.defaultRegistryId;
    bindingState.defaultRegistryId = registryId;
    if (!persistBindings()) {
      if (previous) bindingState.defaultRegistryId = previous;
      else delete bindingState.defaultRegistryId;
    }
  }

  function mapRegistryWorkspace(workspace) {
    const reg = registry();
    if (usesEnvironmentWorkspaces(reg)) {
      if (!ensureEnvironmentBindings()) return null;
      const registryId = typeof workspace?.id === 'string' && workspace.id.length > 0 ? workspace.id : null;
      if (!registryId) return null;
      const binding = bindingState.workspaces.get(registryId);
      if (!binding) return null;
      const identity = makeWorkspaceIdentity(binding.root, workspace?.title);
      if (!identity || identity.id !== binding.id) return null;
      return { ...identity, registryId };
    }
    // DSH 0.3 behavior is deliberately unchanged.
    const identity = makeWorkspaceIdentity(workspace?.path, workspace?.title);
    if (!identity) return null;
    return { ...identity, registryId: workspace?.id ?? null };
  }

  async function list() {
    const rows = rawList();
    if (usesEnvironmentWorkspaces(registry()) && !ensureEnvironmentBindings()) return [];
    const out = [];
    for (const workspace of rows) {
      const mapped = mapRegistryWorkspace(workspace);
      if (mapped) out.push(mapped);
    }
    return out;
  }

  async function defaultWorkspace() {
    const reg = registry();
    if (!reg || typeof reg.resolveByPath !== 'function') return null;
    const directory = get('workingDirectory')?.defaultDirectory;
    if (typeof directory === 'string' && directory.trim().length > 0) {
      try {
        const workspace = await reg.resolveByPath(directory);
        if (workspace) {
          const mapped = mapRegistryWorkspace(workspace);
          if (mapped) {
            rememberDefault(workspace.id);
            return mapped;
          }
        }
      } catch {
        // Fall through to the remembered default for the 0.4 environment API.
      }
    }
    if (!usesEnvironmentWorkspaces(reg)) return null;
    if (!ensureEnvironmentBindings() || !bindingState) return null;
    const remembered = bindingState.defaultRegistryId;
    if (typeof remembered !== 'string' || remembered.length === 0) return null;
    let workspace = null;
    try {
      workspace = typeof reg.get === 'function'
        ? reg.get(remembered)
        : rawList().find((row) => row?.id === remembered) ?? null;
    } catch {
      workspace = null;
    }
    return workspace ? mapRegistryWorkspace(workspace) : null;
  }

  async function getById(id) {
    if (typeof id !== 'string' || id.length === 0) return null;
    const found = (await list()).find((workspace) => workspace.id === id);
    return found ?? null;
  }

  async function forSession(session) {
    if (!session || typeof session !== 'object') return null;
    const sessionId = session.id;
    if (typeof sessionId !== 'string' || sessionId.length === 0) return null;
    const reg = registry();
    if (usesEnvironmentWorkspaces(reg)) {
      // DSH 0.4 membership is a recorded account by id, independent of directory.
      // Never infer membership from a Session path here.
      try {
        const workspace = typeof reg.resolveBySession === 'function'
          ? reg.resolveBySession(sessionId)
          : rawList().find((row) => Array.isArray(row?.sessionIds) && row.sessionIds.includes(sessionId));
        return workspace ? mapRegistryWorkspace(workspace) : null;
      } catch {
        return null;
      }
    }
    // DSH 0.3 behavior is deliberately unchanged.
    const rows = rawList();
    let workspace = rows.find((row) => Array.isArray(row?.sessionIds) && row.sessionIds.includes(sessionId));
    if (!workspace) {
      const directory = get('workingDirectory')?.get?.(session);
      if (typeof directory === 'string' && typeof reg?.resolveByPath === 'function') {
        try { workspace = await reg.resolveByPath(directory); } catch { workspace = null; }
      }
    }
    return workspace ? mapRegistryWorkspace(workspace) : null;
  }

  async function scopes() {
    const reg = registry();
    if (usesEnvironmentWorkspaces(reg) && !ensureEnvironmentBindings()) return [];
    const out = [];
    for (const row of rawList()) {
      const workspace = mapRegistryWorkspace(row);
      if (!workspace) continue;
      for (const sessionId of Array.isArray(row?.sessionIds) ? row.sessionIds : []) {
        if (typeof sessionId === 'string' && sessionId.length > 0) out.push({ workspaceId: workspace.id, sessionId });
      }
    }
    return out;
  }

  /**
   * Diagnostics for the trusted-scope resolver. This never chooses a binding
   * and never changes the behavior above: it only reports why a workspace is
   * unavailable, whether the default directory really maps, and whether a
   * remembered default still matches. Callers decide what to suggest.
   */
  async function inspect() {
    const reg = registry();
    const environmentShape = usesEnvironmentWorkspaces(reg);
    let rows = [];
    let registryAvailable = false;
    let registryReason = null;
    if (!reg || typeof reg !== 'object') {
      registryReason = 'registry-missing';
    } else if (typeof reg.list !== 'function') {
      registryReason = 'registry-list-unavailable';
    } else {
      try {
        const listed = reg.list();
        if (Array.isArray(listed)) {
          registryAvailable = true;
          rows = listed;
        } else {
          registryReason = 'registry-list-invalid';
        }
      } catch {
        registryReason = 'registry-list-failed';
      }
    }

    let bindingsState = 'not-required';
    let bindingsReason = null;
    if (environmentShape) {
      if (ensureEnvironmentBindings()) {
        bindingsState = 'ok';
      } else {
        bindingsState = 'invalid';
        bindingsReason = 'workspace-bindings-invalid';
      }
    }

    const directoryCounts = new Map();
    const rowDirectories = new Map();
    for (const row of rows) {
      const rawDirectory = workspaceMainDirectory(reg, row);
      const directory = rawDirectory ? canonicalWorkspaceRoot(rawDirectory) : null;
      rowDirectories.set(row, directory);
      if (directory) directoryCounts.set(directory, (directoryCounts.get(directory) ?? 0) + 1);
    }

    const workspaces = [];
    for (const row of rows) {
      const registryId = typeof row?.id === 'string' && row.id.length > 0 ? row.id : null;
      const rawDirectory = workspaceMainDirectory(reg, row);
      const directory = rowDirectories.get(row) ?? null;
      const title = typeof row?.title === 'string' && row.title.length > 0 ? row.title : null;
      const sessionIds = [];
      for (const sessionId of Array.isArray(row?.sessionIds) ? row.sessionIds : []) {
        if (typeof sessionId === 'string' && sessionId.length > 0 && !sessionIds.includes(sessionId)) sessionIds.push(sessionId);
      }
      let mapped = null;
      let issue = null;
      if (!registryAvailable) issue = 'registry-unavailable';
      else if (!registryId) issue = 'registry-id-missing';
      else if (environmentShape && bindingsState !== 'ok') issue = 'bindings-invalid';
      else if (!rawDirectory || !directory) issue = 'workspace-directory-invalid';
      else {
        mapped = mapRegistryWorkspace(row);
        if (!mapped) {
          issue = (directoryCounts.get(directory) ?? 0) > 1 ? 'workspace-directory-duplicate' : 'workspace-unmapped';
        }
      }
      workspaces.push({
        registryId,
        title,
        directory,
        root: mapped ? mapped.root : directory,
        workspaceId: mapped ? mapped.id : null,
        mapped: Boolean(mapped),
        sessionIds,
        issue,
        duplicateDirectory: directory ? (directoryCounts.get(directory) ?? 0) > 1 : false,
      });
    }

    const workingDirectory = get('workingDirectory');
    const rawDefault = typeof workingDirectory?.defaultDirectory === 'string' && workingDirectory.defaultDirectory.trim().length > 0
      ? workingDirectory.defaultDirectory : null;
    let directoryState = 'not-configured';
    let directoryRegistryId = null;
    if (rawDefault !== null) {
      if (!registryAvailable || typeof reg?.resolveByPath !== 'function') {
        directoryState = 'unresolved';
      } else {
        try {
          const resolved = await reg.resolveByPath(rawDefault);
          const resolvedId = typeof resolved?.id === 'string' && resolved.id.length > 0 ? resolved.id : null;
          if (resolvedId && workspaces.some((workspace) => workspace.registryId === resolvedId)) {
            directoryState = 'registered';
            directoryRegistryId = resolvedId;
          } else {
            directoryState = 'unregistered';
          }
        } catch {
          directoryState = 'unresolved';
        }
      }
    }
    const directoryWorkspace = directoryRegistryId
      ? workspaces.find((workspace) => workspace.registryId === directoryRegistryId) ?? null
      : null;

    let rememberedRegistryId = null;
    let rememberedState = 'not-applicable';
    let rememberedWorkspace = null;
    if (environmentShape) {
      rememberedRegistryId = typeof bindingState?.defaultRegistryId === 'string' && bindingState.defaultRegistryId.length > 0
        ? bindingState.defaultRegistryId : null;
      if (!rememberedRegistryId) {
        rememberedState = 'not-present';
      } else if (!registryAvailable) {
        rememberedState = 'unavailable';
      } else {
        const rowExists = workspaces.some((workspace) => workspace.registryId === rememberedRegistryId);
        rememberedWorkspace = workspaces.find((workspace) => workspace.registryId === rememberedRegistryId) ?? null;
        rememberedState = rowExists ? 'registered' : 'unregistered';
      }
    }

    // Mirrors what defaultWorkspace() would return, but without remembering a
    // new default or changing a binding. A remembered default that no longer
    // matches the configured directory is reported as stale below.
    const effective = directoryState === 'registered' && directoryWorkspace?.mapped
      ? directoryWorkspace
      : (environmentShape && rememberedWorkspace?.mapped ? rememberedWorkspace : null);
    const staleRememberedDefault = Boolean(rememberedRegistryId) && (
      !rememberedWorkspace?.mapped
      || (directoryState === 'registered' && directoryRegistryId !== rememberedRegistryId)
      || directoryState === 'unregistered'
      || directoryState === 'unresolved'
    );
    const directoryUnmatched = rawDefault !== null
      && !(directoryState === 'registered' && directoryWorkspace?.mapped);

    const duplicateDirectories = [];
    for (const [root, count] of directoryCounts) {
      if (count <= 1) continue;
      duplicateDirectories.push({
        root,
        registryIds: workspaces.filter((workspace) => workspace.directory === root).map((workspace) => workspace.registryId),
      });
    }

    return {
      registry: {
        available: registryAvailable,
        shape: environmentShape ? 'environment' : (registryAvailable ? 'legacy' : 'none'),
        reason: registryReason,
      },
      bindings: { state: bindingsState, reason: bindingsReason },
      workspaces,
      defaults: {
        directory: rawDefault,
        directoryState,
        directoryRegistryId,
        directoryWorkspaceId: directoryWorkspace?.workspaceId ?? null,
        rememberedRegistryId,
        rememberedState,
        rememberedWorkspaceId: rememberedWorkspace?.workspaceId ?? null,
        effectiveRegistryId: effective?.registryId ?? null,
        effectiveWorkspaceId: effective?.workspaceId ?? null,
        staleRememberedDefault,
        directoryUnmatched,
      },
      duplicateDirectories,
    };
  }

  return { list, defaultWorkspace, getById, forSession, scopes, inspect };
}
