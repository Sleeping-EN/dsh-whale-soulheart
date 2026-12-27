import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createJKnowledgeService } from '../src/host/j-knowledge-service.js';
import { createGProactiveService } from '../src/host/g-proactive-service.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';

const SCOPE = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const JOWNER = { workspaceId: 'ws-a', contextAudience: 'owner', sessionId: 'sess-a' };
const T0 = Date.parse('2026-12-27T21:00:00+08:00');
const ROUTINE = { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [] };

function policy(changes = {}) {
  return {
    mode: 'custom', ...SCOPE,
    activities: { learning: true, review: false, diaryDraft: false, share: true, dream: false },
    context: { agentMood: false, memorySummary: false, personaSummary: false },
    dailyActivityLimit: 8, minIntervalMs: 0, timeZone: 'Asia/Shanghai',
    schedule: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' },
    sleep: { during: 'stop', minIntervalMs: 2 * 60 * 60 * 1000 }, ...changes,
  };
}

function gPolicy(scope, quietMode = 'none') {
  return {
    workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    sources: { timedReview: true }, channel: 'local-reminder-center', timeZone: 'Asia/Shanghai',
    quiet: quietMode === 'absolute'
      ? { mode: 'absolute', windows: [{ start: '20:00', end: '08:00' }], exceptions: [] }
      : { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: null, weekly: null, minIntervalMs: 0 }, paceMode: 'fixed', defer: 'delay',
    dueWindowMinutes: 1440, includeExistingTimedReviews: false, mergeSameBatch: false,
  };
}

function seedJ(service, root) {
  const pkg = path.join(root, 'pkg'); fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'manual.md'), '# 摄影手册\n\n## 曝光\n快门速度越慢，进光量越多。\n\n## 光圈\n较大的光圈带来更浅的景深。\n');
  fs.writeFileSync(path.join(pkg, 'manifest.json'), JSON.stringify({ format: 'soulheart-j-package', schemaVersion: 1, packageId: 'life-learning-demo', packageVersion: '1.0.0', publisher: 'synthetic', license: 'CC0-1.0',
    files: [{ path: 'manual.md', sourceKey: 'life-manual', version: '1.0', title: '摄影手册', topics: ['摄影'] }] }));
  const p = service.importPreview(JOWNER, { path: pkg, domainId: 'photo' }); assert.equal(p.ok, true, JSON.stringify(p));
  const applied = service.importApply(JOWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const lp = service.learningPreview(JOWNER, { topic: '摄影曝光', query: '进光量', domainIds: ['photo'], dailyLimit: 3, cooldownMs: 0, sessionId: 'sess-a' });
  assert.equal(lp.ok, true, JSON.stringify(lp));
  const la = service.learningApply(JOWNER, { previewId: lp.previewId, confirmationToken: lp.confirmationToken, confirm: true });
  assert.equal(la.ok, true, JSON.stringify(la));
  return { batchId: applied.batchId, directionId: la.direction.id };
}

