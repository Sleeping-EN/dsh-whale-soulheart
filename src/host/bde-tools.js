/**
 * 4.13 Agent-facing B/D/E surfaces.
 *
 * Agents may list compact D plan metadata and leave pending proposals for D
 * and E. They cannot accept their own proposals, confirm, apply, undo, delete,
 * execute a plan, start learning, send a reminder, or supply a tenant/scope.
 */
import { PROPOSABLE_ACTIONS } from '../core/day-plan.js';

const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
function textResult(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}
function renderResult(_args, value) { return textResult(value); }
function failure(code, extra = {}) { return { ok: false, code, ...extra }; }
function clean(value, max = 4000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function isRecord(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function withoutClientAuthority(value) {
  if (!isRecord(value)) return {};
  const blocked = new Set([
    'workspaceId', 'sessionId', 'contextAudience', 'scope', 'confirm', 'confirmedBy',
    'approvedBy', 'actor', 'actorKind', 'decidedBy', 'owner', 'ownerId', 'ownerReview',
    'decision',
  ]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !blocked.has(key)));
}

export function createSoulheartBdeTools({
  dayPlan, dateOccasion, moodWorkspaces, resolveOwner = null, requireOwner = false,
}) {
  async function scopeFor(exec) {
    const session = exec?.agent?.session;
    if (!session || typeof session.id !== 'string' || !session.id) return failure('session-identity-required');
    if (!moodWorkspaces || typeof moodWorkspaces.forSession !== 'function') return failure('workspace-unavailable');
    try {
      const workspace = await moodWorkspaces.forSession(session);
      if (!workspace?.id) return failure('workspace-unavailable');
      const scope = { workspaceId: workspace.id, sessionId: session.id, contextAudience: 'owner' };
      if (typeof resolveOwner === 'function') {
        let resolved;
        try { resolved = await resolveOwner({ workspaceId: workspace.id, sessionId: session.id }); }
        catch { resolved = null; }
        if (!resolved || resolved.ok !== true) {
          return failure(typeof resolved?.code === 'string' && resolved.code ? resolved.code : 'owner-unresolved');
        }
        if (typeof resolved.individualId !== 'string' || !resolved.individualId.trim()) {
          return failure('owner-required');
        }
        scope.ownerId = resolved.individualId.trim();
      } else if (requireOwner === true) {
        return failure('owner-resolver-unavailable');
      }
      return { ok: true, scope, sessionId: session.id };
    } catch { return failure('workspace-unavailable'); }
  }
  const safe = (work) => async (args, exec) => {
    try { return await work(args && typeof args === 'object' ? args : {}, exec ?? {}); }
    catch { return failure('internal-error'); }
  };
  const definitions = [
    {
      name: 'soulheart_dayplan_list',
      shortDescription: 'List compact plan metadata for the current workspace',
      description: 'Read compact D plan metadata (id, subject, title, kind, date, status, tags, progress text) and pending proposal references for the CURRENT DSH workspace. It does not return private notes, J note content, life details or raw files, and never changes state. Use this only to locate a plan or object before leaving a pending proposal for the owner.',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          date: { type: 'string', description: 'Optional YYYY-MM-DD day.' },
          from: { type: 'string' }, to: { type: 'string' },
          subject: { type: 'string', enum: ['user', 'agent', 'joint'] },
          status: { type: 'string', enum: ['active', 'paused', 'completed', 'cancelled', 'archived'] },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        if (!dayPlan) return failure('day-plan-unavailable');
        const checked = await scopeFor(exec); if (!checked.ok) return checked;
        const options = {};
        for (const key of ['date', 'from', 'to', 'subject', 'status']) {
          if (typeof args[key] === 'string' && args[key].trim()) options[key] = args[key].trim();
        }
        const result = await dayPlan.view(checked.scope, options);
        if (!result?.ok) return result ?? failure('day-plan-view-failed');
        return {
          ok: true,
          plans: (result.plans ?? []).map((plan) => ({
            planId: plan.planId, subject: plan.subject, title: plan.title, kind: plan.kind,
            date: plan.date, endDate: plan.endDate ?? null, timeZone: plan.timeZone,
            time: plan.time ?? null, status: plan.status, tags: [...(plan.tags ?? [])],
            progressText: plan.progress?.text ?? null, revision: plan.revision ?? null,
          })),
          pendingProposals: (result.proposals ?? []).filter((proposal) => proposal.status === 'pending-owner')
            .map((proposal) => ({
              proposalId: proposal.proposalId, action: proposal.action,
              targetPlanId: proposal.targetPlanId ?? null, rationale: proposal.rationale ?? null,
              proposedBy: proposal.proposedBy ?? null,
            })),
          legacy: { owner: result.legacy?.owner ?? 'unknown', readOnly: true,
            todayPlanPresent: Boolean(result.legacy?.today_plan), pendingCount: result.legacy?.pending?.length ?? 0 },
          capabilities: { applied: false, writes: false, execution: false },
        };
      }),
    },
    {
      name: 'soulheart_dayplan_propose',
      shortDescription: 'Leave a pending D plan proposal for the owner',
      description: 'Leave a PENDING owner-confirmed D proposal in the CURRENT DSH workspace. Supported actions mirror the D service’s owner-confirmable plan proposals: create-plan, edit-plan, pause-plan, resume-plan, reschedule-plan, cancel-plan, restore-plan, archive-plan, progress-plan, link-j and link-life. This never creates or edits a plan, never confirms itself, never grants execution or scheduling permission, and never starts learning or a timer. The owner must accept or reject it in the D panel. Do not include workspace, confirmation, approver or actor fields; scope is derived from Host.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: [...PROPOSABLE_ACTIONS],
          },
          planId: { type: 'string' },
          input: { type: 'object', additionalProperties: true },
          rationale: { type: 'string' },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        if (!dayPlan) return failure('day-plan-unavailable');
        const checked = await scopeFor(exec); if (!checked.ok) return checked;
        const payload = withoutClientAuthority(args.input);
        if (typeof args.planId === 'string' && args.planId.trim()) payload.planId = args.planId.trim();
        if (typeof args.rationale === 'string' && args.rationale.trim()) {
          payload.rationale = clean(args.rationale, 1000);
        }
        const result = await dayPlan.proposePlan(checked.scope, checked.sessionId, {
          action: args.action, input: payload,
        });
        return result?.ok
          ? { ...result, ownerActionRequired: true, applied: false, agentCannotConfirm: true }
          : result;
      }),
    },
    {
      name: 'soulheart_anniversary_propose',
      shortDescription: 'Leave an E anniversary candidate for the owner',
      description: 'Leave a PENDING E anniversary/date candidate for the CURRENT DSH workspace. This only stores a candidate with the Agent/session provenance; it does not create an active anniversary, does not submit a G reminder, and cannot confirm itself. The owner decides in the E panel. A source note/provenance may be included, but no hidden title or local draft may be revealed. Do not include workspace, confirmation, owner or actor fields; scope is derived from Host.',
      parameters: {
        type: 'object', additionalProperties: false,
        required: ['title', 'subject', 'startDate', 'startTimeZone', 'rule'],
        properties: {
          title: { type: 'string' },
          note: { type: 'string' },
          subject: { type: 'string', enum: ['user', 'agent', 'joint', 'third-party'] },
          startDate: { type: 'string', description: 'Original start/natural date YYYY-MM-DD; never infer from install date or model version.' },
          startTimeZone: { type: 'string', description: 'IANA time zone for the event.' },
          startTime: { type: 'string' },
          calendar: { type: 'string', enum: ['gregory'] },
          rule: { type: 'object', additionalProperties: true },
          reminder: { type: 'object', additionalProperties: true },
          hidden: { type: 'boolean' },
          silent: { type: 'boolean' },
          provenance: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        if (!dateOccasion) return failure('date-occasion-unavailable');
        const checked = await scopeFor(exec); if (!checked.ok) return checked;
        const input = withoutClientAuthority(args);
        const result = await dateOccasion.proposeEvent(checked.scope, checked.sessionId, input);
        return result?.ok
          ? { ...result, ownerActionRequired: true, applied: false, agentCannotConfirm: true }
          : result;
      }),
    },
  ];
  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => { for (const dispose of disposers.reverse()) { try { dispose(); } catch { /* cleanup best-effort */ } } };
    },
  };
}

export default { createSoulheartBdeTools };
