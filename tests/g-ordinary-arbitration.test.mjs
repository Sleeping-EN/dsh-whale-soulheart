import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createGOrdinaryArbiter } from '../src/host/g-ordinary-arbiter.js';
import { createGProactiveService } from '../src/host/g-proactive-service.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import { createGChannelRegistry } from '../src/host/g-channel-adapters.js';

const T0 = Date.parse('2026-12-28T04:00:00Z'); // 12:00 Asia/Shanghai
const NIGHT = Date.parse('2026-12-28T13:30:00Z'); // 21:30 Asia/Shanghai
const MINUTE = 60_000;
const SCOPE = { workspaceId: 'ws-r1-g', sessionId: 'session-r1-g', contextAudience: 'owner' };
const OTHER = { workspaceId: 'ws-r1-g-other', sessionId: 'session-r1-g-other', contextAudience: 'owner' };
const TEMPLATE = { id: 'r1-greeting', text: '今天也来打个招呼。', label: 'user-template' };
const clone = (value) => JSON.parse(JSON.stringify(value));

function legacyDraft(scope, overrides = {}) {
  const { quiet, limits, sources, ...rest } = overrides;
  const q = quiet ?? { mode: 'none', windows: [], exceptions: [] };
  const l = limits ?? { daily: null, weekly: null, minIntervalMs: 0 };
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview: true, dates: false, ...(sources ?? {}) },
    channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    quiet: { mode: q.mode, windows: q.windows ?? [], exceptions: q.exceptions ?? [] },
    limits: { daily: l.daily ?? null, weekly: l.weekly ?? null, minIntervalMs: l.minIntervalMs ?? 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: true, mergeSameBatch: false, ...rest,
  };
}

function contactDraft(overrides = {}) {
  return {
    timeZone: 'Asia/Shanghai', channel: 'local-reminder-center',
    sources: { greeting: true }, templates: [TEMPLATE],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 20, weekly: 100, minIntervalMs: 0 },
    ...overrides,
  };
}

function dateEntry(overrides = {}) {
  const recordId = overrides.recordId ?? 'r1-date';
  const occurrenceDate = overrides.occurrenceDate ?? '2026-12-28';
  const node = overrides.node ?? 'on-day';
  return {
    eventId: `date:${recordId}:${occurrenceDate}:${node}`,
    recordId, occurrenceDate, node, dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000, sourceRevision: 1,
    title: 'R1 纪念日', summary: '今天', ...overrides,
  };
}

