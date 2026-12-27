import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  describeGPolicy, evaluateGProactive, gWeekKey, parseGPolicyText, quietStateAt, validateGPolicy,
} from '../src/core/g-proactive.js';
import { createGProactiveService, gScopeKey } from '../src/host/g-proactive-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const T0 = Date.parse('2026-12-26T04:00:00Z'); // 12:00 Asia/Shanghai, Saturday
const NIGHT = Date.parse('2026-12-26T13:30:00Z'); // 21:30 Asia/Shanghai
const A = { workspaceId: 'ws-g-a', sessionId: 'session-g-a', contextAudience: 'owner' };
const B = { workspaceId: 'ws-g-b', sessionId: 'session-g-b', contextAudience: 'owner' };

function makePolicy(scope, overrides = {}) {
  const quiet = overrides.quiet ?? { mode: 'none', windows: [], exceptions: [] };
  const limits = overrides.limits ?? { daily: null, weekly: null, minIntervalMs: 0 };
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    quiet: { mode: quiet.mode, windows: quiet.windows ?? [], exceptions: quiet.exceptions ?? [] },
    limits: { daily: limits.daily ?? null, weekly: limits.weekly ?? null, minIntervalMs: limits.minIntervalMs ?? 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: true, mergeSameBatch: false,
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => !['quiet', 'limits'].includes(key))),
  };
}
function corePolicy(scope, overrides = {}) {
  const validated = validateGPolicy(makePolicy(scope, overrides), scope);
  assert.equal(validated.ok, true, JSON.stringify(validated));
  return validated.policy;
}
function coreCandidate(scope, overrides = {}) {
  return {
    id: 'c-default', source: 'autonomous-synthetic', eventId: 'evt-default', workspaceId: scope.workspaceId,
    sessionId: scope.sessionId, contextAudience: scope.contextAudience, channel: 'local-reminder-center',
    category: 'share', mergeGroup: null, dueAtUtcMs: T0, expiresAtUtcMs: T0 + 3600000, authorizationVersion: 1,
    ...overrides,
  };
}
function coreContext(overrides = {}) {
  return {
    nowUtcMs: T0, authorization: { status: 'active', version: 1 },
    usage: { dailyCount: 0, weeklyCount: 0, lastDeliveredAtUtcMs: null }, ...overrides,
  };
}
function one(policy, candidate, context = coreContext()) {
  const result = evaluateGProactive({ candidates: [candidate], policy, context });
  assert.equal(result.ok, true);
  return result.decisions[0];
}
function all(policy, candidates, context = coreContext()) {
  const result = evaluateGProactive({ candidates, policy, context });
  assert.equal(result.ok, true);
  return result.decisions;
}
async function enable(service, scope, draft) {
  const preview = await service.previewPolicy(scope, { policy: draft });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}
async function fakeFixture(t, initialDeliver = null) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'g-proactive.json');
  let clock = T0; let deliverCalls = 0; let unavailable = false; let deliverImpl = initialDeliver ?? (() => ({ status: 'stored-local' }));
  const reviews = new Map(); const blocked = new Set();
  function key(scope) { return gScopeKey(scope); }
  const opts = {
    statePath, now: () => clock,
    listTimedReviewEvents: (scope) => {
      if (unavailable) return { ok: false, code: 'g-source-unavailable' };
      const k = key(scope);
      if (blocked.has(k)) return { ok: true, blocked: true, reason: 'audience-revoked', reviews: [] };
      return { ok: true, blocked: false, reviews: (reviews.get(k) ?? []).map((item) => ({ ...item })) };
    },
    deliverLocal: async (...args) => { deliverCalls += 1; return await deliverImpl(...args); },
  };
  let service = createGProactiveService(opts);
  return {
    dir, statePath, get service() { return service; },
    setNow(value) { clock = value; },
    addReview(scope, id, dueAtUtcMs, createdAtUtcMs = clock) {
      const k = key(scope); if (!reviews.has(k)) reviews.set(k, []); reviews.get(k).push({ id, dueAtUtcMs, createdAtUtcMs });
    },
    block(scope, flag = true) { if (flag) blocked.add(key(scope)); else blocked.delete(key(scope)); },
    setUnavailable(flag) { unavailable = flag; },
    setDeliver(fn) { deliverImpl = fn; },
    get deliverCalls() { return deliverCalls; },
    reopen() { service = createGProactiveService(opts); return service; },
  };
}
function targetStatePath(h) { return path.resolve(h.statePath); }
function failRenameTarget(target, when) {
  const original = fs.renameSync; let count = 0;
  fs.renameSync = function (from, to) {
    if (path.resolve(String(to)) === target) { count += 1; if (when(count)) throw new Error('synthetic state rename failure'); }
    return original.apply(this, arguments);
  };
  return () => { fs.renameSync = original; };
}

test('G core: limited rule parser produces the documented day-time/daily-once preview and asks to clarify unknown clauses', () => {
  const parsed = parseGPolicyText('只在白天提醒我回顾日记，每天最多一次。');
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.equal(parsed.patch.quiet.mode, 'absolute');
  assert.deepEqual(parsed.patch.quiet.windows, [{ start: '20:00', end: '08:00' }]);
  assert.equal(parsed.patch.limits.daily, 1);
  const base = makePolicy(A, { includeExistingTimedReviews: false });
  const draft = { ...base, ...parsed.patch, quiet: parsed.patch.quiet, limits: { ...base.limits, ...parsed.patch.limits } };
  const checked = validateGPolicy(draft, A);
  assert.equal(checked.ok, true, JSON.stringify(checked));
  const summary = describeGPolicy(checked.policy);
  assert.match(summary, /08:00–20:00/);
  assert.match(summary, /每日上限 1/);
  assert.match(summary, /不包含旧预约/);
  const unknown = parseGPolicyText('每天提醒我喝奶茶');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'g-rule-clarification-required');
  assert.equal(validateGPolicy(makePolicy(A, { paceMode: 'unlimited', limits: { daily: 0, weekly: null, minIntervalMs: 0 } }), A).code, 'unlimited-pace-requires-no-limit');
  assert.equal(validateGPolicy(makePolicy(A, { timeZone: 'Mars/Olympus' }), A).code, 'invalid-timezone');
});

