/**
 * Per-Agent lazy visibility registry for the 71 existing Soulheart tools.
 *
 * The object implements the part of the Host ToolRegistry contract that
 * `ctx.tools.include(registry)` consumes: `get(name, scope)` and
 * `getAll(scope)`. `scope === undefined` returns every registered tool so
 * catalogs and legacy calls without an Agent keep working. Any defined scope
 * (normally the exact Agent object) sees only names installed by `set()`.
 *
 * Visibility is held in memory in a WeakMap and is never persisted. Registering
 * a definition returns an idempotent disposer. Visibility names remain stored
 * when a definition is disposed; `get`/`getAll` only expose currently
 * registered definitions, and a later definition with the same name becomes
 * visible again (matching the Host per-Agent registry behavior).
 */

export const UNGROUPED_TOOL_GROUP = 'other';

// Groups intentionally follow the existing tool-name prefixes. The few tools
// whose leading word is "propose" are matched by exact name. All 71 tools
// shipped with Soulheart 4.16.0 resolve to one of these groups; future tools
// fall back to "other" instead of being dropped from the catalog.
const GROUP_RULES = Object.freeze([
  {
    group: 'setup',
    matches: (name) => name === 'soulheart_readiness'
      || /^soulheart_(setup|schedule|daily|routine|heartbeat)_/.test(name),
  },
  { group: 'mood', matches: (name) => /^soulheart_mood_/.test(name) },
  { group: 'persona', matches: (name) => /^soulheart_persona_/.test(name) },
  { group: 'diary', matches: (name) => /^soulheart_diary_/.test(name) },
  { group: 'h-memory', matches: (name) => /^soulheart_h_memory_/.test(name) },
  { group: 'j-knowledge', matches: (name) => /^soulheart_j_/.test(name) },
  { group: 'life', matches: (name) => /^soulheart_life_/.test(name) },
  { group: 'continuity', matches: (name) => /^soulheart_continuity_/.test(name) },
  {
    group: 'integration',
    matches: (name) => name === 'soulheart_propose_integration'
      || name === 'soulheart_withdraw_integration_proposal',
  },
  { group: 'console', matches: (name) => name === 'soulheart_propose_view_display' },
  { group: 'bde', matches: (name) => /^soulheart_(dayplan|anniversary)_/.test(name) },
  { group: 'authorization', matches: (name) => /^soulheart_authorization_/.test(name) },
  { group: 'health', matches: (name) => name === 'soulheart_entry_health' },
]);

/** Group names in deterministic catalog order. */
export const SOULHEART_LAZY_TOOL_GROUPS = Object.freeze(GROUP_RULES.map((rule) => rule.group));

/** Resolve the loader group for a registered tool name. */
export function groupForToolName(name) {
  if (typeof name !== 'string' || name.length === 0) return UNGROUPED_TOOL_GROUP;
  for (const rule of GROUP_RULES) {
    if (rule.matches(name)) return rule.group;
  }
  return UNGROUPED_TOOL_GROUP;
}

