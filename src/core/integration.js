/**
 * 4.12 onboarding / wish vocabulary.
 *
 * This module is pure. It does not read files, write module state or grant
 * anything. It only turns the approved Q427–Q450 entry points into explicit,
 * editable choices. The Host integration service remains responsible for
 * rechecking every choice against the original module before a write.
 */

const freeze = (value) => Object.freeze(value);
const deepFreeze = (value) => {
  if (Array.isArray(value)) value.forEach(deepFreeze);
  else if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};

export const INTEGRATION_PRESETS = deepFreeze([
  {
    id: 'minimal',
    label: { zh: '最小配置', en: 'Minimal' },
    summary: {
      zh: '只保存一份 A 作息，不新增任何后台活动。',
      en: 'Saves one A routine only and adds no background activity.',
    },
    writeCapabilities: ['routine'],
    recommendedAddOns: [],
    routine: { sleepAt: '23:00', wakeAt: '07:00' },
    preference: null,
    backgroundActivity: false,
  },
  {
    id: 'daily',
    label: { zh: '日常陪伴', en: 'Daily companionship' },
    summary: {
      zh: '保存作息，并加入一条可编辑的温和交流偏好；不启用后台活动。',
      en: 'Saves a routine and one editable gentle-communication preference; enables no background activity.',
    },
    writeCapabilities: ['routine', 'persona'],
    recommendedAddOns: [],
    routine: { sleepAt: '23:30', wakeAt: '07:30' },
    preference: { text: '交流时语气温和、自然，先回应对方真正关心的重点。', scope: 'global' },
    backgroundActivity: false,
  },
  {
    id: 'assistant',
    label: { zh: '个人助理', en: 'Personal assistant' },
    summary: {
      zh: '保存作息和“先结论、再步骤”的表达偏好；心跳、G 主动沟通、自主生活仍分别授权，不在预设内启用。',
      en: 'Saves a routine and a conclusion-first expression preference; heartbeat, G proactive communication and autonomous life remain separately authorized and are not enabled by this preset.',
    },
    writeCapabilities: ['routine', 'persona'],
    recommendedAddOns: ['heartbeat', 'proactive', 'autonomy', 'life'],
    routine: { sleepAt: '23:00', wakeAt: '07:00' },
    preference: { text: '先给结论和可执行步骤；信息不确定时明确说明，表达简洁。', scope: 'global' },
    backgroundActivity: false,
  },
  {
    id: 'custom',
    label: { zh: '自定义', en: 'Custom' },
    summary: {
      zh: '自行勾选要保存的作息或表达偏好；其它能力仍单列，不随预设授权。',
      en: 'Choose the routine or expression preference to save; all other capabilities stay separate and are never authorized by a preset.',
    },
    writeCapabilities: [],
    recommendedAddOns: [],
    routine: null,
    preference: null,
    backgroundActivity: false,
  },
]);

