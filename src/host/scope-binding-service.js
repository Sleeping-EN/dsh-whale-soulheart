/**
 * Trusted workspace/session binding (Q498).
 *
 * A user-confirmed selection is a durable locator, never a permission. It does
 * not authorize writes, model calls or messages, and it does not change any
 * service's preview, authorization or audit rules. The DSH 0.4 workspace
 * identity map (`workspace-bindings.json`) stays separate from the user's
 * selection (`workspace-selection.json`); both are revalidated against the
 * live Host registry before use.
 *
 * Workspace scope and optional session scope are independent. Workspace-only
 * modules resolve a confirmed workspace without a session; session-scoped
 * callers ask for `needSession: true`. Callers that hold previews must pass the
 * binding revision they previewed (`expectedRevision` / `verifyRevision`) and
 * refresh after a binding-changed result.
 */
import fs from 'node:fs';
import path from 'node:path';

const SELECTION_SCHEMA_VERSION = 1;
const MAX_SESSION_ID_LENGTH = 512;
const MAX_LABEL_LENGTH = 120;
const WORKSPACE_ID = /^ws_[a-f0-9]{32}$/;
const NATIVE_WORKSPACE_UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const FAILURE_MESSAGES = Object.freeze({
  'scope-unbound': 'No confirmed workspace binding exists. Detect or choose a registered workspace, then confirm it.',
  'scope-required': 'The request is missing a required workspace or session id for the confirmed scope.',
  'scope-stale': 'The confirmed binding no longer matches the Host registry. Re-detect and confirm a current selection.',
  'workspace-not-registered': 'The workspace id is not registered in the Host workspace registry.',
  'session-not-registered': 'The session id is not registered to this workspace.',
  'session-unavailable': 'The session is no longer available in the Host session store.',
  'binding-changed': 'The binding revision or confirmed scope changed. Refresh and confirm again.',
  'registry-unavailable': 'The Host workspace registry is unavailable.',
  'bindings-invalid': 'Stored binding state is invalid and will not be used until explicitly replaced.',
  'multiple-scopes': 'Multiple registered workspace/session scopes are valid. Choose one explicitly.',
  'selection-write-failed': 'The selection file could not be written; the active binding is unchanged.',
  'workspace-directory-unmatched': 'The Host default directory does not resolve to a registered workspace.',
  'workspace-reference-not-found': 'The native workspace UUID is not present in the verified Host workspace mapping. Choose a registered workspace or repair the mapping.',
  'workspace-reference-ambiguous': 'The native workspace UUID maps to more than one Soulheart workspace candidate. Choose one explicitly; nothing was selected.',
});

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeLabel(value, max = MAX_LABEL_LENGTH) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

function shortSuffix(value) {
  return typeof value === 'string' && value.length > 6 ? value.slice(-6) : (typeof value === 'string' ? value : '');
}

function looksLikePath(value) {
  return value.includes('/') || value.includes('\\') || /^[A-Za-z]:/.test(value) || path.isAbsolute(value);
}

function validateWorkspaceIdArg(value) {
  if (typeof value !== 'string' || value.length === 0) return { ok: false, reason: 'workspace-id-required' };
  if (value.length > 128 || value !== value.trim() || /[\s\u0000-\u001f\u007f]/.test(value)
    || looksLikePath(value) || !WORKSPACE_ID.test(value)) {
    return { ok: false, reason: 'workspace-id-invalid' };
  }
  return { ok: true, id: value };
}

function workspaceReferenceShape(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return { ok: false, failure: makeFailure('scope-required', 'workspace-id-required') };
  }
  if (WORKSPACE_ID.test(value)) return { ok: true, kind: 'internal-id' };
  if (NATIVE_WORKSPACE_UUID.test(value)) return { ok: true, kind: 'native-uuid' };
  return { ok: false, failure: makeFailure('scope-required', 'workspace-id-invalid') };
}

/**
 * Resolve an explicit workspace locator against already verified Host
 * candidates. A Soulheart ws_... id is canonical; a full native DSH UUID is
 * accepted only when it maps to exactly one trusted candidate. Workspace names,
 * paths and truncated ids are never used as hidden fallbacks.
 */
export function resolveWorkspaceReference(candidates, value) {
  const shape = workspaceReferenceShape(value);
  if (!shape.ok) return shape;
  const list = Array.isArray(candidates) ? candidates : [];
  if (shape.kind === 'internal-id') {
    const workspace = list.find((candidate) => candidate?.workspaceId === value) ?? null;
    if (!workspace) return { ok: false, failure: makeFailure('workspace-not-registered', 'workspace-not-registered') };
    return { ok: true, workspace, resolvedFrom: 'internal-id', requestedWorkspaceId: value,
      canonicalWorkspaceId: workspace.workspaceId };
  }
  const matches = list.filter((candidate) => typeof candidate?.registryId === 'string'
    && candidate.registryId.toLowerCase() === value.toLowerCase());
  if (matches.length === 0) {
    return { ok: false, failure: makeFailure('workspace-reference-not-found', 'native-uuid-not-mapped', {
      requestedWorkspaceId: value, nextActions: ['choose-workspace', 'redetect', 'repair-registry'],
    }) };
  }
  if (matches.length > 1) {
    return { ok: false, failure: makeFailure('workspace-reference-ambiguous', 'native-uuid-multiple-workspaces', {
      requestedWorkspaceId: value,
      candidates: matches.map((candidate) => ({ workspaceId: candidate.workspaceId, workspaceName: candidate.workspaceName,
        registryId: candidate.registryId ?? null })),
      nextActions: ['choose-workspace', 'redetect'],
    }) };
  }
  const workspace = matches[0];
  return { ok: true, workspace, resolvedFrom: 'native-uuid', requestedWorkspaceId: value,
    canonicalWorkspaceId: workspace.workspaceId };
}

function validateSessionIdArg(value) {
  if (typeof value !== 'string' || value.length === 0) return { ok: false, reason: 'session-id-required' };
  if (value.length > MAX_SESSION_ID_LENGTH || value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, reason: 'session-id-invalid' };
  }
  return { ok: true, id: value };
}

function validStoredWorkspaceId(value) {
  return typeof value === 'string' && WORKSPACE_ID.test(value);
}

function validStoredSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_SESSION_ID_LENGTH
    && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}

function stateWord(availability) {
  switch (availability) {
    case 'live': return 'live';
    case 'persisted': return 'saved';
    case 'missing': return 'missing';
    case 'unavailable': return 'unavailable';
    default: return 'liveness unknown';
  }
}

function directoryReason(defaults) {
  if (!isRecord(defaults)) return 'default-directory-unmatched';
  if (defaults.directoryState === 'unregistered') return 'default-directory-unregistered';
  if (defaults.directoryState === 'unresolved') return 'default-directory-unresolved';
  if (defaults.directoryState === 'registered') return 'default-directory-workspace-unmapped';
  return 'default-directory-unmatched';
}