test('G core: all decision outcomes — authorization, quiet modes, caps, pace, unanswered, ambiguity, expiry and merge boundaries', () => {
  const base = corePolicy(A);
  const night = coreContext({ nowUtcMs: NIGHT });
  const atNight = (overrides = {}) => coreCandidate(A, { dueAtUtcMs: NIGHT, expiresAtUtcMs: NIGHT + 60000, ...overrides });

  // Unauthorized / no policy.
  assert.equal(evaluateGProactive({ candidates: [coreCandidate(A)], policy: null }).decisions[0].outcome, 'block');
  assert.equal(evaluateGProactive({ candidates: [coreCandidate(A)], policy: null }).decisions[0].reason, 'unauthorized');
  // Authorization version is part of the candidate contract.
  assert.equal(one(base, coreCandidate(A, { authorizationVersion: 99 })).reason, 'authorization-version-mismatch');
  assert.equal(one(base, coreCandidate(A, { authorizationVersion: undefined })).reason, 'authorization-version-mismatch');

  // Four quiet modes.
  const absolute = corePolicy(A, { quiet: { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: ['important'] } });
  assert.deepEqual(absolute.quiet.exceptions, [], 'absolute quiet must not carry an exception list');
  const abs = one(absolute, atNight({ category: 'important' }), night);
  assert.equal(abs.outcome, 'wait'); assert.equal(abs.reason, 'quiet-absolute'); assert.ok(abs.retryAtUtcMs > NIGHT);
  const conditional = corePolicy(A, { quiet: { mode: 'conditional', windows: [{ start: '20:00', end: '08:00' }], exceptions: ['joke'] } });
  assert.equal(one(conditional, atNight({ category: 'joke' }), night).outcome, 'communicate');
  assert.equal(one(conditional, atNight({ category: 'share' }), night).reason, 'quiet-conditional');
  const flexible = corePolicy(A, { quiet: { mode: 'flexible', windows: [{ start: '20:00', end: '08:00' }], exceptions: ['joke'] } });
  assert.equal(one(flexible, atNight({ category: 'joke' }), night).reason, 'quiet-flexible-uncertain');
  const flexReady = coreContext({ nowUtcMs: NIGHT, capabilities: { quietJudgment: true } });
  assert.equal(one(flexible, atNight({ category: 'joke' }), flexReady).outcome, 'communicate');
  assert.equal(one(flexible, atNight({ category: 'share' }), flexReady).reason, 'quiet-flexible');
  assert.equal(one(base, atNight(), night).outcome, 'communicate', 'quiet.mode none does not add an implicit silence');
  assert.equal(quietStateAt(NIGHT, absolute.quiet, absolute.timeZone).active, true);

  // Hard caps, zero and unlimited.
  const zero = corePolicy(A, { limits: { daily: 0, weekly: null, minIntervalMs: 0 } });
  assert.equal(one(zero, coreCandidate(A)).reason, 'daily-limit-zero');
  const dailyOne = corePolicy(A, { limits: { daily: 1, weekly: null, minIntervalMs: 0 } });
  assert.equal(one(dailyOne, coreCandidate(A), coreContext({ usage: { dailyCount: 1, weeklyCount: 1 } })).reason, 'daily-limit');
  assert.equal(one(corePolicy(A, { limits: { daily: 1, weekly: null, minIntervalMs: 0 }, defer: 'drop' }), coreCandidate(A), coreContext({ usage: { dailyCount: 1, weeklyCount: 1 } })).outcome, 'drop');
  const weeklyOne = corePolicy(A, { timeZone: 'UTC', limits: { daily: null, weekly: 1, minIntervalMs: 0 } });
  const weeklyWait = one(weeklyOne, coreCandidate(A, { dueAtUtcMs: T0, expiresAtUtcMs: T0 + 86400000 }), coreContext({ usage: { weeklyCount: 1, dailyCount: 0 } }));
  assert.equal(weeklyWait.reason, 'weekly-limit');
  assert.equal(weeklyWait.retryAtUtcMs, Date.parse('2026-12-28T00:00:00Z'));
  assert.notEqual(gWeekKey(Date.parse('2026-12-27T16:00:00Z'), 'UTC'), gWeekKey(Date.parse('2026-12-28T00:00:00Z'), 'UTC'));
  const minInterval = corePolicy(A, { limits: { daily: null, weekly: null, minIntervalMs: 300000 } });
  assert.equal(one(minInterval, coreCandidate(A, { dueAtUtcMs: T0 + 60000, expiresAtUtcMs: T0 + 600000 }), coreContext({ nowUtcMs: T0 + 60000, usage: { lastDeliveredAtUtcMs: T0 } })).reason, 'min-interval');
  const unlimited = corePolicy(A, { paceMode: 'unlimited', limits: { daily: null, weekly: null, minIntervalMs: 0 } });
  assert.equal(one(unlimited, coreCandidate(A)).outcome, 'communicate');

  // Delegated pace without decision capability must not become unlimited.
  const delegated = corePolicy(A, { paceMode: 'delegated' });
  assert.equal(one(delegated, coreCandidate(A)).reason, 'delegated-decision-unavailable');
  assert.equal(one(delegated, coreCandidate(A, { delegatedVerdict: 'communicate' }), coreContext({ capabilities: { delegatedDecision: true } })).outcome, 'communicate');
  assert.equal(one(delegated, coreCandidate(A, { delegatedVerdict: 'quiet' }), coreContext({ capabilities: { delegatedDecision: true } })).outcome, 'quiet');

  // User-unanswered / retry: retries cannot prompt, a fresh evidenced message is a separate new event.
  const unanswered = coreContext({ unanswered: true });
  assert.equal(one(base, coreCandidate(A, { kind: 'retry', retryOf: 'old-evt' }), unanswered).reason, 'retry-cannot-prompt');
  assert.equal(one(base, coreCandidate(A, { kind: 'new-message', evidence: true, eventId: 'evt-new' }), unanswered).outcome, 'communicate');
  assert.equal(one(base, coreCandidate(A, { kind: 'share' }), unanswered).reason, 'unanswered');
  assert.equal(one(base, coreCandidate(A, { kind: 'share' }), { ...unanswered, ...coreContext({ unanswered: true, usage: undefined }) }).outcome, 'wait');

  // Ambiguity reduces contact now without permanently rewriting policy.
  const ambiguous = one(base, coreCandidate(A, { ambiguous: true }), coreContext());
  assert.equal(ambiguous.outcome, 'wait'); assert.equal(ambiguous.reason, 'ambiguous-reduce-contact');
  assert.equal(one(base, coreCandidate(A, { preferQuiet: true })).outcome, 'quiet');
  assert.equal(one(base, coreCandidate(A, { dueAtUtcMs: T0 + 1000, expiresAtUtcMs: T0 + 2000 })).reason, 'not-due');
  assert.equal(one(base, coreCandidate(A, { dueAtUtcMs: T0 - 2000, expiresAtUtcMs: T0 - 1000 })).reason, 'expired');
  assert.equal(one(base, coreCandidate(A), coreContext({ deliveredEventIds: ['evt-default'] })).reason, 'duplicate');

  // Autonomy rest blocks autonomous synthetic candidates but never cancels user-delegated timed reviews.
  const resting = coreContext({ autonomyResting: true });
  assert.equal(one(base, coreCandidate(A), resting).reason, 'autonomy-resting');
  assert.equal(one(base, coreCandidate(A, { source: 'delegated-timed-review', category: 'timed-review' }), resting).outcome, 'communicate');

  // Merge only inside the same authorization scope, audience and channel; same mergeGroup elsewhere is rejected.
  const merge = corePolicy(A, { mergeSameBatch: true });
  const merged = all(merge, [
    coreCandidate(A, { id: 'm1', eventId: 'me1', mergeGroup: 'batch' }),
    coreCandidate(A, { id: 'm2', eventId: 'me2', mergeGroup: 'batch' }),
    coreCandidate(A, { id: 'm3', eventId: 'me3', mergeGroup: 'batch', contextAudience: 'friend' }),
    coreCandidate(A, { id: 'm4', eventId: 'me4', mergeGroup: 'batch', channel: 'email' }),
  ]);
  assert.equal(merged.find((x) => x.candidateId === 'm1').outcome, 'communicate');
  assert.deepEqual(merged.find((x) => x.candidateId === 'm1').mergedEventIds, ['me1', 'me2']);
  assert.equal(merged.find((x) => x.candidateId === 'm2').outcome, 'merge');
  assert.equal(merged.find((x) => x.candidateId === 'm3').reason, 'target-scope-mismatch');
  assert.equal(merged.find((x) => x.candidateId === 'm4').reason, 'channel-mismatch');
});

