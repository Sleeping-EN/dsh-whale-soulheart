import { readFileSync } from 'node:fs';
import { parseJsonText, validateAgainstSchema } from './validate-rhythm.mjs';

const schema = JSON.parse(readFileSync(new URL('./extensions.schema.json', import.meta.url), 'utf8'));

function issue(pathName, code, expected) {
  return expected === undefined ? { path: pathName, code } : { path: pathName, code, expected };
}

/**
 * Validate a user-owned extension manifest without modifying official protocol
 * files. This only establishes the import/export format; extensions are not
 * executed by the 3.4-derived runtime.
 */
export function validateExtensionObject(value) {
  const issues = validateAgainstSchema(schema, value);
  if (value && Array.isArray(value.modules)) {
    const seen = new Set();
    value.modules.forEach((module, index) => {
      if (!module || typeof module.id !== 'string') return;
      if (seen.has(module.id)) issues.push(issue(`modules[${index}].id`, 'duplicate_id'));
      seen.add(module.id);
    });
  }
  return { ok: issues.length === 0, issues };
}

export function parseExtensionText(text) {
  let parsed;
  try {
    parsed = parseJsonText(text);
  } catch {
    return { status: 'invalid-json' };
  }
  const validation = validateExtensionObject(parsed);
  return validation.ok
    ? { status: 'ok', data: parsed }
    : { status: 'invalid-shape', issues: validation.issues };
}
