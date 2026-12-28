/**
 * 4.14.0 Q501 — optional, independent, reversible local behavior evaluation.
 *
 * This store is deliberately separate from G contact policy, G grants, A
 * heartbeat and life permissions. It is neutral/off by default, has no
 * affection/relationship score, and is never consulted by an authorization
 * check. Records are explicit evaluations and are retained after revocation.
 * System constraints, missing candidates, blocks and model/delivery failures
 * are rejected as evaluation inputs and therefore cannot be counted as an
 * autonomous refusal.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const G_EVALUATION_STATE_SCHEMA_VERSION = 1;
export const G_EVALUATION_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const G_EVALUATION_BEHAVIORS = Object.freeze([
  'proactive-greeting', 'proactive-share', 'learning-share', 'diary-draft', 'quiet-choice',
]);
export const G_EVALUATION_CLASSIFICATIONS = Object.freeze([
  'voluntary-choice', 'completed-action', 'explicit-user-feedback',
]);
export const G_EVALUATION_REJECTED_CLASSIFICATIONS = Object.freeze([
  'system-constraint', 'no-candidate', 'blocked', 'model-error', 'model-timeout',
  'invalid-decision', 'delivery-failure', 'fault', 'unknown',
]);
export const G_EVALUATION_EXAMPLES = Object.freeze({
  positive: Object.freeze({
    enabled: true,
    behaviors: Object.freeze([
      Object.freeze({ behavior: 'proactive-greeting', direction: 'positive', magnitude: 2, exceptions: [] }),
    ]),
  }),
  negative: Object.freeze({
    enabled: true,
    behaviors: Object.freeze([
      Object.freeze({ behavior: 'learning-share', direction: 'negative', magnitude: 1, exceptions: ['user-requested-immediate'] }),
    ]),
  }),
  neutral: Object.freeze({ enabled: false, behaviors: Object.freeze([]) }),
});

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function nonEmpty(value, max = 200) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max && !/[\r\n]/.test(trimmed) ? trimmed : null;
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

function token() {
  return crypto.randomBytes(24).toString('base64url');
}

function scopeKeyOf(scope) {
  if (!isRecord(scope)) return null;
  const workspaceId = nonEmpty(scope.workspaceId, 200);
  const sessionId = nonEmpty(scope.sessionId, 200);
  const contextAudience = nonEmpty(scope.contextAudience, 200);
  if (!workspaceId || !sessionId || !contextAudience) return null;
  return `gev_${crypto.createHash('sha256').update(JSON.stringify([workspaceId, sessionId, contextAudience])).digest('hex').slice(0, 24)}`;
}

function emptyState() {
  return {
    schemaVersion: G_EVALUATION_STATE_SCHEMA_VERSION,
    revision: 0,
    policies: {},
    records: [],
  };
}

function normalizeItems(raw) {
  if (!Array.isArray(raw) || raw.length > G_EVALUATION_BEHAVIORS.length) return fail('invalid-evaluation-behaviors');
  const seen = new Set();
  const items = [];
  for (const item of raw) {
    if (!isRecord(item)) return fail('invalid-evaluation-behavior');
    if (!G_EVALUATION_BEHAVIORS.includes(item.behavior) || seen.has(item.behavior)) {
      return fail('invalid-evaluation-behavior');
    }
    if (!['positive', 'negative', 'neutral'].includes(item.direction)) return fail('invalid-evaluation-direction');
    const magnitude = item.direction === 'neutral' ? 0 : (item.magnitude ?? 1);
    if (!Number.isInteger(magnitude) || magnitude < 0 || magnitude > 3) return fail('invalid-evaluation-magnitude');
    if (item.direction !== 'neutral' && magnitude === 0) return fail('invalid-evaluation-magnitude');
    const rawExceptions = item.exceptions ?? [];
    if (!Array.isArray(rawExceptions) || rawExceptions.length > 10) return fail('invalid-evaluation-exceptions');
    const exceptions = [];
    for (const value of rawExceptions) {
      const label = nonEmpty(value, 80);
      if (!label) return fail('invalid-evaluation-exceptions');
      if (!exceptions.includes(label)) exceptions.push(label);
    }
    items.push({ behavior: item.behavior, direction: item.direction, magnitude, exceptions });
    seen.add(item.behavior);
  }
  return { ok: true, items };
}

function normalizeDraft(input) {
  if (!isRecord(input)) return fail('invalid-evaluation-policy');
  if (input.schemaVersion !== undefined && input.schemaVersion !== G_EVALUATION_STATE_SCHEMA_VERSION) {
    return fail('unsupported-evaluation-policy');
  }
  const allowed = new Set(['schemaVersion', 'enabled', 'behaviors']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) return fail('invalid-evaluation-policy-field', { field: key });
  if (typeof input.enabled !== 'boolean') return fail('invalid-evaluation-enabled');
  const items = normalizeItems(input.behaviors ?? []);
  if (!items.ok) return items;
  if (!input.enabled && items.items.some((item) => item.direction !== 'neutral')) {
    return fail('disabled-evaluation-must-be-neutral');
  }
  return {
    ok: true,
    policy: {
      schemaVersion: G_EVALUATION_STATE_SCHEMA_VERSION,
      enabled: input.enabled,
      behaviors: items.items,
    },
  };
}

function validState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== G_EVALUATION_STATE_SCHEMA_VERSION
    || !Number.isInteger(raw.revision) || raw.revision < 0
    || !isRecord(raw.policies) || !Array.isArray(raw.records)) return false;
  for (const policy of Object.values(raw.policies)) {
    const checked = normalizeDraft({
      enabled: policy?.enabled, behaviors: policy?.behaviors, schemaVersion: policy?.schemaVersion,
    });
    if (!checked.ok || !Number.isInteger(policy.version)) return false;
  }
  for (const record of raw.records) {
    if (!isRecord(record) || !nonEmpty(record.id) || !nonEmpty(record.scopeKey) || !G_EVALUATION_BEHAVIORS.includes(record.behavior)
      || !G_EVALUATION_CLASSIFICATIONS.includes(record.classification)) return false;
  }
  return true;
}

/**
 * @param {object} options
 * @param {string} options.statePath required, separate from g-contact.json
 * @param {Function} options.verifyScope async (scope) => {ok, bindingRevision?}
 */
