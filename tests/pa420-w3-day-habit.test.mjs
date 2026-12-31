import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeHabit, normalizeException, resolveWindows, dateForInstant, requiresClarification,
  weekdayOfLocalDate, DAY_HABIT_SCHEMA_VERSION,
} from '../src/core/day-habit.js';
import { addLocalDays } from '../src/core/rhythm-window.js';
import { createDayHabitService, DAY_HABIT_STATE_FILE } from '../src/host/day-habit-service.js';

const T0 = Date.parse('2026-12-31T03:00:00Z'); // 11:00 in Asia/Shanghai
const SCOPE = { workspaceId: 'ws-a', ownerId: 'owner', contextAudience: 'owner' };
const SH = 'Asia/Shanghai';
const NY = 'America/New_York';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-pa420-w3-habit-${label}-`)); }
function cleanup(service, root) { try { service?.close?.(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

function habit(overrides = {}) {
  return {
    habitId: 'habit_base', workspaceId: 'ws-a', ownerId: 'owner', title: '出门',
    localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: SH, ...overrides,
  };
}
function exception(overrides = {}) {
  return {
    exceptionId: 'exc_base', workspaceId: 'ws-a', ownerId: 'owner', habitId: null,
    date: '2026-12-31', kind: 'leave', timeZone: SH, status: 'confirmed', ...overrides,
  };
}

function makeService(root, clock, extra = {}) {
  return createDayHabitService({
    statePath: path.join(root, DAY_HABIT_STATE_FILE), now: () => clock.t, ...extra,
  });
}

async function applyPreview(service, scope, preview, extra = {}) {
  return service.apply(scope, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken,
    confirm: true, expectedRevision: preview.baseRevision, ...extra,
  });
}

async function addHabit(service, scope, overrides = {}) {
  const preview = await service.preview(scope, 'add-habit', {
    title: '出门', localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: SH, ...overrides,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await applyPreview(service, scope, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  return applied.recordId;
}

async function addException(service, scope, input) {
  const preview = await service.preview(scope, 'add-exception', input);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await applyPreview(service, scope, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  return applied.recordId;
}

test('W3 day-habit core: validation, weekdays and explicit local-date derivation', () => {
  assert.equal(DAY_HABIT_SCHEMA_VERSION, 1);
  const normalized = normalizeHabit(habit({ days: [3, 1, 3] }));
  assert.equal(normalized.ok, true);
  assert.equal(normalized.habit.days.join(','), '1,3');
  assert.equal(normalized.habit.crossesMidnight, false);
  assert.equal(normalizeHabit(habit({ days: undefined })).habit.days, 'daily');
  assert.equal(normalizeHabit(habit({ localEnd: '11:25' })).code, 'invalid-habit-window');
  assert.equal(normalizeHabit(habit({ localStart: '24:00' })).code, 'invalid-habit-time');
  assert.equal(normalizeHabit(habit({ timeZone: 'Mars/Olympus' })).code, 'invalid-timezone');
  assert.equal(normalizeHabit(habit({ days: [7] })).code, 'invalid-habit-days');
  assert.equal(normalizeHabit(habit({ title: ' ' })).code, 'habit-title-required');
  const cross = normalizeHabit(habit({ localStart: '23:30', localEnd: '00:15' }));
  assert.equal(cross.ok, true);
  assert.equal(cross.habit.crossesMidnight, true);

  const leave = normalizeException(exception());
  assert.equal(leave.ok, true);
  assert.equal(leave.exception.status, 'confirmed');
  assert.equal(leave.exception.startLocal, null);
  const pendingDefault = normalizeException({ ...exception(), status: undefined });
  assert.equal(pendingDefault.exception.status, 'pending-owner');
  assert.equal(normalizeException(exception({ kind: 'override' })).code, 'invalid-exception-window');
  assert.equal(normalizeException(exception({ kind: 'override', startLocal: '09:00', endLocal: '09:00' })).code, 'invalid-exception-window');
  assert.equal(normalizeException(exception({ kind: 'holiday' })).code, 'invalid-exception-kind');
  assert.equal(normalizeException(exception({ date: '明天' })).code, 'invalid-date');
  assert.equal(normalizeException(exception({ timeZone: 'No/Such_Zone' })).code, 'invalid-timezone');
  assert.equal(normalizeException(exception({ startLocal: '09:00' })).code, 'invalid-exception-window');

  assert.equal(weekdayOfLocalDate('2026-12-31'), 4, '2026-12-31 is Thursday');
  assert.equal(weekdayOfLocalDate('2027-01-04'), 1, '2027-01-04 is Monday');
  assert.equal(dateForInstant(Date.parse('2026-12-31T16:30:00Z'), SH), '2027-01-01');
  assert.equal(dateForInstant(T0, SH), '2026-12-31');
  assert.equal(dateForInstant(T0, 'Not/AZone'), null);
  assert.equal(requiresClarification('如果明天休假呢'), true);
  assert.equal(requiresClarification('明天会休假吗'), true);
  assert.equal(requiresClarification('或许明天休假'), true);
  assert.equal(requiresClarification('明天休假'), false);
  assert.equal(requiresClarification('今天休假'), false);
});

test('W3 day-habit core: windows, leave expiry, cross-midnight, override, days and DST failures', () => {
  const h = habit();
  const day = resolveWindows(h, '2026-12-31', []);
  assert.equal(day.ok, true);
  assert.equal(day.windows.length, 1);
  assert.equal(day.windows[0].startUtcMs, Date.parse('2026-12-31T11:25:00+08:00'));
  assert.equal(day.windows[0].endUtcMs, Date.parse('2026-12-31T11:40:00+08:00'));
  assert.equal(day.windows[0].crossesMidnight, false);

  let count = 0;
  for (let offset = 0; offset < 14; offset += 1) {
    const date = addLocalDays('2026-12-31', offset);
    const resolved = resolveWindows(h, date, []);
    assert.equal(resolved.ok, true);
    count += resolved.windows.length;
  }
  assert.equal(count, 14, 'daily habit yields one window per local date over 14 days');

  const leave = exception({ exceptionId: 'exc_leave', habitId: null });
  const suppressed = resolveWindows(h, '2026-12-31', [leave]);
  assert.equal(suppressed.ok, true);
  assert.deepEqual(suppressed.windows, []);
  assert.equal(suppressed.suppressed, true);
  assert.equal(suppressed.appliedException.exceptionId, 'exc_leave');
  assert.equal(resolveWindows(h, '2027-01-01', [leave]).windows.length, 1, 'the ordinary habit resumes automatically next day');
  const pending = resolveWindows(h, '2026-12-31', [{ ...leave, status: 'pending-owner' }]);
  assert.equal(pending.windows.length, 1, 'a pending exception never suppresses');
  assert.equal(pending.ignoredExceptions[0].reason, 'status:pending-owner');
  const cancelled = resolveWindows(h, '2026-12-31', [{ ...leave, status: 'cancelled' }]);
  assert.equal(cancelled.windows.length, 1, 'a cancelled exception never suppresses');
  const otherZone = resolveWindows(h, '2026-12-31', [{ ...leave, timeZone: NY }]);
  assert.equal(otherZone.windows.length, 1);
  assert.equal(otherZone.ignoredExceptions[0].reason, 'timezone-mismatch');
  const wrongHabit = resolveWindows(h, '2026-12-31', [{ ...leave, habitId: 'habit_other' }]);
  assert.equal(wrongHabit.windows.length, 1, 'a habit-scoped exception only applies to that habit');

  const crossHabit = habit({ habitId: 'habit_cross', localStart: '23:30', localEnd: '00:15' });
  const cross = resolveWindows(crossHabit, '2026-12-31', []);
  assert.equal(cross.windows.length, 1);
  assert.equal(cross.windows[0].startDate, '2026-12-31');
  assert.equal(cross.windows[0].endDate, '2027-01-01');
  assert.equal(cross.windows[0].startUtcMs, Date.parse('2026-12-31T23:30:00+08:00'));
  assert.equal(cross.windows[0].endUtcMs, Date.parse('2027-01-01T00:15:00+08:00'));
  assert.equal(cross.windows[0].crossesMidnight, true);

  const override = exception({
    exceptionId: 'exc_override', habitId: 'habit_base', kind: 'override',
    startLocal: '09:00', endLocal: '10:00',
  });
  const overridden = resolveWindows(h, '2026-12-31', [override]);
  assert.equal(overridden.ok, true);
  assert.equal(overridden.windows.length, 1);
  assert.equal(overridden.windows[0].source, 'override');
  assert.equal(overridden.windows[0].exceptionId, 'exc_override');
  assert.equal(overridden.windows[0].startUtcMs, Date.parse('2026-12-31T09:00:00+08:00'));
  const conflicting = resolveWindows(h, '2026-12-31', [override, { ...override, exceptionId: 'exc_override_2', habitId: null }]);
  assert.equal(conflicting.ok, true, 'a habit-specific override wins over a global one');
  const doubleOverride = resolveWindows(h, '2026-12-31', [override, { ...override, exceptionId: 'exc_override_2' }]);
  assert.equal(doubleOverride.code, 'conflicting-overrides');

  const weekdaysOnly = habit({ habitId: 'habit_weekdays', days: [1, 2, 3] });
  assert.equal(resolveWindows(weekdaysOnly, '2026-12-31', []).scheduled, false);
  assert.equal(resolveWindows(weekdaysOnly, '2026-12-31', []).windows.length, 0);
  assert.equal(resolveWindows(weekdaysOnly, '2027-01-04', []).windows.length, 1);

  const gapHabit = habit({ habitId: 'habit_gap', localStart: '02:30', localEnd: '03:30', timeZone: NY });
  const gap = resolveWindows(gapHabit, '2027-03-14', []);
  assert.equal(gap.ok, false);
  assert.equal(gap.code, 'dst-gap');
  const ambiguousHabit = habit({ habitId: 'habit_amb', localStart: '01:30', localEnd: '02:30', timeZone: NY });
  const ambiguous = resolveWindows(ambiguousHabit, '2027-11-07', []);
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.code, 'dst-ambiguous');
  const overrideGap = resolveWindows(habit({ timeZone: NY }), '2027-03-14', [exception({
    exceptionId: 'exc_gap', date: '2027-03-14', kind: 'override', startLocal: '02:30', endLocal: '03:30', timeZone: NY,
  })]);
  assert.equal(overrideGap.code, 'dst-gap');
});

test('W3 day-habit service: preview is memory-only, apply enforces token/confirm/revision and persists across restart', async () => {
  const root = mkroot('contract');
  const clock = { t: T0 };
  const service = makeService(root, clock);
  const statePath = path.join(root, DAY_HABIT_STATE_FILE);
  try {
    const initial = service.view(SCOPE);
    assert.equal(initial.ok, true);
    assert.equal(initial.schemaVersion, 1);
    assert.equal(initial.revision, 1);
    assert.deepEqual(initial.habits, []);
    assert.deepEqual(initial.exceptions, []);
    assert.equal(initial.stateFile, DAY_HABIT_STATE_FILE);
    assert.equal(initial.capabilities.scheduler, false);
    assert.equal(initial.capabilities.grantsSchedulingAuthority, false);
    assert.equal(initial.capabilities.touchesARoutine, false);

    const preview = await service.preview(SCOPE, 'add-habit', {
      title: '出门', localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: SH,
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.baseRevision, 1);
    assert.equal(preview.preview.after.title, '出门');
    assert.equal(preview.preview.duplicate, false);
    assert.equal(fs.existsSync(statePath), false, 'preview writes nothing to disk');
    assert.equal(service.view(SCOPE).habits.length, 0);

    const missingConfirm = await service.apply(SCOPE, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, expectedRevision: 1,
    });
    assert.equal(missingConfirm.code, 'confirmation-required');
    const wrongToken = await applyPreview(service, SCOPE, preview, { confirmationToken: 'wrong' });
    assert.equal(wrongToken.code, 'confirmation-token-invalid');
    const noRevision = await service.apply(SCOPE, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(noRevision.code, 'expected-revision-required');
    const wrongRevision = await applyPreview(service, SCOPE, preview, { expectedRevision: 99 });
    assert.equal(wrongRevision.code, 'expected-revision-mismatch');
    assert.equal(fs.existsSync(statePath), false, 'rejected applies never write');

    const applied = await applyPreview(service, SCOPE, preview);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.recordKind, 'habit');
    assert.equal(applied.readBack, true);
    assert.equal(applied.revision, 2);
    assert.equal(fs.existsSync(statePath), true);
    const stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.schemaVersion, 1);
    assert.equal(stored.revision, 2);
    assert.equal(Array.isArray(stored.habits), true);
    assert.equal(stored.habits.length, 1);
    assert.equal(stored.habits[0].habitId, applied.recordId);
    assert.equal(stored.habits[0].ownerId, 'owner');
    assert.equal(stored.habits[0].timeZone, SH);

    const duplicatePreview = await service.preview(SCOPE, 'add-habit', {
      title: '出门', localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: SH,
    });
    assert.equal(duplicatePreview.ok, true);
    assert.equal(duplicatePreview.preview.duplicate, true);
    const duplicateApply = await applyPreview(service, SCOPE, duplicatePreview);
    assert.equal(duplicateApply.ok, true);
    assert.equal(duplicateApply.applied, false);
    assert.equal(duplicateApply.deduplicated, true);
    assert.equal(duplicateApply.revision, 2, 'duplicate submit does not bump the revision');
    assert.equal(service.view(SCOPE).habits.length, 1);

    // Another owner in the same workspace never sees or changes this habit.
    const other = { workspaceId: 'ws-a', ownerId: 'owner-2', contextAudience: 'owner' };
    const otherView = service.view(other);
    assert.equal(otherView.habits.length, 0);
    assert.equal(otherView.exceptions.length, 0);
    assert.equal((await service.preview(other, 'add-exception', {
      date: '2026-12-31', kind: 'leave', timeZone: SH,
    })).ok, true);
    const otherWindow = service.todayWindows(other, { timeZone: SH, date: '2026-12-31' });
    assert.equal(otherWindow.windows.length, 0);
    const nonOwnerScope = await service.preview({ ...SCOPE, contextAudience: 'session:x' }, 'add-habit', {
      title: '越权', localStart: '09:00', localEnd: '09:30', timeZone: SH,
    });
    assert.equal(nonOwnerScope.code, 'owner-audience-required');
    const reopened = makeService(root, clock);
    const view = reopened.view(SCOPE);
    assert.equal(view.ok, true);
    assert.equal(view.revision, 2);
    assert.equal(view.habits.length, 1);
    assert.equal(view.habits[0].habitId, applied.recordId);
    const today = reopened.todayWindows(SCOPE, { timeZone: SH, date: '2026-12-31' });
    assert.equal(today.ok, true);
    assert.equal(today.windows.length, 1);
    assert.equal(today.windows[0].startUtcMs, Date.parse('2026-12-31T11:25:00+08:00'));
    const duplicateAfterRestart = await reopened.preview(SCOPE, 'add-habit', {
      title: '出门', localStart: '11:25', localEnd: '11:40', days: 'daily', timeZone: SH,
    });
    assert.equal(duplicateAfterRestart.preview.duplicate, true);
  } finally { cleanup(service, root); }
});

test('W3 day-habit service: leave suppression, auto recovery, dedupe, cancel and clarification', async () => {
  const root = mkroot('exception');
  const clock = { t: T0 };
  const service = makeService(root, clock);
  try {
    const habitId = await addHabit(service, SCOPE);
    const today = () => service.todayWindows(SCOPE, { timeZone: SH });
    assert.equal(today().date, '2026-12-31', 'local date is derived from the user time zone and clock');
    assert.equal(today().windows.length, 1);

    // Question / hypothetical wording never becomes a confirmed exception.
    for (const text of ['如果明天休假呢', '明天会休假吗', '也许明天休假']) {
      const clarify = await service.preview(SCOPE, 'add-exception', {
        date: '2027-01-01', kind: 'leave', timeZone: SH, text,
      });
      assert.equal(clarify.ok, false, text);
      assert.equal(clarify.code, 'clarification-required');
      assert.equal(clarify.clarificationRequired, true);
      assert.equal(clarify.persisted, false);
      assert.equal('previewId' in clarify, false);
    }
    assert.equal(service.view(SCOPE).exceptions.length, 0);
    assert.equal(today().windows.length, 1);
    const missingDate = await service.preview(SCOPE, 'add-exception', { kind: 'leave', timeZone: SH, text: '今天休假' });
    assert.equal(missingDate.code, 'explicit-date-required');
    const relativeDate = await service.preview(SCOPE, 'add-exception', { date: '今天', kind: 'leave', timeZone: SH, text: '今天休假' });
    assert.equal(relativeDate.code, 'explicit-date-required');
    const declarative = await service.preview(SCOPE, 'add-exception', {
      date: '2027-01-01', kind: 'leave', timeZone: SH, text: '明天休假',
    });
    assert.equal(declarative.ok, true);
    assert.equal(service.cancelPreview(SCOPE, declarative.previewId).ok, true, 'cancelled preview never writes');

    // Preview writes nothing and does not suppress.
    const preview = await service.preview(SCOPE, 'add-exception', {
      habitId, date: '2026-12-31', kind: 'leave', timeZone: SH, text: '今天休假',
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.preview.after.status, 'confirmed');
    assert.equal(preview.preview.after.kind, 'leave');
    assert.equal(today().windows.length, 1, 'preview is not effective before confirmation');
    assert.equal(service.view(SCOPE).exceptions.length, 0);

    const applied = await applyPreview(service, SCOPE, preview);
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.recordId, preview.preview.after.exceptionId);
    const afterLeave = today();
    assert.equal(afterLeave.windows.length, 0);
    assert.equal(afterLeave.exceptions.length, 1);
    assert.equal(afterLeave.exceptions[0].status, 'confirmed');
    const tomorrow = service.todayWindows(SCOPE, { timeZone: SH, date: '2027-01-01' });
    assert.equal(tomorrow.windows.length, 1, 'the habit resumes on the next local date with no timer');
    const viewAfter = service.view(SCOPE);
    assert.equal(viewAfter.exceptions.length, 1);
    assert.equal(viewAfter.exceptions[0].status, 'confirmed');
    assert.equal(viewAfter.exceptions.some((item) => item.status === 'pending-owner'), false);

    // Repeated submit dedupes by habit/date/kind and leaves revision untouched.
    const revisionBefore = viewAfter.revision;
    const repeat = await service.preview(SCOPE, 'add-exception', {
      habitId, date: '2026-12-31', kind: 'leave', timeZone: SH, text: '今天休假',
    });
    assert.equal(repeat.ok, true);
    assert.equal(repeat.preview.duplicate, true);
    const repeatApply = await applyPreview(service, SCOPE, repeat);
    assert.equal(repeatApply.ok, true);
    assert.equal(repeatApply.applied, false);
    assert.equal(repeatApply.deduplicated, true);
    assert.equal(repeatApply.recordId, applied.recordId);
    assert.equal(repeatApply.revision, revisionBefore);
    assert.equal(service.view(SCOPE).exceptions.length, 1);

    // Early cancel restores the same day immediately.
    const cancelPreview = await service.preview(SCOPE, 'cancel-exception', { exceptionId: applied.recordId });
    assert.equal(cancelPreview.ok, true, JSON.stringify(cancelPreview));
    assert.equal(cancelPreview.preview.after.status, 'cancelled');
    assert.equal(today().windows.length, 0, 'cancel preview is not effective before confirmation');
    const cancelled = await applyPreview(service, SCOPE, cancelPreview);
    assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
    assert.equal(cancelled.applied, true);
    assert.equal(today().windows.length, 1, 'cancelling a confirmed leave restores today');
    const stored = service.view(SCOPE).exceptions;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].status, 'cancelled');
    assert.equal(stored[0].cancelledAtUtcMs, clock.t);
    const cancelAgain = await service.preview(SCOPE, 'cancel-exception', { exceptionId: applied.recordId });
    assert.equal(cancelAgain.code, 'no-changes');

    // After cancellation the same key can be confirmed again as a new revision.
    const again = await service.preview(SCOPE, 'add-exception', {
      habitId, date: '2026-12-31', kind: 'leave', timeZone: SH, text: '今天休假',
    });
    assert.equal(again.ok, true);
    assert.equal(again.preview.duplicate, false);
    const againApplied = await applyPreview(service, SCOPE, again);
    assert.equal(againApplied.ok, true);
    assert.equal(againApplied.applied, true);
    assert.notEqual(againApplied.recordId, applied.recordId);
    assert.equal(today().windows.length, 0);
    assert.equal(service.view(SCOPE).exceptions.length, 2);
  } finally { cleanup(service, root); }
});

test('W3 day-habit service: cancel/expiry/stale previews and oversize state safety', async () => {
  const root = mkroot('preview');
  const clock = { t: T0 };
  const service = makeService(root, clock, { ttlMs: 1000 });
  try {
    const expired = await service.preview(SCOPE, 'add-habit', {
      title: '过期预览', localStart: '08:00', localEnd: '08:30', timeZone: SH,
    });
    clock.t = T0 + 2000;
    const expiredApply = await applyPreview(service, SCOPE, expired);
    assert.equal(expiredApply.code, 'preview-expired');
    assert.equal(service.view(SCOPE).habits.length, 0);

    clock.t = T0;
    const cancelledPreview = await service.preview(SCOPE, 'add-habit', {
      title: '取消预览', localStart: '08:00', localEnd: '08:30', timeZone: SH,
    });
    const cancel = service.cancelPreview(SCOPE, cancelledPreview.previewId);
    assert.equal(cancel.ok, true);
    assert.equal(cancel.cancelled, true);
    assert.equal((await applyPreview(service, SCOPE, cancelledPreview)).code, 'preview-not-found');
    assert.equal(service.view(SCOPE).habits.length, 0);

    const first = await service.preview(SCOPE, 'add-habit', {
      title: '甲方习惯', localStart: '09:00', localEnd: '09:30', timeZone: SH,
    });
    const second = await service.preview(SCOPE, 'add-habit', {
      title: '乙方习惯', localStart: '10:00', localEnd: '10:30', timeZone: SH,
    });
    assert.equal(first.baseRevision, second.baseRevision);
    assert.equal((await applyPreview(service, SCOPE, first)).ok, true);
    const stale = await applyPreview(service, SCOPE, second);
    assert.equal(stale.code, 'stale-preview');
    assert.equal(stale.requiresRepreview, true);
    assert.equal(service.view(SCOPE).habits.length, 1);
    assert.equal(service.view(SCOPE).habits[0].title, '甲方习惯');

    // Corrupted state is reported and never overwritten.
    const statePath = path.join(root, DAY_HABIT_STATE_FILE);
    fs.writeFileSync(statePath, '{ not json', 'utf8');
    const brokenView = service.view(SCOPE);
    assert.equal(brokenView.ok, false);
    assert.equal(brokenView.code, 'day-habit-state-invalid-json');
    const brokenPreview = await service.preview(SCOPE, 'add-habit', {
      title: '损坏状态', localStart: '12:00', localEnd: '12:30', timeZone: SH,
    });
    assert.equal(brokenPreview.code, 'day-habit-state-invalid-json');
    assert.equal(fs.readFileSync(statePath, 'utf8'), '{ not json', 'corrupt file is preserved');
    fs.writeFileSync(statePath, JSON.stringify({ schemaVersion: 2, revision: 1, habits: [], exceptions: [] }), 'utf8');
    assert.equal(service.view(SCOPE).code, 'day-habit-state-unsupported-version');
  } finally { cleanup(service, root); }
});

test('W3 day-habit service: time-zone change requires explicit reconfirmation and is never silently shifted', async () => {
  const root = mkroot('timezone');
  const clock = { t: T0 };
  const service = makeService(root, clock);
  try {
    const habitId = await addHabit(service, SCOPE);
    const exceptionId = await addException(service, SCOPE, {
      habitId, date: '2026-12-31', kind: 'leave', timeZone: SH, text: '今天休假',
    });
    const shanghai = service.todayWindows(SCOPE, { timeZone: SH, date: '2026-12-31' });
    assert.equal(shanghai.windows.length, 0);
    assert.equal(shanghai.reconfirmationRequired, false);
    const missingZone = service.todayWindows(SCOPE, { date: '2026-12-31' });
    assert.equal(missingZone.code, 'time-zone-required');

    const newYork = service.todayWindows(SCOPE, { timeZone: NY, date: '2026-12-31' });
    assert.equal(newYork.ok, true);
    assert.equal(newYork.windows.length, 0, 'an old-zone habit is not shifted silently');
    assert.equal(newYork.exceptions.length, 0, 'an old-zone exception is not applied silently');
    assert.equal(newYork.reconfirmationRequired, true);
    assert.deepEqual(new Set(newYork.needsReconfirmation.map((item) => item.kind)), new Set(['habit', 'exception']));
    assert.equal(newYork.needsReconfirmation.every((item) => item.timeZone === SH && item.expectedTimeZone === NY), true);

    // Reconfirm the habit in the new zone; the old exception still holds.
    const habitReconfirm = await service.preview(SCOPE, 'reconfirm-timezone', { kind: 'habit', id: habitId, timeZone: NY });
    assert.equal(habitReconfirm.ok, true, JSON.stringify(habitReconfirm));
    assert.equal(habitReconfirm.preview.before.timeZone, SH);
    assert.equal(habitReconfirm.preview.after.timeZone, NY);
    assert.equal((await applyPreview(service, SCOPE, habitReconfirm)).ok, true);
    const afterHabit = service.todayWindows(SCOPE, { timeZone: NY, date: '2026-12-31' });
    assert.equal(afterHabit.windows.length, 1, 'habit now follows the confirmed New York wall clock');
    assert.equal(afterHabit.windows[0].startUtcMs, Date.parse('2026-12-31T11:25:00-05:00'));
    assert.equal(afterHabit.exceptions.length, 0);
    assert.equal(afterHabit.reconfirmationRequired, true);
    assert.deepEqual(afterHabit.needsReconfirmation.map((item) => item.kind), ['exception']);

    const exceptionReconfirm = await service.preview(SCOPE, 'reconfirm-timezone', {
      kind: 'exception', id: exceptionId, timeZone: NY,
    });
    assert.equal(exceptionReconfirm.ok, true, JSON.stringify(exceptionReconfirm));
    assert.equal((await applyPreview(service, SCOPE, exceptionReconfirm)).ok, true);
    const finalView = service.todayWindows(SCOPE, { timeZone: NY, date: '2026-12-31' });
    assert.equal(finalView.windows.length, 0, 'the reconfirmed leave applies in the new zone');
    assert.equal(finalView.exceptions.length, 1);
    assert.equal(finalView.reconfirmationRequired, false);
    assert.equal(service.todayWindows(SCOPE, { timeZone: NY, date: '2027-01-01' }).windows.length, 1);
    const sameZone = await service.preview(SCOPE, 'reconfirm-timezone', { kind: 'habit', id: habitId, timeZone: NY });
    assert.equal(sameZone.code, 'no-changes');
    const badZone = await service.preview(SCOPE, 'reconfirm-timezone', { kind: 'habit', id: habitId, timeZone: 'Nowhere' });
    assert.equal(badZone.code, 'invalid-timezone');
  } finally { cleanup(service, root); }
});

test('W3 day-habit service never reads or writes a-routine.json or A authorization state', async () => {
  const root = mkroot('a-routine');
  const clock = { t: T0 };
  const routinePath = path.join(root, 'a-routine.json');
  const sentinel = JSON.stringify({ schemaVersion: 1, timeZone: SH, sleepAt: '23:00', wakeAt: '07:00', overrides: [] });
  fs.writeFileSync(routinePath, sentinel, 'utf8');
  const before = fs.statSync(routinePath);
  const service = makeService(root, clock);
  try {
    await addHabit(service, SCOPE);
    await addException(service, SCOPE, { date: '2026-12-31', kind: 'leave', timeZone: SH, text: '今天休假' });
    assert.equal(service.todayWindows(SCOPE, { timeZone: SH, date: '2026-12-31' }).windows.length, 0);
    assert.equal(fs.readFileSync(routinePath, 'utf8'), sentinel, 'a-routine.json bytes are untouched');
    const after = fs.statSync(routinePath);
    assert.equal(after.mtimeMs, before.mtimeMs, 'a-routine.json was never rewritten');
    assert.equal(fs.readdirSync(root).sort().join(','), ['a-routine.json', DAY_HABIT_STATE_FILE].sort().join(','));
    const view = service.view(SCOPE);
    assert.equal(view.capabilities.touchesARoutine, false);
    assert.equal(view.capabilities.touchesAAuthorization, false);
    assert.equal(view.capabilities.grantsSchedulingAuthority, false);
    const source = fs.readFileSync(new URL('../src/host/day-habit-service.js', import.meta.url), 'utf8');
    assert.equal(/from\s+['"][^'"]*routine[^'"]*['"]/.test(source), false, 'the service imports no routine/A module');
    const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.equal(/a-heartbeat|a-routine|routine-service|activation|ledger/.test(codeOnly), false,
      'the service code never references A routine files or authorization state');
  } finally { cleanup(service, root); }
});
