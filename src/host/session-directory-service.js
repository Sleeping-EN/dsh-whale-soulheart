/**
 * Soulheart 4.18 Q660 unified session naming.
 *
 * Merges live and persisted Host sessions by stable id, keeps the verified
 * workspace membership from the Host registry, and chooses a display name:
 * saved user custom name > Host title > short id. Duplicate names are told
 * apart by a short id. No message content is ever read to build a name.
 */
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function cleanText(value, max = 160) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function shortId(sessionId) {
  const text = String(sessionId ?? '');
  return text.length <= 6 ? text : text.slice(-6);
}

export function createSessionDirectoryService({
  sessionAccess,
  workspaceAccess = null,
  readTitles = null,
  listHostSessions = null,
  now = () => Date.now(),
} = {}) {
  if (!sessionAccess || typeof sessionAccess.inspectSessions !== 'function') {
    throw new Error('sessionDirectory requires sessionAccess.inspectSessions');
  }
  let cache = null;

  async function collect() {
    const inspected = await sessionAccess.inspectSessions();
    const byId = new Map();
    const merge = (id, patch) => {
      if (typeof id !== 'string' || !id) return;
      const previous = byId.get(id) ?? {
        sessionId: id, live: false, persisted: false, origin: null, cwd: null,
        workspaceId: null, workspaceName: null, membership: 'unknown',
      };
      byId.set(id, {
        ...previous,
        live: previous.live || patch.live === true,
        persisted: previous.persisted || patch.persisted === true,
        origin: patch.origin ?? previous.origin ?? null,
        cwd: patch.cwd ?? previous.cwd ?? null,
      });
    };
    for (const row of inspected.sessions ?? []) merge(row.id, row);
    const capabilities = {
      live: inspected.sources?.live === 'ok',
      persisted: inspected.sources?.persisted === 'ok',
      sessionQuery: inspected.sources?.sessionQuery === 'ok',
      hostTitles: false, userCustomNames: false, workspaceRegistry: false,
    };
    if (typeof listHostSessions === 'function') {
      try {
        const rows = await listHostSessions();
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const id = row?.header?.id ?? row?.id ?? null;
            merge(id, {
              live: row?.live === true, persisted: row?.persisted === true,
              origin: row?.header?.origin ?? row?.origin ?? null, cwd: row?.header?.cwd ?? row?.cwd ?? null,
            });
          }
          if (rows.length > 0) capabilities.sessionQuery = true;
        }
      } catch { /* the live/persisted adapter above is still authoritative */ }
    }
    // Workspace membership: recorded Host pairs only. A session with no known
    // workspace stays visibly unattributed instead of guessed from its folder.
    const sessionWorkspace = new Map();
    const workspaceNames = new Map();
    if (workspaceAccess && typeof workspaceAccess.scopes === 'function') {
      try {
        const workspaces = typeof workspaceAccess.list === 'function' ? await workspaceAccess.list() : [];
        if (Array.isArray(workspaces)) {
          for (const workspace of workspaces) {
            const id = workspace?.id ?? workspace?.workspaceId ?? null;
            if (typeof id !== 'string' || !id) continue;
            workspaceNames.set(id, cleanText(workspace.title, 120) ?? cleanText(workspace.root ? String(workspace.root).split(/[\\/]/).pop() : null, 120));
          }
          capabilities.workspaceRegistry = true;
        }
        const pairs = await workspaceAccess.scopes();
        if (Array.isArray(pairs)) {
          for (const pair of pairs) {
            if (!isRecord(pair) || typeof pair.sessionId !== 'string' || typeof pair.workspaceId !== 'string') continue;
            if (!workspaceNames.has(pair.workspaceId)) continue;
            if (!sessionWorkspace.has(pair.sessionId)) sessionWorkspace.set(pair.sessionId, pair.workspaceId);
          }
        }
      } catch { /* membership remains unknown for these rows */ }
    }
    if (workspaceAccess && typeof workspaceAccess.forSession === 'function') {
      for (const session of byId.values()) {
        if (sessionWorkspace.has(session.sessionId)) continue;
        try {
          const workspace = await workspaceAccess.forSession({ id: session.sessionId });
          const id = workspace?.id ?? workspace?.workspaceId ?? null;
          if (typeof id === 'string' && id) {
            if (!workspaceNames.has(id)) workspaceNames.set(id, cleanText(workspace.title, 120));
            sessionWorkspace.set(session.sessionId, id);
          }
        } catch { /* not inferred */ }
      }
    }
    for (const session of byId.values()) {
      const workspaceId = sessionWorkspace.get(session.sessionId) ?? null;
      session.workspaceId = workspaceId;
      session.membership = workspaceId ? 'host-recorded' : 'unknown';
      session.workspaceName = workspaceId ? (workspaceNames.get(workspaceId) ?? null) : null;
    }
    const ids = [...byId.keys()];
    const titles = new Map();
    if (typeof readTitles === 'function' && ids.length > 0) {
      try {
        const value = await readTitles(ids);
        if (Array.isArray(value)) {
          for (const item of value) {
            if (!isRecord(item)) continue;
            const id = item.sessionId ?? item.id ?? null;
            if (typeof id !== 'string') continue;
            const title = item.title ?? item.value?.title ?? null;
            const sourceKind = item.sourceKind ?? title?.source?.kind ?? item.value?.title?.source?.kind ?? null;
            const text = typeof title === 'string' ? title : (title?.title ?? null);
            if (typeof text === 'string' && text.trim()) {
              titles.set(id, { title: cleanText(text), sourceKind });
              if (sourceKind === 'user') capabilities.userCustomNames = true;
              else capabilities.hostTitles = true;
            }
          }
        }
      } catch { /* names fall back to short id */ }
    }
    const rows = [];
    for (const session of byId.values()) {
      const title = titles.get(session.sessionId) ?? null;
      const customName = title?.sourceKind === 'user' ? title.title : null;
      const hostTitle = title && title.sourceKind !== 'user' ? title.title : null;
      const displayName = customName ?? hostTitle ?? shortId(session.sessionId);
      const nameSource = customName ? 'user' : (hostTitle ? 'host' : 'short-id');
      rows.push({
        sessionId: session.sessionId, shortId: shortId(session.sessionId),
        workspaceId: session.workspaceId, workspaceName: session.workspaceName,
        membership: session.membership, live: session.live, persisted: session.persisted,
        availability: session.live ? 'live' : (session.persisted ? 'persisted' : 'unavailable'),
        customName, hostTitle, displayName, nameSource: nameSource === 'short-id' ? 'short-id-fallback' : nameSource,
        selectable: session.live || session.persisted,
        reason: session.live || session.persisted ? null : 'session-unavailable',
        origin: session.origin ?? null,
      });
    }
    const nameCounts = new Map();
    for (const row of rows) {
      if (row.nameSource === 'short-id-fallback') continue;
      const key = row.displayName.toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
    for (const row of rows) {
      row.nameConflict = row.nameSource !== 'short-id-fallback' && (nameCounts.get(row.displayName.toLowerCase()) ?? 0) > 1;
      const workspaceLabel = row.workspaceName ?? '未知工作区';
      const online = row.live ? '在线' : (row.persisted ? '离线/已持久化' : '不可用');
      const needsShortId = row.nameConflict || (row.nameSource === 'short-id-fallback' && row.displayName !== row.shortId);
      row.label = `${workspaceLabel} · ${row.displayName}${needsShortId ? ` · ${row.shortId}` : ''} · ${online}`;
    }
    rows.sort((a, b) => {
      if (a.live !== b.live) return a.live ? -1 : 1;
      const left = (a.workspaceName ?? '').localeCompare(b.workspaceName ?? '');
      if (left !== 0) return left;
      return a.displayName.localeCompare(b.displayName) || a.sessionId.localeCompare(b.sessionId);
    });
    return { rows, capabilities, sources: inspected.sources ?? {}, errors: inspected.errors ?? [] };
  }

  async function list(payload = {}) {
    let value;
    try { value = await collect(); }
    catch (error) { return { ok: false, code: 'session-directory-failed', reason: error?.code ?? 'inspect-failed' }; }
    const terms = typeof payload?.query === 'string' && payload.query.trim()
      ? payload.query.trim().toLowerCase().split(/\s+/u).filter(Boolean) : [];
    const filtered = terms.length === 0 ? value.rows : value.rows.filter((row) => {
      const haystack = [row.displayName, row.customName, row.hostTitle, row.workspaceName, row.workspaceId, row.sessionId, row.shortId]
        .filter((item) => typeof item === 'string').join(' ').toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
    cache = value.rows;
    return {
      ok: true, checkedAt: new Date(now()).toISOString(), total: value.rows.length,
      count: filtered.length, query: typeof payload?.query === 'string' ? payload.query : null,
      sessions: filtered.map((row) => ({ ...row })),
      capabilities: value.capabilities, sources: value.sources, errors: value.errors,
      namePreference: ['user-custom-name', 'host-title', 'short-id'],
      note: '只合并 Host 可核实的会话 id 与标题投影；不使用消息正文生成名称；未归属工作区的会话不按目录路径猜测。',
    };
  }

  async function resolve(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'session-id-required' };
    let rows = cache;
    if (!rows) {
      const value = await collect();
      rows = value.rows; cache = rows;
    }
    const row = rows.find((item) => item.sessionId === sessionId) ?? null;
    if (!row) return { ok: false, code: 'session-not-found', sessionId };
    return { ok: true, session: { ...row } };
  }

  async function titleOf(sessionId) {
    const resolved = await resolve(sessionId);
    if (!resolved.ok) return null;
    return {
      title: resolved.session.displayName,
      customName: resolved.session.customName, hostTitle: resolved.session.hostTitle,
      sourceKind: resolved.session.nameSource === 'user' ? 'user' : (resolved.session.nameSource === 'host' ? 'host' : null),
      live: resolved.session.live, persisted: resolved.session.persisted,
    };
  }

  function invalidate() { cache = null; }

  return { list, resolve, titleOf, invalidate };
}
