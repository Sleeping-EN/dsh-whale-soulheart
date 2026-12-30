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
export const PERSONA_HISTORY_LIMIT = 30;

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function iso(ms) { return new Date(ms).toISOString(); }
function hashText(value) { return contentRevision(String(value)); }
function makeId(prefix) { return `${prefix}_${randomBytes(8).toString('hex')}`; }
function emptyData() { return { sources: [], preferences: [] }; }
function normalizeKey(value) { return String(value ?? '').trim().replace(/\s+/g, ' '); }
function ownerIdOf(value) {
  if (isRecord(value)) value = value.ownerId ?? value.individualId;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function entryOwner(entry) { return ownerIdOf(entry?.ownerId ?? null); }
function ownedBy(entry, ownerId) { return entryOwner(entry) === ownerIdOf(ownerId); }

function isValidSource(source) {
  return isRecord(source)
    && typeof source.id === 'string' && source.id.length > 0
    && typeof source.key === 'string' && source.key.length > 0 && source.key.length <= 80
    && typeof source.label === 'string' && source.label.trim().length > 0
    && typeof source.text === 'string' && source.text.length > 0 && source.text.length <= 20000
    && ['global', 'work'].includes(source.scope)
    && Number.isInteger(source.priority) && source.priority >= 0 && source.priority <= 1000
    && typeof source.locked === 'boolean'
    && (source.ownerId === undefined || source.ownerId === null || (typeof source.ownerId === 'string' && source.ownerId.length > 0));
}
function isValidPreference(item) {
  return isRecord(item)
    && typeof item.id === 'string' && item.id.length > 0
    && typeof item.text === 'string' && item.text.trim().length > 0 && item.text.length <= 2000
    && ['global', 'work'].includes(item.scope)
    && (item.ownerId === undefined || item.ownerId === null || (typeof item.ownerId === 'string' && item.ownerId.length > 0));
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

function normalizeSourceInput(input, ownerId = null) {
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
  return { ok: true, value: { key, label, text, scope, priority, locked: input.locked === true, ownerId: ownerIdOf(ownerId), ...(typeof input.fileName === 'string' && input.fileName.trim() ? { fileName: path.basename(input.fileName.trim()) } : {}) } };
}

function normalizePreferenceInput(input, ownerId = null) {
  if (!isRecord(input)) return fail('invalid-preference');
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  const scope = input.scope === undefined ? 'global' : input.scope;
  if (!text || text.length > 2000) return fail('invalid-preference-text');
  if (!['global', 'work'].includes(scope)) return fail('invalid-scope');
  return { ok: true, value: { text, scope, ownerId: ownerIdOf(ownerId) } };
}

function cloneData(data) { return { sources: clone(data.sources ?? []), preferences: clone(data.preferences ?? []) }; }

/**
 * Return the effective prompt plus conflicts/dedup/lock diagnostics. This is
 * intentionally pure so the same function can be tested and used for preview.
 */
export function compilePersona(data, { ownerId = null } = {}) {
  const owner = ownerIdOf(ownerId);
  const sources = (Array.isArray(data?.sources) ? data.sources : []).filter((entry) => ownedBy(entry, owner));
  const preferences = (Array.isArray(data?.preferences) ? data.preferences : []).filter((entry) => ownedBy(entry, owner));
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
    text: source.text, locked: source.locked, ownerId: entryOwner(source),
    ...(source.fileName ? { fileName: source.fileName } : {}),
  };
}
function preferenceView(item) { return { id: item.id, text: item.text, scope: item.scope, ownerId: entryOwner(item) }; }
function ownerData(data, ownerId) {
  const owner = ownerIdOf(ownerId);
  return {
    sources: (data.sources ?? []).filter((entry) => ownedBy(entry, owner)),
    preferences: (data.preferences ?? []).filter((entry) => ownedBy(entry, owner)),
  };
}
function replaceOwnerData(target, snapshot, ownerId) {
  const owner = ownerIdOf(ownerId);
  const keep = (entry) => !ownedBy(entry, owner);
  target.sources = (target.sources ?? []).filter(keep).concat((snapshot.sources ?? []).filter((entry) => ownedBy(entry, owner)));
  target.preferences = (target.preferences ?? []).filter(keep).concat((snapshot.preferences ?? []).filter((entry) => ownedBy(entry, owner)));
}
function stateDataOf(state) { return { sources: state?.sources ?? [], preferences: state?.preferences ?? [] }; }
function explicitHistoryOwners(state, kind, itemId) {
  const owners = new Set();
  const data = stateDataOf(state);
  for (const item of (kind === 'sources' ? data.sources : data.preferences)) {
    if (item.id !== itemId) continue;
    const owner = entryOwner(item);
    if (owner) owners.add(owner);
  }
  for (const entry of state.history ?? []) {
    const items = kind === 'sources' ? (entry.snapshot?.sources ?? []) : (entry.snapshot?.preferences ?? []);
    for (const item of items) {
      if (item?.id !== itemId) continue;
      const owner = entryOwner(item);
      if (owner) owners.add(owner);
    }
  }
  return owners;
}
function classifyHistoryItem(state, ownerId, kind, item) {
  const owner = ownerIdOf(ownerId);
  const explicit = entryOwner(item);
  if (explicit) return explicit === owner ? 'owned' : 'other';
  const data = stateDataOf(state);
  const current = (kind === 'sources' ? data.sources : data.preferences).find((entry) => entry.id === item.id);
  if (current) {
    const currentOwner = entryOwner(current);
    if (currentOwner === owner) return 'owned';
    if (currentOwner === null) return 'ambiguous-unassigned';
    return 'other';
  }
  const owners = explicitHistoryOwners(state, kind, item.id);
  if (owners.size === 0) return 'legacy-owned';
  if (owners.size === 1 && owners.has(owner)) return 'owned';
  return 'ambiguous-owner';
}
function ownerHistorySnapshot(state, ownerId, snapshot) {
  const owner = ownerIdOf(ownerId);
  const ambiguousSources = [];
  const ambiguousPreferences = [];
  let legacySources = 0;
  let legacyPreferences = 0;
  const take = (kind, items) => {
    const out = [];
    for (const item of Array.isArray(items) ? items : []) {
      const attribution = classifyHistoryItem(state, owner, kind, item);
      if (attribution === 'owned' || attribution === 'legacy-owned') {
        const copy = clone(item);
        if (!entryOwner(copy)) copy.ownerId = owner;
        if (attribution === 'legacy-owned') {
          if (kind === 'sources') legacySources += 1; else legacyPreferences += 1;
        }
        out.push(copy);
      } else if (attribution === 'ambiguous-unassigned' || attribution === 'ambiguous-owner') {
        if (kind === 'sources') ambiguousSources.push(item.id); else ambiguousPreferences.push(item.id);
      }
    }
    return out;
  };
  return {
    sources: take('sources', snapshot?.sources), preferences: take('preferences', snapshot?.preferences),
    ambiguousSources, ambiguousPreferences, legacySources, legacyPreferences,
  };
}
function normalizeSnapshotOwnership(referenceState, ownerId, snapshot) {
  const owner = ownerIdOf(ownerId);
  let changed = false;
  const normalize = (kind, items) => (Array.isArray(items) ? items : []).map((item) => {
    if (entryOwner(item) !== null) return item;
    const attribution = classifyHistoryItem(referenceState, owner, kind, item);
    if (attribution !== 'owned' && attribution !== 'legacy-owned') return item;
    changed = true;
    return { ...item, ownerId: owner };
  });
  return {
    snapshot: { ...snapshot, sources: normalize('sources', snapshot?.sources), preferences: normalize('preferences', snapshot?.preferences) },
    changed,
  };
}
function normalizeOwnedHistory(referenceState, history, ownerId) {
  const owner = ownerIdOf(ownerId);
  let changed = false;
  const next = (history ?? []).map((entry) => {
    if (ownerIdOf(entry.ownerId ?? null) !== owner) return entry;
    const normalized = normalizeSnapshotOwnership(referenceState, owner, entry.snapshot);
    if (!normalized.changed) return entry;
    changed = true;
    return { ...entry, snapshot: normalized.snapshot };
  });
  return { history: next, changed };
}
function publicData(data, ownerId = null) {
  const owned = ownerData(data, ownerId);
  return { sources: owned.sources.map(sourceView), preferences: owned.preferences.map(preferenceView) };
}
function summaryLine(data, ownerId = null) {
  const owned = ownerData(data, ownerId);
  return `${owned.sources.length} 个来源 · ${owned.preferences.length} 条长期偏好`;
}

export function createPersonaService({
  statePath, now = () => Date.now(), planTtlMs = PERSONA_PLAN_TTL_MS,
  randomToken = () => randomBytes(16).toString('hex'),
  verifyOwner = null, bindingScope = null,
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
  let promptCache = new Map();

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

  async function writeOwnershipBackup(rawText, meta = {}) {
    if (typeof rawText !== 'string' || rawText.length === 0) return { ok: true, skipped: true, meta: null };
    try {
      const dir = path.join(path.dirname(absolutePath), 'ownership-backups');
      await fsp.mkdir(dir, { recursive: true });
      const name = `${path.basename(absolutePath, '.json')}-pre-ownership-${now()}-${randomBytes(4).toString('hex')}.json`;
      await fsp.writeFile(path.join(dir, name), rawText, 'utf8');
      return {
        ok: true,
        meta: {
          file: `ownership-backups/${name}`, at: iso(now()),
          action: typeof meta.action === 'string' ? meta.action : null,
          ownerId: ownerIdOf(meta.ownerId ?? null), fromRevision: Number.isInteger(meta.fromRevision) ? meta.fromRevision : null,
        },
      };
    } catch { return { ok: false, code: 'persona-backup-failed' }; }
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

  async function readBindingScope(ownerId, target = null) {
    if (typeof bindingScope !== 'function') return { ok: true, scope: null };
    const owner = ownerIdOf(ownerId);
    if (!owner) return { ok: true, scope: null };
    try {
      const value = await bindingScope(owner, target ?? null);
      if (!value || value.ok !== true) return fail(value?.code ?? 'owner-scope-unavailable');
      return { ok: true, scope: isRecord(value.scope) ? value.scope : value };
    } catch { return fail('owner-scope-failed'); }
  }

  async function view(ownerArg = null) {
    const ownerId = ownerIdOf(ownerArg);
    const read = await readState();
    if (!read.ok) return { ok: false, code: read.code };
    const allData = stateData(read.state);
    const data = ownerData(allData, ownerId);
    const compiled = compilePersona(allData, { ownerId });
    const unassignedSources = allData.sources.filter((source) => entryOwner(source) === null).length;
    const unassignedPreferences = allData.preferences.filter((pref) => entryOwner(pref) === null).length;
    const scopeRead = await readBindingScope(ownerId, null);
    return {
      ok: true,
      ownerId,
      ownership: ownerId ? 'individual' : 'unassigned',
      initialized: read.exists,
      revision: read.state.revision,
      updatedAt: read.state.updatedAt,
      sources: data.sources.map(sourceView),
      preferences: data.preferences.map(preferenceView),
      history: [...read.state.history].filter((entry) => ownerIdOf(entry.ownerId ?? null) === ownerId).slice().reverse().map((entry) => {
        const snapshot = ownerHistorySnapshot(read.state, ownerId, entry.snapshot);
        return {
          revision: entry.revision, at: entry.at ?? null, action: entry.action ?? null, summary: entry.summary ?? null,
          sourceCount: snapshot.sources.length,
          preferenceCount: snapshot.preferences.length,
          ...(snapshot.ambiguousSources.length || snapshot.ambiguousPreferences.length ? {
            restoreBlocked: true,
            ambiguousSourceCount: snapshot.ambiguousSources.length,
            ambiguousPreferenceCount: snapshot.ambiguousPreferences.length,
          } : {}),
          ...(snapshot.legacySources || snapshot.legacyPreferences ? { legacyOwnershipInferred: true } : {}),
        };
      }),
      effectivePrompt: compiled.text,
      conflicts: compiled.conflicts,
      warnings: compiled.warnings,
      promptAvailable: Boolean(ownerId && compiled.text),
      migration: {
        unassignedSources, unassignedPreferences,
        needsAssignment: ownerId ? (unassignedSources + unassignedPreferences) > 0 : false,
        note: {
          zh: '旧 global/work 来源现在按归属对象隔离；未归属来源不会注入任何鱼。先预览并确认归属，才能在当前个体生效。',
          en: 'Legacy global/work sources are now isolated by owner; unassigned sources are never injected into any individual. Preview and confirm an owner before they take effect for this individual.',
        },
        downgradeWarning: {
          zh: '旧版可能忽略归属字段并重新把这些来源按安装级挂接；降级前请暂停并备份。',
          en: 'Older versions may ignore the owner field and attach these sources installation-wide again; pause and back up before downgrading.',
        },
      },
      host: {
        attached: hostBinding?.attached === true,
        verified: hostBinding?.verified === true,
        registered: hostBinding?.registered === true,
        unboundNoInjection: hostBinding?.unboundNoInjection === true,
        contextAware: hostBinding?.contextAware === true,
        reason: hostBinding?.reason ?? 'host-unavailable',
        markerCount: hostBinding?.markerCount ?? 0,
        ...(hostBinding?.detail ? { detail: hostBinding.detail } : {}),
      },
      summary: summaryLine(allData, ownerId),
      scope: scopeRead.ok ? scopeRead.scope : null,
      ...(scopeRead.ok ? {} : { scopeError: scopeRead.code }),
    };
  }

  async function summary(ownerArg = null) {
    const ownerId = ownerIdOf(ownerArg);
    const read = await readState();
    if (!read.ok) return { ok: false, code: read.code, status: read.code, attached: hostBinding?.attached === true, verified: false };
    const allData = stateData(read.state);
    const data = ownerData(allData, ownerId);
    const compiled = compilePersona(allData, { ownerId });
    return {
      ok: true, ownerId, ownership: ownerId ? 'individual' : 'unassigned',
      status: read.exists ? (ownerId ? (compiled.text ? 'ready' : 'empty-owner') : 'unassigned') : 'empty', revision: read.state.revision,
      hasContent: Boolean(compiled.text), sourceCount: data.sources.length, preferenceCount: data.preferences.length,
      conflictCount: compiled.conflicts.length, warningCount: compiled.warnings.length,
      attached: hostBinding?.attached === true, verified: hostBinding?.verified === true, hostReason: hostBinding?.reason ?? 'host-unavailable',
    };
  }

  function summarizeWish(text) {
    return classifyPersonaWish(text);
  }

  /** Synchronous provider for DSH systemPrompt.section. Reads only our own file. */
  function promptText(ownerArg = null) {
    const ownerId = ownerIdOf(ownerArg);
    if (!ownerId) return '';
    let stat;
    try { stat = fs.statSync(absolutePath, { bigint: true }); }
    catch {
      promptCache.clear();
      return '';
    }
    const statKey = `${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}`;
    if (promptCache.size > 128) promptCache.clear();
    const cached = promptCache.get(ownerId);
    if (cached?.statKey === statKey) return cached.text;
    const state = readStateSync();
    if (!state) { promptCache.clear(); return ''; }
    const text = compilePersona(stateData(state), { ownerId }).text;
    promptCache.set(ownerId, { statKey, text });
    return text;
  }

  function setHostBinding(binding) {
    hostBinding = binding;
    return () => { if (hostBinding === binding) hostBinding = null; };
  }

  function stagePlan({ action, entry, actor, ownerId = null, target = null, scope = null, baseHash, baseRevision, before, nextData, summary, diff, classification = null }) {
    const owner = ownerIdOf(ownerId);
    const created = now();
    const plan = {
      id: makeId('pplan'), action, entry, actor, createdAt: iso(created), expiresAtMs: created + planTtlMs,
      baseHash, baseRevision, before, nextData, summary, diff, classification,
      ownerId: owner, target: target && typeof target === 'object' ? clone(target) : null,
      scope: scope && typeof scope === 'object' ? clone(scope) : null,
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
      ownerId: plan.ownerId,
      target: plan.target,
      scope: plan.scope,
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

  function conflictWithLocked(data, key, scope, exceptId = null, ownerId = null) {
    return data.sources.find((source) => ownedBy(source, ownerId) && source.key === key && source.scope === scope && source.id !== exceptId && source.locked) ?? null;
  }

  function normalizedTarget(value) {
    if (!isRecord(value)) return null;
    const target = {};
    for (const key of ['individualId', 'workspaceId', 'sessionId', 'channelKey', 'channelId', 'directoryRevision', 'channelRevision']) {
      if (value[key] !== undefined && value[key] !== null) target[key] = value[key];
    }
    return Object.keys(target).length > 0 ? target : null;
  }

  function sameTarget(left, right) {
    return JSON.stringify(normalizedTarget(left)) === JSON.stringify(normalizedTarget(right));
  }

  async function verifyOwnerTarget(ownerId, target) {
    const owner = ownerIdOf(ownerId);
    if (!owner) return { ok: true };
    if (typeof verifyOwner !== 'function') return { ok: true };
    try {
      const checked = await verifyOwner(owner, target ?? null);
      if (!checked || checked.ok !== true) return { ok: false, code: checked?.code ?? 'owner-target-invalid' };
    } catch { return { ok: false, code: 'owner-target-check-failed' }; }
    return { ok: true };
  }

  function contextOwner(context = {}) {
    return ownerIdOf(context?.ownerId ?? null);
  }

  async function previewAction(action, input = {}, context = {}) {
    prunePlans();
    if (typeof action !== 'string') return fail('invalid-action');
    if (!['dashboard', 'conversation'].includes(context.entry)) return fail('untrusted-preview-entry');
    const entry = context.entry;
    const actor = context.actor ?? (entry === 'conversation' ? 'agent' : 'user');
    const ownerId = contextOwner(context);
    const target = normalizedTarget(context.target);
    const ownerCheck = await verifyOwnerTarget(ownerId, target);
    if (!ownerCheck.ok) return ownerCheck;
    const read = await readState();
    if (!read.ok) return fail(read.code);
    const currentAll = stateData(read.state);
    const currentData = ownerData(currentAll, ownerId);
    const next = cloneData(currentAll);
    let summary = '';
    let diff = null;
    let classification = null;

    if (action === 'source-add') {
      const normalized = normalizeSourceInput(input, ownerId);
      if (!normalized.ok) return normalized;
      const value = normalized.value;
      const locked = conflictWithLocked(next, value.key, value.scope, null, ownerId);
      if (locked) return fail('section-locked', { key: value.key, scope: value.scope });
      const item = { ...value, id: makeId('ps'), locked: value.locked === true };
      next.sources.push(item);
      summary = `新增人设来源「${item.label}」（${item.scope}，优先级 ${item.priority}）`;
      diff = { before: { count: currentData.sources.length }, after: { count: ownerData(next, ownerId).sources.length }, source: sourceView(item) };
    } else if (action === 'source-remove') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId && ownedBy(source, ownerId));
      if (index < 0) return fail('source-not-found');
      if (next.sources[index].locked) return fail('section-locked', { sourceId: next.sources[index].id });
      const [removed] = next.sources.splice(index, 1);
      summary = `移除人设来源「${removed.label}」`;
      diff = { before: { count: currentData.sources.length }, after: { count: ownerData(next, ownerId).sources.length }, source: sourceView(removed) };
    } else if (action === 'source-priority') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId && ownedBy(source, ownerId));
      if (index < 0) return fail('source-not-found');
      const priority = input.priority;
      if (!Number.isInteger(priority) || priority < 0 || priority > 1000) return fail('invalid-priority');
      const existing = next.sources[index];
      if (conflictWithLocked(next, existing.key, existing.scope, existing.id, ownerId)) return fail('section-locked');
      const before = existing.priority;
      next.sources[index] = { ...existing, priority };
      summary = `调整来源「${existing.label}」优先级 ${before} → ${priority}`;
      diff = { before: { priority: before }, after: { priority }, sourceId: existing.id };
    } else if (action === 'source-lock') {
      const index = next.sources.findIndex((source) => source.id === input.sourceId && ownedBy(source, ownerId));
      if (index < 0) return fail('source-not-found');
      const locked = input.locked !== false;
      next.sources[index] = { ...next.sources[index], locked };
      summary = `${locked ? '锁定' : '解除锁定'}来源「${next.sources[index].label}」`;
      diff = { before: { locked: !locked }, after: { locked }, sourceId: next.sources[index].id };
    } else if (action === 'preference-add') {
      const normalized = normalizePreferenceInput(input, ownerId);
      if (!normalized.ok) return normalized;
      const item = { ...normalized.value, id: makeId('pp'), kind: 'long_term' };
      next.preferences.push(item);
      summary = `新增已确认偏好（${item.scope}）：「${item.text}」`;
      diff = { before: { count: currentData.preferences.length }, after: { count: ownerData(next, ownerId).preferences.length }, preference: preferenceView(item) };
    } else if (action === 'preference-remove') {
      const index = next.preferences.findIndex((item) => item.id === input.preferenceId && ownedBy(item, ownerId));
      if (index < 0) return fail('preference-not-found');
      const [removed] = next.preferences.splice(index, 1);
      summary = `移除已确认偏好：「${removed.text}」`;
      diff = { before: { count: currentData.preferences.length }, after: { count: ownerData(next, ownerId).preferences.length }, preference: preferenceView(removed) };
    } else if (action === 'rollback') {
      if (!Number.isInteger(input.revision) || input.revision < 0) return fail('invalid-revision');
      let restoreSnapshot = null;
      if (input.revision === read.state.revision) {
        restoreSnapshot = ownerData(currentAll, ownerId);
      } else {
        const entryToRestore = [...read.state.history].reverse().find((entry) => entry.revision === input.revision && ownerIdOf(entry.ownerId ?? null) === ownerId);
        if (!entryToRestore) return fail('revision-not-found');
        const resolved = ownerHistorySnapshot(read.state, ownerId, entryToRestore.snapshot);
        if (resolved.ambiguousSources.length || resolved.ambiguousPreferences.length) {
          return fail('history-ownership-ambiguous', {
            revision: input.revision,
            ambiguousSourceCount: resolved.ambiguousSources.length,
            ambiguousPreferenceCount: resolved.ambiguousPreferences.length,
            reason: 'snapshot-items-cannot-be-attributed-to-this-owner',
          });
        }
        restoreSnapshot = { sources: resolved.sources, preferences: resolved.preferences };
      }
      replaceOwnerData(next, restoreSnapshot, ownerId);
      summary = `回滚到版本 ${input.revision}`;
      diff = {
        before: { revision: read.state.revision, sources: currentData.sources.length, preferences: currentData.preferences.length },
        after: { revision: input.revision, sources: restoreSnapshot.sources.length, preferences: restoreSnapshot.preferences.length },
        summary,
      };
    } else if (action === 'import') {
      const imported = input.document;
      if (!isRecord(imported) || imported.format !== PERSONA_EXPORT_FORMAT || imported.schemaVersion !== PERSONA_SCHEMA_VERSION) return fail('invalid-import');
      if (!Array.isArray(imported.sources) || !Array.isArray(imported.preferences)) return fail('invalid-import');
      const importedSources = imported.sources.map((source) => {
        const n = normalizeSourceInput(source, ownerId);
        if (!n.ok) return null;
        return { ...n.value, id: makeId('ps'), locked: source.locked === true };
      });
      if (importedSources.some((item) => !item)) return fail('invalid-import');
      const importedPreferences = imported.preferences.map((pref) => {
        const n = normalizePreferenceInput(pref, ownerId);
        if (!n.ok) return null;
        return { ...n.value, id: makeId('pp'), kind: 'long_term' };
      });
      if (importedPreferences.some((item) => !item)) return fail('invalid-import');
      replaceOwnerData(next, { sources: importedSources, preferences: importedPreferences }, ownerId);
      summary = `导入人设：${importedSources.length} 个来源、${importedPreferences.length} 条偏好（只替换当前归属对象，确认前不写入）`;
      diff = { before: { sources: currentData.sources.length, preferences: currentData.preferences.length }, after: { sources: ownerData(next, ownerId).sources.length, preferences: ownerData(next, ownerId).preferences.length }, import: true };
    } else if (action === 'clear') {
      replaceOwnerData(next, emptyData(), ownerId);
      summary = '清空当前归属对象已确认的人设与表达配置（可回滚）';
      diff = { before: { sources: currentData.sources.length, preferences: currentData.preferences.length }, after: { sources: 0, preferences: 0 } };
    } else if (action === 'assign-unassigned') {
      if (!ownerId) return fail('owner-required');
      if (entry !== 'dashboard') return fail('owner-assignment-requires-dashboard');
      const unassignedSources = next.sources.filter((source) => entryOwner(source) === null);
      const unassignedPreferences = next.preferences.filter((pref) => entryOwner(pref) === null);
      if (unassignedSources.length + unassignedPreferences.length === 0) return fail('no-unassigned-persona');
      next.sources = next.sources.map((source) => entryOwner(source) === null ? { ...source, ownerId } : source);
      next.preferences = next.preferences.map((pref) => entryOwner(pref) === null ? { ...pref, ownerId } : pref);
      summary = `把 ${unassignedSources.length} 个未归属来源和 ${unassignedPreferences.length} 条未归属偏好确认给当前个体（原文、锁定、优先级和历史保留）`;
      diff = {
        before: { ownerId, sources: currentData.sources.length, preferences: currentData.preferences.length, unassignedSources: unassignedSources.length, unassignedPreferences: unassignedPreferences.length },
        after: { ownerId, sources: currentData.sources.length + unassignedSources.length, preferences: currentData.preferences.length + unassignedPreferences.length, unassignedSources: 0, unassignedPreferences: 0 },
        assignment: true,
      };
    } else if (action === 'wish-suggest') {
      classification = summarizeWish(input.text);
      if (!classification.ok) return classification;
      return { ok: true, classification, wrote: false, persisted: false };
    } else return fail('invalid-action');

    const scopeRead = await readBindingScope(ownerId, target);
    if (!scopeRead.ok) return scopeRead;
    const compiled = compilePersona(next, { ownerId });
    return stagePlan({
      action, entry, actor, ownerId, target, scope: scopeRead.scope, baseHash: read.hash, baseRevision: read.state.revision,
      before: publicData(currentAll, ownerId), nextData: next, summary, diff, classification,
    });
  }

  async function applyPlan(plan) {
    return await serialized(async () => {
      const ownerCheck = await verifyOwnerTarget(plan.ownerId, plan.target);
      if (!ownerCheck.ok) return ownerCheck;
      if (plan.ownerId && plan.scope) {
        const currentScope = await readBindingScope(plan.ownerId, plan.target);
        if (!currentScope.ok) return currentScope;
        if ((currentScope.scope?.signature ?? null) !== (plan.scope.signature ?? null)) {
          plans.delete(plan.id);
          return fail('scope-changed', {
            expectedScope: plan.scope.signature ?? null,
            currentScope: currentScope.scope?.signature ?? null,
            currentCount: Number.isInteger(currentScope.scope?.count) ? currentScope.scope.count : null,
            reason: 'bound-conversation-range-changed',
          });
        }
      }
      const read = await readState();
      if (!read.ok) return fail(read.code);
      if (read.state.revision !== plan.baseRevision || read.hash !== plan.baseHash) {
        const nowView = await view(plan.ownerId);
        return { ok: false, code: 'stale-persona', current: nowView, suggestion: '预览后文件发生变化；请重新预览并查看新的差异。' };
      }
      const data = plan.nextData;
      const snapshot = clone(stateData(read.state));
      let history = [...read.state.history];
      if (snapshot.sources.length || snapshot.preferences.length) {
        history.push({ revision: read.state.revision, at: read.state.updatedAt, action: plan.action, summary: plan.summary, snapshot, ownerId: plan.ownerId ?? null });
      }
      if (plan.action === 'assign-unassigned' && plan.ownerId) {
        history = history.map((entry) => entry.ownerId === undefined || entry.ownerId === null ? { ...entry, ownerId: plan.ownerId } : entry);
      }
      let historyOwnershipChanged = false;
      if (plan.ownerId) {
        const referenceState = plan.action === 'assign-unassigned'
          ? { ...read.state, sources: data.sources, preferences: data.preferences, history }
          : { ...read.state, history };
        const normalized = normalizeOwnedHistory(referenceState, history, plan.ownerId);
        history = normalized.history;
        historyOwnershipChanged = normalized.changed;
      }
      let ownershipHistory = isRecord(read.state.ownershipHistory) ? clone(read.state.ownershipHistory) : null;
      const needsOwnershipBackup = historyOwnershipChanged || (plan.action === 'assign-unassigned' && Boolean(plan.ownerId));
      if (needsOwnershipBackup && read.exists) {
        const backup = await writeOwnershipBackup(read.text, {
          action: plan.action, ownerId: plan.ownerId, fromRevision: read.state.revision,
        });
        if (!backup.ok) return fail(backup.code ?? 'persona-backup-failed');
        if (backup.meta) {
          if (!ownershipHistory) ownershipHistory = { version: 1, backups: [] };
          ownershipHistory.version = 1;
          ownershipHistory.backups = [...(Array.isArray(ownershipHistory.backups) ? ownershipHistory.backups : []), backup.meta].slice(-10);
          ownershipHistory.lastMigrationAt = iso(now());
        }
      }
      const nextState = { schemaVersion: PERSONA_SCHEMA_VERSION, revision: read.state.revision + 1, updatedAt: iso(now()), sources: data.sources, preferences: data.preferences, history: history.slice(-PERSONA_HISTORY_LIMIT) };
      if (ownershipHistory) nextState.ownershipHistory = ownershipHistory;
      if (!validState(nextState)) return fail('persona-invalid-next');
      try { await writeState(nextState); } catch { return fail('persona-write-failed'); }
      const verified = await readState();
      if (!verified.ok || verified.state.revision !== nextState.revision) return fail('persona-verify-failed');
      plans.delete(plan.id);
      await refreshHostVerification();
      return { ok: true, revision: nextState.revision, summary: plan.summary, view: await view(plan.ownerId) };
    });
  }

  function planOwnerMatches(plan, ownerId) {
    return ownerIdOf(plan.ownerId ?? null) === ownerIdOf(ownerId ?? null);
  }

  function planTargetMatches(plan, providedTarget) {
    if (!plan.target) return true;
    return sameTarget(plan.target, providedTarget);
  }

  async function applyPlanFromDashboard(planId, { confirmationToken, ownerId = null, target = null } = {}) {
    const plan = activePlan(planId);
    if (plan.ok === false) return plan;
    if (plan.entry !== 'dashboard' || !plan.token || confirmationToken !== plan.token) return fail('confirmation-required');
    if (!planOwnerMatches(plan, ownerId)) return fail('owner-mismatch');
    if (!planTargetMatches(plan, target)) return fail('target-changed');
    return await applyPlan(plan);
  }

  async function applyPlanAfterHostApproval(planId, { approvalOutcome, ownerId = null, target = null } = {}) {
    if (approvalOutcome !== 'allowed-once') return fail('approval-not-granted', { outcome: approvalOutcome ?? null });
    const plan = activePlan(planId);
    if (plan.ok === false) return plan;
    if (plan.entry !== 'conversation' || plan.token !== null) return fail('approval-entry-mismatch');
    if (!planOwnerMatches(plan, ownerId)) return fail('owner-mismatch');
    if (!planTargetMatches(plan, target)) return fail('target-changed');
    return await applyPlan(plan);
  }

  function cancel(planId, { ownerId = null, target = null } = {}) {
    if (typeof planId !== 'string' || !plans.has(planId)) return fail('plan-not-found');
    const plan = plans.get(planId);
    if (!planOwnerMatches(plan, ownerId)) return fail('owner-mismatch');
    if (!planTargetMatches(plan, target)) return fail('target-changed');
    plans.delete(planId);
    return { ok: true, cancelled: true, planId };
  }

  function exportRedacted(ownerArg = null) {
    const ownerId = ownerIdOf(ownerArg);
    const state = readStateSync();
    if (!state) return fail('persona-invalid');
    const owned = ownerData(stateData(state), ownerId);
    return {
      ok: true,
      document: {
        format: PERSONA_EXPORT_FORMAT, schemaVersion: PERSONA_SCHEMA_VERSION, redacted: true,
        ownerId,
        omitted: ['internal-ids', 'file-names', 'timestamps'],
        sources: owned.sources.map((source) => ({ key: source.key, label: source.label, scope: source.scope, priority: source.priority, locked: source.locked, text: source.text })),
        preferences: owned.preferences.map((pref) => ({ text: pref.text, scope: pref.scope })),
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
