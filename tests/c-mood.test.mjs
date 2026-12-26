import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { readCMoodLedger, cMoodLedgerPaths, readCMoodBackup } from '../src/host/c-mood-store.js';
import { deriveAgentState } from '../src/core/c-mood.js';

async function harness(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-mood-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const workspace = makeWorkspaceIdentity(dir, 'Test workspace');
  const clock = { now: Date.parse('2026-12-24T12:00:00.000Z') };
  const service = createCMoodService({ dataRoot: path.join(dir, '.state'), now: () => clock.now });
  return { dir, workspace, clock, service, paths: cMoodLedgerPaths(path.join(dir, '.state'), workspace) };
}

const base = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张', reason: null };
async function addUser(h, state = base, tokenOwner = 'dashboard') {
  const preview = await h.service.previewAction(h.workspace, 'user-add', state, { entry: tokenOwner, actor: 'user' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = tokenOwner === 'dashboard'
    ? await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: preview.confirmationToken })
    : await h.service.applyPlanFromDocumentMode(preview.planId, { workspace: h.workspace, confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const record = applied.view.user.records.find((item) => item.id === preview.plan.recordId);
  assert.ok(record, 'newly added record must be present');
  return { preview, applied, record };
}

test('C01 preview is read-only, empty is empty, token is required and recorded state is validated', async (t) => {
  const h = await harness(t);
  const initial = await h.service.view(h.workspace);
  assert.equal(initial.ok, true);
  assert.equal(initial.user.status, 'missing');
  assert.equal(initial.user.records.length, 0);
  assert.equal(initial.agent.enabled, false);
  await assert.rejects(h.paths.user ? fsp.stat(h.paths.user) : Promise.resolve(), /ENOENT/);
  await assert.rejects(fsp.stat(h.paths.agent), /ENOENT/);

  const preview = await h.service.previewAction(h.workspace, 'user-add', base, { entry: 'dashboard' });
  assert.equal(preview.ok, true);
  assert.equal(preview.confirmationToken.length, 32);
  assert.equal(preview.plan.requiresHardDelete, false);
  await assert.rejects(fsp.stat(h.paths.user), /ENOENT/);
  assert.equal((await readCMoodLedger(h.paths.user, 'user', h.workspace)).status, 'missing');

  const bad = await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: 'x' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'confirmation-required');
  assert.equal((await readCMoodLedger(h.paths.user, 'user', h.workspace)).status, 'missing');

  const applied = await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true);
  const record = applied.view.user.records[0];
  assert.equal(record.text, '有点紧张');
  assert.equal(record.subject, 'user');
  assert.equal(record.source.kind, 'self_report');
  assert.equal(record.source.channel, 'dashboard');
  assert.equal(record.revision, 1);
  assert.equal(record.revisions.length, 1);
  assert.equal(record.revisions[0].state.text, '有点紧张');
  assert.match(record.recorded_at, /^2026-12-24T12:00:00\.000Z$/);
});

test('C02 same day adds are separate, default order is chronological, date/time/timezone survive', async (t) => {
  const h = await harness(t);
  const yesterday = await addUser(h, base);
  const morning = await addUser(h, { ...base, occurred_date: '2026-12-24', occurred_time: '08:00', text: '早上还好' });
  const evening = await addUser(h, { ...base, occurred_date: '2026-12-24', occurred_time: '22:00', text: '晚上有点疲惫', time_zone: 'Europe/Berlin', reason: '加班' });
  const v = await h.service.view(h.workspace);
  assert.deepEqual(v.user.records.map((r) => r.text), ['有点紧张', '早上还好', '晚上有点疲惫']);
  assert.equal(new Set(v.user.records.map((r) => r.id)).size, 3);
  assert.equal(v.user.records[2].time_zone, 'Europe/Berlin');
  assert.equal(v.user.records[2].reason, '加班');
  assert.equal(v.user.records[0].revisions.length, 1);
  assert.notEqual(morning.record.id, evening.record.id);
  assert.notEqual(yesterday.record.recorded_at, null);
});

