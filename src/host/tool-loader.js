/**
 * Permanent `soulheart_load_tools` definition for the per-Agent lazy registry.
 *
 * The Host registers this one loader like any other tool. The 71 original
 * Soulheart tool definitions live in SoulheartLazyToolRegistry instead. Loading
 * only changes the calling Agent's visibility. It never grants permission or
 * authorization, never executes another tool, and never bypasses Host or
 * Soulheart gates. No state is persisted and no task is created.
 */

export const LOADER_TOOL_NAME = 'soulheart_load_tools';
export const LOADER_TOOL_ACTIONS = Object.freeze(['list', 'load', 'unload', 'reset']);

export const LOADER_PERMISSION_BOUNDARY = 'Loading only changes this exact Agent\'s tool visibility. '
  + 'It does not grant permission or authorization, does not execute any tool, and does not bypass '
  + 'Host tool restrictions (tools.restrict), approvals, or Soulheart preview/confirm/apply gates. '
  + 'Loaded state is held in memory for that Agent only, is never persisted, and creates no task.';

export const LOADER_TOOL_DESCRIPTION = 'List, load, unload, or reset Soulheart tool definitions for the '
  + 'calling Agent. list shows groups and tools; load/unload accept names or a group; reset clears this '
  + 'Agent\'s loaded set. ' + LOADER_PERMISSION_BOUNDARY;

export const LOADER_GUIDANCE_TEXT = `${LOADER_TOOL_NAME} provides Soulheart\'s on-demand tools. `
  + 'Call list first, then load names or a group. It changes only the calling Agent\'s visibility of '
  + 'registered Soulheart tools; it does not grant permission or authorization, execute any tool, '
  + 'bypass Host restrictions (tools.restrict) or approvals, or satisfy Soulheart\'s '
  + 'preview/confirm/apply gates. Loaded names stay in memory for that exact Agent and are not '
  + 'persisted; no task is created.';

const RESULT_SCHEMA = { type: 'object', additionalProperties: true };

export const LOADER_TOOL_PARAMETERS = Object.freeze({
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: [...LOADER_TOOL_ACTIONS],
      description: 'list shows groups and loaded state; load/unload accept names or group; reset clears this Agent\'s loaded set.',
    },
    names: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exact registered tool names from list. For load/unload only; mutually exclusive with group.',
    },
    group: {
      type: 'string',
      description: 'A group name from list, e.g. setup, mood, h-memory, j-knowledge. For list/load/unload; mutually exclusive with names for load/unload.',
    },
  },
  required: ['action'],
  additionalProperties: false,
});

function renderResult(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }];
}

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function summary(description, limit = 160) {
  const text = String(description ?? '').trim().split('\n', 1)[0].replace(/\s+/g, ' ');
  return text.length <= limit ? text : `${text.slice(0, limit - 3)}...`;
}

function normaliseInput(args) {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) return null;
  return args;
}

function resolveSelector(registry, input) {
  const hasNames = Object.prototype.hasOwnProperty.call(input, 'names');
  const hasGroup = Object.prototype.hasOwnProperty.call(input, 'group');
  if (hasNames && hasGroup) {
    return { error: failure('ambiguous-selector', { message: 'Provide either names or group, not both.' }) };
  }
  if (hasNames) {
    if (!Array.isArray(input.names) || input.names.some((name) => typeof name !== 'string' || name.length === 0)) {
      return { error: failure('invalid-names', { message: 'names must be a non-empty array of registered tool names.' }) };
    }
    if (input.names.length === 0) {
      return { error: failure('selector-required', { message: 'Provide at least one name or a group.' }) };
    }
    const names = [...new Set(input.names)];
    const unknown = names.filter((name) => registry.get(name, undefined) === undefined);
    if (unknown.length > 0) {
      return { error: failure('unknown-tool', { unknown, message: 'Only currently registered Soulheart tool names are accepted.' }) };
    }
    return { names, group: null };
  }
  if (hasGroup) {
    if (typeof input.group !== 'string' || input.group.length === 0) {
      return { error: failure('invalid-group', { message: 'group must be a non-empty group name from list.' }) };
    }
    const group = registry.groupCatalog().find((entry) => entry.group === input.group);
    if (!group) {
      return { error: failure('unknown-group', { group: input.group, groups: registry.groupNames() }) };
    }
    return { names: group.tools.map((tool) => tool.name), group: input.group };
  }
  return { error: failure('selector-required', { message: 'Provide names or group.' }) };
}

