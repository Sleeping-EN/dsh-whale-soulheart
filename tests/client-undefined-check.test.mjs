import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUndefinedClientCalls } from '../scripts/lib/client-undefined.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8');

test('client static check finds a missing console-view reason helper but accepts declared helpers, methods and template expressions', () => {
  const broken = source.replace(
    'consoleReasonText(selectedView.targetState?.reason, lang)',
    'consoleViewReasonText(selectedView.targetState?.reason, lang)',
  );
  assert.notEqual(broken, source, 'fixture replacement must change the client source');
  const missing = findUndefinedClientCalls(broken);
  assert.ok(missing.includes('consoleViewReasonText'), `missing helper not reported: ${missing.join(', ')}`);
  assert.deepEqual(findUndefinedClientCalls(source), [], 'current client source has no undeclared bare calls');
  assert.deepEqual(findUndefinedClientCalls("const value = helper(1); function helper(x) { return `v=${x}`; }"), []);
  assert.deepEqual(findUndefinedClientCalls("const obj = { run(x) { return x; } }; obj.run(1);"), []);
});
