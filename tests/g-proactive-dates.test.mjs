import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { evaluateGProactive, validateGPolicy } from '../src/core/g-proactive.js';
import { createGProactiveService } from '../src/host/g-proactive-service.js';

const T0 = Date.parse('2026-12-28T04:00:00Z'); // 12:00 Asia/Shanghai
const NIGHT = Date.parse('2026-12-28T13:30:00Z'); // 21:30 Asia/Shanghai
const ZONE = 'Asia/Shanghai';
const A = { workspaceId: 'ws-g-dates-a', sessionId: 'session-g-dates-a', contextAudience: 'owner' };
const B = { workspaceId: 'ws-g-dates-b', sessionId: 'session-g-dates-b', contextAudience: 'owner' };

const clone = (value) => JSON.parse(JSON.stringify(value));

function makePolicy(scope, { dates, timedReview = true, quiet, limits, ...overrides } = {}) {
  const q = quiet ?? { mode: 'none', windows: [], exceptions: [] };
  const l = limits ?? { daily: null, weekly: null, minIntervalMs: 0 };
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview, ...(dates === undefined ? {} : { dates }) },
    channel: 'local-reminder-center', timeZone: ZONE,
    quiet: { mode: q.mode, windows: q.windows ?? [], exceptions: q.exceptions ?? [] },
    limits: { daily: l.daily ?? null, weekly: l.weekly ?? null, minIntervalMs: l.minIntervalMs ?? 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: true, mergeSameBatch: false,
    ...overrides,
  };
}

async function enable(service, scope, draft) {
  const preview = await service.previewPolicy(scope, { policy: draft });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

function dateEntry(overrides = {}) {
  const recordId = overrides.recordId ?? 'rec-1';
  const occurrenceDate = overrides.occurrenceDate ?? '2026-12-28';
  const node = overrides.node ?? 'on-day';
  return {
    eventId: `date:${recordId}:${occurrenceDate}:${node}`,
    recordId, occurrenceDate, node, dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000, sourceRevision: 1,
    title: '纪念日', summary: '今天', ...overrides,
  };
}

function coreDateCandidate(scope, overrides = {}) {
  return {
    id: 'gcand_dates_core', source: 'dates-occasion', eventId: 'date-core-1',
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    channel: 'local-reminder-center', category: 'dates-occasion', mergeGroup: null, kind: 'date-reminder',
    dueAtUtcMs: T0, expiresAtUtcMs: T0 + 60000, authorizationVersion: 1, ...overrides,
  };
}

function coreContext(overrides = {}) {
  return {
    nowUtcMs: T0, authorization: { status: 'active', version: 1 },
    usage: { dailyCount: 0, weeklyCount: 0, lastDeliveredAtUtcMs: null }, ...overrides,
  };
}

async function makeFixture(t, { dates = [], reviews = [], dateImpl = null, fImpl = null, deliverImpl = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-dates-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let clock = T0;
  let dateEvents = dates.map(clone);
  let fReviews = reviews.map(clone);
  let dateBehavior = dateImpl;
  let fBehavior = fImpl;
  let deliverCalls = 0;
  let dateReads = 0;
  const statePath = path.join(dir, 'g-proactive.json');
  let service;
  const options = {
    statePath, now: () => clock,
    listTimedReviewEvents: (scope) => (fBehavior
      ? fBehavior(scope)
      : { ok: true, blocked: false, reviews: fReviews.map(clone) }),
    listDateReminderEvents: (scope) => {
      dateReads += 1;
      return dateBehavior
        ? dateBehavior(scope)
        : { ok: true, blocked: false, events: dateEvents.map(clone) };
    },
    deliverLocal: async (reminder) => {
      deliverCalls += 1;
      return deliverImpl ? await deliverImpl(reminder) : { status: 'stored-local' };
    },
  };
  service = createGProactiveService(options);
  return {
    dir, statePath,
    get service() { return service; },
    get deliverCalls() { return deliverCalls; },
    get dateReads() { return dateReads; },
    setNow(value) { clock = value; },
    setDateEvents(value) { dateEvents = value.map(clone); dateBehavior = null; },
    setReviews(value) { fReviews = value.map(clone); fBehavior = null; },
    setDateImpl(fn) { dateBehavior = fn; },
    setFImpl(fn) { fBehavior = fn; },
    readState() { return JSON.parse(fs.readFileSync(statePath, 'utf8')); },
    reopen() { service = createGProactiveService(options); return service; },
  };
}

test('G dates core/policy: optional sources.dates defaults off, dates-occasion is allowlisted and gated', async (t) => {
  const absent = validateGPolicy(makePolicy(A), A);
  assert.equal(absent.ok, true, JSON.stringify(absent));
  assert.equal(Object.hasOwn(absent.policy.sources, 'dates'), false, 'old policies stay F-only and serialize unchanged');

  const enabled = validateGPolicy(makePolicy(A, { dates: true, timedReview: false }), A);
  assert.equal(enabled.ok, true, JSON.stringify(enabled));
  assert.equal(enabled.policy.sources.dates, true);
  const disabled = validateGPolicy(makePolicy(A, { dates: false }), A);
  assert.equal(disabled.ok, true);
  assert.equal(disabled.policy.sources.dates, false);
  assert.equal(validateGPolicy({ ...makePolicy(A), sources: { timedReview: true, dates: 'yes' } }, A).code, 'invalid-sources');

  const blocked = evaluateGProactive({ candidates: [coreDateCandidate(A)], policy: absent.policy, context: coreContext() });
  assert.equal(blocked.ok, true);
  assert.equal(blocked.decisions[0].outcome, 'block');
  assert.equal(blocked.decisions[0].reason, 'source-disabled');
  const allowed = evaluateGProactive({ candidates: [coreDateCandidate(A)], policy: enabled.policy, context: coreContext() });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.decisions[0].outcome, 'communicate');

  const h = await makeFixture(t, {
    dates: [dateEntry({ dueAtUtcMs: T0 + 1000 })],
    reviews: [{ id: 'f-existing', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }],
  });
  await enable(h.service, A, makePolicy(A));
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].sourceRefs[0].kind, 'f-timed-review');
  assert.equal(view.dateSource.enabled, false);
  assert.equal(view.dateSource.eventCount, 0, 'an unauthorized dates source is never read, even for counts');
  assert.equal(view.dateSource.available, false);
  assert.equal(h.dateReads, 0, 'F-only policy must not call the dates source');
  assert.equal(view.dateSource.eligibleCount, 0);
  assert.equal(view.dateSource.nextDueAtUtcMs, null);
  assert.equal(view.reminders.some((item) => item.sourceRefs.some((ref) => ref.kind === 'dates-occasion')), false);
  assert.equal(h.deliverCalls, 1, 'only the F reminder was delivered');

  await enable(h.service, A, makePolicy(A, { dates: false }));
  view = await h.service.view(A);
  assert.equal(view.dateSource.enabled, false);
  assert.equal(view.reminders.some((item) => item.kind === 'date-reminder'), false);

  const preview = await h.service.previewPolicy(A, { policy: makePolicy(A, { dates: true, timedReview: false }) });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.policy.sources.dates, true);
});

