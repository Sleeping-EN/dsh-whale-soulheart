/**
 * Package-private Client → Host data path over DSH's shared connection
 * channel. The host applies the site/origin and authentication checks before
 * this handler; this module only validates the small local envelope and
 * dispatches the explicit Dashboard operations (one snapshot plus user-action
 * mutations that require confirmation).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseConsoleCommand, consoleCommandCoverage } from '../core/console-commands.js';

export const SOULHEART_RPC_ENDPOINT = 'soulheart';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } };
}

// Host-side diagnostics for a failed RPC handler. The client keeps receiving
// the same generic `soulheart/internal` failure: nothing here is echoed back
// in the response. The log record is deliberately minimal and fixed-shape: a
// constant event, the verified registered RPC method name, a fixed error
// classification, and an error code only when it is on the allow-list.
// Free-form error messages, request payload/arguments, stack traces, raw
// error objects, paths, credentials and private content are never logged.
const RPC_DIAGNOSTIC_PREFIX = '[soulheart.rpc] handler failed';
const RPC_ERROR_LOG_EVENT = 'rpc-handler-failed';
const RPC_METHOD_MAX = 80;

const RPC_ERROR_NAME_CLASSES = Object.freeze(new Map([
  ['Error', 'error'],
  ['TypeError', 'type-error'],
  ['RangeError', 'range-error'],
  ['SyntaxError', 'syntax-error'],
  ['ReferenceError', 'reference-error'],
  ['EvalError', 'eval-error'],
  ['URIError', 'uri-error'],
  ['AggregateError', 'aggregate-error'],
  ['AbortError', 'abort-error'],
  ['TimeoutError', 'timeout-error'],
]));

// Only fixed, known classification codes may be logged. Anything else (for
// example a code that carries text or a path) is dropped, never truncated.
const RPC_ERROR_CODE_ALLOWLIST = Object.freeze(new Set([
  // Node.js / operating-system error codes that can reach a handler catch.
  'EACCES', 'EPERM', 'ENOENT', 'EEXIST', 'EISDIR', 'ENOTDIR', 'EROFS', 'ENOSPC',
  'EMFILE', 'ENFILE', 'ENOMEM', 'EBUSY', 'EAGAIN', 'EINVAL', 'EIO', 'ELOOP',
  'ENAMETOOLONG', 'ENOTEMPTY', 'EXDEV', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET',
  'ECONNABORTED', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE',
  // SQLite and Node built-in validation errors.
  'ERR_SQLITE_ERROR', 'SQLITE_BUSY', 'SQLITE_LOCKED', 'SQLITE_READONLY', 'SQLITE_CORRUPT',
  'SQLITE_IOERR', 'SQLITE_FULL', 'SQLITE_CONSTRAINT', 'SQLITE_CANTOPEN', 'SQLITE_MISUSE', 'SQLITE_NOTADB',
  'ERR_INVALID_ARG_TYPE', 'ERR_INVALID_ARG_VALUE', 'ERR_INVALID_STATE', 'ERR_OUT_OF_RANGE',
  // Named Soulheart codes known to be thrown through Host services.
  'SOULHEART_UPDATE_TIMEOUT', 'H_MEMORY_PATH_OUTSIDE', 'H0_EXPORT_PATH_PROTECTED',
  'H0_EXPORT_PATH_EXISTS', 'h-memory-schema-needs-upgrade', 'h-memory-schema-version-mismatch',
  'h-memory-invalid-policy', 'async-migration-not-supported', 'migration-failed',
  'model-timeout', 'contact-provider-unavailable',
]));

function rpcMethodLabel(method) {
  // `method` is only passed after the request matched a registered handler.
  if (typeof method !== 'string' || method.length === 0 || method.length > RPC_METHOD_MAX) return 'unknown';
  return /^[A-Za-z][A-Za-z0-9._-]*$/.test(method) ? method : 'unknown';
}

function classifyRpcError(error) {
  if (error === null) return 'null';
  const type = typeof error;
  if (type === 'undefined') return 'undefined';
  if (type !== 'object' && type !== 'function') return type;
  try {
    if (error instanceof TypeError) return 'type-error';
    if (error instanceof RangeError) return 'range-error';
    if (error instanceof SyntaxError) return 'syntax-error';
    if (error instanceof ReferenceError) return 'reference-error';
    if (error instanceof EvalError) return 'eval-error';
    if (error instanceof URIError) return 'uri-error';
    if (error instanceof AggregateError) return 'aggregate-error';
    if (error instanceof Error) return 'error';
  } catch { /* fall through to the value/name classification */ }
  let name;
  try { name = error.name; } catch { name = undefined; }
  if (typeof name === 'string') {
    const known = RPC_ERROR_NAME_CLASSES.get(name);
    if (known) return known;
    if (name === 'Error' || name.endsWith('Error')) return 'error';
  }
  return type;
}

function rpcErrorCode(error) {
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) return undefined;
  let code;
  try { code = error.code; } catch { return undefined; }
  return typeof code === 'string' && RPC_ERROR_CODE_ALLOWLIST.has(code) ? code : undefined;
}

function describeRpcFailure(method, error) {
  const record = {
    event: RPC_ERROR_LOG_EVENT,
    method: rpcMethodLabel(method),
    errorClass: classifyRpcError(error),
  };
  const code = rpcErrorCode(error);
  if (code) record.errorCode = code;
  return record;
}

function logRpcFailure(ctx, method, error) {
  // The DSH Host context exposes Cordis's `ctx.logger` (warn/error/info/debug)
  // on every plugin context. Keep this best-effort and safe for hosts or unit
  // tests that provide no logger: fall back to the ambient console, never to
  // the RPC result.
  try {
    const record = describeRpcFailure(method, error);
    const line = JSON.stringify(record);
    let logger = ctx?.logger;
    if (!logger && typeof ctx?.get === 'function') {
      try { logger = ctx.get('logger'); } catch { logger = undefined; }
    }
    if (logger && typeof logger.warn === 'function') {
      logger.warn(RPC_DIAGNOSTIC_PREFIX, line);
      return;
    }
    if (typeof logger === 'function') {
      const named = logger('soulheart.rpc');
      if (named && typeof named.warn === 'function') {
        named.warn(RPC_DIAGNOSTIC_PREFIX, line);
        return;
      }
    }
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn(RPC_DIAGNOSTIC_PREFIX, line);
    }
  } catch { /* diagnostics must never change the RPC response */ }
}

function parseEnvelope(message) {
  if (!isRecord(message)
    || message.type !== 'client-request'
    || message.method !== SOULHEART_RPC_ENDPOINT
    || typeof message.rpcId !== 'string'
    || !isRecord(message.payload)
    || typeof message.payload.method !== 'string') {
    return undefined;
  }
  const payload = message.payload.payload ?? {};
  if (!isRecord(payload)) return undefined;
  return {
    rpcId: message.rpcId,
    method: message.payload.method,
    payload,
  };
}

