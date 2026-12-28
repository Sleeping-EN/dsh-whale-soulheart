/**
 * 4.14.0 G proactive contact — channel registry and adapters.
 *
 * Two channels are deliberately distinct:
 *   - local-reminder-center: a plugin-local record, visible only when the
 *     plugin reads it; it is never a DSH delivery.
 *   - dsh-session-notice: a plugin-sourced user-role context/turn-trigger
 *     notice written through public DSH Host services (followup + flush). It
 *     wakes the target Agent but is not an assistant reply. Its receipt means
 *     inbox persistence when flushed, never "read", execution or reply.
 *
 * No version strings are used for capability decisions. Services and method
 * shapes are detected at runtime; tests inject plain fakes.
 */
import crypto from 'node:crypto';
import { validateContactContent } from '../core/g-contact-decision.js';

export const G_CONTACT_CHANNEL_LOCAL = 'local-reminder-center';
export const G_CONTACT_CHANNEL_DSH = 'dsh-session-notice';
export const SOULHEART_PROACTIVE_SOURCE_KIND = 'soulheart-proactive';

const DEFAULT_OPERATION_TIMEOUT_MS = 15000;

function safe(fn, fallback = undefined) {
  try { return fn(); } catch { return fallback; }
}

function isFunction(value) {
  return typeof value === 'function';
}

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

async function withTimeout(promise, ms, code) {
  if (!Number.isFinite(ms) || ms <= 0) return await promise;
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function serviceContainer(host) {
  if (!host || typeof host !== 'object') return null;
  if (isFunction(host.get)) return host;
  if (isFunction(host.services?.get)) return host.services;
  return null;
}

/**
 * Resolve the public services a real Host composition exposes. This only reads
 * service handles; it makes no calls and creates nothing. The caller may also
 * pass an async getServices() function later if services are loaded lazily.
 */
export function resolveDshHostServices(ctx) {
  const get = (name) => {
    if (!ctx || !isFunction(ctx.get)) return undefined;
    return safe(() => ctx.get(name));
  };
  return {
    agents: get('agents'),
    sessions: get('sessions'),
    sessionPersistence: get('sessionPersistence'),
    workspaceRegistry: get('workspaceRegistry'),
    sessionController: get('sessionController'),
  };
}

/** Detect services from the family of service containers used by the Host. */
export function detectHostServices(source) {
  if (!source || typeof source !== 'object') return {};
  if (source.agents || source.sessions || source.sessionPersistence
    || source.workspaceRegistry || source.sessionController) {
    return source;
  }
  const container = serviceContainer(source);
  return container ? resolveDshHostServices(container) : {};
}

async function servicesAt(options) {
  if (isFunction(options.getServices)) {
    const resolved = await options.getServices();
    return detectHostServices(resolved);
  }
  if (options.ctx) return resolveDshHostServices(options.ctx);
  return detectHostServices(options.services);
}

function archiveAccess(registry) {
  if (!registry) return false;
  if (isFunction(registry.archivedSessionIds)) return true;
  const value = safe(() => registry.archivedSessionIds);
  return value !== undefined && value !== null;
}

async function archivedSessionSet(registry) {
  let raw = registry.archivedSessionIds;
  if (isFunction(raw)) raw = await raw.call(registry);
  if (raw === undefined || raw === null) return null;
  if (typeof raw.has === 'function') return raw;
  if (Array.isArray(raw)) return new Set(raw);
  if (typeof raw[Symbol.iterator] === 'function') return new Set([...raw]);
  return null;
}

function headerOf(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.found === false) return null;
  if (value.header && typeof value.header === 'object') return value.header;
  if (value.session?.header && typeof value.session.header === 'object') return value.session.header;
  if (value.session && typeof value.session === 'object' && value.session.id) return value.session.header ?? value.session;
  if (value.id || value.version || value.cwd) return value;
  if (value.agent?.session?.header) return value.agent.session.header;
  return null;
}

