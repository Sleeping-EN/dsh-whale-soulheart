/**
 * 4.11 continuity item construction helpers.
 *
 * Pure item projection from explicitly selected I/H rows and manual samples.
 * These helpers never read a file or call a model; the Host service decides
 * when an authorized read is allowed and when confirmation writes.
 */
import { randomBytes } from 'node:crypto';
import {
  CONTINUITY_GROUPS, CONTINUITY_SUBJECT_ROLES, CONTINUITY_SAMPLE_KINDS,
  cloneContinuity, isContinuityRecord,
  normalizeContinuityPurposeList,
} from '../core/continuity.js';
import { normalizeAudience } from '../core/audience.js';

function makeId(prefix) { return `${prefix}_${randomBytes(8).toString('hex')}`; }
function unknown() { return 'unknown'; }
function cleanText(value, fallback = unknown(), max = 500) {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  return text ? text.slice(0, max) : fallback;
}
function validIso(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}
function shortLabel(value, max = 68) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function normalizeContinuityCapture(input) {
  const source = isContinuityRecord(input) ? input : {};
  return {
    adapterId: cleanText(source.adapterId, unknown(), 200),
    modelId: cleanText(source.modelId, unknown(), 200),
    promptVersion: cleanText(source.promptVersion, unknown(), 200),
    sampling: source.sampling === undefined || source.sampling === null ? unknown() : cloneContinuity(source.sampling),
    fieldsUnknown: {
      adapterId: typeof source.adapterId !== 'string' || !source.adapterId.trim(),
      modelId: typeof source.modelId !== 'string' || !source.modelId.trim(),
      promptVersion: typeof source.promptVersion !== 'string' || !source.promptVersion.trim(),
      sampling: source.sampling === undefined || source.sampling === null,
    },
  };
}

export function inferPersonaGroup(key, label) {
  const text = `${key ?? ''} ${label ?? ''}`.toLowerCase();
  if (/address|称呼|name/.test(text)) return 'expression';
  if (/tone|style|voice|口吻|语气|表达|措辞/.test(text)) return 'expression';
  return 'persona';
}

export function inferHMemoryGroup(kind) {
  if (kind === 'rule') return 'boundary';
  if (kind === 'preference') return 'preference';
  return 'experience';
}

function normalizeAllowedPurposes(input) {
  const purposes = normalizeContinuityPurposeList(input);
  return purposes ?? ['model-context', 'compare', 'export', 'apply'];
}

