#!/usr/bin/env node
/**
 * Standalone Q600 reader. Uses only Node built-ins. It validates the portable
 * archive checksum and prints the archive's plain-text rendition / one entry.
 * It never imports DSH, Soulheart runtime code, SQLite, a model or the network.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  process.stdout.write('Usage: node examples/h-memory-portable-reader.mjs <archive.json> [memoryId]\n');
  process.exit(0);
}
const file = args[0];
const memoryId = args.find((arg, index) => index > 0 && !arg.startsWith('--')) ?? null;
const archive = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
if (!archive || archive.format !== 'soulheart-h-memory-portable') {
  process.stderr.write('Not a Soulheart H portable archive.\n'); process.exit(1);
}
if (archive.schemaVersion !== 1) {
  process.stderr.write(`Unsupported archive schema ${archive.schemaVersion}; this reader supports schema 1 only.\n`); process.exit(1);
}
const payload = {
  format: archive.format, schemaVersion: archive.schemaVersion, archiveId: archive.archiveId,
  exportedAt: archive.exportedAt, scopeId: archive.scopeId, generator: archive.generator,
  mode: archive.mode, privacy: archive.privacy, fieldDocs: archive.fieldDocs, manifest: archive.manifest,
  limitations: archive.limitations, package: archive.package, extensions: archive.extensions, readable: archive.readable,
};
const actual = crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
if (archive.checksum?.algorithm !== 'sha256' || archive.checksum?.value !== actual) {
  process.stderr.write(`Checksum mismatch: expected ${archive.checksum?.value ?? '(missing)'}, computed ${actual}.\n`); process.exit(1);
}
const markdown = typeof archive.readable?.markdown === 'string' ? archive.readable.markdown : '';
if (!markdown) { process.stderr.write('Archive has no plain-text rendition.\n'); process.exit(1); }
process.stdout.write(`Archive verified: ${archive.format} schema v${archive.schemaVersion} · ${archive.mode} · ${archive.checksum.value}\n\n`);
if (!memoryId) {
  process.stdout.write(markdown);
} else {
  const needle = `## 记忆 ${memoryId}`;
  const start = markdown.indexOf(needle);
  if (start < 0) { process.stderr.write(`Memory not found: ${memoryId}\n`); process.exit(1); }
  const next = markdown.indexOf('\n## 记忆 ', start + needle.length);
  process.stdout.write(markdown.slice(start, next < 0 ? undefined : next));
}
