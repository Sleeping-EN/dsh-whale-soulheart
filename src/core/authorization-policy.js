/**
 * Soulheart 4.18 Q646-Q659 long-term authorization policy.
 *
 * Pure decision logic. It owns no timer, file or Host approval call. The Host
 * service persists the rules and delegates pause/resume to the existing module
 * services. A central rule can narrow or stand in for Soulheart-decided
 * actions only; a Host-approval-required action still asks DSH every time.
 */

export const AUTH_MODES = Object.freeze(['forbid', 'ask', 'session', 'timed', 'longterm']);
export const GRANT_MODES = Object.freeze(['session', 'timed', 'longterm']);
export const AUTH_PRESETS = Object.freeze(['cautious', 'balanced', 'autonomous', 'custom']);
export const SEMANTICS_VERSION = 1;

const L = (zh, en) => ({ zh, en });

export const MODE_LABELS = Object.freeze({
  forbid: L('禁止', 'Forbidden'),
  ask: L('每次询问', 'Ask every time'),
  session: L('本次会话', 'This session'),
  timed: L('限时', 'Time-limited'),
  longterm: L('长期', 'Long-term'),
  inherit: L('沿用现有模块授权', 'Inherit the existing module authorization'),
});

export const OPERATION_KINDS = Object.freeze(['read', 'context', 'write', 'modify', 'external']);

/**
 * Support levels are factual and never upgraded by a preset:
 * - soulheart-decided: Soulheart owns both the action and its local permission;
 *   a central rule can permit it while the module's own requirements still hold.
 * - local-partial: Soulheart owns the local record but the surrounding effect is
 *   limited by the Host (for example a native notice is not an external send).
 * - host-approval-required: the Host shows its own approval every time. A central
 *   rule can forbid the request before asking, but cannot suppress the prompt.
 * - not-implemented: no execution path exists in this candidate.
 */
export const OPERATION_CATALOG = Object.freeze([
  {
    module: 'F', title: L('F 日记', 'F diary'), entry: 'diary',
    operations: [
      { id: 'f.diary.read', kind: 'read', support: 'soulheart-decided', label: L('读取当前会话日记', 'Read diary entries for the current session') },
      { id: 'f.diary.write', kind: 'write', support: 'host-approval-required', label: L('Agent 写入日记（需 DSH 审批）', 'Agent diary write (DSH approval required)'), tool: 'soulheart_diary_apply' },
      { id: 'f.diary.autonomous-write', kind: 'write', support: 'soulheart-decided', label: L('自主写入日记（需 F 自主写入能力）', 'Autonomous diary write (requires the F autonomous-write capability)') },
      { id: 'f.diary.timed-review', kind: 'modify', support: 'local-partial', label: L('定时回顾计划', 'Timed review plan') },
    ],
  },
  {
    module: 'G', title: L('G 主动联系', 'G proactive contact'), entry: 'g',
    operations: [
      { id: 'g.proactive.send', kind: 'external', support: 'local-partial', label: L('发送主动消息（本地/宿主通知）', 'Send a proactive message (local/Host notice)') },
      { id: 'g.contact.deliver', kind: 'external', support: 'local-partial', label: L('联系通路投递（现有 G 授权内）', 'Contact-channel delivery (within the existing G grant)') },
      { id: 'g.synthetic.preview', kind: 'read', support: 'soulheart-decided', label: L('合成预览', 'Synthetic preview') },
    ],
  },
  {
    module: 'H', title: L('H 记忆', 'H memory'), entry: 'h',
    operations: [
      { id: 'h.memory.read', kind: 'read', support: 'module-gated', label: L('读取/搜索记忆（仍需 H 自身授权）', 'Read/search memory (still requires H grant)') },
      { id: 'h.memory.context', kind: 'context', support: 'module-gated', label: L('上下文使用记忆（仍需 H 自身授权）', 'Use memory in context (still requires H grant)') },
      { id: 'h.memory.write', kind: 'write', support: 'module-gated', label: L('自主写入记忆候选（仍需 H 自身授权）', 'Autonomous memory candidate write (still requires H grant)') },
      { id: 'h.memory.reinforce', kind: 'modify', support: 'module-gated', label: L('强化记忆权重（仍需 H 自身授权）', 'Reinforce memory weight (still requires H grant)') },
    ],
  },
  {
    module: 'J', title: L('J 知识', 'J knowledge'), entry: 'j',
    operations: [
      { id: 'j.knowledge.read', kind: 'read', support: 'module-gated', label: L('查询本地知识（仍需 J 自身授权）', 'Read local knowledge (still requires J grant)') },
      { id: 'j.learning.run', kind: 'write', support: 'module-gated', label: L('运行学习方向（仍需 J 自身授权）', 'Run a learning direction (still requires J grant)') },
      { id: 'j.learning.propose', kind: 'write', support: 'module-gated', label: L('提出学习方向提案（仍需 J 自身授权）', 'Propose a learning direction (still requires J grant)') },
    ],
  },
  {
    module: 'life', title: L('自主生活', 'Autonomous life'), entry: 'life',
    operations: [
      { id: 'life.plan', kind: 'write', support: 'soulheart-decided', label: L('生成生活计划', 'Produce a life plan') },
      { id: 'life.diary-draft', kind: 'write', support: 'soulheart-decided', label: L('起草日记', 'Draft a diary entry') },
      { id: 'life.share', kind: 'external', support: 'local-partial', label: L('分享学习笔记（G 通路）', 'Share a learning note (G channel)') },
    ],
  },
  {
    module: 'A', title: L('A 作息与心跳', 'A routine and heartbeat'), entry: 'routine',
    operations: [
      { id: 'a.heartbeat.authorize', kind: 'modify', support: 'host-approval-required', label: L('授权 A 心跳（需 DSH 审批）', 'Authorize the A heartbeat (DSH approval required)'), tool: 'soulheart_heartbeat_authorize' },
      { id: 'a.routine.apply', kind: 'write', support: 'host-approval-required', label: L('保存 A 作息（需 DSH 审批）', 'Save the A routine (DSH approval required)'), tool: 'soulheart_routine_apply' },
      { id: 'a.schedule.apply', kind: 'write', support: 'host-approval-required', label: L('修改旧作息/静默时段（需 DSH 审批）', 'Change the legacy schedule/quiet hours (DSH approval required)'), tool: 'soulheart_schedule_apply' },
      { id: 'a.daily.apply', kind: 'write', support: 'host-approval-required', label: L('修改每日计划（需 DSH 审批）', 'Change the daily plan (DSH approval required)'), tool: 'soulheart_daily_apply' },
      { id: 'a.setup.apply', kind: 'write', support: 'host-approval-required', label: L('安全默认初始化（需 DSH 审批）', 'Safe-default initialisation (DSH approval required)'), tool: 'soulheart_setup_apply' },
    ],
  },
  {
    module: 'C', title: L('C 心情', 'C mood'), entry: 'mood',
    operations: [
      { id: 'c.mood.apply', kind: 'write', support: 'host-approval-required', label: L('修改 C 心情账本（需 DSH 审批）', 'Change the C mood ledger (DSH approval required)'), tool: 'soulheart_mood_apply' },
      { id: 'c.mood.purge', kind: 'write', support: 'host-approval-required', label: L('永久删除 C 记录（需 DSH 审批）', 'Permanently delete a C record (DSH approval required)'), tool: 'soulheart_mood_purge_apply' },
    ],
  },
  {
    module: 'I', title: L('I 人设', 'I persona'), entry: 'persona',
    operations: [
      { id: 'i.persona.apply', kind: 'modify', support: 'host-approval-required', label: L('修改 I 人设（需 DSH 审批）', 'Change the I persona (DSH approval required)'), tool: 'soulheart_persona_apply' },
    ],
  },
  {
    module: 'console', title: L('总览展示', 'Overview display'), entry: 'console',
    operations: [
      { id: 'console.display.propose', kind: 'modify', support: 'local-partial', label: L('Agent 提议修改展示字段', 'Agent proposes a display change') },
    ],
  },
]);

