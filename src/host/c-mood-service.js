/**
 * C mood service — independent user self-report and Agent base-state ledgers.
 *
 * Trusted entry points are deliberately distinct:
 *   - previewAction() never writes and returns a confirmationToken only for
 *     the trusted Dashboard / Document Mode preview channels.
 *   - applyPlanFromDashboard() / applyPlanFromDocumentMode() require that
 *     per-plan token AND an explicitly hard-confirmed mode for purge.
 *   - applyPlanAfterHostApproval() requires APPROVAL_GRANT from the Host
 *     approval service; agent tools never receive or forward a boolean confirm.
 *
 * This module does not talk to DSH's UI or approval services. The Host wires
 * those adapters and resolves the workspace from the trusted Session/Host.
 */
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { APPROVAL_GRANT } from './setup-plan-service.js';
import { makeWorkspaceIdentity } from './c-mood-workspace.js';
import {
  C_MOOD_OWNER_ID,
  cMoodLedgerPaths,
  readCMoodLedger,
  commitCMoodLedger,
  listCMoodBackups,
  readCMoodBackup,
  withCMoodLock,
} from './c-mood-store.js';
import {
  C_MOOD_CONVERSATION_SCHEMA_VERSION,
  C_MOOD_CONVERSATION_KIND,
  cMoodConversationPath,
  cMoodConversationChannelKey,
  commitCMoodConversation,
  conversationSharingForRead,
  readCMoodConversationLedger,
} from './c-mood-conversation.js';
import {
  C_DIMENSIONS,
  cloneJson,
  defaultAgentSettings,
  deriveAgentState,
  emptyAgentLedger,
  isRecord,
  validateAgentEvent,
  validateAgentSettings,
  validateAgentLedger,
  validateUserMoodState,
} from '../core/c-mood.js';

export const C_MOOD_PLAN_TTL_MS = 10 * 60 * 1000;
const C_MOOD_WORKSPACE_ID = /^ws_[a-f0-9]{32}$/;

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function msToIso(ms) {
  return new Date(ms).toISOString();
}

function normalizeWorkspace(workspace) {
  if (!isRecord(workspace) || typeof workspace.root !== 'string') return null;
  const identity = makeWorkspaceIdentity(workspace.root, workspace.title);
  if (!identity) return null;
  if (typeof workspace.id === 'string' && workspace.id !== identity.id) return null;
  return { ...identity, ...(workspace.title === undefined ? {} : { title: workspace.title }) };
}

function sameWorkspace(a, b) {
  return Boolean(a && b && a.id === b.id && a.root === b.root);
}

function conversationSessionIdOf(options) {
  const direct = options && typeof options === 'object' ? options.sessionId : null;
  if (typeof direct === 'string' && direct.length > 0) return direct;
  const nested = options && typeof options === 'object' ? options.conversation?.sessionId : null;
  if (typeof nested === 'string' && nested.length > 0) return nested;
  const contextNested = options && typeof options === 'object' ? options.context?.sessionId : null;
  if (typeof contextNested === 'string' && contextNested.length > 0) return contextNested;
  return null;
}

function sortRecords(records) {
  return [...records].sort((a, b) => {
    const da = `${a.occurred_date}T${a.occurred_time ?? '99:99'}`;
    const db = `${b.occurred_date}T${b.occurred_time ?? '99:99'}`;
    return da.localeCompare(db) || a.recorded_at.localeCompare(b.recorded_at) || a.id.localeCompare(b.id);
  });
}

function recordView(record) {
  return cloneJson(record);
}

function eventView(event) {
  return cloneJson(event);
}

function userInputState(input, channel) {
  if (!isRecord(input)) return fail('invalid-input', { issues: ['input must be an object'] });
  if (typeof input.reason === 'string' && input.reason.trim().length === 0) input = { ...input, reason: null };
  const state = {
    occurred_date: input.occurred_date,
    occurred_time: input.occurred_time ?? null,
    time_zone: input.time_zone,
    text: input.text,
    source: { kind: 'self_report', channel },
    reason: input.reason ?? null,
  };
  const check = validateUserMoodState(state);
  if (!check.ok) return fail('invalid-input', { issues: check.issues });
  return { ok: true, state: cloneJson(state) };
}

function currentStateOfRecord(record) {
  return {
    occurred_date: record.occurred_date,
    occurred_time: record.occurred_time,
    time_zone: record.time_zone,
    text: record.text,
    source: cloneJson(record.source),
    reason: record.reason,
  };
}

function makeRecord({ id, state, nowMs }) {
  const iso = msToIso(nowMs);
  return {
    id,
    subject: 'user',
    ...cloneJson(state),
    recorded_at: iso,
    updated_at: iso,
    revision: 1,
    status: 'active',
    revisions: [{ revision: 1, kind: 'create', saved_at: iso, state: cloneJson(state) }],
  };
}

function appendRevision(record, state, kind, nowMs) {
  const nextRevision = record.revision + 1;
  const iso = msToIso(nowMs);
  return {
    ...record,
    ...cloneJson(state),
    revision: nextRevision,
    updated_at: iso,
    revisions: [...record.revisions, { revision: nextRevision, kind, saved_at: iso, state: cloneJson(state) }],
  };
}

function findRecord(ledger, recordId) {
  return ledger.records.find((record) => record.id === recordId) ?? null;
}

function findEvent(ledger, eventId) {
  return ledger.events.find((event) => event.id === eventId) ?? null;
}

function planPublic(plan) {
  const out = {
    planId: plan.id,
    action: plan.action,
    workspaceId: plan.workspace.id,
    createdAt: plan.createdAt,
    expiresAt: plan.expiresAt,
    requiresHardDelete: plan.action === 'user-purge',
    before: plan.before ?? null,
    after: plan.after ?? null,
    summary: plan.summary,
  };
  if (plan.recordId) out.recordId = plan.recordId;
  if (plan.eventId) out.eventId = plan.eventId;
  if (plan.targetRevision !== undefined) out.targetRevision = plan.targetRevision;
  if (plan.targetEventRevision !== undefined) out.targetEventRevision = plan.targetEventRevision;
  if (plan.restoreRevision !== undefined) out.restoreRevision = plan.restoreRevision;
  if (plan.backupName) out.backupName = plan.backupName;
  if (plan.ownerId) out.ownerId = plan.ownerId;
  if (Number.isInteger(plan.bindingRevision)) out.bindingRevision = plan.bindingRevision;
  return out;
}

function settingsFromInput(input, current) {
  const base = current ? cloneJson(current) : defaultAgentSettings();
  if (!isRecord(input)) return fail('invalid-input', { issues: ['input must be an object'] });
  if (Object.hasOwn(input, 'baseline')) base.baseline = input.baseline;
  if (Object.hasOwn(input, 'impactScale')) base.impactScale = input.impactScale;
  if (Object.hasOwn(input, 'halfLifeMinutes')) base.halfLifeMinutes = input.halfLifeMinutes;
  const check = validateAgentSettings(base);
  if (!check.ok) return fail('invalid-input', { issues: check.issues });
  return { ok: true, settings: base };
}

