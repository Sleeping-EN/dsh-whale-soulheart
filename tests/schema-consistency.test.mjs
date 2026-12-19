import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runConsistencyCheck } from '../scripts/check-schema-consistency.mjs';
import { validateAgainstSchema } from '../protocol/validate-rhythm.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

const SUPPORTED_KEYWORDS = new Set([
  '$schema', '$id', 'title', 'description', 'type', 'required', 'properties',
  'additionalProperties', 'items', 'enum', 'const', 'pattern', 'format',
]);

function collectKeywords(node, found = new Set()) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return found;
  for (const [key, value] of Object.entries(node)) {
    found.add(key);
    if ((key === 'properties' || key === 'patternProperties') && value && typeof value === 'object') {
      for (const child of Object.values(value)) collectKeywords(child, found);
    } else {
      collectKeywords(value, found);
    }
  }
  return found;
}

test('the custom validator covers every JSON Schema keyword used by the rhythm schema', () => {
  const { schema } = runConsistencyCheck();
  const used = [...collectKeywords(schema)].sort();
  const unsupported = used.filter((keyword) => !SUPPORTED_KEYWORDS.has(keyword));
  assert.deepEqual(unsupported, []);
  assert.deepEqual(used, [...SUPPORTED_KEYWORDS].sort());
});

test('an unsupported keyword is detected and would not be silently treated as enforced', () => {
  const augmented = structuredClone(runConsistencyCheck().schema);
  augmented.properties.mood.minLength = 3;
  const used = [...collectKeywords(augmented)];
  assert.ok(used.includes('minLength'));
  assert.equal(SUPPORTED_KEYWORDS.has('minLength'), false);
  // The small custom walk currently ignores unknown keywords; the coverage
  // guard above is what prevents adding one without extending the validator.
  assert.deepEqual(validateAgainstSchema(augmented.properties.mood, 'x'), []);
});

test('custom validation agrees with Ajv on all acceptance cases', () => {
  const result = runConsistencyCheck();
  assert.equal(result.differences.length, 0);
  assert.equal(result.expectationFailures.length, 0);
  assert.match(result.ajvEngine, /ajv 8\.20\.0/);
  assert.ok(result.cases.length >= 45);
  for (const group of ['valid', 'missing-required', 'type', 'unknown-fields', 'date-format', 'version', 'enum', 'pattern']) {
    assert.ok(result.cases.some((entry) => entry.group === group), `missing group ${group}`);
  }
});

test('the regression cases include every observed Ajv difference', () => {
  const names = new Set(runConsistencyCheck().cases.map((entry) => entry.name));
  assert.ok(names.has('date-time accepts space separator per ajv-formats'));
  assert.ok(names.has('date-time accepts UTC leap second'));
  assert.ok(names.has('years below 100 are four-digit dates'));
  assert.ok(names.has('unknown top-level and nested fields are allowed'));
});

test('the development cross-check CLI exits zero', () => {
  const script = fileURLToPath(new URL('../scripts/check-schema-consistency.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  assert.match(output, /0 validator differences, 0 expectation failures/);
  assert.match(output, /Ajv engine: (npm devDependencies|vendored offline fallback)/);
});

test('Ajv and ajv-formats are exact devDependencies and pinned in the lockfile', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.deepEqual(pkg.devDependencies, { ajv: '8.20.0', 'ajv-formats': '3.0.1' });
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
  assert.equal(lock.packages['node_modules/ajv'].version, '8.20.0');
  assert.equal(lock.packages['node_modules/ajv-formats'].version, '3.0.1');
  assert.ok(lock.packages['node_modules/ajv'].integrity);
  assert.ok(lock.packages['node_modules/ajv-formats'].integrity);
  assert.equal(pkg.dependencies?.ajv, undefined);
});

test('the cross-check still uses Ajv from the vendored fallback without node_modules', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-no-modules-'));
  try {
    for (const directory of ['protocol', 'examples']) {
      fs.cpSync(path.join(root, directory), path.join(temp, directory), { recursive: true });
    }
    fs.cpSync(path.join(root, 'vendor'), path.join(temp, 'vendor'), { recursive: true });
    fs.mkdirSync(path.join(temp, 'scripts'));
    fs.copyFileSync(
      path.join(root, 'scripts', 'check-schema-consistency.mjs'),
      path.join(temp, 'scripts', 'check-schema-consistency.mjs'),
    );
    assert.equal(fs.existsSync(path.join(temp, 'node_modules')), false);
    const output = execFileSync(process.execPath, [path.join(temp, 'scripts', 'check-schema-consistency.mjs')], {
      cwd: temp, encoding: 'utf8',
    });
    assert.match(output, /0 validator differences, 0 expectation failures/);
    assert.match(output, /vendored offline fallback/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
