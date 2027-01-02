import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// R1 targeted-repair contracts. These are source-level guards for the shared
// integration points; real DSH/Edge behaviour is covered by the isolated QA
// evidence recorded outside the package.
const ROOT = path.resolve(import.meta.dirname, '..');
const PARTS = path.join(ROOT, 'src', 'client', 'parts');
const readPart = (name) => fs.readFileSync(path.join(PARTS, name), 'utf8');
const plugin = readPart('030-legacy-plugin.js');
const style = readPart('100-sh51-style.js');
const hero = readPart('120-sh51-hero.js');
const quickAuth = readPart('150-sh51-quick-auth.js');
const approvals = readPart('160-sh51-approvals.js');
const quiet = readPart('170-sh51-quiet.js');
const memoryImport = readPart('180-sh51-memory-import.js');
const root = readPart('999-sh51-root.js');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `missing start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

function expectInOrder(source, tokens, label) {
  let last = -1;
  for (const token of tokens) {
    const index = source.indexOf(token, last + 1);
    assert.ok(index > last, `${label}: expected ${token} after the previous marker`);
    last = index;
  }
}

test('R1 guard: submitting wins over pending and dirty, and navigation, search and refresh use the same phase', () => {
  const phase = sliceBetween(root, 'function sh51GuardPhase(guard) {', '\n    function Sh51SearchOverlay');
  expectInOrder(phase, ['isSubmitting', "'submitting'", 'isPendingVerification', "'verifying'", 'isDirty', "'dirty'"], 'shared guard phase order');
  assert.match(phase, /catch \{ \/\* a broken guard must not freeze navigation \*\/ \}/);

  const request = sliceBetween(root, 'const requestAction = React.useCallback((action) => {', 'const registerEditorGuard = React.useCallback');
  expectInOrder(request, ["phase === 'submitting'", "phase === 'verifying'", "mode: 'verifying'", "phase === 'dirty'", "mode: 'dirty'", 'const result = action()'], 'central navigation guard');
  assert.match(request, /return false;/);

  const search = sliceBetween(root, 'const guardedOpenSearch = React.useCallback(() => {', 'const guardContinue =');
  expectInOrder(search, ["sh51GuardPhase(guardRef.current) === 'submitting'", 'setSearchOpen(true)'], 'search guard');

  const refresh = sliceBetween(root, 'const handleRefresh = async () => {', 'const currentTarget = React.useMemo');
  assert.match(refresh, /return \{ ok: false, blocked: true, reason: 'submitting' \}/);
  assert.match(refresh, /return \{ ok: false, blocked: true, reason: refreshing \? 'refreshing' : 'unavailable' \}/);
  assert.match(refresh, /return \{ ok: true \}/);
  assert.match(refresh, /return \{ ok: false, code: 'refresh-failed' \}/);

  const beforeUnload = sliceBetween(root, 'const onBeforeUnload = (event) => {', 'window.addEventListener');
  assert.match(beforeUnload, /phase === 'submitting' \|\| phase === 'verifying' \|\| phase === 'dirty'/);
  assert.match(beforeUnload, /event\.preventDefault\(\)/);

  assert.match(root, /结果待核对，离开不会撤销/);
  assert.match(root, /const guardPendingLeave = \(\) => \{/);
  assert.match(root, /const guardDiscard = \(\) => \{/);
  assert.match(root, /const guardSaveAndLeave = async \(\) => \{/);
});

test('R1 portal: modals and the QuickAuth drawer use the host document portal with complete tokens', () => {
  assert.match(plugin, /const useDocumentPortal = slotProps && typeof slotProps\.useDocumentPortal === 'function' \? slotProps\.useDocumentPortal : null;/);
  assert.match(plugin, /useDocumentPortal,/);

  const tokenLine = style.split('\n').find((line) => line.startsWith('.sh51-portal-surface{'));
  assert.ok(tokenLine, 'portal surface token rule exists');
  for (const token of ['--sh51-bg', '--sh51-surface', '--sh51-border', '--sh51-brand', '--sh51-text', '--sh51-overlay', '--sh51-shadow-strong']) {
    assert.ok(tokenLine.includes(`${token}:`), `portal surface keeps ${token}`);
  }
  assert.match(style, /return Portal \? h\(Portal, null, h\('div', \{ className: 'sh51-portal-surface' \}, children\)\) : \(children \|\| null\);/);
  const modal = style.slice(style.indexOf('function Sh51Modal('));
  assert.notEqual(modal.indexOf('function Sh51Modal('), -1);
  assert.match(modal, /h\(Sh51PortalMount, null, h\('div', \{/);
  assert.match(modal, /document\.contains\(restore\)/);
  assert.match(modal, /restore\.focus\(\)/);
  assert.match(modal, /event\.key === 'Escape'/);
  assert.match(modal, /event\.key !== 'Tab'/);

  assert.match(root, /SH51_PORTAL_HOOK = typeof useDocumentPortal === 'function' \? useDocumentPortal : null;/);
  assert.match(root, /h\(Sh51PortalMount, null, h\(Sh51SearchOverlay, \{/);
  assert.match(quickAuth, /return h\(Sh51PortalMount, null, drawer\);/);
});

test('R1 Hero: rename and avatar writes leave submitting before their read-back refresh', () => {
  for (const [name, next] of [['saveRename', 'async function previewAvatar'], ['applyAvatar', 'async function resetAvatar'], ['resetAvatar', 'async function guardSaveAndLeave']]) {
    const block = sliceBetween(hero, `async function ${name}(`, next);
    const firstRefresh = block.indexOf('await safeRefresh()');
    const flagCleared = block.indexOf('writeInFlightRef.current = false;');
    assert.ok(block.includes("await callRef.current("), `${name}: still calls the real Host write`);
    assert.ok(firstRefresh > 0, `${name}: still refreshes after the write`);
    assert.ok(flagCleared > 0 && flagCleared < firstRefresh, `${name}: clears submitting before its first refresh`);
  }
  assert.match(hero, /writeInFlightRef\.current = true;/);
  assert.match(hero, /writeInFlightRef\.current = false;/);
  assert.match(hero, /const out = await fn\(\);\s*\n\s*return !\(out && out\.ok === false\);/);
});

test('R1 identity area: the current-fish status stays compact and management is gathered in one accessible modal', () => {
  assert.match(hero, /if \(d\.type === 'rename' && s\.renameDirty\)/);
  assert.match(hero, /bindingKind === 'same'/);
  assert.match(hero, /h\('p', \{ className: 'sh51-hero-statusline', role: 'status' \}/);
  assert.match(hero, /与正在查看的鱼一致/);
  assert.match(hero, /const renderMismatch = \(\) =>/);
  assert.match(hero, /const \[menuOpen, setMenuOpen\] = React\.useState\(false\)/);
  assert.match(hero, /role: 'menu', 'aria-label': L\('管理菜单', 'Management menu'\)/);
  assert.match(hero, /\{ key: 'add', label: L\('接入 \/ 新增'/);
  assert.match(hero, /\{ key: 'views', label: L\('管理总览'/);
  assert.match(hero, /\{ key: 'lifecycle', label: L\('个体管理'/);
  assert.match(hero, /title: L\('管理与绑定', 'Management & bindings'\)/);
  assert.match(hero, /role: 'tablist', 'aria-label': L\('管理内容', 'Management sections'\)/);
  assert.match(hero, /const manageTabListRef = React\.useRef\(null\)/);
  assert.match(hero, /role: 'tabpanel'/);
  assert.match(hero, /isSubmitting: \(\) => Boolean\(writeInFlightRef\.current\)/);
  assert.match(hero, /const refreshed = await safeRefresh\(\);/);
});

test('R1 QuickAuth: the card keeps only a summary and the real editor lives in a full-width-capable drawer', () => {
  assert.match(quickAuth, /\.sh51-qa-drawer\{width:min\(100%,580px\);/);
  assert.match(quickAuth, /@media \(max-width:560px\)\{/);
  assert.match(quickAuth, /\.sh51-qa-drawer\{width:100%;border-left:0\}/);
  const card = sliceBetween(quickAuth, 'function Sh51QaRenderCard(ctrl) {', 'function Sh51QaRenderPanel(ctrl) {');
  assert.doesNotMatch(card, /Sh51QaRenderEditor\(/);
  assert.doesNotMatch(card, /sh51-qa-preview/);
  assert.match(card, /Sh51QaRenderDrawer\(ctrl\)/);
  const drawer = sliceBetween(quickAuth, 'function Sh51QaRenderDrawer(ctrl) {', 'function Sh51QaRenderCard(ctrl) {');
  assert.match(drawer, /role: 'dialog', 'aria-modal': 'true'/);
  assert.match(drawer, /sh51-qa-drawer-foot/);
  assert.match(drawer, /Sh51QaDrawerContext\(ctrl\)/);
  assert.match(drawer, /ctrl\.submitting/);
  assert.match(quickAuth, /isDirty: \(\) => dirtyRef\.current/);
  assert.match(quickAuth, /isSubmitting: \(\) => Sh51QaApplyPhase\(identityRef\.current\) === 'inflight'/);
  assert.match(quickAuth, /isPendingVerification: \(\) => Sh51QaApplyPhase\(identityRef\.current\) === 'pending'/);
  assert.match(quickAuth, /SH51_QA_GUARD\.owner = instanceId;/);
  assert.match(quickAuth, /try \{ reg\(guardRef\.current\); \}/);
  assert.match(quickAuth, /try \{ currentReg\(null\); \}/);
});

test('R1 write feedback: both editors expose submit and pending phases, keep one apply path, and never auto-replay', () => {
  assert.match(quickAuth, /callRef\.current\('authorization\.apply', \{ previewId: raw\.previewId, confirmationToken: raw\.confirmationToken, confirm: true \}\)/);
  assert.match(quickAuth, /if \(phaseNow === 'inflight'\) return Promise\.resolve\(\{ ok: false, stay: true, submitting: true/);
  assert.match(quickAuth, /结果待核对，离开不会撤销/);
  assert.match(quickAuth, /不会自动重试或重放/);

  const hGuard = sliceBetween(memoryImport, '// R1 write-feedback guard: h.legacyApply in flight vs. unknown outcome', 'const hasRegisterGuard = typeof registerEditorGuard');
  assert.match(hGuard, /isSubmitting: \(\) => applyInFlightRef\.current === true/);
  assert.match(hGuard, /isPendingVerification: \(\) => pendingVerificationRef\.current === true/);
  assert.match(hGuard, /saveAndLeave: \(\) => Promise\.resolve\(\{ ok: false, stay: true, reason: 'h-import-no-save-and-leave' \}\)/);
  assert.match(memoryImport, /await callRef\.current\('h\.legacyApply', \{/);
  assert.match(memoryImport, /等待结果待核对|结果待核对，离开不会撤销/);
  assert.match(memoryImport, /不重发|不会自动重放|never automatically|nothing is retried/i);
  assert.equal((memoryImport.match(/await callRef\.current\('h\.legacyApply'/g) || []).length, 1, 'H import has one apply call site');
  assert.match(memoryImport, /h\.legacyPreview/);
  assert.match(memoryImport, /h\.legacyBatches/);
});

test('R1 Wishes: healthy zero is a short state and source cards are folded behind an explicit toggle', () => {
  assert.match(approvals, /const zeroHealthy = hasSnapshot && errors\.length === 0 && total === 0/);
  assert.match(approvals, /const \[sourcesOpen, setSourcesOpen\] = React\.useState\(false\)/);
  assert.match(approvals, /id: 'sh51-approvals-zero'/);
  assert.match(approvals, /id: 'sh51-approvals-sources-toggle'/);
  assert.match(approvals, /'aria-expanded': sourcesOpen, 'aria-controls': 'sh51-approvals-sources-panel'/);
  assert.match(approvals, /id: 'sh51-approvals-sources-panel', className: 'sh51-approvals-sources-panel', hidden: !sourcesOpen/);
  assert.match(approvals, /\.sh51-approvals-sources-panel\[hidden\]/);
  assert.match(approvals, /role: 'alert'/);
  assert.match(approvals, /旧资料认领|Legacy claims/);
  assert.match(approvals, /role: 'status', 'aria-live': 'polite'/);
});

test('R1 Quiet centre: groups are ordered active, inactive, unknown, explanation; details and original settings stay reachable', () => {
  const groupSpec = sliceBetween(quiet, 'const groupSpec = [', 'const renderGroups = groupSpec.map');
  expectInOrder(groupSpec, ["{ id: 'active'", "{ id: 'inactive'", "{ id: 'unknown'", "{ id: 'explain'"], 'quiet group order');
      // R2 replaces "active means enabled" wording with explicit policy-vs-current separation.
      assert.match(groupSpec, /策略已启用 \/ 已配置 \/ 当前有状态（不代表当前正在静默）/);
      assert.match(groupSpec, /当前实际是否静默以每卡“当前是否静默”为准/);
      assert.match(groupSpec, /未知不当作关闭，也不当作启用\/有状态/);
  assert.match(groupSpec, /说明项不创建开关/);
      assert.match(quiet, /分组只表示规则\/策略已启用/);
  assert.match(quiet, /完整读取只表示取到该来源的真实字段，不表示它处于静默/);
  assert.match(quiet, /下一次变化只在来源明确返回时显示，本页不推算/);
  assert.match(quiet, /h\('details', \{ className: 'sh51-quiet-details' \}/);
  assert.match(quiet, /下一次可提醒评估（来源返回；不是静默边界）/);
  assert.match(quiet, /L\('去原设置', 'Open setting'\)/);
  assert.ok(quiet.includes("'data-sh51-quiet-group-section': group.id"));
  for (const rpc of ['sleep.view', 'g.view', 'gContact.view', 'dates.view', 'habit.view', 'life.view', 'autonomy.view', 'authorization.view', 'control.status', 'mood.conversationView']) {
    assert.ok(quiet.includes(`'${rpc}'`), `quiet source still reads ${rpc}`);
  }
});

test('R1 module page: live status and quick actions come before the full legacy panel, which stays reachable', () => {
  const page = sliceBetween(root, 'function Sh51ModulePage(', 'function Sh51LegacyPage(');
  expectInOrder(page, ["key: 'module-brief'", "key: 'quick-auth'", "className: 'sh51-module-legacy'"], 'module page order');
  assert.match(page, /const \[legacyOpen, setLegacyOpen\] = React\.useState\(false\)/);
  assert.match(page, /open: legacyOpen/);
  assert.match(page, /完整旧面板 · 原功能与原始字段/);
  assert.match(page, /h\(Sh51LegacyPanel, \{ page, props: legacyProps \}\)/);
  assert.match(page, /h\('summary', null, L\('完整旧面板/);
  assert.match(page, /L\('导入旧 JSON 副本', 'Import legacy JSON copy'\)/);
  assert.match(root, /function Sh51ModuleBrief/);
  assert.match(root, /Sh51HomeCardModel\(card, \{ t, lang, data, loading, error \}\)/);
  assert.match(root, /h\('details', \{\s*\n\s*key: `legacy-\$\{page\}`/);
  assert.match(root, /没有中心快捷规则/);
});

test('R1 All features: the 23 Console card index points to Overview, where the cards are actually shown', () => {
  const all = sliceBetween(root, 'function Sh51AllFunctionsPage(', 'function Sh51LegacyPanel(');
  assert.ok(all.includes("onClick: () => onOpenPage('overview')"));
  assert.equal(all.includes('onOpenConsole'), false);
  assert.match(all, /仍在总览页展示与管理/);
  assert.match(all, /打开总览/);
  const searchCards = sliceBetween(root, 'for (const def of CONSOLE_CARDS) {', 'return items;');
  assert.match(searchCards, /action: \{ type: 'page', id: 'overview' \}/);
  assert.match(searchCards, /原总览卡片/);
});

test('R1 boundaries: the new client parts add no browser persistence and the two editors use only their existing RPCs', () => {
  for (const [name, source] of [['030-legacy-plugin', plugin], ['100-sh51-style', style], ['120-sh51-hero', hero], ['150-sh51-quick-auth', quickAuth], ['160-sh51-approvals', approvals], ['170-sh51-quiet', quiet], ['180-sh51-memory-import', memoryImport], ['999-sh51-root', root]]) {
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/, `${name} adds no browser persistence`);
  }
  assert.match(quickAuth, /authorization\.view/);
  assert.match(quickAuth, /authorization\.preview/);
  assert.match(quickAuth, /authorization\.apply/);
  assert.doesNotMatch(quickAuth, /'authorization\.[a-z-]*(batch|bulk|approve|reject)/);
  assert.match(memoryImport, /导入只使用 Host 的 h\.legacyPreview 与 h\.legacyApply/);
  for (const rpc of ['h.legacyPreview', 'h.legacyApply', 'h.legacyBatches']) {
    assert.ok(memoryImport.includes(rpc), `H import keeps ${rpc}`);
  }
  assert.doesNotMatch(memoryImport, /ownerId\s*:/, 'H import never sends ownerId');
  assert.doesNotMatch(hero, /soulheart-advanced-only/, 'R1 does not reintroduce the old advanced-only filter');
});