function constructItem({
  individualId, workspaceId, contextAudience, group, key, label, text, sampleKind,
  subject, subjectName = null, audience, targetScope = 'global', priority = 100,
  locked = false, allowedPurposes, source, model, occurredAt = unknown(), scene = 'default',
  capturedAt, sourceRecordedAt = unknown(), personaOwnerId = null,
}) {
  if (!CONTINUITY_GROUPS.includes(group)) return { ok: false, code: 'invalid-continuity-group' };
  if (typeof text !== 'string' || !text.trim() || text.length > 20000) return { ok: false, code: 'invalid-continuity-text' };
  if (!CONTINUITY_SAMPLE_KINDS.includes(sampleKind)) return { ok: false, code: 'invalid-sample-kind' };
  if (!CONTINUITY_SUBJECT_ROLES.includes(subject)) return { ok: false, code: 'invalid-subject-role' };
  if (!Number.isInteger(priority) || priority < 0 || priority > 1000) return { ok: false, code: 'invalid-priority' };
  const aud = normalizeAudience(audience ?? [contextAudience]);
  if (!aud.ok) return { ok: false, code: 'invalid-audience' };
  const purposes = normalizeAllowedPurposes(allowedPurposes);
  if (!Array.isArray(purposes)) return { ok: false, code: 'invalid-allowed-purposes' };
  const keyText = cleanText(key, `item-${randomBytes(4).toString('hex')}`, 120);
  const labelText = cleanText(label, shortLabel(text, 48), 120);
  const occurred = validIso(occurredAt) ?? (occurredAt === unknown() ? unknown() : unknown());
  const capture = normalizeContinuityCapture(model);
  const cleanSource = {
    module: cleanText(source?.module, 'manual', 40),
    type: cleanText(source?.type, 'manual', 80),
    id: typeof source?.id === 'string' && source.id ? source.id.slice(0, 200) : null,
    version: cleanText(source?.version, '1', 200),
    recordedAt: validIso(source?.recordedAt) ?? cleanText(source?.recordedAt, unknown(), 80),
    ref: source?.ref === undefined ? null : cloneContinuity(source.ref),
  };
  const at = capturedAt ?? new Date().toISOString();
  const baseDraft = {
    text: text.trim(), sampleKind, at, source: cloneContinuity(cleanSource), model: cloneContinuity(capture), capturedAt: at,
  };
  return {
    ok: true,
    item: {
      id: makeId('ci'),
      individualId,
      workspaceId,
      ...(typeof personaOwnerId === 'string' && personaOwnerId ? { personaOwnerId } : {}),
      group, key: keyText, label: labelText,
      subject, subjectName: typeof subjectName === 'string' && subjectName.trim() ? subjectName.trim().slice(0, 200) : null,
      scene: cleanText(scene, 'default', 120),
      occurredAt: occurred,
      audience: aud.audiences,
      targetScope: ['global', 'work'].includes(targetScope) ? targetScope : 'global',
      priority, locked: locked === true,
      allowedPurposes: purposes,
      source: cloneContinuity(cleanSource),
      sourceRecordedAt: validIso(sourceRecordedAt) ?? cleanText(sourceRecordedAt, unknown(), 80),
      model: capture,
      sampleKind,
      original: cloneContinuity(baseDraft),
      current: { ...cloneContinuity(baseDraft), revision: 1 },
      status: 'active',
      reviewStatus: 'ok',
      reviewReason: null,
      version: 1,
      versions: [{ version: 1, at, action: 'captured', text: text.trim(), sampleKind, source: cloneContinuity(cleanSource), rationale: null }],
      createdAt: at, updatedAt: at,
    },
  };
}

export function normalizeManualContinuityItem(raw, context) {
  if (!isContinuityRecord(raw)) return { ok: false, code: 'invalid-manual-item' };
  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  if (!text || text.length > 20000) return { ok: false, code: 'invalid-continuity-text' };
  const group = raw.group;
  const sampleKind = raw.sampleKind ?? 'verbatim';
  const subject = raw.subject ?? 'user';
  const key = raw.key ?? `manual-${simpleHash(keySeed(raw, text)).slice(0, 16)}`;
  const label = raw.label ?? shortLabel(text, 56);
  const occurredAt = raw.occurredAt ?? unknown();
  const source = raw.source && isContinuityRecord(raw.source)
    ? raw.source
    : { module: 'manual', type: raw.sourceType ?? 'manual', id: null, version: raw.sourceVersion ?? '1', recordedAt: context.nowIso };
  return constructItem({
    individualId: context.individualId, workspaceId: context.workspaceId, contextAudience: context.contextAudience,
    personaOwnerId: context.personaOwnerId ?? null,
    group, key, label, text, sampleKind, subject, subjectName: raw.subjectName ?? null,
    audience: raw.audience, targetScope: raw.scope ?? raw.targetScope ?? 'global', priority: raw.priority ?? 100,
    locked: raw.locked === true, allowedPurposes: raw.allowedPurposes, source, model: raw.model ?? raw.capture ?? null,
    occurredAt, scene: raw.scene ?? context.scene ?? 'default', capturedAt: context.nowIso, sourceRecordedAt: raw.sourceRecordedAt ?? context.nowIso,
  });
}

function keySeed(raw, text) { return `${raw.group}|${raw.key ?? raw.label ?? text}`; }

function selectedValue(selection, kind, id) {
  if (!selection || selection[kind] === null || selection[kind] === undefined) return true;
  return Array.isArray(selection[kind]) && selection[kind].includes(id);
}