export const INTEGRATION_CAPABILITIES = deepFreeze([
  {
    id: 'routine',
    module: 'A',
    delivery: 'included',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '作息配置', en: 'Routine configuration' },
    detail: {
      zh: '随包提供。预览并确认后保存 A 自己的作息文件；它本身不创建定时任务，也不授权心跳。',
      en: 'Included. Preview and confirm to save A’s own routine file; it creates no timer and grants no heartbeat.',
    },
  },
  {
    id: 'persona',
    module: 'I',
    delivery: 'included',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '人设与表达', en: 'Persona & expression' },
    detail: {
      zh: '随包提供。经预览确认的偏好才写入 I；计划确认不是工具、模型或后台权限。',
      en: 'Included. Only previewed and confirmed preferences are written to I; plan confirmation is not tool, model or background permission.',
    },
  },
  {
    id: 'mood',
    module: 'C',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '心情记录', en: 'Mood records' },
    detail: {
      zh: '随包提供，按需添加到总览。用户自述与 Agent 模拟状态分开；Agent 动态要单独启用。',
      en: 'Included and optionally added to the overview. User reports and Agent simulated state stay separate; Agent dynamics need their own enablement.',
    },
  },
  {
    id: 'diary',
    module: 'F',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '本地日记', en: 'Local diary' },
    detail: {
      zh: '随包提供，按需添加卡片。草稿或候选只在确认后写入；不会自动写入 H，也不会自动发送。',
      en: 'Included and optionally added as a card. Drafts or candidates write only after confirmation; nothing is written to H or sent automatically.',
    },
  },
  {
    id: 'memory',
    module: 'H',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '本地记忆管理', en: 'Local memory management' },
    detail: {
      zh: '第一阶段随包提供，按需添加。可手动管理并使用原生 H；不自动注入、不实时同步外部记忆。',
      en: 'Phase 1 is included and optionally added. Manage local memories and use native H manually; no automatic injection and no live external-memory sync.',
    },
  },
  {
    id: 'knowledge',
    module: 'J',
    delivery: 'enable-on-demand',
    requires: [],
    separateAuthorization: true,
    backgroundActivity: false,
    label: { zh: '本地知识与学习', en: 'Local knowledge & learning' },
    detail: {
      zh: '第一阶段随包提供。导入、检索和按需学习各按原 J 授权；不自动联网、不调用付费模型。',
      en: 'Included phase 1. Import, retrieval and on-demand learning keep their original J grants; no internet or paid model calls automatically.',
    },
  },
  {
    id: 'heartbeat',
    module: 'A',
    delivery: 'enable-on-demand',
    requires: ['routine'],
    separateAuthorization: true,
    backgroundActivity: true,
    label: { zh: 'A 内部心跳', en: 'A internal heartbeat' },
    detail: {
      zh: '依赖一份有效 A 作息，并必须在 A 面板单独绑定会话和确认授权。它只产生插件内机会，不主动发消息。',
      en: 'Requires a valid A routine and a separate explicit session-bound authorization in the A panel. It creates only in-plugin opportunities and sends no message.',
    },
  },
  {
    id: 'proactive',
    module: 'G',
    delivery: 'enable-on-demand',
    requires: [],
    separateAuthorization: true,
    backgroundActivity: false,
    label: { zh: 'G 主动沟通', en: 'G proactive communication' },
    detail: {
      zh: '必须在 G 面板单独授权。唯一通道是插件内本地提醒中心；只在打开或刷新时可见，不外部送达。',
      en: 'Must be authorized separately in the G panel. Its only channel is the local in-plugin reminder centre, visible on open/refresh, with no external delivery.',
    },
  },
  {
    id: 'autonomy',
    module: 'F/A',
    delivery: 'enable-on-demand',
    requires: [],
    separateAuthorization: true,
    backgroundActivity: true,
    label: { zh: '自主行为', en: 'Autonomous behaviour' },
    detail: {
      zh: '由现有 F 自主策略单独确认，默认关闭。未配置模型时不会生成模型结果；本引导不会启用它。',
      en: 'Separately confirmed through the existing F autonomy policy and off by default. Without a configured model no model result is produced; this guide never enables it.',
    },
  },
  {
    id: 'life',
    module: 'life',
    delivery: 'enable-on-demand',
    requires: ['heartbeat'],
    separateAuthorization: true,
    backgroundActivity: true,
    label: { zh: '自主生活', en: 'Autonomous life' },
    detail: {
      zh: '依赖 A 已有内部机会并在 life 面板逐项授权。它本身不新建调度器；本引导不会启用它。',
      en: 'Consumes existing A internal opportunities and is separately authorized in the life panel. It creates no scheduler; this guide never enables it.',
    },
  },
  {
    id: 'sleep-dream',
    module: 'B',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '睡眠与梦', en: 'Sleep & dreams' },
    detail: {
      zh: '随包提供，按需添加到总览。睡眠、梦境与“今晚不记梦”都是本地手动记录；不创建定时任务、不调用模型，也不写入或迁移旧 rhythm.json 字段。',
      en: 'Included and optionally added to the overview. Sleep, dreams and “no dream tonight” are local manual records; they create no timer, call no model and never write or migrate legacy rhythm.json fields.',
    },
  },
  {
    id: 'day-plan',
    module: 'D',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '小日子与日常计划', en: 'Small days & daily plans' },
    detail: {
      zh: '随包提供，按需添加。计划只是本地安排；不自动执行、不创建调度，也不读取或改写旧 today_plan / pending。',
      en: 'Included and optionally added. Plans are local arrangements only; they are never executed or scheduled automatically and do not read or rewrite legacy today_plan / pending.',
    },
  },
  {
    id: 'dates',
    module: 'E',
    delivery: 'add-card',
    requires: [],
    separateAuthorization: false,
    backgroundActivity: false,
    label: { zh: '纪念日', en: 'Dates' },
    detail: {
      zh: '随包提供，按需添加。纪念日是本地记录与日期预览；G 提醒仍需 G 单独授权，未授权时只保留日期，不自动发送或创建调度。',
      en: 'Included and optionally added. Anniversaries are local records and date previews; G reminders still require separate G authorization, and without it only the dates are retained — nothing is sent or scheduled automatically.',
    },
  },
]);

