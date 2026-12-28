import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  addMonthsAnchored,
  describeRule,
  listOccurrences,
  normalizeRule,
  occurrenceForIndex,
  ruleWarnings,
} from '../src/core/date-occasion.js';
import {
  DATE_PREVIEW_TTL_MS,
  createDateOccasionService,
} from '../src/host/date-occasion-service.js';

const T0 = Date.parse('2027-01-01T00:00:00Z');
const SCOPE = { workspaceId: 'ws-e-a', sessionId: 'session-e-a', contextAudience: 'owner' };
const SAME_WS_OTHER_SESSION = { ...SCOPE, sessionId: 'session-e-a2' };
const OTHER_WORKSPACE = { workspaceId: 'ws-e-b', sessionId: 'session-e-b', contextAudience: 'owner' };

function eventInput(overrides = {}) {
  return {
    subject: 'user',
    title: '纪念日',
    note: null,
    localDraft: null,
    startDate: '2027-04-10',
    startTimeZone: 'Asia/Shanghai',
    startTime: null,
    calendar: 'gregory',
    rule: { kind: 'fixed-solar', repeat: 'yearly' },
    reminder: { mode: 'record-only' },
    hidden: false,
    silent: false,
    ...overrides,
  };
}

function monthlyInput(overrides = {}) {
  return eventInput({
    title: '每月纪念',
    startDate: '2027-01-31',
    rule: { kind: 'monthly' },
    reminder: { mode: 'on-day', at: '09:00' },
    ...overrides,
  });
}

async function makeFixture(t, { now = T0, readLegacy = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-e-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'date-occasion-state.json');
  const clock = { value: now };
  const create = () => createDateOccasionService({ statePath, now: () => clock.value, readLegacy });
  return {
    dir,
    statePath,
    clock,
    service: create(),
    reopen: create,
    setNow(value) { clock.value = value; },
  };
}

async function act(service, scope, action, input) {
  const preview = service.preview(scope, action, input);
  assert.equal(preview.ok, true, `preview ${action}: ${JSON.stringify(preview)}`);
  const applied = await service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken,
    confirm: true,
  });
  assert.equal(applied.ok, true, `apply ${action}: ${JSON.stringify(applied)}`);
  return { preview, applied };
}

async function createEvent(service, scope, input) {
  return await act(service, scope, 'create-event', input);
}

function pickEvent(event) {
  const fields = [
    'id', 'workspaceId', 'audience', 'subject', 'title', 'note', 'localDraft', 'startDate',
    'startTimeZone', 'startTime', 'calendar', 'rule', 'reminder', 'hidden', 'silent', 'status',
    'skips', 'provenance', 'createdAt', 'updatedAt', 'createdAtUtcMs', 'updatedAtUtcMs', 'revision',
  ];
  return Object.fromEntries(fields.map((field) => [field, event[field]]));
}