function eventInputValid(input) {
  if (!isRecord(input)) return fail('invalid-input', { issues: ['input must be an object'] });
  const impact = {};
  for (const dimension of C_DIMENSIONS) impact[dimension] = input?.impact?.[dimension];
  const check = validateAgentEvent({
    id: 'preview', occurred_at: msToIso(0), recorded_at: msToIso(0), updated_at: msToIso(0),
    summary: input.summary, appraisal: input.appraisal, impact,
    source: { kind: 'agent_self_appraisal', session_id: 'preview' },
    status: 'active', epoch: 1, revision: 1,
  }, 1);
  if (!check.ok) return fail('invalid-input', { issues: check.issues });
  return { ok: true, summary: input.summary, appraisal: input.appraisal, impact };
}

export function createCMoodService({
  dataRoot,
  now = () => Date.now(),
  randomToken = () => randomBytes(16).toString('hex'),
  planTtlMs = C_MOOD_PLAN_TTL_MS,
  ownerMode = false,
}) {
  if (typeof dataRoot !== 'string' || dataRoot.trim().length === 0) throw new Error('C mood dataRoot is required');
  const absoluteDataRoot = path.resolve(dataRoot);
  const plans = new Map();

  function newId(prefix) {
    return `${prefix}_${randomBytes(10).toString('hex')}`;
  }

  function normalizeForCall(workspace) {
    return normalizeWorkspace(workspace);
  }

  function normalizeOwnerId(value) {
    return typeof value === 'string' && C_MOOD_OWNER_ID.test(value) ? value : null;
  }

  function normalizeWorkspaceId(value) {
    const id = typeof value === 'string' ? value : (isRecord(value) && typeof value.id === 'string' ? value.id : null);
    return typeof id === 'string' && C_MOOD_WORKSPACE_ID.test(id) ? id : null;
  }

  function userPathsOf(workspace) {
    return cMoodLedgerPaths(absoluteDataRoot, workspace, null);
  }

  // In owner mode an Agent ledger is only reachable through a valid fish id.
  // The legacy workspace-level Agent file is never an implicit fallback.
  function pathsOf(workspace, ownerId = null) {
    if (!ownerMode) return cMoodLedgerPaths(absoluteDataRoot, workspace, null);
    const owner = normalizeOwnerId(ownerId);
    if (!owner) return null;
    return cMoodLedgerPaths(absoluteDataRoot, workspace, owner);
  }

  function prunePlans(currentMs = now()) {
    for (const [id, plan] of plans) if (currentMs >= plan.expiresAtMs) plans.delete(id);
  }

  async function readUser(workspace) {
    return readCMoodLedger(userPathsOf(workspace).user, 'user', workspace);
  }

  async function readAgent(workspace, ownerId = null) {
    if (ownerMode && !normalizeOwnerId(ownerId)) return { status: 'owner-required', filePath: null, revision: null, value: null };
    const paths = pathsOf(workspace, ownerId);
    if (!paths) return { status: 'owner-required', filePath: null, revision: null, value: null };
    return readCMoodLedger(paths.agent, 'agent', workspace, ownerMode ? normalizeOwnerId(ownerId) : null);
  }

  function errorFromRead(read) {
    if (read.status === 'unreadable') return fail('ledger-unreadable', { detail: read.code ?? null });
    if (read.status === 'workspace-mismatch') return fail('workspace-mismatch');
    if (read.status === 'incompatible-version') return fail('incompatible-version');
    if (read.status === 'invalid-json') return fail('invalid-json', { issues: read.issues ?? [] });
    if (read.status === 'invalid-ledger') return fail('ledger-invalid', { issues: read.issues ?? [] });
    return null;
  }

  function viewUser(read) {
    if (read.status === 'missing') return { status: 'missing', exists: false, revision: null, records: [] };
    if (read.status !== 'ok') return { status: read.status, exists: false, revision: read.revision ?? null, error: read.status };
    return {
      status: 'ok', exists: true, revision: read.revision,
      records: sortRecords(read.value.records).map(recordView),
    };
  }

  function viewAgent(read, workspace) {
    if (read.status === 'missing') {
      const empty = emptyAgentLedger(workspace);
      const derived = deriveAgentState(empty, now());
      return {
        status: 'missing', exists: false, revision: null, enabled: false,
        settings: cloneJson(empty.settings), settings_revision: 0, epoch: 1, epoch_started_at: null,
        events: [], derived,
      };
    }
    if (read.status !== 'ok') return { status: read.status, exists: false, revision: read.revision ?? null, error: read.status };
    const ledger = read.value;
    return {
      status: 'ok', exists: true, revision: read.revision, enabled: ledger.enabled,
      settings: cloneJson(ledger.settings), settings_revision: ledger.settings_revision,
      epoch: ledger.epoch, epoch_started_at: ledger.epoch_started_at,
      events: [...ledger.events].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id)).map(eventView),
      derived: deriveAgentState(ledger, now()),
    };
  }

  function ownerRequiredView() {
    return { status: 'owner-required', exists: false, enabled: false, revision: null };
  }

  function conversationUnavailableView(status) {
    return { status, exists: false, revision: null, error: status };
  }

  // Conversation context only changes the Agent part of a view. The user
  // ledger never consults the exception file, and a missing session means a
  // management/legacy call that keeps its original behaviour.
  async function conversationAgentSharing(ws, ownerId, sessionId) {
    if (!ownerMode || !ownerId || !sessionId) return { ok: true, sharing: 'shared' };
    const read = await readCMoodConversationLedger(cMoodConversationPath(absoluteDataRoot, ws.id), ws.id);
    return conversationSharingForRead(read, { workspaceId: ws.id, ownerId, sessionId });
  }

  async function view(workspace, options = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    const userRead = await readUser(ws);
    let agentView;
    let ownerId = null;
    if (ownerMode) {
      ownerId = normalizeOwnerId(options?.ownerId);
      if (!ownerId) agentView = ownerRequiredView();
      else {
        const sharing = await conversationAgentSharing(ws, ownerId, conversationSessionIdOf(options));
        if (!sharing.ok) agentView = conversationUnavailableView('conversation-exception-unavailable');
        else if (sharing.sharing === 'disabled') agentView = conversationUnavailableView('conversation-sharing-disabled');
        else agentView = viewAgent(await readAgent(ws, ownerId), ws);
      }
    } else {
      agentView = viewAgent(await readAgent(ws), ws);
    }
    return {
      ok: true,
      workspace: { id: ws.id, root: ws.root, ...(ws.title ? { title: ws.title } : {}) },
      ...(ownerMode ? { ownerId, agentOwnerRequired: !ownerId } : {}),
      user: viewUser(userRead),
      agent: agentView,
    };
  }

  // Narrow read for callers whose only input is the Agent's derived C state.
  // It must not open the independent user self-report ledger.
  async function agentStateView(workspace, ownerId = null, options = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    let ownerValue = ownerId;
    let callOptions = options;
    if (isRecord(ownerId)) { callOptions = ownerId; ownerValue = ownerId.ownerId ?? null; }
    const owner = normalizeOwnerId(ownerValue);
    if (ownerMode && !owner) return fail('owner-required');
    if (ownerMode && owner) {
      const sharing = await conversationAgentSharing(ws, owner, conversationSessionIdOf(callOptions));
      if (!sharing.ok) return fail(sharing.code);
      if (sharing.sharing === 'disabled') return fail('conversation-sharing-disabled');
    }
    const agentRead = await readAgent(ws, ownerValue);
    return {
      ok: true,
      workspace: { id: ws.id, root: ws.root, ...(ws.title ? { title: ws.title } : {}) },
      ...(ownerMode ? { ownerId: owner } : {}),
      agent: viewAgent(agentRead, ws),
    };
  }

  async function listBackups(workspace, ownerId = null, options = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    const userPath = userPathsOf(ws);
    const owner = normalizeOwnerId(ownerId);
    if (ownerMode && !owner) {
      return { ok: true, workspaceId: ws.id, ownerId: null, ownerRequired: true, user: await listCMoodBackups(userPath.user), agent: [] };
    }
    if (ownerMode && owner) {
      const sharing = await conversationAgentSharing(ws, owner, conversationSessionIdOf(options));
      if (!sharing.ok || sharing.sharing === 'disabled') {
        return {
          ok: true, workspaceId: ws.id, ownerId: owner, ownerRequired: false,
          conversationSharing: sharing.ok ? 'disabled' : 'unavailable',
          ...(sharing.ok ? {} : { conversationError: sharing.code }),
          agentHidden: true,
          user: await listCMoodBackups(userPath.user), agent: [],
        };
      }
    }
    const p = pathsOf(ws, ownerId);
    return {
      ok: true, workspaceId: ws.id,
      ...(ownerMode ? { ownerId: owner, ownerRequired: false } : {}),
      user: await listCMoodBackups(userPath.user), agent: await listCMoodBackups(p.agent),
    };
  }

  function stagePlan({ workspace, action, context, baseRevision, before, after, recordId, eventId, targetRevision, targetEventRevision, restoreRevision, backupName, summary, stateSnapshot, nextData, settingsRevision, targetEnabled }) {
    prunePlans();
    const createdMs = now();
    const id = newId('cplan');
    const token = context.entry === 'dashboard' || context.entry === 'document-mode' ? randomToken() : null;
    const plan = {
      id, workspace: { id: workspace.id, root: workspace.root, ...(workspace.title ? { title: workspace.title } : {}) },
      action, entry: context.entry, actor: context.actor ?? 'user', sessionId: context.sessionId ?? null,
      ownerId: ownerMode ? normalizeOwnerId(context.ownerId) : null,
      bindingRevision: Number.isInteger(context.bindingRevision) ? context.bindingRevision : null,
      createdAt: msToIso(createdMs), expiresAt: msToIso(createdMs + planTtlMs), expiresAtMs: createdMs + planTtlMs,
      baseRevision: baseRevision ?? null, before: before ?? null, after: after ?? null,
      recordId, eventId, targetRevision, targetEventRevision, restoreRevision, backupName, summary,
      stateSnapshot, nextData, settingsRevision, targetEnabled,
      confirmationToken: token,
    };
    plans.set(id, plan);
    return { ok: true, planId: id, plan: planPublic(plan), ...(token ? { confirmationToken: token } : {}) };
  }

  async function previewAction(workspace, action, input = {}, context = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    if (typeof action !== 'string') return fail('invalid-action');
    if (!['dashboard', 'document-mode', 'conversation'].includes(context.entry)) return fail('untrusted-preview-entry');
    const ctx = { ...context, actor: context.actor ?? 'user' };
    if (ownerMode) ctx.ownerId = normalizeOwnerId(context.ownerId);
    const agentAction = action.startsWith('agent-');
    if (ownerMode && agentAction && !ctx.ownerId) return fail('owner-required');
    if (ownerMode && agentAction && ctx.entry === 'conversation') {
      if (!Number.isInteger(ctx.bindingRevision)) return fail('binding-required');
    }
    if (ownerMode && agentAction && ctx.entry === 'conversation' && ctx.ownerId
      && typeof context.sessionId === 'string' && context.sessionId.length > 0) {
      const sharing = await conversationAgentSharing(ws, ctx.ownerId, context.sessionId);
      if (!sharing.ok) return fail(sharing.code);
      if (sharing.sharing === 'disabled') return fail('conversation-sharing-disabled');
    }
    const channel = ctx.entry;
    const nowMs = now();
    const data = isRecord(input) ? input : {};

    if (action === 'user-add') {
      const state = userInputState(data, channel);
      if (!state.ok) return state;
      const read = await readUser(ws);
      const err = errorFromRead(read);
      if (err) return err;
      const before = read.status === 'ok'
        ? { status: 'ok', revision: read.revision, recordCount: read.value.records.length }
        : { status: 'missing', revision: null, recordCount: 0 };
      const record = makeRecord({ id: newId('cm'), state: state.state, nowMs });
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision ?? null, before,
        after: { record: recordView(record) },
        recordId: record.id, summary: `新增用户自述：${state.state.occurred_date}「${state.state.text}」`, stateSnapshot: state.state,
      });
    }

    if (action === 'user-correct') {
      const read = await readUser(ws);
      const err = errorFromRead(read);
      if (err) return err;
      if (read.status !== 'ok') return fail('record-not-found');
      const record = findRecord(read.value, data.recordId);
      if (!record) return fail('record-not-found');
      if (record.status === 'deleted') return fail('record-deleted');
      if (record.source?.kind !== 'self_report') return fail('record-source-not-editable');
      if (data.targetRevision !== undefined && data.targetRevision !== record.revision) return fail('stale-target');
      const state = userInputState(data, channel);
      if (!state.ok) return state;
      const after = appendRevision(record, state.state, 'correct', nowMs);
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision, before: recordView(record),
        after: recordView(after), recordId: record.id, targetRevision: record.revision,
        summary: `更正用户自述（${record.id}）：「${record.text}」→「${state.state.text}」`, stateSnapshot: state.state,
      });
    }

    if (action === 'user-delete' || action === 'user-undo' || action === 'user-purge') {
      const read = await readUser(ws);
      const err = errorFromRead(read);
      if (err) return err;
      if (read.status !== 'ok') return fail('record-not-found');
      const record = findRecord(read.value, data.recordId);
      if (!record) return fail('record-not-found');
      if (data.targetRevision !== undefined && data.targetRevision !== record.revision) return fail('stale-target');
      if (action === 'user-delete') {
        if (record.status === 'deleted') return fail('record-already-deleted');
        const state = currentStateOfRecord(record);
        const after = { ...appendRevision(record, state, 'delete', nowMs), status: 'deleted' };
        return stagePlan({
          workspace: ws, action, context: ctx, baseRevision: read.revision, before: recordView(record),
          after: recordView(after), recordId: record.id, targetRevision: record.revision,
          summary: `删除用户自述记录（可撤销）：${record.id}`, stateSnapshot: state,
        });
      }
      if (action === 'user-undo') {
        if (record.revision < 2) return fail('no-previous-revision');
        const restoreRevision = record.revision - 1;
        const previous = record.revisions[restoreRevision - 1];
        if (!previous) return fail('no-previous-revision');
        const after = { ...appendRevision(record, previous.state, 'undo', nowMs), status: 'active' };
        return stagePlan({
          workspace: ws, action, context: ctx, baseRevision: read.revision, before: recordView(record),
          after: recordView(after), recordId: record.id, targetRevision: record.revision, restoreRevision,
          summary: `撤销用户自述（${record.id}）最近一次修改，回到第 ${restoreRevision} 版`, stateSnapshot: previous.state,
        });
      }
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision, before: recordView(record),
        after: null, recordId: record.id, targetRevision: record.revision,
        summary: `彻底删除用户自述记录 ${record.id}（含所有修订，不可撤销）`, stateSnapshot: null,
      });
    }

    if (action === 'agent-enable' || action === 'agent-disable') {
      const read = await readAgent(ws, ctx.ownerId);
      const err = errorFromRead(read);
      if (err) return err;
      const exists = read.status === 'ok';
      const enabledNow = exists ? read.value.enabled : false;
      const targetEnabled = action === 'agent-enable';
      if (enabledNow === targetEnabled) return fail(targetEnabled ? 'agent-already-enabled' : 'agent-already-disabled');
      const before = exists
        ? { existing: true, enabled: read.value.enabled, settings: cloneJson(read.value.settings), settings_revision: read.value.settings_revision }
        : { existing: false, enabled: false, settings: defaultAgentSettings(), settings_revision: 0 };
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision ?? null, before,
        after: { ...before, existing: true, enabled: targetEnabled }, targetEnabled,
        summary: targetEnabled ? '显式启用 Agent 自身动态心情（仅本地模拟状态）' : '关闭 Agent 自身动态心情（保留已有事件与设置）',
      });
    }

    if (action === 'agent-settings') {
      const read = await readAgent(ws, ctx.ownerId);
      const err = errorFromRead(read);
      if (err) return err;
      const existing = read.status === 'ok';
      const currentSettings = existing ? read.value.settings : defaultAgentSettings();
      const candidate = settingsFromInput(data, currentSettings);
      if (!candidate.ok) return candidate;
      if (JSON.stringify(candidate.settings) === JSON.stringify(currentSettings)) return fail('no-change');
      const settingsRevision = (existing ? read.value.settings_revision : 0) + 1;
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision ?? null,
        before: { settings: cloneJson(currentSettings), settings_revision: existing ? read.value.settings_revision : 0 },
        after: { settings: candidate.settings, settings_revision: settingsRevision },
        stateSnapshot: candidate.settings, settingsRevision,
        summary: '修改 Agent 自身心情的基线/影响强度/恢复半衰期',
      });
    }

    if (action === 'agent-reset') {
      const read = await readAgent(ws, ctx.ownerId);
      const err = errorFromRead(read);
      if (err) return err;
      if (read.status === 'missing') return fail('agent-not-initialized');
      const old = read.value;
      const next = { ...old, epoch: old.epoch + 1, epoch_started_at: msToIso(nowMs) };
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision,
        before: { derived: deriveAgentState(old, nowMs) },
        after: { derived: deriveAgentState(next, nowMs) },
        summary: '重置 Agent 自身心情到基线（旧 epoch 的事件保留供审计，但不再影响状态）',
      });
    }

    if (action === 'agent-event-void' || action === 'agent-event-restore') {
      const read = await readAgent(ws, ctx.ownerId);
      const err = errorFromRead(read);
      if (err) return err;
      if (read.status !== 'ok') return fail('event-not-found');
      const event = findEvent(read.value, data.eventId);
      if (!event) return fail('event-not-found');
      if (data.targetRevision !== undefined && data.targetRevision !== event.revision) return fail('stale-target');
      const targetStatus = action === 'agent-event-void' ? 'voided' : 'active';
      if (event.status === targetStatus) return fail(action === 'agent-event-void' ? 'event-already-voided' : 'event-already-active');
      const after = { ...event, status: targetStatus, revision: event.revision + 1, updated_at: msToIso(nowMs) };
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision, before: eventView(event),
        after: eventView(after), eventId: event.id, targetEventRevision: event.revision,
        summary: action === 'agent-event-void' ? `撤回 Agent 自身事件 ${event.id}` : `恢复 Agent 自身事件 ${event.id}`,
      });
    }

    if (action === 'user-restore-backup' || action === 'agent-restore-backup') {
      const subject = action === 'user-restore-backup' ? 'user' : 'agent';
      const read = subject === 'user' ? await readUser(ws) : await readAgent(ws, ctx.ownerId);
      const err = errorFromRead(read);
      if (err) return err;
      const subjectPath = subject === 'user' ? userPathsOf(ws).user : pathsOf(ws, ctx.ownerId)?.agent;
      if (!subjectPath) return fail('owner-required');
      const backup = await readCMoodBackup(subjectPath, subject, ws, data.backupName, ownerMode && subject === 'agent' ? ctx.ownerId : null);
      if (backup.status !== 'ok') return fail('backup-unavailable', { detail: backup.status });
      if (read.status === 'ok' && read.revision === backup.revision) return fail('no-change');
      return stagePlan({
        workspace: ws, action, context: ctx, baseRevision: read.revision ?? null,
        before: { revision: read.revision ?? null }, after: { revision: backup.revision, backupName: data.backupName },
        backupName: data.backupName, stateSnapshot: backup.value,
        summary: `从自动备份恢复 ${subject} 账本：${data.backupName}`,
      });
    }

    return fail('unknown-action');
  }

  function getActive(planId) {
    if (typeof planId !== 'string' || planId.length === 0) return fail('plan-not-found');
    const plan = plans.get(planId);
    if (!plan) return fail('plan-not-found');
    if (now() >= plan.expiresAtMs) { plans.delete(planId); return fail('plan-expired'); }
    return { ok: true, plan };
  }

  function describePlan(planId) {
    prunePlans();
    const got = getActive(planId);
    if (!got.ok) return got;
    return { ok: true, plan: planPublic(got.plan) };
  }

  function cancelPlan(planId, workspace = null, ownerId = null) {
    const got = getActive(planId);
    if (!got.ok) return got;
    if (workspace) {
      const ws = normalizeForCall(workspace);
      if (!ws || !sameWorkspace(ws, got.plan.workspace)) return fail('workspace-mismatch');
    }
    if (ownerMode && got.plan.action.startsWith('agent-') && normalizeOwnerId(got.plan.ownerId)
      && normalizeOwnerId(ownerId) !== normalizeOwnerId(got.plan.ownerId)) return fail('owner-mismatch');
    plans.delete(planId);
    return { ok: true, cancelled: true, planId };
  }

  function prepareAgentLedger(current, plan) {
    if (current) return current;
    return emptyAgentLedger(plan.workspace, plan.ownerId ?? null);
  }

  async function applyPlanCore(plan, workspace, actorContext = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    if (!sameWorkspace(ws, plan.workspace)) return fail('workspace-mismatch');
    const agentPlan = plan.action.startsWith('agent-');
    const planOwner = ownerMode ? normalizeOwnerId(plan.ownerId) : null;
    if (ownerMode && agentPlan) {
      if (!planOwner) return fail('owner-required');
      const actorOwner = normalizeOwnerId(actorContext.ownerId);
      if (!actorOwner) return fail('owner-required');
      if (actorOwner !== planOwner) return fail('owner-mismatch');
      if (plan.entry === 'conversation') {
        if (!Number.isInteger(plan.bindingRevision) || !Number.isInteger(actorContext.bindingRevision)) return fail('binding-required');
        if (actorContext.bindingRevision !== plan.bindingRevision) return fail('binding-changed');
      }
    }
    if (ownerMode && agentPlan && plan.entry === 'conversation') {
      const sessionId = (typeof plan.sessionId === 'string' && plan.sessionId.length > 0)
        ? plan.sessionId
        : (typeof actorContext.sessionId === 'string' && actorContext.sessionId.length > 0 ? actorContext.sessionId : null);
      if (sessionId) {
        const sharing = await conversationAgentSharing(ws, planOwner, sessionId);
        if (!sharing.ok) return fail(sharing.code);
        if (sharing.sharing === 'disabled') return fail('conversation-sharing-disabled');
      }
    }
    const userPath = userPathsOf(ws).user;
    const agentPaths = agentPlan ? pathsOf(ws, planOwner) : null;
    if (agentPlan && !agentPaths) return fail('owner-required');
    const ownerForCommit = ownerMode && agentPlan ? planOwner : null;
    const conversationSessionId = plan.entry === 'conversation'
      ? ((typeof plan.sessionId === 'string' && plan.sessionId.length > 0)
        ? plan.sessionId
        : (typeof actorContext.sessionId === 'string' && actorContext.sessionId.length > 0 ? actorContext.sessionId : null))
      : null;
    const finalView = () => view(ws, {
      ownerId: planOwner,
      ...(conversationSessionId ? { sessionId: conversationSessionId } : {}),
    });
    const nowMs = now();

    if (plan.action.startsWith('user-') && plan.action !== 'user-restore-backup') {
      const result = await commitCMoodLedger({
        filePath: userPath, kind: 'user', workspace: ws, expectedRevision: plan.baseRevision, now,
        mutate(current) {
          const ledger = current ? cloneJson(current) : {
            schema_version: 1, kind: 'c-user-mood', subject: 'user',
            workspace: { id: ws.id, root: ws.root }, records: [],
          };
          if (plan.action === 'user-add') {
            ledger.records.push(makeRecord({ id: plan.recordId, state: plan.stateSnapshot, nowMs }));
          } else if (plan.action === 'user-purge') {
            const index = ledger.records.findIndex((record) => record.id === plan.recordId);
            if (index < 0) return fail('record-not-found');
            if (plan.targetRevision !== undefined && ledger.records[index].revision !== plan.targetRevision) return fail('stale-target');
            ledger.records.splice(index, 1);
          } else {
            const index = ledger.records.findIndex((record) => record.id === plan.recordId);
            if (index < 0) return fail('record-not-found');
            const record = ledger.records[index];
            if (plan.targetRevision !== undefined && record.revision !== plan.targetRevision) return fail('stale-target');
            if (plan.action === 'user-correct') {
              if (record.status === 'deleted') return fail('record-deleted');
              ledger.records[index] = appendRevision(record, plan.stateSnapshot, 'correct', nowMs);
            } else if (plan.action === 'user-delete') {
              ledger.records[index] = { ...appendRevision(record, plan.stateSnapshot, 'delete', nowMs), status: 'deleted' };
            } else if (plan.action === 'user-undo') {
              if (record.revision !== plan.targetRevision) return fail('stale-target');
              ledger.records[index] = { ...appendRevision(record, plan.stateSnapshot, 'undo', nowMs), status: 'active' };
            } else return fail('unknown-action');
          }
          return { ok: true, value: ledger };
        },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'user-restore-backup') {
      const result = await commitCMoodLedger({
        filePath: userPath, kind: 'user', workspace: ws, expectedRevision: plan.baseRevision, now,
        mutate() { return { ok: true, value: cloneJson(plan.stateSnapshot) }; },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'agent-restore-backup') {
      const result = await commitCMoodLedger({
        filePath: agentPaths.agent, kind: 'agent', workspace: ws, expectedRevision: plan.baseRevision, now, ownerId: ownerForCommit,
        mutate() { return { ok: true, value: cloneJson(plan.stateSnapshot) }; },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'agent-enable' || plan.action === 'agent-disable') {
      const result = await commitCMoodLedger({
        filePath: agentPaths.agent, kind: 'agent', workspace: ws, expectedRevision: plan.baseRevision, now, ownerId: ownerForCommit,
        mutate(current) {
          const ledger = prepareAgentLedger(current, plan);
          ledger.enabled = plan.targetEnabled;
          return { ok: true, value: ledger };
        },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'agent-settings') {
      const result = await commitCMoodLedger({
        filePath: agentPaths.agent, kind: 'agent', workspace: ws, expectedRevision: plan.baseRevision, now, ownerId: ownerForCommit,
        mutate(current) {
          const ledger = prepareAgentLedger(current, plan);
          ledger.settings = cloneJson(plan.stateSnapshot);
          ledger.settings_revision = plan.settingsRevision ?? ((ledger.settings_revision ?? 0) + 1);
          return { ok: true, value: ledger };
        },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'agent-reset') {
      const result = await commitCMoodLedger({
        filePath: agentPaths.agent, kind: 'agent', workspace: ws, expectedRevision: plan.baseRevision, now, ownerId: ownerForCommit,
        mutate(current) {
          if (!current) return fail('agent-not-initialized');
          return { ok: true, value: { ...current, epoch: current.epoch + 1, epoch_started_at: msToIso(nowMs) } };
        },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    if (plan.action === 'agent-event-void' || plan.action === 'agent-event-restore') {
      const result = await commitCMoodLedger({
        filePath: agentPaths.agent, kind: 'agent', workspace: ws, expectedRevision: plan.baseRevision, now, ownerId: ownerForCommit,
        mutate(current) {
          if (!current) return fail('event-not-found');
          const index = current.events.findIndex((event) => event.id === plan.eventId);
          if (index < 0) return fail('event-not-found');
          const event = current.events[index];
          if (plan.targetEventRevision !== undefined && event.revision !== plan.targetEventRevision) return fail('stale-target');
          current.events[index] = { ...event, status: plan.action === 'agent-event-void' ? 'voided' : 'active', revision: event.revision + 1, updated_at: msToIso(nowMs) };
          return { ok: true, value: current };
        },
      });
      if (!result.ok) return result;
      plans.delete(plan.id);
      return { ok: true, action: plan.action, planId: plan.id, revision: result.revision, backupPath: result.backupPath, view: await finalView() };
    }

    return fail('unknown-action');
  }

  async function applyPlanFromDashboard(planId, { workspace, confirmationToken, hardDelete = false, ownerId = null, bindingRevision = null } = {}) {
    const got = getActive(planId);
    if (!got.ok) return got;
    const ws = normalizeForCall(workspace);
    if (!ws || !sameWorkspace(ws, got.plan.workspace)) return fail('workspace-mismatch');
    if (got.plan.entry !== 'dashboard' || !got.plan.confirmationToken || confirmationToken !== got.plan.confirmationToken) {
      return fail(got.plan.entry !== 'dashboard' ? 'confirmation-entry-mismatch' : 'confirmation-required');
    }
    if (got.plan.action === 'user-purge' && hardDelete !== true) return fail('separate-confirmation-required');
    if (got.plan.action !== 'user-purge' && hardDelete === true) return fail('invalid-hard-delete');
    return applyPlanCore(got.plan, ws, { ownerId, bindingRevision });
  }

  async function applyPlanFromDocumentMode(planId, { workspace, confirmationToken, hardDelete = false } = {}) {
    const got = getActive(planId);
    if (!got.ok) return got;
    const ws = normalizeForCall(workspace);
    if (!ws || !sameWorkspace(ws, got.plan.workspace)) return fail('workspace-mismatch');
    if (got.plan.entry !== 'document-mode' || !got.plan.confirmationToken || confirmationToken !== got.plan.confirmationToken) {
      return fail(got.plan.entry !== 'document-mode' ? 'confirmation-entry-mismatch' : 'confirmation-required');
    }
    if (got.plan.action === 'user-purge' && hardDelete !== true) return fail('separate-confirmation-required');
    if (got.plan.action !== 'user-purge' && hardDelete === true) return fail('invalid-hard-delete');
    return applyPlanCore(got.plan, ws, {});
  }

  async function applyPlanAfterHostApproval(planId, { workspace, approvalOutcome, hardDelete = false, ownerId = null, bindingRevision = null } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) return fail('approval-not-granted', { outcome: approvalOutcome ?? null });
    const got = getActive(planId);
    if (!got.ok) return got;
    const ws = normalizeForCall(workspace);
    if (!ws || !sameWorkspace(ws, got.plan.workspace)) return fail('workspace-mismatch');
    if (got.plan.action === 'user-purge' && hardDelete !== true) return fail('separate-confirmation-required');
    if (got.plan.action !== 'user-purge' && hardDelete === true) return fail('invalid-hard-delete');
    return applyPlanCore(got.plan, ws, { ownerId, bindingRevision });
  }

  /**
   * Agent self-appraisal is its own legal source, not a user confirmation and
   * not a way to edit the user ledger. It is accepted only while the user has
   * explicitly enabled Agent dynamic mood in this workspace.
   */
  async function recordAgentEvent(workspace, input = {}, context = {}) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    if (context.entry !== 'conversation' || context.actor !== 'agent') return fail('agent-event-source-not-allowed');
    if (typeof context.sessionId !== 'string' || context.sessionId.length === 0) return fail('agent-session-unavailable');
    const ownerId = ownerMode ? normalizeOwnerId(context.ownerId) : null;
    if (ownerMode && !ownerId) return fail('owner-required');
    if (ownerMode && !Number.isInteger(context.bindingRevision)) return fail('binding-required');
    if (ownerMode && ownerId) {
      const sharing = await conversationAgentSharing(ws, ownerId, context.sessionId);
      if (!sharing.ok) return fail(sharing.code);
      if (sharing.sharing === 'disabled') return fail('conversation-sharing-disabled');
    }
    const valid = eventInputValid(input);
    if (!valid.ok) return valid;
    const read = await readAgent(ws, ownerId);
    const err = errorFromRead(read);
    if (err) return err;
    if (read.status === 'missing') return fail('agent-not-initialized');
    if (!read.value.enabled) return fail('agent-disabled');
    const nowMs = now();
    const iso = msToIso(nowMs);
    const event = {
      id: newId('ce'), occurred_at: iso, recorded_at: iso, updated_at: iso,
      summary: valid.summary, appraisal: valid.appraisal, impact: valid.impact,
      source: { kind: 'agent_self_appraisal', session_id: context.sessionId },
      status: 'active', epoch: read.value.epoch, revision: 1,
    };
    const result = await commitCMoodLedger({
      filePath: pathsOf(ws, ownerId).agent, kind: 'agent', workspace: ws, expectedRevision: read.revision, now,
      ownerId: ownerMode ? ownerId : null,
      mutate(current) {
        if (!current) return fail('agent-not-initialized');
        if (!current.enabled) return fail('agent-disabled');
        current.events.push(event);
        return { ok: true, value: current };
      },
    });
    if (!result.ok) return result;
    return {
      ok: true, event: eventView(event), revision: result.revision, backupPath: result.backupPath,
      view: await view(ws, { ownerId, ...(typeof context.sessionId === 'string' && context.sessionId ? { sessionId: context.sessionId } : {}) }),
    };
  }

  /**
   * Owner management view of conversation sharing exceptions for one fish.
   * It lists only that fish's entries and never reads or changes any ledger.
   */
  async function conversationView({ workspaceId, ownerId } = {}) {
    const wsId = normalizeWorkspaceId(workspaceId);
    if (!wsId) return fail('workspace-unavailable');
    const owner = normalizeOwnerId(ownerId);
    if (!owner) return fail('owner-required');
    const read = await readCMoodConversationLedger(cMoodConversationPath(absoluteDataRoot, wsId), wsId);
    if (read.status === 'missing') {
      return {
        ok: true, workspaceId: wsId, ownerId: owner, revision: 0, updatedAt: null,
        defaultSharing: 'shared', exceptions: [], disabledSessionIds: [], sharedSessionIds: [],
      };
    }
    if (read.status !== 'ok') {
      return fail('conversation-exception-unavailable', {
        detail: read.status, ...(read.issues ? { issues: read.issues } : {}),
      });
    }
    const exceptions = read.value.exceptions
      .filter((entry) => entry.owner_id === owner)
      .map((entry) => ({
        channel_key: entry.channel_key,
        session_id: entry.channel_key.slice(wsId.length + 1),
        owner_id: entry.owner_id,
        sharing: entry.sharing,
        disabled: entry.sharing === 'disabled',
        updated_at: entry.updated_at,
        updated_by: entry.updated_by,
      }));
    return {
      ok: true, workspaceId: wsId, ownerId: owner,
      revision: read.value.revision, updatedAt: read.value.updated_at ?? null,
      defaultSharing: 'shared', exceptions,
      disabledSessionIds: exceptions.filter((entry) => entry.disabled).map((entry) => entry.session_id),
      sharedSessionIds: exceptions.filter((entry) => !entry.disabled).map((entry) => entry.session_id),
    };
  }

  /**
   * Owner management switch for one (workspace, conversation, fish) entry.
   * `disabled:false` restores sharing without copying or deleting any C record.
   * The switch is keyed by the channel and fish only, not by channelRevision:
   * rebinding to another fish does not inherit it, rebinding back restores it.
   */
  async function setConversationSharing({ workspaceId, ownerId, sessionId, disabled, confirm } = {}) {
    const wsId = normalizeWorkspaceId(workspaceId);
    if (!wsId) return fail('workspace-unavailable');
    const owner = normalizeOwnerId(ownerId);
    if (!owner) return fail('owner-required');
    if (typeof sessionId !== 'string' || sessionId.trim().length === 0) return fail('session-id-required');
    if (typeof disabled !== 'boolean') return fail('invalid-input', { issues: ['disabled must be a boolean'] });
    if (confirm !== true) return fail('confirm-required');
    const channelKey = cMoodConversationChannelKey(wsId, sessionId);
    const sharing = disabled ? 'disabled' : 'shared';
    const at = msToIso(now());
    const committed = await commitCMoodConversation({
      dataRoot: absoluteDataRoot, workspaceId: wsId, now,
      mutate(current) {
        if (!current) {
          if (sharing === 'shared') return { ok: true, unchanged: true };
          return {
            ok: true,
            value: {
              schema_version: C_MOOD_CONVERSATION_SCHEMA_VERSION,
              kind: C_MOOD_CONVERSATION_KIND,
              revision: 1,
              exceptions: [{
                channel_key: channelKey, owner_id: owner, sharing,
                updated_at: at, updated_by: 'owner',
              }],
              updated_at: at,
            },
          };
        }
        const next = cloneJson(current);
        const index = next.exceptions.findIndex((entry) => entry.channel_key === channelKey && entry.owner_id === owner);
        if (index >= 0) {
          if (next.exceptions[index].sharing === sharing) return { ok: true, unchanged: true };
          next.exceptions[index] = { ...next.exceptions[index], sharing, updated_at: at, updated_by: 'owner' };
        } else {
          if (sharing === 'shared') return { ok: true, unchanged: true };
          next.exceptions.push({ channel_key: channelKey, owner_id: owner, sharing, updated_at: at, updated_by: 'owner' });
        }
        next.revision = (current.revision ?? 0) + 1;
        next.updated_at = at;
        return { ok: true, value: next };
      },
    });
    if (!committed.ok) return committed;
    return {
      ok: true, workspaceId: wsId, ownerId: owner, sessionId, channelKey,
      sharing, disabled: sharing === 'disabled',
      changed: committed.unchanged !== true,
      revision: committed.value?.revision ?? 0,
    };
  }

  // -----------------------------------------------------------------------
  // 4.20 W1: legacy workspace-level C Agent ledger (c-agent-state.json).
  //
  // Only the old workspace-level Agent ledger is handled here. The shared user
  // ledger (c-user-mood.json) is never read or written by these methods, and
  // a per-fish Agents ledger is only ever created by an explicit whole-book
  // claim (or removed again by its guarded undo). The legacy file is kept.
  // -----------------------------------------------------------------------
  function cLegacyStatusCode(read) {
    if (!read) return 'c-mood-unavailable';
    if (read.status === 'unreadable') return 'ledger-unreadable';
    if (read.status === 'workspace-mismatch') return 'workspace-mismatch';
    if (read.status === 'incompatible-version') return 'incompatible-version';
    if (read.status === 'invalid-json') return 'invalid-json';
    if (read.status === 'invalid-ledger') return 'ledger-invalid';
    if (read.status === 'missing') return 'legacy-agent-missing';
    return 'c-mood-unavailable';
  }
  function cLegacyFieldMapping() {
    const fm = (status, note) => ({ status, note });
    return {
      schema_version: fm('preserved', 'C 账本 schema 原值保留'),
      kind: fm('preserved', 'C Agent 账本类型保留'),
      subject: fm('preserved', 'subject: agent 保留'),
      workspace: fm('preserved', '工作区绑定保留'),
      settings: fm('preserved', '原设置保留'),
      epoch: fm('preserved', '原 epoch 保留'),
      epoch_started_at: fm('preserved', '原 epoch 起始时间保留'),
      events: fm('preserved', '原事件、旧 ID 与时间保留'),
      enabled: fm('preserved', '原启用状态保留'),
      owner: fm('converted', '复制文件新增 owner:{kind:"individual", id:目标鱼} 绑定'),
      legacyAdoption: fm('metadata-only', '只在复制文件上的认领批次元数据，用于撤销校验；原件不含此字段'),
      createdAt: fm('missing', 'C 旧账本没有创建时间字段，不编造'),
      origin: fm('missing', 'C 账本没有该字段，不编造'),
      ts: fm('missing', 'C 账本没有该字段，不编造'),
      who: fm('missing', 'C 账本没有人物字段，不编造'),
      weight: fm('missing', 'C 账本没有该字段，不编造'),
      heat: fm('missing', 'C 账本没有该字段，不编造'),
      boosts: fm('missing', 'C 账本没有该字段，不编造'),
      emotion: fm('missing', 'C 账本没有该字段，不编造'),
      pinned: fm('missing', 'C 账本没有该字段，不编造'),
      userLedger: fm('missing', 'c-user-mood.json 用户共享账本不参与认领：本服务不读取、不复制、不改写'),
    };
  }
  function cLegacyEventTimes(value) {
    const events = Array.isArray(value?.events) ? value.events : [];
    const times = [];
    for (const event of events) {
      for (const field of [event?.occurred_at, event?.recorded_at, event?.updated_at]) {
        const ms = typeof field === 'string' ? Date.parse(field) : NaN;
        if (Number.isFinite(ms)) times.push(ms);
      }
    }
    return {
      createdAt: times.length > 0 ? msToIso(Math.min(...times)) : null,
      updatedAt: times.length > 0 ? msToIso(Math.max(...times)) : null,
      earliestField: times.length > 0 ? 'events[].occurred_at' : null,
    };
  }
  async function cLegacyOwnerLedgers(wsId) {
    const base = cMoodLedgerPaths(absoluteDataRoot, { id: wsId }, null).dir;
    let entries;
    try { entries = await fsp.readdir(path.join(base, 'agents'), { withFileTypes: true }); }
    catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { ok: true, owners: [] };
      return fail('agents-unreadable');
    }
    const owners = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !C_MOOD_OWNER_ID.test(entry.name)) continue;
      const agentPath = cMoodLedgerPaths(absoluteDataRoot, { id: wsId }, entry.name).agent;
      const read = await readCMoodLedger(agentPath, 'agent', null, entry.name);
      if (read.status === 'missing') continue;
      owners.push({ ownerId: entry.name, read, broken: read.status !== 'ok' });
    }
    return { ok: true, owners };
  }
  async function legacyAgentView({ workspaceId } = {}) {
    const wsId = normalizeWorkspaceId(workspaceId);
    if (!wsId) return fail('workspace-unavailable');
    const paths = cMoodLedgerPaths(absoluteDataRoot, { id: wsId }, null);
    const legacy = await readCMoodLedger(paths.legacyAgent, 'agent', null, null);
    if (legacy.status === 'missing') return fail('legacy-agent-missing');
    if (legacy.status !== 'ok') return fail(cLegacyStatusCode(legacy), legacy.issues ? { issues: legacy.issues } : {});
    const value = legacy.value;
    if (!isRecord(value.workspace) || value.workspace.id !== wsId) return fail('workspace-mismatch');
    const events = Array.isArray(value.events) ? value.events : [];
    const times = cLegacyEventTimes(value);
    const record = cloneJson(value);
    const unit = {
      id: wsId,
      title: 'C 旧 Agent 账本',
      summary: `${events.length} 条事件 · epoch ${value.epoch ?? '?'} · ${value.enabled ? '已启用' : '未启用'}`,
      oldTime: { field: times.earliestField ?? 'events[].occurred_at', value: times.createdAt },
      createdAt: times.createdAt, updatedAt: times.updatedAt,
      eventCount: events.length, epoch: value.epoch ?? null, enabled: value.enabled === true,
      record,
    };
    const base = {
      ok: true, workspaceId: wsId, unit,
      title: unit.title, summary: unit.summary, oldTime: unit.oldTime,
      createdAt: times.createdAt, updatedAt: times.updatedAt,
      fieldMapping: cLegacyFieldMapping(),
    };
    const owners = await cLegacyOwnerLedgers(wsId);
    if (!owners.ok) return owners;
    if (owners.owners.some((row) => row.broken)) {
      return { ...base, claimable: false, reason: 'owner-ledger-invalid', expected: { revision: legacy.revision, digest: legacy.revision } };
    }
    const adopted = owners.owners.find((row) => isRecord(row.read.value.legacyAdoption)
      && row.read.value.legacyAdoption.sourceWorkspaceId === wsId);
    if (adopted) {
      return {
        ...base, claimable: false, reason: 'already-owned', ownerId: adopted.ownerId,
        expected: { revision: adopted.read.revision, digest: adopted.read.revision },
        adopted: true,
      };
    }
    if (owners.owners.length > 0) {
      return {
        ...base, claimable: false, reason: 'already-owned', ownerId: owners.owners[0].ownerId,
        expected: { revision: owners.owners[0].read.revision, digest: owners.owners[0].read.revision },
        existingOwnerLedgers: owners.owners.map((row) => row.ownerId),
      };
    }
    return {
      ...base, claimable: true, reason: null, ownerId: null,
      expected: { revision: legacy.revision, digest: legacy.revision },
    };
  }
  async function claimLegacyAgent({ workspaceId, ownerId, expected, actor = 'owner', batchId = null } = {}) {
    const wsId = normalizeWorkspaceId(workspaceId);
    if (!wsId) return fail('workspace-unavailable');
    const owner = normalizeOwnerId(ownerId);
    if (!owner) return fail('owner-required');
    if (!isRecord(expected) || typeof expected.revision !== 'string' || !expected.revision) return fail('expected-required');
    const actorText = typeof actor === 'string' && actor.trim() ? actor.trim().slice(0, 64) : 'owner';
    const batch = typeof batchId === 'string' && batchId.trim() ? batchId.trim().slice(0, 200) : null;
    const paths = cMoodLedgerPaths(absoluteDataRoot, { id: wsId }, owner);
    const legacy = await readCMoodLedger(paths.legacyAgent, 'agent', null, null);
    if (legacy.status === 'missing') return fail('legacy-agent-missing');
    if (legacy.status !== 'ok') return fail(cLegacyStatusCode(legacy), legacy.issues ? { issues: legacy.issues } : {});
    const value = legacy.value;
    if (!isRecord(value.workspace) || value.workspace.id !== wsId) return fail('workspace-mismatch');
    if (legacy.revision !== expected.revision) return fail('record-changed', { current: { revision: legacy.revision } });
    const owners = await cLegacyOwnerLedgers(wsId);
    if (!owners.ok) return owners;
    if (owners.owners.length > 0) {
      return fail('already-owned', { ownerId: owners.owners[0].ownerId });
    }
    const targetPath = paths.agent;
    const workspace = { id: wsId, root: value.workspace.root };
    const copy = {
      ...cloneJson(value),
      owner: { kind: 'individual', id: owner },
      legacyAdoption: {
        sourceWorkspaceId: wsId, sourceRevision: legacy.revision,
        adoptedAt: msToIso(now()), adoptedBy: actorText, ...(batch ? { batchId: batch } : {}),
      },
    };
    const check = validateAgentLedger(copy, workspace, owner);
    if (!check.ok) return fail('ledger-invalid', { issues: check.issues });
    const committed = await commitCMoodLedger({
      filePath: targetPath, kind: 'agent', workspace, expectedRevision: null, ownerId: owner, now,
      mutate: () => ({ ok: true, value: copy }),
    });
    if (!committed.ok) {
      if (committed.code === 'revision-conflict') return fail('target-exists');
      return fail(committed.code ?? 'c-claim-write-failed', { detail: committed });
    }
    return {
      ok: true, workspaceId: wsId, ownerId: owner,
      after: { revision: committed.revision, digest: committed.revision },
      legacyRevision: legacy.revision, preserved: true, batchId: batch, actor: actorText,
    };
  }
  async function undoClaimLegacyAgent({ workspaceId, ownerId, expected, actor = 'owner', batchId = null } = {}) {
    const wsId = normalizeWorkspaceId(workspaceId);
    if (!wsId) return fail('workspace-unavailable');
    const owner = normalizeOwnerId(ownerId);
    if (!owner) return fail('owner-required');
    if (!isRecord(expected) || typeof expected.revision !== 'string' || !expected.revision) return fail('expected-required');
    const batch = typeof batchId === 'string' && batchId.trim() ? batchId.trim().slice(0, 200) : null;
    const targetPath = cMoodLedgerPaths(absoluteDataRoot, { id: wsId }, owner).agent;
    if (typeof withCMoodLock !== 'function') return fail('lock-unavailable');
    return await withCMoodLock(targetPath, async (canonical) => {
      const read = await readCMoodLedger(canonical, 'agent', null, owner);
      if (read.status === 'missing') return fail('already-undone');
      if (read.status !== 'ok') return fail('edited-after-claim', { detail: cLegacyStatusCode(read) });
      if (!isRecord(read.value.workspace) || read.value.workspace.id !== wsId
        || !isRecord(read.value.owner) || read.value.owner.id !== owner) return fail('owner-changed');
      if (read.revision !== expected.revision) return fail('edited-after-claim');
      const adoption = isRecord(read.value.legacyAdoption) ? read.value.legacyAdoption : null;
      if (!adoption || adoption.sourceWorkspaceId !== wsId) return fail('ownership-not-from-claim');
      if (batch && adoption.batchId !== batch) return fail('ownership-not-from-claim');
      let backups = [];
      try {
        backups = (await fsp.readdir(path.dirname(canonical)))
          .filter((name) => name.startsWith(`${path.basename(canonical)}.bak-`));
      } catch (error) {
        if (error?.code !== 'ENOENT') return fail('edited-after-claim');
      }
      if (backups.length > 0) return fail('edited-after-claim');
      try { await fsp.unlink(canonical); }
      catch (error) {
        if (error?.code !== 'ENOENT') return fail('undo-delete-failed', { detail: error?.code ?? 'UNKNOWN' });
      }
      try {
        const remaining = await fsp.readdir(path.dirname(canonical));
        if (remaining.length === 0) await fsp.rmdir(path.dirname(canonical)).catch(() => {});
      } catch { /* the empty owner directory is cosmetic */ }
      return { ok: true, workspaceId: wsId, ownerId: null, targetRemoved: true, legacyPreserved: true, actor: actorTextOf(actor) };
    }, { lockTimeoutMs: 5000 });
  }
  function actorTextOf(actor) {
    return typeof actor === 'string' && actor.trim() ? actor.trim().slice(0, 64) : 'owner';
  }

  return {
    view,
    agentStateView,
    listBackups,
    previewAction,
    describePlan,
    cancelPlan,
    applyPlanFromDashboard,
    applyPlanFromDocumentMode,
    applyPlanAfterHostApproval,
    recordAgentEvent,
    conversationView,
    setConversationSharing,
    legacyAgentView,
    claimLegacyAgent,
    undoClaimLegacyAgent,
  };
}
