/**
 * 4.20 W3 — owner-only long-term habit and single-day exception state.
 *
 * State lives in its own `day-habit-state.json` (schemaVersion 1). This service
 * never reads or writes `a-routine.json`, never touches A's authorization
 * ledger, never schedules a timer and never injects a prompt. Every write is
 * preview → apply with confirmation token + expectedRevision; previews live
 * only in memory with a TTL. A confirmed exception applies only to its exact
 * local date, so the ordinary habit resumes automatically the next day. When
 * the user's time zone changes, existing habits/exceptions are reported as
 * requiring reconfirmation instead of being silently shifted.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { withStateFileLock } from './state-file.js';
import {
  DAY_HABIT_SCHEMA_VERSION, normalizeHabit, normalizeException,
  resolveWindows, dateForInstant, requiresClarification, isValidLocalDate,
} from '../core/day-habit.js';
import { isValidTimeZone } from '../core/rhythm-window.js';

export const DAY_HABIT_STATE_FILE = 'day-habit-state.json';
export const DAY_HABIT_PREVIEW_TTL_MS = 10 * 60 * 1000;
const PREVIEW_LIMIT = 64;

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function clone(value) { return value === undefined ? undefined : structuredClone(value); }
function text(value) { return typeof value === 'string' ? value.trim() : ''; }

function emptyState() {
  return { schemaVersion: DAY_HABIT_SCHEMA_VERSION, revision: 1, updatedAtUtcMs: 0, habits: [], exceptions: [] };
}

function normalizeState(raw) {
  if (!isRecord(raw)) return fail('day-habit-state-invalid');
  if (raw.schemaVersion !== DAY_HABIT_SCHEMA_VERSION) {
    return fail('day-habit-state-unsupported-version', { schemaVersion: raw.schemaVersion ?? null });
  }
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return fail('day-habit-state-invalid');
  if (!Array.isArray(raw.habits) || !Array.isArray(raw.exceptions)) return fail('day-habit-state-invalid');
  const habits = [];
  const habitIds = new Set();
  for (const item of raw.habits) {
    const checked = normalizeHabit(item);
    if (!checked.ok || !checked.habit.habitId) return fail('day-habit-state-invalid');
    if (habitIds.has(checked.habit.habitId)) return fail('day-habit-state-invalid');
    habitIds.add(checked.habit.habitId);
    habits.push(checked.habit);
  }
  const exceptions = [];
  const exceptionIds = new Set();
  for (const item of raw.exceptions) {
    const checked = normalizeException(item);
    if (!checked.ok || !checked.exception.exceptionId) return fail('day-habit-state-invalid');
    if (exceptionIds.has(checked.exception.exceptionId)) return fail('day-habit-state-invalid');
    exceptionIds.add(checked.exception.exceptionId);
    exceptions.push(checked.exception);
  }
  return {
    ok: true,
    state: {
      schemaVersion: DAY_HABIT_SCHEMA_VERSION, revision: raw.revision,
      updatedAtUtcMs: Number.isFinite(raw.updatedAtUtcMs) ? raw.updatedAtUtcMs : 0,
      habits, exceptions,
    },
  };
}

function sameHabitContent(left, right) {
  return left.title === right.title && left.localStart === right.localStart && left.localEnd === right.localEnd
    && left.timeZone === right.timeZone && JSON.stringify(left.days) === JSON.stringify(right.days);
}

function sameExceptionContent(left, right) {
  return left.habitId === right.habitId && left.date === right.date && left.kind === right.kind
    && left.startLocal === right.startLocal && left.endLocal === right.endLocal && left.timeZone === right.timeZone;
}

function habitIdempotencyKey(habit) {
  const base = `habit:${habit.title}|${habit.localStart}|${habit.localEnd}|${habit.timeZone}|${habit.days === 'daily' ? 'daily' : habit.days.join(',')}`;
  return base.length <= 300
    ? base
    : `habit:sha256:${createHash('sha256').update(base, 'utf8').digest('hex').slice(0, 43)}`;
}

function exceptionIdempotencyKey(exception) {
  return `habit:${exception.habitId ?? '*'}:${exception.date}:${exception.kind}`;
}

export function createDayHabitService({
  statePath,
  now = () => Date.now(),
  ttlMs = DAY_HABIT_PREVIEW_TTL_MS,
} = {}) {
  if (typeof statePath !== 'string' || !statePath.trim()) {
    throw new Error('createDayHabitService requires statePath');
  }
  const absolutePath = path.resolve(statePath);
  const previews = new Map();

  function currentMs() {
    const value = typeof now === 'function' ? now() : now;
    const ms = value instanceof Date ? value.getTime() : Number(value);
    return Number.isFinite(ms) ? ms : Date.now();
  }

  function scopeOf(input) {
    if (!isRecord(input)) return fail('scope-required');
    const workspaceId = text(input.workspaceId);
    if (!workspaceId) return fail('workspace-required');
    const ownerId = text(input.ownerId) || 'owner';
    const contextAudience = input.contextAudience === undefined ? 'owner' : text(input.contextAudience);
    if (contextAudience !== 'owner') return fail('owner-audience-required');
    return { ok: true, scope: { workspaceId, ownerId, contextAudience: 'owner' } };
  }

  function scopeMeta(scope, revision) {
    return {
      workspaceId: scope.workspaceId, ownerId: scope.ownerId, contextAudience: 'owner',
      revision: revision ?? null,
    };
  }

  function respond(scope, revision, body) {
    return { ...body, ...scopeMeta(scope, revision ?? (Object.hasOwn(body, 'revision') ? body.revision : null)) };
  }

  function readStateSync(filePath = absolutePath) {
    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { ok: true, state: emptyState() };
      return fail('day-habit-state-unreadable');
    }
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { return fail('day-habit-state-invalid-json'); }
    return normalizeState(parsed);
  }

  async function readStateAsync(filePath = absolutePath) {
    let raw;
    try {
      raw = await fsp.readFile(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { ok: true, state: emptyState() };
      return fail('day-habit-state-unreadable');
    }
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { return fail('day-habit-state-invalid-json'); }
    return normalizeState(parsed);
  }

  async function writeStateAtomic(filePath, state) {
    try {
      await fsp.mkdir(path.dirname(filePath), { recursive: true });
      const tempPath = path.join(
        path.dirname(filePath),
        `.${path.basename(filePath)}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`,
      );
      const payload = `${JSON.stringify(state, null, 2)}\n`;
      let handle = null;
      try {
        handle = await fsp.open(tempPath, 'wx');
        await handle.writeFile(payload, 'utf8');
        await handle.sync();
        await handle.close();
        handle = null;
        await fsp.rename(tempPath, filePath);
      } catch {
        if (handle) await handle.close().catch(() => {});
        await fsp.rm(tempPath, { force: true }).catch(() => {});
        return fail('day-habit-state-write-failed');
      }
      return { ok: true };
    } catch {
      return fail('day-habit-state-write-failed');
    }
  }

  async function runMutation(work) {
    const outcome = await withStateFileLock(absolutePath, async (canonical) => {
      const loaded = await readStateAsync(canonical);
      if (!loaded.ok) return loaded;
      let draft;
      try { draft = clone(loaded.state); } catch { return fail('day-habit-state-invalid'); }
      const result = await work(draft);
      if (!result || result.ok !== true) return result ?? fail('action-failed');
      if (!Object.hasOwn(result, 'state')) return result;
      const checked = normalizeState(result.state);
      if (!checked.ok) return checked;
      const written = await writeStateAtomic(canonical, checked.state);
      if (!written.ok) return written;
      const readBack = await readStateAsync(canonical);
      if (!readBack.ok) return fail('day-habit-readback-failed');
      if (readBack.state.revision !== checked.state.revision) return fail('day-habit-readback-failed');
      const { state: _state, ...rest } = result;
      return { ...rest, readBack: true, revision: checked.state.revision };
    });
    return outcome;
  }

  function prunePreviews(atMs) {
    for (const [previewId, entry] of previews) {
      if (atMs >= entry.expiresAtUtcMs) previews.delete(previewId);
    }
    while (previews.size > PREVIEW_LIMIT) {
      const oldest = [...previews.entries()].sort((left, right) => left[1].createdAtUtcMs - right[1].createdAtUtcMs)[0];
      if (!oldest) break;
      previews.delete(oldest[0]);
    }
  }

  function inScope(record, scope) {
    return record.workspaceId === scope.workspaceId && record.ownerId === scope.ownerId;
  }

  function bumpState(draft, atMs) {
    draft.revision += 1;
    draft.updatedAtUtcMs = atMs;
  }

  function findHabit(state, scope, habitId) {
    return state.habits.find((habit) => habit.habitId === habitId && inScope(habit, scope)) ?? null;
  }

  function findException(state, scope, exceptionId) {
    return state.exceptions.find((exception) => exception.exceptionId === exceptionId && inScope(exception, scope)) ?? null;
  }

  function buildHabitDraft(scope, input, atMs) {
    const built = normalizeHabit({
      workspaceId: scope.workspaceId, ownerId: scope.ownerId, habitId: `habit_${randomUUID()}`,
      title: input.title ?? input.name, localStart: input.localStart, localEnd: input.localEnd,
      days: input.days, timeZone: input.timeZone, status: 'active', revision: 1,
      sourceText: input.sourceText ?? input.text ?? null, idempotencyKey: input.idempotencyKey ?? null,
      createdAtUtcMs: atMs, updatedAtUtcMs: atMs,
    });
    if (!built.ok) return built;
    if (!built.habit.idempotencyKey) built.habit.idempotencyKey = habitIdempotencyKey(built.habit);
    return built;
  }

  function duplicateHabit(state, scope, record) {
    const existing = state.habits.find((habit) => inScope(habit, scope)
      && habit.status !== 'archived' && habit.idempotencyKey === record.idempotencyKey);
    if (!existing) return { kind: 'none' };
    return sameHabitContent(existing, record)
      ? { kind: 'duplicate', existing } : { kind: 'conflict', existing };
  }

  function buildExceptionDraft(scope, state, input, atMs) {
    const sourceText = input.text ?? input.sourceText ?? input.source ?? null;
    if (typeof sourceText === 'string' && requiresClarification(sourceText)) {
      return fail('clarification-required', {
        clarificationRequired: true, persisted: false, text: sourceText,
        reason: 'question-or-hypothetical-not-confirmed',
      });
    }
    if (input.date === undefined || input.date === null || input.date === '') return fail('explicit-date-required');
    if (typeof input.date !== 'string' || !isValidLocalDate(input.date)) {
      return fail('explicit-date-required', { date: input.date });
    }
    let habit = null;
    if (input.habitId !== undefined && input.habitId !== null && input.habitId !== '') {
      habit = findHabit(state, scope, input.habitId);
      if (!habit) return fail('habit-not-found');
      if (habit.status === 'archived') return fail('habit-archived');
    }
    const built = normalizeException({
      workspaceId: scope.workspaceId, ownerId: scope.ownerId, exceptionId: `exc_${randomUUID()}`,
      habitId: input.habitId ?? null, date: input.date, kind: input.kind,
      startLocal: input.startLocal, endLocal: input.endLocal, timeZone: input.timeZone,
      status: 'pending-owner', revision: 1, sourceText,
      idempotencyKey: input.idempotencyKey ?? null, createdAtUtcMs: atMs, updatedAtUtcMs: atMs,
    });
    if (!built.ok) return built;
    if (!built.exception.idempotencyKey) built.exception.idempotencyKey = exceptionIdempotencyKey(built.exception);
    const warnings = [];
    if (habit && habit.timeZone !== built.exception.timeZone) warnings.push('habit-timezone-mismatch');
    return { ...built, habit, warnings };
  }

  function duplicateException(state, scope, record) {
    const existing = state.exceptions.find((exception) => inScope(exception, scope)
      && exception.status === 'confirmed' && exception.idempotencyKey === record.idempotencyKey);
    if (!existing) return { kind: 'none' };
    return sameExceptionContent(existing, record)
      ? { kind: 'duplicate', existing } : { kind: 'conflict', existing };
  }

  // --- preview handlers -----------------------------------------------------------------------

  function previewAddHabit(scope, state, input, atMs) {
    const built = buildHabitDraft(scope, input, atMs);
    if (!built.ok) return built;
    const duplicate = duplicateHabit(state, scope, built.habit);
    if (duplicate.kind === 'conflict') return fail('duplicate-conflict', { existingHabitId: duplicate.existing.habitId });
    return {
      ok: true,
      preview: {
        action: 'add-habit', before: null, after: clone(built.habit),
        duplicate: duplicate.kind === 'duplicate', warnings: [],
      },
      draft: { record: built.habit },
    };
  }

  function previewAddException(scope, state, input, atMs) {
    const built = buildExceptionDraft(scope, state, input, atMs);
    if (!built.ok) return built;
    const duplicate = duplicateException(state, scope, built.exception);
    if (duplicate.kind === 'conflict') {
      return fail('duplicate-conflict', { existingExceptionId: duplicate.existing.exceptionId });
    }
    return {
      ok: true,
      preview: {
        action: 'add-exception',
        before: duplicate.kind === 'duplicate' ? clone(duplicate.existing) : null,
        after: { ...clone(built.exception), status: 'confirmed' },
        duplicate: duplicate.kind === 'duplicate', warnings: built.warnings,
      },
      draft: { record: built.exception },
    };
  }

  function previewCancelException(scope, state, input) {
    const exceptionId = typeof input.exceptionId === 'string' && input.exceptionId ? input.exceptionId : null;
    if (!exceptionId) return fail('exception-id-required');
    const existing = findException(state, scope, exceptionId);
    if (!existing) return fail('exception-not-found');
    if (existing.status === 'cancelled') return fail('no-changes', { exceptionId });
    return {
      ok: true,
      preview: {
        action: 'cancel-exception', before: clone(existing),
        after: { ...clone(existing), status: 'cancelled' }, duplicate: false, warnings: [],
      },
      draft: { exceptionId },
    };
  }

  function previewReconfirm(scope, state, input) {
    const kind = input.kind === 'habit' || input.kind === 'exception' ? input.kind : null;
    if (!kind) return fail('invalid-reconfirm-kind');
    const id = typeof input.id === 'string' && input.id ? input.id : null;
    if (!id) return fail('record-id-required');
    const timeZone = typeof input.timeZone === 'string' ? input.timeZone.trim() : '';
    if (!isValidTimeZone(timeZone)) return fail('invalid-timezone');
    if (kind === 'habit') {
      const existing = findHabit(state, scope, id);
      if (!existing) return fail('habit-not-found');
      if (existing.status === 'archived') return fail('habit-archived');
      if (existing.timeZone === timeZone) return fail('no-changes', { habitId: id, timeZone });
      return {
        ok: true,
        preview: {
          action: 'reconfirm-timezone', before: clone(existing),
          after: { ...clone(existing), timeZone }, duplicate: false, warnings: [],
        },
        draft: { kind, id, timeZone },
      };
    }
    const existing = findException(state, scope, id);
    if (!existing) return fail('exception-not-found');
    if (existing.status !== 'confirmed') return fail('exception-not-active', { status: existing.status });
    if (existing.timeZone === timeZone) return fail('no-changes', { exceptionId: id, timeZone });
    return {
      ok: true,
      preview: {
        action: 'reconfirm-timezone', before: clone(existing),
        after: { ...clone(existing), timeZone }, duplicate: false, warnings: [],
      },
      draft: { kind, id, timeZone },
    };
  }

  // --- apply handlers -------------------------------------------------------------------------

  function applyAddHabit(draft, scope, entry, atMs) {
    const record = clone(entry.draft.record);
    const duplicate = duplicateHabit(draft, scope, record);
    if (duplicate.kind === 'duplicate') {
      return {
        ok: true, applied: false, deduplicated: true, action: 'add-habit',
        recordId: duplicate.existing.habitId, recordKind: 'habit', revision: draft.revision, warnings: [],
      };
    }
    if (duplicate.kind === 'conflict') return fail('duplicate-conflict', { existingHabitId: duplicate.existing.habitId });
    record.revision = 1;
    record.createdAtUtcMs = record.createdAtUtcMs ?? atMs;
    record.updatedAtUtcMs = atMs;
    draft.habits.push(record);
    bumpState(draft, atMs);
    return {
      ok: true, state: draft, applied: true, action: 'add-habit', recordId: record.habitId,
      recordKind: 'habit', deduplicated: false, warnings: [],
    };
  }

  function applyAddException(draft, scope, entry, atMs) {
    const record = clone(entry.draft.record);
    const duplicate = duplicateException(draft, scope, record);
    if (duplicate.kind === 'duplicate') {
      return {
        ok: true, applied: false, deduplicated: true, action: 'add-exception',
        recordId: duplicate.existing.exceptionId, recordKind: 'exception', revision: draft.revision, warnings: [],
      };
    }
    if (duplicate.kind === 'conflict') return fail('duplicate-conflict', { existingExceptionId: duplicate.existing.exceptionId });
    record.status = 'confirmed';
    record.confirmedAtUtcMs = atMs;
    record.revision = 1;
    record.createdAtUtcMs = record.createdAtUtcMs ?? atMs;
    record.updatedAtUtcMs = atMs;
    draft.exceptions.push(record);
    bumpState(draft, atMs);
    return {
      ok: true, state: draft, applied: true, action: 'add-exception', recordId: record.exceptionId,
      recordKind: 'exception', deduplicated: false, warnings: [],
    };
  }

  function applyCancelException(draft, scope, entry, atMs) {
    const existing = findException(draft, scope, entry.draft.exceptionId);
    if (!existing) return fail('exception-not-found');
    if (existing.status === 'cancelled') {
      return {
        ok: true, applied: false, deduplicated: true, action: 'cancel-exception',
        recordId: existing.exceptionId, recordKind: 'exception', revision: draft.revision, warnings: ['already-cancelled'],
      };
    }
    existing.status = 'cancelled';
    existing.cancelledAtUtcMs = atMs;
    existing.updatedAtUtcMs = atMs;
    existing.revision = (existing.revision ?? 1) + 1;
    bumpState(draft, atMs);
    return {
      ok: true, state: draft, applied: true, action: 'cancel-exception', recordId: existing.exceptionId,
      recordKind: 'exception', deduplicated: false, warnings: [],
    };
  }

  function applyReconfirm(draft, scope, entry, atMs) {
    const { kind, id, timeZone } = entry.draft;
    if (kind === 'habit') {
      const existing = findHabit(draft, scope, id);
      if (!existing) return fail('habit-not-found');
      if (existing.status === 'archived') return fail('habit-archived');
      if (existing.timeZone === timeZone) {
        return {
          ok: true, applied: false, deduplicated: true, action: 'reconfirm-timezone',
          recordId: id, recordKind: 'habit', revision: draft.revision, warnings: ['already-confirmed-timezone'],
        };
      }
      existing.timeZone = timeZone;
      existing.updatedAtUtcMs = atMs;
      existing.revision = (existing.revision ?? 1) + 1;
      bumpState(draft, atMs);
      return {
        ok: true, state: draft, applied: true, action: 'reconfirm-timezone',
        recordId: id, recordKind: 'habit', deduplicated: false, warnings: [],
      };
    }
    const existing = findException(draft, scope, id);
    if (!existing) return fail('exception-not-found');
    if (existing.status !== 'confirmed') return fail('exception-not-active', { status: existing.status });
    if (existing.timeZone === timeZone) {
      return {
        ok: true, applied: false, deduplicated: true, action: 'reconfirm-timezone',
        recordId: id, recordKind: 'exception', revision: draft.revision, warnings: ['already-confirmed-timezone'],
      };
    }
    existing.timeZone = timeZone;
    existing.updatedAtUtcMs = atMs;
    existing.revision = (existing.revision ?? 1) + 1;
    bumpState(draft, atMs);
    return {
      ok: true, state: draft, applied: true, action: 'reconfirm-timezone',
      recordId: id, recordKind: 'exception', deduplicated: false, warnings: [],
    };
  }

  // --- public API -----------------------------------------------------------------------------

  async function preview(scopeInput, action, input = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (typeof action !== 'string' || !action) return respond(scope, null, fail('action-unsupported'));
    if (!isRecord(input)) return respond(scope, null, fail('invalid-input'));
    let cloned;
    try { cloned = clone(input); } catch { return respond(scope, null, fail('invalid-input')); }
    const atMs = currentMs();
    prunePreviews(atMs);
    const loaded = await readStateAsync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const baseRevision = state.revision;
    let outcome;
    if (action === 'add-habit') outcome = previewAddHabit(scope, state, cloned, atMs);
    else if (action === 'add-exception') outcome = previewAddException(scope, state, cloned, atMs);
    else if (action === 'cancel-exception') outcome = previewCancelException(scope, state, cloned);
    else if (action === 'reconfirm-timezone') outcome = previewReconfirm(scope, state, cloned);
    else return respond(scope, baseRevision, fail('action-unsupported'));
    if (!outcome.ok) return respond(scope, baseRevision, outcome);
    const previewId = `dhp_${randomUUID()}`;
    const confirmationToken = randomBytes(24).toString('base64url');
    const expiresAtUtcMs = atMs + ttlMs;
    const stored = {
      previewId, confirmationToken, expiresAtUtcMs, createdAtUtcMs: atMs, scope, action,
      input: cloned, baseRevision, draft: outcome.draft, preview: outcome.preview,
    };
    previews.set(previewId, stored);
    return respond(scope, baseRevision, {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, baseRevision, action,
      preview: clone(outcome.preview),
    });
  }

  async function apply(scopeInput, previewIdOrInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    let previewId;
    let opts;
    if (isRecord(previewIdOrInput)) {
      opts = previewIdOrInput;
      previewId = opts.previewId;
    } else {
      previewId = previewIdOrInput;
      opts = isRecord(options) ? options : {};
    }
    if (!isRecord(opts) || opts.confirm !== true) return respond(scope, null, fail('confirmation-required'));
    if (typeof previewId !== 'string' || !previewId) return respond(scope, null, fail('preview-id-required'));
    const stored = previews.get(previewId);
    if (!stored || stored.scope.workspaceId !== scope.workspaceId || stored.scope.ownerId !== scope.ownerId) {
      return respond(scope, null, fail('preview-not-found'));
    }
    if (typeof opts.confirmationToken !== 'string' || opts.confirmationToken !== stored.confirmationToken) {
      return respond(scope, null, fail('confirmation-token-invalid'));
    }
    const atMs = currentMs();
    if (atMs >= stored.expiresAtUtcMs) {
      previews.delete(previewId);
      return respond(scope, null, fail('preview-expired'));
    }
    if (!Number.isInteger(opts.expectedRevision)) {
      return respond(scope, stored.baseRevision, fail('expected-revision-required'));
    }
    const expectedRevision = opts.expectedRevision;
    const result = await runMutation(async (draft) => {
      if (draft.revision !== stored.baseRevision) {
        return fail('stale-preview', {
          baseRevision: stored.baseRevision, currentRevision: draft.revision, requiresRepreview: true,
        });
      }
      if (expectedRevision !== draft.revision) {
        return fail('expected-revision-mismatch', { expectedRevision, currentRevision: draft.revision });
      }
      if (stored.action === 'add-habit') return applyAddHabit(draft, scope, stored, atMs);
      if (stored.action === 'add-exception') return applyAddException(draft, scope, stored, atMs);
      if (stored.action === 'cancel-exception') return applyCancelException(draft, scope, stored, atMs);
      if (stored.action === 'reconfirm-timezone') return applyReconfirm(draft, scope, stored, atMs);
      return fail('action-unsupported');
    });
    if (!result.ok) return respond(scope, result.currentRevision ?? stored.baseRevision, result);
    previews.delete(previewId);
    return respond(scope, result.revision, {
      ...result, ok: true, readBack: true, action: stored.action,
    });
  }

  function cancelPreview(scopeInput, previewId) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    if (typeof previewId !== 'string' || !previewId) return respond(scope, null, fail('preview-id-required'));
    prunePreviews(currentMs());
    const stored = previews.get(previewId);
    if (!stored || stored.scope.workspaceId !== scope.workspaceId || stored.scope.ownerId !== scope.ownerId) {
      return respond(scope, null, fail('preview-not-found'));
    }
    previews.delete(previewId);
    return respond(scope, stored.baseRevision, { ok: true, cancelled: true });
  }

  function view(scopeInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const loaded = readStateSync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const opts = isRecord(options) ? options : {};
    const habits = state.habits.filter((habit) => inScope(habit, scope)
      && (opts.includeArchived !== false || habit.status !== 'archived'));
    const exceptions = state.exceptions.filter((exception) => inScope(exception, scope));
    return respond(scope, state.revision, {
      ok: true,
      schemaVersion: DAY_HABIT_SCHEMA_VERSION,
      stateFile: path.basename(absolutePath),
      habits: clone(habits),
      exceptions: clone(exceptions),
      capabilities: {
        scheduler: false, timer: false, autoInject: false, grantsSchedulingAuthority: false,
        touchesARoutine: false, touchesAAuthorization: false, modelCalls: false, network: false,
      },
    });
  }

  /**
   * Effective windows for an explicit local date (default: today in the given
   * user time zone). Habits/exceptions recorded in another IANA zone are
   * reported in `needsReconfirmation` and are NOT shifted or applied silently.
   */
  function todayWindows(scopeInput, options = {}) {
    const scoped = scopeOf(scopeInput);
    if (!scoped.ok) return scoped;
    const scope = scoped.scope;
    const opts = isRecord(options) ? options : {};
    const atMs = Number.isFinite(opts.nowUtcMs) ? opts.nowUtcMs : currentMs();
    const timeZone = typeof opts.timeZone === 'string' ? opts.timeZone.trim() : '';
    if (!timeZone) return respond(scope, null, fail('time-zone-required'));
    if (!isValidTimeZone(timeZone)) return respond(scope, null, fail('invalid-timezone'));
    let date = opts.date;
    if (date === undefined || date === null || date === '') date = dateForInstant(atMs, timeZone);
    if (!isValidLocalDate(date)) return respond(scope, null, fail('invalid-date'));
    const loaded = readStateSync();
    if (!loaded.ok) return respond(scope, null, loaded);
    const state = loaded.state;
    const habits = state.habits.filter((habit) => inScope(habit, scope) && habit.status === 'active');
    const exceptions = state.exceptions.filter((exception) => inScope(exception, scope));
    const confirmed = exceptions.filter((exception) => exception.status === 'confirmed');
    const needsReconfirmation = [];
    for (const habit of habits) {
      if (habit.timeZone !== timeZone) {
        needsReconfirmation.push({
          kind: 'habit', habitId: habit.habitId, title: habit.title,
          timeZone: habit.timeZone, expectedTimeZone: timeZone, date,
        });
      }
    }
    for (const exception of confirmed) {
      if (exception.date === date && exception.timeZone !== timeZone) {
        needsReconfirmation.push({
          kind: 'exception', exceptionId: exception.exceptionId, habitId: exception.habitId,
          exceptionKind: exception.kind, timeZone: exception.timeZone, expectedTimeZone: timeZone, date,
        });
      }
    }
    const sameZone = confirmed.filter((exception) => exception.date === date && exception.timeZone === timeZone);
    const windows = [];
    for (const habit of habits) {
      if (habit.timeZone !== timeZone) continue;
      const resolved = resolveWindows(habit, date, sameZone);
      if (!resolved.ok) {
        return respond(scope, state.revision, {
          ...resolved, habitId: habit.habitId, date, timeZone,
        });
      }
      for (const window of resolved.windows) windows.push(window);
    }
    windows.sort((left, right) => left.startUtcMs - right.startUtcMs || String(left.windowId).localeCompare(String(right.windowId)));
    return respond(scope, state.revision, {
      ok: true, date, timeZone, nowUtcMs: atMs,
      windows: clone(windows),
      exceptions: clone(sameZone),
      needsReconfirmation: clone(needsReconfirmation),
      reconfirmationRequired: needsReconfirmation.length > 0,
    });
  }

  return { preview, apply, cancelPreview, view, todayWindows, statePath: absolutePath };
}

export default { createDayHabitService, DAY_HABIT_STATE_FILE, DAY_HABIT_PREVIEW_TTL_MS };