test('G service default off: preview works without a source, grants no send permission, and synthetic preview is preview-only', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-default-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const svc = createGProactiveService({ statePath: path.join(dir, 'g.json'), now: () => T0 });
  const before = await svc.view(A);
  assert.equal(before.ok, true); assert.equal(before.phase, 'off'); assert.equal(before.authorization.version, 0);
  assert.equal(before.reminders.length, 0); assert.equal(before.source.available, false);
  assert.equal(before.capabilities.backgroundDelivery, false); assert.equal(before.capabilities.externalDelivery, false);
  const preview = await svc.previewPolicy(A, { policy: makePolicy(A) });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.summary.includes('本地提醒中心'), true);
  assert.equal(preview.preview.grants[0], 'local-reminder-center');
  const applied = await svc.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true);
  const after = await svc.view(A);
  assert.equal(after.phase, 'active'); assert.equal(after.authorization.version, 1);
  assert.equal(after.source.available, false); assert.equal(after.reminders.length, 0);
  const synthetic = await svc.syntheticPreview(A, { candidate: { eventId: 'synthetic-1', category: 'share' } });
  assert.equal(synthetic.ok, true); assert.equal(synthetic.previewOnly, true); assert.equal(synthetic.written, false); assert.equal(synthetic.sent, false);
  assert.ok(synthetic.decisions[0].outcome);
  const again = await svc.view(A);
  assert.equal(again.reminders.length, 0, 'synthetic preview must not create a reminder');
  assert.equal(again.events.length, 0, 'synthetic preview must not look like a real quiet decision');
});

test('G service with real F: existing reviews stay untouched and opted-out; a new review yields one body-free reminder, idempotent across refresh and restart', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-f-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let clock = T0;
  const fPath = path.join(dir, 'f-diary.json'); const gPath = path.join(dir, 'g-proactive.json');
  const f = createFDiaryService({ statePath: fPath, now: () => clock });
  const schedule = async (due) => {
    const preview = await f.previewAction('schedule-review', { ...A, dueAtUtcMs: due });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await f.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true); return applied.timedReview;
  };
  const addDiary = async (body) => {
    const p = await f.previewAction('add', { ...A, author: 'user', perspective: 'observation', body, occurredAt: new Date(T0).toISOString(), sourceKind: 'manual' });
    assert.equal(p.ok, true); const a = await f.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }); assert.equal(a.ok, true);
  };
  const g = createGProactiveService({ statePath: gPath, now: () => clock, listTimedReviewEvents: (scope) => f.timedReviewEvents(scope) });
  await addDiary('F_DIARY_BODY_MUST_NOT_BE_IN_REMINDER');
  const oldReview = await schedule(T0 + 3600000);
  clock = T0 + 1000;
  await enable(g, A, makePolicy(A, { includeExistingTimedReviews: false, limits: { daily: 1, weekly: null, minIntervalMs: 0 } }));
  const newReview = await schedule(T0 + 7200000);
  assert.equal((await f.view(A)).timedReviews.length, 2);
  clock = T0 + 7200000;
  const view = await g.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.reminders[0].sourceRefs.length, 1);
  assert.equal(view.reminders[0].sourceRefs[0].id, newReview.id);
  assert.equal(view.reminders[0].sourceRefs[0].id === oldReview.id, false, 'existing review must not be included unless opted in');
  assert.equal(JSON.stringify(view.reminders).includes('F_DIARY_BODY_MUST_NOT_BE_IN_REMINDER'), false);
  assert.equal(view.reminders[0].body, undefined);
  assert.equal(view.reminders[0].status, 'stored-local');
  assert.equal(view.reminders[0].kind, 'timed-review-due');
  const again = await g.view(A);
  assert.equal(again.reminders.length, 1);
  const restarted = createGProactiveService({ statePath: gPath, now: () => clock, listTimedReviewEvents: (scope) => f.timedReviewEvents(scope) });
  const afterRestart = await restarted.view(A);
  assert.equal(afterRestart.reminders.length, 1);
  assert.equal((await f.view(A)).timedReviews.length, 2, 'G must not delete or duplicate F appointments');
  assert.equal((await f.view(A)).entries.length, 1, 'G reminder never writes a diary body');
  const included = makePolicy(A, { includeExistingTimedReviews: true, limits: { daily: 2, weekly: null, minIntervalMs: 0 } });
  await enable(restarted, A, included);
  const includedView = await restarted.view(A);
  assert.equal(includedView.reminders.length, 2, 'opting into existing reviews adds the old appointment once; the already-delivered new review is deduped');
  assert.ok(includedView.reminders.some((item) => item.sourceRefs.some((ref) => ref.id === oldReview.id)));
  assert.ok(includedView.reminders.some((item) => item.sourceRefs.some((ref) => ref.id === newReview.id)));
});

