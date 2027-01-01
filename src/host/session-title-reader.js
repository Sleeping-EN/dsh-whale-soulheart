/**
 * Lightweight session title lookup for the session directory (5.0.1).
 *
 * DSH's sessionQuery.readTitleSnapshots(ids) reads each persisted session's
 * complete cold log to fold its title. That is unacceptable on the snapshot
 * path: a real workspace can contain many long sessions. DSH already keeps
 * the title projections in its persisted session projection cache; reading
 * those cached rows (`sessionData.getStatesFromCache` for the complete
 * host-visible state, with `sessionProjections.getProjectionsFromCache` as a
 * client-view fallback) is zero-I/O and opens no log. Live sessions still use
 * the in-memory title service. Hosts without these cache APIs keep the
 * previous read path.
 */
const TITLE_PROJECTION_KEYS = new Set(['title', 'titleSnapshot']);

function titleFromStates(states) {
  if (!states || typeof states !== 'object') return null;
  const snapshot = states.titleSnapshot;
  if (snapshot && typeof snapshot === 'object') {
    const text = typeof snapshot.title === 'string' ? snapshot.title : null;
    if (text && text.trim()) {
      return { title: text, ...(snapshot.source && typeof snapshot.source === 'object' ? { source: snapshot.source } : {}) };
    }
  } else if (typeof snapshot === 'string' && snapshot.trim()) {
    return { title: snapshot };
  }
  const plain = states.title;
  if (typeof plain === 'string' && plain.trim()) return { title: plain };
  if (plain && typeof plain === 'object') {
    const text = typeof plain.title === 'string' ? plain.title : null;
    if (text && text.trim()) {
      return { title: text, ...(plain.source && typeof plain.source === 'object' ? { source: plain.source } : {}) };
    }
  }
  return null;
}

export function createSessionTitleReader(ctx) {
  const get = (name) => {
    try { return ctx?.get?.(name); } catch { return undefined; }
  };

  return async function readSessionTitleSnapshots(ids) {
    try {
      const requested = Array.isArray(ids)
        ? [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))]
        : [];
      if (requested.length === 0) return [];
      const query = get('sessionQuery');
      const sessionData = get('sessionData');
      const projections = get('sessionProjections');
      const sessions = get('sessions');
      const titleService = get('sessionTitle');
      const stateCacheRead = typeof sessionData?.getStatesFromCache === 'function';
      const projectionCacheRead = typeof projections?.getProjectionsFromCache === 'function';
      const cacheRead = stateCacheRead || projectionCacheRead;

      // Older hosts without either projection-cache API keep the previous path.
      if (!cacheRead && typeof query?.readTitleSnapshots === 'function') {
        const rows = await query.readTitleSnapshots(requested);
        return Array.isArray(rows) ? rows : [];
      }

      const headers = new Map();
      if (typeof query?.listSessions === 'function') {
        try {
          const listed = await query.listSessions(undefined, requested);
          if (Array.isArray(listed)) {
            for (const row of listed) {
              const header = row?.header ?? null;
              const id = typeof header?.id === 'string' ? header.id : null;
              if (id) headers.set(id, header);
            }
          }
        } catch { /* metadata unavailable; live title lookup may still succeed */ }
      }

      const rows = [];
      for (const id of requested) {
        let session = null;
        try {
          if (typeof sessions?.get === 'function') session = sessions.get(id) ?? null;
        } catch { session = null; }
        if (session?.header?.id && !headers.has(id)) headers.set(id, session.header);
        if (session && typeof titleService?.get === 'function') {
          try {
            const snapshot = titleService.get(session);
            if (snapshot) {
              rows.push({ sessionId: id, title: snapshot, sourceKind: snapshot?.source?.kind ?? null });
              continue;
            }
          } catch { /* use the cached projection instead */ }
        }
        const header = headers.get(id) ?? null;
        if (!cacheRead || !header) continue;
        let title = null;
        if (stateCacheRead) {
          try {
            const cached = sessionData.getStatesFromCache(header, TITLE_PROJECTION_KEYS);
            title = titleFromStates(cached?.states);
          } catch { title = null; }
        }
        if (!title && projectionCacheRead) {
          try {
            const cached = projections.getProjectionsFromCache(header, TITLE_PROJECTION_KEYS);
            title = titleFromStates(cached?.values);
          } catch { title = null; }
        }
        if (title) rows.push({ sessionId: id, title, sourceKind: title?.source?.kind ?? null });
      }
      return rows;
    } catch { return []; }
  };
}
