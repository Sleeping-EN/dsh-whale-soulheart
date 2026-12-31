import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';

const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const T0 = Date.parse('2026-12-31T10:00:00.000Z');

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa420-w4-c-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function enableAgent(service, workspace, ownerId, sessionId, revision = 1) {
  const preview = await service.previewAction(workspace, 'agent-enable', {}, {
    entry: 'conversation', actor: 'agent', sessionId, ownerId, bindingRevision: revision,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPlanAfterHostApproval(preview.planId, {
    workspace, approvalOutcome: 'allowed-once', ownerId, bindingRevision: revision,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function recordEvent(service, workspace, ownerId, sessionId, summary, revision = 1) {
  return await service.recordAgentEvent(workspace, {
    summary, appraisal: '平静', impact: { valence: 10, energy: -5, tension: 0 },
  }, { entry: 'conversation', actor: 'agent', sessionId, ownerId, bindingRevision: revision });
}

function exceptionPath(dir, workspace) {
  return path.join(dir, 'c-mood', workspace.id, 'c-mood-conversation.json');
}

function agentLedgerPath(dir, workspace, ownerId) {
  return path.join(dir, 'c-mood', workspace.id, 'agents', ownerId, 'c-agent-state.json');
}

test('W4 C: default sharing, conversation disable, no copy/delete, management and user ledger unaffected, rebind by fish key, restore', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'W4 C');
    const clock = { now: T0 };
    const service = createCMoodService({
      dataRoot: path.join(dir, 'c-mood'), ownerMode: true, now: () => clock.now,
    });
    await enableAgent(service, workspace, FISH_A, 'sess-a1');
    assert.equal((await recordEvent(service, workspace, FISH_A, 'sess-a1', '鱼甲自己的事件')).ok, true);

    // Default: the same fish's second conversation shares the same Agent ledger.
    const sharedA2 = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(sharedA2.ok, true, JSON.stringify(sharedA2));
    assert.equal(sharedA2.agent.status, 'ok');
    assert.equal(sharedA2.agent.events.length, 1);
    const sharedState = await service.agentStateView(workspace, FISH_A, { sessionId: 'sess-a2' });
    assert.equal(sharedState.ok, true, JSON.stringify(sharedState));
    assert.equal(sharedState.agent.events.length, 1);

    // Zero exceptions listed before any switch.
    const initialConversations = await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_A });
    assert.equal(initialConversations.ok, true, JSON.stringify(initialConversations));
    assert.deepEqual(initialConversations.exceptions, []);
    assert.equal(initialConversations.defaultSharing, 'shared');

    // Validation and explicit confirmation.
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: false,
    })).code, 'confirm-required');
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: 'not-a-fish', sessionId: 'sess-a2', disabled: true, confirm: true,
    })).code, 'owner-required');
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: '   ', disabled: true, confirm: true,
    })).code, 'session-id-required');
    assert.equal((await service.setConversationSharing({
      workspaceId: 'not-a-workspace', ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    })).code, 'workspace-unavailable');
    assert.equal(await fsp.stat(exceptionPath(dir, workspace)).then(() => true).catch(() => false), false,
      'rejected switches create no exception file');

    const ledger = agentLedgerPath(dir, workspace, FISH_A);
    const beforeDisable = await fsp.readFile(ledger, 'utf8');
    const backupsBefore = await service.listBackups(workspace, FISH_A, { sessionId: 'sess-a2' });
    assert.ok(backupsBefore.agent.length > 0, 'enabling and recording created Agent backups');
    const backupName = backupsBefore.agent[0].name;

    clock.now += 60_000;
    const disabled = await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    });
    assert.equal(disabled.ok, true, JSON.stringify(disabled));
    assert.equal(disabled.changed, true);
    assert.equal(disabled.revision, 1);
    assert.equal(disabled.sharing, 'disabled');

    // File shape follows the agreed schema; the key is the console channel key + fish id.
    const rawBefore = await fsp.readFile(exceptionPath(dir, workspace), 'utf8');
    const stored = JSON.parse(rawBefore);
    assert.equal(stored.schema_version, 1);
    assert.equal(stored.kind, 'c-mood-conversation-sharing');
    assert.equal(stored.revision, 1);
    assert.equal(stored.updated_at, new Date(clock.now).toISOString());
    assert.equal(stored.exceptions.length, 1);
    assert.deepEqual(Object.keys(stored.exceptions[0]).sort(),
      ['channel_key', 'owner_id', 'sharing', 'updated_at', 'updated_by']);
    assert.equal(stored.exceptions[0].channel_key, `${workspace.id}|sess-a2`);
    assert.equal(stored.exceptions[0].owner_id, FISH_A);
    assert.equal(stored.exceptions[0].sharing, 'disabled');
    assert.equal(stored.exceptions[0].updated_by, 'owner');
    assert.equal(stored.exceptions[0].updated_at, new Date(clock.now).toISOString());

    // Idempotent switch keeps the revision and bytes unchanged.
    const repeat = await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    });
    assert.equal(repeat.ok, true, JSON.stringify(repeat));
    assert.equal(repeat.changed, false);
    assert.equal(repeat.revision, 1);
    assert.equal(await fsp.readFile(exceptionPath(dir, workspace), 'utf8'), rawBefore);

    // Conversation view filters by fish and exposes a derived session id.
    const conversationsA = await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_A });
    assert.equal(conversationsA.ok, true, JSON.stringify(conversationsA));
    assert.deepEqual(conversationsA.disabledSessionIds, ['sess-a2']);
    assert.equal(conversationsA.exceptions[0].session_id, 'sess-a2');
    assert.equal(conversationsA.exceptions[0].disabled, true);
    assert.deepEqual((await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_B })).exceptions, []);

    // Disabled conversation: Agent reads are not faked as missing or independent.
    const viewA2 = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(viewA2.ok, true, JSON.stringify(viewA2));
    assert.equal(viewA2.agent.status, 'conversation-sharing-disabled');
    assert.notEqual(viewA2.agent.status, 'missing');
    for (const key of ['events', 'derived', 'settings', 'backups']) {
      assert.equal(Object.prototype.hasOwnProperty.call(viewA2.agent, key), false, `disabled Agent view has no ${key}`);
    }
    assert.equal((await service.agentStateView(workspace, FISH_A, { sessionId: 'sess-a2' })).code,
      'conversation-sharing-disabled');
    // Object overload is accepted too.
    assert.equal((await service.agentStateView(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' })).code,
      'conversation-sharing-disabled');

    const backupsA2 = await service.listBackups(workspace, FISH_A, { sessionId: 'sess-a2' });
    assert.equal(backupsA2.ok, true, JSON.stringify(backupsA2));
    assert.equal(backupsA2.conversationSharing, 'disabled');
    assert.equal(backupsA2.agentHidden, true);
    assert.deepEqual(backupsA2.agent, []);
    assert.equal(backupsA2.user.length, backupsBefore.user.length);

    // Agent previews, restores and events are refused without touching the ledger.
    const previewBlocked = await service.previewAction(workspace, 'agent-settings', {
      baseline: { valence: 1, energy: 2, tension: 3 },
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(previewBlocked.ok, false);
    assert.equal(previewBlocked.code, 'conversation-sharing-disabled');
    assert.equal(previewBlocked.planId, undefined);
    const restoreBlocked = await service.previewAction(workspace, 'agent-restore-backup', { backupName }, {
      entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(restoreBlocked.code, 'conversation-sharing-disabled');
    const eventBlocked = await recordEvent(service, workspace, FISH_A, 'sess-a2', '不应写入');
    assert.equal(eventBlocked.ok, false);
    assert.equal(eventBlocked.code, 'conversation-sharing-disabled');
    assert.equal(await fsp.readFile(ledger, 'utf8'), beforeDisable,
      'disabling, refused previews/restores and refused events leave the Agent ledger bytes unchanged');

    // Other conversations of the same fish keep sharing; A1 writes stay invisible to disabled A2.
    const viewA1 = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a1' });
    assert.equal(viewA1.agent.status, 'ok');
    assert.equal(viewA1.agent.events.length, 1);
    assert.equal((await recordEvent(service, workspace, FISH_A, 'sess-a1', '鱼甲的第二个事件')).ok, true);
    const viewA2Again = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(viewA2Again.agent.status, 'conversation-sharing-disabled');
    assert.equal((await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a1' })).agent.events.length, 2);

    // Owner management view (explicit owner, no session) is unaffected.
    const managementView = await service.view(workspace, { ownerId: FISH_A });
    assert.equal(managementView.ok, true, JSON.stringify(managementView));
    assert.equal(managementView.agent.status, 'ok');
    assert.equal(managementView.agent.events.length, 2);
    assert.ok(managementView.agent.settings);
    assert.ok(managementView.agent.derived);
    const managementBackups = await service.listBackups(workspace, FISH_A);
    assert.ok(managementBackups.agent.length > 0, 'management still lists Agent backups');

    // User ledger and user-* actions are never blocked by an Agent conversation exception.
    const userPreview = await service.previewAction(workspace, 'user-add', {
      occurred_date: '2026-12-31', occurred_time: '09:00', time_zone: 'Asia/Shanghai', text: '用户自己的记录',
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(userPreview.ok, true, JSON.stringify(userPreview));
    const userApplied = await service.applyPlanAfterHostApproval(userPreview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(userApplied.ok, true, JSON.stringify(userApplied));
    assert.equal(userApplied.view.user.records.length, 1);
    assert.equal(userApplied.view.agent.status, 'conversation-sharing-disabled',
      'the post-apply view stays conversation-projected');
    assert.equal((await service.view(workspace, { ownerId: FISH_A })).user.records.length, 1);

    // Key includes the fish: another fish in the same channel never inherits A's exception.
    await enableAgent(service, workspace, FISH_B, 'sess-b1');
    const bDisabled = await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_B, sessionId: 'sess-a2', disabled: true, confirm: true,
    });
    assert.equal(bDisabled.ok, true, JSON.stringify(bDisabled));
    assert.equal((await service.view(workspace, { ownerId: FISH_B, sessionId: 'sess-a2' })).agent.status,
      'conversation-sharing-disabled');
    assert.equal((await service.view(workspace, { ownerId: FISH_B, sessionId: 'sess-b1' })).agent.status, 'ok',
      'B other conversations stay shared');
    // A's exception still applies (no channelRevision binding), even after B had one on the same channel.
    assert.equal((await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' })).agent.status,
      'conversation-sharing-disabled');
    assert.equal((await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_A })).exceptions[0].owner_id, FISH_A);
    assert.equal((await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_B })).exceptions[0].owner_id, FISH_B);

    // Restoration does not copy or delete records.
    const ledgerBeforeRestore = await fsp.readFile(ledger, 'utf8');
    const restored = await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: false, confirm: true,
    });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal(restored.changed, true);
    assert.equal(restored.sharing, 'shared');
    const viewRestored = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(viewRestored.agent.status, 'ok');
    assert.equal(viewRestored.agent.events.length, 2);
    assert.equal(await fsp.readFile(ledger, 'utf8'), ledgerBeforeRestore);
    const restoredConversations = await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_A });
    assert.deepEqual(restoredConversations.disabledSessionIds, []);
    assert.ok(restoredConversations.sharedSessionIds.includes('sess-a2'));

    // No "independent ledger" artifact is created anywhere under the fish directory.
    const agentDir = path.dirname(ledger);
    const files = await fsp.readdir(agentDir);
    assert.ok(files.every((name) => name === 'c-agent-state.json' || name.startsWith('c-agent-state.json.bak-')),
      `unexpected files in fish directory: ${files.join(', ')}`);
    assert.equal(files.some((name) => /conversation|independent/i.test(name)), false);
  });
});

