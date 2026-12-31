import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createGProactiveService, gScopeKey } from '../src/host/g-proactive-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createGContactService } from '../src/host/g-contact-service.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';
import { LIFE_DEFAULT_SLEEP_INTERVAL_MS } from '../src/core/autonomous-life.js';

const T0 = Date.parse('2026-12-26T04:00:00Z'); // 12:00 Asia/Shanghai
const SCOPE = { workspaceId: 'ws-1', sessionId: 'sess-1', contextAudience: 'owner' };

async function withDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa419-glife-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

function gDraft(scope, overrides = {}) {
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: null, weekly: null, minIntervalMs: 0 },
    paceMode: 'fixed', defer: 'delay', dueWindowMinutes: 1440,
    includeExistingTimedReviews: true, mergeSameBatch: false,
    ...overrides,
  };
}

async function gEnable(service, scope, draft) {
  const preview = await service.previewPolicy(scope, { policy: draft });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

function lifeDraft(scope, changes = {}) {
  return {
    mode: 'custom',
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    activities: { learning: false, review: false, diaryDraft: false, share: false, dream: false },
    context: { agentMood: false, memorySummary: false, personaSummary: false },
    dailyActivityLimit: 2, minIntervalMs: 0, timeZone: 'Asia/Shanghai',
    schedule: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' },
    sleep: { during: 'stop', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
    ...changes,
  };
}

function fakeContactRegistry(counter) {
  return {
    async describe(name) {
      return { ok: true, available: true, name, semantics: ['local', 'stored-local'], cost: null, limitations: [] };
    },
    async describeAll() { return [{ name: 'local-reminder-center', available: true }]; },
    async send(name, request) {
      counter.sends += 1;
      return { status: 'stored-local', channel: name, messageId: `m-${counter.sends}` };
    },
    async readback() { return { ok: false, code: 'readback-unavailable' }; },
    async cancel() { return { ok: false, code: 'cancel-unavailable' }; },
  };
}

function contactPolicy(scope, overrides = {}) {
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    sources: { greeting: true },
    templates: [{ id: 't1', text: '早安。' }],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 5, weekly: 10, minIntervalMs: 0 },
    model: { enabled: false },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// G proactive: policy owner, conflict, legacy, budget, dedupe, F→G reviews
// ---------------------------------------------------------------------------

test('PA419 R1-04 G: policy stores the verified fish, reauthorizes only the same fish, and rejects overwriting another fish', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'g.json');
    let clock = T0;
    let binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const queries = [];
    const reviews = [{ id: 'rev-a', dueAtUtcMs: T0, createdAtUtcMs: T0 }];
    let deliverCalls = 0;
    const listTimedReviewEvents = async (scope) => {
      queries.push(scope);
      return { ok: true, blocked: false, reviews: reviews.map((item) => ({ ...item })) };
    };
    const opts = {
      statePath, now: () => clock, listTimedReviewEvents,
      deliverLocal: async () => { deliverCalls += 1; return { status: 'stored-local' }; },
      resolveOwner: async () => binding,
    };
    const service = createGProactiveService(opts);
    await gEnable(service, SCOPE, gDraft(SCOPE, { limits: { daily: 1, weekly: null, minIntervalMs: 0 } }));
    const key = gScopeKey(SCOPE);
    let stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.schemaVersion, 2, 'owner-aware G state engages the downgrade barrier');
    assert.equal(stored.policies[key].owner.ownerId, 'fish_aaaaaaaaaaaaaaaa');
    assert.equal(stored.policies[key].owner.channelRevision, 1);

    const viewA = await service.view(SCOPE);
    assert.equal(viewA.ok, true, JSON.stringify(viewA));
    assert.equal(viewA.phase, 'active');
    assert.equal(deliverCalls, 1);
    assert.equal(viewA.reminders.length, 1);
    assert.ok(queries.every((query) => query.ownerId === 'fish_aaaaaaaaaaaaaaaa'), 'F query carries the trusted fish owner');
    assert.equal(viewA.reminders[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');
    assert.equal('body' in viewA.reminders[0], false, 'a timed-review reminder carries no diary body');
    stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.reservations[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');
    assert.ok(stored.reservations[0].dedupeKey.includes(':fish_aaaaaaaaaaaaaaaa:'), 'dedupe key includes the fish owner');

    // Same fish may reauthorize; the daily ceiling is user-level and is not reset.
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 2, workspaceId: SCOPE.workspaceId };
    reviews.push({ id: 'rev-a2', dueAtUtcMs: T0, createdAtUtcMs: T0 });
    await gEnable(service, SCOPE, gDraft(SCOPE, { limits: { daily: 1, weekly: null, minIntervalMs: 0 } }));
    const stillCapped = await service.view(SCOPE);
    assert.equal(stillCapped.ok, true, JSON.stringify(stillCapped));
    assert.equal(deliverCalls, 1, 'a second fish-owner reauthorization does not multiply the daily ceiling');
    stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.usage[key].length, 1, 'usage stays keyed by the channel scope, not per fish');

    // Rebind to another fish: old policy does not execute, nothing new is delivered.
    binding = { ok: true, individualId: 'fish_bbbbbbbbbbbbbbbb', channelRevision: 2, workspaceId: SCOPE.workspaceId };
    const viewB = await service.view(SCOPE);
    assert.equal(viewB.phase, 'g-owner-changed');
    assert.equal(viewB.reminders.length, 0, 'the new fish never sees the old fish reminders');
    assert.equal(viewB.events.length, 0);
    assert.equal(deliverCalls, 1);
    const conflict = await service.previewPolicy(SCOPE, { policy: gDraft(SCOPE) });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'g-owner-policy-conflict');
    stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.policies[key].owner.ownerId, 'fish_aaaaaaaaaaaaaaaa', 'the other fish policy was not overwritten');

    // fish A -> fish B -> fish A with a new generation: the old authorization is still invalid.
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 3, workspaceId: SCOPE.workspaceId };
    const viewBack = await service.view(SCOPE);
    assert.equal(viewBack.phase, 'g-owner-changed');
    assert.equal(viewBack.reminders.length, 0);
    assert.equal(deliverCalls, 1);

    // Unbound channel: nothing executes either.
    binding = { ok: false, code: 'channel-not-bound' };
    const viewUnbound = await service.view(SCOPE);
    assert.equal(viewUnbound.reminders.length, 0);
    assert.equal(deliverCalls, 1);
    assert.equal(viewUnbound.phase, 'channel-not-bound');
  });
});