test('G service: daily cap persists over refresh/restart/policy edit and resets on the next local day; zero blocks and unlimited is bounded by dedupe only', async (t) => {
  const h = await fakeFixture(t); const svc = h.service;
  await enable(svc, A, makePolicy(A, { limits: { daily: 1, weekly: null, minIntervalMs: 0 }, mergeSameBatch: false }));
  h.addReview(A, 'r-day-1', T0); 
  let view = await svc.view(A); assert.equal(view.reminders.length, 1); assert.equal(view.usage.dailyCount, 1);
  h.addReview(A, 'r-day-2', T0 + 1000); h.setNow(T0 + 1000);
  view = await svc.view(A); assert.equal(view.reminders.length, 1);
  assert.ok(view.events.some((event) => event.reason === 'daily-limit' && event.outcome === 'deferred'));
  view = await h.reopen().view(A); assert.equal(view.reminders.length, 1); assert.equal(view.usage.dailyCount, 1, 'restart must not reset the cap');
  await enable(h.service, A, makePolicy(A, { limits: { daily: 1, weekly: null, minIntervalMs: 0 }, mergeSameBatch: false }));
  view = await h.service.view(A); assert.equal(view.reminders.length, 1, 'policy edit/re-authorization must not reset consumed quota');
  assert.equal(view.authorization.version, 2);
  h.setNow(T0 + 12 * 3600000); // next local day in Asia/Shanghai
  view = await h.service.view(A); assert.equal(view.reminders.length, 2); assert.equal(view.usage.dailyCount, 1);
  // A different scope with the same audience has an independent cap and never receives A's reminder.
  await enable(h.service, B, makePolicy(B, { limits: { daily: 1, weekly: null, minIntervalMs: 0 }, mergeSameBatch: false }));
  h.addReview(B, 'r-b-1', T0 + 12 * 3600000);
  const bView = await h.service.view(B); assert.equal(bView.reminders.length, 1); assert.equal(bView.reminders[0].sourceRefs[0].id, 'r-b-1');
  const aView = await h.service.view(A); assert.equal(aView.reminders.length, 2); assert.equal(aView.reminders.some((item) => item.sourceRefs.some((ref) => ref.id === 'r-b-1')), false);

  const z = await fakeFixture(t); await enable(z.service, A, makePolicy(A, { limits: { daily: 0, weekly: null, minIntervalMs: 0 } }));
  z.addReview(A, 'r-zero', T0);
  const zero = await z.service.view(A); assert.equal(zero.reminders.length, 0); assert.ok(zero.events.some((event) => event.reason === 'daily-limit-zero' && event.decision === 'block'));
  assert.equal((await z.service.view(A)).reminders.length, 0);

  const u = await fakeFixture(t); await enable(u.service, A, makePolicy(A, { limits: { daily: null, weekly: null, minIntervalMs: 0 }, mergeSameBatch: false }));
  u.addReview(A, 'r-u1', T0); u.addReview(A, 'r-u2', T0); u.addReview(A, 'r-u3', T0);
  let unlimited = await u.service.view(A); assert.equal(unlimited.reminders.length, 3);
  assert.equal((await u.service.view(A)).reminders.length, 3);
  unlimited = await u.service.view(A); assert.equal(unlimited.reminders.length, 3);
});

test('G service: weekly boundary, local midnight, quiet absolute delay, and merge inside one scope with source references', async (t) => {
  // Weekly cap in UTC: Sunday falls in the old ISO week; Monday 00:00 starts a fresh week.
  const h = await fakeFixture(t);
  let clock = Date.parse('2026-12-27T16:00:00Z');
  h.setNow(clock);
  await enable(h.service, A, makePolicy(A, { timeZone: 'UTC', limits: { daily: null, weekly: 1, minIntervalMs: 0 } }));
  h.addReview(A, 'r-sunday', clock);
  let view = await h.service.view(A); assert.equal(view.reminders.length, 1);
  h.setNow(clock + 60000); h.addReview(A, 'r-next', clock + 60000);
  view = await h.service.view(A); assert.equal(view.reminders.length, 1);
  assert.ok(view.events.some((event) => event.reason === 'weekly-limit'));
  h.setNow(Date.parse('2026-12-28T00:00:00Z'));
  view = await h.service.view(A); assert.equal(view.reminders.length, 2);

  // Absolute quiet: 21:30 Asia/Shanghai waits until 08:00; the retry at 08:00 delivers exactly one.
  const q = await fakeFixture(t);
  await enable(q.service, A, makePolicy(A, { quiet: { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: [] }, mergeSameBatch: true }));
  q.addReview(A, 'r-night', NIGHT);
  q.setNow(NIGHT);
  let quiet = await q.service.view(A); assert.equal(quiet.reminders.length, 0);
  const nightWait = quiet.events.find((event) => event.reason === 'quiet-absolute'); assert.ok(nightWait); assert.ok(nightWait.retryAtUtcMs > NIGHT);
  q.setNow(nightWait.retryAtUtcMs);
  quiet = await q.service.view(A); assert.equal(quiet.reminders.length, 1);
  assert.equal(quiet.reminders[0].dueAtUtcMs, NIGHT);
  assert.equal(quiet.events.some((event) => event.reason === 'quiet-absolute' && event.outcome === 'deferred'), true);

  // Merge only same scope/audience/channel; one reminder carries both source ids and one quota unit.
  const m = await fakeFixture(t);
  await enable(m.service, A, makePolicy(A, { mergeSameBatch: true, limits: { daily: null, weekly: null, minIntervalMs: 0 } }));
  m.addReview(A, 'merge-a', T0); m.addReview(A, 'merge-b', T0); m.addReview(B, 'merge-other-scope', T0);
  const merged = await m.service.view(A); assert.equal(merged.reminders.length, 1);
  assert.deepEqual(merged.reminders[0].sourceRefs.map((ref) => ref.id).sort(), ['merge-a', 'merge-b']);
  assert.equal(merged.usage.dailyCount, 1);
  assert.ok(merged.events.some((event) => event.outcome === 'merged'));
  assert.equal(JSON.stringify(merged).includes('merge-other-scope'), false, 'another scope never enters an A merge or reminder');
});