test('E core: task-book month, hundred-day, leap-day and interval arithmetic', () => {
  assert.equal(addMonthsAnchored('2026-11-25', 1), '2026-12-25');
  assert.equal(addMonthsAnchored('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonthsAnchored('2027-01-31', 2), '2027-03-31');
  assert.equal(addMonthsAnchored('2027-01-31', 3), '2027-04-30');
  assert.equal(addMonthsAnchored('2028-02-29', 1), '2028-03-29');

  const monthly = normalizeRule({ kind: 'monthly' }).rule;
  assert.deepEqual(
    listOccurrences(monthly, '2027-01-31', { from: '2027-01-01', limit: 4 }).occurrences.map((entry) => entry.date),
    ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'],
  );
  assert.equal(occurrenceForIndex(monthly, '2027-01-31', 1), '2027-02-28');
  assert.equal(occurrenceForIndex(monthly, '2027-01-31', 2), '2027-03-31');

  const inclusive = normalizeRule({ kind: 'hundred-day', countMode: 'inclusive' }).rule;
  const elapsed = normalizeRule({ kind: 'hundred-day', countMode: 'elapsed' }).rule;
  assert.equal(occurrenceForIndex(inclusive, '2027-01-01', 0), '2027-04-10');
  assert.equal(occurrenceForIndex(elapsed, '2027-01-01', 0), '2027-04-11');
  assert.match(describeRule(inclusive, { startDate: '2027-01-01' }), /含起始日第 100 天/);
  assert.match(describeRule(elapsed, { startDate: '2027-01-01' }), /满 100 天/);

  const feb28 = normalizeRule({ kind: 'yearly-anniversary', feb29Policy: 'feb28' }).rule;
  const mar01 = normalizeRule({ kind: 'yearly-anniversary', feb29Policy: 'mar01' }).rule;
  const leapOnly = normalizeRule({ kind: 'yearly-anniversary', feb29Policy: 'leap-only' }).rule;
  assert.deepEqual(
    listOccurrences(feb28, '2028-02-29', { from: '2029-01-01', limit: 4 }).occurrences.map((entry) => entry.date),
    ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'],
  );
  assert.equal(occurrenceForIndex(mar01, '2028-02-29', 1), '2029-03-01');
  assert.equal(listOccurrences(leapOnly, '2028-02-29', { from: '2029-01-01', limit: 1 }).occurrences[0].date, '2032-02-29');

  const fixedYearly = normalizeRule({ kind: 'fixed-solar', repeat: 'yearly' }).rule;
  const fixedOnce = normalizeRule({ kind: 'fixed-solar', repeat: 'once' }).rule;
  assert.deepEqual(
    listOccurrences(fixedYearly, '2027-01-31', { from: '2027-01-01', limit: 2 }).occurrences.map((entry) => entry.date),
    ['2027-01-31', '2028-01-31'],
  );
  assert.deepEqual(
    listOccurrences(fixedOnce, '2027-01-31', { from: '2027-01-01', to: '2028-12-31' }).occurrences.map((entry) => entry.date),
    ['2027-01-31'],
  );
  assert.deepEqual(
    listOccurrences(fixedOnce, '2026-01-31', { from: '2027-01-01', limit: 5 }).occurrences,
    [],
  );

  const custom = normalizeRule({ kind: 'custom-interval', every: 2, unit: 'month' }).rule;
  assert.deepEqual(
    listOccurrences(custom, '2027-01-31', { from: '2027-01-01', limit: 3 }).occurrences.map((entry) => entry.date),
    ['2027-03-31', '2027-05-31', '2027-07-31'],
  );
  const customYear = normalizeRule({
    kind: 'custom-interval', every: 2, unit: 'year', feb29Policy: 'mar01',
  }).rule;
  assert.deepEqual(
    listOccurrences(customYear, '2028-02-29', { from: '2029-01-01', limit: 2 }).occurrences.map((entry) => entry.date),
    ['2030-03-01', '2032-02-29'],
  );
  assert.ok(ruleWarnings(feb28, '2028-02-29').some((warning) => warning.code === 'feb29-policy'));
  assert.ok(ruleWarnings(monthly, '2027-01-31').some((warning) => warning.code === 'month-end-anchored'));
});

test('E service: preview writes nothing; confirmation, token and read-back are enforced', async (t) => {
  const h = await makeFixture(t);
  assert.equal(fs.existsSync(h.statePath), false);
  assert.equal(typeof h.service.view, 'function');
  assert.equal(typeof h.service.preview, 'function');
  assert.equal(typeof h.service.apply, 'function');
  assert.equal(typeof h.service.cancelPreview, 'function');
  assert.equal(typeof h.service.undo, 'function');
  assert.equal(typeof h.service.verify, 'function');
  assert.equal(typeof h.service.exportScope, 'function');
  assert.equal(typeof h.service.previewImport, 'function');
  assert.equal(typeof h.service.applyImport, 'function');
  assert.equal(typeof h.service.proposeEvent, 'function');
  assert.equal(typeof h.service.listCandidates, 'function');
  assert.equal(typeof h.service.acceptCandidate, 'function');
  assert.equal(typeof h.service.rejectCandidate, 'function');
  assert.equal(typeof h.service.reminderEvents, 'function');

  const input = eventInput({
    note: '备注',
    localDraft: '本地草稿',
    reminder: { mode: 'advance', offsetsDays: [7, 1], at: '09:00' },
  });
  const preview = h.service.preview(SCOPE, 'create-event', input);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(typeof preview.previewId, 'string');
  assert.equal(typeof preview.confirmationToken, 'string');
  assert.equal(preview.preview.action, 'create-event');
  assert.equal(preview.preview.before, null);
  assert.equal(preview.preview.after.title, '纪念日');
  assert.equal(preview.preview.after.subject, 'user');
  assert.equal(preview.preview.after.revision, 1);
  assert.ok(preview.preview.occurrences.length > 0);
  assert.match(preview.preview.algorithmLabel, /公历固定日/);
  assert.equal(fs.existsSync(h.statePath), false, 'preview must not create the state file');
  assert.equal(h.service.view(SCOPE).events.length, 0);
  assert.equal(fs.existsSync(h.statePath), false, 'view must not create the state file');
  const emptyView = h.service.view(SCOPE);
  assert.equal(emptyView.legacy.available, false);
  assert.equal(emptyView.legacy.code, 'legacy-reader-unavailable');
  assert.equal(emptyView.capabilities.timer, false);
  assert.equal(emptyView.capabilities.modelCalls, false);
  assert.equal(emptyView.capabilities.readsGAuthorization, false);
  assert.equal(emptyView.capabilities.externalDelivery, false);

  const notConfirmed = await h.service.apply(SCOPE, preview.previewId, {
    confirmationToken: preview.confirmationToken,
    confirm: false,
  });
  assert.equal(notConfirmed.ok, false);
  assert.equal(notConfirmed.code, 'confirmation-required');
  const wrongToken = await h.service.apply(SCOPE, preview.previewId, {
    confirmationToken: 'not-the-token',
    confirm: true,
  });
  assert.equal(wrongToken.ok, false);
  assert.equal(wrongToken.code, 'preview-token-mismatch');
  assert.equal(fs.existsSync(h.statePath), false);

  const applied = await h.service.apply(SCOPE, preview.previewId, {
    confirmationToken: preview.confirmationToken,
    confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  assert.equal(applied.readBack, true);
  assert.equal(typeof applied.actionId, 'string');
  assert.equal(fs.existsSync(h.statePath), true);
  const view = h.service.view(SCOPE);
  assert.equal(view.events.length, 1);
  assert.equal(view.events[0].id, applied.result.id);
  assert.equal(view.events[0].revision, 1);
  assert.equal(view.events[0].reminder.mode, 'advance');
  assert.deepEqual(view.events[0].reminder.offsetsDays, [1, 7]);
  assert.equal(view.actions.length, 1);
  assert.equal(view.actions[0].status, 'applied');
  assert.equal(h.service.verify(SCOPE, applied.actionId).verified, true);
});

test('E service: stale, cancelled and expired previews are not reusable', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, monthlyInput({ title: 'A' }));
  const eventId = created.result.id;

  const oldEdit = h.service.preview(SCOPE, 'edit-event', { id: eventId, title: '旧预览' });
  assert.equal(oldEdit.ok, true);
  const { applied: hidden } = await act(h.service, SCOPE, 'set-hidden', { id: eventId, hidden: true });
  assert.equal(hidden.ok, true);
  const stale = await h.service.apply(SCOPE, oldEdit.previewId, {
    confirmationToken: oldEdit.confirmationToken,
    confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'revision-conflict');
  assert.equal(h.service.view(SCOPE, { revealHidden: true }).events[0].title, 'A');

  const cancelled = h.service.preview(SCOPE, 'pause-event', { id: eventId });
  assert.equal(cancelled.ok, true);
  assert.equal(h.service.cancelPreview(SCOPE, cancelled.previewId).cancelled, true);
  assert.equal(h.service.cancelPreview(SCOPE, cancelled.previewId).code, 'preview-not-found');
  const cancelledApply = await h.service.apply(SCOPE, cancelled.previewId, {
    confirmationToken: cancelled.confirmationToken, confirm: true,
  });
  assert.equal(cancelledApply.code, 'preview-not-found');

  const expiring = h.service.preview(SCOPE, 'edit-event', { id: eventId, title: '很快过期' });
  assert.equal(expiring.ok, true);
  h.setNow(T0 + DATE_PREVIEW_TTL_MS + 1);
  const expired = await h.service.apply(SCOPE, expiring.previewId, {
    confirmationToken: expiring.confirmationToken, confirm: true,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');

  const scoped = h.service.preview(SCOPE, 'edit-event', { id: eventId, title: '跨工作区' });
  assert.equal(scoped.ok, true);
  const wrongScope = await h.service.apply(OTHER_WORKSPACE, scoped.previewId, {
    confirmationToken: scoped.confirmationToken, confirm: true,
  });
  assert.equal(wrongScope.ok, false);
  assert.equal(wrongScope.code, 'preview-scope-mismatch');
});

test('E service: concurrent confirmed writes are serialized and one stale plan cannot overwrite another', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, monthlyInput({ title: '并发' }));
  const id = created.result.id;
  const pause = h.service.preview(SCOPE, 'pause-event', { id });
  const silent = h.service.preview(SCOPE, 'set-silent', { id, silent: true });
  assert.equal(pause.ok, true);
  assert.equal(silent.ok, true);
  const results = await Promise.all([
    h.service.apply(SCOPE, pause.previewId, { confirmationToken: pause.confirmationToken, confirm: true }),
    h.service.apply(SCOPE, silent.previewId, { confirmationToken: silent.confirmationToken, confirm: true }),
  ]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  const failed = results.find((result) => !result.ok);
  assert.equal(failed.code, 'revision-conflict');
  const view = h.service.view(SCOPE);
  assert.equal(view.events.length, 1);
  assert.equal(view.actions.length, 2, 'create plus exactly one serialized write');
  assert.equal(view.events[0].status === 'paused' || view.events[0].silent === true, true);
  const after = await createEvent(h.service, SCOPE, eventInput({ title: '并发后仍可写' }));
  assert.equal(after.applied.ok, true);
  assert.equal(h.service.view(SCOPE).events.length, 2);
});

test('E service: a concurrent read during this instance’s atomic commit does not poison the instance', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, eventInput({ title: '并发读取前' }));
  const id = created.result.id;
  const preview = h.service.preview(SCOPE, 'edit-event', { id, title: '提交中的并发读取' });
  assert.equal(preview.ok, true);

  const originalRename = fsp.rename;
  let markRenamed;
  const renamed = new Promise((resolve) => { markRenamed = resolve; });
  let releaseRename;
  const holdRename = new Promise((resolve) => { releaseRename = resolve; });
  fsp.rename = async (...args) => {
    const result = await originalRename(...args);
    markRenamed();
    await holdRename;
    return result;
  };
  let pending = null;
  try {
    pending = h.service.apply(SCOPE, preview.previewId, {
      confirmationToken: preview.confirmationToken,
      confirm: true,
    });
    await Promise.race([
      renamed,
      new Promise((_, reject) => setTimeout(() => reject(new Error('E apply did not reach atomic rename')), 2000)),
    ]);
    // The file is now at revision N+1, but persist has not yet adopted it in
    // memory. A refresh in another tab performs exactly this read.
    const during = h.service.view(SCOPE);
    assert.equal(during.ok, true, JSON.stringify(during));
    assert.equal(during.revision, created.revision + 1);
    assert.equal(during.events[0].title, '提交中的并发读取');
    releaseRename();
    const confirmed = await pending;
    assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
    const after = h.service.view(SCOPE);
    assert.equal(after.ok, true, JSON.stringify(after));
    assert.equal(after.events[0].title, '提交中的并发读取');
  } finally {
    releaseRename();
    if (pending) await pending.catch(() => {});
    fsp.rename = originalRename;
  }
});

test('E service: hide, silence, draft, quiet, pause and archive states behave independently', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, monthlyInput({
    title: '秘密纪念日',
    note: '秘密备注',
    localDraft: '秘密草稿',
  }));
  const id = created.result.id;
  assert.ok(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length > 0);

  const staleEdit = h.service.preview(SCOPE, 'edit-event', { id, title: '旧标题' });
  await act(h.service, SCOPE, 'set-hidden', { id, hidden: true });
  const staleApply = await h.service.apply(SCOPE, staleEdit.previewId, {
    confirmationToken: staleEdit.confirmationToken, confirm: true,
  });
  assert.equal(staleApply.code, 'revision-conflict');

  const hiddenView = h.service.view(SCOPE);
  assert.equal(hiddenView.hiddenCount, 1);
  assert.equal(hiddenView.events[0].hidden, true);
  assert.equal(hiddenView.events[0].title, null);
  assert.equal(hiddenView.events[0].note, null);
  assert.equal(hiddenView.events[0].localDraft, null);
  assert.equal(hiddenView.events[0].redacted, true);
  const revealed = h.service.view(SCOPE, { revealHidden: true });
  assert.equal(revealed.events[0].title, '秘密纪念日');
  assert.equal(revealed.events[0].localDraft, '秘密草稿');
  const hiddenReminders = h.service.reminderEvents(SCOPE, { nowUtcMs: T0 });
  assert.ok(hiddenReminders.events.length > 0);
  assert.equal(hiddenReminders.events[0].title, '纪念日提醒');
  assert.equal(hiddenReminders.events[0].summary, null);
  assert.equal(JSON.stringify(hiddenReminders).includes('秘密'), false);

  await act(h.service, SCOPE, 'set-hidden', { id, hidden: false });
  await act(h.service, SCOPE, 'set-silent', { id, silent: true });
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  await act(h.service, SCOPE, 'set-silent', { id, silent: false });
  assert.ok(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length > 0);

  await act(h.service, SCOPE, 'set-reminder', { id, reminder: { mode: 'quiet', at: '09:00' } });
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  await act(h.service, SCOPE, 'set-reminder', { id, reminder: { mode: 'record-only' } });
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  await act(h.service, SCOPE, 'set-reminder', { id, reminder: { mode: 'advance', offsetsDays: [1, 7], at: '09:00' } });
  assert.ok(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length > 0);

  await act(h.service, SCOPE, 'pause-event', { id });
  assert.equal(h.service.view(SCOPE).events[0].status, 'paused');
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  await act(h.service, SCOPE, 'resume-event', { id });
  assert.ok(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length > 0);
  await act(h.service, SCOPE, 'archive-event', { id });
  assert.equal(h.service.view(SCOPE).events[0].status, 'archived');
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  await act(h.service, SCOPE, 'restore-event', { id });
  assert.equal(h.service.view(SCOPE).events[0].status, 'active');
  assert.ok(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length > 0);

  await act(h.service, SCOPE, 'prepare-draft', { id, text: '新的本地草稿' });
  assert.equal(h.service.view(SCOPE).events[0].localDraft, '新的本地草稿');
});