function isScopeKey(value) {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function descriptionOf(definition) {
  return typeof definition?.description === 'string' ? definition.description : '';
}

/**
 * A Host ToolRegistry-like registry with per-Agent visibility.
 * Implements `Pick<ToolRegistry, 'get' | 'getAll'>` plus lazy controls.
 */
export class SoulheartLazyToolRegistry {
  #tools = new Map();

  /** Agent object -> Set<name>. Weak keys let disposed Agents be collected. */
  #visible = new WeakMap();

  /**
   * Register one tool definition and return its idempotent disposer.
   * @param {{ name: string }} definition - existing Soulheart tool definition.
   * @returns {() => void} disposer.
   */
  register(definition) {
    if (!definition || typeof definition !== 'object'
      || typeof definition.name !== 'string' || definition.name.length === 0) {
      throw new TypeError('SoulheartLazyToolRegistry.register requires a tool definition with a non-empty name');
    }
    if (this.#tools.has(definition.name)) {
      throw new Error(`SoulheartLazyToolRegistry already has a tool named "${definition.name}"`);
    }
    this.#tools.set(definition.name, definition);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.#tools.get(definition.name) === definition) this.#tools.delete(definition.name);
    };
  }

  #isVisible(scope, name) {
    if (!isScopeKey(scope)) return false;
    return this.#visible.get(scope)?.has(name) === true;
  }

  /**
   * Resolve one currently registered tool. With no scope every tool resolves;
   * with a scope only names visible to that exact Agent resolve.
   * @param {string} name
   * @param {object|undefined} scope
   */
  get(name, scope) {
    if (typeof name !== 'string') return undefined;
    if (scope !== undefined && !this.#isVisible(scope, name)) return undefined;
    return this.#tools.get(name);
  }

  /**
   * List currently registered tools. With no scope every tool is returned;
   * with a defined scope only that exact Agent's visible set is returned.
   * @param {object|undefined} scope
   */
  getAll(scope) {
    const definitions = [...this.#tools.values()];
    if (scope === undefined) return definitions;
    if (!isScopeKey(scope)) return [];
    const names = this.#visible.get(scope);
    if (!names) return [];
    return definitions.filter((definition) => names.has(definition.name));
  }

  /**
   * Install the complete visible name set for one exact Agent. Other Agents,
   * including descendants, are untouched. Every name must be registered now.
   * @param {object} agent
   * @param {string[]} names
   */
  set(agent, names) {
    if (!isScopeKey(agent)) {
      throw new TypeError('SoulheartLazyToolRegistry.set requires an Agent object as its scope key');
    }
    if (!Array.isArray(names)) {
      throw new TypeError('SoulheartLazyToolRegistry.set requires an array of registered tool names');
    }
    const selection = new Set();
    for (const name of names) {
      if (typeof name !== 'string' || name.length === 0) {
        throw new TypeError('SoulheartLazyToolRegistry.set accepts only non-empty tool names');
      }
      if (!this.#tools.has(name)) {
        throw new Error(`SoulheartLazyToolRegistry cannot show unregistered tool "${name}" to an Agent`);
      }
      selection.add(name);
    }
    this.#visible.set(agent, selection);
  }

  /**
   * Names currently visible to a scope, in registration order. No scope means
   * every registered tool (the catalog / legacy no-Agent view).
   * @param {object|undefined} scope
   */
  loadedNames(scope) {
    if (scope === undefined) return [...this.#tools.keys()];
    const names = isScopeKey(scope) ? this.#visible.get(scope) : undefined;
    if (!names) return [];
    return [...this.#tools.keys()].filter((name) => names.has(name));
  }

  /**
   * Flat catalog of currently registered tools with group and loaded state.
   * @param {object|undefined} scope
   */
  listCatalog(scope) {
    const loaded = new Set(this.loadedNames(scope));
    return [...this.#tools.values()].map((definition) => ({
      name: definition.name,
      group: groupForToolName(definition.name),
      description: descriptionOf(definition),
      loaded: loaded.has(definition.name),
    }));
  }

  /**
   * Catalog grouped by `groupForToolName`, in first-registration order.
   * @param {object|undefined} scope
   */
  groupCatalog(scope) {
    const loaded = new Set(this.loadedNames(scope));
    const groups = new Map();
    for (const definition of this.#tools.values()) {
      const group = groupForToolName(definition.name);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({
        name: definition.name,
        description: descriptionOf(definition),
        loaded: loaded.has(definition.name),
      });
    }
    return [...groups.entries()].map(([group, tools]) => ({ group, tools }));
  }

  /** Group names that currently contain at least one registered tool. */
  groupNames() {
    return this.groupCatalog().map((entry) => entry.group);
  }

  /**
   * Registered names in one group, in registration order. Unknown groups
   * return an empty array.
   * @param {string} group
   */
  namesInGroup(group) {
    return this.groupCatalog().find((entry) => entry.group === group)?.tools.map((tool) => tool.name) ?? [];
  }
}