test('PA419 R1-04 G: a legacy ownerless policy is retained, does not execute, and requires fresh reauthorization', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'g.json');
    let clock = T0;
    const reviews = [];
    const listTimedReviewEvents = async () => ({ ok: true, blocked: false, reviews: reviews.map((item) => ({ ...item })) });
    const legacy = createGProactiveService({ statePath, now: () => clock, listTimedReviewEvents });
    await gEnable(legacy, SCOPE, gDraft(SCOPE, { includeExistingTimedReviews: false }));
    legacy.dispose?.();
    const raw = fs.readFileSync(statePath, 'utf8');
    assert.equal(JSON.parse(raw).policies[gScopeKey(SCOPE)].owner, undefined, 'legacy policy has no owner');

    let deliverCalls = 0;
    const binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    reviews.push({ id: 'rev-after', dueAtUtcMs: T0, createdAtUtcMs: T0 });
    const upgraded = createGProactiveService({
      statePath, now: () => clock, listTimedReviewEvents,
      deliverLocal: async () => { deliverCalls += 1; return { status: 'stored-local' }; },
      resolveOwner: async () => binding,
    });
    const blockedView = await upgraded.view(SCOPE);
    assert.equal(blockedView.ok, true, JSON.stringify(blockedView));
    assert.equal(blockedView.phase, 'g-owner-authorization-required');
    assert.equal(blockedView.reminders.length, 0);
    assert.equal(deliverCalls, 0, 'an ownerless activation never fires after owner enforcement');
    const kept = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.ok(kept.policies[gScopeKey(SCOPE)], 'legacy policy remains for review/reauthorization');

    // Explicit reauthorization by the verified fish overwrites the ownerless policy.
    await gEnable(upgraded, SCOPE, gDraft(SCOPE, { includeExistingTimedReviews: true }));
    const view = await upgraded.view(SCOPE);
    assert.equal(view.phase, 'active');
    assert.equal(deliverCalls, 1);
    assert.equal(view.reminders.length, 1);
    assert.equal(view.reminders[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');
  });
});