test('E service: edit keeps subject; start change previews impact and undo/verify are revision-safe', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, monthlyInput({
    subject: 'agent', title: '她的满月',
  }));
  const id = created.result.id;
  const createAction = created.actionId;

  const { preview: editPreview, applied: edited } = await act(h.service, SCOPE, 'edit-event', { id, title: '她的满月（修订）' });
  assert.equal(edited.result.subject, 'agent');
  assert.equal(edited.result.revision, 2);
  assert.equal(h.service.view(SCOPE).events[0].subject, 'agent');
  assert.equal(h.service.preview(SCOPE, 'edit-event', { id, subject: 'user' }).code, 'subject-immutable');
  assert.equal(h.service.preview(SCOPE, 'edit-event', { id, hidden: true }).code, 'field-not-editable-here');
  assert.equal(h.service.verify(SCOPE, edited.actionId).verified, true);

  const startPreview = h.service.preview(SCOPE, 'change-start', { id, startDate: '2027-03-31' });
  assert.equal(startPreview.ok, true, JSON.stringify(startPreview));
  assert.equal(startPreview.preview.before.startDate, '2027-01-31');
  assert.equal(startPreview.preview.after.startDate, '2027-03-31');
  assert.equal(startPreview.preview.impact.before.occurrences[0].date, '2027-02-28');
  assert.equal(startPreview.preview.impact.after.occurrences[0].date, '2027-04-30');
  const started = await h.service.apply(SCOPE, startPreview.previewId, {
    confirmationToken: startPreview.confirmationToken, confirm: true,
  });
  assert.equal(started.ok, true, JSON.stringify(started));
  assert.equal(h.service.view(SCOPE).events[0].startDate, '2027-03-31');
  assert.equal(h.service.verify(SCOPE, started.actionId).verified, true);
  assert.equal((await h.service.undo(SCOPE, started.actionId, { confirm: false })).code, 'confirmation-required');
  const undone = await h.service.undo(SCOPE, started.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(h.service.view(SCOPE).events[0].startDate, '2027-01-31');
  assert.equal(h.service.view(SCOPE).events[0].revision, 4);
  assert.equal((await h.service.undo(SCOPE, started.actionId, { confirm: true })).code, 'already-undone');
  assert.equal(h.service.verify(SCOPE, started.actionId).code, 'action-undone');

  const secondStart = await act(h.service, SCOPE, 'change-start', { id, startDate: '2027-05-31' });
  await act(h.service, SCOPE, 'edit-event', { id, title: '后续修订' });
  assert.equal((await h.service.undo(SCOPE, secondStart.applied.actionId, { confirm: true })).code, 'undo-conflict');
  assert.equal(h.service.verify(SCOPE, createAction).code, 'verify-conflict');
  assert.equal(h.service.verify(SCOPE, edited.actionId).code, 'verify-conflict');
});