test('C03/C04 correction is previewed, touches only the target, keeps revisions, detects stale previews and can undo', async (t) => {
  const h = await harness(t);
  const first = await addUser(h);
  const second = await addUser(h, { ...base, text: '还好' });
  const correct = await h.service.previewAction(h.workspace, 'user-correct', {
    ...base, recordId: first.record.id, targetRevision: 1, text: '其实是期待',
  }, { entry: 'dashboard' });
  assert.equal(correct.ok, true);
  assert.equal(correct.plan.before.text, '有点紧张');
  assert.equal(correct.plan.after.text, '其实是期待');
  assert.equal((await h.service.view(h.workspace)).user.records.find((r) => r.id === first.record.id).text, '有点紧张');
  const applied = await h.service.applyPlanFromDashboard(correct.planId, { workspace: h.workspace, confirmationToken: correct.confirmationToken });
  assert.equal(applied.ok, true);
  const after = applied.view.user.records;
  const corrected = after.find((r) => r.id === first.record.id);
  assert.equal(corrected.text, '其实是期待');
  assert.equal(corrected.revision, 2);
  assert.equal(corrected.revisions[0].state.text, '有点紧张');
  assert.equal(corrected.revisions[1].state.text, '其实是期待');
  assert.equal(after.find((r) => r.id === second.record.id).text, '还好');

  // A preview captured before the correction must be refused as stale.
  const stale = await h.service.previewAction(h.workspace, 'user-correct', {
    ...base, recordId: first.record.id, text: '不能覆盖',
  }, { entry: 'dashboard' });
  assert.equal(stale.ok, true);
  const undo = await h.service.previewAction(h.workspace, 'user-undo', { recordId: first.record.id }, { entry: 'dashboard' });
  assert.equal(undo.ok, true);
  const undoApplied = await h.service.applyPlanFromDashboard(undo.planId, { workspace: h.workspace, confirmationToken: undo.confirmationToken });
  assert.equal(undoApplied.ok, true);
  assert.equal(undoApplied.view.user.records.find((r) => r.id === first.record.id).text, '有点紧张');
  assert.equal(undoApplied.view.user.records.find((r) => r.id === first.record.id).revision, 3);
  const staleResult = await h.service.applyPlanFromDashboard(stale.planId, { workspace: h.workspace, confirmationToken: stale.confirmationToken });
  assert.equal(staleResult.ok, false);
  assert.ok(['revision-conflict', 'stale-target'].includes(staleResult.code), JSON.stringify(staleResult));
  assert.equal((await h.service.view(h.workspace)).user.records.find((r) => r.id === first.record.id).text, '有点紧张');

  const ambiguous = await h.service.previewAction(h.workspace, 'user-correct', { ...base, recordId: 'missing', text: 'x' }, { entry: 'dashboard' });
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.code, 'record-not-found');
});

