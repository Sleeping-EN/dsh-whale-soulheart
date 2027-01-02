import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');
const bundle = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');
const wizardService = fs.readFileSync(path.join(ROOT, 'src', 'host', 'setup-wizard-service.js'), 'utf8');
const agentTools = fs.readFileSync(path.join(ROOT, 'src', 'host', 'agent-tools.js'), 'utf8');

const START = source.indexOf('function SetupWizardPanel');
const CONSOLE = source.indexOf('function ConsoleCenterPanel');
const NEW_SLICE = source.slice(START, CONSOLE);
const WIZARD_SLICE = source.slice(START, source.indexOf('function soulheartLegacySourceName'));
const CLAIM_SLICE = source.slice(source.indexOf('function soulheartLegacySourceName'), CONSOLE);

function token(testCase, value) {
  testCase.ok(source.includes(value), `source missing: ${value}`);
  testCase.ok(bundle.includes(value), `bundle missing: ${value}`);
}

test('W5 UI: SetupWizardPanel and LegacyClaimSection exist in source and bundle with all five questions (zh/en)', () => {
  assert.ok(START > 0 && CONSOLE > START);
  assert.match(source, /function SetupWizardPanel\(\{ lang, call, data, onGo, onRefresh \}\)/);
  assert.match(source, /function LegacyClaimSection\(\{ lang, call, data, onRefresh \}\)/);
  assert.ok(bundle.includes('function SetupWizardPanel'));
  assert.ok(bundle.includes('function LegacyClaimSection'));
  assert.ok(source.includes('h(SetupWizardPanel, { lang, call, data, onGo, onRefresh })'), 'Start page mounts the wizard');
  assert.ok(source.includes('h(SetupWizardPanel, { lang, call, data, onGo, onRefresh: refresh })'), 'Guide page mounts the wizard');
  assert.ok(source.includes('h(LegacyClaimSection, { lang, call, data, onRefresh })'), 'Console centre mounts the legacy-claim section');
  assert.ok(source.includes('h(AppearancePanel, { t, lang, data, call, preferences: uiPrefs, onPreferences: setUiPrefs, onRefresh, onGo: setTab })'), 'Appearance can reopen the wizard');
  assert.ok(CLAIM_SLICE.includes("id: 'soulheart-legacy-claim'"));
  assert.ok(CLAIM_SLICE.includes("id: 'soulheart-wizard-open'") === false);
  assert.ok(source.includes("id: 'soulheart-wizard-open'"));
  // The legacy-claim UI is a ConsoleCentre section, not a new first-level page or Agent tool.
  assert.equal(CLAIM_SLICE.includes('ctx.tools'), false);
  assert.equal(CLAIM_SLICE.includes('registerTool'), false);

  for (const [zh, en] of [
    ['五问向导', 'Five-question setup'],
    ['1. 你养了几条鱼？', '1. How many fish do you keep?'],
    ['2. 它们叫什么？', '2. What are they called?'],
    ['3. 每条鱼对应哪些对话？', '3. Which conversations belong to each fish?'],
    ['4. 已经有人设或记忆插件吗？', '4. Do you already have persona or memory plugins?'],
    ['5. 希望她平时能自己做什么？', '5. What may she do on her own?'],
    ['可以跳过，也可以稍后添加', 'You can skip this or add fish later'],
    ['暂时跳过：不新建鱼，稍后再添加', 'Skip for now: create no fish, add them later'],
    ['请在对应的对话里接入这条鱼', 'Please connect the fish in the corresponding conversation'],
    ['每条鱼可以对应多个对话；每条对话至多属于一条鱼', 'A fish may have several conversations; a conversation belongs to at most one fish'],
    ['即使没有歧义，也要先预览再确认', 'Even without ambiguity, preview and confirm explicitly'],
    ['安装范围是整个 DSH profile', 'Installation scope is the whole DSH profile'],
    ['个体绑定只决定某条对话（工作区/会话）显示哪条鱼', 'Individual binding only decides which fish a conversation (workspace/session) displays'],
    ['改名不改归属', 'renaming never changes ownership'],
    ['同名不阻止创建', 'Duplicate names are allowed'],
    ['默认保留已有的人设与记忆插件和设置', 'Existing persona and memory plugins and settings are kept by default'],
    ['默认不扩权', 'No expansion by default'],
    ['本向导不会授权、启用、暂停、扩权、修改预算、改变静默或关闭任何东西', 'this wizard grants nothing, enables nothing, pauses nothing, expands nothing, changes no budget, alters no quiet hours and stops nothing'],
    ['授权、暂停、关闭与隐藏卡片各自独立', 'Grants, pauses, stopping and hiding cards are independent'],
    ['F 的 owner 独享日记', 'F diary (owner only)'],
    ['鱼端不会得知这些记录的存在或数量', 'Fish never learn that those entries exist or how many there are'],
    ['不能自动撤销（见说明）', 'Cannot be undone automatically (see explanation)'],
    ['无法撤销', 'Cannot be undone'],
    ['已应用并回读', 'Applied and read back'],
    ['部分完成（逐项如下）', 'Partially applied (item by item)'],
    ['按提案修改', 'Edit from proposal'],
    ['重新预览', 'Preview again'],
    ['暂缓', 'Defer'],
    ['拒绝', 'Reject'],
    ['待确认资料', 'Unclaimed legacy data'],
    ['只认领没有归属的旧记录', 'Claim only records that have no owner'],
    ['认领只新增归属，不新增授权、不改受众、不启用自动注入或定时任务', 'A claim adds ownership only: it grants nothing, changes no audience, and enables no injection or scheduled task'],
    ['正常', 'Available'],
    ['无待确认', 'Nothing to claim'],
    ['无法访问', 'Cannot access'],
    ['加载失败', 'Failed to load'],
    ['暂不支持', 'Not supported yet'],
    ['原值保留', 'Preserved as-is'],
    ['已转换', 'Converted'],
    ['只存元数据', 'Metadata only'],
    ['缺失', 'Missing'],
    ['撤销限制', 'Undo limits'],
    ['暂不处理（不写入）', 'Not now (write nothing)'],
    ['重试未完成项', 'Retry unfinished'],
    ['撤销预览', 'Preview undo'],
    ['确认撤销', 'Confirm undo'],
    ['旧时间', 'Old time'],
    ['旧 ID', 'Old id'],
    ['归属状态', 'Ownership state'],
    ['当前 Host 尚未提供这个接口', 'This Host does not provide that interface yet'],
    ['Host 返回了无法识别的响应', 'unrecognized response'],
  ]) {
    assert.ok(source.includes(zh), `source missing Chinese copy: ${zh}`);
    assert.ok(source.includes(en), `source missing English copy: ${en}`);
    assert.ok(bundle.includes(zh), `bundle missing Chinese copy: ${zh}`);
    assert.ok(bundle.includes(en), `bundle missing English copy: ${en}`);
  }
});

