import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SoulheartLazyToolRegistry,
  SOULHEART_LAZY_TOOL_GROUPS,
  UNGROUPED_TOOL_GROUP,
  groupForToolName,
} from '../src/host/lazy-tool-registry.js';
import {
  LOADER_TOOL_NAME,
  LOADER_TOOL_ACTIONS,
  LOADER_TOOL_PARAMETERS,
  createSoulheartToolLoader,
} from '../src/host/tool-loader.js';

const HOST_DIR = path.resolve(import.meta.dirname, '..', 'src', 'host');

function sourceToolNames() {
  const files = fs.readdirSync(HOST_DIR).filter((file) => file.endsWith('-tools.js')).sort();
  const names = [];
  for (const file of files) {
    const source = fs.readFileSync(path.join(HOST_DIR, file), 'utf8');
    for (const match of source.matchAll(/name:\s*'(soulheart_[a-z0-9_]+)'/g)) names.push(match[1]);
  }
  return names;
}

function definition(name, description = `Synthetic tool ${name}.`) {
  return {
    name,
    description,
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    execute: async () => ({ ok: true }),
  };
}

function makeRegistry(names = sourceToolNames()) {
  const registry = new SoulheartLazyToolRegistry();
  for (const name of names) registry.register(definition(name));
  return registry;
}

test('all 75 Soulheart tool names are grouped by the helper mapping', () => {
  const names = sourceToolNames();
  assert.equal(names.length, 75);
  assert.equal(new Set(names).size, 75, 'source names are unique');

  const counts = {};
  for (const name of names) {
    const group = groupForToolName(name);
    assert.notEqual(group, UNGROUPED_TOOL_GROUP, `${name} must have a known group`);
    assert.ok(SOULHEART_LAZY_TOOL_GROUPS.includes(group), `${name} group ${group} is declared`);
    counts[group] = (counts[group] ?? 0) + 1;
  }
  assert.deepEqual(counts, {
    setup: 31,
    mood: 8,
    persona: 5,
    diary: 4,
    'h-memory': 5,
    'j-knowledge': 5,
    life: 1,
    continuity: 6,
    integration: 2,
    console: 1,
    bde: 3,
    authorization: 3,
    health: 1,
  });
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), 75);
  assert.deepEqual([...SOULHEART_LAZY_TOOL_GROUPS].sort(), Object.keys(counts).sort());
  assert.equal(groupForToolName('soulheart_future_tool'), UNGROUPED_TOOL_GROUP, 'future tools fall back to other');
});

test('registry is empty for an Agent by default, unscoped calls list everything, and set is exact-Agent isolated', () => {
  const registry = new SoulheartLazyToolRegistry();
  const a = definition('a', 'Tool a');
  const b = definition('b', 'Tool b');
  const c = definition('c', 'Tool c');
  registry.register(a);
  registry.register(b);
  registry.register(c);

  const agentA = { id: 'agent-a' };
  const agentB = { id: 'agent-b' };
  const child = { id: 'agent-a-child', parent: agentA };

  assert.deepEqual(registry.getAll(agentA), [], 'no visibility is installed by default');
  assert.equal(registry.get('a', agentA), undefined);
  assert.deepEqual(registry.getAll(), [a, b, c], 'undefined scope sees the full catalog');
  assert.deepEqual(registry.getAll(null), [], 'a defined non-Agent scope is strictly filtered');
  assert.equal(registry.get('a'), a, 'undefined scope resolves')
  assert.deepEqual(registry.listCatalog().map((entry) => entry.loaded), [true, true, true]);

  registry.set(agentA, ['a', 'c']);
  assert.deepEqual(registry.getAll(agentA), [a, c]);
  assert.equal(registry.get('a', agentA), a);
  assert.equal(registry.get('b', agentA), undefined);
  assert.deepEqual(registry.loadedNames(agentA), ['a', 'c']);
  assert.deepEqual(registry.getAll(agentB), [], 'another Agent is untouched');
  assert.deepEqual(registry.getAll(child), [], 'a descendant-like Agent object is untouched');
  assert.deepEqual(registry.getAll(), [a, b, c], 'Agent scoping never hides the unscoped catalog');

  registry.set(agentB, ['b']);
  assert.deepEqual(registry.getAll(agentB), [b]);
  assert.deepEqual(registry.getAll(agentA), [a, c]);
  assert.deepEqual(registry.getAll(child), []);

  assert.throws(() => registry.set(agentA, ['a', 'missing']), /unregistered tool "missing"/);
  assert.deepEqual(registry.getAll(agentA), [a, c], 'a rejected set leaves the previous set in place');
  assert.throws(() => registry.set(null, ['a']), /Agent object/);
  assert.throws(() => registry.set(agentA, 'a'), /array/);
  assert.deepEqual(registry.getAll(agentA), [a, c]);

  registry.set(agentA, []);
  assert.deepEqual(registry.getAll(agentA), []);
  assert.deepEqual(registry.getAll(agentB), [b], 'clearing one Agent does not affect another');
});

