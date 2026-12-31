import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';

const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa419-c-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function enableAgent(service, workspace, ownerId, revision = 1) {
  const preview = await service.previewAction(workspace, 'agent-enable', {}, {
    entry: 'conversation', actor: 'agent', sessionId: 'sess-a', ownerId, bindingRevision: revision,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPlanAfterHostApproval(preview.planId, {
    workspace, approvalOutcome: 'allowed-once', ownerId, bindingRevision: revision,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

test('PA419-01/02: same workspace two fish have independent Agent ledgers; same fish shares across bound conversations', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'PA419 C');
    const service = createCMoodService({ dataRoot: path.join(dir, 'c-mood'), ownerMode: true });
    const noOwner = await service.view(workspace);
    assert.equal(noOwner.ok, true);
    assert.equal(noOwner.agent.status, 'owner-required');
    assert.equal((await service.agentStateView(workspace)).code, 'owner-required');

    await enableAgent(service, workspace, FISH_A);
    const event = await service.recordAgentEvent(workspace, {
      summary: '鱼甲自己的事件', appraisal: '平静', impact: { valence: 10, energy: -5, tension: 0 },
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(event.ok, true, JSON.stringify(event));

    const viewA1 = await service.view(workspace, { ownerId: FISH_A });
    assert.equal(viewA1.agent.status, 'ok');
    assert.equal(viewA1.agent.enabled, true);
    assert.equal(viewA1.agent.events.length, 1);
    assert.equal(viewA1.agent.events[0].summary, '鱼甲自己的事件');
    assert.equal(viewA1.agent.events[0].source.session_id, 'sess-a');

    // Same fish, another explicitly bound conversation reads the same Agent ledger.
    const viewA2 = await service.agentStateView(workspace, FISH_A);
    assert.equal(viewA2.ok, true);
    assert.equal(viewA2.agent.events.length, 1);

    const viewB = await service.view(workspace, { ownerId: FISH_B });
    assert.equal(viewB.ok, true);
    assert.equal(viewB.agent.status, 'missing');
    assert.equal(viewB.agent.events.length, 0);

    // User mood stays workspace-shared regardless of the fish selection.
    const user = await service.previewAction(workspace, 'user-add', {
      occurred_date: '2026-12-31', occurred_time: '09:00', time_zone: 'Asia/Shanghai', text: '用户自己的记录',
    }, { entry: 'dashboard' });
    assert.equal((await service.applyPlanFromDashboard(user.planId, { workspace, confirmationToken: user.confirmationToken })).ok, true);
    for (const ownerId of [null, FISH_A, FISH_B]) {
      const view = await service.view(workspace, { ownerId });
      assert.equal(view.user.records.length, 1, 'user ledger is shared by workspace');
    }
  });
});

test('PA419-01/02: preview binds fish and channel generation; applying as another fish or after rebind fails', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'PA419 C bind');
    const service = createCMoodService({ dataRoot: path.join(dir, 'c-mood'), ownerMode: true });
    await enableAgent(service, workspace, FISH_A);

    const preview = await service.previewAction(workspace, 'agent-settings', {
      baseline: { valence: 60, energy: 60, tension: 40 },
    }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-a', ownerId: FISH_A, bindingRevision: 1 });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.plan.ownerId, FISH_A);
    assert.equal(preview.plan.bindingRevision, 1);

    const asB = await service.applyPlanAfterHostApproval(preview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_B, bindingRevision: 1,
    });
    assert.equal(asB.code, 'owner-mismatch');

    const rebound = await service.applyPlanAfterHostApproval(preview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 2,
    });
    assert.equal(rebound.code, 'binding-changed');

    const applied = await service.applyPlanAfterHostApproval(preview.planId, {
      workspace, approvalOutcome: 'allowed-once', ownerId: FISH_A, bindingRevision: 1,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.view.agent.settings.baseline.valence, 60);
    assert.equal(applied.view.agent.ownerId, undefined, 'owner is on the ledger/view envelope, not copied into defaults');
    const b = await service.view(workspace, { ownerId: FISH_B });
    assert.equal(b.agent.status, 'missing');
  });
});

test('PA419-09: the 4.18 workspace-level Agent ledger is preserved byte-for-byte and never read by owner-mode code', async () => {
  await withTempDir(async (dir) => {
    const workspace = makeWorkspaceIdentity(dir, 'PA419 legacy');
    const legacy = createCMoodService({ dataRoot: path.join(dir, 'c-mood') });
    const enable = await legacy.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard' });
    assert.equal((await legacy.applyPlanFromDashboard(enable.planId, { workspace, confirmationToken: enable.confirmationToken })).ok, true);
    const legacyPath = path.join(dir, 'c-mood', workspace.id, 'c-agent-state.json');
    const before = await fsp.readFile(legacyPath, 'utf8');

    const service = createCMoodService({ dataRoot: path.join(dir, 'c-mood'), ownerMode: true });
    await enableAgent(service, workspace, FISH_A);
    for (const ownerId of [null, FISH_A, FISH_B]) await service.view(workspace, { ownerId });
    const after = await fsp.readFile(legacyPath, 'utf8');
    assert.equal(after, before, 'legacy Agent ledger is not rewritten or deleted');
    assert.equal((await service.view(workspace, { ownerId: FISH_A })).agent.events.length, 0);
    const ownerLedger = path.join(dir, 'c-mood', workspace.id, 'agents', FISH_A, 'c-agent-state.json');
    assert.ok((await fsp.stat(ownerLedger)).isFile());
    assert.notEqual(await fsp.readFile(ownerLedger, 'utf8'), before);
  });
});