export const OPERATIONS = Object.freeze(OPERATION_CATALOG.flatMap((group) => group.operations.map((operation) => Object.freeze({
  ...operation, module: group.module, moduleTitle: group.title, entry: group.entry,
}))));

export function operationById(id) {
  return OPERATIONS.find((operation) => operation.id === id) ?? null;
}

export function operationForTool(toolName) {
  const direct = OPERATIONS.find((operation) => operation.tool === toolName);
  if (direct) return direct;
  const mapped = TOOL_OPERATION_IDS[toolName];
  return mapped ? (operationById(mapped) ?? null) : null;
}

/** Additional Agent-tool aliases to catalogue operations (restriction gate). */
const TOOL_OPERATION_ALIASES = Object.freeze({
  soulheart_diary_view: 'f.diary.read',
  soulheart_h_memory_search: 'h.memory.read',
  soulheart_h_memory_get: 'h.memory.read',
  soulheart_h_memory_context: 'h.memory.context',
  soulheart_h_memory_propose: 'h.memory.write',
  soulheart_h_memory_reinforce: 'h.memory.reinforce',
  soulheart_j_knowledge_get: 'j.knowledge.read',
  soulheart_j_knowledge_list_scopes: 'j.knowledge.read',
  soulheart_j_knowledge_search: 'j.knowledge.read',
  soulheart_j_knowledge_verify: 'j.knowledge.read',
  soulheart_j_learning_propose: 'j.learning.propose',
  soulheart_propose_view_display: 'console.display.propose',
});

/** Source mapping for the Host-approval guard: tool name -> operation id. */
export const TOOL_OPERATION_IDS = Object.freeze({
  ...Object.fromEntries(OPERATIONS.filter((operation) => operation.tool).map((operation) => [operation.tool, operation.id])),
  ...TOOL_OPERATION_ALIASES,
});

export function isGrantMode(mode) {
  return GRANT_MODES.includes(mode);
}

/**
 * Presets only touch Soulheart-decided operations. Host-approval-required and
 * partial-effect operations are never enabled by a preset.
 */