test('G dates enabled delivers one local reminder with stable source refs, title-free identity, and restart dedupe', async (t) => {
  const entry = dateEntry({
    dueAtUtcMs: T0, title: 'SECRET-TITLE-VISIBLE', summary: 'safe summary',
  });
  const h = await makeFixture(t, { dates: [entry] });
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: false }));
  h.setNow(T0 + 1000);

  let view = await h.service.view(A);
  assert.equal(view.ok, true);
  assert.equal(view.reminders.length, 1);
  const reminder = view.reminders[0];
  assert.equal(reminder.kind, 'date-reminder');
  assert.equal(reminder.status, 'stored-local');
  assert.equal(reminder.title, 'SECRET-TITLE-VISIBLE');
  assert.equal(reminder.summary, 'safe summary');
  assert.equal(reminder.channel, 'local-reminder-center');
  assert.equal(reminder.eventId, entry.eventId);
  assert.equal(reminder.dueAtUtcMs, T0);
  assert.equal(reminder.sourceRevision, 1);
  assert.equal(reminder.authorizationVersion, 1);
  assert.deepEqual(reminder.sourceRefs, [{
    kind: 'dates-occasion', id: 'rec-1', occurrenceDate: '2026-12-28', node: 'on-day', revision: 1,
  }]);
  assert.equal(reminder.eventId.includes('SECRET-TITLE-VISIBLE'), false);
  assert.equal(JSON.stringify(reminder.sourceRefs).includes('SECRET-TITLE-VISIBLE'), false);
  assert.deepEqual(view.dateSource, {
    available: true, blocked: false, reason: null, enabled: true,
    eventCount: 1, eligibleCount: 1, nextDueAtUtcMs: null,
  });
  assert.equal(view.source.available, true);
  assert.equal(h.deliverCalls, 1);

  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(h.deliverCalls, 1, 'refresh must not duplicate the date reminder');

  const restarted = h.reopen();
  view = await restarted.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(h.deliverCalls, 1, 'restart must not duplicate the date reminder');
  assert.equal(view.reminders[0].title, 'SECRET-TITLE-VISIBLE');
});

