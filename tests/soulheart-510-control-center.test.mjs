import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FEATURE_PAGES } from '../src/core/feature-directory.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const partsDir = 'src/client/parts';
const newParts = [
  '100-sh51-style.js', '110-sh51-data.js', '120-sh51-hero.js', '130-sh51-home.js',
  '150-sh51-quick-auth.js', '160-sh51-approvals.js', '170-sh51-quiet.js', '180-sh51-memory-import.js', '999-sh51-root.js',
];
const part = (name) => read(`${partsDir}/${name}`);

test('Soulheart 5.1.0: ordered parts compose one ModuleLoader factory and keep the generated source in sync', () => {
  const manifest = JSON.parse(read('src/client/parts/manifest.json').replace(/^\uFEFF/, ''));
  assert.equal(manifest.schemaVersion, 1);
  assert.deepEqual(manifest.orderedParts, [
    '000-runtime.js', '010-legacy-core.js', '020-legacy-dashboard.js', '030-legacy-plugin.js',
    ...newParts,
  ]);
  for (const name of manifest.orderedParts) {
    const text = read(`src/client/parts/${name}`);
    assert.ok(text.endsWith('\n'), `${name} ends with a newline`);
    assert.equal(/\r\n/.test(text), false, `${name} is LF-normalized`);
  }
  const entry = read('src/client/entry.js');
  assert.equal((entry.match(/\/\*__SOULHEART_CLIENT_PARTS__\*\//g) ?? []).length, 1);
  assert.match(entry, /window\.__ModuleLoader__\.load\(\{/);
  assert.match(entry, /return plugin;/);
  const composed = read('src/client/index.js');
  assert.equal((composed.match(/window\.__ModuleLoader__\.load\(\{/g) ?? []).length, 1);
  assert.equal((composed.match(/factory\(require\) \{/g) ?? []).length, 1);
  assert.match(composed, /const SH51_STYLE = `/);
  assert.match(composed, /function Sh51Root\(/);
  const bundle = read('client.js');
  assert.equal((bundle.match(/window\.__ModuleLoader__\.load\(\{/g) ?? []).length, 1);
  const build = read('scripts/build-client.mjs');
  assert.match(build, /orderedParts/);
  assert.match(build, /new vm\.Script/);
  assert.match(build, /client output placeholders were not replaced/);
  const packageJson = JSON.parse(read('package.json'));
  assert.equal(packageJson.version, '5.1.0');
  assert.deepEqual(packageJson.dependencies, { semver: '7.8.6' }, 'no new runtime dependency');
  assert.deepEqual(packageJson.devDependencies, { ajv: '8.20.0', 'ajv-formats': '3.0.1' }, 'no new build dependency');
});

test('Soulheart 5.1.0: the main panel mounts the new root and every one of the 24 original pages stays mapped', () => {
  const plugin = part('030-legacy-plugin.js');
  assert.match(plugin, /h\(Sh51Root, \{/);
  assert.doesNotMatch(plugin, /h\(Dashboard, \{/, 'the new main slot no longer renders the old Dashboard shell');
  assert.match(plugin, /name: 'sidebar\.panellist', id: 'soulheart'/);
  const root = part('999-sh51-root.js');
  const cases = new Set([...root.matchAll(/case '([a-z-]+)':/g)].map((match) => match[1]));
  for (const page of FEATURE_PAGES) assert.ok(cases.has(page.id), `legacy page ${page.id} is mapped`);
  assert.equal(FEATURE_PAGES.length, 24);
  for (const component of ['Overview', 'ConsoleCenterPanel', 'Modules', 'PermissionsPanel', 'ResourcesPanel', 'RoutinePanel', 'SleepPanel', 'MoodPanel', 'DaysPanel', 'DatesPanel', 'DiaryPanel', 'GProactivePanel', 'AutonomyPanel', 'LifePanel', 'HMemoryPanel', 'PersonaPanel', 'JKnowledgePanel', 'ContinuityPanel', 'StartPanel', 'GuidePanel', 'SourcePanel', 'UpdatesPanel', 'BackupPanel', 'AppearancePanel']) {
    assert.ok(root.includes(`h(${component}, {`), `mapped component ${component} is rendered`);
  }
  assert.match(root, /function Sh51LegacyPanel/);
  assert.match(root, /scopeKey: sh51ScopeKey\(safeData\)/);
});

test('Soulheart 5.1.0: the top bar, settings, all-features fallback and directory-only search stay reachable', () => {
  const root = part('999-sh51-root.js');
  const navSource = `${root}\n${part('110-sh51-data.js')}`;
  for (const label of ['个体总览', '静默中心', '许愿箱', '设置', '全部功能', '总控台', '授权清单', '备份与恢复', '更新']) {
    assert.ok(navSource.includes(label), `navigation label ${label} is present`);
  }
  assert.match(root, /aria-label': L\('主要导航'/);
  assert.match(root, /搜索功能/);
  assert.match(root, /Ctrl\/⌘ K|⌘K/);
  assert.match(root, /已隐藏/);
  assert.match(root, /旧页面', 'Legacy/);
  assert.match(root, /function Sh51AllFunctionsPage/);
  assert.match(root, /function Sh51SettingsPage/);
  assert.match(root, /CONSOLE_CARDS\.map/);
  assert.match(root, /title: L\('静默中心', 'Quiet centre'\)/);
  assert.match(root, /title: L\('许愿箱', 'Wish box'\)/);
  assert.match(root, /sh51-mode-\$\{uiMode\}/);
  assert.match(part('100-sh51-style.js'), /\.sh51-root\.sh51-mode-simple \.soulheart-advanced-only\{display:none\}/);
  assert.match(root, /createPortal|Sh51SearchOverlay/);
  assert.match(root, /directory only, never private content|只查目录，不读私人正文/);
  const searchBuild = root.slice(root.indexOf('const searchItems = React.useMemo'), root.indexOf('const chooseSearch'));
  assert.ok(searchBuild.length > 500);
  assert.equal(/data\?\.hMemorySummary|data\?\.fDiarySummary|\.body\b|\.text\b/.test(searchBuild), false, 'search indexes metadata only, not private bodies');
  assert.match(root, /'manage-views'/);
  assert.match(root, /ConsoleViewManager/);
});

test('Soulheart 5.1.0: exactly twelve capability cards, all default-visible, with honest quick-auth flags', () => {
  const data = part('110-sh51-data.js');
  const start = data.indexOf('const SH51_CARDS = [');
  const end = data.indexOf('];', start);
  const block = data.slice(start, end);
  const lines = block.split('\n').filter((line) => /\{ id: '[^']+'/.test(line));
  const ids = lines.map((line) => /\{ id: '([^']+)'/.exec(line)[1]);
  assert.deepEqual(ids, ['routine', 'sleep', 'mood', 'days', 'dates', 'diary', 'h', 'j', 'continuity', 'persona', 'g', 'life']);
  assert.equal(new Set(ids).size, 12);
  const quick = lines.filter((line) => /hasQuickAuth: true/.test(line)).map((line) => /\{ id: '([^']+)'/.exec(line)[1]);
  assert.deepEqual(quick, ['routine', 'mood', 'diary', 'h', 'j', 'persona', 'g', 'life']);
  assert.equal(lines.filter((line) => /hasQuickAuth: false/.test(line)).length, 4);
  const categories = { daily: 0, memory: 0, auto: 0 };
  for (const line of lines) { const category = /category: '([^']+)'/.exec(line)[1]; categories[category] += 1; }
  assert.deepEqual(categories, { daily: 6, memory: 4, auto: 2 });
  const home = part('130-sh51-home.js');
  assert.match(home, /SH51_CARDS\.map|visibleCards\.map/);
  assert.match(home, /Sh51CardPermission/);
  assert.match(home, /Sh51Hero/);
  assert.doesNotMatch(home, /142 条|愉悦度 81|今日已记录 2 篇|d3\.|svg.*linechart/i, 'no fabricated prototype figures or trend charts');
});

test('Soulheart 5.1.0: quick permissions are one individual, one operation, one primary submit and real preview/apply', () => {
  const qa = part('150-sh51-quick-auth.js');
  assert.equal((qa.match(/variant: 'primary'/g) ?? []).length, 1, 'one primary submit control in the editor');
  assert.ok(qa.includes('保存并应用') && qa.includes('Save and apply'));
  assert.ok(qa.includes('预览差异'));
  assert.ok(qa.includes("callRef.current('authorization.preview'"));
  assert.ok(qa.includes("callRef.current('authorization.apply'"));
  assert.ok(qa.includes('confirmationToken: raw.confirmationToken, confirm: true'));
  assert.ok(qa.includes('set-rule'));
  assert.equal(/authorization\.(revoke|propose|pause|resume)\b/.test(qa), false);
  assert.equal(/authorization\.apply[^\n]*items\s*:/.test(qa), false, 'single-operation apply shape only');
  assert.ok(qa.includes('自定义') && qa.includes('Custom'));
  assert.equal(qa.includes('部分授权'), false, 'mixed rules are labelled custom, not partial authorization');
  assert.ok(qa.includes('即使长期允许仍需 DSH 审批'));
  assert.ok(qa.includes('需 DSH 审批'));
  assert.ok(qa.includes("inherit:") || qa.includes("'inherit'"));
  for (const mode of ['forbid', 'ask', 'session', 'timed', 'longterm']) assert.ok(qa.includes(`'${mode}'`), `mode ${mode}`);
  assert.match(qa, /registerEditorGuard|registerRef/);
  assert.match(qa, /saveAndLeave/);
  assert.match(qa, /discard/);
  assert.match(qa, /isDirty/);
});

test('Soulheart 5.1.0: the wish box only aggregates specific read-only, durable sources and separates legacy claims', () => {
  const approvals = part('160-sh51-approvals.js');
  const called = [...approvals.matchAll(/Sh51PendingCall\(call, '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(new Set(called), new Set(['life.view', 'integration.view', 'wizard.view', 'console.owner', 'legacyClaim.sources', 'legacyClaim.batches']));
  assert.equal(/console\.commandPreview|console\.commandApply|persona\.wish|heartbeat\.dynamicPreview|authorization\.preview|authorization\.apply/.test(approvals), false, 'not a general wish ledger and never writes from the inbox');
  assert.equal(/console\.wish|ConsoleWishBox/.test(approvals), false, 'ConsoleWishBox layout management is not treated as a pending request');
  assert.ok(approvals.includes('legacyClaims'));
  assert.ok(approvals.includes('不计入待办') && approvals.includes('not counted'));
  assert.match(approvals, /total: built\.total/);
  assert.ok(approvals.includes('manage-views'), 'console.owner routes to the real original Manage overviews flow');
  assert.match(approvals, /source \+ id|Sh51PendingKey/);
  assert.match(approvals, /total: null|total === null/, 'unknown total is distinguishable from zero');
});

test('Soulheart 5.1.0: the quiet centre inventories all eleven sources and calls only read-only RPCs', () => {
  const quiet = part('170-sh51-quiet.js');
  const launched = [...quiet.matchAll(/launch\('([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(new Set(launched), new Set([
    'authorization.view', 'autonomy.view', 'control.status', 'dates.view', 'g.view',
    'gContact.status', 'gContact.view', 'habit.view', 'life.view', 'mood.conversationView', 'sleep.view',
  ]));
  for (const method of launched) assert.doesNotMatch(method, /preview|apply|pause|resume|rest(?:$|\.)|setConversationSharing/);
  for (const source of ['routine', 'sleep', 'g', 'gContact', 'dates', 'days', 'life', 'autonomy', 'console', 'mood', 'guide']) {
    assert.ok(quiet.includes(source), `quiet source ${source} is present`);
  }
  const buildStart = quiet.indexOf('function Sh51QuietBuildCards');
  const buildEnd = quiet.indexOf('function Sh51QuietSummary', buildStart);
  const builders = quiet.slice(buildStart, buildEnd).match(/Sh51QuietCard[A-Z][A-Za-z]*\(\{/g) ?? [];
  assert.equal(builders.length, 11, 'the quiet page renders exactly eleven independent source cards');
  assert.ok(quiet.includes('未提供（以原设置为准）'));
  assert.ok(quiet.includes('本期只读汇总'));
  assert.equal(/g\.policyApply|gContact\.applyControl|life\.policyApply|habit\.apply|mood\.setConversationSharing|control\.pauseCurrent/.test(quiet), false);
  assert.equal(/localStorage|sessionStorage/.test(quiet), false, 'no new persistence for the quiet page');
});

test('Soulheart 5.1.0: H legacy import uses only existing legacy RPCs, explicit selected IDs and no ownership write', () => {
  const importer = part('180-sh51-memory-import.js');
  const called = [...importer.matchAll(/(?:callRef\.current|caller|call)\(\s*'(h\.[^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(new Set(called), new Set(['h.legacyPreview', 'h.legacyApply', 'h.legacyBatches']));
  assert.ok(importer.includes('selectedExternalIds: selectedIds'));
  assert.ok(importer.includes('previewId: conf.preview.previewId') && importer.includes('confirmationToken: conf.preview.confirmationToken') && importer.includes('confirm: true'));
  assert.equal(/ownerId\s*:/.test(importer), false, 'the importer never writes ownerId');
  assert.equal(/targetAudience\s*:|sourceLibraryId[^\n]*targetAudience/.test(importer), false, 'no audience override; Host default owner is used');
  assert.equal(/h\.importApply|h416\.|legacyUndo|legacyClaim\.apply/.test(importer), false);
  assert.ok(importer.includes('SH51_MI_PAGE_SIZE = 20') || /PAGE_SIZE\s*=\s*20/.test(importer));
  assert.match(importer, /selection-all|all-matching|全部匹配选中/);
  assert.match(importer, /FileReader/);
  assert.match(importer, /未认领|not.*claim/i);
});

test('Soulheart 5.1.0: new UI parts stay inside the client, use no browser persistence and do not add UI packages', () => {
  const all = newParts.map(part).join('\n');
  assert.equal(/localStorage|sessionStorage|indexedDB/.test(all), false, 'no new local persistence');
  assert.equal(/@deepseek-ai\/|from '@deepseek|\bimport\s+.*from\s+['"]/.test(all), false, 'no private UI package or ES import in the factory');
  assert.equal(/<iframe|iframe\b/i.test(all), false);
  assert.equal(/handlers\[/.test(all), false, 'client does not register Host RPC handlers');
  assert.equal(/fetch\s*\(/.test(all), false, 'network access remains through the supplied RPC call wrapper');
  assert.equal(/\.focus\(/.test(all), true, 'deliberate accessible focus management exists');
  const rootSource = part('999-sh51-root.js');
  assert.match(rootSource, /registerEditorGuard/);
  assert.match(rootSource, /beforeunload/);
  assert.match(rootSource, /Sh51SectionBoundary/);
  assert.match(rootSource, /role: 'alert'/);
  assert.match(rootSource, /Sh51SearchOverlay/);
});