export function buildContinuityItemsFromPersona(view, input, context, selection = null) {
  if (!view || view.ok !== true) return { ok: false, code: view?.code ?? 'persona-view-unavailable' };
  const items = [];
  const skipped = [];
  const options = isContinuityRecord(input.itemOptions) ? input.itemOptions : {};
  const baseCapture = input.capture ?? null;
  for (const source of Array.isArray(view.sources) ? view.sources : []) {
    if (!selectedValue(selection, 'sources', source.id)) continue;
    const option = options[`I:source:${source.id}`] ?? options[source.id] ?? {};
    const built = constructItem({
      individualId: context.individualId, workspaceId: context.workspaceId, contextAudience: context.contextAudience,
      personaOwnerId: context.personaOwnerId ?? null,
      group: option.group ?? inferPersonaGroup(source.key, source.label),
      key: option.key ?? source.key, label: option.label ?? source.label, text: option.text ?? source.text,
      sampleKind: option.sampleKind ?? 'verbatim', subject: option.subject ?? 'agent', subjectName: option.subjectName ?? null,
      audience: option.audience, targetScope: option.targetScope ?? source.scope, priority: option.priority ?? source.priority,
      locked: option.locked ?? source.locked === true, allowedPurposes: option.allowedPurposes,
      source: { module: 'I', type: 'persona-source', id: source.id, version: `I-rev-${view.revision ?? 0}`, recordedAt: view.updatedAt ?? unknown(), ref: { key: source.key, scope: source.scope, locked: source.locked === true } },
      model: option.capture ?? option.model ?? baseCapture, occurredAt: option.occurredAt ?? unknown(),
      scene: option.scene ?? context.scene ?? 'default', capturedAt: context.nowIso,
    });
    if (built.ok) items.push(built.item); else skipped.push({ sourceId: source.id, reason: built.code });
  }
  for (const pref of Array.isArray(view.preferences) ? view.preferences : []) {
    if (!selectedValue(selection, 'preferences', pref.id)) continue;
    const option = options[`I:preference:${pref.id}`] ?? options[pref.id] ?? {};
    const prefKey = option.key ?? `preference-${simpleHash(pref.text).slice(0, 16)}`;
    const built = constructItem({
      individualId: context.individualId, workspaceId: context.workspaceId, contextAudience: context.contextAudience,
      personaOwnerId: context.personaOwnerId ?? null,
      group: option.group ?? 'preference', key: prefKey, label: option.label ?? shortLabel(pref.text, 56), text: option.text ?? pref.text,
      sampleKind: option.sampleKind ?? 'summary', subject: option.subject ?? 'user', subjectName: option.subjectName ?? null,
      audience: option.audience, targetScope: option.targetScope ?? pref.scope, priority: option.priority ?? 100,
      locked: option.locked === true, allowedPurposes: option.allowedPurposes,
      source: { module: 'I', type: 'persona-preference', id: pref.id, version: `I-rev-${view.revision ?? 0}`, recordedAt: view.updatedAt ?? unknown(), ref: { scope: pref.scope } },
      model: option.capture ?? option.model ?? baseCapture, occurredAt: option.occurredAt ?? unknown(),
      scene: option.scene ?? context.scene ?? 'default', capturedAt: context.nowIso,
    });
    if (built.ok) items.push(built.item); else skipped.push({ sourceId: pref.id, reason: built.code });
  }
  return { ok: true, items, skipped };
}

function simpleHash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(16).padStart(8, '0');
}