test('G dates due/armed/backfill: future nodes wait, and nodes due before activation or arming are never backfilled', async (t) => {
  const future = await makeFixture(t, { dates: [dateEntry({ recordId: 'future-1', dueAtUtcMs: T0 + 5000 })] });
  await enable(future.service, A, makePolicy(A, { dates: true, timedReview: false }));
  let view = await future.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.equal(view.dateSource.nextDueAtUtcMs, T0 + 5000);
  future.setNow(T0 + 5000);
  view = await future.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].kind, 'date-reminder');

  const old = await makeFixture(t, {
    dates: [
      dateEntry({ recordId: 'old-1', dueAtUtcMs: T0 + 1000 }),
      dateEntry({ recordId: 'new-1', dueAtUtcMs: T0 + 20000 }),
    ],
  });
  old.setNow(T0 + 10000);
  await enable(old.service, A, makePolicy(A, { dates: true, timedReview: false }));
  view = await old.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.equal(view.dateSource.eventCount, 2);
  assert.equal(view.dateSource.eligibleCount, 1, 'the node due before policy appliedAt is not eligible');
  assert.equal(view.dateSource.nextDueAtUtcMs, T0 + 20000);
  old.setNow(T0 + 20000);
  view = await old.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.match(view.reminders[0].eventId, /new-1/);

  const armed = await makeFixture(t, {
    dates: [dateEntry({ recordId: 'armed-1', dueAtUtcMs: T0 + 5000, armedAtUtcMs: T0 + 6000 })],
  });
  await enable(armed.service, A, makePolicy(A, { dates: true, timedReview: false }));
  armed.setNow(T0 + 7000);
  view = await armed.service.view(A);
  assert.equal(view.reminders.length, 0, 'a node armed after its due instant is not backfilled');
  assert.equal(view.dateSource.eligibleCount, 0);
});

test('G dates authorization: no policy is off, pause blocks new reminders, resume delivers once, stop survives restart', async (t) => {
  const h = await makeFixture(t, { dates: [dateEntry({ recordId: 'auth-1', dueAtUtcMs: T0 })] });
  let view = await h.service.view(A);
  assert.equal(view.phase, 'off');
  assert.equal(view.reminders.length, 0);
  assert.equal(view.dateSource.enabled, false);
  assert.equal((await h.service.view(B)).reminders.length, 0, 'another workspace is never authorized by A');

  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: false }));
  assert.equal((await h.service.pause(A, { confirm: true })).phase, 'paused');
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 0, 'paused authorization must not deliver');
  assert.equal(view.dateSource.enabled, true);
  assert.equal(view.dateSource.eligibleCount, 1);
  assert.equal((await h.service.resume(A, { confirm: true })).phase, 'active');
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(h.deliverCalls, 1);

  const stopped = await h.service.stop(A, { confirm: true });
  assert.equal(stopped.ok, true, JSON.stringify(stopped));
  view = await h.reopen().view(A);
  assert.equal(view.phase, 'stopped');
  assert.equal(view.reminders.length, 0, 'stop cancels the stored date reminder');
  assert.equal(view.reminders.some((item) => item.kind === 'date-reminder'), false);
});

test('G dates reuse quiet, daily limits, zero limits and no-merge semantics', async (t) => {
  const quiet = await makeFixture(t, { dates: [dateEntry({ recordId: 'quiet-1', dueAtUtcMs: NIGHT })] });
  await enable(quiet.service, A, makePolicy(A, {
    dates: true, timedReview: false,
    quiet: { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: [] },
  }));
  quiet.setNow(NIGHT);
  let view = await quiet.service.view(A);
  assert.equal(view.reminders.length, 0);
  const wait = view.events.find((event) => event.reason === 'quiet-absolute');
  assert.ok(wait);
  assert.equal(wait.outcome, 'deferred');
  quiet.setNow(wait.retryAtUtcMs);
  view = await quiet.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].kind, 'date-reminder');

  const limited = await makeFixture(t, {
    dates: [
      dateEntry({ recordId: 'limit-1', dueAtUtcMs: T0 }),
      dateEntry({ recordId: 'limit-2', dueAtUtcMs: T0 }),
    ],
  });
  await enable(limited.service, A, makePolicy(A, {
    dates: true, timedReview: false, dueWindowMinutes: 4320, mergeSameBatch: true,
    limits: { daily: 1, weekly: null, minIntervalMs: 0 },
  }));
  view = await limited.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.ok(view.events.some((event) => event.reason === 'daily-limit' && event.outcome === 'deferred'));
  limited.setNow(T0 + 24 * 60 * 60 * 1000);
  view = await limited.service.view(A);
  assert.equal(view.reminders.length, 2, 'the deferred date reminder is delivered on the next local day');
  assert.equal(limited.deliverCalls, 2);

  const zero = await makeFixture(t, { dates: [dateEntry({ recordId: 'zero-1', dueAtUtcMs: T0 })] });
  await enable(zero.service, A, makePolicy(A, {
    dates: true, timedReview: false, limits: { daily: 0, weekly: null, minIntervalMs: 0 },
  }));
  view = await zero.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.ok(view.events.some((event) => event.reason === 'daily-limit-zero' && event.outcome === 'failed'));

  const noMerge = await makeFixture(t, {
    dates: [
      dateEntry({ recordId: 'nom-1', dueAtUtcMs: T0 }),
      dateEntry({ recordId: 'nom-2', dueAtUtcMs: T0 }),
    ],
  });
  await enable(noMerge.service, A, makePolicy(A, { dates: true, timedReview: false, mergeSameBatch: true }));
  view = await noMerge.service.view(A);
  assert.equal(view.reminders.length, 2, 'mergeGroup null means date reminders never merge');
  assert.equal(view.events.some((event) => event.outcome === 'merged'), false);
});