test('register returns an idempotent disposer and duplicates are rejected', () => {
  const registry = new SoulheartLazyToolRegistry();
  const tool = definition('tool-x');
  const dispose = registry.register(tool);
  assert.throws(() => registry.register(definition('tool-x')), /already has a tool/);
  assert.equal(registry.get('tool-x'), tool);

  const agent = {};
  registry.set(agent, ['tool-x']);
  assert.deepEqual(registry.getAll(agent), [tool]);
  dispose();
  assert.equal(registry.get('tool-x'), undefined);
  assert.deepEqual(registry.getAll(), []);
  assert.deepEqual(registry.getAll(agent), [], 'disposed definitions are not exposed');
  assert.doesNotThrow(dispose, 'disposal is idempotent');

  const replacement = definition('tool-x', 'Replacement');
  registry.register(replacement);
  assert.deepEqual(registry.getAll(agent), [replacement], 'a re-registered name keeps the Agent selection');
  assert.throws(() => registry.register({}), /non-empty name/);
});

test('listCatalog and group helpers expose group membership without changing visibility', () => {
  const registry = new SoulheartLazyToolRegistry();
  registry.register(definition('soulheart_mood_view', 'Read the mood view.'));
  registry.register(definition('soulheart_diary_view', 'Read the diary.'));
  registry.register(definition('soulheart_unknown_future', 'Future.'));
  assert.deepEqual(registry.listCatalog().map(({ name, group, loaded }) => ({ name, group, loaded })), [
    { name: 'soulheart_mood_view', group: 'mood', loaded: true },
    { name: 'soulheart_diary_view', group: 'diary', loaded: true },
    { name: 'soulheart_unknown_future', group: 'other', loaded: true },
  ]);
  assert.deepEqual(registry.groupCatalog().map(({ group, tools }) => ({
    group,
    tools: tools.map((tool) => tool.name),
  })), [
    { group: 'mood', tools: ['soulheart_mood_view'] },
    { group: 'diary', tools: ['soulheart_diary_view'] },
    { group: 'other', tools: ['soulheart_unknown_future'] },
  ]);
  assert.deepEqual(registry.groupNames(), ['mood', 'diary', 'other']);
  assert.deepEqual(registry.namesInGroup('mood'), ['soulheart_mood_view']);
  assert.deepEqual(registry.namesInGroup('missing'), []);

  const agent = {};
  registry.set(agent, ['soulheart_diary_view']);
  assert.deepEqual(registry.listCatalog(agent).map(({ name, loaded }) => ({ name, loaded })), [
    { name: 'soulheart_mood_view', loaded: false },
    { name: 'soulheart_diary_view', loaded: true },
    { name: 'soulheart_unknown_future', loaded: false },
  ]);
  assert.deepEqual(registry.getAll(agent).map((tool) => tool.name), ['soulheart_diary_view']);
});

test('the registry satisfies the include-adapter Pick<ToolRegistry, get|getAll> call shape', () => {
  const registry = new SoulheartLazyToolRegistry();
  const first = definition('soulheart_persona_view');
  const second = definition('soulheart_diary_view');
  registry.register(first);
  registry.register(second);

  let included = [];
  const hostTools = {
    include(candidate) {
      assert.equal(typeof candidate.get, 'function');
      assert.equal(typeof candidate.getAll, 'function');
      included.push(candidate);
      return () => { included = included.filter((entry) => entry !== candidate); };
    },
    get(name, scope) {
      for (const candidate of [...included].reverse()) {
        const found = candidate.get(name, scope);
        if (found !== undefined) return found;
      }
      return undefined;
    },
    getAll(scope) {
      return included.flatMap((candidate) => candidate.getAll(scope));
    },
  };

  const dispose = hostTools.include(registry);
  assert.deepEqual(hostTools.getAll(), [first, second], 'unscoped include view is the full catalog');
  const agent = {};
  assert.deepEqual(hostTools.getAll(agent), [], 'unscoped registry does not leak into an Agent');
  registry.set(agent, ['soulheart_persona_view']);
  assert.deepEqual(hostTools.getAll(agent), [first]);
  assert.equal(hostTools.get('soulheart_persona_view', agent), first);
  assert.equal(hostTools.get('soulheart_diary_view', agent), undefined);
  assert.equal(hostTools.get('soulheart_diary_view'), second, 'no-Agent lookup still resolves');
  assert.deepEqual(hostTools.getAll({}), []);
  dispose();
  assert.deepEqual(hostTools.getAll(), [], 'include disposer removes the adapter');
});

