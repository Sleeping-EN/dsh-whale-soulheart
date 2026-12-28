import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OFFICIAL_INSTALL_STEPS } from '../src/core/integration.js';
import { createSoulheartConsoleViewTools } from '../src/host/console-view-tools.js';
import { fishIdForWorkspace } from '../src/host/console-view-service.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/client/index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

test('Q511/Q527 UI: persistent view bar, hide-bar entry, nested horizontal scroll, aria-current and full-name visibility', () => {
  assert.match(source, /function ConsoleViewBar/);
  assert.match(source, /id: 'soulheart-view-bar'/);
  assert.match(source, /id: 'soulheart-view-add'/);
  assert.match(source, /id: 'soulheart-view-manage'/);
  assert.match(source, /id: 'soulheart-view-hide-bar'/);
  assert.match(source, /id: 'soulheart-current-view'/);
  assert.match(source, /id: `soulheart-view-button-\$\{view\.viewId\}`/);
  assert.match(source, /'aria-current': selectedId === view\.viewId \? 'page' : undefined/);
  assert.match(source, /draggable: true/);
  assert.match(source, /onDrop: \(event\) => \{ void dropOn\(event, view\); \}/);
  assert.match(source, /const current = views\.find\(\(view\) => view\.viewId === selectedId\)/);
  assert.match(source, /soulheart-view-chip-label\{overflow:hidden;text-overflow:ellipsis;white-space:nowrap/);
  assert.match(source, /Current: /);
  assert.match(source, /soulheart-view-strip\{[^}]*overflow-x:auto/);
  assert.match(source, /@media \(max-width:480px\)\{\.soulheart-view-bar/);
  assert.match(source, /soulheart-view-check/);
});

test('Q511/Q515/Q523/Q536 manager exposes keyboard move, duplicate four choices, preview/apply, reversible remove and pending legacy', () => {
  for (const token of [
    '前移', '后移', '设为固定首页', '取消固定首页', '隐藏', '恢复显示', '移除…', '确认只移除视图',
    '撤销移除', '重绑…', '解除目标…', '预览重绑（不改数据）', '确认只重绑此视图', '取消（不写入）',
    '进入原总览', '新建同鱼视图', '重新绑定', '取消', '预览复制布局', '确认复制布局',
    '将第一条待确认旧布局认领到上方目标', '创建新个体', 'Host 没有提供创建鱼/工作区/会话的接口',
  ]) assert.ok(source.includes(token), `missing manager affordance ${token}`);
  assert.match(source, /function ConsoleViewManager/);
  assert.match(source, /expectedDirectoryRevision: dir\.directoryRevision/);
  assert.match(source, /expectedRevision: layout\.revision/);
  assert.match(source, /expectedTargetRevision: layout\.targetRevision/);
  assert.match(source, /只移除这个视图，不删除鱼、资料或授权，也不停止后台任务/);
  assert.match(source, /只复制允许的卡片标识、顺序和显示选项；不复制内容、缓存、身份、授权、任务或私有来源引用/);
  assert.match(source, /原目标原有的资料、授权与后台任务仍留在原处，不会自动删除、迁移、重新授权或停止/);
  assert.match(source, /task\.stop\?\.entry/);
});

test('Q525/Q529/Q530 UI: shared wish/form preview, explicit language coverage, display defaults/overrides and proposal confirmation', () => {
  assert.match(source, /function ConsoleWishBox/);
  assert.match(source, /console\.commandPreview/);
  assert.match(source, /console\.commandApply/);
  assert.match(source, /只支持公开列出的中英文固定句式（非完整自然语言模型）/);
  assert.match(source, /解析失败不会清空输入/);
  assert.match(source, /id: 'soulheart-console-wish-input'/);
  assert.match(source, /id: 'soulheart-console-form-preview'/);
  assert.match(source, /id: 'soulheart-console-wish-confirm'/);
  assert.match(source, /设为该鱼默认/);
  assert.match(source, /应用到本视图/);
  assert.match(source, /恢复本视图默认/);
  assert.match(source, /function ConsoleProposalSection/);
  assert.match(source, /默认等用户确认/);
  assert.match(source, /不能改其他鱼、真实身份、提示词、目标、布局或业务权限/);
  assert.match(source, /id: 'soulheart-view-grant'/);
  assert.match(source, /撤销预授权/);
  assert.match(source, /确认应用/);
});

test('Q526 UI: unread default off, no content, unavailable not zero; API has no read-state claim', () => {
  assert.match(source, /prefs\.unreadCountsEnabled/);
  assert.match(source, /未读数不可用，不显示为零/);
  assert.match(source, /console\.unreadCounts/);
  assert.match(source, /绝不显示正文或摘要/);
  assert.match(source, /No reliable unread source is connected/);
  const unreadSlice = source.slice(source.indexOf('function ConsoleViewBar'), source.indexOf('function ConsoleWishBox'));
  assert.doesNotMatch(unreadSlice, /\.body|\.summary|sourceRef|sessionLabel.*unread/i);
});

test('Q532 first-line conversation confirmation is identical in install prompt, Start, add-view manager and Guide install block', () => {
  const zh = '请先确认，你现在打开的是想接入心海的那条鱼的对话吗？';
  const en = 'First, please confirm: is this the conversation for the fish you want to connect to Soulheart?';
  assert.ok(OFFICIAL_INSTALL_STEPS.shortPrompt.zh.startsWith(zh));
  assert.ok(OFFICIAL_INSTALL_STEPS.shortPrompt.en.startsWith(en));
  assert.ok((source.match(new RegExp(zh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length >= 2, 'Start and Manager must both carry the confirmation question');
  assert.ok((source.match(new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length >= 2);
  assert.match(source, /id: 'soulheart-first-confirm'/);
  assert.match(source, /请先确认，你现在打开的是想接入心海的那条鱼的对话吗/);
  assert.match(source, /guide-install-short-prompt/);
  assert.match(source, /guideLocalized\(view\.install\.shortPrompt, lang\)/);
});

test('Q521/Q522/Q523 client separation: view context injected, old content cleared while switching, no global scope.confirm on view switch', () => {
  assert.match(source, /if \(current\.viewId && enriched\.viewId === undefined\) enriched\.viewId = current\.viewId/);
  assert.match(source, /if \(Number\.isInteger\(current\.viewRevision\) && enriched\.viewRevision === undefined\) enriched\.viewRevision = current\.viewRevision/);
  assert.match(source, /if \(method === 'snapshot'\) enriched\.consoleViews = true/);
  assert.match(source, /rpcSeq\.current \+= 1/);
  assert.match(source, /old content and temporary state were cleared/);
  assert.match(source, /const selected = await rpcCall\('console\.select'/);
  assert.doesNotMatch(source.slice(source.indexOf('const activateView = React.useCallback'), source.indexOf('const applySnapshot = React.useCallback')), /scope\.confirm|scope\.unbind/);
  assert.match(source, /targetGate/);
  assert.match(source, /不会自动回退到另一条鱼/);
});

test('Q519/Q521 client has no view/remove exit calls; console removals never call integration exit', () => {
  const manager = source.slice(source.indexOf('function ConsoleViewManager'), source.indexOf('function Modules'));
  assert.doesNotMatch(manager, /integration\.exit|heartbeat\.cancel|life\.cancel|autonomy\.cancel/);
  assert.match(manager, /task\.stop\.method/);
  assert.match(manager, /移除视图|移除这个视图/);
  assert.match(bundle, /soulheart-view-bar/);
  assert.match(bundle, /console\.copyPreview/);
});

test('Q531/Q529 Agent tool only proposes own display fields and cannot target another fish or console directory', async () => {
  const toolSet = createSoulheartConsoleViewTools({
    consoleViews: { proposeDisplay: async (input) => ({ ok: true, input }) },
    moodWorkspaces: { forSession: async () => ({ id: 'ws_self' }) },
  });
  const tool = toolSet.definitions[0];
  assert.equal(tool.name, 'soulheart_propose_view_display');
  assert.equal(tool.parameters.additionalProperties, false);
  assert.deepEqual(Object.keys(tool.parameters.properties.fields.properties).sort(), ['avatar', 'color', 'emoji', 'label']);
  assert.doesNotMatch(tool.description, /list all|enumerate|other fish.s name|other fish display/i);
  const result = await tool.execute({
    workspaceId: 'ws_other', fishId: 'fish_other', target: { workspaceId: 'ws_other' }, viewId: 'vw_' + 'a'.repeat(32),
    fields: { label: 'legitimate own label' },
  }, { agent: { session: { id: 'synthetic-session' } } });
  assert.equal(result.ok, true);
  assert.equal(result.input.fishId, fishIdForWorkspace('ws_self'));
  assert.equal(result.input.workspaceId, undefined);
  assert.equal(result.ownFishOnly, true);
  assert.equal(result.agentCannotConfirm, true);
  assert.equal(result.cannotChangeOtherFish, true);
  assert.equal(result.cannotChangeIdentityPromptPermissionsOrTarget, true);
  // A malicious object cannot smuggle extra display fields or a target.
  const denied = createSoulheartConsoleViewTools({
    consoleViews: { proposeDisplay: async (input) => ({ ok: false, code: 'display-scope-not-allowed', input }) },
    moodWorkspaces: { forSession: async () => ({ id: 'ws_self' }) },
  }).definitions[0];
  const deniedResult = await denied.execute({ viewId: 'vw_' + 'b'.repeat(32), fields: { label: 'x' } }, { agent: { session: { id: 's' } } });
  assert.equal(deniedResult.ok, false);
});