export function createGBehaviorEvaluationService({
  statePath, now = () => Date.now(), verifyScope = null, previewTtlMs = G_EVALUATION_PREVIEW_TTL_MS,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createGBehaviorEvaluationService requires statePath');
  const absolute = path.resolve(statePath);
  const previews = new Map();
  let state = emptyState();
  let loadError = null;
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      if (!validState(raw)) throw new Error('invalid state');
      state = { ...emptyState(), ...raw };
    }
  } catch { loadError = 'g-evaluation-state-invalid'; }
  let tail = Promise.resolve();

  function invalid() { return loadError ? fail(loadError) : null; }

  function diskRevision() {
    if (!fs.existsSync(absolute)) return { exists: false, revision: null };
    try {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      return { exists: true, revision: Number.isInteger(raw?.revision) ? raw.revision : null };
    } catch { return { exists: true, revision: null }; }
  }

  function persist(next) {
    const disk = diskRevision();
    const changed = disk.exists ? disk.revision !== state.revision : state.revision !== 0;
    if (changed) {
      const error = new Error('g-evaluation-state-changed');
      error.gCode = 'g-evaluation-state-changed';
      throw error;
    }
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
    state = next;
  }

  function serialized(fn) {
    const run = tail.then(async () => {
      const bad = invalid(); if (bad) return bad;
      try { return await fn(); } catch (error) { return fail(error?.gCode ?? 'g-evaluation-state-failed'); }
    }, async () => {
      const bad = invalid(); if (bad) return bad;
      try { return await fn(); } catch (error) { return fail(error?.gCode ?? 'g-evaluation-state-failed'); }
    });
    tail = run.catch(() => {});
    return run;
  }

  async function mutate(mutator) {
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
    const at = Number(now());
    for (const [id, preview] of previews) if (preview.expiresAtUtcMs <= at) previews.delete(id);
  }

  async function checkScope(scope) {
    const key = scopeKeyOf(scope);
    if (!key) return fail('scope-required');
    if (typeof verifyScope !== 'function') return fail('scope-verifier-unavailable');
    let verified;
    try { verified = await verifyScope(scope); } catch { return fail('scope-check-failed'); }
    if (verified === true) return { ok: true };
    if (isRecord(verified) && verified.ok === true) {
      return { ok: true, ...(verified.bindingRevision !== undefined ? { bindingRevision: verified.bindingRevision } : {}) };
    }
    return fail(isRecord(verified) && typeof verified.code === 'string' ? verified.code : 'scope-denied');
  }

  function policyView(policy, nowMs) {
    if (!policy) {
      return {
        enabled: false, behaviors: [], version: 0, updatedAtUtcMs: null,
        note: 'Default neutral/off. Not an affection score and not an authorization input.',
      };
    }
    return {
      enabled: policy.enabled === true, behaviors: clone(policy.behaviors ?? []),
      version: policy.version ?? 0, updatedAtUtcMs: policy.updatedAtUtcMs ?? null,
      note: 'Local reversible behavior preference only; it never grants or denies permissions.',
    };
  }

  async function previewPolicy(scope, input = {}) {
    prunePreviews();
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const normalized = normalizeDraft(isRecord(input?.policy) ? input.policy : input);
    if (!normalized.ok) return normalized;
    const key = scopeKeyOf(scope);
    const nowMs = Number(now());
    const previewId = newId('gevp');
    const confirmationToken = token();
    const expiresAtUtcMs = nowMs + previewTtlMs;
    const previous = state.policies[key] ?? null;
    previews.set(previewId, {
      kind: 'policy', previewId, confirmationToken, expiresAtUtcMs, scope: clone(scope), scopeKey: key,
      bindingRevision: checkedScope.bindingRevision, baseRevision: state.revision,
      policy: normalized.policy, version: (previous?.version ?? 0) + 1, createdAtUtcMs: nowMs,
    });
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs,
      preview: {
        policy: clone(normalized.policy), scope: clone(scope),
        previous: policyView(previous, nowMs),
        neutralDefault: true,
        note: 'Preview only. No permissions, grants, affection score or historical records are changed.',
        examples: clone(G_EVALUATION_EXAMPLES),
      },
    };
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
    const committed = await mutate((next) => {
      if (pending.baseRevision !== state.revision) return { commit: false, value: fail('revision-conflict') };
      const previous = next.policies[pending.scopeKey] ?? null;
      const policy = {
        ...clone(pending.policy),
        version: (previous?.version ?? 0) + 1,
        updatedAtUtcMs: nowMs,
      };
      next.policies[pending.scopeKey] = policy;
      return { value: { ok: true, policy: policyView(policy, nowMs), scope: pending.scope } };
    });
    previews.delete(previewId);
    return committed.ok ? committed.value : committed;
  }

  async function revoke(scope, { confirm } = {}) {
    if (confirm !== true) return fail('confirm-required');
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = scopeKeyOf(scope);
    const committed = await mutate((next) => {
      const previous = next.policies[key];
      if (!previous) return { commit: false, value: { ok: true, changed: false, policy: policyView(null, Number(now())) } };
      const nowMs = Number(now());
      const policy = { enabled: false, behaviors: [], version: (previous.version ?? 0) + 1, updatedAtUtcMs: nowMs };
      next.policies[key] = policy;
      return { value: { ok: true, changed: true, policy: policyView(policy, nowMs), recordsRetained: next.records.filter((r) => r.scopeKey === key).length } };
    });
    return committed.ok ? committed.value : committed;
  }

  async function recordEvaluation(scope, input = {}) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    if (!isRecord(input)) return fail('invalid-evaluation-record');
    if (input.classification !== undefined && G_EVALUATION_REJECTED_CLASSIFICATIONS.includes(input.classification)) {
      return fail('non-voluntary-not-evaluated', { classification: input.classification });
    }
    if (!G_EVALUATION_CLASSIFICATIONS.includes(input.classification)) {
      return fail('invalid-evaluation-classification');
    }
    if (!G_EVALUATION_BEHAVIORS.includes(input.behavior)) return fail('invalid-evaluation-behavior');
    if (!['positive', 'negative', 'neutral'].includes(input.assessment)) return fail('invalid-evaluation-assessment');
    const magnitude = input.assessment === 'neutral' ? 0 : (input.magnitude ?? 1);
    if (!Number.isInteger(magnitude) || magnitude < 0 || magnitude > 3) return fail('invalid-evaluation-magnitude');
    if (input.assessment !== 'neutral' && magnitude === 0) return fail('invalid-evaluation-magnitude');
    if (input.executionRef !== undefined && nonEmpty(input.executionRef, 160) === null) return fail('invalid-evaluation-ref');
    if (input.reasonCode !== undefined && nonEmpty(input.reasonCode, 80) === null) return fail('invalid-evaluation-reason');
    const key = scopeKeyOf(scope);
    const committed = await mutate((next) => {
      const record = {
        id: newId('gev'), scopeKey: key, atUtcMs: Number(now()), behavior: input.behavior,
        assessment: input.assessment, magnitude, classification: input.classification,
        ...(input.executionRef ? { executionRef: nonEmpty(input.executionRef, 160) } : {}),
        ...(input.reasonCode ? { reasonCode: nonEmpty(input.reasonCode, 80) } : {}),
      };
      next.records.push(record);
      if (next.records.length > 1000) next.records = next.records.slice(-1000);
      return { value: record };
    });
    return committed.ok ? { ok: true, record: committed.value } : committed;
  }

  async function view(scope, { includeRecords = true } = {}) {
    const checkedScope = await checkScope(scope);
    if (!checkedScope.ok) return checkedScope;
    const key = scopeKeyOf(scope);
    const policy = state.policies[key] ?? null;
    const records = state.records.filter((record) => record.scopeKey === key);
    return {
      ok: true, scope: clone(scope), policy: policyView(policy, Number(now())),
      recordsRetained: records.length,
      ...(includeRecords ? { recentRecords: clone(records.slice(-30)) } : {}),
      note: 'Evaluation is local, explicit and reversible; records survive revoke and do not affect permissions.',
    };
  }

  async function status(scope) {
    const viewed = await view(scope, { includeRecords: false });
    if (!viewed.ok) return viewed;
    return {
      ok: true, scope: viewed.scope, evaluationPolicy: viewed.policy,
      recordsRetained: viewed.recordsRetained,
      note: 'No affection score; neutral/off by default; system faults/blocks/no-candidate are not autonomous refusal.',
    };
  }

  function dispose() { previews.clear(); }

  return {
    statePath: absolute, scopeKeyFor: scopeKeyOf,
    previewPolicy, applyPolicyPreview, revoke, recordEvaluation, view, status, dispose,
    behaviors: clone(G_EVALUATION_BEHAVIORS),
    examples: clone(G_EVALUATION_EXAMPLES),
  };
}
