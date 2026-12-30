/**
 * Soulheart 4.18 Q646-Q659 long-term authorization centre.
 *
 * One durable local ledger (authorization-center.json) holds rule decisions,
 * proposals, pause batches, high-autonomy preferences and a minimal audit
 * history. It owns no timer, no Host approval and no business data. Rules are
 * keyed by stable individual id and an optional verified channel binding;
 * display names never grant anything. Existing module authorizations, audience,
 * purpose and Host conditions still apply — this service can narrow or record
 * Soulheart-decided permissions but can never suppress a DSH approval prompt.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  AUTH_MODES, GRANT_MODES, AUTH_PRESETS, SEMANTICS_VERSION, AUTHORIZATION_LIMITS,
  OPERATIONS, OPERATION_CATALOG, AUTONOMY_ITEMS, PRESET_DEFINITIONS,
  MODE_LABELS, operationById, presetView, previewPreset, interpretWish, supportedWishExamples,
  resolveWishTarget, validateModeInput, normalizeAutonomy, autonomyView, defaultAutonomy,
  ruleStatus, resolveDecision, screenHostApproval, explainFailure, operationForTool,
} from '../core/authorization-policy.js';

const SCHEMA_VERSION = 1;
const PREVIEW_TTL_MS = AUTHORIZATION_LIMITS.maxPreviewMs;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const iso = (now) => new Date(Number.isFinite(now) ? now : Date.now()).toISOString();
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const keyOf = (workspaceId, sessionId) => `${workspaceId}|${sessionId ?? ''}`;

function sanitizeText(value, max) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, max);
}

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    semanticsVersion: SEMANTICS_VERSION,
    revision: 0,
    updatedAt: null,
    rules: [],
    proposals: [],
    history: [],
    pauses: { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} },
    activities: {},
    pendingResumes: [],
    autonomy: {},
    presets: {},
    operations: {},
  };
}

function normalizeState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return null;
  if (!Array.isArray(raw.rules) || !Array.isArray(raw.proposals) || !Array.isArray(raw.history)) return null;
  const state = { ...defaultState(), ...raw };
  state.pauses = isRecord(raw.pauses) ? raw.pauses : { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
  if (!isRecord(state.pauses.individuals)) state.pauses.individuals = {};
  if (!isRecord(state.pauses.lastIndividuals)) state.pauses.lastIndividuals = {};
  if (!isRecord(state.activities)) state.activities = {};
  if (!Array.isArray(state.pendingResumes)) state.pendingResumes = [];
  state.autonomy = isRecord(raw.autonomy) ? raw.autonomy : {};
  state.presets = isRecord(raw.presets) ? raw.presets : {};
  state.operations = isRecord(raw.operations) ? raw.operations : {};
  for (const rule of state.rules) {
    if (!isRecord(rule) || typeof rule.ruleId !== 'string' || typeof rule.individualId !== 'string'
      || typeof rule.operation !== 'string' || !AUTH_MODES.includes(rule.mode)) return null;
  }
  return state;
}

export function createAuthorizationCenterService({
  statePath,
  now = () => Date.now(),
  directory,
  verifyChannel = null,
  readModuleState = null,
  readModuleGrants = null,
  pauseRuntime = null,
  resumeRuntime = null,
  maxHistory = AUTHORIZATION_LIMITS.maxHistory,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('authorizationCenter statePath is required');
  if (typeof directory !== 'function') throw new Error('authorizationCenter requires a directory reader');
  const absolutePath = path.resolve(statePath);
  const previews = new Map();
  const appliedPreviews = new Map();
  let queue = Promise.resolve();
  let loadFailure = null;

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  function readState() {
    let text;
    try { text = fs.readFileSync(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') { loadFailure = null; return { ok: true, state: defaultState(), fresh: true }; }
      loadFailure = 'authorization-state-unreadable';
      return fail(loadFailure);
    }
    try {
      const state = normalizeState(JSON.parse(text));
      if (!state) { loadFailure = 'authorization-state-invalid'; return fail(loadFailure); }
      loadFailure = null;
      return { ok: true, state, fresh: false };
    } catch {
      loadFailure = 'authorization-state-invalid';
      return fail(loadFailure);
    }
  }

  function writeState(state) {
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolutePath);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  async function readDirectory() {
    try {
      const cat = await directory();
      if (!cat || cat.ok !== true) return fail('authorization-directory-unavailable');
      return {
        ok: true,
        directoryRevision: cat.directoryRevision ?? 0,
        individuals: Array.isArray(cat.individuals) ? cat.individuals : (Array.isArray(cat.fish) ? cat.fish : []),
        channels: Array.isArray(cat.channels) ? cat.channels : [],
        views: Array.isArray(cat.views) ? cat.views : [],
        removedViews: Array.isArray(cat.removedViews) ? cat.removedViews : [],
      };
    } catch { return fail('authorization-directory-unavailable'); }
  }

  function channelKeyOf(channel) {
    return channel ? keyOf(channel.workspaceId, channel.sessionId) : null;
  }

  function channelStateForRule(rule, individualId, cat) {
    if (!rule?.channelKey) return null;
    const channel = cat.channels.find((item) => channelKeyOf(item) === rule.channelKey) ?? null;
    if (!channel) return 'missing';
    if (channel.status !== 'active') return 'missing';
    if (channel.individualId !== individualId) return 'rebound';
    if (rule.channelId && channel.channelId !== rule.channelId) return 'rebound';
    return 'same-active';
  }

  async function sessionValidFor(channel) {
    if (!channel || typeof verifyChannel !== 'function') return null;
    try {
      const checked = await verifyChannel(channel.workspaceId, channel.sessionId);
      if (!checked || checked.ok === false) return null;
      if (checked.valid === true) return true;
      if (checked.valid === false) return false;
      return null;
    } catch { return null; }
  }

  function publicTarget(target) {
    if (!target?.ok) return null;
    return {
      individualId: target.individual.individualId,
      label: target.individual.label ?? null,
      avatar: target.individual.avatar ?? null,
      emoji: target.individual.emoji ?? null,
      avatarImage: target.individual.avatarImage ?? null,
      status: target.individual.status === 'archived' ? 'archived' : 'active',
      channelKey: target.channelKey ?? null,
      channelId: target.channel?.channelId ?? null,
      workspaceId: target.channel?.workspaceId ?? null,
      sessionId: target.channel?.sessionId ?? null,
      workspaceName: target.channel?.workspaceName ?? null,
      sessionLabel: target.channel?.sessionLabel ?? null,
      channels: target.channels.map((channel) => ({
        channelKey: channelKeyOf(channel), channelId: channel.channelId ?? null,
        workspaceId: channel.workspaceId, sessionId: channel.sessionId,
        status: channel.status, individualId: channel.individualId,
        sessionLabel: channel.sessionLabel ?? null, sessionLive: channel.sessionLive ?? null,
        workspaceName: channel.workspaceName ?? null,
      })),
    };
  }

  async function resolveTarget(payload = {}, cat = null) {
    const dir = cat ?? await readDirectory();
    if (!dir.ok) return dir;
    const individuals = dir.individuals;
    let channel = null;
    let individualId = typeof payload.individualId === 'string' && payload.individualId ? payload.individualId : null;
    let channelKey = typeof payload.channelKey === 'string' && payload.channelKey ? payload.channelKey : null;
    if (!individualId && typeof payload.viewId === 'string' && payload.viewId) {
      const view = dir.views.find((item) => item.viewId === payload.viewId)
        ?? dir.removedViews.find((item) => item.viewId === payload.viewId) ?? null;
      if (!view) return fail('view-not-found');
      individualId = view.individualId ?? view.fishId ?? null;
      if (view.target) {
        const bound = dir.channels.find((item) => item.workspaceId === view.target.workspaceId
          && (item.sessionId ?? '') === (view.target.sessionId ?? '') && item.status === 'active') ?? null;
        if (bound) {
          individualId = bound.individualId;
          if (!channelKey) { channel = bound; channelKey = channelKeyOf(bound); }
        }
      }
    }
    if (!individualId && typeof payload.workspaceId === 'string' && typeof payload.sessionId === 'string') {
      const bound = dir.channels.find((item) => item.status === 'active'
        && item.workspaceId === payload.workspaceId && (item.sessionId ?? '') === payload.sessionId) ?? null;
      if (bound) { individualId = bound.individualId; channel = bound; channelKey = channelKeyOf(bound); }
    }
    if (!individualId && typeof payload.sessionId === 'string' && payload.sessionId) {
      const bound = dir.channels.find((item) => item.status === 'active' && item.sessionId === payload.sessionId) ?? null;
      if (bound) { individualId = bound.individualId; channel = bound; channelKey = channelKeyOf(bound); }
    }
    if (!individualId && channelKey) {
      channel = dir.channels.find((item) => channelKeyOf(item) === channelKey) ?? null;
      individualId = channel?.individualId ?? null;
    }
    if (!individualId) {
      return fail('target-required', {
        individuals: individuals.filter((item) => item.status !== 'archived').slice(0, 60),
      });
    }
    const individual = individuals.find((item) => item.individualId === individualId) ?? null;
    if (!individual) return fail('fish-not-found');
    if (!channel && channelKey) channel = dir.channels.find((item) => channelKeyOf(item) === channelKey) ?? null;
    if (channel && channel.individualId !== individualId) {
      return fail('channel-individual-mismatch', { channel: channelKeyOf(channel), individualId });
    }
    const channels = dir.channels.filter((item) => item.individualId === individualId);
    if (!channel && !channelKey) {
      const activeChannels = channels.filter((item) => item.status === 'active');
      if (activeChannels.length === 1) { channel = activeChannels[0]; channelKey = channelKeyOf(channel); }
    }
    return {
      ok: true, individual, channel, channelKey: channelKey ?? (channel ? channelKeyOf(channel) : null),
      channels, directoryRevision: dir.directoryRevision, catalog: dir,
    };
  }

  function resolveRuleContext(rule, target, state, cat, nowMs, sessionValid) {
    return {
      now: nowMs,
      individualKnown: true,
      individualArchived: target.individual.status === 'archived',
      channelState: channelStateForRule(rule, target.individual.individualId, cat)
        ?? (rule.channelKey ? 'unknown' : null),
      sessionValid: sessionValid === undefined ? null : sessionValid,
      globalPaused: state.pauses?.global?.active === true,
      individualPaused: state.pauses?.individuals?.[target.individual.individualId]?.active === true,
    };
  }

  function activeRulesFor(state, individualId) {
    return state.rules.filter((rule) => rule.individualId === individualId && !rule.revokedAt);
  }

  function findRule(state, individualId, channelKey, operation) {
    const rules = activeRulesFor(state, individualId).filter((rule) => rule.operation === operation);
    if (channelKey) {
      const specific = rules.find((rule) => rule.channelKey === channelKey);
      if (specific) return specific;
    }
    return rules.find((rule) => !rule.channelKey) ?? null;
  }

  function appendHistory(state, entry, atMs) {
    const item = {
      id: `hist_${crypto.randomUUID().slice(0, 12)}`,
      at: iso(atMs),
      kind: entry.kind,
      individualId: entry.individualId ?? null,
      channelKey: entry.channelKey ?? null,
      module: entry.module ?? null,
      action: entry.action ?? null,
      result: entry.result ?? 'unknown',
      actor: entry.actor ?? 'owner',
      ...(entry.reasonCode ? { reasonCode: String(entry.reasonCode).slice(0, 80) } : {}),
      ...(entry.ruleId ? { ruleId: entry.ruleId } : {}),
      ...(entry.proposalId ? { proposalId: entry.proposalId } : {}),
      ...(entry.pauseId ? { pauseId: entry.pauseId } : {}),
      ...(typeof entry.summary === 'string' ? { summary: entry.summary.slice(0, 200) } : {}),
    };
    state.history.push(item);
    if (state.history.length > maxHistory) state.history = state.history.slice(-maxHistory);
    return item;
  }

  function ruleView(rule, status, target) {
    const operation = operationById(rule.operation);
    return {
      ruleId: rule.ruleId, operation: rule.operation, module: rule.module ?? operation?.module ?? null,
      moduleTitle: operation?.moduleTitle ?? null, operationLabel: operation?.label ?? null,
      kind: operation?.kind ?? null, support: operation?.support ?? 'unknown', tool: operation?.tool ?? null,
      mode: rule.mode, modeLabel: MODE_LABELS[rule.mode] ?? rule.mode,
      status: status.status, effective: status.effective === true, reason: status.reason ?? null,
      expiresAtUtcMs: rule.expiresAtUtcMs ?? null,
      expiresAt: Number.isFinite(rule.expiresAtUtcMs) ? iso(rule.expiresAtUtcMs) : null,
      channelKey: rule.channelKey ?? null, channelId: rule.channelId ?? null,
      channel: rule.channelKey
        ? (target.catalog.channels.find((item) => channelKeyOf(item) === rule.channelKey) ?? null)
        : null,
      source: rule.source ?? 'owner', reasonText: rule.reason ?? null,
      version: rule.version ?? 0, createdAt: rule.createdAt ?? null, updatedAt: rule.updatedAt ?? null,
      revokedAt: rule.revokedAt ?? null, revokedBy: rule.revokedBy ?? null,
      semanticsVersion: rule.semanticsVersion ?? 1,
    };
  }

  function ruleInputFrom(payload, target, { forceChannel = false } = {}) {
    const operation = operationById(payload.operation);
    if (!operation) return fail('operation-unknown');
    if (!AUTH_MODES.includes(payload.mode)) return fail('mode-invalid');
    const channelKey = forceChannel
      ? target.channelKey
      : (typeof payload.channelKey === 'string' && payload.channelKey
        ? payload.channelKey
        : (payload.mode === 'session' ? (target.channelKey ?? null) : null));
    if (payload.mode === 'session' && !channelKey) return fail('session-scope-required');
    if (channelKey) {
      const channel = target.catalog.channels.find((item) => channelKeyOf(item) === channelKey) ?? null;
      if (!channel || channel.individualId !== target.individual.individualId || channel.status !== 'active') {
        return fail('channel-not-owned', { channelKey });
      }
    }
    const expiry = validateModeInput({ mode: payload.mode, expiresAtUtcMs: payload.expiresAtUtcMs, now: now() });
    if (!expiry.ok) return expiry;
    let reason = sanitizeText(payload.reason, AUTHORIZATION_LIMITS.maxReasonChars);
    return {
      ok: true,
      item: {
        operation: operation.id, module: operation.module, mode: payload.mode,
        expiresAtUtcMs: expiry.expiresAtUtcMs, channelKey,
        channelId: channelKey
          ? (target.catalog.channels.find((item) => channelKeyOf(item) === channelKey)?.channelId ?? null)
          : null,
        reason,
      },
    };
  }

  function ruleCandidates(state, target, item) {
    return state.rules.filter((rule) => rule.individualId === target.individual.individualId
      && (rule.channelKey ?? null) === (item.channelKey ?? null) && rule.operation === item.operation);
  }

  /**
   * Decide what a planned item would do. An absent/revoked/differently-owned
   * rule is never silently overwritten by a preference, a preset or an
   * approved request; only the explicit owner rule path may overwrite, and
   * that preview lists the real old value, source, scope and expiry.
   */
  function classifyPlanItem(state, target, item, policy = 'owner') {
    const candidates = ruleCandidates(state, target, item);
    const existing = candidates.find((rule) => !rule.revokedAt) ?? candidates.find((rule) => rule.revokedAt) ?? null;
    const allRules = state.rules.filter((rule) => rule.individualId === target.individual.individualId
      && rule.operation === item.operation);
    const activeRules = allRules.filter((rule) => !rule.revokedAt);
    const revokedRule = allRules.find((rule) => rule.revokedAt) ?? null;
    const base = { ...item, policy, requestedMode: item.mode };
    const sameValue = Boolean(existing && !existing.revokedAt && existing.mode === item.mode
      && (existing.expiresAtUtcMs ?? null) === (item.expiresAtUtcMs ?? null));
    if (item.mode === 'remove-high-autonomy') {
      const owned = Boolean(existing && !existing.revokedAt && existing.source === 'high-autonomy');
      return { ...base, action: owned ? 'revoke' : 'none', protected: false, actionReason: owned ? null : 'rule-not-owned-by-high-autonomy' };
    }
    if (policy === 'owner') {
      if (sameValue) return { ...base, action: 'none', protected: false, actionReason: 'same-value' };
      if (!existing) return { ...base, action: 'create', protected: false, actionReason: null, overwrite: false };
      return {
        ...base, action: existing.revokedAt ? 'reactivate' : 'update', protected: false, actionReason: null,
        overwrite: true, previousMode: existing.mode, previousSource: existing.source ?? 'owner',
        previousExpiresAtUtcMs: existing.expiresAtUtcMs ?? null, previousRevokedAt: existing.revokedAt ?? null,
      };
    }
    if (policy === 'preset') {
      if (allRules.length === 0) return { ...base, action: 'create', protected: false, actionReason: null };
      if (revokedRule) return { ...base, action: 'blocked', protected: true, actionReason: 'rule-revoked', blockingRule: revokedRule };
      const foreign = activeRules.find((rule) => !String(rule.source ?? '').startsWith('preset:')) ?? null;
      if (foreign) return { ...base, action: 'blocked', protected: true, actionReason: 'rule-not-owned-by-preset', blockingRule: foreign };
      if (activeRules.length > 1) return { ...base, action: 'blocked', protected: true, actionReason: 'multiple-existing-rules', blockingRule: activeRules[0] };
      if (existing && !existing.revokedAt) {
        if (sameValue) return { ...base, action: 'none', protected: false, actionReason: 'same-value' };
        return { ...base, action: 'update', protected: false, actionReason: null };
      }
      return { ...base, action: 'blocked', protected: true, actionReason: 'rule-scope-conflict', blockingRule: activeRules[0] ?? revokedRule };
    }
    if (policy === 'proposal') {
      if (allRules.length === 0) return { ...base, action: 'create', protected: false, actionReason: null };
      if (revokedRule) return { ...base, action: 'blocked', protected: true, actionReason: 'rule-revoked', blockingRule: revokedRule };
      const differing = activeRules.find((rule) => rule.mode !== item.mode) ?? null;
      if (differing) return { ...base, action: 'blocked', protected: true, actionReason: 'rule-differs', blockingRule: differing };
      if (existing && !existing.revokedAt) {
        if (sameValue) return { ...base, action: 'none', protected: false, actionReason: 'same-value' };
        return { ...base, action: 'blocked', protected: true, actionReason: 'rule-differs', blockingRule: existing };
      }
      return { ...base, action: 'blocked', protected: true, actionReason: 'existing-rule-other-scope', blockingRule: activeRules[0] ?? null };
    }
    return { ...base, action: 'blocked', protected: true, actionReason: 'policy-unknown' };
  }

  function previewDiffs(state, target, items) {
    return items.map((item) => {
      const exactExisting = ruleCandidates(state, target, item)
        .find((rule) => !rule.revokedAt) ?? ruleCandidates(state, target, item).find((rule) => rule.revokedAt) ?? null;
      const existing = item.blockingRule ?? exactExisting;
      let before = existing && !existing.revokedAt ? existing.mode : 'inherit';
      let beforeStatus = existing ? (existing.revokedAt ? 'revoked' : statusForStored(existing, state, target)) : 'inherit';
      if (existing && !existing.revokedAt && beforeStatus === 'expired') before = 'expired';
      const operation = operationById(item.operation);
      const action = item.action ?? (item.mode === 'remove-high-autonomy' ? 'revoke' : 'create');
      const after = action === 'blocked' || action === 'none'
        ? before
        : (action === 'revoke' || item.mode === 'remove-high-autonomy' ? 'inherit' : item.mode);
      const changes = ['create', 'update', 'reactivate', 'revoke'].includes(action);
      return {
        operation: item.operation, module: item.module ?? operation?.module ?? null,
        label: operation?.label ?? null, support: operation?.support ?? 'unknown',
        channelKey: item.channelKey ?? null, scope: item.channelKey ?? 'individual',
        before, after, requestedMode: item.requestedMode ?? item.mode, changes,
        action, actionReason: item.actionReason ?? null, protected: item.protected === true,
        overwrite: item.overwrite === true,
        beforeStatus, beforeSource: existing?.source ?? null, beforeExpiresAtUtcMs: existing?.expiresAtUtcMs ?? null,
        afterSource: (action === 'blocked' || action === 'none') ? (existing?.source ?? null)
          : (changes && action !== 'revoke' ? (item.policy === 'proposal' ? item.source : (item.afterSource ?? null)) : null),
        afterExpiresAtUtcMs: (action === 'blocked' || action === 'none') ? (existing?.expiresAtUtcMs ?? null)
          : (changes && action !== 'revoke' ? (item.expiresAtUtcMs ?? null) : null),
        expiresAtUtcMs: action === 'revoke' || action === 'blocked' || action === 'none' ? (existing?.expiresAtUtcMs ?? null) : (item.expiresAtUtcMs ?? null),
        ruleId: existing?.ruleId ?? null,
        needsModuleAuthorization: operation?.support !== 'soulheart-decided',
        hostApprovalRequired: operation?.support === 'host-approval-required',
      };
    });
  }

  function statusForStored(rule, state, target) {
    const context = {
      now: now(),
      individualKnown: true,
      individualArchived: target.individual.status === 'archived',
      channelState: channelStateForRule(rule, target.individual.individualId, target.catalog) ?? (rule.channelKey ? 'unknown' : null),
      // Session validity is verified asynchronously in view(); stored status is
      // conservative when it cannot be checked synchronously.
      sessionValid: rule.mode === 'session' ? null : undefined,
      sessionRequired: rule.mode === 'session',
      globalPaused: state.pauses?.global?.active === true,
      individualPaused: state.pauses?.individuals?.[target.individual.individualId]?.active === true,
    };
    // A session rule needs a verified session; without the async check mark it
    // as needing review instead of claiming it is active.
    if (rule.mode === 'session') return 'review-required';
    return ruleStatus(rule, context).status;
  }

  function previewResponse(kind, target, planItems, extra = {}) {
    const stateRead = readState();
    const state = stateRead.ok ? stateRead.state : defaultState();
    const diffs = previewDiffs(state, target, planItems);
    const stillNeedsApproval = OPERATIONS.filter((operation) => operation.support === 'host-approval-required')
      .map((operation) => ({ operation: operation.id, module: operation.module, label: operation.label, tool: operation.tool ?? null }));
    return {
      ok: true, kind, target: publicTarget(target), items: diffs,
      changes: diffs.filter((item) => item.changes).length,
      stillNeedsApproval,
      baseRevision: stateRead.ok ? state.revision : null,
      note: extra.note ?? {
        zh: '预览不会写入。确认时重新核对目标、渠道、目录修订和模块条件；仍需模块授权或 DSH 审批的项目不会被本授权绕过。',
        en: 'A preview writes nothing. Confirmation re-checks the target, channel, directory revision and module conditions; module grants and DSH approvals are never bypassed here.',
      },
      ...extra,
    };
  }

  function registerPreview(record) {
    const previewId = `authprev_${crypto.randomUUID().slice(0, 12)}`;
    const confirmationToken = crypto.randomBytes(18).toString('base64url');
    const entry = { ...record, previewId, confirmationToken, expiresAtUtcMs: now() + PREVIEW_TTL_MS };
    previews.set(previewId, entry);
    while (previews.size > 60) previews.delete(previews.keys().next().value);
    return {
      previewId, confirmationToken, expiresAtUtcMs: entry.expiresAtUtcMs,
      ...clone(entry.response), baseRevision: entry.baseRevision,
    };
  }

  function requireTarget(individualId) {
    return resolveTarget({ individualId });
  }

  async function recentExecution(individualId) {
    const read = readState();
    if (!read.ok) return [];
    return read.state.history.filter((item) => item.individualId === individualId && item.kind === 'execution').slice(-8).reverse();
  }

  async function preview(payload = {}) {
    const kind = payload.kind ?? 'set-rule';
    const read = readState();
    if (!read.ok) return read;
    const baseRevision = read.state.revision;
    if (kind === 'set-rule' || kind === 'wish') {
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      let target;
      if (payload.individualId) target = await resolveTarget({ individualId: payload.individualId, channelKey: payload.channelKey }, cat);
      else target = fail('target-required');
      let planItems = [];
      const extra = {};
      if (kind === 'set-rule') {
        if (!target.ok) return target;
        const checked = ruleInputFrom(payload, target);
        if (!checked.ok) return checked;
        planItems = [checked.item];
      } else {
        const parsed = interpretWish(payload.text);
        if (!parsed.ok) return { ...parsed, examples: supportedWishExamples() };
        const individuals = cat.individuals.filter((item) => item.status !== 'archived');
        if (!payload.individualId) {
          if (typeof payload.individualName !== 'string' || !payload.individualName.trim()) {
            return fail('target-required', { requiresTargetChoice: true, individuals });
          }
          const named = resolveWishTarget({ individuals, name: payload.individualName });
          if (!named.ok) return { ...named, requiresTargetChoice: true, individuals: named.candidates ?? individuals };
          target = await resolveTarget({ individualId: named.individual.individualId, channelKey: payload.channelKey, name: payload.individualName }, cat);
        }
        if (!target.ok) return target;
        const activeChannels = target.channels.filter((channel) => channel.status === 'active');
        let chosen = target.channel;
        if (payload.channelKey) {
          chosen = activeChannels.find((channel) => channelKeyOf(channel) === payload.channelKey) ?? null;
          if (!chosen) return fail('channel-not-owned', { channelKey: payload.channelKey });
        }
        if (!chosen && activeChannels.length > 1) {
          return fail('channel-ambiguous', { requiresChannelChoice: true, individual: target.individual, channels: activeChannels.map((channel) => ({ channelKey: channelKeyOf(channel), ...channel })) });
        }
        if (!chosen) return fail('channel-required', { individualId: target.individual.individualId });
        target = { ...target, channel: chosen, channelKey: channelKeyOf(chosen) };
        const operation = operationById(parsed.operation);
        planItems = [{
          operation: parsed.operation, module: operation?.module ?? null, mode: parsed.mode,
          expiresAtUtcMs: null, channelKey: target.channelKey, channelId: chosen.channelId ?? null,
          reason: null,
        }];
        extra.wish = { templateId: parsed.templateId, text: payload.text, requestedMode: parsed.mode, requestedOperation: parsed.operation };
        extra.note = parsed.note;
      }
      planItems = planItems.map((item) => ({ ...classifyPlanItem(read.state, target, item, 'owner'), afterSource: 'owner' }));
      const response = previewResponse(kind, target, planItems, extra);
      return registerPreview({
        kind: kind === 'wish' ? 'wish' : 'set-rule', targetSnapshot: { individualId: target.individual.individualId, channelKey: target.channelKey, channelId: target.channel?.channelId ?? null },
        baseRevision, planItems, response, wish: extra.wish ?? null, source: payload.source === 'agent' ? 'agent' : 'owner',
        reason: sanitizeText(payload.reason, AUTHORIZATION_LIMITS.maxReasonChars),
      });
    }
    if (kind === 'preset') {
      if (!AUTH_PRESETS.includes(payload.preset) || payload.preset === 'custom') return fail('preset-invalid');
      const target = await requireTarget(payload.individualId);
      if (!target.ok) return target;
      if (target.individual.status === 'archived') return fail('individual-archived');
      const info = previewPreset({ preset: payload.preset, currentRules: activeRulesFor(read.state, target.individual.individualId), now: now() });
      if (!info.ok) return info;
      const planItems = [];
      for (const [operationId, mode] of Object.entries(PRESET_DEFINITIONS[payload.preset].modes)) {
        const operation = operationById(operationId);
        const item = {
          operation: operationId, module: operation?.module ?? null, mode, expiresAtUtcMs: null,
          channelKey: null, channelId: null, reason: null,
        };
        planItems.push({
          ...classifyPlanItem(read.state, target, item, 'preset'),
          afterSource: `preset:${payload.preset}`,
        });
      }
      const response = previewResponse('preset', target, planItems, {
        preset: info,
        note: info.note,
        stillNeedsApproval: info.stillNeedsApproval,
      });
      return registerPreview({
        kind: 'preset', targetSnapshot: { individualId: target.individual.individualId },
        baseRevision, planItems, response, preset: payload.preset,
        reason: `preset:${payload.preset}`,
      });
    }
    if (kind === 'autonomy') {
      const target = await requireTarget(payload.individualId);
      if (!target.ok) return target;
      if (target.individual.status === 'archived') return fail('individual-archived');
      const desired = normalizeAutonomy({ mode: payload.mode === 'high' ? 'high' : 'off', items: payload.items });
      if (desired.mode === 'high' && Object.values(desired.items).every((value) => value !== true)) {
        // Allowed: enabling the mode alone must not trigger activity.
      }
      const existing = read.state.autonomy[target.individual.individualId] ?? defaultAutonomy();
      const rulePlan = [];
      const itemDiffs = [];
      for (const item of AUTONOMY_ITEMS) {
        const wanted = desired.mode === 'high' && desired.items[item.id] === true;
        const wasEnabled = existing?.mode === 'high' && existing.items?.[item.id] === true;
        const prefChanged = wasEnabled !== wanted;
        const operation = operationById(item.operation);
        const grantable = item.support === 'soulheart-decided' || item.support === 'local-partial';
        const allRules = read.state.rules.filter((rule) => rule.individualId === target.individual.individualId
          && rule.operation === item.operation);
        const candidates = allRules.filter((rule) => (rule.channelKey ?? null) === null);
        const otherScopeRules = allRules.filter((rule) => (rule.channelKey ?? null) !== null);
        const currentRule = candidates.find((rule) => !rule.revokedAt) ?? candidates.find((rule) => rule.revokedAt) ?? null;
        let action = 'none';
        let actionReason = prefChanged ? null : 'preference-unchanged';
        let protectedConflict = false;
        if (prefChanged && grantable) {
          if (wanted) {
            if (otherScopeRules.length > 0) {
              action = 'blocked'; actionReason = 'rule-exists-at-another-scope'; protectedConflict = true;
            } else if (!currentRule) action = 'create';
            else if (!currentRule.revokedAt) {
              if (currentRule.mode === 'longterm' && currentRule.source === 'high-autonomy') action = 'none';
              else { action = 'blocked'; actionReason = 'existing-rule-not-owned-by-high-autonomy'; protectedConflict = true; }
            } else if (currentRule.mode === 'longterm' && currentRule.source === 'high-autonomy' && currentRule.revokedBy === 'mode-off') {
              action = 'reactivate';
            } else {
              action = 'blocked';
              actionReason = currentRule.revokedBy === 'owner' ? 'rule-revoked-by-owner' : 'rule-revoked';
              protectedConflict = true;
            }
          } else if (currentRule && !currentRule.revokedAt && currentRule.mode === 'longterm' && currentRule.source === 'high-autonomy') {
            action = 'revoke';
          } else if (currentRule && !currentRule.revokedAt) {
            action = 'none';
            actionReason = 'rule-not-owned-by-high-autonomy';
          }
        } else if (prefChanged && !grantable) {
          actionReason = 'support-not-decided-by-soulheart';
        }
        itemDiffs.push({
          id: item.id, label: item.label, operation: item.operation, support: item.support,
          before: wasEnabled, after: wanted, changes: prefChanged,
          createsRule: action === 'create' || action === 'reactivate', removesRule: action === 'revoke',
          ruleAction: action, ruleActionReason: actionReason, ruleProtected: protectedConflict,
          ruleId: currentRule?.ruleId ?? null,
          hostApprovalStillRequired: item.support === 'host-approval-required', note: item.note,
        });
        if (grantable) {
          const planAction = action;
          rulePlan.push({
            operation: item.operation, module: operation?.module ?? null, mode: wanted ? 'longterm' : 'remove-high-autonomy',
            expiresAtUtcMs: null, channelKey: null, channelId: null, reason: 'high-autonomy preference',
            autonomyItem: item.id, requestedMode: wanted ? 'longterm' : 'inherit',
            action: planAction, actionReason, protected: action === 'blocked',
            afterSource: wanted ? 'high-autonomy' : null,
            ...(planAction === 'blocked' ? { mode: 'longterm' } : {}),
          });
        }
      }
      const response = previewResponse('autonomy', target, rulePlan, {
        autonomy: { before: autonomyView(existing), after: autonomyView(desired), items: itemDiffs },
        note: {
          zh: '开启“高度自主”本身不触发任何活动；每项按实际能力生效。需要 DSH 审批或模块自身授权的项目不会被本页放开。',
          en: 'Enabling high autonomy triggers no activity by itself; each item follows its real capability. Host-approval or module-grant items are never opened here.',
        },
      });
      return registerPreview({
        kind: 'autonomy', targetSnapshot: { individualId: target.individual.individualId },
        baseRevision, planItems: rulePlan, response, autonomy: desired,
        reason: 'autonomy-preference',
      });
    }
    if (kind === 'proposal-decision') {
      const proposal = read.state.proposals.find((item) => item.proposalId === payload.proposalId) ?? null;
      if (!proposal) return fail('proposal-not-found');
      if (proposal.status !== 'pending') return fail('proposal-not-pending', { status: proposal.status });
      if (Number.isFinite(proposal.expiresAtUtcMs) && proposal.expiresAtUtcMs <= now()) return fail('proposal-expired');
      const decision = payload.decision;
      if (!['approve', 'reject', 'defer'].includes(decision)) return fail('decision-invalid');
      const target = await requireTarget(proposal.individualId);
      if (!target.ok) return target;
      const items = decision === 'approve'
        ? (Array.isArray(payload.items) && payload.items.length > 0 ? payload.items : proposal.items)
        : [];
      const planItems = [];
      if (decision === 'approve') {
        for (const item of items) {
          const operation = operationById(item.operation);
          if (!operation) return fail('operation-unknown');
          if (!AUTH_MODES.includes(item.mode)) return fail('mode-invalid');
          const channelKey = item.channelKey ?? proposal.channelKey ?? null;
          if (item.mode === 'session' && !channelKey) return fail('session-scope-required');
          const expiry = validateModeInput({ mode: item.mode, expiresAtUtcMs: item.expiresAtUtcMs ?? item.expiresAt ?? null, now: now() });
          if (!expiry.ok) return expiry;
          planItems.push({
            operation: operation.id, module: operation.module, mode: item.mode,
            expiresAtUtcMs: expiry.expiresAtUtcMs, channelKey,
            channelId: channelKey ? (target.catalog.channels.find((channel) => channelKeyOf(channel) === channelKey)?.channelId ?? null) : null,
            reason: sanitizeText(payload.note, AUTHORIZATION_LIMITS.maxReasonChars) ?? proposal.reason ?? null,
            source: proposal.source === 'agent' ? 'owner-approved-agent-proposal' : 'owner',
          });
        }
        planItems.splice(0, planItems.length, ...planItems.map((item) => ({
          ...classifyPlanItem(read.state, target, item, 'proposal'),
          afterSource: item.source,
        })));
      }
      const response = previewResponse('proposal-decision', target, planItems, {
        proposal: { proposalId: proposal.proposalId, status: proposal.status, decision, originalItems: proposal.items, items },
        note: decision === 'approve'
          ? { zh: '同意后才会写入规则；可以修改后再同意。拒绝或暂缓不会授予任何权限。', en: 'Rules are written only after approval; you can edit before approving. Reject or defer grants nothing.' }
          : { zh: '拒绝或暂缓不会授予任何权限，也不会更改现有规则。', en: 'Reject or defer grants nothing and changes no existing rule.' },
      });
      return registerPreview({
        kind: 'proposal-decision', targetSnapshot: { individualId: target.individual.individualId },
        baseRevision, planItems, response, decision, proposalId: proposal.proposalId,
        reason: sanitizeText(payload.note, AUTHORIZATION_LIMITS.maxReasonChars),
      });
    }
    return fail('preview-kind-invalid');
  }

  function applyRuleItem(state, item, target, meta, at) {
    const action = item.action ?? 'create';
    if (action === 'none' || action === 'blocked' || item.protected === true) return null;
    const candidates = state.rules.filter((rule) => rule.individualId === target.individual.individualId
      && (rule.channelKey ?? null) === (item.channelKey ?? null) && rule.operation === item.operation);
    const existing = candidates.find((rule) => !rule.revokedAt) ?? candidates.find((rule) => rule.revokedAt) ?? null;
    const nowIso = iso(at);
    if (action === 'revoke' || item.mode === 'remove-high-autonomy') {
      if (existing && !existing.revokedAt && existing.source === (meta.source ?? 'owner')) {
        existing.revokedAt = nowIso; existing.revokedBy = meta.source === 'high-autonomy' ? 'mode-off' : 'owner';
        existing.updatedAt = nowIso; existing.version = (existing.version ?? 0) + 1; existing.status = 'revoked';
        return { rule: existing, action: 'revoked', mode: 'revoked' };
      }
      return null;
    }
    const mode = item.mode;
    if (existing && (action === 'update' || action === 'reactivate')) {
      existing.mode = mode;
      existing.status = mode === 'forbid' ? 'forbid' : 'grant';
      existing.expiresAtUtcMs = item.expiresAtUtcMs ?? null;
      existing.channelId = item.channelId ?? existing.channelId ?? null;
      existing.semanticsVersion = SEMANTICS_VERSION;
      existing.source = meta.source ?? 'owner';
      existing.reason = item.reason ?? meta.reason ?? null;
      existing.revokedAt = null;
      existing.revokedBy = null;
      existing.updatedAt = nowIso;
      existing.version = (existing.version ?? 0) + 1;
      return { rule: existing, action: action === 'reactivate' ? 'reactivated' : 'updated', mode };
    }
    if (existing) return null;
    const rule = {
      ruleId: `rule_${crypto.randomUUID().slice(0, 12)}`,
      individualId: target.individual.individualId, operation: item.operation, module: item.module ?? operationById(item.operation)?.module ?? null,
      mode, status: mode === 'forbid' ? 'forbid' : 'grant', expiresAtUtcMs: item.expiresAtUtcMs ?? null,
      channelKey: item.channelKey ?? null, channelId: item.channelId ?? null,
      source: meta.source ?? 'owner', reason: item.reason ?? meta.reason ?? null,
      semanticsVersion: SEMANTICS_VERSION, version: 1, createdAt: nowIso, updatedAt: nowIso,
      revokedAt: null, revokedBy: null,
    };
    state.rules.push(rule);
    return { rule, action: 'created', mode };
  }

  async function apply(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    return serialized(async () => {
      const preview = previews.get(payload.previewId);
      if (!preview) {
        const already = appliedPreviews.get(payload.previewId);
        if (already) return { ...clone(already), idempotent: true };
        return fail('preview-not-found');
      }
      if (preview.confirmationToken !== payload.confirmationToken) return fail('confirmation-token-invalid');
      if (now() > preview.expiresAtUtcMs) { previews.delete(preview.previewId); return fail('preview-expired'); }
      const read = readState();
      if (!read.ok) return read;
      if (read.state.revision !== preview.baseRevision) {
        previews.delete(preview.previewId);
        return fail('preview-stale', { reason: 'authorization-revision-changed' });
      }
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      const target = await resolveTarget({ individualId: preview.targetSnapshot.individualId, channelKey: preview.targetSnapshot.channelKey ?? undefined }, cat);
      if (!target.ok) { previews.delete(preview.previewId); return fail('preview-stale', { reason: target.code }); }
      const nonApprovingDecision = preview.kind === 'proposal-decision' && preview.decision !== 'approve';
      if (target.individual.status === 'archived' && !nonApprovingDecision) return fail('individual-archived');
      for (const item of preview.planItems) {
        if (!item.channelKey) continue;
        const channel = cat.channels.find((entry) => channelKeyOf(entry) === item.channelKey) ?? null;
        if (!channel || channel.status !== 'active' || channel.individualId !== target.individual.individualId
          || (preview.targetSnapshot.channelId && channel.channelId !== preview.targetSnapshot.channelId)) {
          previews.delete(preview.previewId);
          return fail('channel-changed', { channelKey: item.channelKey });
        }
        if (preview.kind === 'wish' || (preview.planItems ?? []).some((entry) => entry.mode === 'session')) {
          const valid = await sessionValidFor(channel);
          if (valid === false) return fail('session-unavailable');
        }
      }
      const at = now();
      const next = clone(read.state);
      const appliedItems = [];
      const skippedItems = [];
      const historyEntries = [];
      let stateChanged = false;
      const meta = {
        source: preview.kind === 'autonomy' ? 'high-autonomy' : (preview.kind === 'preset' ? `preset:${preview.preset}` : 'owner'),
        reason: preview.reason ?? null,
      };
      if (preview.kind === 'proposal-decision') {
        const proposal = next.proposals.find((item) => item.proposalId === preview.proposalId);
        if (!proposal) return fail('proposal-not-found');
        if (proposal.status !== 'pending') return fail('proposal-not-pending', { status: proposal.status });
        const decidedAt = iso(at);
        proposal.decision = preview.decision;
        proposal.decidedAt = decidedAt;
        proposal.updatedAt = decidedAt;
        proposal.items = clone(preview.response.proposal.items);
        proposal.status = preview.decision === 'approve' ? 'approved' : (preview.decision === 'reject' ? 'rejected' : 'deferred');
        proposal.note = preview.reason ?? null;
        stateChanged = true;
        historyEntries.push(appendHistory(next, {
          kind: 'decision', individualId: target.individual.individualId, channelKey: proposal.channelKey ?? null,
          action: 'proposal-decision', result: proposal.status, actor: 'owner', proposalId: proposal.proposalId,
          summary: `${proposal.items.length} item(s) ${proposal.status}`,
        }, at));
        if (preview.decision === 'approve') {
          for (const item of preview.planItems) {
            if (!['create', 'update', 'reactivate', 'revoke'].includes(item.action ?? 'create')) {
              skippedItems.push({ operation: item.operation, channelKey: item.channelKey ?? null, action: item.action ?? 'none', reason: item.actionReason ?? null, protected: item.protected === true });
              continue;
            }
            const result = applyRuleItem(next, item, target, { ...meta, source: proposal.source === 'agent' ? 'owner-approved-agent-proposal' : 'owner' }, at);
            if (result) {
              stateChanged = true;
              appliedItems.push({ ...item, ruleId: result.rule.ruleId, planAction: item.action, action: result.action });
              historyEntries.push(appendHistory(next, {
                kind: 'execution', individualId: target.individual.individualId, channelKey: item.channelKey ?? null,
                module: item.module, action: item.operation, result: 'rule-applied', actor: 'owner', ruleId: result.rule.ruleId,
                proposalId: proposal.proposalId, summary: result.action,
              }, at));
            }
          }
        }
      } else if (preview.kind === 'autonomy') {
        const previousPreference = normalizeAutonomy(read.state.autonomy[target.individual.individualId] ?? defaultAutonomy());
        const desiredPreference = normalizeAutonomy(preview.autonomy);
        const preferenceChanged = previousPreference.mode !== desiredPreference.mode
          || JSON.stringify(previousPreference.items) !== JSON.stringify(desiredPreference.items);
        if (preferenceChanged) {
          next.autonomy[target.individual.individualId] = { ...desiredPreference, updatedAt: iso(at) };
          stateChanged = true;
        }
        for (const item of preview.planItems) {
          if (!['create', 'update', 'reactivate', 'revoke'].includes(item.action ?? 'create')) {
            skippedItems.push({ operation: item.operation, channelKey: item.channelKey ?? null, action: item.action ?? 'none', reason: item.actionReason ?? null, protected: item.protected === true, autonomyItem: item.autonomyItem ?? null });
            continue;
          }
          const result = applyRuleItem(next, item, target, { source: 'high-autonomy', reason: 'high-autonomy preference' }, at);
          if (result) {
            stateChanged = true;
            appliedItems.push({ operation: item.operation, module: item.module, mode: item.mode, ruleId: result.rule.ruleId, planAction: item.action, action: result.action, autonomyItem: item.autonomyItem ?? null });
            historyEntries.push(appendHistory(next, {
              kind: 'execution', individualId: target.individual.individualId, module: item.module, action: item.operation,
              result: result.action === 'revoked' ? 'rule-revoked' : 'rule-applied', actor: 'owner', ruleId: result.rule.ruleId,
            }, at));
          }
        }
        if (preferenceChanged) {
          stateChanged = true;
          historyEntries.push(appendHistory(next, {
            kind: 'decision', individualId: target.individual.individualId, action: 'autonomy-preference',
            result: desiredPreference.mode === 'high' ? 'high-autonomy-enabled' : 'high-autonomy-off', actor: 'owner',
            summary: `${Object.values(desiredPreference.items).filter(Boolean).length} item(s) enabled, ${appliedItems.length} rule(s) changed`,
          }, at));
        }
      } else {
        for (const item of preview.planItems) {
          if (!['create', 'update', 'reactivate', 'revoke'].includes(item.action ?? 'create')) {
            skippedItems.push({ operation: item.operation, channelKey: item.channelKey ?? null, action: item.action ?? 'none', reason: item.actionReason ?? null, protected: item.protected === true });
            continue;
          }
          const result = applyRuleItem(next, item, target, meta, at);
          if (!result) continue;
          stateChanged = true;
          appliedItems.push({ ...item, ruleId: result.rule.ruleId, planAction: item.action, action: result.action });
          historyEntries.push(appendHistory(next, {
            kind: 'decision', individualId: target.individual.individualId, channelKey: item.channelKey ?? null,
            module: item.module, action: item.operation, result: `rule-${result.mode}`, actor: 'owner', ruleId: result.rule.ruleId,
            summary: preview.kind === 'preset' ? `preset:${preview.preset}` : (preview.kind === 'wish' ? 'wish-confirmed' : 'rule-set'),
          }, at));
        }
        if (appliedItems.length > 0) {
          if (preview.kind === 'preset') {
            next.presets[target.individual.individualId] = { preset: preview.preset, updatedAt: iso(at) };
          }
          historyEntries.push(appendHistory(next, {
            kind: 'execution', individualId: target.individual.individualId,
            channelKey: appliedItems.length === 1 ? (appliedItems[0].channelKey ?? null) : null,
            module: appliedItems.length === 1 ? (appliedItems[0].module ?? null) : null,
            action: appliedItems.length === 1 ? appliedItems[0].operation : 'rules',
            result: 'applied', actor: 'owner', summary: `${appliedItems.length} rule(s) applied`,
          }, at));
        }
      }
      if (stateChanged) {
        next.revision += 1;
        next.updatedAt = iso(at);
        try { writeState(next); }
        catch { return fail('authorization-persist-failed', { persisted: false, active: false }); }
      }
      previews.delete(preview.previewId);
      const result = {
        ok: true, changed: stateChanged,
        kind: preview.kind, target: publicTarget(target), applied: appliedItems, skipped: skippedItems, revision: next.revision,
        history: historyEntries, persisted: true,
      };
      appliedPreviews.set(preview.previewId, clone(result));
      while (appliedPreviews.size > 50) appliedPreviews.delete(appliedPreviews.keys().next().value);
      return result;
    });
  }

  async function revoke(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const at = now();
      const next = clone(read.state);
      let rule = null;
      if (typeof payload.ruleId === 'string' && payload.ruleId) {
        rule = next.rules.find((item) => item.ruleId === payload.ruleId) ?? null;
      } else if (typeof payload.individualId === 'string' && typeof payload.operation === 'string') {
        rule = next.rules.find((item) => item.individualId === payload.individualId && item.operation === payload.operation
          && (item.channelKey ?? null) === (payload.channelKey ?? null) && !item.revokedAt) ?? null;
      }
      if (!rule) return fail('rule-not-found');
      if (rule.revokedAt) return { ok: true, changed: false, ruleId: rule.ruleId, revokedAt: rule.revokedAt, revision: next.revision };
      rule.revokedAt = iso(at); rule.revokedBy = 'owner'; rule.status = 'revoked'; rule.updatedAt = iso(at); rule.version = (rule.version ?? 0) + 1;
      appendHistory(next, {
        kind: 'decision', individualId: rule.individualId, channelKey: rule.channelKey ?? null,
        module: rule.module ?? null, action: rule.operation, result: 'revoked', actor: 'owner', ruleId: rule.ruleId,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed'); }
      return { ok: true, changed: true, ruleId: rule.ruleId, revokedAt: rule.revokedAt, revision: next.revision };
    });
  }

  function normalizeProposalItems(items) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 12) return fail('proposal-items-invalid');
    const output = [];
    for (const raw of items) {
      if (!isRecord(raw)) return fail('proposal-items-invalid');
      const operation = operationById(raw.operation);
      if (!operation) return fail('operation-unknown', { operation: raw.operation ?? null });
      if (!AUTH_MODES.includes(raw.mode)) return fail('mode-invalid');
      const expiry = validateModeInput({ mode: raw.mode, expiresAtUtcMs: raw.expiresAtUtcMs ?? raw.expiresAt ?? null, now: now() });
      if (!expiry.ok) return expiry;
      output.push({ operation: operation.id, module: operation.module, mode: raw.mode, expiresAtUtcMs: expiry.expiresAtUtcMs });
    }
    return { ok: true, items: output };
  }

  async function proposeInternal(payload, { workspaceId = null, sessionId = null, channelKey: forcedChannelKey = null, source = 'agent' } = {}) {
    const reason = sanitizeText(payload.reason, AUTHORIZATION_LIMITS.maxReasonChars);
    if (!reason) return fail('proposal-reason-required');
    const checkedItems = normalizeProposalItems(payload.items);
    if (!checkedItems.ok) return checkedItems;
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      let target;
      if (workspaceId && sessionId) target = await resolveTarget({ workspaceId, sessionId }, cat);
      else target = await resolveTarget({ individualId: payload.individualId, channelKey: forcedChannelKey ?? payload.channelKey }, cat);
      if (!target.ok) return target;
      if (target.individual.status === 'archived') return fail('individual-archived');
      const channelKey = forcedChannelKey ?? payload.channelKey ?? target.channelKey ?? null;
      if (channelKey) {
        const channel = cat.channels.find((item) => channelKeyOf(item) === channelKey) ?? null;
        if (!channel || channel.status !== 'active' || channel.individualId !== target.individual.individualId) return fail('channel-not-owned');
      }
      const items = checkedItems.items.map((item) => {
        if (item.mode === 'session' && !channelKey) return { ...item, error: 'session-scope-required' };
        return item;
      });
      if (items.some((item) => item.error)) return fail('session-scope-required');
      const signature = JSON.stringify(items.map((item) => [item.operation, item.mode, item.expiresAtUtcMs ?? null]));
      const duplicate = read.state.proposals.find((proposal) => proposal.individualId === target.individual.individualId
        && (proposal.channelKey ?? null) === channelKey && proposal.status === 'pending'
        && JSON.stringify(proposal.items.map((item) => [item.operation, item.mode, item.expiresAtUtcMs ?? null])) === signature);
      if (duplicate) {
        return { ok: true, proposalId: duplicate.proposalId, status: duplicate.status, duplicate: true, authorized: false, requiresUserDecision: true };
      }
      const at = now();
      const next = clone(read.state);
      const proposal = {
        proposalId: `prop_${crypto.randomUUID().slice(0, 12)}`,
        individualId: target.individual.individualId, channelKey,
        items, reason, source, status: 'pending',
        createdAt: iso(at), updatedAt: iso(at), decidedAt: null, decision: null,
        expiresAtUtcMs: at + 7 * 24 * 3600 * 1000,
      };
      next.proposals.push(proposal);
      if (next.proposals.length > AUTHORIZATION_LIMITS.maxProposals) next.proposals = next.proposals.slice(-AUTHORIZATION_LIMITS.maxProposals);
      appendHistory(next, {
        kind: 'request', individualId: proposal.individualId, channelKey, action: 'propose', result: 'pending', actor: source,
        proposalId: proposal.proposalId, summary: `${items.length} item(s) requested`,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed'); }
      return {
        ok: true, proposalId: proposal.proposalId, status: 'pending', duplicate: false,
        authorized: false, requiresUserDecision: true, items: proposal.items, revision: next.revision,
        note: { zh: '申请只是待决定记录，用户同意前不会生效。', en: 'A request is only a pending record; it has no effect until the owner approves it.' },
      };
    });
  }

  async function propose(payload = {}) {
    return await proposeInternal(payload, { source: payload.source === 'owner' ? 'owner' : 'agent' });
  }

  async function proposeFromSession({ workspaceId, sessionId, reason, items }) {
    if (typeof workspaceId !== 'string' || !workspaceId || typeof sessionId !== 'string' || !sessionId) return fail('context-missing');
    return await proposeInternal({ reason, items }, { workspaceId, sessionId, source: 'agent' });
  }

  const ACTIVITY_OPERATIONS = {
    A: (id) => id.startsWith('a.'),
    F: (id) => id.startsWith('f.'),
    'G-proactive': (id) => id === 'g.proactive.send',
    'G-contact': (id) => id === 'g.contact.deliver',
    H: (id) => id.startsWith('h.'),
    J: (id) => id === 'j.learning.run',
    life: (id) => id.startsWith('life.'),
  };

  function countPauseItems(items) {
    const list = Array.isArray(items) ? items : [];
    return {
      paused: list.filter((item) => item.status === 'paused').length,
      alreadyPaused: list.filter((item) => item.status === 'already-paused').length,
      failed: list.filter((item) => item.status === 'failed').length,
      unknown: list.filter((item) => item.status === 'unknown').length,
      skipped: list.filter((item) => item.status === 'skipped' || item.status === 'not-applicable' || item.status === 'deferred').length,
    };
  }

  function activityLocation(item, cat) {
    const scope = item?.scope ?? 'installation';
    if (isRecord(scope) && typeof scope.workspaceId === 'string' && typeof scope.sessionId === 'string') {
      const channelKey = keyOf(scope.workspaceId, scope.sessionId);
      const channel = cat.channels.find((entry) => channelKeyOf(entry) === channelKey) ?? null;
      if (!channel || channel.status !== 'active') {
        return {
          attribution: 'unknown', scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
          channelKey, channelId: channel?.channelId ?? null, individualId: channel?.individualId ?? null,
        };
      }
      return {
        attribution: 'individual', scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId },
        channelKey, channelId: channel.channelId ?? null, individualId: channel.individualId ?? null,
      };
    }
    if (scope === 'installation' || scope === null || scope === undefined) {
      return { attribution: 'installation', scope: 'installation', channelKey: null, channelId: null, individualId: null };
    }
    return { attribution: 'unknown', scope: clone(scope), channelKey: null, channelId: null, individualId: null };
  }

  function centralRuleSnapshots(state, activity) {
    const match = ACTIVITY_OPERATIONS[activity.module];
    if (!match || !activity.individualId) return [];
    return state.rules.filter((rule) => rule.individualId === activity.individualId
      && !rule.revokedAt && match(rule.operation)
      && (activity.channelKey
        ? (!rule.channelKey || rule.channelKey === activity.channelKey)
        : (activity.attribution === 'installation' ? !rule.channelKey : true)))
      .map((rule) => ({
        ruleId: rule.ruleId, operation: rule.operation, version: rule.version ?? 0,
        mode: rule.mode, expiresAtUtcMs: rule.expiresAtUtcMs ?? null,
      }));
  }

  function mergePauseActivity(state, item, { pauseId, at, cat }) {
    if (item.status !== 'paused' && item.status !== 'already-paused') return null;
    const key = typeof item.key === 'string' && item.key ? item.key : `${item.module ?? 'runtime'}:${item.status}`;
    const location = activityLocation(item, cat);
    const existing = state.activities[key] ?? null;
    const existingOwned = existing?.owned === true;
    const ownership = item.status === 'paused' || existingOwned;
    const reason = { id: pauseId, at: iso(at) };
    let activity;
    if (existing && ownership) {
      activity = existing;
      if (item.status === 'paused') {
        activity.preState = existing.preState === 'already-paused' && !existing.owned ? 'active' : existing.preState;
        activity.owned = true;
      }
      if (!Array.isArray(activity.reasons)) activity.reasons = [];
      if (!activity.reasons.some((entry) => entry.id === pauseId)) activity.reasons.push(reason);
      activity.pausedVersion = item.versionAfter ?? activity.pausedVersion ?? null;
      activity.lastError = null;
      activity.updatedAt = iso(at);
    } else if (existing && item.status === 'already-paused') {
      activity = existing;
      if (!Array.isArray(activity.reasons)) activity.reasons = [];
      if (!activity.reasons.some((entry) => entry.id === pauseId)) activity.reasons.push(reason);
      activity.updatedAt = iso(at);
    } else {
      activity = {
        key, module: item.module ?? null, scope: item.scope ?? 'installation',
        policyScope: item.policyScope ?? null, targetId: item.targetId ?? null,
        ...location,
        owned: item.status === 'paused',
        preState: item.status === 'paused' ? 'active' : 'already-paused',
        pausedVersion: item.versionAfter ?? null,
        reasons: [reason],
        authorization: [],
        createdAt: iso(at), updatedAt: iso(at), lastError: null,
      };
      activity.authorization = centralRuleSnapshots(state, activity);
    }
    if (!Array.isArray(activity.authorization)) activity.authorization = centralRuleSnapshots(state, activity);
    state.activities[key] = activity;
    return activity;
  }

  function activityRuntimeItem(activity) {
    return {
      key: activity.key, module: activity.module, scope: clone(activity.scope),
      policyScope: clone(activity.policyScope), targetId: activity.targetId ?? null,
      status: 'paused', versionAfter: activity.pausedVersion ?? null,
    };
  }

  function validateActivityResume(activity, state, cat, atMs) {
    if (activity.attribution === 'unknown') return fail('activity-unknown-attribution');
    if (activity.attribution === 'individual') {
      const individual = cat.individuals.find((entry) => entry.individualId === activity.individualId) ?? null;
      if (!individual) return fail('activity-individual-missing');
      if (individual.status === 'archived') return fail('activity-individual-archived');
      if (activity.channelKey) {
        const channel = cat.channels.find((entry) => channelKeyOf(entry) === activity.channelKey) ?? null;
        if (!channel || channel.status !== 'active' || channel.individualId !== activity.individualId
          || (activity.channelId && channel.channelId !== activity.channelId)) {
          return fail('activity-channel-changed');
        }
      }
    }
    // A pending resume keeps the original responsibility, not a licence to
    // bypass a pause layer that was created after the failure. Installation-
    // level A is unaffected by a single-fish pause, while scoped activities
    // are held by the global layer and their own individual's layer.
    if (state.pauses?.global?.active === true) return fail('activity-other-pause-active');
    if (activity.individualId && state.pauses?.individuals?.[activity.individualId]?.active === true) {
      return fail('activity-other-pause-active');
    }
    if (Array.isArray(state.activities?.[activity.key]?.reasons) && state.activities[activity.key].reasons.length > 0) {
      return fail('activity-other-pause-active');
    }
    const snapshots = Array.isArray(activity.authorization) ? activity.authorization : [];
    for (const snapshot of snapshots) {
      const rule = state.rules.find((entry) => entry.ruleId === snapshot.ruleId) ?? null;
      if (!rule || rule.revokedAt) return fail('activity-authorization-revoked');
      if ((rule.version ?? 0) !== snapshot.version || rule.mode !== snapshot.mode
        || (rule.expiresAtUtcMs ?? null) !== (snapshot.expiresAtUtcMs ?? null)) {
        return fail('activity-authorization-changed');
      }
      if (rule.mode === 'timed' && (!Number.isFinite(rule.expiresAtUtcMs) || rule.expiresAtUtcMs <= atMs)) {
        return fail('activity-authorization-expired');
      }
    }
    const snapshotIds = new Set(snapshots.map((entry) => entry.ruleId));
    const match = ACTIVITY_OPERATIONS[activity.module];
    if (match && activity.individualId) {
      const relevant = state.rules.filter((rule) => rule.individualId === activity.individualId
        && match(rule.operation)
        && (activity.channelKey ? (!rule.channelKey || rule.channelKey === activity.channelKey) : true));
      for (const rule of relevant) {
        if (snapshotIds.has(rule.ruleId)) continue;
        if (rule.revokedAt) return fail('activity-authorization-revoked');
        if (rule.mode === 'forbid' || rule.mode === 'ask') return fail('activity-authorization-restricted');
      }
    }
    return { ok: true };
  }

  async function pause(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    const scope = payload.scope === 'global' ? 'global' : 'individual';
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      let target = null;
      let individualId = null;
      let scopes = [];
      if (scope === 'individual') {
        target = await resolveTarget({ individualId: payload.individualId, channelKey: payload.channelKey }, cat);
        if (!target.ok) return target;
        individualId = target.individual.individualId;
        const existing = read.state.pauses?.individuals?.[individualId];
        if (existing?.active) {
          return {
            ok: true, alreadyPaused: true, pauseId: existing.pauseId, scope, items: clone(existing.items ?? []),
            counts: clone(existing.counts ?? {}), revision: read.state.revision, active: true,
            partial: (existing.counts?.failed ?? 0) > 0 || (existing.counts?.unknown ?? 0) > 0,
            retryAvailable: (existing.counts?.failed ?? 0) > 0 || (existing.counts?.unknown ?? 0) > 0,
          };
        }
        scopes = target.channels.filter((channel) => channel.status === 'active')
          .map((channel) => ({ workspaceId: channel.workspaceId, sessionId: channel.sessionId }));
      } else {
        if (read.state.pauses?.global?.active) {
          const existing = read.state.pauses.global;
          return {
            ok: true, alreadyPaused: true, pauseId: existing.pauseId, scope, items: clone(existing.items ?? []),
            counts: clone(existing.counts ?? {}), revision: read.state.revision, active: true,
            partial: (existing.counts?.failed ?? 0) > 0 || (existing.counts?.unknown ?? 0) > 0,
            retryAvailable: (existing.counts?.failed ?? 0) > 0 || (existing.counts?.unknown ?? 0) > 0,
          };
        }
        const seen = new Set();
        for (const channel of cat.channels) {
          if (channel.status !== 'active') continue;
          const k = keyOf(channel.workspaceId, channel.sessionId);
          if (seen.has(k)) continue; seen.add(k);
          scopes.push({ workspaceId: channel.workspaceId, sessionId: channel.sessionId });
        }
        for (const view of cat.views) {
          if (!view.target?.workspaceId || !view.target?.sessionId) continue;
          const k = keyOf(view.target.workspaceId, view.target.sessionId);
          if (seen.has(k)) continue; seen.add(k);
          scopes.push({ workspaceId: view.target.workspaceId, sessionId: view.target.sessionId });
        }
      }
      const targetSnapshots = {};
      for (const scopeEntry of scopes) {
        const scopeKey = keyOf(scopeEntry.workspaceId, scopeEntry.sessionId);
        const channel = cat.channels.find((entry) => channelKeyOf(entry) === scopeKey) ?? null;
        if (!channel) continue;
        targetSnapshots[scopeKey] = {
          channelId: channel.channelId ?? null,
          individualId: channel.individualId ?? null,
          revision: channel.revision ?? null,
        };
      }
      let items = [];
      if (typeof pauseRuntime !== 'function') {
        items = [{ key: 'runtime', module: null, scope: scope === 'global' ? 'global' : 'individual', status: 'unknown', reason: 'pause-runtime-unavailable' }];
      } else {
        try {
          const result = await pauseRuntime({ scope, individualId, scopes });
          items = Array.isArray(result?.items) ? result.items : [];
        } catch (error) {
          items = [{ key: 'runtime', module: null, scope: scope === 'global' ? 'global' : 'individual', status: 'failed', reason: error?.code ?? 'pause-runtime-failed' }];
        }
      }
      const counts = countPauseItems(items);
      const pausedCount = counts.paused + counts.alreadyPaused;
      const failedCount = counts.failed;
      const unknownCount = counts.unknown;
      const skippedCount = counts.skipped;
      const at = now();
      const pauseId = `pause_${crypto.randomUUID().slice(0, 12)}`;
      const record = {
        pauseId, scope, individualId, active: true, at: iso(at), items,
        counts, scopes: clone(scopes), attempts: 0, lastRetryAt: null,
        targets: targetSnapshots, targetDirectoryRevision: cat.directoryRevision ?? null,
        modules: [...new Set(items.map((item) => item.module).filter(Boolean))],
      };
      const next = clone(read.state);
      if (!isRecord(next.pauses)) next.pauses = { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
      if (!isRecord(next.pauses.individuals)) next.pauses.individuals = {};
      if (!isRecord(next.activities)) next.activities = {};
      if (!Array.isArray(next.pendingResumes)) next.pendingResumes = [];
      for (const item of items) mergePauseActivity(next, item, { pauseId, at, cat });
      if (scope === 'global') next.pauses.global = record;
      else next.pauses.individuals[individualId] = record;
      appendHistory(next, {
        kind: 'decision', individualId, action: 'pause',
        result: failedCount > 0 || unknownCount > 0 ? 'partial' : 'paused', actor: 'owner', pauseId,
        summary: `paused ${pausedCount}, failed ${failedCount}, unknown ${unknownCount}, skipped ${skippedCount}`,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed', { persisted: false }); }
      return {
        ok: true, alreadyPaused: false, pauseId, scope, target: target ? publicTarget(target) : null,
        items, counts: record.counts, revision: next.revision, persisted: true, active: true,
        partial: failedCount > 0 || unknownCount > 0,
        retryAvailable: failedCount > 0 || unknownCount > 0,
        note: { zh: '暂停保留配置与数据；恢复只恢复仍具有效授权且原本在运行的活动，不会补跑错过的机会。', en: 'Pausing keeps configuration and data; resume only restores activities still valid and previously running, never replayed missed opportunities.' },
      };
    });
  }

  async function resume(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    const scope = payload.scope === 'global' ? 'global' : 'individual';
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const next = clone(read.state);
      const record = scope === 'global' ? next.pauses?.global : next.pauses?.individuals?.[payload.individualId];
      if (!record || !record.active) return fail('no-active-pause');
      if (typeof payload.pauseId === 'string' && payload.pauseId && payload.pauseId !== record.pauseId) return fail('pause-id-mismatch');
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      if (scope === 'individual') {
        const target = await resolveTarget({ individualId: payload.individualId }, cat);
        if (!target.ok) return target;
        if (target.individual.status === 'archived') return fail('individual-archived');
      }
      if (!isRecord(next.activities)) next.activities = {};
      if (!Array.isArray(next.pendingResumes)) next.pendingResumes = [];
      const at = now();
      const touched = [];
      for (const [key, activity] of Object.entries(next.activities)) {
        if (!Array.isArray(activity.reasons) || !activity.reasons.some((entry) => entry?.id === record.pauseId)) continue;
        activity.reasons = activity.reasons.filter((entry) => entry?.id !== record.pauseId);
        activity.updatedAt = iso(at);
        touched.push(key);
      }

      // A record written by R0 has no per-activity ledger. Only a single
      // active layer can be reconstructed safely; with multiple active layers
      // the old record cannot prove ownership, so no automatic resume occurs.
      const otherActiveLayers = (scope !== 'global' && next.pauses?.global?.active ? [next.pauses.global] : [])
        .concat(Object.entries(next.pauses?.individuals ?? {}).filter(([id, entry]) => (scope === 'global' || id !== payload.individualId) && entry?.active).map(([, entry]) => entry));
      const legacy = touched.length === 0 && (record.items ?? []).some((item) => item.status === 'paused' || item.status === 'already-paused');
      const legacyResume = legacy && otherActiveLayers.length === 0;
      if (legacy && !legacyResume) {
        return fail('pause-state-requires-review', { persisted: false, active: true, reason: 'legacy-multi-layer-state' });
      }
      if (!legacyResume) {
        // This layer is the one being released; validation must not count it
        // as another active pause. The write still happens only after the
        // full re-check and runtime result are known.
        if (scope === 'global') {
          if (isRecord(next.pauses)) next.pauses.global = null;
        } else if (isRecord(next.pauses?.individuals)) {
          delete next.pauses.individuals[payload.individualId];
        }
      }
      const results = [];
      const held = [];
      const skipped = [];
      const eligible = [];
      for (const key of touched) {
        const activity = next.activities[key];
        if (!activity) continue;
        if (Array.isArray(activity.reasons) && activity.reasons.length > 0) {
          held.push({
            key, module: activity.module, scope: clone(activity.scope), targetId: activity.targetId ?? null,
            status: 'held', reason: 'other-pause-reasons-active',
            remainingReasons: activity.reasons.map((entry) => entry.id),
          });
          continue;
        }
        if (!activity.owned) {
          delete next.activities[key];
          skipped.push({ key, module: activity.module, scope: clone(activity.scope), targetId: activity.targetId ?? null, status: 'skipped', reason: 'pre-existing-pause-not-owned' });
          continue;
        }
        const valid = validateActivityResume(activity, next, cat, at);
        if (!valid.ok) {
          delete next.activities[key];
          skipped.push({ key, module: activity.module, scope: clone(activity.scope), targetId: activity.targetId ?? null, status: 'skipped', reason: valid.code });
          continue;
        }
        eligible.push(activity);
      }
      if (eligible.length > 0 && typeof resumeRuntime !== 'function') {
        return fail('pause-runtime-unavailable', { persisted: false, active: true, activeItems: eligible.length });
      }
      let runtimeResults = [];
      if (legacyResume) {
        if (typeof resumeRuntime !== 'function') return fail('pause-runtime-unavailable', { persisted: false, active: true });
        try {
          const value = await resumeRuntime({ items: clone(record.items ?? []), scope, individualId: record.individualId ?? null });
          runtimeResults = Array.isArray(value?.items) ? value.items : [];
        } catch (error) { return fail('resume-runtime-failed', { reason: error?.code ?? 'resume-runtime-failed', active: true }); }
      } else if (eligible.length > 0) {
        try {
          const value = await resumeRuntime({ items: eligible.map(activityRuntimeItem), scope, individualId: record.individualId ?? null });
          runtimeResults = Array.isArray(value?.items) ? value.items : [];
        } catch (error) { return fail('resume-runtime-failed', { reason: error?.code ?? 'resume-runtime-failed', active: true }); }
      }
      const resultByKey = new Map(runtimeResults.map((item) => [item.key, item]));
      let failedCount = 0;
      let pendingCount = 0;
      const failedThisCallKeys = new Set();
      const resumedThisCallKeys = new Set();
      const touchedSet = new Set(touched);
      if (!legacyResume) {
        for (const activity of eligible) {
          const runtimeItem = resultByKey.get(activity.key) ?? { key: activity.key, module: activity.module, status: 'failed', reason: 'resume-result-missing' };
          delete next.activities[activity.key];
          if (runtimeItem.status === 'resumed') {
            resumedThisCallKeys.add(activity.key);
            results.push({ ...runtimeItem, scope: runtimeItem.scope ?? clone(activity.scope) });
          } else if (runtimeItem.status === 'failed' || runtimeItem.status === 'unknown') {
            failedCount += 1;
            pendingCount += 1;
            failedThisCallKeys.add(activity.key);
            const attempts = (activity.attempts ?? 0) + 1;
            next.pendingResumes.push({
              ...clone(activity), pauseId: record.pauseId, pauseScope: scope,
              pauseIndividualId: record.individualId ?? null, failedAt: iso(at), lastError: runtimeItem.reason ?? 'resume-failed',
              attempts, updatedAt: iso(at),
            });
            results.push({ ...runtimeItem, status: 'failed', reason: runtimeItem.reason ?? 'resume-failed', retryAvailable: true });
          } else {
            skipped.push({ ...runtimeItem, scope: runtimeItem.scope ?? clone(activity.scope), status: 'skipped', reason: runtimeItem.reason ?? 'not-resumed' });
          }
        }
      } else {
        results.push(...runtimeResults);
        failedCount = runtimeResults.filter((item) => item.status === 'failed' || item.status === 'unknown').length;
      }
      // A failed older resume is a retained responsibility. Once this layer's
      // final active reason is gone, re-check it and let it resume once if it
      // is still valid. Never touch a pending item that failed in this call or
      // was already resumed by this layer.
      if (!legacyResume) {
        const pendingCandidates = next.pendingResumes.filter((entry) => touchedSet.has(entry.key)
          && !failedThisCallKeys.has(entry.key) && !resumedThisCallKeys.has(entry.key));
        if (pendingCandidates.length > 0) {
          const pendingSummary = await processPendingResumption(next, pendingCandidates, { cat, at });
          for (const item of pendingSummary.items) {
            for (const bucket of [results, held, skipped]) {
              for (let index = bucket.length - 1; index >= 0; index -= 1) {
                if (bucket[index].key === item.key && bucket[index].reason === 'pre-existing-pause-not-owned') bucket.splice(index, 1);
              }
            }
            if (item.status === 'resumed') {
              resumedThisCallKeys.add(item.key);
              results.push(item);
            } else if (item.status === 'failed') {
              failedCount += 1;
              pendingCount += 1;
              results.push(item);
            } else if (item.status === 'held') {
              if (!held.some((entry) => entry.key === item.key)) held.push(item);
            } else if (item.status === 'skipped') {
              skipped.push(item);
            }
          }
        }
      }
      // Items that were never pausable (or failed at pause time) keep their
      // original skip/failure result in the resume report; they are not
      // silently turned into successful stop records.
      for (const item of record.items ?? []) {
        if (item.status === 'paused' || item.status === 'already-paused') continue;
        const already = [...results, ...held, ...skipped].some((entry) => entry.key === item.key);
        if (already) continue;
        skipped.push({ ...clone(item), status: 'skipped', reason: item.reason ?? 'not-paused-by-this-batch' });
      }
      const allItems = [...results, ...held, ...skipped];
      const resumedCount = results.filter((item) => item.status === 'resumed').length;
      const skippedCount = skipped.length;
      const heldCount = held.length;
      const pendingAffected = next.pendingResumes.filter((entry) => touchedSet.has(entry.key)).length;
      const finished = {
        ...record, active: false, resumedAt: iso(at), resumeResults: allItems,
        resumeCounts: { resumed: resumedCount, failed: failedCount, skipped: skippedCount, held: heldCount },
        attempts: (record.attempts ?? 0) + 1, lastRetryAt: iso(at),
      };
      if (scope === 'global') {
        if (!isRecord(next.pauses)) next.pauses = { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
        next.pauses.global = null; next.pauses.lastGlobal = finished;
      } else {
        if (!isRecord(next.pauses)) next.pauses = { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
        if (!isRecord(next.pauses.individuals)) next.pauses.individuals = {};
        if (!isRecord(next.pauses.lastIndividuals)) next.pauses.lastIndividuals = {};
        delete next.pauses.individuals[payload.individualId];
        next.pauses.lastIndividuals[payload.individualId] = finished;
      }
      appendHistory(next, {
        kind: 'decision', individualId: record.individualId ?? null, action: 'resume',
        result: failedCount > 0 || pendingCount > 0 ? 'partial' : (heldCount > 0 || pendingAffected > 0 ? 'held' : 'resumed'),
        actor: 'owner', pauseId: record.pauseId,
        summary: `resumed ${resumedCount}, failed ${failedCount}, skipped ${skippedCount}, held ${heldCount}`,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed', { persisted: false, active: true }); }
      return {
        ok: true, pauseId: record.pauseId, scope, items: allItems,
        counts: { resumed: resumedCount, failed: failedCount, skipped: skippedCount, held: heldCount },
        partial: failedCount > 0, retryAvailable: pendingAffected > 0, pendingRetries: pendingAffected,
        stillPaused: heldCount > 0, revision: next.revision, persisted: true, active: false,
        note: { zh: '只解除这一层暂停并重新核实其他暂停层、归档、渠道归属、授权版本和有效期；仍有其他暂停原因的项保持停止，恢复失败项可重试，不补跑错过的事件。', en: 'Only this pause layer is released; other pause layers, archive state, channel ownership, authorization versions and expiry are re-checked. Items with another active reason stay stopped, failed resumes remain retryable, and missed events are not replayed.' },
      };
    });
  }

  const samePendingEntry = (left, right) => left?.pauseId === right?.pauseId
    && left?.key === right?.key && left?.pauseScope === right?.pauseScope
    && (left?.pauseIndividualId ?? null) === (right?.pauseIndividualId ?? null);

  async function processPendingResumption(next, candidates, { cat, at }) {
    const summary = { resumed: 0, failed: 0, skipped: 0, held: 0, items: [] };
    const eligible = [];
    for (const pending of candidates) {
      const target = next.pendingResumes.find((entry) => samePendingEntry(entry, pending)) ?? pending;
      const valid = validateActivityResume(target, next, cat, at);
      if (!valid.ok) {
        if (valid.code === 'activity-other-pause-active') {
          target.lastHeldReason = valid.code;
          target.lastHeldAt = iso(at);
          target.updatedAt = iso(at);
          summary.held += 1;
          summary.items.push({ key: target.key, module: target.module, status: 'held', reason: valid.code, retryAvailable: true });
        } else {
          next.pendingResumes = next.pendingResumes.filter((entry) => !samePendingEntry(entry, target));
          summary.skipped += 1;
          summary.items.push({ key: target.key, module: target.module, status: 'skipped', reason: valid.code });
        }
        continue;
      }
      eligible.push(target);
    }
    if (eligible.length === 0) return summary;
    if (typeof resumeRuntime !== 'function') {
      for (const pending of eligible) {
        summary.failed += 1;
        summary.items.push({ key: pending.key, module: pending.module, status: 'failed', reason: 'pause-runtime-unavailable', retryAvailable: true });
      }
      return summary;
    }
    let runtimeItems = [];
    try {
      const value = await resumeRuntime({
        items: eligible.map(activityRuntimeItem), scope: eligible[0].pauseScope ?? 'global',
        individualId: eligible[0].pauseIndividualId ?? null,
      });
      runtimeItems = Array.isArray(value?.items) ? value.items : [];
    } catch (error) {
      for (const pending of eligible) {
        summary.failed += 1;
        summary.items.push({ key: pending.key, module: pending.module, status: 'failed', reason: error?.code ?? 'resume-retry-failed', retryAvailable: true });
      }
      return summary;
    }
    const byKey = new Map(runtimeItems.map((item) => [item.key, item]));
    for (const pending of eligible) {
      const result = byKey.get(pending.key) ?? { key: pending.key, module: pending.module, status: 'failed', reason: 'resume-result-missing' };
      if (result.status === 'resumed') {
        next.pendingResumes = next.pendingResumes.filter((entry) => !samePendingEntry(entry, pending));
        summary.resumed += 1;
        summary.items.push({ ...result, status: 'resumed', scope: result.scope ?? clone(pending.scope) });
      } else if (result.status === 'failed' || result.status === 'unknown') {
        const target = next.pendingResumes.find((entry) => samePendingEntry(entry, pending));
        if (target) {
          target.attempts = (target.attempts ?? 0) + 1;
          target.lastError = result.reason ?? 'resume-failed';
          target.lastHeldReason = null;
          target.updatedAt = iso(at);
        }
        summary.failed += 1;
        summary.items.push({ ...result, status: 'failed', reason: result.reason ?? 'resume-failed', retryAvailable: true });
      } else {
        next.pendingResumes = next.pendingResumes.filter((entry) => !samePendingEntry(entry, pending));
        summary.skipped += 1;
        summary.items.push({ ...result, status: 'skipped', reason: result.reason ?? 'not-resumed' });
      }
    }
    return summary;
  }

  function pauseRetryScope(scope) {
    return isRecord(scope) && typeof scope.workspaceId === 'string' && typeof scope.sessionId === 'string'
      ? keyOf(scope.workspaceId, scope.sessionId) : null;
  }

  function validatePauseRetryTarget(record, item, cat) {
    const scopeKey = pauseRetryScope(item.scope);
    if (!scopeKey) {
      if (item.module === 'A' || item.module === 'autonomy' || item.module === 'life') {
        return record.scope === 'global' ? { ok: true, installation: true } : fail('installation-task-not-owned-by-individual');
      }
      return fail('target-unknown');
    }
    const channel = cat.channels.find((entry) => channelKeyOf(entry) === scopeKey) ?? null;
    if (!channel || channel.status !== 'active') return fail('target-channel-missing');
    const snapshot = record.targets?.[scopeKey] ?? null;
    if (snapshot) {
      if (channel.individualId !== snapshot.individualId) return fail('target-owner-changed');
      if ((channel.channelId ?? null) !== (snapshot.channelId ?? null)) return fail('channel-generation-changed');
      if (snapshot.revision !== null && snapshot.revision !== undefined && (channel.revision ?? null) !== snapshot.revision) {
        return fail('channel-generation-changed');
      }
    } else {
      if (record.scope === 'individual' && channel.individualId !== record.individualId) return fail('target-owner-changed');
      // R1 records have no per-channel snapshot. A binding revision above the
      // first one means a rebind may have happened after the failed pause, and
      // the old target cannot be proven to be the same generation.
      const revision = Number.isInteger(channel.revision) ? channel.revision : 1;
      if (revision > 1) return fail('channel-generation-changed');
    }
    if (record.scope === 'individual' && channel.individualId !== record.individualId) return fail('target-owner-changed');
    return { ok: true, scope: { workspaceId: channel.workspaceId, sessionId: channel.sessionId } };
  }

  async function retry(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    const scope = payload.scope === 'global' ? 'global' : 'individual';
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const cat = await readDirectory();
      if (!cat.ok) return cat;
      const individualId = scope === 'individual' ? payload.individualId : null;
      if (scope === 'individual' && (typeof individualId !== 'string' || !individualId)) return fail('target-required');
      const next = clone(read.state);
      if (!isRecord(next.activities)) next.activities = {};
      if (!Array.isArray(next.pendingResumes)) next.pendingResumes = [];
      if (!isRecord(next.pauses)) next.pauses = { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
      if (!isRecord(next.pauses.individuals)) next.pauses.individuals = {};
      if (!isRecord(next.pauses.lastIndividuals)) next.pauses.lastIndividuals = {};
      const active = scope === 'global' ? next.pauses.global : next.pauses.individuals?.[individualId];
      const last = scope === 'global' ? next.pauses.lastGlobal : next.pauses.lastIndividuals?.[individualId];
      const record = active?.active ? active : last;
      if (!record || !record.pauseId) {
        return { ok: true, nothingToRetry: true, scope, revision: next.revision, persisted: false };
      }
      if (typeof payload.pauseId === 'string' && payload.pauseId && payload.pauseId !== record.pauseId) return fail('pause-id-mismatch');
      const at = now();
      let changed = false;
      let pauseRetry = null;
      if (record.active) {
        const unresolved = (record.items ?? []).filter((item) => item.status === 'failed' || item.status === 'unknown');
        if (unresolved.length > 0) {
          const runtimeItem = unresolved.find((item) => item.key === 'runtime') ?? null;
          if (runtimeItem) {
            // A thrown batch has no per-module failure details. Only scopes
            // that still prove the original target may be re-read; any
            // rebound/unattributable scope removes the record-level retry.
            const validScopes = [];
            for (const scopeEntry of record.scopes ?? []) {
              const target = validatePauseRetryTarget(record, { scope: scopeEntry, module: 'G-proactive' }, cat);
              if (target.ok) validScopes.push({ workspaceId: scopeEntry.workspaceId, sessionId: scopeEntry.sessionId });
            }
            const canDispatch = (record.scopes ?? []).length === 0 || validScopes.length > 0;
            if (!canDispatch || typeof pauseRuntime !== 'function') {
              const reason = canDispatch ? 'pause-runtime-unavailable' : 'target-changed';
              record.items = record.items.map((item) => item.key === 'runtime'
                ? { ...item, previousStatus: item.status, status: 'skipped', reason } : item);
              record.counts = countPauseItems(record.items);
              record.attempts = (record.attempts ?? 0) + 1;
              record.lastRetryAt = iso(at);
              pauseRetry = { attempted: 1, ok: canDispatch === true, called: 0, dispatched: 0, skipped: canDispatch ? 0 : 1, reason: canDispatch ? 'pause-runtime-unavailable' : null, items: record.items.filter((item) => item.key === 'runtime').map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })) };
              changed = true;
            } else {
              try {
                const value = await pauseRuntime({ scope, individualId: record.individualId ?? individualId, scopes: validScopes });
                const freshItems = Array.isArray(value?.items) ? value.items : [];
                const existingKeys = new Set(record.items.map((item) => item.key));
                const adopted = [];
                record.items = record.items.filter((item) => item.key !== 'runtime').map((item) => item);
                for (const freshItem of freshItems) {
                  if (existingKeys.has(freshItem.key)) continue;
                  const nextItem = { ...freshItem, previousStatus: 'unknown' };
                  record.items.push(nextItem);
                  adopted.push(nextItem);
                  if (nextItem.status === 'paused' || nextItem.status === 'already-paused') {
                    mergePauseActivity(next, nextItem, { pauseId: record.pauseId, at, cat });
                  }
                }
                if (adopted.length === 0) {
                  record.items.push({ ...runtimeItem, previousStatus: runtimeItem.status, status: 'unknown', reason: 'retry-result-missing' });
                }
                record.counts = countPauseItems(record.items);
                record.attempts = (record.attempts ?? 0) + 1;
                record.lastRetryAt = iso(at);
                pauseRetry = { attempted: 1, ok: true, called: 1, dispatched: adopted.length, skipped: 0, items: (adopted.length > 0 ? adopted : record.items.filter((item) => item.key === 'runtime')).map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })) };
                changed = true;
              } catch (error) {
                pauseRetry = { attempted: 1, ok: false, called: 1, dispatched: 0, skipped: 0, reason: error?.code ?? 'pause-retry-failed', items: [{ key: 'runtime', status: 'failed', reason: error?.code ?? 'pause-retry-failed' }] };
              }
            }
          } else {
            const skippedItems = [];
            const eligible = [];
            for (const item of unresolved) {
              const target = validatePauseRetryTarget(record, item, cat);
              if (!target.ok) {
                skippedItems.push({ item, reason: target.code ?? 'target-changed' });
              } else {
                eligible.push({ item, target });
              }
            }
            if (eligible.length > 0 && typeof pauseRuntime !== 'function') {
              pauseRetry = { attempted: unresolved.length, ok: false, called: 0, dispatched: 0, skipped: skippedItems.length, reason: 'pause-runtime-unavailable', items: unresolved.map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })) };
            } else if (eligible.length === 0) {
              const reasons = new Map(skippedItems.map((entry) => [entry.item.key, entry.reason]));
              record.items = record.items.map((item) => reasons.has(item.key)
                ? { ...item, previousStatus: item.status, status: 'skipped', reason: reasons.get(item.key) } : item);
              record.counts = countPauseItems(record.items);
              record.attempts = (record.attempts ?? 0) + 1;
              record.lastRetryAt = iso(at);
              pauseRetry = { attempted: unresolved.length, ok: true, called: 0, dispatched: 0, skipped: skippedItems.length, items: record.items.filter((item) => reasons.has(item.key)).map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })) };
              changed = true;
            } else {
              try {
                const scopes = [];
                const seenScopes = new Set();
                for (const entry of eligible) {
                  if (!entry.target.scope) continue;
                  const key = keyOf(entry.target.scope.workspaceId, entry.target.scope.sessionId);
                  if (seenScopes.has(key)) continue;
                  seenScopes.add(key);
                  scopes.push(entry.target.scope);
                }
                const onlyKeys = eligible.map((entry) => entry.item.key);
                const value = await pauseRuntime({
                  scope, individualId: record.individualId ?? individualId, scopes,
                  onlyKeys,
                });
                const fresh = new Map((Array.isArray(value?.items) ? value.items : []).map((item) => [item.key, item]));
                const handled = new Map();
                for (const entry of eligible) {
                  const nextItem = {
                    ...entry.item,
                    ...(fresh.get(entry.item.key) ?? { key: entry.item.key, module: entry.item.module, status: 'unknown', reason: 'retry-result-missing' }),
                    previousStatus: entry.item.status,
                  };
                  handled.set(entry.item.key, nextItem);
                  if (nextItem.status === 'paused' || nextItem.status === 'already-paused') {
                    mergePauseActivity(next, nextItem, { pauseId: record.pauseId, at, cat });
                  }
                }
                const skippedMap = new Map(skippedItems.map((entry) => [entry.item.key, entry.reason]));
                record.items = record.items.map((item) => {
                  if (handled.has(item.key)) return handled.get(item.key);
                  if (skippedMap.has(item.key)) {
                    return { ...item, previousStatus: item.status, status: 'skipped', reason: skippedMap.get(item.key) };
                  }
                  return item;
                });
                record.counts = countPauseItems(record.items);
                record.attempts = (record.attempts ?? 0) + 1;
                record.lastRetryAt = iso(at);
                pauseRetry = {
                  attempted: unresolved.length, ok: true, called: 1, dispatched: eligible.length, skipped: skippedItems.length,
                  items: [...record.items.filter((item) => handled.has(item.key) || skippedMap.has(item.key))]
                    .map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })),
                };
                changed = true;
              } catch (error) {
                pauseRetry = { attempted: unresolved.length, ok: false, called: 1, dispatched: 0, skipped: skippedItems.length, reason: error?.code ?? 'pause-retry-failed', items: unresolved.map((item) => ({ key: item.key, module: item.module, status: item.status, reason: item.reason ?? null })) };
              }
            }
          }
        }
      }
      let pendingForRecord = next.pendingResumes.filter((entry) => entry.pauseId === record.pauseId
        && entry.pauseScope === scope && (scope !== 'individual' || entry.pauseIndividualId === individualId));
      const resumeRetry = { attempted: pendingForRecord.length, resumed: 0, failed: 0, skipped: 0, held: 0, items: [] };
      if (pendingForRecord.length > 0) {
        const summary = await processPendingResumption(next, pendingForRecord, { cat, at });
        resumeRetry.resumed = summary.resumed;
        resumeRetry.failed = summary.failed;
        resumeRetry.skipped = summary.skipped;
        resumeRetry.held = summary.held;
        resumeRetry.items = summary.items;
        if (summary.resumed + summary.failed + summary.skipped + summary.held > 0) changed = true;
      }
      const remainingPending = next.pendingResumes.filter((entry) => entry.pauseId === record.pauseId
        && entry.pauseScope === scope && (scope !== 'individual' || entry.pauseIndividualId === individualId));
      const unresolvedAfter = record.active
        ? (record.items ?? []).filter((item) => item.status === 'failed' || item.status === 'unknown').length
        : 0;
      const retryAvailable = remainingPending.length > 0 || unresolvedAfter > 0;
      if (changed) {
        appendHistory(next, {
          kind: 'decision', individualId: record.individualId ?? null, action: 'retry',
          result: retryAvailable ? 'partial' : 'completed', actor: 'owner', pauseId: record.pauseId,
          summary: `pause retried ${pauseRetry?.attempted ?? 0}, resume retried ${resumeRetry.attempted}: resumed ${resumeRetry.resumed}, failed ${resumeRetry.failed}`,
        }, at);
        next.revision += 1; next.updatedAt = iso(at);
        try { writeState(next); } catch { return fail('authorization-persist-failed', { persisted: false, retryAvailable: true }); }
      }
      return {
        ok: true, scope, pauseId: record.pauseId, pauseRetry, resumeRetry,
        counts: record.counts ?? null, remainingPending: remainingPending.length,
        unresolvedPauseItems: unresolvedAfter, retryAvailable, partial: retryAvailable,
        nothingToRetry: !pauseRetry && !resumeRetry.attempted, changed,
        revision: next.revision, persisted: changed,
      };
    });
  }

  async function view(payload = {}) {
    const read = readState();
    if (!read.ok) return read;
    const cat = await readDirectory();
    if (!cat.ok) return cat;
    const state = read.state;
    const target = await resolveTarget(payload, cat);
    const atMs = now();
    const base = {
      ok: true, revision: state.revision, updatedAt: state.updatedAt, checkedAt: iso(atMs),
      semanticsVersion: SEMANTICS_VERSION, catalog: { operations: OPERATION_CATALOG },
      presets: presetView(), supportedWishes: supportedWishExamples(),
      hostApproval: {
        reducible: false, policy: 'ask-or-never', source: 'dsh-user-approval',
        note: { zh: 'DSH 的会话审批只有“每次询问/从不询问”，插件不能替代或免去 Host 审批；心海已授权时仍会明确显示“DSH 仍需确认”。', en: 'DSH session approval only offers ask/never; a plugin cannot replace or remove Host approval. When Soulheart has authorized something, the UI still says DSH confirmation is required.' },
      },
      capabilities: {
        rules: true, proposals: true, pauseGlobal: true, pauseIndividual: true,
        hostApprovalReduction: false, readModuleStatus: typeof readModuleState === 'function',
        pauseRuntime: typeof pauseRuntime === 'function',
      },
    };
    if (!target.ok) {
      return {
        ...base, selectionRequired: true, code: target.code ?? 'target-required',
        individuals: (target.individuals ?? cat.individuals).map((individual) => ({
          individualId: individual.individualId, label: individual.label ?? null, status: individual.status ?? 'active',
          shortId: individual.shortId ?? String(individual.individualId).slice(-6),
        })),
        globalPause: state.pauses?.global?.active ? { active: true, pauseId: state.pauses.global.pauseId, counts: state.pauses.global.counts } : { active: false },
        pendingProposals: state.proposals.filter((proposal) => proposal.status === 'pending').length,
      };
    }
    const individualId = target.individual.individualId;
    const channel = target.channel;
    const sessionValid = channel ? await sessionValidFor(channel) : null;
    const rules = state.rules.filter((rule) => rule.individualId === individualId && (payload.includeRevoked === true || !rule.revokedAt));
    const ruleViews = [];
    for (const rule of rules) {
      let ruleSessionValid = sessionValid;
      if (rule.channelKey) {
        const ruleChannel = cat.channels.find((item) => channelKeyOf(item) === rule.channelKey) ?? null;
        if (ruleChannel && (!channel || channelKeyOf(ruleChannel) !== channelKeyOf(channel))) {
          ruleSessionValid = await sessionValidFor(ruleChannel);
        }
      }
      const context = {
        now: atMs, individualKnown: true, individualArchived: target.individual.status === 'archived',
        channelState: channelStateForRule(rule, individualId, cat) ?? (rule.channelKey ? 'unknown' : null),
        sessionValid: rule.mode === 'session' ? ruleSessionValid : (rule.channelKey ? ruleSessionValid : undefined),
        sessionRequired: rule.mode === 'session',
        globalPaused: state.pauses?.global?.active === true,
        individualPaused: state.pauses?.individuals?.[individualId]?.active === true,
      };
      ruleViews.push(ruleView(rule, ruleStatus(rule, context), { ...target, catalog: cat }));
    }
    const items = [];
    for (const operation of OPERATIONS) {
      const rule = findRule(state, individualId, target.channelKey, operation.id) ?? findRule(state, individualId, null, operation.id);
      let context = { now: atMs };
      if (rule) context = resolveRuleContext(rule, { ...target, catalog: cat }, state, cat, atMs, sessionValid);
      let moduleState = {};
      let moduleCheckUnknown = false;
      if (typeof readModuleState === 'function') {
        try {
          const value = await readModuleState(operation.id, {
            individualId, channelKey: target.channelKey, channelId: channel?.channelId ?? null,
            workspaceId: channel?.workspaceId ?? null, sessionId: channel?.sessionId ?? null,
          });
          if (value && typeof value === 'object') moduleState = value;
          else moduleCheckUnknown = true;
        } catch { moduleCheckUnknown = true; }
      } else moduleCheckUnknown = true;
      if (moduleCheckUnknown && moduleState.allowed === undefined) moduleState = { ...moduleState, allowed: null };
      const decision = resolveDecision({ operation: operation.id, rule, ruleContext: context, moduleState, now: atMs });
      items.push({
        operation: operation.id, module: operation.module, moduleTitle: operation.moduleTitle, entry: operation.entry,
        label: operation.label, kind: operation.kind, support: operation.support, tool: operation.tool ?? null,
        moduleCheckKnown: !moduleCheckUnknown,
        moduleState: {
          allowed: moduleState.allowed === true ? true : moduleState.allowed === false ? false : null,
          code: moduleState.code ?? null, paused: moduleState.paused === true,
          basis: moduleState.basis ?? null, notes: moduleState.notes ?? null,
        },
        ruleMode: rule?.mode ?? null,
        decision: decision.decision, status: decision.status, code: decision.code ?? null,
        basis: decision.basis ?? null, mode: decision.mode ?? null, note: decision.note ?? null,
        nextStep: decision.nextStep ?? null, expiresAtUtcMs: rule?.expiresAtUtcMs ?? null,
        ruleId: rule?.ruleId ?? null, channelKey: rule?.channelKey ?? null,
      });
    }
    const pendingProposals = state.proposals.filter((proposal) => proposal.individualId === individualId && proposal.status === 'pending')
      .map((proposal) => ({
        proposalId: proposal.proposalId, status: proposal.status, items: proposal.items, reason: proposal.reason,
        channelKey: proposal.channelKey, source: proposal.source, createdAt: proposal.createdAt,
        expiresAtUtcMs: proposal.expiresAtUtcMs, expired: Number.isFinite(proposal.expiresAtUtcMs) && proposal.expiresAtUtcMs <= atMs,
      }));
    let moduleGrants = null;
    if (typeof readModuleGrants === 'function' && channel) {
      try {
        const value = await readModuleGrants({ workspaceId: channel.workspaceId, sessionId: channel.sessionId, contextAudience: 'owner' });
        if (value?.ok) {
          moduleGrants = { ok: true, sources: value.sources ?? [], items: (value.items ?? []).slice(0, 60).map((grant) => ({
            grantId: grant.grantId, module: grant.module, object: grant.object, purpose: grant.purpose,
            scope: grant.scope, expiry: grant.expiry, status: grant.status, source: grant.source, revocable: Boolean(grant.revoke),
          })) };
        } else moduleGrants = { ok: false, code: value?.code ?? 'module-grants-unavailable' };
      } catch { moduleGrants = { ok: false, code: 'module-grants-failed' }; }
    }
    const pendingResumes = (state.pendingResumes ?? []).filter((entry) => entry.pauseScope === 'global'
      || entry.pauseIndividualId === individualId);
    const globalPauseRecord = state.pauses?.global?.active ? state.pauses.global : null;
    const individualPauseRecord = state.pauses?.individuals?.[individualId]?.active ? state.pauses.individuals[individualId] : null;
    const globalPending = pendingResumes.filter((entry) => entry.pauseScope === 'global');
    const individualPending = pendingResumes.filter((entry) => entry.pauseIndividualId === individualId && entry.pauseScope === 'individual');
    const pauseSummary = (record) => record ? ({
      active: true, pauseId: record.pauseId, counts: record.counts,
      items: clone(record.items ?? []), scopes: clone(record.scopes ?? []),
      retryAvailable: (record.counts?.failed ?? 0) > 0 || (record.counts?.unknown ?? 0) > 0,
    }) : { active: false };
    return {
      ...base, selectionRequired: false, target: publicTarget(target),
      rules: ruleViews,
      items,
      autonomy: autonomyView(state.autonomy[individualId]),
      preset: state.presets?.[individualId]?.preset ?? 'custom',
      pause: {
        global: pauseSummary(globalPauseRecord),
        individual: pauseSummary(individualPauseRecord),
        pendingResumes: clone(pendingResumes),
        retry: {
          global: {
            available: Boolean(globalPauseRecord?.counts?.failed || globalPauseRecord?.counts?.unknown || globalPending.length),
            pending: globalPending.length,
            rpc: 'authorization.retry', payload: { scope: 'global', confirm: true },
          },
          individual: {
            available: Boolean(individualPauseRecord?.counts?.failed || individualPauseRecord?.counts?.unknown || individualPending.length),
            pending: individualPending.length,
            rpc: 'authorization.retry', payload: { scope: 'individual', individualId, confirm: true },
          },
        },
      },
      pendingProposals,
      moduleGrants,
      history: state.history.filter((entry) => entry.individualId === individualId).slice(-40).reverse(),
      last: {
        rulesChangedAt: ruleViews.reduce((max, rule) => (!max || String(rule.updatedAt ?? '') > max ? rule.updatedAt : max), null),
        recentExecutions: await recentExecution(individualId),
      },
    };
  }

  async function history(payload = {}) {
    const read = readState();
    if (!read.ok) return read;
    const filters = {
      individualId: typeof payload.individualId === 'string' && payload.individualId ? payload.individualId : null,
      module: typeof payload.module === 'string' && payload.module ? payload.module : null,
      action: typeof payload.action === 'string' && payload.action ? payload.action : null,
      kind: typeof payload.kind === 'string' && payload.kind ? payload.kind : null,
      result: typeof payload.result === 'string' && payload.result ? payload.result : null,
      fromMs: Number.isFinite(Date.parse(payload.from)) ? Date.parse(payload.from) : (Number.isFinite(payload.fromMs) ? payload.fromMs : null),
      toMs: Number.isFinite(Date.parse(payload.to)) ? Date.parse(payload.to) : (Number.isFinite(payload.toMs) ? payload.toMs : null),
    };
    const limit = Number.isInteger(payload.limit) && payload.limit > 0 ? Math.min(payload.limit, 200) : 50;
    const entries = read.state.history.filter((entry) => {
      const at = Date.parse(entry.at);
      if (filters.individualId && entry.individualId !== filters.individualId) return false;
      if (filters.module && entry.module !== filters.module) return false;
      if (filters.action && entry.action !== filters.action) return false;
      if (filters.kind && entry.kind !== filters.kind) return false;
      if (filters.result && entry.result !== filters.result) return false;
      if (filters.fromMs !== null && !(at >= filters.fromMs)) return false;
      if (filters.toMs !== null && !(at <= filters.toMs)) return false;
      return true;
    });
    return {
      ok: true, filters, total: entries.length,
      items: entries.slice(-limit).reverse().map((entry) => ({ ...entry })),
      note: { zh: '历史只记最小必要字段，不含私聊正文、日记内容或凭据。', en: 'History stores only the minimum fields: no private chat text, diary content or credentials.' },
    };
  }

  async function recordExecution(payload = {}) {
    if (!payload || typeof payload !== 'object') return fail('execution-invalid');
    return serialized(async () => {
      const read = readState();
      if (!read.ok) return read;
      const at = now();
      const next = clone(read.state);
      const entry = appendHistory(next, {
        kind: 'execution', individualId: typeof payload.individualId === 'string' ? payload.individualId : null,
        channelKey: typeof payload.channelKey === 'string' ? payload.channelKey : null,
        module: typeof payload.module === 'string' ? payload.module.slice(0, 40) : null,
        action: typeof payload.action === 'string' ? payload.action.slice(0, 80) : null,
        result: typeof payload.result === 'string' ? payload.result.slice(0, 40) : 'unknown',
        actor: payload.actor === 'agent' ? 'agent' : (payload.actor === 'owner' ? 'owner' : 'system'),
        reasonCode: typeof payload.reasonCode === 'string' ? payload.reasonCode : null,
        summary: typeof payload.summary === 'string' ? payload.summary : null,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed'); }
      return { ok: true, historyId: entry.id, revision: next.revision };
    });
  }

  async function screenTool(payload = {}) {
    const { toolName } = payload;
    const operation = operationForTool(toolName);
    if (!operation) return { ok: true, allow: true, mapped: false };
    const read = readState();
    if (!read.ok) return { ok: true, allow: true, mapped: true, operation: operation.id, warning: read.code, reason: 'state-unreadable-inherit-module' };
    if (typeof payload.workspaceId !== 'string' || typeof payload.sessionId !== 'string') {
      return { ok: true, allow: true, mapped: true, operation: operation.id, reason: 'context-missing-inherit-module' };
    }
    const cat = await readDirectory();
    if (!cat.ok) return { ok: true, allow: true, mapped: true, operation: operation.id, warning: cat.code, reason: 'directory-unavailable-inherit-module' };
    const channel = cat.channels.find((item) => item.status === 'active'
      && item.workspaceId === payload.workspaceId && (item.sessionId ?? '') === payload.sessionId) ?? null;
    if (!channel) return { ok: true, allow: true, mapped: true, operation: operation.id, reason: 'no-channel-binding' };
    const individualId = channel.individualId;
    const individual = cat.individuals.find((item) => item.individualId === individualId) ?? null;
    if (!individual) return { ok: true, allow: true, mapped: true, operation: operation.id, reason: 'individual-missing-inherit-module' };
    const channelKey = channelKeyOf(channel);
    if (individual.status === 'archived') {
      return { ok: true, allow: false, mapped: true, operation: operation.id, individualId, channelKey, code: 'authorization-archived', ruleStatus: 'suspended' };
    }
    const rule = findRule(read.state, individualId, channelKey, operation.id);
    if (!rule) return { ok: true, allow: true, mapped: true, operation: operation.id, individualId, channelKey, ruleMode: null, reason: 'inherit-module-authorization' };
    const sessionValid = await sessionValidFor(channel);
    const context = resolveRuleContext(rule, { individual: { ...individual, status: individual.status ?? 'active' }, catalog: cat }, read.state, cat, now(), sessionValid);
    const status = ruleStatus(rule, context);
    const base = { ok: true, mapped: true, operation: operation.id, individualId, channelKey, ruleId: rule.ruleId, mode: rule.mode, ruleStatus: status.status, reason: status.reason ?? null };
    if (status.status === 'forbid' || status.status === 'revoked') {
      return { ...base, allow: false, code: 'authorization-forbid', message: { zh: '心海已明确禁止该操作。', en: 'Soulheart explicitly forbids this operation.' } };
    }
    const hostOp = operation.support === 'host-approval-required';
    if (context.individualArchived) return { ...base, allow: false, code: 'authorization-archived' };
    if (status.status === 'paused') {
      if (hostOp) return { ...base, allow: true, code: 'authorization-paused-host-will-ask', note: { zh: '授权暂停中；DSH 仍会询问。', en: 'Authorization is paused; DSH will still ask.' } };
      return { ...base, allow: false, code: 'authorization-paused' };
    }
    if (status.status === 'active') {
      if (hostOp) return { ...base, allow: true, code: 'host-approval-required', note: { zh: '心海已授权，DSH 仍需确认', en: 'Soulheart has authorized this; DSH still requires confirmation' }, hostApprovalReducible: false };
      return { ...base, allow: true, code: null, reason: 'central-rule-active-module-conditions-still-apply' };
    }
    if (hostOp) {
      return { ...base, allow: true, code: status.status === 'ask' ? 'host-approval-required' : `host-approval-required-${status.status}`, reason: 'host-will-ask' };
    }
    if (status.status === 'ask') return { ...base, allow: false, code: 'authorization-ask' };
    if (status.status === 'expired') return { ...base, allow: false, code: 'authorization-expired' };
    if (status.status === 'review-required') return { ...base, allow: false, code: 'authorization-review-required', reason: status.reason ?? null };
    return { ...base, allow: false, code: 'authorization-unknown' };
  }

  /**
   * Background/autonomous execution guard. Uses the same rule resolution as
   * the UI, but always blocks an archived individual or an active pause, even
   * when no explicit rule exists (archive/pause are global gates). When no rule
   * exists and the individual is active/unpaused the result inherits the
   * owning module's own authorization; the caller still performs its module
   * checks and records the real execution result.
   */
  async function checkOperation({ operation, individualId, channelKey = null, workspaceId = null, sessionId = null } = {}) {
    const op = operationById(operation);
    if (!op) return { ok: true, allow: true, mapped: false, code: null };
    const read = readState();
    if (!read.ok) return { ok: true, allow: true, mapped: true, operation: op.id, warning: read.code, reason: 'state-unreadable-inherit-module' };
    const cat = await readDirectory();
    if (!cat.ok) return { ok: true, allow: true, mapped: true, operation: op.id, warning: cat.code, reason: 'directory-unavailable-inherit-module' };
    let id = individualId ?? null;
    let channel = null;
    let resolvedChannelKey = channelKey ?? null;
    if (!id && workspaceId && sessionId) {
      channel = cat.channels.find((item) => item.status === 'active' && item.workspaceId === workspaceId && (item.sessionId ?? '') === sessionId) ?? null;
      if (!channel) return { ok: true, allow: true, mapped: false, operation: op.id, reason: 'no-channel-binding' };
      id = channel.individualId; resolvedChannelKey = channelKeyOf(channel);
    } else {
      channel = resolvedChannelKey ? (cat.channels.find((item) => channelKeyOf(item) === resolvedChannelKey) ?? null) : null;
      if (!channel && workspaceId && sessionId) channel = cat.channels.find((item) => item.status === 'active' && item.workspaceId === workspaceId && (item.sessionId ?? '') === sessionId) ?? null;
      if (!resolvedChannelKey && channel) resolvedChannelKey = channelKeyOf(channel);
    }
    const individual = cat.individuals.find((item) => item.individualId === id) ?? null;
    if (!individual) return { ok: true, allow: false, mapped: true, operation: op.id, individualId: id, channelKey: resolvedChannelKey, code: 'authorization-review-required', reason: 'individual-missing' };
    const base = { ok: true, mapped: true, operation: op.id, individualId: id, channelKey: resolvedChannelKey, scope: channel ? { workspaceId: channel.workspaceId, sessionId: channel.sessionId } : (workspaceId && sessionId ? { workspaceId, sessionId } : null) };
    if (individual.status === 'archived') return { ...base, allow: false, code: 'authorization-archived', status: 'suspended' };
    if (read.state.pauses?.global?.active === true) return { ...base, allow: false, code: 'authorization-paused', status: 'paused', reason: 'global-paused' };
    const individualPaused = read.state.pauses?.individuals?.[id]?.active === true;
    if (individualPaused) return { ...base, allow: false, code: 'authorization-paused', status: 'paused', reason: 'individual-paused' };
    const rule = findRule(read.state, id, resolvedChannelKey, op.id);
    if (!rule) return { ...base, allow: true, ruleMode: null, reason: 'inherit-module-authorization' };
    const sessionValid = channel ? await sessionValidFor(channel) : null;
    const context = resolveRuleContext(rule, { individual: { ...individual, status: individual.status ?? 'active' }, catalog: cat }, read.state, cat, now(), sessionValid);
    const status = ruleStatus(rule, context);
    if (status.status === 'forbid') return { ...base, allow: false, code: 'authorization-forbid', ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status };
    if (status.status === 'ask') return { ...base, allow: false, code: 'authorization-ask', ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status };
    if (status.status === 'expired') return { ...base, allow: false, code: 'authorization-expired', ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status };
    if (status.status === 'review-required') return { ...base, allow: false, code: 'authorization-review-required', reason: status.reason ?? null, ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status };
    if (status.status === 'paused') return { ...base, allow: false, code: 'authorization-paused', ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status };
    if (status.status === 'active') return { ...base, allow: true, ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status, reason: 'central-rule-active-module-conditions-still-apply' };
    return { ...base, allow: true, ruleId: rule.ruleId, ruleMode: rule.mode, status: status.status, reason: 'inherit-module-authorization' };
  }

  async function explain(payload = {}) {
    if (typeof payload.code === 'string' && payload.code) return { ok: true, ...explainFailure(payload.code) };
    return {
      ok: true, known: true, code: 'failure-catalog',
      catalog: [
        'audience-limited', 'audience-denied', 'no-authorization', 'authorization-ask', 'authorization-forbid',
        'authorization-paused', 'authorization-archived', 'authorization-expired', 'authorization-review-required',
        'not-approved', 'approval-unavailable', 'approval-not-granted', 'context-missing', 'execution-failed',
        'channel-changed', 'preview-stale', 'confirmation-required',
      ].map((code) => ({ code, ...explainFailure(code) })),
    };
  }

  function dispose() { previews.clear(); appliedPreviews.clear(); }

  return {
    view, preview, apply, propose, proposeFromSession, revoke, pause, resume, retry, history, recordExecution, screenTool, checkOperation, explain,
    dispose, statePath: absolutePath, loadFailure: () => loadFailure,
  };
}
