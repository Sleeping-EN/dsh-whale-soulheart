/**
 * Workspace binding for the C mood ledgers.
 *
 * The durable identity is a hash of the canonical workspace root. The path is
 * also stored inside every ledger so a copied ledger cannot silently become a
 * ledger of another workspace. DSH access resolves workspaces only through its
 * own workingDirectory / workspaceRegistry services; a model-supplied path is
 * never accepted as a workspace binding.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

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

function mapRegistryWorkspace(workspace) {
  const identity = makeWorkspaceIdentity(workspace?.path, workspace?.title);
  if (!identity) return null;
  return { ...identity, registryId: workspace?.id ?? null };
}

/**
 * Host-only access. Workspace records always come from DSH's registry and
 * current Session. The dashboard may select one of these server-listed
 * workspaces; no raw path is accepted from the client or the model.
 */
export function createHostCMoodWorkspaceAccess(ctx) {
  const get = (name) => {
    try { return ctx?.get?.(name); } catch { return undefined; }
  };
  const registry = () => get('workspaceRegistry');

  function rawList() {
    try { return registry()?.list?.() ?? []; } catch { return []; }
  }

  async function list() {
    const out = [];
    for (const workspace of rawList()) {
      const mapped = mapRegistryWorkspace(workspace);
      if (mapped) out.push(mapped);
    }
    return out;
  }

  async function defaultWorkspace() {
    const reg = registry();
    if (!reg || typeof reg.resolveByPath !== 'function') return null;
    const directory = get('workingDirectory')?.defaultDirectory;
    if (typeof directory !== 'string' || directory.trim().length === 0) return null;
    try {
      const workspace = await reg.resolveByPath(directory);
      return workspace ? mapRegistryWorkspace(workspace) : null;
    } catch {
      return null;
    }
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
    const rows = rawList();
    let workspace = rows.find((row) => Array.isArray(row?.sessionIds) && row.sessionIds.includes(sessionId));
    if (!workspace) {
      const directory = get('workingDirectory')?.get?.(session);
      const reg = registry();
      if (typeof directory === 'string' && typeof reg?.resolveByPath === 'function') {
        try { workspace = await reg.resolveByPath(directory); } catch { workspace = null; }
      }
    }
    return workspace ? mapRegistryWorkspace(workspace) : null;
  }

  return { list, defaultWorkspace, getById, forSession };
}