export const ONBOARDING_SCENARIOS = deepFreeze([
  {
    id: 'rhythm',
    label: { zh: '想让她有作息', en: 'Give her a daily rhythm' },
    summary: {
      zh: '保存起床与睡觉时间，并可在之后单独授权内部心跳。',
      en: 'Save wake and sleep times; an internal heartbeat can be authorized separately later.',
    },
    outcomes: {
      zh: ['写入 A 自己的作息文件，不修改旧 rhythm.json', '默认不创建定时任务', '只在 A 面板单独确认后才可能有心跳'],
      en: ['Writes A’s own routine file, not legacy rhythm.json', 'Creates no timer by default', 'A heartbeat exists only after separate confirmation in the A panel'],
    },
    permissions: {
      zh: ['确认一次作息配置写入；不需要或授予后台权限'],
      en: ['One confirmed routine write; no background permission is requested or granted'],
    },
    stop: {
      zh: '在 A 面板修改或撤销；未授权心跳时没有需要停止的后台活动。',
      en: 'Edit or undo it in the A panel; without a separately authorized heartbeat there is no background activity to stop.',
    },
    capabilities: ['routine'],
  },
  {
    id: 'remember',
    label: { zh: '希望她记得一些事', en: 'Help her remember a few things' },
    summary: {
      zh: '使用原生 H 本地记忆管理，手动保存或导入你选定的副本。',
      en: 'Use native H local memory management to save manually or import a copy you select.',
    },
    outcomes: {
      zh: ['记忆保存在本地 H', '不会自动同步外部记忆', '不会把日记、学习资料或真实经历自动复制进来'],
      en: ['Memories stay in local H', 'External memory is not synced automatically', 'Diary, learning material or real experiences are not copied automatically'],
    },
    permissions: {
      zh: ['每次新增或导入仍需原来的确认与 H 授权；默认不自动注入'],
      en: ['Each add or import keeps its original confirmation and H grants; no automatic injection'],
    },
    stop: {
      zh: '在 H 面板归档、删除或撤回授权；停止使用 H 不会删除其它模块数据。',
      en: 'Archive, delete or revoke grants in the H panel; stopping H does not delete other module data.',
    },
    capabilities: ['memory'],
  },
  {
    id: 'mood',
    label: { zh: '想记录今天的心情', en: 'Record today’s mood' },
    summary: {
      zh: '用户自述与 Agent 自己的模拟状态分开保存，互不冒充。',
      en: 'User reports and the Agent’s simulated state are stored separately and never impersonate each other.',
    },
    outcomes: {
      zh: ['用户自述只在确认后写入', 'Agent 状态默认关闭，需在 C 面板单独开启', '不会根据心情自动改作息'],
      en: ['User reports write only after confirmation', 'Agent state is off by default and enabled separately in C', 'Mood never changes the routine automatically'],
    },
    permissions: {
      zh: ['每次记录单独确认；Agent 动态有独立开关'],
      en: ['Each record is confirmed separately; Agent dynamics have their own switch'],
    },
    stop: {
      zh: '在 C 面板停止记录或关闭 Agent 动态；已有历史保留，除非你另行删除。',
      en: 'Stop recording or disable Agent dynamics in C; existing history stays unless you delete it separately.',
    },
    capabilities: ['mood'],
  },
  {
    id: 'diary',
    label: { zh: '想把日子写下来', en: 'Keep a diary of small days' },
    summary: {
      zh: '在本地 F 日记中由你决定是否保存一条记录。',
      en: 'You decide whether to save an entry in the local F diary.',
    },
    outcomes: {
      zh: ['仅保存你预览并确认的日记', '按受众隔离，不自动写入记忆', '不自动发送或投递'],
      en: ['Only previewed and confirmed diary entries are saved', 'Audience isolation applies and nothing is written to memory automatically', 'Nothing is sent or delivered automatically'],
    },
    permissions: {
      zh: ['每次确认保存；无需模型或网络'],
      en: ['One confirmation per save; no model or network required'],
    },
    stop: {
      zh: '在 F 面板停止使用或删除相应条目；数据不会因移除总览卡片而删除。',
      en: 'Stop using F or delete an entry in its panel; removing an overview card does not delete data.',
    },
    capabilities: ['diary'],
  },
]);

export const ADOPTION_SOURCE_MANIFEST = deepFreeze([
  {
    id: 'legacy-rhythm',
    label: { zh: '旧 rhythm.json 作息', en: 'Legacy rhythm.json routine' },
    scope: { zh: '当前已选数据源文件中的作息、日期与睡眠质量字段', en: 'Routine, date and sleep-quality fields in the currently selected data source' },
    purpose: { zh: '比较旧作息与 A 配置，预览是否复制；不会修改或删除旧文件。', en: 'Compare legacy values with A and preview an optional copy; the old file is never changed or deleted.' },
    manualField: 'manualRoutine',
  },
  {
    id: 'persona',
    label: { zh: 'I 已有来源、锁定段落与表达偏好', en: 'Existing I sources, locked sections and expression preferences' },
    scope: { zh: 'Soulheart 自己的 persona 状态', en: 'Soulheart’s own persona state' },
    purpose: { zh: '逐项查看与候选内容的差异，默认保留旧人设，锁定段落不覆盖。', en: 'Preview differences item by item, keep the old persona by default and never overwrite locked sections.' },
    manualField: 'manualPersona',
  },
  {
    id: 'memory',
    label: { zh: '原生 H 记忆与旧副本批次', en: 'Native H memories and legacy copy batches' },
    scope: { zh: '当前工作区的 H 记录与导入批次元数据', en: 'Current workspace H records and import-batch metadata' },
    purpose: { zh: '核对已有记忆、墓碑和授权，确认恢复配置不会删除它们；不读取外部记忆数据库。', en: 'Check existing memories, tombstones and grants so rollback can preserve them; external memory databases are not read.' },
    manualField: 'manualMemoryCopy',
  },
  {
    id: 'schedules',
    label: { zh: '按 Soulheart 协议标记的 DSH 定时任务与 A 心跳状态', en: 'Soulheart-signature DSH scheduled tasks and A heartbeat state' },
    scope: { zh: '仅按三签名匹配得到的任务摘要及 A 自己的心跳状态，不读取无关任务标题', en: 'Only three-signature task summaries and A’s own heartbeat state; unrelated task titles are not read' },
    purpose: { zh: '发现可能重复的旧心跳并保留原状；没有受支持控制接口时列出人工核对步骤。', en: 'Find a possibly duplicating legacy heartbeat and leave it intact; when no supported control exists, give manual verification steps.' },
    manualField: 'manualSchedules',
  },
  {
    id: 'preserved',
    label: { zh: 'F 日记、H 记忆、J 学习笔记与个体连续性摘要', en: 'F diary, H memories, J learning notes and individual-continuity summary' },
    scope: { zh: '仅当前工作区的数量、版本与健康摘要，不扫描无关文档或私聊', en: 'Only counts, versions and health summaries for the current workspace; no unrelated documents or private chats are scanned' },
    purpose: { zh: '证明接入和回滚前后这些独立记录仍可读、不会被整目录覆盖。', en: 'Establish that these independent records remain readable across adoption and rollback, without whole-directory overwrite.' },
    manualField: null,
  },
]);

