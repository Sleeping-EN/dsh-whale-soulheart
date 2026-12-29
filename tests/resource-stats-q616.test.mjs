import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createResourceStatsService } from '../src/host/resource-stats.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-30T02:03:04.000Z');

function tool(name, options = {}) {
  const parameters = options.parameters ?? {
    type: 'object',
    properties: { value: { type: 'string' } },
    required: ['value'],
    additionalProperties: false,
  };
  return {
    name,
    description: options.description ?? `Description for ${name}`,
    parameters,
    ...(options.deferLoading === true ? { deferLoading: true } : {}),
  };
}

function measure(list) {
  let jsonCharacters = 0;
  let jsonBytes = 0;
  for (const item of list) {
    const json = JSON.stringify({
      name: item.name,
      description: item.description,
      parameters: item.parameters,
    });
    jsonCharacters += json.length;
    jsonBytes += Buffer.byteLength(json, 'utf8');
  }
  return { jsonCharacters, jsonBytes, estimatedTokens: Math.ceil(jsonCharacters / 4) };
}

function serviceFor(tools, overrides = {}) {
  return createResourceStatsService({
    ctx: {
      get(name) {
        return name === 'tools' ? tools : undefined;
      },
    },
    now: () => NOW,
    memoryUsage: () => ({
      rss: 1000, heapTotal: 700, heapUsed: 500, external: 120, arrayBuffers: 80,
    }),
    uptimeSeconds: () => 12.5,
    nodeVersion: 'v24.0.0',
    ...overrides,
  });
}

test('Q616 snapshot reports counts, JSON chars/bytes, immediate vs lazy and measured memory', async () => {
  const immediateA = tool('soulheart_immediate_a', {
    description: '中文描述：立即暴露的工具',
    parameters: { type: 'object', properties: { text: { type: 'string', description: '文本' } } },
  });
  const immediateB = tool('soulheart_immediate_b');
  const lazy = tool('soulheart_lazy_a', { deferLoading: true });
  const foreign = tool('read_file');
  const definitions = [immediateA, immediateB, lazy, foreign];
  let getAllCalls = 0;
  const service = serviceFor({
    getAll() {
      getAllCalls += 1;
      return definitions;
    },
  });
  const snapshot = await service.snapshot({ includeNames: true });
  assert.equal(getAllCalls, 1);
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.partial, false);
  assert.equal(snapshot.checkedAt, NOW.toISOString());
  assert.equal(snapshot.onDemand, true);
  assert.equal(snapshot.sampling, 'none');
  assert.equal(snapshot.tools.status, 'ok');
  assert.equal(snapshot.tools.service, 'Host tools.getAll()');
  assert.equal(snapshot.tools.filter.toolPrefix, 'soulheart_');
  assert.equal(snapshot.tools.measurement.requestPayloadExact, false);
  const allMeasured = measure(definitions);
  assert.equal(snapshot.tools.allVisible.count, 4);
  assert.equal(snapshot.tools.allVisible.jsonCharacters, allMeasured.jsonCharacters);
  assert.equal(snapshot.tools.allVisible.jsonBytes, allMeasured.jsonBytes);
  assert.equal(snapshot.tools.allVisible.estimatedTokens, allMeasured.estimatedTokens);
  assert.deepEqual(snapshot.tools.allVisible.names, [
    'soulheart_immediate_a', 'soulheart_immediate_b', 'soulheart_lazy_a', 'read_file',
  ]);
  const selected = [immediateA, immediateB, lazy];
  const selectedMeasured = measure(selected);
  assert.equal(snapshot.tools.plugin.count, 3);
  assert.equal(snapshot.tools.plugin.immediateCount, 2);
  assert.equal(snapshot.tools.plugin.deferredCount, 1);
  assert.equal(snapshot.tools.plugin.jsonCharacters, selectedMeasured.jsonCharacters);
  assert.equal(snapshot.tools.plugin.jsonBytes, selectedMeasured.jsonBytes);
  assert.equal(snapshot.tools.plugin.estimatedTokens, selectedMeasured.estimatedTokens);
  assert.equal(snapshot.tools.plugin.jsonBytes > snapshot.tools.plugin.jsonCharacters, true, 'UTF-8 bytes can exceed JS chars');
  assert.deepEqual(snapshot.tools.loaderImmediate.names, ['soulheart_immediate_a', 'soulheart_immediate_b']);
  assert.equal(snapshot.tools.loaderImmediate.count, 2);
  assert.equal(snapshot.tools.loaderImmediate.jsonCharacters, measure([immediateA, immediateB]).jsonCharacters);
  assert.deepEqual(snapshot.tools.lazy.names, ['soulheart_lazy_a']);
  assert.equal(snapshot.tools.lazy.count, 1);
  assert.equal(snapshot.tools.lazy.jsonCharacters, measure([lazy]).jsonCharacters);
  assert.equal(snapshot.tools.plugin.estimatedTokens, Math.ceil(snapshot.tools.plugin.jsonCharacters / 4));
  assert.equal(snapshot.tokenEstimate.estimated, true);
  assert.equal(snapshot.tokenEstimate.method, 'ceil(JSON characters / 4)');
  assert.equal(snapshot.resources.status, 'ok');
  assert.deepEqual(snapshot.resources.memory, {
    rssBytes: 1000, heapTotalBytes: 700, heapUsedBytes: 500, externalBytes: 120, arrayBuffersBytes: 80,
  });
  assert.equal(snapshot.resources.uptimeSeconds, 12.5);
  assert.equal(snapshot.resources.nodeVersion, 'v24.0.0');
  assert.equal(snapshot.resources.measuredAt, NOW.toISOString());
  assert.equal(JSON.stringify(snapshot).includes('execute'), false, 'definitions are not copied into the snapshot');
});

