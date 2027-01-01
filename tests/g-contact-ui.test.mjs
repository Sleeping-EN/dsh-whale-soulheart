import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/client/index.js'), 'utf8');
function loadPlugin() {
  let definition;
  const React = { createElement: () => null, Component: class {} };
  const sandbox = { window: { __ModuleLoader__: { load(value) { definition = value; } } }, console };
  vm.runInNewContext(source, sandbox, { filename: 'src/client/index.js' });
  assert.ok(definition && typeof definition.factory === 'function');
  return definition.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name); });
}
function between(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `markers missing: ${startMarker} -> ${endMarker}`);
  return source.slice(start, end);
}
const gPanel = between('    function GContactPanel(', '    function GEvaluationPanel(');
const evalPanel = between('    function GEvaluationPanel(', '    function JKnowledgePanel(');
const legacyGPanel = between('    function GProactivePanel(', '    function gContactDraftFromPolicy(');
const gHelpers = between('    function gContactDraftFromPolicy(', '    function GContactPanel(');
const diaryPanel = between('    function DiaryPanel(', '    function AutonomyPanel(');

test('G contact UI is bilingual, read-only by default and states local/native/inbox semantics honestly', () => {
  const plugin = loadPlugin();
  assert.ok(plugin);
  for (const label of [
    '4.14 G 主动联系（扩展，独立于旧版 G）', '4.14 G proactive contact (extension, separate from legacy G)',
    '本地提醒只在本插件读取时可见', 'A local reminder is visible only when this plugin reads it',
    '不是助手气泡', 'not an assistant bubble', '不是人类消息', 'not a human message',
    'inbox 不等于已读或已回复', 'Inbox persistence is not read or reply',
    '不存在人工已读回执', 'no human read receipt exists',
    '助手是否回复取决于目标模型', 'assistant reply depends on the target model',
    '本页 view/status 只读', 'view/status on this page are read-only',
    '不提供直接发送入口', 'no raw send entry',
    'Host 的“输入中/思考中”信号不可观测', 'Host “typing/thinking” signals are not observable',
    '上方旧版 G 本地提醒与这里的扩展本地提醒相互独立', 'The legacy G local reminders above stay separate from this extension’s local reminders',
    '4.14 G 本地提醒（仅插件内可见，不是原生投递）', '4.14 G local reminders (plugin-only, not native delivery)',
    '完全分开', 'completely separate from the legacy G local reminder centre above',
    '临时暂停中，至', 'Temporarily paused until', '时区', 'time zone',
  ]) {
    assert.ok(gPanel.includes(label), `missing G contact label: ${label}`);
  }
  for (const callName of [
    'gContact.view', 'gContact.status', 'gContact.policyPreview', 'gContact.policyApply',
    'gContact.previewControl', 'gContact.applyControl', 'gContact.previewCandidate',
    'gContact.rejectCandidatePreview', 'gContact.submitCandidate', 'gContact.readbackCandidate',
    'gContact.cancelCandidate',
  ]) {
    assert.ok(gPanel.includes(`'${callName}'`), `missing G contact RPC usage: ${callName}`);
  }
  assert.ok(gPanel.includes('call(`gContact.${action}`, payload)'), 'pause/resume use the service RPCs');
  assert.ok(gPanel.includes("id: 'soulheart-gcontact-pause'") && gPanel.includes("id: 'soulheart-gcontact-resume'"));
  assert.ok(gPanel.includes("id: 'soulheart-gcontact-pause-confirm'") && gPanel.includes("id: 'soulheart-gcontact-resume-confirm'"));
  assert.ok(gPanel.includes("id: 'soulheart-gcontact-stop'"));
  assert.ok(gPanel.includes('previewControlText(stopPhrase)'));
  assert.equal(gPanel.includes("'gContact.stop'"), false, 'stop must go through the finite control preview, not a stop shortcut');
  assert.equal(gPanel.includes("call('gContact.runOpportunity'"), false);
  assert.equal(gPanel.includes('runOpportunity'), false);
  assert.equal(gPanel.includes("call('gContact.send'"), false);
  assert.ok(legacyGPanel.includes("L('旧版 G 本地提醒中心（F 定时回顾 / 日期纪念日）', 'Legacy G local reminder centre (F timed review / dates)')"));
  assert.ok(legacyGPanel.includes("h(GContactPanel, { t, lang, data, call, onRefresh })"));
  assert.ok(legacyGPanel.includes("h(GEvaluationPanel, { t, lang, data, call, onRefresh })"));
});

