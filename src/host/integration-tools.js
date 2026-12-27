/**
 * 4.12 Agent-facing proposal surface.
 *
 * The Agent may express a preference, explain why, offer alternatives and
 * leave a pending proposal for the owner. It cannot confirm, apply, undo,
 * revoke, export, stop a module or supply a workspace/confirmation token.
 */
const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
function textResult(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}
function renderResult(_args, value) { return textResult(value); }
function failure(code, extra = {}) { return { ok: false, code, ...extra }; }
function clean(value, max = 4000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }

export function createSoulheartIntegrationTools({ integration, moodWorkspaces }) {
  async function scopeFor(exec) {
    const session = exec?.agent?.session;
    if (!session || typeof session.id !== 'string' || !session.id) return failure('session-identity-required');
    if (!moodWorkspaces || typeof moodWorkspaces.forSession !== 'function') return failure('workspace-unavailable');
    try {
      const workspace = await moodWorkspaces.forSession(session);
      if (!workspace?.id) return failure('workspace-unavailable');
      return { ok: true, workspaceId: workspace.id, sessionId: session.id, contextAudience: 'owner' };
    } catch { return failure('workspace-unavailable'); }
  }
  const safe = (work) => async (args, exec) => {
    try { return await work(args && typeof args === 'object' ? args : {}, exec ?? {}); }
    catch { return failure('internal-error'); }
  };
  const definitions = [
    {
      name: 'soulheart_propose_integration',
      description: 'Leave a PENDING, owner-confirmed proposal for the current Host workspace. Use this to express a preference, explain a rationale, or offer up to three textual alternatives. Supported structured items are one A routine update (sleepAt, wakeAt, timeZone) and/or one I expression preference (text, scope). It never writes module state, grants permission, confirms, or changes an existing authorization; the owner must accept or reject it in the Guide panel and can revoke any capability directly without Agent consent.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['title', 'items'],
        properties: {
          title: { type: 'string' },
          rationale: { type: 'string' },
          agentPreference: { type: 'string' },
          alternatives: { type: 'array', maxItems: 3, items: { type: 'string' } },
          items: {
            type: 'array', minItems: 1, maxItems: 2,
            items: {
              type: 'object', additionalProperties: false, required: ['type'],
              properties: {
                type: { type: 'string', enum: ['routine.update', 'persona.preference'] },
                sleepAt: { type: 'string' }, wakeAt: { type: 'string' }, timeZone: { type: 'string' },
                text: { type: 'string' }, scope: { type: 'string', enum: ['global', 'work'] },
              },
            },
          },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        if (!integration) return failure('integration-unavailable');
        const scope = await scopeFor(exec); if (!scope.ok) return scope;
        const result = await integration.agentPropose({
          title: clean(args.title, 160), rationale: clean(args.rationale, 2000),
          agentPreference: clean(args.agentPreference, 2000),
          alternatives: Array.isArray(args.alternatives) ? args.alternatives.map((entry) => clean(entry, 1000)).filter(Boolean) : [],
          items: args.items,
        }, scope);
        return result?.ok ? { ...result, ownerActionRequired: true, authorized: false, applied: false, agentCannotConfirm: true } : result;
      }),
    },
    {
      name: 'soulheart_withdraw_integration_proposal',
      description: 'Withdraw one of YOUR OWN pending 4.12 Guide proposals in the current Host workspace. It never confirms, applies or undoes any module write and cannot withdraw an owner-accepted plan.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['planId'],
        properties: { planId: { type: 'string' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        if (!integration) return failure('integration-unavailable');
        const scope = await scopeFor(exec); if (!scope.ok) return scope;
        return await integration.agentWithdraw(args.planId, scope);
      }),
    },
  ];
  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => { for (const dispose of disposers.reverse()) { try { dispose(); } catch {} } };
    },
  };
}

export default { createSoulheartIntegrationTools };
