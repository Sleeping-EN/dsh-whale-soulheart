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
      revokedAt: rule.revokedAt ?? null, semanticsVersion: rule.semanticsVersion ?? 1,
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

  function previewDiffs(state, target, items) {
    return items.map((item) => {
      const existing = state.rules.find((rule) => rule.individualId === target.individual.individualId
        && (rule.channelKey ?? null) === (item.channelKey ?? null) && rule.operation === item.operation) ?? null;
      let before = existing && !existing.revokedAt ? existing.mode : 'inherit';
      if (existing && existing.revokedAt) before = 'inherit';
      if (existing && statusForStored(existing, state, target) === 'expired') before = 'expired';
      const operation = operationById(item.operation);
      const removal = item.mode === 'remove-high-autonomy';
      const after = removal ? 'inherit' : item.mode;
      const changes = removal
        ? Boolean(existing && !existing.revokedAt && existing.source === 'high-autonomy')
        : before !== item.mode;
      return {
        operation: item.operation, module: item.module ?? operation?.module ?? null,
        label: operation?.label ?? null, support: operation?.support ?? 'unknown',
        channelKey: item.channelKey ?? null, before, after, changes,
        expiresAtUtcMs: item.expiresAtUtcMs ?? null,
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
        planItems.push({
          operation: operationId, module: operation?.module ?? null, mode, expiresAtUtcMs: null,
          channelKey: null, channelId: null, reason: null,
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
        const operation = operationById(item.operation);
        const grantable = item.support === 'soulheart-decided' || item.support === 'local-partial';
        itemDiffs.push({
          id: item.id, label: item.label, operation: item.operation, support: item.support,
          before: wasEnabled, after: wanted, changes: wasEnabled !== wanted,
          createsRule: wanted && grantable, removesRule: !wanted && wasEnabled && grantable,
          hostApprovalStillRequired: item.support === 'host-approval-required', note: item.note,
        });
        if (wanted && grantable) {
          rulePlan.push({
            operation: item.operation, module: operation?.module ?? null, mode: 'longterm',
            expiresAtUtcMs: null, channelKey: null, channelId: null, reason: 'high-autonomy preference',
            autonomyItem: item.id,
          });
        } else if (!wanted && wasEnabled && grantable) {
          rulePlan.push({
            operation: item.operation, module: operation?.module ?? null, mode: 'remove-high-autonomy',
            expiresAtUtcMs: null, channelKey: null, channelId: null, autonomyItem: item.id,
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
          });
        }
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
    const existing = state.rules.find((rule) => rule.individualId === target.individual.individualId
      && (rule.channelKey ?? null) === (item.channelKey ?? null) && rule.operation === item.operation) ?? null;
    const nowIso = iso(at);
    if (item.mode === 'remove-high-autonomy') {
      if (existing && !existing.revokedAt && existing.source === 'high-autonomy') {
        existing.revokedAt = nowIso; existing.updatedAt = nowIso; existing.version = (existing.version ?? 0) + 1; existing.status = 'revoked';
        return { rule: existing, action: 'revoked', mode: 'revoked' };
      }
      return null;
    }
    const mode = item.mode;
    if (existing) {
      existing.mode = mode;
      existing.status = mode === 'forbid' ? 'forbid' : 'grant';
      existing.expiresAtUtcMs = item.expiresAtUtcMs ?? null;
      existing.channelId = item.channelId ?? existing.channelId ?? null;
      existing.semanticsVersion = SEMANTICS_VERSION;
      existing.source = meta.source ?? 'owner';
      existing.reason = item.reason ?? meta.reason ?? null;
      existing.revokedAt = null;
      existing.updatedAt = nowIso;
      existing.version = (existing.version ?? 0) + 1;
      return { rule: existing, action: 'updated', mode };
    }
    const rule = {
      ruleId: `rule_${crypto.randomUUID().slice(0, 12)}`,
      individualId: target.individual.individualId, operation: item.operation, module: item.module ?? operationById(item.operation)?.module ?? null,
      mode, status: mode === 'forbid' ? 'forbid' : 'grant', expiresAtUtcMs: item.expiresAtUtcMs ?? null,
      channelKey: item.channelKey ?? null, channelId: item.channelId ?? null,
      source: meta.source ?? 'owner', reason: item.reason ?? meta.reason ?? null,
      semanticsVersion: SEMANTICS_VERSION, version: 1, createdAt: nowIso, updatedAt: nowIso, revokedAt: null,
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
        if (preview.kind === 'wish' || (preview.items ?? []).some((entry) => entry.mode === 'session')) {
          const valid = await sessionValidFor(channel);
          if (valid === false) return fail('session-unavailable');
        }
      }
      const at = now();
      const next = clone(read.state);
      const appliedItems = [];
      const historyEntries = [];
      const meta = { source: preview.kind === 'autonomy' ? 'high-autonomy' : 'owner', reason: preview.reason ?? null };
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
        appendHistory(next, {
          kind: 'decision', individualId: target.individual.individualId, channelKey: proposal.channelKey ?? null,
          action: 'proposal-decision', result: proposal.status, actor: 'owner', proposalId: proposal.proposalId,
          summary: `${proposal.items.length} item(s) ${proposal.status}`,
        }, at);
        if (preview.decision === 'approve') {
          for (const item of preview.planItems) {
            const result = applyRuleItem(next, item, target, { ...meta, source: proposal.source === 'agent' ? 'owner-approved-agent-proposal' : 'owner' }, at);
            if (result) {
              appliedItems.push({ ...item, ruleId: result.rule.ruleId, action: result.action });
              appendHistory(next, {
                kind: 'execution', individualId: target.individual.individualId, channelKey: item.channelKey ?? null,
                module: item.module, action: item.operation, result: 'rule-applied', actor: 'owner', ruleId: result.rule.ruleId,
                proposalId: proposal.proposalId, summary: result.action,
              }, at);
            }
          }
        }
      } else if (preview.kind === 'autonomy') {
        next.autonomy[target.individual.individualId] = preview.autonomy;
        for (const item of preview.planItems) {
          const result = applyRuleItem(next, item, target, { source: 'high-autonomy', reason: 'high-autonomy preference' }, at);
          if (result) {
            appliedItems.push({ operation: item.operation, module: item.module, mode: item.mode, ruleId: result.rule.ruleId, action: result.action });
            appendHistory(next, {
              kind: 'execution', individualId: target.individual.individualId, module: item.module, action: item.operation,
              result: result.action === 'revoked' ? 'rule-revoked' : 'rule-applied', actor: 'owner', ruleId: result.rule.ruleId,
            }, at);
          }
        }
        appendHistory(next, {
          kind: 'decision', individualId: target.individual.individualId, action: 'autonomy-preference',
          result: preview.autonomy.mode === 'high' ? 'high-autonomy-enabled' : 'high-autonomy-off', actor: 'owner',
          summary: `${Object.values(preview.autonomy.items).filter(Boolean).length} item(s) enabled`,
        }, at);
      } else {
        for (const item of preview.planItems) {
          const result = applyRuleItem(next, item, target, meta, at);
          if (!result) continue;
          appliedItems.push({ ...item, ruleId: result.rule.ruleId, action: result.action });
          appendHistory(next, {
            kind: 'decision', individualId: target.individual.individualId, channelKey: item.channelKey ?? null,
            module: item.module, action: item.operation, result: `rule-${result.mode}`, actor: 'owner', ruleId: result.rule.ruleId,
            summary: preview.kind === 'preset' ? `preset:${preview.preset}` : (preview.kind === 'wish' ? 'wish-confirmed' : 'rule-set'),
          }, at);
        }
        if (appliedItems.length > 0) {
          appendHistory(next, {
            kind: 'execution', individualId: target.individual.individualId,
            channelKey: appliedItems.length === 1 ? (appliedItems[0].channelKey ?? null) : null,
            module: appliedItems.length === 1 ? (appliedItems[0].module ?? null) : null,
            action: appliedItems.length === 1 ? appliedItems[0].operation : 'rules',
            result: 'applied', actor: 'owner', summary: `${appliedItems.length} rule(s) applied`,
          }, at);
        }
      }
      next.revision += 1;
      next.updatedAt = iso(at);
      try { writeState(next); }
      catch { return fail('authorization-persist-failed', { persisted: false, active: false }); }
      previews.delete(preview.previewId);
      const result = {
        ok: true, changed: appliedItems.length > 0 || preview.kind === 'autonomy' || (preview.kind === 'proposal-decision' && preview.decision !== 'approve'),
        kind: preview.kind, target: publicTarget(target), applied: appliedItems, revision: next.revision,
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
      rule.revokedAt = iso(at); rule.status = 'revoked'; rule.updatedAt = iso(at); rule.version = (rule.version ?? 0) + 1;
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
          return { ok: true, alreadyPaused: true, pauseId: existing.pauseId, scope, items: clone(existing.items ?? []), counts: clone(existing.counts ?? {}), revision: read.state.revision };
        }
        scopes = target.channels.filter((channel) => channel.status === 'active')
          .map((channel) => ({ workspaceId: channel.workspaceId, sessionId: channel.sessionId }));
      } else {
        if (read.state.pauses?.global?.active) {
          const existing = read.state.pauses.global;
          return { ok: true, alreadyPaused: true, pauseId: existing.pauseId, scope, items: clone(existing.items ?? []), counts: clone(existing.counts ?? {}), revision: read.state.revision };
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
      const pausedCount = items.filter((item) => item.status === 'paused' || item.status === 'already-paused').length;
      const failedCount = items.filter((item) => item.status === 'failed').length;
      const unknownCount = items.filter((item) => item.status === 'unknown').length;
      const skippedCount = items.filter((item) => item.status === 'skipped' || item.status === 'not-applicable').length;
      const at = now();
      const pauseId = `pause_${crypto.randomUUID().slice(0, 12)}`;
      const record = {
        pauseId, scope, individualId, active: true, at: iso(at), items,
        counts: { paused: pausedCount, failed: failedCount, unknown: unknownCount, skipped: skippedCount },
        modules: [...new Set(items.map((item) => item.module).filter(Boolean))],
      };
      const next = clone(read.state);
      if (!isRecord(next.pauses)) next.pauses = { global: null, individuals: {}, lastGlobal: null, lastIndividuals: {} };
      if (!isRecord(next.pauses.individuals)) next.pauses.individuals = {};
      if (scope === 'global') next.pauses.global = record;
      else next.pauses.individuals[individualId] = record;
      appendHistory(next, {
        kind: 'decision', individualId, action: 'pause', result: 'paused', actor: 'owner', pauseId,
        summary: `paused ${pausedCount}, failed ${failedCount}, unknown ${unknownCount}, skipped ${skippedCount}`,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed', { persisted: false }); }
      return {
        ok: true, alreadyPaused: false, pauseId, scope, target: target ? publicTarget(target) : null,
        items, counts: record.counts, revision: next.revision, persisted: true, active: true,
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
      if (scope === 'individual') {
        const cat = await readDirectory();
        if (!cat.ok) return cat;
        const target = await resolveTarget({ individualId: payload.individualId }, cat);
        if (!target.ok) return target;
        if (target.individual.status === 'archived') return fail('individual-archived');
      }
      let results = [];
      if (typeof resumeRuntime !== 'function') {
        return fail('pause-runtime-unavailable', { persisted: false, active: true });
      }
      try {
        const value = await resumeRuntime({ items: clone(record.items ?? []), scope, individualId: record.individualId ?? null });
        results = Array.isArray(value?.items) ? value.items : [];
      } catch (error) {
        return fail('resume-runtime-failed', { reason: error?.code ?? 'resume-runtime-failed', active: true });
      }
      const at = now();
      const resumedCount = results.filter((item) => item.status === 'resumed').length;
      const failedCount = results.filter((item) => item.status === 'failed').length;
      const skippedCount = results.filter((item) => item.status !== 'resumed' && item.status !== 'failed').length;
      const finished = { ...record, active: false, resumedAt: iso(at), resumeResults: results, resumeCounts: { resumed: resumedCount, failed: failedCount, skipped: skippedCount } };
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
        kind: 'decision', individualId: record.individualId ?? null, action: 'resume', result: 'resumed', actor: 'owner', pauseId: record.pauseId,
        summary: `resumed ${resumedCount}, failed ${failedCount}, skipped ${skippedCount}`,
      }, at);
      next.revision += 1; next.updatedAt = iso(at);
      try { writeState(next); } catch { return fail('authorization-persist-failed', { persisted: false, active: true }); }
      return {
        ok: true, pauseId: record.pauseId, scope, items: results,
        counts: { resumed: resumedCount, failed: failedCount, skipped: skippedCount },
        partial: failedCount > 0, revision: next.revision, persisted: true, active: false,
        note: { zh: '只恢复本次暂停且仍具有效授权、版本未变的活动；撤权、关闭或归档的项保持停止。', en: 'Only activities paused by this batch that still hold valid authorization at the same version are resumed; revoked, disabled or archived items stay stopped.' },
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
    return {
      ...base, selectionRequired: false, target: publicTarget(target),
      rules: ruleViews,
      items,
      autonomy: autonomyView(state.autonomy[individualId]),
      preset: state.presets?.[individualId]?.preset ?? 'custom',
      pause: {
        global: state.pauses?.global?.active ? { active: true, pauseId: state.pauses.global.pauseId, counts: state.pauses.global.counts } : { active: false },
        individual: state.pauses?.individuals?.[individualId]?.active
          ? { active: true, pauseId: state.pauses.individuals[individualId].pauseId, counts: state.pauses.individuals[individualId].counts }
          : { active: false },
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
    view, preview, apply, propose, proposeFromSession, revoke, pause, resume, history, recordExecution, screenTool, checkOperation, explain,
    dispose, statePath: absolutePath, loadFailure: () => loadFailure,
  };
}
