/**
 * Plugin-side view of the shared module manifest. The canonical definitions
 * live in protocol/modules.json so Document Mode does not depend on this file.
 */
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../../protocol/modules.json', import.meta.url), 'utf8'));

export const MODULES = Object.freeze(manifest.modules.map((module) => Object.freeze(module)));

export const MODULE_IDS = Object.freeze(MODULES.map((module) => module.id));