test('E service: undo of creation removes only that record; later independent records remain', async (t) => {
  const h = await makeFixture(t);
  const a = await createEvent(h.service, SCOPE, eventInput({ title: 'A', startDate: '2027-04-10' }));
  const b = await createEvent(h.service, SCOPE, eventInput({ title: 'B', startDate: '2027-04-11' }));
  assert.equal(h.service.view(SCOPE).events.length, 2);
  const undone = await h.service.undo(SCOPE, a.applied.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const view = h.service.view(SCOPE);
  assert.equal(view.events.length, 1);
  assert.equal(view.events[0].id, b.applied.result.id);
  assert.equal(view.events[0].title, 'B');
  assert.equal((await h.service.undo(SCOPE, a.applied.actionId, { confirm: true })).code, 'already-undone');
  assert.equal(h.service.verify(SCOPE, a.applied.actionId).code, 'action-undone');
  assert.equal(h.service.verify(SCOPE, b.applied.actionId).verified, true);
});

test('E service: skip suppresses every node for one occurrence; late creation has no backfill', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, monthlyInput({
    title: '多节点', reminder: { mode: 'advance', offsetsDays: [1, 7], at: '09:00' },
  }));
  const id = created.result.id;
  const before = h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events;
  assert.equal(before.filter((node) => node.occurrenceDate === '2027-02-28').length, 2);
  const { applied: skipped } = await act(h.service, SCOPE, 'skip-occurrence', { id, occurrenceDate: '2027-02-28' });
  const after = h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events;
  assert.equal(after.some((node) => node.occurrenceDate === '2027-02-28'), false);
  assert.ok(after.some((node) => node.occurrenceDate === '2027-03-31'));
  assert.equal(h.service.preview(SCOPE, 'skip-occurrence', {
    id, occurrenceDate: '2027-02-28',
  }).code, 'already-skipped');
  assert.equal(h.service.preview(SCOPE, 'skip-occurrence', {
    id, occurrenceDate: '2027-02-27',
  }).code, 'not-an-occurrence');
  assert.equal((await h.service.undo(SCOPE, skipped.actionId, { confirm: true })).ok, true);
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events
    .filter((node) => node.occurrenceDate === '2027-02-28').length, 2);

  const late = await makeFixture(t, { now: Date.parse('2027-01-01T02:00:00Z') });
  await createEvent(late.service, SCOPE, eventInput({
    title: '过去的固定日',
    startDate: '2027-01-01',
    rule: { kind: 'fixed-solar', repeat: 'once' },
    reminder: { mode: 'on-day', at: '09:00' },
  }));
  assert.equal(late.service.reminderEvents(SCOPE, {
    nowUtcMs: Date.parse('2027-01-01T02:00:00Z'),
  }).events.length, 0, 'a reminder that passed before it was armed must not be backfilled');
});

