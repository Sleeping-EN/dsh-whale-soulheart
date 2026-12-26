import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createAutonomyService } from '../src/host/autonomy-service.js';

const T0 = Date.parse('2026-12-26T08:00:00.000Z');
const SCOPE_A = { workspaceId: 'ws-a', sessionId: 'session-a', contextAudience: 'owner' };
const SCOPE_B = { workspaceId: 'ws-b', sessionId: 'session-b', contextAudience: 'owner' };
function basePolicy(over = {}) {
  return {
    workspaceId: 'ws-a', sessionId: 'session-a', audience: 'owner',
    sources: { diaryReview: true, planCheck: true },
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 10000, timeoutMs: 250 },
    allowedActions: ['quiet', 'rest', 'review', 'idea', 'diary-write'],
    suggestionBounds: { minMinutes: 5, maxMinutes: 120 },
    schedule: { baseMinutes: 60, minMinutes: 20, maxMinutes: 120, randomMaxMinutes: 0, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: false },
    routine: { timeZone: 'UTC', sleepAt: '23:00', wakeAt: '07:00', overrides: [] },
    ...over,
  };
}
async function diaryFixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-p0-diary-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'f-diary.json');
  const service = createFDiaryService({ statePath, now: () => T0 });
  return { dir, statePath, service };
}
async function addDiary(service, over = {}) {
  const p = await service.previewAction('add', {
    contextAudience: 'owner', workspaceId: 'ws-a', sessionId: 'session-a', author: 'user', perspective: 'feeling',
    body: 'SYNTHETIC_A', occurredAt: '2026-12-26T07:30:00.000Z', sourceKind: 'manual', ...over,
  });
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  return a.entry;
}
async function autonomyFixture(t, extra = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-p0-autonomy-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let now = T0; const calls = [];
  const writer = async (request) => {
    if (typeof extra.writeDiaryEntry === 'function') return await extra.writeDiaryEntry(request);
    return { ok: true, entry: { id: 'fd_test_writer', revision: 1 } };
  };
  const model = typeof extra.invokeModel === 'function' ? extra.invokeModel : async () => ({ intent: 'quiet', usage: { tokens: 10, costMicros: 2 } });
  const service = createAutonomyService({
    statePath: path.join(dir, 'f-autonomy.json'), now: () => now, random: () => 0.5,
    timerTimeout: (cb, ms) => { const entry = { cb, ms, cancelled: false }; return () => { entry.cancelled = true; }; },
    buildContext: extra.buildContext ?? (async (ctx) => ({ candidates: [...new Set(ctx.candidates)].sort(), audience: ctx.audience, diary: [] })),
    invokeModel: async (ctx) => { calls.push(ctx); return await model(ctx); },
    writeDiaryEntry: writer,
  });
  return { dir, service, calls, setNow: (v) => { now = v; } };
}
async function enable(h, policy = basePolicy()) {
  const p = await h.service.previewPolicy(policy);
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = await h.service.applyPolicyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
}
function deferred() { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; }

// P0-A: workspace/session scope must gate diary reads, summaries, exports, and derived content.
test('P0-A diary reads/summary/export are scoped by workspace + session + audience; same audience in another workspace sees nothing', async (t) => {
  const h = await diaryFixture(t);
  await addDiary(h.service, { body: 'SYNTHETIC_A' });
  const a = await h.service.view(SCOPE_A);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a.entries.length, 1);
  const b = await h.service.view(SCOPE_B);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(b.entries.length, 0, 'same audience in another workspace/session must see nothing');
  const missing = await h.service.view({ contextAudience: 'owner' });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'workspace-required');
  assert.equal((await h.service.search({ ...SCOPE_B, query: 'SYNTHETIC_A' })).matches.length, 0);
  const summaryB = await h.service.summary(SCOPE_B);
  assert.equal(summaryB.ok, true, JSON.stringify(summaryB));
  assert.equal(summaryB.count, 0);
  const exportB = await h.service.exportDiary({ ...SCOPE_B, format: 'json' });
  assert.equal(exportB.ok, true, JSON.stringify(exportB));
  assert.equal(exportB.content.includes('SYNTHETIC_A'), false);
});

