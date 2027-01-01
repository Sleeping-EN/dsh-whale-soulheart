import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { MODULES } from '../src/core/modules.js';
import { DEFAULT_FEATURE_DIRECTORY } from '../src/core/feature-directory.js';
import { classifyReleaseStage, releaseInfo } from './lib/release-info.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entryPath = path.join(root, 'src', 'client', 'entry.js');
const partsRoot = path.join(root, 'src', 'client', 'parts');
const manifestPath = path.join(partsRoot, 'manifest.json');
const sourcePath = path.join(root, 'src', 'client', 'index.js');
const outputPath = path.join(root, 'client.js');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const normalizeEol = (text) => text.replace(/\r\n/g, '\n');

let releaseStage = 'candidate';
try {
  const info = releaseInfo(packageJson.version);
  const zhNotes = fs.readFileSync(path.join(root, info.releaseNotes), 'utf8');
  const enNotes = fs.readFileSync(path.join(root, info.releaseNotesEn), 'utf8');
  releaseStage = classifyReleaseStage(zhNotes, enNotes) || 'candidate';
} catch {
  releaseStage = 'candidate';
}

const entry = normalizeEol(fs.readFileSync(entryPath, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/u, ''));
if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.orderedParts) || manifest.orderedParts.length === 0) {
  throw new Error('client parts manifest must be {schemaVersion:1, orderedParts:[...]} with at least one part');
}
const seen = new Set();
const parts = manifest.orderedParts.map((name) => {
  if (typeof name !== 'string' || !/^[0-9A-Za-z._-]+\.js$/.test(name) || seen.has(name)) {
    throw new Error(`invalid or duplicate client part: ${JSON.stringify(name)}`);
  }
  seen.add(name);
  const file = path.join(partsRoot, name);
  if (!fs.existsSync(file)) throw new Error(`client part is missing: ${name}`);
  const text = normalizeEol(fs.readFileSync(file, 'utf8'));
  if (!text) throw new Error(`client part is empty: ${name}`);
  return text;
});
const marker = '/*__SOULHEART_CLIENT_PARTS__*/';
if (!entry.includes(marker)) throw new Error('entry template is missing the parts marker');
const template = entry.replace(marker, parts.join(''));

let output = template
  .replace('/*__SOULHEART_MODULES__*/[]', JSON.stringify(MODULES, null, 2))
  .replace('/*__SOULHEART_FEATURE_DIRECTORY__*/[]', JSON.stringify(DEFAULT_FEATURE_DIRECTORY.directory(), null, 2))
  .replace('/*__SOULHEART_VERSION__*/""', JSON.stringify(packageJson.version))
  .replace('/*__SOULHEART_RELEASE_STAGE__*/""', JSON.stringify(releaseStage));

if (template.includes(marker)) {
  throw new Error('client parts marker was not replaced');
}
if (output.includes('__SOULHEART_MODULES__') || output.includes('__SOULHEART_FEATURE_DIRECTORY__') || output.includes('__SOULHEART_VERSION__') || output.includes('__SOULHEART_RELEASE_STAGE__')) {
  throw new Error('client output placeholders were not replaced');
}

// A stale string comparison once accepted a template with unbalanced
// parentheses, so validate syntax before writing or reporting a match.
for (const [label, text] of [['src/client/index.js', template], ['client.js', output]]) {
  try {
    new vm.Script(text, { filename: label });
  } catch (error) {
    process.stderr.write(`client syntax error in ${label}: ${error.message}\n`);
    process.exit(1);
  }
}

if (process.argv.includes('--check')) {
  const currentSource = fs.existsSync(sourcePath) ? normalizeEol(fs.readFileSync(sourcePath, 'utf8')) : '';
  if (currentSource !== template) {
    process.stderr.write('src/client/index.js is stale: run "npm run build".\n');
    process.exit(1);
  }
  const current = fs.existsSync(outputPath) ? normalizeEol(fs.readFileSync(outputPath, 'utf8')) : '';
  if (current !== output) {
    process.stderr.write('client.js is stale: run "npm run build".\n');
    process.exit(1);
  }
  process.stdout.write('client.js matches the source and package version.\n');
} else {
  fs.writeFileSync(sourcePath, template, 'utf8');
  fs.writeFileSync(outputPath, output, 'utf8');
  process.stdout.write(`built client.js (${output.length} bytes, version ${packageJson.version})\n`);
}