export function buildContinuityItemsFromH(rows, input, context, selection = null) {
  if (!rows || rows.ok !== true) return { ok: false, code: rows?.code ?? 'h-continuity-read-unavailable' };
  const items = [];
  const skipped = [];
  const options = isContinuityRecord(input.itemOptions) ? input.itemOptions : {};
  const baseCapture = input.capture ?? null;
  for (const row of Array.isArray(rows.items) ? rows.items : []) {
    if (!selectedValue(selection, 'memories', row.id)) continue;
    const option = options[`H:memory:${row.id}`] ?? options[row.id] ?? {};
    const built = constructItem({
      individualId: context.individualId, workspaceId: context.workspaceId, contextAudience: context.contextAudience,
      personaOwnerId: context.personaOwnerId ?? null,
      group: option.group ?? inferHMemoryGroup(row.kind),
      key: option.key ?? row.id, label: option.label ?? shortLabel(row.content, 60), text: option.text ?? row.content,
      sampleKind: option.sampleKind ?? 'summary',
      subject: option.subject ?? (CONTINUITY_SUBJECT_ROLES.includes(row.subjectKind) ? row.subjectKind : 'other'),
      subjectName: option.subjectName ?? row.subject ?? null,
      audience: option.audience ?? row.audience, targetScope: option.targetScope ?? 'global', priority: option.priority ?? 100,
      locked: option.locked ?? row.locked === true, allowedPurposes: option.allowedPurposes,
      source: { module: 'H', type: 'h-memory', id: row.id, version: `${row.updatedAt ?? unknown()}:v${row.versionCount ?? 1}`, recordedAt: row.createdAt ?? unknown(), ref: { workspaceId: context.workspaceId, kind: row.kind, subjectKind: row.subjectKind } },
      model: option.capture ?? option.model ?? baseCapture, occurredAt: option.occurredAt ?? row.validFrom ?? unknown(),
      scene: option.scene ?? context.scene ?? 'default', capturedAt: context.nowIso, sourceRecordedAt: row.createdAt ?? unknown(),
    });
    if (built.ok) items.push(built.item); else skipped.push({ sourceId: row.id, reason: built.code });
  }
  return { ok: true, items, skipped };
}

export function normalizeContinuityTimeline(input, context) {
  if (input === undefined || input === null) return { ok: true, entries: [] };
  if (!Array.isArray(input)) return { ok: false, code: 'invalid-timeline' };
  if (input.length > 100) return { ok: false, code: 'timeline-too-long' };
  const entries = [];
  for (const raw of input) {
    if (!isContinuityRecord(raw) || typeof raw.label !== 'string' || !raw.label.trim()) return { ok: false, code: 'invalid-timeline-entry' };
    const subject = CONTINUITY_SUBJECT_ROLES.includes(raw.subject) ? raw.subject : 'other';
    entries.push({
      id: makeId('ctl'), at: validIso(raw.at) ?? unknown(), subject,
      subjectName: typeof raw.subjectName === 'string' && raw.subjectName.trim() ? raw.subjectName.trim().slice(0, 200) : null,
      source: cleanText(raw.source, 'manual', 200), label: raw.label.trim().slice(0, 500),
      createdAt: context.nowIso,
      ...(typeof context.personaOwnerId === 'string' && context.personaOwnerId ? { personaOwnerId: context.personaOwnerId } : {}),
    });
  }
  return { ok: true, entries };
}

/** Remove readable content from a copied snapshot item after a user deletion. */
export function redactContinuityItemCopy(item) {
  if (!isContinuityRecord(item)) return null;
  const copy = cloneContinuity(item);
  copy.label = '[deleted]';
  copy.key = `redacted-${simpleHash(String(item.id ?? 'item'))}`;
  copy.redacted = true;
  copy.redactedAt = new Date().toISOString();
  copy.allowedPurposes = [];
  copy.reviewStatus = 'redacted';
  copy.original = { text: null, sampleKind: item.sampleKind ?? unknown(), at: unknown(), source: null, model: null, capturedAt: unknown() };
  copy.current = { text: null, sampleKind: item.sampleKind ?? unknown(), at: unknown(), source: null, model: null, capturedAt: unknown(), revision: item.current?.revision ?? null };
  copy.versions = [];
  copy.source = { module: 'redacted', type: 'redacted', id: null, version: null, recordedAt: unknown(), ref: null };
  copy.sourceRecordedAt = unknown();
  copy.model = null;
  copy.subjectName = null;
  copy.scene = 'redacted';
  copy.occurredAt = unknown();
  return copy;
}

export function continuityManualHashText(text) { return simpleHash(String(text ?? '')); }

export default {
  normalizeContinuityCapture, normalizeManualContinuityItem,
  buildContinuityItemsFromPersona, buildContinuityItemsFromH,
  normalizeContinuityTimeline, redactContinuityItemCopy,
  inferPersonaGroup, inferHMemoryGroup,
};
