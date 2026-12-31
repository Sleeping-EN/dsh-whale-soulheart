/**
 * Native DSH tools for C mood. No tool accepts a confirmation boolean or a
 * workspace path from the model. Preview returns no dashboard token here;
 * apply/undo/purge ask the Host approval service for a one-shot grant.
 */
import { askApproval } from './agent-tools.js';
import { approvalFailure } from './approval-recovery.js';

const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
const EMPTY_PARAMETERS = { type: 'object', properties: {}, additionalProperties: false };

function text(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

function renderResult(_args, value) { return text(value); }

function result(code, extra = {}) { return { ok: false, code, ...extra }; }

const USER_ACTIONS = Object.freeze({
  add: 'user-add', correct: 'user-correct', undo: 'user-undo', delete: 'user-delete', purge: 'user-purge',
});
const AGENT_ACTIONS = Object.freeze({
  enable: 'agent-enable', disable: 'agent-disable', settings: 'agent-settings',
  reset: 'agent-reset', 'void-event': 'agent-event-void', 'restore-event': 'agent-event-restore',
});
const RESTORE_ACTIONS = Object.freeze({ user: 'user-restore-backup', agent: 'agent-restore-backup' });

export function createSoulheartMoodTools({ ctx, moodService, moodWorkspaces, resolveOwner = null }) {
  function safe(work) {
    return async (args, exec) => {
      try { return await work(args && typeof args === 'object' ? args : {}, exec ?? {}); }
      catch { return result('internal-error'); }
    };
  }

  async function workspaceFor(exec) {
    const session = exec?.agent?.session;
    if (!session) return null;
    return await moodWorkspaces.forSession(session);
  }

  async function ownerFor(exec, workspace) {
    if (typeof resolveOwner !== 'function') return { ok: true, ownerId: null, bindingRevision: null };
    const sessionId = typeof exec?.agent?.session?.id === 'string' ? exec.agent.session.id : '';
    if (!sessionId) return result('session-identity-required');
    try {
      const resolved = await resolveOwner({ workspaceId: workspace?.id, sessionId });
      if (!resolved?.ok) return result(resolved?.code ?? 'owner-unresolved');
      return {
        ok: true,
        ownerId: typeof resolved.individualId === 'string' && resolved.individualId ? resolved.individualId : null,
        bindingRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
      };
    } catch { return result('owner-unresolved'); }
  }

  function contextFor(exec, owner = {}) {
    const sessionId = exec?.agent?.session?.id;
    return {
      entry: 'conversation', actor: 'agent', ...(typeof sessionId === 'string' ? { sessionId } : {}),
      ...(owner.ownerId ? { ownerId: owner.ownerId } : {}),
      ...(Number.isInteger(owner.bindingRevision) ? { bindingRevision: owner.bindingRevision } : {}),
    };
  }

  function approvablePlan(plan) {
    if (!plan) return 'plan-not-found';
    if (plan.action === 'user-purge') return 'separate-confirmation-required';
    return null;
  }

  async function approvedApply(args, exec, { purge = false } = {}) {
    const planId = args.planId;
    if (typeof planId !== 'string' || planId.length === 0) return result('plan-not-found');
    const workspace = await workspaceFor(exec);
    if (!workspace) return result('workspace-unavailable');
    const owner = await ownerFor(exec, workspace);
    const described = moodService.describePlan(planId);
    if (!described.ok) return described;
    const plan = described.plan;
    if (workspace.id !== plan.workspaceId) return result('workspace-mismatch');
    if (plan.action.startsWith('agent-') && !owner.ok) return owner;
    if (typeof resolveOwner === 'function' && plan.action.startsWith('agent-') && !owner.ownerId) return result('owner-required');
    if (purge) {
      if (plan.action !== 'user-purge') return result('not-a-purge-plan');
    } else if (approvablePlan(plan)) return result(approvablePlan(plan));
    const approval = await askApproval(
      ctx, exec, purge ? 'soulheart_mood_purge_apply' : 'soulheart_mood_apply',
      `Soulheart C mood: ${plan.summary}`,
      {
        en: purge ? 'Permanently delete this Soulheart user mood record? It cannot be undone.' : `Apply this Soulheart C mood change? ${plan.summary}`,
        zh: purge ? '永久删除这条 Soulheart 用户自述记录吗？删除后不可撤销。' : `应用这条 Soulheart C 心情变更吗？${plan.summary}`,
      },
    );
        const denied = approvalFailure(purge ? 'soulheart_mood_purge_apply' : 'soulheart_mood_apply', approval, planId);
        if (denied) return denied;
    // Re-resolve after the asynchronous Host approval. A rebind/revoke during
    // the prompt must not apply as the old fish or return the old fish's view.
    const freshOwner = await ownerFor(exec, workspace);
    if (plan.action.startsWith('agent-')) {
      if (!freshOwner.ok) return freshOwner;
      if (typeof resolveOwner === 'function' && !freshOwner.ownerId) return result('owner-required');
    }
    return await moodService.applyPlanAfterHostApproval(planId, {
      workspace, approvalOutcome: approval.outcome, hardDelete: purge,
      ownerId: freshOwner.ok ? (freshOwner.ownerId ?? null) : null,
      bindingRevision: freshOwner.ok ? (freshOwner.bindingRevision ?? null) : null,
    });
  }

  const definitions = [
    {
      name: 'soulheart_mood_view',
      description: 'Read the C mood ledgers for the current DSH workspace only: user self-report records and the independently simulated Agent state, with its explainable event contributions. Read-only; never changes files. Deleted entries are marked; legacy rhythm.json mood is not a new-ledger record.',
      parameters: EMPTY_PARAMETERS,
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (_args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        const ownerId = owner.ok ? owner.ownerId : null;
        const sessionId = typeof exec?.agent?.session?.id === 'string' && exec.agent.session.id ? exec.agent.session.id : null;
        const conversation = sessionId ? { sessionId } : {};
        const view = await moodService.view(workspace, { ownerId, ...conversation });
        if (!view.ok) return view;
        const backups = await moodService.listBackups(workspace, ownerId, conversation);
        if (ownerId) {
          const after = await ownerFor(exec, workspace);
          if (!after.ok || after.ownerId !== ownerId || after.bindingRevision !== (owner.ok ? owner.bindingRevision : null)) {
            return result('owner-changed');
          }
        }
        return { ok: true, view, backups };
      }),
    },
    {
      name: 'soulheart_mood_user_preview',
      description: 'Preview an explicit user self-report change in the C user ledger. add/correct require occurred_date, time_zone, text (and correct needs recordId); occurred_time and reason are optional. undo/delete/purge need recordId. Does not write. Returns a short-lived planId; apply separately with host approval. Never infer a mood from tone, and never write observation/inference as self_report. purge previews permanent deletion of the record and all its revisions.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: Object.keys(USER_ACTIONS) },
          recordId: { type: 'string' },
          occurred_date: { type: 'string', description: 'Local calendar date YYYY-MM-DD the user meant.' },
          occurred_time: { type: 'string', description: 'Optional local time HH:mm; omit when unknown.' },
          time_zone: { type: 'string', description: 'Explicit IANA time zone, e.g. Asia/Shanghai.' },
          text: { type: 'string', description: 'The user’s own words (or their directly supplied text); do not paraphrase as a new claim.' },
          reason: { type: 'string', description: 'Optional reason only if the user explicitly gave one.' },
          targetRevision: { type: 'integer', minimum: 1 },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        const action = USER_ACTIONS[args.action];
        if (!action) return result('invalid-action');
        const input = { ...args };
        delete input.action;
        return await moodService.previewAction(workspace, action, input, contextFor(exec, owner.ok ? owner : {}));
      }),
    },
    {
      name: 'soulheart_mood_agent_preview',
      description: 'Preview Agent-owned mood settings/control in the current workspace: enable, disable, settings (baseline/impactScale/halfLifeMinutes), reset, void-event, or restore-event. Does not write; apply separately with host approval. Does not accept user mood data or let the model fabricate user confirmation.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: Object.keys(AGENT_ACTIONS) },
          eventId: { type: 'string' },
          targetRevision: { type: 'integer', minimum: 1 },
          baseline: {
            type: 'object', additionalProperties: false,
            description: 'Optional replacement baseline for the three bounded Agent dimensions (0..100).',
            properties: { valence: { type: 'number' }, energy: { type: 'number' }, tension: { type: 'number' } },
          },
          impactScale: { type: 'number', minimum: 0, maximum: 3 },
          halfLifeMinutes: { type: 'number', minimum: 1, maximum: 10080 },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        if (!owner.ok) return owner;
        if (typeof resolveOwner === 'function' && !owner.ownerId) return result('owner-required');
        const action = AGENT_ACTIONS[args.action];
        if (!action) return result('invalid-action');
        const input = { ...args };
        delete input.action;
        return await moodService.previewAction(workspace, action, input, contextFor(exec, owner));
      }),
    },
    {
      name: 'soulheart_mood_apply',
      description: 'Apply a pending Soulheart C mood preview. The Host shows the user an approval prompt; this tool cannot confirm itself. It rechecks the captured revision under the ledger lock. Permanently deleting a user record is NOT allowed through this tool: preview user-purge then use soulheart_mood_purge_apply.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => approvedApply(args, exec)),
    },
    {
      name: 'soulheart_mood_purge_apply',
      description: 'Permanently delete a user self-report record and all its revisions after a separate Host approval prompt. This is irreversible; it is not the reversible delete. Automatic backups and previously exported copies may still contain the record; it is not a secure disk wipe.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => approvedApply(args, exec, { purge: true })),
    },
    {
      name: 'soulheart_mood_cancel',
      description: 'Discard a pending Soulheart C mood preview in the current workspace. No files are written; cannot affect another workspace.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        return moodService.cancelPlan(args.planId, workspace, owner.ok ? owner.ownerId : null);
      }),
    },
    {
      name: 'soulheart_mood_record_agent_event',
      description: 'Record one Agent-own appraisal event after the user has explicitly enabled Agent dynamic mood in this workspace. This records only the Agent’s own simulated state input (summary, own appraisal, bounded impact vector); it never accepts user mood records, user quotes, heartbeat/dream/memory text as emotional input. The host sets time, source and session from the trusted execution context.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['summary', 'appraisal', 'impact'],
        properties: {
          summary: { type: 'string', description: 'What happened for the Agent, brief; this is its own experience, not a transcription of a user state.' },
          appraisal: { type: 'string', description: 'The Agent’s own appraisal of that experience.' },
          impact: {
            type: 'object', additionalProperties: false,
            required: ['valence', 'energy', 'tension'],
            properties: {
              valence: { type: 'number', minimum: -100, maximum: 100 },
              energy: { type: 'number', minimum: -100, maximum: 100 },
              tension: { type: 'number', minimum: -100, maximum: 100 },
            },
          },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        if (!owner.ok) return owner;
        if (typeof resolveOwner === 'function' && !owner.ownerId) return result('owner-required');
        return await moodService.recordAgentEvent(workspace, {
          summary: args.summary, appraisal: args.appraisal, impact: args.impact,
        }, contextFor(exec, owner));
      }),
    },
    {
      name: 'soulheart_mood_restore_preview',
      description: 'Preview restoring one C ledger (user or agent) from an automatic backup in the current workspace. Read-only until separately approved. Does not inspect or restore the legacy rhythm.json.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['subject', 'backupName'],
        properties: {
          subject: { type: 'string', enum: ['user', 'agent'] },
          backupName: { type: 'string' },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const workspace = await workspaceFor(exec);
        if (!workspace) return result('workspace-unavailable');
        const owner = await ownerFor(exec, workspace);
        if (!owner.ok && args.subject === 'agent') return owner;
        const action = RESTORE_ACTIONS[args.subject];
        if (!action) return result('invalid-action');
        return await moodService.previewAction(workspace, action, { backupName: args.backupName }, contextFor(exec, owner.ok ? owner : {}));
      }),
    },
  ];

  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => {
        for (const dispose of disposers.reverse()) {
          try { dispose(); } catch {}
        }
      };
    },
  };
}
