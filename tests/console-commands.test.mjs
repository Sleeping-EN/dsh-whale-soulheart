import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseConsoleCommand, consoleCommandCoverage, resolveConsoleCardName,
} from '../src/core/console-commands.js';

test('Q525 published Chinese templates cover add/rename/move/hide/restore/copy/card', () => {
  assert.deepEqual(parseConsoleCommand('给鲸鲸加一个总览').command, { type: 'add-view', targetName: '鲸鲸' });
  assert.deepEqual(parseConsoleCommand('给鲸鲸加一个总览，叫鲸鲸的小屋').command, { type: 'add-view', targetName: '鲸鲸', label: '鲸鲸的小屋' });
  assert.deepEqual(parseConsoleCommand('把当前总览改成鲸鲸的小屋').command, { type: 'rename-view', targetName: null, label: '鲸鲸的小屋' });
  assert.deepEqual(parseConsoleCommand('把第二页移到最前').command, { type: 'move-view', targetName: '第二页', position: 'front' });
  assert.deepEqual(parseConsoleCommand('把工作页后移').command, { type: 'move-view', targetName: '工作页', position: 'down' });
  assert.deepEqual(parseConsoleCommand('隐藏工作页').command, { type: 'hide-view', targetName: '工作页' });
  assert.deepEqual(parseConsoleCommand('隐藏当前总览').command, { type: 'hide-view', targetName: null });
  assert.deepEqual(parseConsoleCommand('恢复工作页').command, { type: 'restore-view', targetName: '工作页' });
  assert.deepEqual(parseConsoleCommand('只复制鱼鱼的卡片布局给鲸鲸').command, { type: 'copy-layout', sourceName: '鱼鱼', targetName: '鲸鲸' });
  assert.deepEqual(parseConsoleCommand('把日记卡加到当前页').command, { type: 'add-card', cardId: 'f-diary-summary', targetName: null });
  assert.deepEqual(parseConsoleCommand('把心跳卡加到鱼鱼页').command, { type: 'add-card', cardId: 'heartbeat', targetName: '鱼鱼页' });
});

test('Q525 English templates are real and fail closed for unsupported prose', () => {
  assert.deepEqual(parseConsoleCommand('Add an overview for 鲸鲸', { lang: 'en' }).command, { type: 'add-view', targetName: '鲸鲸' });
  assert.deepEqual(parseConsoleCommand('Rename the current overview to 鲸鲸的小屋', { lang: 'en' }).command, { type: 'rename-view', targetName: null, label: '鲸鲸的小屋' });
  assert.deepEqual(parseConsoleCommand('Move page 2 to the front', { lang: 'en' }).command, { type: 'move-view', targetName: 'page 2', position: 'front' });
  assert.deepEqual(parseConsoleCommand('Hide 工作页', { lang: 'en' }).command, { type: 'hide-view', targetName: '工作页' });
  assert.deepEqual(parseConsoleCommand('Show 工作页', { lang: 'en' }).command, { type: 'restore-view', targetName: '工作页' });
  assert.deepEqual(parseConsoleCommand('Copy only the card layout from 鱼鱼 to 鲸鲸', { lang: 'en' }).command, { type: 'copy-layout', sourceName: '鱼鱼', targetName: '鲸鲸' });
  assert.deepEqual(parseConsoleCommand('Add the diary card to the current page', { lang: 'en' }).command, { type: 'add-card', cardId: 'f-diary-summary', targetName: null });
  assert.equal(parseConsoleCommand('请帮我优化一下整个界面，看着办').ok, false);
  assert.equal(parseConsoleCommand('请帮我优化一下整个界面，看着办').code, 'wish-unparsed');
  assert.equal(parseConsoleCommand('do something clever with my fish').code, 'wish-unparsed');
  assert.equal(parseConsoleCommand('').code, 'wish-required');
  assert.equal(parseConsoleCommand('把不存在的卡加到当前页').ok, false);
});

test('card aliases are explicit and coverage is published without claiming full NLU', () => {
  assert.equal(resolveConsoleCardName('diary'), 'f-diary-summary');
  assert.equal(resolveConsoleCardName('日记卡'), 'f-diary-summary');
  assert.equal(resolveConsoleCardName('心跳'), 'heartbeat');
  assert.equal(resolveConsoleCardName('unknown-card'), null);
  const coverage = consoleCommandCoverage();
  assert.deepEqual(coverage.languages, ['zh', 'en']);
  assert.equal(coverage.fullNaturalLanguage, false);
  assert.equal(coverage.model, 'deterministic-templates');
  assert.ok(coverage.cases.includes('copy-layout'));
  assert.ok(coverage.examples.zh.some((line) => line.includes('日记')));
  assert.ok(coverage.examples.en.some((line) => /copy/i.test(line)));
});

test('R2-01: add-card keeps complete custom names, quotes, suffixes and current-page words in both languages', () => {
  const zhCases = [
    ['把日记卡加到工作页', '工作页'],
    ['把日记卡加到工作总览', '工作总览'],
    ['把日记卡加到工作视图', '工作视图'],
    ['把日记卡加到「工作页」', '工作页'],
    ['把日记卡加到“工作总览”', '工作总览'],
    ['给工作页加一张日记卡', '工作页'],
    ['把日记卡加到当前页', null],
  ];
  for (const [text, targetName] of zhCases) {
    assert.deepEqual(parseConsoleCommand(text).command, {
      type: 'add-card', cardId: 'f-diary-summary', targetName,
    }, text);
  }
  const enCases = [
    ['Add the diary card to Work Page', 'Work Page'],
    ['Add the diary card to the Work Page', 'Work Page'],
    ['Add the diary card to "Work Page"', 'Work Page'],
    ["Add the diary card to 'Work Page'", 'Work Page'],
    ['Add the diary card to Work', 'Work'],
    ['Add the diary card to the current page', null],
    ['Add the diary card to current page', null],
  ];
  for (const [text, targetName] of enCases) {
    assert.deepEqual(parseConsoleCommand(text, { lang: 'en' }).command, {
      type: 'add-card', cardId: 'f-diary-summary', targetName,
    }, text);
  }
});