test('W5 UI: wizard and legacy-claim controls expose the required ids and call the expected owner RPCs', () => {
  for (const id of [
    'soulheart-wizard', 'soulheart-wizard-q1-count', 'soulheart-wizard-q1-apply', 'soulheart-wizard-q1-skip',
    'soulheart-wizard-fish-name-', 'soulheart-wizard-existing-name-', 'soulheart-wizard-bind-fish',
    'soulheart-wizard-bind-workspace', 'soulheart-wizard-bind-session', 'soulheart-wizard-bind-workspace-manual',
    'soulheart-wizard-bind-session-manual', 'soulheart-wizard-bind-add', 'soulheart-wizard-q4-persona',
    'soulheart-wizard-q4-memory', 'soulheart-wizard-preview', 'soulheart-wizard-preview-card',
    'soulheart-wizard-confirm', 'soulheart-wizard-cancel', 'soulheart-wizard-repreview',
    'soulheart-wizard-reassign-confirm', 'soulheart-wizard-undo', 'soulheart-wizard-result',
    'soulheart-wizard-skip', 'soulheart-wizard-defer', 'soulheart-wizard-reopen',
    'soulheart-wizard-q5-permissions', 'soulheart-wizard-q5-budget', 'soulheart-wizard-q5-quiet',
    'soulheart-wizard-q5-stop', 'soulheart-wizard-q5-diary', 'soulheart-wizard-proposals',
    'soulheart-wizard-proposal-edit-', 'soulheart-wizard-proposal-repreview-',
    'soulheart-wizard-proposal-accept-', 'soulheart-wizard-proposal-defer-', 'soulheart-wizard-proposal-reject-',
    'soulheart-legacy-claim', 'soulheart-legacy-claim-refresh', 'soulheart-legacy-claim-sources',
    'soulheart-legacy-claim-filter-source', 'soulheart-legacy-claim-filter-workspace',
    'soulheart-legacy-claim-filter-module', 'soulheart-legacy-claim-filter-from',
    'soulheart-legacy-claim-filter-to', 'soulheart-legacy-claim-filter-owner', 'soulheart-legacy-claim-filter-apply',
    'soulheart-legacy-claim-target', 'soulheart-legacy-claim-unit-', 'soulheart-legacy-claim-detail-',
    'soulheart-legacy-claim-preview-one-', 'soulheart-legacy-claim-preview-selected',
    'soulheart-legacy-claim-preview-card', 'soulheart-legacy-claim-confirm', 'soulheart-legacy-claim-cancel',
    'soulheart-legacy-claim-defer', 'soulheart-legacy-claim-repreview', 'soulheart-legacy-claim-batches',
    'soulheart-legacy-claim-batch-list', 'soulheart-legacy-claim-retry-',
    'soulheart-legacy-claim-undo-preview-', 'soulheart-legacy-claim-undo-confirm-',
    'soulheart-legacy-claim-undo-cancel-', 'soulheart-legacy-claim-undo-preview-card',
  ]) {
    assert.ok(
      id.endsWith('-') ? source.includes(`id: \`${id}`) : (source.includes(`id: '${id}'`) || source.includes(`'${id}'`)),
      `missing control id ${id}`,
    );
    assert.ok(bundle.includes(id), `bundle missing control id ${id}`);
  }
  for (const method of [
    'wizard.view', 'wizard.preview', 'wizard.apply', 'wizard.cancelPreview',
    'wizard.skip', 'wizard.defer', 'wizard.reopen', 'wizard.undo', 'wizard.decideProposal',
    'legacyClaim.sources', 'legacyClaim.candidates', 'legacyClaim.detail', 'legacyClaim.preview',
    'legacyClaim.apply', 'legacyClaim.defer', 'legacyClaim.undoPreview', 'legacyClaim.undoApply',
    'legacyClaim.batches', 'legacyClaim.retry',
  ]) {
    assert.ok(source.includes(`'${method}'`), `client does not call ${method}`);
    assert.ok(bundle.includes(`'${method}'`), `bundle does not call ${method}`);
  }
  // The wizard UI never proposes on the fish's behalf; propose is only for fish/model side.
  assert.equal(source.includes("'wizard.propose'"), false);
  assert.equal(bundle.includes("'wizard.propose'"), false);
  // No Agent tool surface for either owner-only feature.
  assert.equal(NEW_SLICE.includes('registerTool'), false);
  assert.equal(NEW_SLICE.includes('ctx.tools'), false);
  assert.equal(NEW_SLICE.includes('tools.register'), false);
});

