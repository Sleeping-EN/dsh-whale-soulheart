/**
 * R2-03: structured, truthful recovery information after a Host approval
 * failure. Approval is never interpreted as consent, an explicit rejection is
 * never retried automatically, and only entries that really exist in the
 * Dashboard are offered as manual recovery paths.
 */

const DASHBOARD_ENTRY = (en, zh) => ({ available: true, where: en, whereZh: zh });

const NO_MANUAL_APPLY = {
  available: false,
  note: 'There is no separate Dashboard apply entry for this change. Change the DSH approval mode for this session from "never ask" to ask (or use a session where approval prompts can be granted), then start a fresh preview and confirm once; otherwise stop. Nothing was applied.',
  noteZh: '这项修改没有独立的 Dashboard 应用入口。请先把当前 DSH 会话的审批模式从“从不询问”改为逐次询问（或换到可以授予审批的会话），再由你重新发起预览并确认一次；否则请停止。本次没有写入任何状态。',
};

const START_HISTORY = DASHBOARD_ENTRY(
  'Start → Recent Agent changes: undo this change (a fresh Host approval is still required)',
  '开始 → 由 Agent 所做的最近修改：撤销这次修改（仍需要新的 Host 审批）',
);

export const APPROVAL_TOOL_RECOVERY = Object.freeze({
  soulheart_setup_apply: {
    module: 'A', object: 'setup-plan', objectZh: '安全默认初始化',
    manualEntry: DASHBOARD_ENTRY(
      'Start → Safe-default state: preview and confirm it yourself',
      '开始 → 安全默认状态：由你亲自预览并确认',
    ),
  },
  soulheart_setup_undo: {
    module: 'A', object: 'setup-plan', objectZh: '安全默认初始化',
    manualEntry: START_HISTORY,
  },
  soulheart_schedule_apply: {
    module: 'A', object: 'schedule-quiet-hours', objectZh: '作息（rhythm.json 的入睡/起床）',
    manualEntry: NO_MANUAL_APPLY,
    actionEn: 'start a new preview and confirm it yourself',
    actionZh: '重新发起预览并由你确认',
  },
  soulheart_schedule_undo: {
    module: 'A', object: 'schedule-quiet-hours', objectZh: '作息（rhythm.json 的入睡/起床）',
    manualEntry: START_HISTORY,
  },
  soulheart_daily_apply: {
    module: 'A', object: 'daily-plan', objectZh: '每日计划（today_plan / pending）',
    manualEntry: NO_MANUAL_APPLY,
  },
  soulheart_daily_undo: {
    module: 'A', object: 'daily-plan', objectZh: '每日计划（today_plan / pending）',
    manualEntry: START_HISTORY,
  },
  soulheart_routine_apply: {
    module: 'A', object: 'routine-config', objectZh: 'A2 独立作息配置',
    manualEntry: DASHBOARD_ENTRY('Routine → A routine: preview and confirm', '作息 → A 作息配置：由你亲自预览并确认'),
  },
  soulheart_routine_undo: {
    module: 'A', object: 'routine-config', objectZh: 'A2 独立作息配置',
    manualEntry: DASHBOARD_ENTRY('Routine → A routine: preview and confirm the undo', '作息 → A 作息配置：由你亲自预览并确认撤销'),
  },
  soulheart_heartbeat_dynamic_save: {
    module: 'A', object: 'heartbeat-dynamic-plan', objectZh: 'A 心跳动态方案',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: preview and save the dynamic plan', '作息 → A 心跳：预览并保存动态方案'),
  },
  soulheart_heartbeat_dynamic_authorize: {
    module: 'A', object: 'heartbeat-authorization', objectZh: 'A 内部心跳授权',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: choose a verified session and confirm authorization', '作息 → A 心跳：选择可核实会话并确认授权'),
  },
  soulheart_heartbeat_dynamic_undo: {
    module: 'A', object: 'heartbeat-dynamic-plan', objectZh: 'A 心跳动态方案',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: undo the saved dynamic plan', '作息 → A 心跳：撤销已保存的动态方案'),
  },
  soulheart_heartbeat_dynamic_one_shot_accept: {
    module: 'A', object: 'heartbeat-one-shot', objectZh: 'A 心跳一次性调整',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: accept the one-time adjustment', '作息 → A 心跳：接受一次性调整'),
  },
  soulheart_heartbeat_dynamic_one_shot_close: {
    module: 'A', object: 'heartbeat-one-shot', objectZh: 'A 心跳一次性调整',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: close the unused one-time adjustment', '作息 → A 心跳：关闭尚未使用的一次性调整'),
  },
  soulheart_heartbeat_authorize: {
    module: 'A', object: 'heartbeat-authorization', objectZh: 'A 内部心跳授权',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: choose a verified session, preview the explanation and confirm authorization', '作息 → A 心跳：选择可核实会话，查看说明并确认授权'),
  },
  soulheart_heartbeat_pause: {
    module: 'A', object: 'heartbeat-authorization', objectZh: 'A 内部心跳授权',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: pause', '作息 → A 心跳：暂停'),
  },
  soulheart_heartbeat_resume: {
    module: 'A', object: 'heartbeat-authorization', objectZh: 'A 内部心跳授权',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: resume', '作息 → A 心跳：恢复'),
  },
  soulheart_heartbeat_cancel: {
    module: 'A', object: 'heartbeat-authorization', objectZh: 'A 内部心跳授权',
    manualEntry: DASHBOARD_ENTRY('Routine → A heartbeat: cancel the authorization', '作息 → A 心跳：取消授权'),
  },
  soulheart_persona_apply: {
    module: 'I', object: 'persona-config', objectZh: 'I 人设配置',
    manualEntry: DASHBOARD_ENTRY('Persona → preview the change and confirm it yourself', '人设 → 由你亲自预览并确认修改'),
  },
  soulheart_mood_apply: {
    module: 'C', object: 'c-mood-record', objectZh: 'C 心情账本记录',
    manualEntry: DASHBOARD_ENTRY('Mood → preview the change and confirm it yourself', '心情 → 由你亲自预览并确认修改'),
  },
  soulheart_mood_purge_apply: {
    module: 'C', object: 'c-mood-record', objectZh: 'C 心情账本记录（永久删除）',
    manualEntry: DASHBOARD_ENTRY('Mood → preview the permanent deletion and confirm it yourself', '心情 → 由你亲自预览永久删除并确认'),
  },
  soulheart_diary_apply: {
    module: 'F', object: 'f-diary-entry', objectZh: 'F 日记记录',
    manualEntry: DASHBOARD_ENTRY('F diary → preview the entry and confirm saving it yourself', 'F 日记 → 由你亲自预览并确认保存'),
  },
});