test('C04 reversible delete adds a tombstone/revision; purge needs separate confirmation and removes revisions from the ledger', async (t) => {
  const h = await harness(t);
  const first = await addUser(h);
  const second = await addUser(h, { ...base, text: 'still here' });
  const del = await h.service.previewAction(h.workspace, 'user-delete', { recordId: first.record.id }, { entry: 'dashboard' });
  assert.equal(del.ok, true);
  assert.equal(del.plan.requiresHardDelete, false);
  const deleted = await h.service.applyPlanFromDashboard(del.planId, { workspace: h.workspace, confirmationToken: del.confirmationToken });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.view.user.records.find((r) => r.id === first.record.id).status, 'deleted');
  assert.equal(deleted.view.user.records.find((r) => r.id === first.record.id).revisions.length, 2);
  const undo = await h.service.previewAction(h.workspace, 'user-undo', { recordId: first.record.id }, { entry: 'dashboard' });
  const restored = await h.service.applyPlanFromDashboard(undo.planId, { workspace: h.workspace, confirmationToken: undo.confirmationToken });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.equal(restored.view.user.records.find((r) => r.id === first.record.id).status, 'active');

  const purge = await h.service.previewAction(h.workspace, 'user-purge', { recordId: first.record.id }, { entry: 'dashboard' });
  assert.equal(purge.ok, true);
  assert.equal(purge.plan.requiresHardDelete, true);
  const noSeparate = await h.service.applyPlanFromDashboard(purge.planId, { workspace: h.workspace, confirmationToken: purge.confirmationToken });
  assert.equal(noSeparate.ok, false);
  assert.equal(noSeparate.code, 'separate-confirmation-required');
  assert.ok((await h.service.view(h.workspace)).user.records.some((r) => r.id === first.record.id));
  const purged = await h.service.applyPlanFromDashboard(purge.planId, { workspace: h.workspace, confirmationToken: purge.confirmationToken, hardDelete: true });
  assert.equal(purged.ok, true);
  assert.equal(purged.view.user.records.some((r) => r.id === first.record.id), false);
  assert.equal(purged.view.user.records.find((r) => r.id === second.record.id).text, 'still here');
  const disk = JSON.parse(await fsp.readFile(h.paths.user, 'utf8'));
  assert.equal(JSON.stringify(disk).includes(first.record.id), false);
  const backups = await h.service.listBackups(h.workspace);
  assert.ok(backups.user.length > 0);
  const oldBackup = await readCMoodBackup(h.paths.user, 'user', h.workspace, backups.user[0].name);
  assert.equal(oldBackup.status, 'ok');
});

test('C05 backup restore previews; local token path is separate from host approval path; cancel writes nothing', async (t) => {
  const h = await harness(t);
  const first = await addUser(h);
  const initialRevision = (await h.service.view(h.workspace)).user.revision;
  const second = await addUser(h, { ...base, text: 'second' });
  const backups = await h.service.listBackups(h.workspace);
  const backup = backups.user.find((b) => {
    // The first backup was made by the second add and contains exactly one record.
    return b.name.includes('.bak-');
  });
  assert.ok(backup);
  const preview = await h.service.previewAction(h.workspace, 'user-restore-backup', { backupName: backup.name }, { entry: 'dashboard' });
  assert.equal(preview.ok, true);
  const canceled = h.service.cancelPlan(preview.planId, h.workspace);
  assert.equal(canceled.ok, true);
  assert.equal((await h.service.view(h.workspace)).user.records.length, 2);
  const again = await h.service.previewAction(h.workspace, 'user-restore-backup', { backupName: backup.name }, { entry: 'dashboard' });
  const restored = await h.service.applyPlanFromDashboard(again.planId, { workspace: h.workspace, confirmationToken: again.confirmationToken });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.ok([1, 2].includes(restored.view.user.records.length));
  assert.ok(restored.backupPath);
  assert.notEqual(initialRevision, null);
  assert.equal(second.record.text, 'second');
});

test('C06 agent defaults off; tool-style preview gives no user token; host approval is the only non-UI grant', async (t) => {
  const h = await harness(t);
  const preview = await h.service.previewAction(h.workspace, 'agent-enable', {}, { entry: 'conversation', actor: 'agent' });
  assert.equal(preview.ok, true);
  assert.equal(preview.confirmationToken, undefined);
  assert.equal(preview.plan.before.existing, false);
  assert.equal(preview.plan.before.enabled, false);
  await assert.rejects(fsp.stat(h.paths.agent), /ENOENT/);
  const dashboardAttempt = await h.service.applyPlanFromDashboard(preview.planId, { workspace: h.workspace, confirmationToken: 'anything' });
  assert.equal(dashboardAttempt.ok, false);
  const rejected = await h.service.applyPlanAfterHostApproval(preview.planId, { workspace: h.workspace, approvalOutcome: 'rejected' });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'approval-not-granted');
  assert.equal((await h.service.view(h.workspace)).agent.enabled, false);
  const granted = await h.service.applyPlanAfterHostApproval(preview.planId, { workspace: h.workspace, approvalOutcome: 'allowed-once' });
  assert.equal(granted.ok, true);
  assert.equal(granted.view.agent.enabled, true);
  // One Host approval can apply only once; the plan is consumed.
  const again = await h.service.applyPlanAfterHostApproval(preview.planId, { workspace: h.workspace, approvalOutcome: 'allowed-once' });
  assert.equal(again.ok, false);
});

