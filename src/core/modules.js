/**
 * Plugin-side view of the shared module manifest. The canonical definitions
 * live in protocol/modules.json so local file tooling does not depend on this file.
 */
import { readFileSync } from 'node:fs';
import { validateModulesManifest } from '../../protocol/validate-modules.mjs';

const manifest = JSON.parse(readFileSync(new URL('../../protocol/modules.json', import.meta.url), 'utf8'));
const validity = validateModulesManifest(manifest);
if (!validity.ok) throw new Error(`Invalid protocol/modules.json: ${validity.issues.map((entry) => `${entry.path} ${entry.code}`).join(', ')}`);

export const MODULES = Object.freeze(manifest.modules.map((module) => Object.freeze(module)));

export const MODULE_IDS = Object.freeze(MODULES.map((module) => module.id));