async function runLoader(registry, args, exec) {
  const agent = exec?.agent;
  if (agent === undefined || agent === null || (typeof agent !== 'object' && typeof agent !== 'function')) {
    return failure('agent-required', {
      message: `${LOADER_TOOL_NAME} requires exec.agent because loading changes only that Agent's tool visibility.`,
    });
  }
  const input = normaliseInput(args);
  if (input === null) {
    return failure('invalid-arguments', { message: 'Arguments must be an object with an action.' });
  }
  const rawAction = input.action === undefined ? 'list' : input.action;
  if (typeof rawAction !== 'string') {
    return failure('invalid-action', { actions: LOADER_TOOL_ACTIONS });
  }
  const action = rawAction.trim().toLowerCase();

  if (action === 'list') {
    if (Object.prototype.hasOwnProperty.call(input, 'names')) {
      return failure('invalid-selector', { message: 'list accepts only an optional group filter.' });
    }
    let groups = registry.groupCatalog(agent);
    if (input.group !== undefined) {
      if (typeof input.group !== 'string' || input.group.length === 0) {
        return failure('invalid-group', { message: 'group must be a non-empty group name from list.' });
      }
      groups = groups.filter((entry) => entry.group === input.group);
      if (groups.length === 0) {
        return failure('unknown-group', { group: input.group, groups: registry.groupNames() });
      }
    }
    const shown = groups.map((entry) => ({
      group: entry.group,
      tools: entry.tools.map((tool) => ({
        name: tool.name,
        description: summary(tool.description),
        loaded: tool.loaded,
      })),
    }));
    return {
      ok: true,
      action: 'list',
      loaded: registry.loadedNames(agent),
      groupCount: shown.length,
      toolCount: shown.reduce((count, entry) => count + entry.tools.length, 0),
      groups: shown,
      permissionBoundary: LOADER_PERMISSION_BOUNDARY,
    };
  }

  if (action === 'load') {
    const selector = resolveSelector(registry, input);
    if (selector.error) return selector.error;
    const before = registry.loadedNames(agent);
    const already = new Set(before);
    const added = selector.names.filter((name) => !already.has(name));
    registry.set(agent, [...before, ...added]);
    return {
      ok: true,
      action: 'load',
      loaded: registry.loadedNames(agent),
      added,
      alreadyLoaded: selector.names.filter((name) => already.has(name)),
      ...selector.group === null ? {} : { group: selector.group },
    };
  }

  if (action === 'unload') {
    const selector = resolveSelector(registry, input);
    if (selector.error) return selector.error;
    const before = registry.loadedNames(agent);
    const removing = new Set(selector.names);
    const removed = before.filter((name) => removing.has(name));
    registry.set(agent, before.filter((name) => !removing.has(name)));
    return {
      ok: true,
      action: 'unload',
      loaded: registry.loadedNames(agent),
      removed,
      notLoaded: selector.names.filter((name) => !before.includes(name)),
      ...selector.group === null ? {} : { group: selector.group },
    };
  }

  if (action === 'reset') {
    if (Object.prototype.hasOwnProperty.call(input, 'names') || Object.prototype.hasOwnProperty.call(input, 'group')) {
      return failure('invalid-selector', { message: 'reset clears this Agent\'s loaded set and accepts no names or group.' });
    }
    const removed = registry.loadedNames(agent);
    registry.set(agent, []);
    return { ok: true, action: 'reset', loaded: [], removed };
  }

  return failure('unknown-action', { action: rawAction, actions: LOADER_TOOL_ACTIONS });
}

/**
 * Build the permanent loader definition. The caller registers it with the
 * Host's normal tool service; it must not be added to the lazy registry.
 * @param {import('./lazy-tool-registry.js').SoulheartLazyToolRegistry} registry
 */
export function createSoulheartToolLoader(registry) {
  if (!registry || typeof registry.get !== 'function' || typeof registry.getAll !== 'function'
    || typeof registry.set !== 'function' || typeof registry.loadedNames !== 'function'
    || typeof registry.groupCatalog !== 'function' || typeof registry.groupNames !== 'function') {
    throw new TypeError('createSoulheartToolLoader requires a SoulheartLazyToolRegistry-like registry');
  }
  return {
    name: LOADER_TOOL_NAME,
    description: LOADER_TOOL_DESCRIPTION,
    parameters: LOADER_TOOL_PARAMETERS,
    output: { schema: RESULT_SCHEMA, render: renderResult },
    guidance: {
      section: `tool:${LOADER_TOOL_NAME}`,
      order: 'MCP_SERVERS',
      text: LOADER_GUIDANCE_TEXT,
    },
    async execute(args, exec) {
      try {
        return await runLoader(registry, args, exec);
      } catch (error) {
        return failure('loader-failed', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}
