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
import { parseExtensionText, validateExtensionObject } from '../protocol/validate-extension.mjs';
import { validateModulesManifest } from '../protocol/validate-modules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('the plugin module list comes from the shared protocol manifest', () => {
  const manifest = JSON.parse(read('protocol/modules.json'));
  assert.deepEqual(MODULES.map((module) => module.id), MODULE_IDS);
  assert.deepEqual(MODULES.map((module) => module.id), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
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
  const byId = Object.fromEntries(MODULES.map((module) => [module.id, module]));
  assert.equal(byId.H.name.zh, '记忆管理与长期理解');
  assert.match(byId.H.summary.zh, /完整知识库未接入/);
  assert.match(byId.H.summary.zh, /4\.14\.0 正式版新增稳定人物/);
  assert.equal(byId.H.capabilityStage, 'partial');
  assert.equal(byId.C.capabilityStage, 'implemented');
  assert.deepEqual(byId.H.dependencies, []);
  assert.equal(byId.J.name.zh, '知识、按需核实与自主学习');
  assert.match(byId.J.summary.zh, /4\.9\.0 J 第一阶段/);
  assert.equal(byId.J.capabilityStage, 'partial');
  assert.equal(byId.J.requiresMemory, false);
  assert.deepEqual(byId.J.dependencies, []);
  assert.deepEqual(byId.F.dependencies, []);
});

test('module registration schema rejects duplicates, unknown state fields, and undeclared permissions', () => {
  const manifest = JSON.parse(read('protocol/modules.json'));
  assert.equal(validateModulesManifest(manifest).ok, true);

  const duplicate = structuredClone(manifest);
  duplicate.modules.push(structuredClone(duplicate.modules[0]));
  assert.equal(validateModulesManifest(duplicate).ok, false);

  const unknownField = structuredClone(manifest);
  unknownField.modules[0].fields.push('made_up_field');
  assert.ok(validateModulesManifest(unknownField).issues.some((issue) => issue.code === 'unknown-state-field'));

  const wrote = structuredClone(manifest);
  wrote.modules[0].permissions.writeFields = ['mood'];
  assert.ok(validateModulesManifest(wrote).issues.some((issue) => issue.code === 'write-not-enabled'));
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

test('user extension files are separate from official defaults and reject invalid custom ids', async () => {
  const example = JSON.parse(read('examples/custom-extension.json'));
  assert.equal(validateExtensionObject(example).ok, true);
  const bad = structuredClone(example);
  bad.modules[0].id = 'A';
  assert.equal(validateExtensionObject(bad).ok, false);
  const duplicate = structuredClone(example);
  duplicate.modules.push(structuredClone(example.modules[0]));
  const result = validateExtensionObject(duplicate);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'duplicate_id'));
  assert.equal(parseExtensionText('\uFEFF' + JSON.stringify(example)).status, 'ok');
});

test('extension CLI can export a template and initialises without overwriting', async () => {
  const cli = path.join(root, 'scripts', 'check-extension.mjs');
  const exported = spawnSync(process.execPath, [cli, '--template'], { cwd: root, encoding: 'utf8' });
  assert.equal(exported.status, 0, exported.stderr);
  const template = JSON.parse(exported.stdout);
  assert.equal(validateExtensionObject(template).ok, true);

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-extension-'));
  try {
    const target = path.join(dir, 'custom-extension.json');
    const created = spawnSync(process.execPath, [cli, '--init', target], { cwd: root, encoding: 'utf8' });
    assert.equal(created.status, 0, created.stderr);
    const original = await fsp.readFile(target, 'utf8');
    const again = spawnSync(process.execPath, [cli, '--init', target], { cwd: root, encoding: 'utf8' });
    assert.equal(again.status, 1);
    assert.equal(await fsp.readFile(target, 'utf8'), original);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