test('G dates source invalidation: safe title updates, pause cancels/redacts, edits cancel stale and never repeat the same node', async (t) => {
  const hidden = dateEntry({
    recordId: 'hidden-1', dueAtUtcMs: T0, title: 'SECRET-TITLE-A', summary: 'SECRET-SUMMARY-A',
  });
  const h = await makeFixture(t, { dates: [hidden] });
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: false }));
  h.setNow(T0 + 1000);
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  const reminderId = view.reminders[0].id;

  // Same eventId/revision, but the callback now provides the safe hidden text.
  h.setDateEvents([{ ...hidden, title: '纪念日', summary: '今天' }]);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].title, '纪念日');
  assert.equal(view.reminders[0].summary, '今天');
  assert.equal(JSON.stringify(view).includes('SECRET-TITLE-A'), false);
  assert.equal(JSON.stringify(h.readState()).includes('SECRET-TITLE-A'), false, 'old title is removed from stored reminders');

  // Pause / source missing cancels and redacts the non-terminal stored reminder.
  h.setDateEvents([]);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.ok(view.events.some((event) => event.eventId === hidden.eventId
    && event.reason === 'source-missing' && event.outcome === 'cancelled'));
  assert.equal(JSON.stringify(view.reminders).includes('纪念日'), false);
  assert.equal(JSON.stringify(h.readState()).includes('纪念日'), false);
  let raw = h.readState();
  assert.equal(raw.reservations.find((item) => item.eventId === hidden.eventId).status, 'stored-local',
    'delivered reservations remain for dedupe');
  assert.equal(raw.reminders.find((item) => item.id === reminderId).redacted, true);
  assert.equal(raw.reminders.find((item) => item.id === reminderId).title, undefined);

  // Reappearance of the same node does not repeat the reminder.
  h.setDateEvents([{ ...hidden, title: 'REAPPEARED' }]);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.equal(h.deliverCalls, 1);

  // A source edit changes the revision. The stale stored reminder is cancelled
  // and redacted; its delivered reservation still prevents a duplicate node.
  const editable = dateEntry({ recordId: 'edit-2', dueAtUtcMs: T0 + 2000, title: 'TITLE-EDIT' });
  h.setDateEvents([editable]);
  h.setNow(T0 + 3000);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].title, 'TITLE-EDIT');
  h.setDateEvents([{ ...editable, sourceRevision: 2, title: 'TITLE-EDIT-NEW' }]);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.ok(view.events.some((event) => event.eventId === editable.eventId
    && event.reason === 'source-changed' && event.outcome === 'cancelled'));
  assert.equal(JSON.stringify(h.readState()).includes('TITLE-EDIT'), false);
  assert.equal(h.deliverCalls, 2);

  // A blocked source cancels/redacts the remaining stored date reminder.
  const blockedEntry = dateEntry({ recordId: 'blocked-3', dueAtUtcMs: T0 + 4000, title: 'TITLE-BLOCKED' });
  h.setDateEvents([blockedEntry]);
  h.setNow(T0 + 5000);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  h.setDateImpl(() => ({ ok: true, blocked: true, reason: 'dates-hidden', events: [{ ...blockedEntry }] }));
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.equal(view.dateSource.blocked, true);
  assert.equal(view.dateSource.reason, 'dates-hidden');
  assert.ok(view.events.some((event) => event.eventId === blockedEntry.eventId
    && event.reason === 'dates-hidden' && event.outcome === 'cancelled'));
  assert.equal(JSON.stringify(h.readState()).includes('TITLE-BLOCKED'), false);
});

