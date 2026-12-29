import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHostCapabilities, HOST_CAPABILITY_SPECS } from '../src/core/host-capabilities.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Q640 capabilities: each probe is present, absent or unknown with module-level guidance', () => {
  const result = buildHostCapabilities({
    systemPromptContext: true,
    systemPromptSection: true,
    toolRegister: true,
    toolInclude: false,
    connectionFetchRegister: false,
    timer: false,
    pluginManager: null,
  }, { now: Date.parse('2026-12-30T00:00:00.000Z') });
  assert.equal(result.ok, true);
  assert.equal(result.capabilities.length, HOST_CAPABILITY_SPECS.length);
  const byId = new Map(result.capabilities.map((item) => [item.id, item]));
  assert.equal(byId.get('systemPrompt.context').status, 'present');
  assert.equal(byId.get('systemPrompt.context').guidance, null);
  assert.equal(byId.get('tools.include').status, 'absent');
  assert.equal(byId.get('tools.include').guidance.zh.includes('全部注册'), true, 'tools.include keeps the 4.16.1 fallback, not an error');
  assert.equal(byId.get('connection.fetch.register').status, 'absent');
  assert.equal(byId.get('connection.fetch.register').guidance.en.includes('do not show usable action buttons'), true);
  assert.equal(byId.get('timer').status, 'absent');
  assert.equal(byId.get('timer').guidance.zh.includes('不宣称已运行'), true);
  assert.equal(byId.get('pluginManager').status, 'failed-unknown');
  assert.deepEqual(result.degraded.sort(), ['connection.fetch.register', 'pluginManager', 'timer', 'tools.include'].sort());
  assert.deepEqual(result.missing.sort(), ['connection.fetch.register', 'timer', 'tools.include'].sort());
  assert.deepEqual(result.unknown, ['pluginManager']);
  assert.equal(result.method, 'presence-and-type-only');
});

test('Q640 capabilities: a missing probe input is unknown, never counted as present', () => {
  const result = buildHostCapabilities({ systemPromptContext: true });
  assert.equal(result.capabilities.find((item) => item.id === 'systemPrompt.section').status, 'failed-unknown');
  assert.equal(result.degraded.length, result.capabilities.length - 1);
  assert.equal(result.note.includes('never counted as present or absent'), true);
});

test('Q640 capabilities: the probe only checks presence and type, never calls a write method', () => {
  const source = fs.readFileSync(path.join(root, 'src', 'host', 'index.js'), 'utf8');
  const start = source.indexOf('function probeHostCapabilities()');
  assert.ok(start > 0);
  const block = source.slice(start, source.indexOf('const rpcService = {', start));
  for (const forbidden of ['updateBundle(', 'apply(', 'setPolicy(', 'writeFileSync(', 'dispose(']) {
    assert.equal(block.includes(forbidden), false, `probe must not call ${forbidden}`);
  }
  for (const required of ["typeof prompt?.context === 'function'", "typeof tools?.register === 'function'", "typeof connection?.fetch?.register === 'function'", 'pickHostTimer(ctx)']) {
    assert.equal(block.includes(required), true, `probe should check ${required}`);
  }
});
