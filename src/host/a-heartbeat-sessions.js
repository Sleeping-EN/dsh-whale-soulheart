/**
 * A heartbeat session candidates.
 *
 * A session is offered only when the Host can prove both facts from trusted
 * registries: the session itself exists in a supported Host session source,
 * and it belongs to exactly one registered Host workspace. Anything else is
 * reported as an excluded session with a concrete reason; nothing is guessed
 * from a title, a directory or the first row of a list.
 */

function shortId(value) {
  return typeof value === 'string' && value.length > 6 ? value.slice(-6) : (typeof value === 'string' ? value : '');
}

function excludesAsUnsupportedOrigin(origin) {
  // Delegated subagent sessions are internal execution contexts, not a
  // user-facing conversation that can own a formal heartbeat.
  return origin === 'subagent';
}

function inventoryExclusionReason(session) {
  const reason = session?.failure?.reason;
  if (typeof reason === 'string' && reason.length > 0) return reason;
  const availability = session?.availability;
  if (availability === 'missing') return 'session-missing';
  if (availability === 'unavailable') return 'session-unavailable';
  return 'session-not-available';
}

function sourceAvailability(sources) {
  return Object.values(sources && typeof sources === 'object' ? sources : {}).some((state) => state === 'ok');
}

/**
 * Pure report builder, kept separate from Host services so the filtering rules
 * can be regression-tested without a running DSH process.
 */
export function buildHeartbeatSessionReport({ inspected, inventory, inventoryError = null } = {}) {
  const sources = inspected?.sources && typeof inspected.sources === 'object'
    ? inspected.sources : { sessionQuery: 'unavailable', live: 'unavailable', persisted: 'unavailable' };
  const inspectedRows = new Map();
  for (const row of Array.isArray(inspected?.sessions) ? inspected.sessions : []) {
    if (typeof row?.id === 'string' && row.id.length > 0) inspectedRows.set(row.id, row);
  }
  const anySourceWorks = sourceAvailability(sources);
  const inventoryUsable = !inventoryError && Array.isArray(inventory?.candidates);
  const inventoryCandidates = inventoryUsable ? inventory.candidates : [];

  const excluded = new Map();
  const exclude = (sessionId, reason) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0 || excluded.has(sessionId)) return;
    excluded.set(sessionId, { sessionId, shortId: shortId(sessionId), reason });
  };

  const claims = new Map();
  for (const workspace of inventoryCandidates) {
    if (!workspace || typeof workspace.workspaceId !== 'string' || !Array.isArray(workspace.sessions)) continue;
    for (const session of workspace.sessions) {
      const sessionId = session?.sessionId;
      if (typeof sessionId !== 'string' || sessionId.length === 0) continue;
      const list = claims.get(sessionId) ?? [];
      list.push({ workspace, session });
      claims.set(sessionId, list);
    }
  }

  const candidates = [];
  if (!anySourceWorks) {
    // No Host session source could be read: nothing can be verified, so no
    // session is offered even when a workspace registry still lists it.
    for (const sessionId of claims.keys()) exclude(sessionId, 'session-sources-unavailable');
    for (const sessionId of inspectedRows.keys()) exclude(sessionId, 'session-sources-unavailable');
  } else if (!inventoryUsable) {
    for (const sessionId of inspectedRows.keys()) {
      exclude(sessionId, inventoryError ?? 'session-eligibility-unavailable');
    }
  } else {
    for (const [sessionId, list] of claims) {
      if (list.length > 1) {
        exclude(sessionId, 'session-workspace-ambiguous');
        continue;
      }
      const { workspace, session } = list[0];
      if (session.selectable !== true) {
        exclude(sessionId, inventoryExclusionReason(session));
        continue;
      }
      const row = inspectedRows.get(sessionId);
      if (!row) {
        // The workspace registry names it but no supported Host session
        // source can prove it exists right now.
        exclude(sessionId, 'session-missing');
        continue;
      }
      if (row.live !== true && row.persisted !== true) {
        exclude(sessionId, 'session-unavailable');
        continue;
      }
      if (excludesAsUnsupportedOrigin(row.origin)) {
        exclude(sessionId, 'session-not-bindable');
        continue;
      }
      if (typeof workspace.workspaceName !== 'string' || workspace.workspaceName.length === 0) {
        exclude(sessionId, 'session-eligibility-unavailable');
        continue;
      }
      candidates.push({
        sessionId,
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.workspaceName,
        sessionName: typeof session.sessionName === 'string' && session.sessionName.length > 0 ? session.sessionName : null,
        ordinal: Number.isInteger(session.ordinal) ? session.ordinal : null,
        shortId: shortId(sessionId),
        displayId: null,
        live: row.live === true,
        persisted: row.persisted === true,
        availability: row.live === true ? 'live' : 'persisted',
        ...(row.origin ? { origin: row.origin } : {}),
      });
    }
    for (const sessionId of inspectedRows.keys()) {
      if (!claims.has(sessionId)) exclude(sessionId, 'session-workspace-unmapped');
    }
  }

  // Same-name workspaces/sessions stay distinguishable: duplicate visible
  // short suffixes fall back to the full session id for every colliding row.
  const visibleCounts = new Map();
  for (const candidate of candidates) {
    const key = `${candidate.workspaceName}\u0000${candidate.shortId}`;
    visibleCounts.set(key, (visibleCounts.get(key) ?? 0) + 1);
  }
  for (const candidate of candidates) {
    const key = `${candidate.workspaceName}\u0000${candidate.shortId}`;
    candidate.displayId = (visibleCounts.get(key) ?? 0) > 1 ? candidate.sessionId : candidate.shortId;
  }

  return {
    candidates,
    excluded: [...excluded.values()],
    diagnostics: {
      sources,
      sessionErrors: Array.isArray(inspected?.errors) ? [...inspected.errors] : [],
      inventory: inventoryError ?? 'ok',
      hostListed: inspectedRows.size,
      workspaceMapped: claims.size,
      candidateCount: candidates.length,
      excludedCount: excluded.size,
    },
  };
}

/** Host adapter: reads live services only, never writes state. */
export function createHeartbeatSessionDirectory({ sessionAccess, scopeBinding } = {}) {
  if (!sessionAccess || typeof sessionAccess.inspectSessions !== 'function') {
    throw new Error('createHeartbeatSessionDirectory requires sessionAccess.inspectSessions');
  }
  async function list() {
    let inspected;
    try {
      inspected = await sessionAccess.inspectSessions();
    } catch {
      inspected = { sessions: [], sources: { sessionQuery: 'failed', live: 'failed', persisted: 'failed' }, errors: ['sessionAccess'] };
    }
    let inventory = null;
    let inventoryError = null;
    if (!scopeBinding || typeof scopeBinding.listChoices !== 'function') {
      inventoryError = 'session-eligibility-unavailable';
    } else {
      try {
        const value = await scopeBinding.listChoices();
        if (value && Array.isArray(value.candidates)) {
          inventory = value;
          if (value.ok === false) inventoryError = value.failure?.code ?? 'session-eligibility-unavailable';
        } else inventoryError = 'session-eligibility-unavailable';
      } catch {
        inventoryError = 'session-eligibility-check-failed';
      }
    }
    return buildHeartbeatSessionReport({ inspected, inventory, inventoryError });
  }
  return { list };
}