async function enableLife(service, draft = policy()) {
  const preview = await service.previewPolicy(SCOPE, { policy: draft }); assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview(SCOPE, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function enableG(service, draft = gPolicy(SCOPE)) {
  const preview = await service.previewPolicy(SCOPE, { policy: draft }); assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function jig(t, quietMode = 'absolute') {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-life-int-'));
  const clock = { t: T0 };
  const j = createJKnowledgeService({ dataDir: path.join(root, 'j'), now: () => clock.t });
  t.after(async () => { try { j.close(); } catch {} await fsp.rm(root, { recursive: true, force: true }); });
  const ids = seedJ(j, path.join(root, 'fixture'));
  let deliverCalls = 0; const delivered = [];
  const g = createGProactiveService({
    statePath: path.join(root, 'g.json'), now: () => clock.t,
    listTimedReviewEvents: async () => ({ ok: true, blocked: false, reviews: [] }),
    deliverLocal: async (reminder) => { deliverCalls += 1; delivered.push(JSON.parse(JSON.stringify(reminder))); return { status: 'stored-local' }; },
  });
  await enableG(g, gPolicy(SCOPE, quietMode));
  const life = createAutonomousLifeService({
    statePath: path.join(root, 'life.json'), now: () => clock.t,
    getRoutine: async () => ({ status: 'valid', config: ROUTINE }),
    readAgentMood: async () => ({ ok: true, state: { energy: 60 } }),
    listLearningDirections: async () => j.learningList(JOWNER),
    runLearning: async (_scope, { directionId, eventId, canCommit }) => j.learningRun(JOWNER, { directionId, trigger: 'autonomous-life', eventId, canCommit }),
    readDiary: async () => ({ ok: true, entries: [] }),
    validateShare: async (_scope, item) => {
      const notes = j.learningNotes(JOWNER); const note = notes.items?.find((entry) => entry.id === item.noteId);
      return note && note.status === 'active' && !note.invalidated ? { ok: true } : { ok: false, code: 'source-revoked' };
    },
    submitShare: async (scope, share, opts) => g.submitShareCandidate(scope, {
      id: `gcand_${share.id}`, eventId: share.eventId, kind: 'learning-share', title: `J 学习：${share.topic}`,
      summary: share.summary, sourceIds: share.sourceIds, createdAtUtcMs: share.createdAtUtcMs,
      expiresAtUtcMs: share.expiresAtUtcMs, dueAtUtcMs: opts?.atUtcMs ?? clock.t,
    }, { canCommit: opts?.canCommit }),
    withdrawShare: async (scope, share, reason) => g.withdrawShare(scope, share, reason),
  });
  await enableLife(life, policy());
  return { root, clock, j, g, life, ids, get deliverCalls() { return deliverCalls; }, delivered };
}

test('real J→life→G: quiet blocks, allowed delivers one reminder, source undo withdraws candidate and reminder', async (t) => {
  const f = await jig(t, 'absolute');
  const first = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'int-1' }] });
  assert.equal(first.kind, 'learning'); assert.equal(first.outcome, 'completed', JSON.stringify(first));
  assert.equal(f.life.viewState(SCOPE).pendingShares.length, 1);
  assert.equal(f.deliverCalls, 0);

  f.clock.t += 1000;
  const silent = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'int-2' }] });
  assert.equal(silent.kind, 'share'); assert.equal(silent.acted, false);
  assert.equal(f.deliverCalls, 0, 'absolute quiet must not deliver');
  const gQuiet = await f.g.view(SCOPE);
  assert.equal(gQuiet.ok, true); assert.equal(gQuiet.reminders.length, 0);
  assert.ok(gQuiet.events.some((event) => event.reason === 'quiet-absolute'));

  f.clock.t += 12 * 60 * 60 * 1000 - 1000; // 09:00 local next day, outside 20:00–08:00 quiet
  const allowed = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'int-3' }] });
  assert.equal(allowed.kind, 'share'); assert.equal(allowed.acted, true, JSON.stringify(allowed));
  assert.equal(f.deliverCalls, 1);
  assert.equal(f.delivered.length, 1);
  assert.equal(f.delivered[0].kind, 'learning-share');
  assert.ok(f.delivered[0].sourceIds.length > 0);
  const gAllowed = await f.g.view(SCOPE);
  assert.equal(gAllowed.reminders.length, 1);
  assert.equal(gAllowed.reminders[0].kind, 'learning-share');
  assert.equal(gAllowed.reminders[0].summary.includes('来源'), true);

  // Another refresh must not display a second copy.
  const again = await f.g.view(SCOPE); assert.equal(again.reminders.length, 1); assert.equal(f.deliverCalls, 1);

  // J deliberately blocks deleting a source still referenced by an active learning note.
  // Simulate the external source becoming unavailable in this isolated test DB.
  const sourceId = f.life.viewState(SCOPE).lastLearning.sourceIds[0];
  assert.ok(sourceId);
  f.j.store.db.prepare('UPDATE j_sources SET removed_at=?,updated_at=? WHERE id=?').run(new Date(f.clock.t).toISOString(), new Date(f.clock.t).toISOString(), sourceId);
  assert.equal(f.j.learningNotes(JOWNER).items.find((note) => note.id === f.life.viewState(SCOPE).lastLearning.noteId).invalidated, true);
  const reconciled = await f.life.reconcileShares(SCOPE);
  assert.equal(reconciled.ok, true); assert.ok(reconciled.invalidated.length >= 1, JSON.stringify(reconciled));
  const gAfter = await f.g.view(SCOPE);
  assert.equal(gAfter.reminders.length, 0, 'withdrawn reminder is not shown');
  assert.ok(gAfter.events.some((event) => event.outcome === 'cancelled'));

  const after = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t + 1000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'int-4' }] });
  assert.notEqual(after.kind, 'share');
  assert.equal(f.deliverCalls, 1, 'invalidated candidate must never be re-delivered');
});

