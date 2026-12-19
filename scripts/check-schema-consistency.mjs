#!/usr/bin/env node
/**
 * Development-only cross-check: compare the Document Mode validator with a
 * standards-based JSON Schema 2020-12 validator (Ajv + ajv-formats).
 *
 * Document Mode still imports only validate-rhythm.mjs; Ajv is a devDependency
 * and never reaches the package runtime.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateStateObject } from '../protocol/validate-rhythm.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('../protocol/rhythm.schema.json', import.meta.url), 'utf8'));
const example = JSON.parse(fs.readFileSync(new URL('../examples/rhythm.json', import.meta.url), 'utf8'));

let Ajv2020;
let addFormats;
let ajvEngine;
try {
  ({ default: Ajv2020 } = await import('ajv/dist/2020.js'));
  ({ default: addFormats } = await import('ajv-formats'));
  ajvEngine = 'npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)';
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  // Reviewers may have no node_modules because registry installation is
  // blocked. The checked-in bundle is generated from the exact locked
  // versions; it is still Ajv, never a skip or a hand-written substitute.
  ({ Ajv2020, addFormats } = await import(new URL('../vendor/ajv-standalone.mjs', import.meta.url).href));
  ajvEngine = 'vendored offline fallback (ajv 8.20.0, ajv-formats 3.0.1)';
}

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const standardValidate = ajv.compile(schema);

const valid = {
  schema_version: 1,
  date: '2026-01-01',
  sleep_at: '23:00',
  wake_at: '07:00',
  last_speak: '2026-01-01T08:00:00Z',
};

function without(source, ...keys) {
  const copy = structuredClone(source);
  for (const key of keys) delete copy[key];
  return copy;
}

function caseOf(group, name, input, expected) {
  return { group, name, input, expected };
}

export function buildCases() {
  const cases = [
    caseOf('valid', 'documented example', example, true),
    caseOf('valid', 'minimal unversioned legacy state', without(valid, 'schema_version'), true),
    caseOf('valid', 'explicit schema_version 1', valid, true),
    caseOf('unknown-fields', 'unknown top-level and nested fields are allowed', {
      ...valid, future_custom_field: { keep: true },
    }, true),
    caseOf('unknown-fields', 'dates entries allow unknown fields', {
      ...valid, dates: [{ name: '纪念日', date: '2026-02-01', future_custom_field: 'keep' }],
    }, true),
    caseOf('valid', 'mood can be arbitrary text', { ...valid, mood: '今天轻轻松松' }, true),
    caseOf('valid', 'context_reminded accepts documented empty string', { ...valid, context_reminded: '' }, true),
    caseOf('valid', 'context_reminded accepts documented 70', { ...valid, context_reminded: '70' }, true),
    caseOf('missing-required', 'date is required', without(valid, 'date'), false),
    caseOf('missing-required', 'sleep_at is required', without(valid, 'sleep_at'), false),
    caseOf('missing-required', 'wake_at is required', without(valid, 'wake_at'), false),
    caseOf('missing-required', 'last_speak is required', without(valid, 'last_speak'), false),
    caseOf('type', 'top-level array is not an object', [valid], false),
    caseOf('type', 'top-level null is not an object', null, false),
    caseOf('type', 'sleep_at must be a string', { ...valid, sleep_at: 2300 }, false),
    caseOf('type', 'wake_at must be a string', { ...valid, wake_at: true }, false),
    caseOf('type', 'date must be a string', { ...valid, date: 20260101 }, false),
    caseOf('type', 'last_speak must be a string', { ...valid, last_speak: null }, false),
    caseOf('type', 'mood must be a string', { ...valid, mood: 1 }, false),
    caseOf('type', 'pending must be an array', { ...valid, pending: 'todo' }, false),
    caseOf('type', 'pending items must be strings', { ...valid, pending: ['ok', 2] }, false),
    caseOf('type', 'dates must be an array', { ...valid, dates: {} }, false),
    caseOf('type', 'dates item must be an object', { ...valid, dates: ['2026-01-01'] }, false),
    caseOf('missing-required', 'dates item requires name', { ...valid, dates: [{ date: '2026-01-01' }] }, false),
    caseOf('missing-required', 'dates item requires date', { ...valid, dates: [{ name: '纪念日' }] }, false),
    caseOf('pattern', 'date item name must not be whitespace', { ...valid, dates: [{ name: '   ', date: '2026-01-01' }] }, false),
    caseOf('pattern', 'sleep_at requires HH:mm', { ...valid, sleep_at: '7:00' }, false),
    caseOf('pattern', 'sleep_at rejects 24:00', { ...valid, sleep_at: '24:00' }, false),
    caseOf('pattern', 'wake_at rejects seconds', { ...valid, wake_at: '07:00:00' }, false),
    caseOf('pattern', 'sleep_at accepts 00:00', { ...valid, sleep_at: '00:00' }, true),
    caseOf('enum', 'context_reminded rejects undocumented numeric-like value', { ...valid, context_reminded: 70 }, false),
    caseOf('enum', 'context_reminded rejects undocumented 60', { ...valid, context_reminded: '60' }, false),
    caseOf('date-format', 'valid leap day', { ...valid, date: '2024-02-29' }, true),
    caseOf('date-format', 'non-leap year February 29', { ...valid, date: '2026-02-29' }, false),
    caseOf('date-format', 'April 31 is invalid', { ...valid, date: '2026-04-31' }, false),
    caseOf('date-format', 'month 13 is invalid', { ...valid, date: '2026-13-01' }, false),
    caseOf('date-format', 'date must be a full date', { ...valid, date: '2026-1-1' }, false),
    caseOf('date-format', 'years below 100 are four-digit dates', { ...valid, date: '0099-12-31' }, true),
    caseOf('date-format', 'year 0000 is a four-digit date', { ...valid, date: '0000-02-29' }, true),
    caseOf('date-format', 'date-time requires an offset', { ...valid, last_speak: '2026-01-01T08:00:00' }, false),
    caseOf('date-format', 'date-time rejects date-only', { ...valid, last_speak: '2026-01-01' }, false),
    caseOf('date-format', 'date-time accepts lowercase t and z', { ...valid, last_speak: '2026-01-01t08:00:00z' }, true),
    caseOf('date-format', 'date-time accepts fractional seconds', { ...valid, last_speak: '2026-01-01T08:00:00.123456789Z' }, true),
    caseOf('date-format', 'date-time accepts space separator per ajv-formats', { ...valid, last_speak: '2026-01-01 08:00:00Z' }, true),
    caseOf('date-format', 'date-time accepts UTC leap second', { ...valid, last_speak: '2016-12-31T23:59:60Z' }, true),
    caseOf('date-format', 'date-time accepts UTC-offset zero leap second', { ...valid, last_speak: '2016-12-31T23:59:60+00:00' }, true),
    caseOf('date-format', 'date-time accepts fractional UTC leap second', { ...valid, last_speak: '2016-12-31T23:59:60.000Z' }, true),
    caseOf('date-format', 'leap second at non-boundary is invalid', { ...valid, last_speak: '2016-12-31T12:34:60Z' }, false),
    caseOf('date-format', 'leap second with non-zero offset is invalid', { ...valid, last_speak: '2016-12-31T23:59:60+08:00' }, false),
    caseOf('date-format', 'date-time rejects offset hour above 23', { ...valid, last_speak: '2026-01-01T08:00:00+24:00' }, false),
    caseOf('date-format', 'date-time rejects offset minute above 59', { ...valid, last_speak: '2026-01-01T08:00:00+00:60' }, false),
    caseOf('version', 'explicit unsupported numeric version is rejected', { ...valid, schema_version: 2 }, false),
    caseOf('version', 'string schema_version is a type error, not a version', { ...valid, schema_version: '1' }, false),
    caseOf('version', 'fractional schema_version is not an integer', { ...valid, schema_version: 1.5 }, false),
    caseOf('version', 'null schema_version is rejected', { ...valid, schema_version: null }, false),
  ];
  return cases;
}

export function runConsistencyCheck() {
  const cases = buildCases();
  const results = cases.map((entry) => {
    const custom = validateStateObject(entry.input);
    const standard = standardValidate(entry.input);
    return {
      ...entry,
      custom: custom.ok,
      customCode: custom.ok ? null : custom.code,
      standard,
      standardErrors: standard ? [] : (standardValidate.errors ?? []).map((error) => ({
        path: error.instancePath || '$', keyword: error.keyword,
      })),
    };
  });
  const differences = results.filter((entry) => entry.custom !== entry.standard);
  const expectationFailures = results.filter((entry) => entry.custom !== entry.expected || entry.standard !== entry.expected);
  return { schema, ajvEngine, cases: results, differences, expectationFailures };
}

export function formatSummary(result = runConsistencyCheck()) {
  const lines = [
    `Schema consistency: ${result.cases.length} cases, ${result.differences.length} validator differences, ${result.expectationFailures.length} expectation failures.`,
    `Ajv engine: ${result.ajvEngine}`,
  ];
  for (const entry of result.differences) {
    lines.push(`DIFF [${entry.group}] ${entry.name}: custom=${entry.custom} ajv=${entry.standard}${entry.customCode ? ` (${entry.customCode})` : ''}`);
  }
  for (const entry of result.expectationFailures) {
    lines.push(`EXPECT [${entry.group}] ${entry.name}: expected=${entry.expected} custom=${entry.custom} ajv=${entry.standard}`);
  }
  return lines.join('\n');
}

function main() {
  const result = runConsistencyCheck();
  if (process.argv.includes('--json')) {
    const { schema: _schema, ...report } = result;
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatSummary(result)}\n`);
  }
  if (result.differences.length > 0 || result.expectationFailures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) main();
