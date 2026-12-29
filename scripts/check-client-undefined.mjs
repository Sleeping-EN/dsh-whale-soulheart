#!/usr/bin/env node
/** Static check for bare, undeclared helper calls in both client source and built bundle. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUndefinedClientCalls } from './lib/client-undefined.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['src/client/index.js', 'client.js'];
let failed = false;
for (const relative of files) {
  const source = fs.readFileSync(path.join(root, relative), 'utf8');
  const missing = findUndefinedClientCalls(source);
  if (missing.length > 0) {
    failed = true;
    process.stderr.write(`${relative}: undeclared bare call(s): ${missing.join(', ')}\n`);
  } else {
    process.stdout.write(`${relative}: no undeclared bare calls\n`);
  }
}
if (failed) process.exit(1);