function isMissingStatResult(value) {
  return value === undefined || value === null || value === false || value?.found === false;
}

function headerIsDelegated(header) {
  if (!header) return false;
  if (Number.isFinite(header.delegationDepth) && header.delegationDepth > 0) return true;
  if (typeof header.origin === 'string' && ['subagent', 'delegated'].includes(header.origin.toLowerCase())) return true;
  return false;
}

function messageFoundInList(messages, messageId) {
  if (!Array.isArray(messages)) return false;
  return messages.some((message) => message?.id === messageId);
}

function inboxIds(agent) {
  const out = [];
  const add = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (typeof item === 'string') out.push(item);
      else if (typeof item?.id === 'string') out.push(item.id);
    }
  };
  add(agent?.inbox?.nextTurn);
  add(agent?.inbox?.nextStep);
  return out;
}

/**
 * Plugin-local reminder centre adapter. It never claims DSH delivery or read
 * receipt. `deliver` is an optional sink supplied by the Host composition; its
 * only accepted success status is `stored-local`.
 */
export function createLocalReminderCenterAdapter({
  deliver = null, read = null, cancel = null, now = () => Date.now(),
} = {}) {
  const name = G_CONTACT_CHANNEL_LOCAL;
  function describe() {
    const limitations = [
      'Visible only when the plugin page or another plugin reader reads the local reminder store.',
      'Not a DSH notification, Session message, system notification or external delivery.',
      'No read receipt; no assistant reply is produced.',
    ];
    return {
      ok: true,
      name,
      available: true,
      reason: null,
      requirements: [],
      semantics: {
        channel: 'local-reminder-center',
        writes: 'plugin-local reminder record',
        wakesAgent: false,
        pageIndependent: false,
        pageVisibleOnly: true,
        assistantReply: false,
        readReceipt: false,
        executionReceipt: false,
        deliveredConfirmation: false,
        receiptMeaning: 'stored in the plugin local reminder store',
      },
      cost: { kind: 'none', note: 'No model, network or DSH delivery is involved.' },
      limitations,
      canSubmit: true,
      canReadback: isFunction(read),
      canCancel: isFunction(cancel),
      canFlush: false,
    };
  }

  async function send(request = {}) {
    const content = validateContactContent(request.content);
    if (!content.ok) {
      return { status: 'failed', channel: name, stored: false, delivered: false, definitelyNotSent: true, reason: content.code };
    }
    if (isFunction(request.signal?.throwIfAborted)) {
      if (request.signal.aborted) {
        return { status: 'failed', channel: name, stored: false, delivered: false, definitelyNotSent: true, reason: 'aborted-before-send' };
      }
    }
    if (!isFunction(deliver)) {
      return {
        status: 'stored-local', channel: name, stored: true, delivered: false, definitelyNotSent: false,
        storedAtUtcMs: Number(now()), reason: null, flush: null,
      };
    }
    let receipt;
    try {
      receipt = await deliver({ ...clone(request), content: content.text, channel: name });
    } catch {
      return {
        status: 'unknown', channel: name, stored: null, delivered: false, definitelyNotSent: false,
        reason: 'local-store-error', flush: null,
      };
    }
    const status = receipt?.status;
    if (status === 'stored-local') {
      return {
        status, channel: name, stored: true, delivered: false, definitelyNotSent: false,
        storedAtUtcMs: Number(now()), reason: receipt?.reason ?? null, providerRef: receipt?.providerRef ?? null, flush: null,
      };
    }
    if (['failed', 'unknown', 'cancelled'].includes(status)) {
      return {
        status, channel: name, stored: status === 'failed' ? false : null, delivered: false,
        definitelyNotSent: receipt?.definitelyNotSent === true,
        reason: receipt?.reason ?? status, flush: null,
      };
    }
    return {
      status: 'unknown', channel: name, stored: null, delivered: false, definitelyNotSent: false,
      reason: 'invalid-local-receipt', flush: null,
    };
  }

  async function readback(request = {}) {
    if (!isFunction(read)) return fail('local-readback-unavailable', { unavailable: true });
    try {
      const result = await read(request);
      return result && typeof result === 'object' ? result : { ok: false, code: 'local-readback-invalid' };
    } catch {
      return fail('local-readback-failed');
    }
  }

  async function cancelSend(request = {}) {
    if (!isFunction(cancel)) return fail('local-cancel-unavailable', { retracted: false, unavailable: true });
    try {
      const result = await cancel(request);
      return result && typeof result === 'object' ? result : { ok: true, retracted: result === true };
    } catch {
      return fail('local-cancel-failed', { retracted: false });
    }
  }

  return { name, describe, send, readback, cancel: cancelSend };
}