test('W5 UI: technical codes, field mapping and raw ids live in .soulheart-advanced-only; simple-mode CSS is untouched', () => {
  assert.ok(WIZARD_SLICE.includes('soulheart-advanced-only'));
  assert.ok(CLAIM_SLICE.includes('soulheart-advanced-only'));
  assert.ok(WIZARD_SLICE.includes("className: 'soulheart-source-footnote soulheart-advanced-only'"));
  assert.ok(CLAIM_SLICE.includes("className: 'soulheart-advanced-only'"));
  assert.ok(CLAIM_SLICE.includes("className: 'soulheart-claim-table soulheart-advanced-only'"));
  assert.ok(WIZARD_SLICE.includes("className: 'soulheart-source-footnote soulheart-advanced-only' }, `${proposal.proposalId}"));
  assert.match(WIZARD_SLICE, /soulheart-advanced-only' \}, ` · \$\{item\.itemId\}/);
  assert.match(CLAIM_SLICE, /h\('span', \{ className: 'soulheart-advanced-only' \}, ` \(\$\{code\}\)`\)/);
  assert.match(CLAIM_SLICE, /soulheart-source-footnote soulheart-advanced-only' \}, ` · \$\{rawSource\}/);
  // Mode rules and the existing 640px breakpoint stay intact.
  assert.ok(source.includes('.soulheart-panel.soulheart-mode-simple .soulheart-advanced-only{display:none}'));
  assert.ok(source.includes('.soulheart-panel.soulheart-mode-pro .soulheart-advanced-only{display:block}'));
  assert.ok(source.includes('@media (max-width:640px)'));
  assert.ok(source.includes('@media (max-width:420px)'));
  assert.ok(source.includes('@media (max-width:390px)'));
  assert.ok(source.includes('.soulheart-wizard-row,.soulheart-claim-row{flex-direction:column;align-items:stretch}'));
  assert.ok(source.includes('.soulheart-claim-filters{grid-template-columns:1fr}'));
  assert.ok(source.includes('.soulheart-wizard-actions .soulheart-button,.soulheart-claim-actions .soulheart-button'));
  // New components never add a focus call, implicit submit or synthetic keyboard event.
  for (const slice of [WIZARD_SLICE, CLAIM_SLICE]) {
    assert.equal(/autoFocus/.test(slice), false);
    assert.equal(/onSubmit/.test(slice), false);
    assert.equal(/dispatchEvent|new KeyboardEvent|requestSubmit/.test(slice), false);
    assert.equal(/\.focus\(/.test(slice), false);
  }
  const focusCalls = [...source.matchAll(/\.focus\(/g)].map((match) => match.index);
  // 5.1.0 adds deliberate accessible focus management in the new shell
  // (modal focus trap/return, search overlay and focus after explicit
  // in-panel navigation). The legacy assertion remains scoped to legacy code;
  // new focus calls are separately limited and must stay out of the chat UI.
  const controlCenterStart = source.indexOf('const SH51_STYLE');
  assert.notEqual(controlCenterStart, -1, '5.1.0 control centre source is present');
  const legacyFocusCalls = focusCalls.filter((index) => index < controlCenterStart);
  assert.ok(legacyFocusCalls.length <= 2, `unexpected legacy focus calls: ${legacyFocusCalls.length}`);
  for (const index of legacyFocusCalls) {
    const context = source.slice(Math.max(0, index - 260), index + 80);
    assert.match(context, /soulheart-tab-button|soulheart-scope-banner|focusable/);
  }
  const newFocusCalls = focusCalls.filter((index) => index >= controlCenterStart);
  assert.ok(newFocusCalls.length <= 40, `unexpected 5.1.0 focus calls: ${newFocusCalls.length}`);
  for (const index of newFocusCalls) {
    // R1's QuickAuth drawer wraps its trap in a helper; drawerRef sits just
    // beyond the old 900-character window, so use a slightly wider one.
    const context = source.slice(Math.max(0, index - 1300), index + 140);
    // R1 adds explicit focus into the opened individual-management menu. Its
    // effect is anchored by menuRef/menuOpen and still stays out of chat.
    assert.match(context, /Sh51|sh51-|panelRef|restoreRef|inputRef|heading|editorRef|returnFocusRef|triggerRef|keepBtnRef|focusNode|menuRef|menuOpen|menuButtonRef|drawerRef/);
    assert.doesNotMatch(context, /chat-input|message-input|composer|send-button/i);
  }
  // Buttons are real buttons with visible-focus classes, and inputs are labelled with htmlFor/id.
  for (const id of ['soulheart-wizard-confirm', 'soulheart-legacy-claim-confirm', 'soulheart-wizard-preview', 'soulheart-legacy-claim-preview-selected']) {
    const index = source.indexOf(`id: '${id}'`);
    assert.ok(index > 0);
    const block = source.slice(index, index + 320);
    assert.match(block, /type: 'button'/);
  }
  assert.ok(source.includes("htmlFor: 'soulheart-wizard-q1-count'"));
  assert.ok(source.includes("htmlFor: 'soulheart-legacy-claim-filter-source'"));
  assert.ok(source.includes("htmlFor: 'soulheart-legacy-claim-target'"));
  assert.ok(source.includes("'aria-label': L('向导预览', 'Wizard preview')"));
  assert.ok(source.includes("'aria-label': L('待确认资料预览', 'Unclaimed-data preview')"));
});

test('W5 UI: no new Agent tool/registration for wizard or legacyClaim; service only writes setup-wizard.json', () => {
  // A fish/model proposal tool may exist (it may only call propose). What
  // must never exist is an Agent-facing apply/confirm/undo/preview surface
  // or any legacy-claim tool: those stay owner-only RPCs.
  assert.equal(/soulheart_legacy_claim|legacyClaim/i.test(agentTools), false);
  for (const file of fs.readdirSync(path.join(ROOT, 'src', 'host')).filter((name) => name.endsWith('tools.js'))) {
    const text = fs.readFileSync(path.join(ROOT, 'src', 'host', file), 'utf8');
    assert.equal(/legacyClaim|legacy-claim/i.test(text), false, `${file} must not register a legacy-claim tool`);
    for (const forbidden of [
      'wizard.apply', 'wizard.preview', 'wizard.undo', 'wizard.cancelPreview', 'wizard.decideProposal',
      'soulheart_wizard_apply', 'soulheart_wizard_preview', 'soulheart_wizard_undo', 'soulheart_wizard_confirm',
      'soulheart_setup_wizard_apply', 'wizardService.apply', 'setupWizard.apply',
    ]) {
      assert.equal(text.includes(forbidden), false, `${file} must not expose ${forbidden} to an Agent`);
    }
  }
  assert.equal(/wizard\.apply|wizard\.undo|createSetupWizardService/.test(agentTools), false);
  assert.equal(/setup-wizard-service\.js/.test(agentTools), false);
  assert.equal(/registerTool|toolSet|definitions:\s*\[/.test(wizardService), false, 'wizard service is not an Agent tool');
  assert.match(wizardService, /export function createSetupWizardService/);
  assert.ok(wizardService.includes("'setup-wizard.json'"));
  for (const businessFile of ['console-views.json', 'individual-config.json', 'legacy-claim.json', 'f-diary.json', 'c-mood.json', 'continuity.json']) {
    assert.equal(wizardService.includes(businessFile), false, `wizard service must not name business file ${businessFile}`);
  }
  assert.match(wizardService, /consoleViews\?\.createIndividualPreview/);
  assert.match(wizardService, /consoleViews\?\.createIndividualApply/);
  assert.match(wizardService, /consoleViews\?\.setIndividualDisplay/);
  assert.match(wizardService, /consoleViews\?\.bindChannelPreview/);
  assert.match(wizardService, /consoleViews\?\.bindChannelApply/);
  assert.equal(/fs\.writeFile\([^)]*console-views/.test(wizardService), false);
  // The owner-only surfaces are not reachable through the fish display-proposal tool.
  assert.equal(/SetupWizardPanel|LegacyClaimSection/.test(agentTools), false);
});

test('W5 UI: bundle is rebuilt from source and carries the new mode/section markers', () => {
  // build:check runs separately; this is a cheap identity assertion that the
  // bundle in the tree contains the same new tokens and no stale old copy.
  for (const marker of [
    'soulheart-wizard-scope-note', 'soulheart-wizard-result-close', 'soulheart-wizard-undo-result',
    'soulheart-legacy-claim-sources', 'soulheart-legacy-claim-repreview-needed',
    'soulheart-legacy-claim-undo-confirm-generic', 'soulheart-legacy-claim-undo-cancel-generic',
    'soulheart-wizard-q5-diary', 'soulheart-wizard-proposal-accept-',
  ]) {
    assert.ok(source.includes(marker), `source missing marker ${marker}`);
    assert.ok(bundle.includes(marker), `bundle missing marker ${marker}`);
  }
  assert.equal(/requestSubmit|dispatchEvent|new KeyboardEvent|autoFocus/.test(bundle), false, 'no implicit submit/send in the bundle');
  const controlCenterStart = bundle.indexOf('const SH51_STYLE');
  assert.notEqual(controlCenterStart, -1, '5.1.0 control centre source is present in the bundle');
  assert.equal(/onSubmit/.test(bundle.slice(0, controlCenterStart)), false, 'legacy bundle has no form submission');
  const newOnSubmit = [...bundle.matchAll(/onSubmit/g)].map((match) => match.index).filter((index) => index >= controlCenterStart);
  for (const index of newOnSubmit) {
    const context = bundle.slice(Math.max(0, index - 260), index + 520);
    assert.match(context, /event\.preventDefault\(\)/, '5.1.0 form submission is explicit and cancelled');
    assert.doesNotMatch(context, /chat|send-button|composer/i, '5.1.0 forms never submit chat');
  }
  assert.ok(bundle.includes('F 的 owner 独享日记'));
  assert.ok(bundle.includes('soulheart-legacy-claim-filter-module'));
});
