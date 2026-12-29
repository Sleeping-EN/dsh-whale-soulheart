import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('DSH 0.4 Host wiring: 71 tools go through tools.include, only the loader is registered at root', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-lazy-host-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const previous = process.env.SOULHEART_CONFIG_FILE;
  process.env.SOULHEART_CONFIG_FILE = path.join(dir, 'settings.json');
  const { apply } = await import('../src/host/index.js');
  const rootRegistered = [];
  let included = null;
  const cleanups = [];
  const loader = {
    register(definition) {
      rootRegistered.push(definition);
      return () => {};
    },
    include(registry) {
      included = registry;
      return () => { included = null; };
    },
    getAll() { return rootRegistered; },
  };
  const scope = { effect(callback) { const dispose = callback(); if (typeof dispose === 'function') cleanups.push(dispose); } };
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: dir };
      if (name === 'workspaceRegistry') return { list: () => [], resolveByPath: async () => undefined, resolveBySession: () => undefined };
      return undefined;
    },
    inject(names, callback) {
      if (names.includes('tools')) return callback({ ...scope, tools: loader });
      if (names.includes('connection')) return callback({ ...scope, connection: { fetch: { register() { return () => {}; } } } });
      if (names.includes('systemPrompt')) return undefined;
      return callback({ ...scope });
    },
    effect(callback) { const dispose = callback(); if (typeof dispose === 'function') cleanups.push(dispose); },
  };
  try {
    apply(ctx);
    assert.ok(included, 'tools.include must receive the lazy registry on DSH 0.4');
    assert.deepEqual(rootRegistered.map((tool) => tool.name), ['soulheart_load_tools'], 'only the loader stays in the root-visible tool set');
    const all = included.getAll(undefined);
    assert.equal(all.length, 71, 'the unscoped catalogue still exposes all 71 existing tools');
    assert.equal(all.some((tool) => tool.name === 'soulheart_load_tools'), false, 'the loader is not part of the lazy source');
    const agent = { id: 'agent-1' };
    assert.equal(included.getAll(agent).length, 0, 'a default Agent sees none of the lazy tools');
    const listed = await rootRegistered[0].execute({ action: 'load', group: 'bde' }, { agent });
    assert.equal(listed.ok, true, JSON.stringify(listed));
    assert.deepEqual([...listed.loaded].sort(), ['soulheart_anniversary_propose', 'soulheart_dayplan_list', 'soulheart_dayplan_propose']);
    assert.equal(included.getAll(agent).length, 3);
    assert.equal(included.getAll({ id: 'other-agent' }).length, 0, 'loading is isolated per exact Agent');
    assert.equal(included.getAll(undefined).length, 71, 'unscoped catalogues stay complete');
    const listedTools = await rootRegistered[0].execute({ action: 'list', group: 'h-memory' }, { agent });
    assert.equal(listedTools.ok, true, JSON.stringify(listedTools));
    assert.ok(JSON.stringify(listedTools).includes('soulheart_h_memory_search'));
    assert.ok(JSON.stringify(listedTools).includes('does not grant') || JSON.stringify(listedTools).includes('permission'), 'loader boundary must stay visible');
  } finally {
    for (const dispose of cleanups.reverse()) {
      try { await dispose(); } catch { /* cleanup best effort */ }
    }
    if (previous === undefined) delete process.env.SOULHEART_CONFIG_FILE; else process.env.SOULHEART_CONFIG_FILE = previous;
  }
});