test('loader requires exec.agent, validates actions/selectors, and lists grouped catalog with summaries', async () => {
  const registry = makeRegistry();
  const tool = createSoulheartToolLoader(registry);
  const agent = { id: 'agent-a' };

  assert.equal(tool.name, LOADER_TOOL_NAME);
  assert.equal(registry.get(LOADER_TOOL_NAME), undefined, 'the loader is not stored in the lazy registry');
  assert.equal(registry.get(LOADER_TOOL_NAME, undefined), undefined);
  assert.deepEqual(tool.parameters.required, ['action']);
  assert.deepEqual(tool.parameters.properties.action.enum, [...LOADER_TOOL_ACTIONS]);
  assert.equal(tool.parameters.additionalProperties, false);
  assert.equal(tool.guidance.section, `tool:${LOADER_TOOL_NAME}`);
  assert.equal(tool.guidance.order, 'MCP_SERVERS');

  for (const args of [{ action: 'list' }, { action: 'load', names: ['soulheart_persona_view'] }, {}]) {
    const missing = await tool.execute(args, {});
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'agent-required');
    assert.match(missing.message, /exec\.agent/);
  }
  const noExec = await tool.execute({ action: 'list' }, undefined);
  assert.equal(noExec.code, 'agent-required');
  const primitiveAgent = await tool.execute({ action: 'list' }, { agent: 'agent-id' });
  assert.equal(primitiveAgent.code, 'agent-required');

  const list = await tool.execute({ action: 'list' }, { agent });
  assert.equal(list.ok, true);
  assert.equal(list.action, 'list');
  assert.equal(list.toolCount, 75);
  assert.equal(list.groupCount, 13);
  assert.deepEqual(list.loaded, []);
  assert.equal(list.groups.reduce((count, group) => count + group.tools.length, 0), 75);
  assert.deepEqual(list.groups.map((group) => group.group).sort(), [...SOULHEART_LAZY_TOOL_GROUPS].sort());
  assert.equal(list.groups.every((group) => group.tools.every((entry) => entry.loaded === false)), true);
  assert.equal(list.groups.every((group) => group.tools.every((entry) => entry.description.length <= 160)), true);

  const filtered = await tool.execute({ action: 'list', group: 'diary' }, { agent });
  assert.equal(filtered.groupCount, 1);
  assert.equal(filtered.toolCount, 4);
  assert.equal(filtered.groups[0].group, 'diary');

  assert.equal((await tool.execute({ action: 'nope' }, { agent })).code, 'unknown-action');
  assert.equal((await tool.execute({ action: 'list', names: [] }, { agent })).code, 'invalid-selector');
  assert.equal((await tool.execute({ action: 'list', group: 'nope' }, { agent })).code, 'unknown-group');
  assert.equal((await tool.execute({ action: 'load' }, { agent })).code, 'selector-required');
  assert.equal((await tool.execute({ action: 'load', names: ['missing'] }, { agent })).code, 'unknown-tool');
  assert.equal((await tool.execute({ action: 'load', group: 'nope' }, { agent })).code, 'unknown-group');
  assert.equal((await tool.execute({ action: 'load', names: ['soulheart_persona_view'], group: 'mood' }, { agent })).code,
    'ambiguous-selector');
  assert.equal((await tool.execute({ action: 'reset', names: ['soulheart_persona_view'] }, { agent })).code,
    'invalid-selector');

  const disposedLoaderAttempt = await tool.execute({ action: 'load', names: [LOADER_TOOL_NAME] }, { agent });
  assert.equal(disposedLoaderAttempt.code, 'unknown-tool');
});