test('G service: F cancellation and audience revocation invalidate stored reminders immediately; other scopes are unaffected', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-revoke-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let clock = T0;
  const f = createFDiaryService({ statePath: path.join(dir, 'f.json'), now: () => clock });
  const g = createGProactiveService({ statePath: path.join(dir, 'g.json'), now: () => clock, listTimedReviewEvents: (scope) => f.timedReviewEvents(scope) });
  async function schedule(scope, due) {
    const p = await f.previewAction('schedule-review', { ...scope, dueAtUtcMs: due }); assert.equal(p.ok, true, JSON.stringify(p));
    const a = await f.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }); assert.equal(a.ok, true); return a.timedReview;
  }
  await enable(g, A, makePolicy(A, { includeExistingTimedReviews: false }));
  const r1 = await schedule(A, T0 + 3600000);
  clock = T0 + 3600000; assert.equal((await g.view(A)).reminders.length, 1);
  const cancelled = await f.cancelTimedReview({ ...A, confirm: true }); assert.equal(cancelled.ok, true);
  let view = await g.view(A); assert.equal(view.reminders.length, 0); assert.equal(view.source.timedReviewCount, 0);
  assert.ok(view.events.some((event) => event.outcome === 'cancelled' && event.reason === 'source-missing'));
  assert.equal((await f.view(A)).timedReviews.length, 0);
  const r2 = await schedule(A, clock + 60000);
  clock += 60000; view = await g.view(A); assert.equal(view.reminders.length, 1); assert.equal(view.reminders[0].sourceRefs[0].id, r2.id);
  assert.notEqual(r1.id, r2.id);
  const rev = await f.revokeAudience({ ...A, audience: 'owner', confirm: true }); assert.equal(rev.ok, true, JSON.stringify(rev));
  view = await g.view(A); assert.equal(view.source.blocked, true); assert.equal(view.reminders.length, 0);
  assert.ok(view.events.some((event) => event.outcome === 'cancelled' && event.reason === 'audience-revoked'));
  assert.equal(view.source.timedReviewCount, 0);
  // No policy is granted to another scope by A's state; G default remains off there.
  const bView = await g.view(B); assert.equal(bView.phase, 'off'); assert.equal(bView.reminders.length, 0);
});

test('G service: pause/resume/stop, persisted stop intent and honest stop-pending after a failed state write', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { mergeSameBatch: false }));
  h.addReview(A, 'r-1', T0); assert.equal((await h.service.view(A)).reminders.length, 1);
  assert.equal((await h.service.pause(A, { confirm: true })).phase, 'paused');
  h.addReview(A, 'r-2', T0); let view = await h.service.view(A); assert.equal(view.reminders.length, 1, 'paused must not deliver');
  assert.equal((await h.service.resume(A, { confirm: true })).phase, 'active');
  view = await h.service.view(A); assert.equal(view.reminders.length, 2);
  const stopped = await h.service.stop(A, { confirm: true }); assert.equal(stopped.ok, true); assert.equal(stopped.phase, 'stopped');
  h.addReview(A, 'r-3', T0); view = await h.service.view(A); assert.equal(view.reminders.length, 0); assert.equal(view.phase, 'stopped');
  view = await h.reopen().view(A); assert.equal(view.phase, 'stopped'); assert.equal(view.reminders.length, 0, 'stop must survive restart and not replay queued content');

  const z = await fakeFixture(t);
  await enable(z.service, A, makePolicy(A, { mergeSameBatch: false }));
  z.addReview(A, 'z-1', T0); assert.equal((await z.service.view(A)).reminders.length, 1);
  z.addReview(A, 'z-2', T0); // queued but not yet read/delivered
  const restore = failRenameTarget(targetStatePath(z), () => true);
  let result;
  try { result = await z.service.stop(A, { confirm: true }); } finally { restore(); }
  assert.equal(result.ok, false); assert.equal(result.code, 'g-persist-failed');
  assert.equal(result.persisted, false); assert.equal(result.protectedInMemory, true); assert.equal(result.restartProtected, true); assert.equal(result.retryable, true);
  let pendingView = await z.service.view(A); assert.equal(pendingView.phase, 'stop-pending'); assert.equal(pendingView.reminders.length, 1);
  // The guard must keep blocking after a process restart.
  const restarted = z.reopen(); pendingView = await restarted.view(A); assert.equal(pendingView.phase, 'stop-pending'); assert.equal(pendingView.reminders.length, 1);
  z.addReview(A, 'z-3', T0); pendingView = await restarted.view(A); assert.equal(pendingView.reminders.length, 1, 'stop-pending must not deliver new due items');
  const retried = await restarted.stop(A, { confirm: true }); assert.equal(retried.ok, true); assert.equal(retried.phase, 'stopped');
  pendingView = await z.reopen().view(A); assert.equal(pendingView.phase, 'stopped'); assert.equal(pendingView.reminders.length, 0);
});