test('P0-A derived reflection inherits the parent scope and is invisible in another workspace/session', async (t) => {
  const h = await diaryFixture(t);
  const original = await addDiary(h.service, { body: 'PARENT_A' });
  const p = await h.service.previewAction('reflect', { ...SCOPE_A, parentId: original.id, perspective: 'inference', body: 'DERIVED_A' });
  assert.equal(p.ok, true, JSON.stringify(p));
  const applied = await h.service.applyPreview({ previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.entry.workspaceId, 'ws-a');
  assert.equal(applied.entry.sessionId, 'session-a');
  assert.equal((await h.service.view(SCOPE_A)).entries.length, 2);
  const b = await h.service.view(SCOPE_B);
  assert.equal(b.entries.length, 0);
  const crossReflect = await h.service.previewAction('reflect', { ...SCOPE_B, parentId: original.id, perspective: 'inference', body: 'X' });
  assert.equal(crossReflect.ok, false);
  const crossRevise = await h.service.previewAction('revise', { ...SCOPE_B, id: original.id, perspective: 'observation', body: 'X' });
  assert.equal(crossRevise.ok, false);
  const crossDelete = await h.service.previewAction('delete', { ...SCOPE_B, id: original.id });
  assert.equal(crossDelete.ok, false);
});

test('P0-A old records lacking a complete source scope are quarantined and never readable', async (t) => {
  const h = await diaryFixture(t);
  const at = new Date(T0).toISOString();
  await fsp.writeFile(h.statePath, JSON.stringify({ schemaVersion: 1, revision: 1, revokedAudiences: [], entries: [{
    id: 'fd_old_no_scope', kind: 'diary', author: 'user', createdAt: at, updatedAt: at, occurredAt: at,
    source: { kind: 'manual' }, perspective: 'observation', body: 'OLD_SCOPE_ABSENT', audience: ['owner'], audienceState: 'verified',
    parentId: null, derivedFrom: [], revision: 1, revisions: [],
  }] }));
  const restarted = createFDiaryService({ statePath: h.statePath, now: () => T0 });
  const v = await restarted.view(SCOPE_A);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.entries.length, 0);
  assert.ok(v.quarantinedCount >= 1);
  assert.equal((await restarted.search({ ...SCOPE_A, query: 'OLD_SCOPE_ABSENT' })).matches.length, 0);
});

test('P0-A idea wishes bind their workspace/session/audience and are hidden after reauthorization to another scope', async (t) => {
  const h = await autonomyFixture(t);
  await enable(h);
  h.calls.length = 0;
  // Return an idea by replacing the module-level response through the service model closure for this test.
  const hIdea = await autonomyFixture(t, { invokeModel: async () => ({ intent: 'idea', text: 'SYNTHETIC_A_WISH', usage: { tokens: 10, costMicros: 2 } }) });
  await enable(hIdea);
  const r = await hIdea.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'idea-a' });
  assert.equal(r.outcome, 'idea');
  const aWish = await hIdea.service.viewState(SCOPE_A);
  assert.equal(aWish.wishes.length, 1);
  assert.equal(JSON.stringify(aWish.wishes).includes('SYNTHETIC_A_WISH'), true);
  const bScope = { workspaceId: 'ws-b', sessionId: 'session-b', contextAudience: 'other' };
  await enable(hIdea, basePolicy({ workspaceId: 'ws-b', sessionId: 'session-b', audience: 'other' }));
  const after = await hIdea.service.viewState(bScope);
  assert.equal(after.wishes.length, 0);
  assert.equal(JSON.stringify(after).includes('SYNTHETIC_A_WISH'), false, 'old wish text must not leak to a reauthorized scope');
});

// P0-B: re-check authorization/rest/dispose/expiry at every gate.
test('P0-B cancel after buildContext returned but before model invocation: zero calls and zero writes', async (t) => {
  const entered = deferred(); const release = deferred();
  const h = await autonomyFixture(t, { buildContext: async () => { entered.resolve(); await release.promise; return { candidates: ['diary-review'], audience: 'owner', diary: [] }; } });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-cancel-context' });
  await entered.promise;
  const cancelled = await h.service.cancel({ confirm: true });
  assert.equal(cancelled.ok, true);
  release.resolve();
  const r = await pending;
  assert.equal(h.calls.length, 0, 'revoked authorization must prevent the model request');
  assert.equal(r.modelCalls, 0);
  assert.equal(r.executed, false);
  assert.notEqual(r.outcome, 'quiet');
});

test('P0-B dispose while the model is in flight aborts the call and discards the late write', async (t) => {
  const entered = deferred(); const release = deferred(); let sawSignal = null; let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async (ctx) => { sawSignal = ctx.signal; entered.resolve(); return await release.promise; },
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-dispose-call' });
  await entered.promise;
  h.service.dispose();
  assert.equal(sawSignal?.aborted, true, 'dispose must abort the in-flight request signal');
  release.resolve({ intent: 'diary-write', diary: { body: 'SHOULD_NOT_WRITE', perspective: 'feeling' }, usage: { tokens: 4, costMicros: 1 } });
  const r = await pending;
  assert.equal(writes, 0);
  assert.equal(r.executed, false);
  assert.notEqual(r.outcome, 'quiet');
});

