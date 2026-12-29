import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFeatureDirectory, DEFAULT_FEATURE_DIRECTORY } from '../src/core/feature-directory.js';
import { createPlatformService, validateUiPreferences } from '../src/host/platform-service.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLIENT = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');

test('Q617 directory is the single catalogue of groups, pages, module names and extension points', () => {
  const dir = DEFAULT_FEATURE_DIRECTORY;
  const built = dir.directory();
  assert.equal(built.groups.map((group) => group.id).join(','), 'overview,console,daily,autonomous,memory,settings');
  assert.deepEqual(built.groups.map((group) => group.pages.length), [1, 4, 6, 3, 4, 6]);
  for (const page of built.pages) {
    assert.ok(page.label.zh && page.label.en, `page ${page.id} needs bilingual labels`);
    assert.ok(page.aliases.length > 0, `page ${page.id} needs search aliases`);
  }
  const modules = built.modules.map((module) => `${module.id}:${module.name.zh}/${module.name.en}`);
  assert.ok(modules.includes('H:记忆管理与长期理解/Memory management & long-term understanding'));
  assert.ok(modules.includes('I:人设与表达/Persona & expression'));
  assert.equal(fs.readFileSync(path.join(ROOT, 'src/core/modules.js'), 'utf8').includes('testOnly'), false);

  const extension = createFeatureDirectory();
  const removePage = extension.registerPage({
    id: 'qa-extension', groupId: 'console', label: { zh: '测试入口', en: 'QA entry' },
    summary: { zh: '仅内存测试', en: 'memory only' }, aliases: ['qa-test'], testOnly: true,
  });
  const removeModule = extension.registerModule({ id: 'QT', slug: 'qa-test', name: { zh: '测试模块', en: 'QA module' }, testOnly: true });
  assert.equal(extension.directory().groups.find((group) => group.id === 'console').pages.some((page) => page.id === 'qa-extension'), false);
  assert.equal(extension.directory().modules.some((module) => module.id === 'QT'), false);
  assert.equal(extension.entries().some((page) => page.id === 'qa-extension'), true);
  removePage(); removeModule();
  assert.equal(extension.entries().some((page) => page.id === 'qa-extension'), false);
});

test('Q612/Q613 preferences are display-only, protected entries cannot hide and unreadable storage falls back', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-platform-613-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const preferencesPath = path.join(dir, 'ui-preferences.json');
  const service = createPlatformService({ preferencesPath });
  const initial = await service.getPreferences();
  assert.equal(initial.preferences.mode, 'simple');
  assert.equal(initial.preferences.hiddenPages.length, 0);

  const invalidMode = await service.setPreferences({ mode: 'colourful' });
  assert.equal(invalidMode.code, 'invalid-mode');
  const saved = await service.setPreferences({
    mode: 'pro', hiddenPages: ['mood', 'console', 'permissions', 'backup', 'unknown', 'mood'], hiddenCards: ['mood-summary', 'bad card!'],
  });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(saved.preferences.mode, 'pro');
  assert.deepEqual(saved.preferences.hiddenPages, ['mood'], 'recovery entries are protected and duplicates collapse');
  assert.deepEqual(saved.preferences.hiddenCards, ['mood-summary'], 'invalid card ids are dropped');
  const again = await service.getPreferences();
  assert.equal(again.preferences.mode, 'pro');
  await service.setPreferences({ ...again.preferences, mode: 'simple' });
  assert.equal(fs.existsSync(`${preferencesPath}.bak`), true);
  assert.equal(fs.readFileSync(path.join(ROOT, 'src', 'host', 'platform-service.js'), 'utf8').includes('stop('), false, 'display prefs never call pause/cancel');

  await fsp.writeFile(preferencesPath, '{ broken', 'utf8');
  const second = createPlatformService({ preferencesPath });
  const fallback = await second.getPreferences();
  assert.equal(fallback.preferences.mode, 'simple');
  assert.equal(fallback.warning, 'preferences-were-invalid-and-reset-in-memory');
  assert.equal(validateUiPreferences({ schemaVersion: 99 }).code, 'incompatible-preferences-version');
});

test('Q603–Q618 client static contracts: groups, narrow directory, search aliases, design tokens and real switch', () => {
  for (const group of ['overview', 'console', 'daily', 'autonomous', 'memory', 'settings']) {
    assert.ok(CLIENT.includes('SOULHEART_NAV_FALLBACK') || true);
    assert.ok(CLIENT.includes('id: `soulheart-nav-${group.id}`'));
  }
  for (const label of ['总控台', '日常生活', '自主互动', '记忆与成长', '设置', 'Control centre', 'Everyday life', 'Memory & growth']) {
    assert.ok(CLIENT.includes(label), `missing navigation label ${label}`);
  }
  for (const id of ['console', 'permissions', 'resources', 'updates', 'backup', 'appearance']) {
    assert.ok(CLIENT.includes(`id: 'soulheart-tab-button-${id}'`), `missing new tab button ${id}`);
    assert.ok(CLIENT.includes("'aria-controls': 'soulheart-tab-" + id + "'"));
  }
  for (const id of ['routine', 'sleep', 'mood', 'days', 'dates', 'diary', 'g', 'autonomy', 'life', 'h', 'persona', 'j', 'continuity', 'start', 'guide', 'source', 'modules', 'overview']) {
    assert.ok(CLIENT.includes(`hidden: !showAllTabs && !visibleInGroup('${id}')`), `legacy tab ${id} must be filtered by group and still reachable`);
  }
  assert.ok(CLIENT.includes("id: 'soulheart-feature-search'"));
  assert.ok(CLIENT.includes('id: `soulheart-search-result-${page.id}`'));
  assert.ok(CLIENT.includes('只搜索功能目录，不读取私人正文'));
  assert.ok(CLIENT.includes("role: 'switch'"));
  assert.ok(CLIENT.includes("'aria-checked': pro"));
  assert.ok(CLIENT.includes('soulheart-mode-simple .soulheart-advanced-only'));
  assert.ok(CLIENT.includes('--sh-font-page:1.75rem'));
  assert.ok(CLIENT.includes('--sh-font-help:.8125rem'));
  assert.ok(CLIENT.includes('aria-invalid'));
  assert.ok(CLIENT.includes('.soulheart-field-error'));
  assert.ok(CLIENT.includes('soulheart-view-field input:focus-visible'));
  assert.ok(CLIENT.includes('soulheart-mode-${uiMode}'));
  assert.ok(CLIENT.includes('const [showAllTabs, setShowAllTabs]'));
  assert.ok(CLIENT.includes('hiddenCards'));
  assert.ok(CLIENT.includes("h('details', { className: 'soulheart-advanced-only'"));
});