export const PRESET_DEFINITIONS = Object.freeze({
  cautious: Object.freeze({
    label: L('谨慎', 'Cautious'),
    summary: L('只保留最少的自主权限：默认不写、不外发；需要时逐项临时授权。', 'Keep autonomy minimal: no automatic writes or outbound actions by default; grant temporarily item by item.'),
    modes: Object.freeze({
      'f.diary.read': 'session', 'f.diary.autonomous-write': 'forbid', 'f.diary.timed-review': 'ask',
      'g.proactive.send': 'ask', 'g.contact.deliver': 'ask', 'g.synthetic.preview': 'session',
      'life.plan': 'forbid', 'life.diary-draft': 'forbid', 'life.share': 'forbid',
      'console.display.propose': 'ask',
    }),
  }),
  balanced: Object.freeze({
    label: L('均衡', 'Balanced'),
    summary: L('会话内允许读取与低风险草稿；写入和外发仍需确认。', 'Allow reads and low-risk drafts within the session; writes and outbound actions still need confirmation.'),
    modes: Object.freeze({
      'f.diary.read': 'session', 'f.diary.autonomous-write': 'session', 'f.diary.timed-review': 'session',
      'g.proactive.send': 'ask', 'g.contact.deliver': 'ask', 'g.synthetic.preview': 'session',
      'life.plan': 'session', 'life.diary-draft': 'session', 'life.share': 'ask',
      'console.display.propose': 'session',
    }),
  }),
  autonomous: Object.freeze({
    label: L('自主', 'Autonomous'),
    summary: L('长期允许本地自主活动；外发与敏感操作仍逐项确认，Host 审批不得减少。', 'Allow local autonomous activity long-term; outbound and sensitive actions still ask, and Host approval is never reduced.'),
    modes: Object.freeze({
      'f.diary.read': 'longterm', 'f.diary.autonomous-write': 'longterm', 'f.diary.timed-review': 'longterm',
      'g.proactive.send': 'session', 'g.contact.deliver': 'session', 'g.synthetic.preview': 'longterm',
      'life.plan': 'longterm', 'life.diary-draft': 'longterm', 'life.share': 'session',
      'console.display.propose': 'session',
    }),
  }),
});

export function presetView() {
  return AUTH_PRESETS.map((id) => id === 'custom'
    ? { id, label: L('自定义', 'Custom'), summary: L('由你逐项设置每个模块与操作。', 'Set every module and operation yourself.'), modes: null }
    : { id, ...PRESET_DEFINITIONS[id] });
}

/** Q659 high-autonomy switches. Enabling the mode itself grants nothing. */
export const AUTONOMY_ITEMS = Object.freeze([
  { id: 'routine', label: L('作息调整', 'Routine adjustments'), operation: 'a.routine.apply', support: 'host-approval-required',
    note: L('保存作息仍由 DSH 逐次审批；高度自主只记录你的偏好。', 'Saving a routine still asks DSH every time; the switch records your preference only.') },
  { id: 'mood', label: L('心情记录与设置', 'Mood records and settings'), operation: 'c.mood.apply', support: 'host-approval-required',
    note: L('修改心情账本仍由 DSH 逐次审批。', 'Changing the mood ledger still asks DSH every time.') },
  { id: 'diary', label: L('日记', 'Diary'), operation: 'f.diary.autonomous-write', support: 'soulheart-decided',
    note: L('需要 F 自主写入能力已在对应模块开启；开启本项只建立长期授权规则。', 'Requires the F autonomous-write capability in its own module; this switch only creates a long-term authorization rule.') },
  { id: 'memory', label: L('记忆整理', 'Memory organisation'), operation: 'h.memory.write', support: 'module-gated',
    note: L('仍需 H 自身的策略、会话写入授权与来源条件；高度自主不从本页授予 H 权限或放开 H 条件。', 'Still requires H’s own policy, session write grant and source conditions; high autonomy never grants H permission or opens H conditions here.') },
  { id: 'learning', label: L('学习方向', 'Learning direction'), operation: 'j.learning.run', support: 'module-gated',
    note: L('仍需 J 的有效方向与运行授权；高度自主不从本页授予 J 权限或绕过 J 条件。', 'Still requires an active J direction and run grant; high autonomy never grants J permission or bypasses J conditions.') },
  { id: 'lifePlan', label: L('生活计划', 'Life plan'), operation: 'life.plan', support: 'soulheart-decided',
    note: L('仍需自主生活策略自身已启用；本页只设置长期授权规则。', 'Requires the autonomous-life policy itself to be enabled; this page only sets a long-term rule.') },
  { id: 'contact', label: L('已有授权内的联系', 'Contact within existing grants'), operation: 'g.contact.deliver', support: 'local-partial',
    note: L('需要 G 自身已授权；外部渠道仍未接入，实际只有本地/宿主通知。', 'Requires G’s own authorization; external channels are not connected, so only local/Host notices exist.') },
  { id: 'persona', label: L('可调整人设', 'Adjustable persona'), operation: 'i.persona.apply', support: 'host-approval-required',
    note: L('修改人设仍由 DSH 逐次审批；高度自主不能替代。', 'Changing the persona still asks DSH every time; high autonomy never replaces it.') },
]);

export function defaultAutonomy() {
  return { mode: 'off', items: Object.fromEntries(AUTONOMY_ITEMS.map((item) => [item.id, false])) };
}