test('E service: node ids are stable, deduped within scope and stable across refresh/restart', async (t) => {
  const h = await makeFixture(t, { now: Date.parse('2027-03-01T00:00:00Z') });
  const { applied: created } = await createEvent(h.service, SCOPE, eventInput({
    title: '固定周年',
    startDate: '2027-04-10',
    rule: { kind: 'fixed-solar', repeat: 'yearly' },
    reminder: { mode: 'advance', offsetsDays: [7, 1], at: '09:00' },
  }));
  const id = created.result.id;
  const now = Date.parse('2027-03-01T00:00:00Z');
  const first = h.service.reminderEvents(SCOPE, { nowUtcMs: now }).events
    .filter((node) => node.occurrenceDate === '2027-04-10');
  assert.deepEqual(first.map((node) => node.eventId), [
    `${id}:2027-04-10:advance-7d`,
    `${id}:2027-04-10:advance-1d`,
  ]);
  assert.equal(new Set(first.map((node) => node.eventId)).size, first.length);
  assert.ok(first.every((node) => node.sourceRevision === 1));
  assert.ok(first.every((node) => node.armedAtUtcMs === node.createdAtUtcMs));
  assert.equal(first[0].dueAtUtcMs, Date.parse('2027-04-03T01:00:00Z'));
  const second = h.service.reminderEvents(SCOPE, { nowUtcMs: now }).events
    .filter((node) => node.occurrenceDate === '2027-04-10');
  assert.deepEqual(second.map((node) => node.eventId), first.map((node) => node.eventId));

  const reopened = h.reopen();
  const third = reopened.reminderEvents(SCOPE, { nowUtcMs: now }).events
    .filter((node) => node.occurrenceDate === '2027-04-10');
  assert.deepEqual(third.map((node) => node.eventId), first.map((node) => node.eventId));
  assert.equal(reopened.reminderEvents(SCOPE, { nowUtcMs: now }).revision, h.service.view(SCOPE).revision);
});

test('E service: event time zone controls natural dates and DST resolution', async (t) => {
  const h = await makeFixture(t);
  const { applied: created } = await createEvent(h.service, SCOPE, eventInput({
    title: '洛杉矶满月',
    startDate: '2027-01-31',
    startTimeZone: 'America/Los_Angeles',
    rule: { kind: 'monthly' },
    reminder: { mode: 'on-day', at: '09:00' },
  }));
  const now = Date.parse('2027-02-28T17:05:00Z');
  const node = h.service.reminderEvents(SCOPE, { nowUtcMs: now }).events
    .find((entry) => entry.recordId === created.result.id && entry.occurrenceDate === '2027-02-28');
  assert.ok(node, 'the Feb 28 event-local occurrence must remain Feb 28 even though it is Mar 1 in Shanghai');
  assert.equal(node.dueAtUtcMs, Date.parse('2027-02-28T17:00:00Z'));
  const view = h.service.view(SCOPE, { today: '2027-01-31' });
  assert.equal(view.events[0].occurrences[0].date, '2027-02-28');

  const dst = await makeFixture(t, { now: Date.parse('2027-02-01T00:00:00Z') });
  const { applied: dstEvent } = await createEvent(dst.service, SCOPE, eventInput({
    title: 'DST',
    startDate: '2027-02-14',
    startTimeZone: 'America/New_York',
    rule: { kind: 'monthly' },
    reminder: { mode: 'on-day', at: '02:30' },
  }));
  const spring = Date.parse('2027-03-14T07:05:00Z');
  const dstNode = dst.service.reminderEvents(SCOPE, { nowUtcMs: spring }).events
    .find((entry) => entry.recordId === dstEvent.result.id && entry.occurrenceDate === '2027-03-14');
  assert.ok(dstNode);
  assert.equal(dstNode.dueAtUtcMs, Date.parse('2027-03-14T07:00:00Z'), '02:30 gap shifts to 03:00 EDT');
});

test('E service: same-day subjects stay independent; sessions share, workspaces do not', async (t) => {
  const h = await makeFixture(t);
  const subjects = ['user', 'agent', 'joint', 'third-party'];
  for (const subject of subjects) {
    await createEvent(h.service, SCOPE, eventInput({
      subject,
      title: `${subject} 的纪念日`,
      startDate: '2028-05-01',
      rule: { kind: 'fixed-solar', repeat: 'once' },
    }));
  }
  let view = h.service.view(SCOPE, { today: '2028-04-01' });
  assert.equal(view.events.length, 4);
  assert.deepEqual(view.events.map((event) => event.subject), ['user', 'agent', 'joint', 'third-party']);
  assert.equal(new Set(view.events.map((event) => event.id)).size, 4);
  assert.ok(view.events.every((event) => event.nextOccurrence.date === '2028-05-01'));

  assert.equal(h.service.preview(SCOPE, 'create-event', {
    ...eventInput({ title: '无主体', startDate: '2028-05-02' }), subject: undefined,
  }).code, 'subject-required');
  assert.equal(h.service.preview(SCOPE, 'create-event', {
    ...eventInput({ title: '未确认', startDate: '2028-05-02' }), subject: 'unconfirmed',
  }).code, 'subject-unconfirmed');

  const agentEvent = view.events.find((event) => event.subject === 'agent');
  await act(h.service, SCOPE, 'edit-event', { id: agentEvent.id, title: 'Agent 的纪念日（修订）' });
  assert.equal(h.service.view(SCOPE).events.find((event) => event.id === agentEvent.id).subject, 'agent');
  assert.equal(h.service.preview(SCOPE, 'edit-event', {
    id: agentEvent.id, subject: 'user',
  }).code, 'subject-immutable');

  const { applied: payloadWorkspace } = await createEvent(h.service, SCOPE, eventInput({
    title: '工作区由服务决定',
    startDate: '2028-05-03',
    rule: { kind: 'fixed-solar', repeat: 'once' },
    workspaceId: OTHER_WORKSPACE.workspaceId,
  }));
  assert.equal(payloadWorkspace.result.workspaceId, SCOPE.workspaceId);
  assert.equal(h.service.view(SCOPE).events.length, 5);
  assert.equal(h.service.view(OTHER_WORKSPACE).events.length, 0);
  assert.equal(h.service.preview(OTHER_WORKSPACE, 'edit-event', { id: agentEvent.id, title: '越权' }).code, 'scope-denied');
  assert.equal(h.service.view({ ...SCOPE, contextAudience: 'friends' }).code, 'audience-denied');

  const otherSession = h.service.view(SAME_WS_OTHER_SESSION);
  assert.equal(otherSession.ok, true);
  assert.equal(otherSession.events.length, 5);
  const crossPreview = h.service.preview(SAME_WS_OTHER_SESSION, 'edit-event', {
    id: agentEvent.id, title: 'Agent 的纪念日（跨会话修订）',
  });
  assert.equal(crossPreview.ok, true);
  const crossApply = await h.service.apply(SAME_WS_OTHER_SESSION, crossPreview.previewId, {
    confirmationToken: crossPreview.confirmationToken, confirm: true,
  });
  assert.equal(crossApply.ok, true, JSON.stringify(crossApply));
  const crossAction = h.service.view(SCOPE).actions.find((item) => item.actionId === crossApply.actionId);
  assert.equal(crossAction.originSessionId, SAME_WS_OTHER_SESSION.sessionId);
  assert.equal(h.service.view(SCOPE).events.find((event) => event.id === agentEvent.id).provenance.at(-1).sessionId,
    SAME_WS_OTHER_SESSION.sessionId);
  const reopened = h.reopen();
  assert.equal(reopened.view(SAME_WS_OTHER_SESSION).events.length, 5);
  assert.equal(reopened.view(SCOPE).events.find((event) => event.id === agentEvent.id).subject, 'agent');
});