test('Q616 snapshot reports unavailable tools instead of zero when the service is missing or failing', async () => {
  const noService = await createResourceStatsService({
    ctx: { get() { return undefined; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(noService.tools.status, 'unavailable');
  assert.equal(noService.tools.code, 'tools-service-unavailable');
  assert.equal(noService.tools.allVisible, null);
  assert.equal(noService.tools.plugin, null);
  assert.equal(noService.tools.loaderImmediate, null);
  assert.equal(noService.tools.lazy, null);
  assert.equal(noService.partial, true);
  assert.equal(noService.resources.status, 'ok');

  const missingGetAll = await createResourceStatsService({
    ctx: { get() { return {}; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(missingGetAll.tools.status, 'unavailable');
  assert.equal(missingGetAll.tools.code, 'tools-getAll-unavailable');

  const throwing = await createResourceStatsService({
    ctx: { get() { return { getAll() { throw new Error('root unavailable'); } }; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(throwing.tools.status, 'unavailable');
  assert.equal(throwing.tools.code, 'tools-query-failed');
  assert.match(throwing.tools.reason, /root unavailable/);

  const nonArray = await createResourceStatsService({
    ctx: { get() { return { getAll() { return {'not': 'an array'}; } }; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(nonArray.tools.status, 'unavailable');
  assert.equal(nonArray.tools.code, 'tools-list-invalid');
  assert.equal(nonArray.tools.allVisible, null);
  assert.equal(nonArray.partial, true);
});

test('Q616 snapshot is on-demand: every call re-reads tools and memory, with no cache', async () => {
  let tools = [tool('soulheart_one')];
  let memory = { rss: 10, heapTotal: 8, heapUsed: 6 };
  let getAllCalls = 0;
  let memoryCalls = 0;
  const service = createResourceStatsService({
    ctx: {
      get(name) {
        return name === 'tools' ? { getAll() { getAllCalls += 1; return tools; } } : undefined;
      },
    },
    now: () => NOW,
    memoryUsage: () => {
      memoryCalls += 1;
      return memory;
    },
  });
  const first = await service.snapshot();
  tools = [tool('soulheart_one'), tool('soulheart_two')];
  memory = { rss: 20, heapTotal: 16, heapUsed: 12 };
  const second = await service.snapshot();
  assert.equal(first.tools.plugin.count, 1);
  assert.equal(second.tools.plugin.count, 2);
  assert.equal(first.resources.memory.rssBytes, 10);
  assert.equal(second.resources.memory.rssBytes, 20);
  assert.equal(getAllCalls, 2);
  assert.equal(memoryCalls, 2);
  assert.equal(first.checkedAt, NOW.toISOString());
  assert.equal(second.checkedAt, NOW.toISOString());
});

test('Q616 zero tools is a measured zero; an invalid memory reading is unavailable and does not throw', async () => {
  const zero = await createResourceStatsService({
    ctx: { get() { return { getAll() { return []; } }; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(zero.ok, true);
  assert.equal(zero.tools.status, 'ok');
  assert.equal(zero.tools.allVisible.count, 0);
  assert.equal(zero.tools.plugin.count, 0);
  assert.equal(zero.tools.lazy.count, 0);
  assert.equal(zero.tools.plugin.jsonCharacters, 0);
  assert.equal(zero.tools.plugin.jsonBytes, 0);
  assert.equal(zero.tools.plugin.estimatedTokens, 0);

  const badMemory = await createResourceStatsService({
    ctx: { get() { return { getAll() { return []; } }; } },
    now: () => NOW,
    memoryUsage: () => ({ rss: Number.NaN, heapTotal: 1, heapUsed: 1 }),
  }).snapshot();
  assert.equal(badMemory.ok, true);
  assert.equal(badMemory.partial, true);
  assert.equal(badMemory.resources.status, 'unavailable');
  assert.equal(badMemory.resources.code, 'memory-reading-invalid');
  assert.equal(badMemory.tools.status, 'ok');

  const throwingMemory = await createResourceStatsService({
    ctx: { get() { return { getAll() { return []; } }; } },
    now: () => NOW,
    memoryUsage: () => { throw new Error('memory probe failed'); },
  }).snapshot();
  assert.equal(throwingMemory.resources.status, 'unavailable');
  assert.equal(throwingMemory.resources.code, 'memory-reading-failed');
  assert.match(throwingMemory.resources.reason, /memory probe failed/);
});

test('Q616 unmeasurable definitions are explicit instead of disappearing silently', async () => {
  const circular = { type: 'object' };
  circular.self = circular;
  const good = tool('soulheart_good');
  const bad = tool('soulheart_bad', { parameters: circular });
  const snapshot = await serviceFor({
    getAll() { return [good, bad]; },
  }).snapshot();
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.partial, true);
  assert.equal(snapshot.tools.status, 'partial');
  assert.deepEqual(snapshot.tools.unmeasurable, ['soulheart_bad']);
  assert.equal(snapshot.tools.plugin.count, 1);
  assert.equal(snapshot.tools.plugin.names, undefined, 'names are opt-in');
});

test('Q616 loader tool and injected lazy-registry loaded/unloaded statistics', async () => {
  const loader = tool('soulheart_load_tools', { description: 'Permanent loader' });
  const lazyA = tool('soulheart_lazy_a');
  const lazyB = tool('soulheart_lazy_b');
  const scope = { id: 'agent-scope' };
  const lazyRegistry = {
    getAll(arg) {
      if (arg === undefined) return [lazyA, lazyB];
      if (arg === scope) return [lazyA];
      return [];
    },
  };
  const hostTools = {
    getAll(arg) {
      if (arg === undefined) return [loader, lazyA, lazyB];
      if (arg === scope) return [loader, lazyA];
      return [];
    },
  };
  const service = createResourceStatsService({
    ctx: { get(name) { return name === 'tools' ? hostTools : undefined; } },
    lazyRegistry,
    now: () => NOW,
    memoryUsage: () => ({ rss: 1, heapTotal: 1, heapUsed: 1 }),
  });
  const scoped = await service.snapshot({ scope, includeNames: true });
  assert.equal(scoped.tools.loader.status, 'listed');
  assert.equal(scoped.tools.loader.count, 1);
  assert.deepEqual(scoped.tools.loader.names, ['soulheart_load_tools']);
  assert.equal(scoped.tools.plugin.count, 2, 'Host getAll(scope) returned the loader and one loaded tool');
  assert.equal(scoped.tools.lazyRegistry.status, 'ok');
  assert.equal(scoped.tools.lazyRegistry.scopeApplied, true);
  assert.equal(scoped.tools.lazyRegistry.registered.count, 2);
  assert.equal(scoped.tools.lazyRegistry.loaded.count, 1);
  assert.equal(scoped.tools.lazyRegistry.unloaded.count, 1);
  assert.deepEqual(scoped.tools.lazyRegistry.loaded.names, ['soulheart_lazy_a']);
  assert.deepEqual(scoped.tools.lazyRegistry.unloaded.names, ['soulheart_lazy_b']);
  assert.equal(scoped.tools.lazyRegistry.registered.jsonCharacters, measure([lazyA, lazyB]).jsonCharacters);
  const unscoped = await service.snapshot();
  assert.equal(unscoped.tools.lazyRegistry.registered.count, 2);
  assert.equal(unscoped.tools.lazyRegistry.loaded, null);
  assert.equal(unscoped.tools.lazyRegistry.unloaded, null);
  assert.match(unscoped.tools.lazyRegistry.note, /snapshot\(\{ scope \}\)/);
});

test('Q616 source boundary: no timer, network, file or process probing beyond the documented providers', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'host', 'resource-stats.js'), 'utf8');
  assert.equal(/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(source), false);
  assert.equal(/\bfetch\s*\(/.test(source), false);
  assert.equal(/from ['"]node:child_process['"]|from ['"]node:(?:http|https|net|tls)['"]|from ['"]node:fs['"]/.test(source), false);
  assert.equal(/\bwriteFile(?:Sync)?\s*\(|\bexecSync\s*\(|\bspawn(?:Sync)?\s*\(/.test(source), false);
  assert.match(source, /getAll\(\)/);
  assert.match(source, /deferLoading === true/);
  assert.match(source, /Math\.ceil\(jsonCharacters \/ 4\)/);
  assert.match(source, /process\.memoryUsage\(\)/);
});