test('G contact policy form exposes channels/sources/templates/timezone/quiet/limits/model and preview-gated apply', () => {
  for (const id of [
    'soulheart-gcontact-channel', 'soulheart-gcontact-timezone', 'soulheart-gcontact-quiet-mode',
    'soulheart-gcontact-quiet-windows', 'soulheart-gcontact-quiet-exceptions', 'soulheart-gcontact-daily',
    'soulheart-gcontact-weekly', 'soulheart-gcontact-min-interval', 'soulheart-gcontact-ttl',
    'soulheart-gcontact-model-enabled', 'soulheart-gcontact-model-calls', 'soulheart-gcontact-model-tokens',
    'soulheart-gcontact-model-cost', 'soulheart-gcontact-model-timeout', 'soulheart-gcontact-template-add',
    'soulheart-gcontact-policy-preview', 'soulheart-gcontact-policy-apply', 'soulheart-gcontact-brief-toggle',
    'soulheart-gcontact-brief',
  ]) {
    assert.ok(gPanel.includes(id), `missing G contact control id: ${id}`);
  }
  assert.ok(gPanel.includes('soulheart-gcontact-source-'), 'source toggles are generated per source');
  for (const key of ['greeting', 'jLearning', 'bDreams', 'cAgentState', 'hMemory']) {
    assert.ok(gPanel.includes(`${key}:`), `source toggle missing: ${key}`);
  }
  assert.ok(gPanel.includes("value: 'local-reminder-center'") && gPanel.includes("value: 'dsh-session-notice'"));
  assert.ok(gPanel.includes('capabilityText(localCapability)') && gPanel.includes('capabilityText(nativeCapability)'));
  assert.ok(gPanel.includes("L('Host 没有返回通道能力；不能假定本地或原生通道可用。'"));
  assert.ok(gPanel.includes('cap.missing') && gPanel.includes('cap.limitations') && gPanel.includes('cap.semantics'));
  assert.ok(gPanel.includes('安全默认：插件本地提醒中心、所有来源关闭、UTC、静默关闭、不限频、模型关闭、候选 10 分钟'));
  assert.ok(gPanel.includes('Safe defaults: plugin-local reminder centre, all sources off, UTC, quiet off, no frequency caps, model off, candidate TTL 10 minutes'));
  assert.ok(gPanel.includes("L('时区无效：请填写 IANA 时区名（例如 Asia/Shanghai）。'"));
  assert.ok(gPanel.includes('每日/每周上限必须为留空（不限）或 0–100000 的整数（0 表示禁止）'));
  assert.ok(gPanel.includes('最短间隔必须为 0–44640 分钟'));
  assert.ok(gPanel.includes('候选有效期必须为 1–86400 秒'));
  assert.ok(gPanel.includes('启用模型时，每日模型调用上限必填，且为 1–1000 的整数'));
  assert.ok(gPanel.includes('模型超时必须为 100–120000 毫秒'));
  assert.ok(gPanel.includes('模板文本不能为空'));
  assert.ok(gPanel.includes('addTemplate') && gPanel.includes('soulheart-gcontact-template-text-'));
  assert.equal(gPanel.includes('soulheart-gcontact-template-id'), false, 'templates must not expose a raw ID input');

  // Authorization preview fields required by Q481/Q487.
  for (const field of [
    'preview.target?.workspaceName', 'preview.target?.sessionName', 'preview.audience?.context',
    'preview.channel?.name', 'preview.sources', 'preview.templates', 'preview.schedule?.timeZone',
    'preview.frequency?.daily', 'preview.cost?.modelEnabled', 'preview.stop', 'preview.prerequisites', 'preview.grants',
    '停止办法（保存后仍可随时使用）', 'Stop methods (always available after saving)',
  ]) {
    assert.ok(gPanel.includes(field), `missing authorization preview field: ${field}`);
  }
  assert.ok(gPanel.includes('if (!policyPreview) return;'));
  assert.ok(gPanel.includes('disabled: busy || !policyPreview'));
  assert.ok(gPanel.includes('confirm: true'));
  assert.ok(gPanel.includes('预览不写盘、不授权、不发送'));
  assert.ok(gPanel.includes("setError(result?.code || 'gContact-policy-apply-failed')"));
});

