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
import { APPROVAL_GRANT } from './setup-plan-service.js';
import { makeWorkspaceIdentity } from './c-mood-workspace.js';
import {
  C_MOOD_OWNER_ID,
  cMoodLedgerPaths,
  readCMoodLedger,
  commitCMoodLedger,
  listCMoodBackups,
  readCMoodBackup,
} from './c-mood-store.js';
import {
  C_DIMENSIONS,
  cloneJson,
  defaultAgentSettings,
  deriveAgentState,
  emptyAgentLedger,
  isRecord,
  validateAgentEvent,
  validateAgentSettings,
  validateUserMoodState,
} from '../core/c-mood.js';

export const C_MOOD_PLAN_TTL_MS = 10 * 60 * 1000;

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
    return { status: 'owner-required', exists: false, revision: null };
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
      else agentView = viewAgent(await readAgent(ws, ownerId), ws);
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
  async function agentStateView(workspace, ownerId = null) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    if (ownerMode && !normalizeOwnerId(ownerId)) return fail('owner-required');
    const agentRead = await readAgent(ws, ownerId);
    return {
      ok: true,
      workspace: { id: ws.id, root: ws.root, ...(ws.title ? { title: ws.title } : {}) },
      ...(ownerMode ? { ownerId: normalizeOwnerId(ownerId) } : {}),
      agent: viewAgent(agentRead, ws),
    };
  }

  async function listBackups(workspace, ownerId = null) {
    const ws = normalizeForCall(workspace);
    if (!ws) return fail('workspace-unavailable');
    const userPath = userPathsOf(ws);
    if (ownerMode && !normalizeOwnerId(ownerId)) {
      return { ok: true, workspaceId: ws.id, ownerId: null, ownerRequired: true, user: await listCMoodBackups(userPath.user), agent: [] };
    }
    const p = pathsOf(ws, ownerId);
    return {
      ok: true, workspaceId: ws.id,
      ...(ownerMode ? { ownerId: normalizeOwnerId(ownerId), ownerRequired: false } : {}),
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
    const userPath = userPathsOf(ws).user;
    const agentPaths = agentPlan ? pathsOf(ws, planOwner) : null;
    if (agentPlan && !agentPaths) return fail('owner-required');
    const ownerForCommit = ownerMode && agentPlan ? planOwner : null;
    const finalView = () => view(ws, { ownerId: planOwner });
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
    return { ok: true, event: eventView(event), revision: result.revision, backupPath: result.backupPath, view: await view(ws, { ownerId }) };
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
  };
}