test('real F draft path: autonomous draft is not a diary entry until confirmed; cancel and duplicate-confirm do not double-write', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-life-draft-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  let clock = Date.parse('2026-12-27T12:00:00+08:00');
  let n = 0;
  const f = createFDiaryService({ statePath: path.join(root, 'f.json'), now: () => clock, allowAutonomousWrite: () => true });
  const life = createAutonomousLifeService({
    statePath: path.join(root, 'life.json'), now: () => clock,
    getRoutine: async () => ({ status: 'valid', config: ROUTINE }),
    readAgentMood: async () => ({ ok: true, state: { energy: 60 } }),
    listLearningDirections: async () => ({ ok: true, items: [{ id: 'dir-d', workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId, topic: '摄影', status: 'active' }] }),
    runLearning: async () => { n += 1; return { ok: true, status: 'completed', noteId: `jnote-d${n}`, evidence: [{ sourceId: 'src-d', title: '摄影手册', version: '1', locator: 'p1' }] }; },
    readDiary: async () => f.view(SCOPE),
    validateShare: async () => ({ ok: true }),
    commitDiaryDraft: async (scope, draft) => {
      const preview = f.previewAction('add', { contextAudience: scope.contextAudience, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
        author: 'agent', perspective: draft.perspective ?? 'observation', body: draft.body,
        occurredAt: new Date(draft.atUtcMs).toISOString(), sourceKind: 'autonomous' });
      if (!preview.ok) return preview;
      const applied = f.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
  });
  await enableLife(life, policy({ activities: { learning: true, review: false, diaryDraft: true, share: false, dream: false } }));
  const learning = await life.onHeartbeatOpportunity({ atUtcMs: clock, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'draft-1' }] });
  assert.equal(learning.kind, 'learning'); assert.equal(learning.acted, true);
  const draftStep = await life.onHeartbeatOpportunity({ atUtcMs: clock + 1000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'draft-2' }] });
  assert.equal(draftStep.kind, 'diary-draft'); assert.equal(draftStep.acted, true, JSON.stringify(draftStep));
  let v = life.viewState(SCOPE);
  assert.equal(v.drafts.length, 1); assert.equal(v.drafts[0].status, 'draft');
  assert.equal(f.view(SCOPE).entries.length, 0, 'draft must not be a formal F entry');
  assert.equal(f.view(SCOPE).timedReviews.length, 0, 'must not create a second review appointment');
  const draftId = v.drafts[0].id;
  assert.equal((await life.confirmDraft(SCOPE, { draftId, confirm: false })).code, 'life-confirm-required');
  const committed = await life.confirmDraft(SCOPE, { draftId, confirm: true });
  assert.equal(committed.ok, true, JSON.stringify(committed));
  const after = f.view(SCOPE); assert.equal(after.entries.length, 1); assert.equal(after.entries[0].body.includes('草稿'), true);
  assert.equal(after.timedReviews.length, 0);
  assert.equal((await life.confirmDraft(SCOPE, { draftId, confirm: true })).code, 'life-draft-not-draft');
  assert.equal(f.view(SCOPE).entries.length, 1, 'repeat confirm must not write twice');

  // A later draft can be cancelled without ever reaching F.
  const learning2 = await life.onHeartbeatOpportunity({ atUtcMs: clock + 2000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'draft-3' }] });
  assert.equal(learning2.kind, 'learning');
  const draft2 = await life.onHeartbeatOpportunity({ atUtcMs: clock + 3000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'draft-4' }] });
  assert.equal(draft2.kind, 'diary-draft');
  const d2 = life.viewState(SCOPE).drafts.at(-1);
  const cancelled = await life.cancelDraft(SCOPE, { draftId: d2.id });
  assert.equal(cancelled.ok, true); assert.equal(f.view(SCOPE).entries.length, 1);
  assert.equal(life.viewState(SCOPE).drafts.at(-1).status, 'cancelled');
});