test('PA419 R1-05 G with real F: timed review query carries ownerId and only that fish review becomes one body-free reminder', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'g.json');
    const fPath = path.join(dir, 'f.json');
    let clock = T0;
    const binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const f = createFDiaryService({ statePath: fPath, now: () => clock, ownerIsolation: true });
    const schedule = (ownerId, id, dueAtUtcMs) => {
      const preview = f.previewAction('schedule-review', {
        workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, contextAudience: 'owner',
        ownerId, dueAtUtcMs,
      });
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const applied = f.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
      assert.equal(applied.ok, true, JSON.stringify(applied));
      return applied.timedReview.id;
    };
    const reviewA = schedule('fish_aaaaaaaaaaaaaaaa', 'a', T0 + 1000);
    const reviewB = schedule('fish_bbbbbbbbbbbbbbbb', 'b', T0 + 1000);
    // A legacy, unattributed review exists too; it must never be claimed by a fish.
    const legacyPreview = f.previewAction('schedule-review', {
      workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, contextAudience: 'owner', dueAtUtcMs: T0 + 1000,
    });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.equal(f.applyPreview({ previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true }).ok, true);

    const queries = [];
    const listTimedReviewEvents = (scope) => { queries.push(scope); return f.timedReviewEvents(scope); };
    let deliverCalls = 0;
    const g = createGProactiveService({
      statePath, now: () => clock, listTimedReviewEvents,
      deliverLocal: async () => { deliverCalls += 1; return { status: 'stored-local' }; },
      resolveOwner: async () => binding,
    });
    // includeExistingTimedReviews=false: only reviews created after authorization count.
    await gEnable(g, SCOPE, gDraft(SCOPE, { includeExistingTimedReviews: false }));
    clock = T0 + 2000;
    const view = await g.view(SCOPE);
    assert.equal(view.ok, true, JSON.stringify(view));
    assert.ok(queries.length > 0);
    assert.ok(queries.every((query) => query.ownerId === 'fish_aaaaaaaaaaaaaaaa'), 'the F query receives the policy fish ownerId');
    assert.ok(queries.every((query) => query.ownerReview !== true), 'never fetch a fish review with management/ownerReview scope');
    assert.equal(deliverCalls, 1, 'fish A gets exactly one reminder');
    assert.equal(view.reminders.length, 1);
    assert.equal(view.reminders[0].sourceRefs[0].id, reviewA);
    assert.notEqual(view.reminders[0].sourceRefs[0].id, reviewB, "fish B's review is not visible to fish A");
    assert.equal('body' in view.reminders[0], false);
    assert.equal('content' in view.reminders[0], false);
    const stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.reservations[0].eventId, reviewA);
    assert.ok(stored.reservations[0].dedupeKey.includes(':fish_aaaaaaaaaaaaaaaa:'));

    // Repeated refresh does not replay the same review.
    const again = await g.view(SCOPE);
    assert.equal(again.reminders.length, 1);
    assert.equal(deliverCalls, 1);

    // Cancelling fish A's review invalidates only fish A's reminder.
    const cancelled = f.cancelTimedReview({
      workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, contextAudience: 'owner',
      ownerId: 'fish_aaaaaaaaaaaaaaaa', confirm: true,
    });
    assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
    assert.equal(cancelled.removedCount, 1, 'only fish A review was cancelled');
    const afterCancel = await g.view(SCOPE);
    assert.equal(afterCancel.reminders.length, 0, 'the stored reminder is invalidated when its source disappears');
    assert.equal(deliverCalls, 1);

    // Fish B's review is still in F, untouched by fish A actions.
    assert.equal(f.timedReviewEvents({ ...SCOPE, ownerId: 'fish_bbbbbbbbbbbbbbbb' }).reviews.length, 1);
  });
});

