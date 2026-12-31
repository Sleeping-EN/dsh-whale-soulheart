/**
 * 4.14.0 G proactive contact — extension state, policy, preview, candidate
 * ledger, opportunities, read-only status, and Q492/Q499 contact controls.
 *
 * This is intentionally a separate state file (default g-contact.json) from
 * legacy g-proactive.json v1. Legacy local reminders and grants are never
 * rewritten or migrated. A contact opportunity is explicit: view/status never
 * send. The coordinator calls runOpportunity/submitCandidate, and the only
 * send path is the selected channel adapter.
 *
 * Q500/Q502 contract order:
 *   preflight system/scope/source checks
 *   -> hidden decision provider or deterministic rule decision
 *   -> content (static/user template or hidden content provider)
 *   -> G final gate
 *   -> candidate ledger -> channel adapter.
 * A rest/defer/keep-thought/abandon/invalid decision never creates a candidate
 * or calls a channel adapter.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  G_CONTACT_CONTENT_SOURCES, G_CONTACT_CONTENT_MAX_LENGTH,
  decideByRules, parseContactDecisionOutput, validateContactContent,
} from '../core/g-contact-decision.js';
import {
  G_CONTACT_CONTROL_ACTIONS, normalizeContactControlForm, parseContactControl,
} from '../core/g-contact-control.js';
import {
  gAllowedWindowText, gPeriodKeys, nextGPeriodBoundary, quietStateAt,
} from '../core/g-proactive.js';
import {
  formatLocalDateTime, isValidTimeZone, localDateOf,
} from '../core/rhythm-window.js';
import {
  G_CONTACT_CHANNEL_DSH, G_CONTACT_CHANNEL_LOCAL, SOULHEART_PROACTIVE_SOURCE_KIND,
  createGChannelRegistry,
} from './g-channel-adapters.js';

export const G_CONTACT_STATE_SCHEMA_VERSION = 1;
// R1 owner-aware Host state uses v2; older builds fail closed on the marker.
const G_CONTACT_STATE_STORAGE_VERSION = 2;
export const G_CONTACT_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const G_CONTACT_SOURCE_POLICY_KEYS = Object.freeze(['greeting', 'jLearning', 'bDreams', 'cAgentState', 'hMemory']);
export const G_CONTACT_DEFAULT_MAX_ATTEMPTS = 2;

/**
 * Canonical non-task source names. B/C/H/J source adapters are injected by
 * the Host; this module does not scan or read those stores itself.
 */
export const G_CONTACT_SOURCE_ALIASES = Object.freeze({
  greeting: 'greeting', template: 'greeting', 'greeting-template': 'greeting',
  'autonomous-greeting': 'greeting',
  jshare: 'j-learning-share', 'j-sharing-note': 'j-learning-share', 'j-learning-share': 'j-learning-share', 'j-learning': 'j-learning-share',
  bdreams: 'b-simulated-dream', 'b-simulated-dream': 'b-simulated-dream', 'b-dream': 'b-simulated-dream',
  cagentstate: 'c-agent-state', 'c-agent-state': 'c-agent-state', 'c-state': 'c-agent-state',
  hmemory: 'h-memory', 'h-memory': 'h-memory', 'h-recall': 'h-memory',
});

const SOURCE_POLICY_KEY = Object.freeze({
  greeting: 'greeting',
  'j-learning-share': 'jLearning',
  'b-simulated-dream': 'bDreams',
  'c-agent-state': 'cAgentState',
  'h-memory': 'hMemory',
});

const USAGE_STATUSES = new Set(['delivered', 'submitted', 'unknown', 'stored-local']);
const TERMINAL_CANDIDATE_STATUSES = new Set(['delivered', 'failed', 'unknown', 'cancelled', 'stored-local', 'expired', 'abandoned']);
const QUIET_MODES = new Set(['none', 'absolute', 'conditional', 'flexible']);
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TEMPLATE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const MODEL_LABEL = 'model';

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

function token() {
  return crypto.randomBytes(24).toString('base64url');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function shortHash(...parts) {
  return sha256(JSON.stringify(parts)).slice(0, 24);
}

export function canonicalContactSource(source) {
  if (typeof source !== 'string') return null;
  const key = source.trim().toLowerCase();
  return G_CONTACT_SOURCE_ALIASES[key] ?? null;
}

export function contactSourcePolicyKey(canonicalSource) {
  return SOURCE_POLICY_KEY[canonicalSource] ?? null;
}

export function contactScopeKey(scope) {
  if (!isRecord(scope)) return null;
  const workspaceId = nonEmpty(scope.workspaceId);
  const sessionId = nonEmpty(scope.sessionId);
  const contextAudience = nonEmpty(scope.contextAudience);
  if (!workspaceId || !sessionId || !contextAudience) return null;
  return `gsc_${crypto.createHash('sha256').update(JSON.stringify([workspaceId, sessionId, contextAudience])).digest('hex').slice(0, 24)}`;
}

function normalizeScope(scope) {
  if (!isRecord(scope)) return null;
  const workspaceId = nonEmpty(scope.workspaceId);
  const sessionId = nonEmpty(scope.sessionId);
  const contextAudience = nonEmpty(scope.contextAudience);
  if (!workspaceId || !sessionId || !contextAudience) return null;
  const hostWorkspaceId = nonEmpty(scope.hostWorkspaceId ?? scope.registryWorkspaceId);
  return {
    workspaceId, sessionId, contextAudience,
    ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
    ...(nonEmpty(scope.workspaceName) ? { workspaceName: nonEmpty(scope.workspaceName) } : {}),
    ...(nonEmpty(scope.sessionName) ? { sessionName: nonEmpty(scope.sessionName) } : {}),
  };
}

function sameScope(a, b) {
  return Boolean(a && b) && a.workspaceId === b.workspaceId && a.sessionId === b.sessionId
    && a.contextAudience === b.contextAudience
    && (!a.hostWorkspaceId || !b.hostWorkspaceId || a.hostWorkspaceId === b.hostWorkspaceId);
}

function emptyState() {
  return {
    schemaVersion: G_CONTACT_STATE_SCHEMA_VERSION,
    revision: 0,
    policies: {},
    candidates: [],
    localReminders: [],
    decisions: [],
    usage: {},
  };
}

function defaultSources() {
  return { greeting: false, jLearning: false, bDreams: false, cAgentState: false, hMemory: false };
}

function defaultAuthorization() {
  return { status: 'off', version: 0, appliedAtUtcMs: null, updatedAtUtcMs: null };
}

function cleanTimeZone(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const zone = raw.trim();
  return isValidTimeZone(zone) ? zone : null;
}

function normalizeWindow(raw) {
  if (!isRecord(raw) || typeof raw.start !== 'string' || typeof raw.end !== 'string') return null;
  if (!CLOCK.test(raw.start) || !CLOCK.test(raw.end)) return null;
  return { start: raw.start, end: raw.end };
}

function normalizePolicyDraft(scope, input = {}) {
  const normalizedScope = normalizeScope(scope);
  if (!normalizedScope) return fail('scope-required');
  if (!isRecord(input)) return fail('invalid-contact-policy');
  if (input.schemaVersion !== undefined && input.schemaVersion !== G_CONTACT_STATE_SCHEMA_VERSION) {
    return fail('unsupported-contact-policy');
  }
  const allowedFields = new Set([
    'schemaVersion', 'workspaceId', 'sessionId', 'contextAudience', 'hostWorkspaceId', 'registryWorkspaceId',
    'channel', 'sources', 'templates', 'timeZone', 'quiet', 'limits', 'model', 'candidateTtlMs',
  ]);
  for (const key of Object.keys(input)) {
    if (!allowedFields.has(key)) return fail('invalid-contact-policy-field', { field: key });
  }
  for (const field of ['workspaceId', 'sessionId', 'contextAudience']) {
    if (input[field] !== undefined && input[field] !== normalizedScope[field]) return fail('target-scope-mismatch');
  }
  const inputHostWorkspaceId = nonEmpty(input.hostWorkspaceId ?? input.registryWorkspaceId);
  if (normalizedScope.hostWorkspaceId && inputHostWorkspaceId && normalizedScope.hostWorkspaceId !== inputHostWorkspaceId) {
    return fail('target-scope-mismatch');
  }
  const hostWorkspaceId = inputHostWorkspaceId ?? normalizedScope.hostWorkspaceId ?? null;
  const channel = input.channel ?? G_CONTACT_CHANNEL_LOCAL;
  if (![G_CONTACT_CHANNEL_LOCAL, G_CONTACT_CHANNEL_DSH].includes(channel)) return fail('invalid-contact-channel');
  const timeZone = cleanTimeZone(input.timeZone ?? 'UTC');
  if (!timeZone) return fail('invalid-time-zone');

  const rawSources = input.sources ?? {};
  if (!isRecord(rawSources)) return fail('invalid-contact-sources');
  const sources = defaultSources();
  for (const [key, value] of Object.entries(rawSources)) {
    if (!G_CONTACT_SOURCE_POLICY_KEYS.includes(key)) return fail('invalid-contact-source', { source: key });
    if (typeof value !== 'boolean') return fail('invalid-contact-source', { source: key });
    sources[key] = value;
  }

  const rawTemplates = input.templates ?? [];
  if (!Array.isArray(rawTemplates) || rawTemplates.length > 20) return fail('invalid-contact-templates');
  const templates = [];
  const templateIds = new Set();
  for (const raw of rawTemplates) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !TEMPLATE_ID.test(raw.id) || templateIds.has(raw.id)) {
      return fail('invalid-contact-template');
    }
    const textCheck = validateContactContent(raw.text);
    if (!textCheck.ok) return fail('invalid-contact-template', { detail: textCheck.code });
    const label = raw.label ?? raw.contentSource ?? 'user-template';
    if (!['static-template', 'user-template'].includes(label)) return fail('invalid-contact-template-label');
    templates.push({ id: raw.id, text: textCheck.text, label });
    templateIds.add(raw.id);
  }

  const rawQuiet = input.quiet ?? { mode: 'none', windows: [], exceptions: [] };
  if (!isRecord(rawQuiet)) return fail('invalid-contact-quiet');
  const quietMode = rawQuiet.mode ?? 'none';
  if (!QUIET_MODES.has(quietMode)) return fail('invalid-contact-quiet');
  const rawWindows = rawQuiet.windows ?? [];
  if (!Array.isArray(rawWindows) || rawWindows.length > 12) return fail('invalid-contact-quiet-window');
  const windows = [];
  for (const raw of rawWindows) {
    const window = normalizeWindow(raw);
    if (!window) return fail('invalid-contact-quiet-window');
    if (!windows.some((item) => item.start === window.start && item.end === window.end)) windows.push(window);
  }
  if (quietMode !== 'none' && windows.length === 0) return fail('quiet-window-required');
  if (quietMode === 'none' && windows.length > 0) return fail('quiet-window-without-mode');
  const rawExceptions = rawQuiet.exceptions ?? [];
  if (!Array.isArray(rawExceptions) || rawExceptions.length > 20) return fail('invalid-contact-quiet-exceptions');
  const exceptions = [];
  for (const value of rawExceptions) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) return fail('invalid-contact-quiet-exceptions');
    if (!exceptions.includes(value.trim())) exceptions.push(value.trim());
  }
  const quiet = {
    mode: quietMode, windows,
    exceptions: quietMode === 'conditional' || quietMode === 'flexible' ? exceptions : [],
  };

  const rawLimits = input.limits ?? {};
  if (!isRecord(rawLimits)) return fail('invalid-contact-limits');
  const daily = rawLimits.daily === undefined ? null : rawLimits.daily;
  const weekly = rawLimits.weekly === undefined ? null : rawLimits.weekly;
  for (const [name, value] of [['daily', daily], ['weekly', weekly]]) {
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 100000)) return fail(`invalid-contact-${name}-limit`);
  }
  const minIntervalMs = rawLimits.minIntervalMs ?? 0;
  if (!Number.isInteger(minIntervalMs) || minIntervalMs < 0 || minIntervalMs > 31 * 24 * 60 * 60 * 1000) {
    return fail('invalid-contact-min-interval');
  }

  const rawModel = input.model ?? {};
  if (!isRecord(rawModel)) return fail('invalid-contact-model');
  const modelEnabled = rawModel.enabled === true;
  const timeoutMs = rawModel.timeoutMs ?? 5000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120000) return fail('invalid-contact-model-timeout');
  let maxCallsPerDay = rawModel.maxCallsPerDay ?? null;
  let maxTokensPerDay = rawModel.maxTokensPerDay ?? null;
  let maxCostMicrosPerDay = rawModel.maxCostMicrosPerDay ?? null;
  if (modelEnabled) {
    if (!Number.isInteger(maxCallsPerDay) || maxCallsPerDay < 1 || maxCallsPerDay > 1000) return fail('invalid-contact-model-calls');
    for (const [name, value] of [['tokens', maxTokensPerDay], ['cost', maxCostMicrosPerDay]]) {
      if (value !== null && (!Number.isInteger(value) || value < 0 || value > 1_000_000_000_000)) return fail(`invalid-contact-model-${name}`);
    }
  } else {
    maxCallsPerDay = null; maxTokensPerDay = null; maxCostMicrosPerDay = null;
  }

  const candidateTtlMs = input.candidateTtlMs ?? 10 * 60 * 1000;
  if (!Number.isInteger(candidateTtlMs) || candidateTtlMs < 1000 || candidateTtlMs > 24 * 60 * 60 * 1000) {
    return fail('invalid-contact-candidate-ttl');
  }
  if (channel === G_CONTACT_CHANNEL_DSH && !hostWorkspaceId) {
    // Keep this as an explicit advisory warning, not a hard validation error:
    // a Host may map registry ids in its channel adapter/scope verifier. A
    // real native target must still carry the DSH workspace id at send time.
  }
  return {
    ok: true,
    policy: {
      schemaVersion: G_CONTACT_STATE_SCHEMA_VERSION,
      workspaceId: normalizedScope.workspaceId, sessionId: normalizedScope.sessionId,
      contextAudience: normalizedScope.contextAudience,
      ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
      channel, sources, templates, timeZone, quiet,
      limits: { daily, weekly, minIntervalMs },
      model: { enabled: modelEnabled, maxCallsPerDay, maxTokensPerDay, maxCostMicrosPerDay, timeoutMs },
      candidateTtlMs,
    },
  };
}

function validStoredPolicy(raw, key) {
  if (!isRecord(raw) || raw.schemaVersion !== G_CONTACT_STATE_SCHEMA_VERSION) return false;
  const scope = {
    workspaceId: raw.workspaceId, sessionId: raw.sessionId, contextAudience: raw.contextAudience,
    ...(raw.hostWorkspaceId ? { hostWorkspaceId: raw.hostWorkspaceId } : {}),
  };
  const checked = normalizePolicyDraft(scope, {
    workspaceId: raw.workspaceId, sessionId: raw.sessionId, contextAudience: raw.contextAudience,
    ...(raw.hostWorkspaceId ? { hostWorkspaceId: raw.hostWorkspaceId } : {}),
    channel: raw.channel, sources: raw.sources, templates: raw.templates, timeZone: raw.timeZone,
    quiet: raw.quiet, limits: raw.limits, model: raw.model, candidateTtlMs: raw.candidateTtlMs,
  });
  if (!checked.ok || contactScopeKey(scope) !== key) return false;
  const auth = raw.authorization;
  if (!isRecord(auth) || !['off', 'active', 'paused', 'stopped'].includes(auth.status)
    || !Number.isInteger(auth.version) || auth.version < 0) return false;
  // R1-04: the optional fish owner and channel generation stored with the
  // policy. Legacy policies without an owner stay readable (for review and
  // reauthorization) but never execute while an owner resolver is enabled.
  if (raw.owner !== undefined && raw.owner !== null) {
    if (!isRecord(raw.owner) || !nonEmpty(raw.owner.ownerId)) return false;
    if (raw.owner.channelRevision !== undefined && raw.owner.channelRevision !== null
      && !Number.isInteger(raw.owner.channelRevision)) return false;
  }
  if (raw.temporaryPause !== undefined && raw.temporaryPause !== null) {
    if (!isRecord(raw.temporaryPause) || !Number.isFinite(raw.temporaryPause.untilUtcMs)
      || !cleanTimeZone(raw.temporaryPause.timeZone)) return false;
  }
  return true;
}

function validState(raw) {
  if (!isRecord(raw) || (raw.schemaVersion !== G_CONTACT_STATE_SCHEMA_VERSION
    && raw.schemaVersion !== G_CONTACT_STATE_STORAGE_VERSION)
    || !Number.isInteger(raw.revision) || raw.revision < 0) return false;
  if (!isRecord(raw.policies) || !Array.isArray(raw.candidates) || !Array.isArray(raw.localReminders)
    || !Array.isArray(raw.decisions) || !isRecord(raw.usage)) return false;
  for (const [key, policy] of Object.entries(raw.policies)) if (!validStoredPolicy(policy, key)) return false;
  for (const candidate of raw.candidates) {
    if (!isRecord(candidate) || !nonEmpty(candidate.id) || !nonEmpty(candidate.scopeKey) || !nonEmpty(candidate.status)
      || !Array.isArray(candidate.attempts)) return false;
  }
  return true;
}

function providerInfo(provider, method) {
  if (!provider) return { available: false, code: 'model-unavailable' };
  const fn = typeof provider === 'function' ? provider : provider[method];
  if (typeof fn !== 'function') return { available: false, code: 'model-unavailable' };
  if (provider.hiddenOutput !== true) return { available: false, code: 'model-not-hidden' };
  if (provider.available === false) return { available: false, code: 'model-unavailable' };
  if (provider.available && typeof provider.available === 'function') {
    try { if (provider.available() === false) return { available: false, code: 'model-unavailable' }; } catch { return { available: false, code: 'model-unavailable' }; }
  }
  return { available: true, fn };
}

