import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { createHostCMoodWorkspaceAccess, makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths, readCMoodLedger } from '../src/host/c-mood-store.js';
import { C_AGENT_LIMITS, deriveAgentState } from '../src/core/c-mood.js';

const BASE = { occurred_date: '2026-12-24', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };
const T0 = Date.parse('2026-12-24T12:00:00.000Z');
const sha = (text) => createHash('sha256').update(text).digest('hex');
const exists = (file) => fsp.stat(file).then(() => true).catch((error) => { if (error.code === 'ENOENT') return false; throw error; });

async function harness(t, { planTtlMs } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-release-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { now: T0 };
  const workspace = makeWorkspaceIdentity(dir, 'Release gate workspace');
  const dataRoot = path.join(dir, '.state');
  const service = createCMoodService({
    dataRoot, now: () => clock.now,
    ...(planTtlMs ? { planTtlMs } : {}),
  });
  return { dir, dataRoot, clock, workspace, service, paths: cMoodLedgerPaths(dataRoot, workspace) };
}

async function addUser(h, input = BASE, entry = 'dashboard') {
  const preview = await h.service.previewAction(h.workspace, 'user-add', input, { entry, actor: 'user' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied };
}

async function enableAgent(h) {
  const preview = await h.service.previewAction(h.workspace, 'agent-enable', {}, { entry: 'dashboard' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

function near(actual, expected, epsilon = 0.002) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `expected ${expected}, got ${actual}`);
}

test('RELEASE-1 workspace and subject isolation: no implicit cross-workspace or cross-subject access', async (t) => {
  const h = await harness(t);
  const otherDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-release-other-'));
  t.after(() => fsp.rm(otherDir, { recursive: true, force: true }));
  const other = makeWorkspaceIdentity(otherDir, 'Other workspace');

  await addUser(h, { ...BASE, text: 'A 的第一条自述' });
  assert.equal(await exists(h.paths.agent), false, 'adding a user record must not create the Agent ledger');
  await enableAgent(h);
  const event = await h.service.recordAgentEvent(h.workspace, {
    summary: 'A 的合成事件', appraisal: 'A 的意义评估', impact: { valence: 10, energy: 0, tension: 0 },
  }, { entry: 'conversation', actor: 'agent', sessionId: 'session-a' });
  assert.equal(event.ok, true, JSON.stringify(event));
  const agentBefore = await fsp.readFile(h.paths.agent, 'utf8');
  await addUser(h, { ...BASE, text: 'A 的第二条自述' });
  assert.equal(await fsp.readFile(h.paths.agent, 'utf8'), agentBefore, 'user writes must not change the Agent ledger');

  let otherView = await h.service.view(other);
  assert.equal(otherView.ok, true);
  assert.equal(otherView.user.status, 'missing');
  assert.equal(otherView.agent.status, 'missing');
  assert.equal(otherView.user.records.length, 0);

  // A workspace identity is derived from the canonical root: an id/root mismatch is refused, not guessed.
  const forged = await h.service.view({ id: h.workspace.id, root: other.root });
  assert.equal(forged.ok, false);
  assert.equal(forged.code, 'workspace-unavailable');

  // A ledger copied into another workspace directory is rejected by its embedded workspace binding.
  const otherPaths = cMoodLedgerPaths(h.dataRoot, other);
  await fsp.mkdir(otherPaths.dir, { recursive: true });
  await fsp.writeFile(otherPaths.user, await fsp.readFile(h.paths.user, 'utf8'), 'utf8');
  const copiedRead = await readCMoodLedger(otherPaths.user, 'user', other);
  assert.equal(copiedRead.status, 'workspace-mismatch');
  otherView = await h.service.view(other);
  assert.equal(otherView.user.status, 'workspace-mismatch');

  // Putting the user ledger into the Agent slot is invalid even in the same workspace.
  const agentOriginal = await fsp.readFile(h.paths.agent, 'utf8');
  await fsp.writeFile(h.paths.agent, await fsp.readFile(h.paths.user, 'utf8'), 'utf8');
  assert.equal((await readCMoodLedger(h.paths.agent, 'agent', h.workspace)).status, 'invalid-ledger');
  await fsp.writeFile(h.paths.agent, agentOriginal, 'utf8');
  assert.equal((await h.service.view(h.workspace)).agent.enabled, true);

  assert.throws(
    () => cMoodLedgerPaths(h.dataRoot, { id: '../../escape', root: h.workspace.root }),
    /invalid C mood workspace identity/,
  );

  // Session-to-workspace mapping comes only from the Host registry; two sessions never spill into each other.
  const rows = [
    { id: 'registry-a', title: 'A', path: h.workspace.root, sessionIds: ['session-a'] },
    { id: 'registry-b', title: 'B', path: other.root, sessionIds: ['session-b'] },
  ];
  const ctx = {
    get(name) {
      if (name === 'workspaceRegistry') {
        return {
          list: () => rows,
          resolveByPath: async (candidate) => rows.find((row) => path.resolve(row.path) === path.resolve(candidate)) ?? null,
        };
      }
      if (name === 'workingDirectory') return { defaultDirectory: h.workspace.root, get: (session) => rows.find((row) => row.sessionIds.includes(session?.id))?.path ?? null };
      return undefined;
    },
  };
  const access = createHostCMoodWorkspaceAccess(ctx);
  assert.equal((await access.list()).length, 2);
  assert.equal((await access.forSession({ id: 'session-a' }))?.id, h.workspace.id);
  assert.equal((await access.forSession({ id: 'session-b' }))?.id, other.id);
  assert.equal(await access.forSession({ id: 'session-unknown' }), null);
  assert.equal(await access.forSession({}), null);
});

test('RELEASE-2 Agent math: multi-event decay, natural recovery, clamping, epoch reset and determinism', async (t) => {
  const h = await harness(t);
  let p = await h.service.previewAction(h.workspace, 'agent-settings', {
    baseline: { valence: 50, energy: 50, tension: 50 }, impactScale: 1, halfLifeMinutes: 60,
  }, { entry: 'dashboard' });
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).ok, true);
  await enableAgent(h);

  const e1 = await h.service.recordAgentEvent(h.workspace, { summary: '第一件事', appraisal: '有点开心', impact: { valence: 20, energy: -10, tension: 10 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(e1.ok, true);
  h.clock.now += 30 * 60_000;
  const e2 = await h.service.recordAgentEvent(h.workspace, { summary: '第二件事', appraisal: '有点紧张', impact: { valence: -10, energy: 20, tension: 30 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(e2.ok, true);
  let v = await h.service.view(h.workspace);
  const f30 = 0.5 ** (30 / 60);
  near(v.agent.derived.state.valence, 50 + 20 * f30 - 10);
  near(v.agent.derived.state.energy, 50 - 10 * f30 + 20);
  near(v.agent.derived.state.tension, 50 + 10 * f30 + 30);
  assert.equal(v.agent.derived.contributions.length, 2);
  assert.equal(v.agent.epoch, 1);

  // At one full half-life for event 1 and half a half-life for event 2, the result is deterministic.
  h.clock.now += 30 * 60_000;
  v = await h.service.view(h.workspace);
  near(v.agent.derived.state.valence, 50 + 20 * 0.5 - 10 * f30);
  near(v.agent.derived.state.energy, 50 - 10 * 0.5 + 20 * f30);
  near(v.agent.derived.state.tension, 50 + 10 * 0.5 + 30 * f30);
  const beforeRead = await fsp.readFile(h.paths.agent, 'utf8');
  const vAgain = await h.service.view(h.workspace);
  assert.deepEqual(vAgain.agent.derived, v.agent.derived);
  assert.equal(await fsp.readFile(h.paths.agent, 'utf8'), beforeRead, 'view/derive must not write the ledger');

  // After a day the contribution is tiny and the state has naturally returned to baseline.
  h.clock.now += 24 * 60 * 60_000;
  v = await h.service.view(h.workspace);
  for (const dim of ['valence', 'energy', 'tension']) near(v.agent.derived.state[dim], 50, 0.01);

  // Reset starts a new epoch: old events remain in the audit list but no longer contribute.
  p = await h.service.previewAction(h.workspace, 'agent-reset', {}, { entry: 'dashboard' });
  assert.equal(p.ok, true);
  const reset = await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken });
  assert.equal(reset.ok, true);
  assert.equal(reset.view.agent.epoch, 2);
  assert.deepEqual(reset.view.agent.derived.state, { valence: 50, energy: 50, tension: 50 });
  assert.equal(reset.view.agent.derived.contributions.length, 0);
  assert.equal(reset.view.agent.events.length, 2);
  const e3 = await h.service.recordAgentEvent(h.workspace, { summary: '重置后的事', appraisal: '新的起点', impact: { valence: 10, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(e3.ok, true);
  v = await h.service.view(h.workspace);
  assert.equal(v.agent.derived.state.valence, 60);
  assert.equal(v.agent.derived.contributions.length, 1);
  assert.equal(v.agent.derived.contributions[0].eventId, e3.event.id);

  // Boundaries are clamped to 0..100 after applying the scale.
  const read = await readCMoodLedger(h.paths.agent, 'agent', h.workspace);
  assert.equal(read.status, 'ok');
  const boundary = structuredClone(read.value);
  boundary.epoch = 5; boundary.enabled = true;
  boundary.settings = { baseline: { valence: 95, energy: 5, tension: 100 }, impactScale: 3, halfLifeMinutes: 60 };
  boundary.events = [{ ...boundary.events.at(-1), occurred_at: new Date(h.clock.now).toISOString(), epoch: 5, status: 'active', revision: 1, impact: { valence: 100, energy: -100, tension: -100 } }];
  const clampped = deriveAgentState(boundary, h.clock.now);
  assert.deepEqual(clampped.state, { valence: 100, energy: 0, tension: 0 });
  assert.deepEqual(clampped.contributions[0].effectiveImpact, { valence: 300, energy: -300, tension: -300 });
  const zeroScale = structuredClone(boundary);
  zeroScale.settings.impactScale = 0;
  assert.deepEqual(deriveAgentState(zeroScale, h.clock.now).state, zeroScale.settings.baseline);

  // Out-of-range settings and impacts are refused without changing the ledger.
  for (const bad of [
    { baseline: { valence: 101, energy: 50, tension: 50 } },
    { impactScale: C_AGENT_LIMITS.impactScaleMax + 0.01 },
    { halfLifeMinutes: 0 },
  ]) {
    const refused = await h.service.previewAction(h.workspace, 'agent-settings', bad, { entry: 'dashboard' });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'invalid-input');
  }
  const beforeBadEvent = await fsp.readFile(h.paths.agent, 'utf8');
  const badEvent = await h.service.recordAgentEvent(h.workspace, { summary: '越界', appraisal: '越界', impact: { valence: 101, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(badEvent.ok, false);
  assert.equal(await fsp.readFile(h.paths.agent, 'utf8'), beforeBadEvent);
});

test('RELEASE-3 confirmation: expiry, one-shot token, entry binding, hard-delete separation, same-plan concurrency and deletion recovery', async (t) => {
  const h = await harness(t, { planTtlMs: 1000 });
  // An expired preview never writes and cannot be revived.
  let p = await h.service.previewAction(h.workspace, 'user-add', { ...BASE, text: 'expired' }, { entry: 'dashboard' });
  h.clock.now += 1000;
  let applied = await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken });
  assert.equal(applied.ok, false);
  assert.equal(applied.code, 'plan-expired');
  assert.equal(await exists(h.paths.user), false);

  // Wrong token is rejected; a wrong-entry attempt does not consume the plan; a valid dashboard apply works once.
  p = await h.service.previewAction(h.workspace, 'user-add', { ...BASE, text: 'gate-one' }, { entry: 'dashboard' });
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: 'wrong' })).code, 'confirmation-required');
  assert.equal((await h.service.applyPlanFromDocumentMode(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).code, 'confirmation-entry-mismatch');
  assert.equal(JSON.stringify(h.service.describePlan(p.planId)).includes(p.confirmationToken), false, 'describePlan must not reveal a token');
  applied = await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).code, 'plan-not-found');

  // A Document Mode plan can be applied only from the document-mode entry.
  p = await h.service.previewAction(h.workspace, 'user-add', { ...BASE, text: 'gate-two' }, { entry: 'document-mode', actor: 'user' });
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).code, 'confirmation-entry-mismatch');
  assert.equal((await h.service.applyPlanFromDocumentMode(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).ok, true);

  // A normal plan cannot set hardDelete; the plan remains usable until its own correct path is used.
  p = await h.service.previewAction(h.workspace, 'user-add', { ...BASE, text: 'gate-three' }, { entry: 'dashboard' });
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken, hardDelete: true })).code, 'invalid-hard-delete');
  assert.equal((await h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken })).ok, true);

  // Two callers applying the same preview concurrently: exactly one writes, the other conflicts or sees the consumed plan.
  p = await h.service.previewAction(h.workspace, 'user-add', { ...BASE, text: 'gate-race' }, { entry: 'dashboard' });
  const race = await Promise.all([
    h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken }),
    h.service.applyPlanFromDashboard(p.planId, { workspace: h.workspace, confirmationToken: p.confirmationToken }),
  ]);
  assert.equal(race.filter((result) => result.ok).length, 1, JSON.stringify(race.map((result) => ({ ok: result.ok, code: result.code }))));
  const loser = race.find((result) => !result.ok);
  assert.ok(['revision-conflict', 'plan-not-found'].includes(loser.code), JSON.stringify(loser));
  let v = await h.service.view(h.workspace);
  assert.equal(v.user.records.filter((record) => record.text === 'gate-race').length, 1);
  assert.equal(v.user.records.length, 4);

  // Soft delete is tombstoned and undo adds a new revision; hard delete needs its own call and removes the record.
  const one = v.user.records.find((record) => record.text === 'gate-one');
  let dp = await h.service.previewAction(h.workspace, 'user-delete', { recordId: one.id }, { entry: 'dashboard' });
  applied = await h.service.applyPlanFromDashboard(dp.planId, { workspace: h.workspace, confirmationToken: dp.confirmationToken });
  assert.equal(applied.ok, true);
  assert.equal(applied.view.user.records.find((record) => record.id === one.id).status, 'deleted');
  dp = await h.service.previewAction(h.workspace, 'user-undo', { recordId: one.id }, { entry: 'dashboard' });
  applied = await h.service.applyPlanFromDashboard(dp.planId, { workspace: h.workspace, confirmationToken: dp.confirmationToken });
  assert.equal(applied.ok, true);
  assert.equal(applied.view.user.records.find((record) => record.id === one.id).status, 'active');
  assert.ok(applied.view.user.records.find((record) => record.id === one.id).revision > 1);

  dp = await h.service.previewAction(h.workspace, 'user-purge', { recordId: one.id }, { entry: 'dashboard' });
  assert.equal(dp.plan.requiresHardDelete, true);
  assert.equal((await h.service.applyPlanFromDashboard(dp.planId, { workspace: h.workspace, confirmationToken: dp.confirmationToken })).code, 'separate-confirmation-required');
  assert.ok((await h.service.view(h.workspace)).user.records.some((record) => record.id === one.id));
  applied = await h.service.applyPlanFromDashboard(dp.planId, { workspace: h.workspace, confirmationToken: dp.confirmationToken, hardDelete: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  v = await h.service.view(h.workspace);
  assert.equal(v.user.records.some((record) => record.id === one.id), false);
  assert.equal((await h.service.previewAction(h.workspace, 'user-undo', { recordId: one.id }, { entry: 'dashboard' })).code, 'record-not-found');
});