test('E service: view ranges and algorithm labels expose the chosen counting rule', async (t) => {
  const h = await makeFixture(t);
  const monthly = (await createEvent(h.service, SCOPE, monthlyInput())).applied.result;
  const inclusive = (await createEvent(h.service, SCOPE, eventInput({
    title: '百日·含起始日',
    startDate: '2027-01-01',
    rule: { kind: 'hundred-day', countMode: 'inclusive' },
  }))).applied.result;
  const elapsed = (await createEvent(h.service, SCOPE, eventInput({
    title: '百日·满100天',
    startDate: '2027-01-01',
    rule: { kind: 'hundred-day', countMode: 'elapsed' },
  }))).applied.result;
  const leapPreview = h.service.preview(SCOPE, 'create-event', eventInput({
    title: '闰日',
    startDate: '2028-02-29',
    rule: { kind: 'yearly-anniversary', feb29Policy: 'feb28' },
  }));
  assert.equal(leapPreview.ok, true);
  assert.ok(leapPreview.preview.warnings.some((warning) => warning.code === 'feb29-policy'));
  const leap = (await h.service.apply(SCOPE, leapPreview.previewId, {
    confirmationToken: leapPreview.confirmationToken, confirm: true,
  })).result;

  let view = h.service.view(SCOPE, { today: '2027-01-01' });
  assert.equal(view.events.find((event) => event.id === inclusive.id).occurrences[0].date, '2027-04-10');
  assert.equal(view.events.find((event) => event.id === elapsed.id).occurrences[0].date, '2027-04-11');
  assert.match(view.events.find((event) => event.id === inclusive.id).algorithmLabel, /含起始日第 100 天/);
  assert.match(view.events.find((event) => event.id === elapsed.id).algorithmLabel, /满 100 天/);
  assert.match(view.events.find((event) => event.id === monthly.id).algorithmLabel, /满月/);

  view = h.service.view(SCOPE, { today: '2027-01-01' }, { from: '2027-01-01', to: '2027-04-30' });
  assert.deepEqual(
    view.events.find((event) => event.id === monthly.id).occurrences.map((entry) => entry.date),
    ['2027-02-28', '2027-03-31', '2027-04-30'],
  );
  const later = h.service.view(SCOPE, { today: '2029-01-01' });
  assert.deepEqual(
    later.events.find((event) => event.id === leap.id).occurrences.slice(0, 4).map((entry) => entry.date),
    ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'],
  );
  assert.equal(h.service.view({ ...SCOPE, contextAudience: 'owner' }, { today: 'not-a-date' }).code, 'invalid-today');
});

test('E service: legacy rhythm dates are read-only unconfirmed entries and never reminders', async (t) => {
  const h = await makeFixture(t);
  const rhythmPath = path.join(h.dir, 'rhythm.json');
  const rhythmText = JSON.stringify({
    date: '2027-01-01', sleep_at: '23:00', wake_at: '07:00', last_speak: '2027-01-01T00:00:00Z',
    dates: [
      { name: '旧纪念日', date: '2027-05-01' },
      { name: '旧生日', date: '2027-06-01', unknown: 'keep-readable' },
    ],
  }, null, 2);
  await fsp.writeFile(rhythmPath, rhythmText, 'utf8');
  const adapterService = createDateOccasionService({
    statePath: h.statePath,
    now: () => h.clock.value,
    readLegacy: () => JSON.parse(fs.readFileSync(rhythmPath, 'utf8')),
  });
  const legacyView = adapterService.view(SCOPE);
  assert.equal(legacyView.ok, true);
  assert.equal(legacyView.events.length, 0);
  assert.equal(legacyView.legacy.available, true);
  assert.equal(legacyView.legacy.readOnly, true);
  assert.equal(legacyView.legacy.subject, 'unconfirmed');
  assert.equal(legacyView.legacy.confirmation, 'unconfirmed');
  assert.equal(legacyView.legacy.dates.length, 2);
  assert.ok(legacyView.legacy.dates.every((entry) => entry.subject === 'unconfirmed' && entry.readOnly === true && entry.legacy === true));
  assert.equal(legacyView.legacy.dates[0].name, '旧纪念日');
  assert.equal(legacyView.legacy.dates[1].source, 'rhythm.json.dates');
  assert.equal(legacyView.legacyDates.length, 2);
  assert.equal(JSON.stringify(legacyView.legacy).includes('keep-readable'), false);
  assert.equal(adapterService.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);

  await createEvent(adapterService, SCOPE, eventInput({ title: '新纪念日', startDate: '2027-05-02' }));
  assert.equal(adapterService.view(SCOPE).events.length, 1);
  assert.equal(await fsp.readFile(rhythmPath, 'utf8'), rhythmText, 'rhythm.json must never be written');
  assert.equal(adapterService.exportScope(SCOPE).bundle.events.length, 1);
  assert.equal('legacy' in adapterService.exportScope(SCOPE).bundle, false);

  const asyncService = createDateOccasionService({
    statePath: path.join(h.dir, 'async.json'),
    now: () => h.clock.value,
    readLegacy: async () => ({ ok: true, dates: [{ name: '异步旧日期', date: '2027-07-07' }] }),
  });
  const asyncView = await asyncService.view(SCOPE);
  assert.equal(asyncView.ok, true);
  assert.equal(asyncView.legacy.dates[0].subject, 'unconfirmed');

  const failedAdapter = createDateOccasionService({
    statePath: path.join(h.dir, 'failed.json'),
    now: () => h.clock.value,
    readLegacy: () => { throw new Error('unavailable'); },
  });
  const failedView = failedAdapter.view(SCOPE);
  assert.equal(failedView.ok, true);
  assert.equal(failedView.legacy.available, false);
  assert.deepEqual(failedView.legacy.dates, []);
  assert.equal(failedView.legacy.code, 'legacy-unavailable');
  assert.equal(failedView.legacyError, 'legacy-unavailable');
});