export function normalizeAutonomy(raw) {
  const base = defaultAutonomy();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const mode = raw.mode === 'high' ? 'high' : 'off';
  const items = { ...base.items };
  for (const item of AUTONOMY_ITEMS) {
    if (raw.items && typeof raw.items === 'object' && raw.items[item.id] === true) items[item.id] = true;
  }
  return { mode, items };
}

export function autonomyView(raw) {
  const value = normalizeAutonomy(raw);
  return {
    mode: value.mode,
    enabled: value.mode === 'high',
    defaultOff: true,
    triggersActivityByItself: false,
    items: AUTONOMY_ITEMS.map((item) => ({
      id: item.id, label: item.label, operation: item.operation, support: item.support,
      enabled: value.items[item.id] === true, note: item.note,
      centralRuleEffect: item.support === 'soulheart-decided' || item.support === 'local-partial'
        ? 'longterm-rule' : 'none-host-still-asks',
    })),
  };
}

/**
 * Effective status of one stored rule. Never treats an unverifiable channel or
 * changed semantics as still valid: the record stays, the effect stops and the
 * UI asks for review.
 */
export function ruleStatus(rule, context = {}) {
  const now = Number.isFinite(context.now) ? context.now : Date.now();
  if (!rule || typeof rule !== 'object') return { effective: false, status: 'unknown', reason: 'rule-missing' };
  if (rule.revokedAt) return { effective: false, status: 'revoked', reason: 'revoked' };
  if (rule.status === 'forbid') return { effective: true, status: 'forbid', mode: 'forbid' };
  if (!AUTH_MODES.includes(rule.mode)) return { effective: false, status: 'review-required', reason: 'unknown-mode' };
  if (rule.mode === 'forbid') return { effective: true, status: 'forbid', mode: 'forbid' };
  if (rule.mode === 'ask') return { effective: false, status: 'ask', mode: 'ask' };
  if (Number.isInteger(rule.semanticsVersion) && rule.semanticsVersion !== SEMANTICS_VERSION) {
    return { effective: false, status: 'review-required', reason: 'semantics-changed' };
  }
  if (!operationById(rule.operation)) {
    return { effective: false, status: 'review-required', reason: 'operation-unknown' };
  }
  if (context.individualArchived === true) return { effective: false, status: 'suspended', reason: 'individual-archived' };
  if (context.individualKnown === false) return { effective: false, status: 'review-required', reason: 'individual-unknown' };
  if (rule.channelKey) {
    if (context.channelState === 'rebound' || context.channelState === 'missing') {
      return { effective: false, status: 'review-required', reason: context.channelState === 'rebound' ? 'channel-rebound' : 'channel-missing' };
    }
    if (context.channelState === 'unknown') {
      return { effective: false, status: 'review-required', reason: 'channel-unknown' };
    }
  }
  if (rule.mode === 'timed') {
    if (!Number.isFinite(rule.expiresAtUtcMs)) return { effective: false, status: 'review-required', reason: 'expiry-missing' };
    if (rule.expiresAtUtcMs <= now) return { effective: false, status: 'expired', mode: 'timed', reason: 'expired' };
  }
  if (rule.mode === 'session') {
    if (!rule.channelKey) return { effective: false, status: 'review-required', reason: 'session-scope-missing' };
    if (context.sessionValid === false) return { effective: false, status: 'expired', mode: 'session', reason: 'session-unavailable' };
    if (context.sessionValid === null && context.sessionRequired !== false) {
      return { effective: false, status: 'review-required', reason: 'session-unknown' };
    }
  }
  if (context.globalPaused === true || context.individualPaused === true) {
    return { effective: true, status: 'paused', mode: rule.mode, reason: context.globalPaused ? 'global-paused' : 'individual-paused' };
  }
  return { effective: true, status: 'active', mode: rule.mode, reason: 'granted' };
}

/**
 * Resolve one operation against module state and a central rule.
 * moduleState: { allowed: true|false|null, code?: string, basis?: string, paused?: boolean, audienceOk?: boolean, purposeOk?: boolean, hostOk?: boolean }
 * rule: stored rule or null
 */
