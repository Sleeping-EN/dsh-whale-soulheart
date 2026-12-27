#!/usr/bin/env node
/**
 * Soulheart 4.11 offline reader for open individual-profile exports.
 *
 * This file intentionally imports ONLY Node.js built-ins. It does not load
 * DeepSeek Harness, Soulheart, a database, or any plugin, and it never imports
 * or applies content. Run:
 *   node examples/continuity-offline-reader.mjs <export.json> [--json]
 * It verifies SHA-256 integrity over the exported document and snapshot, then
 * prints what is carried, what is only a local reference, and what is missing.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return 'null';
}
function sha256(text) { return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex'); }
function snapshotFromDocument(document) {
  if (document?.format === 'soulheart-individual-profile' && document.snapshot && typeof document.snapshot === 'object') return document.snapshot;
  if (document?.format === 'soulheart-continuity-snapshot') return document;
  return null;
}
function snapshotDigestTarget(snapshot) {
  return {
    format: snapshot.format, schemaVersion: snapshot.schemaVersion, snapshotId: snapshot.snapshotId,
    individualId: snapshot.individualId, baselineId: snapshot.baselineId, baselineRevision: snapshot.baselineRevision,
    sourceVersion: snapshot.sourceVersion, title: snapshot.title ?? null, createdAt: snapshot.createdAt,
    items: snapshot.items ?? [], moduleReferences: snapshot.moduleReferences ?? [], timeline: snapshot.timeline ?? [],
    markers: snapshot.markers ?? [], localReferences: snapshot.localReferences ?? [],
  };
}
function snapshotIntegrity(snapshot) { return sha256(canonicalJson(snapshotDigestTarget(snapshot))); }
function exportIntegrity(document) {
  return sha256(canonicalJson({
    format: document.format, schemaVersion: document.schemaVersion, exportedAt: document.exportedAt,
    snapshot: snapshotDigestTarget(document.snapshot), dependencies: document.dependencies ?? [],
    omitted: document.omitted ?? [], recoveryInstructions: document.recoveryInstructions ?? [],
  }));
}

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const file = args.find((arg) => !arg.startsWith('--'));
if (!file) {
  console.error('usage: node examples/continuity-offline-reader.mjs <export.json> [--json]');
  process.exit(2);
}
let document;
try { document = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (error) {
  console.error(`cannot read export: ${error.code ?? error.name ?? 'parse-error'}`);
  process.exit(2);
}
const snapshot = snapshotFromDocument(document);
const snapshotOk = Boolean(snapshot) && snapshot.format === 'soulheart-continuity-snapshot'
  && snapshot.schemaVersion === 1 && snapshotIntegrity(snapshot) === snapshot.integrity;
const isExport = document?.format === 'soulheart-individual-profile';
const exportOk = !isExport || (document.schemaVersion === 1 && typeof document.integrity === 'string' && exportIntegrity(document) === document.integrity);
const items = snapshot?.items ?? [];
const references = items.filter((entry) => entry.carryMode !== 'copy' || !entry.item || entry.item.redacted);
const carried = items.filter((entry) => entry.carryMode === 'copy' && entry.item && !entry.item.redacted);
const moduleReferences = snapshot?.moduleReferences ?? [];
const uncopiedModuleReferences = moduleReferences.filter((entry) => !entry.copied);
const omitted = document?.omitted ?? [];
const dependencies = document?.dependencies ?? [];
const instructions = document?.recoveryInstructions ?? [];
const result = {
  tool: 'soulheart-continuity-offline-reader', readOnly: true, requiresPlugin: false,
  valid: snapshotOk && exportOk, snapshotIntegrity: snapshotOk ? 'valid' : 'invalid',
  exportIntegrity: isExport ? (exportOk ? 'valid' : 'invalid') : 'not-applicable',
  format: document?.format ?? null, schemaVersion: document?.schemaVersion ?? null,
  title: snapshot?.title ?? null, snapshotId: snapshot?.snapshotId ?? null,
  status: snapshot?.status ?? null, confirmedAt: snapshot?.confirmedAt ?? null, imported: snapshot?.imported === true,
  itemCount: items.length, carriedCopyCount: carried.length, referenceCount: references.length,
  moduleReferenceCount: moduleReferences.length, uncopiedModuleReferenceCount: uncopiedModuleReferences.length,
  omitted, dependencies, recoveryInstructions: instructions,
  items: items.map((entry) => ({
    sourceItemId: entry.sourceItemId, group: entry.group, subject: entry.subject, carryMode: entry.carryMode,
    unverified: entry.unverified === true, originRedacted: entry.originRedacted === true,
    label: entry.item?.label ?? null, sampleKind: entry.item?.sampleKind ?? null,
    currentText: entry.carryMode === 'copy' && entry.item ? entry.item.current?.text ?? null : null,
    originalText: entry.carryMode === 'copy' && entry.item ? entry.item.original?.text ?? null : null,
  })),
  moduleReferences: moduleReferences.map((entry) => ({
    module: entry.module, originId: entry.originId, label: entry.label ?? null, copied: entry.copied === true,
    available: entry.available !== false, unverified: entry.unverified === true,
  })),
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  console.log('Soulheart 4.11 offline reader — read-only, no plugin imported');
  console.log(`Valid: ${result.valid} (snapshot ${result.snapshotIntegrity}, export ${result.exportIntegrity})`);
  console.log(`Title: ${result.title ?? '(none)'} | snapshot: ${result.snapshotId ?? '(none)'} | status: ${result.status ?? '(none)'}`);
  console.log(`Items: ${result.itemCount}; carried copies: ${result.carriedCopyCount}; uncopied/missing copies: ${result.referenceCount}; module references (uncopied): ${result.uncopiedModuleReferenceCount}`);
  console.log('\nCarried content:');
  if (carried.length === 0) console.log('  (none)');
  for (const entry of carried) {
    console.log(`  - [${entry.group}/${entry.subject}/${entry.item.sampleKind}] ${entry.item.label}: ${String(entry.item.current?.text ?? '').replace(/\n/g, ' ')}`);
    if (entry.item.original?.text && entry.item.original.text !== entry.item.current?.text) console.log(`    original: ${String(entry.item.original.text).replace(/\n/g, ' ')}`);
  }
  console.log('\nReferences without a carried copy (may be missing outside the original device):');
  if (references.length === 0) console.log('  (none)');
  for (const entry of references) console.log(`  - ${entry.group}/${entry.subject}: ${entry.sourceItemId} (${entry.originRedacted ? 'redacted' : 'reference only'})`);
  console.log('\nUncopied module references:');
  if (uncopiedModuleReferences.length === 0) console.log('  (none)');
  for (const entry of uncopiedModuleReferences) console.log(`  - ${entry.module} / ${entry.label ?? entry.originId}${entry.available === false ? ' (unavailable at export)' : ''}`);
  console.log('\nNot exported / missing dependencies:');
  if (omitted.length === 0) console.log('  (none)');
  for (const entry of omitted) console.log(`  - ${entry.code}: ${entry.detail ?? entry.label ?? ''}`);
  console.log('\nDependencies:');
  for (const entry of dependencies) console.log(`  - ${entry.kind}/${entry.name ?? ''} ${entry.minimum ?? ''}: ${entry.detail ?? ''}`);
  console.log('\nRecovery notes:');
  for (const line of instructions) console.log(`  - ${line}`);
  console.log('\nNo grants were restored; this reader never imports or applies content.');
}
process.exit(result.valid ? 0 : 3);
