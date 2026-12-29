/**
 * Real DSH Host context registration for H 4.16.
 *
 * One dynamic PromptContext is registered. On every assemble it derives the
 * session identity and the latest human user text from the Host's Session,
 * then asks H for already-authorized, session-audienced memory. The provider
 * is synchronous and never caches H content, so revoking a grant or narrowing
 * an audience takes effect at the next assembly.
 */
export const H_MEMORY_PROMPT_CONTEXT = 'soulheart.h-memory-context';
export const H_MEMORY_PROMPT_HEADER = '[Soulheart H 记忆上下文]';

function textFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') parts.push(block);
    else if (block && typeof block === 'object' && typeof block.text === 'string') parts.push(block.text);
  }
  return parts.join('\n');
}

function textFromMessage(message) {
  if (!message || typeof message !== 'object') return '';
  return (typeof message.content === 'string' || Array.isArray(message.content))
    ? textFromContent(message.content)
    : (typeof message.text === 'string' ? message.text : '');
}

function isHumanUserMessage(message) {
  if (!message || message.role !== 'user') return false;
  // Host/plugin notifications are also user-role to wake the model, but they
  // are not a human's current sentence and must not become the recall query.
  return !message.source || message.source.kind === 'user' || message.source.kind === undefined;
}

/**
 * Read only the latest human user text. The Session interface is synchronous,
 * so no stale async cache or scope is needed.
 */
export function latestHumanUserText(session) {
  if (!session || typeof session !== 'object') return '';
  try {
    if (typeof session.deriveMessages === 'function') {
      const messages = session.deriveMessages();
      if (Array.isArray(messages)) {
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          const message = messages[i];
          if (!isHumanUserMessage(message)) continue;
          const text = textFromMessage(message).trim();
          if (text) return text.slice(0, 4000);
        }
      }
    }
  } catch { /* fall through to the session event log */ }
  try {
    const events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : [];
    if (Array.isArray(events)) {
      for (let i = events.length - 1; i >= 0; i -= 1) {
        const event = events[i];
        if (!event || event.type !== 'user/message') continue;
        const message = event.data ?? event.message ?? null;
        if (!isHumanUserMessage(message)) continue;
        const text = textFromMessage(message).trim();
        if (text) return text.slice(0, 4000);
      }
    }
  } catch { /* no usable session text */ }
  return '';
}

export function attachHMemoryPrompt(promptService, hMemory, options = {}) {
  const h416 = hMemory?.h416 ?? null;
  if (!h416 || typeof h416.contextForSession !== 'function') {
    return { attached: false, reason: 'h-memory-416-unavailable', dispose: () => {}, preview: () => ({ ok: true, text: '', items: [] }) };
  }
  if (!promptService || typeof promptService.context !== 'function') {
    return { attached: false, reason: 'host-context-unavailable', dispose: () => {}, preview: () => ({ ok: true, text: '', items: [] }) };
  }
  let disposed = false;
  let disposeContext = null;
  const preview = (session) => {
    if (disposed) return { ok: true, text: '', items: [] };
    const sessionId = typeof session?.id === 'string' ? session.id : '';
    const query = latestHumanUserText(session);
    if (!sessionId || !query) return { ok: true, text: '', items: [], reason: 'no-session-or-human-query' };
    try {
      return h416.contextForSession(sessionId, query);
    } catch { return { ok: false, code: 'h-context-provider-failed', text: '', items: [] }; }
  };
  try {
    disposeContext = promptService.context({
      name: options.name ?? H_MEMORY_PROMPT_CONTEXT,
      order: Number.isFinite(options.order) ? options.order : 910,
      interpolate: false,
      // PromptContext is synchronous. A failure returns no text, never a
      // cached previous scope or a broader fallback.
      text: (context) => {
        try {
          if (disposed) return '';
          const session = context?.session ?? null;
          const sessionId = typeof session?.id === 'string' ? session.id : '';
          if (!sessionId) return '';
          // R2-06: with H context disabled, or without an active context
          // grant whose purpose matches the policy, there is nothing to
          // assemble. Skip scanning the whole session history in that common
          // case; the real provider below still owns all authorization and
          // audience checks.
          if (typeof h416.hasContextCandidate === 'function' && !h416.hasContextCandidate(sessionId)) return '';
          const result = preview(session);
          return result?.ok && typeof result.text === 'string' ? result.text : '';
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