test('G contact controls keep Q492/Q499 phrases and forms preview-gated and explain restore/stop effects', () => {
  for (const phrase of [
    '今晚别主动找我', "don't contact me tonight", '只留本地提醒', 'local reminders only',
    '停止联系，保留学习和心跳', 'stop contact, keep learning and heartbeat',
    '恢复之前的联系设置', 'restore previous contact settings',
  ]) {
    assert.ok(gPanel.includes(phrase), `missing finite control phrase: ${phrase}`);
  }
  for (const id of [
    'soulheart-gcontact-control-text', 'soulheart-gcontact-control-preview-text',
    'soulheart-gcontact-control-action', 'soulheart-gcontact-control-preview-form',
    'soulheart-gcontact-control-apply', 'soulheart-gcontact-phrase-pause',
    'soulheart-gcontact-phrase-local', 'soulheart-gcontact-phrase-stop', 'soulheart-gcontact-phrase-restore',
  ]) {
    assert.ok(gPanel.includes(id), `missing contact control id: ${id}`);
  }
  for (const action of ['temporary-pause', 'local-only', 'contact-stop-keep-learning-heartbeat', 'restore-settings']) {
    assert.ok(gPanel.includes(action), `missing control action: ${action}`);
  }
  assert.ok(gPanel.includes('失效；其他句子会被拒绝，不会猜测你的意思') || gPanel.includes('Only the finite phrases above are understood; other sentences are rejected instead of guessed'));
  assert.ok(gPanel.includes('“恢复之前的联系设置”只恢复时区/静默/限额/模板/候选有效期等设置，绝不恢复旧的授权状态、通道授权、来源开关或模型许可'));
  assert.ok(gPanel.includes('restores only settings such as time zone, quiet, limits, templates and candidate TTL. It never restores old authorization status, channel grants, source toggles or model permission'));
  assert.ok(gPanel.includes('controlAction.expiresAtLocal') && gPanel.includes('controlAction.timeZone') && gPanel.includes('controlAction.utcOffset'));
  assert.ok(gPanel.includes('暂停与撤权立即生效'));
  assert.ok(gPanel.includes('到期：') && gPanel.includes('Expires:'));
  assert.ok(gPanel.includes('controlPreviewData?.settingsDiff'));
  assert.ok(gPanel.includes("'gContact.previewControl'") && gPanel.includes("'gContact.applyControl'"));
});