const OUTCOME_NOTES = Object.freeze({
  rejected: {
    en: 'The Host did not grant this approval. The outcome is "rejected"; this may be an explicit refusal or an automatic refusal from the session approval policy, so the exact cause is not assumed.',
    zh: 'Host 没有授予本次审批（结果为 rejected）；可能是明确拒绝，也可能是当前会话审批策略自动拒绝，这里不推断具体原因。',
  },
  cancelled: {
    en: 'The approval request was cancelled before a decision (outcome "cancelled").',
    zh: '审批请求在作出决定前被取消（结果为 cancelled）。',
  },
  unavailable: {
    en: 'No approval answerer was available, so the request failed closed (outcome "unavailable").',
    zh: '没有可用的审批应答者，审批按失败关闭处理（结果为 unavailable）。',
  },
});

function outcomeNote(outcome) {
  return OUTCOME_NOTES[outcome] ?? {
    en: `The approval was not granted (outcome ${outcome === null ? 'unknown' : `"${outcome}"`}).`,
    zh: `审批未授予（结果 ${outcome === null ? '未知' : `“${outcome}”`}）。`,
  };
}

function recoveryMeta(toolName) {
  return APPROVAL_TOOL_RECOVERY[toolName] ?? {
    module: 'unknown', object: toolName, objectZh: toolName,
    manualEntry: NO_MANUAL_APPLY,
  };
}

/**
 * Build the failure returned to the Agent. Returns null when the approval was
 * actually granted so callers can use one guard for every outcome.
 */
export function approvalFailure(toolName, approval, subject = null) {
  if (!approval?.code && approval?.outcome === 'allowed-once') return null;
  const meta = recoveryMeta(toolName);
  const unavailable = typeof approval?.code === 'string' && approval.code.length > 0;
  const outcome = typeof approval?.outcome === 'string' ? approval.outcome : null;
  const note = unavailable
    ? {
        en: `The Host approval request could not be made (${approval.code}); fail closed.`,
        zh: `Host 审批请求未能发起（${approval.code}）；按失败关闭处理。`,
      }
    : outcomeNote(outcome);
  const affected = {
    module: meta.module,
    object: meta.object,
    objectZh: meta.objectZh,
    ...(subject === null || subject === undefined ? {} : { id: subject }),
  };
  const manual = meta.manualEntry;
  const nextActions = ['user-must-decide', 'nothing-was-written'];
  if (manual.available) nextActions.push('open-manual-entry', 'preview-again-then-confirm-in-dashboard');
  else nextActions.push('no-manual-apply-entry', 'fix-approval-policy-or-start-a-fresh-preview');
  nextActions.push('do-not-retry-automatically');
  return {
    ok: false,
    code: unavailable ? approval.code : 'approval-not-granted',
    ...(unavailable ? {} : { outcome }),
    applied: false,
    didWrite: false,
    requiresUserAction: true,
    retryAutomatically: false,
    affected,
    nextActions,
    manualEntry: manual.available
      ? { available: true, module: meta.module, where: manual.where, whereZh: manual.whereZh,
          action: 'user-preview-and-confirm', requiresFreshApproval: true }
      : { available: false, module: meta.module, note: manual.note, noteZh: manual.noteZh },
    message: `Not applied: ${note.en}${manual.available
      ? ` To continue, the user can open ${manual.where} and preview and confirm it themselves; nothing is retried automatically.`
      : ` ${manual.note}`}`,
    messageZh: `未应用：${note.zh}${manual.available
      ? `如要继续，用户可打开「${manual.whereZh}」亲自重新预览并确认；不会自动重试。`
      : `${manual.noteZh}`}`,
  };
}