function nextActionsFor(code, reason) {
  switch (code) {
    case 'scope-unbound': return ['redetect', 'choose-workspace', 'confirm-binding'];
    case 'scope-required':
      return reason === 'session-not-bound' || reason === 'session-id-required' || reason === 'session-id-invalid'
        ? ['choose-session', 'confirm-binding']
        : ['choose-workspace'];
    case 'scope-stale': return ['redetect', 'choose-workspace', 'choose-session', 'confirm-binding'];
    case 'workspace-not-registered': return ['redetect', 'choose-workspace'];
    case 'session-not-registered': return ['redetect', 'choose-session'];
    case 'session-unavailable': return ['redetect', 'choose-session', 'confirm-binding'];
    case 'binding-changed': return ['redetect', 'confirm-binding'];
    case 'registry-unavailable': return ['retry', 'repair-registry'];
    case 'bindings-invalid':
      return reason === 'workspace-bindings-invalid' ? ['repair-registry', 'retry'] : ['choose-workspace', 'confirm-binding'];
    case 'multiple-scopes': return ['redetect', 'choose-workspace', 'choose-session', 'confirm-binding'];
    case 'selection-write-failed': return ['retry'];
    case 'workspace-directory-unmatched': return ['register-workspace', 'choose-workspace', 'redetect'];
    case 'workspace-reference-not-found': return ['choose-workspace', 'redetect', 'repair-registry'];
    case 'workspace-reference-ambiguous': return ['choose-workspace', 'redetect'];
    default: return ['redetect'];
  }
}

function makeFailure(code, reason, extra = {}) {
  const { message, nextActions, ...rest } = extra;
  return {
    code,
    reason,
    message: typeof message === 'string' ? message : (FAILURE_MESSAGES[code] ?? 'The scope binding request failed.'),
    nextActions: Array.isArray(nextActions) ? [...nextActions] : nextActionsFor(code, reason),
    ...rest,
  };
}