test('G contact candidate picker loads H/B/J only on explicit user action and previews/submits honestly', () => {
  for (const sourceName of ['greeting', 'h-memory', 'b-simulated-dream', 'c-agent-state', 'j-learning-share']) {
    assert.ok(gPanel.includes(`'${sourceName}'`), `missing candidate source: ${sourceName}`);
  }
  for (const id of [
    'soulheart-gcontact-candidate-source', 'soulheart-gcontact-candidate-preview',
    'soulheart-gcontact-candidate-submit', 'soulheart-gcontact-candidate-reject',
    'soulheart-gcontact-candidate-outcome', 'soulheart-gcontact-greeting-content',
    'soulheart-gcontact-greeting-template', 'soulheart-gcontact-h-memory', 'soulheart-gcontact-h-mode',
    'soulheart-gcontact-b-dream', 'soulheart-gcontact-j-note', 'soulheart-gcontact-c-confirm',
    'soulheart-gcontact-load-h', 'soulheart-gcontact-load-b', 'soulheart-gcontact-load-j',
  ]) {
    assert.ok(gPanel.includes(id), `missing candidate control id: ${id}`);
  }
  assert.ok(gPanel.includes("call('h.view'") && gPanel.includes("call('h.detail'"));
  assert.ok(gPanel.includes("call('sleep.view'") && gPanel.includes("call('j.learningNotes'"));
  assert.ok(gPanel.includes('async function loadHMemories()') && gPanel.includes('onClick: loadHMemories'));
  assert.ok(gPanel.includes('onClick: loadDreams') && gPanel.includes('onClick: loadLearningNotes'));
  assert.ok(gPanel.includes('request.sourceRef = { memoryId: hSelected'));
  assert.ok(gPanel.includes('request.sourceRef = { dreamId: bSelected }'));
  assert.ok(gPanel.includes('request.sourceRef = { noteId: note.id'));
  assert.ok(gPanel.includes('candidateSource === \'c-agent-state\' && !cConfirmed'));
  assert.ok(gPanel.includes("id: 'soulheart-gcontact-c-confirm'"));
  for (const label of [
    'B 模拟梦境', 'B simulated dream', '不是现实事实', 'not a reality fact',
    'C agentOnly', '不含用户心情', 'no user mood', 'H 视角', 'H perspective', 'J 学习笔记', 'J learning note',
    '模型生成', 'model-generated', '静态模板', 'static template', '用户模板', 'user template',
    '来源内容', 'source content',
  ]) {
    assert.ok(gPanel.includes(label) || gHelpers.includes(label), `missing candidate preview label: ${label}`);
  }
  assert.ok(gPanel.includes('contentPendingModel === true'));
  assert.ok(gPanel.includes('确认提交此候选') && gPanel.includes('Confirm and submit this candidate'));
  assert.ok(gPanel.includes('拒绝此候选预览') && gPanel.includes('Reject this candidate preview'));
  assert.ok(gPanel.includes('if (!candidatePreview) return;'));
  assert.ok(gPanel.includes("confirm: true, reason: 'user-rejected'"));
  assert.ok(gPanel.includes('previewId: candidatePreview.previewId, confirmationToken: candidatePreview.confirmationToken, confirm: true'));
  // Honest outcome wording, never claiming delivery without a delivered status.
  for (const label of [
    '这不是已读、已执行或已回复', 'This is not read, execution or a reply',
    '不是原生投递，也不是已读', 'not native delivery and not read',
    '没有确认 inbox 持久化；结果不等同于送达', 'without confirmed inbox persistence; this is not delivery',
    '投递结果未知（unknown）。不会自动重发', 'Delivery result is unknown. Nothing is auto-resent',
    '投递明确失败（failed），未送达', 'Delivery explicitly failed; nothing was delivered',
    '提交成功不等于已读', 'Submission success is not read',
  ]) {
    assert.ok(gPanel.includes(label) || source.includes(label), `missing honest delivery wording: ${label}`);
  }
  assert.ok(gPanel.includes('gContactCandidateStatusLabel') && gPanel.includes('gContactReceiptMeaning'));
  for (const statusWord of ['stored-local', 'submitted', 'unknown', 'failed', 'cancelled', 'delivered']) {
    assert.ok(source.includes(`'${statusWord}'`) || source.includes(`${statusWord}:`), `missing candidate status: ${statusWord}`);
  }
  assert.ok(gPanel.includes('回读此候选') && gPanel.includes('Read back this candidate'));
  assert.ok(gPanel.includes('取消候选…') && gPanel.includes('Cancel candidate…'));
  assert.ok(gPanel.includes('if (cancelArm !== candidateId) { setCancelArm(candidateId); return; }'));
  assert.ok(source.includes('查看简短状态') && source.includes('Show brief status'));
  assert.ok(gPanel.includes('Host 的“输入中/思考中”不可观测') && gPanel.includes('Host typing/thinking signals are not observable'));
  assert.ok(gPanel.includes('Host 的“输入中/思考中”不可观测') || gPanel.includes('Host typing/thinking'));
});