/**
 * DSH native session-notice adapter.
 *
 * Required public services for `available: true`:
 *   workspaceRegistry.resolveBySession, workspaceRegistry.archivedSessionIds,
 *   sessionController.resolveAgent, and a session-existence source
 *   (sessionPersistence.stat or agents/sessions lookup).
 * Optional capabilities: sessions.flush (durable inbox receipt),
 * agents.get (best-effort cancel), sessions.get (best-effort readback).
 *
 * Direct Host plugin services are an in-process privilege boundary; target
 * fields are candidates to validate, not trusted authority. This adapter
 * never manufactures membership (no attachSession), never writes assistant
 * messages and never edits Session storage.
 */
export function createDshSessionNoticeAdapter({
  services = null, getServices = null, ctx = null,
  sourceKind = SOULHEART_PROACTIVE_SOURCE_KIND,
  now = () => Date.now(),
  createMessageId = () => crypto.randomUUID(),
  operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
  readback: injectedReadback = null,
  cancel: injectedCancel = null,
} = {}) {
  const name = G_CONTACT_CHANNEL_DSH;
  const options = { services, getServices, ctx, readback: injectedReadback, cancel: injectedCancel };
  if (typeof sourceKind !== 'string' || !sourceKind || sourceKind === 'user' || sourceKind === 'schedule') {
    throw new Error('invalid soulheart proactive source kind');
  }

  async function currentServices() {
    return await servicesAt(options);
  }

  function hasExistenceSource(s) {
    return isFunction(s.sessionPersistence?.stat) || isFunction(s.agents?.get) || isFunction(s.sessions?.get);
  }

  function capabilityOf(s, adapted = null) {
    const missing = [];
    if (!isFunction(s.workspaceRegistry?.resolveBySession)) missing.push('workspaceRegistry.resolveBySession');
    if (!archiveAccess(s.workspaceRegistry)) missing.push('workspaceRegistry.archivedSessionIds');
    if (!isFunction(s.sessionController?.resolveAgent)) missing.push('sessionController.resolveAgent');
    if (!hasExistenceSource(s)) missing.push('sessionPersistence.stat|agents.get|sessions.get');
    const limitations = [
      'Writes a plugin-sourced user-role context/turn-trigger notice; it is not an assistant reply and not a human-authored message.',
      'An assistant reply requires the target Session to have a working model; a model failure does not change the inbox receipt.',
      'Receipt means inbox persistence when flushed; it is not read, execution or assistant-reply confirmation. No human-read receipt exists.',
      'The DSH Host must be running. This is not a system/OS notification or external channel.',
      'Waking a target may add normal Agent context and consume model tokens. Delivery is at-least-once; followup has no idempotency guarantee.',
    ];
    if (!isFunction(s.sessions?.flush)) limitations.push('sessions.flush is unavailable: sending can only be reported as submitted, not inbox-persisted.');
    if (!isFunction(s.sessions?.get)) limitations.push('sessions.get is unavailable: readback is unavailable.');
    if (!isFunction(s.agents?.get)) limitations.push('agents.get is unavailable: best-effort inbox cancellation is unavailable.');
    if (!isFunction(s.sessionPersistence?.stat)) limitations.push('sessionPersistence.stat is unavailable: target existence uses live-service lookup only.');
    return {
      ok: true,
      name,
      available: missing.length === 0,
      reason: missing.length === 0 ? null : 'required-host-services-unavailable',
      missing,
      requirements: {
        hostRunning: true,
        workspaceRegistry: { resolveBySession: isFunction(s.workspaceRegistry?.resolveBySession), archivedSessionIds: archiveAccess(s.workspaceRegistry) },
        sessionController: { resolveAgent: isFunction(s.sessionController?.resolveAgent) },
        sessionExistence: {
          sessionPersistenceStat: isFunction(s.sessionPersistence?.stat),
          agentsGet: isFunction(s.agents?.get),
          sessionsGet: isFunction(s.sessions?.get),
        },
        sessionsFlush: isFunction(s.sessions?.flush),
        agentsGet: isFunction(s.agents?.get),
      },
      semantics: {
        channel: 'dsh-session-notice',
        writes: 'plugin-sourced user-role context/turn-trigger notice',
        sourceKind,
        role: 'user',
        assistantReply: false,
        wakesAgent: true,
        pageIndependent: true,
        hostMustRun: true,
        readReceipt: false,
        executionReceipt: false,
        deliveredConfirmation: 'inbox-persisted-when-flushed',
        idempotent: false,
        atLeastOnce: true,
        receiptMeaning: 'inbox persistence when sessions.flush resolves true; not read/execution/assistant reply',
      },
      cost: {
        kind: 'target-model-turn',
        note: 'The notice itself is deterministic. Waking the target may start a model turn and consume that Session\'s model tokens; a working model is required for an assistant reply.',
      },
      limitations,
      canSubmit: missing.length === 0,
      canReadback: isFunction(injectedReadback) || isFunction(s.sessions?.get) || isFunction(s.agents?.get),
      canCancel: isFunction(injectedCancel) || isFunction(s.agents?.get),
      canFlush: isFunction(s.sessions?.flush),
    };
  }

  async function describe() {
    const s = await currentServices();
    return capabilityOf(s);
  }

  async function lookupLive(s, sessionId) {
    let agent = null;
    if (isFunction(s.agents?.get)) agent = await s.agents.get(sessionId);
    let session = null;
    if (!agent && isFunction(s.sessions?.get)) session = await s.sessions.get(sessionId);
    return { agent: agent ?? null, session: session ?? agent?.session ?? null };
  }

  async function validateTarget(s, target, { signal = null } = {}) {
    if (!target || typeof target !== 'object') return fail('target-required');
    const sessionId = typeof target.sessionId === 'string' && target.sessionId.trim() ? target.sessionId.trim() : null;
    const expectedWorkspaceId = typeof (target.hostWorkspaceId ?? target.workspaceId) === 'string'
      ? (target.hostWorkspaceId ?? target.workspaceId).trim() : '';
    if (!sessionId) return fail('target-session-required');
    if (!expectedWorkspaceId) return fail('target-workspace-required');
    const registry = s.workspaceRegistry;
    let statResult = undefined;
    let statError = null;
    if (isFunction(s.sessionPersistence?.stat)) {
      try {
        statResult = await withTimeout(Promise.resolve(s.sessionPersistence.stat(sessionId, signal ? { signal } : undefined)),
          operationTimeoutMs, 'session-stat-timeout');
      } catch (error) {
        statError = error?.code === 'session-stat-timeout' ? 'session-stat-timeout' : 'session-stat-failed';
      }
    }
    let live = { agent: null, session: null };
    if ((statError || isMissingStatResult(statResult)) && (isFunction(s.agents?.get) || isFunction(s.sessions?.get))) {
      try {
        live = await withTimeout(Promise.resolve(lookupLive(s, sessionId)), operationTimeoutMs, 'session-lookup-timeout');
      } catch {
        live = { agent: null, session: null };
      }
    }
    const statHeader = headerOf(statResult);
    const header = statHeader ?? headerOf(live.session) ?? headerOf(live.agent);
    const exists = !isMissingStatResult(statResult) || Boolean(live.agent || live.session);
    if (!exists) return fail(statError ?? 'target-session-not-found');
    if (headerIsDelegated(header)) return fail('target-session-delegated');
    let workspace;
    try {
      workspace = await withTimeout(Promise.resolve(registry.resolveBySession(sessionId)), operationTimeoutMs, 'workspace-resolve-timeout');
    } catch (error) {
      return fail(error?.code === 'workspace-resolve-timeout' ? 'workspace-resolve-timeout' : 'workspace-resolve-failed');
    }
    const actualWorkspaceId = workspace?.id ?? workspace?.workspaceId ?? null;
    if (!actualWorkspaceId) return fail('target-not-in-registered-workspace');
    if (String(actualWorkspaceId) !== String(expectedWorkspaceId)) return fail('target-workspace-mismatch');
    if (workspace?.archived === true) return fail('target-workspace-archived');
    let archived = null;
    try { archived = await archivedSessionSet(registry); } catch { archived = null; }
    if (!archived) return fail('archive-state-unavailable');
    if (archived.has(sessionId)) return fail('target-session-archived');
    return { ok: true, sessionId, workspaceId: String(actualWorkspaceId), header, live };
  }

  async function resolveAgent(s, sessionId) {
    let resolved;
    try {
      resolved = await withTimeout(Promise.resolve(s.sessionController.resolveAgent(sessionId)), operationTimeoutMs, 'agent-resolve-timeout');
    } catch (error) {
      return fail(error?.code === 'agent-resolve-timeout' ? 'agent-resolve-timeout' : 'agent-resolve-failed');
    }
    if (!resolved || resolved.error || !resolved.agent) {
      return fail('target-agent-unresolved', { detail: typeof resolved?.error === 'string' ? resolved.error : 'no-agent' });
    }
    const agent = resolved.agent;
    if (!isFunction(agent.followup)) return fail('target-agent-cannot-followup');
    const agentSessionId = agent.session?.id ?? agent.sessionId ?? null;
    if (agentSessionId && String(agentSessionId) !== String(sessionId)) return fail('target-agent-session-mismatch');
    return { ok: true, agent };
  }

  function buildMessage(messageId, content) {
    return {
      id: messageId,
      role: 'user',
      content: [{ type: 'text', text: content }],
      source: { kind: sourceKind },
    };
  }

  async function send(request = {}) {
    const s = await currentServices();
    const capability = capabilityOf(s);
    if (!capability.available) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: 'channel-unavailable', missing: capability.missing, providerRef: null,
      };
    }
    const content = validateContactContent(request.content);
    if (!content.ok) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: content.code, providerRef: null,
      };
    }
    const target = request.target ?? {};
    if (request.signal?.aborted) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: 'aborted-before-send', providerRef: null,
      };
    }
    const first = await validateTarget(s, target, { signal: request.signal });
    if (!first.ok) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: first.code, providerRef: null,
      };
    }
    const resolved = await resolveAgent(s, first.sessionId);
    if (!resolved.ok) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: resolved.code, providerRef: null,
      };
    }
    // Re-check membership/archive/existence immediately before send. This is
    // intentionally after cold-Agent resolution, which can take time.
    const second = await validateTarget(s, target, { signal: request.signal });
    if (!second.ok) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: second.code, providerRef: null,
      };
    }
    if (request.signal?.aborted) {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: 'aborted-before-send', providerRef: null,
      };
    }
    let messageId;
    try {
      messageId = typeof createMessageId === 'function' ? createMessageId() : crypto.randomUUID();
    } catch {
      return {
        status: 'failed', channel: name, messageId: null, flushed: null, definitelyNotSent: true,
        reason: 'message-id-generation-failed', providerRef: null,
      };
    }
    const message = buildMessage(messageId, content.text);
    const startedAt = Number(now());
    try {
      resolved.agent.followup(message);
    } catch {
      // followup has no receipt and may have enqueued before throwing. Never
      // report this as definitely-not-sent and never auto-retry it.
      return {
        status: 'unknown', channel: name, messageId, flushed: null, acceptedAtUtcMs: startedAt,
        definitelyNotSent: false, reason: 'followup-threw', providerRef: messageId,
      };
    }
    let flushed = null;
    let flushReason = null;
    if (isFunction(s.sessions?.flush)) {
      try {
        const value = await withTimeout(Promise.resolve(s.sessions.flush(resolved.agent.session ?? first.sessionId)),
          operationTimeoutMs, 'flush-timeout');
        flushed = value === true;
        if (!flushed) flushReason = 'flush-false';
      } catch (error) {
        flushed = null;
        flushReason = error?.code === 'flush-timeout' ? 'flush-timeout' : 'flush-error';
      }
    } else {
      flushReason = 'flush-unavailable';
    }
    const acceptedAtUtcMs = Number(now());
    if (flushed === true) {
      return {
        status: 'inbox-accepted', channel: name, messageId, flushed: true, acceptedAtUtcMs,
        deliveredAtUtcMs: acceptedAtUtcMs, definitelyNotSent: false, reason: null,
        providerRef: messageId, receiptMeaning: 'inbox-persisted',
      };
    }
    if (flushed === null && flushReason === 'flush-unavailable') {
      return {
        status: 'submitted', channel: name, messageId, flushed: null, acceptedAtUtcMs,
        definitelyNotSent: false, reason: 'flush-unavailable', providerRef: messageId,
        receiptMeaning: 'api-accepted-not-durable',
      };
    }
    return {
      status: 'unknown', channel: name, messageId, flushed, acceptedAtUtcMs,
      definitelyNotSent: false, reason: flushReason ?? 'flush-unknown', providerRef: messageId,
    };
  }

  async function readback(request = {}) {
    const sessionId = request.sessionId ?? request.target?.sessionId;
    const messageId = request.messageId ?? request.providerRef;
    if (!messageId) return fail('message-id-required');
    if (isFunction(injectedReadback)) {
      try {
        const value = await injectedReadback({ ...request });
        return normalizeReadback(value);
      } catch { return fail('readback-failed'); }
    }
    const s = await currentServices();
    if (!s || (!isFunction(s.sessions?.get) && !isFunction(s.agents?.get))) {
      return fail('readback-unavailable', { unavailable: true });
    }
    let live = { agent: null, session: null };
    try {
      if (isFunction(s.agents?.get)) live.agent = await s.agents.get(sessionId);
      if (isFunction(s.sessions?.get)) live.session = await s.sessions.get(sessionId);
    } catch { live = { agent: null, session: null }; }
    if (!live.session && live.agent?.session) live.session = live.agent.session;
    if (live.agent && inboxIds(live.agent).includes(messageId)) {
      return { ok: true, found: true, status: 'inbox-accepted', via: 'agent-inbox', messageId, sessionId };
    }
    const session = live.session ?? null;
    if (session && isFunction(session.deriveMessages)) {
      try {
        const messages = await withTimeout(Promise.resolve(session.deriveMessages()), operationTimeoutMs, 'readback-timeout');
        if (messageFoundInList(messages, messageId)) {
          return { ok: true, found: true, status: 'inbox-accepted', via: 'session-derive-messages', messageId, sessionId };
        }
      } catch { return fail('readback-failed'); }
    }
    if (live.agent || live.session) {
      return { ok: true, found: false, status: 'not-found-live', via: 'live-session', messageId, sessionId };
    }
    return { ok: true, found: null, status: 'unknown', reason: 'session-not-live', messageId, sessionId };
  }

  function normalizeReadback(value) {
    if (!value || typeof value !== 'object') return fail('readback-invalid');
    const status = value.status;
    if (status === 'inbox-accepted' || status === 'delivered' || status === 'stored-local') {
      return { ...value, ok: true, found: true };
    }
    if (status === 'not-delivered' || status === 'not-found') {
      return { ...value, ok: true, found: false };
    }
    if (value.found === true) return { ...value, ok: true, status: status ?? 'inbox-accepted' };
    if (value.found === false) return { ...value, ok: true, status: status ?? 'not-delivered' };
    return { ...value, ok: value.ok !== false, found: value.found ?? null, status: status ?? 'unknown' };
  }

  async function cancelSend(request = {}) {
    const sessionId = request.sessionId ?? request.target?.sessionId;
    const messageId = request.messageId ?? request.providerRef;
    if (!messageId) return fail('message-id-required', { retracted: false });
    if (isFunction(injectedCancel)) {
      try {
        const value = await injectedCancel({ ...request });
        return value && typeof value === 'object' ? value : { ok: true, retracted: value === true };
      } catch { return fail('cancel-failed', { retracted: false }); }
    }
    const s = await currentServices();
    if (!isFunction(s?.agents?.get)) return fail('cancel-unavailable', { retracted: false, unavailable: true });
    let agent;
    try { agent = await s.agents.get(sessionId); } catch { return fail('cancel-failed', { retracted: false }); }
    if (!agent || !isFunction(agent.inbox?.remove)) {
      return fail('cancel-unavailable', { retracted: false, unavailable: true });
    }
    try {
      const removed = await withTimeout(Promise.resolve(agent.inbox.remove(messageId)), operationTimeoutMs, 'cancel-timeout');
      const retracted = removed === true || removed?.removed === true;
      return { ok: true, retracted, reason: retracted ? null : 'not-removable-or-already-claimed' };
    } catch (error) {
      return fail(error?.code === 'cancel-timeout' ? 'cancel-timeout' : 'cancel-failed', { retracted: false });
    }
  }

  return { name, describe, send, readback, cancel: cancelSend, sourceKind };
}