test('G service: concurrent views deliver once; unknown/timeout receipts stay pending and never resend; a failed reservation save is visible and retry-safe', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { mergeSameBatch: false }));
  let release; const gate = new Promise((resolve) => { release = resolve; });
  h.setDeliver(async () => { await gate; return { status: 'stored-local' }; });
  h.addReview(A, 'r-concurrent', T0);
  const first = h.service.view(A); const second = h.service.view(A);
  setTimeout(() => release(), 20);
  const [v1, v2] = await Promise.all([first, second]);
  assert.equal(h.deliverCalls, 1); assert.equal(v1.reminders.length, 1); assert.equal(v2.reminders.length, 1);
  assert.equal(v2.events.filter((event) => event.outcome === 'stored-local').length, 1);

  const u = await fakeFixture(t);
  await enable(u.service, A, makePolicy(A, { mergeSameBatch: false }));
  u.setDeliver(() => ({ status: 'unknown', reason: 'receipt-timeout' }));
  u.addReview(A, 'r-unknown', T0);
  let unknown = await u.service.view(A);
  assert.equal(unknown.reminders.length, 0); assert.equal(unknown.pendingCount, 1); assert.equal(unknown.usage.dailyCount, 1);
  assert.ok(unknown.events.some((event) => event.outcome === 'unknown'));
  assert.equal(unknown.events.some((event) => event.outcome === 'delivered' || event.outcome === 'stored-local'), false, 'unknown must never be reported as delivered');
  assert.equal(u.deliverCalls, 1);
  unknown = await u.service.view(A); assert.equal(u.deliverCalls, 1); assert.equal(unknown.pendingCount, 1);
  unknown = await u.reopen().view(A); assert.equal(u.deliverCalls, 1); assert.equal(unknown.pendingCount, 1); assert.equal(unknown.reminders.length, 0);

  const p = await fakeFixture(t);
  await enable(p.service, A, makePolicy(A, { mergeSameBatch: false }));
  p.addReview(A, 'r-commit-fail', T0);
  const restore = failRenameTarget(targetStatePath(p), (calls) => calls === 2);
  let failed;
  try { failed = await p.service.view(A); } finally { restore(); }
  assert.equal(failed.reminders.length, 0);
  assert.equal(failed.pendingCount, 1, 'the already-written reservation is visible as pending');
  assert.equal(failed.deliveryError?.code, 'g-persist-failed');
  assert.equal(p.deliverCalls, 1);
  const afterCrash = await p.reopen().view(A);
  assert.equal(afterCrash.pendingCount, 1); assert.equal(afterCrash.reminders.length, 0); assert.equal(p.deliverCalls, 1);
  assert.ok(afterCrash.events.some((event) => event.outcome === 'unknown' || event.reason === 'duplicate'));

  const s = await fakeFixture(t);
  await enable(s.service, A, makePolicy(A, { mergeSameBatch: false }));
  s.addReview(A, 'r-reserve-fail', T0);
  const restoreFirst = failRenameTarget(targetStatePath(s), (calls) => calls === 1);
  let firstFail;
  try { firstFail = await s.service.view(A); } finally { restoreFirst(); }
  assert.equal(firstFail.reminders.length, 0); assert.equal(firstFail.deliveryError?.code, 'g-persist-failed'); assert.equal(s.deliverCalls, 0);
  const retry = await s.service.view(A); assert.equal(retry.reminders.length, 1); assert.equal(s.deliverCalls, 1);
});

test('G review R1: only paused may resume; stopped needs fresh preview; a disposed queued view cannot overwrite a new stop', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { mergeSameBatch: false }));
  h.addReview(A, 'r-review-r1', T0);
  assert.equal((await h.service.view(A)).reminders.length, 1);
  await h.service.pause(A, { confirm: true });
  await h.service.stop(A, { confirm: true });
  const stoppedView = await h.reopen().view(A);
  assert.equal(stoppedView.phase, 'stopped');
  assert.equal(stoppedView.reminders.length, 0);
  const staleResume = await h.service.resume(A, { confirm: true });
  assert.equal(staleResume.ok, false);
  assert.equal(staleResume.code, 'g-preview-required');
  assert.equal((await h.service.view(A)).phase, 'stopped');

  h.setNow(T0 + 1000);
  await enable(h.service, A, makePolicy(A, { mergeSameBatch: false, includeExistingTimedReviews: false }));
  const reauthorized = await h.service.view(A);
  assert.equal(reauthorized.phase, 'active');
  const pausedAgain = await h.service.pause(A, { confirm: true, expectedVersion: reauthorized.authorization.version });
  assert.equal(pausedAgain.ok, true);
  const active = await h.service.resume(A, { confirm: true, expectedVersion: pausedAgain.authorization.version });
  assert.equal(active.ok, true);
  const stale = await h.service.resume(A, { confirm: true, expectedVersion: pausedAgain.authorization.version });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'g-authorization-changed');
  assert.equal((await h.service.view(A)).authorization.version, active.authorization.version);

  const l = await fakeFixture(t);
  await enable(l.service, A, makePolicy(A, { mergeSameBatch: false }));
  l.addReview(A, 'r-disposed-race', T0);
  const old = l.service;
  const pending = old.view(A);
  old.dispose();
  const fresh = l.reopen();
  const stopped = await fresh.stop(A, { confirm: true });
  assert.equal(stopped.ok, true);
  assert.equal(stopped.phase, 'stopped');
  const oldResult = await pending;
  assert.equal(oldResult.ok, false);
  assert.equal(oldResult.code, 'g-instance-disposed');
  const final = await l.reopen().view(A);
  assert.equal(final.phase, 'stopped');
  assert.equal(final.reminders.length, 0, 'a disposed instance must not recreate a reminder');
});

test('G review R2: time is re-read after the async source check; quiet and expiry crossings do not write, and a delayed event retries once', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-r2-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let time = T0;
  let calls = 0;
  let arm = false;
  const reviews = [{ id: 'r-quiet-cross', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }];
  const options = {
    statePath: path.join(dir, 'quiet.json'), now: () => time,
    listTimedReviewEvents: () => { if (arm) calls += 1; if (arm && calls === 2) time = T0 + 60000; return { ok: true, reviews }; },
  };
  const quiet = createGProactiveService(options);
  await enable(quiet, A, makePolicy(A, { quiet: { mode: 'absolute', windows: [{ start: '12:01', end: '15:00' }] } }));
  arm = true; calls = 0;
  let view = await quiet.view(A);
  assert.equal(view.reminders.length, 0, 'quiet crossing after the second source read must not write');
  assert.equal(view.usage.dailyCount, 0, 'a released reservation must not consume the quota');
  assert.ok(view.events.some((event) => event.decision === 'wait' && event.reason === 'quiet-absolute'));
  assert.equal(calls, 2);
  arm = false;
  time = T0 + 3 * 3600000 + 60000;
  view = await quiet.view(A);
  assert.equal(view.reminders.length, 1, 'the same event must still be deliverable after quiet ends');
  assert.equal(view.usage.dailyCount, 1);
  view = await createGProactiveService(options).view(A);
  assert.equal(view.reminders.length, 1, 'the delayed retry must deliver exactly once');

  let expiryTime = T0; let expiryCalls = 0; let expiryArm = false;
  const expiryOptions = {
    statePath: path.join(dir, 'expiry.json'), now: () => expiryTime,
    listTimedReviewEvents: () => {
      if (expiryArm) expiryCalls += 1;
      if (expiryArm && expiryCalls === 2) expiryTime = T0 + 86400000 + 1;
      return { ok: true, reviews: [{ id: 'r-expire-cross', dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }] };
    },
  };
  const expiry = createGProactiveService(expiryOptions);
  await enable(expiry, A, makePolicy(A, { dueWindowMinutes: 1440 }));
  expiryArm = true; expiryCalls = 0;
  view = await expiry.view(A);
  assert.equal(view.reminders.length, 0, 'expiry crossing after the second source read must not write');
  assert.ok(view.events.some((event) => event.reason === 'expired' && event.outcome === 'expired'));
  assert.equal(view.usage.dailyCount, 0);
});