test('W4 C: corrupt exception file fails closed on Agent conversation paths, keeps user ledger and management usable, and recovers when repaired', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'W4 C corrupt');
    const service = createCMoodService({ dataRoot: path.join(dir, 'c-mood'), ownerMode: true });
    await enableAgent(service, workspace, FISH_A, 'sess-a1');
    assert.equal((await recordEvent(service, workspace, FISH_A, 'sess-a1', '损坏前的事件')).ok, true);
    const userAdd = await service.previewAction(workspace, 'user-add', {
      occurred_date: '2026-12-31', occurred_time: null, time_zone: 'Asia/Shanghai', text: '用户记录',
    }, { entry: 'dashboard' });
    assert.equal((await service.applyPlanFromDashboard(userAdd.planId, {
      workspace, confirmationToken: userAdd.confirmationToken, ownerId: FISH_A,
    })).ok, true);
    const userAdd2 = await service.previewAction(workspace, 'user-add', {
      occurred_date: '2026-12-31', occurred_time: '08:00', time_zone: 'Asia/Shanghai', text: '用户记录二',
    }, { entry: 'dashboard' });
    assert.equal((await service.applyPlanFromDashboard(userAdd2.planId, {
      workspace, confirmationToken: userAdd2.confirmationToken, ownerId: FISH_A,
    })).ok, true);

    const file = exceptionPath(dir, workspace);
    await fsp.writeFile(file, '{not-json', 'utf8');
    const ledger = agentLedgerPath(dir, workspace, FISH_A);
    const bytes = await fsp.readFile(ledger, 'utf8');

    const viewUnavailable = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(viewUnavailable.ok, true, 'user ledger remains readable while the agent part fails closed');
    assert.equal(viewUnavailable.user.records.length, 2);
    assert.equal(viewUnavailable.agent.status, 'conversation-exception-unavailable');
    assert.equal(Object.prototype.hasOwnProperty.call(viewUnavailable.agent, 'events'), false);
    assert.equal((await service.agentStateView(workspace, FISH_A, { sessionId: 'sess-a2' })).code,
      'conversation-exception-unavailable');
    const backups = await service.listBackups(workspace, FISH_A, { sessionId: 'sess-a2' });
    assert.equal(backups.ok, true);
    assert.equal(backups.conversationSharing, 'unavailable');
    assert.equal(backups.conversationError, 'conversation-exception-unavailable');
    assert.equal(backups.agentHidden, true);
    assert.deepEqual(backups.agent, []);
    assert.ok(backups.user.length > 0);

    const preview = await service.previewAction(workspace, 'agent-settings', {
      baseline: { valence: 1, energy: 2, tension: 3 },
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(preview.code, 'conversation-exception-unavailable');
    const event = await recordEvent(service, workspace, FISH_A, 'sess-a2', '损坏期间不应写入');
    assert.equal(event.code, 'conversation-exception-unavailable');
    assert.equal(await fsp.readFile(ledger, 'utf8'), bytes);

    // user-* preview/apply still work in the same conversation while the exception file is unreadable.
    const userPreview = await service.previewAction(workspace, 'user-add', {
      occurred_date: '2026-12-31', occurred_time: '10:00', time_zone: 'Asia/Shanghai', text: '损坏期间的用户记录',
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(userPreview.ok, true, JSON.stringify(userPreview));
    const userApplied = await service.applyPlanAfterHostApproval(userPreview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(userApplied.ok, true, JSON.stringify(userApplied));
    assert.equal(userApplied.view.user.records.length, 3);
    assert.equal(userApplied.view.agent.status, 'conversation-exception-unavailable');

    // Management reads with an explicit owner (no session) never depend on the exception file.
    const management = await service.view(workspace, { ownerId: FISH_A });
    assert.equal(management.ok, true);
    assert.equal(management.agent.status, 'ok');
    assert.equal(management.agent.events.length, 1);
    assert.ok((await service.listBackups(workspace, FISH_A)).agent.length > 0);
    assert.equal((await service.conversationView({ workspaceId: workspace.id, ownerId: FISH_A })).code,
      'conversation-exception-unavailable');
    const switchAttempt = await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    });
    assert.equal(switchAttempt.code, 'conversation-exception-unavailable');
    assert.equal(await fsp.readFile(file, 'utf8'), '{not-json', 'a corrupt exception file is never overwritten');

    // Repair by removing the corrupt file: default sharing returns.
    await fsp.unlink(file);
    const recovered = await service.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(recovered.agent.status, 'ok');
    assert.equal(recovered.agent.events.length, 1);
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    })).ok, true);
  });
});