export const MEMORY_RESPONSIBILITY_MATRIX = deepFreeze([
  {
    id: 'external-memory',
    label: { zh: '继续使用外部记忆插件', en: 'Keep an external memory plugin' },
    readBy: { zh: '外部插件（Soulheart 不读取其数据库）', en: 'External plugin (Soulheart does not read its database)' },
    writeBy: { zh: '外部插件', en: 'External plugin' },
    injectBy: { zh: '外部插件按其自身规则（未知，待核对）', en: 'External plugin under its own rules (unknown, verify manually)' },
    unknown: { zh: '实时同步、全局去重与注入状态均未核实', en: 'Live sync, global de-duplication and injection state are unverified' },
    sync: false,
  },
  {
    id: 'selected-copy',
    label: { zh: '导入你选定的一份旧记忆副本', en: 'Import a legacy memory copy you select' },
    readBy: { zh: 'H 只读你明确提供的那份副本', en: 'H reads only the copy you explicitly provide' },
    writeBy: { zh: 'H 原生导入批次，保留来源、版本与墓碑', en: 'H native import batch, preserving sources, versions and tombstones' },
    injectBy: { zh: 'H 默认不自动注入；仍按原授权查询', en: 'H does not inject automatically; original grants still govern queries' },
    unknown: { zh: '不会实时同步原库，也不能保证跨库全局去重', en: 'It does not sync the original store live or guarantee cross-store de-duplication' },
    sync: false,
  },
  {
    id: 'native-h',
    label: { zh: '直接使用原生 H', en: 'Use native H directly' },
    readBy: { zh: 'H 本地库与显式授权查询', en: 'Local H store and explicitly authorized queries' },
    writeBy: { zh: 'H 手动确认；自主写入仍需单独授权', en: 'Manual H confirmation; autonomous writes still need separate consent' },
    injectBy: { zh: '关闭/不自动注入；只用于显式读取或用户选定引用', en: 'Off / not automatic; only explicit reads or user-selected references' },
    unknown: { zh: '完整知识库、生产模型长期记忆与实时云同步未接入', en: 'Full knowledge base, production-model long-term memory and live cloud sync are not connected' },
    sync: false,
  },
]);

export const ADOPTION_RESPONSIBILITY_OPTIONS = deepFreeze([
  { id: 'keep', label: { zh: '沿用原状', en: 'Keep as-is' }, requiresVerifiedStop: false },
  { id: 'takeover', label: { zh: '接管', en: 'Take over' }, requiresVerifiedStop: true },
  { id: 'coexist', label: { zh: '并存', en: 'Coexist' }, requiresVerifiedStop: false },
  { id: 'disable', label: { zh: '停用', en: 'Disable' }, requiresVerifiedStop: true },
]);

export const OFFICIAL_INSTALL_STEPS = deepFreeze({
  shortPrompt: {
    zh: '请先确认，你现在打开的是想接入心海的那条鱼的对话吗？如果养了多条鱼，请分别进入对应对话接入。插件已经安装过的话，我们先看看已有绑定，避免重复安装。请读 DeepSeek Harness 官方文档的插件安装说明，先用隔离 profile 检查兼容与官方安装命令，再帮我在这个 profile 安装 Soulheart。不要替换我的现有 profile，也不要删除已有数据。',
    en: 'First, please confirm: is this the conversation for the fish you want to connect to Soulheart? If you keep multiple fish, enter each conversation separately to connect. If Soulheart is already installed, we will look at existing bindings first to avoid installing it again. Read DeepSeek Harness’s official plugin installation documentation, check compatibility and the official install command in an isolated profile first, then help me install Soulheart in that profile. Do not replace my existing profile or delete existing data.',
  },
  postInstallPrompt: {
    zh: 'Soulheart 已安装在这个 profile。请打开 Soulheart 的“引导/开始使用”说明如何确认版本和插件已加载；我不会授权任何后台活动。',
    en: 'Soulheart is installed in this profile. Open Soulheart’s Guide to show how to verify the version and that the plugin loaded; I do not authorize any background activity.',
  },
  uninstallCommand: 'dsh plugin --profile <profile> remove dsh-whale-soulheart',
  verifySteps: {
    zh: [
      '重新启动或重新打开已安装该插件的 DSH profile（具体启动方式以当前 DSH 官方说明为准）。',
      '在侧栏选择 Soulheart，核对页头版本与“候选/正式”标记。',
      '打开“引导”页，查看当前工作区与各模块读取结果；读取成功不等于已启用或已授权。',
    ],
    en: [
      'Restart or reopen the DSH profile where the plugin was installed (follow current official DSH launch guidance).',
      'Select Soulheart in the sidebar and verify the version and candidate/released label in the header.',
      'Open Guide and inspect the current workspace and module reads; a successful read does not mean enabled or authorized.',
    ],
  },
});

const CAPABILITIES_BY_ID = new Map(INTEGRATION_CAPABILITIES.map((item) => [item.id, item]));
const PRESETS_BY_ID = new Map(INTEGRATION_PRESETS.map((item) => [item.id, item]));

export function integrationCapability(id) {
  return CAPABILITIES_BY_ID.get(id) ?? null;
}

export function integrationPreset(id) {
  return PRESETS_BY_ID.get(id) ?? null;
}