test('loader loads/unloads by names or group, resets only the calling Agent, and rejects disposed names', async () => {
  const registry = makeRegistry();
  const tool = createSoulheartToolLoader(registry);
  const agent = { id: 'agent-a' };
  const other = { id: 'agent-b' };
  const child = { id: 'agent-a-child' };

  const loadNames = await tool.execute({
    action: 'load',
    names: ['soulheart_h_memory_search', 'soulheart_persona_view'],
  }, { agent });
  assert.equal(loadNames.ok, true);
  assert.deepEqual(loadNames.added, ['soulheart_h_memory_search', 'soulheart_persona_view']);
  assert.deepEqual(loadNames.loaded, ['soulheart_h_memory_search', 'soulheart_persona_view']);
  assert.deepEqual(registry.getAll(agent).map((entry) => entry.name), ['soulheart_h_memory_search', 'soulheart_persona_view']);
  assert.deepEqual(registry.getAll(other), []);
  assert.deepEqual(registry.getAll(child), []);

  const again = await tool.execute({ action: 'load', names: ['soulheart_h_memory_search'] }, { agent });
  assert.equal(again.ok, true);
  assert.deepEqual(again.added, []);
  assert.deepEqual(again.alreadyLoaded, ['soulheart_h_memory_search']);

  const loadGroup = await tool.execute({ action: 'load', group: 'mood' }, { agent });
  assert.equal(loadGroup.ok, true);
  assert.equal(loadGroup.group, 'mood');
  assert.equal(loadGroup.added.length, 8);
  assert.equal(loadGroup.loaded.length, 10);
  assert.equal(registry.getAll(agent).length, 10);
  const loadedList = await tool.execute({ action: 'list', group: 'mood' }, { agent });
  assert.equal(loadedList.groups[0].tools.every((entry) => entry.loaded === true), true);

  await tool.execute({ action: 'load', names: ['soulheart_diary_view'] }, { agent: other });
  const unloadOne = await tool.execute({ action: 'unload', names: ['soulheart_diary_view'] }, { agent });
  assert.equal(unloadOne.ok, true);
  assert.deepEqual(unloadOne.removed, []);
  assert.deepEqual(unloadOne.notLoaded, ['soulheart_diary_view']);
  assert.equal(registry.get('soulheart_diary_view', agent), undefined);
  assert.deepEqual(registry.getAll(other).map((entry) => entry.name), ['soulheart_diary_view'], 'other Agent untouched');

  const unloadGroup = await tool.execute({ action: 'unload', group: 'mood' }, { agent });
  assert.equal(unloadGroup.ok, true);
  assert.equal(unloadGroup.removed.length, 8);
  assert.equal(unloadGroup.loaded.length, 2);
  assert.equal(registry.getAll(agent).some((entry) => groupForToolName(entry.name) === 'mood'), false);

  const unloadKnownNotLoaded = await tool.execute({ action: 'unload', names: ['soulheart_diary_view'] }, { agent });
  assert.equal(unloadKnownNotLoaded.ok, true);
  assert.deepEqual(unloadKnownNotLoaded.removed, []);
  assert.deepEqual(unloadKnownNotLoaded.notLoaded, ['soulheart_diary_view']);

  const unknownUnload = await tool.execute({ action: 'unload', names: ['missing'] }, { agent });
  assert.equal(unknownUnload.code, 'unknown-tool');
  assert.equal(registry.getAll(agent).length, 2, 'unknown names do not change state');

  const mini = new SoulheartLazyToolRegistry();
  const temporary = definition('soulheart_persona_view');
  const disposeTemporary = mini.register(temporary);
  const miniLoader = createSoulheartToolLoader(mini);
  assert.equal((await miniLoader.execute({ action: 'load', names: ['soulheart_persona_view'] }, { agent })).ok, true);
  disposeTemporary();
  const disposed = await miniLoader.execute({ action: 'load', names: ['soulheart_persona_view'] }, { agent });
  assert.equal(disposed.code, 'unknown-tool');
  assert.deepEqual(mini.getAll(agent), []);

  const reset = await tool.execute({ action: 'reset' }, { agent });
  assert.equal(reset.ok, true);
  assert.equal(reset.removed.length, 2);
  assert.deepEqual(reset.loaded, []);
  assert.deepEqual(registry.getAll(agent), []);
  assert.deepEqual(registry.getAll(other).map((entry) => entry.name), ['soulheart_diary_view'], 'reset is Agent-local');
});

test('loader description and guidance state the permission boundary and in-memory scope', () => {
  const tool = createSoulheartToolLoader(makeRegistry());
  const text = `${tool.description}\n${tool.guidance.text}`;
  assert.match(text, /does not grant permission or authorization/i);
  assert.match(text, /does not execute any tool/i);
  assert.match(text, /tools\.restrict/);
  assert.match(text, /approval/i);
  assert.match(text, /not persisted|never persisted/i);
  assert.match(text, /creates no task|no task is created/i);
  assert.match(text, /this exact Agent|that exact Agent|calling Agent/i);
  assert.match(tool.description, /load\/unload accept names or a group/i);
  assert.match(tool.guidance.text, /Call list first/i);
});

test('new lazy infrastructure does not import DSH runtime packages or persist state', () => {
  const loaderSource = fs.readFileSync(path.join(HOST_DIR, 'tool-loader.js'), 'utf8');
  const registrySource = fs.readFileSync(path.join(HOST_DIR, 'lazy-tool-registry.js'), 'utf8');
  for (const source of [loaderSource, registrySource]) {
    assert.equal(/from\s+['"]@deepseek-ai\//.test(source), false);
    assert.equal(/from\s+['"]node:fs|from\s+['"]fs['"]/.test(source), false);
    assert.equal(/\b(setTimeout|setInterval|writeFile|createWriteStream)\b/.test(source), false);
  }
});