/**
 * Channel registry. Unknown names always fail; this registry never falls back
 * to another channel or target.
 */
export function createGChannelRegistry({
  services = null, getServices = null, ctx = null,
  local = null, native = null,
  localOptions = {}, nativeOptions = {},
} = {}) {
  const localAdapter = local ?? createLocalReminderCenterAdapter(localOptions);
  const nativeAdapter = native ?? createDshSessionNoticeAdapter({
    services, getServices, ctx, ...nativeOptions,
  });
  const adapters = new Map([[localAdapter.name, localAdapter], [nativeAdapter.name, nativeAdapter]]);
  function get(name) { return adapters.get(name) ?? null; }
  function names() { return [...adapters.keys()]; }
  async function describe(name, context = undefined) {
    const adapter = get(name);
    if (!adapter) return fail('channel-unknown', { channel: typeof name === 'string' ? name : null });
    if (!isFunction(adapter.describe)) return fail('channel-descriptor-unavailable');
    try {
      const value = await adapter.describe(context);
      return value && typeof value === 'object' ? value : fail('channel-descriptor-invalid');
    } catch {
      return fail('channel-descriptor-failed');
    }
  }
  async function describeAll(context = undefined) {
    const out = [];
    for (const name of names()) out.push(await describe(name, context));
    return out;
  }
  async function send(name, request) {
    const adapter = get(name);
    if (!adapter) return { status: 'failed', channel: name, definitelyNotSent: true, reason: 'channel-unknown', flushed: null, messageId: null, providerRef: null };
    if (!isFunction(adapter.send)) return { status: 'failed', channel: name, definitelyNotSent: true, reason: 'channel-send-unavailable', flushed: null, messageId: null, providerRef: null };
    return await adapter.send(request);
  }
  async function readback(name, request) {
    const adapter = get(name);
    if (!adapter || !isFunction(adapter.readback)) return fail('readback-unavailable', { unavailable: true });
    return await adapter.readback(request);
  }
  async function cancel(name, request) {
    const adapter = get(name);
    if (!adapter || !isFunction(adapter.cancel)) return fail('cancel-unavailable', { retracted: false, unavailable: true });
    return await adapter.cancel(request);
  }
  return { get, names, describe, describeAll, send, readback, cancel };
}
