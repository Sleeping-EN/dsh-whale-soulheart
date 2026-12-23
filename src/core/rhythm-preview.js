import { resolveAt, nextHeartbeatAfter, formatUtcOffset } from './rhythm-window.js';

/**
 * Build the data behind one A1 preview. Pure: it only uses the supplied clock
 * and configuration, and never saves configuration or touches DSH schedules.
 */
export function buildRhythmPreview({ profile, overrides = [], anchorUtcMs, intervalMs, nowUtcMs } = {}) {
  const state = resolveAt(profile, overrides, nowUtcMs);
  if (!state.ok) {
    return { ok: false, code: state.code, stage: 'state', state, nextHeartbeat: null };
  }
  const nextHeartbeat = nextHeartbeatAfter({ anchorUtcMs, intervalMs, nowUtcMs, profile, overrides });
  if (!nextHeartbeat.ok) {
    return { ok: false, code: nextHeartbeat.code, stage: 'next-heartbeat', state, nextHeartbeat };
  }
  return {
    ok: true,
    profile: { sleepAt: state.sleepAt, wakeAt: state.wakeAt, timeZone: state.timeZone, crossDay: state.crossDay },
    nowUtcMs, localDateTime: state.localDateTime, timeZone: state.timeZone,
    offsetMinutes: state.offsetMinutes, phase: state.phase, currentWindow: state.currentWindow,
    nextBoundary: state.nextBoundary, nextHeartbeat, overrides, windows: state.windows,
  };
}

function displayLocal(value) {
  return String(value ?? '').replace('T', ' ').replace(/:00$/, '');
}

const ERROR_HINTS = {
  'invalid-equal-sleep-wake': '入睡时间与起床时间相同，无法形成窗口；原配置应保持不变。',
  'invalid-timezone': '时区不是有效的 IANA 时区。',
  'invalid-sleep-time': '入睡时间无效，请使用 HH:mm。',
  'invalid-wake-time': '起床时间无效，请使用 HH:mm。',
  'gap-no-existing-time-same-date': '该本地时间不存在，且当天找不到可顺延的有效时刻；请重新选择。',
  'invalid-sleep-window': '该时段的作息窗口在夏令时切换后无效；本次触发停止，不推成全天或静默放行。',
  'search-limited': '在 32 个本地日内没有找到可触发的候选（搜索受限）。',
  'unsupported-sleep-policy': '当前只支持睡眠窗内跳过（skip）的策略。',
};

/** Human-readable Chinese preview, intentionally free of side-effect language. */
export function formatRhythmPreview(preview) {
  if (!preview?.ok) {
    const hint = ERROR_HINTS[preview?.code] ?? '无法生成预览。';
    return `无法预览：${preview?.code ?? 'unknown'}\n${hint}\n没有保存、创建任务或发送消息。`;
  }
  const state = preview.state ?? preview;
  const next = preview.nextHeartbeat;
  const lines = [];
  const zone = preview.timeZone;
  lines.push(`时区：${zone}（${formatUtcOffset(preview.offsetMinutes)}）`);
  lines.push(`现在：${displayLocal(preview.localDateTime)}（当地）`);
  lines.push(`常规作息：${preview.profile.sleepAt} 入睡 → ${preview.profile.wakeAt} 醒来（${preview.profile.crossDay ? '跨日' : '同日'}）`);
  lines.push(`当前：${preview.phase === 'sleep-window' ? '计划睡眠窗内（静默）' : '计划清醒时段'}`);
  if (preview.phase === 'sleep-window') lines.push('说明：这是按作息计算的计划窗口，不代表实际已经睡着。');
  if (state?.nextBoundary) {
    lines.push(`下一次边界：${displayLocal(state.nextBoundary.localDateTime)} → ${state.nextBoundary.toPhase === 'awake' ? '离开计划睡眠窗' : '进入计划睡眠窗'}`);
    lines.push(`下一次边界 UTC：${new Date(state.nextBoundary.atUtcMs).toISOString()}`);
  }
  const shifted = (preview.windows ?? []).filter((window) => window.startShifted || window.endShifted);
  if (shifted.length > 0) {
    const shiftText = shifted.map((window) => {
      const parts = [];
      if (window.startShifted) parts.push(`开始 ${window.requestedStartLocal} → ${window.startLocal}（+${window.startShiftedMinutes} 分钟）`);
      if (window.endShifted) parts.push(`结束 ${window.requestedEndLocal} → ${window.endLocal}（+${window.endShiftedMinutes} 分钟）`);
      return `${window.windowStartDate}：${parts.join('；')}`;
    }).join('；');
    lines.push(`DST 顺延（请求 → 实际）：${shiftText}`);
  }
  lines.push(`下一次预计心跳：${displayLocal(next.atLocal)}`);
  lines.push(`原因：按原锚点每 ${next.intervalMs / 60000} 分钟推进；跳过 ${next.skippedCount} 个位于计划睡眠窗的候选，不补发。`);
  lines.push(`搜索：${next.search.localDays} 个本地日（${next.search.startDate} 至 ${next.search.lastDate}，未受限）`);
  if (preview.overrides?.length > 0) {
    lines.push(`预览使用了 ${preview.overrides.length} 条临时覆盖；本次取消预览不会保存任何配置。`);
  }
  lines.push('安全边界：仅时间预览；心跳默认关闭。没有保存配置、创建或修改 DSH 任务、发送消息。');
  return lines.join('\n');
}
