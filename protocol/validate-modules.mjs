import { readFileSync } from 'node:fs';
import { RHYTHM_SCHEMA, validateAgainstSchema } from './validate-rhythm.mjs';

const schema = JSON.parse(readFileSync(new URL('./modules.schema.json', import.meta.url), 'utf8'));
const knownStateFields = new Set(
  Object.keys(RHYTHM_SCHEMA.properties ?? {}).filter((field) => field !== 'schema_version'),
);

function issue(pathName, code, expected) {
  return expected === undefined ? { path: pathName, code } : { path: pathName, code, expected };
}

/**
 * Validate the official A–H registration manifest and the safe defaults of
 * this phase: no duplicate ids, only known state fields, no declared write
 * capability, and no references to missing module ids.
 */
export function validateModulesManifest(value) {
  const issues = validateAgainstSchema(schema, value);
  if (!value || !Array.isArray(value.modules)) return { ok: false, issues };

  const ids = new Set(value.modules.map((module) => module?.id).filter(Boolean));
  const seen = new Set();
  value.modules.forEach((module, index) => {
    if (!module || typeof module !== 'object') return;
    if (seen.has(module.id)) issues.push(issue(`modules[${index}].id`, 'duplicate-id'));
    seen.add(module.id);

    for (const field of module.fields ?? []) {
      if (!knownStateFields.has(field)) issues.push(issue(`modules[${index}].fields`, 'unknown-state-field', field));
    }
    for (const field of module.permissions?.readFields ?? []) {
      if (!knownStateFields.has(field)) issues.push(issue(`modules[${index}].permissions.readFields`, 'unknown-state-field', field));
    }
    if ((module.permissions?.writeFields ?? []).length > 0) {
      issues.push(issue(`modules[${index}].permissions.writeFields`, 'write-not-enabled', 'empty array'));
    }
    if (module.permissions?.hostCapabilities?.length > 0) {
      issues.push(issue(`modules[${index}].permissions.hostCapabilities`, 'host-capability-not-enabled', 'empty array'));
    }
    for (const dependency of module.dependencies ?? []) {
      if (/^[A-H]$/.test(dependency) && !ids.has(dependency)) {
        issues.push(issue(`modules[${index}].dependencies`, 'unknown-module-dependency', dependency));
      }
    }
  });

  return { ok: issues.length === 0, issues };
}
