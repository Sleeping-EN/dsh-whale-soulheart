import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');

test('R2-04: B/D/E previews scroll the pending result into view without confirming or stealing focus', () => {
  const start = source.indexOf('function BdePreviewPanel');
  assert.notEqual(start, -1);
  const end = source.indexOf('function SleepPanel', start);
  const panel = source.slice(start, end);
  assert.match(panel, /React\.useRef\(null\)/);
  assert.match(panel, /React\.useEffect\(\(\) => \{/);
  assert.match(panel, /scrollIntoView\(\{ block: 'nearest' \}\)/);
  assert.match(panel, /id: 'soulheart-bde-preview'/);
  assert.doesNotMatch(panel, /\.focus\(/, 'showing a preview must not move keyboard focus');
  const effectStart = panel.indexOf('React.useEffect');
  const effectEnd = panel.indexOf('}, [previewKey]);', effectStart);
  const effect = panel.slice(effectStart, effectEnd);
  assert.doesNotMatch(effect, /onConfirm|onCancel|call\(|confirm\(/, 'scrolling is not confirmation');
  assert.equal((source.match(/h\(BdePreviewPanel/g) ?? []).length, 3, 'B sleep, D days and E dates use the shared panel');
});

test('R2-04: C Agent settings use a real controlled button (mouse and keyboard), not a details summary', () => {
  const start = source.indexOf("const [agentFields, setAgentFields] = React.useState");
  assert.notEqual(start, -1);
  assert.match(source, /const \[agentSettingsOpen, setAgentSettingsOpen\] = React\.useState\(false\)/);
  const sectionStart = source.indexOf('const agentDetails = agentKnown');
  const sectionEnd = source.indexOf('return h(\'div\', panelProps', sectionStart);
  const section = source.slice(sectionStart, sectionEnd);
  assert.doesNotMatch(section, /<details|h\('details'|h\('summary'/);
  assert.match(section, /id: 'soulheart-agent-settings-toggle'/);
  assert.match(section, /'aria-expanded': agentSettingsOpen/);
  assert.match(section, /'aria-controls': 'soulheart-agent-settings'/);
  assert.match(section, /setAgentSettingsOpen\(\(open\) => !open\)/);
  assert.match(section, /id: 'soulheart-agent-settings'/);
  assert.equal(source.includes("'mood.settingsShow': '展开 Agent 设置：基线 / 强度 / 半衰期'"), true);
  assert.equal(source.includes("'mood.settingsShow': 'Show Agent settings: baseline / intensity / half-life'"), true);
});

test('R2-04: state refresh paths contain no automatic focus into chat, form submit or synthetic send', () => {
  assert.equal(/autoFocus/.test(source), false);
  assert.equal(/dispatchEvent|new KeyboardEvent|requestSubmit/.test(source), false);
  const focusCalls = [...source.matchAll(/\.focus\(/g)].map((match) => match.index);
  // 5.1.0 adds deliberate accessible focus management in the new shell
  // (modal focus trap/return, search overlay, and focus on the page heading
  // after an explicit in-panel navigation). The legacy constraint stays on
  // the old shell; the new code is separately constrained below.
  const controlCenterStart = source.indexOf('const SH51_STYLE');
  assert.notEqual(controlCenterStart, -1, '5.1.0 control centre source is present');
  // Legacy code still has no form submission. The new shell may use a real
  // form for the explicit rename dialog, but only with preventDefault and
  // never for implicit chat send/refresh. Keep both halves constrained.
  assert.equal(/onSubmit/.test(source.slice(0, controlCenterStart)), false, 'no form submission in legacy shell');
  const newOnSubmit = [...source.matchAll(/onSubmit/g)].map((match) => match.index).filter((index) => index >= controlCenterStart);
  for (const index of newOnSubmit) {
    const context = source.slice(Math.max(0, index - 260), index + 520);
    assert.match(context, /event\.preventDefault\(\)/, '5.1.0 form submission is explicit and cancelled');
    assert.doesNotMatch(context, /chat|send-button|composer/i, '5.1.0 forms never submit chat');
  }
  const legacyFocusCalls = focusCalls.filter((index) => index < controlCenterStart);
  assert.ok(legacyFocusCalls.length <= 2, `unexpected legacy focus calls: ${legacyFocusCalls.length}`);
  for (const index of legacyFocusCalls) {
    const context = source.slice(Math.max(0, index - 260), index + 80);
    assert.match(context, /soulheart-tab-button|soulheart-scope-banner|focusable/,
      'legacy focus is only moved by an explicit tab or scope-binding navigation');
  }
  const newFocusCalls = focusCalls.filter((index) => index >= controlCenterStart);
  assert.ok(newFocusCalls.length <= 40, `unexpected 5.1.0 focus calls: ${newFocusCalls.length}`);
  for (const index of newFocusCalls) {
    // R1's QuickAuth drawer wraps its trap in a helper; drawerRef sits just
    // beyond the old 900-character window, so use a slightly wider one.
    const context = source.slice(Math.max(0, index - 1300), index + 140);
    // R1 adds explicit focus into the opened individual-management menu. Its
    // effect is anchored by menuRef/menuOpen and still stays out of chat.
    assert.match(context, /Sh51|sh51-|panelRef|restoreRef|inputRef|heading|editorRef|returnFocusRef|triggerRef|keepBtnRef|focusNode|menuRef|menuOpen|menuButtonRef|drawerRef/,
      '5.1.0 focus calls belong to its explicit shell, search or modal focus management');
    assert.doesNotMatch(context, /chat-input|message-input|composer|send-button/i,
      '5.1.0 focus management must not focus the chat composer or send controls');
  }
  assert.match(source, /id: 'soulheart-refresh-all'/);
  const refreshStart = source.indexOf("id: 'soulheart-refresh-all'");
  const refreshBlock = source.slice(refreshStart - 200, refreshStart + 260);
  assert.doesNotMatch(refreshBlock, /\.focus\(|onSubmit|dispatchEvent/, 'the explicit refresh must not focus chat or send anything');
});