test('Q501 evaluation panel is neutral/off by default, preview/confirm/revoke gated and permission-neutral', () => {
  for (const key of [
    'Q501 本地行为评价（可选、默认中性/关闭、可撤销）', 'Q501 local behavior evaluation (optional, neutral/off by default, revocable)',
    '默认中性/关闭', 'neutral/off by default',
    '不新增强制好感度体系', 'adds no forced affection system',
    '不影响 G 的联系许可、授权或任何访问权限', 'does not affect G contact permission, authorization or any access',
    '故障、无候选、被拦截等系统原因不计作自主拒绝', 'System causes such as faults, no candidate or blocks are not counted as autonomous refusal',
    '只有显式/自愿分类才能记录', 'only explicit/voluntary classifications can be recorded',
    '关闭或撤销后，真实执行记录仍保留，历史事实不被改写', 'After off/revoke, real execution records remain and history is not rewritten',
    '真实执行记录（保留', 'Real execution records (',
    '不会把故障、无候选、被拦截或模型错误记成自主拒绝', 'faults, no candidate, blocks or model errors are never recorded as autonomous refusal',
  ]) {
    assert.ok(evalPanel.includes(key), `missing evaluation label: ${key}`);
  }
  for (const callName of ['gEvaluation.view', 'gEvaluation.policyPreview', 'gEvaluation.policyApply', 'gEvaluation.revoke', 'gEvaluation.record']) {
    assert.ok(evalPanel.includes(`'${callName}'`), `missing evaluation RPC usage: ${callName}`);
  }
  for (const id of [
    'soulheart-gevaluation-panel', 'soulheart-gevaluation-enabled', 'soulheart-gevaluation-example-positive',
    'soulheart-gevaluation-example-negative', 'soulheart-gevaluation-example-neutral',
    'soulheart-gevaluation-add-behavior', 'soulheart-gevaluation-policy-preview',
    'soulheart-gevaluation-policy-apply', 'soulheart-gevaluation-revoke',
    'soulheart-gevaluation-revoke-confirm', 'soulheart-gevaluation-record',
    'soulheart-gevaluation-record-behavior', 'soulheart-gevaluation-record-assessment',
    'soulheart-gevaluation-record-magnitude', 'soulheart-gevaluation-record-classification',
    'soulheart-gevaluation-record-execution-ref', 'soulheart-gevaluation-record-reason',
  ]) {
    assert.ok(evalPanel.includes(id), `missing evaluation control id: ${id}`);
  }
  for (const label of [
    'proactive-greeting', 'proactive-share', 'learning-share', 'diary-draft', 'quiet-choice',
    '正向示例：主动问候 +2', 'Positive example: proactive greeting +2',
    '负向示例：学习分享 -1（例外）', 'Negative example: learning share -1 (exception)',
    '恢复中性/关闭', 'Reset to neutral/off', 'user-requested-immediate',
    '主动问候', 'proactive greeting', '学习分享', 'learning share',
    'voluntary-choice', 'completed-action', 'explicit-user-feedback',
    '自愿选择', 'completed action', '用户明确反馈',
  ]) {
    assert.ok(evalPanel.includes(label), `missing evaluation label/example: ${label}`);
  }
  assert.equal(evalPanel.includes('system-constraint'), false, 'rejected system classifications are not offered');
  assert.equal(evalPanel.includes('no-candidate'), false, 'no-candidate is not offered as a voluntary classification');
  assert.ok(evalPanel.includes('if (!preview) return;'));
  assert.ok(evalPanel.includes('disabled: busy || !preview'));
  assert.ok(evalPanel.includes('if (!revokeArm) { setRevokeArm(true); return; }'));
  assert.ok(evalPanel.includes("call('gEvaluation.revoke', { ...fields, confirm: true })"));
  assert.ok(evalPanel.includes('if (!enabled && behaviors.some((item) => item.direction !== \'neutral\'))'));
  assert.ok(evalPanel.includes('const examples = {'));
  assert.ok(evalPanel.includes('function applyExample(name)') && evalPanel.includes('function rowsFromPolicy(policy)'));
  assert.ok(evalPanel.includes('gEvaluation.record') && evalPanel.includes('classification'));
  assert.equal(evalPanel.includes('runOpportunity'), false);
  assert.ok(evalPanel.includes('confirmationToken: preview.confirmationToken, confirm: true'));
});

