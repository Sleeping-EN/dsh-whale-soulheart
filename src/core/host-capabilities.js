/**
 * Soulheart 4.17 Q640 Host capability directory.
 *
 * Pure classification of read-only presence/type probes. Missing local
 * capabilities degrade only the affected module; operations that need an
 * unknown identity or incomplete data must stop before confirmation. Probes
 * only check existence and function type; they never call a possibly-writing
 * Host method.
 */
export const HOST_CAPABILITY_SPECS = Object.freeze([
  {
    id: 'systemPrompt.context', probe: 'systemPromptContext',
    affected: { zh: ['4.17 个体表达附加层'], en: ['4.17 individual expression addendum'] },
    guidance: {
      zh: '缺少 systemPrompt.context：表达设置仍可保存，但不会注入提示；其它模块正常。升级、恢复 Host 或回退到仍提供该接口的版本后重试。',
      en: 'systemPrompt.context is missing: expression settings can still be saved but are not injected; other modules keep working. Upgrade, restore the Host or roll back to a version that provides it.',
    },
  },
  {
    id: 'systemPrompt.section', probe: 'systemPromptSection',
    affected: { zh: ['I 已确认人设段'], en: ['I confirmed persona section'] },
    guidance: {
      zh: '缺少 systemPrompt.section：I 人设不能挂接，确认与保存仍在；不要把“已保存”显示为“已生效”。',
      en: 'systemPrompt.section is missing: the I persona cannot attach while confirmation and saving still work; never show "saved" as "applied".',
    },
  },
  {
    id: 'tools.register', probe: 'toolRegister',
    affected: { zh: ['所有 Agent 工具'], en: ['all Agent tools'] },
    guidance: {
      zh: '缺少 tools.register：工具不会注册；其它 Host 模块与页面不受影响。升级或恢复 Host 后重试。',
      en: 'tools.register is missing: tools are not registered; other Host modules and pages keep working. Upgrade or restore the Host and retry.',
    },
  },
  {
    id: 'tools.include', probe: 'toolInclude',
    affected: { zh: ['按需工具加载'], en: ['on-demand tool loading'] },
    guidance: {
      zh: '缺少 tools.include：按 4.16.1 行为回退为全部注册，不是错误，也不是按需加载失败。',
      en: 'tools.include is missing: falls back to registering everything as in 4.16.1; this is neither an error nor a failed on-demand load.',
    },
  },
  {
    id: 'connection.fetch.register', probe: 'connectionFetchRegister',
    affected: { zh: ['全部 RPC 与界面数据'], en: ['all RPC and UI data'] },
    guidance: {
      zh: '缺少 connection.fetch.register：RPC 不会注册，界面没有真实数据；不要显示可用的操作按钮，等待 Host 恢复。',
      en: 'connection.fetch.register is missing: no RPC registers and the UI has no real data; do not show usable action buttons; wait for the Host to recover.',
    },
  },
  {
    id: 'timer', probe: 'timer',
    affected: { zh: ['A 心跳', '到点提醒'], en: ['A heartbeat', 'due-point reminders'] },
    guidance: {
      zh: '缺少 Host timer：A 心跳无法授权运行；不宣称已运行或正在计时，其它模块正常。',
      en: 'The Host timer is missing: A heartbeat cannot be authorized to run; never claim it is running or counting, while other modules keep working.',
    },
  },
  {
    id: 'pluginManager', probe: 'pluginManager',
    affected: { zh: ['Host 手动更新入口'], en: ['Host manual update entry'] },
    guidance: {
      zh: '缺少 pluginManager：更新入口按 4.16.1 返回结构化“不支持”，不会伪造更新成功。',
      en: 'pluginManager is missing: the update entry returns the structured 4.16.1 unsupported result and never fakes an update.',
    },
  },
]);

export function buildHostCapabilities(probes = {}, { now = Date.now() } = {}) {
  const values = probes !== null && typeof probes === 'object' ? probes : {};
  const capabilities = HOST_CAPABILITY_SPECS.map((spec) => {
    const value = values[spec.probe];
    const status = value === true ? 'present' : value === false ? 'absent' : 'failed-unknown';
    return {
      id: spec.id,
      status,
      affected: spec.affected,
      guidance: status === 'present' ? null : spec.guidance,
    };
  });
  return {
    ok: true,
    schemaVersion: 1,
    checkedAt: new Date(Number.isFinite(now) ? now : Date.now()).toISOString(),
    method: 'presence-and-type-only',
    capabilities,
    degraded: capabilities.filter((item) => item.status !== 'present').map((item) => item.id),
    missing: capabilities.filter((item) => item.status === 'absent').map((item) => item.id),
    unknown: capabilities.filter((item) => item.status === 'failed-unknown').map((item) => item.id),
    note: 'failed-unknown means the probe could not decide; it is never counted as present or absent.',
  };
}
