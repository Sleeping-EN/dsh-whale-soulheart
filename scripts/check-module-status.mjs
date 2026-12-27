#!/usr/bin/env node
/**
 * Release consistency check for module stages.
 *
 * Dashboard reads protocol/modules.json; README, the module-status doc and the
 * Wiki source snapshot each carry a machine-readable block. A future change
 * to any one module must update all four or this check fails.
 *
 * The repository copy of the Wiki page follows the current package minor:
 * docs/<major.minor>/wiki-scope-and-status.md (4.6 for this candidate).
 * An actual local Wiki checkout can additionally be verified by passing
 * --wiki <dir> (or SOULHEART_WIKI_DIR); the script compares that file with the
 * repository snapshot byte-for-normalized-newline.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateModulesManifest } from '../protocol/validate-modules.mjs';
import { MODULE_CAPABILITY_STAGES } from '../src/core/module-capabilities.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURRENT_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const WIKI_SNAPSHOT = `docs/${CURRENT_VERSION.split('.').slice(0, 2).join('.')}/wiki-scope-and-status.md`;
const MARKER_RE = /<!--\s*soulheart:module-status:v1\s*\r?\n([\s\S]*?)\r?\n-->/g;
const STAGES = new Set(Object.keys(MODULE_CAPABILITY_STAGES));
const LABELS = Object.fromEntries(Object.entries(MODULE_CAPABILITY_STAGES).map(([id, stage]) => [id, stage.label.zh]));
export const EXPECTED_MODULE_IDS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
const SOURCES = [
  'README.md',
  'README.en.md',
  'docs/a-h-module-status.md',
  WIKI_SNAPSHOT,
];
const STALE = [
  '文档协议 · 未接入',
  'Documented · not connected',
  '专用心情流程仍在规划中',
  'a dedicated mood workflow is still planned',
  '心跳只读',
  'Heartbeat is read-only',
  'A–H 与记忆未接入',
  'A–H and memory are not connected',
  'B–H 与记忆未接入',
];

function normalize(text) { return text.replace(/\r\n/g, '\n'); }

export function extractModuleStatus(text) {
  const matches = [...text.matchAll(MARKER_RE)];
  if (matches.length !== 1) return { ok: false, issues: [`expected exactly one module-status marker, found ${matches.length}`] };
  const map = {};
  const issues = [];
  for (const line of matches[0][1].split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const m = /^([A-Z])=(planned|research|partial|implemented)$/.exec(line.trim());
    if (!m) { issues.push(`malformed marker line: ${line.trim()}`); continue; }
    if (Object.hasOwn(map, m[1])) issues.push(`duplicate module id ${m[1]}`);
    map[m[1]] = m[2];
  }
  return issues.length ? { ok: false, issues, map } : { ok: true, map };
}

export function checkModuleStatus({ root = ROOT, wikiDir = null, readFile = (file) => fs.readFileSync(file, 'utf8'), exists = (file) => fs.existsSync(file) } = {}) {
  const issues = [];
  let manifest;
  try { manifest = JSON.parse(readFile(path.join(root, 'protocol/modules.json'))); }
  catch (error) { return { ok: false, issues: [`cannot read modules manifest: ${error.message}`] }; }
  const validation = validateModulesManifest(manifest);
  if (!validation.ok) issues.push('protocol/modules.json: ' + validation.issues.map((entry) => `${entry.path} ${entry.code}`).join('; '));
  const expected = Object.fromEntries((manifest.modules ?? []).map((module) => [module.id, module.capabilityStage]));
  const manifestIds = Object.keys(expected);
  if (manifestIds.join(',') !== EXPECTED_MODULE_IDS.join(',')) issues.push(`manifest must contain exactly modules ${EXPECTED_MODULE_IDS.join('–')} in order`);
  for (const [id, stage] of Object.entries(expected)) if (!STAGES.has(stage)) issues.push(`manifest ${id} has invalid capabilityStage ${stage}`);

  const parsed = {};
  for (const rel of SOURCES) {
    const target = path.join(root, rel);
    if (!exists(target)) { issues.push(`missing status source: ${rel}`); continue; }
    const text = readFile(target);
    const got = extractModuleStatus(text);
    if (!got.ok) { issues.push(`${rel}: ${got.issues.join('; ')}`); continue; }
    parsed[rel] = got.map;
    if (Object.keys(got.map).join(',') !== manifestIds.join(',')) issues.push(`${rel}: marker order/ids must match manifest order`);
    for (const [id, stage] of Object.entries(expected)) {
      if (got.map[id] !== stage) issues.push(`${rel}: ${id}=${got.map[id] ?? 'missing'} does not match manifest ${id}=${stage}`);
    }
    if (Object.keys(got.map).sort().join(',') !== Object.keys(expected).sort().join(',')) issues.push(`${rel}: marker ids differ from manifest`);
    if (rel !== 'README.en.md') {
      for (const [id, stage] of Object.entries(expected)) {
        // The Chinese status doc must also show the same stage in its human table.
        if (rel === 'docs/a-h-module-status.md') {
          const row = text.split(/\r?\n/).find((line) => line.startsWith(`| **${id}.`));
          if (!row) issues.push(`${rel}: missing module status row ${id}`);
          else if (!row.includes(`| **${LABELS[stage]}** |`)) issues.push(`${rel}: ${id} row does not show ${LABELS[stage]}`);
        }
      }
    }
  }

  for (const rel of SOURCES) {
    if (!exists(path.join(root, rel))) continue;
    const text = readFile(path.join(root, rel));
    for (const phrase of STALE) if (text.includes(phrase)) issues.push(`${rel}: stale module phrase: ${phrase}`);
  }
  // Dashboard must derive stages from the manifest, not a hardcoded generic status.
  const clientSource = path.join(root, 'src/client/index.js');
  if (exists(clientSource)) {
    const source = readFile(clientSource);
    for (const bad of ["'文档协议 · 未接入'", "'Documented · not connected'", "t('module.status')"]) {
      if (source.includes(bad)) issues.push(`src/client/index.js: hardcoded/old module status remains: ${bad}`);
    }
    if (!source.includes('module.capabilityStage')) issues.push('src/client/index.js does not read module.capabilityStage');
  }

  let wikiChecked = null;
  const snapshotPath = path.join(root, WIKI_SNAPSHOT);
  if (wikiDir) {
    const pagePath = path.join(path.resolve(wikiDir), 'Scope-and-Status.md');
    if (!exists(pagePath)) issues.push(`Wiki checkout has no Scope-and-Status.md: ${pagePath}`);
    else {
      const page = normalize(readFile(pagePath));
      const snapshot = exists(snapshotPath) ? normalize(readFile(snapshotPath)) : '';
      wikiChecked = pagePath;
      if (page !== snapshot) issues.push(`actual Wiki Scope-and-Status.md differs from ${WIKI_SNAPSHOT} snapshot`);
      const got = extractModuleStatus(page);
      if (!got.ok) issues.push(`Wiki page: ${got.issues.join('; ')}`);
    }
  }
  return { ok: issues.length === 0, issues, expected, wikiChecked };
}

function parseArgs(argv) {
  let wikiDir = process.env.SOULHEART_WIKI_DIR || null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--wiki') wikiDir = argv[++i] ?? '';
    else if (argv[i] === '--json') { /* accepted for consistency */ }
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (wikiDir === '') throw new Error('--wiki requires a directory');
  return { wikiDir };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { wikiDir } = parseArgs(process.argv.slice(2));
    const result = checkModuleStatus({ wikiDir });
    if (!result.ok) {
      console.error(result.issues.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(`module status consistency: ${Object.keys(result.expected).length} modules match Dashboard manifest, README (zh/en), module-status doc and Wiki source snapshot${result.wikiChecked ? ' + local Wiki checkout' : ''}.`);
    }
  } catch (error) {
    console.error(error?.message ?? String(error));
    process.exitCode = 2;
  }
}