test('W4 C: in-flight previews are rechecked when sharing is disabled, and the exception survives restart', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'W4 C restart');
    const dataRoot = path.join(dir, 'c-mood');
    const service = createCMoodService({ dataRoot, ownerMode: true });
    await enableAgent(service, workspace, FISH_A, 'sess-a1');

    // Preview while shared, then disable before applying.
    const preview = await service.previewAction(workspace, 'agent-settings', {
      baseline: { valence: 60, energy: 60, tension: 40 },
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a2', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    })).ok, true);
    const ledger = agentLedgerPath(dir, workspace, FISH_A);
    const bytes = await fsp.readFile(ledger, 'utf8');
    const blocked = await service.applyPlanAfterHostApproval(preview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'conversation-sharing-disabled');
    assert.equal(await fsp.readFile(ledger, 'utf8'), bytes);

    // Restore sharing: the same still-valid plan can apply and the original ledger is updated in place.
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: false, confirm: true,
    })).ok, true);
    const applied = await service.applyPlanAfterHostApproval(preview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.view.agent.status, 'ok');
    assert.equal(applied.view.agent.settings.baseline.valence, 60);

    // Restart: exception persists for A2, A1 stays shared.
    assert.equal((await service.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: true, confirm: true,
    })).ok, true);
    const restarted = createCMoodService({ dataRoot, ownerMode: true });
    assert.equal((await restarted.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' })).agent.status,
      'conversation-sharing-disabled');
    assert.equal((await restarted.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a1' })).agent.status, 'ok');
    assert.equal((await restarted.agentStateView(workspace, FISH_A, { sessionId: 'sess-a2' })).code,
      'conversation-sharing-disabled');
    assert.equal((await restarted.view(workspace, { ownerId: FISH_A })).agent.settings.baseline.valence, 60);

    // Restore sharing and restart again: shared state also persists.
    assert.equal((await restarted.setConversationSharing({
      workspaceId: workspace.id, ownerId: FISH_A, sessionId: 'sess-a2', disabled: false, confirm: true,
    })).ok, true);
    const restartedAgain = createCMoodService({ dataRoot, ownerMode: true });
    const sharedAgain = await restartedAgain.view(workspace, { ownerId: FISH_A, sessionId: 'sess-a2' });
    assert.equal(sharedAgain.agent.status, 'ok');
    assert.equal(sharedAgain.agent.settings.baseline.valence, 60);
  });
});