async function waitFor(predicate, label = 'condition') {
  for (let i = 0; i < 400; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function makeHarness(t, {
  legacy = {}, contact = {}, legacyScopes = [SCOPE], contactScopes = [SCOPE],
  reviews = [], dates = [], mergeWindowMs = MINUTE, holdLegacyDelivery = null,
} = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r1-arbiter-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { now: T0 };
  let legacyService = null; let contactService = null;
  const arbiter = createGOrdinaryArbiter({
    statePath: path.join(dir, 'g-ordinary-arbiter.json'), now: () => clock.now, mergeWindowMs,
    sources: {
      legacy: async (scope, nowMs) => legacyService.ordinarySnapshot(scope, nowMs),
      contact: async (scope, nowMs) => contactService.ordinarySnapshot(scope, nowMs),
    },
  });
  const legacyDeliveries = [];
  let hold = holdLegacyDelivery;
  const reviewRows = reviews.map(clone); const dateRows = dates.map(clone);
  legacyService = createGProactiveService({
    statePath: path.join(dir, 'g-proactive.json'), now: () => clock.now, ordinaryArbiter: arbiter,
    listTimedReviewEvents: () => ({ ok: true, blocked: false, reviews: clone(reviewRows) }),
    listDateReminderEvents: () => ({ ok: true, blocked: false, events: clone(dateRows) }),
    deliverLocal: async (reminder) => {
      legacyDeliveries.push(clone(reminder));
      if (hold) await hold;
      return { status: 'stored-local' };
    },
  });
  const sendCalls = [];
  const baseRegistry = createGChannelRegistry({});
  const registry = {
    ...baseRegistry,
    async send(name, request) {
      sendCalls.push({ name, request: clone(request) });
      return await baseRegistry.send(name, request);
    },
  };
  contactService = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => clock.now, ordinaryArbiter: arbiter,
    channelRegistry: registry,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
    describeScope: async () => ({ workspaceName: 'R1 G', sessionName: 'R1 session' }),
  });
  async function enableLegacy(scope, overrides = legacy) {
    const preview = await legacyService.previewPolicy(scope, { policy: legacyDraft(scope, overrides) });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await legacyService.applyPolicyPreview({
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }
  async function enableContact(scope, overrides = contact) {
    const preview = await contactService.previewPolicy(scope, contactDraft(overrides));
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await contactService.applyPolicyPreview({
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }
  for (const scope of legacyScopes) await enableLegacy(scope);
  for (const scope of contactScopes) await enableContact(scope);
  return {
    dir, clock, arbiter, legacy: legacyService, contact: contactService,
    enableLegacy, enableContact, legacyDeliveries, sendCalls,
    get deliverCalls() { return legacyDeliveries.length; },
    setHold(value) { hold = value; },
  };
}

function share(eventId, mergeGroup = undefined) {
  return {
    eventId, title: `R1 旧 G 普通分享 ${eventId}`, summary: '普通主动分享内容', sourceRefs: [{ kind: 'r1-share', id: eventId }],
    ...(mergeGroup === undefined ? {} : { mergeGroup }),
  };
}

async function submitLegacy(h, scope = SCOPE, eventId = 'legacy-1', mergeGroup = undefined, canCommit = () => ({ ok: true })) {
  return await h.legacy.submitShareCandidate(scope, share(eventId, mergeGroup), { canCommit });
}

test('R1-02 silence: quiet in either ordinary policy blocks both ordinary paths', async (t) => {
  const quiet = { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: [] };

  const legacyQuiet = await makeHarness(t, { legacy: { quiet }, contact: {} });
  legacyQuiet.clock.now = NIGHT;
  const contactBlocked = await legacyQuiet.contact.runOpportunity(SCOPE, { opportunityId: 'r1-quiet-contact', source: 'greeting' });
  assert.equal(contactBlocked.outcome, 'contact-blocked', JSON.stringify(contactBlocked));
  assert.equal(contactBlocked.reasonCode, 'quiet-absolute');
  assert.ok(contactBlocked.retryAtUtcMs > NIGHT, 'legacy quiet defers new G ordinary contact');
  assert.equal(legacyQuiet.sendCalls.length, 0);
  assert.equal((await legacyQuiet.contact.view(SCOPE)).candidates.length, 0);
  const quietStatus = await legacyQuiet.contact.status(SCOPE);
  assert.equal(quietStatus.lastDecision.reasonCode, 'quiet-absolute');
  assert.equal(quietStatus.lastDecision.reasonClass, 'system');
  assert.equal(quietStatus.lastDecision.decision, null);

  const contactQuiet = await makeHarness(t, { legacy: {}, contact: { quiet } });
  contactQuiet.clock.now = NIGHT;
  const legacyBlocked = await submitLegacy(contactQuiet, SCOPE, 'legacy-quiet');
  assert.equal(legacyBlocked.ok, true, JSON.stringify(legacyBlocked));
  assert.equal(legacyBlocked.delivered, false);
  assert.equal(legacyBlocked.decision.outcome, 'wait');
  assert.equal(legacyBlocked.reason, 'quiet-absolute');
  assert.ok(legacyBlocked.retryAtUtcMs > NIGHT, 'new G quiet defers legacy ordinary shares');
  assert.equal(contactQuiet.deliverCalls, 0);

});

test('R1-02 frequency: daily caps use combined old/new ordinary usage and defer the excess path', async (t) => {
  const h = await makeHarness(t, {
    legacy: { limits: { daily: 2, weekly: null, minIntervalMs: 0 }, sources: { timedReview: false } },
    contact: { limits: { daily: 2, weekly: 100, minIntervalMs: 0 } },
  });
  const firstLegacy = await submitLegacy(h, SCOPE, 'freq-legacy-1');
  assert.equal(firstLegacy.delivered, true, JSON.stringify(firstLegacy));
  const firstContact = await h.contact.runOpportunity(SCOPE, { opportunityId: 'freq-contact-1', source: 'greeting' });
  assert.equal(firstContact.outcome, 'contact-stored-local', JSON.stringify(firstContact));
  assert.equal(h.deliverCalls, 1);
  assert.equal(h.sendCalls.length, 1);

  const secondContact = await h.contact.runOpportunity(SCOPE, { opportunityId: 'freq-contact-2', source: 'greeting' });
  assert.equal(secondContact.outcome, 'contact-blocked', JSON.stringify(secondContact));
  assert.equal(secondContact.reasonCode, 'daily-limit');
  assert.ok(secondContact.retryAtUtcMs > T0);
  assert.equal(h.sendCalls.length, 1);
  assert.equal((await h.contact.view(SCOPE)).candidates.length, 1, 'blocked contact creates no candidate');
  const capStatus = await h.contact.status(SCOPE);
  assert.equal(capStatus.lastDecision.reasonCode, 'daily-limit');
  assert.equal(capStatus.lastDecision.reasonClass, 'system');
  assert.equal(capStatus.lastDecision.decision, null);

  const secondLegacy = await submitLegacy(h, SCOPE, 'freq-legacy-2');
  assert.equal(secondLegacy.ok, true, JSON.stringify(secondLegacy));
  assert.equal(secondLegacy.delivered, false);
  assert.equal(secondLegacy.decision.outcome, 'wait');
  assert.equal(secondLegacy.reason, 'daily-limit');
  assert.ok(secondLegacy.retryAtUtcMs > T0);
  assert.equal(h.deliverCalls, 1, 'legacy ordinary share is deferred by shared daily capacity');
});

test('R1-02 minimum interval: a send on either path defers the other path until its own interval elapses', async (t) => {
  const h = await makeHarness(t, {
    legacy: { limits: { daily: null, weekly: null, minIntervalMs: MINUTE }, sources: { timedReview: false } },
    contact: { limits: { daily: 20, weekly: 100, minIntervalMs: MINUTE } },
  });
  const firstLegacy = await submitLegacy(h, SCOPE, 'interval-legacy-1');
  assert.equal(firstLegacy.delivered, true, JSON.stringify(firstLegacy));

  h.clock.now = T0 + 30_000;
  const deferredContact = await h.contact.runOpportunity(SCOPE, { opportunityId: 'interval-contact-1', source: 'greeting' });
  assert.equal(deferredContact.outcome, 'contact-blocked', JSON.stringify(deferredContact));
  assert.equal(deferredContact.reasonCode, 'min-interval');
  assert.equal(deferredContact.retryAtUtcMs, T0 + MINUTE);
  assert.equal(h.sendCalls.length, 0);

  h.clock.now = T0 + MINUTE + 1;
  const contactDelivered = await h.contact.runOpportunity(SCOPE, { opportunityId: 'interval-contact-2', source: 'greeting' });
  assert.equal(contactDelivered.outcome, 'contact-stored-local', JSON.stringify(contactDelivered));
  assert.equal(h.sendCalls.length, 1);

  h.clock.now = T0 + MINUTE + 30_000;
  const deferredLegacy = await submitLegacy(h, SCOPE, 'interval-legacy-2');
  assert.equal(deferredLegacy.ok, true, JSON.stringify(deferredLegacy));
  assert.equal(deferredLegacy.delivered, false);
  assert.equal(deferredLegacy.reason, 'min-interval');
  assert.equal(deferredLegacy.decision.outcome, 'wait');
  assert.equal(deferredLegacy.retryAtUtcMs, T0 + 2 * MINUTE + 1);
  assert.equal(h.deliverCalls, 1);

  h.clock.now = T0 + 2 * MINUTE + 2;
  const legacyAfterInterval = await submitLegacy(h, SCOPE, 'interval-legacy-2');
  assert.equal(legacyAfterInterval.delivered, true, JSON.stringify(legacyAfterInterval));
  assert.equal(h.deliverCalls, 2);
});

test('R1-02 merge: same mergeGroup coalesces across old/new G for same target/channel, but not across scopes or after expiry', async (t) => {
  const h = await makeHarness(t, {
    legacy: {}, contact: {}, legacyScopes: [SCOPE, OTHER], contactScopes: [SCOPE, OTHER], mergeWindowMs: MINUTE,
  });
  const legacyFirst = await submitLegacy(h, SCOPE, 'merge-legacy-first', 'r1-shared-group');
  assert.equal(legacyFirst.delivered, true, JSON.stringify(legacyFirst));

  const contactMerged = await h.contact.runOpportunity(SCOPE, {
    opportunityId: 'merge-contact-after-legacy', source: 'greeting', mergeGroup: 'r1-shared-group',
  });
  assert.equal(contactMerged.outcome, 'contact-blocked', JSON.stringify(contactMerged));
  assert.equal(contactMerged.reasonCode, 'merged-same-ordinary-group');
  assert.equal(h.sendCalls.length, 0, 'new G ordinary candidate merged into the legacy delivery');
  assert.equal((await h.contact.view(SCOPE)).candidates.length, 0);
  const mergeStatus = await h.contact.status(SCOPE);
  assert.equal(mergeStatus.lastDecision.reasonCode, 'merged-same-ordinary-group');
  assert.equal(mergeStatus.lastDecision.reasonClass, 'system');
  assert.equal(mergeStatus.lastDecision.decision, null);

  const contactFirst = await h.contact.runOpportunity(SCOPE, {
    opportunityId: 'merge-contact-first', source: 'greeting', mergeGroup: 'r1-contact-first',
  });
  assert.equal(contactFirst.outcome, 'contact-stored-local', JSON.stringify(contactFirst));
  assert.equal(h.sendCalls.length, 1);

  const legacyMerged = await submitLegacy(h, SCOPE, 'merge-legacy-after-contact', 'r1-contact-first');
  assert.equal(legacyMerged.ok, true, JSON.stringify(legacyMerged));
  assert.equal(legacyMerged.delivered, false);
  assert.equal(legacyMerged.decision.outcome, 'merge');
  assert.equal(legacyMerged.reason, 'merged-same-ordinary-group');
  assert.ok(legacyMerged.mergedWith);
  assert.equal(h.deliverCalls, 1, 'legacy ordinary share merged into the new G delivery');

  const otherGroup = await submitLegacy(h, SCOPE, 'merge-legacy-other-group', 'r1-other-group');
  assert.equal(otherGroup.delivered, true, JSON.stringify(otherGroup));

  const otherScope = await h.contact.runOpportunity(OTHER, {
    opportunityId: 'merge-contact-other-scope', source: 'greeting', mergeGroup: 'r1-shared-group',
  });
  assert.equal(otherScope.outcome, 'contact-stored-local', JSON.stringify(otherScope),
    'the same mergeGroup in another workspace/session must not merge');
  assert.equal(h.sendCalls.length, 2);

  h.clock.now = T0 + MINUTE + 1;
  const afterExpiry = await submitLegacy(h, SCOPE, 'merge-legacy-after-expiry', 'r1-shared-group');
  assert.equal(afterExpiry.delivered, true, JSON.stringify(afterExpiry),
    'the cross-path merge window is bounded and later opportunities are not swallowed');
});

test('R1-02 protected lanes: ordinary deliveries never consume the budget of delegated F or due E reminders', async (t) => {
  const h = await makeHarness(t, {
    legacy: {
      limits: { daily: 2, weekly: null, minIntervalMs: 0 },
      sources: { timedReview: true, dates: true },
    },
    contact: { limits: { daily: 20, weekly: 100, minIntervalMs: 0 } },
    reviews: [{ id: 'r1-f-review', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }],
    dates: [dateEntry()],
  });
  const ordinary = await submitLegacy(h, SCOPE, 'protected-legacy-ordinary');
  assert.equal(ordinary.delivered, true, JSON.stringify(ordinary));
  assert.equal(h.deliverCalls, 1);

  const view = await h.legacy.view(SCOPE);
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.equal(h.deliverCalls, 3, 'the delegated F review and due E date reminder both survive after an ordinary share used one slot');
  assert.equal(view.reminders.length, 3);
  const kinds = view.reminders.map((item) => item.kind ?? item.sourceRefs?.[0]?.kind ?? null);
  assert.ok(kinds.some((kind) => kind === 'timed-review-due'));
  assert.ok(kinds.some((kind) => kind === 'date-reminder'));

  const ordinaryAgain = await submitLegacy(h, SCOPE, 'protected-legacy-ordinary-2');
  assert.equal(ordinaryAgain.delivered, true, JSON.stringify(ordinaryAgain),
    'protected F/E deliveries do not consume the ordinary-lane budget either');
  assert.equal(h.deliverCalls, 4);
});

test('R1-02 protected lanes: pausing new G ordinary contact does not suppress legacy F delegation', async (t) => {
  const h = await makeHarness(t, {
    legacy: { limits: { daily: 10, weekly: 100, minIntervalMs: 0 }, sources: { timedReview: true } },
    contact: {}, reviews: [{ id: 'r1-paused-review', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }],
  });
  const before = await h.contact.status(SCOPE);
  const paused = await h.contact.pause(SCOPE, { confirm: true, expectedVersion: before.authorization.version });
  assert.equal(paused.phase, 'paused');

  const blockedOrdinary = await submitLegacy(h, SCOPE, 'paused-legacy-ordinary');
  assert.equal(blockedOrdinary.ok, true, JSON.stringify(blockedOrdinary));
  assert.equal(blockedOrdinary.delivered, false);
  assert.equal(blockedOrdinary.decision.outcome, 'block');
  assert.equal(blockedOrdinary.reason, 'contact-paused');
  assert.equal(h.deliverCalls, 0);

  const view = await h.legacy.view(SCOPE);
  assert.equal(view.ok, true, JSON.stringify(view));
  assert.equal(h.deliverCalls, 1, 'explicit F delegation still follows its own accepted schedule');
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].kind, 'timed-review-due');

  const legacyPaused = await makeHarness(t, {
    legacy: { limits: { daily: 10, weekly: 100, minIntervalMs: 0 }, sources: { timedReview: true } },
    contact: {},
  });
  const pausedLegacy = await legacyPaused.legacy.pause(SCOPE, { confirm: true });
  assert.equal(pausedLegacy.phase, 'paused');
  const blockedContact = await legacyPaused.contact.runOpportunity(SCOPE, {
    opportunityId: 'legacy-paused-contact', source: 'greeting',
  });
  assert.equal(blockedContact.outcome, 'contact-blocked', JSON.stringify(blockedContact));
  assert.equal(blockedContact.reasonCode, 'legacy-g-paused');
  assert.equal(legacyPaused.sendCalls.length, 0);
  assert.equal((await legacyPaused.contact.view(SCOPE)).candidates.length, 0);
});

test('R1-02 in-flight reservation: a concurrent ordinary send cannot pass the same shared capacity', async (t) => {
  let release; const hold = new Promise((resolve) => { release = resolve; });
  const h = await makeHarness(t, {
    legacy: { limits: { daily: 1, weekly: null, minIntervalMs: 0 }, sources: { timedReview: false } },
    contact: { limits: { daily: 1, weekly: 100, minIntervalMs: 0 } },
    holdLegacyDelivery: hold,
  });
  const pendingLegacy = submitLegacy(h, SCOPE, 'inflight-legacy');
  await waitFor(() => h.deliverCalls === 1, 'legacy ordinary delivery to enter channel');
  const concurrentContact = await h.contact.runOpportunity(SCOPE, { opportunityId: 'inflight-contact', source: 'greeting' });
  assert.equal(concurrentContact.outcome, 'contact-blocked', JSON.stringify(concurrentContact));
  assert.equal(concurrentContact.reasonCode, 'daily-limit',
    'the in-flight legacy reservation is visible to the new G daily-cap gate');
  assert.equal(h.sendCalls.length, 0);
  release();
  const legacyResult = await pendingLegacy;
  assert.equal(legacyResult.delivered, true, JSON.stringify(legacyResult));
  assert.equal(h.deliverCalls, 1);
  assert.equal(h.sendCalls.length, 0);
});