export function resolveDecision({ operation, rule = null, ruleContext = {}, moduleState = {}, now = Date.now() } = {}) {
  const op = typeof operation === 'string' ? operationById(operation) : operation;
  if (!op) return { decision: 'unknown', status: 'unknown', code: 'operation-unknown', basis: 'catalog', nextStep: 'update-soulheart' };
  const moduleAllowed = moduleState.allowed === true;
  const moduleCode = moduleState.code ?? null;
  const status = rule ? ruleStatus(rule, ruleContext) : null;
  const explicitForbid = status?.status === 'forbid';
  if (explicitForbid) {
    return { decision: 'denied', status: 'forbidden', code: 'authorization-forbid', basis: 'central-rule', mode: 'forbid', nextStep: 'owner-may-change-rule' };
  }
  if (ruleContext.individualArchived === true) {
    return { decision: 'denied', status: 'suspended', code: 'authorization-archived', basis: 'individual-state', nextStep: 'restore-individual-or-review' };
  }
  if (ruleContext.globalPaused === true || ruleContext.individualPaused === true) {
    return { decision: 'denied', status: 'paused', code: 'authorization-paused', basis: 'pause', nextStep: 'resume-after-recheck' };
  }
  if (moduleState.paused === true) {
    return { decision: 'denied', status: 'paused', code: moduleCode ?? 'module-paused', basis: 'module-state', nextStep: 'resume-in-module' };
  }
  if (moduleState.audienceOk === false) {
    return { decision: 'denied', status: 'audience-limited', code: 'audience-limited', basis: 'audience', nextStep: 'owner-or-audience-change' };
  }
  if (moduleState.purposeOk === false) {
    return { decision: 'denied', status: 'purpose-limited', code: 'purpose-not-allowed', basis: 'purpose', nextStep: 'choose-allowed-purpose' };
  }
  if (moduleState.hostOk === false) {
    return { decision: 'blocked', status: 'host-limited', code: moduleState.hostCode ?? 'host-capability-unavailable', basis: 'host', nextStep: 'restore-host-capability' };
  }
  if (moduleCode && !moduleAllowed) {
    return { decision: 'denied', status: 'not-authorized', code: moduleCode, basis: 'module-authorization', nextStep: 'grant-in-module-or-explain' };
  }
  if (status?.status === 'expired') return { decision: 'needs-confirmation', status: 'expired', code: 'authorization-expired', basis: 'central-rule', mode: status.mode, nextStep: 'renew-preview-and-confirm' };
  if (status?.status === 'review-required') return { decision: 'needs-confirmation', status: 'needs-review', code: 'authorization-review-required', basis: 'central-rule', reason: status.reason, nextStep: 'review-rule-in-authorization-center' };
  if (status?.status === 'paused') return { decision: 'denied', status: 'paused', code: status.reason, basis: 'central-rule', mode: status.mode, nextStep: 'resume-after-recheck' };
  const grantActive = status?.status === 'active' || status?.status === 'forbid';
  if (op.support === 'host-approval-required') {
    if (status?.status === 'forbid') return { decision: 'denied', status: 'forbidden', code: 'authorization-forbid', basis: 'central-rule', mode: 'forbid', nextStep: 'owner-may-change-rule' };
    return {
      decision: 'needs-host-approval', status: 'host-approval-required', code: 'host-approval-required', basis: grantActive ? 'central-rule-but-host-still-asks' : 'host',
      mode: status?.mode ?? 'ask', nextStep: 'ask-dsh-user',
      note: { zh: '心海已授权，DSH 仍需确认', en: 'Soulheart has authorized this; DSH still requires confirmation' },
      hostApprovalReducible: false,
    };
  }
  if (op.support === 'module-gated') {
    if (moduleAllowed) {
      return { decision: 'allowed', status: 'executable', code: null, basis: status?.status === 'active' ? 'central-rule+module' : 'module-authorization', mode: status?.status === 'active' ? status.mode : undefined };
    }
    return {
      decision: 'needs-confirmation', status: 'needs-confirmation',
      code: moduleCode ?? 'module-authorization-required', basis: 'module-gated',
      nextStep: 'grant-in-owning-module',
      note: { zh: '仍需对应模块自身的授权、受众与用途条件；授权中心的规则不能替代。', en: 'The owning module’s own grant, audience and purpose conditions still apply; a central rule cannot replace them.' },
    };
  }
  if (status?.status === 'ask') {
    return { decision: 'needs-confirmation', status: 'needs-confirmation', code: 'authorization-ask', basis: 'central-rule', mode: 'ask', nextStep: 'owner-decide-now' };
  }
  if (grantActive) {
    // The module's own authorization, audience, purpose and host conditions
    // were already checked above; the central rule narrows nothing else.
    return { decision: 'allowed', status: 'executable', code: null, basis: 'central-rule+module', mode: status.mode };
  }
  if (moduleAllowed) {
    return { decision: 'allowed', status: 'executable', code: null, basis: 'module-authorization' };
  }
  if (moduleState.allowed === false && moduleCode) {
    return { decision: 'needs-confirmation', status: 'needs-confirmation', code: moduleCode, basis: 'module-state', nextStep: 'module-action-or-grant' };
  }
  return { decision: 'unknown', status: 'unknown', code: moduleCode ?? 'authorization-unknown', basis: 'unreadable', nextStep: 'read-module-status' };
}

/** Screen one Host-approval tool call. Returns { action: 'ask'|'block', ... }. */
export function screenHostApproval({ toolName, rule = null, ruleContext = {}, now = Date.now() } = {}) {
  const op = operationForTool(toolName);
  if (!op) return { action: 'ask', operation: null, note: null };
  const status = rule ? ruleStatus(rule, { ...ruleContext, now }) : null;
  if (status?.status === 'forbid') {
    return { action: 'block', operation: op.id, code: 'authorization-forbid', status: 'forbidden', ruleMode: 'forbid' };
  }
  const activeGrant = status?.status === 'active'
    || (status?.status === 'paused' && status?.mode && status.mode !== 'ask');
  // A paused central grant still exists, but the caller must not treat it as
  // permission. Only an active grant adds the truthful note; Host still asks.
  const note = activeGrant
    ? { zh: '心海已授权，DSH 仍需确认', en: 'Soulheart has authorized this; DSH still requires confirmation' }
    : null;
  return { action: 'ask', operation: op.id, note, ruleMode: status?.mode ?? 'ask', hostApprovalReducible: false };
}