test('W4 C: exceptions are workspace-local and dashboard/agent previews are never blocked by a conversation switch', async () => {
  await withTempDir(async (dir) => {
    const one = path.join(dir, 'one'); const two = path.join(dir, 'two');
    await fsp.mkdir(one, { recursive: true }); await fsp.mkdir(two, { recursive: true });
    const wsOne = makeWorkspaceIdentity(one, 'W4 C one');
    const wsTwo = makeWorkspaceIdentity(two, 'W4 C two');
    const dataRoot = path.join(dir, 'c-mood');
    const service = createCMoodService({ dataRoot, ownerMode: true });
    await enableAgent(service, wsOne, FISH_A, 'sess-1');
    await enableAgent(service, wsTwo, FISH_A, 'sess-1');
    assert.equal((await service.setConversationSharing({
      workspaceId: wsOne.id, ownerId: FISH_A, sessionId: 'sess-1', disabled: true, confirm: true,
    })).ok, true);
    assert.equal((await service.view(wsOne, { ownerId: FISH_A, sessionId: 'sess-1' })).agent.status,
      'conversation-sharing-disabled');
    assert.equal((await service.view(wsTwo, { ownerId: FISH_A, sessionId: 'sess-1' })).agent.status, 'ok',
      'the same session id in another workspace is unaffected');
    assert.deepEqual((await service.conversationView({ workspaceId: wsTwo.id, ownerId: FISH_A })).exceptions, []);

    // Dashboard entry previews/applies for agent-* ignore conversation exceptions.
    const dash = await service.previewAction(wsOne, 'agent-disable', {}, { entry: 'dashboard', ownerId: FISH_A });
    assert.equal(dash.ok, true, JSON.stringify(dash));
    const dashApplied = await service.applyPlanFromDashboard(dash.planId, {
      workspace: wsOne, confirmationToken: dash.confirmationToken, ownerId: FISH_A,
    });
    assert.equal(dashApplied.ok, true, JSON.stringify(dashApplied));
    assert.equal(dashApplied.view.agent.enabled, false);
  });
});
