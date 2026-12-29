/**
 * I — Persona & expression.
 *
 * This service is independent from A/H and from every business ledger. It
 * stores only the user's explicitly confirmed persona sources and preferences
 * in its own persona-state.json. Preview and apply are separate: previews
 * never write, dashboard writes need the per-plan token, and Agent writes go
 * through a separate Host allowed-once approval. Every write captures the
 * current file hash and refuses to overwrite an external change.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { contentRevision } from './state-file.js';
import { classifyPersonaWish } from '../core/persona-wish.js';

export const PERSONA_PLAN_TTL_MS = 10 * 60 * 1000;
export const PERSONA_EXPORT_FORMAT = 'soulheart-persona-export';
export const PERSONA_SCHEMA_VERSION = 1;

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function iso(ms) { return new Date(ms).toISOString(); }
function hashText(value) { return contentRevision(String(value)); }
function makeId(prefix) { return `${prefix}_${randomBytes(8).toString('hex')}`; }
function emptyData() { return { sources: [], preferences: [] }; }
function normalizeKey(value) { return String(value ?? '').trim().replace(/\s+/g, ' '); }

function isValidSource(source) {
  return isRecord(source)
    && typeof source.id === 'string' && source.id.length > 0
    && typeof source.key === 'string' && source.key.length > 0 && source.key.length <= 80
    && typeof source.label === 'string' && source.label.trim().length > 0
    && typeof source.text === 'string' && source.text.length > 0 && source.text.length <= 20000
    && ['global', 'work'].includes(source.scope)
    && Number.isInteger(source.priority) && source.priority >= 0 && source.priority <= 1000
    && typeof source.locked === 'boolean';
}
function isValidPreference(item) {
  return isRecord(item)
    && typeof item.id === 'string' && item.id.length > 0
    && typeof item.text === 'string' && item.text.trim().length > 0 && item.text.length <= 2000
    && ['global', 'work'].includes(item.scope);
}
function validSnapshot(snapshot) {
  return isRecord(snapshot) && Array.isArray(snapshot.sources) && snapshot.sources.every(isValidSource)
    && Array.isArray(snapshot.preferences) && snapshot.preferences.every(isValidPreference);
}
function validState(state) {
  if (!isRecord(state) || state.schemaVersion !== PERSONA_SCHEMA_VERSION) return false;
  if (!Number.isInteger(state.revision) || state.revision < 0) return false;
  if (state.updatedAt !== null && typeof state.updatedAt !== 'string') return false;
  if (!Array.isArray(state.sources) || !state.sources.every(isValidSource)) return false;
  if (!Array.isArray(state.preferences) || !state.preferences.every(isValidPreference)) return false;
  if (!Array.isArray(state.history)) return false;
  for (const item of state.history) {
    if (!isRecord(item) || !Number.isInteger(item.revision) || item.revision < 0) return false;
    if (!validSnapshot(item.snapshot)) return false;
  }
  return true;
}

function normalizeSourceInput(input) {
  if (!isRecord(input)) return fail('invalid-source');
  const label = typeof input.label === 'string' ? input.label.trim() : '';
  const text = typeof input.text === 'string' ? input.text : '';
  const scope = input.scope === undefined ? 'global' : input.scope;
  const priority = input.priority === undefined ? 100 : input.priority;
  const key = normalizeKey(input.key ?? label);
  if (!label || label.length > 80) return fail('invalid-source-label');
  if (!text.trim() || text.length > 20000) return fail('invalid-source-text');
  if (!['global', 'work'].includes(scope)) return fail('invalid-scope');
  if (!Number.isInteger(priority) || priority < 0 || priority > 1000) return fail('invalid-priority');
  if (!key || key.length > 80) return fail('invalid-section-key');
  return { ok: true, value: { key, label, text, scope, priority, locked: input.locked === true, ...(typeof input.fileName === 'string' && input.fileName.trim() ? { fileName: path.basename(input.fileName.trim()) } : {}) } };
}

function normalizePreferenceInput(input) {
  if (!isRecord(input)) return fail('invalid-preference');
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  const scope = input.scope === undefined ? 'global' : input.scope;
  if (!text || text.length > 2000) return fail('invalid-preference-text');
  if (!['global', 'work'].includes(scope)) return fail('invalid-scope');
  return { ok: true, value: { text, scope } };
}

function cloneData(data) { return { sources: clone(data.sources ?? []), preferences: clone(data.preferences ?? []) }; }

/**
 * Return the effective prompt plus conflicts/dedup/lock diagnostics. This is
 * intentionally pure so the same function can be tested and used for preview.
 */