export const FAILURE_REASONS = Object.freeze({
  'audience-limited': { zh: '受众限制：当前会话/受众看不到该内容。', en: 'Audience limit: the current session or audience cannot see this content.', next: { zh: '不扩大受众；如确需共享，由本人在对应模块重新确认受众。', en: 'Do not widen the audience; if sharing is truly wanted, the owner re-confirms the audience in that module.' } },
  'audience-denied': { zh: '受众限制：目标记录不允许当前受众读取或使用。', en: 'Audience limit: the target record does not allow the current audience.', next: { zh: '保持原受众并停止；不要在提示或日志中暴露隐藏记录。', en: 'Keep the audience and stop; do not expose hidden records in prompts or logs.' } },
  'no-authorization': { zh: '没有授权：该模块或操作尚未获得有效授权。', en: 'No authorization: this module or operation has no valid grant.', next: { zh: '到对应模块预览并确认授权；不要自动重试。', en: 'Preview and confirm a grant in the owning module; do not retry automatically.' } },
  'authorization-ask': { zh: '未获批准：该操作仍设置为每次询问。', en: 'Not approved: this operation is still set to ask every time.', next: { zh: '由用户逐次确认或调整规则；Agent 不能自行生效。', en: 'The user confirms per action or changes the rule; an Agent cannot approve itself.' } },
  'authorization-forbid': { zh: '已禁止：该操作被明确禁止，禁止优先于其它授权。', en: 'Forbidden: this operation is explicitly forbidden; prohibition wins over other grants.', next: { zh: '停止该操作；只有本人可在授权中心修改规则。', en: 'Stop the operation; only the owner can change the rule in the authorization centre.' } },
  'authorization-paused': { zh: '已暂停：全局或该个体的自主活动已暂停。', en: 'Paused: autonomous activity is paused globally or for this individual.', next: { zh: '配置已保留；恢复前重新核对有效授权与原本运行项。', en: 'Configuration is kept; re-check valid grants and previously running items before resuming.' } },
  'authorization-archived': { zh: '个体已归档：禁止新活动。', en: 'Individual archived: new activity is blocked.', next: { zh: '如确需恢复，先恢复个体并重新确认敏感授权。', en: 'To resume, restore the individual and re-confirm sensitive authorizations.' } },
  'authorization-expired': { zh: '授权已到期。', en: 'Grant expired.', next: { zh: '重新预览并确认新的期限；过期请求不会自行生效。', en: 'Preview and confirm a new period; an expired request never activates itself.' } },
  'authorization-review-required': { zh: '授权需要复核：范围、渠道或语义已变化或无法核实。', en: 'Authorization needs review: scope, channel or meaning changed or cannot be verified.', next: { zh: '原记录已保留；请按当前绑定重新预览确认，不自动继承。', en: 'The original record is kept; preview and confirm for the current binding; nothing is inherited automatically.' } },
  'not-approved': { zh: '未获批准：用户拒绝了本次请求或 Host 未授予审批。', en: 'Not approved: the user rejected this request or the Host did not grant approval.', next: { zh: '不要自动重试；可查看具体原因后由用户重新发起预览。', en: 'Do not retry automatically; after checking the cause the user can start a fresh preview.' } },
  'approval-unavailable': { zh: '审批不可用：没有可用的 Host 审批应答者，按失败关闭处理。', en: 'Approval unavailable: no Host approval answerer was available; failed closed.', next: { zh: '在当前会话启用可交互审批或改由本人在面板确认；不要伪造批准。', en: 'Enable interactive approval in this session or have the owner confirm in the panel; never fake approval.' } },
  'approval-not-granted': { zh: '未获批准：Host 审批未授予。', en: 'Not approved: Host approval was not granted.', next: { zh: '本次没有写入；查看审批提示，不要自动重试。', en: 'Nothing was written; read the approval notice and do not retry automatically.' } },
  'context-missing': { zh: '上下文缺失：没有可核实的会话、工作区或主体范围。', en: 'Context missing: no verifiable session, workspace or subject scope.', next: { zh: '先选择并确认有效会话；不要用显示名推断归属。', en: 'Choose and confirm a valid session first; never infer ownership from a display name.' } },
  'execution-failed': { zh: '执行失败：授权已满足，但目标服务执行失败。', en: 'Execution failed: authorization was satisfied but the target service failed.', next: { zh: '查看目标模块的真实错误与回读；不要假定成功或自动重放。', en: 'Read the owning module’s real error and readback; never assume success or replay automatically.' } },
  'channel-changed': { zh: '渠道绑定已变化：旧预览或旧渠道授权不再有效。', en: 'Channel binding changed: the old preview or channel grant is no longer valid.', next: { zh: '重新读取绑定并重新预览确认；授权不会转给新鱼。', en: 'Read the binding again and re-preview; grants are never transferred to the new fish.' } },
  'preview-stale': { zh: '预览已失效：预览后状态发生变化。', en: 'Preview stale: state changed after the preview.', next: { zh: '重新预览并确认；旧确认不会写入。', en: 'Preview and confirm again; the stale confirmation writes nothing.' } },
  'confirmation-required': { zh: '需要明确确认。', en: 'Explicit confirmation required.', next: { zh: '展示影响后由本人确认。', en: 'Show the impact and let the owner confirm.' } },
});