export function registerSoulheartRpc(ctx, dataService, changeService = null, routineService = null, heartbeatService = null, mood = null, persona = null, consoleLayout = null, fDiary = null, autonomy = null, diaryScopeRaw = null, gProactive = null, hMemory = null, jKnowledge = null, autonomousLife = null, continuity = null, integration = null, bde = {}, scopeBinding = null, gContact = null, gEvaluation = null, consoleViews = null, next = null) {
  return ctx.inject(['connection'], (scope) => {
    const registry = scope.connection?.fetch;
    if (typeof registry?.register !== 'function') return;
    const requestContext = new AsyncLocalStorage();
    const diaryScope = typeof diaryScopeRaw === 'function'
      ? async (request) => {
        const active = requestContext.getStore();
        const base = request && typeof request === 'object' ? request : {};
        return await diaryScopeRaw({
          ...base,
          ...(active?.viewId ? { viewId: active.viewId, ...(Number.isInteger(active.viewRevision) ? { viewRevision: active.viewRevision } : {}) } : {}),
        });
      }
      : diaryScopeRaw;
    const previewOwners = new Map();
    const OWNER_KEYS = Object.freeze(['previewId', 'planId', 'actionId', 'draftId', 'snapshotId']);
    function collectOwnerKeys(value, depth = 0) {
      if (!value || typeof value !== 'object' || depth > 4) return [];
      const found = [];
      for (const [key, item] of Object.entries(value)) {
        if (OWNER_KEYS.includes(key) && typeof item === 'string' && item) found.push(`${key}:${item}`);
        else if (item && typeof item === 'object') found.push(...collectOwnerKeys(item, depth + 1));
      }
      return found;
    }
    function recordPreviewOwners(value, context, payload) {
      if (!value || typeof value !== 'object') return;
      const keys = collectOwnerKeys(value);
      const legacyScope = !context?.viewId
        && typeof payload?.workspaceId === 'string' && payload.workspaceId
        && typeof payload?.sessionId === 'string' && payload.sessionId
        ? { workspaceId: payload.workspaceId, sessionId: payload.sessionId } : null;
      if (!context?.viewId && !legacyScope) return;
      for (const key of keys) {
        previewOwners.set(key, {
          ...(context?.viewId ? { viewId: context.viewId, targetRevision: Number.isInteger(context.viewRevision) ? context.viewRevision : null } : {}),
          ...(legacyScope ? { legacyScope } : {}),
          invalidated: false, at: Date.now(),
        });
      }
      while (previewOwners.size > 500) { const first = previewOwners.keys().next().value; previewOwners.delete(first); }
    }
    async function previewOwnerConflict(method, payload, context) {
      if (!payload || typeof payload !== 'object') return null;
      if (typeof method === 'string' && (method.startsWith('console.') || method.startsWith('scope.')
        || method.startsWith('individualConfig.') || method.startsWith('individualTemplate.'))) return null;
      for (const key of OWNER_KEYS) {
        const id = payload[key];
        if (typeof id !== 'string' || !id) continue;
        const owner = previewOwners.get(`${key}:${id}`);
        if (!owner) continue;
        if (owner.invalidated) {
          return { ok: false, code: 'binding-changed', reason: 'preview-invalidated-after-scope-change' };
        }
        if (owner.viewId) {
          if (!context?.viewId || owner.viewId !== context.viewId) {
            owner.invalidated = true;
            return { ok: false, code: 'preview-scope-changed', reason: 'preview-was-created-for-another-view' };
          }
          if (owner.targetRevision !== null && Number.isInteger(context.viewRevision) && owner.targetRevision !== context.viewRevision) {
            owner.invalidated = true;
            return { ok: false, code: 'view-target-changed', reason: 'preview-target-changed' };
          }
        } else if (owner.legacyScope) {
          if (context?.viewId) {
            owner.invalidated = true;
            return { ok: false, code: 'preview-scope-changed', reason: 'legacy-preview-cannot-apply-in-a-view' };
          }
          if (scopeBinding && typeof scopeBinding.activeBinding === 'function') {
            let active = null;
            try { active = await scopeBinding.activeBinding(); } catch { active = null; }
            const binding = active?.ok ? active.binding : null;
            if (!binding || binding.workspaceId !== owner.legacyScope.workspaceId
              || (binding.sessionId ?? null) !== owner.legacyScope.sessionId) {
              owner.invalidated = true;
              return { ok: false, code: 'binding-changed', reason: 'preview-target-changed' };
            }
          }
        }
      }
      return null;
    }

    let disposed = false;
    let stop;
    try {
      stop = registry.register({
        path: `/api/${SOULHEART_RPC_ENDPOINT}`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async (request) => {
          if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
          let message;
          try {
            message = await request.json();
          } catch {
            return Response.json({ type: 'server-response', rpcId: 'invalid-request', result: failure('soulheart/bad-request', 'Body must be JSON.') });
          }
          const call = parseEnvelope(message);
          if (!call) {
            return Response.json({
              type: 'server-response',
              rpcId: typeof message?.rpcId === 'string' ? message.rpcId : 'invalid-request',
              result: failure('soulheart/bad-request', 'Invalid request envelope.'),
            });
          }
          if (disposed) {
            return Response.json({ type: 'server-response', rpcId: call.rpcId, result: failure('soulheart/reloading', 'Soulheart is reloading. Refresh and try again.') });
          }
          let result;
          // Set only after the request matched a registered handler, so a
          // failure before dispatch cannot turn caller-controlled text into
          // a logged method name.
          let registeredMethod = null;
          try {
            const handlers = {
              snapshot: (payload) => {
                // Never forward filesystem-style payload fields to the
                // snapshot service. Only the explicit console-view selector is
                // accepted; other callers retain the zero-argument legacy path.
                const safe = payload && typeof payload === 'object' && (
                  payload.consoleViews === true || typeof payload.viewId === 'string' || Number.isInteger(payload.viewRevision)
                ) ? {
                  consoleViews: payload.consoleViews === true,
                  ...(typeof payload.viewId === 'string' && payload.viewId ? { viewId: payload.viewId } : {}),
                  ...(Number.isInteger(payload.viewRevision) ? { viewRevision: payload.viewRevision } : {}),
                } : null;
                return safe ? dataService.snapshot(safe) : dataService.snapshot();
              },
              'source.select': (payload) => dataService.selectSource(payload),
              'source.clear': (payload) => dataService.clearSource(payload),
              'settings.reset': (payload) => dataService.resetSettings(payload),
              'state.initialize': (payload) => dataService.initialize(payload),
              'state.import': (payload) => dataService.importState(payload),
              'migration.preview': () => dataService.previewMigration(),
              'migration.apply': (payload) => dataService.migrate(payload),
              'backups.list': () => dataService.listBackups(),
              'backups.restore': (payload) => dataService.restoreBackup(payload),
            };
            if (scopeBinding) {
              handlers['scope.status'] = async () => await scopeBinding.status();
              handlers['scope.candidates'] = async () => await scopeBinding.listChoices();
              handlers['scope.detect'] = async () => await scopeBinding.detect();
              handlers['scope.resolve'] = async (payload) => await scopeBinding.resolveSelection?.({
                workspaceId: payload?.workspaceId ?? payload?.workspaceRef ?? payload?.registryId,
                ...(payload?.sessionId !== undefined ? { sessionId: payload.sessionId } : {}),
              });
              handlers['scope.confirm'] = async (payload) => await scopeBinding.confirmSelection({
                workspaceId: payload?.workspaceId,
                ...(payload?.sessionId !== undefined ? { sessionId: payload.sessionId } : {}),
              });
              handlers['scope.unbind'] = async () => await scopeBinding.unbind();
              handlers['scope.verify'] = async (payload) => {
                const raw = payload?.scope && typeof payload.scope === 'object' ? payload.scope : (payload ?? {});
                const workspaceId = typeof raw.workspaceId === 'string' ? raw.workspaceId : undefined;
                const sessionId = typeof raw.sessionId === 'string' && raw.sessionId ? raw.sessionId : undefined;
                const expectedRevision = Number.isInteger(payload?.expectedRevision) ? payload.expectedRevision : undefined;
                return await scopeBinding.verifyScope({ workspaceId, sessionId }, {
                  needSession: sessionId !== undefined,
                  ...(expectedRevision !== undefined ? { expectedRevision } : {}),
                });
              };
            }
    if (changeService) handlers['changes.undo'] = (payload) => changeService.undo(payload.planId, payload);
    if (changeService) handlers['changes.resetHistory'] = (payload) => changeService.resetHistory(payload);
    if (changeService) handlers['changes.clearHistory'] = (payload) => changeService.clearHistory(payload);
            if (routineService) {
              handlers['routine.preview'] = (payload) => routineService.previewRoutine(payload);
              handlers['routine.previewText'] = (payload) => routineService.previewText(payload);
              handlers['routine.migrationPreview'] = (payload) => routineService.previewMigration(payload);
              handlers['routine.describe'] = (payload) => routineService.describePlan(payload.planId);
              handlers['routine.cancel'] = (payload) => routineService.cancelPreview(payload.planId);
              handlers['routine.apply'] = (payload) => routineService.applyPlanForUser(payload.planId, { confirm: payload.confirm });
              handlers['routine.verify'] = (payload) => routineService.verifyPlan(payload.planId);
              handlers['routine.undo'] = (payload) => routineService.undoPlanForUser(payload.planId, { confirm: payload.confirm });
            }
            if (heartbeatService) {
              const userConfirmation = (payload) => payload?.confirm === true
                ? { kind: 'dashboard', confirm: true }
                : null;
              const hbScope = (payload) => (payload && (typeof payload.ownerId === 'string' || typeof payload.sessionId === 'string'))
                ? {
                  ...(typeof payload.ownerId === 'string' && payload.ownerId ? { ownerId: payload.ownerId } : {}),
                  ...(typeof payload.sessionId === 'string' && payload.sessionId ? { sessionId: payload.sessionId } : {}),
                }
                : undefined;
              handlers['heartbeat.view'] = (payload) => heartbeatService.viewState(hbScope(payload));
              handlers['heartbeat.authorize'] = (payload) => heartbeatService.authorize({
                sessionId: payload?.sessionId,
                intervalMinutes: payload?.intervalMinutes,
                confirmation: userConfirmation(payload),
              });
              handlers['heartbeat.pause'] = (payload) => heartbeatService.pause({ confirmation: userConfirmation(payload), scope: hbScope(payload) });
              handlers['heartbeat.resume'] = (payload) => heartbeatService.resume({ confirmation: userConfirmation(payload), scope: hbScope(payload) });
              handlers['heartbeat.cancel'] = (payload) => heartbeatService.cancel({ confirmation: userConfirmation(payload), scope: hbScope(payload) });
              handlers['heartbeat.dynamicPreview'] = (payload) => heartbeatService.previewDynamic(payload?.plan ?? payload);
              handlers['heartbeat.dynamicSave'] = (payload) => heartbeatService.saveDynamicPlan({
                previewId: payload?.previewId, confirmationToken: payload?.confirmationToken,
                confirmation: userConfirmation(payload),
              });
              handlers['heartbeat.dynamicAuthorize'] = (payload) => heartbeatService.authorizeDynamic({
                sessionId: payload?.sessionId, planRevision: payload?.planRevision,
                confirmation: userConfirmation(payload),
              });
              handlers['heartbeat.dynamicUndo'] = (payload) => heartbeatService.undoDynamicPlan({
                confirmation: userConfirmation(payload),
              });
              handlers['heartbeat.dynamicOneShotPreview'] = (payload) => heartbeatService.previewDynamicOneShot({
                deltaMinutes: payload?.deltaMinutes, expiresAtUtcMs: payload?.expiresAtUtcMs,
                expiresInMinutes: payload?.expiresInMinutes, proposedBy: 'dashboard',
              });
              handlers['heartbeat.dynamicOneShotAccept'] = (payload) => heartbeatService.acceptDynamicOneShot({
                proposalId: payload?.proposalId, confirmationToken: payload?.confirmationToken,
                confirmation: userConfirmation(payload),
              });
              handlers['heartbeat.dynamicOneShotReject'] = (payload) => heartbeatService.rejectDynamicOneShot({
                proposalId: payload?.proposalId,
              });
              handlers['heartbeat.dynamicOneShotClose'] = (payload) => heartbeatService.closeDynamicOneShot({
                confirmation: userConfirmation(payload),
              });
            }
            if (mood) {
              const moodWorkspace = async (payload) => {
                if (typeof payload?.workspaceId === 'string' && payload.workspaceId.length > 0) {
                  return await mood.workspaces.getById(payload.workspaceId);
                }
                return await mood.workspaces.defaultWorkspace();
              };
              const moodFailure = (code) => ({ ok: false, code });
              const moodOwnersOf = async (workspaceId) => {
                if (typeof mood.ownersForWorkspace !== 'function') return [];
                try {
                  const listed = await mood.ownersForWorkspace(workspaceId);
                  return Array.isArray(listed?.owners) ? listed.owners : [];
                } catch { return []; }
              };
              const moodOwner = async (payload, workspace, { fallbackFirst = false } = {}) => {
                const explicit = typeof payload?.ownerId === 'string' && payload.ownerId ? payload.ownerId : null;
                if (!explicit) {
                  if (!fallbackFirst) return { ok: true, ownerId: null };
                  const owners = await moodOwnersOf(workspace.id);
                  return { ok: true, ownerId: owners[0]?.individualId ?? null };
                }
                const owners = await moodOwnersOf(workspace.id);
                if (owners.length === 0) return moodFailure('owner-invalid');
                if (!owners.some((owner) => owner.individualId === explicit)) return moodFailure('owner-invalid');
                return { ok: true, ownerId: explicit };
              };
              handlers['mood.overview'] = async () => {
                const listedWorkspaces = await mood.workspaces.list();
                const workspaces = [];
                for (const workspace of listedWorkspaces) {
                  workspaces.push({
                    id: workspace.id, root: workspace.root, title: workspace.title ?? null,
                    owners: await moodOwnersOf(workspace.id),
                  });
                }
                const fallback = await mood.workspaces.defaultWorkspace();
                const fallbackOwner = fallback ? (await moodOwner({}, fallback, { fallbackFirst: true })).ownerId ?? null : null;
                return {
                  ok: true, workspaces, defaultWorkspaceId: fallback?.id ?? null,
                  ...(fallback ? { defaultOwnerId: fallbackOwner } : {}),
                  view: fallback ? await mood.service.view(fallback, { ownerId: fallbackOwner }) : null,
                };
              };
              handlers['mood.view'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return await mood.service.view(workspace, { ownerId: owner.ownerId });
              };
              handlers['mood.preview'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return await mood.service.previewAction(workspace, payload.action, payload.input ?? {}, {
                  entry: 'dashboard', actor: 'user', ownerId: owner.ownerId,
                });
              };
              handlers['mood.apply'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return await mood.service.applyPlanFromDashboard(payload.planId, {
                  workspace, confirmationToken: payload.confirmationToken, ownerId: owner.ownerId,
                });
              };
              handlers['mood.purgeApply'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return await mood.service.applyPlanFromDashboard(payload.planId, {
                  workspace, confirmationToken: payload.confirmationToken, hardDelete: true, ownerId: owner.ownerId,
                });
              };
              handlers['mood.cancel'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return mood.service.cancelPlan(payload.planId, workspace, owner.ownerId);
              };
              handlers['mood.backups'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                return await mood.service.listBackups(workspace, owner.ownerId);
              };
              handlers['mood.conversationView'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                if (!owner.ownerId) return moodFailure('owner-required');
                return await mood.service.conversationView({ workspaceId: workspace.id, ownerId: owner.ownerId });
              };
              handlers['mood.setConversationSharing'] = async (payload) => {
                const workspace = await moodWorkspace(payload);
                if (!workspace) return moodFailure('workspace-unavailable');
                const owner = await moodOwner(payload, workspace);
                if (!owner.ok) return owner;
                if (!owner.ownerId) return moodFailure('owner-required');
                return await mood.service.setConversationSharing({
                  workspaceId: workspace.id, ownerId: owner.ownerId,
                  sessionId: payload?.sessionId,
                  disabled: payload?.disabled === true,
                  confirm: payload?.confirm === true,
                });
              };
            }
            if (persona) {
              const personaTarget = async (payload) => {
                const individualId = typeof payload?.individualId === 'string' && payload.individualId ? payload.individualId : null;
                if (!individualId) return { ok: false, code: 'individual-required' };
                if (!consoleViews || typeof consoleViews.catalog !== 'function') return { ok: false, code: 'owner-directory-unavailable' };
                const catalog = await consoleViews.catalog();
                if (!catalog?.ok) return { ok: false, code: 'owner-directory-unavailable' };
                const individual = (catalog.individuals ?? []).find((item) => item.individualId === individualId) ?? null;
                if (!individual) return { ok: false, code: 'individual-not-found' };
                if (individual.status === 'archived') return { ok: false, code: 'individual-archived' };
                let channel = null;
                if (typeof payload?.channelKey === 'string' && payload.channelKey) {
                  channel = (catalog.channels ?? []).find((item) => `${item.workspaceId}|${item.sessionId ?? ''}` === payload.channelKey) ?? null;
                  if (!channel || channel.status !== 'active' || channel.individualId !== individualId) return { ok: false, code: 'channel-not-owned' };
                }
                return {
                  ok: true, ownerId: individualId,
                  target: {
                    individualId,
                    ...(channel ? {
                      workspaceId: channel.workspaceId, sessionId: channel.sessionId,
                      channelKey: `${channel.workspaceId}|${channel.sessionId ?? ''}`,
                      channelId: channel.channelId ?? null,
                      channelRevision: channel.revision ?? null,
                    } : {}),
                  },
                };
              };
              const personaContext = async (payload) => {
                const target = await personaTarget(payload);
                if (!target.ok) return target;
                return { ok: true, ownerId: target.ownerId, target: target.target };
              };
              handlers['persona.view'] = async (payload) => {
                const target = await personaTarget(payload);
                if (!target.ok) return target;
                return await persona.view(target.ownerId);
              };
              handlers['persona.wish'] = async (payload) => persona.summarizeWish(payload?.text);
              handlers['persona.preview'] = async (payload) => {
                const context = await personaContext(payload);
                if (!context.ok) return context;
                return await persona.previewAction(payload?.action, payload?.input ?? {}, { entry: 'dashboard', actor: 'user', ownerId: context.ownerId, target: context.target });
              };
              handlers['persona.apply'] = async (payload) => {
                const context = await personaContext(payload);
                if (!context.ok) return context;
                return await persona.applyPlanFromDashboard(payload?.planId, {
                  confirmationToken: payload?.confirmationToken, ownerId: context.ownerId, target: context.target,
                });
              };
              handlers['persona.cancel'] = async (payload) => {
                const context = await personaContext(payload);
                if (!context.ok) return context;
                return persona.cancel(payload?.planId, { ownerId: context.ownerId, target: context.target });
              };
              handlers['persona.export'] = async (payload) => {
                const context = await personaContext(payload);
                if (!context.ok) return context;
                return persona.exportRedacted(context.ownerId);
              };
            }
            if (fDiary) {
              const resolveScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'diary-scope-unavailable' };
                const resolved = await diaryScope(payload ?? {});
                if (!resolved?.ok || !resolved.scope) return resolved;
                // Dashboard RPC is owner management: it may review legacy and
                // owner-tagged rows for the addressed session. Agent tools never
                // use this path and remain limited to the current fish.
                return { ...resolved, scope: { ...resolved.scope, ownerReview: true } };
              };
              handlers['diary.view'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                return await fDiary.view(scope.scope);
              };
              handlers['diary.search'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                return await fDiary.search({ ...scope.scope, query: payload?.query });
              };
              handlers['diary.review'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                return await fDiary.review({ ...scope.scope, id: payload?.id });
              };
              handlers['diary.preview'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                const input = payload && typeof payload.input === 'object' && payload.input !== null ? payload.input : payload;
                return await fDiary.previewAction(payload?.action, { ...input, ...scope.scope });
              };
              handlers['diary.apply'] = async (payload) => await fDiary.applyPreview({
                previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
              });
              handlers['diary.export'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                return await fDiary.exportDiary({ ...scope.scope, format: payload?.format ?? 'json' });
              };
              handlers['diary.backup'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                return await fDiary.exportBackup(scope.scope);
              };
              handlers['diary.cancelTimedReview'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                const value = await fDiary.cancelTimedReview({ ...scope.scope, confirm: payload?.confirm === true });
                if (value?.ok && gProactive) { try { await gProactive.view(scope.scope); } catch { /* next read will revalidate */ } }
                return value;
              };
              handlers['diary.revokeAudience'] = async (payload) => {
                const scope = await resolveScope(payload); if (!scope.ok) return scope;
                const value = await fDiary.revokeAudience({ ...scope.scope, audience: payload?.audience, confirm: payload?.confirm === true });
                if (value?.ok && gProactive) { try { await gProactive.view(scope.scope); } catch { /* next read will revalidate */ } }
                return value;
              };
            }
            if (autonomy) {
              handlers['autonomy.view'] = async (payload) => autonomy.viewState(
                payload && typeof payload === 'object' && (typeof payload.ownerId === 'string' || typeof payload.sessionId === 'string')
                  ? {
                    ...(typeof payload.ownerId === 'string' && payload.ownerId ? { ownerId: payload.ownerId } : {}),
                    ...(typeof payload.workspaceId === 'string' && payload.workspaceId ? { workspaceId: payload.workspaceId } : {}),
                    ...(typeof payload.sessionId === 'string' && payload.sessionId ? { sessionId: payload.sessionId } : {}),
                    contextAudience: 'owner',
                  }
                  : undefined,
              );
              handlers['autonomy.policyPreview'] = async (payload) => autonomy.previewPolicy(payload?.policy ?? payload);
              handlers['autonomy.policyApply'] = async (payload) => autonomy.applyPolicyPreview({
                previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
              });
              handlers['autonomy.pause'] = async (payload) => autonomy.pause({ confirm: payload?.confirm === true });
              handlers['autonomy.resume'] = async (payload) => autonomy.resume({ confirm: payload?.confirm === true });
              handlers['autonomy.cancel'] = async (payload) => autonomy.cancel({ confirm: payload?.confirm === true });
              handlers['autonomy.rest'] = async (payload) => autonomy.startRest({
                minutes: payload?.minutes, confirm: payload?.confirm === true,
              });
              handlers['autonomy.endRest'] = async (payload) => autonomy.endRest({ confirm: payload?.confirm === true });
            }
            if (gProactive) {
              const resolveGScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'g-scope-unavailable' };
                return await diaryScope(payload ?? {});
              };
              handlers['g.view'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.view(scope.scope);
              };
              handlers['g.policyPreview'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.previewPolicy(scope.scope, { ...(payload ?? {}), ...scope.scope });
              };
              handlers['g.policyApply'] = async (payload) => await gProactive.applyPolicyPreview({
                previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
              });
              handlers['g.pause'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.pause(scope.scope, { confirm: payload?.confirm === true, expectedVersion: payload?.authorizationVersion ?? payload?.expectedVersion });
              };
              handlers['g.resume'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.resume(scope.scope, { confirm: payload?.confirm === true, expectedVersion: payload?.authorizationVersion ?? payload?.expectedVersion });
              };
              handlers['g.stop'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.stop(scope.scope, { confirm: payload?.confirm === true, expectedVersion: payload?.authorizationVersion ?? payload?.expectedVersion });
              };
              handlers['g.dismissReminder'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.dismissReminder(scope.scope, { reminderId: payload?.reminderId, confirm: payload?.confirm === true });
              };
              handlers['g.syntheticPreview'] = async (payload) => {
                const scope = await resolveGScope(payload); if (!scope.ok) return scope;
                return await gProactive.syntheticPreview(scope.scope, payload ?? {});
              };
            }
            if (gContact) {
              const resolveContactScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'diary-scope-unavailable' };
                return await diaryScope(payload ?? {});
              };
              const pickContactFields = (value, fields) => {
                const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
                const out = {};
                for (const field of fields) if (Object.prototype.hasOwnProperty.call(source, field)) out[field] = source[field];
                return out;
              };
              // Only the documented, non-scope fields of a source reference are
              // forwarded. A raw payload (or scope object) is never used as a
              // source ref, so a caller cannot smuggle its own workspace id in.
              const CONTACT_SOURCE_REF_ALIASES = Object.freeze({
                greeting: 'greeting', template: 'greeting', 'greeting-template': 'greeting', 'autonomous-greeting': 'greeting',
                jshare: 'j-learning-share', 'j-sharing-note': 'j-learning-share', 'j-learning-share': 'j-learning-share', 'j-learning': 'j-learning-share',
                bdreams: 'b-simulated-dream', 'b-simulated-dream': 'b-simulated-dream', 'b-dream': 'b-simulated-dream',
                cagentstate: 'c-agent-state', 'c-agent-state': 'c-agent-state', 'c-state': 'c-agent-state',
                hmemory: 'h-memory', 'h-memory': 'h-memory', 'h-recall': 'h-memory',
              });
              const CONTACT_SOURCE_REF_FIELDS = Object.freeze({
                greeting: ['kind', 'id'],
                'h-memory': ['memoryId', 'id', 'mode', 'viewerPersonId', 'addresseePersonId', 'scene', 'language',
                  'nowUtcMs', 'timeZone', 'dueAtUtcMs', 'expiresAtUtcMs', 'title', 'kind', 'channel'],
                'j-learning-share': ['noteId', 'id', 'directionId'],
                'b-simulated-dream': ['dreamId', 'id'],
                'c-agent-state': ['kind', 'id'],
              });
              const canonicalContactSource = (source) => typeof source === 'string'
                ? (CONTACT_SOURCE_REF_ALIASES[source.trim().toLowerCase()] ?? null) : null;
              const pickContactSourceRef = (source, ref) => {
                if (!ref || typeof ref !== 'object' || Array.isArray(ref)) return null;
                const canonical = canonicalContactSource(source);
                if (!canonical) return null;
                const picked = pickContactFields(ref, CONTACT_SOURCE_REF_FIELDS[canonical] ?? []);
                return Object.keys(picked).length > 0 ? picked : null;
              };
              const pickContactCandidateRequest = (payload) => {
                const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
                const request = {};
                if (typeof source.source === 'string' && source.source.trim()) request.source = source.source;
                const sourceRef = pickContactSourceRef(request.source, source.sourceRef);
                if (sourceRef) request.sourceRef = sourceRef;
                const ref = pickContactSourceRef(request.source, source.ref);
                if (ref) request.ref = ref;
                if (typeof source.templateId === 'string') request.templateId = source.templateId;
                if (typeof source.preferTemplate === 'boolean') request.preferTemplate = source.preferTemplate;
                if (typeof source.content === 'string') request.content = source.content;
                if (typeof source.contentSource === 'string') request.contentSource = source.contentSource;
                if (typeof source.contentLabel === 'string') request.contentLabel = source.contentLabel;
                if (typeof source.sourceVersion === 'string') request.sourceVersion = source.sourceVersion;
                if (typeof source.trigger === 'string') request.trigger = source.trigger;
                if (typeof source.mergeGroup === 'string') request.mergeGroup = source.mergeGroup;
                if (source.target && typeof source.target === 'object' && !Array.isArray(source.target)) {
                  request.target = pickContactFields(source.target, ['workspaceId', 'sessionId', 'contextAudience', 'hostWorkspaceId']);
                }
                return request;
              };
              const withContactScope = (work) => async (payload) => {
                const scope = await resolveContactScope(payload);
                if (!scope?.ok) return scope ?? { ok: false, code: 'diary-scope-unavailable' };
                return await work(scope.scope, payload ?? {});
              };
              handlers['gContact.view'] = withContactScope(async (scope) => await gContact.view(scope));
              handlers['gContact.status'] = withContactScope(async (scope) => await gContact.status(scope));
              handlers['gContact.policyPreview'] = withContactScope(async (scope, payload) =>
                await gContact.previewPolicy(scope, payload?.policy ?? payload ?? {}));
              handlers['gContact.policyApply'] = withContactScope(async (scope, payload) =>
                await gContact.applyPolicyPreview({
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
                }));
              handlers['gContact.pause'] = withContactScope(async (scope, payload) =>
                await gContact.pause(scope, {
                  confirm: payload?.confirm === true,
                  expectedVersion: payload?.expectedVersion ?? payload?.authorizationVersion,
                }));
              handlers['gContact.resume'] = withContactScope(async (scope, payload) =>
                await gContact.resume(scope, { confirm: payload?.confirm === true }));
              handlers['gContact.previewCandidate'] = withContactScope(async (scope, payload) =>
                await gContact.previewCandidate(scope, pickContactCandidateRequest(payload)));
              handlers['gContact.rejectCandidatePreview'] = withContactScope(async (scope, payload) =>
                await gContact.rejectCandidatePreview(scope, {
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken,
                  confirm: true, reason: payload?.reason,
                }));
              handlers['gContact.submitCandidate'] = withContactScope(async (scope, payload) =>
                await gContact.submitCandidate(scope, {
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
                }));
              handlers['gContact.readbackCandidate'] = withContactScope(async (scope, payload) =>
                await gContact.readbackCandidate(scope, payload?.candidateId));
              handlers['gContact.cancelCandidate'] = withContactScope(async (scope, payload) =>
                await gContact.cancelCandidate(scope, payload?.candidateId, { confirm: payload?.confirm === true }));
              handlers['gContact.previewControl'] = withContactScope(async (scope, payload) => {
                const request = typeof payload?.text === 'string' && payload.text.trim()
                  ? { text: payload.text }
                  : { form: payload?.form };
                return await gContact.previewContactControl(scope, request);
              });
              handlers['gContact.applyControl'] = withContactScope(async (scope, payload) =>
                await gContact.applyContactControl(scope, {
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
                }));
              // runOpportunity and raw channel sends are deliberately not exposed
              // over RPC: only the Host heartbeat/tests trigger a real opportunity.
            }
            if (gEvaluation) {
              const resolveEvaluationScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'diary-scope-unavailable' };
                return await diaryScope(payload ?? {});
              };
              const pickEvaluationFields = (value, fields) => {
                const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
                const out = {};
                for (const field of fields) if (Object.prototype.hasOwnProperty.call(source, field)) out[field] = source[field];
                return out;
              };
              const withEvaluationScope = (work) => async (payload) => {
                const scope = await resolveEvaluationScope(payload);
                if (!scope?.ok) return scope ?? { ok: false, code: 'diary-scope-unavailable' };
                return await work(scope.scope, payload ?? {});
              };
              handlers['gEvaluation.view'] = withEvaluationScope(async (scope) => await gEvaluation.view(scope));
              handlers['gEvaluation.status'] = withEvaluationScope(async (scope) => await gEvaluation.status(scope));
              handlers['gEvaluation.policyPreview'] = withEvaluationScope(async (scope, payload) =>
                await gEvaluation.previewPolicy(scope, payload?.policy ?? payload ?? {}));
              handlers['gEvaluation.policyApply'] = withEvaluationScope(async (scope, payload) =>
                await gEvaluation.applyPolicyPreview({
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true,
                }));
              handlers['gEvaluation.revoke'] = withEvaluationScope(async (scope, payload) =>
                await gEvaluation.revoke(scope, { confirm: payload?.confirm === true }));
              handlers['gEvaluation.record'] = withEvaluationScope(async (scope, payload) =>
                await gEvaluation.recordEvaluation(scope, pickEvaluationFields(payload, [
                  'behavior', 'assessment', 'magnitude', 'classification', 'executionRef', 'reasonCode',
                ])));
            }
            if (hMemory) {
              const resolveHScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'h-scope-unavailable' };
                return await diaryScope(payload ?? {});
              };
              const pickFields = (value, fields) => {
                const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
                const out = {};
                for (const field of fields) if (Object.prototype.hasOwnProperty.call(source, field)) out[field] = source[field];
                return out;
              };
              const pickCorrectionPatch = (payload) => pickFields(
                payload && typeof payload.patch === 'object' && payload.patch !== null && !Array.isArray(payload.patch) ? payload.patch : (payload ?? {}),
                ['content', 'subjectPersonId', 'subject', 'subjectKind', 'kind', 'audience', 'epistemic', 'confidence',
                  'importance', 'validFrom', 'validTo', 'claims', 'utterance', 'utterances', 'reason'],
              );
              const pickCandidateRef = (value) => pickFields(value, ['kind', 'id', 'versionNo', 'revisionToken', 'contentHash']);
              handlers['h.view'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.view(scope.scope) : scope; };
              handlers['h.search'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.search(scope.scope, payload ?? {}) : scope; };
              handlers['h.detail'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.detail(scope.scope, payload?.memoryId) : scope; };
              handlers['h.add'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.addCandidate(scope.scope, payload ?? {}) : scope; };
              handlers['h.confirm'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.confirm(scope.scope, payload?.memoryId) : scope; };
              handlers['h.correct'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.correct(scope.scope, payload?.memoryId, payload ?? {}) : scope; };
              handlers['h.archive'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.archive(scope.scope, payload?.memoryId, payload?.archive !== false) : scope; };
              handlers['h.lock'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.setLocked(scope.scope, payload?.memoryId, payload?.locked === true) : scope; };
              handlers['h.reinforce'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.reinforce(scope.scope, payload?.memoryId, payload ?? {}) : scope; };
              handlers['h.reinforceRevoke'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.revokeReinforcement(scope.scope, payload?.eventId) : scope; };
              handlers['h.deletePreview'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.deletePreview(scope.scope, payload?.memoryId) : scope; };
              handlers['h.delete'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.deleteMemory(scope.scope, payload?.memoryId, payload ?? {}) : scope; };
              handlers['h.export'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.exportScope(scope.scope) : scope; };
              handlers['h.importPreview'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.importPreview(scope.scope, payload?.package) : scope; };
              handlers['h.importApply'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.importApply(scope.scope, payload?.package, { confirm: payload?.confirm === true, acknowledgeSnapshotRisk: payload?.acknowledgeSnapshotRisk === true }) : scope; };
              handlers['h.rebuildIndex'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.rebuildIndex(scope.scope) : scope; };
              handlers['h.grant'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.grant(scope.scope, payload ?? {}) : scope; };
              handlers['h.revokeGrant'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.revokeGrant(scope.scope, payload?.grantId) : scope; };
              handlers['h.grants'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.grants(scope.scope) : scope; };
              handlers['h.grantSession'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const actions = Array.isArray(payload?.actions)
                  ? payload.actions.filter((action) => ['read', 'context'].includes(action)) : [];
                const purposes = Array.isArray(payload?.purposes)
                  ? [...new Set(payload.purposes.filter((purpose) => typeof purpose === 'string' && purpose.trim()).map((purpose) => purpose.trim()))] : [];
                if (actions.length === 0) return { ok: false, code: 'invalid-grant-actions' };
                if (purposes.length === 0) return { ok: false, code: 'invalid-grant-purposes' };
                return hMemory.grant(scope.scope, { subjectId: `agent:${scope.scope.sessionId}`, actions, purposes, expiresAt: payload?.expiresAt ?? null, note: 'explicit H query grant for the current session' });
              };
              handlers['h.legacyPreview'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.previewLegacy(scope.scope, payload ?? {}) : scope; };
              handlers['h.legacyApply'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.applyLegacy(scope.scope, payload ?? {}) : scope; };
              handlers['h.legacyUndoPreview'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.legacyUndoPreview(scope.scope, payload?.batchId) : scope; };
              handlers['h.legacyUndoApply'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.legacyUndoApply(scope.scope, payload ?? {}) : scope; };
              handlers['h.legacyBatches'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.legacyBatches(scope.scope) : scope; };
              handlers['h.authorityList'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.authorityList(scope.scope) : scope; };
              handlers['h.authorityResolve'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.authorityResolve(scope.scope, payload ?? {}) : scope; };
              handlers['h.authoritySelect'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.authoritySelect(scope.scope, payload ?? {}) : scope; };
              handlers['h.setMark'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.setMark(scope.scope, payload?.memoryId, payload?.mark) : scope; };
              handlers['h.clearMark'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.clearMark(scope.scope, payload?.memoryId, payload?.mark) : scope; };
              handlers['h.referenceRegister'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.registerReference(scope.scope, payload ?? {}) : scope; };
              handlers['h.referenceList'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.listReferences(scope.scope) : scope; };
              handlers['h.verificationBrief'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.verificationBrief(scope.scope, payload?.memoryId) : scope; };
              handlers['h.personList'] = async (payload) => { const scope = await resolveHScope(payload); return scope.ok ? hMemory.persons(scope.scope) : scope; };
              handlers['h.people'] = handlers['h.personList'];
              handlers['h.personAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.personAdd(scope.scope, pickFields(payload, ['kind', 'displayName', 'name', 'nameKind']));
              };
              handlers['h.personRename'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.personRename(scope.scope, pickFields(payload, ['personId', 'name', 'reason']));
              };
              handlers['h.personAliasAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.personAliasAdd(scope.scope, pickFields(payload, ['personId', 'name', 'nameKind', 'validFrom', 'validTo', 'sourceId', 'primary']));
              };
              handlers['h.personResolve'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.personResolve(scope.scope, pickFields(payload, ['name']));
              };
              handlers['h.identityBind'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.identityBind(scope.scope, pickFields(payload, ['role', 'personId']));
              };
              handlers['h.identityUnbind'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.identityUnbind(scope.scope, pickFields(payload, ['role']));
              };
              handlers['h.identityBindings'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.identityBindings(scope.scope);
              };
              handlers['h.utteranceAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.utteranceAdd(scope.scope, {
                  ...pickFields(payload, ['memoryId', 'quotePolicy', 'rawText', 'sourceId', 'sourceRef', 'originRef',
                    'sourceModule', 'originModule', 'sourceKind', 'speakerPersonId', 'listenerPersonId', 'occurredAt',
                    'capturedAt', 'scene', 'sessionId', 'idempotencyKey', 'digest', 'sensitivity']),
                  sessionId: scope.scope.sessionId,
                });
              };
              handlers['h.claimAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.claimAdd(scope.scope, pickFields(payload, ['memoryId', 'utteranceId', 'parentClaimId', 'layer',
                  'predicate', 'objectText', 'occurredAt', 'certainty', 'reported', 'roles', 'id']));
              };
              handlers['h.render'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.render(scope.scope, pickFields(payload, ['memoryId', 'mode', 'viewerPersonId',
                  'addresseePersonId', 'scene', 'language', 'nowUtcMs', 'timeZone']));
              };
              handlers['h.memoryRevision'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.memoryRevision(scope.scope, payload?.memoryId);
              };
              handlers['h.correctPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const patch = pickCorrectionPatch(payload);
                if (patch.reason === undefined && typeof payload?.reason === 'string') patch.reason = payload.reason;
                return hMemory.correctPreview(scope.scope, payload?.memoryId, patch);
              };
              handlers['h.correctApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.correctApply(scope.scope, {
                  previewId: payload?.previewId, confirmationToken: payload?.confirmationToken,
                  confirm: payload?.confirm === true, reason: payload?.reason,
                });
              };
              handlers['h.synthesisPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.synthesisPreview(scope.scope, pickFields(payload, ['memoryIds', 'content', 'language']));
              };
              handlers['h.synthesisApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.synthesisApply(scope.scope, {
                  ...pickFields(payload, ['previewId', 'confirmationToken', 'subject', 'subjectKind']),
                  confirm: payload?.confirm === true,
                });
              };
              handlers['h.candidateForG'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                return hMemory.candidateForG(scope.scope, pickFields(payload, ['memoryId', 'mode', 'viewerPersonId',
                  'addresseePersonId', 'scene', 'language', 'nowUtcMs', 'dueAtUtcMs', 'expiresAtUtcMs',
                  'authorizationVersion', 'title', 'channel', 'kind']));
              };
              handlers['h.validateCandidateForG'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const candidate = payload?.candidate && typeof payload.candidate === 'object' && !Array.isArray(payload.candidate)
                  ? payload.candidate : {};
                const sourceRef = candidate.sourceRef && typeof candidate.sourceRef === 'object' && !Array.isArray(candidate.sourceRef)
                  ? pickCandidateRef(candidate.sourceRef) : pickCandidateRef(payload?.sourceRef);
                return hMemory.validateCandidateForG(scope.scope, {
                  ...pickFields(payload, ['memoryId', 'revisionToken', 'versionNo', 'contentHash']),
                  ...pickFields(candidate, ['memoryId', 'revisionToken', 'versionNo', 'contentHash']),
                  sourceRef,
                  contextAudience: scope.scope.contextAudience,
                });
              };
              const requireH416 = (scope) => {
                if (!hMemory?.h416) return { ok: false, code: hMemory?.errorCode ?? 'h-memory-416-unavailable' };
                return { ok: true, h416: hMemory.h416 };
              };
              handlers['h416.status'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                const provider = h.h416.providerStatus(scope.scope);
                return { ok: true, workspaceId: scope.scope.workspaceId, schemaVersion: h.h416.schemaVersion,
                  policy: h.h416.policy(scope.scope.workspaceId), provider };
              };
              handlers['h416.policySet'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                if (payload?.confirm !== true) return { ok: false, code: 'confirmation-required' };
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.setPolicy(scope.scope, pickFields(payload, [
                  'revision', 'discoveryEnabled', 'autoMemoryEnabled', 'autoReinforceEnabled', 'autoReviewEnabled',
                  'contextEnabled', 'contextMaxItems', 'contextBudgetChars', 'contextPurpose', 'allowedSources',
                  'naturalEmotionRanking', 'presentationForgetting', 'presentationFadeDays', 'historicalWeightMapping',
                ]));
              };
              handlers['h416.grantSession'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const actions = Array.isArray(payload?.actions)
                  ? payload.actions.filter((action) => ['read', 'context', 'write', 'reinforce'].includes(action))
                  : [];
                if (actions.length === 0) return { ok: false, code: 'invalid-grant-actions' };
                const purposes = Array.isArray(payload?.purposes)
                  ? [...new Set(payload.purposes.filter((purpose) => typeof purpose === 'string' && purpose.trim()).map((purpose) => purpose.trim()))]
                  : [];
                if (purposes.length === 0) return { ok: false, code: 'invalid-grant-purposes' };
                return hMemory.grant(scope.scope, { subjectId: `agent:${scope.scope.sessionId}`, actions, purposes,
                  expiresAt: payload?.expiresAt ?? null,
                  note: 'explicit H 4.16 grant for the current session (owner-selected actions and purposes)' });
              };
              handlers['h416.detail'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.detail(scope.scope, payload?.memoryId);
              };
              handlers['h416.protectionSet'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.setProtection(scope.scope, payload?.memoryId, pickFields(payload, ['pinned', 'protected', 'reason']));
              };
              handlers['h416.timeSet'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.setEventTime(scope.scope, payload?.memoryId, pickFields(payload, ['eventAt', 'timeZone', 'precision']));
              };
              handlers['h416.weightMappingSet'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.setWeightMapping(scope.scope, payload?.memoryId, payload?.enabled === true);
              };
              handlers['h416.emotionSet'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.setEmotionTags(scope.scope, payload?.memoryId, payload?.tags);
              };
              handlers['h416.recall'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.recallMemory(scope.scope, {
                  actor: scope.scope.workspaceId, query: payload?.query, mode: payload?.mode === 'accurate' ? 'accurate' : 'natural',
                  limit: payload?.limit, includeFaded: payload?.includeFaded === true,
                  recordUsage: payload?.recordUsage !== false,
                });
              };
              handlers['h416.contextPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.contextForSession(scope.scope.sessionId, typeof payload?.query === 'string' ? payload.query : '');
              };
              handlers['h416.understandingAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.addUnderstanding(scope.scope, pickFields(payload, ['targetMemoryId', 'content', 'basisMemoryIds']));
              };
              handlers['h416.conflictAdd'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.addConflict(scope.scope, pickFields(payload, ['memoryAId', 'memoryBId', 'note']));
              };
              handlers['h416.conflictView'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.getConflict({ actor: scope.scope.workspaceId, scopeId: scope.scope.workspaceId,
                  conflictId: payload?.conflictId });
              };
              handlers['h416.sameEventCreate'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.createSameEventGroup(scope.scope, pickFields(payload, ['memoryIds', 'label', 'perspectives']));
              };
              handlers['h416.sameEventView'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.getSameEventGroup({ actor: scope.scope.workspaceId, scopeId: scope.scope.workspaceId,
                  groupId: payload?.groupId });
              };
              handlers['h416.providerStatus'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.providerStatus(scope.scope);
              };
              handlers['h416.providerObserve'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                if (payload?.confirm !== true) return { ok: false, code: 'confirmation-required' };
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.observeProvider(scope.scope, pickFields(payload, ['providerId', 'status', 'copyAt', 'uncoveredScope', 'note']));
              };
              handlers['h416.preauthorize'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                if (payload?.confirm !== true) return { ok: false, code: 'confirmation-required' };
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.preauthorizeTakeover(scope.scope, { action: 'takeover-on-offline',
                  expiresAt: payload?.expiresAt ?? null, note: payload?.note, confirm: true });
              };
              handlers['h416.preauthorizeRevoke'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.revokePreauthorization(scope.scope, payload?.authorizationId);
              };
              handlers['h416.takeoverPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.takeoverPreview(scope.scope);
              };
              handlers['h416.takeoverApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.takeoverApply(scope.scope, { previewId: payload?.previewId,
                  confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true });
              };
              handlers['h416.restorePreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.restorePreview(scope.scope, { targetProvider: payload?.targetProvider });
              };
              handlers['h416.restoreApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.providerRestoreApply(scope.scope, { previewId: payload?.previewId,
                  confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true });
              };
              handlers['h416.primarySelectPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.primarySelectPreview(scope.scope, { providerId: payload?.providerId });
              };
              handlers['h416.primarySelectApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.primarySelectApply(scope.scope, { previewId: payload?.previewId,
                  confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true });
              };
              handlers['h416.primarySelectCancel'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.cancelPrimarySelectPreview(scope.scope, payload?.previewId);
              };
              handlers['h416.blankInitFacts'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.blankInitFacts(scope.scope);
              };
              handlers['h416.blankInitPreview'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.blankInitPreview(scope.scope);
              };
              handlers['h416.blankInitApply'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.blankInitApply(scope.scope, { previewId: payload?.previewId,
                  confirmationToken: payload?.confirmationToken, confirm: payload?.confirm === true });
              };
              handlers['h416.blankInitCancel'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return h.h416.cancelBlankInitPreview(scope.scope, payload?.previewId);
              };
              handlers['h416.portableExport'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return hMemory.portableExport(scope.scope, { mode: payload?.mode === 'share' ? 'share' : 'backup' });
              };
              handlers['h416.portableVerify'] = async (payload) => {
                const scope = await resolveHScope(payload); if (!scope.ok) return scope;
                const h = requireH416(scope); if (!h.ok) return h;
                return hMemory.portableVerify(scope.scope, payload?.archive);
              };
            }
            if (jKnowledge) {
              const resolveJScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'j-scope-unavailable' };
                return await diaryScope(payload ?? {});
              };
              handlers['j.view'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.view(scope.scope) : scope; };
              handlers['j.listScopes'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.listScopes(scope.scope, payload?.purpose) : scope; };
              handlers['j.sources'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.listSources(scope.scope, payload ?? {}) : scope; };
              handlers['j.search'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.search(scope.scope, payload ?? {}) : scope; };
              handlers['j.get'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.get(scope.scope, payload?.sectionId, payload?.purpose) : scope; };
              handlers['j.verify'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.verify(scope.scope, payload ?? {}) : scope; };
              handlers['j.importPreview'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.importPreview(scope.scope, payload ?? {}) : scope; };
              handlers['j.importApply'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.importApply(scope.scope, payload ?? {}) : scope; };
              handlers['j.importBatches'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.importBatches(scope.scope) : scope; };
              handlers['j.undoPreview'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.undoPreview(scope.scope, payload?.batchId) : scope; };
              handlers['j.undoApply'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.undoApply(scope.scope, payload ?? {}) : scope; };
              handlers['j.grant'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.grant(scope.scope, payload ?? {}) : scope; };
              handlers['j.revokeGrant'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.revokeGrant(scope.scope, payload?.grantId) : scope; };
              handlers['j.grants'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.grants(scope.scope) : scope; };
              handlers['j.grantSession'] = async (payload) => {
                const scope = await resolveJScope(payload); if (!scope.ok) return scope;
                const readOnlyActions = ['list', 'search', 'read', 'verify'];
                const allowed = [...readOnlyActions, 'propose-learning'];
                const actions = Array.isArray(payload?.actions) ? [...new Set(payload.actions.filter((a) => allowed.includes(a)))] : readOnlyActions;
                if (actions.length === 0) return { ok: false, code: 'j-grant-actions-required' };
                return jKnowledge.grant(scope.scope, { subjectId: `agent:${scope.scope.sessionId}`, actions,
                  purposes: Array.isArray(payload?.purposes) && payload.purposes.length ? payload.purposes : ['*'],
                  expiresAt: payload?.expiresAt ?? null, note: 'explicit J session grant for the current session' });
              };
              handlers['j.lock'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.setLocked(scope.scope, payload?.sourceId, payload?.locked === true) : scope; };
              handlers['j.demote'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.demote(scope.scope, payload?.sourceId, payload?.weight) : scope; };
              handlers['j.rebuildIndex'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.rebuildIndex(scope.scope) : scope; };
              handlers['j.export'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.exportData(scope.scope) : scope; };
              handlers['j.restoreExport'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.restoreExport(scope.scope, payload?.snapshot) : scope; };
              handlers['j.learningPreview'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningPreview(scope.scope, payload ?? {}) : scope; };
              handlers['j.learningApply'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningApply(scope.scope, payload ?? {}) : scope; };
              handlers['j.learningList'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningList(scope.scope) : scope; };
              handlers['j.learningStatus'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningSetStatus(scope.scope, payload?.directionId, payload?.status) : scope; };
              handlers['j.learningRun'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningRun(scope.scope, { directionId: payload?.directionId, trigger: 'manual' }) : scope; };
              handlers['j.learningNotes'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningNotes(scope.scope, { directionId: payload?.directionId ?? null }) : scope; };
              handlers['j.learningNoteAdd'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningNoteAdd(scope.scope, payload ?? {}) : scope; };
              handlers['j.learningCorrect'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningCorrectNote(scope.scope, payload?.noteId, payload?.content, payload?.reason) : scope; };
              handlers['j.learningRetract'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningRetractNote(scope.scope, payload?.noteId) : scope; };
              handlers['j.learningStage'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningStage(scope.scope, payload?.noteId, payload?.stage, payload?.evidence) : scope; };
              handlers['j.questionAdd'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningQuestion(scope.scope, payload ?? {}) : scope; };
              handlers['j.questions'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningQuestions(scope.scope) : scope; };
              handlers['j.legacyReferences'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.legacyReferences(scope.scope) : scope; };
              handlers['j.legacyImport'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.legacyMigrateReference(scope.scope, payload ?? {}) : scope; };
              handlers['j.learningProposals'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningProposals(scope.scope, { status: payload?.status ?? null }) : scope; };
              handlers['j.learningProposalApprove'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningProposalApprove(scope.scope, payload?.proposalId, payload ?? {}) : scope; };
              handlers['j.learningProposalReject'] = async (payload) => { const scope = await resolveJScope(payload); return scope.ok ? jKnowledge.learningProposalReject(scope.scope, payload?.proposalId, payload?.reason) : scope; };
            }
            if (autonomousLife) {
              const lifeScope = async (payload) => {
                const raw = payload?.scope ?? payload;
                if (!raw || typeof raw.workspaceId !== 'string' || typeof raw.sessionId !== 'string') return failLifeScope('life-scope-required');
                if (typeof diaryScope !== 'function') return { ok: true, scope: { workspaceId: raw.workspaceId, sessionId: raw.sessionId, contextAudience: 'owner' } };
                const checked = await diaryScope({ workspaceId: raw.workspaceId, sessionId: raw.sessionId, contextAudience: 'owner' });
                return checked?.ok ? checked : failLifeScope(checked?.code ?? 'life-scope-denied');
              };
              const failLifeScope = (code) => ({ ok: false, code });
              const withLifeScope = (work) => async (payload) => {
                const scoped = await lifeScope(payload); if (!scoped.ok) return scoped;
                return work(scoped.scope, payload);
              };
              handlers['life.view'] = withLifeScope(async (scope) => autonomousLife.viewState(scope));
              handlers['life.policyPreview'] = withLifeScope(async (scope, payload) => autonomousLife.previewPolicy(scope, { policy: payload?.policy, preset: payload?.preset }));
              handlers['life.wishTextPreview'] = withLifeScope(async (scope, payload) => autonomousLife.previewWishText(scope, { text: payload?.text }));
              handlers['life.policyApply'] = withLifeScope(async (scope, payload) => autonomousLife.applyPolicyPreview(scope, {
                previewId: payload?.previewId, confirmationToken: payload?.confirmationToken, confirm: payload?.confirm,
              }));
              handlers['life.previewCancel'] = withLifeScope(async (scope, payload) => autonomousLife.cancelPreview(scope, payload?.previewId));
              handlers['life.pause'] = withLifeScope(async (scope, payload) => autonomousLife.pause(scope, { confirm: payload?.confirm }));
              handlers['life.resume'] = withLifeScope(async (scope, payload) => autonomousLife.resume(scope, { confirm: payload?.confirm }));
              handlers['life.cancel'] = withLifeScope(async (scope, payload) => autonomousLife.cancel(scope, { confirm: payload?.confirm }));
              handlers['life.undo'] = withLifeScope(async (scope, payload) => autonomousLife.undoLastChange(scope, { confirm: payload?.confirm }));
              handlers['life.wishPropose'] = withLifeScope(async (scope, payload) => autonomousLife.proposeWish(scope, {
                policy: payload?.policy, preset: payload?.preset, source: payload?.source, reason: payload?.reason,
              }));
              handlers['life.wishDecide'] = withLifeScope(async (scope, payload) => autonomousLife.wishDecide(scope, {
                wishId: payload?.wishId, decision: payload?.decision, modifications: payload?.modifications,
                confirm: payload?.confirm, deferUntilUtcMs: payload?.deferUntilUtcMs,
              }));
              handlers['life.reconcile'] = withLifeScope(async (scope) => autonomousLife.reconcileShares(scope));
              handlers['life.confirmDraft'] = withLifeScope(async (scope, payload) => autonomousLife.confirmDraft(scope, {
                draftId: payload?.draftId, confirm: payload?.confirm,
              }));
              handlers['life.cancelDraft'] = withLifeScope(async (scope, payload) => autonomousLife.cancelDraft(scope, { draftId: payload?.draftId }));
            }
            if (continuity) {
              const continuityScope = async (payload) => {
                if (typeof diaryScope !== 'function') return { ok: false, code: 'continuity-scope-unavailable' };
                const resolved = await diaryScope({
                  workspaceId: payload?.workspaceId,
                  sessionId: payload?.sessionId,
                  contextAudience: payload?.contextAudience || 'owner',
                  ...(typeof payload?.viewId === 'string' && payload.viewId ? { viewId: payload.viewId } : {}),
                  ...(Number.isInteger(payload?.viewRevision) ? { viewRevision: payload.viewRevision } : {}),
                  ...(payload?.bindingRevision !== undefined ? { bindingRevision: payload.bindingRevision } : {}),
                });
                if (!resolved?.ok) return resolved;
                return {
                  ...resolved,
                  scope: {
                    ...resolved.scope,
                    ...(resolved.bindingRevision !== undefined ? { bindingRevision: resolved.bindingRevision } : {}),
                    // R2 D1: the view branch yields bindingRevision = view.targetRevision.
                    // Carry the verified view target into the continuity scope so the
                    // service's own owner-binding re-check resolves the same target and
                    // revision counter instead of falling back to workspace-selection.
                    ...(typeof resolved.viewContext?.viewId === 'string' && resolved.viewContext.viewId
                      ? {
                        viewId: resolved.viewContext.viewId,
                        ...(Number.isInteger(resolved.viewContext.targetRevision) ? { viewRevision: resolved.viewContext.targetRevision } : {}),
                      }
                      : {}),
                  },
                };
              };
              const withContinuityScope = (work) => async (payload) => {
                const scoped = await continuityScope(payload ?? {});
                if (!scoped?.ok) return scoped ?? { ok: false, code: 'continuity-scope-unavailable' };
                return await work(scoped.scope, payload ?? {});
              };
              handlers['continuity.view'] = withContinuityScope(async (scope) => await continuity.view(scope));
              handlers['continuity.summary'] = withContinuityScope(async (scope) => await continuity.summary(scope));
              handlers['continuity.previewBaseline'] = withContinuityScope(async (scope, payload) => await continuity.previewBaseline({ ...payload, ...scope }));
              handlers['continuity.applyBaseline'] = async (payload) => await continuity.applyBaseline(payload ?? {});
              handlers['continuity.cancelPreview'] = async (payload) => {
                const scoped = await continuityScope(payload ?? {});
                if (!scoped?.ok) return scoped ?? { ok: false, code: 'continuity-scope-unavailable' };
                return await continuity.cancelPreview(payload?.previewId, scoped.scope);
              };
              handlers['continuity.previewItemAction'] = withContinuityScope(async (scope, payload) => await continuity.previewItemAction({ ...payload, ...scope }));
              handlers['continuity.applyItemAction'] = async (payload) => await continuity.applyItemAction(payload ?? {});
              handlers['continuity.previewGrowthDecision'] = withContinuityScope(async (scope, payload) => await continuity.previewGrowthDecision({ ...payload, ...scope }));
              handlers['continuity.applyGrowthDecision'] = async (payload) => await continuity.applyGrowthDecision(payload ?? {});
              handlers['continuity.recheckGrowthCandidate'] = withContinuityScope(async (scope, payload) => await continuity.recheckGrowthCandidate({ ...payload, ...scope }));
              handlers['continuity.proposeGrowth'] = withContinuityScope(async (scope, payload) => await continuity.proposeGrowth({ ...payload, ...scope, author: 'user' }));
              handlers['continuity.proposeMark'] = withContinuityScope(async (scope, payload) => await continuity.proposeMark({ ...payload, ...scope, actor: 'user' }));
              handlers['continuity.decideMark'] = withContinuityScope(async (scope, payload) => await continuity.decideMark({ ...payload, ...scope, actor: 'user' }));
              handlers['continuity.previewSnapshot'] = withContinuityScope(async (scope, payload) => await continuity.previewSnapshot({ ...payload, ...scope }));
              handlers['continuity.applySnapshot'] = async (payload) => await continuity.applySnapshot(payload ?? {});
              handlers['continuity.previewImportSnapshot'] = withContinuityScope(async (scope, payload) => await continuity.previewImportSnapshot({ ...payload, workspaceId: scope.workspaceId }));
              handlers['continuity.applyImportSnapshot'] = async (payload) => await continuity.applyImportSnapshot(payload ?? {});
              handlers['continuity.exportProfile'] = withContinuityScope(async (scope, payload) => await continuity.exportProfile({ ...payload, ...scope }));
              handlers['continuity.previewApply'] = withContinuityScope(async (scope, payload) => await continuity.previewApply({ ...payload, ...scope }));
              handlers['continuity.applyAdaptation'] = async (payload) => await continuity.applyAdaptation(payload ?? {});
              handlers['continuity.resumeAdaptation'] = async (payload) => await continuity.resumeAdaptation(payload ?? {});
              handlers['continuity.previewRollback'] = withContinuityScope(async (scope, payload) => await continuity.previewRollback({ ...payload, ...scope }));
              handlers['continuity.applyRollback'] = async (payload) => await continuity.applyRollback(payload ?? {});
              handlers['continuity.previewRecovery'] = withContinuityScope(async (scope, payload) => await continuity.previewRecovery({
                ...payload, workspaceId: scope.workspaceId, targetWorkspaceId: scope.workspaceId,
                targetSessionId: scope.sessionId, targetContextAudience: scope.contextAudience, contextAudience: scope.contextAudience,
                sessionId: scope.sessionId, ownerId: scope.ownerId, bindingRevision: scope.bindingRevision,
              }));
              handlers['continuity.buildModelContext'] = withContinuityScope(async (scope, payload) => await continuity.buildModelContext({ ...payload, ...scope }));
              handlers['continuity.recallOriginal'] = withContinuityScope(async (scope, payload) => await continuity.recallOriginal({ ...payload, ...scope }));
              handlers['continuity.runComparison'] = withContinuityScope(async (scope, payload) => await continuity.runComparison({
                ...payload, ...scope, mode: payload?.mode === 'synthetic' ? 'synthetic' : 'provided', adapters: undefined,
              }));
              handlers['continuity.recordSubjectiveFeedback'] = withContinuityScope(async (scope, payload) => await continuity.recordSubjectiveFeedback({
                ...payload, ...scope, author: 'user', subject: 'user',
              }));
            }
            if (integration) {
              const integrationScope = async (payload, required = true) => {
                const source = payload;
                if (!source || typeof source.workspaceId !== 'string' || typeof source.sessionId !== 'string') {
                  return required ? { ok: false, code: 'integration-scope-required' } : { ok: true, scope: null };
                }
                if (typeof diaryScope !== 'function') return { ok: false, code: 'integration-scope-unavailable' };
                const checked = await diaryScope({
                  workspaceId: source.workspaceId, sessionId: source.sessionId,
                  contextAudience: 'owner',
                });
                return checked?.ok ? checked : { ok: false, code: checked?.code ?? 'integration-scope-denied' };
              };
              const withIntegrationScope = (work) => async (payload) => {
                const checked = await integrationScope(payload, true);
                if (!checked.ok) return checked;
                return await work(checked.scope, payload ?? {});
              };
              handlers['integration.view'] = async (payload) => {
                const checked = await integrationScope(payload, false);
                if (!checked.ok) return checked;
                return await integration.view(checked.scope);
              };
              handlers['integration.onboardingPreview'] = withIntegrationScope(async (scope, payload) => await integration.onboardingPreview({ ...payload, scope }));
              handlers['integration.onboardingPlan'] = withIntegrationScope(async (scope, payload) => await integration.onboardingPlan({ ...payload, scope }));
              handlers['integration.onboardingSkip'] = withIntegrationScope(async (scope) => await integration.onboardingSkip({ scope }));
              handlers['integration.onboardingReopen'] = withIntegrationScope(async (scope) => await integration.onboardingReopen({ scope }));
              handlers['integration.adoptionScan'] = withIntegrationScope(async (scope, payload) => await integration.adoptionScan({ scope, allowedSources: payload.allowedSources }));
              handlers['integration.adoptionPreview'] = withIntegrationScope(async (scope, payload) => await integration.adoptionPreview({ ...payload, scope }));
              handlers['integration.adoptionPlan'] = withIntegrationScope(async (scope, payload) => await integration.adoptionPlan({ ...payload, scope }));
              handlers['integration.wishPreview'] = withIntegrationScope(async (scope, payload) => await integration.wishPreview({ ...payload, scope }));
              handlers['integration.wishFormPreview'] = withIntegrationScope(async (scope, payload) => await integration.wishFormPreview({ ...payload, scope }));
              handlers['integration.planApply'] = withIntegrationScope(async (scope, payload) => await integration.planApply(payload.planId, { confirm: payload.confirm, scope }));
              handlers['integration.planCancel'] = withIntegrationScope(async (scope, payload) => await integration.planCancel(payload.planId, { scope }));
              handlers['integration.planRevoke'] = withIntegrationScope(async (scope, payload) => await integration.planRevoke(payload.planId, { scope }));
              handlers['integration.planReject'] = withIntegrationScope(async (scope, payload) => await integration.planReject(payload.planId, { confirm: payload.confirm, scope }));
              handlers['integration.planSelectionPreview'] = withIntegrationScope(async (scope, payload) => await integration.planSelectionPreview(payload.planId, { itemIds: payload.itemIds, scope }));
              handlers['integration.planUndoPreview'] = withIntegrationScope(async (scope, payload) => await integration.planUndoPreview(payload.planId, { itemIds: payload.itemIds, scope }));
              handlers['integration.planUndoApply'] = withIntegrationScope(async (scope, payload) => await integration.planUndoApply(payload.planId, { itemIds: payload.itemIds, confirm: payload.confirm, scope }));
              handlers['integration.feedbackCandidates'] = withIntegrationScope(async (scope, payload) => await integration.feedbackCandidates(scope, { text: payload.text, selectedObjectId: payload.selectedObjectId }));
              handlers['integration.feedbackAct'] = withIntegrationScope(async (scope, payload) => await integration.feedbackAct({ scope, candidateId: payload.candidateId, confirm: payload.confirm }));
              handlers['integration.feedbackRecord'] = withIntegrationScope(async (scope, payload) => await integration.feedbackRecord({ scope, targetId: payload.targetId, reason: payload.reason, explicit: payload.explicit === true }));
              handlers['integration.feedbackIgnore'] = withIntegrationScope(async (scope, payload) => await integration.feedbackIgnore({ scope, suggestionId: payload.suggestionId, confirm: payload.confirm }));
              handlers['integration.feedbackMute'] = withIntegrationScope(async (scope, payload) => await integration.feedbackMute({ scope, suggestionId: payload.suggestionId, confirm: payload.confirm }));
              handlers['integration.feedbackList'] = withIntegrationScope(async (scope) => await integration.feedbackList(scope));
              handlers['integration.exitPreview'] = withIntegrationScope(async (scope, payload) => await integration.exitPreview({ scope, restoreConfig: payload.restoreConfig !== false }));
              handlers['integration.exitExport'] = withIntegrationScope(async (scope) => await integration.exitExport({ scope }));
              handlers['integration.exitApply'] = withIntegrationScope(async (scope, payload) => await integration.exitApply({
                scope, confirm: payload.confirm, restoreConfig: payload.restoreConfig !== false,
                previewToken: typeof payload.previewToken === 'string' ? payload.previewToken : null,
              }));
              handlers['integration.exitResume'] = withIntegrationScope(async (scope, payload) => await integration.exitResume({ scope, confirm: payload.confirm }));
            }
            if (bde && (bde.sleep || bde.dayPlan || bde.dateOccasion)) {
              const resolveBdeScope = async (payload) => {
                if (!payload || typeof payload.workspaceId !== 'string' || typeof payload.sessionId !== 'string'
                  || !payload.workspaceId || !payload.sessionId) {
                  return { ok: false, code: 'bde-scope-required' };
                }
                if (typeof diaryScope !== 'function') return { ok: false, code: 'bde-scope-unavailable' };
                const checked = await diaryScope({
                  workspaceId: payload.workspaceId, sessionId: payload.sessionId, contextAudience: 'owner',
                });
                if (!checked?.ok) return { ok: false, code: checked?.code ?? 'bde-scope-denied' };
                return { ...checked, scope: { ...checked.scope, ownerReview: true } };
              };
              const withBdeScope = (work) => async (payload) => {
                const checked = await resolveBdeScope(payload);
                if (!checked.ok) return checked;
                return await work(checked.scope, payload ?? {});
              };
              if (bde.sleep) {
                handlers['sleep.view'] = withBdeScope(async (scope, payload) => await bde.sleep.view(scope, payload.options ?? {}));
                handlers['sleep.preview'] = withBdeScope(async (scope, payload) => await bde.sleep.preview(scope, payload.action, payload.input ?? {}));
                handlers['sleep.apply'] = withBdeScope(async (scope, payload) => await bde.sleep.apply(scope, payload.previewId, {
                  confirmationToken: payload.confirmationToken, confirm: payload.confirm === true,
                }));
                handlers['sleep.cancelPreview'] = withBdeScope(async (scope, payload) => await bde.sleep.cancelPreview(scope, payload.previewId));
                handlers['sleep.undo'] = withBdeScope(async (scope, payload) => await bde.sleep.undo(scope, payload.actionId, { confirm: payload.confirm === true }));
                handlers['sleep.verify'] = withBdeScope(async (scope, payload) => await bde.sleep.verify(scope, payload.actionId));
                handlers['sleep.export'] = withBdeScope(async (scope) => await bde.sleep.exportScope(scope));
              }
              if (bde.dayPlan) {
                handlers['dayplan.view'] = withBdeScope(async (scope, payload) => await bde.dayPlan.view(scope, payload.options ?? {}));
                handlers['dayplan.preview'] = withBdeScope(async (scope, payload) => await bde.dayPlan.preview(scope, payload.action, payload.input ?? {}));
                handlers['dayplan.apply'] = withBdeScope(async (scope, payload) => await bde.dayPlan.apply(scope, payload.previewId, {
                  confirmationToken: payload.confirmationToken, confirm: payload.confirm === true,
                }));
                handlers['dayplan.cancelPreview'] = withBdeScope(async (scope, payload) => await bde.dayPlan.cancelPreview(scope, payload.previewId));
                handlers['dayplan.undo'] = withBdeScope(async (scope, payload) => await bde.dayPlan.undo(scope, payload.actionId, { confirm: payload.confirm === true }));
                handlers['dayplan.verify'] = withBdeScope(async (scope, payload) => await bde.dayPlan.verify(scope, payload.actionId));
                handlers['dayplan.export'] = withBdeScope(async (scope) => await bde.dayPlan.exportScope(scope));
                handlers['dayplan.acceptProposal'] = withBdeScope(async (scope, payload) => await bde.dayPlan.acceptProposal(scope, payload.proposalId, { confirm: payload.confirm === true }));
                handlers['dayplan.rejectProposal'] = withBdeScope(async (scope, payload) => await bde.dayPlan.rejectProposal(scope, payload.proposalId, {
                  confirm: payload.confirm === true, reason: payload.reason,
                }));
              }
              if (bde.dateOccasion) {
                handlers['dates.view'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.view(scope, payload.options ?? {}));
                handlers['dates.preview'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.preview(scope, payload.action, payload.input ?? {}));
                handlers['dates.apply'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.apply(scope, payload.previewId, {
                  confirmationToken: payload.confirmationToken, confirm: payload.confirm === true,
                }));
                handlers['dates.cancelPreview'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.cancelPreview(scope, payload.previewId));
                handlers['dates.undo'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.undo(scope, payload.actionId, { confirm: payload.confirm === true }));
                handlers['dates.verify'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.verify(scope, payload.actionId));
                handlers['dates.export'] = withBdeScope(async (scope) => await bde.dateOccasion.exportScope(scope));
                handlers['dates.listCandidates'] = withBdeScope(async (scope, payload) => bde.dateOccasion.listCandidates(scope, payload.options ?? {}));
                handlers['dates.acceptCandidate'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.acceptCandidate(scope, payload.candidateId, { confirm: payload.confirm === true }));
                handlers['dates.rejectCandidate'] = withBdeScope(async (scope, payload) => await bde.dateOccasion.rejectCandidate(scope, payload.candidateId, {
                  confirm: payload.confirm === true, reason: payload.reason,
                }));
              }
            }
            if (consoleViews) {
              handlers['console.directory'] = async () => await consoleViews.catalog();
              handlers['console.select'] = async (payload) => await consoleViews.select(payload?.viewId, payload ?? {});
              handlers['console.inspectTarget'] = async (payload) => await consoleViews.inspectTarget(payload ?? {});
              handlers['console.addView'] = async (payload) => await consoleViews.addView(payload ?? {});
              handlers['console.enterExisting'] = async (payload) => await consoleViews.enterExisting(payload ?? {});
              handlers['console.layout'] = async (payload) => await consoleViews.layout(payload?.viewId);
              handlers['console.layoutAction'] = async (payload) => await consoleViews.layoutAction(payload?.action, payload ?? {});
              handlers['console.setDisplay'] = async (payload) => await consoleViews.setDisplay(payload ?? {});
              handlers['console.resetDisplay'] = async (payload) => await consoleViews.resetDisplay(payload ?? {});
              handlers['console.moveView'] = async (payload) => await consoleViews.moveView(payload ?? {});
              handlers['console.hideView'] = async (payload) => await consoleViews.setHidden({ ...(payload ?? {}), hidden: true });
              handlers['console.restoreView'] = async (payload) => await consoleViews.setHidden({ ...(payload ?? {}), hidden: false });
              handlers['console.removeView'] = async (payload) => await consoleViews.removeView(payload ?? {});
              handlers['console.undoRemove'] = async (payload) => await consoleViews.restoreView(payload ?? {});
              handlers['console.setHome'] = async (payload) => await consoleViews.setHome(payload ?? {});
              handlers['console.setPreferences'] = async (payload) => await consoleViews.setPreferences(payload ?? {});
              handlers['console.claimLegacy'] = async (payload) => await consoleViews.claimLegacy(payload ?? {});
              handlers['console.copyPreview'] = async (payload) => await consoleViews.copyLayoutPreview(payload ?? {});
              handlers['console.copyApply'] = async (payload) => await consoleViews.copyLayoutApply(payload ?? {});
              handlers['console.rebindPreview'] = async (payload) => await consoleViews.rebindPreview(payload ?? {});
              handlers['console.rebindApply'] = async (payload) => await consoleViews.rebindApply(payload ?? {});
              handlers['console.individualImpact'] = async (payload) => await consoleViews.migrationImpact(payload ?? {});
              handlers['console.unbindPreview'] = async (payload) => await consoleViews.unbindPreview(payload ?? {});
              handlers['console.unbindApply'] = async (payload) => await consoleViews.unbindApply(payload ?? {});
              handlers['console.owner'] = async () => await consoleViews.ownerView();
              handlers['console.decideProposal'] = async (payload) => await consoleViews.decideProposal(payload ?? {});
              handlers['console.setDisplayGrant'] = async (payload) => await consoleViews.setDisplayGrant(payload ?? {});
              handlers['console.unreadCounts'] = async (payload) => await consoleViews.unreadCounts(payload ?? {});
              handlers['console.wishCoverage'] = async () => ({ ok: true, coverage: consoleCommandCoverage() });
              handlers['console.commandPreview'] = async (payload) => {
                const coverage = consoleCommandCoverage();
                const viewContext = {
                  ...(typeof payload?.viewId === 'string' && payload.viewId ? { viewId: payload.viewId } : {}),
                  ...(Number.isInteger(payload?.viewRevision) ? { viewRevision: payload.viewRevision } : {}),
                };
                if (payload?.command && typeof payload.command === 'object') {
                  return await consoleViews.commandPreview({ command: payload.command, source: 'form', ...viewContext });
                }
                if (payload?.form && typeof payload.form === 'object') {
                  return await consoleViews.commandPreview({ command: payload.form, source: 'form', ...viewContext });
                }
                const parsed = parseConsoleCommand(payload?.text, { lang: payload?.lang });
                if (!parsed.ok) return { ok: false, code: parsed.code, coverage, formPreserved: true };
                const preview = await consoleViews.commandPreview({ command: parsed.command, source: 'wish', ...viewContext });
                return preview.ok ? { ...preview, coverage } : { ...preview, coverage, formPreserved: true };
              };
              handlers['console.commandApply'] = async (payload) => await consoleViews.commandApply(payload ?? {});
              handlers['console.createIndividual'] = async (payload) => await consoleViews.createIndividual(payload ?? {});
              handlers['console.createIndividualPreview'] = async (payload) => await consoleViews.createIndividualPreview(payload ?? {});
              handlers['console.createIndividualApply'] = async (payload) => await consoleViews.createIndividualApply(payload ?? {});
              handlers['console.setIndividualDisplay'] = async (payload) => await consoleViews.setIndividualDisplay(payload ?? {});
              handlers['console.avatarPreview'] = async (payload) => await consoleViews.previewIndividualAvatar(payload ?? {});
              handlers['console.avatarApply'] = async (payload) => await consoleViews.applyIndividualAvatar(payload ?? {});
              handlers['console.avatarReset'] = async (payload) => await consoleViews.resetIndividualAvatar(payload ?? {});
              handlers['console.bindChannelPreview'] = async (payload) => await consoleViews.bindChannelPreview(payload ?? {});
              handlers['console.bindChannelApply'] = async (payload) => await consoleViews.bindChannelApply(payload ?? {});
              handlers['console.unbindChannel'] = async (payload) => await consoleViews.unbindChannel(payload ?? {});
              handlers['console.individualLifecyclePreview'] = async (payload) => next?.individualLifecycle ? await next.individualLifecycle.preview(payload ?? {}) : { ok: false, code: 'individual-lifecycle-unavailable' };
              handlers['console.individualLifecycleApply'] = async (payload) => next?.individualLifecycle ? await next.individualLifecycle.apply(payload ?? {}) : { ok: false, code: 'individual-lifecycle-unavailable' };
              handlers['console.individualLifecycleHistory'] = async (payload) => next?.individualLifecycle ? await next.individualLifecycle.history(payload ?? {}) : { ok: false, code: 'individual-lifecycle-unavailable' };
            }
            if (next?.platform) {
              handlers['ui.preferences'] = async () => await next.platform.getPreferences();
              handlers['ui.setPreferences'] = async (payload) => await next.platform.setPreferences(payload ?? {});
              handlers['directory.get'] = async (payload) => ({ ok: true, directory: next.platform.featureDirectory(payload?.language === 'en' ? 'en' : 'zh') });
            }
            if (next?.upgrade) {
              handlers['upgrade.status'] = async () => next.upgradeStatus ? await next.upgradeStatus() : await next.upgrade.status();
              handlers['upgrade.preflight'] = async () => next.upgrade.preflight();
              handlers['upgrade.snapshot'] = async (payload) => next.upgrade.snapshot({ ...(payload && typeof payload === 'object' ? payload : {}) });
              handlers['upgrade.reconcile'] = async (payload) => next.upgrade.reconcile({ snapshotId: payload?.snapshotId });
              handlers['upgrade.retry'] = async () => next.upgradeRetry ? await next.upgradeRetry() : await next.upgrade.runStartup();
            }
            if (next?.update) {
              handlers['update.check'] = async (payload) => await next.update.check({ language: payload?.language === 'en' ? 'en' : 'zh-CN' });
              handlers['update.preview'] = async (payload) => await next.update.previewUpdate(payload?.version, {
                language: payload?.language === 'en' ? 'en' : 'zh-CN',
                ...(payload?.allowPrerelease === true ? { allowPrerelease: true } : {}),
              });
              handlers['update.apply'] = async (payload) => payload?.confirm === true
                ? await next.update.update(payload?.version, {
                  language: payload?.language === 'en' ? 'en' : 'zh-CN',
                  ...(payload?.allowPrerelease === true ? { allowPrerelease: true } : {}),
                  ...(typeof payload?.requestId === 'string' && payload.requestId ? { requestId: payload.requestId } : {}),
                })
                : { ok: false, code: 'confirmation-required' };
              handlers['update.readback'] = async (payload) => await next.update.readback({
                ...(typeof payload?.expectedVersion === 'string' && payload.expectedVersion ? { expectedVersion: payload.expectedVersion } : {}),
              });
              handlers['update.status'] = async () => next.update.getStatus();
              if (next.versionState) handlers['update.versions'] = async () => await next.versionState.status();
            }
            if (next?.entryHealth) {
              handlers['entry.health'] = async (payload) => await next.entryHealth.health(payload ?? {});
              handlers['entry.reportClient'] = async (payload) => next.entryHealth.reportClient(payload ?? {});
            }
            if (next?.sessionDirectory) {
              handlers['sessions.directory'] = async (payload) => await next.sessionDirectory.list(payload ?? {});
              handlers['sessions.resolve'] = async (payload) => await next.sessionDirectory.resolve(payload?.sessionId);
            }
            if (next?.dayHabit) {
              const habit = next.dayHabit;
              const habitScope = (payload) => ({
                workspaceId: payload?.workspaceId,
                ...(typeof payload?.ownerId === 'string' && payload.ownerId ? { ownerId: payload.ownerId } : {}),
                ...(typeof payload?.contextAudience === 'string' && payload.contextAudience ? { contextAudience: payload.contextAudience } : {}),
              });
              handlers['habit.view'] = async (payload) => await habit.view(habitScope(payload ?? {}), {
                includeArchived: payload?.includeArchived === true,
              });
              handlers['habit.preview'] = async (payload) => await habit.preview(habitScope(payload ?? {}), payload?.action, payload?.input ?? {});
              handlers['habit.apply'] = async (payload) => await habit.apply(habitScope(payload ?? {}), {
                previewId: payload?.previewId, confirm: payload?.confirm === true,
                confirmationToken: payload?.confirmationToken, expectedRevision: payload?.expectedRevision,
              });
              handlers['habit.cancelPreview'] = async (payload) => await habit.cancelPreview(habitScope(payload ?? {}), payload?.previewId);
              handlers['habit.todayWindows'] = async (payload) => await habit.todayWindows(habitScope(payload ?? {}), {
                timeZone: payload?.timeZone, nowUtcMs: payload?.nowUtcMs, date: payload?.date,
              });
            }
            if (next?.legacyClaim) {
              const legacyClaim = next.legacyClaim;
              handlers['legacyClaim.sources'] = async (payload) => await legacyClaim.sources(payload ?? {});
              handlers['legacyClaim.candidates'] = async (payload) => await legacyClaim.candidates(payload ?? {});
              handlers['legacyClaim.detail'] = async (payload) => await legacyClaim.detail(payload ?? {});
              handlers['legacyClaim.preview'] = async (payload) => await legacyClaim.preview(payload ?? {});
              handlers['legacyClaim.apply'] = async (payload) => await legacyClaim.apply(payload ?? {});
              handlers['legacyClaim.defer'] = async (payload) => await legacyClaim.defer(payload ?? {});
              handlers['legacyClaim.undoPreview'] = async (payload) => await legacyClaim.undoPreview(payload ?? {});
              handlers['legacyClaim.undoApply'] = async (payload) => await legacyClaim.undoApply(payload ?? {});
              handlers['legacyClaim.batches'] = async (payload) => await legacyClaim.batches(payload ?? {});
              handlers['legacyClaim.retry'] = async (payload) => await legacyClaim.retry(payload ?? {});
            }
            if (next?.wizard) {
              const wizard = next.wizard;
              handlers['wizard.view'] = async (payload) => await wizard.view(payload ?? {});
              handlers['wizard.preview'] = async (payload) => await wizard.preview(payload ?? {});
              handlers['wizard.apply'] = async (payload) => await wizard.apply(payload ?? {});
              handlers['wizard.undo'] = async (payload) => await wizard.undo(payload ?? {});
              handlers['wizard.cancelPreview'] = async (payload) => await wizard.cancelPreview(payload ?? {});
              handlers['wizard.skip'] = async (payload) => await wizard.skip(payload ?? {});
              handlers['wizard.defer'] = async (payload) => await wizard.defer(payload ?? {});
              handlers['wizard.reopen'] = async (payload) => await wizard.reopen(payload ?? {});
              handlers['wizard.decideProposal'] = async (payload) => await wizard.decideProposal(payload ?? {});
            }
            if (next?.authorizationCenter) {
              const center = next.authorizationCenter;
              handlers['authorization.view'] = async (payload) => await center.view(payload ?? {});
              handlers['authorization.preview'] = async (payload) => await center.preview(payload ?? {});
              handlers['authorization.apply'] = async (payload) => await center.apply(payload ?? {});
              handlers['authorization.propose'] = async (payload) => await center.propose(payload ?? {});
              handlers['authorization.revoke'] = async (payload) => await center.revoke(payload ?? {});
              handlers['authorization.pause'] = async (payload) => await center.pause(payload ?? {});
    handlers['authorization.resume'] = async (payload) => await center.resume(payload ?? {});
    handlers['authorization.retry'] = async (payload) => await center.retry(payload ?? {});
              handlers['authorization.history'] = async (payload) => await center.history(payload ?? {});
              handlers['authorization.explain'] = async (payload) => await center.explain(payload ?? {});
            }
            if (next?.resources) {
              handlers['resources.snapshot'] = async (payload) => await next.resources.snapshot({ includeNames: payload?.includeNames === true });
            }
            if (next?.control) {
              handlers['control.status'] = async (payload) => await next.control.status(payload ?? {});
              handlers['control.pauseCurrent'] = async (payload) => await next.control.pauseCurrent(payload ?? {});
              handlers['control.resumeLast'] = async (payload) => await next.control.resumeLast(payload ?? {});
              handlers['control.grants'] = async (payload) => await next.control.grants(payload ?? {});
            }
            if (next?.individualConfig) {
              handlers['individualConfig.catalog'] = async () => await next.individualConfig.catalog();
              handlers['individualConfig.resolve'] = async (payload) => await next.individualConfig.resolve(payload ?? {});
              handlers['individualConfig.preview'] = async (payload) => await next.individualConfig.preview(payload ?? {});
              handlers['individualConfig.apply'] = async (payload) => await next.individualConfig.apply(payload ?? {});
              handlers['individualConfig.cancel'] = async (payload) => await next.individualConfig.cancel(payload ?? {});
            }
            if (next?.individualTemplates) {
              handlers['individualTemplate.list'] = async () => await next.individualTemplates.list();
              handlers['individualTemplate.savePreview'] = async (payload) => await next.individualTemplates.savePreview(payload ?? {});
              handlers['individualTemplate.save'] = async (payload) => await next.individualTemplates.save(payload ?? {});
              handlers['individualTemplate.applyPreview'] = async (payload) => await next.individualTemplates.applyPreview(payload ?? {});
              handlers['individualTemplate.apply'] = async (payload) => await next.individualTemplates.apply(payload ?? {});
              handlers['individualTemplate.cancel'] = async (payload) => await next.individualTemplates.cancel(payload ?? {});
            }
            if (consoleLayout && mood) {
              const consoleWorkspace = async (payload) => {
                if (typeof payload?.workspaceId === 'string' && payload.workspaceId.length > 0) {
                  return await mood.workspaces.getById(payload.workspaceId);
                }
                return await mood.workspaces.defaultWorkspace();
              };
              const consoleFail = () => ({ ok: false, code: 'workspace-unavailable' });
              handlers['console.workspaces'] = async () => {
                const workspaces = (await mood.workspaces.list()).map((workspace) => ({
                  id: workspace.id, root: workspace.root, title: workspace.title ?? null,
                }));
                const fallback = await mood.workspaces.defaultWorkspace();
                return { ok: true, workspaces, defaultWorkspaceId: fallback?.id ?? null };
              };
              handlers['console.view'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.view(workspace) : consoleFail();
              };
              handlers['console.add'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.add(workspace, payload?.cardId, { expectedRevision: payload?.expectedRevision }) : consoleFail();
              };
              handlers['console.remove'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.remove(workspace, payload?.cardId, { expectedRevision: payload?.expectedRevision }) : consoleFail();
              };
              handlers['console.move'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.move(workspace, payload?.cardId, payload?.direction, { expectedRevision: payload?.expectedRevision }) : consoleFail();
              };
              handlers['console.clear'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.clear(workspace, { expectedRevision: payload?.expectedRevision }) : consoleFail();
              };
              handlers['console.restoreLegacy'] = async (payload) => {
                const workspace = await consoleWorkspace(payload);
                return workspace ? await consoleLayout.restoreLegacy(workspace, { expectedRevision: payload?.expectedRevision }) : consoleFail();
              };
            }
            const handler = Object.prototype.hasOwnProperty.call(handlers, call.method) ? handlers[call.method] : undefined;
            if (typeof handler !== 'function') {
              result = failure('soulheart/unknown-method', 'Unknown method.');
            } else {
              registeredMethod = call.method;
              const context = typeof call.payload?.viewId === 'string' && call.payload.viewId
                ? {
                  viewId: call.payload.viewId,
                  ...(Number.isInteger(call.payload.viewRevision) ? { viewRevision: call.payload.viewRevision } : {}),
                }
                : null;
              const conflict = await previewOwnerConflict(call.method, call.payload, context);
              let value = conflict ?? await requestContext.run(context ?? {}, () => handler(call.payload));
              if (!conflict && value && typeof value === 'object' && value.ok === true) recordPreviewOwners(value, context, call.payload);
              if (changeService && value && typeof value === 'object' && value.snapshot && typeof value.snapshot === 'object') {
                const view = typeof changeService.viewState === 'function'
                  ? changeService.viewState()
                  : { changes: changeService.list?.() ?? [] };
                value = { ...value, snapshot: { ...value.snapshot, ...view } };
              }
              result = { ok: true, value };
            }
          } catch (error) {
            logRpcFailure(ctx, registeredMethod, error);
            result = failure('soulheart/internal', 'The state service could not complete this request.');
          }
          return Response.json({ type: 'server-response', rpcId: call.rpcId, result });
        },
      });
    } catch {
      return;
    }

    scope.effect(() => () => {
      disposed = true;
      void Promise.resolve(stop).then((dispose) => dispose?.()).catch(() => {});
    }, 'soulheart.rpc.connection');
  });
}