test('E service: export/import preserves ids, start timeline, timestamps and provenance', async (t) => {
  const h = await makeFixture(t);
  const visible = (await createEvent(h.service, SCOPE, eventInput({
    title: '周年原始',
    note: '备注保留',
    localDraft: '草稿保留',
    startDate: '2028-02-29',
    rule: { kind: 'yearly-anniversary', feb29Policy: 'mar01' },
    reminder: { mode: 'advance', offsetsDays: [7], at: '08:00' },
    provenance: [{ kind: 'manual-note', quote: '用户原话' }],
  }))).applied.result;
  await act(h.service, SCOPE, 'edit-event', { id: visible.id, title: '周年修订' });
  const hidden = (await createEvent(h.service, SCOPE, eventInput({
    title: '隐藏事件',
    note: '隐藏备注',
    localDraft: '隐藏草稿',
    subject: 'agent',
    startDate: '2027-06-01',
    rule: { kind: 'monthly' },
    hidden: true,
  }))).applied.result;
  const exported = h.service.exportScope(SCOPE);
  assert.equal(exported.ok, true);
  assert.equal(exported.bundle.format, 'soulheart-date-occasion-export');
  assert.equal(exported.bundle.schemaVersion, 1);
  assert.equal(exported.bundle.events.length, 2);
  assert.equal(exported.bundle.grants, undefined);
  assert.equal(JSON.stringify(exported.bundle).includes('gProactive'), false);

  const targetPath = path.join(h.dir, 'restored.json');
  const restored = createDateOccasionService({
    statePath: targetPath,
    now: () => Date.parse('2030-01-01T00:00:00Z'),
  });
  const preview = restored.previewImport(SCOPE, exported.bundle);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.deepEqual(preview.preview.import.creates.sort(), [visible.id, hidden.id].sort());
  assert.equal(preview.preview.import.conflicts.length, 0);
  assert.equal(fs.existsSync(targetPath), false, 'import preview writes nothing');
  const applied = await restored.applyImport(SCOPE, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.applied, true);
  const restoredView = restored.view(SCOPE, { revealHidden: true });
  assert.equal(restoredView.events.length, 2);
  const byId = new Map(exported.bundle.events.map((event) => [event.id, pickEvent(event)]));
  for (const event of restoredView.events) {
    assert.deepEqual(pickEvent(event), byId.get(event.id));
  }
  assert.equal(restoredView.events.find((event) => event.id === hidden.id).hidden, true);
  assert.equal(restoredView.events.find((event) => event.id === hidden.id).title, '隐藏事件');
  const original = restoredView.events.find((event) => event.id === visible.id);
  assert.equal(original.startDate, '2028-02-29');
  assert.equal(original.revision, 2);
  assert.equal(original.nextOccurrence.date, '2030-03-01');
  assert.equal(original.provenance[0].quote, '用户原话');

  const again = restored.previewImport(SCOPE, exported.bundle);
  assert.equal(again.ok, true);
  assert.equal(again.preview.import.creates.length, 0);
  assert.equal(again.preview.import.unchanged.length, 2);
  const noChange = await restored.applyImport(SCOPE, again.previewId, {
    confirmationToken: again.confirmationToken, confirm: true,
  });
  assert.equal(noChange.ok, true);
  assert.equal(noChange.applied, false);
  assert.equal(noChange.noChange, true);

  await act(restored, SCOPE, 'edit-event', { id: visible.id, title: '本机后续修订' });
  const conflictPreview = restored.previewImport(SCOPE, exported.bundle);
  assert.equal(conflictPreview.ok, true);
  assert.equal(conflictPreview.preview.import.conflicts.length, 1);
  assert.equal(conflictPreview.preview.import.conflicts[0].id, visible.id);
  const conflictApply = await restored.applyImport(SCOPE, conflictPreview.previewId, {
    confirmationToken: conflictPreview.confirmationToken, confirm: true,
  });
  assert.equal(conflictApply.code, 'import-conflict');
  assert.equal(restored.view(SCOPE).events.find((event) => event.id === visible.id).title, '本机后续修订');
  assert.equal(restored.previewImport(OTHER_WORKSPACE, exported.bundle).code, 'workspace-mismatch');
});