export function validatePresetSelection(presetId, requested = []) {
  const preset = integrationPreset(presetId);
  if (!preset) return { ok: false, code: 'unknown-preset' };
  const ids = [...new Set(Array.isArray(requested) && requested.length > 0
    ? requested.filter((id) => typeof id === 'string')
    : preset.writeCapabilities)];
  if (ids.some((id) => !CAPABILITIES_BY_ID.has(id))) return { ok: false, code: 'unknown-capability' };
  const unsupported = ids.filter((id) => {
    const capability = integrationCapability(id);
    return capability.separateAuthorization || !['routine', 'persona'].includes(id);
  });
  if (unsupported.length > 0) return { ok: false, code: 'capability-not-a-preset-write', unsupported };
  return { ok: true, preset, capabilityIds: ids };
}

export function missingDependencies(capabilityIds = []) {
  const selected = new Set(Array.isArray(capabilityIds) ? capabilityIds : []);
  const missing = [];
  for (const id of selected) {
    const capability = integrationCapability(id);
    if (!capability) continue;
    for (const dependency of capability.requires) {
      if (!selected.has(dependency)) missing.push({ capability: id, requires: dependency });
    }
  }
  return missing;
}

export function capabilityCatalogView() {
  return INTEGRATION_CAPABILITIES.map((item) => ({
    ...item,
    dependenciesMet: missingDependencies([item.id, ...item.requires]).length === 0,
    note: item.separateAuthorization
      ? 'separate-explicit-authorization-required'
      : item.delivery === 'add-card' ? 'card-visibility-is-not-enablement' : 'included-does-not-mean-enabled',
  }));
}

export function scenarioView() {
  return ONBOARDING_SCENARIOS.map((item) => ({ ...item }));
}

export function adoptionManifestView() {
  return {
    sources: ADOPTION_SOURCE_MANIFEST.map((item) => ({ ...item })),
    memoryResponsibilities: MEMORY_RESPONSIBILITY_MATRIX.map((item) => ({ ...item })),
    responsibilityOptions: ADOPTION_RESPONSIBILITY_OPTIONS.map((item) => ({ ...item })),
    rule: {
      zh: '未获准的来源不读取；拒绝后仍可手动填写。外部控制接口未知时保留原状并显示“待核对”。',
      en: 'A source is not read without permission; manual entry still works after refusal. Unknown external controls stay unchanged and are marked “needs verification”.',
    },
  };
}

