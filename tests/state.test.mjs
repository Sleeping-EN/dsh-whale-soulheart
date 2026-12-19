import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStateText, validateStateObject, STATE_SCHEMA_VERSION } from '../src/core/state.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function validState() {
  return {
    date: '2026-01-01',
    sleep_at: '23:30',
    wake_at: '07:30',
    last_speak: '2026-01-01T08:00:00+08:00',
    mood: '平静',
    dream: '一段测试梦境',
    sleep_quality: '尚可',
    pending: ['一件未完成的小事'],
    dates: [{ name: '测试纪念日', date: '2026-02-01' }],
    today_plan: '散步',
    next_question: '今天怎么样？',
    diary_last: '2026-01-01',
    context_reminded: '70',
  };
}

test('the documented example is valid and unknown fields do not invalidate it', () => {
  const example = JSON.parse(fs.readFileSync(path.join(root, 'examples', 'rhythm.json'), 'utf8'));
  const result = validateStateObject(example);
  assert.equal(result.ok, true);
  assert.equal(result.schemaVersion, STATE_SCHEMA_VERSION);

  const extra = validateStateObject({ ...validState(), future_field: { anything: true } });
  assert.equal(extra.ok, true);
  assert.equal('future_field' in extra.data, false);
});

test('missing required fields and invalid field formats are classified', () => {
  const missing = validState();
  delete missing.sleep_at;
  const missingResult = validateStateObject(missing);
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.code, 'invalid-shape');
  assert.ok(missingResult.issues.some((entry) => entry.path === 'sleep_at' && entry.code === 'missing'));

  const invalid = validateStateObject({ ...validState(), sleep_at: '25:99', pending: ['ok', 7] });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.issues.some((entry) => entry.path === 'sleep_at' && entry.code === 'invalid-format'));
  assert.ok(invalid.issues.some((entry) => entry.path === 'pending[1]' && entry.code === 'wrong-type'));
});

test('invalid JSON is distinct from a shape error', () => {
  assert.equal(parseStateText('{"date":').status, 'invalid-json');
  assert.equal(parseStateText('{"date":"2026-01-01"}').status, 'invalid-shape');
  assert.equal(parseStateText('[]').status, 'invalid-shape');
});

test('a UTF-8 BOM from Windows editors is tolerated when parsing JSON', () => {
  const result = parseStateText('\uFEFF' + JSON.stringify(validState()));
  assert.equal(result.status, 'ok');
  assert.equal(result.data.date, '2026-01-01');
});

test('an explicit unsupported schema_version is reported as incompatible', () => {
  const result = validateStateObject({ ...validState(), schema_version: 2 });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'incompatible-version');
  assert.equal(result.issues[0].path, 'schema_version');
  assert.equal(parseStateText(JSON.stringify({ ...validState(), schema_version: 2 })).status, 'incompatible-version');
  assert.equal(validateStateObject({ ...validState(), schema_version: '1' }).code, 'invalid-shape');
});

test('last_speak requires a strict RFC 3339 date-time with an offset', () => {
  for (const value of [
    '2026-01-01', '2026-01-01T08:00:00', 'January 1, 2026', '2026-02-30T08:00:00Z',
  ]) {
    const result = validateStateObject({ ...validState(), last_speak: value });
    assert.equal(result.ok, false, value);
    assert.ok(result.issues.some((entry) => entry.path === 'last_speak'), value);
  }
  assert.equal(validateStateObject({ ...validState(), last_speak: '2026-01-01T08:00:00Z' }).ok, true);
});

test('context_reminded only accepts the documented optional values', () => {
  assert.equal(validateStateObject({ ...validState(), context_reminded: '90' }).ok, true);
  assert.equal(validateStateObject({ ...validState(), context_reminded: '99' }).ok, false);
});