function providerEnvelope(raw) {
  let output = raw;
  let usageRaw = null;
  if (isRecord(raw) && Object.prototype.hasOwnProperty.call(raw, 'output')) {
    output = raw.output;
    usageRaw = raw.usage ?? null;
  } else if (isRecord(raw) && Object.prototype.hasOwnProperty.call(raw, 'usage')) {
    const { usage, ...rest } = raw;
    output = rest;
    usageRaw = usage;
  }
  const known = isRecord(usageRaw) && Number.isFinite(usageRaw.tokens) && usageRaw.tokens >= 0
    && Number.isFinite(usageRaw.costMicros) && usageRaw.costMicros >= 0;
  return {
    output,
    usageKnown: known,
    usage: known ? { tokens: Math.floor(usageRaw.tokens), costMicros: Math.floor(usageRaw.costMicros) } : null,
  };
}

function providerTextValue(raw) {
  if (typeof raw === 'string') return { ok: true, text: raw, usageKnown: false, usage: null };
  if (!isRecord(raw)) return { ok: false, code: 'content-provider-invalid' };
  if (Object.prototype.hasOwnProperty.call(raw, 'output')) {
    const env = providerEnvelope(raw);
    return typeof env.output === 'string'
      ? { ok: true, text: env.output, usageKnown: env.usageKnown, usage: env.usage }
      : { ok: false, code: 'content-provider-invalid' };
  }
  if (typeof raw.text === 'string') {
    const env = providerEnvelope(raw);
    return { ok: true, text: raw.text, usageKnown: env.usageKnown, usage: env.usage };
  }
  return { ok: false, code: 'content-provider-invalid' };
}

async function invokeHiddenProvider(fn, context, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    const value = await Promise.race([
      Promise.resolve().then(() => fn({ ...context, signal: controller.signal, timeoutMs })),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          try { controller.abort(); } catch { /* ignore */ }
          reject(Object.assign(new Error('hidden-provider-timeout'), { code: 'model-timeout' }));
        }, timeoutMs);
      }),
    ]);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, code: error?.code === 'model-timeout' ? 'model-timeout' : 'model-error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Create the proactive contact extension service.
 *
 * @param {object} options
 * @param {string} options.statePath required g-contact.json path
 * @param {() => number} [options.now]
 * @param {object} [options.channelRegistry] from createGChannelRegistry
 * @param {Function} options.verifyScope async (scope) => { ok, bindingRevision?, code? }
 * @param {Function} [options.describeScope] async (scope) => { workspaceName?, sessionName? }
 * @param {object} [options.sourceAdapters] { canonicalSource: {preview, verify, reject} }
 * @param {object|Function} [options.decisionProvider] hiddenOutput:true + decide()
 * @param {object|Function} [options.contentProvider] hiddenOutput:true + generate()
 * @param {number} [options.maxAttempts]
 * @param {Function} [options.onContactStopped] optional late Host wiring hook; no permissions granted here
 */
