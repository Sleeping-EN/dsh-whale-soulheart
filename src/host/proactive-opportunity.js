/**
 * Offer one accepted A heartbeat opportunity to the activity owners.
 *
 * Life (or, when life does not handle it, J learning) owns at most one
 * internal activity slot. G proactive contact is a separate communication
 * decision: it is offered the same heartbeat after the internal activity and
 * records its own decision/candidate ledger, so it may choose silence after a
 * completed activity. No new timer or scheduler is created here.
 *
 * @param {object} event accepted A heartbeat opportunity
 * @param {object} services injected live services (all optional for tests)
 * @returns {Promise<{ok:boolean, lifeHandled:boolean, jAttempted:number, gConsidered:boolean, gFailed?:boolean, failedClosed?:boolean, code?:string}>}
 */
export async function offerHeartbeatOpportunity(event, {
  life = null,
  jKnowledge = null,
  gContact = null,
  activeBinding = null,
  resolveScope = null,
} = {}) {
  if (!event || typeof event !== 'object') {
    return { ok: false, code: 'opportunity-required', lifeHandled: false, jAttempted: 0, gConsidered: false };
  }
  let lifeHandled = false;
  if (life) {
    try {
      lifeHandled = (await life.onHeartbeatOpportunity(event))?.handled === true;
    } catch {
      // Fail closed for this opportunity: never retry it through J or G.
      return { ok: false, code: 'life-opportunity-failed', lifeHandled: false, jAttempted: 0, gConsidered: false, failedClosed: true };
    }
  }
  const callbacks = (Array.isArray(event.decisions) ? event.decisions : [])
    .filter((decision) => typeof decision?.callbackId === 'string' && decision.callbackId);
  let jAttempted = 0;
  if (!lifeHandled && jKnowledge && event.sessionId) {
    for (const decision of callbacks) {
      try {
        const attempted = jKnowledge.learningOpportunity({
          sessionId: event.sessionId,
          eventId: decision.callbackId,
          atUtcMs: event.atUtcMs,
        });
        jAttempted += Number(attempted?.attempted ?? attempted?.results?.length ?? 0) || 0;
      } catch { /* legacy J opportunity stays best-effort; G has its own ledger */ }
    }
  }
  const base = { ok: true, lifeHandled, jAttempted, gConsidered: false };
  if (!gContact || !event.sessionId) return base;
  try {
    const active = typeof activeBinding === 'function' ? await activeBinding() : null;
    if (!active?.ok || !active.binding?.sessionId || active.binding.sessionId !== event.sessionId) return base;
    const resolved = typeof resolveScope === 'function'
      ? await resolveScope({
        workspaceId: active.binding.workspaceId,
        sessionId: active.binding.sessionId,
        contextAudience: 'owner',
      })
      : null;
    if (!resolved?.ok) return base;
    await gContact.runOpportunity(resolved.scope, {
      opportunityId: `a-heartbeat:${event.atUtcMs}:${active.binding.sessionId}:${resolved.bindingRevision}`,
      source: 'greeting',
      trigger: 'a-heartbeat',
    });
    return { ...base, gConsidered: true };
  } catch {
    // A G failure must never alter A heartbeat processing or trigger a retry
    // through a different owner.
    return { ...base, gFailed: true };
  }
}