test('G review R3: a drop is a durable per-event terminal decision across refresh/restart; delay remains retryable; F keeps its appointment', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { limits: { minIntervalMs: 60000 }, defer: 'drop' }));
  h.addReview(A, 'drop-a', T0); h.addReview(A, 'drop-b', T0);
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.ok(view.events.some((event) => event.decision === 'drop' && event.reason === 'min-interval'));
  const raw = JSON.parse(fs.readFileSync(h.statePath, 'utf8'));
  assert.ok(raw.terminalDecisions.some((item) => item.eventId === 'drop-b' && item.reason === 'min-interval'));
  h.setNow(T0 + 61000);
  view = await h.reopen().view(A);
  assert.equal(view.reminders.length, 1, 'a dropped min-interval event must not be delivered after restart');

  const d = await fakeFixture(t);
  await enable(d.service, A, makePolicy(A, { limits: { minIntervalMs: 60000 }, defer: 'delay' }));
  d.addReview(A, 'delay-a', T0); d.addReview(A, 'delay-b', T0);
  view = await d.service.view(A); assert.equal(view.reminders.length, 1);
  d.setNow(T0 + 61000);
  view = await d.reopen().view(A); assert.equal(view.reminders.length, 2, 'delay must still retry after the interval');

  const q = await fakeFixture(t);
  await enable(q.service, A, makePolicy(A, { defer: 'drop', quiet: { mode: 'absolute', windows: [{ start: '11:00', end: '12:01' }] } }));
  q.addReview(A, 'drop-quiet', T0);
  view = await q.service.view(A);
  assert.equal(view.reminders.length, 0);
  assert.ok(view.events.some((event) => event.decision === 'drop' && event.reason === 'quiet-absolute'));
  q.setNow(T0 + 61000);
  view = await q.reopen().view(A);
  assert.equal(view.reminders.length, 0, 'a dropped quiet event must not be delivered after quiet ends');

  for (const [name, limits, blockedId, afterReset] of [
    ['daily', { daily: 1 }, 'drop-daily', T0 + 24 * 3600000],
    ['weekly', { weekly: 1 }, 'drop-weekly', T0 + 8 * 24 * 3600000],
  ]) {
    const cap = await fakeFixture(t);
    await enable(cap.service, A, makePolicy(A, { limits, defer: 'drop' }));
    cap.addReview(A, `${name}-first`, T0);
    view = await cap.service.view(A); assert.equal(view.reminders.length, 1);
    cap.addReview(A, blockedId, T0 + 1000); cap.setNow(T0 + 1000);
    view = await cap.service.view(A); assert.equal(view.reminders.length, 1);
    assert.ok(view.events.some((event) => event.decision === 'drop' && event.reason === `${name}-limit`));
    cap.setNow(afterReset);
    view = await cap.reopen().view(A);
    assert.equal(view.reminders.length, 1, `a dropped ${name}-limit event must not revive after the period resets`);
  }

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-r3-f-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let fclock = T0;
  const f = createFDiaryService({ statePath: path.join(dir, 'f.json'), now: () => fclock });
  const g = createGProactiveService({ statePath: path.join(dir, 'g.json'), now: () => fclock, listTimedReviewEvents: (scope) => f.timedReviewEvents(scope) });
  await enable(g, A, makePolicy(A, { defer: 'drop', limits: { minIntervalMs: 60000 } }));
  for (const due of [T0 + 3600000, T0 + 3600000]) {
    const p = await f.previewAction('schedule-review', { ...A, dueAtUtcMs: due }); assert.equal(p.ok, true, JSON.stringify(p));
    const a = await f.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }); assert.equal(a.ok, true);
  }
  fclock = T0 + 3600000;
  await g.view(A);
  fclock = T0 + 3600000 + 61000;
  await g.view(A);
  assert.equal((await f.view(A)).timedReviews.length, 2, 'G drop must not cancel the user F appointments');
});

test('G review R4: stop-pending view carries restart protection true/false; double write failure is not described as guarded', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { mergeSameBatch: false }));
  h.addReview(A, 'protect-only-state', T0);
  await h.service.view(A);
  const restoreState = failRenameTarget(targetStatePath(h), () => true);
  let once;
  try { once = await h.service.stop(A, { confirm: true }); } finally { restoreState(); }
  assert.equal(once.ok, false); assert.equal(once.restartProtected, true);
  let view = await h.service.view(A);
  assert.equal(view.phase, 'stop-pending');
  assert.equal(view.stopProtection?.restartProtected, true);
  assert.equal(view.restartProtected, true);
  view = await h.reopen().view(A);
  assert.equal(view.stopProtection?.restartProtected, true);

  const d = await fakeFixture(t);
  await enable(d.service, A, makePolicy(A, { mergeSameBatch: false }));
  d.addReview(A, 'protect-both-fail', T0);
  await d.service.view(A);
  const origRename = fs.renameSync; const origWrite = fs.writeFileSync;
  fs.renameSync = function (from, to) { if (path.resolve(String(to)) === targetStatePath(d)) throw new Error('state write fail'); return origRename.apply(this, arguments); };
  fs.writeFileSync = function (file, ...args) { if (String(file).endsWith('g-proactive.json.stop-intent.json')) throw new Error('guard write fail'); return origWrite.call(this, file, ...args); };
  let twice;
  try { twice = await d.service.stop(A, { confirm: true }); } finally { fs.renameSync = origRename; fs.writeFileSync = origWrite; }
  assert.equal(twice.ok, false); assert.equal(twice.restartProtected, false);
  view = await d.service.view(A);
  assert.equal(view.phase, 'stop-pending');
  assert.equal(view.stopProtection?.restartProtected, false);
  assert.equal(view.restartProtected, false);
  view = await d.reopen().view(A);
  assert.equal(view.phase, 'active');
  assert.equal(view.reminders.length, 1, 'without either write the in-memory block is lost after restart');
});

