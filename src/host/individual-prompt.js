/**
 * Real DSH prompt context for the 4.17 per-individual expression layer.
 *
 * This is deliberately NOT a second persona section. It emits one short
 * addendum only when the assembled session's id resolves to exactly one active
 * channel binding whose individual has an effective expression preference.
 * Unbinding, pausing, clearing the override or a damaged ledger all produce an
 * empty string. The resolver is synchronous and never caches a previous value.
 */
export const INDIVIDUAL_PROMPT_CONTEXT = 'soulheart.individual-expression';

export function attachIndividualPrompt(promptService, configService, options = {}) {
  if (!promptService || typeof promptService.context !== 'function') {
    return { attached: false, reason: 'host-context-unavailable', dispose: () => {}, preview: () => '' };
  }
  if (!configService || typeof configService.expressionPromptForSession !== 'function') {
    return { attached: false, reason: 'individual-config-unavailable', dispose: () => {}, preview: () => '' };
  }
  let disposed = false;
  const preview = (sessionId) => {
    if (disposed || typeof sessionId !== 'string' || !sessionId) return '';
    try {
      const text = configService.expressionPromptForSession(sessionId);
      return typeof text === 'string' ? text : '';
    } catch { return ''; }
  };
  let disposeContext;
  try {
    disposeContext = promptService.context({
      name: options.name ?? INDIVIDUAL_PROMPT_CONTEXT,
      order: Number.isFinite(options.order) ? options.order : 920,
      interpolate: false,
      text: (context) => {
        try {
          if (disposed) return '';
          const sessionId = typeof context?.session?.id === 'string' ? context.session.id : '';
          if (!sessionId) return '';
          return preview(sessionId);
        } catch { return ''; }
      },
    });
  } catch {
    return { attached: false, reason: 'context-registration-failed', dispose: () => {}, preview };
  }
  return {
    attached: true, reason: 'attached', preview,
    dispose() {
      disposed = true;
      try { disposeContext?.(); } catch { /* disposer is idempotent */ }
    },
  };
}
