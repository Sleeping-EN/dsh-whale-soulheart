import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runConsistencyCheck } from '../scripts/check-schema-consistency.mjs';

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

test('custom validation agrees with Ajv on all acceptance cases', () => {
  const result = runConsistencyCheck();
  assert.equal(result.differences.length, 0);
  assert.equal(result.expectationFailures.length, 0);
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
});
