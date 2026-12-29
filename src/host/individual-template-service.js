/**
 * Soulheart 4.17 Q630/Q631 individual configuration templates.
 *
 * A template carries only the confirmed, allow-listed field that has a real
 * per-individual consumer in this release: expression.preference. Everything
 * else is explicitly excluded and never read from business ledgers: memories,
 * diary/knowledge text, persona text, authorizations, audiences, proactive
 * delivery eligibility, task instances, execution credentials, session
 * bindings and delivery targets.
 *
 * Save and apply are preview -> explicit confirm. Applying never links the
 * target to future template edits; the application record keeps the template
 * id and version that were applied. Cancel writes nothing.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const INDIVIDUAL_TEMPLATE_SCHEMA_VERSION = 1;
export const INDIVIDUAL_TEMPLATE_FIELDS = Object.freeze(['expression.preference']);
export const INDIVIDUAL_TEMPLATE_EXCLUDED = Object.freeze([
  { key: 'memory', zh: '记忆正文与共享', en: 'memory content and sharing' },
  { key: 'knowledge', zh: '知识来源与私人资料', en: 'knowledge sources and private material' },
  { key: 'persona-text', zh: '人设正文与来源', en: 'persona text and sources' },
  { key: 'diary', zh: '日记', en: 'diaries' },
  { key: 'authorization', zh: '任何授权', en: 'any authorization' },
  { key: 'audience', zh: '受众', en: 'audiences' },
  { key: 'proactive', zh: '主动投递资格', en: 'proactive delivery eligibility' },
  { key: 'tasks', zh: '任务实例', en: 'task instances' },
  { key: 'credentials', zh: '执行凭据', en: 'execution credentials' },
  { key: 'session-bindings', zh: '会话绑定', en: 'session bindings' },
  { key: 'delivery-targets', zh: '投递目标', en: 'delivery targets' },
]);
export const INDIVIDUAL_TEMPLATE_PLAN_TTL_MS = 10 * 60 * 1000;

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
const iso = (ms) => new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();

export function defaultIndividualTemplateState() {
  return { schemaVersion: INDIVIDUAL_TEMPLATE_SCHEMA_VERSION, revision: 0, updatedAt: null, templates: {}, applications: {} };
}

export function normalizeIndividualTemplateState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== INDIVIDUAL_TEMPLATE_SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return null;
  if (!isRecord(raw.templates) || !isRecord(raw.applications)) return null;
  for (const template of Object.values(raw.templates)) {
    if (!isRecord(template) || typeof template.templateId !== 'string' || typeof template.name !== 'string'
      || !Number.isInteger(template.version) || template.version < 1) return null;
    if (!isRecord(template.fields)) return null;
    for (const key of Object.keys(template.fields)) {
      if (!INDIVIDUAL_TEMPLATE_FIELDS.includes(key)) return null;
    }
    if (template.fields['expression.preference'] !== null && typeof template.fields['expression.preference'] !== 'string') return null;
  }
  return raw;
}

function cleanTemplateName(value) {
  if (typeof value !== 'string') return { ok: false, code: 'template-name-required' };
  const name = value.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, code: 'template-name-required' };
  if (Array.from(name).length > 60) return { ok: false, code: 'template-name-too-long' };
  if (/[\u0000-\u001f\u007f]/.test(name)) return { ok: false, code: 'template-name-invalid' };
  return { ok: true, value: name };
}

export function createIndividualTemplateService({ templatePath, configService, now = () => Date.now() } = {}) {
  if (typeof templatePath !== 'string' || !templatePath) throw new Error('individual template path is required');
  if (!configService || typeof configService.preview !== 'function' || typeof configService.apply !== 'function') {
    throw new Error('individual template service requires the individual config service');
  }
  const absolutePath = path.resolve(templatePath);
  let queue = Promise.resolve();
  const plans = new Map();

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function readState() {
    let text;
    try { text = await fsp.readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultIndividualTemplateState(), fresh: true };
      return fail('individual-templates-unreadable');
    }
    try {
      const state = normalizeIndividualTemplateState(JSON.parse(text));
      return state ? { ok: true, state, fresh: false } : fail('individual-templates-invalid');
    } catch { return fail('individual-templates-invalid'); }
  }

  async function writeState(state) {
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      await fsp.rename(temp, absolutePath);
    } catch (error) {
      try { await fsp.rm(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  async function individuals() {
    const cat = await configService.catalog();
    if (!cat.ok) return cat;
    return { ok: true, individuals: cat.individuals, revision: cat.revision };
  }

  async function list() {
    const read = await readState();
    if (!read.ok) return read;
    const configRead = await individuals();
    if (!configRead.ok) return configRead;
    return {
      ok: true, revision: read.state.revision,
      templates: Object.values(read.state.templates).map((template) => clone(template)).sort((a, b) => a.name.localeCompare(b.name)),
      applications: Object.values(read.state.applications).map((application) => clone(application)),
      individuals: configRead.individuals.map((item) => ({ individualId: item.individualId, label: item.label, paused: item.paused })),
      fields: [...INDIVIDUAL_TEMPLATE_FIELDS],
      excluded: INDIVIDUAL_TEMPLATE_EXCLUDED,
      inheritance: 'module-default -> individual -> channel',
    };
  }

  async function savePreview(payload = {}) {
    const nameCheck = cleanTemplateName(payload.name);
    if (!nameCheck.ok) return nameCheck;
    const read = await readState();
    if (!read.ok) return read;
    const configRead = await individuals();
    if (!configRead.ok) return configRead;
    const source = configRead.individuals.find((item) => item.individualId === payload.sourceIndividualId) ?? null;
    if (!source) return fail('fish-not-found');
    const value = source.expression?.preference ?? null;
    const templateId = typeof payload.templateId === 'string' && payload.templateId
      ? payload.templateId : null;
    if (templateId && !read.state.templates[templateId]) return fail('template-not-found');
    const planId = `itp_${randomUUID().replace(/-/g, '')}`;
    const expiresAtUtcMs = now() + INDIVIDUAL_TEMPLATE_PLAN_TTL_MS;
    plans.set(planId, {
      kind: 'save', planId, expiresAtUtcMs, revision: read.state.revision,
      templateId, name: nameCheck.value, sourceIndividualId: source.individualId,
      fields: { 'expression.preference': value },
    });
    return {
      ok: true, planId, expiresAtUtcMs, kind: 'save', templateId, name: nameCheck.value,
      sourceIndividualId: source.individualId,
      fields: [{ key: 'expression.preference', value }],
      excluded: INDIVIDUAL_TEMPLATE_EXCLUDED,
      revision: read.state.revision,
      notice: 'Preview only. Saving stores the listed field and its source; it never reads or copies memories, persona text, authorizations, tasks, credentials, bindings or delivery targets.',
    };
  }

  async function save(payload = {}) {
    if (payload.confirm !== true) return fail('confirm-required');
    return serialized(async () => {
      const plan = plans.get(payload.planId);
      if (!plan || plan.kind !== 'save') return fail('preview-not-found');
      if (now() > plan.expiresAtUtcMs) { plans.delete(plan.planId); return fail('preview-expired'); }
      const read = await readState();
      if (!read.ok) return read;
      if (read.state.revision !== plan.revision) { plans.delete(plan.planId); return fail('preview-stale', { currentRevision: read.state.revision }); }
      const configRead = await individuals();
      if (!configRead.ok) return configRead;
      const source = configRead.individuals.find((item) => item.individualId === plan.sourceIndividualId) ?? null;
      if (!source) { plans.delete(plan.planId); return fail('fish-not-found'); }
      if ((source.expression?.preference ?? null) !== plan.fields['expression.preference']) {
        plans.delete(plan.planId);
        return fail('preview-stale', { reason: 'source-individual-changed' });
      }
      const at = iso(now());
      const next = clone(read.state);
      const templateId = plan.templateId ?? `itpl_${randomUUID().replace(/-/g, '')}`;
      const previous = next.templates[templateId] ?? null;
      next.templates[templateId] = {
        templateId, name: plan.name,
        version: (previous?.version ?? 0) + 1,
        fields: clone(plan.fields),
        source: { individualId: source.individualId, label: source.label ?? null, snapshotAt: at },
        createdAt: previous?.createdAt ?? at, updatedAt: at,
      };
      next.revision = read.state.revision + 1;
      next.updatedAt = at;
      try { await writeState(next); } catch { return fail('individual-templates-write-failed'); }
      const readback = await readState();
      if (!readback.ok || readback.state.revision !== next.revision) return fail('individual-templates-readback-failed');
      plans.delete(plan.planId);
      return { ok: true, changed: true, template: clone(next.templates[templateId]), revision: readback.state.revision };
    });
  }

  async function applyPreview(payload = {}) {
    const read = await readState();
    if (!read.ok) return read;
    const template = read.state.templates[payload.templateId] ?? null;
    if (!template) return fail('template-not-found');
    const configRead = await individuals();
    if (!configRead.ok) return configRead;
    const target = configRead.individuals.find((item) => item.individualId === payload.targetIndividualId) ?? null;
    if (!target) return fail('fish-not-found');
    const before = target.expression?.preference ?? null;
    const after = template.fields['expression.preference'] ?? null;
    const configPlan = await configService.preview({ action: 'set-individual-expression', individualId: target.individualId, text: after });
    if (!configPlan.ok) return configPlan;
    const planId = `ita_${randomUUID().replace(/-/g, '')}`;
    const expiresAtUtcMs = now() + INDIVIDUAL_TEMPLATE_PLAN_TTL_MS;
    plans.set(planId, {
      kind: 'apply', planId, expiresAtUtcMs, templateId: template.templateId,
      templateVersion: template.version, templateName: template.name,
      targetIndividualId: target.individualId, configPlanId: configPlan.planId,
      before, after, configRevision: configPlan.revision,
    });
    return {
      ok: true, planId, expiresAtUtcMs, kind: 'apply',
      template: { templateId: template.templateId, name: template.name, version: template.version, source: template.source },
      target: { individualId: target.individualId, label: target.label ?? null },
      fields: [{ key: 'expression.preference', from: before, to: after }],
      excluded: INDIVIDUAL_TEMPLATE_EXCLUDED,
      notice: 'Preview only. Applying changes one confirmed field on the target individual; it copies no authorization, audience, memory, persona text, task, credential, binding or delivery target, and later template edits do not follow automatically.',
    };
  }

  async function apply(payload = {}) {
    if (payload.confirm !== true) return fail('confirm-required');
    return serialized(async () => {
      const plan = plans.get(payload.planId);
      if (!plan || plan.kind !== 'apply') return fail('preview-not-found');
      if (now() > plan.expiresAtUtcMs) {
        plans.delete(plan.planId);
        try { await configService.cancel({ planId: plan.configPlanId }); } catch { /* best effort */ }
        return fail('preview-expired');
      }
      const read = await readState();
      if (!read.ok) return read;
      const template = read.state.templates[plan.templateId] ?? null;
      if (!template || template.version !== plan.templateVersion) {
        plans.delete(plan.planId);
        try { await configService.cancel({ planId: plan.configPlanId }); } catch { /* best effort */ }
        return fail('preview-stale', { reason: 'template-changed' });
      }
      const configRead = await individuals();
      if (!configRead.ok) return configRead;
      const target = configRead.individuals.find((item) => item.individualId === plan.targetIndividualId) ?? null;
      if (!target) {
        plans.delete(plan.planId);
        try { await configService.cancel({ planId: plan.configPlanId }); } catch { /* best effort */ }
        return fail('fish-not-found');
      }
      const applied = await configService.apply({ planId: plan.configPlanId, confirm: true });
      if (!applied.ok) {
        plans.delete(plan.planId);
        return applied;
      }
      // Record the application only after the configuration write was verified.
      const latest = await readState();
      if (!latest.ok) return fail('individual-templates-readback-needed', { configApplied: true });
      const next = clone(latest.state);
      const at = iso(now());
      next.applications[plan.targetIndividualId] = {
        targetIndividualId: plan.targetIndividualId,
        templateId: template.templateId, templateName: template.name, templateVersion: template.version,
        appliedAt: at, field: 'expression.preference', value: plan.after,
        source: clone(template.source ?? null),
      };
      next.revision = latest.state.revision + 1;
      next.updatedAt = at;
      try { await writeState(next); } catch { return fail('individual-templates-write-failed', { configApplied: true }); }
      plans.delete(plan.planId);
      return {
        ok: true, changed: true, configApplied: true, configRevision: applied.revision,
        template: { templateId: template.templateId, name: template.name, version: template.version },
        target: { individualId: plan.targetIndividualId }, appliedField: { field: 'expression.preference', value: plan.after },
        revision: next.revision,
      };
    });
  }

  async function cancel(payload = {}) {
    const plan = plans.get(payload.planId);
    if (!plan) return { ok: true, changed: false };
    plans.delete(plan.planId);
    if (plan.configPlanId) {
      try { await configService.cancel({ planId: plan.configPlanId }); } catch { /* best effort */ }
    }
    return { ok: true, changed: true };
  }

  function dispose() { plans.clear(); }

  return { path: absolutePath, list, savePreview, save, applyPreview, apply, cancel, dispose };
}
