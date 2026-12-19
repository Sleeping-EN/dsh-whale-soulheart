import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MODULES, MODULE_IDS } from '../src/core/modules.js';
import { RHYTHM_SCHEMA, STATE_SCHEMA_VERSION, validateStateObject } from '../protocol/validate-rhythm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('the plugin module list comes from the shared protocol manifest', () => {
  const manifest = JSON.parse(read('protocol/modules.json'));
  assert.deepEqual(MODULES.map((module) => module.id), MODULE_IDS);
  assert.deepEqual(MODULES.map((module) => module.id), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  for (const module of MODULES) {
    assert.equal(module.state, 'documented');
    assert.ok(Array.isArray(module.fields));
    assert.ok(Array.isArray(module.dependencies));
    assert.ok(Array.isArray(module.permissions.readFields));
    assert.ok(Array.isArray(module.permissions.writeFields));
    assert.deepEqual(module.permissions.writeFields, []);
  }
  assert.equal(manifest.permissionEnforcement, 'declared-only');
  assert.equal(MODULES.filter((module) => module.requiresMemory).map((module) => module.id).join(','), 'F,H');
});

test('the state schema is shared, versioned, and allows future unknown fields', () => {
  const manifest = JSON.parse(read('protocol/manifest.json'));
  assert.equal(manifest.protocolVersion, '1.0.0');
  assert.equal(manifest.state.schemaVersion, 1);
  assert.equal(manifest.state.schema, 'rhythm.schema.json');
  assert.equal(STATE_SCHEMA_VERSION, 1);
  assert.equal(RHYTHM_SCHEMA.additionalProperties, true);
  assert.ok(RHYTHM_SCHEMA.required.includes('date'));
  assert.ok(RHYTHM_SCHEMA.properties.mood);
});

test('Document Mode CLI validates files without importing DSH or the plugin runtime', async () => {
  const valid = await fsp.readFile(path.join(root, 'examples', 'rhythm.json'), 'utf8');
  const cli = path.join(root, 'scripts', 'check-rhythm.mjs');
  const good = spawnSync(process.execPath, [cli, path.join('examples', 'rhythm.json'), '--json'], { cwd: root, encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr);
  assert.equal(JSON.parse(good.stdout).status, 'ok');

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-docmode-'));
  try {
    const badFile = path.join(dir, 'bad.json');
    await fsp.writeFile(badFile, '{"date":', 'utf8');
    const bad = spawnSync(process.execPath, [cli, badFile, '--json'], { cwd: root, encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.equal(JSON.parse(bad.stdout).status, 'invalid-json');
    assert.equal(bad.stdout.includes(valid.slice(0, 30)), false);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }

  const cliSource = read('scripts/check-rhythm.mjs');
  assert.equal(cliSource.includes('dsh-'), false);
  assert.equal(cliSource.includes('ctx.'), false);
});
