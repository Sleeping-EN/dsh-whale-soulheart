/**
 * D · 小日子与日常计划 — 4.13.0 local owner store.
 *
 * A plan is an arrangement, not an execution grant. This service owns its own
 * `day-plan-state.json`; it never writes rhythm.json, never starts learning,
 * never dispatches a heartbeat opportunity, never installs a timer and never
 * calls a model or a remote service.
 *
 * Scope is workspaceId + contextAudience 'owner'. The caller's sessionId is
 * server-derived and retained only as provenance; another session of the same
 * workspace can reach the records, while another workspace is denied.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { withStateFileLock } from './state-file.js';
import { isValidTimeZone } from '../core/rhythm-window.js';
import {
  DAY_PLAN_SCHEMA_VERSION, DAY_PLAN_EXPORT_FORMAT, DAY_PLAN_PREVIEW_TTL_MS,
  PROPOSABLE_ACTIONS, ACTION_ALIASES, PLAN_ID_FIELDS,
  isRecord, nonEmptyText, cleanText, cloneJson, isValidLocalDate, isValidClockTime,
  normalizeSubject, normalizeTags, normalizeProgress, progressContentEqual,
  normalizeAttemptStatus, normalizeResultOutcome, normalizeResultSource,
  planOccurrenceKey, planCoversDate, emptyDayPlanState, validateDayPlanState,
  canonicalJson, localToday,
} from '../core/day-plan.js';

const PREVIEW_LIMIT = 100;
const RECORD_COLLECTIONS = Object.freeze(['plans', 'interests', 'proposals', 'attempts', 'results']);
const ALL_ACTIONS = Object.freeze([
  'create-plan', 'edit-plan', 'pause-plan', 'resume-plan', 'reschedule-plan',
  'cancel-plan', 'restore-plan', 'archive-plan', 'progress-plan',
  'record-attempt', 'record-result', 'link-j', 'link-life',
  'create-interest', 'edit-interest', 'pause-interest', 'resume-interest', 'progress-interest',
  'import',
]);

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function limitedText(value, max = 1000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function finiteNumber(...values) {
  for (const value of values) {
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function resolveActionName(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const name = value.trim();
  if (ALL_ACTIONS.includes(name)) return name;
  return ACTION_ALIASES[name] ?? null;
}

function userActor(scope, extra = {}) {
  return {
    kind: 'user',
    id: extra.id ?? 'owner',
    via: extra.via ?? 'user-confirmation',
    sessionId: scope.sessionId,
    ...(extra.proposalId ? { proposalId: extra.proposalId } : {}),
  };
}

function reasonForAction(action, input) {
  const defaults = {
    'create-plan': 'user-created', 'create-interest': 'user-created',
    'edit-plan': 'user-edited', 'edit-interest': 'user-edited',
    'pause-plan': 'user-paused', 'resume-plan': 'user-resumed',
    'cancel-plan': 'user-cancelled', 'restore-plan': 'user-restored',
    'archive-plan': 'user-archived', 'progress-plan': 'progress-updated',
    'progress-interest': 'progress-updated', 'record-attempt': 'attempt-recorded',
    'record-result': 'result-recorded', 'link-j': 'j-linked', 'link-life': 'life-linked',
    'pause-interest': 'user-paused', 'resume-interest': 'user-resumed',
  };
  const code = limitedText(input?.reasonCode, 120) || defaults[action] || null;
  const text = limitedText(
    firstText(input?.reasonText, input?.reason, input?.message, input?.note) ?? '', 1000,
  ) || null;
  return { code, text };
}

function recordIdField(kind) {
  return PLAN_ID_FIELDS[kind];
}

function fieldDiff(before, after) {
  if (!before && !after) return [];
  const left = isRecord(before) ? before : {};
  const right = isRecord(after) ? after : {};
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const ignored of ['events', 'revision', 'updatedAtUtcMs']) keys.delete(ignored);
  const out = [];
  for (const field of keys) {
    const beforeValue = Object.hasOwn(left, field) ? left[field] : null;
    const afterValue = Object.hasOwn(right, field) ? right[field] : null;
    if (canonicalJson(beforeValue) === canonicalJson(afterValue)) continue;
    out.push({ field, before: cloneJson(beforeValue), after: cloneJson(afterValue) });
  }
  return out;
}

function snapshotCollections(state) {
  const out = {};
  for (const kind of RECORD_COLLECTIONS) out[kind] = state[kind].map(cloneJson);
  return out;
}

function diffCollections(before, after) {
  const changes = [];
  for (const kind of RECORD_COLLECTIONS) {
    const idField = recordIdField(kind);
    const beforeMap = new Map(before[kind].map((item) => [item[idField], item]));
    const afterMap = new Map(after[kind].map((item) => [item[idField], item]));
    const ids = new Set([...beforeMap.keys(), ...afterMap.keys()]);
    for (const id of ids) {
      const oldValue = beforeMap.get(id) ?? null;
      const newValue = afterMap.get(id) ?? null;
      if (oldValue === null && newValue === null) continue;
      if (oldValue !== null && newValue !== null && JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
      changes.push({ kind, id, before: oldValue, after: newValue });
    }
  }
  return changes;
}

function groupChanges(changes, side) {
  const out = {};
  for (const kind of RECORD_COLLECTIONS) out[kind] = [];
  for (const change of changes) {
    if (change[side] !== null && change[side] !== undefined) out[change.kind].push(cloneJson(change[side]));
  }
  return out;
}

function sanitizeEvidence(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return { refId: value.slice(0, 240) };
  if (typeof value === 'number' || typeof value === 'boolean') return { refId: String(value) };
  if (!isRecord(value)) return null;
  const allowed = [
    'kind', 'service', 'noteId', 'directionId', 'runId', 'sourceId', 'sourceIds',
    'sourceSectionIds', 'sectionId', 'refId', 'id', 'eventId', 'entryId', 'version',
    'locator', 'workspaceId', 'sessionId', 'available', 'invalidated', 'verified', 'valid',
  ];
  const out = {};
  for (const key of allowed) {
    if (Object.hasOwn(value, key) && value[key] !== undefined) out[key] = cloneJson(value[key]);
  }
  return out;
}

function normalizeVerification(raw) {
  if (!isRecord(raw)) return { ok: false, verified: false, code: 'invalid-verification', invalidated: false };
  const explicitFalse = raw.verified === false || raw.valid === false || raw.validated === false
    || raw.confirmed === false || raw.readBack === false || raw.readback === false
    || raw.invalidated === true || raw.invalid === true || raw.available === false
    || raw.ok === false;
  const explicitTrue = raw.verified === true || raw.valid === true || raw.validated === true
    || raw.confirmed === true || raw.readBack === true || raw.readback === true
    || ['verified', 'valid', 'active'].includes(raw.status);
  const verified = !explicitFalse && (explicitTrue || (raw.ok === true
    && raw.verified === undefined && raw.valid === undefined && raw.confirmed === undefined
    && raw.invalidated === undefined && raw.invalid === undefined && raw.available === undefined));
  const verification = {
    ok: verified,
    verified,
    code: limitedText(raw.code, 120) || (verified ? 'verified' : 'not-verified'),
    reason: limitedText(firstText(raw.reason, raw.message) ?? '', 300) || null,
    invalidated: raw.invalidated === true || raw.invalid === true,
  };
  // A successful local read-back must keep a minimal, content-free pointer to
  // what was checked. Titles, note bodies, source text and arbitrary verifier
  // fields stay out of D's result record.
  const service = limitedText(firstText(raw.service, raw.kind), 80);
  const noteId = limitedText(firstText(raw.noteId, raw.refId), 240);
  const directionId = limitedText(raw.directionId, 240);
  if (service) verification.service = service;
  if (noteId) verification.noteId = noteId;
  if (directionId) verification.directionId = directionId;
  if (Number.isFinite(raw.sourceIds) && raw.sourceIds >= 0) verification.sourceIds = raw.sourceIds;
  else if (Array.isArray(raw.sourceIds)) verification.sourceIds = raw.sourceIds.length;
  if (Number.isFinite(raw.readAtUtcMs)) verification.readAtUtcMs = raw.readAtUtcMs;
  return verification;
}

function normalizeLegacyResult(raw) {
  const base = {
    available: false, readOnly: true, owner: 'unknown', subject: null,
    confirmation: 'unconfirmed', imported: false,
    today_plan: null, pending: [], next_question: null,
  };
  if (raw === null || raw === undefined) {
    return { ...base, code: 'legacy-reader-unavailable' };
  }
  if ((isRecord(raw) && raw.ok === false) || typeof raw === 'string') {
    return {
      ...base,
      code: typeof raw === 'string' ? 'legacy-read-failed' : (limitedText(raw.code, 120) || 'legacy-unreadable'),
    };
  }
  let source = null;
  if (isRecord(raw)) {
    if (isRecord(raw.state) && isRecord(raw.state.data)) source = raw.state.data;
    else if (isRecord(raw.data)) source = raw.data;
    else if (isRecord(raw.fields)) source = raw.fields;
    else source = raw;
  }
  if (!isRecord(source)) return { ...base, code: 'legacy-invalid-read' };
  return {
    ...base,
    available: true,
    code: null,
    sourcePath: typeof source.sourcePath === 'string' ? source.sourcePath
      : (typeof raw.sourcePath === 'string' ? raw.sourcePath : null),
    revision: source.revision ?? null,
    today_plan: typeof source.today_plan === 'string' ? source.today_plan : null,
    pending: Array.isArray(source.pending) ? source.pending.filter((entry) => typeof entry === 'string') : [],
    next_question: typeof source.next_question === 'string' ? source.next_question : null,
  };
}

function normalizeLifeObservation(raw, { eventId = null, entryId = null, nowMs = 0 } = {}) {
  if (raw === null || raw === undefined) return fail('life-entry-unavailable');
  if (!isRecord(raw)) return fail('life-entry-unavailable');
  if (raw.ok === false) return fail(limitedText(raw.code, 120) || 'life-entry-unavailable');
  if (raw.found === false) return fail('life-entry-unavailable');
  const entry = isRecord(raw.entry) ? raw.entry
    : (isRecord(raw.activity) ? raw.activity
      : (isRecord(raw.record) ? raw.record : raw));
  if ((Object.hasOwn(raw, 'entry') && !isRecord(raw.entry))
    || (Object.hasOwn(raw, 'activity') && !isRecord(raw.activity))) {
    return fail('life-entry-unavailable');
  }
  const observedEventId = firstText(entry.eventId, entry.sourceEventId, raw.eventId, eventId);
  const observedEntryId = firstText(entry.id, entry.entryId, entry.activityId, raw.entryId, raw.id, entryId);
  if (!observedEventId && !observedEntryId) return fail('life-entry-unavailable');
  return {
    ok: true,
    observation: {
      found: true,
      workspaceId: entry.workspaceId ?? null,
      eventId: observedEventId ? String(observedEventId).slice(0, 240) : null,
      entryId: observedEntryId ? String(observedEntryId).slice(0, 240) : null,
      kind: firstText(entry.kind, entry.activityKind, raw.kind) ?? null,
      status: firstText(entry.status, entry.state, raw.status) ?? null,
      outcome: firstText(entry.outcome, raw.outcome) ?? null,
      acted: typeof entry.acted === 'boolean' ? entry.acted
        : (typeof raw.acted === 'boolean' ? raw.acted : null),
      atUtcMs: finiteNumber(entry.atUtcMs, entry.at, raw.atUtcMs, raw.at),
      observedAtUtcMs: nowMs,
    },
  };
}

function normaliseProposalInput(action, input) {
  const copy = cloneJson(input);
  if (!isRecord(copy)) return {};
  for (const key of ['action', 'actionType', 'type', 'workspaceId', 'contextAudience', 'originSessionId', 'sessionId', 'actor', 'actorId', 'confirmedBy', 'confirmer']) {
    delete copy[key];
  }
  if (action === 'link-j') {
    const keep = ['planId', 'interestId', 'noteId', 'jNoteId', 'directionId', 'jDirectionId', 'runId', 'sourceId', 'refId', 'ref'];
    for (const key of Object.keys(copy)) if (!keep.includes(key)) delete copy[key];
  }
  if (action === 'link-life') {
    const keep = ['planId', 'eventId', 'lifeEventId', 'entryId', 'lifeEntryId'];
    for (const key of Object.keys(copy)) if (!keep.includes(key)) delete copy[key];
  }
  if (action === 'create-plan') {
    delete copy.planId;
    delete copy.targetPlanId;
    delete copy.plan;
  }
  return copy;
}

export function createDayPlanBookService({
  statePath,
  now = () => Date.now(),
  makeId,
  readLegacy = null,
  verifyLocalEvidence = null,
  readLifeEntry = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath.trim()) {
    throw new Error('createDayPlanBookService requires statePath');
  }
  const absolutePath = path.resolve(statePath);
  const previews = new Map();

  function currentMs() {
    const value = typeof now === 'function' ? now() : now;
    const ms = value instanceof Date ? value.getTime() : Number(value);
    return Number.isFinite(ms) ? ms : Date.now();
  }

  function newIdentifier(prefix, existing = new Set()) {
    let candidate = null;
    if (typeof makeId === 'function') {
      try { candidate = makeId(prefix); } catch { candidate = null; }
    }
    if (typeof candidate !== 'string' || !candidate.trim()) candidate = `${prefix}_${randomUUID()}`;
    candidate = candidate.trim();
    while (existing.has(candidate)) candidate = `${candidate}_${randomBytes(3).toString('hex')}`;
    return candidate;
  }

  function takenIds(state, kind) {
    const field = recordIdField(kind);
    return new Set((state?.[kind] ?? []).map((item) => item[field]));
  }

  function scopeOf(input) {
    if (!isRecord(input)) return fail('scope-required');
    const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId.trim() : '';
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
    if (!workspaceId) return fail('workspace-required');
    if (!sessionId) return fail('session-required');
    const contextAudience = typeof input.contextAudience === 'string' && input.contextAudience.trim()
      ? input.contextAudience.trim() : 'owner';
    if (contextAudience !== 'owner') return fail('owner-audience-required');
    return { ok: true, scope: { workspaceId, sessionId, contextAudience: 'owner' } };
  }

  function scopeMeta(scope, revision) {
    return {
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: 'owner' },
      revision: revision ?? null,
    };
  }

  function respond(scope, revision, body) {
    return { ...body, ...scopeMeta(scope, revision ?? (Object.hasOwn(body, 'revision') ? body.revision : null)) };
  }

  function parseState(raw) {
    const checked = validateDayPlanState(raw);
    if (!checked.ok) return checked;
    return checked;
  }

  function readStateSync(filePath = absolutePath) {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: emptyDayPlanState() };
      return fail('day-plan-state-unreadable');
    }
    let raw;
    try { raw = JSON.parse(text); } catch { return fail('day-plan-state-invalid-json'); }
    return parseState(raw);
  }

  async function readStateAsync(filePath = absolutePath) {
    let text;
    try {
      text = await fsp.readFile(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: emptyDayPlanState() };
      return fail('day-plan-state-unreadable');
    }
    let raw;
    try { raw = JSON.parse(text); } catch { return fail('day-plan-state-invalid-json'); }
    return parseState(raw);
  }

  async function writeStateAtomic(filePath, state) {
    try {
      await fsp.mkdir(path.dirname(filePath), { recursive: true });
      const tempPath = path.join(
        path.dirname(filePath),
        `.${path.basename(filePath)}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`,
      );
      const text = `${JSON.stringify(state, null, 2)}\n`;
      let handle = null;
      try {
        handle = await fsp.open(tempPath, 'wx');
        await handle.writeFile(text, 'utf8');
        await handle.sync();
        await handle.close();
        handle = null;
        await fsp.rename(tempPath, filePath);
      } catch {
        if (handle) await handle.close().catch(() => {});
        await fsp.rm(tempPath, { force: true }).catch(() => {});
        return fail('day-plan-state-write-failed');
      }
      return { ok: true };
    } catch {
      return fail('day-plan-state-write-failed');
    }
  }

  async function runMutation(work) {
    const outcome = await withStateFileLock(absolutePath, async (canonical) => {
      const loaded = await readStateAsync(canonical);
      if (!loaded.ok) return loaded;
      let draft;
      try { draft = cloneJson(loaded.state); } catch { return fail('day-plan-state-invalid'); }
      const result = await work(draft);
      if (!result || result.ok !== true) return result ?? fail('action-failed');
      if (!Object.hasOwn(result, 'state')) return result;
      try { validateDayPlanState(result.state); } catch { return fail('day-plan-state-invalid'); }
      const checked = validateDayPlanState(result.state);
      if (!checked.ok) return checked;
      const written = await writeStateAtomic(canonical, result.state);
      if (!written.ok) return written;
      const readBack = await readStateAsync(canonical);
      if (!readBack.ok) return fail('day-plan-readback-failed');
      if (readBack.state.revision !== result.state.revision) return fail('day-plan-readback-failed');
      return { ...result, readBack: true, revision: result.state.revision };
    });
    return outcome;
  }

  function prunePreviews(atMs) {
    for (const [previewId, preview] of previews) {
      if (preview.expiresAt <= atMs) previews.delete(previewId);
    }
    while (previews.size > PREVIEW_LIMIT) {
      const oldest = [...previews.entries()].sort((left, right) => left[1].createdAtUtcMs - right[1].createdAtUtcMs)[0];
      if (!oldest) break;
      previews.delete(oldest[0]);
    }
  }

  function findScoped(state, kind, scope, id) {
    const field = recordIdField(kind);
    const record = state[kind].find((item) => item[field] === id);
    if (!record) return null;
    if (record.workspaceId !== scope.workspaceId || record.contextAudience !== 'owner') return null;
    return record;
  }

  function findIndex(state, kind, id) {
    const field = recordIdField(kind);
    return state[kind].findIndex((item) => item[field] === id);
  }

  function requireRecord(state, kind, scope, input, aliases = []) {
    const id = firstText(
      ...aliases.map((key) => input?.[key]),
      kind === 'plans' ? input?.planId : kind === 'interests' ? input?.interestId : input?.id,
    );
    if (!id) return fail(kind === 'plans' ? 'plan-id-required' : kind === 'interests' ? 'interest-id-required' : 'record-id-required');
    const record = findScoped(state, kind, scope, id);
    if (!record) return fail(kind === 'plans' ? 'plan-not-found' : kind === 'interests' ? 'interest-not-found' : 'record-not-found');
    return { ok: true, record, id };
  }

  function makeInterruption(record, context, kind, extra = {}) {
    return {
      interruptionId: `dint_${randomUUID()}`,
      action: kind,
      kind,
      reasonCode: context.reason?.code ?? null,
      reasonText: context.reason?.text ?? null,
      reason: context.reason?.text ?? context.reason?.code ?? kind,
      atUtcMs: context.nowMs,
      actor: cloneJson(context.actor),
      progressBefore: cloneJson(record.progress),
      resumedAtUtcMs: null,
      ...extra,
    };
  }

  function rememberInterruption(record, entry) {
    record.interrupt = cloneJson(entry);
    record.interruption = cloneJson(entry);
    if (!Array.isArray(record.interruptions)) record.interruptions = [];
    record.interruptions.push(cloneJson(entry));
  }

  function markResumed(record, nowMs, actor) {
    record.resumedAtUtcMs = nowMs;
    if (isRecord(record.interrupt)) {
      record.interrupt = { ...record.interrupt, resumedAtUtcMs: nowMs, resumedBy: cloneJson(actor) };
      record.interruption = cloneJson(record.interrupt);
    }
    if (Array.isArray(record.interruptions)) {
      for (let index = record.interruptions.length - 1; index >= 0; index -= 1) {
        const entry = record.interruptions[index];
        if (entry && (entry.resumedAtUtcMs === null || entry.resumedAtUtcMs === undefined)) {
          record.interruptions[index] = { ...entry, resumedAtUtcMs: nowMs, resumedBy: cloneJson(actor) };
          break;
        }
      }
    }
  }

  function requireProgressValue(input, context) {
    let raw;
    if (Object.hasOwn(input, 'progress')) raw = input.progress;
    else if (Object.hasOwn(input, 'progressText')) raw = input.progressText;
    else if (Object.hasOwn(input, 'note')) raw = input.note;
    else if (Object.hasOwn(input, 'text')) raw = input.text;
    else return fail('progress-required');
    const progress = normalizeProgress(raw, context.nowMs, context.actor);
    if (!progress) return fail('invalid-progress');
    return { ok: true, progress };
  }

  // --- action handlers -------------------------------------------------------------------------

  async function createPlan(draft, scope, input, context) {
    if (input.subject !== undefined && input.owner !== undefined && input.subject !== input.owner) {
      return fail('subject-conflict');
    }
    const rawSubject = input.subject !== undefined ? input.subject : input.owner;
    if (rawSubject === undefined || rawSubject === null || rawSubject === '') return fail('subject-required');
    const subject = normalizeSubject(rawSubject);
    if (!subject) return fail('invalid-subject');
    const title = limitedText(input.title ?? input.name ?? input.label, 200);
    if (!title) return fail('plan-title-required');
    const kind = limitedText(input.kind ?? 'activity', 60) || 'activity';
    const timeZone = limitedText(input.timeZone ?? input.timezone, 80) || 'UTC';
    if (!isValidTimeZone(timeZone)) return fail('invalid-time-zone');
    const dateInput = input.date ?? input.localDate ?? input.scheduledDate ?? input.scheduledFor;
    const date = typeof dateInput === 'string' && dateInput.trim()
      ? dateInput.trim() : localToday(context.nowMs, timeZone);
    if (!isValidLocalDate(date)) return fail('invalid-date');
    let endDate = input.endDate ?? null;
    if (endDate !== null && endDate !== undefined && endDate !== '') {
      endDate = typeof endDate === 'string' ? endDate.trim() : null;
      if (!isValidLocalDate(endDate) || endDate < date) return fail('invalid-end-date');
    } else endDate = null;
    let time = input.time ?? input.startTime ?? null;
    if (time !== null && time !== undefined && time !== '') {
      time = typeof time === 'string' ? time.trim() : null;
      if (!isValidClockTime(time)) return fail('invalid-time');
    } else time = null;
    const progress = normalizeProgress(input.progress ?? input.progressText ?? null, context.nowMs, context.actor);
    if (!progress) return fail('invalid-progress');
    let interestId = null;
    if (input.interestId !== undefined && input.interestId !== null && input.interestId !== '') {
      interestId = limitedText(input.interestId, 160);
      if (!findScoped(draft, 'interests', scope, interestId)) return fail('interest-not-found');
    }
    const planId = context.ids?.planId
      ? String(context.ids.planId)
      : newIdentifier('dplan', takenIds(draft, 'plans'));
    const plan = {
      planId,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      subject,
      owner: subject,
      title,
      kind,
      date,
      endDate,
      timeZone,
      time,
      status: 'active',
      tags: normalizeTags(input.tags),
      note: limitedText(input.note, 4000),
      interestId,
      progress,
      interrupt: null,
      interruption: null,
      interruptions: [],
      jLinks: [],
      jLink: null,
      lifeLinks: [],
      lifeLink: null,
      createdBy: cloneJson(context.actor),
      createdAtUtcMs: context.nowMs,
      updatedAtUtcMs: context.nowMs,
      revision: 0,
      events: [],
      ...(context.proposal ? {
        proposedBy: cloneJson(context.proposal.proposedBy),
        proposalId: context.proposal.proposalId,
        origin: {
          kind: 'agent-proposal',
          proposalId: context.proposal.proposalId,
          proposedBy: cloneJson(context.proposal.proposedBy),
        },
      } : { origin: { kind: 'user' } }),
    };
    draft.plans.push(plan);
    return { ok: true, result: { planId } };
  }

  async function editPlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (plan.status === 'archived') return fail('plan-archived');
    if (input.subject !== undefined && normalizeSubject(input.subject) !== plan.subject) {
      return fail('plan-subject-immutable');
    }
    const updates = {};
    if (Object.hasOwn(input, 'title')) {
      const title = limitedText(input.title, 200);
      if (!title) return fail('plan-title-required');
      if (title !== plan.title) updates.title = title;
    }
    if (Object.hasOwn(input, 'kind')) {
      const kind = limitedText(input.kind, 60);
      if (!kind) return fail('invalid-plan-kind');
      if (kind !== plan.kind) updates.kind = kind;
    }
    if (Object.hasOwn(input, 'note')) {
      const note = limitedText(input.note, 4000);
      if (note !== plan.note) updates.note = note;
    }
    if (Object.hasOwn(input, 'tags')) {
      const tags = normalizeTags(input.tags);
      if (canonicalJson(tags) !== canonicalJson(plan.tags)) updates.tags = tags;
    }
    if (Object.hasOwn(input, 'timeZone') || Object.hasOwn(input, 'timezone')) {
      const timeZone = limitedText(input.timeZone ?? input.timezone, 80);
      if (!timeZone || !isValidTimeZone(timeZone)) return fail('invalid-time-zone');
      if (timeZone !== plan.timeZone) updates.timeZone = timeZone;
    }
    let date = plan.date;
    if (Object.hasOwn(input, 'date') || Object.hasOwn(input, 'localDate') || Object.hasOwn(input, 'scheduledDate')) {
      const raw = input.date ?? input.localDate ?? input.scheduledDate;
      date = typeof raw === 'string' ? raw.trim() : '';
      if (!isValidLocalDate(date)) return fail('invalid-date');
      if (date !== plan.date) updates.date = date;
    }
    if (Object.hasOwn(input, 'endDate')) {
      let endDate = input.endDate;
      if (endDate === null || endDate === '' || endDate === undefined) endDate = null;
      else {
        endDate = typeof endDate === 'string' ? endDate.trim() : '';
        if (!isValidLocalDate(endDate) || endDate < date) return fail('invalid-end-date');
      }
      if (endDate !== plan.endDate) updates.endDate = endDate;
    } else if (updates.date && plan.endDate && plan.endDate < date) {
      return fail('invalid-end-date');
    }
    if (Object.hasOwn(input, 'time')) {
      let time = input.time;
      if (time === null || time === '' || time === undefined) time = null;
      else {
        time = typeof time === 'string' ? time.trim() : '';
        if (!isValidClockTime(time)) return fail('invalid-time');
      }
      if (time !== plan.time) updates.time = time;
    }
    if (Object.hasOwn(input, 'interestId')) {
      let interestId = input.interestId;
      if (interestId === null || interestId === '' || interestId === undefined) interestId = null;
      else {
        interestId = limitedText(interestId, 160);
        if (!findScoped(draft, 'interests', scope, interestId)) return fail('interest-not-found');
      }
      if (interestId !== plan.interestId) updates.interestId = interestId;
    }
    if (Object.keys(updates).length === 0) return fail('no-change');
    Object.assign(plan, updates);
    return { ok: true, result: { planId: plan.planId } };
  }

  async function reschedulePlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    const fromDate = plan.date;
    if (!['active', 'paused'].includes(plan.status)) return fail('plan-state-conflict');
    const rawDate = input.date ?? input.toDate ?? input.newDate ?? input.targetDate ?? input.scheduledDate;
    if (typeof rawDate !== 'string' || !rawDate.trim()) return fail('date-required');
    const date = rawDate.trim();
    if (!isValidLocalDate(date)) return fail('invalid-date');
    const updates = {};
    if (date !== plan.date) updates.date = date;
    if (Object.hasOwn(input, 'timeZone') || Object.hasOwn(input, 'timezone')) {
      const timeZone = limitedText(input.timeZone ?? input.timezone, 80);
      if (!timeZone || !isValidTimeZone(timeZone)) return fail('invalid-time-zone');
      if (timeZone !== plan.timeZone) updates.timeZone = timeZone;
    }
    if (Object.hasOwn(input, 'time')) {
      let time = input.time;
      if (time === null || time === '' || time === undefined) time = null;
      else {
        time = typeof time === 'string' ? time.trim() : '';
        if (!isValidClockTime(time)) return fail('invalid-time');
      }
      if (time !== plan.time) updates.time = time;
    }
    if (Object.keys(updates).length === 0) return fail('no-change');
    const linkedEnd = updates.date && plan.endDate ? plan.endDate : (Object.hasOwn(input, 'endDate') ? input.endDate : plan.endDate);
    if (Object.hasOwn(input, 'endDate')) {
      let endDate = input.endDate;
      if (endDate === null || endDate === '' || endDate === undefined) endDate = null;
      else {
        endDate = typeof endDate === 'string' ? endDate.trim() : '';
        if (!isValidLocalDate(endDate) || endDate < date) return fail('invalid-end-date');
      }
      if (endDate !== plan.endDate) updates.endDate = endDate;
    } else if (linkedEnd && linkedEnd < (updates.date ?? plan.date)) {
      return fail('invalid-end-date');
    }
    Object.assign(plan, updates);
    return { ok: true, result: { planId: plan.planId, fromDate, toDate: updates.date ?? fromDate } };
  }

  async function pausePlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (plan.status === 'paused') return fail('plan-already-paused');
    if (plan.status !== 'active') return fail('plan-state-conflict');
    const entry = makeInterruption(plan, context, 'pause');
    plan.status = 'paused';
    plan.pausedAtUtcMs = context.nowMs;
    plan.pauseReason = entry.reason;
    rememberInterruption(plan, entry);
    return { ok: true, result: { planId: plan.planId, reason: entry.reason, progressBefore: cloneJson(entry.progressBefore) } };
  }

  async function resumePlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (plan.status !== 'paused') return fail('plan-not-paused');
    plan.status = 'active';
    plan.resumedAtUtcMs = context.nowMs;
    plan.resumeReason = context.reason.text ?? context.reason.code ?? null;
    markResumed(plan, context.nowMs, context.actor);
    return { ok: true, result: { planId: plan.planId, progress: cloneJson(plan.progress), progressBeforeInterruption: cloneJson(plan.interrupt?.progressBefore ?? null) } };
  }

  async function cancelPlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (!['active', 'paused'].includes(plan.status)) return fail('plan-state-conflict');
    const entry = makeInterruption(plan, context, 'cancel');
    plan.previousStatus = plan.status;
    plan.status = 'cancelled';
    plan.cancelledAtUtcMs = context.nowMs;
    plan.cancelReason = entry.reason;
    plan.cancelReasonCode = context.reason.code;
    rememberInterruption(plan, entry);
    return { ok: true, result: { planId: plan.planId, reason: entry.reason, progressBefore: cloneJson(entry.progressBefore) } };
  }

  async function restorePlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (!['cancelled', 'archived'].includes(plan.status)) return fail('plan-not-restorable');
    const fromStatus = plan.status;
    const target = ['active', 'paused', 'completed'].includes(plan.previousStatus) ? plan.previousStatus : 'active';
    plan.status = target;
    plan.restoredAtUtcMs = context.nowMs;
    plan.restoreReason = context.reason.text ?? context.reason.code ?? null;
    if (Object.hasOwn(plan, 'lastRestoredFromStatus')) plan.lastRestoredFromStatus = fromStatus;
    else plan.lastRestoredFromStatus = fromStatus;
    return { ok: true, result: { planId: plan.planId, status: plan.status, restoredFrom: fromStatus } };
  }

  async function archivePlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (plan.status === 'archived') return fail('plan-already-archived');
    plan.previousStatus = plan.status;
    plan.status = 'archived';
    plan.archivedAtUtcMs = context.nowMs;
    plan.archiveReason = context.reason.text ?? context.reason.code ?? null;
    return { ok: true, result: { planId: plan.planId, status: plan.status } };
  }

  async function progressPlan(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    if (plan.status === 'archived') return fail('plan-archived');
    const progressed = requireProgressValue(input, context);
    if (!progressed.ok) return progressed;
    if (progressContentEqual(plan.progress, progressed.progress)) return fail('no-change');
    plan.progress = progressed.progress;
    return { ok: true, result: { planId: plan.planId, progress: cloneJson(plan.progress) } };
  }

  async function recordAttempt(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    const occurrenceDate = limitedText(input.occurrenceDate ?? input.date, 20) || plan.date;
    if (!isValidLocalDate(occurrenceDate)) return fail('invalid-occurrence-date');
    const occurrenceKey = planOccurrenceKey(plan.planId, occurrenceDate);
    const sourceEventId = firstText(input.sourceEventId, input.lifeEventId, input.eventId, input.sourceRef, input.entryId);
    const trigger = limitedText(input.trigger ?? input.triggerKind ?? 'manual', 80) || 'manual';
    const source = limitedText(input.source ?? input.sourceKind ?? trigger, 80) || 'manual';
    const status = normalizeAttemptStatus(input.status ?? input.outcome ?? 'attempted');
    if (!status) return fail('invalid-attempt-status');
    if (sourceEventId) {
      const existing = draft.attempts.find((attempt) => attempt.workspaceId === scope.workspaceId
        && attempt.contextAudience === 'owner' && attempt.planId === plan.planId
        && attempt.occurrenceKey === occurrenceKey && attempt.sourceEventId === sourceEventId);
      if (existing) {
        return {
          ok: true,
          duplicate: true,
          result: {
            duplicate: true, planId: plan.planId, attemptId: existing.attemptId,
            occurrenceKey, sourceEventId, attempt: cloneJson(existing), duplicateRecord: cloneJson(existing),
          },
        };
      }
    }
    const attemptId = context.ids?.attemptId
      ? String(context.ids.attemptId) : newIdentifier('datt', takenIds(draft, 'attempts'));
    const nowMs = context.nowMs;
    const attempt = {
      attemptId,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      planId: plan.planId,
      occurrenceKey,
      occurrenceDate,
      startedAtUtcMs: finiteNumber(input.startedAtUtcMs, input.startedAt) ?? nowMs,
      endedAtUtcMs: finiteNumber(input.endedAtUtcMs, input.endedAt),
      trigger,
      source,
      status,
      outcome: status,
      sourceEventId: sourceEventId ?? null,
      eventId: sourceEventId ?? null,
      actor: cloneJson(context.actor),
      evidenceRef: sanitizeEvidence(input.evidenceRef ?? input.evidence ?? null),
      note: limitedText(input.note, 2000),
      simulated: input.simulated === true || source.toLowerCase() === 'simulated',
      resultIds: [],
      lastResultId: null,
      createdAtUtcMs: nowMs,
      updatedAtUtcMs: nowMs,
      revision: 1,
    };
    draft.attempts.push(attempt);
    return { ok: true, result: { attemptId, planId: plan.planId, occurrenceKey, status } };
  }

  async function recordResult(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    let attempt = null;
    if (input.attemptId !== undefined && input.attemptId !== null && input.attemptId !== '') {
      const attemptId = limitedText(input.attemptId, 160);
      attempt = draft.attempts.find((item) => item.attemptId === attemptId
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (!attempt) return fail('attempt-not-found');
      if (attempt.planId !== plan.planId) return fail('attempt-plan-mismatch');
    }
    const simulated = input.simulated === true || input.simulation === true
      || ['simulated', 'simulation', 'synthetic'].includes(String(input.source ?? '').toLowerCase());
    const manualFlag = input.manualConfirmed === true || input.manual === true
      || input.manualComplete === true || input.completedByUser === true;
    const verifiedHint = input.verifiedLocal === true || input.localReadback === true
      || input.readBack === true || input.readback === true || input.verifiedByLocal === true;
    const sourceInput = input.source ?? input.kind
      ?? (simulated ? 'simulated' : manualFlag ? 'manual-confirmed' : verifiedHint ? 'verified-local-readback' : undefined);
    const source = normalizeResultSource(sourceInput, { simulated, manual: manualFlag });
    let requestedOutcome;
    if (Object.hasOwn(input, 'outcome') || Object.hasOwn(input, 'status') || typeof input.result === 'string') {
      requestedOutcome = normalizeResultOutcome(input.outcome ?? input.status ?? input.result);
      if (!requestedOutcome) return fail('invalid-result-outcome');
    } else {
      requestedOutcome = (source === 'manual-confirmed' || source === 'verified-local-readback') ? 'succeeded' : 'unknown';
    }
    let confirmedBy = null;
    if (source === 'manual-confirmed') {
      const rawConfirmer = input.confirmedBy ?? input.confirmer;
      if (isRecord(input.actor) && input.actor.kind === 'agent') return fail('manual-confirmation-requires-user');
      if (typeof input.actorKind === 'string' && input.actorKind.trim().toLowerCase() === 'agent') {
        return fail('manual-confirmation-requires-user');
      }
      let confirmerId = 'owner';
      let via = 'manual-confirm';
      if (isRecord(rawConfirmer)) {
        const kind = typeof rawConfirmer.kind === 'string' ? rawConfirmer.kind : 'user';
        if (kind !== 'user') return fail('manual-confirmation-requires-user');
        confirmerId = limitedText(rawConfirmer.id, 160) || 'owner';
        via = limitedText(rawConfirmer.via, 80) || via;
      } else if (typeof rawConfirmer === 'string' && rawConfirmer.trim()) {
        if (rawConfirmer.trim().toLowerCase() === 'agent') return fail('manual-confirmation-requires-user');
        confirmerId = rawConfirmer.trim().slice(0, 160);
      } else if (rawConfirmer !== undefined && rawConfirmer !== null) {
        return fail('invalid-confirmer');
      }
      confirmedBy = { kind: 'user', id: confirmerId, via };
    }
    const rawEvidence = Object.hasOwn(input, 'evidence') ? input.evidence : null;
    let verification = null;
    let verified = false;
    if (source === 'verified-local-readback') {
      if (rawEvidence === null || rawEvidence === undefined || rawEvidence === '') return fail('evidence-required');
      if (typeof verifyLocalEvidence !== 'function') return fail('local-verifier-unavailable');
      let rawVerification;
      try {
        rawVerification = await verifyLocalEvidence(
          { ...scope, contextAudience: 'owner' },
          cloneJson(rawEvidence),
        );
      } catch {
        rawVerification = { ok: false, code: 'verification-failed' };
      }
      verification = { ...normalizeVerification(rawVerification), source: 'local-verifier', checkedAtUtcMs: context.nowMs };
      verified = verification.verified === true;
    }
    const evidence = sanitizeEvidence(rawEvidence);
    const warnings = [];
    if (source === 'simulated') warnings.push('simulated-never-counts-as-success');
    else if (requestedOutcome === 'succeeded'
      && source === 'verified-local-readback' && !verified) warnings.push('local-evidence-not-verified');
    else if (requestedOutcome === 'succeeded' && source === 'observation') warnings.push('observation-is-not-completion');
    const countsAsSuccess = requestedOutcome === 'succeeded'
      && source !== 'simulated' && simulated !== true
      && (source === 'manual-confirmed' || (source === 'verified-local-readback' && verified === true));
    const outcome = requestedOutcome === 'succeeded' && !countsAsSuccess ? 'unknown' : requestedOutcome;
    const occurrenceKey = attempt?.occurrenceKey ?? planOccurrenceKey(plan.planId, isValidLocalDate(input.occurrenceDate)
      ? input.occurrenceDate : plan.date);
    const resultId = context.ids?.resultId
      ? String(context.ids.resultId) : newIdentifier('dres', takenIds(draft, 'results'));
    const nowMs = context.nowMs;
    const result = {
      resultId,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      planId: plan.planId,
      attemptId: attempt?.attemptId ?? null,
      occurrenceKey,
      source,
      kind: source,
      requestedOutcome,
      outcome,
      simulated: source === 'simulated' || simulated === true,
      verified,
      countsAsSuccess,
      success: countsAsSuccess,
      manual: source === 'manual-confirmed',
      readBack: verified,
      confirmedBy,
      confirmedById: confirmedBy?.id ?? null,
      evidence,
      verification,
      reasonCode: limitedText(input.reasonCode, 120) || null,
      reasonText: limitedText(firstText(input.reasonText, input.reason) ?? '', 1000) || null,
      note: limitedText(input.note, 2000),
      recordedBy: cloneJson(context.actor),
      recordedAtUtcMs: nowMs,
      createdAtUtcMs: nowMs,
      updatedAtUtcMs: nowMs,
      revision: 1,
    };
    draft.results.push(result);
    if (attempt) {
      attempt.status = outcome === 'succeeded' ? 'completed'
        : outcome === 'failed' ? 'failed'
          : outcome === 'not-run' ? 'skipped'
            : outcome === 'attempted' ? 'attempted' : 'unknown';
      attempt.resultIds = [...(attempt.resultIds ?? []), resultId];
      attempt.lastResultId = resultId;
      attempt.endedAtUtcMs = attempt.endedAtUtcMs ?? nowMs;
      attempt.updatedAtUtcMs = nowMs;
      attempt.revision = (attempt.revision ?? 1) + 1;
    }
    if (countsAsSuccess && ['active', 'paused'].includes(plan.status)) {
      plan.status = 'completed';
      plan.completedAtUtcMs = nowMs;
      plan.completedByResultId = resultId;
      plan.completedBy = cloneJson(context.actor);
    }
    return {
      ok: true,
      warnings,
      result: {
        resultId, planId: plan.planId, attemptId: attempt?.attemptId ?? null,
        source, requestedOutcome, outcome, simulated: result.simulated,
        verified, countsAsSuccess, success: countsAsSuccess, confirmedBy, evidence, verification,
      },
    };
  }

  async function linkJ(draft, scope, input, context) {
    let kind = 'plans';
    let target = null;
    if (nonEmptyText(input.planId)) {
      const found = requireRecord(draft, 'plans', scope, input);
      if (!found.ok) return found;
      target = found.record;
    } else if (nonEmptyText(input.interestId)) {
      const found = requireRecord(draft, 'interests', scope, input);
      if (!found.ok) return found;
      kind = 'interests';
      target = found.record;
    } else return fail('target-required');
    const nested = isRecord(input.jLink) ? input.jLink
      : (isRecord(input.ref) ? input.ref
        : (isRecord(input.evidence) ? input.evidence : null));
    const read = (key) => {
      const direct = input[key];
      if (typeof direct === 'string' && direct.trim()) return direct.trim().slice(0, 240);
      const alt = nested?.[key];
      return typeof alt === 'string' && alt.trim() ? alt.trim().slice(0, 240) : null;
    };
    const fields = {
      noteId: read('noteId') ?? read('jNoteId'),
      directionId: read('directionId') ?? read('jDirectionId'),
      runId: read('runId') ?? read('jRunId'),
      sourceId: read('sourceId'),
      refId: read('refId') ?? read('jRef'),
    };
    if (typeof input.ref === 'string' && input.ref.trim() && !fields.refId) fields.refId = input.ref.trim().slice(0, 240);
    if (!fields.noteId && !fields.directionId && !fields.runId && !fields.sourceId && !fields.refId) {
      return fail('j-reference-required');
    }
    const comparable = canonicalJson({
      noteId: fields.noteId ?? null, directionId: fields.directionId ?? null,
      runId: fields.runId ?? null, sourceId: fields.sourceId ?? null, refId: fields.refId ?? null,
    });
    const existing = (target.jLinks ?? []).find((link) => canonicalJson({
      noteId: link.noteId ?? null, directionId: link.directionId ?? null,
      runId: link.runId ?? null, sourceId: link.sourceId ?? null, refId: link.refId ?? null,
    }) === comparable);
    if (existing) {
      return {
        ok: true, duplicate: true,
        result: {
          duplicate: true,
          ...(kind === 'plans' ? { planId: target.planId } : { interestId: target.interestId }),
          link: cloneJson(existing), duplicateRecord: cloneJson(existing),
        },
      };
    }
    const link = {
      linkId: `djlink_${randomUUID()}`,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      ...fields,
      addedAtUtcMs: context.nowMs,
      addedBy: cloneJson(context.actor),
    };
    if (!Array.isArray(target.jLinks)) target.jLinks = [];
    target.jLinks.push(link);
    target.jLink = cloneJson(link);
    return {
      ok: true,
      result: kind === 'plans'
        ? { planId: target.planId, link: cloneJson(link), jLink: cloneJson(link) }
        : { interestId: target.interestId, link: cloneJson(link), jLink: cloneJson(link) },
    };
  }

  async function linkLife(draft, scope, input, context) {
    const found = requireRecord(draft, 'plans', scope, input);
    if (!found.ok) return found;
    const plan = found.record;
    const eventId = firstText(input.eventId, input.lifeEventId, input.sourceEventId);
    const entryId = firstText(input.entryId, input.lifeEntryId, input.lifeId);
    if (!eventId && !entryId) return fail('life-reference-required');
    const existing = (plan.lifeLinks ?? []).find((link) => (eventId && link.eventId === eventId)
      || (entryId && link.entryId === entryId));
    if (existing) {
      return {
        ok: true, duplicate: true,
        result: {
          duplicate: true, planId: plan.planId, link: cloneJson(existing),
          duplicateRecord: cloneJson(existing),
        },
      };
    }
    if (typeof readLifeEntry !== 'function') return fail('life-reader-unavailable');
    let rawObservation;
    try {
      rawObservation = await readLifeEntry({ ...scope, contextAudience: 'owner' }, {
        eventId: eventId ?? null, entryId: entryId ?? null, planId: plan.planId,
      });
    } catch {
      return fail('life-readback-failed');
    }
    const normalized = normalizeLifeObservation(rawObservation, {
      eventId: eventId ?? null, entryId: entryId ?? null, nowMs: context.nowMs,
    });
    if (!normalized.ok) return normalized;
    const observation = normalized.observation;
    const link = {
      linkId: `dlife_${randomUUID()}`,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      eventId: eventId ?? observation.eventId ?? null,
      entryId: entryId ?? observation.entryId ?? null,
      kind: observation.kind ?? null,
      linkedAtUtcMs: context.nowMs,
      linkedBy: cloneJson(context.actor),
      observation: cloneJson(observation),
    };
    if (!Array.isArray(plan.lifeLinks)) plan.lifeLinks = [];
    plan.lifeLinks.push(link);
    plan.lifeLink = cloneJson(link);
    return { ok: true, result: { planId: plan.planId, link: cloneJson(link), lifeObservation: cloneJson(observation) } };
  }

  async function createInterest(draft, scope, input, context) {
    const label = limitedText(input.label ?? input.name ?? input.title, 200);
    if (!label) return fail('interest-label-required');
    const progress = normalizeProgress(input.progress ?? input.progressText ?? null, context.nowMs, context.actor);
    if (!progress) return fail('invalid-progress');
    const interestId = context.ids?.interestId
      ? String(context.ids.interestId) : newIdentifier('dintr', takenIds(draft, 'interests'));
    const interest = {
      interestId,
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      label,
      tags: normalizeTags(input.tags),
      status: 'active',
      progress,
      interrupt: null,
      interruption: null,
      interruptions: [],
      jLinks: [],
      jLink: null,
      createdBy: cloneJson(context.actor),
      createdAtUtcMs: context.nowMs,
      updatedAtUtcMs: context.nowMs,
      revision: 0,
      events: [],
    };
    draft.interests.push(interest);
    return { ok: true, result: { interestId } };
  }

  async function editInterest(draft, scope, input, context) {
    const found = requireRecord(draft, 'interests', scope, input);
    if (!found.ok) return found;
    const interest = found.record;
    const updates = {};
    if (Object.hasOwn(input, 'label') || Object.hasOwn(input, 'name') || Object.hasOwn(input, 'title')) {
      const label = limitedText(input.label ?? input.name ?? input.title, 200);
      if (!label) return fail('interest-label-required');
      if (label !== interest.label) updates.label = label;
    }
    if (Object.hasOwn(input, 'tags')) {
      const tags = normalizeTags(input.tags);
      if (canonicalJson(tags) !== canonicalJson(interest.tags)) updates.tags = tags;
    }
    if (Object.keys(updates).length === 0) return fail('no-change');
    Object.assign(interest, updates);
    return { ok: true, result: { interestId: interest.interestId } };
  }

  async function pauseInterest(draft, scope, input, context) {
    const found = requireRecord(draft, 'interests', scope, input);
    if (!found.ok) return found;
    const interest = found.record;
    if (interest.status === 'paused') return fail('interest-already-paused');
    if (interest.status !== 'active') return fail('interest-state-conflict');
    const entry = makeInterruption(interest, context, 'pause');
    interest.status = 'paused';
    interest.pausedAtUtcMs = context.nowMs;
    interest.pauseReason = entry.reason;
    rememberInterruption(interest, entry);
    return { ok: true, result: { interestId: interest.interestId, reason: entry.reason, progressBefore: cloneJson(entry.progressBefore) } };
  }

  async function resumeInterest(draft, scope, input, context) {
    const found = requireRecord(draft, 'interests', scope, input);
    if (!found.ok) return found;
    const interest = found.record;
    if (interest.status !== 'paused') return fail('interest-not-paused');
    interest.status = 'active';
    interest.resumedAtUtcMs = context.nowMs;
    markResumed(interest, context.nowMs, context.actor);
    return { ok: true, result: { interestId: interest.interestId, progress: cloneJson(interest.progress), progressBeforeInterruption: cloneJson(interest.interrupt?.progressBefore ?? null) } };
  }

  async function progressInterest(draft, scope, input, context) {
    const found = requireRecord(draft, 'interests', scope, input);
    if (!found.ok) return found;
    const interest = found.record;
    const progressed = requireProgressValue(input, context);
    if (!progressed.ok) return progressed;
    if (progressContentEqual(interest.progress, progressed.progress)) return fail('no-change');
    interest.progress = progressed.progress;
    return { ok: true, result: { interestId: interest.interestId, progress: cloneJson(interest.progress) } };
  }

  async function importBundle(draft, scope, input) {
    const bundle = isRecord(input.bundle) ? input.bundle : input;
    if (!isRecord(bundle) || bundle.format !== DAY_PLAN_EXPORT_FORMAT
      || bundle.schemaVersion !== DAY_PLAN_SCHEMA_VERSION) {
      return fail('import-invalid-format');
    }
    if (bundle.workspaceId !== undefined && bundle.workspaceId !== scope.workspaceId) {
      return fail('import-scope-mismatch');
    }
    if (bundle.contextAudience !== undefined && bundle.contextAudience !== 'owner') {
      return fail('import-scope-mismatch');
    }
    const ids = {};
    const imported = {};
    for (const kind of RECORD_COLLECTIONS) {
      const source = bundle[kind] ?? [];
      if (!Array.isArray(source)) return fail('import-invalid-format');
      ids[kind] = new Set();
      imported[kind] = [];
      for (const item of source) {
        if (!isRecord(item)) return fail('import-invalid-record');
        const idField = recordIdField(kind);
        const id = item[idField];
        if (!nonEmptyText(id) || ids[kind].has(id)) return fail('import-invalid-record');
        ids[kind].add(id);
        if (draft[kind].some((entry) => entry[idField] === id)) return fail('import-conflict');
        if ((item.workspaceId !== undefined && item.workspaceId !== scope.workspaceId)
          || (item.contextAudience !== undefined && item.contextAudience !== 'owner')) {
          return fail('import-scope-mismatch');
        }
        const rewritten = cloneJson(item);
        rewritten.workspaceId = scope.workspaceId;
        rewritten.contextAudience = 'owner';
        imported[kind].push(rewritten);
      }
    }
    const candidate = cloneJson(draft);
    for (const kind of RECORD_COLLECTIONS) candidate[kind].push(...imported[kind]);
    const checked = validateDayPlanState(candidate);
    if (!checked.ok) return fail('import-invalid-record');
    for (const kind of RECORD_COLLECTIONS) draft[kind].push(...imported[kind]);
    const counts = Object.fromEntries(RECORD_COLLECTIONS.map((kind) => [kind, imported[kind].length]));
    return { ok: true, result: { imported: counts } };
  }

  // --- generic action wrapper -----------------------------------------------------------------

  async function executeAction(draft, scope, action, input, context) {
    const before = snapshotCollections(draft);
    const baseRevision = draft.revision;
    const actionId = newIdentifier('dact', takenIds(draft, 'actions'));
    let outcome;
    switch (action) {
      case 'create-plan': outcome = await createPlan(draft, scope, input, context); break;
      case 'edit-plan': outcome = await editPlan(draft, scope, input, context); break;
      case 'reschedule-plan': outcome = await reschedulePlan(draft, scope, input, context); break;
      case 'pause-plan': outcome = await pausePlan(draft, scope, input, context); break;
      case 'resume-plan': outcome = await resumePlan(draft, scope, input, context); break;
      case 'cancel-plan': outcome = await cancelPlan(draft, scope, input, context); break;
      case 'restore-plan': outcome = await restorePlan(draft, scope, input, context); break;
      case 'archive-plan': outcome = await archivePlan(draft, scope, input, context); break;
      case 'progress-plan': outcome = await progressPlan(draft, scope, input, context); break;
      case 'record-attempt': outcome = await recordAttempt(draft, scope, input, context); break;
      case 'record-result': outcome = await recordResult(draft, scope, input, context); break;
      case 'link-j': outcome = await linkJ(draft, scope, input, context); break;
      case 'link-life': outcome = await linkLife(draft, scope, input, context); break;
      case 'create-interest': outcome = await createInterest(draft, scope, input, context); break;
      case 'edit-interest': outcome = await editInterest(draft, scope, input, context); break;
      case 'pause-interest': outcome = await pauseInterest(draft, scope, input, context); break;
      case 'resume-interest': outcome = await resumeInterest(draft, scope, input, context); break;
      case 'progress-interest': outcome = await progressInterest(draft, scope, input, context); break;
      case 'import': outcome = await importBundle(draft, scope, input, context); break;
      default: return fail('action-not-supported');
    }
    if (!outcome || outcome.ok !== true) return outcome ?? fail('action-failed');
    if (outcome.duplicate === true) {
      return {
        ok: true, duplicate: true, action, actionId: null, baseRevision,
        result: cloneJson(outcome.result ?? {}), changes: [], before: {}, after: {},
        warnings: [...new Set(['duplicate-existing-record', ...(outcome.warnings ?? [])])],
      };
    }
    const provisional = snapshotCollections(draft);
    let changes = diffCollections(before, provisional);
    if (changes.length === 0) return fail('no-change');
    for (const change of changes) {
      if (change.after === null) continue;
      if (change.kind !== 'plans' && change.kind !== 'interests') continue;
      const record = findScoped(draft, change.kind, scope, change.id);
      if (!record) continue;
      const diff = fieldDiff(change.before, change.after);
      if (change.before === null) {
        record.revision = 1;
        record.updatedAtUtcMs = context.nowMs;
        if (!Array.isArray(record.events)) record.events = [];
        record.events.push({
          eventId: `dpevt_${randomUUID()}`,
          actionId,
          action,
          atUtcMs: context.nowMs,
          actor: cloneJson(context.actor),
          reasonCode: context.reason?.code ?? null,
          reasonText: context.reason?.text ?? null,
          ...(context.proposalId ? { proposalId: context.proposalId } : {}),
          diff,
        });
      } else if (diff.length > 0) {
        record.revision = (change.before.revision ?? 0) + 1;
        record.updatedAtUtcMs = context.nowMs;
        record.events.push({
          eventId: `dpevt_${randomUUID()}`,
          actionId,
          action,
          atUtcMs: context.nowMs,
          actor: cloneJson(context.actor),
          reasonCode: context.reason?.code ?? null,
          reasonText: context.reason?.text ?? null,
          ...(context.proposalId ? { proposalId: context.proposalId } : {}),
          diff,
        });
      }
    }
    const after = snapshotCollections(draft);
    changes = diffCollections(before, after);
    if (changes.length === 0) return fail('no-change');
    draft.revision = baseRevision + 1;
    const result = cloneJson(outcome.result ?? {});
    attachResultRecords(result, draft, scope);
    const warnings = [...new Set(outcome.warnings ?? [])];
    const actionRecord = {
      actionId,
      action,
      status: 'applied',
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      originSessionId: scope.sessionId,
      createdAtUtcMs: context.nowMs,
      appliedAtUtcMs: context.nowMs,
      baseRevision,
      afterRevision: draft.revision,
      actor: cloneJson(context.actor),
      ...(context.proposalId ? { proposalId: context.proposalId } : {}),
      result: cloneJson(result),
      warnings: cloneJson(warnings),
      changes: cloneJson(changes),
      before: groupChanges(changes, 'before'),
      after: groupChanges(changes, 'after'),
    };
    if (context.persistAction !== false) draft.actions.push(actionRecord);
    return {
      ok: true, action: action, actionId, baseRevision, afterRevision: draft.revision,
      result, changes: cloneJson(changes), before: cloneJson(actionRecord.before),
      after: cloneJson(actionRecord.after), warnings: cloneJson(warnings), actionRecord,
    };
  }

  function attachResultRecords(result, draft, scope) {
    if (!isRecord(result)) return;
    const lookup = [
      ['planId', 'plans', 'plan', 'planId'],
      ['interestId', 'interests', 'interest', 'interestId'],
      ['attemptId', 'attempts', 'attempt', 'attemptId'],
      ['resultId', 'results', 'result', 'resultId'],
    ];
    for (const [resultKey, kind, alias, idField] of lookup) {
      if (!nonEmptyText(result[resultKey])) continue;
      const record = draft[kind].find((item) => item[idField] === result[resultKey]
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (record) result[alias] = cloneJson(record);
    }
  }

  function pickPrimary(action, changes, result) {
    const kindOrder = action === 'record-result' ? ['results', 'plans', 'attempts']
      : action === 'record-attempt' ? ['attempts', 'plans']
        : action.includes('interest') ? ['interests', 'plans', 'attempts', 'results']
          : ['plans', 'interests', 'attempts', 'results', 'proposals'];
    for (const kind of kindOrder) {
      const found = changes.filter((change) => change.kind === kind);
      if (found.length > 0) return found[found.length - 1];
    }
    if (isRecord(result)) {
      if (result.plan) return { kind: 'plans', id: result.planId ?? result.plan.planId, before: null, after: result.plan };
      if (result.interest) return { kind: 'interests', id: result.interestId ?? result.interest.interestId, before: null, after: result.interest };
      if (result.attempt) return { kind: 'attempts', id: result.attemptId ?? result.attempt.attemptId, before: null, after: result.attempt };
      if (result.result) return { kind: 'results', id: result.resultId ?? result.result.resultId, before: null, after: result.result };
      if (result.duplicateRecord) return { kind: null, id: null, before: null, after: result.duplicateRecord };
    }
    return null;
  }

  function previewView(outcome) {
    const changes = outcome.changes ?? [];
    const primary = pickPrimary(outcome.action, changes, outcome.result);
    const before = primary?.before ?? null;
    const after = primary?.after ?? null;
    const warnings = [...new Set(outcome.warnings ?? [])];
    if (outcome.duplicate === true) warnings.push('duplicate-existing-record');
    return {
      action: outcome.action,
      target: primary && primary.kind ? { kind: primary.kind, id: primary.id } : null,
      before,
      after,
      diff: fieldDiff(before, after),
      changes: cloneJson(changes),
      warnings: [...new Set(warnings)],
      duplicate: outcome.duplicate === true,
      ...(outcome.result !== undefined ? { result: cloneJson(outcome.result) } : {}),
    };
  }

  function idsFromOutcome(outcome) {
    const result = outcome.result ?? {};
    const ids = {};
    if (!outcome.duplicate) {
      for (const key of ['planId', 'interestId', 'attemptId', 'resultId']) {
        if (nonEmptyText(result[key])) ids[key] = result[key];
      }
    }
    return ids;
  }

  // --- public API -----------------------------------------------------------------------------

  async function preview(scopeInput, actionInput, input = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const action = resolveActionName(actionInput);
    if (!action) return respond(scope, null, fail('action-unsupported'));
    if (!isRecord(input)) return respond(scope, null, fail('invalid-input'));
    let clonedInput;
    try { clonedInput = cloneJson(input); } catch { return respond(scope, null, fail('invalid-input')); }
    const atMs = currentMs();
    prunePreviews(atMs);
    const loaded = await readStateAsync();
    if (!loaded.ok) return respond(scope, null, loaded);
    let draft;
    try { draft = cloneJson(loaded.state); } catch { return respond(scope, loaded.state.revision, fail('day-plan-state-invalid')); }
    const baseRevision = draft.revision;
    const context = {
      scope, action, input: clonedInput, nowMs: atMs, actor: userActor(scope),
      reason: reasonForAction(action, clonedInput), proposal: null, proposalId: null,
      preview: true, ids: {}, persistAction: false,
    };
    const outcome = await executeAction(draft, scope, action, clonedInput, context);
    if (!outcome.ok) return respond(scope, baseRevision, outcome);
    let previewId;
    do { previewId = newIdentifier('dprev', new Set(previews.keys())); } while (previews.has(previewId));
    const confirmationToken = randomBytes(24).toString('base64url');
    const expiresAt = atMs + DAY_PLAN_PREVIEW_TTL_MS;
    const stored = {
      previewId,
      confirmationToken,
      expiresAt,
      createdAtUtcMs: atMs,
      scope: { workspaceId: scope.workspaceId, contextAudience: 'owner', originSessionId: scope.sessionId },
      action,
      input: clonedInput,
      baseRevision,
      ids: idsFromOutcome(outcome),
      preview: previewView(outcome),
    };
    previews.set(previewId, stored);
    return respond(scope, baseRevision, {
      ok: true, previewId, confirmationToken, expiresAt,
      expiresAtUtcMs: expiresAt, expiresAtIso: new Date(expiresAt).toISOString(),
      preview: stored.preview,
    });
  }

  async function apply(scopeInput, previewId, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!isRecord(options) || options.confirm !== true) return respond(scope, null, fail('confirmation-required'));
    if (!nonEmptyText(previewId)) return respond(scope, null, fail('preview-id-required'));
    const stored = previews.get(previewId);
    if (!stored || stored.scope.workspaceId !== scope.workspaceId) {
      return respond(scope, null, fail('preview-not-found'));
    }
    if (options.confirmationToken !== stored.confirmationToken) {
      return respond(scope, null, fail('confirmation-token-invalid'));
    }
    const atMs = currentMs();
    if (atMs >= stored.expiresAt) {
      previews.delete(previewId);
      return respond(scope, null, fail('preview-expired'));
    }
    const result = await runMutation(async (draft) => {
      if (draft.revision !== stored.baseRevision) {
        return fail('stale-preview', { currentRevision: draft.revision, baseRevision: stored.baseRevision });
      }
      const context = {
        scope, action: stored.action, input: cloneJson(stored.input), nowMs: atMs,
        actor: userActor(scope), reason: reasonForAction(stored.action, stored.input),
        proposal: null, proposalId: null, preview: false, ids: cloneJson(stored.ids),
        persistAction: true,
      };
      const outcome = await executeAction(draft, scope, stored.action, cloneJson(stored.input), context);
      if (!outcome.ok) return outcome;
      if (outcome.duplicate === true) {
        return {
          ok: true, noWrite: true, duplicate: true, action: stored.action,
          result: cloneJson(outcome.result ?? {}), revision: draft.revision,
          warnings: cloneJson(outcome.warnings ?? []),
        };
      }
      return {
        ok: true, state: draft, actionId: outcome.actionId, action: stored.action,
        result: cloneJson(outcome.result ?? {}), warnings: cloneJson(outcome.warnings ?? []),
      };
    });
    if (!result.ok) return respond(scope, result.currentRevision ?? stored.baseRevision, result);
    previews.delete(previewId);
    if (result.duplicate === true) {
      return respond(scope, result.revision, {
        ok: true, applied: false, duplicate: true, action: result.action,
        result: result.result, readBack: true, warnings: result.warnings,
      });
    }
    return respond(scope, result.revision, {
      ok: true, applied: true, actionId: result.actionId, action: result.action,
      result: result.result, readBack: true, warnings: result.warnings,
    });
  }

  function cancelPreview(scopeInput, previewId) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!nonEmptyText(previewId)) return respond(scope, null, fail('preview-id-required'));
    prunePreviews(currentMs());
    const stored = previews.get(previewId);
    if (!stored || stored.scope.workspaceId !== scope.workspaceId) {
      return respond(scope, null, fail('preview-not-found'));
    }
    previews.delete(previewId);
    return respond(scope, stored.baseRevision, { ok: true, cancelled: true });
  }

  function allReferencedByDraft(draft, kind, id, skip = {}) {
    const skipProposalIds = skip.proposals ?? new Set();
    const skipAttemptIds = skip.attempts ?? new Set();
    const skipResultIds = skip.results ?? new Set();
    if (kind === 'plans') {
      return draft.attempts.some((item) => item.planId === id && !skipAttemptIds.has(item.attemptId))
        || draft.results.some((item) => item.planId === id && !skipResultIds.has(item.resultId))
        || draft.proposals.some((item) => !skipProposalIds.has(item.proposalId)
          && (item.targetPlanId === id || item.resultPlanId === id));
    }
    if (kind === 'interests') {
      return draft.plans.some((item) => item.interestId === id);
    }
    if (kind === 'attempts') {
      return draft.results.some((item) => item.attemptId === id);
    }
    return false;
  }

  async function undo(scopeInput, actionIdInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!isRecord(options) || options.confirm !== true) return respond(scope, null, fail('confirmation-required'));
    if (!nonEmptyText(actionIdInput)) return respond(scope, null, fail('action-id-required'));
    const actionId = actionIdInput.trim();
    const atMs = currentMs();
    const result = await runMutation(async (draft) => {
      const actionRecord = draft.actions.find((item) => item.actionId === actionId
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (!actionRecord) return fail('action-not-found');
      if (actionRecord.status === 'undone') return fail('action-already-undone');
      if (actionRecord.status !== 'applied') return fail('action-not-applied');
      if (!Array.isArray(actionRecord.changes)) return fail('action-record-invalid');
      for (const change of actionRecord.changes) {
        if (change.after === null) continue;
        const current = findScoped(draft, change.kind, scope, change.id);
        if (!current || JSON.stringify(current) !== JSON.stringify(change.after)) {
          return fail('state-changed', {
            verified: false, actionId, target: { kind: change.kind, id: change.id },
          });
        }
      }
      const undoActor = userActor(scope, { via: 'undo' });
      const skippedProposalIds = new Set(actionRecord.changes
        .filter((entry) => entry.kind === 'proposals' && entry.before !== null)
        .map((entry) => entry.id));
      const createdInAction = {};
      for (const kind of RECORD_COLLECTIONS) createdInAction[kind] = new Set();
      for (const change of actionRecord.changes) {
        if (change.before === null) createdInAction[change.kind].add(change.id);
      }
      const archiveCreated = new Set();
      for (const change of actionRecord.changes) {
        if (change.before !== null) continue;
        if (change.kind !== 'plans' && change.kind !== 'interests') continue;
        if (allReferencedByDraft(draft, change.kind, change.id, {
          proposals: new Set([...skippedProposalIds, ...createdInAction.proposals]),
          attempts: createdInAction.attempts,
          results: createdInAction.results,
        })) {
          archiveCreated.add(`${change.kind}:${change.id}`);
        }
      }
      for (const change of actionRecord.changes) {
        const index = findIndex(draft, change.kind, change.id);
        if (change.before === null) {
          if (index < 0) continue;
          if (archiveCreated.has(`${change.kind}:${change.id}`)) {
            const current = draft[change.kind][index];
            const archived = cloneJson(current);
            archived.previousStatus = current.status;
            archived.status = 'archived';
            archived.archivedAtUtcMs = atMs;
            archived.archiveReason = 'undo-created';
            archived.lastUndoOfActionId = actionId;
            archived.revision = Math.max(current.revision ?? 1, 1) + 1;
            archived.updatedAtUtcMs = atMs;
            archived.events = [
              ...(Array.isArray(current.events) ? current.events.map(cloneJson) : []),
              {
                eventId: `dpevt_${randomUUID()}`,
                actionId,
                action: 'undo',
                atUtcMs: atMs,
                actor: cloneJson(undoActor),
                reasonCode: 'undo-created',
                reasonText: null,
                targetActionId: actionId,
                diff: fieldDiff(current, archived),
              },
            ];
            draft[change.kind][index] = archived;
          } else {
            draft[change.kind].splice(index, 1);
          }
          continue;
        }
        const kindField = change.kind === 'plans' ? 'planId' : change.kind === 'interests' ? 'interestId'
          : change.kind === 'attempts' ? 'attemptId' : change.kind === 'results' ? 'resultId' : 'proposalId';
        if (index < 0) return fail('state-changed', {
          verified: false, actionId, target: { kind: change.kind, id: change.id },
        });
        const current = draft[change.kind][index];
        const restored = cloneJson(change.before);
        restored[kindField] = change.id;
        restored.revision = Math.max(current.revision ?? 0, change.before.revision ?? 0) + 1;
        restored.updatedAtUtcMs = atMs;
        if (Array.isArray(current.events) || Array.isArray(change.before.events)) {
          const currentEvents = Array.isArray(current.events) ? current.events : [];
          restored.events = [
            ...currentEvents.map(cloneJson),
            {
              eventId: `dpevt_${randomUUID()}`,
              actionId,
              action: 'undo',
              atUtcMs: atMs,
              actor: cloneJson(undoActor),
              reasonCode: 'undo',
              reasonText: null,
              targetActionId: actionId,
              diff: fieldDiff(current, restored),
            },
          ];
        }
        draft[change.kind][index] = restored;
      }
      actionRecord.status = 'undone';
      actionRecord.undoneAtUtcMs = atMs;
      actionRecord.undoneBy = cloneJson(undoActor);
      draft.revision += 1;
      actionRecord.undoRevision = draft.revision;
      return {
        ok: true, state: draft, undone: true, actionId, action: actionRecord.action,
        result: { actionId, action: actionRecord.action },
      };
    });
    if (!result.ok) return respond(scope, result.currentRevision ?? null, result);
    return respond(scope, result.revision, {
      ok: true, undone: true, actionId: result.actionId, action: result.action,
      readBack: result.readBack === true,
    });
  }

  async function verify(scopeInput, actionIdInput) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!nonEmptyText(actionIdInput)) return respond(scope, null, fail('action-id-required'));
    const actionId = actionIdInput.trim();
    const loaded = await readStateAsync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const actionRecord = state.actions.find((item) => item.actionId === actionId
      && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
    if (!actionRecord) return respond(scope, state.revision, fail('action-not-found'));
    if (actionRecord.status === 'undone') {
      return respond(scope, state.revision, fail('action-undone', { verified: false }));
    }
    if (actionRecord.status !== 'applied') {
      return respond(scope, state.revision, fail('action-not-applied', { verified: false }));
    }
    for (const change of actionRecord.changes ?? []) {
      if (change.after === null) continue;
      const current = findScoped(state, change.kind, scope, change.id);
      if (!current || JSON.stringify(current) !== JSON.stringify(change.after)) {
        return respond(scope, state.revision, fail('state-changed', {
          verified: false, actionId, target: { kind: change.kind, id: change.id },
        }));
      }
    }
    const linkedResultId = actionRecord.result?.resultId;
    if (linkedResultId) {
      const resultRecord = state.results.find((item) => item.resultId === linkedResultId
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (resultRecord?.source === 'verified-local-readback') {
        if (typeof verifyLocalEvidence !== 'function') {
          return respond(scope, state.revision, fail('local-verifier-unavailable', { verified: false }));
        }
        let rawVerification;
        try {
          rawVerification = await verifyLocalEvidence({ ...scope, contextAudience: 'owner' }, cloneJson(resultRecord.evidence));
        } catch {
          rawVerification = { ok: false, code: 'verification-failed' };
        }
        const normalized = normalizeVerification(rawVerification);
        if (!normalized.verified) {
          return respond(scope, state.revision, fail('evidence-unavailable', {
            verified: false, actionId, evidenceVerification: { ...normalized, checkedAtUtcMs: currentMs() },
          }));
        }
      }
    }
    return respond(scope, state.revision, {
      ok: true, verified: true, actionId, action: actionRecord.action, readBack: true,
    });
  }

  function view(scopeInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const loaded = readStateSync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const opts = isRecord(options) ? options : {};
    const dayFilter = opts.date ?? opts.day;
    const fromDate = opts.from !== undefined ? opts.from : null;
    const toDate = opts.to !== undefined ? opts.to : null;
    if (dayFilter !== undefined && !isValidLocalDate(dayFilter)) {
      return respond(scope, state.revision, fail('invalid-date'));
    }
    if (fromDate !== null && !isValidLocalDate(fromDate)) return respond(scope, state.revision, fail('invalid-date'));
    if (toDate !== null && !isValidLocalDate(toDate)) return respond(scope, state.revision, fail('invalid-date'));
    if (fromDate !== null && toDate !== null && fromDate > toDate) {
      return respond(scope, state.revision, fail('invalid-date-range'));
    }
    const build = (legacy) => {
      let plans = state.plans.filter((plan) => plan.workspaceId === scope.workspaceId && plan.contextAudience === 'owner');
      if (dayFilter) plans = plans.filter((plan) => planCoversDate(plan, dayFilter));
      else if (fromDate || toDate) {
        const start = fromDate ?? toDate;
        const end = toDate ?? fromDate;
        plans = plans.filter((plan) => {
          const planStart = plan.date;
          const planEnd = plan.endDate ?? plan.date;
          return planStart <= end && planEnd >= start;
        });
      }
      if (opts.subject !== undefined) plans = plans.filter((plan) => plan.subject === opts.subject);
      if (opts.status !== undefined) plans = plans.filter((plan) => plan.status === opts.status);
      if (opts.includeArchived === false) plans = plans.filter((plan) => plan.status !== 'archived');
      if (opts.planId) plans = plans.filter((plan) => plan.planId === opts.planId);
      const planIds = new Set(plans.map((plan) => plan.planId));
      const planFiltered = Boolean(dayFilter || fromDate || toDate || opts.subject !== undefined
        || opts.status !== undefined || opts.includeArchived === false || opts.planId);
      const interests = state.interests.filter((interest) => interest.workspaceId === scope.workspaceId
        && interest.contextAudience === 'owner'
        && (opts.includeArchived !== false || interest.status !== 'archived'));
      let proposals = state.proposals.filter((proposal) => proposal.workspaceId === scope.workspaceId
        && proposal.contextAudience === 'owner');
      if (typeof opts.proposalStatus === 'string') proposals = proposals.filter((proposal) => proposal.status === opts.proposalStatus);
      let attempts = state.attempts.filter((attempt) => attempt.workspaceId === scope.workspaceId
        && attempt.contextAudience === 'owner'
        && (!planFiltered || planIds.has(attempt.planId)));
      let results = state.results.filter((result) => result.workspaceId === scope.workspaceId
        && result.contextAudience === 'owner'
        && (!planFiltered || planIds.has(result.planId)));
      if (opts.planId) {
        attempts = attempts.filter((attempt) => attempt.planId === opts.planId);
        results = results.filter((result) => result.planId === opts.planId);
      }
      return {
        ok: true,
        ...scopeMeta(scope, state.revision),
        revision: state.revision,
        date: dayFilter ?? null,
        ...((dayFilter || fromDate || toDate) ? { blank: plans.length === 0 } : {}),
        plans: cloneJson(plans),
        interests: cloneJson(interests),
        proposals: cloneJson(proposals),
        attempts: cloneJson(attempts),
        results: cloneJson(results),
        legacy,
        capabilities: {
          ownScheduler: false,
          automaticExecution: false,
          grantsExecution: false,
          modelCalls: false,
          network: false,
          timer: false,
        },
        ...(opts.includeActions === true ? { actions: cloneJson(state.actions.filter((action) => action.workspaceId === scope.workspaceId && action.contextAudience === 'owner')) } : {}),
      };
    };
    let legacyRaw = null;
    try {
      legacyRaw = typeof readLegacy === 'function'
        ? readLegacy({ ...scope, contextAudience: 'owner' }) : null;
    } catch {
      legacyRaw = { ok: false, code: 'legacy-read-failed' };
    }
    if (legacyRaw && typeof legacyRaw.then === 'function') {
      return Promise.resolve(legacyRaw)
        .then((value) => build(normalizeLegacyResult(value)))
        .catch(() => build(normalizeLegacyResult({ ok: false, code: 'legacy-read-failed' })));
    }
    return build(normalizeLegacyResult(legacyRaw));
  }

  function exportScope(scopeInput) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const loaded = readStateSync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const inScope = (item) => item.workspaceId === scope.workspaceId && item.contextAudience === 'owner';
    const bundle = {
      format: DAY_PLAN_EXPORT_FORMAT,
      schemaVersion: DAY_PLAN_SCHEMA_VERSION,
      exportedAtUtcMs: currentMs(),
      workspaceId: scope.workspaceId,
      contextAudience: 'owner',
      revision: state.revision,
      plans: cloneJson(state.plans.filter(inScope)),
      interests: cloneJson(state.interests.filter(inScope)),
      proposals: cloneJson(state.proposals.filter(inScope)),
      attempts: cloneJson(state.attempts.filter(inScope)),
      results: cloneJson(state.results.filter(inScope)),
      actions: cloneJson(state.actions.filter(inScope)),
    };
    return respond(scope, state.revision, { ok: true, bundle });
  }

  async function proposePlan(scopeInput, actorId, input = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const actor = typeof actorId === 'string' ? actorId.trim().slice(0, 160)
      : (isRecord(actorId) && typeof actorId.id === 'string' ? actorId.id.trim().slice(0, 160) : '');
    if (!actor) return respond(scope, null, fail('actor-required'));
    if (!isRecord(input)) return respond(scope, null, fail('invalid-input'));
    let rawAction = input.action ?? input.actionType ?? input.type;
    if (!rawAction && (input.subject !== undefined || input.owner !== undefined) && (input.title || input.name)) {
      rawAction = 'create-plan';
    }
    const action = resolveActionName(rawAction);
    if (!action || !PROPOSABLE_ACTIONS.includes(action)) {
      return respond(scope, null, fail('proposal-action-unsupported'));
    }
    let payloadSource = isRecord(input.input) ? input.input
      : (isRecord(input.payload) ? input.payload : input);
    let payload;
    try { payload = normaliseProposalInput(action, payloadSource); } catch { return respond(scope, null, fail('invalid-input')); }
    if (action === 'link-j' || action === 'link-life') payload = normaliseProposalInput(action, payload);
    const atMs = currentMs();
    const loaded = await readStateAsync();
    if (!loaded.ok) return respond(scope, null, loaded);
    let draft;
    try { draft = cloneJson(loaded.state); } catch { return respond(scope, loaded.state.revision, fail('day-plan-state-invalid')); }
    const dryContext = {
      scope, action, input: payload, nowMs: atMs, actor: userActor(scope, { via: 'proposal-dry-run' }),
      reason: reasonForAction(action, payload), proposal: null, proposalId: null,
      preview: true, ids: {}, persistAction: false,
    };
    const dryRun = await executeAction(draft, scope, action, cloneJson(payload), dryContext);
    if (!dryRun.ok) return respond(scope, loaded.state.revision, dryRun);
    if (dryRun.duplicate === true) return respond(scope, loaded.state.revision, fail('proposal-no-change'));
    const targetPlanId = firstText(payload.planId, payload.targetPlanId, payload.id);
    let basePlanRevision = null;
    if (targetPlanId) {
      const target = findScoped(loaded.state, 'plans', scope, targetPlanId);
      if (!target) return respond(scope, loaded.state.revision, fail('plan-not-found'));
      basePlanRevision = target.revision;
    } else if (action !== 'create-plan') {
      return respond(scope, loaded.state.revision, fail('plan-id-required'));
    }
    const signature = canonicalJson({ action, targetPlanId: targetPlanId ?? null, input: payload });
    const duplicate = loaded.state.proposals.find((proposal) => proposal.workspaceId === scope.workspaceId
      && proposal.contextAudience === 'owner' && proposal.status === 'pending-owner'
      && proposal.signature === signature);
    if (duplicate) {
      return respond(scope, loaded.state.revision, {
        ok: true, duplicate: true, written: false, created: false,
        proposalId: duplicate.proposalId, proposal: cloneJson(duplicate),
        pendingOwner: true, applied: false,
      });
    }
    const inserted = await runMutation(async (fresh) => {
      if (fresh.revision !== loaded.state.revision) {
        return fail('stale-proposal', { currentRevision: fresh.revision });
      }
      if (fresh.proposals.some((proposal) => proposal.workspaceId === scope.workspaceId
        && proposal.contextAudience === 'owner' && proposal.status === 'pending-owner'
        && proposal.signature === signature)) {
        return { ok: true, noWrite: true, duplicate: true };
      }
      const proposal = {
        proposalId: newIdentifier('dprop', takenIds(fresh, 'proposals')),
        workspaceId: scope.workspaceId,
        contextAudience: 'owner',
        originSessionId: scope.sessionId,
        action,
        actionType: action,
        input: cloneJson(payload),
        targetPlanId: targetPlanId ?? null,
        basePlanRevision,
        signature,
        status: 'pending-owner',
        proposedBy: { kind: 'agent', id: actor, via: 'agent-proposal', sessionId: scope.sessionId },
        rationale: limitedText(input.rationale ?? input.reason, 1000) || null,
        provenance: {
          actorId: actor, originSessionId: scope.sessionId, proposedAtUtcMs: atMs,
          requestedAction: action,
        },
        createdByAgent: actor,
        createdAtUtcMs: atMs,
        updatedAtUtcMs: atMs,
        decidedAtUtcMs: null,
        decidedBy: null,
        decisionReason: null,
        resultPlanId: null,
        resultActionId: null,
        revision: 1,
      };
      fresh.proposals.push(proposal);
      fresh.revision += 1;
      return { ok: true, state: fresh, proposal, revision: fresh.revision };
    });
    if (!inserted.ok) return respond(scope, loaded.state.revision, inserted);
    if (inserted.duplicate === true) {
      const existing = (await readStateAsync()).state?.proposals?.find((proposal) => proposal.signature === signature
        && proposal.workspaceId === scope.workspaceId && proposal.status === 'pending-owner');
      return respond(scope, inserted.revision ?? loaded.state.revision, {
        ok: true, duplicate: true, written: false, created: false,
        proposalId: existing?.proposalId ?? null,
        proposal: existing ? cloneJson(existing) : null, pendingOwner: true, applied: false,
      });
    }
    return respond(scope, inserted.revision, {
      ok: true, created: true, written: true, duplicate: false,
      proposalId: inserted.proposal.proposalId,
      proposal: cloneJson(inserted.proposal), pendingOwner: true, ownerActionRequired: true,
      authorized: false, applied: false, agentCannotConfirm: true,
    });
  }

  function listProposals(scopeInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const loaded = readStateSync();
    if (!loaded.ok) return respond(scope, null, loaded);
    let items = loaded.state.proposals.filter((proposal) => proposal.workspaceId === scope.workspaceId
      && proposal.contextAudience === 'owner');
    if (isRecord(options) && typeof options.status === 'string') {
      items = items.filter((proposal) => proposal.status === options.status);
    }
    const cloned = cloneJson(items);
    return respond(scope, loaded.state.revision, {
      ok: true, proposals: cloned, items: cloned, pendingCount: items.filter((proposal) => proposal.status === 'pending-owner').length,
    });
  }

  async function acceptProposal(scopeInput, proposalIdInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!isRecord(options) || options.confirm !== true) return respond(scope, null, fail('confirmation-required'));
    if (!nonEmptyText(proposalIdInput)) return respond(scope, null, fail('proposal-id-required'));
    const proposalId = proposalIdInput.trim();
    const atMs = currentMs();
    const result = await runMutation(async (draft) => {
      const proposal = draft.proposals.find((item) => item.proposalId === proposalId
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (!proposal) return fail('proposal-not-found');
      if (proposal.status !== 'pending-owner') return fail('proposal-not-pending', { status: proposal.status });
      if (proposal.targetPlanId) {
        const target = findScoped(draft, 'plans', scope, proposal.targetPlanId);
        if (!target) return fail('plan-not-found');
        if (proposal.basePlanRevision !== target.revision) {
          return fail('proposal-stale', {
            targetPlanId: target.planId, currentRevision: target.revision,
            basePlanRevision: proposal.basePlanRevision,
          });
        }
      } else if (proposal.action !== 'create-plan') {
        return fail('proposal-invalid');
      }
      const beforeProposal = cloneJson(proposal);
      const context = {
        scope, action: proposal.action, input: cloneJson(proposal.input), nowMs: atMs,
        actor: userActor(scope, { via: 'proposal-accept', proposalId }),
        reason: reasonForAction(proposal.action, proposal.input),
        proposal, proposalId, preview: false, ids: {}, persistAction: true,
      };
      const outcome = await executeAction(draft, scope, proposal.action, cloneJson(proposal.input), context);
      if (!outcome.ok) return outcome;
      const live = draft.proposals.find((item) => item.proposalId === proposalId);
      live.status = 'accepted';
      live.decidedAtUtcMs = atMs;
      live.decidedBy = userActor(scope, { via: 'proposal-accept' });
      live.updatedAtUtcMs = atMs;
      live.revision = (beforeProposal.revision ?? 1) + 1;
      live.resultPlanId = outcome.result?.planId ?? proposal.targetPlanId ?? null;
      live.resultActionId = outcome.actionId ?? null;
      live.acceptedAtUtcMs = atMs;
      if (!outcome.duplicate && outcome.actionRecord) {
        const actionRecord = outcome.actionRecord;
        const afterProposal = cloneJson(live);
        actionRecord.changes.push({ kind: 'proposals', id: proposalId, before: beforeProposal, after: afterProposal });
        actionRecord.before.proposals.push(beforeProposal);
        actionRecord.after.proposals.push(afterProposal);
        actionRecord.proposalId = proposalId;
        actionRecord.actionType = 'accept-proposal';
        actionRecord.result = { ...(actionRecord.result ?? {}), proposal: cloneJson(afterProposal) };
        outcome.result = { ...(outcome.result ?? {}), proposal: cloneJson(afterProposal) };
      } else {
        draft.revision += 1;
        outcome.result = { ...(outcome.result ?? {}), proposal: cloneJson(live) };
      }
      return {
        ok: true, state: draft, actionId: outcome.actionId ?? null,
        action: proposal.action, result: cloneJson(outcome.result ?? {}),
        accepted: true, proposal: cloneJson(live), duplicate: outcome.duplicate === true,
        revision: draft.revision,
      };
    });
    if (!result.ok) return respond(scope, result.currentRevision ?? null, result);
    return respond(scope, result.revision, {
      ok: true, accepted: true, proposal: result.proposal,
      proposalId: result.proposal?.proposalId ?? null,
      actionId: result.actionId, action: result.action, result: result.result,
      planId: result.result?.planId ?? null, applied: true,
      readBack: result.readBack === true, duplicate: result.duplicate === true,
    });
  }

  async function rejectProposal(scopeInput, proposalIdInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (!isRecord(options) || options.confirm !== true) return respond(scope, null, fail('confirmation-required'));
    if (!nonEmptyText(proposalIdInput)) return respond(scope, null, fail('proposal-id-required'));
    const proposalId = proposalIdInput.trim();
    const atMs = currentMs();
    const result = await runMutation(async (draft) => {
      const proposal = draft.proposals.find((item) => item.proposalId === proposalId
        && item.workspaceId === scope.workspaceId && item.contextAudience === 'owner');
      if (!proposal) return fail('proposal-not-found');
      if (proposal.status !== 'pending-owner') return fail('proposal-not-pending', { status: proposal.status });
      const reasonCode = limitedText(options.reasonCode ?? options.reason, 120) || 'owner-rejected';
      const reasonText = limitedText(firstText(options.reason, options.reasonText) ?? '', 1000) || null;
      proposal.status = 'rejected';
      proposal.decidedAtUtcMs = atMs;
      proposal.decidedBy = userActor(scope, { via: 'proposal-reject' });
      proposal.updatedAtUtcMs = atMs;
      proposal.revision = (proposal.revision ?? 1) + 1;
      proposal.decisionReason = reasonText ?? reasonCode;
      proposal.decisionReasonCode = reasonCode;
      proposal.reason = reasonText ?? reasonCode;
      proposal.reasonCode = reasonCode;
      proposal.reasonText = reasonText;
      draft.revision += 1;
      return { ok: true, state: draft, proposal: cloneJson(proposal) };
    });
    if (!result.ok) return respond(scope, null, result);
    return respond(scope, result.revision, {
      ok: true, rejected: true, proposalId: result.proposal?.proposalId ?? null,
      proposal: result.proposal, applied: false,
    });
  }

  async function previewImport(scopeInput, bundle) {
    return await preview(scopeInput, 'import', { bundle });
  }

  async function applyImport(scopeInput, previewId, options = {}) {
    return await apply(scopeInput, previewId, options);
  }

  return {
    statePath: absolutePath,
    view,
    preview,
    apply,
    cancelPreview,
    undo,
    verify,
    exportScope,
    previewImport,
    applyImport,
    proposePlan,
    listProposals,
    acceptProposal,
    rejectProposal,
  };
}

export default createDayPlanBookService;