// ---------------------------------------------------------------------------
// G-contact: policy owner, candidate/queue isolation, conflict, B/H source owner
// ---------------------------------------------------------------------------

test('PA419 R1-04 G-contact: owner policy, candidate/dedupe isolation, conflict and legacy reauthorization', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'gc.json');
    let clock = T0;
    const counter = { sends: 0 };
    let binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const baseOptions = {
      statePath, now: () => clock, channelRegistry: fakeContactRegistry(counter),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
      resolveOwner: async () => binding,
    };
    const service = createGContactService(baseOptions);
    const preview = await service.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await service.applyPolicyPreview({
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(raw.schemaVersion, 2, 'owner-aware G-contact state engages the downgrade barrier');
    assert.equal(raw.policies[service.scopeKeyFor(SCOPE)].owner.ownerId, 'fish_aaaaaaaaaaaaaaaa');

    const first = await service.runOpportunity(SCOPE, { opportunityId: 'opp-1', source: 'greeting', trigger: 'test' });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.outcome, 'contact-stored-local');
    assert.equal(counter.sends, 1);
    const stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.candidates[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');
    assert.ok(stored.candidates[0].dedupeKey.includes('|fish_aaaaaaaaaaaaaaaa|'), 'candidate dedupe key includes the fish owner');
    assert.ok(stored.decisions.every((entry) => entry.ownerId === 'fish_aaaaaaaaaaaaaaaa'));
    assert.equal(stored.localReminders[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');

    // Repeating the same opportunity never replays.
    const duplicate = await service.runOpportunity(SCOPE, { opportunityId: 'opp-1', source: 'greeting', trigger: 'test' });
    assert.equal(duplicate.outcome, 'duplicate');
    assert.equal(counter.sends, 1);

    // Rebind to fish B: status/view hide fish A records; run is blocked.
    binding = { ok: true, individualId: 'fish_bbbbbbbbbbbbbbbb', channelRevision: 2, workspaceId: SCOPE.workspaceId };
    const statusB = await service.status(SCOPE);
    assert.equal(statusB.ok, true, JSON.stringify(statusB));
    assert.equal(statusB.phase, 'g-contact-owner-changed');
    assert.equal(statusB.counts.total, 0);
    const viewB = await service.view(SCOPE);
    assert.deepEqual(viewB.candidates, []);
    assert.deepEqual(viewB.localReminders, []);
    const blocked = await service.runOpportunity(SCOPE, { opportunityId: 'opp-2', source: 'greeting' });
    assert.equal(blocked.ok, true);
    assert.equal(blocked.outcome, 'contact-blocked');
    assert.equal(blocked.reasonCode, 'g-contact-owner-changed');
    assert.equal(counter.sends, 1);
    const conflict = await service.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'g-contact-owner-policy-conflict');

    // fish A -> fish B -> fish A with a new generation: old authorization still invalid.
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 3, workspaceId: SCOPE.workspaceId };
    const statusBack = await service.status(SCOPE);
    assert.equal(statusBack.phase, 'g-contact-owner-changed');
    const blockedBack = await service.runOpportunity(SCOPE, { opportunityId: 'opp-3', source: 'greeting' });
    assert.equal(blockedBack.outcome, 'contact-blocked');
    assert.equal(counter.sends, 1);

    // Legacy ownerless policy: retained but blocked, reauthorization by the fish allowed.
    service.dispose();
    const legacyPath = path.join(dir, 'gc-legacy.json');
    const legacy = createGContactService({
      statePath: legacyPath, now: () => clock, channelRegistry: fakeContactRegistry({ sends: 0 }),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
    });
    const legacyPreview = await legacy.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.equal((await legacy.applyPolicyPreview({
      previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true,
    })).ok, true);
    legacy.dispose();
    const legacyStored = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
    assert.equal(legacyStored.policies[legacy.scopeKeyFor(SCOPE)].owner, undefined);

    const counter2 = { sends: 0 };
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const upgraded = createGContactService({
      statePath: legacyPath, now: () => clock, channelRegistry: fakeContactRegistry(counter2),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
      resolveOwner: async () => binding,
    });
    const legacyStatus = await upgraded.status(SCOPE);
    assert.equal(legacyStatus.phase, 'g-contact-owner-authorization-required');
    assert.equal(legacyStatus.counts.total, 0);
    const legacyBlocked = await upgraded.runOpportunity(SCOPE, { opportunityId: 'opp-legacy', source: 'greeting' });
    assert.equal(legacyBlocked.outcome, 'contact-blocked');
    assert.equal(counter2.sends, 0);
    const reauth = await upgraded.previewPolicy(SCOPE, { policy: contactPolicy(SCOPE) });
    assert.equal(reauth.ok, true, JSON.stringify(reauth));
    const reauthApplied = await upgraded.applyPolicyPreview({
      previewId: reauth.previewId, confirmationToken: reauth.confirmationToken, confirm: true,
    });
    assert.equal(reauthApplied.ok, true, JSON.stringify(reauthApplied));
    const afterReauth = await upgraded.runOpportunity(SCOPE, { opportunityId: 'opp-after', source: 'greeting' });
    assert.equal(afterReauth.outcome, 'contact-stored-local');
    assert.equal(counter2.sends, 1);
  });
});