export function createGContactService({
  statePath, now = () => Date.now(),
  channelRegistry = null,
  verifyScope = null, describeScope = null,
  sourceAdapters = {}, decisionProvider = null, contentProvider = null,
  ordinaryArbiter = null,
  resolveOwner = null,
  maxAttempts = G_CONTACT_DEFAULT_MAX_ATTEMPTS,
  previewTtlMs = G_CONTACT_PREVIEW_TTL_MS,
  onContactStopped = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createGContactService requires statePath');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) throw new Error('maxAttempts must be 1..5');
  const absolute = path.resolve(statePath);
  const registry = channelRegistry ?? createGChannelRegistry({});
  const previews = new Map();
  const ownerEnforced = typeof resolveOwner === 'function';
  let state = emptyState();
  let loadError = null;
  let recovered = false;
  let disposed = false;
  let tail = Promise.resolve();
  const runtime = {
    inflight: new Map(), // attemptId -> { controller, scopeKey, candidateId }
    controlPending: new Set(),
  };

  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid state');
      state = { ...emptyState(), ...raw };
      const nowMs = Number(now());
      for (const candidate of state.candidates) {
        const attempts = Array.isArray(candidate.attempts) ? candidate.attempts : [];
        const dispatching = attempts.filter((a) => a?.status === 'dispatching');
        if (dispatching.length > 0) {
          for (const attempt of dispatching) {
            attempt.status = 'unknown';
            attempt.result = 'unknown';
            attempt.reason = 'process-restarted-while-dispatching';
            attempt.recoveredAtUtcMs = nowMs;
          }
          candidate.status = 'unknown';
          candidate.reason = 'process-restarted-while-dispatching';
          candidate.reasonClass = 'delivery';
          candidate.recoveredAtUtcMs = nowMs;
          recovered = true;
        } else if (candidate.status === 'submitted') {
          candidate.status = 'unknown';
          candidate.reason = 'process-restarted-before-durable-receipt';
          candidate.reasonClass = 'delivery';
          candidate.recoveredAtUtcMs = nowMs;
          if (attempts.length > 0) {
            attempts[attempts.length - 1].status = 'unknown';
            attempts[attempts.length - 1].result = 'unknown';
            attempts[attempts.length - 1].reason = 'process-restarted-before-durable-receipt';
          }
          recovered = true;
        } else if (candidate.status === 'pending' && attempts.some((a) => a?.status === 'failed')) {
          candidate.status = 'failed';
          candidate.reason = 'process-restarted-before-retry';
          candidate.reasonClass = 'delivery';
          candidate.recoveredAtUtcMs = nowMs;
          recovered = true;
        }
      }
    }
  } catch { loadError = 'g-contact-state-invalid'; }

  function stateForDisk() {
    if (!fs.existsSync(absolute)) return { exists: false, revision: null };
    try {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      return { exists: true, revision: Number.isInteger(raw?.revision) ? raw.revision : null };
    } catch { return { exists: true, revision: null }; }
  }

  function stateError(code, message) {
    const error = new Error(message ?? code);
    error.gCode = code;
    return error;
  }

  function persist(next) {
    if (disposed) throw stateError('g-contact-disposed');
    const disk = stateForDisk();
    const changed = disk.exists ? disk.revision !== state.revision : state.revision !== 0;
    if (changed) throw stateError('g-contact-state-changed');
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const stored = ownerEnforced ? { ...next, schemaVersion: G_CONTACT_STATE_STORAGE_VERSION } : next;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(stored, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
    state = stored;
  }

  function invalid() {
    if (disposed) return fail('g-contact-disposed');
    if (loadError) return fail(loadError);
    return null;
  }

  function ownerFromResolved(resolved) {
    if (!resolved || resolved.ok !== true) return null;
    const ownerId = nonEmpty(resolved.individualId) ?? nonEmpty(resolved.ownerId);
    if (!ownerId) return null;
    return {
      ownerId,
      ...(nonEmpty(resolved.channelKey) ? { channelKey: nonEmpty(resolved.channelKey) } : {}),
      ...(resolved.channelId !== undefined ? { channelId: resolved.channelId ?? null } : {}),
      channelRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
    };
  }
  function sameOwner(stored, current) {
    if (!stored || !current || !nonEmpty(stored.ownerId) || stored.ownerId !== current.ownerId) return false;
    if (Number.isInteger(stored.channelRevision)) {
      if (!Number.isInteger(current.channelRevision)) return false;
      if (stored.channelRevision !== current.channelRevision) return false;
    }
    return true;
  }
  async function resolveCurrentOwner(scope) {
    if (!ownerEnforced) return { ok: true, enforced: false, owner: null };
    try {
      const resolved = await resolveOwner({
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      });
      if (!resolved || resolved.ok !== true) {
        return { ok: false, enforced: true, owner: null, code: nonEmpty(resolved?.code) ?? 'owner-unresolved' };
      }
      if (nonEmpty(resolved.workspaceId) && resolved.workspaceId !== scope.workspaceId) {
        return { ok: false, enforced: true, owner: null, code: 'owner-workspace-mismatch' };
      }
      const owner = ownerFromResolved(resolved);
      if (!owner) return { ok: false, enforced: true, owner: null, code: 'owner-required' };
      return { ok: true, enforced: true, owner };
    } catch { return { ok: false, enforced: true, owner: null, code: 'owner-resolution-failed' }; }
  }
  function ownerOf(policy) { return nonEmpty(policy?.owner?.ownerId); }
  function ownerProblem(policy, owner) {
    if (!ownerEnforced || !policy) return null;
    if (!ownerOf(policy)) return 'g-contact-owner-authorization-required';
    // `owner` is either the raw verified owner or the resolver envelope.
    let current = owner;
    if (isRecord(owner) && Object.prototype.hasOwnProperty.call(owner, 'ok')) {
      if (owner.ok !== true) return nonEmpty(owner.code) ?? 'owner-unresolved';
      current = owner.owner;
    }
    if (!isRecord(current) || !nonEmpty(current.ownerId)) return 'owner-unresolved';
    if (!sameOwner(policy.owner, current)) return 'g-contact-owner-changed';
    return null;
  }

  function serialized(fn) {
    const run = tail.then(async () => {
      const bad = invalid(); if (bad) return bad;
      try { return await fn(); } catch (error) {
        return fail(error?.gCode ?? 'g-contact-state-failed');
      }
    }, async () => {
      const bad = invalid(); if (bad) return bad;
      try { return await fn(); } catch (error) {
        return fail(error?.gCode ?? 'g-contact-state-failed');
      }
    });
    tail = run.catch(() => {});
    return run;
  }

  async function mutateState(mutator) {
    return await serialized(() => {
      const next = clone(state);
      const outcome = mutator(next);
      if (outcome?.commit === false) return { ok: true, value: outcome.value };
      next.revision += 1;
      persist(next);
      return { ok: true, value: outcome?.value ?? outcome };
    });
  }

  function prunePreviews() {
    const nowMs = Number(now());
    for (const [id, record] of previews) if (record.expiresAtUtcMs <= nowMs) previews.delete(id);
  }

  async function checkScope(scope) {
    const normalized = normalizeScope(scope);
    if (!normalized) return fail('scope-required');
    if (typeof verifyScope !== 'function') {
      return fail('scope-verifier-unavailable', { detail: 'Host must inject the trusted workspace/session membership check' });
    }
    let verified;
    try { verified = await verifyScope(normalized); } catch { return fail('scope-check-failed'); }
    // R1-04: the trusted fish for this channel. When the Host supplies a
    // resolver the confirmed ownerId is attached to the scope passed to source
    // adapters (B/H/J) and stored on the policy; legacy callers are unchanged.
    let owner = null;
    let scoped = normalized;
    if (ownerEnforced) {
      const current = await resolveCurrentOwner(normalized);
      if (!current.ok) return fail(current.code);
      owner = current.owner;
      scoped = { ...normalized, ownerId: owner.ownerId };
    }
    if (verified === true) return { ok: true, scope: scoped, ...(owner ? { owner } : {}) };
    if (isRecord(verified) && verified.ok === true) {
      return {
        ok: true, scope: scoped, ...(owner ? { owner } : {}),
        ...(verified.bindingRevision !== undefined ? { bindingRevision: verified.bindingRevision } : {}),
        ...(verified.policyVersion !== undefined ? { policyVersion: verified.policyVersion } : {}),
      };
    }
    return fail(isRecord(verified) && typeof verified.code === 'string' ? verified.code : 'scope-denied');
  }

  async function targetView(scope, policy = null) {
    let labels = null;
    if (typeof describeScope === 'function') {
      try { labels = await describeScope(scope); } catch { labels = null; }
    }
    return {
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      hostWorkspaceId: policy?.hostWorkspaceId ?? scope.hostWorkspaceId ?? null,
      workspaceName: nonEmpty(labels?.workspaceName ?? labels?.workspace?.title ?? scope.workspaceName),
      sessionName: nonEmpty(labels?.sessionName ?? labels?.session?.title ?? scope.sessionName),
    };
  }

  function authorizationOf(policy) {
    return policy?.authorization ? clone(policy.authorization) : defaultAuthorization();
  }

  function policyView(policy, nowMs = Number(now())) {
    if (!policy) {
      return {
        schemaVersion: G_CONTACT_STATE_SCHEMA_VERSION,
        authorization: defaultAuthorization(), channel: null, sources: defaultSources(), templates: [],
        schedule: null, limits: null, model: null, candidateTtlMs: null, temporaryPause: null,
        configured: false,
      };
    }
    const pause = policy.temporaryPause ?? null;
    const pauseActive = pause && Number.isFinite(pause.untilUtcMs) && pause.untilUtcMs > nowMs;
    return {
      schemaVersion: policy.schemaVersion,
      target: {
        workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: policy.contextAudience,
        hostWorkspaceId: policy.hostWorkspaceId ?? null,
      },
      authorization: clone(policy.authorization),
      channel: policy.channel,
      sources: clone(policy.sources),
      templates: clone(policy.templates),
      schedule: {
        timeZone: policy.timeZone, quiet: clone(policy.quiet),
        allowedWindowText: gAllowedWindowText(policy),
        temporaryPause: pause ? {
          untilUtcMs: pause.untilUtcMs,
          local: formatLocalDateTime(pause.untilUtcMs, pause.timeZone),
          timeZone: pause.timeZone, active: Boolean(pauseActive),
        } : null,
      },
      limits: clone(policy.limits),
      model: clone(policy.model),
      candidateTtlMs: policy.candidateTtlMs,
      owner: policy.owner ? clone(policy.owner) : null,
      ...(policy.settingsSnapshot ? { hasSettingsSnapshot: true } : {}),
      configured: true,
    };
  }

  function policyTarget(policy) {
    return {
      workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: policy.contextAudience,
      ...(policy.hostWorkspaceId ? { hostWorkspaceId: policy.hostWorkspaceId } : {}),
    };
  }

  function sourceToggleFor(policy, canonicalSource) {
    const key = SOURCE_POLICY_KEY[canonicalSource];
    return key ? policy?.sources?.[key] === true : false;
  }

  function usageFor(currentState, key, policy, nowMs) {
    const keys = gPeriodKeys(nowMs, policy.timeZone);
    let dailyCount = 0; let weeklyCount = 0; let last = null;
    for (const candidate of currentState.candidates) {
      if (candidate.scopeKey !== key || !USAGE_STATUSES.has(candidate.status) || !Number.isFinite(candidate.sentAtUtcMs)) continue;
      const itemKeys = gPeriodKeys(candidate.sentAtUtcMs, policy.timeZone);
      if (itemKeys.dayKey === keys.dayKey) dailyCount += 1;
      if (itemKeys.weekKey === keys.weekKey) weeklyCount += 1;
      if (last === null || candidate.sentAtUtcMs > last) last = candidate.sentAtUtcMs;
    }
    return { dailyCount, weeklyCount, lastSentAtUtcMs: last };
  }

  /**
   * Read-only ordinary-lane snapshot consumed by the shared new/legacy G
   * arbiter. This service only ever creates non-task (ordinary) candidates.
   */
  function ordinarySnapshot(scopeInput, nowMs = Number(now())) {
    const scope = normalizeScope(scopeInput);
    if (!scope) return { path: 'contact', configured: false };
    const key = contactScopeKey(scope);
    const policy = state.policies[key] ?? null;
    if (!policy) return { path: 'contact', configured: false };
    const usageEvents = [];
    for (const candidate of state.candidates) {
      if (candidate.scopeKey !== key || !USAGE_STATUSES.has(candidate.status)
        || !Number.isFinite(candidate.sentAtUtcMs) || candidate.sentAtUtcMs > nowMs) continue;
      usageEvents.push({ atUtcMs: candidate.sentAtUtcMs, id: candidate.id });
    }
    return {
      path: 'contact', configured: true,
      authorizationStatus: policy.authorization.status,
      temporaryPause: policy.temporaryPause ? clone(policy.temporaryPause) : null,
      quiet: clone(policy.quiet), timeZone: policy.timeZone,
      limits: clone(policy.limits), usageEvents,
    };
  }

  function syncEligibility(currentState, key, policy, nowMs, category) {
    if (!policy) return fail('contact-off', { reasonClass: 'system' });
    if (policy.authorization.status !== 'active') {
      return fail(policy.authorization.status === 'paused' ? 'contact-paused'
        : policy.authorization.status === 'stopped' ? 'contact-stopped' : 'contact-off', { reasonClass: 'system' });
    }
    if (policy.temporaryPause && Number.isFinite(policy.temporaryPause.untilUtcMs)
      && policy.temporaryPause.untilUtcMs > nowMs) {
      return fail('temporary-pause', {
        reasonClass: 'system', retryAtUtcMs: policy.temporaryPause.untilUtcMs,
        temporaryPauseUntilUtcMs: policy.temporaryPause.untilUtcMs, timeZone: policy.temporaryPause.timeZone,
      });
    }
    const quiet = quietStateAt(nowMs, policy.quiet, policy.timeZone);
    if (quiet.active) {
      const exception = (policy.quiet.mode === 'conditional' || policy.quiet.mode === 'flexible')
        && policy.quiet.exceptions.includes(category);
      if (!exception) {
        return fail(`quiet-${policy.quiet.mode}`, { reasonClass: 'system', retryAtUtcMs: quiet.nextEndAtUtcMs });
      }
    }
    const usage = usageFor(currentState, key, policy, nowMs);
    const { daily, weekly, minIntervalMs } = policy.limits;
    if (daily === 0 || weekly === 0) {
      return fail(daily === 0 ? 'daily-limit' : 'weekly-limit', { reasonClass: 'system', retryAtUtcMs: null });
    }
    if (daily !== null && usage.dailyCount >= daily) {
      return fail('daily-limit', {
        reasonClass: 'system', retryAtUtcMs: nextGPeriodBoundary(nowMs, policy.timeZone, 'daily'),
        usage: { dailyCount: usage.dailyCount, dailyLimit: daily },
      });
    }
    if (weekly !== null && usage.weeklyCount >= weekly) {
      return fail('weekly-limit', {
        reasonClass: 'system', retryAtUtcMs: nextGPeriodBoundary(nowMs, policy.timeZone, 'weekly'),
        usage: { weeklyCount: usage.weeklyCount, weeklyLimit: weekly },
      });
    }
    if (minIntervalMs > 0 && usage.lastSentAtUtcMs !== null && nowMs < usage.lastSentAtUtcMs + minIntervalMs) {
      return fail('min-interval', {
        reasonClass: 'system', retryAtUtcMs: usage.lastSentAtUtcMs + minIntervalMs,
        usage: { lastSentAtUtcMs: usage.lastSentAtUtcMs },
      });
    }
    return { ok: true, usage };
  }

  async function describeChannel(name) {
    const capability = await registry.describe(name);
    if (!capability || capability.ok === false) {
      return { ok: false, code: capability?.code ?? 'channel-capability-unavailable', capability };
    }
    return { ok: true, capability };
  }

  function appendDecision(next, scope, fields) {
    const key = contactScopeKey(scope);
    const entry = {
      id: newId('gcdec'), scopeKey: key, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
      contextAudience: scope.contextAudience, ownerId: nonEmpty(scope.ownerId) ?? null, atUtcMs: Number(now()),
      opportunityId: fields.opportunityId ?? null,
      source: fields.source ?? null,
      decision: fields.decision?.decision ?? null,
      reasonCode: fields.reasonCode ?? null,
      reasonClass: fields.reasonClass ?? 'system',
      decisionSource: fields.decisionSource ?? null,
      candidateId: fields.candidateId ?? null,
      ...(Number.isFinite(fields.decision?.deferUntilUtcMs) ? { deferUntilUtcMs: fields.decision.deferUntilUtcMs } : {}),
      ...(Number.isFinite(fields.nextEligibleAtUtcMs) ? { nextEligibleAtUtcMs: fields.nextEligibleAtUtcMs } : {}),
      ...(fields.detail ? { detail: String(fields.detail).slice(0, 160) } : {}),
    };
    next.decisions.push(entry);
    if (next.decisions.length > 1000) next.decisions = next.decisions.slice(-1000);
    return entry;
  }

  async function recordDecision(scope, fields) {
    const committed = await mutateState((next) => {
      const entry = appendDecision(next, scope, fields);
      return { value: entry };
    });
    return committed;
  }

  function cancelOpenCandidates(next, key, reason, nowMs, { includeDispatching = false } = {}) {
    const cancelled = [];
    for (const candidate of next.candidates) {
      if (candidate.scopeKey !== key) continue;
      if (!['pending', 'waiting', 'failed'].includes(candidate.status)) continue;
      const dispatching = (candidate.attempts ?? []).some((attempt) => attempt?.status === 'dispatching');
      if (dispatching && !includeDispatching) continue;
      candidate.status = 'cancelled';
      candidate.reason = reason;
      candidate.reasonClass = 'system';
      candidate.updatedAtUtcMs = nowMs;
      candidate.cancelledAtUtcMs = nowMs;
      if (candidate.content) {
        candidate.contentHash = candidate.contentHash ?? sha256(candidate.content);
        candidate.content = null;
        candidate.contentRedacted = true;
      }
      for (const reminder of next.localReminders ?? []) {
        if (reminder.candidateId === candidate.id && reminder.status === 'stored-local') {
          reminder.status = 'cancelled';
          reminder.cancelledAtUtcMs = nowMs;
          if (typeof reminder.content === 'string') {
            reminder.contentHash = reminder.contentHash ?? sha256(reminder.content);
            reminder.content = null;
            reminder.contentRedacted = true;
          }
        }
      }
      cancelled.push(candidate.id);
    }
    return cancelled;
  }

  function hideLocalReminders(next, key, nowMs) {
    let changed = false;
    for (const reminder of next.localReminders ?? []) {
      if (reminder.scopeKey !== key || reminder.status !== 'stored-local') continue;
      reminder.status = 'hidden';
      reminder.hiddenAtUtcMs = nowMs;
      reminder.hiddenReason = 'contact-stopped';
      changed = true;
    }
    return changed;
  }

  function abortScope(scopeKey) {
    for (const entry of runtime.inflight.values()) {
      if (entry.scopeKey === scopeKey) {
        try { entry.controller.abort(); } catch { /* ignore */ }
      }
    }
  }

  async function mutateWithAbort(scopeKey, fn) {
    try { return await fn(); } finally {
      // No automatic barrier release here beyond the short critical section:
      // callers remove their own pending marker at the right time.
      void scopeKey;
    }
  }

  // ---- policy preview / apply -------------------------------------------------

  async function previewPolicy(scope, input = {}) {
    prunePreviews();
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const draft = isRecord(input?.policy) ? input.policy : input;
    const normalized = normalizePolicyDraft(checkedScope.scope, draft);
    if (!normalized.ok) return normalized;
    if (ownerEnforced) {
      // Store the verified fish with the policy and never silently overwrite
      // another fish's policy on the same channel.
      if (!checkedScope.owner) return fail('owner-required');
      normalized.policy.owner = clone(checkedScope.owner);
    }
    const channel = await describeChannel(normalized.policy.channel);
    if (!channel.ok) {
      return fail('channel-capability-unavailable', { channel: normalized.policy.channel, capability: channel.capability });
    }
    const key = contactScopeKey(checkedScope.scope);
    const previous = state.policies[key] ?? null;
    if (ownerEnforced && previous && ownerOf(previous)
      && previous.owner.ownerId !== checkedScope.owner.ownerId) {
      return { ok: false, code: 'g-contact-owner-policy-conflict', occupiedBy: { ownerId: previous.owner.ownerId } };
    }
    const nowMs = Number(now());
    const previewId = newId('gcp');
    const confirmationToken = token();
    const expiresAtUtcMs = nowMs + previewTtlMs;
    const nextAuthorizationVersion = (previous?.authorization?.version ?? 0) + 1;
    previews.set(previewId, {
      kind: 'policy', previewId, confirmationToken, expiresAtUtcMs, scope: checkedScope.scope, scopeKey: key,
      bindingRevision: checkedScope.bindingRevision, policy: normalized.policy,
      baseRevision: state.revision, version: nextAuthorizationVersion, createdAtUtcMs: nowMs,
    });
    const target = await targetView(checkedScope.scope, normalized.policy);
    const cap = channel.capability;
    const preview = {
      target,
      audience: {
        context: normalized.policy.contextAudience,
        note: 'contextAudience is a Soulheart local-context label; DSH has no per-Session target-audience object. The native target is the confirmed Session.',
      },
      channel: {
        name: normalized.policy.channel, available: cap.available === true, reason: cap.reason ?? null,
        semantics: cap.semantics ?? null, cost: cap.cost ?? null, limitations: cap.limitations ?? [],
      },
      sources: clone(normalized.policy.sources),
      templates: clone(normalized.policy.templates),
      schedule: {
        timeZone: normalized.policy.timeZone, quiet: clone(normalized.policy.quiet),
        windows: clone(normalized.policy.quiet.windows),
        allowedWindowText: gAllowedWindowText(normalized.policy),
      },
      frequency: clone(normalized.policy.limits),
      cost: {
        modelEnabled: normalized.policy.model.enabled,
        modelCaps: clone(normalized.policy.model),
        channelCost: cap.cost ?? null,
        note: 'Static/user templates cost no model call. A native notice wakes the target Agent and may consume that Session\'s model tokens.',
      },
      stop: {
        pause: { action: 'pause', effect: 'stops new contact until resumed' },
        temporaryPause: { action: 'temporary-pause', phrase: '今晚别主动找我', effect: 'pauses non-task contact until the next local-day boundary; auto-expires' },
        stop: { action: 'contact-stop-keep-learning-heartbeat', effect: 'stops G contact; A heartbeat and life learning remain independent' },
        restore: { action: 'restore-settings', effect: 'settings-only preview, fresh confirmation; never restores old authorization or channel grants' },
        unbind: { action: 'scope-unbind', effect: 'locator only; unbinding does not delete data or grant permission' },
      },
      grants: [normalized.policy.channel],
      oldGrantsMigrated: false,
      nextAuthorizationVersion,
      includesExistingTimedReviews: false,
      prerequisites: [
        'An explicit opportunity/trigger must call runOpportunity; reading view/status never sends.',
        normalized.policy.channel === G_CONTACT_CHANNEL_DSH
          ? 'A Host-verified ordinary unarchived target Session with recorded workspace membership is required at send time.'
          : 'The local reminder centre is visible only when the plugin reads it.',
        normalized.policy.channel === G_CONTACT_CHANNEL_DSH
          ? 'A working target model is required for an assistant reply; receipt means inbox persistence only.'
          : 'Local storage never counts as native delivery.',
      ],
      previous: previous ? { status: previous.authorization.status, version: previous.authorization.version,
        ...(previous.owner?.ownerId ? { ownerId: previous.owner.ownerId } : {}) } : null,
    };
    return { ok: true, previewId, confirmationToken, expiresAtUtcMs, preview };
  }

  async function applyPolicyPreview({ previewId, confirmationToken, confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const pending = previews.get(previewId);
    if (!pending || pending.kind !== 'policy') return fail('preview-not-found');
    if (pending.confirmationToken !== confirmationToken) return fail('preview-token-mismatch');
    const nowMs = Number(now());
    if (nowMs > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
    const checkedScope = await checkScope(pending.scope);
    if (!checkedScope.ok) { previews.delete(previewId); return checkedScope; }
    if (pending.bindingRevision !== undefined && checkedScope.bindingRevision !== pending.bindingRevision) {
      previews.delete(previewId);
      return fail('binding-changed');
    }
    if (ownerEnforced) {
      if (!checkedScope.owner || !pending.policy?.owner || !sameOwner(pending.policy.owner, checkedScope.owner)) {
        previews.delete(previewId);
        return fail('owner-changed');
      }
      const currentPolicy = state.policies[pending.scopeKey] ?? null;
      if (currentPolicy && ownerOf(currentPolicy) && currentPolicy.owner.ownerId !== checkedScope.owner.ownerId) {
        return { ok: false, code: 'g-contact-owner-policy-conflict', occupiedBy: { ownerId: ownerOf(currentPolicy) } };
      }
    }
    const channel = await describeChannel(pending.policy.channel);
    if (!channel.ok) return fail('channel-capability-unavailable', { channel: pending.policy.channel, capability: channel.capability });
    if (ownerEnforced) {
      // Re-check the binding after the capability await, immediately before
      // the policy write.
      const ownerAfter = await resolveCurrentOwner(pending.scope);
      if (!ownerAfter.ok) { previews.delete(previewId); return fail(ownerAfter.code); }
      if (!checkedScope.owner || !sameOwner(checkedScope.owner, ownerAfter.owner)) {
        previews.delete(previewId);
        return fail('owner-changed');
      }
      const replayed = state.policies[pending.scopeKey] ?? null;
      if (replayed && ownerOf(replayed) && replayed.owner.ownerId !== ownerAfter.owner.ownerId) {
        previews.delete(previewId);
        return { ok: false, code: 'g-contact-owner-policy-conflict', occupiedBy: { ownerId: ownerOf(replayed) } };
      }
    }
    const committed = await mutateState((next) => {
      if (pending.baseRevision !== state.revision) return { commit: false, value: fail('revision-conflict') };
      const previous = next.policies[pending.scopeKey] ?? null;
      const policy = {
        ...clone(pending.policy),
        ...(ownerEnforced && checkedScope.owner ? { owner: clone(checkedScope.owner) } : {}),
        authorization: {
          status: 'active',
          version: (previous?.authorization?.version ?? 0) + 1,
          appliedAtUtcMs: nowMs, updatedAtUtcMs: nowMs,
        },
        ...(previous?.temporaryPause ? { temporaryPause: clone(previous.temporaryPause) } : {}),
        ...(previous?.settingsSnapshot ? { settingsSnapshot: clone(previous.settingsSnapshot) } : {}),
      };
      next.policies[pending.scopeKey] = policy;
      cancelOpenCandidates(next, pending.scopeKey, 'authorization-changed', nowMs);
      return {
        value: {
          ok: true, scope: pending.scope, policy: policyView(policy, nowMs),
          authorization: clone(policy.authorization),
          previous: previous ? { status: previous.authorization.status, version: previous.authorization.version } : null,
        },
      };
    });
    previews.delete(previewId);
    if (!committed.ok) return committed;
    return committed.value;
  }

  async function pause(scope, { confirm, expectedVersion } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    runtime.controlPending.add(key);
    abortScope(key);
    try {
      return await mutateState((next) => {
        const policy = next.policies[key];
        if (!policy) return { commit: false, value: fail('contact-not-enabled') };
        if (expectedVersion !== undefined && expectedVersion !== policy.authorization.version) {
          return { commit: false, value: fail('contact-authorization-changed') };
        }
        if (policy.authorization.status === 'stopped') return { commit: false, value: fail('contact-stopped') };
        if (policy.authorization.status === 'paused') {
          return { commit: false, value: { ok: true, changed: false, phase: 'paused', authorization: authorizationOf(policy) } };
        }
        const nowMs = Number(now());
        policy.authorization.status = 'paused';
        policy.authorization.version += 1;
        policy.authorization.updatedAtUtcMs = nowMs;
        const cancelled = cancelOpenCandidates(next, key, 'contact-paused', nowMs);
        return { value: { ok: true, changed: true, phase: 'paused', cancelledCandidateIds: cancelled, authorization: clone(policy.authorization) } };
      }).then((result) => result.ok ? result.value : result);
    } finally {
      runtime.controlPending.delete(key);
    }
  }

  async function resume(scope, { confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    return await mutateState((next) => {
      const policy = next.policies[key];
      if (!policy) return { commit: false, value: fail('contact-not-enabled') };
      const ownerIssue = ownerProblem(policy, checkedScope.owner);
      if (ownerIssue) return { commit: false, value: fail(ownerIssue) };
      if (policy.authorization.status === 'stopped') return { commit: false, value: fail('policy-preview-required') };
      if (policy.authorization.status !== 'paused') return { commit: false, value: fail('contact-not-paused') };
      policy.authorization.status = 'active';
      policy.authorization.version += 1;
      policy.authorization.updatedAtUtcMs = Number(now());
      return { value: { ok: true, phase: 'active', authorization: clone(policy.authorization) } };
    }).then((result) => result.ok ? result.value : result);
  }

  // ---- source drafts and checks ----------------------------------------------

  function shortLabel(value, fallback, max = 80) {
    if (typeof value !== 'string') return fallback;
    const clean = value.trim().replace(/[\r\n]+/g, ' ');
    return clean ? clean.slice(0, max) : fallback;
  }

  function templateFor(policy, request) {
    if (request.templateId !== undefined) {
      return policy.templates.find((template) => template.id === request.templateId) ?? null;
    }
    if (request.preferTemplate === false || policy.templates.length === 0) return null;
    return policy.templates[0];
  }

  function adapterFor(canonicalSource, requestSource) {
    if (!isRecord(sourceAdapters)) return null;
    return sourceAdapters[canonicalSource] ?? sourceAdapters[requestSource] ?? null;
  }

  async function buildDraft(scope, request, policy, { nowMs }) {
    if (!isRecord(request)) return fail('candidate-request-required');
    const requestSource = request.source;
    const canonical = canonicalContactSource(requestSource);
    if (!canonical) return fail('invalid-source-type');
    const policyKey = SOURCE_POLICY_KEY[canonical];
    if (!policy.sources?.[policyKey]) return fail('source-disabled');
    if (request.target !== undefined) {
      const requestedTarget = normalizeScope(request.target);
      if (!requestedTarget) return fail('invalid-target');
      const expected = policyTarget(policy);
      if (requestedTarget.workspaceId !== expected.workspaceId || requestedTarget.sessionId !== expected.sessionId
        || requestedTarget.contextAudience !== expected.contextAudience
        || (requestedTarget.hostWorkspaceId && expected.hostWorkspaceId
          && requestedTarget.hostWorkspaceId !== expected.hostWorkspaceId)) return fail('target-scope-mismatch');
    }
    let mergeGroup = null;
    if (request.mergeGroup !== undefined && request.mergeGroup !== null && request.mergeGroup !== '') {
      if (typeof request.mergeGroup !== 'string' || !request.mergeGroup.trim()
        || request.mergeGroup.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(request.mergeGroup)) {
        return fail('invalid-merge-group');
      }
      mergeGroup = request.mergeGroup.trim();
    }
    let content = null; let contentSource = null; let contentLabel = null;
    let labels = {}; let sourceRef = null; let sourceVersion = null;
    let kind = canonical; let category = canonical; let templateId = null; let contentPendingModel = false;
    if (canonical === 'greeting') {
      if (request.content !== undefined) {
        const checked = validateContactContent(request.content);
        if (!checked.ok) return fail('no-valid-content', { detail: checked.code });
        contentSource = request.contentSource ?? 'user-template';
        if (!['static-template', 'user-template'].includes(contentSource)) return fail('invalid-content-source');
        content = checked.text;
        contentLabel = shortLabel(request.contentLabel, contentSource);
        sourceRef = request.sourceRef ?? { kind: 'inline', id: 'content' };
        sourceVersion = request.sourceVersion ?? `content:${sha256(checked.text)}`;
      } else {
        const template = templateFor(policy, request);
        if (template) {
          content = template.text; contentSource = template.label; contentLabel = template.label;
          templateId = template.id; sourceRef = { kind: 'template', id: template.id };
          sourceVersion = `template:${template.id}:${sha256(template.text)}`;
        } else {
          const modelInfo = providerInfo(contentProvider, 'generate');
          if (policy.model?.enabled && modelInfo.available) {
            contentSource = 'model'; contentLabel = 'model'; contentPendingModel = true;
            sourceRef = { kind: 'model-content', id: 'greeting' };
            sourceVersion = 'model-content-pending';
          } else {
            return fail('no-content-source');
          }
        }
      }
    } else {
      const adapter = adapterFor(canonical, requestSource);
      if (!adapter || typeof adapter.preview !== 'function') {
        return fail('source-adapter-unavailable', { source: canonical });
      }
      let preview;
      try {
        preview = await adapter.preview({
          scope: clone(scope), policy: clone(policy),
          ref: request.sourceRef ?? request.ref ?? null, nowUtcMs: nowMs,
        });
      } catch { return fail('source-preview-failed'); }
      if (!preview || preview.ok !== true) return fail(preview?.code ?? 'source-preview-failed');
      const checked = validateContactContent(preview.content);
      if (!checked.ok) return fail('no-valid-content', { detail: checked.code });
      content = checked.text;
      contentSource = preview.contentSource ?? 'source-content';
      if (!G_CONTACT_CONTENT_SOURCES.includes(contentSource)) return fail('invalid-content-source');
      contentLabel = shortLabel(preview.contentLabel, contentSource);
      sourceRef = preview.sourceRef ?? request.sourceRef ?? request.ref ?? null;
      sourceVersion = preview.sourceVersion ?? request.sourceVersion ?? null;
      if (sourceRef === null || sourceRef === undefined) return fail('source-ref-required');
      if (sourceVersion === null || sourceVersion === undefined || sourceVersion === '') return fail('source-version-required');
      if (preview.labels !== undefined) {
        if (!isRecord(preview.labels)) return fail('invalid-source-labels');
        try { labels = clone(preview.labels); } catch { return fail('invalid-source-labels'); }
      }
      kind = shortLabel(preview.kind, canonical);
      category = shortLabel(preview.category, canonical);
    }
    return {
      ok: true,
      draft: {
        source: canonical, requestSource, policyKey,
        sourceRef, sourceVersion, kind, category, lane: 'non-task',
        mergeGroup,
        content, contentSource, contentLabel, labels, templateId, contentPendingModel,
      },
    };
  }

  async function verifyDraftSource(scope, draft, policy, nowMs) {
    if (draft.source === 'greeting') {
      if (draft.templateId) {
        const template = policy.templates.find((item) => item.id === draft.templateId);
        if (!template) return fail('source-revoked');
        if (`template:${template.id}:${sha256(template.text)}` !== draft.sourceVersion) return fail('source-changed');
      }
      return { ok: true };
    }
    const adapter = adapterFor(draft.source, draft.requestSource);
    if (!adapter || typeof adapter.verify !== 'function') return fail('source-verifier-unavailable');
    let result;
    try {
      result = await adapter.verify({
        scope: clone(scope), policy: clone(policy), ref: clone(draft.sourceRef),
        sourceVersion: draft.sourceVersion, nowUtcMs: nowMs,
      });
    } catch { return fail('source-verify-failed'); }
    if (!result || result.ok === false || result.valid === false) {
      return fail(result?.code ?? (result?.status ? `source-${result.status}` : 'source-invalid'));
    }
    if (result.status !== undefined && !['valid', 'ok'].includes(result.status)) {
      return fail(result.code ?? `source-${result.status}`);
    }
    if (result.sourceVersion !== undefined && String(result.sourceVersion) !== String(draft.sourceVersion)) {
      return fail('source-changed');
    }
    return { ok: true };
  }

  async function preflightEligibility(scope, draft, nowMs) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return { ...checkedScope, reasonClass: 'system' };
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) return fail('contact-off', { reasonClass: 'system', policyExists: false });
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) return fail(ownerIssue, { reasonClass: 'system' });
    if (policy.hostWorkspaceId && checkedScope.scope.hostWorkspaceId
      && policy.hostWorkspaceId !== checkedScope.scope.hostWorkspaceId) {
      return fail('target-scope-mismatch', { reasonClass: 'system' });
    }
    const sync = syncEligibility(state, key, policy, nowMs, draft.category);
    if (!sync.ok) return { ...sync, reasonClass: 'system' };
    if (!sourceToggleFor(policy, draft.source)) return fail('source-disabled', { reasonClass: 'system' });
    const channel = await describeChannel(policy.channel);
    if (!channel.ok) {
      return fail('channel-capability-unavailable', { reasonClass: 'system', capability: channel.capability });
    }
    if (ordinaryArbiter && typeof ordinaryArbiter.peek === 'function') {
      let gate;
      try {
        gate = await ordinaryArbiter.peek({
          path: 'contact', scope: checkedScope.scope,
          candidate: {
            source: draft.source, category: draft.category, channel: policy.channel,
            mergeGroup: draft.mergeGroup ?? null,
          },
        });
      } catch { gate = { ok: false, code: 'ordinary-arbiter-unavailable', reasonClass: 'system' }; }
      if (!gate.ok) return { ...gate, reasonClass: 'system' };
    }
    const source = await verifyDraftSource(checkedScope.scope, draft, policy, nowMs);
    if (!source.ok) return { ...source, reasonClass: 'system' };
    return {
      ok: true, policy: clone(policy), policyVersion: policy.authorization.version,
      bindingRevision: checkedScope.bindingRevision, channelName: policy.channel,
      channelCapability: channel.capability,
    };
  }

  async function finalGateAsync(scope, draft, pre, nowMs) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return { ...checkedScope, reasonClass: 'system' };
    if (pre.bindingRevision !== undefined && checkedScope.bindingRevision !== pre.bindingRevision) {
      return fail('binding-changed', { reasonClass: 'system' });
    }
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) return fail('contact-off', { reasonClass: 'system' });
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) return fail(ownerIssue, { reasonClass: 'system' });
    if (policy.authorization.version !== pre.policyVersion) return fail('authorization-changed', { reasonClass: 'system' });
    if (policy.channel !== pre.channelName) return fail('channel-changed', { reasonClass: 'system' });
    const sync = syncEligibility(state, key, policy, nowMs, draft.category);
    if (!sync.ok) return { ...sync, reasonClass: 'system' };
    if (ordinaryArbiter && typeof ordinaryArbiter.peek === 'function') {
      let gate;
      try {
        gate = await ordinaryArbiter.peek({
          path: 'contact', scope: checkedScope.scope,
          candidate: {
            source: draft.source, category: draft.category, channel: policy.channel,
            mergeGroup: draft.mergeGroup ?? null,
          },
        });
      } catch { gate = { ok: false, code: 'ordinary-arbiter-unavailable', reasonClass: 'system' }; }
      if (!gate.ok) return { ...gate, reasonClass: 'system' };
    }
    if (!sourceToggleFor(policy, draft.source)) return fail('source-disabled', { reasonClass: 'system' });
    const channel = await describeChannel(policy.channel);
    if (!channel.ok) return fail('channel-capability-unavailable', { reasonClass: 'system' });
    const source = await verifyDraftSource(checkedScope.scope, draft, policy, nowMs);
    if (!source.ok) return { ...source, reasonClass: 'system' };
    return { ok: true, policy: clone(policy), bindingRevision: checkedScope.bindingRevision, owner: checkedScope.owner ?? null };
  }

  // ---- model budget and hidden providers -------------------------------------

  async function reserveModelCall(key, nowMs) {
    const committed = await mutateState((next) => {
      const policy = next.policies[key];
      if (!policy || policy.model?.enabled !== true) return { commit: false, value: fail('model-disabled') };
      const dayKey = gPeriodKeys(nowMs, policy.timeZone).dayKey;
      let usage = next.usage[key];
      if (!isRecord(usage) || usage.dayKey !== dayKey) {
        usage = { dayKey, calls: 0, tokens: 0, costMicros: 0, accountingPending: false };
      }
      if (usage.accountingPending === true) return { commit: false, value: fail('budget-accounting-pending') };
      if (usage.calls >= policy.model.maxCallsPerDay) return { commit: false, value: fail('budget-exhausted') };
      if (policy.model.maxTokensPerDay !== null && usage.tokens >= policy.model.maxTokensPerDay) {
        return { commit: false, value: fail('budget-exhausted') };
      }
      if (policy.model.maxCostMicrosPerDay !== null && usage.costMicros >= policy.model.maxCostMicrosPerDay) {
        return { commit: false, value: fail('budget-exhausted') };
      }
      usage.calls += 1;
      next.usage[key] = usage;
      return { value: { ok: true, usage: clone(usage) } };
    });
    return committed.ok ? committed.value : committed;
  }

  async function completeModelUsage(key, { usageKnown, usage }, nowMs) {
    const committed = await mutateState((next) => {
      const policy = next.policies[key];
      if (!policy) return { commit: false, value: fail('contact-off') };
      const dayKey = gPeriodKeys(nowMs, policy.timeZone).dayKey;
      let current = next.usage[key];
      if (!isRecord(current) || current.dayKey !== dayKey) {
        current = { dayKey, calls: 0, tokens: 0, costMicros: 0, accountingPending: false };
      }
      let overrun = false;
      if (usageKnown === true) {
        current.tokens += usage.tokens;
        current.costMicros += usage.costMicros;
        if (policy.model.maxTokensPerDay !== null && current.tokens > policy.model.maxTokensPerDay) overrun = true;
        if (policy.model.maxCostMicrosPerDay !== null && current.costMicros > policy.model.maxCostMicrosPerDay) overrun = true;
      } else if (policy.model.maxTokensPerDay !== null || policy.model.maxCostMicrosPerDay !== null) {
        current.accountingPending = true;
      }
      next.usage[key] = current;
      return {
        value: {
          ok: !overrun && current.accountingPending !== true,
          overrun, accountingPending: current.accountingPending === true,
          usage: clone(current),
        },
      };
    });
    if (!committed.ok) return committed;
    if (committed.value.overrun) return fail('budget-exceeded');
    if (committed.value.accountingPending) return fail('model-usage-unknown');
    return { ok: true, usage: committed.value.usage };
  }

  function decisionContext(scope, draft, policy, candidateId, nowMs) {
    return {
      scope: {
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      },
      candidate: {
        candidateId, source: draft.source, sourceRef: clone(draft.sourceRef), sourceVersion: draft.sourceVersion,
        kind: draft.kind, category: draft.category, lane: 'non-task', mergeGroup: draft.mergeGroup ?? null,
        contentSource: draft.contentSource, contentLabel: draft.contentLabel,
        contentPresent: Boolean(draft.content && !draft.contentPendingModel), labels: clone(draft.labels),
      },
      policy: {
        authorization: { status: policy.authorization.status, version: policy.authorization.version },
        channel: policy.channel, timeZone: policy.timeZone, sources: clone(policy.sources),
        limits: clone(policy.limits), model: clone(policy.model),
      },
      nowUtcMs: nowMs,
      bounds: { maxDeferMs: 7 * 24 * 60 * 60 * 1000 },
    };
  }

  async function resolveVoluntaryDecision(scope, draft, policy, pre, candidateId, opportunityId, nowMs) {
    let systemReason = null;
    const info = providerInfo(decisionProvider, 'decide');
    if (policy.model?.enabled === true) {
      if (!info.available) {
        systemReason = info.code;
        const rec = await recordDecision(scope, {
          opportunityId, source: draft.source, reasonCode: info.code, reasonClass: 'system',
          decisionSource: 'system', candidateId,
        });
        if (!rec.ok) return { kind: 'error', code: rec.code };
      } else {
        const reserve = await reserveModelCall(contactScopeKey(scope), nowMs);
        if (!reserve.ok || reserve.ok === true && reserve.value?.ok === false) {
          const code = reserve.ok === false ? reserve.code : reserve.value.code;
          systemReason = code;
          const rec = await recordDecision(scope, {
            opportunityId, source: draft.source, reasonCode: code, reasonClass: 'system',
            decisionSource: 'system', candidateId,
          });
          if (!rec.ok) return { kind: 'error', code: rec.code };
        } else {
          const context = decisionContext(scope, draft, policy, candidateId, nowMs);
          const invoked = await invokeHiddenProvider(info.fn, context, policy.model.timeoutMs);
          if (!invoked.ok) {
            const complete = await completeModelUsage(contactScopeKey(scope), { usageKnown: false }, nowMs);
            if (!complete.ok && String(complete.code).startsWith('g-contact')) return { kind: 'error', code: complete.code };
            systemReason = invoked.code;
            const rec = await recordDecision(scope, {
              opportunityId, source: draft.source, reasonCode: invoked.code, reasonClass: 'system',
              decisionSource: 'system', candidateId,
            });
            if (!rec.ok) return { kind: 'error', code: rec.code };
          } else {
            const envelope = providerEnvelope(invoked.value);
            const complete = await completeModelUsage(contactScopeKey(scope), {
              usageKnown: envelope.usageKnown, usage: envelope.usage,
            }, nowMs);
            if (!complete.ok) {
              if (String(complete.code).startsWith('g-contact')) return { kind: 'error', code: complete.code };
              const code = complete.code ?? 'budget-exceeded';
              systemReason = code;
              const rec = await recordDecision(scope, {
                opportunityId, source: draft.source, reasonCode: code, reasonClass: 'system',
                decisionSource: 'system', candidateId,
              });
              if (!rec.ok) return { kind: 'error', code: rec.code };
            } else {
              const parsed = parseContactDecisionOutput(envelope.output, { nowUtcMs: nowMs });
              if (!parsed.ok) {
                const rec = await recordDecision(scope, {
                  opportunityId, source: draft.source, reasonCode: 'invalid-decision', reasonClass: 'system',
                  decisionSource: 'model', candidateId, detail: parsed.detail,
                });
                if (!rec.ok) return { kind: 'error', code: rec.code };
                return { kind: 'invalid', reasonCode: 'invalid-decision', detail: parsed.detail };
              }
              const rec = await recordDecision(scope, {
                opportunityId, source: draft.source, decision: parsed.decision,
                reasonCode: parsed.decision.reasonCode, reasonClass: 'voluntary',
                decisionSource: 'model', candidateId,
              });
              if (!rec.ok) return { kind: 'error', code: rec.code };
              return { kind: 'decision', decision: parsed.decision, decisionSource: 'model', reasonClass: 'voluntary' };
            }
          }
        }
      }
    }
    // Rule fallback: rules can only choose contact when a static/user/source
    // content exists. They never invent rest/defer/keep-thought/abandon.
    const hasContent = Boolean(draft.content && !draft.contentPendingModel);
    const rules = decideByRules({
      hasContent,
      reasonCode: draft.contentSource === 'source-content' ? 'approved-source' : 'configured-template',
    });
    if (!rules.ok) {
      const rec = await recordDecision(scope, {
        opportunityId, source: draft.source, reasonCode: rules.code, reasonClass: 'system',
        decisionSource: 'system', candidateId, ...(systemReason ? { detail: `after:${systemReason}` } : {}),
      });
      if (!rec.ok) return { kind: 'error', code: rec.code };
      return { kind: 'blocked', reasonCode: rules.code, reasonClass: 'system' };
    }
    const rec = await recordDecision(scope, {
      opportunityId, source: draft.source, decision: rules.decision,
      reasonCode: rules.decision.reasonCode, reasonClass: 'voluntary',
      decisionSource: 'rules', candidateId,
    });
    if (!rec.ok) return { kind: 'error', code: rec.code };
    return { kind: 'decision', decision: rules.decision, decisionSource: 'rules', reasonClass: 'voluntary' };
  }

  async function resolveContent(scope, draft, policy, decision, nowMs) {
    if (draft.content !== null && draft.content !== undefined) {
      const checked = validateContactContent(draft.content);
      if (!checked.ok) return fail('no-valid-content', { detail: checked.code });
      return {
        ok: true, content: checked.text, contentSource: draft.contentSource,
        contentLabel: draft.contentLabel, contentMeta: null,
      };
    }
    if (draft.contentPendingModel !== true) return fail('no-content-source');
    if (decision.decision !== 'contact') return fail('no-content-source');
    if (policy.model?.enabled !== true) return fail('model-disabled');
    const info = providerInfo(contentProvider, 'generate');
    if (!info.available) return fail(info.code);
    const key = contactScopeKey(scope);
    const reserve = await reserveModelCall(key, nowMs);
    if (!reserve.ok || reserve.ok === true && reserve.value?.ok === false) {
      return fail(reserve.ok === false ? reserve.code : reserve.value.code);
    }
    const context = {
      scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience },
      candidate: {
        source: draft.source, requestSource: draft.requestSource ?? draft.source,
        sourceRef: clone(draft.sourceRef), sourceVersion: draft.sourceVersion,
        kind: draft.kind, category: draft.category, lane: 'non-task', mergeGroup: draft.mergeGroup ?? null, contentSource: 'model',
      },
      decision: clone(decision), nowUtcMs: nowMs,
    };
    const invoked = await invokeHiddenProvider(info.fn, context, policy.model.timeoutMs);
    if (!invoked.ok) {
      const complete = await completeModelUsage(key, { usageKnown: false }, nowMs);
      if (!complete.ok && String(complete.code).startsWith('g-contact')) return fail(complete.code);
      return fail(invoked.code);
    }
    const textValue = providerTextValue(invoked.value);
    const complete = await completeModelUsage(key, {
      usageKnown: textValue.ok === true && textValue.usageKnown === true, usage: textValue.usage,
    }, nowMs);
    if (!complete.ok) return fail(complete.code ?? 'budget-exceeded');
    if (!textValue.ok) return fail('no-valid-content', { detail: textValue.code });
    const checked = validateContactContent(textValue.text);
    if (!checked.ok) return fail('no-valid-content', { detail: checked.code });
    return {
      ok: true, content: checked.text, contentSource: 'model', contentLabel: 'model',
      contentMeta: { provider: 'hidden-content-provider' },
    };
  }

  function candidateIdFor(scopeKey, draft, opportunityId, ownerId = null) {
    const refText = typeof draft.sourceRef === 'string' ? draft.sourceRef : JSON.stringify(draft.sourceRef ?? null);
    return `gcand_${shortHash(scopeKey, ownerId ?? '', draft.source, opportunityId, refText)}`;
  }

  function decisionOutcome(decision) {
    return `voluntary-${decision.decision}`;
  }

  // ---- process one draft -----------------------------------------------------

  async function processDraft(scope, draft, meta) {
    const key = contactScopeKey(scope);
    const nowMs = Number(now());
    const ownerId = nonEmpty(scope.ownerId) ?? null;
    const opportunityId = meta.opportunityId;
    const candidateId = candidateIdFor(key, draft, opportunityId, ownerId);
    const dedupeKey = `${key}|${ownerId ?? ''}|${draft.source}|${opportunityId}`;
    const existing = state.candidates.find((candidate) => candidate.dedupeKey === dedupeKey || candidate.id === candidateId);
    if (existing) {
      return {
        ok: true, handled: true, outcome: 'duplicate', sent: false, candidate: candidateSummary(existing),
        decision: null, reasonCode: 'duplicate', reasonClass: 'system', delivery: null,
      };
    }
    const priorSilence = [...state.decisions].reverse().find((entry) => entry.scopeKey === key
      && (!ownerEnforced || (entry.ownerId ?? null) === ownerId)
      && entry.opportunityId === opportunityId && entry.source === draft.source
      && entry.reasonClass === 'voluntary'
      && ['rest', 'defer', 'keep-thought', 'abandon'].includes(entry.decision));
    if (priorSilence) {
      return {
        ok: true, handled: true, outcome: `voluntary-${priorSilence.decision}`, sent: false, candidate: null,
        decision: {
          schemaVersion: 1, decision: priorSilence.decision, reasonCode: priorSilence.reasonCode,
          ...(Number.isFinite(priorSilence.deferUntilUtcMs) ? { deferUntilUtcMs: priorSilence.deferUntilUtcMs } : {}),
        },
        decisionSource: priorSilence.decisionSource,
        reasonClass: 'voluntary', reasonCode: priorSilence.reasonCode, delivery: null,
        duplicateDecision: true,
        ...(Number.isFinite(priorSilence.deferUntilUtcMs) ? { deferUntilUtcMs: priorSilence.deferUntilUtcMs } : {}),
      };
    }
    const pre = await preflightEligibility(scope, draft, nowMs);
    if (!pre.ok) {
      if (pre.policyExists === false) {
        return {
          ok: true, handled: true, outcome: 'contact-disabled', sent: false, candidate: null,
          decision: null, reasonCode: pre.code, reasonClass: 'system', delivery: null,
        };
      }
      const rec = await recordDecision(scope, {
        opportunityId, source: draft.source, reasonCode: pre.code, reasonClass: 'system',
        decisionSource: 'system', candidateId,
        ...(Number.isFinite(pre.retryAtUtcMs) ? { nextEligibleAtUtcMs: pre.retryAtUtcMs } : {}),
      });
      if (!rec.ok) return { ok: false, code: rec.code };
      return {
        ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: null, reasonCode: pre.code, reasonClass: 'system', delivery: null,
        ...(Number.isFinite(pre.retryAtUtcMs) ? { retryAtUtcMs: pre.retryAtUtcMs } : {}),
      };
    }
    const resolved = await resolveVoluntaryDecision(scope, draft, pre.policy, pre, candidateId, opportunityId, nowMs);
    if (resolved.kind === 'error') return { ok: false, code: resolved.code };
    if (resolved.kind === 'invalid') {
      return {
        ok: true, handled: true, outcome: 'invalid-decision', sent: false, candidate: null,
        decision: null, reasonCode: 'invalid-decision', reasonClass: 'system', delivery: null,
        ...(resolved.detail ? { detail: resolved.detail } : {}),
      };
    }
    if (resolved.kind === 'blocked') {
      return {
        ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: null, reasonCode: resolved.reasonCode, reasonClass: 'system', delivery: null,
      };
    }
    const decision = resolved.decision;
    if (decision.decision !== 'contact') {
      return {
        ok: true, handled: true, outcome: decisionOutcome(decision), sent: false, candidate: null,
        decision: clone(decision), decisionSource: resolved.decisionSource, reasonClass: 'voluntary',
        reasonCode: decision.reasonCode, delivery: null,
        ...(Number.isFinite(decision.deferUntilUtcMs) ? { deferUntilUtcMs: decision.deferUntilUtcMs } : {}),
      };
    }
    const contentResolved = await resolveContent(scope, draft, pre.policy, decision, nowMs);
    if (!contentResolved.ok) {
      const rec = await recordDecision(scope, {
        opportunityId, source: draft.source, reasonCode: contentResolved.code, reasonClass: 'system',
        decisionSource: 'system', candidateId, detail: contentResolved.detail,
      });
      if (!rec.ok) return { ok: false, code: rec.code };
      return {
        ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: clone(decision), decisionSource: resolved.decisionSource, reasonClass: 'system',
        reasonCode: contentResolved.code, delivery: null,
      };
    }
    const finalAsync = await finalGateAsync(scope, draft, pre, nowMs);
    if (!finalAsync.ok) {
      const rec = await recordDecision(scope, {
        opportunityId, source: draft.source, reasonCode: finalAsync.code, reasonClass: 'system',
        decisionSource: 'system', candidateId,
        ...(Number.isFinite(finalAsync.retryAtUtcMs) ? { nextEligibleAtUtcMs: finalAsync.retryAtUtcMs } : {}),
      });
      if (!rec.ok) return { ok: false, code: rec.code };
      return {
        ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: clone(decision), decisionSource: resolved.decisionSource, reasonClass: 'system',
        reasonCode: finalAsync.code, delivery: null,
        ...(Number.isFinite(finalAsync.retryAtUtcMs) ? { retryAtUtcMs: finalAsync.retryAtUtcMs } : {}),
      };
    }
    const created = await mutateState((next) => {
      const livePolicy = next.policies[key];
      if (!livePolicy || livePolicy.authorization.status !== 'active'
        || livePolicy.authorization.version !== pre.policyVersion) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: 'authorization-changed',
          reasonClass: 'system', decisionSource: 'system', candidateId,
        });
        return { value: { ok: false, code: 'authorization-changed' } };
      }
      if (ownerEnforced) {
        const ownerIssue = ownerProblem(livePolicy, finalAsync.owner);
        if (ownerIssue) {
          appendDecision(next, scope, {
            opportunityId, source: draft.source, reasonCode: ownerIssue,
            reasonClass: 'system', decisionSource: 'system', candidateId,
          });
          return { value: { ok: false, code: ownerIssue } };
        }
      }
      if (pre.bindingRevision !== undefined && finalAsync.bindingRevision !== pre.bindingRevision) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: 'binding-changed',
          reasonClass: 'system', decisionSource: 'system', candidateId,
        });
        return { value: { ok: false, code: 'binding-changed' } };
      }
      if (runtime.controlPending.has(key)) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: 'control-pending',
          reasonClass: 'system', decisionSource: 'system', candidateId,
        });
        return { value: { ok: false, code: 'control-pending' } };
      }
      const sync = syncEligibility(next, key, livePolicy, nowMs, draft.category);
      if (!sync.ok) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: sync.code, reasonClass: 'system',
          decisionSource: 'system', candidateId,
          ...(Number.isFinite(sync.retryAtUtcMs) ? { nextEligibleAtUtcMs: sync.retryAtUtcMs } : {}),
        });
        return { value: { ok: false, code: sync.code, retryAtUtcMs: sync.retryAtUtcMs } };
      }
      if (!sourceToggleFor(livePolicy, draft.source)) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: 'source-disabled',
          reasonClass: 'system', decisionSource: 'system', candidateId,
        });
        return { value: { ok: false, code: 'source-disabled' } };
      }
      if (livePolicy.channel !== pre.channelName) {
        appendDecision(next, scope, {
          opportunityId, source: draft.source, reasonCode: 'channel-changed',
          reasonClass: 'system', decisionSource: 'system', candidateId,
        });
        return { value: { ok: false, code: 'channel-changed' } };
      }
      const duplicate = next.candidates.find((candidate) => candidate.dedupeKey === dedupeKey || candidate.id === candidateId);
      if (duplicate) return { commit: false, value: { ok: true, duplicate: true, candidate: candidateSummary(duplicate) } };
      const target = {
        ...policyTarget(livePolicy),
        channel: livePolicy.channel,
      };
      const candidate = {
        id: candidateId, dedupeKey, scopeKey: key,
        ownerId, ...(livePolicy.owner ? { owner: clone(livePolicy.owner) } : {}),
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
        ...(livePolicy.hostWorkspaceId ? { hostWorkspaceId: livePolicy.hostWorkspaceId } : {}),
        target,
        channel: livePolicy.channel,
        source: draft.source, requestSource: draft.requestSource ?? draft.source,
        sourceRef: clone(draft.sourceRef), sourceVersion: draft.sourceVersion,
        kind: draft.kind, category: draft.category, lane: 'non-task', mergeGroup: draft.mergeGroup ?? null,
        content: contentResolved.content, contentSource: contentResolved.contentSource,
        contentLabel: contentResolved.contentLabel, contentHash: sha256(contentResolved.content),
        contentRedacted: false, contentMeta: clone(contentResolved.contentMeta ?? null),
        labels: clone(draft.labels), templateId: draft.templateId ?? null,
        opportunityId, trigger: meta.trigger ?? 'opportunity',
        decision: {
          type: 'contact', reasonCode: decision.reasonCode,
          source: resolved.decisionSource, atUtcMs: nowMs,
        },
        authorizationVersion: livePolicy.authorization.version,
        ...(finalAsync.bindingRevision !== undefined ? { bindingRevision: finalAsync.bindingRevision } : {}),
        status: 'pending', createdAtUtcMs: nowMs, updatedAtUtcMs: nowMs,
        expiresAtUtcMs: nowMs + livePolicy.candidateTtlMs,
        attempts: [], receipt: null,
        retry: { count: 0, max: maxAttempts, nextAtUtcMs: null },
        reason: null, reasonClass: null, sentAtUtcMs: null,
      };
      next.candidates.push(candidate);
      if (next.candidates.length > 1000) {
        const keep = next.candidates.filter((item) => !TERMINAL_CANDIDATE_STATUSES.has(item.status));
        const terminal = next.candidates.filter((item) => TERMINAL_CANDIDATE_STATUSES.has(item.status)).slice(-400);
        next.candidates = [...keep, ...terminal].slice(-800);
      }
      return { value: { ok: true, candidate } };
    });
    if (!created.ok) return { ok: false, code: created.code };
    if (created.value.ok !== true) {
      if (created.value.duplicate) {
        return {
          ok: true, handled: true, outcome: 'duplicate', sent: false,
          candidate: created.value.candidate, decision: clone(decision),
          reasonCode: 'duplicate', reasonClass: 'system', delivery: null,
        };
      }
      return {
        ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: clone(decision), decisionSource: resolved.decisionSource, reasonClass: 'system',
        reasonCode: created.value.code, delivery: null,
        ...(Number.isFinite(created.value.retryAtUtcMs) ? { retryAtUtcMs: created.value.retryAtUtcMs } : {}),
      };
    }
    const dispatch = await dispatchCandidate(scope, candidateId);
    if (!dispatch.ok) {
      return {
        ok: false, code: dispatch.code, handled: true, outcome: 'contact-unknown', sent: null,
        candidate: candidateSummary(state.candidates.find((item) => item.id === candidateId) ?? created.value.candidate),
        decision: clone(decision), decisionSource: resolved.decisionSource,
        reasonClass: 'delivery', reasonCode: dispatch.code, delivery: dispatch.delivery ?? null,
      };
    }
    const value = dispatch.value;
    return {
      ok: true, handled: true, outcome: value.outcome, sent: value.sent,
      candidate: value.candidate, decision: clone(decision), decisionSource: resolved.decisionSource,
      reasonCode: value.reasonCode, reasonClass: value.reasonClass, delivery: value.delivery ?? null,
      ...(value.retryAtUtcMs !== undefined ? { retryAtUtcMs: value.retryAtUtcMs } : {}),
    };
  }

  // ---- channel result mapping and dispatch -----------------------------------

  function normalizeChannelResult(channel, raw) {
    const incoming = isRecord(raw) ? raw : {};
    const rawStatus = incoming.status;
    if (incoming.channel && incoming.channel !== channel) {
      return {
        status: 'unknown', rawStatus, definitelyNotSent: false, flushed: null, messageId: incoming.messageId ?? null,
        providerRef: incoming.providerRef ?? null, reason: 'channel-mismatch', receiptMeaning: null,
      };
    }
    let status;
    if (channel === G_CONTACT_CHANNEL_LOCAL) {
      if (rawStatus === 'stored-local') status = 'stored-local';
      else if (rawStatus === 'failed') status = 'failed';
      else if (rawStatus === 'unknown') status = 'unknown';
      else if (rawStatus === 'cancelled') status = 'cancelled';
      else status = 'unknown';
    } else if (channel === G_CONTACT_CHANNEL_DSH) {
      if (rawStatus === 'inbox-accepted' || rawStatus === 'delivered') status = 'inbox-accepted';
      else if (rawStatus === 'submitted' || rawStatus === 'channel-accepted') status = 'submitted';
      else if (rawStatus === 'failed') status = 'failed';
      else if (rawStatus === 'unknown') status = 'unknown';
      else if (rawStatus === 'cancelled') status = 'cancelled';
      else status = 'unknown';
    } else {
      status = 'unknown';
    }
    let definitelyNotSent = incoming.definitelyNotSent === true && (status === 'failed' || status === 'cancelled');
    if (status === 'failed' && !definitelyNotSent) status = 'unknown';
    return {
      status, rawStatus,
      definitelyNotSent,
      flushed: incoming.flushed === true ? true : incoming.flushed === false ? false : null,
      messageId: typeof incoming.messageId === 'string' ? incoming.messageId : null,
      providerRef: typeof incoming.providerRef === 'string' ? incoming.providerRef : null,
      reason: typeof incoming.reason === 'string' ? incoming.reason : null,
      receiptMeaning: incoming.receiptMeaning ?? null,
    };
  }

  async function preAttemptCheck(scope, candidate, nowMs) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return { ...checkedScope, reasonClass: 'system' };
    // Final content gate before reserving a dispatch attempt or calling a
    // channel. This also covers a candidate restored from an older/corrupt
    // ledger: empty, placeholder or action-only text must never be sent.
    const contentCheck = validateContactContent(candidate.content);
    if (!contentCheck.ok) {
      return fail(contentCheck.code, { reasonClass: 'system', detail: contentCheck.detail });
    }
    if (candidate.bindingRevision !== undefined && checkedScope.bindingRevision !== candidate.bindingRevision) {
      return fail('binding-changed', { reasonClass: 'system' });
    }
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) return fail('contact-off', { reasonClass: 'system' });
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) return fail(ownerIssue, { reasonClass: 'system' });
    if (ownerEnforced && candidate.ownerId !== undefined && candidate.ownerId !== null
      && candidate.ownerId !== checkedScope.owner?.ownerId) return fail('g-contact-owner-changed', { reasonClass: 'system' });
    if (policy.authorization.version !== candidate.authorizationVersion) return fail('authorization-changed', { reasonClass: 'system' });
    if (runtime.controlPending.has(key)) return fail('control-pending', { reasonClass: 'system' });
    const sync = syncEligibility(state, key, policy, nowMs, candidate.category);
    if (!sync.ok) return { ...sync, reasonClass: 'system' };
    if (!sourceToggleFor(policy, candidate.source)) return fail('source-disabled', { reasonClass: 'system' });
    if (policy.channel !== candidate.channel) return fail('channel-changed', { reasonClass: 'system' });
    const channel = await describeChannel(policy.channel);
    if (!channel.ok) return fail('channel-capability-unavailable', { reasonClass: 'system' });
    if (candidate.source !== 'greeting') {
      const adapter = adapterFor(candidate.source, candidate.requestSource ?? candidate.source);
      if (!adapter || typeof adapter.verify !== 'function') return fail('source-verifier-unavailable', { reasonClass: 'system' });
      let verified;
      try {
        verified = await adapter.verify({
          scope: clone(checkedScope.scope), policy: clone(policy), ref: clone(candidate.sourceRef),
          sourceVersion: candidate.sourceVersion, nowUtcMs: nowMs,
        });
      } catch { return fail('source-verify-failed', { reasonClass: 'system' }); }
      if (!verified || verified.ok === false || verified.valid === false) {
        return fail(verified?.code ?? (verified?.status ? `source-${verified.status}` : 'source-invalid'), { reasonClass: 'system' });
      }
      if (verified.status !== undefined && !['valid', 'ok'].includes(verified.status)) {
        return fail(verified.code ?? `source-${verified.status}`, { reasonClass: 'system' });
      }
      if (verified.sourceVersion !== undefined && String(verified.sourceVersion) !== String(candidate.sourceVersion)) {
        return fail('source-changed', { reasonClass: 'system' });
      }
    }
    if (ordinaryArbiter && typeof ordinaryArbiter.reserve === 'function') {
      let gate;
      try {
        gate = await ordinaryArbiter.reserve({
          path: 'contact', scope: checkedScope.scope,
          candidate: {
            candidateId: candidate.id, eventId: candidate.opportunityId ?? candidate.id,
            source: candidate.source, category: candidate.category,
            channel: candidate.channel, mergeGroup: candidate.mergeGroup ?? null,
          },
        });
      } catch { gate = { ok: false, code: 'ordinary-arbiter-unavailable', reasonClass: 'system' }; }
      if (!gate.ok) return { ...gate, reasonClass: 'system' };
      return { ok: true, ordinaryReservationId: gate.reservationId, owner: checkedScope.owner ?? null };
    }
    return { ok: true, owner: checkedScope.owner ?? null };
  }

  function candidateSummary(candidate) {
    if (!candidate) return null;
    return {
      id: candidate.id, scopeKey: candidate.scopeKey,
      target: clone(candidate.target), channel: candidate.channel, source: candidate.source, sourceRef: clone(candidate.sourceRef),
      sourceVersion: candidate.sourceVersion, kind: candidate.kind, category: candidate.category,
      lane: candidate.lane, mergeGroup: candidate.mergeGroup ?? null,
      contentSource: candidate.contentSource, contentLabel: candidate.contentLabel,
      contentHash: candidate.contentHash, contentRedacted: candidate.contentRedacted === true,
      labels: clone(candidate.labels), opportunityId: candidate.opportunityId, trigger: candidate.trigger,
      decision: clone(candidate.decision), authorizationVersion: candidate.authorizationVersion,
      bindingRevision: candidate.bindingRevision ?? null,
      status: candidate.status, reason: candidate.reason ?? null, reasonClass: candidate.reasonClass ?? null,
      createdAtUtcMs: candidate.createdAtUtcMs, updatedAtUtcMs: candidate.updatedAtUtcMs,
      sentAtUtcMs: candidate.sentAtUtcMs ?? null, expiresAtUtcMs: candidate.expiresAtUtcMs ?? null,
      attempts: (candidate.attempts ?? []).map((attempt) => ({
        attemptId: attempt.attemptId, attemptNo: attempt.attemptNo, status: attempt.status,
        atUtcMs: attempt.atUtcMs, completedAtUtcMs: attempt.completedAtUtcMs ?? null,
        channel: attempt.channel, messageId: attempt.messageId ?? null, providerRef: attempt.providerRef ?? null,
        flushed: attempt.flushed ?? null, definitelyNotSent: attempt.definitelyNotSent === true,
        reason: attempt.reason ?? null,
      })),
      receipt: clone(candidate.receipt ?? null),
      retry: clone(candidate.retry ?? null),
    };
  }

  async function cancelBeforeDispatch(scope, candidateId, code, nowMs) {
    const key = contactScopeKey(scope);
    const committed = await mutateState((next) => {
      const candidate = next.candidates.find((item) => item.id === candidateId);
      if (!candidate) return { commit: false, value: null };
      if (['delivered', 'stored-local', 'submitted', 'unknown'].includes(candidate.status)) {
        return { commit: false, value: candidateSummary(candidate) };
      }
      const dispatching = candidate.attempts.some((attempt) => attempt.status === 'dispatching');
      if (dispatching) return { commit: false, value: candidateSummary(candidate) };
      candidate.status = 'cancelled';
      candidate.reason = code;
      candidate.reasonClass = 'system';
      candidate.updatedAtUtcMs = nowMs;
      candidate.cancelledAtUtcMs = nowMs;
      if (candidate.content) {
        candidate.contentHash = candidate.contentHash ?? sha256(candidate.content);
        candidate.content = null;
        candidate.contentRedacted = true;
      }
      appendDecision(next, scope, {
        opportunityId: candidate.opportunityId, source: candidate.source,
        reasonCode: code, reasonClass: 'system', decisionSource: 'system', candidateId: candidate.id,
      });
      return { value: candidateSummary(candidate) };
    });
    return committed.ok ? committed.value : null;
  }

  async function dispatchCandidate(scope, candidateId) {
    const key = contactScopeKey(scope);
    let lastValue = null;
    for (let attemptNo = 1; attemptNo <= maxAttempts; attemptNo += 1) {
      const candidate = state.candidates.find((item) => item.id === candidateId);
      if (!candidate) return { ok: false, code: 'candidate-not-found' };
      if (['cancelled', 'delivered', 'stored-local', 'submitted', 'unknown'].includes(candidate.status)) {
        return {
          ok: true,
          value: {
            outcome: candidate.status === 'cancelled' ? 'contact-blocked'
              : candidate.status === 'stored-local' ? 'contact-stored-local'
                : candidate.status === 'delivered' ? 'contact-delivered'
                  : candidate.status === 'submitted' ? 'contact-submitted' : 'contact-unknown',
            sent: USAGE_STATUSES.has(candidate.status),
            candidate: candidateSummary(candidate),
            reasonCode: candidate.reason ?? null,
            reasonClass: candidate.reasonClass ?? 'delivery',
            delivery: candidate.receipt ? { ...clone(candidate.receipt), status: candidate.status } : null,
          },
        };
      }
      const nowMs = Number(now());
      const check = await preAttemptCheck(scope, candidate, nowMs);
      if (!check.ok) {
        const summary = await cancelBeforeDispatch(scope, candidateId, check.code, nowMs);
        return {
          ok: true,
          value: {
            outcome: 'contact-blocked', sent: false, candidate: summary,
            reasonCode: check.code, reasonClass: 'system', delivery: null,
            ...(Number.isFinite(check.retryAtUtcMs) ? { retryAtUtcMs: check.retryAtUtcMs } : {}),
          },
        };
      }
      const ordinaryReservationId = check.ordinaryReservationId ?? null;
      const settleOrdinary = async (status) => {
        if (!ordinaryReservationId || typeof ordinaryArbiter?.settle !== 'function') return;
        try { await ordinaryArbiter.settle(ordinaryReservationId, status); } catch { /* conservative reservation remains */ }
      };
      const prepared = await mutateState((next) => {
        const current = next.candidates.find((item) => item.id === candidateId);
        if (!current) return { commit: false, value: { ok: false, code: 'candidate-not-found' } };
        if (current.status !== 'pending' && current.status !== 'failed') {
          return { commit: false, value: { ok: false, code: 'candidate-not-dispatchable', status: current.status } };
        }
        const policy = next.policies[key];
        if (!policy) return { commit: false, value: { ok: false, code: 'contact-off' } };
        if (runtime.controlPending.has(key)) {
          current.status = 'cancelled'; current.reason = 'control-pending'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          appendDecision(next, scope, {
            opportunityId: current.opportunityId, source: current.source,
            reasonCode: 'control-pending', reasonClass: 'system', decisionSource: 'system', candidateId: current.id,
          });
          return { value: { ok: false, code: 'control-pending' } };
        }
        if (policy.authorization.status !== 'active' || policy.authorization.version !== current.authorizationVersion) {
          current.status = 'cancelled'; current.reason = 'authorization-changed'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          appendDecision(next, scope, {
            opportunityId: current.opportunityId, source: current.source,
            reasonCode: 'authorization-changed', reasonClass: 'system', decisionSource: 'system', candidateId: current.id,
          });
          return { value: { ok: false, code: 'authorization-changed' } };
        }
        if (current.expiresAtUtcMs !== null && nowMs > current.expiresAtUtcMs) {
          current.status = 'expired'; current.reason = 'candidate-expired'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs;
          return { value: { ok: false, code: 'candidate-expired' } };
        }
        const sync = syncEligibility(next, key, policy, nowMs, current.category);
        if (!sync.ok) {
          current.status = 'cancelled'; current.reason = sync.code; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          appendDecision(next, scope, {
            opportunityId: current.opportunityId, source: current.source,
            reasonCode: sync.code, reasonClass: 'system', decisionSource: 'system', candidateId: current.id,
            ...(Number.isFinite(sync.retryAtUtcMs) ? { nextEligibleAtUtcMs: sync.retryAtUtcMs } : {}),
          });
          return { value: { ok: false, code: sync.code, retryAtUtcMs: sync.retryAtUtcMs } };
        }
        if (!sourceToggleFor(policy, current.source)) {
          current.status = 'cancelled'; current.reason = 'source-disabled'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          return { value: { ok: false, code: 'source-disabled' } };
        }
        if (policy.channel !== current.channel) {
          current.status = 'cancelled'; current.reason = 'channel-changed'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          return { value: { ok: false, code: 'channel-changed' } };
        }
        if (current.attempts.some((attempt) => attempt.status === 'dispatching')) {
          return { commit: false, value: { ok: false, code: 'already-dispatching' } };
        }
        if (current.content === null || current.content === undefined) {
          current.status = 'cancelled'; current.reason = 'content-unavailable'; current.reasonClass = 'system';
          current.updatedAtUtcMs = nowMs; current.cancelledAtUtcMs = nowMs;
          return { value: { ok: false, code: 'content-unavailable' } };
        }
        const attempt = {
          attemptId: newId('gcatt'), attemptNo, status: 'dispatching', result: 'dispatching',
          atUtcMs: nowMs, completedAtUtcMs: null, channel: current.channel,
          idempotencyKey: sha256(`${current.id}|${attemptNo}|${nowMs}|${Math.random()}`).slice(0, 40),
          messageId: null, providerRef: null, flushed: null, definitelyNotSent: false, reason: null,
          authorizationVersion: current.authorizationVersion, bindingRevision: current.bindingRevision ?? null,
        };
        current.attempts.push(attempt);
        current.status = 'pending';
        current.updatedAtUtcMs = nowMs;
        current.retry = { count: attemptNo - 1, max: maxAttempts, nextAtUtcMs: null };
        return {
          value: {
            ok: true, attempt: clone(attempt),
            target: clone(current.target), content: current.content,
            contentSource: current.contentSource, contentLabel: current.contentLabel,
            channel: current.channel, authorizationVersion: current.authorizationVersion,
          },
        };
      });
      if (!prepared.ok) { await settleOrdinary('cancelled'); return { ok: false, code: prepared.code }; }
      if (prepared.value.ok !== true) {
        await settleOrdinary('cancelled');
        return {
          ok: true,
          value: {
            outcome: 'contact-blocked', sent: false,
            candidate: candidateSummary(state.candidates.find((item) => item.id === candidateId) ?? candidate),
            reasonCode: prepared.value.code, reasonClass: 'system', delivery: null,
            ...(Number.isFinite(prepared.value.retryAtUtcMs) ? { retryAtUtcMs: prepared.value.retryAtUtcMs } : {}),
          },
        };
      }
      const { attempt, target, content, channel } = prepared.value;
      if (ownerEnforced) {
        // Re-check the trusted binding after every await and immediately before
        // the channel adapter runs. Nothing is sent once the owner changed.
        const lateOwner = await resolveCurrentOwner(scope);
        const issue = ownerProblem(state.policies[key] ?? null, lateOwner);
        if (issue) {
          await settleOrdinary('cancelled');
          await mutateState((next) => {
            const cur = next.candidates.find((item) => item.id === candidateId);
            if (!cur) return { commit: false, value: null };
            const att = cur.attempts.find((item) => item.attemptId === attempt.attemptId);
            const at = Number(now());
            if (att) { att.status = 'cancelled'; att.result = 'cancelled'; att.reason = issue; att.completedAtUtcMs = at; }
            cur.status = 'cancelled'; cur.reason = issue; cur.reasonClass = 'system';
            cur.updatedAtUtcMs = at; cur.cancelledAtUtcMs = at;
            if (cur.content) { cur.contentHash = cur.contentHash ?? sha256(cur.content); cur.content = null; cur.contentRedacted = true; }
            return { value: null };
          });
          return { ok: true, value: {
            outcome: 'contact-blocked', sent: false,
            candidate: candidateSummary(state.candidates.find((item) => item.id === candidateId) ?? candidate),
            reasonCode: issue, reasonClass: 'system', delivery: null,
          } };
        }
      }
      const controller = new AbortController();
      runtime.inflight.set(attempt.attemptId, { controller, scopeKey: key, candidateId });
      if (runtime.controlPending.has(key)) {
        try { controller.abort(); } catch { /* ignore */ }
      }
      let raw;
      try {
        raw = await registry.send(channel, {
          candidateId, idempotencyKey: attempt.idempotencyKey,
          target, content, contentSource: prepared.value.contentSource,
          contentLabel: prepared.value.contentLabel,
          authorizationVersion: prepared.value.authorizationVersion,
          signal: controller.signal,
        });
      } catch {
        raw = { status: 'unknown', channel, reason: 'adapter-threw', definitelyNotSent: false };
      } finally {
        runtime.inflight.delete(attempt.attemptId);
      }
      const normalized = normalizeChannelResult(channel, raw);
      const committed = await mutateState((next) => {
        const current = next.candidates.find((item) => item.id === candidateId);
        const currentAttempt = current?.attempts.find((item) => item.attemptId === attempt.attemptId);
        if (!current || !currentAttempt) {
          return { commit: false, value: { ok: false, code: 'candidate-disappeared', delivery: { status: 'unknown', reason: 'candidate-disappeared' } } };
        }
        const resultNow = Number(now());
        currentAttempt.status = normalized.status;
        currentAttempt.result = normalized.status;
        currentAttempt.messageId = normalized.messageId;
        currentAttempt.providerRef = normalized.providerRef;
        currentAttempt.flushed = normalized.flushed;
        currentAttempt.definitelyNotSent = normalized.definitelyNotSent;
        currentAttempt.reason = normalized.reason;
        currentAttempt.completedAtUtcMs = resultNow;
        currentAttempt.receiptMeaning = normalized.receiptMeaning;
        current.updatedAtUtcMs = resultNow;
        let retryable = false;
        if (normalized.status === 'stored-local' || normalized.status === 'inbox-accepted'
          || normalized.status === 'submitted' || normalized.status === 'unknown') {
          current.status = normalized.status === 'inbox-accepted' ? 'delivered' : normalized.status;
          current.sentAtUtcMs = current.sentAtUtcMs ?? (normalized.status === 'inbox-accepted'
            ? (Number.isFinite(raw?.acceptedAtUtcMs) ? raw.acceptedAtUtcMs : resultNow) : attempt.atUtcMs);
          current.reason = normalized.reason;
          current.reasonClass = 'delivery';
          const receipt = {
            kind: normalized.status, channel,
            messageId: normalized.messageId, providerRef: normalized.providerRef,
            flushed: normalized.flushed, atUtcMs: resultNow,
            ...(normalized.receiptMeaning ? { meaning: normalized.receiptMeaning } : {}),
            ...(normalized.status === 'inbox-accepted' ? { meaning: 'inbox-persisted' } : {}),
            ...(normalized.status === 'stored-local' ? { meaning: 'stored-in-local-reminder-store' } : {}),
          };
          current.receipt = receipt;
          if (normalized.status === 'stored-local') {
            next.localReminders.push({
              id: newId('grem2'), candidateId: current.id, scopeKey: current.scopeKey, ownerId: current.ownerId ?? null,
              content: content, contentSource: current.contentSource, contentHash: current.contentHash,
              createdAtUtcMs: resultNow, status: 'stored-local', channel,
            });
            if (next.localReminders.length > 300) next.localReminders = next.localReminders.slice(-300);
          }
        } else if (normalized.status === 'failed') {
          const policy = next.policies[key];
          const controlBlocked = runtime.controlPending.has(key) || !policy
            || policy.authorization.status !== 'active' || policy.authorization.version !== current.authorizationVersion
            || !syncEligibility(next, key, policy, resultNow, current.category).ok;
          if (controlBlocked) {
            current.status = 'cancelled';
            current.reason = 'delivery-failed-and-contact-blocked';
            current.reasonClass = 'system';
            current.cancelledAtUtcMs = resultNow;
            if (current.content) {
              current.contentHash = current.contentHash ?? sha256(current.content);
              current.content = null; current.contentRedacted = true;
            }
          } else {
            current.status = 'failed';
            current.reason = normalized.reason ?? 'delivery-failed';
            current.reasonClass = 'delivery';
            current.retry = { count: attemptNo, max: maxAttempts, nextAtUtcMs: null };
            retryable = attemptNo < maxAttempts && !runtime.controlPending.has(key);
          }
          current.receipt = null;
        } else if (normalized.status === 'cancelled') {
          current.status = 'cancelled';
          current.reason = normalized.reason ?? 'channel-cancelled';
          current.reasonClass = 'delivery';
          current.cancelledAtUtcMs = resultNow;
          current.receipt = null;
        } else {
          current.status = 'unknown';
          current.reason = normalized.reason ?? 'result-unknown';
          current.reasonClass = 'delivery';
          current.sentAtUtcMs = current.sentAtUtcMs ?? attempt.atUtcMs;
          current.receipt = { kind: 'unknown', channel, messageId: normalized.messageId, providerRef: normalized.providerRef, atUtcMs: resultNow };
        }
        const outcome = current.status === 'delivered' ? 'contact-delivered'
          : current.status === 'stored-local' ? 'contact-stored-local'
            : current.status === 'submitted' ? 'contact-submitted'
              : current.status === 'failed' ? 'contact-failed'
                : current.status === 'unknown' ? 'contact-unknown'
                  : 'contact-blocked';
        return {
          value: {
            outcome, sent: USAGE_STATUSES.has(current.status),
            candidate: candidateSummary(current), retryable,
            reasonCode: normalized.reason ?? current.reason ?? null,
            reasonClass: current.reasonClass ?? 'delivery',
            delivery: {
              status: normalized.status, channel, messageId: normalized.messageId,
              providerRef: normalized.providerRef, flushed: normalized.flushed,
              definitelyNotSent: normalized.definitelyNotSent, reason: normalized.reason,
              receiptMeaning: normalized.receiptMeaning,
              attemptNo, idempotencyKey: attempt.idempotencyKey,
            },
          },
        };
      });
      if (!committed.ok) {
        // A send may have happened and no durable state exists for it. Keep the
        // shared ordinary reservation until TTL instead of freeing capacity.
        return {
          ok: false, code: committed.code,
          delivery: { status: 'unknown', reason: 'state-commit-failed', channel, messageId: normalized.messageId, attemptNo },
        };
      }
      if (committed.value.ok === false) {
        return { ok: false, code: committed.value.code ?? 'candidate-disappeared', delivery: committed.value.delivery };
      }
      lastValue = committed.value;
      if (committed.value.retryable) {
        await settleOrdinary('cancelled');
        continue;
      }
      if (committed.value.sent === true
        || ['contact-unknown', 'contact-delivered', 'contact-stored-local', 'contact-submitted'].includes(committed.value.outcome)) {
        await settleOrdinary('committed');
      } else {
        await settleOrdinary('cancelled');
      }
      return { ok: true, value: lastValue };
    }
    return {
      ok: true,
      value: lastValue ?? {
        outcome: 'contact-failed', sent: false, candidate: candidateSummary(state.candidates.find((item) => item.id === candidateId)),
        reasonCode: 'max-attempts', reasonClass: 'delivery', delivery: null,
      },
    };
  }

  // ---- candidate preview / explicit triggers ---------------------------------

  async function previewCandidate(scope, request = {}) {
    prunePreviews();
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) return fail('contact-not-enabled');
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) return fail(ownerIssue);
    const nowMs = Number(now());
    const built = await buildDraft(checkedScope.scope, request, policy, { nowMs });
    if (!built.ok) return built;
    const draft = built.draft;
    const channel = await describeChannel(policy.channel);
    const target = await targetView(checkedScope.scope, policy);
    const sync = syncEligibility(state, key, policy, nowMs, draft.category);
    let unifiedGate = null;
    if (sync.ok && ordinaryArbiter && typeof ordinaryArbiter.peek === 'function') {
      try {
        unifiedGate = await ordinaryArbiter.peek({
          path: 'contact', scope: checkedScope.scope,
          candidate: {
            source: draft.source, category: draft.category, channel: policy.channel,
            mergeGroup: draft.mergeGroup ?? null,
          },
        });
      } catch { unifiedGate = { ok: false, code: 'ordinary-arbiter-unavailable', reasonClass: 'system' }; }
    }
    const blocked = !sync.ok ? sync : (unifiedGate && !unifiedGate.ok ? unifiedGate : null);
    const previewId = newId('gcv');
    const confirmationToken = token();
    const expiresAtUtcMs = nowMs + previewTtlMs;
    previews.set(previewId, {
      kind: 'candidate', previewId, confirmationToken, expiresAtUtcMs, scope: checkedScope.scope, scopeKey: key,
      owner: checkedScope.owner ?? null,
      bindingRevision: checkedScope.bindingRevision, policyVersion: policy.authorization.version,
      baseRevision: state.revision, policyChannel: policy.channel, draft, createdAtUtcMs: nowMs,
    });
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs,
      preview: {
        candidate: {
          source: draft.source, sourceRef: clone(draft.sourceRef), sourceVersion: draft.sourceVersion,
          kind: draft.kind, category: draft.category, lane: 'non-task', mergeGroup: draft.mergeGroup ?? null,
          content: draft.content, contentSource: draft.contentSource, contentLabel: draft.contentLabel,
          contentPendingModel: draft.contentPendingModel === true, labels: clone(draft.labels),
          templateId: draft.templateId ?? null,
        },
        target,
        channel: channel.ok ? channel.capability : { available: false, reason: channel.code },
        policy: {
          phase: policy.authorization.status, authorizationVersion: policy.authorization.version,
          channel: policy.channel, sourceKeeper: true,
        },
        decision: {
          mode: policy.model?.enabled === true ? 'hidden-provider-then-rules-fallback' : 'rules',
          note: 'The voluntary decision executes at submit; preview/confirm does not guarantee contact.',
        },
        eligibleNow: !blocked,
        blockedReason: blocked ? blocked.code : null,
        retryAtUtcMs: blocked && Number.isFinite(blocked.retryAtUtcMs) ? blocked.retryAtUtcMs : null,
        stop: { pause: 'contact.pause', stop: 'contact-stop-keep-learning-heartbeat', temporaryPause: '今晚别主动找我' },
        sendable: !blocked && policy.authorization.status === 'active' && channel.ok
          && channel.capability?.available === true && !runtime.controlPending.has(key),
      },
    };
  }

  async function rejectCandidatePreview(scope, { previewId, confirmationToken, confirm, reason } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const pending = previews.get(previewId);
    if (!pending || pending.kind !== 'candidate') return fail('preview-not-found');
    if (pending.confirmationToken !== confirmationToken) return fail('preview-token-mismatch');
    if (Number(now()) > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    if (pending.scopeKey !== contactScopeKey(checkedScope.scope)) return fail('target-scope-mismatch');
    previews.delete(previewId);
    if (ownerEnforced && (!pending.owner || !checkedScope.owner || !sameOwner(pending.owner, checkedScope.owner))) {
      return fail('owner-changed');
    }
    let sourceHook = { ok: true, skipped: true };
    if (pending.draft.source !== 'greeting') {
      const adapter = adapterFor(pending.draft.source, pending.draft.requestSource);
      if (adapter && typeof adapter.reject === 'function') {
        try {
          sourceHook = await adapter.reject({
            scope: clone(checkedScope.scope), policy: clone(state.policies[pending.scopeKey] ?? null),
            ref: clone(pending.draft.sourceRef), sourceVersion: pending.draft.sourceVersion,
            nowUtcMs: Number(now()), reason: typeof reason === 'string' ? reason : 'user-rejected',
          });
        } catch { sourceHook = { ok: false, code: 'source-reject-failed' }; }
      }
    }
    return { ok: true, rejected: true, previewId, sourceHook };
  }

  async function submitCandidate(scope, { previewId, confirmationToken, confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const pending = previews.get(previewId);
    if (!pending || pending.kind !== 'candidate') return fail('preview-not-found');
    if (pending.confirmationToken !== confirmationToken) return fail('preview-token-mismatch');
    previews.delete(previewId);
    const nowMs = Number(now());
    if (nowMs > pending.expiresAtUtcMs) return fail('preview-expired');
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    if (pending.scopeKey !== contactScopeKey(checkedScope.scope)) return fail('target-scope-mismatch');
    if (pending.bindingRevision !== undefined && checkedScope.bindingRevision !== pending.bindingRevision) {
      return fail('binding-changed');
    }
    if (ownerEnforced && (!pending.owner || !checkedScope.owner || !sameOwner(pending.owner, checkedScope.owner))) {
      return fail('owner-changed');
    }
    const policy = state.policies[pending.scopeKey];
    if (!policy) return fail('contact-not-enabled');
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) return fail(ownerIssue);
    if (policy.authorization.version !== pending.policyVersion) return fail('preview-stale');
    if (policy.channel !== pending.policyChannel) return fail('preview-stale');
    return await processDraft(checkedScope.scope, pending.draft, {
      opportunityId: `candidate-preview:${previewId}`, trigger: 'explicit-preview',
    });
  }

  async function runOpportunity(scope, opportunity = {}, opts = {}) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    if (!isRecord(opportunity)) return fail('opportunity-required');
    const opportunityId = nonEmpty(opportunity.opportunityId ?? opportunity.eventId ?? opportunity.id);
    if (!opportunityId) return fail('opportunity-id-required');
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) {
      return {
        ok: true, handled: true, outcome: 'contact-disabled', sent: false, candidate: null,
        decision: null, reasonCode: 'contact-off', reasonClass: 'system', delivery: null,
      };
    }
    const ownerIssue = ownerProblem(policy, checkedScope.owner);
    if (ownerIssue) {
      return { ok: true, handled: true, outcome: 'contact-blocked', sent: false, candidate: null,
        decision: null, reasonCode: ownerIssue, reasonClass: 'system', delivery: null };
    }
    const nowMs = Number(now());
    const built = await buildDraft(checkedScope.scope, opportunity, policy, { nowMs });
    if (!built.ok) {
      const rec = await recordDecision(checkedScope.scope, {
        opportunityId, source: canonicalContactSource(opportunity.source) ?? opportunity.source ?? null,
        reasonCode: built.code, reasonClass: 'system', decisionSource: 'system', candidateId: null,
      });
      if (!rec.ok) return rec;
      return {
        ok: true, handled: true, outcome: built.code === 'no-content-source' ? 'no-content-source' : 'contact-blocked',
        sent: false, candidate: null, decision: null, reasonCode: built.code, reasonClass: 'system', delivery: null,
      };
    }
    return await processDraft(checkedScope.scope, built.draft, {
      opportunityId, trigger: typeof opportunity.trigger === 'string' ? opportunity.trigger : (opts.trigger ?? 'opportunity'),
    });
  }

  // ---- readback / cancellation ------------------------------------------------

  async function readbackCandidate(scope, candidateId) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const candidate = state.candidates.find((item) => item.id === candidateId);
    if (!candidate) return fail('candidate-not-found');
    if (candidate.scopeKey !== key) return fail('target-scope-mismatch');
    if (ownerEnforced && candidate.ownerId !== undefined && candidate.ownerId !== null
      && candidate.ownerId !== checkedScope.owner?.ownerId) return fail('g-contact-owner-changed');
    if (['delivered', 'stored-local'].includes(candidate.status)) {
      return { ok: true, changed: false, candidate: candidateSummary(candidate), readback: null };
    }
    const attempts = candidate.attempts ?? [];
    const last = [...attempts].reverse().find((attempt) => attempt.messageId || attempt.providerRef || attempt.idempotencyKey);
    if (!last) return { ok: true, changed: false, candidate: candidateSummary(candidate), readback: null };
    const readback = await registry.readback(candidate.channel, {
      candidateId: candidate.id, channel: candidate.channel,
      sessionId: candidate.sessionId, workspaceId: candidate.workspaceId,
      hostWorkspaceId: candidate.hostWorkspaceId,
      messageId: last.messageId ?? last.providerRef ?? null,
      providerRef: last.providerRef ?? null, idempotencyKey: last.idempotencyKey ?? null,
      target: clone(candidate.target),
    });
    if (!readback || readback.ok === false) {
      return {
        ok: false, code: readback?.code ?? 'readback-unavailable',
        unavailable: readback?.unavailable === true,
        candidate: candidateSummary(candidate),
      };
    }
    const found = readback.found === true || ['inbox-accepted', 'delivered', 'stored-local'].includes(readback.status);
    const definitelyNotSent = readback.definitelyNotSent === true
      && (readback.status === 'not-delivered' || readback.status === 'not-found');
    const committed = await mutateState((next) => {
      const current = next.candidates.find((item) => item.id === candidateId);
      if (!current) return { commit: false, value: fail('candidate-not-found') };
      const attempt = [...(current.attempts ?? [])].reverse().find((item) => item.attemptId === last.attemptId);
      const at = Number(now());
      current.lastReadback = {
        atUtcMs: at, status: readback.status ?? (found ? 'found' : 'unknown'), found: found ? true : (readback.found === false ? false : null),
        via: readback.via ?? null, reason: readback.reason ?? null,
      };
      if (attempt) {
        attempt.readback = clone(current.lastReadback);
        if (typeof readback.definitelyNotSent === 'boolean') attempt.readbackDefinitelyNotSent = readback.definitelyNotSent;
      }
      if (found) {
        const local = current.channel === G_CONTACT_CHANNEL_LOCAL;
        current.status = local ? 'stored-local' : 'delivered';
        current.updatedAtUtcMs = at;
        current.reason = 'readback-confirmed';
        current.reasonClass = 'delivery';
        current.sentAtUtcMs = current.sentAtUtcMs ?? (Number.isFinite(readback.atUtcMs) ? readback.atUtcMs : at);
        current.receipt = {
          ...(current.receipt ?? {}), kind: local ? 'stored-local' : 'inbox-accepted',
          channel: current.channel, atUtcMs: at,
          messageId: readback.messageId ?? last.messageId ?? current.receipt?.messageId ?? null,
          providerRef: readback.providerRef ?? last.providerRef ?? null,
          flushed: current.channel === G_CONTACT_CHANNEL_DSH ? true : null,
          meaning: local ? 'stored-in-local-reminder-store' : 'inbox-persisted',
          readbackVia: readback.via ?? null,
        };
        if (attempt) {
          attempt.status = local ? 'stored-local' : 'inbox-accepted';
          attempt.result = current.status;
          attempt.reason = 'readback-confirmed';
          attempt.completedAtUtcMs = attempt.completedAtUtcMs ?? at;
          if (local) {
            const exists = (next.localReminders ?? []).some((reminder) => reminder.candidateId === current.id);
            if (!exists && current.content !== null) {
              next.localReminders.push({
                id: newId('grem2'), candidateId: current.id, scopeKey: current.scopeKey, ownerId: current.ownerId ?? null,
                content: current.content, contentSource: current.contentSource, contentHash: current.contentHash,
                createdAtUtcMs: at, status: 'stored-local', channel: current.channel,
              });
            }
          }
        }
        return { value: { ok: true, changed: true } };
      }
      if (definitelyNotSent) {
        current.status = 'failed';
        current.reason = 'readback-not-sent';
        current.reasonClass = 'delivery';
        current.updatedAtUtcMs = at;
        current.retry = { count: current.attempts.length, max: maxAttempts, nextAtUtcMs: null };
        if (attempt) { attempt.status = 'failed'; attempt.result = 'failed'; attempt.reason = 'readback-not-sent'; attempt.completedAtUtcMs = at; }
        return { value: { ok: true, changed: true } };
      }
      if (current.status === 'submitted') {
        current.status = 'unknown';
        current.reason = 'readback-not-found-not-definitive';
        current.reasonClass = 'delivery';
        current.updatedAtUtcMs = at;
        return { value: { ok: true, changed: true } };
      }
      if (current.status === 'unknown') {
        current.reason = 'readback-not-found-not-definitive';
        current.updatedAtUtcMs = at;
        return { value: { ok: true, changed: true } };
      }
      return { commit: false, value: { ok: true, changed: false } };
    });
    if (!committed.ok) return committed;
    if (!committed.value.ok) return committed.value;
    return {
      ok: true, changed: committed.value.changed,
      candidate: candidateSummary(state.candidates.find((item) => item.id === candidateId)),
      readback: { found: found ? true : (readback.found === false ? false : null), status: readback.status ?? null, via: readback.via ?? null },
    };
  }

  async function cancelCandidate(scope, candidateId, { confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const candidate = state.candidates.find((item) => item.id === candidateId);
    if (!candidate) return fail('candidate-not-found');
    if (candidate.scopeKey !== key) return fail('target-scope-mismatch');
    if (ownerEnforced && candidate.ownerId !== undefined && candidate.ownerId !== null
      && candidate.ownerId !== checkedScope.owner?.ownerId) return fail('g-contact-owner-changed');
    if (['delivered', 'stored-local'].includes(candidate.status)) {
      return fail('cannot-cancel-after-delivery', { candidate: candidateSummary(candidate) });
    }
    if (candidate.attempts.some((attempt) => attempt.status === 'dispatching')) {
      return fail('candidate-in-progress');
    }
    if (['pending', 'waiting', 'failed'].includes(candidate.status)) {
      const committed = await mutateState((next) => {
        const current = next.candidates.find((item) => item.id === candidateId);
        if (!current) return { commit: false, value: fail('candidate-not-found') };
        current.status = 'cancelled';
        current.reason = 'user-cancelled';
        current.reasonClass = 'delivery';
        current.updatedAtUtcMs = Number(now());
        current.cancelledAtUtcMs = Number(now());
        if (current.content) {
          current.contentHash = current.contentHash ?? sha256(current.content);
          current.content = null; current.contentRedacted = true;
        }
        return { value: candidateSummary(current) };
      });
      return committed.ok ? { ok: true, changed: true, retracted: false, candidate: committed.value } : committed;
    }
    const last = [...candidate.attempts].reverse().find((attempt) => attempt.messageId || attempt.providerRef);
    if (!last) return { ok: true, changed: false, retracted: false, candidate: candidateSummary(candidate) };
    const canceled = await registry.cancel(candidate.channel, {
      candidateId: candidate.id, channel: candidate.channel,
      sessionId: candidate.sessionId, workspaceId: candidate.workspaceId,
      messageId: last.messageId ?? last.providerRef, providerRef: last.providerRef ?? null,
      target: clone(candidate.target),
    });
    if (!canceled || canceled.ok === false) {
      return {
        ok: false, code: canceled?.code ?? 'cancel-unavailable',
        retracted: canceled?.retracted === true, candidate: candidateSummary(candidate),
      };
    }
    if (canceled.retracted !== true) {
      return { ok: true, changed: false, retracted: false, candidate: candidateSummary(candidate), reason: canceled.reason ?? null };
    }
    const committed = await mutateState((next) => {
      const current = next.candidates.find((item) => item.id === candidateId);
      if (!current) return { commit: false, value: fail('candidate-not-found') };
      current.status = 'cancelled';
      current.reason = 'host-cancelled-before-claim';
      current.reasonClass = 'delivery';
      current.updatedAtUtcMs = Number(now());
      current.cancelledAtUtcMs = Number(now());
      if (current.content) {
        current.contentHash = current.contentHash ?? sha256(current.content);
        current.content = null; current.contentRedacted = true;
      }
      return { value: candidateSummary(current) };
    });
    return committed.ok ? { ok: true, changed: true, retracted: true, candidate: committed.value } : committed;
  }

  // ---- contact controls --------------------------------------------------------

  function safeSettingsOf(policy) {
    return {
      timeZone: policy.timeZone, quiet: clone(policy.quiet), limits: clone(policy.limits),
      templates: clone(policy.templates), candidateTtlMs: policy.candidateTtlMs,
    };
  }

  function settingsDiffOf(before, after) {
    const out = [];
    if (!isRecord(before) || !isRecord(after)) return out;
    for (const field of ['timeZone', 'quiet', 'limits', 'templates', 'candidateTtlMs']) {
      if (JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null)) {
        out.push({ field, before: clone(before[field] ?? null), after: clone(after[field] ?? null) });
      }
    }
    return out;
  }

  async function previewContactControl(scope, request = {}) {
    prunePreviews();
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key];
    if (!policy) return fail('contact-not-enabled');
    const nowMs = Number(now());
    let parsed;
    let inputKind;
    if (typeof request.text === 'string' && request.text.trim()) {
      parsed = parseContactControl(request.text, { nowUtcMs: nowMs, timeZone: policy.timeZone });
      inputKind = 'phrase';
    } else {
      let form = isRecord(request.form) ? { ...request.form } : { ...request };
      if (!form.action && form.type) form.action = form.type;
      if (form.action === 'temporary-pause') {
        if (form.timeZone === undefined) form.timeZone = policy.timeZone;
        if (form.timeZone !== policy.timeZone) return fail('time-zone-mismatch');
      }
      parsed = normalizeContactControlForm(form, { nowUtcMs: nowMs });
      inputKind = 'form';
    }
    if (!parsed.ok) return parsed;
    const action = parsed.action;
    if (!G_CONTACT_CONTROL_ACTIONS.includes(action.action)) return fail('unknown-contact-control-action');
    if (action.action === 'restore-settings' && !isRecord(policy.settingsSnapshot)) {
      return fail('no-previous-settings');
    }
    const scopedCandidates = state.candidates.filter((candidate) => candidate.scopeKey === key);
    const open = scopedCandidates.filter((candidate) => ['pending', 'waiting'].includes(candidate.status));
    const nativeOpen = open.filter((candidate) => candidate.channel === G_CONTACT_CHANNEL_DSH);
    let change = {};
    if (action.action === 'temporary-pause') {
      change = {
        temporaryPauseUntilUtcMs: action.expiresAtUtcMs, temporaryPauseUntilLocal: action.expiresAtLocal,
        timeZone: action.timeZone, utcOffset: action.utcOffset,
        authorizationStatusUnchanged: policy.authorization.status,
        cancelsPendingContact: true, keepsLearningAndHeartbeat: true,
      };
    } else if (action.action === 'local-only') {
      change = {
        channel: { from: policy.channel, to: G_CONTACT_CHANNEL_LOCAL }, nativeEnabled: false,
        localRemindersRemain: true, cancelsPendingNative: true,
        authorizationVersionWillBump: policy.channel !== G_CONTACT_CHANNEL_LOCAL,
        oldChannelGrantsRestored: false,
      };
    } else if (action.action === 'contact-stop-keep-learning-heartbeat') {
      change = {
        authorization: { from: policy.authorization.status, to: 'stopped' },
        authorizationVersionWillBump: true, cancelsPendingContact: true,
        keepsLearningAndHeartbeat: true, oldAuthorizationRestored: false, oldChannelGrantsRestored: false,
        restoreRequiresFreshPreview: true,
      };
    } else if (action.action === 'restore-settings') {
      change = {
        restore: 'settings-only', settingsDiff: settingsDiffOf(policy.settingsSnapshot, safeSettingsOf(policy)),
        authorizationStatusPreserved: policy.authorization.status, channelPreserved: policy.channel,
        authorizationRestored: false, channelGrantsRestored: false, sourceGrantsRestored: false,
        modelPermissionRestored: false, requiresFreshConfirmation: true,
      };
    }
    const previewId = newId('gcc');
    const confirmationToken = token();
    const expiresAtUtcMs = nowMs + previewTtlMs;
    previews.set(previewId, {
      kind: 'contact-control', previewId, confirmationToken, expiresAtUtcMs, scope: checkedScope.scope, scopeKey: key,
      bindingRevision: checkedScope.bindingRevision, baseRevision: state.revision, action, createdAtUtcMs: nowMs,
      inputKind,
    });
    const target = await targetView(checkedScope.scope, policy);
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, action: clone(action),
      preview: {
        inputKind, action: action.action, mode: action.mode, requiresConfirmation: action.requiresConfirmation,
        target, current: {
          phase: policy.authorization.status, channel: policy.channel,
          authorizationVersion: policy.authorization.version,
          temporaryPause: policy.temporaryPause ?? null,
          settings: safeSettingsOf(policy),
        },
        effects: clone(action.effects), change,
        pendingContactCandidates: open.length, pendingNativeCandidates: nativeOpen.length,
        settingsDiff: action.action === 'restore-settings' ? settingsDiffOf(policy.settingsSnapshot, safeSettingsOf(policy)) : [],
        notes: [
          'Q492 contact-control actions affect contact only; this service does not call or mutate learning, diary, C mood or A heartbeat.',
          'Restore is settings-only and never restores authorization status, channel grants, source toggles or model permission.',
        ],
      },
    };
  }

  async function applyContactControl(scope, { previewId, confirmationToken, confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const pending = previews.get(previewId);
    if (!pending || pending.kind !== 'contact-control') return fail('preview-not-found');
    if (pending.confirmationToken !== confirmationToken) return fail('preview-token-mismatch');
    if (Number(now()) > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    if (pending.scopeKey !== contactScopeKey(checkedScope.scope)) return fail('target-scope-mismatch');
    if (pending.bindingRevision !== undefined && checkedScope.bindingRevision !== pending.bindingRevision) {
      previews.delete(previewId);
      return fail('binding-changed');
    }
    const key = pending.scopeKey;
    runtime.controlPending.add(key);
    abortScope(key);
    let result;
    try {
      result = await mutateState((next) => {
        if (pending.baseRevision !== state.revision) return { commit: false, value: fail('revision-conflict') };
        const policy = next.policies[key];
        if (!policy) return { commit: false, value: fail('contact-not-enabled') };
        const nowMs = Number(now());
        const action = pending.action;
        const ownerIssue = ownerProblem(policy, checkedScope.owner);
        // Stopping/temporarily pausing is always allowed; changing settings or
        // the channel requires the verified fish that owns the policy.
        if (ownerIssue && !['contact-stop-keep-learning-heartbeat', 'temporary-pause'].includes(action.action)) {
          return { commit: false, value: fail(ownerIssue) };
        }
        if (action.action === 'temporary-pause') {
          policy.temporaryPause = {
            untilUtcMs: action.expiresAtUtcMs, timeZone: action.timeZone, setAtUtcMs: nowMs,
          };
          policy.updatedAtUtcMs = nowMs;
          const cancelled = cancelOpenCandidates(next, key, 'temporary-pause', nowMs);
          return {
            value: {
              ok: true, changed: true, action: clone(action), phase: policy.authorization.status,
              temporaryPause: clone(policy.temporaryPause), cancelledCandidateIds: cancelled,
              authorization: clone(policy.authorization),
            },
          };
        }
        if (action.action === 'local-only') {
          if (policy.channel === G_CONTACT_CHANNEL_LOCAL) {
            return { commit: false, value: { ok: true, changed: false, action: clone(action), phase: policy.authorization.status, channel: policy.channel } };
          }
          policy.settingsSnapshot = safeSettingsOf(policy);
          policy.channel = G_CONTACT_CHANNEL_LOCAL;
          policy.authorization.version += 1;
          policy.authorization.updatedAtUtcMs = nowMs;
          policy.updatedAtUtcMs = nowMs;
          const cancelled = cancelOpenCandidates(next, key, 'channel-restricted-local-only', nowMs);
          return {
            value: {
              ok: true, changed: true, action: clone(action), phase: policy.authorization.status,
              channel: policy.channel, authorization: clone(policy.authorization),
              cancelledCandidateIds: cancelled,
            },
          };
        }
        if (action.action === 'contact-stop-keep-learning-heartbeat') {
          if (policy.authorization.status === 'stopped') {
            return { commit: false, value: {
              ok: true, changed: false, action: clone(action), phase: 'stopped',
              channel: policy.channel, authorization: clone(policy.authorization),
            } };
          }
          policy.settingsSnapshot = safeSettingsOf(policy);
          policy.authorization.status = 'stopped';
          policy.authorization.version += 1;
          policy.authorization.updatedAtUtcMs = nowMs;
          policy.updatedAtUtcMs = nowMs;
          const cancelled = cancelOpenCandidates(next, key, 'contact-stop-keep-learning-heartbeat', nowMs);
          hideLocalReminders(next, key, nowMs);
          return {
            value: {
              ok: true, changed: true, action: clone(action), phase: 'stopped',
              authorization: clone(policy.authorization), cancelledCandidateIds: cancelled,
              keepsLearningAndHeartbeat: true,
            },
          };
        }
        if (action.action === 'restore-settings') {
          if (!isRecord(policy.settingsSnapshot)) {
            return { commit: false, value: fail('no-previous-settings') };
          }
          const before = safeSettingsOf(policy);
          const snapshot = clone(policy.settingsSnapshot);
          const diff = settingsDiffOf(snapshot, before);
          if (diff.length === 0) {
            return { commit: false, value: {
              ok: true, changed: false, action: clone(action), phase: policy.authorization.status,
              channel: policy.channel, authorization: clone(policy.authorization),
            } };
          }
          policy.timeZone = snapshot.timeZone;
          policy.quiet = clone(snapshot.quiet);
          policy.limits = clone(snapshot.limits);
          policy.templates = clone(snapshot.templates);
          policy.candidateTtlMs = snapshot.candidateTtlMs;
          policy.settingsSnapshot = before;
          policy.authorization.version += 1;
          policy.authorization.updatedAtUtcMs = nowMs;
          policy.updatedAtUtcMs = nowMs;
          const cancelled = cancelOpenCandidates(next, key, 'settings-restored', nowMs);
          return {
            value: {
              ok: true, changed: true, action: clone(action), phase: policy.authorization.status,
              authorization: clone(policy.authorization), settingsDiff: diff,
              cancelledCandidateIds: cancelled, channel: policy.channel,
            },
          };
        }
        return { commit: false, value: fail('unknown-contact-control-action') };
      });
    } finally {
      runtime.controlPending.delete(key);
    }
    previews.delete(previewId);
    if (!result.ok) return result;
    const value = result.value;
    if (value?.ok === true && pending.action.action === 'contact-stop-keep-learning-heartbeat'
      && typeof onContactStopped === 'function') {
      try {
        await onContactStopped(clone(checkedScope.scope), {
          reason: 'contact-stop-keep-learning-heartbeat',
          cancelledCandidateIds: value.cancelledCandidateIds ?? [],
        });
      } catch { /* hook failure must not change the stop result */ }
    }
    return value;
  }

  // ---- read-only view / status ------------------------------------------------

  async function status(scope) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key] ?? null;
    const ownerBlock = policy ? ownerProblem(policy, checkedScope.owner) : null;
    const ownerId = ownerEnforced ? ownerOf(policy) : null;
    const nowMs = Number(now());
    let capabilities = [];
    try {
      const all = await registry.describeAll();
      capabilities = Array.isArray(all) ? all.map((item) => (isRecord(item) ? clone(item) : item)) : [];
    } catch { capabilities = []; }
    const scoped = ownerBlock ? [] : state.candidates.filter((candidate) => candidate.scopeKey === key
      && (!ownerEnforced || (candidate.ownerId ?? null) === ownerId));
    const counts = {
      pending: 0, waiting: 0, submitted: 0, delivered: 0, deliveredLocal: 0,
      unknown: 0, failed: 0, cancelled: 0, storedLocal: 0, expired: 0, abandoned: 0, total: scoped.length,
    };
    for (const candidate of scoped) {
      if (candidate.status === 'delivered') counts.delivered += 1;
      else if (candidate.status === 'stored-local') counts.storedLocal += 1;
      else if (Object.prototype.hasOwnProperty.call(counts, candidate.status)) counts[candidate.status] += 1;
    }
    counts.deliveredLocal = scoped.filter((candidate) => candidate.status === 'stored-local'
      && candidate.channel === G_CONTACT_CHANNEL_LOCAL).length;
    const lastDecision = ownerBlock ? null : [...state.decisions].reverse().find((entry) => entry.scopeKey === key
      && (!ownerEnforced || (entry.ownerId ?? null) === ownerId)) ?? null;
    const delivered = [...scoped]
      .filter((candidate) => candidate.receipt || candidate.sentAtUtcMs || candidate.attempts?.some((attempt) => attempt.messageId))
      .sort((left, right) => (right.updatedAtUtcMs ?? 0) - (left.updatedAtUtcMs ?? 0))[0] ?? null;
    const lastAttempt = delivered?.attempts?.length ? delivered.attempts[delivered.attempts.length - 1] : null;
    const temporaryPause = !ownerBlock && policy?.temporaryPause && Number.isFinite(policy.temporaryPause.untilUtcMs)
      && policy.temporaryPause.untilUtcMs > nowMs ? {
        active: true, untilUtcMs: policy.temporaryPause.untilUtcMs,
        untilLocal: formatLocalDateTime(policy.temporaryPause.untilUtcMs, policy.temporaryPause.timeZone),
        timeZone: policy.temporaryPause.timeZone,
      } : null;
    return {
      ok: true,
      scope: await targetView(checkedScope.scope, ownerBlock ? null : policy),
      configured: Boolean(policy),
      phase: policy ? (ownerBlock ?? policy.authorization.status) : 'off',
      ownerRequired: Boolean(ownerBlock), ownerBlockReason: ownerBlock,
      occupiedBy: ownerBlock ? { ownerId: ownerEnforced ? ownerOf(policy) : null } : null,
      authorization: ownerBlock ? null : authorizationOf(policy),
      temporaryPause,
      quietNow: !ownerBlock && policy ? quietStateAt(nowMs, policy.quiet, policy.timeZone) : { active: false, nextEndAtUtcMs: null },
      lastDecision: lastDecision ? {
        atUtcMs: lastDecision.atUtcMs, decision: lastDecision.decision,
        reasonCode: lastDecision.reasonCode, reasonClass: lastDecision.reasonClass,
        decisionSource: lastDecision.decisionSource,
        ...(Number.isFinite(lastDecision.deferUntilUtcMs) ? { deferUntilUtcMs: lastDecision.deferUntilUtcMs } : {}),
        ...(Number.isFinite(lastDecision.nextEligibleAtUtcMs) ? { nextEligibleAtUtcMs: lastDecision.nextEligibleAtUtcMs } : {}),
      } : null,
      counts,
      deliveryUnknown: counts.unknown,
      lastDelivery: delivered ? {
        candidateId: delivered.id, channel: delivered.channel, status: delivered.status,
        atUtcMs: delivered.sentAtUtcMs ?? lastAttempt?.completedAtUtcMs ?? delivered.updatedAtUtcMs ?? null,
        receiptKind: delivered.receipt?.kind ?? null,
        messageId: delivered.receipt?.messageId ?? lastAttempt?.messageId ?? null,
        flushed: delivered.receipt?.flushed ?? lastAttempt?.flushed ?? null,
        meaning: delivered.receipt?.meaning ?? null,
        read: false, execution: false, assistantReply: false,
        unknown: delivered.status === 'unknown' || delivered.status === 'submitted',
      } : null,
      capabilities,
    };
  }

  async function view(scope, { includeLocalContent = true } = {}) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = contactScopeKey(checkedScope.scope);
    const policy = state.policies[key] ?? null;
    const ownerBlock = policy ? ownerProblem(policy, checkedScope.owner) : null;
    const ownerId = ownerEnforced ? ownerOf(policy) : null;
    const nowMs = Number(now());
    const target = await targetView(checkedScope.scope, ownerBlock ? null : policy);
    return {
      ok: true,
      scope: target,
      policy: ownerBlock ? null : policyView(policy, nowMs),
      ownerRequired: Boolean(ownerBlock), ownerBlockReason: ownerBlock,
      occupiedBy: ownerBlock ? { ownerId: ownerId ?? null } : null,
      candidates: ownerBlock ? [] : state.candidates.filter((candidate) => candidate.scopeKey === key
        && (!ownerEnforced || (candidate.ownerId ?? null) === ownerId)).slice(-200).map(candidateSummary),
      localReminders: ownerBlock ? [] : (state.localReminders ?? []).filter((reminder) => reminder.scopeKey === key
        && (!ownerEnforced || (reminder.ownerId ?? null) === ownerId)
        && reminder.status === 'stored-local').slice(-100).map((reminder) => ({
        ...clone(reminder),
        ...(includeLocalContent === false ? { content: null, contentRedacted: true } : {}),
      })),
      decisions: ownerBlock ? [] : state.decisions.filter((entry) => entry.scopeKey === key
        && (!ownerEnforced || (entry.ownerId ?? null) === ownerId)).slice(-30).map(clone),
      readOnly: true,
      note: 'view/status never evaluate a candidate, call a channel adapter or generate content.',
    };
  }

  function dispose() {
    disposed = true;
    previews.clear();
    for (const entry of runtime.inflight.values()) {
      try { entry.controller.abort(); } catch { /* ignore */ }
    }
  }

  return {
    statePath: absolute,
    scopeKeyFor: contactScopeKey,
    previewPolicy, applyPolicyPreview,
    pause, resume,
    previewCandidate, rejectCandidatePreview, submitCandidate, runOpportunity,
    readbackCandidate, cancelCandidate,
    previewContactControl, applyContactControl,
    view, status, ordinarySnapshot, dispose,
    channelRegistry: registry,
    sources: clone(G_CONTACT_SOURCE_POLICY_KEYS),
    contentSources: clone(G_CONTACT_CONTENT_SOURCES),
    sourceKind: SOULHEART_PROACTIVE_SOURCE_KIND,
  };
}
