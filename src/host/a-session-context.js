/**
 * Minimal host-session lookup for the formal A heartbeat runtime.
 * Only existence and live/persisted metadata are read; message content and
 * titles never enter the heartbeat ledger or RPC response.
 *
 * R2-02: every supported Host source is merged. A single source (for example
 * the combined session query) must never hide a live or persisted session that
 * another supported source can still prove exists.
 */
export function createHostSessionAccess(ctx) {
  const get = (name) => {
    try { return ctx?.get?.(name); } catch { return undefined; }
  };

  function merge(byId, id, patch) {
    if (typeof id !== 'string' || id.length === 0) return;
    const previous = byId.get(id);
    const live = patch.live === true || previous?.live === true;
    const persisted = patch.persisted === true || previous?.persisted === true;
    const origin = patch.origin ?? previous?.origin ?? null;
    byId.set(id, { id, live, persisted, ...(origin ? { origin } : {}) });
  }

  async function inspectSessions() {
    const byId = new Map();
    const sources = { sessionQuery: 'unavailable', live: 'unavailable', persisted: 'unavailable' };
    const errors = [];

    const query = get('sessionQuery');
    if (typeof query?.listSessions === 'function') {
      try {
        const rows = await query.listSessions();
        if (Array.isArray(rows)) {
          sources.sessionQuery = 'ok';
          for (const row of rows) {
            const id = row?.header?.id ?? row?.id ?? null;
            merge(byId, id, {
              live: row?.live === true,
              persisted: row?.persisted === true,
              origin: row?.header?.origin ?? row?.origin ?? null,
            });
          }
        } else sources.sessionQuery = 'failed';
      } catch {
        sources.sessionQuery = 'failed';
        errors.push('sessionQuery');
      }
    }

    const sessions = get('sessions');
    if (typeof sessions?.list === 'function') {
      try {
        const rows = await sessions.list();
        if (Array.isArray(rows)) {
          sources.live = 'ok';
          for (const session of rows) merge(byId, session?.id ?? session?.header?.id ?? null, {
            live: true, origin: session?.header?.origin ?? null,
          });
        } else sources.live = 'failed';
      } catch {
        sources.live = 'failed';
        errors.push('sessions');
      }
    }

    const persistence = get('sessionPersistence');
    if (typeof persistence?.list === 'function') {
      try {
        const rows = await persistence.list();
        if (Array.isArray(rows)) {
          sources.persisted = 'ok';
          for (const row of rows) {
            const id = row?.header?.id ?? row?.id ?? null;
            merge(byId, id, { persisted: true, origin: row?.header?.origin ?? row?.origin ?? null });
          }
        } else sources.persisted = 'failed';
      } catch {
        sources.persisted = 'failed';
        errors.push('sessionPersistence');
      }
    }

    return { sessions: [...byId.values()], sources, errors };
  }

  async function listSessions() {
    const inspected = await inspectSessions();
    return inspected.sessions.map((row) => ({ id: row.id, live: row.live, persisted: row.persisted }));
  }

  async function isSessionValid(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return { valid: false, code: 'session-missing' };
    try {
      const sessions = get('sessions');
      if (typeof sessions?.get === 'function') {
        try { if (sessions.get(sessionId)) return { valid: true, via: 'live' }; } catch { /* try the merged listing */ }
      }
      const inspected = await inspectSessions();
      const row = inspected.sessions.find((entry) => entry.id === sessionId);
      if (row) return row.live === true
        ? { valid: true, via: 'live' }
        : row.persisted === true ? { valid: true, via: 'persisted' } : { valid: false, code: 'session-unavailable' };
      const states = Object.values(inspected.sources);
      if (states.includes('ok')) return { valid: false, code: 'session-missing' };
      if (states.includes('failed')) return { valid: false, code: 'session-check-failed' };
      return { valid: false, code: 'session-store-unavailable' };
    } catch {
      return { valid: false, code: 'session-check-failed' };
    }
  }

  return { listSessions, inspectSessions, isSessionValid };
}
