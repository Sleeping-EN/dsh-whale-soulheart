/**
 * Minimal host-session lookup for the formal A heartbeat runtime.
 * Only existence and live/persisted metadata are read; message content and
 * titles never enter the heartbeat ledger or RPC response.
 */
export function createHostSessionAccess(ctx) {
  const get = (name) => {
    try { return ctx?.get?.(name); } catch { return undefined; }
  };

  async function listSessions() {
    const query = get('sessionQuery');
    if (typeof query?.listSessions === 'function') {
      const rows = await query.listSessions();
      return rows.map((row) => ({
        id: row?.header?.id ?? row?.id ?? null,
        live: row?.live === true,
        persisted: row?.persisted === true,
      })).filter((row) => typeof row.id === 'string' && row.id.length > 0);
    }
    const byId = new Map();
    const sessions = get('sessions');
    if (typeof sessions?.list === 'function') {
      for (const session of sessions.list()) {
        if (typeof session?.id === 'string') byId.set(session.id, { id: session.id, live: true, persisted: false });
      }
    }
    const persistence = get('sessionPersistence');
    if (typeof persistence?.list === 'function') {
      for (const row of await persistence.list()) {
        const id = row?.header?.id ?? row?.id ?? null;
        if (typeof id === 'string' && id.length > 0) {
          const previous = byId.get(id);
          byId.set(id, { id, live: previous?.live === true, persisted: true });
        }
      }
    }
    return [...byId.values()];
  }

  async function isSessionValid(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return { valid: false, code: 'session-missing' };
    try {
      const sessions = get('sessions');
      if (typeof sessions?.get === 'function' && sessions.get(sessionId)) return { valid: true, via: 'live' };
      const query = get('sessionQuery');
      if (typeof query?.listSessions === 'function') {
        const rows = await query.listSessions();
        const row = rows.find((item) => (item?.header?.id ?? item?.id) === sessionId);
        if (!row) return { valid: false, code: 'session-missing' };
        return row.live === true || row.persisted === true
          ? { valid: true, via: row.live === true ? 'live' : 'persisted' }
          : { valid: false, code: 'session-unavailable' };
      }
      const persistence = get('sessionPersistence');
      if (typeof persistence?.stat === 'function') {
        const snap = await persistence.stat(sessionId);
        return snap ? { valid: true, via: 'persisted' } : { valid: false, code: 'session-missing' };
      }
      if (typeof sessions?.list === 'function') {
        return sessions.list().some((session) => session?.id === sessionId)
          ? { valid: true, via: 'live' }
          : { valid: false, code: 'session-missing' };
      }
      return { valid: false, code: 'session-store-unavailable' };
    } catch {
      return { valid: false, code: 'session-check-failed' };
    }
  }

  return { listSessions, isSessionValid };
}