test('P0-B starting rest while the model is in flight blocks the executable result', async (t) => {
  const entered = deferred(); const release = deferred(); let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async () => { entered.resolve(); return await release.promise; },
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-rest-call' });
  await entered.promise;
  const rest = await h.service.startRest({ minutes: 90, confirm: true });
  assert.equal(rest.ok, true);
  release.resolve({ intent: 'diary-write', diary: { body: 'SHOULD_NOT_WRITE', perspective: 'feeling' }, usage: { tokens: 4, costMicros: 1 } });
  const r = await pending;
  assert.equal(writes, 0);
  assert.equal(r.executed, false);
  assert.notEqual(r.outcome, 'quiet');
});

test('P0-B expiry is checked at response receipt time, not at trigger time', async (t) => {
  const entered = deferred(); const release = deferred(); let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async () => { entered.resolve(); return await release.promise; },
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h);
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-expiry-live' });
  await entered.promise;
  h.setNow(T0 + 60050);
  release.resolve({ intent: 'diary-write', diary: { body: 'SHOULD_NOT_WRITE', perspective: 'feeling' }, expiresAtUtcMs: T0 + 60010, usage: { tokens: 4, costMicros: 1 } });
  const r = await pending;
  assert.equal(writes, 0, 'an already expired intent must not execute after the clock advances');
  assert.equal(r.outcome, 'expired-intent');
});

// P0-C: budget hard limits mean pre-call reservation and no action when usage is over/unknown.
test('P0-C usage over the daily token/cost cap blocks the action and records the overrun without executing', async (t) => {
  let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async () => ({ intent: 'diary-write', diary: { body: 'SHOULD_NOT_WRITE', perspective: 'feeling' }, usage: { tokens: 1500, costMicros: 1200 } }),
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h);
  const r = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-over-limit' });
  assert.equal(writes, 0);
  assert.equal(r.executed, false);
  assert.notEqual(r.outcome, 'quiet');
  assert.equal(r.outcome, 'budget-exceeded');
  const v = await h.service.viewState(SCOPE_A);
  assert.equal(v.budget.tokens, 1500);
  assert.equal(v.budget.costMicros, 1200);
  assert.equal(v.budget.remaining.tokens, 0);
  assert.equal(v.budget.remaining.costMicros, 0);
});

test('P0-C missing usage is never zero: no action, accounting stays pending, and no further model calls occur', async (t) => {
  let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async () => ({ intent: 'diary-write', diary: { body: 'SHOULD_NOT_WRITE', perspective: 'feeling' } }),
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h);
  const r = await h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-usage-missing' });
  assert.equal(writes, 0);
  assert.equal(r.outcome, 'usage-unknown');
  const v = await h.service.viewState(SCOPE_A);
  assert.equal(v.budget.accountingPending, true);
  assert.equal(v.budget.tokens, 1000, 'the full remaining token budget stays reserved/pending');
  assert.equal(v.budget.costMicros, 1000);
  assert.equal(h.calls.length, 1);
  const again = await h.service.triggerDue({ nowUtcMs: T0 + 61000, cycleId: 'p0-usage-pending-next' });
  assert.equal(again.outcome, 'budget-accounting-pending');
  assert.equal(h.calls.length, 1);
});

test('P0-C the per-call timeout is bounded by remaining daily time and reservation is visible before the call', async (t) => {
  const entered = deferred(); const release = deferred(); let writes = 0;
  const h = await autonomyFixture(t, {
    invokeModel: async (ctx) => { entered.resolve(); return await release.promise; },
    writeDiaryEntry: async () => { writes += 1; return { ok: true, entry: { id: 'fd_should_not_write', revision: 1 } }; },
  });
  await enable(h, basePolicy({ model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 1000, maxCostMicrosPerDay: 1000, maxTimeMsPerDay: 120, timeoutMs: 250 } }));
  const pending = h.service.triggerDue({ nowUtcMs: T0 + 60000, cycleId: 'p0-time-cap' });
  await entered.promise;
  assert.ok(h.calls[0].timeoutMs <= 120, `timeout must be capped by remaining daily time; got ${h.calls[0].timeoutMs}`);
  const during = await h.service.viewState(SCOPE_A);
  assert.equal(during.budget.tokens, 1000);
  assert.equal(during.budget.costMicros, 1000);
  assert.equal(during.budget.remaining.timeMs, 0);
  release.resolve({ intent: 'quiet', usage: { tokens: 10, costMicros: 2 } });
  const r = await pending;
  assert.equal(writes, 0);
  assert.equal(r.outcome, 'quiet');
  const after = await h.service.viewState(SCOPE_A);
  assert.equal(after.budget.tokens, 10);
  assert.equal(after.budget.costMicros, 2);
});