test('G dates malformed callbacks are skipped safely and unavailable source keeps prior records without delivering', async (t) => {
  const valid = dateEntry({ recordId: 'valid-1', dueAtUtcMs: T0, title: 'VALID-TITLE' });
  const h = await makeFixture(t, { dates: [] });
  h.setDateImpl(() => [
    null,
    'not-an-entry',
    valid,
    { ...valid, eventId: 'bad-scope-1', workspaceId: 'other-workspace' },
    { ...valid, eventId: 'bad-scope-2', sessionId: 'other-session' },
    { ...valid, eventId: 'bad-record', recordId: '' },
    { ...valid, eventId: 'bad-date', occurrenceDate: '2026-02-30' },
    { ...valid, eventId: 'bad-node', node: '' },
    { ...valid, eventId: 'bad-due', dueAtUtcMs: 'tomorrow' },
    { ...valid, eventId: 'bad-revision', sourceRevision: null },
    { ...valid, eventId: 'bad-armed', armedAtUtcMs: Number.NaN },
    { ...valid },
  ]);
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: false }));
  let view = await h.service.view(A);
  assert.equal(view.ok, true);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].eventId, valid.eventId);
  assert.equal(view.dateSource.eventCount, 1);
  assert.equal(h.deliverCalls, 1);

  h.setDateImpl(() => ({ ok: false, code: 'dates-unavailable' }));
  view = await h.service.view(A);
  assert.equal(view.dateSource.available, false);
  assert.equal(view.dateSource.blocked, false);
  assert.equal(view.dateSource.reason, 'dates-unavailable');
  assert.equal(view.dateSource.eventCount, 0);
  assert.equal(view.dateSource.eligibleCount, 0);
  assert.equal(view.reminders.length, 1, 'unavailable is not proof of deletion; keep the prior stored reminder');
  assert.equal(h.deliverCalls, 1);
});

test('G dates and F sources are independent: one failing source never blocks the other', async (t) => {
  const fDown = await makeFixture(t, {
    dates: [dateEntry({ recordId: 'date-only', dueAtUtcMs: T0, title: 'DATE-ONLY' })],
    fImpl: () => { throw new Error('F source down'); },
  });
  await enable(fDown.service, A, makePolicy(A, { dates: true, timedReview: true }));
  let view = await fDown.service.view(A);
  assert.equal(view.source.available, false);
  assert.equal(view.dateSource.available, true);
  assert.equal(view.dateSource.enabled, true);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].kind, 'date-reminder');
  assert.equal(view.reminders[0].eventId, 'date:date-only:2026-12-28:on-day');

  const datesDown = await makeFixture(t, {
    reviews: [{ id: 'f-review-1', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }],
    dateImpl: () => { throw new Error('dates source down'); },
  });
  await enable(datesDown.service, A, makePolicy(A, { dates: true, timedReview: true }));
  view = await datesDown.service.view(A);
  assert.equal(view.source.available, true);
  assert.equal(view.dateSource.available, false);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].sourceRefs[0].kind, 'f-timed-review');
  assert.equal(view.reminders[0].sourceRefs[0].id, 'f-review-1');
});

test('G blocked F does not cancel date reminders, and blocked dates do not cancel F reminders', async (t) => {
  const f1 = { id: 'f-block-1', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 };
  const date1 = dateEntry({ recordId: 'date-block-1', dueAtUtcMs: T0, title: 'DATE-KEPT' });
  const date2 = dateEntry({ recordId: 'date-block-2', dueAtUtcMs: T0 + 1000, title: 'DATE-NEW' });
  const h = await makeFixture(t, { dates: [date1, date2], reviews: [f1] });
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: true }));
  h.setNow(T0 + 1000);
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 3);

  h.setFImpl(() => ({ ok: true, blocked: true, reason: 'f-audience-revoked', reviews: [] }));
  h.setNow(T0 + 2000);
  view = await h.service.view(A);
  assert.equal(view.source.blocked, true);
  assert.equal(view.reminders.some((item) => item.kind === 'timed-review-due'), false);
  assert.deepEqual(view.reminders.map((item) => item.title).sort(), ['DATE-KEPT', 'DATE-NEW']);
  assert.equal(h.deliverCalls, 3);

  const f2 = { id: 'f-block-2', dueAtUtcMs: T0 + 3000, createdAtUtcMs: T0 + 2000 };
  h.setReviews([f2]);
  h.setNow(T0 + 4000);
  view = await h.service.view(A);
  assert.equal(view.source.blocked, false);
  assert.equal(view.reminders.filter((item) => item.kind === 'timed-review-due').length, 1);
  assert.equal(view.reminders.filter((item) => item.kind === 'date-reminder').length, 2);

  h.setDateImpl(() => ({ ok: true, blocked: true, reason: 'dates-hidden', events: [] }));
  view = await h.service.view(A);
  assert.equal(view.dateSource.blocked, true);
  assert.equal(view.reminders.filter((item) => item.kind === 'date-reminder').length, 0);
  assert.equal(view.reminders.filter((item) => item.kind === 'timed-review-due').length, 1,
    'a blocked dates source must not cancel F reminders');
  assert.equal(h.deliverCalls, 4);
});

