/**
 * 4.10 Agent-side reverse wish: a persisted PENDING policy proposal only.
 * It cannot enable a policy, grant permissions, call G/F/J or approve itself.
 * The owner decides in the Life panel (modify / approve / reject / defer).
 */
const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
function text(value) { return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]; }
function renderResult(_args, value) { return text(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }

export function createSoulheartLifeTools({ autonomousLife, moodWorkspaces }) {
  const definitions = [];
  async function scopeFor(exec) {
    const session = exec?.agent?.session;
    if (!session || typeof session.id !== 'string' || !session.id) return fail('session-identity-required');
    if (!moodWorkspaces || typeof moodWorkspaces.forSession !== 'function') return fail('workspace-unavailable');
    const workspace = await moodWorkspaces.forSession(session);
    if (!workspace?.id) return fail('workspace-unavailable');
    return { ok: true, workspaceId: workspace.id, sessionId: session.id, contextAudience: 'owner' };
  }
  definitions.push({
    name: 'soulheart_life_wish_propose',
    description: 'Propose a change to the owner’s 4.10 autonomous-life rule for the CURRENT DSH workspace/session as a PENDING proposal. This is a proposal write, not authorization: it never enables activity, changes C/A/F/G/H/I/J, starts a timer, runs learning, or sends a message. The owner must modify/approve/reject/defer in the Life panel. Scope is derived from Host; no workspace/path argument. DSH registry UUIDs and Soulheart internal ws_... workspace ids are different identifiers, and neither is a tool argument; never ask the owner to hand-type either one for this tool.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['reason'],
      properties: {
        reason: { type: 'string', description: 'Short user-facing reason for the proposed change.' },
        preset: { type: 'string', enum: ['manual', 'quiet-companion', 'explore'] },
        policy: { type: 'object', additionalProperties: true },
      },
    },
    output: { schema: RESULT_SCHEMA, render: renderResult },
    execute: async (args, exec) => {
      try {
        if (!autonomousLife) return fail('life-service-unavailable');
        if (!args || typeof args !== 'object' || typeof args.reason !== 'string' || !args.reason.trim()) return fail('life-wish-reason-required');
        const scope = await scopeFor(exec ?? {}); if (!scope.ok) return scope;
        const result = await autonomousLife.proposeWish(scope, {
          policy: args.policy, preset: args.preset, source: 'agent', reason: args.reason.trim().slice(0, 500),
        });
        return result?.ok ? { ...result, ownerActionRequired: true, authorized: false } : result;
      } catch { return fail('internal-error'); }
    },
  });
  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => { for (const dispose of disposers.reverse()) { try { dispose(); } catch {} } };
    },
  };
}