test('E service: import undo removes only imported records and never imports G grants', async (t) => {
  const source = await makeFixture(t);
  await createEvent(source.service, SCOPE, eventInput({ title: '导入源', startDate: '2027-08-08' }));
  const bundle = source.service.exportScope(SCOPE).bundle;
  const withGrants = {
    ...bundle,
    gProactive: { authorization: 'active' },
    grants: { dates: true, externalSend: true },
    events: bundle.events.map((event) => ({
      ...event,
      gProactive: { authorized: true },
      grants: ['fake'],
    })),
  };
  const target = await makeFixture(t);
  const preview = target.service.previewImport(SCOPE, withGrants);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await target.service.applyImport(SCOPE, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.applied, true);
  const imported = target.service.view(SCOPE).events;
  assert.equal(imported.length, 1);
  assert.equal('gProactive' in imported[0], false);
  assert.equal('grants' in imported[0], false);
  assert.equal('grants' in target.service.exportScope(SCOPE).bundle, false);
  assert.equal(target.service.verify(SCOPE, applied.actionId).verified, true);
  const undone = await target.service.undo(SCOPE, applied.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(target.service.view(SCOPE).events.length, 0);
  assert.equal(target.service.view(SCOPE).actions[0].status, 'undone');
  assert.equal(target.service.verify(SCOPE, applied.actionId).code, 'action-undone');
});

test('E service: candidate proposals stay pending until explicit owner acceptance', async (t) => {
  const h = await makeFixture(t);
  const proposed = await h.service.proposeEvent(SCOPE, 'agent-1', eventInput({
    subject: 'agent',
    title: '鱼自己的纪念日',
    startDate: '2027-07-01',
  }));
  assert.equal(proposed.ok, true, JSON.stringify(proposed));
  assert.equal(proposed.candidate.status, 'pending');
  assert.equal(proposed.candidate.proposedBy, 'agent-1');
  assert.equal(h.service.view(SCOPE).events.length, 0);
  assert.equal(h.service.reminderEvents(SCOPE, { nowUtcMs: T0 }).events.length, 0);
  assert.equal(h.service.listCandidates(SCOPE, { status: 'pending' }).candidates.length, 1);

  const second = await h.service.proposeEvent(SCOPE, 'agent-1', eventInput({
    subject: 'user', title: '会被拒绝的候选', startDate: '2027-07-02',
  }));
  assert.equal(second.ok, true);
  assert.equal((await h.service.rejectCandidate(SCOPE, second.candidate.id, { confirm: false })).code, 'confirmation-required');
  const rejected = await h.service.rejectCandidate(SCOPE, second.candidate.id, {
    confirm: true, reason: '不需要',
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.candidate.status, 'rejected');

  assert.equal((await h.service.acceptCandidate(SCOPE, proposed.candidate.id, { confirm: false })).code, 'confirmation-required');
  const accepted = await h.service.acceptCandidate(SCOPE, proposed.candidate.id, { confirm: true });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.equal(accepted.applied, true);
  assert.equal(accepted.result.subject, 'agent');
  assert.equal(h.service.view(SCOPE).events.length, 1);
  assert.equal(h.service.view(SCOPE).events[0].id, proposed.candidate.id);
  assert.equal(h.service.view(SCOPE).candidates.find((item) => item.id === proposed.candidate.id).status, 'accepted');
  assert.equal(h.service.verify(SCOPE, accepted.actionId).verified, true);
  const undone = await h.service.undo(SCOPE, accepted.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(h.service.view(SCOPE).events.length, 0);
  assert.equal(h.service.view(SCOPE).candidates.find((item) => item.id === proposed.candidate.id).status, 'pending');

  assert.equal((await h.service.proposeEvent(SCOPE, '', eventInput())).code, 'actor-id-required');
  assert.equal((await h.service.proposeEvent(SCOPE, 'agent-1', {
    ...eventInput(), subject: 'unconfirmed',
  })).code, 'subject-unconfirmed');
});

test('E service: no capacity trim; more than 60 events and actions survive restart', async (t) => {
  const h = await makeFixture(t);
  for (let index = 0; index < 61; index += 1) {
    const date = `2027-${String((index % 12) + 1).padStart(2, '0')}-${String((index % 27) + 1).padStart(2, '0')}`;
    const preview = h.service.preview(SCOPE, 'create-event', eventInput({
      title: `长期保存 ${index}`,
      startDate: date,
      rule: { kind: 'fixed-solar', repeat: 'once' },
    }));
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await h.service.apply(SCOPE, preview.previewId, {
      confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }
  const view = h.service.view(SCOPE);
  assert.equal(view.events.length, 61);
  assert.equal(view.actions.length, 61);
  const stored = JSON.parse(await fsp.readFile(h.statePath, 'utf8'));
  assert.equal(stored.events.length, 61);
  assert.equal(stored.actions.length, 61);
  const reopened = h.reopen();
  assert.equal(reopened.view(SCOPE).events.length, 61);
  assert.equal(reopened.view(SCOPE).actions.length, 61);
});

test('E service: restart, stale instance, invalid state, and non-persisted previews', async (t) => {
  const h = await makeFixture(t);
  const created = await createEvent(h.service, SCOPE, eventInput({ title: '重启保留' }));
  const preview = h.service.preview(SCOPE, 'edit-event', { id: created.applied.result.id, title: '重启后的旧预览' });
  assert.equal(preview.ok, true);
  const reopened = h.reopen();
  assert.equal(reopened.view(SCOPE).events.length, 1);
  assert.equal(reopened.view(SCOPE).events[0].title, '重启保留');
  const oldPreview = await reopened.apply(SCOPE, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(oldPreview.code, 'preview-not-found');
  assert.equal((await reopened.undo(SCOPE, created.applied.actionId, { confirm: true })).ok, true);
  assert.equal(reopened.view(SCOPE).events.length, 0);

  const external = await makeFixture(t);
  const oldInstance = external.service;
  await createEvent(external.reopen(), SCOPE, eventInput({ title: '新实例写入' }));
  const staleView = oldInstance.view(SCOPE);
  assert.equal(staleView.ok, false);
  assert.equal(staleView.code, 'state-changed');
  assert.equal(JSON.parse(await fsp.readFile(external.statePath, 'utf8')).events.length, 1);

  const invalid = await makeFixture(t);
  await fsp.writeFile(invalid.statePath, '{"schemaVersion":1,"revision":0,"events":[', 'utf8');
  const invalidService = invalid.reopen();
  const before = await fsp.readFile(invalid.statePath, 'utf8');
  assert.equal(invalidService.view(SCOPE).code, 'state-invalid');
  assert.equal(invalidService.preview(SCOPE, 'create-event', eventInput()).code, 'state-invalid');
  assert.equal(await fsp.readFile(invalid.statePath, 'utf8'), before);
});

test('E service: no timer, network, model, G, H/I/C or external delivery hooks', async () => {
  const serviceSource = await fsp.readFile(new URL('../src/host/date-occasion-service.js', import.meta.url), 'utf8');
  const coreSource = await fsp.readFile(new URL('../src/core/date-occasion.js', import.meta.url), 'utf8');
  for (const source of [serviceSource, coreSource]) {
    assert.equal(/setTimeout|setInterval|node:http|node:https|fetch\s*\(|WebSocket|XMLHttpRequest|child_process/.test(source), false);
  }
  for (const pattern of [/g-proactive/, /gProactive/, /submitLocalAdvice/, /learningRun/, /invokeModel/, /h-memory/, /f-diary/, /c-mood/]) {
    assert.equal(pattern.test(serviceSource), false);
  }
});