test('G dates policy toggle: applying dates=false persists cancel/redact, keeps F, never re-reads E or resurrects old entries', async (t) => {
  const SECRET_TITLE = 'SECRET-DATE-TOGGLE-TITLE';
  const SECRET_SUMMARY = 'SECRET-DATE-TOGGLE-SUMMARY';
  const oldEntry = dateEntry({
    recordId: 'toggle-1', dueAtUtcMs: T0, title: SECRET_TITLE, summary: SECRET_SUMMARY,
  });
  const f1 = { id: 'f-keep-1', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 };
  const h = await makeFixture(t, { dates: [oldEntry], reviews: [f1] });
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: true }));
  h.setNow(T0 + 1000);
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 2);
  const dateReminder = view.reminders.find((item) => item.kind === 'date-reminder');
  const fReminder = view.reminders.find((item) => item.kind === 'timed-review-due');
  assert.ok(dateReminder);
  assert.ok(fReminder);
  assert.equal(dateReminder.title, SECRET_TITLE);
  assert.equal(view.dateSource.enabled, true);
  assert.equal(h.deliverCalls, 2);
  assert.ok(h.dateReads >= 1, 'an authorized view reads E');

  // Apply a new policy with dates off. The cleanup is persisted during apply,
  // before any view refreshes, and never consults E.
  const beforeToggleReads = h.dateReads;
  await enable(h.service, A, makePolicy(A, { dates: false, timedReview: true }));
  assert.equal(h.dateReads, beforeToggleReads, 'policy preview/apply must not read E after revocation');
  const atApply = h.readState();
  const storedDate = atApply.reminders.find((item) => item.id === dateReminder.id);
  assert.equal(storedDate.status, 'cancelled');
  assert.equal(storedDate.invalidatedReason, 'source-disabled');
  assert.equal(storedDate.redacted, true);
  assert.equal(storedDate.title, undefined);
  assert.equal(storedDate.summary, undefined);
  assert.equal(JSON.stringify(atApply).includes(SECRET_TITLE), false);
  assert.equal(JSON.stringify(atApply).includes(SECRET_SUMMARY), false);
  assert.equal(atApply.reminders.find((item) => item.id === fReminder.id).status, 'stored-local',
    'F reminders survive a dates-only revocation');
  assert.equal(atApply.reservations.find((item) => item.eventId === oldEntry.eventId).status, 'stored-local',
    'the delivered date reservation remains as replay-prevention evidence');

  view = await h.service.view(A);
  assert.equal(view.ok, true);
  assert.equal(view.dateSource.enabled, false);
  assert.equal(view.dateSource.available, false);
  assert.equal(view.dateSource.eventCount, 0);
  assert.equal(view.dateSource.eligibleCount, 0);
  assert.equal(view.dateSource.nextDueAtUtcMs, null);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].id, fReminder.id);
  assert.equal(view.reminders[0].sourceRefs[0].kind, 'f-timed-review');
  assert.equal(JSON.stringify(view).includes(SECRET_TITLE), false);
  assert.equal(JSON.stringify(view).includes(SECRET_SUMMARY), false);
  assert.equal(h.dateReads, beforeToggleReads, 'disabled views must not read E');
  assert.equal(h.deliverCalls, 2);

  // A later due date node while dates stays off produces no reminder, while a
  // new F review still delivers normally.
  const laterEntry = dateEntry({
    recordId: 'toggle-2', occurrenceDate: '2026-12-29', dueAtUtcMs: T0 + 24 * 60 * 60 * 1000,
    title: 'SECRET-DATE-LATER', summary: 'SECRET-LATER-SUMMARY',
  });
  const f2 = { id: 'f-keep-2', dueAtUtcMs: T0 + 24 * 60 * 60 * 1000, createdAtUtcMs: T0 + 1000 };
  h.setDateEvents([oldEntry, laterEntry]);
  h.setReviews([f1, f2]);
  h.setNow(T0 + 24 * 60 * 60 * 1000);
  view = await h.service.view(A);
  assert.equal(view.dateSource.enabled, false);
  assert.equal(view.reminders.filter((item) => item.kind === 'date-reminder').length, 0);
  assert.equal(view.reminders.filter((item) => /^f-keep-/.test(item.sourceRefs[0].id)).length, 2,
    'F keeps delivering while dates is off');
  assert.equal(JSON.stringify(view).includes('SECRET-DATE-LATER'), false);
  assert.equal(h.dateReads, beforeToggleReads, 'due date nodes are not read while dates is off');
  assert.equal(h.deliverCalls, 3, 'only the new F reminder was delivered');

  // Re-enabling dates later does not resurrect the old cancelled reminder or
  // leak its title, and the old delivered reservation still prevents replay.
  const reappeared = { ...oldEntry, title: 'REAPPEARED-SECRET', summary: 'REAPPEARED-SUMMARY' };
  const futureEntry = dateEntry({
    recordId: 'toggle-3', occurrenceDate: '2026-12-30', dueAtUtcMs: T0 + 48 * 60 * 60 * 1000,
    title: 'SECRET-DATE-REVIVED',
  });
  h.setDateEvents([reappeared, laterEntry, futureEntry]);
  h.setNow(T0 + 24 * 60 * 60 * 1000 + 5000);
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: true }));
  view = await h.service.view(A);
  assert.equal(view.dateSource.enabled, true);
  assert.equal(view.reminders.some((item) => item.kind === 'date-reminder'), false,
    're-enabling dates must not backfill cancelled entries');
  assert.equal(h.deliverCalls, 3);
  assert.equal(JSON.stringify(view).includes('REAPPEARED-SECRET'), false);
  const afterReenable = h.readState();
  const oldStored = afterReenable.reminders.find((item) => item.id === dateReminder.id);
  assert.equal(oldStored.status, 'cancelled');
  assert.equal(oldStored.redacted, true);
  assert.equal(oldStored.title, undefined);
  assert.equal(afterReenable.reservations.find((item) => item.eventId === oldEntry.eventId).status, 'stored-local');

  h.setNow(T0 + 48 * 60 * 60 * 1000);
  view = await h.service.view(A);
  const newDateReminders = view.reminders.filter((item) => item.kind === 'date-reminder');
  assert.equal(newDateReminders.length, 1, 'a new date node due after re-authorization still delivers');
  assert.equal(newDateReminders[0].title, 'SECRET-DATE-REVIVED');
  assert.equal(h.deliverCalls, 4);
  assert.equal(JSON.stringify(view).includes('REAPPEARED-SECRET'), false);
  assert.equal(JSON.stringify(h.readState()).includes('REAPPEARED-SECRET'), false);
  const finalState = h.readState();
  assert.equal(finalState.reminders.find((item) => item.id === dateReminder.id).status, 'cancelled');
  assert.equal(finalState.reminders.find((item) => item.id === fReminder.id).status, 'stored-local');
});

