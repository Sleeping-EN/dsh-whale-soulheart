import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const autonomyTools = fs.readFileSync(path.join(root, 'src', 'host', 'autonomous-life-tools.js'), 'utf8');
const consoleTools = fs.readFileSync(path.join(root, 'src', 'host', 'console-view-tools.js'), 'utf8');
const hTools = fs.readFileSync(path.join(root, 'src', 'host', 'h-memory-416-tools.js'), 'utf8');

test('R1-04: the target-gate error branch uses the defined reason helper and keeps recovery actions', () => {
  assert.equal(source.includes('consoleViewReasonText'), false);
  assert.equal(bundle.includes('consoleViewReasonText'), false);
  const start = source.indexOf('      function targetGate() {');
  const end = source.indexOf('      function handleTabKeyDown(event) {', start);
  assert.ok(start > 0 && end > start);
  const gate = source.slice(start, end);
  assert.ok(gate.includes('consoleReasonText(reason, lang)'));
  assert.ok(gate.includes('管理总览 / 选择或重绑'));
  assert.ok(gate.includes('＋ 接入已有个体'));
  assert.ok(gate.includes('不会自动回退到另一条鱼'));
});

test('R1-05: scope onboarding uses Host candidates, shows names and session, and offers a non-binding native-UUID preview', () => {
  const scopeStart = source.indexOf('    function ScopeBanner({ t, lang, data, call, onSnapshot, onRefresh }) {');
  const scopeEnd = source.indexOf('    function GProactivePanel(', scopeStart);
  assert.ok(scopeStart > 0 && scopeEnd > scopeStart);
  const banner = source.slice(scopeStart, scopeEnd);
  assert.ok(banner.includes("id: 'soulheart-scope-ref-input'"));
  assert.ok(banner.includes("id: 'soulheart-scope-ref-resolve'"));
  assert.ok(banner.includes("call('scope.resolve'"));
  assert.ok(banner.includes('不需要手填两套 ID'));
  assert.ok(banner.includes("id: 'soulheart-scope-selection-preview'"));
  const autoStart = source.indexOf('    function AutonomyPanel({ t, lang, data, call, onRefresh }) {');
  const autoEnd = source.indexOf('    function ScopeBanner(', autoStart);
  assert.ok(autoStart > 0 && autoEnd > autoStart);
  const autonomy = source.slice(autoStart, autoEnd);
  assert.equal(autonomy.includes("textField('soulheart-autonomy-workspace'"), false, 'workspace must not be a free-text id field');
  assert.equal(autonomy.includes("textField('soulheart-autonomy-session'"), false, 'session must not be a free-text id field');
  assert.ok(autonomy.includes("'soulheart-autonomy-workspace', className: 'soulheart-input'"));
  assert.ok(autonomy.includes("'soulheart-autonomy-session', className: 'soulheart-input'"));
  assert.ok(autonomy.includes('Host 已核实候选'));
  assert.ok(autonomy.includes('不需要手填两套 ID'));
});

test('R1-05: key Agent tool descriptions distinguish native DSH UUIDs from internal ws_ ids and derive scope from the session', () => {
  for (const needle of ['DSH registry UUIDs', 'Soulheart internal ws_...', 'neither is a tool argument']) {
    assert.ok(autonomyTools.includes(needle), `life tool description missing: ${needle}`);
    assert.ok(consoleTools.includes(needle), `console tool description missing: ${needle}`);
  }
  assert.ok(hTools.includes('DSH registry UUID or a manually supplied workspace id is never accepted'));
  assert.ok(hTools.includes('DSH registry UUIDs and Soulheart ws_... ids are different identifiers'));
});
