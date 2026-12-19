/**
 * Host-independent validator for protocol/rhythm.schema.json.
 *
 * It intentionally implements only the JSON Schema subset used by that file:
 * type, required, properties, additionalProperties, items, enum, const,
 * pattern and format. Keeping this small lets Document Mode validate a state
 * file with Node's standard library and without DSH or the plugin runtime.
 */
import { readFileSync } from 'node:fs';

const schema = JSON.parse(readFileSync(new URL('./rhythm.schema.json', import.meta.url), 'utf8'));

export const STATE_SCHEMA_VERSION = schema.properties?.schema_version?.const ?? 1;
export const RHYTHM_SCHEMA = schema;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function matchesType(value, type) {
  if (type === 'object') return isPlainObject(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'string') return typeof value === 'string';
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'null') return value === null;
  return true;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function validDateTime(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4}-\d{2}-\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return false;
  if (!validDate(match[1])) return false;
  if (Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return false;
  const offset = /[+-](\d{2}):(\d{2})$/.exec(value);
  if (offset && (Number(offset[1]) > 23 || Number(offset[2]) > 59)) return false;
  return !Number.isNaN(Date.parse(value));
}

function validFormat(format, value) {
  if (typeof value !== 'string') return true;
  switch (format) {
    case 'date': return validDate(value);
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    case 'date-time': return validDateTime(value);
    default: return true;
  }
}

function addIssue(issues, pathName, code, expected) {
  const entry = { path: pathName || '$', code };
  if (expected !== undefined) entry.expected = expected;
  issues.push(entry);
}

function walk(node, value, pathName, issues) {
  if (!isPlainObject(node)) return;

  if (node.type !== undefined) {
    const types = Array.isArray(node.type) ? node.type : [node.type];
    if (!types.some((type) => matchesType(value, type))) {
      addIssue(issues, pathName, 'wrong-type', types.join(' | '));
      return;
    }
  }

  if (Object.hasOwn(node, 'const') && value !== node.const) {
    addIssue(issues, pathName, 'invalid-value', String(node.const));
    return;
  }
  if (Array.isArray(node.enum) && !node.enum.includes(value)) {
    addIssue(issues, pathName, 'invalid-value', node.enum.map(String).join(' | '));
    return;
  }

  if (typeof value === 'string') {
    if (typeof node.pattern === 'string' && !new RegExp(node.pattern).test(value)) {
      addIssue(issues, pathName, 'invalid-format', node.pattern);
    }
    if (typeof node.format === 'string' && !validFormat(node.format, value)) {
      addIssue(issues, pathName, 'invalid-format', node.format);
    }
  }

  if (Array.isArray(value)) {
    if (isPlainObject(node.items)) {
      value.forEach((entry, index) => {
        walk(node.items, entry, `${pathName}[${index}]`, issues);
      });
    }
    return;
  }

  if (isPlainObject(value)) {
    if (Array.isArray(node.required)) {
      for (const field of node.required) {
        if (!Object.hasOwn(value, field)) addIssue(issues, pathName ? `${pathName}.${field}` : field, 'missing');
      }
    }
    if (isPlainObject(node.properties)) {
      for (const [field, child] of Object.entries(node.properties)) {
        if (Object.hasOwn(value, field)) walk(child, value[field], pathName ? `${pathName}.${field}` : field, issues);
      }
    }
    if (node.additionalProperties === false) {
      const allowed = new Set(Object.keys(node.properties ?? {}));
      for (const field of Object.keys(value)) {
        if (!allowed.has(field)) addIssue(issues, pathName ? `${pathName}.${field}` : field, 'unexpected');
      }
    }
  }
}

export function validateAgainstSchema(schemaNode, value) {
  const issues = [];
  walk(schemaNode, value, '', issues);
  return issues;
}

/**
 * Return a normalized copy containing only fields defined by the shared
 * schema. Unknown fields are intentionally not returned to the Dashboard;
 * preserving them is the responsibility of any editor operating on the raw
 * file object, not this read projection.
 */
export function normalizeState(input) {
  const output = { schemaVersion: STATE_SCHEMA_VERSION };
  for (const field of Object.keys(schema.properties ?? {})) {
    if (field === 'schema_version' || !Object.hasOwn(input, field)) continue;
    if (field === 'dates' && Array.isArray(input.dates)) {
      output.dates = input.dates.map((entry) => ({ name: entry.name, date: entry.date }));
    } else {
      output[field] = structuredClone(input[field]);
    }
  }
  return output;
}

/**
 * @returns {{ok: true, issues: [], data: object, schemaVersion: number} | {ok: false, code: string, issues: object[]}}
 */
export function validateStateObject(input) {
  if (!isPlainObject(input)) {
    return { ok: false, code: 'invalid-shape', issues: [{ path: '$', code: 'wrong-type', expected: 'object' }] };
  }

  if (Object.hasOwn(input, 'schema_version')
    && Number.isInteger(input.schema_version)
    && input.schema_version !== STATE_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'incompatible-version',
      issues: [{ path: 'schema_version', code: 'unsupported-version', expected: String(STATE_SCHEMA_VERSION) }],
    };
  }

  const issues = [];
  walk(schema, input, '', issues);
  if (issues.length > 0) return { ok: false, code: 'invalid-shape', issues };
  return { ok: true, issues: [], schemaVersion: STATE_SCHEMA_VERSION, data: normalizeState(input) };
}

/**
 * Parse text read from disk and classify it without inventing state.
 */
export function parseJsonText(text) {
  const source = typeof text === 'string' && text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return JSON.parse(source);
}

export function parseStateText(text) {
  let parsed;
  try {
    parsed = parseJsonText(text);
  } catch {
    return { status: 'invalid-json' };
  }

  const validation = validateStateObject(parsed);
  if (!validation.ok) {
    return {
      status: validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-shape',
      issues: validation.issues,
    };
  }
  return { status: 'ok', data: validation.data, schemaVersion: validation.schemaVersion };
}
