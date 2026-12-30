/**
 * Real DSH prompt attachment for I. Exactly one systemPrompt.section is
 * registered; its text is generated from the confirmed persona state. We never
 * also register a context with the same content, so one confirmed section is
 * injected once per assembled prompt.
 */
export const PERSONA_PROMPT_SECTION = 'soulheart.persona';
export const PERSONA_PROMPT_HEADER = 'Soulheart 已确认的人设与表达';

export function attachPersonaPrompt(promptService, personaService, options = {}) {
  if (!promptService || typeof promptService.section !== 'function') {
    return { attached: false, reason: 'host-unavailable', verify: async () => {}, dispose: () => {} };
  }
  let disposed = false;
  let disposeSection;
  let retryTimer = null;
  let retryAttempt = 0;
  const retryDelays = Array.isArray(options.retryDelays) ? options.retryDelays : [250, 500, 1000, 2000, 4000];
  function clearRetry() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }
  function scheduleRetry() {
    if (disposed || retryTimer || retryAttempt >= retryDelays.length) return;
    const delay = retryDelays[retryAttempt++];
    retryTimer = setTimeout(() => { retryTimer = null; void verify(); }, delay);
    if (typeof retryTimer.unref === 'function') retryTimer.unref();
  }
  const resolveOwner = (context) => {
    if (disposed || options.isEnabled?.() === false) return { ok: false, code: 'disabled' };
    const sessionId = typeof context?.session?.id === 'string' ? context.session.id : '';
    if (!sessionId) return { ok: false, code: 'session-missing' };
    if (typeof options.resolveOwner !== 'function') return { ok: false, code: 'owner-resolver-unavailable' };
    try {
      const resolved = options.resolveOwner(sessionId);
      if (!resolved || resolved.ok !== true) return { ok: false, code: resolved?.code ?? resolved?.reason ?? 'owner-unresolved' };
      const individualId = resolved.individualId ?? resolved.ownerId ?? null;
      if (typeof individualId !== 'string' || !individualId) return { ok: false, code: 'owner-unresolved' };
      return { ok: true, individualId, target: resolved };
    } catch { return { ok: false, code: 'owner-resolution-failed' }; }
  };
  const injectedText = (context) => {
    const resolved = resolveOwner(context);
    if (!resolved.ok) return '';
    try { return personaService.promptText(resolved.individualId) || ''; } catch { return ''; }
  };
  try {
    disposeSection = promptService.section({
      name: PERSONA_PROMPT_SECTION,
      // Keep this after the host's core sections; the host still owns the
      // canonical ordering and can reorder without our prompt assuming a slot.
      order: 900,
      interpolate: false,
      text: (context) => injectedText(context),
    });
  } catch {
    return { attached: false, reason: 'section-registration-failed', verify: async () => {}, dispose: () => {} };
  }
  const clearBinding = personaService.setHostBinding({
    attached: true, verified: false, reason: 'not-verified', markerCount: 0,
    verify,
  });
  async function verify() {
    if (disposed) return;
    try {
      if (typeof promptService.assemble !== 'function') {
        personaService.setHostBinding({ attached: true, verified: false, reason: 'assemble-unavailable', markerCount: 0, verify });
        return;
      }
      const assembly = await promptService.assemble({});
      const matching = (assembly?.sections ?? []).filter((section) => section.name === PERSONA_PROMPT_SECTION);
      const emptyText = injectedText({});
      const headerCount = matching.reduce((count, section) => count + (String(section.text ?? '').match(new RegExp(PERSONA_PROMPT_HEADER, 'g')) ?? []).length, 0);
      const sectionText = matching.length === 1 ? String(matching[0].text ?? '') : '';
      const verified = matching.length === 1 && emptyText === '' && sectionText.trim() === ''
        && typeof options.resolveOwner === 'function';
      if (verified) { retryAttempt = 0; clearRetry(); }
      personaService.setHostBinding({
        attached: true, verified, markerCount: matching.length,
        reason: verified ? 'registered; empty-context-no-injection' : matching.length !== 1 ? 'section-count-mismatch' : 'empty-context-leak',
        hasContent: false, registered: true, unboundNoInjection: emptyText === '' && sectionText.trim() === '',
        contextAware: typeof options.resolveOwner === 'function', verify,
      });
      if (!verified && (matching.length !== 1 || sectionText.trim() !== '')) scheduleRetry();
    } catch {
      personaService.setHostBinding({ attached: true, verified: false, reason: 'assemble-failed', markerCount: 0, verify });
      scheduleRetry();
    }
  }
  // Async verification is intentionally non-blocking; view() reports the
  // distinction between attached and verified until this resolves.
  void verify();
  return {
    attached: true, reason: 'attached', verify,
    dispose() {
      disposed = true;
      clearRetry();
      try { disposeSection?.(); } catch { /* exact disposer remains idempotent */ }
      try { clearBinding?.(); } catch { /* ignore disposal races */ }
      try { personaService.setHostBinding(null); } catch { /* ignore disposal races */ }
    },
  };
}