test('G dates read-time guard: stale dates-off policy cancels/redacts without reading E even when the cleanup write fails', async (t) => {
  const SECRET_TITLE = 'SECRET-STALE-TITLE';
  const SECRET_SUMMARY = 'SECRET-STALE-SUMMARY';
  const entry = dateEntry({
    recordId: 'stale-1', dueAtUtcMs: T0, title: SECRET_TITLE, summary: SECRET_SUMMARY,
  });
  const f = { id: 'f-stale-keep', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 };
  const h = await makeFixture(t, { dates: [entry], reviews: [f] });
  await enable(h.service, A, makePolicy(A, { dates: true, timedReview: true }));
  h.setNow(T0 + 1000);
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 2);
  const dateReminderId = view.reminders.find((item) => item.kind === 'date-reminder').id;
  const fReminderId = view.reminders.find((item) => item.kind === 'timed-review-due').id;

  // Simulate old state: the dates toggle is off but the date reminder was not
  // cleaned up yet. An in-flight date reservation is also present.
  const key = h.service.scopeKeyFor(A);
  const stale = h.readState();
  stale.policies[key].sources.dates = false;
  stale.policies[key].authorization.version += 1;
  const inflightEventId = dateEntry({ recordId: 'stale-2' }).eventId;
  stale.reservations.push({
    dedupeKey: `${key}:${inflightEventId}`, scopeKey: key, groupId: 'ggrp_stale', reminderId: 'grem_stale',
    eventId: inflightEventId, candidateId: 'gcand_stale', sourceType: 'dates-occasion',
    sourceRef: {
      kind: 'dates-occasion', id: 'stale-2', occurrenceDate: '2026-12-28', node: 'on-day', revision: 1,
    },
    status: 'reserved', atUtcMs: T0 + 500, sourceRevision: 1, authorizationVersion: 1,
  });
  const kindOnlyReminderId = 'grem_kind_only_stale';
  stale.reminders.push({
    id: kindOnlyReminderId, scopeKey: key, kind: 'date-reminder', status: 'stored-local',
    channel: 'local-reminder-center', title: 'SECRET-KIND-ONLY-TITLE', summary: 'SECRET-KIND-ONLY-SUMMARY',
    sourceRefs: [], dueAtUtcMs: T0, storedAtUtcMs: T0 + 500,
  });
  stale.revision += 1;
  fs.writeFileSync(h.statePath, `${JSON.stringify(stale, null, 2)}\n`, 'utf8');
  const readsBefore = h.dateReads;
  h.reopen();

  // Force the cleanup write during this view to fail. The view response must
  // still hide the date reminder and its text.
  const target = path.resolve(h.statePath);
  const originalRename = fs.renameSync;
  fs.renameSync = function (from, to) {
    if (path.resolve(String(to)) === target) throw new Error('synthetic state rename failure');
    return originalRename.apply(this, arguments);
  };
  try {
    view = await h.service.view(A);
  } finally {
    fs.renameSync = originalRename;
  }
  assert.equal(view.ok, true);
  assert.equal(view.dateSource.enabled, false);
  assert.equal(view.dateSource.eventCount, 0);
  assert.equal(view.dateSource.available, false);
  assert.equal(view.reminders.some((item) => item.kind === 'date-reminder'), false);
  assert.equal(view.reminders.some((item) => item.id === fReminderId), true, 'F reminder stays visible');
  assert.equal(JSON.stringify(view).includes(SECRET_TITLE), false);
  assert.equal(JSON.stringify(view).includes(SECRET_SUMMARY), false);
  assert.equal(JSON.stringify(view).includes('SECRET-KIND-ONLY'), false,
    'a kind-only legacy date reminder is hidden without a source ref');
  assert.equal(view.pendingDelivery.some((item) => item.eventId === inflightEventId), false,
    'date reservations are not returned while dates is off');
  assert.equal(view.deliveryError?.reason, 'source-invalidation-not-saved');
  assert.equal(h.dateReads, readsBefore, 'stale dates-off policy must not read E');
  assert.equal(h.deliverCalls, 2);
  assert.equal(JSON.stringify(h.readState()).includes(SECRET_TITLE), true,
    'failed write leaves the old state on disk as a test precondition');

  // The next view persists the cleanup using stored metadata only.
  view = await h.service.view(A);
  assert.equal(view.ok, true);
  assert.equal(view.reminders.some((item) => item.kind === 'date-reminder'), false);
  assert.equal(view.reminders.some((item) => item.id === fReminderId), true);
  assert.equal(JSON.stringify(view).includes(SECRET_TITLE), false);
  assert.equal(h.dateReads, readsBefore, 'cleanup must not read E');
  assert.equal(h.deliverCalls, 2);
  const cleaned = h.readState();
  const storedDate = cleaned.reminders.find((item) => item.id === dateReminderId);
  assert.equal(storedDate.status, 'cancelled');
  assert.equal(storedDate.invalidatedReason, 'source-disabled');
  assert.equal(storedDate.redacted, true);
  assert.equal(storedDate.title, undefined);
  assert.equal(storedDate.summary, undefined);
  assert.equal(JSON.stringify(cleaned).includes(SECRET_TITLE), false);
  assert.equal(JSON.stringify(cleaned).includes(SECRET_SUMMARY), false);
  assert.equal(cleaned.reservations.find((item) => item.eventId === entry.eventId).status, 'stored-local',
    'delivered date reservations stay for dedupe');
  const staleReservation = cleaned.reservations.find((item) => item.eventId === inflightEventId);
  assert.equal(staleReservation.status, 'cancelled');
  assert.equal(staleReservation.reason, 'source-disabled');
  const kindOnly = cleaned.reminders.find((item) => item.id === kindOnlyReminderId);
  assert.equal(kindOnly.status, 'cancelled');
  assert.equal(kindOnly.invalidatedReason, 'source-disabled');
  assert.equal(kindOnly.redacted, true);
  assert.equal(kindOnly.title, undefined);
  assert.equal(kindOnly.summary, undefined);
  assert.equal(JSON.stringify(cleaned).includes('SECRET-KIND-ONLY'), false);
  assert.equal(cleaned.reminders.find((item) => item.id === fReminderId).status, 'stored-local');
});
