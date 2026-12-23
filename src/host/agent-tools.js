/**
 * Native DSH tools for the controlled setup and quiet-hours loops.
 * Tools never receive a boolean confirmation from the model: apply and undo
 * ask the host approval service, and only `allowed-once` reaches the service.
 */
import { APPROVAL_GRANT } from './setup-plan-service.js';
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

async function askApproval(ctx, exec, toolName, reason, displayReason) {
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

export function createSoulheartAgentTools({ ctx, setupService, scheduleService = null, dailyService = null, routineService = null }) {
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
        if (approval.code) return result(approval.code);
        if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
        if (approval.code) return result(approval.code);
        if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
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
          if (approval.code) return result(approval.code);
          if (approval.outcome !== APPROVAL_GRANT) return result('approval-not-granted', { outcome: approval.outcome });
          return await routineService.undoPlan(planId, { approvalOutcome: approval.outcome });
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