test('F diary shows sourceStatus badges for entries, search and review with honest notices and no source bodies', () => {
  for (const notice of [
    '来源有效', 'Source valid', '来源已修正，请核对', 'Source was corrected; please verify',
    '来源已删除', 'Source was deleted', '来源当前不可用', 'Source is currently unavailable',
    '无法核对', 'Source cannot be verified', '来源引用', 'Source references',
  ]) {
    assert.ok(diaryPanel.includes(notice), `missing F source status copy: ${notice}`);
  }
  assert.ok(diaryPanel.includes('entry?.sourceRefs') && diaryPanel.includes('entry?.sourceStatus'));
  assert.ok(diaryPanel.includes("'data-source-status': status"));
  assert.ok(diaryPanel.includes('ref?.kind') && diaryPanel.includes('ref?.versionNo') && diaryPanel.includes('ref?.contentHash'));
  assert.equal(diaryPanel.includes('ref?.body'), false, 'source reference summary must not render source bodies');
  assert.ok((diaryPanel.match(/sourceStatusBadge\(/g) || []).length >= 4, 'badge helper plus entries, search and review usage');
  assert.ok(diaryPanel.includes('sourceStatusBadge(review)'));
  assert.ok(diaryPanel.includes('sourceStatusBadge(entry)'));
  assert.ok(diaryPanel.includes("call('diary.search'") && diaryPanel.includes('soulheart-diary-query'));
  assert.ok(diaryPanel.includes('搜索当前受众日记') && diaryPanel.includes('Search this audience’s diary'));
  // runtime limits copy names the current 5.1.0 control-centre refactor and the previous public stable 5.0.1 honestly.
  assert.ok(source.includes('5.1.0 控制中心重构带来'));
  assert.ok(source.includes('5.0.1 为上一公开正式版'));
  assert.ok(source.includes('The Soulheart 5.1.0 control-centre refactor brings'));
  assert.ok(source.includes('5.0.1 is the previous public stable release'));
  assert.equal(source.includes('4.20.0 正式版带来'), false, '4.20.0 is no longer the current release in runtime limits copy');
  assert.equal(source.includes('The Soulheart 4.20.0 release brings'), false, '4.20.0 is no longer the current release in runtime limits copy');
  assert.equal(source.includes('4.19.0 为上一正式版，带来按鱼归属'), false, '4.19.0 is no longer the previous release in runtime limits copy');
  assert.equal(source.includes('the previous public release, 4.19.0, brings per-fish ownership'), false, '4.19.0 is no longer the previous release in runtime limits copy');
  assert.equal(source.includes('4.19.0 正式版带来按鱼归属'), false, '4.19.0 is no longer the current release in runtime limits copy');
  assert.equal(source.includes('The Soulheart 4.19.0 release brings per-fish ownership'), false, '4.19.0 is no longer the current release in runtime limits copy');
  assert.equal(source.includes('4.18.0 正式版带来个体管理、长期授权中心'), false);
  assert.equal(source.includes('The Soulheart 4.18.0 release brings individual management'), false);
  assert.equal(source.includes('不接真实 H 记忆、F 日记正文或 G 主动消息'), false);
  assert.equal(source.includes('No real H memory, F diary body or G proactive messages'), false);
});