test('PA419 R1-04 G-contact: source adapters receive the verified fish ownerId in scope (B/H/J contract)', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'gc.json');
    const counter = { sends: 0 };
    let seenScope = null;
    const binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const service = createGContactService({
      statePath, now: () => T0, channelRegistry: fakeContactRegistry(counter),
      verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
      resolveOwner: async () => binding,
      sourceAdapters: {
        'b-simulated-dream': {
          async preview({ scope }) {
            seenScope = scope;
            return {
              ok: true, content: '梦的内容。', contentSource: 'source-content', contentLabel: 'b-dream',
              sourceRef: { kind: 'sleep-dream', id: 'dream-1', revision: 1 }, sourceVersion: 'v1',
              kind: 'dream-share', category: 'b-simulated-dream',
            };
          },
          async verify() { return { ok: true, status: 'valid', sourceVersion: 'v1' }; },
          async reject() { return { ok: true }; },
        },
      },
    });
    const preview = await service.previewPolicy(SCOPE, {
      policy: {
        workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, contextAudience: SCOPE.contextAudience,
        channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
        sources: { bDreams: true }, templates: [], quiet: { mode: 'none', windows: [], exceptions: [] },
        limits: { daily: 5, weekly: 10, minIntervalMs: 0 }, model: { enabled: false },
      },
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal((await service.applyPolicyPreview({
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    })).ok, true);
    const result = await service.runOpportunity(SCOPE, {
      opportunityId: 'opp-b', source: 'b-simulated-dream', sourceRef: { dreamId: 'dream-1' },
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.outcome, 'contact-stored-local');
    assert.ok(seenScope, 'the source adapter was consulted');
    assert.equal(seenScope.ownerId, 'fish_aaaaaaaaaaaaaaaa', 'B source reads receive the verified fish ownerId');
    assert.equal(counter.sends, 1);
  });
});

