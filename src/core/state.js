/**
 * Validation for the user-owned rhythm.json state.
 *
 * The current protocol has no version marker. Legacy files without
 * `schema_version` are read as version 1. If a future writer puts a different
 * explicit version in the file, the reader refuses to guess its meaning.
 */
export const STATE_SCHEMA_VERSION = 1;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const REQUIRED = ['date', 'sleep_at', 'wake_at', 'last_speak'];
const OPTIONAL_STRINGS = ['mood', 'dream', 'sleep_quality', 'today_plan', 'next_question'];
const CONTEXT_VALUES = new Set(['', '50', '70', '90']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

function issue(path, code, expected) {
  return expected === undefined ? { path, code } : { path, code, expected };
}

function checkString(input, path, issues) {
  if (typeof input[path] !== 'string') {
    issues.push(issue(path, 'wrong-type', 'string'));
  }
}

/**
 * Validate one parsed JSON value.
 * @param {unknown} input
 * @returns {{ok: true, issues: [], data: object, schemaVersion: number} | {ok: false, code: string, issues: object[]}}
 */
export function validateStateObject(input) {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      code: 'invalid-shape',
      issues: [issue('$', 'wrong-type', 'object')],
    };
  }

  if (Object.hasOwn(input, 'schema_version') && input.schema_version !== STATE_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'incompatible-version',
      issues: [issue('schema_version', 'unsupported-version', String(STATE_SCHEMA_VERSION))],
    };
  }

  const issues = [];

  for (const field of REQUIRED) {
    if (!Object.hasOwn(input, field)) issues.push(issue(field, 'missing'));
  }

  if (Object.hasOwn(input, 'date') && !validDate(input.date)) {
    issues.push(issue('date', 'invalid-format', 'YYYY-MM-DD'));
  }
  for (const field of ['sleep_at', 'wake_at']) {
    if (Object.hasOwn(input, field) && (typeof input[field] !== 'string' || !TIME_RE.test(input[field]))) {
      issues.push(issue(field, 'invalid-format', 'HH:mm'));
    }
  }
  if (Object.hasOwn(input, 'last_speak')
    && (typeof input.last_speak !== 'string' || Number.isNaN(Date.parse(input.last_speak)))) {
    issues.push(issue('last_speak', 'invalid-format', 'parseable ISO 8601 date-time'));
  }

  for (const field of OPTIONAL_STRINGS) {
    if (Object.hasOwn(input, field)) checkString(input, field, issues);
  }

  if (Object.hasOwn(input, 'diary_last') && !validDate(input.diary_last)) {
    issues.push(issue('diary_last', 'invalid-format', 'YYYY-MM-DD'));
  }

  if (Object.hasOwn(input, 'pending')) {
    if (!Array.isArray(input.pending)) {
      issues.push(issue('pending', 'wrong-type', 'array of strings'));
    } else {
      input.pending.forEach((value, index) => {
        if (typeof value !== 'string') issues.push(issue(`pending[${index}]`, 'wrong-type', 'string'));
      });
    }
  }

  if (Object.hasOwn(input, 'dates')) {
    if (!Array.isArray(input.dates)) {
      issues.push(issue('dates', 'wrong-type', 'array of { name, date }'));
    } else {
      input.dates.forEach((entry, index) => {
        if (!isPlainObject(entry)) {
          issues.push(issue(`dates[${index}]`, 'wrong-type', 'object'));
          return;
        }
        if (typeof entry.name !== 'string' || entry.name.trim().length === 0) {
          issues.push(issue(`dates[${index}].name`, 'invalid-value', 'non-empty string'));
        }
        if (!validDate(entry.date)) {
          issues.push(issue(`dates[${index}].date`, 'invalid-format', 'YYYY-MM-DD'));
        }
      });
    }
  }

  if (Object.hasOwn(input, 'context_reminded')
    && (typeof input.context_reminded !== 'string' || !CONTEXT_VALUES.has(input.context_reminded))) {
    issues.push(issue('context_reminded', 'invalid-value', '"" | "50" | "70" | "90"'));
  }

  if (issues.length > 0) return { ok: false, code: 'invalid-shape', issues };

  return { ok: true, issues: [], schemaVersion: STATE_SCHEMA_VERSION, data: normalizeState(input) };
}

/**
 * Return only fields the state service exposes. Unknown/future fields are
 * deliberately omitted from the Client payload; a future writer would need to
 * preserve them separately when editing the source file.
 */
export function normalizeState(input) {
  const output = { schemaVersion: STATE_SCHEMA_VERSION };
  const stringFields = [
    'date', 'sleep_at', 'wake_at', 'last_speak',
    'mood', 'dream', 'sleep_quality', 'today_plan', 'next_question',
    'diary_last', 'context_reminded',
  ];
  for (const field of stringFields) {
    if (Object.hasOwn(input, field)) output[field] = input[field];
  }
  if (Object.hasOwn(input, 'pending')) output.pending = [...input.pending];
  if (Object.hasOwn(input, 'dates')) {
    output.dates = input.dates.map((entry) => ({ name: entry.name, date: entry.date }));
  }
  return output;
}

/**
 * Parse text read from disk and classify it without inventing state.
 */
export function parseStateText(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      status: 'invalid-json',
      message: error instanceof Error ? error.message : 'JSON syntax error',
    };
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