export function explainFailure(code) {
  const entry = FAILURE_REASONS[code];
  if (!entry) {
    return { known: false, code: code ?? 'unknown', label: L('未知原因', 'Unknown reason'), next: L('读取授权中心与模块的真实状态后再决定；不要自动重试或推断成功。', 'Read the real state in the authorization centre and the module before deciding; do not retry or assume success.') };
  }
  return { known: true, code, label: L(entry.zh, entry.en), next: entry.next };
}

/**
 * Q656 wish grammar. Only literal supported templates are recognised; this is
 * not general language understanding and never falls back to keyword matching.
 */
export const WISH_TEMPLATES = Object.freeze([
  { id: 'diary-session-zh', pattern: /^允许她在(?:本次|当前)?会话(?:里|中)?写日记[。.!！]?$/u, operation: 'f.diary.autonomous-write', mode: 'session', label: L('本次会话允许她自主写日记', 'Allow autonomous diary writing for this session') },
  { id: 'diary-long-zh', pattern: /^允许她长期写日记[。.!！]?$/u, operation: 'f.diary.autonomous-write', mode: 'longterm', label: L('长期允许她自主写日记', 'Allow autonomous diary writing long-term') },
  { id: 'forbid-diary-zh', pattern: /^禁止她写日记[。.!！]?$/u, operation: 'f.diary.autonomous-write', mode: 'forbid', label: L('禁止她自主写日记', 'Forbid autonomous diary writing') },
  { id: 'contact-long-zh', pattern: /^允许她长期主动联系我[。.!！]?$/u, operation: 'g.contact.deliver', mode: 'longterm', label: L('长期允许她通过已有 G 授权联系我', 'Allow her to contact me long-term within the existing G grant') },
  { id: 'contact-forbid-zh', pattern: /^禁止她主动联系我[。.!！]?$/u, operation: 'g.contact.deliver', mode: 'forbid', label: L('禁止她主动联系我', 'Forbid proactive contact') },
  { id: 'memory-long-zh', pattern: /^允许她长期整理记忆[。.!！]?$/u, operation: 'h.memory.write', mode: 'longterm', label: L('长期允许她在已有 H 授权内写入记忆候选', 'Allow memory candidate writes long-term within the existing H grant') },
  { id: 'diary-session-en', pattern: /^allow her to write diary entries for this session[.!]?$/i, operation: 'f.diary.autonomous-write', mode: 'session', label: L('本次会话允许她自主写日记', 'Allow autonomous diary writing for this session') },
  { id: 'diary-long-en', pattern: /^allow her to write diary entries long-term[.!]?$/i, operation: 'f.diary.autonomous-write', mode: 'longterm', label: L('长期允许她自主写日记', 'Allow autonomous diary writing long-term') },
  { id: 'forbid-diary-en', pattern: /^forbid her from writing diary entries[.!]?$/i, operation: 'f.diary.autonomous-write', mode: 'forbid', label: L('禁止她自主写日记', 'Forbid autonomous diary writing') },
  { id: 'contact-long-en', pattern: /^allow her to contact me long-term[.!]?$/i, operation: 'g.contact.deliver', mode: 'longterm', label: L('长期允许她通过已有 G 授权联系我', 'Allow her to contact me long-term within the existing G grant') },
  { id: 'contact-forbid-en', pattern: /^forbid her from contacting me[.!]?$/i, operation: 'g.contact.deliver', mode: 'forbid', label: L('禁止她主动联系我', 'Forbid proactive contact') },
]);

export function supportedWishExamples() {
  return WISH_TEMPLATES.map((template) => ({ id: template.id, example: template.label, mode: template.mode, operation: template.operation }));
}

export function interpretWish(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, code: 'wish-empty', supported: false };
  const trimmed = text.trim();
  for (const template of WISH_TEMPLATES) {
    if (template.pattern.test(trimmed)) {
      return {
        ok: true, supported: true, templateId: template.id, operation: template.operation, mode: template.mode,
        item: { operation: template.operation, mode: template.mode }, label: template.label,
        note: L('只识别明确列出的固定说法；这不是通用语言理解。确认前不会写入。', 'Only the explicitly listed fixed phrasings are recognised; this is not general language understanding. Nothing is written before confirmation.'),
      };
    }
  }
  return {
    ok: false, code: 'wish-unsupported-template', supported: false,
    message: L('这句话不在已支持的固定授权说法内；没有更改任何授权。请改用授权中心的逐项设置，或参考支持示例。', 'This sentence is not one of the supported fixed authorization phrasings, so no authorization was changed. Use the itemised controls or follow the supported examples.'),
    examples: supportedWishExamples(),
  };
}