// ---------------------------------------------------------------------------
// Autonomous life: owner policy, heartbeat owner, candidate/queue isolation
// ---------------------------------------------------------------------------

test('PA419 R1-04 life: policy owner is stored, one policy only, heartbeat owner required and legacy ownerless blocked', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'life.json');
    let clock = T0;
    let binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const make = () => createAutonomousLifeService({
      statePath, now: () => clock, resolveOwner: async () => binding,
      getRoutine: async () => ({ config: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' } }),
    });
    let service = make();
    const scopeA = { ...SCOPE, ownerId: 'fish_aaaaaaaaaaaaaaaa' };
    const preview = await service.previewPolicy(scopeA, { policy: lifeDraft(scopeA) });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await service.applyPolicyPreview(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(raw.schemaVersion, 2, 'owner-aware life state engages the downgrade barrier');
    assert.equal(raw.policy.owner.ownerId, 'fish_aaaaaaaaaaaaaaaa');

    const viewA = service.viewState(scopeA);
    assert.equal(viewA.ok, true, JSON.stringify(viewA));
    assert.equal(viewA.phase, 'active');
    // Same fish may reauthorize (single-policy update), a different fish may not.
    binding = { ok: true, individualId: 'fish_bbbbbbbbbbbbbbbb', channelRevision: 2, workspaceId: SCOPE.workspaceId };
    const scopeB = { ...SCOPE, ownerId: 'fish_bbbbbbbbbbbbbbbb' };
    const conflict = await service.previewPolicy(scopeB, { policy: lifeDraft(scopeB) });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.code, 'life-owner-policy-conflict');
    const viewB = service.viewState(scopeB);
    assert.equal(viewB.applicable, false, 'fish B never inherits fish A life state');
    assert.deepEqual(viewB.recent, []);
    // Missing activation owner blocks the fan-out.
    const noOwnerEvent = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock, decisions: [{ callbackId: 'cb-noowner' }],
    });
    assert.equal(noOwnerEvent.handled, true);
    assert.equal(noOwnerEvent.reason, 'life-owner-required', 'a beat without a verified activation owner cannot run life');
    const wrongOwnerEvent = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_bbbbbbbbbbbbbbbb', channelRevision: 2 }, decisions: [{ callbackId: 'cb-b' }],
    });
    assert.equal(wrongOwnerEvent.reason, 'life-owner-changed', 'a beat carrying fish B cannot run fish A life policy');
    // Fish A heartbeat with the verified owner runs exactly once.
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const beat = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-1' }],
    });
    assert.equal(beat.ok, true, JSON.stringify(beat));
    assert.equal(beat.handled, true);
    assert.notEqual(beat.outcome, 'duplicate');
    const repeat = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-1' }],
    });
    assert.equal(repeat.duplicate, true, 'repeated A callbacks do not replay');
    const stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.ok(stored.ledger.length >= 1);
    assert.ok(stored.ledger.every((entry) => entry.ownerId === 'fish_aaaaaaaaaaaaaaaa'));
    // Unbound channel blocks the heartbeat.
    binding = { ok: false, code: 'channel-not-bound' };
    const unbound = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-2' }],
    });
    assert.equal(unbound.handled, true);
    assert.equal(unbound.reason, 'channel-not-bound');
    const unboundView = service.viewState(scopeA);
    assert.ok(unboundView.recent.every((entry) => entry.ownerId === 'fish_aaaaaaaaaaaaaaaa'));
    assert.ok(unboundView.recent.every((entry) => entry.acted === false), 'an unbound channel runs no life activity');
    assert.deepEqual(service.viewState(scopeB).recent, [], 'fish B still sees no fish A history');

    // Legacy ownerless life state after an upgrade with owner enforcement.
    const legacyPath = path.join(dir, 'life-legacy.json');
    const legacy = createAutonomousLifeService({ statePath: legacyPath, now: () => clock });
    const legacyScope = { ...SCOPE };
    const legacyPreview = await legacy.previewPolicy(legacyScope, { policy: lifeDraft(legacyScope) });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.equal((await legacy.applyPolicyPreview(legacyScope, {
      previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true,
    })).ok, true);
    legacy.dispose?.();
    binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const upgraded = createAutonomousLifeService({ statePath: legacyPath, now: () => clock, resolveOwner: async () => binding });
    const legacyView = upgraded.viewState(scopeA);
    assert.equal(legacyView.phase, 'life-owner-authorization-required');
    assert.equal(legacyView.ownerRequired, true);
    assert.deepEqual(legacyView.recent, []);
    const legacyBeat = await upgraded.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-legacy' }],
    });
    assert.equal(legacyBeat.reason, 'life-owner-authorization-required');
    assert.equal(legacyBeat.acted, false);
    const reauth = await upgraded.previewPolicy(scopeA, { policy: lifeDraft(scopeA) });
    assert.equal(reauth.ok, true, JSON.stringify(reauth));
    assert.equal((await upgraded.applyPolicyPreview(scopeA, {
      previewId: reauth.previewId, confirmationToken: reauth.confirmationToken, confirm: true,
    })).ok, true);
    const afterReauth = upgraded.viewState(scopeA);
    assert.equal(afterReauth.phase, 'active');
    assert.equal(afterReauth.ownerRequired, false);
    const reauthBeat = await upgraded.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-reauth' }],
    });
    assert.equal(reauthBeat.handled, true);
    assert.equal(reauthBeat.acted, false);
    assert.equal(reauthBeat.outcome, 'skipped');
  });
});