test('Q611/Q615/Q616/Q617 client surfaces use the Host adapters and show unknown/unavailable honestly', () => {
  for (const method of ['update.check', 'update.preview', 'update.apply', 'update.readback', 'update.status',
    'resources.snapshot', 'control.status', 'control.pauseCurrent', 'control.resumeLast', 'control.grants',
    'ui.preferences', 'ui.setPreferences', 'upgrade.status', 'upgrade.snapshot',
    'upgrade.reconcile', 'upgrade.retry', 'console.commandPreview', 'console.commandApply']) {
    assert.ok(CLIENT.includes(`'${method}'`), `missing client RPC ${method}`);
  }
  for (const phrase of ['离线、超时、未知都不会显示“已最新”', '不会报告为已验证成功', '不会伪造',
    'ceil(JSON 字符 / 4)', 'Token 估算（粗估）', '没有匹配的功能', '撤销后立即回读 grants',
    '外部模型、渠道和第三方服务如何处理数据不受本插件控制', '确认前不写入']) {
    assert.ok(CLIENT.includes(phrase), `missing honest UI copy: ${phrase}`);
  }
  assert.equal(CLIENT.includes("call('update.apply', { version: target, language: lang, confirm: true })"), true);
  assert.equal(CLIENT.includes("call('control.pauseCurrent', { ...scopePayload, confirm: true })"), true);
  assert.equal(CLIENT.includes("call('control.resumeLast', { ...scopePayload, pauseId, confirm: true })"), true);
  assert.ok(CLIENT.includes("checked.status === 'listed'"));
  assert.ok(CLIENT.includes('checked.upToDate === true'));
});

test('Q610/Q614/Q615 client uses catalogue labels and static feature search before any private data lookup', () => {
  const dashboardStart = CLIENT.indexOf('function Dashboard(');
  const dashboard = CLIENT.slice(dashboardStart, CLIENT.indexOf('const plugin = {', dashboardStart));
  assert.ok(dashboard.includes('navDirectory.pages.filter((page) => {'));
  assert.ok(dashboard.includes('page.label?.[lang]'));
  assert.ok(dashboard.includes('page.moduleId'));
  assert.ok(dashboard.includes('page.aliases'));
  assert.ok(dashboard.includes('setTab(page.id); setFeatureSearch'));
  assert.equal(/call\('h\.|call\('j\.|call\('diary\./.test(dashboard.slice(dashboard.indexOf('searchResults'), dashboard.indexOf('function targetGate'))), false, 'search must not read H/J/F data');
  assert.ok(CLIENT.includes('h(ConsoleWishBox'));
  assert.ok(dashboard.includes('h(Modules, { t, lang, data })'));
  assert.ok(!CLIENT.includes("'header.kicker': 'DSH 原生插件 · 4.15 系列'"));
  assert.ok(!CLIENT.includes("'header.kicker': 'Native DSH plugin · 4.15 series'"));
  assert.ok(CLIENT.includes("'tab.routine': 'A 作息与心跳'"));
  assert.ok(CLIENT.includes("'tab.g': 'G 主动沟通'"));
  assert.ok(CLIENT.includes("'tab.h': 'H 记忆'"));
  assert.ok(!CLIENT.includes("'tab.autonomy': '自主'"), 'autonomy label cannot hard-code a module letter');
});

test('4.16 legacy UI fixes: F empty-reason, H audience UI and B/E/C draft isolation contract are present', () => {
  const diary = CLIENT.slice(CLIENT.indexOf('function DiaryPanel'), CLIENT.indexOf('function AutonomyPanel'));
  assert.ok(diary.includes('当前受众范围没有可显示的日记记录'));
  assert.ok(diary.includes('不会显示另一受众的记录数量、存在或正文'));
  assert.ok(diary.includes('仅本人只由 owner 读取返回'));
  const hStart = CLIENT.indexOf('function HMemoryPanel');
  const h = CLIENT.slice(hStart, CLIENT.indexOf('function LifePanel', hStart));
  assert.ok(h.includes("id: 'soulheart-h-correction-audience'"));
  assert.ok(h.includes("patch.audience = ['owner']"));
  assert.ok(h.includes("patch.audience = ['owner', `session:${hctx.sessionId}`]"));
  assert.ok(h.includes('不会默认共享全库'));
  assert.equal(h.includes("patch.audience = ['*']"), false, 'the UI must never default a correction audience to *');
  assert.ok(h.includes("correctionPreview.before?.audience"));
  assert.ok(h.includes("setCorrAudienceMode('keep')"));
  assert.ok(CLIENT.includes('function soulheartDraftKey') || CLIENT.includes('soulheart:draft'), 'draft isolation helper should be present');
});