/** Resolve the target for a wish. Duplicate names or missing scope require a choice. */
export function resolveWishTarget({ individuals = [], name, channelCandidates = [] } = {}) {
  const wanted = typeof name === 'string' ? name.trim() : '';
  if (!wanted) return { ok: false, code: 'target-required' };
  const matches = individuals.filter((individual) => (individual.label ?? '') === wanted);
  if (matches.length === 0) {
    const normalized = wanted.toLowerCase();
    const byId = individuals.filter((individual) => String(individual.individualId ?? '').toLowerCase().startsWith(normalized));
    if (byId.length === 1) return { ok: true, individual: byId[0] };
    return { ok: false, code: byId.length > 1 ? 'target-ambiguous' : 'target-not-found', candidates: byId.slice(0, 8) };
  }
  if (matches.length > 1) return { ok: false, code: 'target-ambiguous', candidates: matches.slice(0, 8) };
  const individual = matches[0];
  if (channelCandidates.length > 1) return { ok: false, code: 'channel-ambiguous', individual, channelCandidates: channelCandidates.slice(0, 16) };
  return { ok: true, individual, channel: channelCandidates[0] ?? null };
}

export function modeNeedsExpiry(mode) {
  return mode === 'timed';
}

export function validateModeInput({ mode, expiresAtUtcMs = null, now = Date.now() } = {}) {
  if (!AUTH_MODES.includes(mode)) return { ok: false, code: 'mode-invalid' };
  if (mode === 'timed') {
    if (!Number.isFinite(expiresAtUtcMs) || expiresAtUtcMs <= now) return { ok: false, code: 'expiry-invalid' };
    if (expiresAtUtcMs - now > 366 * 24 * 3600 * 1000) return { ok: false, code: 'expiry-too-long' };
  }
  return { ok: true, expiresAtUtcMs: mode === 'timed' ? expiresAtUtcMs : null };
}

/** Q655: itemised difference and unchanged/approval-only items. */
export function previewPreset({ preset, currentRules = [], now = Date.now() } = {}) {
  if (!PRESET_DEFINITIONS[preset]) return { ok: false, code: 'preset-invalid' };
  const definition = PRESET_DEFINITIONS[preset];
  const byOperation = new Map();
  for (const rule of currentRules) {
    if (!rule || typeof rule !== 'object' || rule.channelKey) continue; // preset scope is per-individual, channel-agnostic
    if (rule.revokedAt) continue;
    byOperation.set(rule.operation, rule);
  }
  const items = [];
  for (const operation of OPERATIONS) {
    if (!['soulheart-decided', 'local-partial'].includes(operation.support)) continue;
    if (operation.support === 'local-partial' && !(operation.id in definition.modes)) continue;
    const desired = definition.modes[operation.id] ?? 'ask';
    const existing = byOperation.get(operation.id) ?? null;
    const before = existing ? (ruleStatus(existing, { now, semanticsCurrent: true }).status === 'revoked' ? 'ask' : existing.mode) : 'inherit';
    items.push({
      operation: operation.id, module: operation.module, label: operation.label, support: operation.support,
      before, after: desired, changes: before !== desired,
      needsModuleAuthorization: operation.support !== 'soulheart-decided',
    });
  }
  const stillNeedsApproval = OPERATIONS.filter((operation) => operation.support === 'host-approval-required')
    .map((operation) => ({ operation: operation.id, module: operation.module, label: operation.label }));
  return {
    ok: true, preset, label: definition.label, summary: definition.summary, items, stillNeedsApproval,
    changes: items.filter((item) => item.changes).length,
    note: L('预设只调整 Soulheart 可决定的授权；仍需 Host 逐次审批或模块自身授权的项目不会被放开。', 'The preset only changes Soulheart-decided authorizations; items that still need per-action Host approval or the module’s own grant are never opened by it.'),
  };
}

export function presetRulesFor({ preset, individualId, channelKey = null, now = Date.now() } = {}) {
  const definition = PRESET_DEFINITIONS[preset];
  if (!definition) return null;
  const rules = [];
  for (const [operation, mode] of Object.entries(definition.modes)) {
    rules.push({
      operation, module: operationById(operation)?.module ?? 'unknown', mode,
      individualId, channelKey, semanticsVersion: SEMANTICS_VERSION,
    });
  }
  return rules;
}

/** Diff two rule sets by operation + channel for previews and upgrade review. */
export function diffRules(before = [], after = []) {
  const keyOf = (rule) => `${rule.individualId ?? ''}|${rule.channelKey ?? ''}|${rule.operation ?? ''}`;
  const left = new Map(before.map((rule) => [keyOf(rule), rule]));
  const right = new Map(after.map((rule) => [keyOf(rule), rule]));
  const changes = [];
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(key) ?? null;
    const b = right.get(key) ?? null;
    if (!a && b) changes.push({ key, kind: 'add', before: null, after: b.mode });
    else if (a && !b) changes.push({ key, kind: 'remove', before: a.mode, after: null });
    else if (a.mode !== b.mode) changes.push({ key, kind: 'change', before: a.mode, after: b.mode });
  }
  return changes;
}

export const AUTHORIZATION_LIMITS = Object.freeze({
  maxRulesPerIndividual: 128,
  maxProposals: 200,
  maxHistory: 600,
  maxPreviewMs: 10 * 60 * 1000,
  maxReasonChars: 500,
  maxWishChars: 200,
});