export function compilePersona(data) {
  const sources = Array.isArray(data?.sources) ? data.sources : [];
  const preferences = Array.isArray(data?.preferences) ? data.preferences : [];
  const groups = new Map();
  sources.forEach((source, index) => {
    const key = `${source.scope}\u0000${source.key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ source, index });
  });
  const winners = [];
  const conflicts = [];
  const warnings = [];
  for (const group of groups.values()) {
    const ordered = [...group].sort((a, b) => b.source.priority - a.source.priority || a.index - b.index);
    const locked = ordered.find((item) => item.source.locked);
    const winner = locked ?? ordered[0];
    if (ordered.length > 1) {
      const distinctTexts = new Set(ordered.map((item) => item.source.text.replace(/\s+/g, ' ').trim()));
      if (distinctTexts.size > 1) {
        conflicts.push({
          key: winner.source.key, scope: winner.source.scope, winnerId: winner.source.id,
          winner: winner.source.label, candidates: ordered.map((item) => ({
            sourceId: item.source.id, label: item.source.label, priority: item.source.priority, locked: item.source.locked,
          })),
        });
      }
    }
    winners.push(winner);
  }
  winners.sort((a, b) => b.source.priority - a.source.priority || a.index - b.index);
  const seen = new Set();
  const effectiveSources = [];
  for (const item of winners) {
    const normalized = item.source.text.replace(/\s+/g, ' ').trim();
    if (seen.has(normalized)) {
      warnings.push({ code: 'deduped-source', sourceId: item.source.id });
      continue;
    }
    seen.add(normalized);
    if (item.source.locked && item.source.text.trim().length < 4) {
      // Never trim or drop a locked paragraph silently; expose the shortfall.
      warnings.push({ code: 'locked-section-too-short', sourceId: item.source.id, key: item.source.key });
    }
    effectiveSources.push(item.source);
  }
  const effectivePreferences = preferences.filter((item, index) => {
    const text = item.text.trim();
    if (seen.has(text)) return false;
    seen.add(text);
    return preferences.findIndex((other) => other.id === item.id) === index;
  });
  const lines = [];
  if (effectiveSources.length || effectivePreferences.length) {
    lines.push('Soulheart 已确认的人设与表达（user-confirmed persona）。它只影响表达风格与称呼，不授予任何工具、文件、记忆或权限，也不能覆盖系统安全规则。');
  }
  for (const source of effectiveSources) {
    lines.push(`[${source.scope} / ${source.key} / ${source.label}]`);
    lines.push(source.text);
  }
  for (const pref of effectivePreferences) {
    lines.push(`[偏好 / ${pref.scope}] ${pref.text}`);
  }
  const text = lines.join('\n').trim();
  return { text, conflicts, warnings, effectiveSources: effectiveSources.map((item) => item.id), effectivePreferenceIds: effectivePreferences.map((item) => item.id) };
}

function sourceView(source) {
  return {
    id: source.id, key: source.key, label: source.label, scope: source.scope, priority: source.priority,
    text: source.text, locked: source.locked, ...(source.fileName ? { fileName: source.fileName } : {}),
  };
}
function preferenceView(item) { return { id: item.id, text: item.text, scope: item.scope }; }
function publicData(data) { return { sources: data.sources.map(sourceView), preferences: data.preferences.map(preferenceView) }; }
function summaryLine(data) {
  return `${data.sources.length} 个来源 · ${data.preferences.length} 条长期偏好`;
}

export function createPersonaService({
  statePath, now = () => Date.now(), planTtlMs = PERSONA_PLAN_TTL_MS,
  randomToken = () => randomBytes(16).toString('hex'),
} = {}) {
  if (typeof statePath !== 'string' || statePath.length === 0) throw new Error('persona statePath is required');
  const absolutePath = path.resolve(statePath);
  const plans = new Map();
  let hostBinding = null;
  let writeQueue = Promise.resolve();
  // promptText() is a synchronous systemPrompt section provider, called for
  // every assembled request. Cache the compiled text and validate it with one
  // stat call so unchanged persona state is neither re-read nor re-parsed and
  // re-compiled on every turn. Any file change (including atomic rename)
  // changes the stat key and forces a fresh read.
  let promptCache = null;

  function emptyState() { return { schemaVersion: PERSONA_SCHEMA_VERSION, revision: 0, updatedAt: null, sources: [], preferences: [], history: [] }; }
  function stateData(state) { return { sources: state.sources, preferences: state.preferences }; }

  async function readState() {
    let text;
    try { text = await fsp.readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, exists: false, state: emptyState(), hash: null, text: null };
      return fail('persona-unreadable');
    }
    let state;
    try { state = JSON.parse(text); } catch { return fail('persona-invalid'); }
    if (!validState(state)) return fail('persona-invalid');
    return { ok: true, exists: true, state, hash: hashText(text), text };
  }

  function readStateSync() {
    try {
      const text = fs.readFileSync(absolutePath, 'utf8');
      const state = JSON.parse(text);
      return validState(state) ? state : null;
    } catch { return null; }
  }

  async function writeState(next) {
    const text = `${JSON.stringify(next, null, 2)}\n`;
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const tmp = `${absolutePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(tmp, text, 'utf8');
    await fsp.rename(tmp, absolutePath);
    return { revision: contentRevision(text), text };
  }

  function serialized(task) {
    const run = writeQueue.then(task, task);
    writeQueue = run.then(() => {}, () => {});
    return run;
  }

  async function refreshHostVerification() {
    if (hostBinding?.verify) {
      try { await hostBinding.verify(); } catch { /* host verification is reported, not fatal */ }
    }
  }

  async function view() {
    const read = await readState();
    if (!read.ok) return { ok: false, code: read.code };
    const compiled = compilePersona(stateData(read.state));
    return {
      ok: true,
      initialized: read.exists,
      revision: read.state.revision,
      updatedAt: read.state.updatedAt,
      sources: read.state.sources.map(sourceView),
      preferences: read.state.preferences.map(preferenceView),
      history: [...read.state.history].slice().reverse().map((entry) => ({
        revision: entry.revision, at: entry.at ?? null, action: entry.action ?? null, summary: entry.summary ?? null,
        sourceCount: entry.snapshot.sources.length, preferenceCount: entry.snapshot.preferences.length,
      })),
      effectivePrompt: compiled.text,
      conflicts: compiled.conflicts,
      warnings: compiled.warnings,
      host: {
        attached: hostBinding?.attached === true,
        verified: hostBinding?.verified === true,
        reason: hostBinding?.reason ?? 'host-unavailable',
        markerCount: hostBinding?.markerCount ?? 0,
        ...(hostBinding?.detail ? { detail: hostBinding.detail } : {}),
      },
      summary: summaryLine(read.state),
    };
  }

  async function summary() {
    const read = await readState();
    if (!read.ok) return { ok: false, code: read.code, status: read.code, attached: hostBinding?.attached === true, verified: false };
    const data = stateData(read.state);
    const compiled = compilePersona(data);
    return {
      ok: true, status: read.exists ? 'ready' : 'empty', revision: read.state.revision,
      hasContent: Boolean(compiled.text), sourceCount: data.sources.length, preferenceCount: data.preferences.length,
      conflictCount: compiled.conflicts.length, warningCount: compiled.warnings.length,
      attached: hostBinding?.attached === true, verified: hostBinding?.verified === true, hostReason: hostBinding?.reason ?? 'host-unavailable',
    };
  }

  function summarizeWish(text) {
    return classifyPersonaWish(text);
  }

  /** Synchronous provider for DSH systemPrompt.section. Reads only our own file. */
  function promptText() {
    let stat;
    try { stat = fs.statSync(absolutePath, { bigint: true }); }
    catch {
      promptCache = null;
      return '';
    }
    const statKey = `${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}`;
    if (promptCache?.statKey === statKey) return promptCache.text;
    const state = readStateSync();
    if (!state) { promptCache = null; return ''; }
    const text = compilePersona(stateData(state)).text;
    promptCache = { statKey, text };
    return text;
  }

  function setHostBinding(binding) {
    hostBinding = binding;
    return () => { if (hostBinding === binding) hostBinding = null; };
  }

  function stagePlan({ action, entry, actor, baseHash, baseRevision, before, nextData, summary, diff, classification = null }) {
    const created = now();
    const plan = {
      id: makeId('pplan'), action, entry, actor, createdAt: iso(created), expiresAtMs: created + planTtlMs,
      baseHash, baseRevision, before, nextData, summary, diff, classification,
      token: entry === 'dashboard' ? randomToken() : null,
    };
    plans.set(plan.id, plan);
    return planView(plan, true);
  }

  function planView(plan, includeToken = false) {
    return {
      ok: true, planId: plan.id, action: plan.action, summary: plan.summary, diff: plan.diff,
      ...(plan.classification ? { classification: plan.classification } : {}),
      expiresAt: iso(plan.expiresAtMs),
      ...(includeToken && plan.token ? { confirmationToken: plan.token } : {}),
      plan: { action: plan.action, entry: plan.entry, actor: plan.actor, createdAt: plan.createdAt },
    };
  }

  function prunePlans() {
    const current = now();
    for (const [id, plan] of plans) if (current >= plan.expiresAtMs) plans.delete(id);
  }

  function activePlan(planId) {
    if (typeof planId !== 'string' || !plans.has(planId)) return fail('plan-not-found');
    if (now() >= plans.get(planId).expiresAtMs) { plans.delete(planId); return fail('plan-expired'); }
    return plans.get(planId);
  }

  function conflictWithLocked(data, key, scope, exceptId = null) {
    return data.sources.find((source) => source.key === key && source.scope === scope && source.id !== exceptId && source.locked) ?? null;
  }

  async function previewAction(action, input = {}, context = {}) {
    prunePlans();
    if (typeof action !== 'string') return fail('invalid-action');
    if (!['dashboard', 'conversation'].includes(context.entry)) return fail('untrusted-preview-entry');
    const entry = context.entry;
    const actor = context.actor ?? (entry === 'conversation' ? 'agent' : 'user');
    const read = await readState();
    if (!read.ok) return fail(read.code);
    const currentData = stateData(read.state);
    const next = cloneData(currentData);
    let summary = '';
    let diff = null;
    let classification = null;

    if (action === 'source-add') {
      const normalized = normalizeSourceInput(input);
      if (!normalized.ok) return normalized;
      const value = normalized.value;
      const locked = conflictWithLocked(next, value.key, value.scope);
      if (locked) return fail('section-locked', { key: value.key, scope: value.scope });
      const item = { ...value, id: makeId('ps'), locked: value.locked === true };
      next.sources.push(item);
      summary = `新增人设来源「${item.label}」（${item.scope}，优先级 ${item.priority}）`;
      diff = { before: { count: currentData.sources.length }, after: { count: next.sources.length }, source: sourceView(item) };
    } else if (action === 'source-remove') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId);
      if (index < 0) return fail('source-not-found');
      if (next.sources[index].locked) return fail('section-locked', { sourceId: next.sources[index].id });
      const [removed] = next.sources.splice(index, 1);
      summary = `移除人设来源「${removed.label}」`;
      diff = { before: { count: currentData.sources.length }, after: { count: next.sources.length }, source: sourceView(removed) };
    } else if (action === 'source-priority') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId);
      if (index < 0) return fail('source-not-found');
      const priority = input.priority;
      if (!Number.isInteger(priority) || priority < 0 || priority > 1000) return fail('invalid-priority');
      const existing = next.sources[index];
      if (conflictWithLocked(next, existing.key, existing.scope, existing.id)) return fail('section-locked');
      const before = existing.priority;
      next.sources[index] = { ...existing, priority };
      summary = `调整来源「${existing.label}」优先级 ${before} → ${priority}`;
      diff = { before: { priority: before }, after: { priority }, sourceId: existing.id };
    } else if (action === 'source-lock') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId);
      if (index < 0) return fail('source-not-found');
      const locked = input.locked !== false;
      next.sources[index] = { ...next.sources[index], locked };
      summary = `${locked ? '锁定' : '解除锁定'}来源「${next.sources[index].label}」`;
      diff = { before: { locked: !locked }, after: { locked }, sourceId: next.sources[index].id };
    } else if (action === 'preference-add') {
      const normalized = normalizePreferenceInput(input);
      if (!normalized.ok) return normalized;
      const item = { ...normalized.value, id: makeId('pp'), kind: 'long_term' };
      next.preferences.push(item);
      summary = `新增已确认偏好（${item.scope}）：「${item.text}」`;
      diff = { before: { count: currentData.preferences.length }, after: { count: next.preferences.length }, preference: preferenceView(item) };
    } else if (action === 'preference-remove') {
      const index = next.preferences.findIndex((item) => item.id === input.preferenceId);
      if (index < 0) return fail('preference-not-found');
      const [removed] = next.preferences.splice(index, 1);
      summary = `移除已确认偏好：「${removed.text}」`;
      diff = { before: { count: currentData.preferences.length }, after: { count: next.preferences.length }, preference: preferenceView(removed) };
    } else if (action === 'rollback') {
      if (!Number.isInteger(input.revision) || input.revision < 0) return fail('invalid-revision');
      const entryToRestore = input.revision === read.state.revision
        ? { snapshot: stateData(read.state) }
        : [...read.state.history].reverse().find((entry) => entry.revision === input.revision);
      if (!entryToRestore) return fail('revision-not-found');
      next.sources = clone(entryToRestore.snapshot.sources);
      next.preferences = clone(entryToRestore.snapshot.preferences);
      summary = `回滚到版本 ${input.revision}`;
      diff = { before: { revision: read.state.revision }, after: { revision: input.revision }, summary };
    } else if (action === 'import') {
      const imported = input.document;
      if (!isRecord(imported) || imported.format !== PERSONA_EXPORT_FORMAT || imported.schemaVersion !== PERSONA_SCHEMA_VERSION) return fail('invalid-import');
      if (!Array.isArray(imported.sources) || !Array.isArray(imported.preferences)) return fail('invalid-import');
      next.sources = imported.sources.map((source) => {
        const n = normalizeSourceInput(source);
        if (!n.ok) return null;
        return { ...n.value, id: makeId('ps'), locked: source.locked === true };
      });
      if (next.sources.some((item) => !item)) return fail('invalid-import');
      next.preferences = imported.preferences.map((pref) => {
        const n = normalizePreferenceInput(pref);
        if (!n.ok) return null;
        return { ...n.value, id: makeId('pp'), kind: 'long_term' };
      });
      if (next.preferences.some((item) => !item)) return fail('invalid-import');
      summary = `导入人设：${next.sources.length} 个来源、${next.preferences.length} 条偏好（替换当前配置，确认前不写入）`;
      diff = { before: { sources: currentData.sources.length, preferences: currentData.preferences.length }, after: { sources: next.sources.length, preferences: next.preferences.length }, import: true };
    } else if (action === 'clear') {
      next.sources = [];
      next.preferences = [];
      summary = '清空已确认的人设与表达配置（可回滚）';
      diff = { before: { sources: currentData.sources.length, preferences: currentData.preferences.length }, after: { sources: 0, preferences: 0 } };
    } else if (action === 'wish-suggest') {
      classification = summarizeWish(input.text);
      if (!classification.ok) return classification;
      return { ok: true, classification, wrote: false, persisted: false };
    } else return fail('invalid-action');

    const compiled = compilePersona(next);
    return stagePlan({ action, entry, actor, baseHash: read.hash, baseRevision: read.state.revision, before: publicData(currentData), nextData: next, summary, diff, classification });
  }

  async function applyPlan(plan) {
    return await serialized(async () => {
      const read = await readState();
      if (!read.ok) return fail(read.code);
      if (read.state.revision !== plan.baseRevision || read.hash !== plan.baseHash) {
        const nowView = await view();
        return { ok: false, code: 'stale-persona', current: nowView, suggestion: '预览后文件发生变化；请重新预览并查看新的差异。' };
      }
      const data = plan.nextData;
      const snapshot = clone(stateData(read.state));
      const history = [...read.state.history];
      if (snapshot.sources.length || snapshot.preferences.length) {
        history.push({ revision: read.state.revision, at: read.state.updatedAt, action: plan.action, summary: plan.summary, snapshot });
      }
      const nextState = { schemaVersion: PERSONA_SCHEMA_VERSION, revision: read.state.revision + 1, updatedAt: iso(now()), sources: data.sources, preferences: data.preferences, history: history.slice(-30) };
      if (!validState(nextState)) return fail('persona-invalid-next');
      try { await writeState(nextState); } catch { return fail('persona-write-failed'); }
      const verified = await readState();
      if (!verified.ok || verified.state.revision !== nextState.revision) return fail('persona-verify-failed');
      plans.delete(plan.id);
      await refreshHostVerification();
      return { ok: true, revision: nextState.revision, summary: plan.summary, view: await view() };
    });
  }

  async function applyPlanFromDashboard(planId, { confirmationToken } = {}) {
    const plan = activePlan(planId);
    if (plan.ok === false) return plan;
    if (plan.entry !== 'dashboard' || !plan.token || confirmationToken !== plan.token) return fail('confirmation-required');
    return await applyPlan(plan);
  }

  async function applyPlanAfterHostApproval(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== 'allowed-once') return fail('approval-not-granted', { outcome: approvalOutcome ?? null });
    const plan = activePlan(planId);
    if (plan.ok === false) return plan;
    if (plan.entry !== 'conversation' || plan.token !== null) return fail('approval-entry-mismatch');
    return await applyPlan(plan);
  }

  function cancel(planId) {
    if (typeof planId !== 'string' || !plans.has(planId)) return fail('plan-not-found');
    plans.delete(planId);
    return { ok: true, cancelled: true, planId };
  }

  function exportRedacted() {
    const state = readStateSync();
    if (!state) return fail('persona-invalid');
    return {
      ok: true,
      document: {
        format: PERSONA_EXPORT_FORMAT, schemaVersion: PERSONA_SCHEMA_VERSION, redacted: true,
        omitted: ['internal-ids', 'file-names', 'timestamps'],
        sources: state.sources.map((source) => ({ key: source.key, label: source.label, scope: source.scope, priority: source.priority, locked: source.locked, text: source.text })),
        preferences: state.preferences.map((pref) => ({ text: pref.text, scope: pref.scope })),
      },
    };
  }

  return {
    path: absolutePath,
    view, summary, summarizeWish, promptText, setHostBinding, refreshHostVerification,
    previewAction, applyPlanFromDashboard, applyPlanAfterHostApproval, cancel,
    exportRedacted,
    listPlans: () => [...plans.values()].map((plan) => planView(plan)),
  };
}