test('G review R1b: disposing an instance while awaiting the F source or the channel cannot overwrite a new stop', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-r1-pending-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  for (const phase of ['source', 'channel']) {
    const statePath = path.join(dir, `${phase}.json`);
    let waitMode = false; let startedResolve; let release;
    const started = new Promise((resolve) => { startedResolve = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    const options = {
      statePath, now: () => T0,
      listTimedReviewEvents: async () => {
        if (waitMode && phase === 'source') { startedResolve(); await gate; }
        return { ok: true, reviews: [{ id: `r-inflight-${phase}`, dueAtUtcMs: T0, createdAtUtcMs: T0 - 1000 }] };
      },
      deliverLocal: async () => {
        if (waitMode && phase === 'channel') { startedResolve(); await gate; }
        return { status: 'stored-local' };
      },
    };
    const old = createGProactiveService(options);
    await enable(old, A, makePolicy(A, { mergeSameBatch: false }));
    waitMode = true;
    const pending = old.view(A);
    await started;
    old.dispose();
    const fresh = createGProactiveService(options);
    const stopped = await fresh.stop(A, { confirm: true });
    assert.equal(stopped.ok, true, JSON.stringify(stopped));
    release();
    const oldResult = await pending;
    assert.equal(oldResult.ok, false);
    const final = await createGProactiveService(options).view(A);
    assert.equal(final.phase, 'stopped', `${phase}: new stop must survive`);
    assert.equal(final.reminders.length, 0, `${phase}: disposed instance must not write a reminder`);
  }
});

test('G review R5: successful commits re-time the usage ledger across day/week and the minimum interval, with and without restart', async (t) => {
  const beforeDay = Date.parse('2026-12-26T15:59:59.900Z'); // 23:59:59.900 Asia/Shanghai
  const afterDay = beforeDay + 200; // next local day
  const day = await fakeFixture(t);
  day.setNow(beforeDay);
  await enable(day.service, A, makePolicy(A, { limits: { daily: 1 }, defer: 'delay' }));
  day.addReview(A, 'r5-day-a', beforeDay); day.addReview(A, 'r5-day-b', beforeDay);
  let firstDelivery = true;
  day.setDeliver(() => { if (firstDelivery) { firstDelivery = false; day.setNow(afterDay); } return { status: 'stored-local' }; });
  let view = await day.service.view(A);
  assert.equal(view.reminders.length, 1, 'a daily-cap commit after midnight belongs to the new day');
  assert.equal(view.usage.dailyCount, 1);
  view = await day.reopen().view(A);
  assert.equal(view.reminders.length, 1, 'the re-timed daily ledger survives restart');

  const beforeWeek = Date.parse('2026-12-27T15:59:59.900Z'); // Sunday 23:59:59.900 Asia/Shanghai
  const afterWeek = beforeWeek + 200; // Monday 00:00:00.100, new ISO week
  const week = await fakeFixture(t);
  week.setNow(beforeWeek);
  await enable(week.service, A, makePolicy(A, { limits: { weekly: 1 }, defer: 'delay' }));
  week.addReview(A, 'r5-week-a', beforeWeek); week.addReview(A, 'r5-week-b', beforeWeek);
  firstDelivery = true;
  week.setDeliver(() => { if (firstDelivery) { firstDelivery = false; week.setNow(afterWeek); } return { status: 'stored-local' }; });
  view = await week.service.view(A);
  assert.equal(view.reminders.length, 1, 'a weekly-cap commit after the week boundary belongs to the new week');
  assert.equal(view.usage.weeklyCount, 1);
  view = await week.reopen().view(A);
  assert.equal(view.reminders.length, 1, 'the re-timed weekly ledger survives restart');

  const interval = await fakeFixture(t);
  interval.setNow(T0);
  await enable(interval.service, A, makePolicy(A, { limits: { minIntervalMs: 60000 }, defer: 'delay' }));
  interval.addReview(A, 'r5-min-a', T0);
  let setCommitTime = true;
  interval.setDeliver(() => { if (setCommitTime) { setCommitTime = false; interval.setNow(T0 + 2); } return { status: 'stored-local' }; });
  view = await interval.service.view(A);
  assert.equal(view.reminders.length, 1);
  assert.equal(view.usage.lastDeliveredAtUtcMs, T0 + 2, 'the usage ledger records the commit time, not the reservation time');
  interval.addReview(A, 'r5-min-b', T0);
  interval.setNow(T0 + 2 + 59998); // 59.998s after the actual commit, 60.000s after reservation
  view = await interval.service.view(A);
  assert.equal(view.reminders.length, 1, 'do not deliver 59.998s after the actual commit');
  view = await interval.reopen().view(A);
  assert.equal(view.reminders.length, 1, 'the corrected minimum-interval guard survives restart');
  interval.setNow(T0 + 2 + 60000);
  view = await interval.reopen().view(A);
  assert.equal(view.reminders.length, 2, 'at 60s after the actual commit the next event may deliver');
});

test('4.10 autonomous-share commit guard stops a late delivery after G awaits and leaves no reminder', async (t) => {
  const h = await fakeFixture(t);
  await enable(h.service, A, makePolicy(A, { includeExistingTimedReviews: false }));
  const candidate = (eventId) => ({
    id: `gcand_${eventId}`, eventId, kind: 'learning-share', title: 'J 学习：摄影', summary: '查阅了 1 处来源',
    sourceIds: ['src-guard'], createdAtUtcMs: T0, expiresAtUtcMs: T0 + 3600000, dueAtUtcMs: T0,
  });
  let gateCalls = 0;
  const blockedLate = await h.service.submitShareCandidate(A, candidate('late-guard'), {
    canCommit: () => { gateCalls += 1; return gateCalls === 1 ? { ok: true } : { ok: false, reason: 'life-permission-revoked' }; },
  });
  assert.equal(blockedLate.ok, true);
  assert.equal(blockedLate.delivered, false);
  assert.equal(gateCalls >= 2, true, 'the guard is checked again after the awaited delivery context');
  assert.equal(h.deliverCalls, 0, 'delivery is not attempted after revocation');
  let view = await h.service.view(A);
  assert.equal(view.reminders.length, 0);
  const allowed = await h.service.submitShareCandidate(A, candidate('allowed-guard'), { canCommit: () => ({ ok: true }) });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.delivered, true, JSON.stringify(allowed));
  assert.equal(h.deliverCalls, 1);
  view = await h.service.view(A);
  assert.equal(view.reminders.length, 1);
});