test('PA419 R1-04 life: dreams review stamps the policy ownerId for B and ownerless dreams are not claimed', async () => {
  await withDir(async (dir) => {
    const statePath = path.join(dir, 'life.json');
    let clock = Date.parse('2026-12-26T15:30:00Z'); // 23:30 Asia/Shanghai
    const binding = { ok: true, individualId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1, workspaceId: SCOPE.workspaceId };
    const service = createAutonomousLifeService({ statePath, now: () => clock, resolveOwner: async () => binding });
    const scopeA = { ...SCOPE, ownerId: 'fish_aaaaaaaaaaaaaaaa' };
    const preview = await service.previewPolicy(scopeA, {
      policy: lifeDraft(scopeA, {
        activities: { learning: false, review: false, diaryDraft: false, share: false, dream: true },
        sleep: { during: 'low-frequency', minIntervalMs: LIFE_DEFAULT_SLEEP_INTERVAL_MS },
      }),
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal((await service.applyPolicyPreview(scopeA, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    })).ok, true);
    const beat = await service.onHeartbeatOpportunity({
      sessionId: SCOPE.sessionId, atUtcMs: clock,
      activationOwner: { ownerId: 'fish_aaaaaaaaaaaaaaaa', channelRevision: 1 }, decisions: [{ callbackId: 'cb-dream' }],
    });
    assert.equal(beat.ok, true, JSON.stringify(beat));
    assert.equal(beat.kind, 'dream');
    assert.equal(beat.outcome, 'completed');
    const review = service.dreamsForReview(scopeA);
    assert.equal(review.ok, true, JSON.stringify(review));
    assert.equal(review.available, true);
    assert.equal(review.dreams.length, 1);
    assert.equal(review.dreams[0].ownerId, 'fish_aaaaaaaaaaaaaaaa', 'B loadLifeDreams receives an owner-attributed life dream');
    const stored = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(stored.dreams[0].ownerId, 'fish_aaaaaaaaaaaaaaaa');
    // The review refuses a caller without a verified fish owner.
    const unverified = service.dreamsForReview(SCOPE);
    assert.equal(unverified.available, false);
    const wrongFish = service.dreamsForReview({ ...SCOPE, ownerId: 'fish_bbbbbbbbbbbbbbbb' });
    assert.equal(wrongFish.available, false);
  });
});
