/**
 * Native DSH tools for the controlled setup and quiet-hours loops.
 * Tools never receive a boolean confirmation from the model: apply and undo
 * ask the host approval service, and only `allowed-once` reaches the service.
 */
import { approvalFailure } from './approval-recovery.js';

export { approvalFailure };
import { formatLocalDateTime } from '../core/rhythm-window.js';

const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
const EMPTY_PARAMETERS = { type: 'object', properties: {}, additionalProperties: false };

function text(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

function renderResult(_args, value) {
  return text(value);
}

function result(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function planIdFrom(args) {
  return args && typeof args.planId === 'string' && args.planId.trim().length > 0
    ? args.planId.trim()
    : null;
}

function routineLocalText(utcMs, timeZone) {
  const value = formatLocalDateTime(utcMs, timeZone);
  return value === null ? String(utcMs) : value.replace('T', ' ');
}

/** Complete user-visible content of a routine config for the final approval gate. */
function routineConfigSummary(config, language = 'en') {
  const overrides = Array.isArray(config?.overrides) ? config.overrides : [];
  const temp = overrides.length > 0
    ? overrides.map((item) => `${item.windowStartDate}: ${routineLocalText(item.startUtcMs, config.timeZone)} → ${routineLocalText(item.endUtcMs, config.timeZone)}`).join('; ')
    : (language === 'zh' ? '无' : 'none');
  if (language === 'zh') {
    return `常规 ${config.sleepAt} 入睡 → ${config.wakeAt} 醒来；时区 ${config.timeZone}；预览周期每 ${config.preview.intervalMinutes} 分钟、预览锚点 ${config.preview.anchorLocalTime}；临时窗口：${temp}`;
  }
  return `regular sleep ${config.sleepAt} → wake ${config.wakeAt}; time zone ${config.timeZone}; preview every ${config.preview.intervalMinutes} minutes anchored at ${config.preview.anchorLocalTime}; temporary windows: ${temp}`;
}

export async function askApproval(ctx, exec, toolName, reason, displayReason) {
  let approval;
  try {
    approval = ctx.get?.('approval');
  } catch {
    approval = undefined;
  }
  if (!approval || typeof approval.request !== 'function') {
    return { code: 'approval-unavailable' };
  }
  if (!exec?.agent) return { code: 'approval-context-unavailable' };
  try {
    const outcome = await approval.request({
      agent: exec.agent,
      toolName,
      ...(exec.callId === undefined ? {} : { callId: exec.callId }),
      reason,
      displayReason,
      ...(exec.signal === undefined ? {} : { signal: exec.signal }),
    });
    return { outcome };
  } catch {
    return { code: 'approval-request-failed' };
  }
}

export function createSoulheartAgentTools({
  ctx, setupService, scheduleService = null, dailyService = null, routineService = null, heartbeatService = null,
}) {
  function safe(work) {
    return async (args, exec) => {
      try {
        return await work(args, exec);
      } catch {
        return result('internal-error');
      }
    };
  }

  function preflight(service, planId, action) {
    const described = service.describePlan(planId);
    if (!described.ok) return described;
    if (action === 'apply' && (described.plan.status !== 'previewed' || described.plan.expired)) {
      return result(described.plan.expired ? 'plan-expired' : 'plan-not-available', { plan: described.plan });
    }
    if (action === 'undo' && described.plan.status !== 'applied') {
      return result('plan-not-available', { plan: described.plan });
    }
    return described;
  }

  const definitions = [
    {
      name: 'soulheart_readiness',
    description: 'Read Soulheart readiness: real environment checks, data/settings state, available modes and the next safe step. When overall is ready, tell the user nextStep.guidance so they know what to do next. Read-only; does not initialize or modify anything.',
      parameters: EMPTY_PARAMETERS,
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async () => ({ ok: true, readiness: await setupService.readiness() })),
    },
    {
      name: 'soulheart_setup_preview',
      description: 'Preview creating a fresh Soulheart state using safe defaults. Does not write. Returns a short-lived planId, the exact target path and before/after data. Only use when readiness says setup is needed. The default quiet hours are a template, not the user\'s real statement; optional date/sleep_at/wake_at may reflect the user\'s explicit preferences.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: { type: 'string', description: 'Optional local date YYYY-MM-DD for the initial state.' },
          sleep_at: { type: 'string', description: 'Optional quiet-hours start in 24-hour HH:MM.' },
          wake_at: { type: 'string', description: 'Optional quiet-hours end in 24-hour HH:MM.' },
        },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args) => {
        const input = args && typeof args === 'object' ? args : {};
        return await setupService.previewSafeDefault({
          ...(typeof input.date === 'string' ? { date: input.date } : {}),
          ...(typeof input.sleep_at === 'string' ? { sleep_at: input.sleep_at } : {}),
          ...(typeof input.wake_at === 'string' ? { wake_at: input.wake_at } : {}),
        });
      }),
    },
    {
      name: 'soulheart_setup_apply',
      description: 'Apply a Soulheart setup plan created by soulheart_setup_preview. The Host shows the user an approval prompt; this tool cannot supply approval itself. Rechecks the base state and verifies the write.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string', description: 'The planId returned by soulheart_setup_preview.' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const planId = planIdFrom(args);
        if (!planId) return result('plan-id-required');
        const described = preflight(setupService, planId, 'apply');
        if (!described.ok) return described;
        const reason = `Allow Soulheart to create ${described.plan.targetPath} using the reviewed setup preview?`;
        const approval = await askApproval(ctx, exec, 'soulheart_setup_apply', reason, {
          en: reason,
          zh: `允许 Soulheart 按已预览的方案创建 ${described.plan.targetPath} 吗？`,
        });
        const denied = approvalFailure('soulheart_setup_apply', approval, planId);
        if (denied) return denied;
        return await setupService.applyPlan(planId, { approvalOutcome: approval.outcome });
      }),
    },
    {
      name: 'soulheart_setup_verify',
      description: 'Read back and verify that an applied Soulheart setup plan still matches the created file revision and selected source. Read-only.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string', description: 'The planId returned by soulheart_setup_preview.' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args) => {
        const planId = planIdFrom(args);
        if (!planId) return result('plan-id-required');
        return await setupService.verifyPlan(planId);
      }),
    },
    {
      name: 'soulheart_setup_undo',
      description: 'Undo a previously applied Soulheart setup plan. Requires a new Host approval prompt. Only removes the state file if it is still the exact revision created by this plan and still selected; otherwise reports a conflict and changes nothing.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['planId'],
        properties: { planId: { type: 'string', description: 'The planId returned by soulheart_setup_preview.' } },
      },
      output: { schema: RESULT_SCHEMA, render: renderResult },
      execute: safe(async (args, exec) => {
        const planId = planIdFrom(args);
        if (!planId) return result('plan-id-required');
        const described = preflight(setupService, planId, 'undo');
        if (!described.ok) return described;
        if (described.plan.status !== 'applied') {
          return result('plan-not-available', { status: described.plan.status });
        }
        const reason = `Allow Soulheart to undo the setup that created ${described.plan.targetPath}? It only proceeds if no later change replaced this state.`;
        const approval = await askApproval(ctx, exec, 'soulheart_setup_undo', reason, {
          en: reason,
          zh: `允许 Soulheart 撤销创建 ${described.plan.targetPath} 的设置吗？只有之后没有其他变更时才会执行。`,
        });
        const denied = approvalFailure('soulheart_setup_undo', approval, planId);
        if (denied) return denied;
        return await setupService.undoPlan(planId, { approvalOutcome: approval.outcome });
      }),
    },
  ];

  if (scheduleService) {
    definitions.push(
      {
        name: 'soulheart_schedule_preview',
        description: 'Preview a change to the user\'s quiet-hours fields (sleep_at/wake_at) in an already valid Soulheart state. Does not write. Returns a short-lived planId, exact before/after values and path. Only use when readiness is ready and the user explicitly asks to change their schedule.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            sleep_at: { type: 'string', description: 'Optional quiet-hours start in 24-hour HH:MM.' },
            wake_at: { type: 'string', description: 'Optional quiet-hours end in 24-hour HH:MM.' },
          },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const input = args && typeof args === 'object' ? args : {};
          return await scheduleService.previewSchedule({
            ...(typeof input.sleep_at === 'string' ? { sleep_at: input.sleep_at } : {}),
            ...(typeof input.wake_at === 'string' ? { wake_at: input.wake_at } : {}),
          });
        }),
      },
      {
        name: 'soulheart_schedule_apply',
        description: 'Apply a Soulheart schedule plan created by soulheart_schedule_preview. The Host shows the user an approval prompt; this tool cannot supply approval itself. Rechecks the base revision and verifies the write.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_schedule_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(scheduleService, planId, 'apply');
          if (!described.ok) return described;
          const { plan } = described;
          const reason = `Allow Soulheart to change quiet hours from ${plan.before.sleep_at}–${plan.before.wake_at} to ${plan.after.sleep_at}–${plan.after.wake_at} in ${plan.targetPath}?`;
          const approval = await askApproval(ctx, exec, 'soulheart_schedule_apply', reason, {
            en: reason,
            zh: `允许 Soulheart 将 ${plan.targetPath} 的作息从 ${plan.before.sleep_at}–${plan.before.wake_at} 改为 ${plan.after.sleep_at}–${plan.after.wake_at} 吗？`,
          });
          const denied = approvalFailure('soulheart_schedule_apply', approval, planId);
          if (denied) return denied;
          return await scheduleService.applyPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
      {
        name: 'soulheart_schedule_verify',
        description: 'Read back and verify that an applied Soulheart schedule plan still matches the expected sleep_at/wake_at and revision. Read-only.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_schedule_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          return await scheduleService.verifyPlan(planId);
        }),
      },
      {
        name: 'soulheart_schedule_undo',
        description: 'Undo an applied Soulheart schedule change. Requires a new Host approval prompt and only proceeds if the state is still the exact revision created by this plan; it restores the exact pre-change backup.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_schedule_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(scheduleService, planId, 'undo');
          if (!described.ok) return described;
          const { plan } = described;
          const reason = `Allow Soulheart to undo the quiet-hours change in ${plan.targetPath}, restoring ${plan.before.sleep_at}–${plan.before.wake_at}? It only proceeds if no later revision replaced this change.`;
          const approval = await askApproval(ctx, exec, 'soulheart_schedule_undo', reason, {
            en: reason,
            zh: `允许 Soulheart 撤销 ${plan.targetPath} 的作息修改并恢复为 ${plan.before.sleep_at}–${plan.before.wake_at} 吗？只有当前仍是本次修改的 revision 时才会执行。`,
          });
          const denied = approvalFailure('soulheart_schedule_undo', approval, planId);
          if (denied) return denied;
          return await scheduleService.undoPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
    );
  }

  if (dailyService) {
    definitions.push(
      {
        name: 'soulheart_daily_preview',
        description: 'Preview changing today_plan (string) and/or pending (string array) in an already valid Soulheart state. Does not write. Returns a short-lived planId and exact before/after. Only use when readiness is ready and the user explicitly asks to change the daily plan or pending list.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            today_plan: { type: 'string', description: 'Optional replacement for today_plan; an empty string clears it.' },
            pending: { type: 'array', items: { type: 'string' }, description: 'Optional replacement for the pending string list; an empty array clears it.' },
          },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const input = args && typeof args === 'object' ? args : {};
          return await dailyService.previewDailyPlan({
            ...(input.today_plan !== undefined ? { today_plan: input.today_plan } : {}),
            ...(input.pending !== undefined ? { pending: input.pending } : {}),
          });
        }),
      },
      {
        name: 'soulheart_daily_apply',
        description: 'Apply a Soulheart daily-plan preview. The Host shows the user an approval prompt; this tool cannot supply approval itself. Rechecks the base revision and verifies the write.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_daily_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(dailyService, planId, 'apply');
          if (!described.ok) return described;
          const { plan } = described;
          const reason = `Allow Soulheart to change today_plan/pending in ${plan.targetPath} from ${JSON.stringify(plan.before)} to ${JSON.stringify(plan.after)}?`;
          const approval = await askApproval(ctx, exec, 'soulheart_daily_apply', reason, {
            en: reason,
            zh: `允许 Soulheart 将 ${plan.targetPath} 的今日计划/待办从 ${JSON.stringify(plan.before)} 改为 ${JSON.stringify(plan.after)} 吗？`,
          });
          const denied = approvalFailure('soulheart_daily_apply', approval, planId);
          if (denied) return denied;
          return await dailyService.applyPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
      {
        name: 'soulheart_daily_verify',
        description: 'Read back and verify that an applied Soulheart daily-plan preview still matches today_plan/pending and the revision. Read-only.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_daily_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          return await dailyService.verifyPlan(planId);
        }),
      },
      {
        name: 'soulheart_daily_undo',
        description: 'Undo an applied Soulheart daily-plan change. Requires a new Host approval prompt and only proceeds if the state is still the exact revision created by this plan; it restores the exact pre-change backup.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_daily_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(dailyService, planId, 'undo');
          if (!described.ok) return described;
          const { plan } = described;
          const reason = `Allow Soulheart to undo the daily-plan change in ${plan.targetPath}, restoring ${JSON.stringify(plan.before)}? It only proceeds if no later revision replaced this change.`;
          const approval = await askApproval(ctx, exec, 'soulheart_daily_undo', reason, {
            en: reason,
            zh: `允许 Soulheart 撤销 ${plan.targetPath} 的每日计划修改并恢复为 ${JSON.stringify(plan.before)} 吗？只有当前仍是本次修改的 revision 时才会执行。`,
          });
          const denied = approvalFailure('soulheart_daily_undo', approval, planId);
          if (denied) return denied;
          return await dailyService.undoPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
    );
  }

  if (routineService) {
    definitions.push(
      {
        name: 'soulheart_routine_preview',
        description: 'Preview an A2 routine from a natural-language request such as “以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点”. Does not write any file, create a task, send a message, grant scheduling authority or enable the heartbeat. Returns a short-lived planId, before/after config and a read-only forecast with timeZone, regular windows, temporary overrides, planned sleep phase and next expected heartbeat. Pass the user request verbatim; timeZone is optional when an A routine already exists.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['request'],
          properties: {
            request: { type: 'string', description: 'The user’s natural-language routine request, verbatim.' },
            timeZone: { type: 'string', description: 'Optional IANA time zone (for example Asia/Shanghai), required on first use or migration when no A routine exists.' },
          },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const input = args && typeof args === 'object' ? args : {};
          if (typeof input.request !== 'string' || !input.request.trim()) return result('invalid-routine-request');
          return await routineService.previewText({
            request: input.request,
            ...(typeof input.timeZone === 'string' && input.timeZone.trim() ? { timeZone: input.timeZone.trim() } : {}),
          });
        }),
      },
      {
        name: 'soulheart_routine_migration_preview',
        description: 'Preview creating the independent A2 routine from the currently selected legacy rhythm.json sleep_at/wake_at, with an explicit IANA time zone (legacy rhythm has no time zone field). Read-only; only available while no A routine config exists. The old rhythm.json is never modified. Does not grant scheduling authority or enable the heartbeat.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['timeZone'],
          properties: { timeZone: { type: 'string', description: 'Explicit IANA time zone for interpreting the legacy local times.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => routineService.previewMigration({
          timeZone: args && typeof args.timeZone === 'string' ? args.timeZone.trim() : undefined,
        })),
      },
      {
        name: 'soulheart_routine_apply',
        description: 'Apply an A2 routine preview (including a legacy migration preview) created by soulheart_routine_preview or soulheart_routine_migration_preview. The Host shows the user an approval prompt; this tool cannot supply approval itself. Rechecks the base revision and verifies the write. Saving only changes the independent A routine config: it does not authorize scheduling, does not enable a heartbeat, and does not create or modify any DSH task.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_routine_preview or soulheart_routine_migration_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(routineService, planId, 'apply');
          if (!described.ok) return described;
          const { plan } = described;
          const beforeEn = plan.before.exists ? routineConfigSummary(plan.before.config, 'en') : 'no A routine yet';
          const afterEn = routineConfigSummary(plan.after, 'en');
          const beforeZh = plan.before.exists ? routineConfigSummary(plan.before.config, 'zh') : '没有 A 配置';
          const afterZh = routineConfigSummary(plan.after, 'zh');
          const migration = plan.kind === 'migrate-rhythm-routine' ? ' (migrating the legacy rhythm.json sleep/wake fields)' : '';
          const migrationZh = plan.kind === 'migrate-rhythm-routine' ? '（从旧 rhythm.json 迁移入睡/起床字段）' : '';
          const reason = `Allow Soulheart to save the A2 routine configuration in ${plan.targetPath}?${migration} Before: ${beforeEn}. After: ${afterEn}. This is a configuration-only save: it does not authorize scheduling, enable the heartbeat or create a DSH task.`;
          const approval = await askApproval(ctx, exec, 'soulheart_routine_apply', reason, {
            en: reason,
            zh: `允许 Soulheart 将 A2 独立作息配置保存到 ${plan.targetPath} 吗？${migrationZh}修改前：${beforeZh}。将保存为：${afterZh}。这只是配置保存，不授予持续调度权限、不启用心跳、不创建 DSH 任务。`,
          });
          const denied = approvalFailure('soulheart_routine_apply', approval, planId);
          if (denied) return denied;
          return await routineService.applyPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
      {
        name: 'soulheart_routine_verify',
        description: 'Read back and verify that the independent A2 routine config still matches an applied routine plan revision and full configuration. Read-only; never enables scheduling.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_routine_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          return await routineService.verifyPlan(planId);
        }),
      },
      {
        name: 'soulheart_routine_undo',
        description: 'Undo an applied independent A2 routine change. Requires a new Host approval prompt and only proceeds if the current config is still the exact revision created by this plan; it restores the exact previous A routine text (or removes the A config if it did not exist before). It never edits rhythm.json, grants scheduling authority or enables the heartbeat.',
        parameters: {
          type: 'object', additionalProperties: false, required: ['planId'],
          properties: { planId: { type: 'string', description: 'The planId returned by soulheart_routine_preview.' } },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const planId = planIdFrom(args);
          if (!planId) return result('plan-id-required');
          const described = preflight(routineService, planId, 'undo');
          if (!described.ok) return described;
          const { plan } = described;
          const currentEn = routineConfigSummary(plan.after, 'en');
          const restoreEn = plan.before.exists ? routineConfigSummary(plan.before.config, 'en') : 'remove the A routine config (it did not exist before)';
          const currentZh = routineConfigSummary(plan.after, 'zh');
          const restoreZh = plan.before.exists ? routineConfigSummary(plan.before.config, 'zh') : '移除 A 配置（修改前没有 A 配置）';
          const reason = `Allow Soulheart to undo the A2 routine change in ${plan.targetPath}? Current: ${currentEn}. Restore: ${restoreEn}. It only proceeds if no later revision replaced this change, and it does not change rhythm.json or scheduling.`;
          const approval = await askApproval(ctx, exec, 'soulheart_routine_undo', reason, {
            en: reason,
            zh: `允许 Soulheart 撤销这次 A2 独立作息配置修改并恢复先前的 A 配置吗？当前：${currentZh}。撤销后：${restoreZh}。只有当前仍是本次修改的 revision 时才执行；不会修改 rhythm.json 或授权调度。`,
          });
          const denied = approvalFailure('soulheart_routine_undo', approval, planId);
          if (denied) return denied;
          return await routineService.undoPlan(planId, { approvalOutcome: approval.outcome });
        }),
      },
    );
  }

  if (heartbeatService) {
    definitions.push(
      {
        name: 'soulheart_heartbeat_status',
        description: 'Read the formal A heartbeat state: off, running, paused or needs attention; writes nothing. Shows the saved config summary, session binding, interval, authorization version, next formal due time, latest results, timer readiness and available actions. The routine forecast is only predictive; this status is the actual authorized runtime.',
        parameters: EMPTY_PARAMETERS,
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const view = await heartbeatService.viewState({ sessionId });
          if (view?.ok === false) return result(view.code, { ...(view.occupiedBy ? { occupiedBy: view.occupiedBy } : {}) });
          return { ok: true, ...view };
        }),
      },
      {
        name: 'soulheart_heartbeat_dynamic_preview',
        description: 'Preview a structured dynamic A internal-heartbeat plan from a rhythm-only wish, for example base 60, minimum 40, maximum 90, bounded random 10, energy earlier 10. The Agent proposes fields; local validation is authoritative. Never reads C state, writes a file, starts a timer or grants authorization. Use soulheart_heartbeat_dynamic_save with the returned previewId/confirmationToken after the user explicitly approves saving; enabling is a separate confirmation. No model is called by the heartbeat and no message is sent.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            baseMinutes: { type: 'integer', minimum: 1, maximum: 1440 },
            minMinutes: { type: 'integer', minimum: 1, maximum: 1440 },
            maxMinutes: { type: 'integer', minimum: 1, maximum: 1440 },
            randomMaxMinutes: { type: 'integer', minimum: 0, maximum: 720 },
            routineOffsetMinutes: { type: 'integer', minimum: -720, maximum: 720, description: 'Explicit confirmed constant; not inferred from routine prose.' },
            personaOffsetMinutes: { type: 'integer', minimum: -720, maximum: 720, description: 'Explicit confirmed structured numeric rule only; never guess from persona prose.' },
            stateRule: {
              type: 'object', additionalProperties: false,
              properties: {
                enabled: { type: 'boolean' }, direction: { type: 'string', enum: ['earlier', 'later', 'none'] },
                maxMinutes: { type: 'integer', minimum: 0, maximum: 720 }, dimension: { type: 'string', enum: ['energy'] },
              },
              required: ['enabled', 'direction', 'maxMinutes'],
            },
            pauseDuringSleep: { type: 'boolean' },
            label: { type: 'string', maxLength: 160 },
          },
          required: ['baseMinutes', 'minMinutes', 'maxMinutes'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => await heartbeatService.previewDynamic(args)),
      },
      {
        name: 'soulheart_heartbeat_dynamic_save',
        description: 'Save – but do not enable – a dynamic A heartbeat preview after the user explicitly agrees to save that proposal. Requires a fresh Host approval prompt. It preserves any running fixed or dynamic task and does not grant scheduling authority. The saved plan is bound to the current revisions; another authorization is required to run it.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: { previewId: { type: 'string' }, confirmationToken: { type: 'string' } },
          required: ['previewId', 'confirmationToken'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_dynamic_save',
            'Allow Soulheart to save this dynamic A heartbeat proposal? It saves only the plan snapshot; it does not switch, start, replace or revoke any running heartbeat and grants no scheduling authority.',
            {
              en: 'Allow Soulheart to save this dynamic A heartbeat proposal? It saves only the plan snapshot; it does not switch, start, replace or revoke any running heartbeat and grants no scheduling authority.',
              zh: '允许 Soulheart 保存这份动态 A 心跳方案吗？只保存方案快照，不切换、不启动、不替换、不撤销任何正在运行的心跳，也不授予调度权限。',
            });
          const denied = approvalFailure('soulheart_heartbeat_dynamic_save', approval, args?.previewId ?? null);
          if (denied) return denied;
          return await heartbeatService.saveDynamicPlan({
            previewId: args?.previewId, confirmationToken: args?.confirmationToken,
            confirmation: { kind: 'host-approval', outcome: approval.outcome },
          });
        }),
      },
      {
        name: 'soulheart_heartbeat_dynamic_authorize',
        description: 'Authorize the saved dynamic A internal-heartbeat plan for the current conversation after the user explicitly confirms enabling it. The Host shows a separate approval prompt; saving consent is not enough. The session is taken from trusted Host context. This replaces any live fixed or dynamic authorization with exactly one new dynamic activation. It only creates internal rhythm events: no message, no Agent wakeup, no model call, no DSH schedule task.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: { planRevision: { type: 'integer', minimum: 0 } },
          required: ['planRevision'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const view = await heartbeatService.viewState({ sessionId });
          if (view?.ok === false) return result(view.code, { ...(view.occupiedBy ? { occupiedBy: view.occupiedBy } : {}) });
          if (view?.reason === 'heartbeat-owner-policy-conflict') return result('heartbeat-owner-policy-conflict', { occupiedBy: view.occupiedBy });
          const plan = view?.dynamic?.plan;
          if (!plan) return result('dynamic-plan-required');
          const scope = `${view.config?.timeZone ?? '—'} ${view.config?.sleepAt ?? '—'}→${view.config?.wakeAt ?? '—'}`;
          const reason = `Allow Soulheart to switch this session (${sessionId}) to the saved dynamic A internal heartbeat? Scope: routine ${scope}, base ${plan.baseMinutes} min, range ${plan.minMinutes}–${plan.maxMinutes} min, random ±${plan.randomMaxMinutes} min, state rule ${plan.stateRule?.enabled ? `${plan.stateRule.direction} up to ${plan.stateRule.maxMinutes} min` : 'off'}, plan revision ${args?.planRevision}. Any currently live fixed or dynamic authorization will be revoked first; if handoff fails the service rolls back or pauses safely. Internal rhythm events only: no message, Agent wakeup, model call or DSH schedule task.`;
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_dynamic_authorize', reason, {
            en: reason,
            zh: `允许 Soulheart 把当前会话 ${sessionId} 切换为已保存的动态 A 内部心跳吗？范围：作息 ${scope}，基准 ${plan.baseMinutes} 分钟，区间 ${plan.minMinutes}–${plan.maxMinutes} 分钟，随机 ±${plan.randomMaxMinutes} 分钟，状态规则 ${plan.stateRule?.enabled ? `${plan.stateRule.direction} 最多 ${plan.stateRule.maxMinutes} 分钟` : '关闭'}，方案修订 ${args?.planRevision}。现有固定或动态授权会先被撤销；交接失败会回滚或安全暂停。只产生内部节律事件，不发送消息、不唤醒 Agent、不调用模型、不创建 DSH 调度任务。`,
          });
          const denied = approvalFailure('soulheart_heartbeat_dynamic_authorize', approval, sessionId);
          if (denied) return denied;
          return await heartbeatService.authorizeDynamic({
            sessionId, planRevision: args?.planRevision,
            confirmation: { kind: 'host-approval', outcome: approval.outcome },
          });
        }),
      },
      {
        name: 'soulheart_heartbeat_dynamic_undo',
        description: 'Restore the previous saved dynamic-heartbeat plan after the user explicitly asks to undo the last plan save. Requires a fresh Host approval prompt. It changes only the saved plan and never revives a revoked or paused scheduling authorization.',
        parameters: EMPTY_PARAMETERS,
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_dynamic_undo',
            'Allow Soulheart to restore the previous saved dynamic-heartbeat plan? This does not grant, resume or restore any heartbeat authorization and does not start a timer.',
            {
              en: 'Allow Soulheart to restore the previous saved dynamic-heartbeat plan? This does not grant, resume or restore any heartbeat authorization and does not start a timer.',
              zh: '允许 Soulheart 恢复上一份已保存的动态心跳方案吗？不会授予、恢复或复活任何心跳授权，也不会启动计时器。',
            });
          const denied = approvalFailure('soulheart_heartbeat_dynamic_undo', approval);
          if (denied) return denied;
          return await heartbeatService.undoDynamicPlan({ confirmation: { kind: 'host-approval', outcome: approval.outcome } });
        }),
      },
      {
        name: 'soulheart_heartbeat_dynamic_one_shot_preview',
        description: 'Propose an optional one-time bounded adjustment only after the user themselves expresses a rhythm-only wish such as “slow down tonight”. Never pressure, guilt-trip, threaten, use urgency, or tie the wish to spending, authorization, affection, or any change of decision; accept once, modify, reject and close are all equally valid, and refusal must be respected without retrying. Reads and writes nothing; returns proposalId/confirmationToken. The user can reject, modify the numeric fields by re-previewing, accept once via soulheart_heartbeat_dynamic_one_shot_accept, or close an accepted unused adjustment via soulheart_heartbeat_dynamic_one_shot_close. It applies at most once when the next dynamic period is newly computed, expires unused, and never changes the saved long-term plan or any preference.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            deltaMinutes: { type: 'integer', minimum: -720, maximum: 720, description: 'Signed minutes added once to the next computed dynamic delay. Positive = slower/longer interval; negative = earlier/shorter; zero is invalid.' },
            expiresInMinutes: { type: 'integer', minimum: 1, maximum: 10080, description: 'How many minutes the user has to accept/use this proposal; unused proposals expire.' },
          },
          required: ['deltaMinutes', 'expiresInMinutes'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => await heartbeatService.previewDynamicOneShot({ ...args, proposedBy: 'agent' })),
      },
      {
        name: 'soulheart_heartbeat_dynamic_one_shot_accept',
        description: 'Accept a one-time dynamic-heartbeat proposal ONLY after the user explicitly says to accept it once. Requires a separate Host approval prompt; the model cannot approve itself. It applies at most once to the next newly computed dynamic period, never changes the saved plan, and expires unused. Reject by simply not calling this or by using the reject tool.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: { proposalId: { type: 'string' }, confirmationToken: { type: 'string' } },
          required: ['proposalId', 'confirmationToken'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_dynamic_one_shot_accept',
            'Allow Soulheart to accept the pending one-shot dynamic heartbeat proposal? It applies at most once to the next newly computed dynamic period, expires unused, and never changes the saved plan or long-term preferences.',
            {
              en: 'Allow Soulheart to accept the pending one-shot dynamic heartbeat proposal? It applies at most once to the next newly computed dynamic period, expires unused, and never changes the saved plan or long-term preferences.',
              zh: '允许 Soulheart 接受这份一次性动态心跳调整吗？它最多只在下一次新排定的动态周期生效一次，未使用会到期失效，绝不改写已保存方案或长期偏好。',
            });
          const denied = approvalFailure('soulheart_heartbeat_dynamic_one_shot_accept', approval, args?.proposalId ?? null);
          if (denied) return denied;
          return await heartbeatService.acceptDynamicOneShot({
            proposalId: args?.proposalId, confirmationToken: args?.confirmationToken,
            confirmation: { kind: 'host-approval', outcome: approval.outcome },
          });
        }),
      },
      {
        name: 'soulheart_heartbeat_dynamic_one_shot_reject',
        description: 'Reject and discard a pending one-time dynamic-heartbeat proposal after the user declines it. Writes nothing, changes no authorization and never consumes a one-shot adjustment.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: { proposalId: { type: 'string' } }, required: ['proposalId'],
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args) => await heartbeatService.rejectDynamicOneShot({ proposalId: args?.proposalId })),
      },
      {
        name: 'soulheart_heartbeat_dynamic_one_shot_close',
        description: 'Close the user’s already accepted but still unused one-time dynamic-heartbeat adjustment ONLY after the user explicitly asks to close or cancel it. Requires a separate Host approval prompt; the model cannot approve itself. It changes no saved plan or preference, and does not refund a one-shot that was already redeemed. To discard an unaccepted proposal use the reject tool instead.',
        parameters: { type: 'object', additionalProperties: false, properties: {} },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_dynamic_one_shot_close',
            'Allow Soulheart to close the accepted but unused one-shot heartbeat adjustment? This leaves the saved plan unchanged and does not refund an adjustment already used.',
            {
              en: 'Allow Soulheart to close the accepted but unused one-shot heartbeat adjustment? This leaves the saved plan unchanged and does not refund an adjustment already used.',
              zh: '允许 Soulheart 关闭这份已接受但尚未使用的一次性心跳调整吗？已保存的长期方案不变，已经用掉的一次性调整不会退回。',
            });
          const denied = approvalFailure('soulheart_heartbeat_dynamic_one_shot_close', approval);
          if (denied) return denied;
          return await heartbeatService.closeDynamicOneShot({ confirmation: { kind: 'host-approval', outcome: approval.outcome } });
        }),
      },
      {
        name: 'soulheart_heartbeat_authorize',
        description: 'Enable the formal A internal heartbeat for the current conversation after the user explicitly asks to enable it. The Host shows an approval prompt; this tool cannot supply approval itself. The session is taken from the trusted Host execution context. This only creates internal rhythm events; it never sends a user/other-channel message, wakes an Agent, calls a model or creates a DSH schedule task.',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            intervalMinutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'Optional formal heartbeat interval in minutes. Omit to use the saved preview interval shown by soulheart_heartbeat_status; the Host approval prompt displays the final value.' },
          },
        },
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const view = await heartbeatService.viewState({ sessionId });
          if (view?.ok === false) return result(view.code, { ...(view.occupiedBy ? { occupiedBy: view.occupiedBy } : {}) });
          if (view?.reason === 'heartbeat-owner-policy-conflict') return result('heartbeat-owner-policy-conflict', { occupiedBy: view.occupiedBy });
          const intervalMinutes = Number.isInteger(args?.intervalMinutes)
            ? args.intervalMinutes
            : view?.config?.previewIntervalMinutes;
          if (!Number.isInteger(intervalMinutes)) return result('interval-minutes-required');
          const config = view?.config ?? {};
          const scope = `${config.timeZone ?? '—'} ${config.sleepAt ?? '—'}→${config.wakeAt ?? '—'}`;
          const reason = `Allow Soulheart to maintain the A internal heartbeat for the current conversation session ${sessionId}? Scope: saved routine ${scope}, saved config revision ${config.revision ?? '—'}, every ${intervalMinutes} minutes, anchored when you approve. It stays valid only while the config revision, session and authorization version still match. Config changes or session loss pause it; you can pause or cancel at any time. Cancelling first revokes authorization, then clears the timer. This creates internal rhythm events only: no message, no Agent wakeup, no model call, no DSH schedule task.`;
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_authorize', reason, {
            en: reason,
            zh: `允许 Soulheart 为当前会话 ${sessionId} 启用 A 内部心跳吗？授权范围：已保存作息 ${scope}，配置修订 ${config.revision ?? '—'}，每 ${intervalMinutes} 分钟，批准时生成锚点。仅在配置修订、会话与授权版本仍一致时有效；配置变更或会话失效会暂停，你可随时暂停或取消。取消先撤销授权再清理计时器。这里只产生内部节律事件：不发送消息、不唤醒 Agent、不调用模型、不创建 DSH 调度任务。`,
          });
          const denied = approvalFailure('soulheart_heartbeat_authorize', approval, sessionId);
          if (denied) return denied;
          return await heartbeatService.authorize({
            sessionId, intervalMinutes,
            confirmation: { kind: 'host-approval', outcome: approval.outcome },
          });
        }),
      },
      {
        name: 'soulheart_heartbeat_pause',
        description: 'Pause only the A internal heartbeat after the user explicitly asks to pause or stop the heartbeat. Requires a new Host approval prompt. It preserves the saved routine and the paused authorization; it does not delete the config, cancel any other service or send any message.',
        parameters: EMPTY_PARAMETERS,
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const precheck = await heartbeatService.viewState({ sessionId });
          if (precheck?.ok === false) return result(precheck.code);
          if (precheck?.reason === 'heartbeat-owner-policy-conflict') return result('heartbeat-owner-policy-conflict', { occupiedBy: precheck.occupiedBy });
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_pause',
            'Allow Soulheart to pause only the A internal heartbeat? The saved routine and this authorization remain; no message is sent and no other service is stopped.',
            {
              en: 'Allow Soulheart to pause only the A internal heartbeat? The saved routine and this authorization remain; no message is sent and no other service is stopped.',
              zh: '允许 Soulheart 只暂停 A 内部心跳吗？会保留作息配置和当前授权，不发送消息，不停止其他服务。',
            });
          const denied = approvalFailure('soulheart_heartbeat_pause', approval);
          if (denied) return denied;
          return await heartbeatService.pause({ confirmation: { kind: 'host-approval', outcome: approval.outcome }, scope: { sessionId } });
        }),
      },
      {
        name: 'soulheart_heartbeat_resume',
        description: 'Resume the paused A internal heartbeat after the user explicitly asks to resume it. Requires a new Host approval prompt and only succeeds while the same authorization, current config revision and bound session are still valid. It recomputes the next legal period from the existing anchor and does not catch up missed periods.',
        parameters: EMPTY_PARAMETERS,
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const precheck = await heartbeatService.viewState({ sessionId });
          if (precheck?.ok === false) return result(precheck.code);
          if (precheck?.reason === 'heartbeat-owner-policy-conflict') return result('heartbeat-owner-policy-conflict', { occupiedBy: precheck.occupiedBy });
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_resume',
            'Allow Soulheart to resume the paused A internal heartbeat? It only succeeds while the same authorization, config revision and session are valid; it recalculates the next legal period and never catches up missed periods.',
            {
              en: 'Allow Soulheart to resume the paused A internal heartbeat? It only succeeds while the same authorization, config revision and session are valid; it recalculates the next legal period and never catches up missed periods.',
              zh: '允许 Soulheart 恢复已暂停的 A 内部心跳吗？只有同一授权、当前配置修订与绑定会话仍有效时才恢复；会重算下一次合法时点，不追补错过周期。',
            });
          const denied = approvalFailure('soulheart_heartbeat_resume', approval);
          if (denied) return denied;
          return await heartbeatService.resume({ confirmation: { kind: 'host-approval', outcome: approval.outcome }, scope: { sessionId } });
        }),
      },
      {
        name: 'soulheart_heartbeat_cancel',
        description: 'Cancel/revoke only the A internal heartbeat after the user explicitly asks to cancel/disable it. Requires a new Host approval prompt. It first makes the authorization invalid and then clears the timer; it keeps the saved routine. Repeated cancel has no additional effect. It does not stop other services or send messages.',
        parameters: EMPTY_PARAMETERS,
        output: { schema: RESULT_SCHEMA, render: renderResult },
        execute: safe(async (_args, exec) => {
          const sessionId = exec?.agent?.session?.id;
          if (typeof sessionId !== 'string' || !sessionId) return result('session-context-unavailable');
          const precheck = await heartbeatService.viewState({ sessionId });
          if (precheck?.ok === false) return result(precheck.code);
          if (precheck?.reason === 'heartbeat-owner-policy-conflict') return result('heartbeat-owner-policy-conflict', { occupiedBy: precheck.occupiedBy });
          const approval = await askApproval(ctx, exec, 'soulheart_heartbeat_cancel',
            'Allow Soulheart to cancel and revoke only the A internal heartbeat authorization? It first invalidates the authorization, then clears its timer; the saved routine remains. It does not stop other services or send messages.',
            {
              en: 'Allow Soulheart to cancel and revoke only the A internal heartbeat authorization? It first invalidates the authorization, then clears its timer; the saved routine remains. It does not stop other services or send messages.',
              zh: '允许 Soulheart 取消并撤销 A 内部心跳授权吗？会先使授权失效，再清理计时器；作息配置保留。不停止其他服务，也不发送消息。',
            });
          const denied = approvalFailure('soulheart_heartbeat_cancel', approval);
          if (denied) return denied;
          return await heartbeatService.cancel({ confirmation: { kind: 'host-approval', outcome: approval.outcome }, scope: { sessionId } });
        }),
      },
    );
  }

  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => {
        for (const dispose of disposers.reverse()) {
          try { dispose(); } catch { /* registration cleanup must not mask the original failure */ }
        }
      };
    },
  };
}
