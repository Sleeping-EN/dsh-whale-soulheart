import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { MODULES } from '../src/core/modules.js';
import { DEFAULT_FEATURE_DIRECTORY } from '../src/core/feature-directory.js';
import { classifyReleaseStage, releaseInfo } from './lib/release-info.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const templatePath = path.join(root, 'src', 'client', 'index.js');
const outputPath = path.join(root, 'client.js');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let releaseStage = 'candidate';
try {
  const info = releaseInfo(packageJson.version);
  const zhNotes = fs.readFileSync(path.join(root, info.releaseNotes), 'utf8');
  const enNotes = fs.readFileSync(path.join(root, info.releaseNotesEn), 'utf8');
  releaseStage = classifyReleaseStage(zhNotes, enNotes) || 'candidate';
} catch {
  releaseStage = 'candidate';
}

// Windows checkouts with core.autocrlf produce CRLF in the template but the
// injected JSON is always LF. Compare/build semantically normalized LF text so
// a clean Windows checkout is not reported as stale because of EOL conversion.
const normalizeEol = (text) => text.replace(/\r\n/g, '\n');
const template = normalizeEol(fs.readFileSync(templatePath, 'utf8'));
let output = template
  .replace('/*__SOULHEART_MODULES__*/[]', JSON.stringify(MODULES, null, 2))
  .replace('/*__SOULHEART_FEATURE_DIRECTORY__*/[]', JSON.stringify(DEFAULT_FEATURE_DIRECTORY.directory(), null, 2))
  .replace('/*__SOULHEART_VERSION__*/""', JSON.stringify(packageJson.version))
  .replace('/*__SOULHEART_RELEASE_STAGE__*/""', JSON.stringify(releaseStage));

if (output.includes('__SOULHEART_MODULES__') || output.includes('__SOULHEART_FEATURE_DIRECTORY__') || output.includes('__SOULHEART_VERSION__') || output.includes('__SOULHEART_RELEASE_STAGE__')) {
  throw new Error('client template placeholders were not replaced');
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
  const current = fs.existsSync(outputPath) ? normalizeEol(fs.readFileSync(outputPath, 'utf8')) : '';
  if (current !== output) {
    process.stderr.write('client.js is stale: run "npm run build".\n');
    process.exit(1);
  }
  process.stdout.write('client.js matches the source and package version.\n');
} else {
  fs.writeFileSync(outputPath, output, 'utf8');
  process.stdout.write(`built client.js (${output.length} bytes, version ${packageJson.version})\n`);
}