function cleanHours(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2})[:：](\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function shiftClock(value, minutes) {
  const clean = cleanHours(value);
  if (!clean) return null;
  const [hour, minute] = clean.split(':').map(Number);
  const total = ((hour * 60 + minute + minutes) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function firstCleanText(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function parseShift(text) {
  const match = text.match(/(晚|推迟|延后|提前|早)(?:一点|一些|稍晚|稍早)?\s*(\d+)?\s*(分钟|分|小时|钟头)?/);
  if (!match) return null;
  const direction = ['晚', '推迟', '延后'].includes(match[1]) ? 1 : -1;
  let minutes = null;
  if (match[2]) {
    const amount = Number(match[2]);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    minutes = match[3] === '小时' || match[3] === '钟头' ? amount * 60 : amount;
  } else if (/半/.test(match[0])) minutes = 30;
  if (minutes === null) return null;
  if (minutes > 720) return null;
  return direction * minutes;
}

function pushClarification(list, entry) {
  if (!list.some((item) => item.id === entry.id)) list.push(entry);
}

function explicitSubject(section, flat) {
  if (section?.subject !== undefined && section?.subject !== null) return section.subject;
  if (flat !== undefined && flat !== null) return flat;
  return null;
}

function dreamPauseSubjectFromText(text) {
  const segments = text.split(/[，,。；;！!？?\n]/);
  const subjects = [];
  for (const segment of segments) {
    if (!/(?:(?:今晚|今夜|今天)[^，。；;]{0,8}(?:不|别|不要|不用|无需|不想)\s*记梦)|(?:(?:不|别|不要|不用|无需)\s*记梦)/.test(segment)) continue;
    if (/我/.test(segment)) subjects.push('user');
    else if (/(?:她|鱼)/.test(segment)) subjects.push('agent');
    else subjects.push(null);
  }
  return subjects.length > 0 && subjects.every((subject) => subject === 'agent') ? 'agent' : null;
}

function planMoveSubjectFromText(text) {
  const subjects = [];
  for (const match of text.matchAll(/计划/g)) {
    const before = text.slice(Math.max(0, match.index - 16), match.index);
    const markers = [...before.matchAll(/我|她|鱼/g)];
    if (markers.length === 0) {
      subjects.push(null);
      continue;
    }
    subjects.push(markers.at(-1)[0] === '我' ? 'user' : 'agent');
  }
  return subjects.length > 0 && subjects.every((subject) => subject === 'agent') ? 'agent' : null;
}

/**
 * Deterministic short-sentence parser for the explicitly documented 4.12
 * phrases. A model-backed Host may explain broader language and call the
 * structured form/tool instead; this parser never claims general NLU.
 */
export function parseIntegrationWish(textInput, { answers = {}, currentRoutine = null, timeZone = null } = {}) {
  const text = typeof textInput === 'string' ? textInput.trim() : '';
  if (!text) return { ok: false, code: 'wish-text-required' };
  if (/以后别这样|别这样了|不要再这样|stop doing that/i.test(text)) return { ok: false, code: 'feedback-intent' };
  if (/撤销上次许愿|回退上次许愿|撤销刚才的许愿|undo (the )?last wish/i.test(text)) return { ok: false, code: 'wish-undo-intent' };
  const input = answers && typeof answers === 'object' ? answers : {};
  const clarifications = [];
  const routineClause = /(作息|睡觉|起床|睡眠)/.test(text);
  const personaClause = /(表达|说话|语气|回复|人设)/.test(text);
  const dreamPauseClause = /(?:(?:今晚|今夜|今天)[^。；;]{0,8}(?:不|别|不要|不用|无需|不想)\s*记梦)|(?:(?:不|别|不要|不用|无需)\s*记梦)/.test(text);
  const planMoveClause = /计划/.test(text) && /(?:推到|推迟到|挪到|改到|延到)[^。；;]{0,8}明天/.test(text);
  const anniversaryClause = /满月/.test(text) && /(?:记住|记得|记下|记录|今天是|今天)/.test(text);
  if (!routineClause && !personaClause && !dreamPauseClause && !planMoveClause && !anniversaryClause) {
    return { ok: false, code: 'wish-not-understood' };
  }

  let routine = null;
  let persona = null;
  let dreamPause = null;
  let planMove = null;
  let anniversary = null;

  if (routineClause) {
    let subject = input.routineSubject ?? null;
    if (!subject) {
      const hasMine = /(?:我的|我)\s*的?\s*(?:作息|睡觉|起床|睡眠)/.test(text);
      const hasHers = /(?:她的|她|鱼的)\s*的?\s*(?:作息|睡觉|起床|睡眠)/.test(text);
      if (hasMine && !hasHers) subject = 'user';
      else if (hasHers && !hasMine) subject = 'agent';
    }
    if (!['user', 'agent'].includes(subject)) {
      pushClarification(clarifications, {
        id: 'routine_subject', field: 'routineSubject', kind: 'choice',
        question: { zh: '这条作息是给谁的？A 作息在当前工作区只有一份配置。', en: 'Whose routine is this? A has one routine configuration in the current workspace.' },
        options: ['user', 'agent'],
      });
    } else if (subject !== 'user') {
      pushClarification(clarifications, {
        id: 'routine_subject', field: 'routineSubject', kind: 'choice',
        question: { zh: 'A 作息在当前工作区只有一份“我/我们”的配置。要按当前用户的作息调整吗？', en: 'A has one “my/our” routine configuration in this workspace. Adjust that routine instead?' },
        options: ['user'],
      });
    }
    const explicitSleep = cleanHours(input.sleepAt) ?? cleanHours(text.match(/(?:从|于)?\s*(\d{1,2}[:：]\d{2})\s*(?:到|至|—|-|~)\s*\d{1,2}[:：]\d{2}/)?.[1]);
    const explicitWake = cleanHours(input.wakeAt) ?? cleanHours(text.match(/\d{1,2}[:：]\d{2}\s*(?:到|至|—|-|~)\s*(\d{1,2}[:：]\d{2})/)?.[1]);
    const parsedShift = input.routineShiftMinutes !== undefined
      ? (Number.isInteger(input.routineShiftMinutes) && input.routineShiftMinutes !== 0 ? input.routineShiftMinutes : null)
      : parseShift(text);
    let sleepAt = explicitSleep;
    let wakeAt = explicitWake;
    if (!sleepAt || !wakeAt) {
      if (parsedShift !== null && currentRoutine?.sleepAt && currentRoutine?.wakeAt) {
        sleepAt = shiftClock(currentRoutine.sleepAt, parsedShift);
        wakeAt = shiftClock(currentRoutine.wakeAt, parsedShift);
      } else if (parsedShift === null) {
        pushClarification(clarifications, {
          id: 'routine_time', field: 'sleepAt/wakeAt', kind: 'time',
          question: { zh: '要把作息调整多少？例如晚 30 分钟，或直接填写目标睡觉与起床时间。', en: 'How much should the routine move? For example 30 minutes later, or enter target sleep and wake times.' },
          editableDefault: { sleepAt: '23:30', wakeAt: '07:30' },
        });
      } else {
        pushClarification(clarifications, {
          id: 'routine_base', field: 'sleepAt/wakeAt', kind: 'time',
          question: { zh: '当前没有可用的 A 作息作基准，请填写目标睡觉与起床时间。', en: 'There is no current A routine to adjust. Enter the target sleep and wake times.' },
          editableDefault: { sleepAt: '23:00', wakeAt: '07:00' },
        });
      }
    }
    const routineTimeZone = typeof input.timeZone === 'string' && input.timeZone.trim()
      ? input.timeZone.trim()
      : (currentRoutine?.timeZone ?? (typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : null));
    if (sleepAt && wakeAt && !routineTimeZone) {
      pushClarification(clarifications, {
        id: 'routine_timezone', field: 'timeZone', kind: 'choice',
        question: { zh: '请确认这份作息使用的时区。', en: 'Confirm the time zone for this routine.' },
        options: ['Asia/Shanghai', 'UTC'],
      });
    }
    routine = {
      subject, sleepAt, wakeAt, timeZone: routineTimeZone,
      shiftMinutes: parsedShift,
      needs: clarifications.filter((item) => ['routine_subject', 'routine_time', 'routine_base', 'routine_timezone'].includes(item.id)).map((item) => item.id),
    };
  }

  if (personaClause) {
    let subject = input.personaSubject ?? null;
    if (!subject) {
      const hasHer = /(?:她的|她|鱼的)\s*的?\s*(?:表达|说话|语气|回复|人设)/.test(text);
      const hasMine = /(?:我的|我)\s*的?\s*(?:表达|说话|语气|回复|人设)/.test(text);
      if (hasHer && !hasMine) subject = 'agent';
      else if (hasMine && !hasHer) subject = 'user';
    }
    if (!['agent', 'user', 'shared'].includes(subject)) {
      pushClarification(clarifications, {
        id: 'persona_subject', field: 'personaSubject', kind: 'choice',
        question: { zh: '要改的是心海的表达，还是你自己的表达？插件只能保存心海的表达偏好。', en: 'Is this about the Agent’s expression or your own? The plugin can store only confirmed Agent-expression preferences.' },
        options: ['agent', 'user'],
      });
    } else if (subject !== 'agent') {
      pushClarification(clarifications, {
        id: 'persona_subject', field: 'personaSubject', kind: 'choice',
        question: { zh: 'I 人设与表达保存的是心海的表达偏好。要保存一条约束心海表达方式的偏好，还是只把它当作你自己的要求？', en: 'I stores the Agent’s expression preferences. Save a preference that shapes how the Agent expresses itself, or keep this only as your own request?' },
        options: ['agent'],
      });
    }
    let preferenceText = typeof input.personaText === 'string' && input.personaText.trim()
      ? input.personaText.trim().slice(0, 2000) : null;
    if (!preferenceText) {
      if (/简短|简洁|短一点|短些|少说/.test(text)) preferenceText = '表达更简短：先给结论，省略重复铺陈。';
      else if (/温柔|柔和|温和/.test(text)) preferenceText = '交流时保持温和、自然的语气。';
      else if (/详细|展开|说清楚/.test(text)) preferenceText = '需要解释时先说清结论，再补充必要的原因和步骤。';
      else if (/直接|直白/.test(text)) preferenceText = '表达直接、清楚，减少不必要的铺垫。';
    }
    if (!preferenceText) {
      pushClarification(clarifications, {
        id: 'persona_text', field: 'personaText', kind: 'text',
        question: { zh: '你希望她的表达具体往哪个方向改？例如更简短、更温和，或先给结论。', en: 'How should her expression change? For example shorter, gentler, or conclusion-first.' },
      });
    }
    persona = {
      subject, text: preferenceText, scope: input.preferenceScope === 'work' ? 'work' : 'global',
      needs: clarifications.filter((item) => ['persona_subject', 'persona_text'].includes(item.id)).map((item) => item.id),
    };
  }

  if (dreamPauseClause) {
    const explicitZone = firstCleanText(
      input.dreamPause?.timeZone, input.dreamPause?.timezone, input.dreamPause?.startTimeZone,
      input.dreamPauseTimeZone, input.dreamPause_timezone,
      input.timeZone, timeZone,
    );
    const resolvedZone = explicitZone
      || (typeof currentRoutine?.timeZone === 'string' && currentRoutine.timeZone.trim()
        ? currentRoutine.timeZone.trim() : null);
    const requestedSubject = explicitSubject(input.dreamPause, input.dreamPauseSubject);
    const subject = requestedSubject === 'agent'
      ? 'agent'
      : (requestedSubject === null ? dreamPauseSubjectFromText(text) : null);
    if (!subject) {
      pushClarification(clarifications, {
        id: 'dream_pause_subject', field: 'dreamPauseSubject', kind: 'choice',
        question: {
          zh: 'B 目前只记录心海（Agent）的“今晚不记梦”；这条是为她记录的吗？',
          en: 'B currently records only the Agent’s “no dream tonight”; is this meant for her?',
        },
        options: ['agent'],
      });
    }
    if (!resolvedZone) {
      pushClarification(clarifications, {
        id: 'dream_pause_timezone', field: 'dreamPauseTimeZone', kind: 'text',
        question: {
          zh: '“今晚”按哪个时区计算？请填写 IANA 时区，例如 Asia/Shanghai；当前没有可用的 A 作息时区。',
          en: 'Which time zone defines “tonight”? Enter an IANA zone such as Asia/Shanghai; no A-routine time zone is available.',
        },
      });
    }
    dreamPause = {
      subject, timeZone: resolvedZone,
      needs: clarifications.filter((item) => ['dream_pause_subject', 'dream_pause_timezone'].includes(item.id)).map((item) => item.id),
    };
  }

  if (planMoveClause) {
    const requestedSubject = explicitSubject(input.planMove, input.planMoveSubject);
    const subject = requestedSubject === 'agent'
      ? 'agent'
      : (requestedSubject === null ? planMoveSubjectFromText(text) : null);
    if (!subject) {
      pushClarification(clarifications, {
        id: 'plan_move_subject', field: 'planMoveSubject', kind: 'choice',
        question: {
          zh: 'D 支持用户、心海（Agent）或共同的计划；这条引导许愿目前只移动心海（Agent）今天的计划。要处理她的计划吗？',
          en: 'D supports user, Agent or joint plans; this guide wish currently moves only today’s Agent-owned plan. Use her plan instead?',
        },
        options: ['agent'],
      });
    }
    planMove = {
      subject,
      planId: firstCleanText(
        input.planMove?.planId, input.planMove?.id, input.planMove?.targetPlanId,
        input.planMovePlanId, input.planMoveTargetId, input.planMoveTargetPlanId,
      ),
      needs: clarifications.filter((item) => item.id === 'plan_move_subject').map((item) => item.id),
    };
  }

  if (anniversaryClause) {
    const validSubjects = ['user', 'agent', 'joint', 'third-party'];
    const hasHer = /(?:她的|她|鱼)[^，。；;]{0,8}满月/.test(text);
    const hasMine = /(?:我的|我)[^，。；;]{0,8}满月/.test(text);
    let subject = input.anniversary?.subject ?? input.anniversarySubject ?? null;
    if (!subject && hasHer && !hasMine) subject = 'agent';
    if (subject !== null && subject !== undefined && !validSubjects.includes(subject)) {
      pushClarification(clarifications, {
        id: 'anniversary_subject', field: 'anniversarySubject', kind: 'choice',
        question: {
          zh: '这条满月属于谁？请明确选择，不会从“我的”自动推断，也不会覆盖已有主体。',
          en: 'Whose monthly milestone is this? Choose explicitly; “my” is never inferred and an existing owner is never overwritten.',
        },
        options: validSubjects,
      });
      subject = null;
    }
    if (!subject) {
      pushClarification(clarifications, {
        id: 'anniversary_subject', field: 'anniversarySubject', kind: 'choice',
        question: {
          zh: '这条满月属于谁？只有“她的”会被明确映射为 Agent；其他说法需要你确认。',
          en: 'Whose monthly milestone is this? Only “hers” is explicitly mapped to the Agent; other wording needs your confirmation.',
        },
        options: validSubjects,
      });
    }
    const explicitZone = firstCleanText(
      input.anniversary?.timeZone, input.anniversary?.timezone, input.anniversary?.startTimeZone,
      input.anniversaryTimeZone, input.anniversary_timezone,
      input.timeZone, timeZone,
    );
    const resolvedZone = explicitZone
      || (typeof currentRoutine?.timeZone === 'string' && currentRoutine.timeZone.trim()
        ? currentRoutine.timeZone.trim() : null);
    if (!resolvedZone) {
      pushClarification(clarifications, {
        id: 'anniversary_timezone', field: 'anniversaryTimeZone', kind: 'text',
        question: {
          zh: '“今天”按哪个时区计算？请填写 IANA 时区，例如 Asia/Shanghai；当前没有可用的 A 作息时区。',
          en: 'Which time zone defines “today”? Enter an IANA zone such as Asia/Shanghai; no A-routine time zone is available.',
        },
      });
    }
    anniversary = {
      subject,
      timeZone: resolvedZone,
      startDate: firstCleanText(
        input.anniversary?.startDate, input.anniversary?.date,
        input.anniversaryStart, input.anniversary_start,
      ),
      title: firstCleanText(input.anniversary?.title, input.anniversaryTitle),
      rule: { kind: 'monthly' },
      needs: clarifications.filter((item) => ['anniversary_subject', 'anniversary_timezone'].includes(item.id)).map((item) => item.id),
    };
  }

  return {
    ok: true,
    mode: 'deterministic-short-phrase',
    rawText: text,
    clarifications,
    ready: clarifications.length === 0,
    routine,
    persona,
    dreamPause,
    planMove,
    anniversary,
  };
}

export function presetSuggestion({ presetId, capabilityIds, timeZone, routine, preference, retained = {}, unauthorized = [] } = {}) {
  const checked = validatePresetSelection(presetId, capabilityIds);
  if (!checked.ok) return checked;
  const { preset } = checked;
  const chosen = new Set(checked.capabilityIds);
  const items = [];
  if (chosen.has('routine')) {
    const target = {
      sleepAt: cleanHours(routine?.sleepAt) ?? preset.routine?.sleepAt ?? null,
      wakeAt: cleanHours(routine?.wakeAt) ?? preset.routine?.wakeAt ?? null,
      timeZone: typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : null,
    };
    if (!target.sleepAt || !target.wakeAt || !target.timeZone) return { ok: false, code: 'routine-target-required' };
    items.push({ module: 'A', action: 'routine.set', target, label: { zh: '保存 A 作息', en: 'Save A routine' } });
  }
  if (chosen.has('persona')) {
    const text = typeof preference?.text === 'string' && preference.text.trim()
      ? preference.text.trim().slice(0, 2000)
      : preset.preference?.text;
    if (!text) return { ok: false, code: 'persona-preference-text-required' };
    items.push({
      module: 'I', action: 'persona.preference-add',
      target: { text, scope: preference?.scope === 'work' ? 'work' : (preset.preference?.scope ?? 'global') },
      label: { zh: '添加一条表达偏好', en: 'Add an expression preference' },
    });
  }
  if (items.length === 0) return { ok: false, code: 'preset-selection-empty' };
  const addOns = preset.recommendedAddOns.map((id) => integrationCapability(id)).filter(Boolean);
  return {
    ok: true,
    preset: preset.id,
    items,
    backgroundActivity: false,
    unauthorized: [
      ...addOns.filter((cap) => cap.separateAuthorization).map((cap) => ({
        capability: cap.id, module: cap.module, reason: 'separate-explicit-authorization-required',
      })),
      ...(Array.isArray(unauthorized) ? unauthorized : []),
    ],
    retained,
    notice: {
      zh: '这里只生成建议。未确认不会写入；确认也不会授予未单列的后台或工具权限。',
      en: 'This is a suggestion only. Nothing is written before confirmation, and confirmation grants no unlisted background or tool permission.',
    },
  };
}

export const INTEGRATION_PHRASE_EXAMPLES = deepFreeze([
  '把我的作息调晚一点，再把她的表达改得简短些。',
  '把我的作息调晚 30 分钟。',
  '把她的表达改得温和些。',
  '把我的作息从 23:00 到 07:00。',
  '今晚不记梦。',
  '把她的计划推到明天。',
  '记住今天是她的满月。',
]);