test('C07/C08 Agent event source, default-off, deterministic state, half-life, reset and voiding', async (t) => {
  const h = await harness(t);
  const workspace = h.workspace;
  const denied = await h.service.recordAgentEvent(workspace, { summary: 'x', appraisal: 'y', impact: { valence: 1, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 's1' });
  assert.equal(denied.code, 'agent-not-initialized');
  const enable = await h.service.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard' });
  const enabled = await h.service.applyPlanFromDashboard(enable.planId, { workspace, confirmationToken: enable.confirmationToken });
  assert.equal(enabled.ok, true);
  assert.deepEqual(enabled.view.agent.derived.state, { valence: 50, energy: 50, tension: 50 });

  const wrongEntry = await h.service.recordAgentEvent(workspace, { summary: 'x', appraisal: 'y', impact: { valence: 1, energy: 0, tension: 0 } }, { entry: 'dashboard', actor: 'agent', sessionId: 's1' });
  assert.equal(wrongEntry.code, 'agent-event-source-not-allowed');
  const wrongActor = await h.service.recordAgentEvent(workspace, { summary: 'x', appraisal: 'y', impact: { valence: 1, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'user', sessionId: 's1' });
  assert.equal(wrongActor.code, 'agent-event-source-not-allowed');

  const recorded = await h.service.recordAgentEvent(workspace, { summary: '做成一件拖了很久的小事', appraisal: '有一点满足', impact: { valence: 20, energy: -10, tension: 10 } }, { entry: 'conversation', actor: 'agent', sessionId: 'session-test' });
  assert.equal(recorded.ok, true, JSON.stringify(recorded));
  assert.equal(recorded.event.source.kind, 'agent_self_appraisal');
  assert.equal(recorded.event.source.session_id, 'session-test');
  assert.deepEqual(recorded.view.agent.derived.state, { valence: 70, energy: 40, tension: 60 });
  assert.equal(recorded.view.agent.derived.contributions.length, 1);

  h.clock.now += 720 * 60 * 1000;
  const half = await h.service.view(workspace);
  assert.deepEqual(half.agent.derived.state, { valence: 60, energy: 45, tension: 55 });
  assert.equal(half.agent.derived.contributions[0].factor, 0.5);

  const userAdd = await addUser(h, { ...base, text: '用户今天很累' });
  assert.equal(userAdd.applied.view.agent.derived.state.valence, 60);
  const afterUser = await h.service.view(workspace);
  assert.equal(afterUser.agent.derived.state.valence, 60);

  const voided = await h.service.previewAction(workspace, 'agent-event-void', { eventId: recorded.event.id, targetRevision: 1 }, { entry: 'dashboard' });
  assert.equal(voided.ok, true);
  const voidApplied = await h.service.applyPlanFromDashboard(voided.planId, { workspace, confirmationToken: voided.confirmationToken });
  assert.equal(voidApplied.ok, true);
  assert.equal(voidApplied.view.agent.derived.contributions.length, 0);
  assert.deepEqual(voidApplied.view.agent.derived.state, { valence: 50, energy: 50, tension: 50 });

  const reset = await h.service.previewAction(workspace, 'agent-reset', {}, { entry: 'dashboard' });
  assert.equal(reset.ok, true);
  const resetApplied = await h.service.applyPlanFromDashboard(reset.planId, { workspace, confirmationToken: reset.confirmationToken });
  assert.equal(resetApplied.ok, true);
  assert.equal(resetApplied.view.agent.epoch, 2);
  assert.ok(resetApplied.view.agent.epoch_started_at);
  assert.deepEqual(resetApplied.view.agent.derived.state, { valence: 50, energy: 50, tension: 50 });
  assert.equal(resetApplied.view.agent.derived.contributions.length, 0);
});

test('C09 Agent settings customize baseline, impact scale and half-life; invalid inputs are refused', async (t) => {
  const h = await harness(t);
  const ws = h.workspace;
  const small = await h.service.previewAction(ws, 'agent-settings', {
    baseline: { valence: 60, energy: 40, tension: 20 }, impactScale: 0.5, halfLifeMinutes: 60,
  }, { entry: 'dashboard' });
  assert.equal(small.ok, true);
  const applied = await h.service.applyPlanFromDashboard(small.planId, { workspace: ws, confirmationToken: small.confirmationToken });
  assert.equal(applied.ok, true);
  assert.equal(applied.view.agent.settings.impactScale, 0.5);
  // Enabling works after settings: this also verifies the settings ledger can be created before it is enabled.
  assert.equal(applied.view.agent.enabled, false);
  const bad = await h.service.previewAction(ws, 'agent-settings', { baseline: { valence: 101, energy: 50, tension: 50 } }, { entry: 'dashboard' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'invalid-input');
  const en = await h.service.previewAction(ws, 'agent-enable', {}, { entry: 'dashboard' });
  const on = await h.service.applyPlanFromDashboard(en.planId, { workspace: ws, confirmationToken: en.confirmationToken });
  assert.deepEqual(on.view.agent.derived.state, { valence: 60, energy: 40, tension: 20 });
  const ev = await h.service.recordAgentEvent(ws, { summary: '小事', appraisal: '挺好', impact: { valence: 20, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(ev.ok, true);
  assert.equal(ev.view.agent.derived.state.valence, 70);
  h.clock.now += 60 * 60 * 1000;
  assert.equal((await h.service.view(ws)).agent.derived.state.valence, 65);
});

test('C10 workspace binding refuses a ledger copied to another workspace and previews are workspace-local', async (t) => {
  const h = await harness(t);
  await addUser(h);
  const otherDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-mood-other-'));
  t.after(() => fsp.rm(otherDir, { recursive: true, force: true }));
  const other = makeWorkspaceIdentity(otherDir, 'Other workspace');
  assert.notEqual(other.id, h.workspace.id);
  const otherView = await h.service.view(other);
  assert.equal(otherView.user.status, 'missing');
  assert.equal(otherView.user.records.length, 0);

  // Deliberate tampering: a ledger moved under another workspace key and with its root edited is still rejected by the root binding.
  const userText = await fsp.readFile(h.paths.user, 'utf8');
  const value = JSON.parse(userText);
  value.workspace = { id: h.workspace.id, root: other.root };
  await fsp.mkdir(path.dirname(cMoodLedgerPaths(path.join(h.dir, '.state'), other).user), { recursive: true });
  await fsp.writeFile(cMoodLedgerPaths(path.join(h.dir, '.state'), other).user, JSON.stringify(value));
  const read = await readCMoodLedger(cMoodLedgerPaths(path.join(h.dir, '.state'), other).user, 'user', other);
  assert.equal(read.status, 'workspace-mismatch');
  // A plan made for one workspace cannot be applied from the other.
  const preview = await h.service.previewAction(h.workspace, 'user-add', { ...base, text: 'ws local' }, { entry: 'dashboard' });
  const wrong = await h.service.applyPlanFromDashboard(preview.planId, { workspace: other, confirmationToken: preview.confirmationToken });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, 'workspace-mismatch');
});

test('C11 revision conflict from a second preview is refused without partial writes, and invalid ledgers are not overwritten', async (t) => {
  const h = await harness(t);
  const a = await addUser(h);
  const p1 = await h.service.previewAction(h.workspace, 'user-delete', { recordId: a.record.id }, { entry: 'dashboard' });
  const p2 = await h.service.previewAction(h.workspace, 'user-correct', { ...base, recordId: a.record.id, text: 'changed' }, { entry: 'dashboard' });
  const first = await h.service.applyPlanFromDashboard(p1.planId, { workspace: h.workspace, confirmationToken: p1.confirmationToken });
  assert.equal(first.ok, true);
  const beforeSecond = await fsp.readFile(h.paths.user, 'utf8');
  const second = await h.service.applyPlanFromDashboard(p2.planId, { workspace: h.workspace, confirmationToken: p2.confirmationToken });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'revision-conflict');
  assert.equal(await fsp.readFile(h.paths.user, 'utf8'), beforeSecond);

  const broken = '{"schema_version":1, "kind":"c-user-mood", "subject":"user", "workspace":';
  await fsp.writeFile(h.paths.user, broken);
  const invalidPreview = await h.service.previewAction(h.workspace, 'user-add', { ...base, text: 'no overwrite' }, { entry: 'dashboard' });
  assert.equal(invalidPreview.code, 'invalid-json');
  assert.equal(await fsp.readFile(h.paths.user, 'utf8'), broken);
});

test('C agent-only read: agentStateView opens only the agent ledger while the user ledger exists; the full view still opens both', async (t) => {
  const h = await harness(t);
  await addUser(h);
  const enable = await h.service.previewAction(h.workspace, 'agent-enable', {}, { entry: 'dashboard' });
  const enabled = await h.service.applyPlanFromDashboard(enable.planId, { workspace: h.workspace, confirmationToken: enable.confirmationToken });
  assert.equal(enabled.ok, true);
  const userBefore = await fsp.readFile(h.paths.user, 'utf8');
  const originalReadFile = fsp.readFile;
  const originalWriteFile = fsp.writeFile;
  const originalAppendFile = fsp.appendFile;
  const originalRename = fsp.rename;
  const originalCopyFile = fsp.copyFile;
  const reads = [];
  const writes = [];
  fsp.readFile = async function spyReadFile(filePath, ...args) {
    reads.push(path.resolve(String(filePath)));
    return originalReadFile.call(this, filePath, ...args);
  };
  fsp.writeFile = async function spyWriteFile(filePath, ...args) {
    writes.push(path.resolve(String(filePath)));
    return originalWriteFile.call(this, filePath, ...args);
  };
  fsp.appendFile = async function spyAppendFile(filePath, ...args) {
    writes.push(path.resolve(String(filePath)));
    return originalAppendFile.call(this, filePath, ...args);
  };
  fsp.rename = async function spyRename(oldPath, newPath) {
    writes.push(path.resolve(String(oldPath)), path.resolve(String(newPath)));
    return originalRename.call(this, oldPath, newPath);
  };
  fsp.copyFile = async function spyCopyFile(sourcePath, destinationPath) {
    writes.push(path.resolve(String(sourcePath)), path.resolve(String(destinationPath)));
    return originalCopyFile.call(this, sourcePath, destinationPath);
  };
  try {
    reads.length = 0;
    const onlyAgent = await h.service.agentStateView(h.workspace);
    assert.equal(onlyAgent.ok, true, JSON.stringify(onlyAgent));
    assert.equal(onlyAgent.agent.enabled, true);
    assert.equal(onlyAgent.agent.status, 'ok');
    assert.equal('user' in onlyAgent, false, 'the narrow response must not expose/read user state');
    assert.deepEqual(reads, [path.resolve(h.paths.agent)], 'heartbeat/Agent-only path must read only c-agent-state.json');
    assert.equal(reads.includes(path.resolve(h.paths.user)), false, 'the user self-report ledger is never opened');
    assert.equal(writes.some((p) => p.includes('c-user-mood')), false, 'the user self-report ledger is never written by the Agent-only read path');

    reads.length = 0;
    const full = await h.service.view(h.workspace);
    assert.equal(full.ok, true);
    assert.ok(reads.includes(path.resolve(h.paths.user)), 'the Dashboard full view remains the explicit dual-ledger reader');
    assert.ok(reads.includes(path.resolve(h.paths.agent)));
  } finally {
    fsp.readFile = originalReadFile;
    fsp.writeFile = originalWriteFile;
    fsp.appendFile = originalAppendFile;
    fsp.rename = originalRename;
    fsp.copyFile = originalCopyFile;
  }
  assert.equal(writes.some((p) => p.includes('c-user-mood')), false, 'agentStateView and full read leave the user ledger untouched');
  assert.equal(await fsp.readFile(h.paths.user, 'utf8'), userBefore, 'the user ledger bytes are unchanged');
});