test('G stopped: learning may finish, but share is blocked by G authorization and no reminder is created', async (t) => {
  const f = await jig(t, 'none');
  const stopped = await f.g.stop(SCOPE, { confirm: true });
  assert.equal(stopped.ok, true, JSON.stringify(stopped));
  const learning = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'g-off-1' }] });
  assert.equal(learning.kind, 'learning'); assert.equal(learning.acted, true);
  assert.equal(f.life.viewState(SCOPE).pendingShares.length, 1);
  const attempt = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t + 1000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'g-off-2' }] });
  assert.equal(attempt.kind, 'share'); assert.equal(attempt.acted, false);
  assert.equal(attempt.reason, 'g-not-active');
  assert.equal(f.deliverCalls, 0);
  assert.equal((await f.g.view(SCOPE)).reminders.length, 0);
  assert.equal(f.life.viewState(SCOPE).pendingShares[0].status, 'pending');
});

test('real J model-enabled direction without an adapter records model-not-configured with no note or share, then local learning still works', async (t) => {
  const f = await jig(t, 'none');
  assert.equal(f.j.learningSetStatus(JOWNER, f.ids.directionId, 'paused').ok, true);
  const lp = f.j.learningPreview(JOWNER, { topic: '摄影模型', query: '进光量', domainIds: ['photo'], dailyLimit: 3, cooldownMs: 0, sessionId: SCOPE.sessionId, modelEnabled: true });
  assert.equal(lp.ok, true, JSON.stringify(lp));
  const la = f.j.learningApply(JOWNER, { previewId: lp.previewId, confirmationToken: lp.confirmationToken, confirm: true });
  assert.equal(la.ok, true, JSON.stringify(la));
  const unavailable = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'model-off-1' }] });
  assert.equal(unavailable.kind, 'learning');
  assert.equal(unavailable.acted, false);
  assert.equal(unavailable.outcome, 'skipped');
  assert.equal(unavailable.reason, 'model-not-configured', JSON.stringify(unavailable));
  assert.equal(f.j.learningNotes(JOWNER).total, 0, 'no note is recorded when the model path is unavailable');
  assert.equal(f.life.viewState(SCOPE).pendingShares.length, 0);
  assert.equal(f.life.viewState(SCOPE).budget.modelCalls, 0);
  assert.equal(f.deliverCalls, 0);
  // A permit to use a paid model was not available; the ordinary local path must still work.
  assert.equal(f.j.learningSetStatus(JOWNER, la.direction.id, 'paused').ok, true);
  assert.equal(f.j.learningSetStatus(JOWNER, f.ids.directionId, 'active').ok, true);
  const local = await f.life.onHeartbeatOpportunity({ atUtcMs: f.clock.t + 1000, sessionId: SCOPE.sessionId, decisions: [{ callbackId: 'model-off-2' }] });
  assert.equal(local.kind, 'learning');
  assert.equal(local.outcome, 'completed', JSON.stringify(local));
  assert.equal(f.j.learningNotes(JOWNER).total, 1);
  assert.equal(f.life.viewState(SCOPE).budget.modelCalls, 0);
});

test('real J commit guard blocks a learning note before write, then the same direction completes when allowed', async (t) => {
  const f = await jig(t, 'none');
  const before = f.j.learningNotes(JOWNER).total;
  const blocked = f.j.learningRun(JOWNER, { directionId: f.ids.directionId, trigger: 'autonomous-life', eventId: 'guard-false', canCommit: () => ({ ok: false, reason: 'life-permission-revoked' }) });
  assert.equal(blocked.ok, true);
  assert.equal(blocked.status, 'skipped');
  assert.equal(blocked.noteId, null);
  assert.equal(f.j.learningNotes(JOWNER).total, before, 'revocation before commit must not create a note');
  const allowed = f.j.learningRun(JOWNER, { directionId: f.ids.directionId, trigger: 'autonomous-life', eventId: 'guard-true', canCommit: () => ({ ok: true }) });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.status, 'completed');
  assert.ok(allowed.noteId);
  assert.equal(f.j.learningNotes(JOWNER).total, before + 1);
});