export function createScopeBindingService(options = {}) {
  const workspaceAccess = options.workspaceAccess;
  if (!workspaceAccess || typeof workspaceAccess.list !== 'function'
    || typeof workspaceAccess.scopes !== 'function' || typeof workspaceAccess.inspect !== 'function') {
    throw new Error('createScopeBindingService requires workspaceAccess with list, scopes and inspect');
  }
  let selectionPath = null;
  if (typeof options.selectionPath === 'string' && options.selectionPath.trim().length > 0) {
    selectionPath = path.resolve(options.selectionPath);
  } else if (typeof options.changeHistoryDir === 'string' && options.changeHistoryDir.trim().length > 0) {
    selectionPath = path.join(path.resolve(options.changeHistoryDir), 'workspace-selection.json');
  }
  if (!selectionPath) {
    throw new Error('createScopeBindingService requires selectionPath or changeHistoryDir');
  }

  const sessionAccess = options.sessionAccess ?? null;
  const sessionMetadata = options.sessionMetadata ?? null;
  const sessionDirectory = options.sessionDirectory ?? null;
  const currentContext = options.currentContext ?? null;
  const clock = typeof options.now === 'function' ? options.now : () => Date.now();

  let selection = null;
  let selectionInvalid = false;
  let revision = 0;
  let lastObservedValidity = null;
  let acknowledgedContextSignature = null;
  let acknowledgedRevision = null;

  function nowMs() {
    try {
      const value = clock();
      return Number.isFinite(value) ? value : Date.now();
    } catch {
      return Date.now();
    }
  }

  function loadSelection() {
    if (!fs.existsSync(selectionPath)) return;
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(selectionPath, 'utf8'));
    } catch {
      selectionInvalid = true;
      return;
    }
    try {
      if (!isRecord(raw) || raw.schemaVersion !== SELECTION_SCHEMA_VERSION) throw new Error('schema');
      if (!Number.isInteger(raw.revision) || raw.revision < 0) throw new Error('revision');
      if (raw.workspaceId === null) {
        if (raw.sessionId !== undefined && raw.sessionId !== null) throw new Error('session');
        revision = raw.revision;
        return;
      }
      if (!validStoredWorkspaceId(raw.workspaceId) || raw.revision < 1) throw new Error('workspace');
      let sessionId = null;
      if (raw.sessionId !== undefined && raw.sessionId !== null) {
        if (!validStoredSessionId(raw.sessionId)) throw new Error('session');
        sessionId = raw.sessionId;
      }
      for (const key of ['workspaceNameHint', 'sessionNameHint']) {
        if (raw[key] !== undefined && raw[key] !== null && typeof raw[key] !== 'string') throw new Error('hint');
      }
      let confirmedAtUtcMs = null;
      if (raw.confirmedAtUtcMs !== undefined && raw.confirmedAtUtcMs !== null) {
        if (typeof raw.confirmedAtUtcMs !== 'number' || !Number.isFinite(raw.confirmedAtUtcMs) || raw.confirmedAtUtcMs < 0) {
          throw new Error('confirmedAtUtcMs');
        }
        confirmedAtUtcMs = raw.confirmedAtUtcMs;
      }
      selection = {
        workspaceId: raw.workspaceId,
        sessionId,
        workspaceNameHint: sanitizeLabel(raw.workspaceNameHint, 200),
        sessionNameHint: sanitizeLabel(raw.sessionNameHint, 200),
        confirmedAtUtcMs,
      };
      revision = raw.revision;
    } catch {
      selection = null;
      selectionInvalid = true;
      revision = 0;
    }
  }

  loadSelection();

  function selectionRecord(nextSelection, recordRevision) {
    if (!nextSelection) {
      return { schemaVersion: SELECTION_SCHEMA_VERSION, workspaceId: null, revision: recordRevision };
    }
    return {
      schemaVersion: SELECTION_SCHEMA_VERSION,
      workspaceId: nextSelection.workspaceId,
      ...(nextSelection.sessionId ? { sessionId: nextSelection.sessionId } : {}),
      ...(nextSelection.workspaceNameHint ? { workspaceNameHint: nextSelection.workspaceNameHint } : {}),
      ...(nextSelection.sessionNameHint ? { sessionNameHint: nextSelection.sessionNameHint } : {}),
      ...(Number.isFinite(nextSelection.confirmedAtUtcMs) ? { confirmedAtUtcMs: nextSelection.confirmedAtUtcMs } : {}),
      revision: recordRevision,
    };
  }

  function persistSelection(nextSelection, recordRevision) {
    let temp = null;
    try {
      fs.mkdirSync(path.dirname(selectionPath), { recursive: true });
      temp = `${selectionPath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(selectionRecord(nextSelection, recordRevision), null, 2) + '\n', 'utf8');
      fs.renameSync(temp, selectionPath);
      return true;
    } catch {
      if (temp) {
        try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      }
      return false;
    }
  }

  function bumpRevisionForStaleness() {
    const nextRevision = revision + 1;
    // Keep the old ids on disk: a stale selection is reported, never rebound.
    // If the file cannot be updated, the in-memory revision still invalidates
    // previews in this process; a later explicit confirm/unbind reports failure.
    persistSelection(selection, nextRevision);
    revision = nextRevision;
  }

  async function readSessionTitle(sessionId) {
    if (!sessionMetadata) return null;
    let value = null;
    try {
      if (typeof sessionMetadata === 'function') value = await sessionMetadata(sessionId);
      else if (typeof sessionMetadata.titleOf === 'function') value = await sessionMetadata.titleOf(sessionId);
      else if (typeof sessionMetadata.title === 'function') value = await sessionMetadata.title(sessionId);
      else if (typeof sessionMetadata.get === 'function') value = await sessionMetadata.get(sessionId);
    } catch {
      return null;
    }
    if (typeof value === 'string') return sanitizeLabel(value);
    if (isRecord(value)) return sanitizeLabel(value.customName ?? value.title ?? value.name ?? value.label ?? null);
    return null;
  }

  async function readSessionFacts(ids) {
    const unique = [...new Set(ids)];
    const facts = new Map();
    const capabilities = { sessionStore: false, sessionMetadata: false };
    for (const id of unique) {
      facts.set(id, {
        sessionId: id, availability: 'unknown', live: null, persisted: null,
        selectable: true, reason: null, metadataTitle: null,
      });
    }
    let listed = null;
    if (sessionAccess && typeof sessionAccess.listSessions === 'function') {
      try {
        const rows = await sessionAccess.listSessions();
        if (Array.isArray(rows)) {
          listed = new Map();
          for (const row of rows) {
            const id = typeof row?.id === 'string' && row.id.length > 0 ? row.id : null;
            if (!id) continue;
            listed.set(id, { live: row.live === true, persisted: row.persisted === true });
          }
          if (listed.size > 0) capabilities.sessionStore = true;
        } else {
          listed = 'failed';
        }
      } catch {
        listed = 'failed';
      }
    }
    const canCheck = Boolean(sessionAccess && typeof sessionAccess.isSessionValid === 'function');
    for (const id of unique) {
      const fact = facts.get(id);
      if (listed instanceof Map) {
        if (listed.has(id)) {
          const row = listed.get(id);
          fact.live = row.live;
          fact.persisted = row.persisted;
          if (row.live || row.persisted) {
            fact.availability = row.live ? 'live' : 'persisted';
            fact.selectable = true;
          } else {
            fact.availability = 'unavailable';
            fact.selectable = false;
            fact.reason = 'session-unavailable';
          }
          capabilities.sessionStore = true;
          continue;
        }
        if (!canCheck) {
          fact.availability = 'missing';
          fact.live = false;
          fact.persisted = false;
          fact.selectable = false;
          fact.reason = 'session-missing';
          capabilities.sessionStore = true;
          continue;
        }
      } else if (!canCheck) {
        if (listed === 'failed') {
          fact.selectable = false;
          fact.reason = 'session-check-failed';
        }
        // No session store at all: registry membership is all that exists, so
        // liveness stays explicitly `unknown` and the row remains selectable.
        continue;
      }
      let result = null;
      let threw = false;
      try {
        result = await sessionAccess.isSessionValid(id);
      } catch {
        threw = true;
      }
      if (threw || !isRecord(result)) {
        fact.availability = 'unknown';
        fact.selectable = false;
        fact.reason = 'session-check-failed';
        continue;
      }
      if (result.valid === true) {
        const via = result.via === 'live' ? 'live' : 'persisted';
        fact.availability = via;
        fact.live = via === 'live' ? true : (listed instanceof Map ? false : null);
        fact.persisted = via === 'persisted' ? true : (listed instanceof Map ? false : null);
        fact.selectable = true;
        capabilities.sessionStore = true;
      } else if (result.code === 'session-store-unavailable') {
        // The Host session store is not exposed. Do not turn an unavailable
        // session check into a synthetic "missing" or "live" result.
      } else if (result.code === 'session-check-failed') {
        fact.availability = 'unknown';
        fact.selectable = false;
        fact.reason = 'session-check-failed';
      } else if (result.code === 'session-missing') {
        fact.availability = 'missing';
        fact.live = false;
        fact.persisted = false;
        fact.selectable = false;
        fact.reason = 'session-missing';
        capabilities.sessionStore = true;
      } else {
        fact.availability = 'unavailable';
        fact.live = false;
        fact.persisted = false;
        fact.selectable = false;
        fact.reason = typeof result.code === 'string' && result.code.length > 0 ? result.code : 'session-unavailable';
        capabilities.sessionStore = true;
      }
    }
    for (const id of unique) {
      const title = await readSessionTitle(id);
      if (title) {
        facts.get(id).metadataTitle = title;
        capabilities.sessionMetadata = true;
      }
    }
    return { facts, capabilities };
  }

  async function readContext(candidates) {
    const base = {
      provided: Boolean(currentContext), available: false, valid: false, reason: 'not-provided', signature: null,
      workspaceId: null, sessionId: null, workspaceName: null, sessionName: null, sessionLabel: null,
      sessionAvailability: null, workspaceOnly: true,
    };
    if (!currentContext) return base;
    let raw = null;
    try {
      if (typeof currentContext === 'function') raw = await currentContext();
      else if (typeof currentContext.current === 'function') raw = await currentContext.current();
      else if (typeof currentContext.resolve === 'function') raw = await currentContext.resolve();
      else if (typeof currentContext.get === 'function') raw = await currentContext.get();
      else return { ...base, reason: 'adapter-invalid' };
    } catch {
      return { ...base, reason: 'adapter-failed' };
    }
    const invalid = (reason) => ({ ...base, available: true, reason });
    if (raw === null || raw === undefined) return invalid('context-missing');
    if (!isRecord(raw)) return invalid('context-invalid');
    if (raw.ok === false) return invalid(typeof raw.code === 'string' && raw.code.length > 0 ? raw.code : 'context-unavailable');
    const scope = isRecord(raw.scope) ? raw.scope : raw;
    let workspace = null;
    if (typeof scope.workspaceId === 'string' && scope.workspaceId.length > 0) {
      workspace = candidates.find((candidate) => candidate.workspaceId === scope.workspaceId) ?? null;
      if (!workspace) return invalid('workspace-not-registered');
    }
    if (typeof scope.registryId === 'string' && scope.registryId.length > 0) {
      const byRegistry = candidates.find((candidate) => candidate.registryId === scope.registryId) ?? null;
      if (!byRegistry) return invalid('workspace-not-registered');
      if (workspace && workspace.workspaceId !== byRegistry.workspaceId) return invalid('context-workspace-conflict');
      workspace = byRegistry;
    }
    if (!workspace) return invalid('workspace-missing');
    let sessionId = null;
    let sessionInfo = null;
    if (scope.sessionId !== undefined && scope.sessionId !== null) {
      const validated = validateSessionIdArg(scope.sessionId);
      if (!validated.ok) return invalid('session-id-invalid');
      sessionInfo = workspace.sessions.find((session) => session.sessionId === validated.id) ?? null;
      if (!sessionInfo) return invalid('session-not-registered');
      if (!sessionInfo.selectable) return invalid(sessionInfo.availability === 'missing' ? 'session-missing' : 'session-unavailable');
      sessionId = validated.id;
    }
    return {
      ...base,
      available: true,
      valid: true,
      reason: null,
      workspaceId: workspace.workspaceId,
      sessionId,
      workspaceName: workspace.workspaceName,
      workspaceOnly: !sessionId,
      sessionName: sessionInfo?.sessionName ?? null,
      sessionLabel: sessionInfo?.label ?? null,
      sessionAvailability: sessionInfo?.availability ?? null,
      signature: `${workspace.workspaceId}|${sessionId ?? ''}`,
    };
  }

  function inventoryFailure(inspection) {
    if (!isRecord(inspection) || !isRecord(inspection.registry)) {
      return makeFailure('registry-unavailable', 'workspace-inspection-unavailable', { nextActions: ['retry', 'repair-registry'] });
    }
    if (inspection.registry.available !== true) {
      const reason = typeof inspection.registry.reason === 'string' && inspection.registry.reason.length > 0
        ? inspection.registry.reason : 'registry-unavailable';
      return makeFailure('registry-unavailable', reason, { nextActions: ['retry', 'repair-registry'] });
    }
    if (inspection.bindings?.state === 'invalid') {
      return makeFailure('bindings-invalid', 'workspace-bindings-invalid', { kind: 'workspace-bindings' });
    }
    return null;
  }

  function inventoryWarnings(inspection) {
    const warnings = [];
    const defaults = inspection?.defaults;
    if (isRecord(defaults) && defaults.directoryUnmatched) {
      warnings.push({
        code: 'workspace-directory-unmatched',
        reason: directoryReason(defaults),
        message: FAILURE_MESSAGES['workspace-directory-unmatched'],
        nextActions: ['register-workspace', 'choose-workspace', 'redetect'],
        directoryState: defaults.directoryState,
      });
    }
    if (isRecord(defaults) && defaults.staleRememberedDefault) {
      warnings.push({
        code: 'workspace-default-stale',
        reason: 'remembered-default-does-not-match-default-directory',
        message: 'A remembered default workspace exists but is not trusted while the default directory does not map to it.',
        nextActions: ['redetect', 'choose-workspace', 'confirm-binding'],
        rememberedRegistryId: defaults.rememberedRegistryId,
      });
    }
    for (const duplicate of Array.isArray(inspection?.duplicateDirectories) ? inspection.duplicateDirectories : []) {
      warnings.push({
        code: 'workspace-directory-ambiguous',
        reason: 'duplicate-main-directory',
        message: 'Multiple DSH workspaces share a main directory; only the oldest mapped workspace is selectable.',
        nextActions: ['choose-workspace', 'repair-registry'],
        root: duplicate.root,
        registryIds: [...duplicate.registryIds],
      });
    }
    for (const workspace of Array.isArray(inspection?.workspaces) ? inspection.workspaces : []) {
      if (!workspace.issue || workspace.issue === 'workspace-directory-duplicate') continue;
      warnings.push({
        code: 'workspace-unavailable',
        reason: workspace.issue,
        message: 'A DSH workspace row could not be mapped to a trusted Soulheart workspace id.',
        nextActions: ['repair-registry', 'redetect'],
        registryId: workspace.registryId,
      });
    }
    return warnings;
  }

  function diagnosticsOf(inspection) {
    if (!isRecord(inspection)) return null;
    return {
      registry: isRecord(inspection.registry) ? { ...inspection.registry } : null,
      bindings: isRecord(inspection.bindings) ? { ...inspection.bindings } : null,
      defaults: isRecord(inspection.defaults) ? { ...inspection.defaults } : null,
      workspaces: (Array.isArray(inspection.workspaces) ? inspection.workspaces : []).map((workspace) => ({
        registryId: workspace.registryId,
        workspaceId: workspace.workspaceId,
        title: workspace.title,
        root: workspace.root,
        directory: workspace.directory,
        mapped: workspace.mapped === true,
        issue: workspace.issue ?? null,
        duplicateDirectory: workspace.duplicateDirectory === true,
        sessionCount: Array.isArray(workspace.sessionIds) ? workspace.sessionIds.length : 0,
      })),
      duplicateDirectories: (Array.isArray(inspection.duplicateDirectories) ? inspection.duplicateDirectories : []).map((item) => ({
        root: item.root,
        registryIds: [...item.registryIds],
      })),
    };
  }

  async function buildInventory() {
    let inspection = null;
    try {
      inspection = await workspaceAccess.inspect();
    } catch {
      inspection = null;
    }
    const catalogFailure = inventoryFailure(inspection);
    let listed = [];
    let pairs = [];
    if (!catalogFailure) {
      try {
        const value = await workspaceAccess.list();
        if (Array.isArray(value)) listed = value;
      } catch {
        listed = [];
      }
      try {
        const value = await workspaceAccess.scopes();
        if (Array.isArray(value)) pairs = value;
      } catch {
        pairs = [];
      }
    }
    const trustedListed = listed.filter((entry) => isRecord(entry)
      && typeof entry.id === 'string' && WORKSPACE_ID.test(entry.id)
      && typeof entry.root === 'string' && entry.root.length > 0);

    // Readable workspace names come from the Host registry title, then from
    // the root basename, then from a stable ordinal. Duplicate display names
    // receive a short suffix so two choices stay distinguishable.
    const nameCounts = new Map();
    const baseNames = trustedListed.map((entry, index) => {
      const title = sanitizeLabel(entry.title);
      const base = sanitizeLabel(path.basename(entry.root)) ?? `Workspace ${index + 1}`;
      const name = title ?? base;
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
      return { entry, name };
    });
    const workspaceNames = new Map();
    for (const { entry, name } of baseNames) {
      const suffix = shortSuffix(typeof entry.registryId === 'string' && entry.registryId.length > 0 ? entry.registryId : entry.id);
      workspaceNames.set(entry.id, (nameCounts.get(name) ?? 0) > 1 && suffix ? `${name} · ${suffix}` : name);
    }

    const sessionOrder = new Map();
    for (const pair of pairs) {
      if (!isRecord(pair) || typeof pair.workspaceId !== 'string' || typeof pair.sessionId !== 'string') continue;
      if (!workspaceNames.has(pair.workspaceId) || !validStoredSessionId(pair.sessionId)) continue;
      const list = sessionOrder.get(pair.workspaceId) ?? [];
      if (!list.includes(pair.sessionId)) list.push(pair.sessionId);
      sessionOrder.set(pair.workspaceId, list);
    }
    // Q660: merge live/persisted Host sessions by stable id. A session that is
    // verified online but missing from the registry's sessionIds list must not
    // disappear; membership is still only the Host-recorded workspace mapping.
    const directoryRows = [];
    if (sessionDirectory && typeof sessionDirectory.list === 'function') {
      try {
        const directory = await sessionDirectory.list({});
        if (directory?.ok && Array.isArray(directory.sessions)) {
          for (const row of directory.sessions) {
            if (!row || typeof row.sessionId !== 'string' || !validStoredSessionId(row.sessionId)) continue;
            if (typeof row.workspaceId !== 'string' || !workspaceNames.has(row.workspaceId)) continue;
            directoryRows.push(row);
            const list = sessionOrder.get(row.workspaceId) ?? [];
            if (!list.includes(row.sessionId)) list.push(row.sessionId);
            sessionOrder.set(row.workspaceId, list);
          }
        }
      } catch { /* fall back to registry-listed sessions only */ }
    }
    const directoryById = new Map(directoryRows.map((row) => [row.sessionId, row]));
    const allSessionIds = [];
    for (const list of sessionOrder.values()) allSessionIds.push(...list);
    const { facts, capabilities: sessionCapabilities } = await readSessionFacts(allSessionIds);

    const candidates = trustedListed.map((entry) => {
      const workspaceName = workspaceNames.get(entry.id);
      const sessionIds = sessionOrder.get(entry.id) ?? [];
      const sessions = sessionIds.map((sessionId, index) => {
        const fact = facts.get(sessionId) ?? {
          availability: 'unknown', live: null, persisted: null, selectable: true, reason: null, metadataTitle: null,
        };
        const directoryRow = directoryById.get(sessionId) ?? null;
        const ordinal = index + 1;
        const suffix = shortSuffix(sessionId);
        const generatedLabel = `${workspaceName} · Session ${ordinal} (${stateWord(fact.availability)}) · ${suffix}`;
        const preferredName = directoryRow?.customName ?? directoryRow?.hostTitle ?? fact.metadataTitle ?? null;
        const label = preferredName
          ? `${workspaceName} · ${preferredName} · ${suffix}`
          : generatedLabel;
        const failure = fact.selectable ? null : makeFailure(
          'session-unavailable',
          fact.reason ?? (fact.availability === 'missing' ? 'session-missing' : 'session-unavailable'),
          { nextActions: ['redetect', 'choose-session', 'confirm-binding'] },
        );
        return {
          sessionId,
          sessionName: preferredName,
          customName: directoryRow?.customName ?? null,
          hostTitle: directoryRow?.hostTitle ?? null,
          displayName: preferredName,
          nameSource: directoryRow?.nameSource ?? (fact.metadataTitle ? 'host-title' : 'short-id'),
          label,
          generatedLabel,
          ordinal,
          shortId: suffix,
          availability: fact.availability,
          live: fact.live,
          persisted: fact.persisted,
          membership: 'registry',
          selectable: fact.selectable,
          ...(failure ? { failure } : {}),
        };
      });
      return {
        workspaceId: entry.id,
        registryId: typeof entry.registryId === 'string' && entry.registryId.length > 0 ? entry.registryId : null,
        workspaceName,
        title: sanitizeLabel(entry.title),
        root: entry.root,
        sessions,
        sessionCount: sessions.length,
        selectable: true,
      };
    });

    const context = await readContext(candidates);
    return {
      inspection,
      catalogFailure,
      candidates,
      context,
      capabilities: {
        registry: !catalogFailure,
        sessionStore: sessionCapabilities.sessionStore,
        sessionMetadata: sessionCapabilities.sessionMetadata,
        currentSession: Boolean(context.valid),
      },
      warnings: inventoryWarnings(inspection),
      diagnostics: diagnosticsOf(inspection),
    };
  }

  function makeBinding(storedSelection, workspace, sessionInfo, flags) {
    const hint = storedSelection.sessionId ? storedSelection.sessionNameHint : null;
    return {
      workspaceId: storedSelection.workspaceId,
      workspaceName: workspace?.workspaceName ?? storedSelection.workspaceNameHint ?? storedSelection.workspaceId,
      root: workspace?.root ?? null,
      registryId: workspace?.registryId ?? null,
      workspaceValid: flags.workspaceValid === true,
      sessionId: storedSelection.sessionId ?? null,
      sessionBound: Boolean(storedSelection.sessionId),
      sessionName: sessionInfo?.sessionName ?? hint ?? null,
      sessionLabel: sessionInfo?.label ?? hint ?? null,
      sessionAvailability: sessionInfo?.availability ?? null,
      live: sessionInfo?.live ?? null,
      persisted: sessionInfo?.persisted ?? null,
      sessionValid: flags.sessionValid === true,
      contextMismatch: flags.contextMismatch === true,
      valid: flags.valid === true,
      confirmedAtUtcMs: storedSelection.confirmedAtUtcMs ?? null,
      source: 'user-confirmed',
    };
  }

  function evaluateStored(inventory) {
    if (selectionInvalid) {
      return {
        present: false, state: 'invalid', valid: false, workspaceValid: false, sessionValid: false,
        contextMismatch: false, contextAcknowledged: false,
        failure: makeFailure('bindings-invalid', 'selection-file-invalid', { kind: 'selection' }),
        binding: null, workspace: null, sessionInfo: null,
      };
    }
    if (!selection) {
      return {
        present: false, state: 'none', valid: false, workspaceValid: false, sessionValid: false,
        contextMismatch: false, contextAcknowledged: false, failure: null,
        binding: null, workspace: null, sessionInfo: null,
      };
    }
    const workspace = inventory.candidates.find((candidate) => candidate.workspaceId === selection.workspaceId) ?? null;
    const workspaceValid = Boolean(workspace);
    let sessionInfo = null;
    let sessionValid = true;
    let failure = null;
    if (!workspaceValid) {
      sessionValid = selection.sessionId ? false : true;
      failure = makeFailure('scope-stale', 'workspace-not-registered');
    } else if (selection.sessionId) {
      sessionInfo = workspace.sessions.find((session) => session.sessionId === selection.sessionId) ?? null;
      if (!sessionInfo) {
        sessionValid = false;
        failure = makeFailure('scope-stale', 'session-not-registered');
      } else if (!sessionInfo.selectable) {
        sessionValid = false;
        failure = makeFailure('session-unavailable', sessionInfo.failure?.reason ?? (sessionInfo.availability === 'missing' ? 'session-missing' : 'session-unavailable'));
      }
    }
    let contextMismatch = false;
    let contextAcknowledged = false;
    if (workspaceValid && sessionValid && inventory.context?.valid) {
      const storedSignature = `${selection.workspaceId}|${selection.sessionId ?? ''}`;
      if (inventory.context.signature !== storedSignature) {
        contextAcknowledged = acknowledgedRevision === revision
          && acknowledgedContextSignature === inventory.context.signature;
        if (!contextAcknowledged) {
          contextMismatch = true;
          failure = makeFailure('scope-stale', 'current-context-mismatch');
        }
      }
    }
    const valid = workspaceValid && sessionValid && !contextMismatch;
    return {
      present: true,
      state: valid ? 'bound' : 'stale',
      valid,
      workspaceValid,
      sessionValid,
      contextMismatch,
      contextAcknowledged,
      failure: valid ? null : failure,
      binding: makeBinding(selection, workspace, sessionInfo, { workspaceValid, sessionValid, contextMismatch, valid }),
      workspace,
      sessionInfo,
    };
  }

  function deriveChoices(candidates) {
    const choices = [];
    for (const workspace of candidates) {
      const selectableSessions = workspace.sessions.filter((session) => session.selectable);
      if (selectableSessions.length === 0) {
        choices.push({
          workspaceId: workspace.workspaceId,
          workspaceName: workspace.workspaceName,
          registryId: workspace.registryId,
          root: workspace.root,
          sessionId: null,
          sessionName: null,
          sessionLabel: null,
          sessionAvailability: null,
          workspaceOnly: true,
        });
        continue;
      }
      for (const session of selectableSessions) {
        choices.push({
          workspaceId: workspace.workspaceId,
          workspaceName: workspace.workspaceName,
          registryId: workspace.registryId,
          root: workspace.root,
          sessionId: session.sessionId,
          sessionName: session.sessionName ?? null,
          sessionLabel: session.label,
          sessionAvailability: session.availability,
          workspaceOnly: false,
        });
      }
    }
    return choices;
  }

  async function assess() {
    const inventory = await buildInventory();
    let stored;
    if (inventory.catalogFailure) {
      stored = {
        present: Boolean(selection), state: selectionInvalid ? 'invalid' : (selection ? 'unknown' : 'none'),
        valid: false, workspaceValid: false, sessionValid: false, contextMismatch: false, contextAcknowledged: false,
        failure: null, binding: null, workspace: null, sessionInfo: null,
      };
    } else {
      stored = evaluateStored(inventory);
    }
    if (!inventory.catalogFailure && !selectionInvalid && selection) {
      const valid = stored.valid;
      if (lastObservedValidity === null) {
        lastObservedValidity = valid;
        if (!valid) bumpRevisionForStaleness();
      } else if (lastObservedValidity === true && !valid) {
        lastObservedValidity = false;
        bumpRevisionForStaleness();
      } else {
        lastObservedValidity = valid;
      }
    } else if (!selection) {
      lastObservedValidity = null;
    }
    return {
      inventory,
      stored,
      choices: deriveChoices(inventory.candidates),
      revision,
    };
  }

  async function status() {
    const assessment = await assess();
    const { inventory, stored } = assessment;
    const common = {
      revision,
      candidates: inventory.candidates,
      warnings: inventory.warnings,
      diagnostics: inventory.diagnostics,
      capabilities: inventory.capabilities,
    };
    if (inventory.catalogFailure) {
      return {
        ok: false,
        status: inventory.catalogFailure.code === 'bindings-invalid' ? 'bindings-invalid' : 'registry-unavailable',
        binding: null,
        failure: inventory.catalogFailure,
        ...common,
      };
    }
    if (stored.state === 'invalid') {
      return { ok: false, status: 'bindings-invalid', binding: null, failure: stored.failure, ...common };
    }
    if (stored.present) {
      const warnings = [...inventory.warnings];
      if (stored.contextMismatch) {
        warnings.push({
          code: 'current-context-mismatch',
          reason: 'host-current-context-differs-from-binding',
          message: 'The Host current workspace/session differs from the confirmed binding. Re-detect and confirm.',
          nextActions: ['redetect', 'confirm-binding'],
        });
      }
      return {
        ok: stored.valid,
        status: stored.valid ? 'bound' : 'stale',
        binding: stored.binding,
        failure: stored.valid ? null : stored.failure,
        ...common,
        warnings,
      };
    }
    const choiceCount = assessment.choices.length;
    if (choiceCount === 0) {
      const failure = isRecord(inventory.diagnostics?.defaults) && inventory.diagnostics.defaults.directoryUnmatched
        ? makeFailure('workspace-directory-unmatched', directoryReason(inventory.diagnostics.defaults), { nextActions: ['register-workspace', 'redetect'] })
        : makeFailure('scope-unbound', 'no-registered-workspace', { nextActions: ['register-workspace', 'redetect'] });
      return { ok: false, status: 'unbound', binding: null, failure, ...common };
    }
    const failure = choiceCount === 1
      ? makeFailure('scope-unbound', 'confirmation-required', { nextActions: ['redetect', 'confirm-binding'] })
      : makeFailure('multiple-scopes', 'multiple-valid-scopes');
    return { ok: false, status: 'needs-selection', binding: null, failure, ...common };
  }

  async function listChoices() {
    const inventory = await buildInventory();
    return {
      ok: !inventory.catalogFailure,
      revision,
      choices: inventory.candidates,
      candidates: inventory.candidates,
      failure: inventory.catalogFailure,
      warnings: inventory.warnings,
      diagnostics: inventory.diagnostics,
      capabilities: inventory.capabilities,
    };
  }

  function publicStored(stored) {
    return {
      present: stored.present === true,
      state: stored.state,
      valid: stored.valid === true,
      failure: stored.failure ?? null,
    };
  }

  function suggestionFromBinding(stored) {
    const binding = stored.binding;
    return {
      workspaceId: binding.workspaceId,
      workspaceName: binding.workspaceName,
      registryId: binding.registryId,
      root: binding.root,
      sessionId: binding.sessionId,
      sessionName: binding.sessionName,
      sessionLabel: binding.sessionLabel,
      sessionAvailability: binding.sessionAvailability,
      workspaceOnly: !binding.sessionId,
      alreadyConfirmed: true,
      source: 'stored-selection',
    };
  }

  async function detect() {
    const assessment = await assess();
    const { inventory, stored } = assessment;
    const common = {
      confirmed: false,
      revision,
      candidates: inventory.candidates,
      choices: assessment.choices,
      stored: publicStored(stored),
      warnings: inventory.warnings,
      diagnostics: inventory.diagnostics,
      capabilities: inventory.capabilities,
    };
    if (inventory.catalogFailure) {
      return { ok: false, code: inventory.catalogFailure.code, source: null, suggestion: null, failure: inventory.catalogFailure, ...common };
    }
    let suggestion = null;
    let source = null;
    if (stored.valid) {
      suggestion = suggestionFromBinding(stored);
      source = 'stored-selection';
    } else if (inventory.context?.valid) {
      const candidate = inventory.candidates.find((item) => item.workspaceId === inventory.context.workspaceId) ?? null;
      const session = candidate?.sessions.find((item) => item.sessionId === inventory.context.sessionId) ?? null;
      suggestion = {
        workspaceId: inventory.context.workspaceId,
        workspaceName: candidate?.workspaceName ?? inventory.context.workspaceName,
        registryId: candidate?.registryId ?? null,
        root: candidate?.root ?? null,
        sessionId: inventory.context.sessionId,
        sessionName: session?.sessionName ?? null,
        sessionLabel: session?.label ?? null,
        sessionAvailability: session?.availability ?? null,
        workspaceOnly: !inventory.context.sessionId,
        alreadyConfirmed: false,
        source: 'current-context',
      };
      source = 'current-context';
    } else if (assessment.choices.length === 1) {
      suggestion = { ...assessment.choices[0], alreadyConfirmed: false, source: 'single-registered-scope' };
      source = 'single-registered-scope';
    }
    if (suggestion) {
      return { ok: true, code: null, source, suggestion, failure: null, ...common };
    }
    let failure;
    if (assessment.choices.length > 1) {
      failure = makeFailure('multiple-scopes', 'multiple-valid-scopes');
    } else if (inventory.diagnostics?.defaults?.directoryUnmatched) {
      failure = makeFailure('workspace-directory-unmatched', directoryReason(inventory.diagnostics.defaults), { nextActions: ['register-workspace', 'redetect'] });
    } else {
      failure = makeFailure('scope-unbound', 'no-registered-workspace', { nextActions: ['register-workspace', 'redetect'] });
    }
    return { ok: false, code: failure.code, source: null, suggestion: null, failure, ...common };
  }

  async function confirmSelection(input) {
    const assessment = await assess();
    if (assessment.inventory.catalogFailure) {
      return { ok: false, revision, code: assessment.inventory.catalogFailure.code, failure: assessment.inventory.catalogFailure };
    }
    if (!isRecord(input)) {
      const failure = makeFailure('scope-required', 'selection-required');
      return { ok: false, revision, code: failure.code, failure };
    }
    let sessionId = null;
    if (input.sessionId !== undefined && input.sessionId !== null) {
      const sessionValidation = validateSessionIdArg(input.sessionId);
      if (!sessionValidation.ok) {
        const failure = makeFailure('scope-required', sessionValidation.reason);
        return { ok: false, revision, code: failure.code, failure };
      }
      sessionId = sessionValidation.id;
    }
    const resolution = resolveWorkspaceReference(assessment.inventory.candidates, input.workspaceId);
    if (!resolution.ok) {
      return { ok: false, revision, code: resolution.failure.code, failure: resolution.failure };
    }
    const workspace = resolution.workspace;
    let session = null;
    if (sessionId) {
      session = workspace.sessions.find((item) => item.sessionId === sessionId) ?? null;
      if (!session) {
        const failure = makeFailure('session-not-registered', 'session-not-registered');
        return { ok: false, revision, code: failure.code, failure };
      }
      if (!session.selectable) {
        const failure = makeFailure('session-unavailable', session.failure?.reason ?? (session.availability === 'missing' ? 'session-missing' : 'session-unavailable'));
        return { ok: false, revision, code: failure.code, failure };
      }
    }
    const nextRevision = revision + 1;
    const nextSelection = {
      workspaceId: workspace.workspaceId,
      sessionId,
      workspaceNameHint: workspace.workspaceName,
      sessionNameHint: session?.label ?? null,
      confirmedAtUtcMs: nowMs(),
    };
    if (!persistSelection(nextSelection, nextRevision)) {
      const failure = makeFailure('selection-write-failed', 'selection-write-failed');
      return { ok: false, revision, code: failure.code, failure };
    }
    selection = nextSelection;
    selectionInvalid = false;
    revision = nextRevision;
    lastObservedValidity = true;
    const context = assessment.inventory.context;
    acknowledgedContextSignature = context?.valid ? context.signature : null;
    acknowledgedRevision = revision;
    const binding = makeBinding(selection, workspace, session, {
      workspaceValid: true, sessionValid: true, contextMismatch: false, valid: true,
    });
    return {
      ok: true,
      status: 'bound',
      revision,
      binding,
      changed: true,
      failure: null,
      resolvedFrom: resolution.resolvedFrom,
      requestedWorkspaceId: resolution.requestedWorkspaceId ?? null,
      candidates: assessment.inventory.candidates,
      warnings: assessment.inventory.warnings,
      diagnostics: assessment.inventory.diagnostics,
      capabilities: { ...assessment.inventory.capabilities, currentSession: Boolean(context?.valid) },
    };
  }

  /**
   * Resolve a pasted native DSH UUID or Soulheart ws_ id and show what it
   * means, without writing workspace-selection.json. The owner still uses the
   * normal explicit confirm flow with the returned canonical internal id.
   */
  async function resolveSelection(input) {
    const assessment = await assess();
    if (assessment.inventory.catalogFailure) {
      return { ok: false, revision, code: assessment.inventory.catalogFailure.code, failure: assessment.inventory.catalogFailure };
    }
    if (!isRecord(input)) {
      const failure = makeFailure('scope-required', 'selection-required');
      return { ok: false, revision, code: failure.code, failure };
    }
    const resolution = resolveWorkspaceReference(assessment.inventory.candidates, input.workspaceId);
    if (!resolution.ok) {
      return { ok: false, previewOnly: true, confirmed: false, persisted: false, revision,
        code: resolution.failure.code, failure: resolution.failure };
    }
    const workspace = resolution.workspace;
    let sessionId = null; let session = null;
    if (input.sessionId !== undefined && input.sessionId !== null && input.sessionId !== '') {
      const sessionValidation = validateSessionIdArg(input.sessionId);
      if (!sessionValidation.ok) {
        const failure = makeFailure('scope-required', sessionValidation.reason);
        return { ok: false, previewOnly: true, confirmed: false, persisted: false, revision, code: failure.code, failure };
      }
      sessionId = sessionValidation.id;
      session = workspace.sessions.find((item) => item.sessionId === sessionId) ?? null;
      if (!session) {
        const failure = makeFailure('session-not-registered', 'session-not-registered');
        return { ok: false, previewOnly: true, confirmed: false, persisted: false, revision, code: failure.code, failure };
      }
      if (!session.selectable) {
        const failure = makeFailure('session-unavailable',
          session.failure?.reason ?? (session.availability === 'missing' ? 'session-missing' : 'session-unavailable'));
        return { ok: false, previewOnly: true, confirmed: false, persisted: false, revision, code: failure.code, failure };
      }
    }
    return {
      ok: true, previewOnly: true, confirmed: false, persisted: false, requiresConfirmation: true, revision,
      requestedWorkspaceId: resolution.requestedWorkspaceId ?? null, resolvedFrom: resolution.resolvedFrom,
      workspace: { workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName,
        title: workspace.title ?? null, root: workspace.root, registryId: workspace.registryId ?? null },
      session: session ? { sessionId: session.sessionId, label: session.label ?? null,
        sessionName: session.sessionName ?? null, availability: session.availability ?? 'unknown' } : null,
      bindingPreview: { workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName,
        sessionId, sessionLabel: session?.label ?? null, sessionName: session?.sessionName ?? null,
        workspaceOnly: sessionId === null },
      failure: null,
      message: 'Resolved for preview only. Nothing was written; confirm the canonical binding through the normal selection flow.',
    };
  }

  async function unbind() {
    if (!selection && !selectionInvalid) {
      return { ok: true, changed: false, revision, status: 'unbound', binding: null, failure: null };
    }
    const nextRevision = revision + 1;
    if (!persistSelection(null, nextRevision)) {
      const failure = makeFailure('selection-write-failed', 'selection-write-failed');
      return { ok: false, changed: false, revision, code: failure.code, failure };
    }
    selection = null;
    selectionInvalid = false;
    revision = nextRevision;
    lastObservedValidity = null;
    acknowledgedContextSignature = null;
    acknowledgedRevision = null;
    return { ok: true, changed: true, revision, status: 'unbound', binding: null, failure: null };
  }

  async function activeBinding() {
    const assessment = await assess();
    if (assessment.inventory.catalogFailure) {
      return { ok: false, revision, binding: null, failure: assessment.inventory.catalogFailure };
    }
    const { stored } = assessment;
    if (stored.state === 'invalid') return { ok: false, revision, binding: null, failure: stored.failure };
    if (!stored.present) {
      return { ok: false, revision, binding: null, failure: makeFailure('scope-unbound', 'no-selection') };
    }
    return { ok: stored.valid, revision, binding: stored.binding, failure: stored.valid ? null : stored.failure };
  }

  async function activeWorkspaceBinding() {
    const assessment = await assess();
    if (assessment.inventory.catalogFailure) {
      return { ok: false, revision, workspace: null, binding: null, failure: assessment.inventory.catalogFailure };
    }
    const { stored } = assessment;
    if (stored.state === 'invalid') return { ok: false, revision, workspace: null, binding: null, failure: stored.failure };
    if (!stored.present) {
      return { ok: false, revision, workspace: null, binding: null, failure: makeFailure('scope-unbound', 'no-selection') };
    }
    if (!stored.workspaceValid) return { ok: false, revision, workspace: null, binding: stored.binding, failure: stored.failure };
    const workspace = stored.workspace;
    return {
      ok: true,
      revision,
      workspace: {
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.workspaceName,
        root: workspace.root,
        registryId: workspace.registryId,
      },
      binding: stored.binding,
      failure: null,
    };
  }

  function failureResult(failure, extra = {}) {
    return { ok: false, revision, code: failure.code, failure, ...extra };
  }

  async function verifyScope(scope, verifyOptions = {}) {
    const needSession = verifyOptions?.needSession === true;
    if (!isRecord(scope)) return failureResult(makeFailure('scope-required', 'scope-required'));
    const workspaceShape = workspaceReferenceShape(scope.workspaceId);
    if (!workspaceShape.ok) return failureResult(workspaceShape.failure);
    let requestedSessionId = null;
    if (scope.sessionId !== undefined && scope.sessionId !== null) {
      const sessionValidation = validateSessionIdArg(scope.sessionId);
      if (!sessionValidation.ok) return failureResult(makeFailure('scope-required', sessionValidation.reason));
      requestedSessionId = sessionValidation.id;
    }
    if (needSession && !requestedSessionId) return failureResult(makeFailure('scope-required', 'session-id-required'));

    const assessment = await assess();
    const { inventory, stored } = assessment;
    if (inventory.catalogFailure) return failureResult(inventory.catalogFailure);
    if (stored.state === 'invalid') return failureResult(stored.failure);
    const expected = verifyOptions?.expectedRevision;
    if (expected !== undefined && expected !== null && expected !== revision) {
      return failureResult(makeFailure('binding-changed', 'revision-mismatch'), { expectedRevision: expected, currentRevision: revision });
    }
    if (!stored.present) return failureResult(makeFailure('scope-unbound', 'no-selection'));
    if (!stored.workspaceValid) return failureResult(stored.failure, { binding: stored.binding });

    const resolution = resolveWorkspaceReference(inventory.candidates, scope.workspaceId);
    if (!resolution.ok) return failureResult(resolution.failure, { binding: stored.binding });
    const workspace = resolution.workspace;
    if (workspace.workspaceId !== selection.workspaceId) {
      return failureResult(makeFailure('binding-changed', 'workspace-mismatch'), { binding: stored.binding });
    }
    if (requestedSessionId !== null) {
      const member = workspace.sessions.find((session) => session.sessionId === requestedSessionId) ?? null;
      if (!member) return failureResult(makeFailure('session-not-registered', 'session-not-registered'));
    }
    if (!needSession) {
      if (requestedSessionId !== null && requestedSessionId !== (selection.sessionId ?? null)) {
        return failureResult(makeFailure('binding-changed', 'session-mismatch'), { binding: stored.binding });
      }
      return {
        ok: true,
        revision,
        verified: {
          scope: 'workspace',
          workspaceId: workspace.workspaceId,
          workspaceName: workspace.workspaceName,
          root: workspace.root,
          registryId: workspace.registryId,
          sessionId: null,
          needSession: false,
        },
        workspace: {
          workspaceId: workspace.workspaceId,
          workspaceName: workspace.workspaceName,
          root: workspace.root,
          registryId: workspace.registryId,
        },
        binding: stored.binding,
        failure: null,
        resolvedFrom: resolution.resolvedFrom,
        requestedWorkspaceId: resolution.requestedWorkspaceId ?? null,
      };
    }
    if (!selection.sessionId) return failureResult(makeFailure('scope-required', 'session-not-bound'), { binding: stored.binding });
    if (requestedSessionId !== selection.sessionId) {
      return failureResult(makeFailure('binding-changed', 'session-mismatch'), { binding: stored.binding });
    }
    if (!stored.sessionValid) return failureResult(stored.failure, { binding: stored.binding });
    if (stored.contextMismatch) {
      return failureResult(makeFailure('scope-stale', 'current-context-mismatch'), { binding: stored.binding });
    }
    const sessionInfo = workspace.sessions.find((session) => session.sessionId === selection.sessionId) ?? null;
    return {
      ok: true,
      revision,
      verified: {
        scope: 'workspace-session',
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.workspaceName,
        root: workspace.root,
        registryId: workspace.registryId,
        sessionId: selection.sessionId,
        sessionLabel: sessionInfo?.label ?? null,
        sessionAvailability: sessionInfo?.availability ?? 'unknown',
        sessionLiveness: sessionInfo?.availability === 'unknown' ? 'unknown' : 'known',
        needSession: true,
      },
      workspace: {
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.workspaceName,
        root: workspace.root,
        registryId: workspace.registryId,
      },
      binding: stored.binding,
      failure: null,
      resolvedFrom: resolution.resolvedFrom,
      requestedWorkspaceId: resolution.requestedWorkspaceId ?? null,
    };
  }

  /**
   * Verify an explicitly chosen target against the live Host registry without
   * consulting the global scope selection. View targets use this path so that
   * changing which fish the owner is looking at never changes the background
   * authorization target. This is a locator check only: it grants no business
   * permission and does not write workspace-selection.json.
   */
  function verifyTargetFromInventory(inventory, target, options = {}) {
    const needSession = options.needSession === true;
    if (!isRecord(target)) return failureResult(makeFailure('scope-required', 'scope-required'));
    let requestedSessionId = null;
    if (target.sessionId !== undefined && target.sessionId !== null && target.sessionId !== '') {
      const sessionValidation = validateSessionIdArg(target.sessionId);
      if (!sessionValidation.ok) return failureResult(makeFailure('scope-required', sessionValidation.reason));
      requestedSessionId = sessionValidation.id;
    }
    if (needSession && !requestedSessionId) return failureResult(makeFailure('scope-required', 'session-id-required'));
    if (inventory.catalogFailure) return failureResult(inventory.catalogFailure);
    const resolution = resolveWorkspaceReference(inventory.candidates, target.workspaceId);
    if (!resolution.ok) return failureResult(resolution.failure);
    const workspace = resolution.workspace;
    let sessionInfo = null;
    if (requestedSessionId !== null) {
      sessionInfo = workspace.sessions.find((session) => session.sessionId === requestedSessionId) ?? null;
      if (!sessionInfo) return failureResult(makeFailure('session-not-registered', 'session-not-registered'));
      if (!sessionInfo.selectable) {
        return failureResult(sessionInfo.failure ?? makeFailure(
          'session-unavailable',
          sessionInfo.availability === 'missing' ? 'session-missing' : 'session-unavailable',
        ));
      }
    }
    const workspaceView = {
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.workspaceName,
      root: workspace.root,
      registryId: workspace.registryId,
    };
    return {
      ok: true,
      revision,
      verified: {
        scope: requestedSessionId ? 'workspace-session' : 'workspace',
        ...workspaceView,
        sessionId: requestedSessionId,
        sessionLabel: sessionInfo?.label ?? null,
        sessionName: sessionInfo?.sessionName ?? null,
        sessionAvailability: sessionInfo?.availability ?? null,
        // Host sessions expose a title, not a reliable individual name. We
        // report the absence explicitly instead of deriving one from a label,
        // workspace name, directory or model-generated persona.
        reliableIndividualName: null,
        reliableNameSource: 'host-unavailable',
        needSession: Boolean(requestedSessionId),
      },
      workspace: workspaceView,
      binding: null,
      failure: null,
      resolvedFrom: resolution.resolvedFrom,
      requestedWorkspaceId: resolution.requestedWorkspaceId ?? null,
    };
  }

  async function verifyTarget(target, options = {}) {
    const inventory = await buildInventory();
    return verifyTargetFromInventory(inventory, target, options);
  }

  async function verifyTargets(targets) {
    const inventory = await buildInventory();
    if (inventory.catalogFailure) {
      return { ok: false, code: inventory.catalogFailure.code, failure: inventory.catalogFailure, results: [] };
    }
    const list = Array.isArray(targets) ? targets : [];
    return {
      ok: true,
      revision,
      results: list.map((target) => verifyTargetFromInventory(inventory, target, {})),
      warnings: inventory.warnings,
      capabilities: inventory.capabilities,
    };
  }

  function verifyRevision(expectedRevision) {
    if (Number.isInteger(expectedRevision) && expectedRevision === revision) {
      return { ok: true, revision, failure: null };
    }
    return {
      ok: false,
      revision,
      code: 'binding-changed',
      failure: makeFailure(
        'binding-changed',
        expectedRevision === undefined || expectedRevision === null ? 'revision-required' : 'revision-mismatch',
      ),
    };
  }

  // One operation at a time, so a read that notices a stale selection and a
  // concurrent confirm/unbind cannot overwrite each other's revision or file.
  let operationTail = Promise.resolve();
  function serialized(operation) {
    return (...args) => {
      const run = operationTail.then(() => operation(...args));
      operationTail = run.then(() => undefined, () => undefined);
      return run;
    };
  }
  const listChoicesSerialized = serialized(listChoices);

  return {
    status: serialized(status),
    listChoices: listChoicesSerialized,
    candidates: listChoicesSerialized,
    detect: serialized(detect),
    resolveSelection: serialized(resolveSelection),
    confirmSelection: serialized(confirmSelection),
    unbind: serialized(unbind),
    verifyScope: serialized(verifyScope),
    verifyTarget: serialized(verifyTarget),
    verifyTargets: serialized(verifyTargets),
    activeBinding: serialized(activeBinding),
    activeWorkspaceBinding: serialized(activeWorkspaceBinding),
    revision: () => revision,
    verifyRevision,
    selectionPath,
  };
}
