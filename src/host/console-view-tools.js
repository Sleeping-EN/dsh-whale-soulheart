/**
 * 4.15 fish-side display proposal tool.
 *
 * The caller's own Host session is the only identity used to locate its
 * workspace/fish. The Agent cannot pass a workspace or enumerate the console
 * directory. The service also refuses a viewId belonging to another fish.
 * Proposals touch only label/avatar/color/emoji, require owner confirmation by
 * default, and cannot alter targets, hidden/order/home, layouts, identity,
 * prompts, permissions, tasks or other fish.
 */
import { fishIdForWorkspace } from './console-view-service.js';

const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
function text(value) { return [{ type: 'text', text: JSON.stringify(value, null, 2) }]; }
function failure(code, extra = {}) { return { ok: false, code, ...extra }; }

export function createSoulheartConsoleViewTools({ consoleViews, moodWorkspaces }) {
  const definitions = [
    {
      name: 'soulheart_propose_view_display',
    description: 'Propose a display-only change to YOUR OWN fish identity label or avatar/color/emoji in the owner console. This never changes another fish, real identity, target workspace/session, view order/visibility/layout, system prompt, permissions, tasks or business data. By default the proposal waits for owner confirmation; an explicit owner pre-authorization for the named own display fields may apply it immediately. Only fields label, color, avatar and emoji are accepted. Optional viewId must identify a view of your own fish; provide it only when the owner conversation has made that own view clear. The workspace is derived by the Host from the current session. DSH registry UUIDs and Soulheart internal ws_... ids are different identifiers and neither is a tool argument; never ask the owner to type either one.',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          viewId: { type: 'string' },
          fields: {
            type: 'object', additionalProperties: false,
            properties: {
              label: { type: 'string' },
              color: { type: 'string', enum: ['blue', 'teal', 'violet', 'amber', 'rose', 'slate', 'green'] },
              avatar: { type: 'string', enum: ['whale', 'shell', 'star', 'bubble', 'spark', 'wave'] },
              emoji: { type: 'string' },
            },
          },
        },
        required: ['fields'],
      },
      output: { schema: RESULT_SCHEMA, render: (_args, value) => text(value) },
      execute: async (args, exec) => {
        try {
          if (!consoleViews) return failure('console-view-unavailable');
          const session = exec?.agent?.session;
          if (!session || typeof session.id !== 'string' || !session.id) return failure('session-identity-required');
          if (!moodWorkspaces || typeof moodWorkspaces.forSession !== 'function') return failure('workspace-unavailable');
          const workspace = await moodWorkspaces.forSession(session);
          if (!workspace?.id) return failure('workspace-unavailable');
          const input = args && typeof args === 'object' ? args : {};
          const result = await consoleViews.proposeDisplay({
            fishId: fishIdForWorkspace(workspace.id),
            ...(typeof input.viewId === 'string' && input.viewId ? { viewId: input.viewId } : {}),
            fields: input.fields && typeof input.fields === 'object' ? input.fields : {},
          });
          if (!result?.ok) return result;
          return {
            ...result,
            ownFishOnly: true,
            agentCannotConfirm: true,
            cannotChangeOtherFish: true,
            cannotChangeIdentityPromptPermissionsOrTarget: true,
          };
        } catch { return failure('internal-error'); }
      },
    },
  ];
  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => { for (const dispose of disposers.reverse()) { try { dispose(); } catch { /* best effort */ } } };
    },
  };
}
