import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { createContinuityService } from '../src/host/continuity-service.js';
import { createIntegrationService } from '../src/host/integration-service.js';

const T0 = Date.parse('2026-12-31T00:00:00Z');
const ALL = { read: true, sample: true, export: true, sendToModel: true, apply: true };
const SCOPE = { workspaceId: 'ws-1', sessionId: 'sess-1', contextAudience: 'owner' };
function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-03-indirect-')); }

function createDirectory(sessionId) {
  const state = { ownerId: 'fish-a', revision: 1, sessionId, workspaceId: 'ws-1' };
  function resolve(scope = {}) {
    if (!scope || typeof scope.sessionId !== 'string' || !scope.sessionId) return { ok: false, code: 'scope-required' };
    if (scope.sessionId !== state.sessionId) return { ok: false, code: 'channel-not-bound' };
    if (typeof scope.workspaceId === 'string' && scope.workspaceId && scope.workspaceId !== state.workspaceId) {
      return { ok: false, code: 'workspace-mismatch' };
    }
    return {
      ok: true, individualId: state.ownerId, workspaceId: state.workspaceId, sessionId: state.sessionId,
      channelKey: `${state.workspaceId}|${state.sessionId}`, channelId: `ch-${state.sessionId}`, channelRevision: state.revision,
    };
  }
  function bind(ownerId) { state.ownerId = ownerId; state.revision += 1; }
  return { state, resolve, bind };
}

function verifyOwnerFrom(directory) {
  return async (ownerId, target) => {
    if (!['fish-a', 'fish-b'].includes(ownerId)) return { ok: false, code: 'owner-missing' };
    if (target?.channelKey) {
      const current = directory.resolve({ workspaceId: target.workspaceId, sessionId: target.sessionId });
      if (!current.ok) return { ok: false, code: current.code };
      if (current.individualId !== ownerId) return { ok: false, code: 'owner-channel-changed' };
      if (target.channelRevision !== undefined && target.channelRevision !== null
        && current.channelRevision !== target.channelRevision) return { ok: false, code: 'owner-channel-changed' };
    }
    return { ok: true };
  };
}

async function addPersona(service, ownerId, input, action = 'source-add') {
  const target = { individualId: ownerId };
  const plan = await service.previewAction(action, input, { entry: 'dashboard', actor: 'user', ownerId, target });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  const applied = await service.applyPlanFromDashboard(plan.planId, { confirmationToken: plan.confirmationToken, ownerId, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function removePersona(service, ownerId, action, idKey, id, directory) {
  const target = directory.resolve(SCOPE);
  assert.equal(target.ok, true, JSON.stringify(target));
  const plan = await service.previewAction(action, { [idKey]: id }, { entry: 'dashboard', actor: 'user', ownerId, target });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  const applied = await service.applyPlanFromDashboard(plan.planId, { confirmationToken: plan.confirmationToken, ownerId, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

function snapshotView(service, ownerId) {
  return service.view(ownerId).then((view) => JSON.stringify({ sources: view.sources, preferences: view.preferences }));
}

test('R2-03 continuity: sampling, snapshot apply, rollback and resume stay with the original owner; rebind and A→B→A invalidate old confirmations', async () => {
  const dir = temp();
  const directory = createDirectory('sess-1');
  const statePath = path.join(dir, 'persona', 'state.json');
  const persona = createPersonaService({ statePath, now: () => T0, verifyOwner: verifyOwnerFrom(directory) });
  await addPersona(persona, 'fish-a', { label: '甲', key: 'base', text: 'MARK_A_BASE' });
  await addPersona(persona, 'fish-a', { text: 'MARK_A_PREF', scope: 'work' }, 'preference-add');
  await addPersona(persona, 'fish-b', { label: '乙', key: 'base', text: 'MARK_B_BASE' });
  await addPersona(persona, 'fish-b', { text: 'MARK_B_PREF', scope: 'global' }, 'preference-add');

  let armed = false;
  const continuity = createContinuityService({
    statePath: path.join(dir, 'continuity-state.json'), persona, now: () => T0,
    resolvePersonaOwner: async (scope) => directory.resolve(scope),
    faults: { throwBeforeEffect(index) { if (armed && index === 1) { armed = false; throw new Error('synthetic interruption'); } } },
  });

  const baselinePreview = await continuity.previewBaseline({
    ...SCOPE, individualLabel: '甲连续性档案', sourceGroups: ['I'], authorize: ALL,
  });
  assert.equal(baselinePreview.ok, true, JSON.stringify(baselinePreview));
  assert.match(JSON.stringify(baselinePreview.items), /MARK_A_BASE/);
  assert.doesNotMatch(JSON.stringify(baselinePreview.items), /MARK_B_/);
  const baselineApplied = await continuity.applyBaseline({
    previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true,
  });
  assert.equal(baselineApplied.ok, true, JSON.stringify(baselineApplied));
  const baselineView = await continuity.view({ workspaceId: 'ws-1' });
  assert.equal(baselineView.baselines[0].personaOwnerId, 'fish-a');
  assert.doesNotMatch(JSON.stringify(baselineView.baselines[0].items), /MARK_B_/);

  const snapshotPreview = await continuity.previewSnapshot({ workspaceId: 'ws-1', baselineId: baselineApplied.baselineId, includeCopies: true });
  assert.equal(snapshotPreview.ok, true, JSON.stringify(snapshotPreview));
  const snapshotApplied = await continuity.applySnapshot({
    previewId: snapshotPreview.previewId, confirmationToken: snapshotPreview.confirmationToken, confirm: true,
  });
  assert.equal(snapshotApplied.ok, true, JSON.stringify(snapshotApplied));

  const aBefore = await persona.view('fish-a');
  await removePersona(persona, 'fish-a', 'source-remove', 'sourceId', aBefore.sources[0].id, directory);
  await removePersona(persona, 'fish-a', 'preference-remove', 'preferenceId', aBefore.preferences[0].id, directory);
  const aEmpty = await snapshotView(persona, 'fish-a');
  const bBefore = await snapshotView(persona, 'fish-b');

  const preview1 = await continuity.previewApply({ ...SCOPE, snapshotId: snapshotApplied.snapshotId });
  assert.equal(preview1.ok, true, JSON.stringify(preview1));
  assert.equal(preview1.readyToApply, true, JSON.stringify(preview1));
  assert.equal(preview1.effects.length, 2);

  directory.bind('fish-b');
  const toB = await continuity.applyAdaptation({ previewId: preview1.previewId, confirmationToken: preview1.confirmationToken, confirm: true });
  assert.equal(toB.ok, false);
  assert.equal(toB.code, 'persona-owner-changed');
  assert.equal(await snapshotView(persona, 'fish-a'), aEmpty);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);
  assert.equal((await continuity.view({ workspaceId: 'ws-1' })).adaptations.length, 0);

  directory.bind('fish-a');
  assert.equal(directory.state.revision, 3);
  const backToA = await continuity.applyAdaptation({ previewId: preview1.previewId, confirmationToken: preview1.confirmationToken, confirm: true });
  assert.equal(backToA.ok, false);
  assert.equal(backToA.code, 'persona-owner-target-changed', 'A→B→A changes the channel generation so the old confirmation stays invalid');
  assert.equal(await snapshotView(persona, 'fish-a'), aEmpty);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const preview2 = await continuity.previewApply({ ...SCOPE, snapshotId: snapshotApplied.snapshotId });
  assert.equal(preview2.ok, true, JSON.stringify(preview2));
  assert.equal(preview2.readyToApply, true, JSON.stringify(preview2));
  const applied = await continuity.applyAdaptation({ previewId: preview2.previewId, confirmationToken: preview2.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  const aAfter = await persona.view('fish-a');
  assert.match(aAfter.effectivePrompt, /MARK_A_BASE/);
  assert.match(aAfter.effectivePrompt, /MARK_A_PREF/);
  assert.doesNotMatch(aAfter.effectivePrompt, /MARK_B_/);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const rollbackPreview = await continuity.previewRollback({ adaptationId: applied.adaptationId, workspaceId: 'ws-1' });
  assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
  const aApplied = await snapshotView(persona, 'fish-a');
  directory.bind('fish-b');
  const rollbackToB = await continuity.applyRollback({ previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true });
  assert.equal(rollbackToB.ok, false);
  assert.equal(rollbackToB.code, 'persona-owner-changed');
  assert.equal(await snapshotView(persona, 'fish-a'), aApplied);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  directory.bind('fish-a');
  const rollbackBackToA = await continuity.applyRollback({ previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true });
  assert.equal(rollbackBackToA.ok, false);
  assert.equal(rollbackBackToA.code, 'persona-owner-target-changed');
  assert.equal(await snapshotView(persona, 'fish-a'), aApplied);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const rollbackFresh = await continuity.previewRollback({ adaptationId: applied.adaptationId, workspaceId: 'ws-1' });
  assert.equal(rollbackFresh.ok, true, JSON.stringify(rollbackFresh));
  const rolledBack = await continuity.applyRollback({ previewId: rollbackFresh.previewId, confirmationToken: rollbackFresh.confirmationToken, confirm: true });
  assert.equal(rolledBack.ok, true, JSON.stringify(rolledBack));
  assert.equal(rolledBack.status, 'rolled-back');
  assert.equal(await snapshotView(persona, 'fish-a'), aEmpty);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const resumeBaseline = await continuity.previewBaseline({
    ...SCOPE, individualLabel: '恢复测试', sourceGroups: [],
    authorize: ALL,
    manualItems: [
      { group: 'preference', key: 'resume-pref', label: '恢复偏好', text: 'RESUME_A_PREF', sampleKind: 'summary', subject: 'user', audience: ['owner'], allowedPurposes: ['apply'] },
      { group: 'expression', key: 'resume-source', label: '恢复来源', text: 'RESUME_A_SOURCE', sampleKind: 'summary', subject: 'agent', audience: ['owner'], allowedPurposes: ['apply'] },
    ],
  });
  assert.equal(resumeBaseline.ok, true, JSON.stringify(resumeBaseline));
  const resumeBaselineApplied = await continuity.applyBaseline({ previewId: resumeBaseline.previewId, confirmationToken: resumeBaseline.confirmationToken, confirm: true });
  assert.equal(resumeBaselineApplied.ok, true, JSON.stringify(resumeBaselineApplied));
  const resumeSnapshot = await continuity.previewSnapshot({ workspaceId: 'ws-1', baselineId: resumeBaselineApplied.baselineId, includeCopies: true });
  assert.equal(resumeSnapshot.ok, true, JSON.stringify(resumeSnapshot));
  const resumeSnapshotApplied = await continuity.applySnapshot({ previewId: resumeSnapshot.previewId, confirmationToken: resumeSnapshot.confirmationToken, confirm: true });
  assert.equal(resumeSnapshotApplied.ok, true, JSON.stringify(resumeSnapshotApplied));
  const resumeApplyPreview = await continuity.previewApply({ ...SCOPE, snapshotId: resumeSnapshotApplied.snapshotId });
  assert.equal(resumeApplyPreview.ok, true, JSON.stringify(resumeApplyPreview));
  assert.equal(resumeApplyPreview.readyToApply, true, JSON.stringify(resumeApplyPreview));
  armed = true;
  const interrupted = await continuity.applyAdaptation({ previewId: resumeApplyPreview.previewId, confirmationToken: resumeApplyPreview.confirmationToken, confirm: true });
  assert.equal(interrupted.ok, false);
  assert.equal(interrupted.code, 'apply-interrupted');
  assert.equal(interrupted.adaptationId !== undefined, true);
  const aPartial = await persona.view('fish-a');
  assert.match(aPartial.effectivePrompt, /RESUME_A_PREF/);
  assert.doesNotMatch(aPartial.effectivePrompt, /RESUME_A_SOURCE/);
  const aPartialJson = await snapshotView(persona, 'fish-a');
  directory.bind('fish-b');
  const resumeToB = await continuity.resumeAdaptation({ adaptationId: interrupted.adaptationId, confirm: true, workspaceId: 'ws-1' });
  assert.equal(resumeToB.ok, false);
  assert.equal(resumeToB.code, 'persona-owner-changed');
  assert.equal(await snapshotView(persona, 'fish-a'), aPartialJson);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  directory.bind('fish-a');
  const resumeBackToA = await continuity.resumeAdaptation({ adaptationId: interrupted.adaptationId, confirm: true, workspaceId: 'ws-1' });
  assert.equal(resumeBackToA.ok, false);
  assert.equal(resumeBackToA.code, 'persona-owner-target-changed');
  assert.equal(await snapshotView(persona, 'fish-a'), aPartialJson);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  directory.bind('fish-b');
  const legacy = await persona.previewAction('source-add', { label: '旧全局', key: 'legacy', text: 'LEGACY_MARK' }, { entry: 'dashboard', actor: 'user' });
  assert.equal(legacy.ok, true, JSON.stringify(legacy));
  const legacyApplied = await persona.applyPlanFromDashboard(legacy.planId, { confirmationToken: legacy.confirmationToken });
  assert.equal(legacyApplied.ok, true, JSON.stringify(legacyApplied));
  directory.bind('fish-a');
  const unboundDirectory = createDirectory('sess-1');
  unboundDirectory.state.ownerId = 'fish-a';
  unboundDirectory.resolve = () => ({ ok: false, code: 'channel-not-bound' });
  const unboundContinuity = createContinuityService({
    statePath: path.join(dir, 'continuity-unbound-state.json'), persona, now: () => T0,
    resolvePersonaOwner: async (scope) => unboundDirectory.resolve(scope),
  });
  const denied = await unboundContinuity.previewBaseline({ ...SCOPE, sourceGroups: ['I'], authorize: ALL });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'channel-not-bound');
  const openedAgain = createPersonaService({ statePath, now: () => T0 });
  assert.equal(openedAgain.promptText('fish-a').includes('LEGACY_MARK'), false);
  continuity.close();
});

test('R2-03 integration: onboarding, wish and undo carry the original owner; rebind fails closed and later confirmation still works for the same owner', async () => {
  const dir = temp();
  const directory = createDirectory('sess-int');
  const persona = createPersonaService({
    statePath: path.join(dir, 'persona', 'state.json'), now: () => T0, verifyOwner: verifyOwnerFrom(directory),
  });
  await addPersona(persona, 'fish-a', { label: '甲', key: 'base', text: 'INT_A_BASE' });
  await addPersona(persona, 'fish-b', { label: '乙', key: 'base', text: 'INT_B_BASE' });
  const integration = createIntegrationService({
    statePath: path.join(dir, 'integration-state.json'), now: () => T0, persona,
    resolvePersonaOwner: async (scope) => directory.resolve(scope),
  });
  const scope = { workspaceId: 'ws-1', sessionId: 'sess-int', contextAudience: 'owner' };
  const bBefore = await snapshotView(persona, 'fish-b');

  const onboarding = await integration.onboardingPlan({
    presetId: 'custom', capabilityIds: ['persona'], timeZone: 'UTC', scope,
  });
  assert.equal(onboarding.ok, true, JSON.stringify(onboarding));
  assert.equal(onboarding.plan.items.some((item) => item.module === 'I'), true);
  assert.equal(onboarding.plan.personaOwnerId, 'fish-a');

  directory.bind('fish-b');
  const shifted = await integration.planApply(onboarding.plan.planId, { confirm: true, scope });
  assert.equal(shifted.ok, false);
  assert.equal(shifted.code, 'persona-owner-changed');
  assert.equal(JSON.stringify((await persona.view('fish-a')).preferences), '[]');
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  directory.bind('fish-a');
  const stillInvalid = await integration.planApply(onboarding.plan.planId, { confirm: true, scope });
  assert.equal(stillInvalid.ok, false);
  assert.equal(stillInvalid.code, 'plan-invalidated');
  assert.equal(JSON.stringify((await persona.view('fish-a')).preferences), '[]');
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const wish = await integration.wishFormPreview({
    scope, selectedModules: ['persona'], preference: { text: 'INT_WISH_PREF', scope: 'global' },
  });
  assert.equal(wish.ok, true, JSON.stringify(wish));
  assert.equal(wish.plan.personaOwnerId, 'fish-a');
  const applied = await integration.planApply(wish.plan.planId, { confirm: true, scope });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal((await persona.view('fish-a')).preferences.some((item) => item.text === 'INT_WISH_PREF'), true);
  assert.equal((await persona.view('fish-b')).preferences.some((item) => item.text === 'INT_WISH_PREF'), false);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);
  const aApplied = await snapshotView(persona, 'fish-a');

  directory.bind('fish-b');
  const undoPreviewToB = await integration.planUndoPreview(wish.plan.planId, { scope });
  assert.equal(undoPreviewToB.ok, true, JSON.stringify(undoPreviewToB));
  assert.equal(undoPreviewToB.items[0].status, 'conflict');
  assert.equal(undoPreviewToB.items[0].reason, 'persona-owner-changed');
  const undoToB = await integration.planUndoApply(wish.plan.planId, { confirm: true, scope });
  assert.equal(undoToB.ok, false);
  assert.equal(undoToB.code, 'undo-conflict');
  assert.equal(await snapshotView(persona, 'fish-a'), aApplied);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  directory.bind('fish-a');
  const undoPreviewFresh = await integration.planUndoPreview(wish.plan.planId, { scope });
  assert.equal(undoPreviewFresh.ok, true, JSON.stringify(undoPreviewFresh));
  assert.equal(undoPreviewFresh.items[0].status, 'available');
  const undone = await integration.planUndoApply(wish.plan.planId, { confirm: true, scope });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.reverted, 1);
  assert.equal((await persona.view('fish-a')).preferences.some((item) => item.text === 'INT_WISH_PREF'), false);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);

  const agentProposal = await integration.agentPropose({
    items: [{ type: 'persona.preference', text: 'INT_AGENT_PREF' }],
    rationale: 'owner test', title: 'Agent proposal', scope,
  }, scope);
  assert.equal(agentProposal.ok, true, JSON.stringify(agentProposal));
  assert.equal(agentProposal.plan.personaOwnerId, 'fish-a');
  directory.bind('fish-b');
  const agentToB = await integration.planApply(agentProposal.plan.planId, { confirm: true, scope });
  assert.equal(agentToB.ok, false);
  assert.equal(agentToB.code, 'persona-owner-changed');
  assert.equal((await persona.view('fish-a')).preferences.some((item) => item.text === 'INT_AGENT_PREF'), false);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);
  directory.bind('fish-a');
  const invalidatedAgent = await integration.planApply(agentProposal.plan.planId, { confirm: true, scope });
  assert.equal(invalidatedAgent.ok, false);
  assert.equal(invalidatedAgent.code, 'plan-invalidated', 'the old agent confirmation stays invalid even after binding back to A');
  const agentProposalAgain = await integration.agentPropose({
    items: [{ type: 'persona.preference', text: 'INT_AGENT_PREF' }],
    rationale: 'owner test again', title: 'Fresh agent proposal', scope,
  }, scope);
  assert.equal(agentProposalAgain.ok, true, JSON.stringify(agentProposalAgain));
  const agentApplied = await integration.planApply(agentProposalAgain.plan.planId, { confirm: true, scope });
  assert.equal(agentApplied.ok, true, JSON.stringify(agentApplied));
  assert.equal((await persona.view('fish-a')).preferences.some((item) => item.text === 'INT_AGENT_PREF'), true);
  assert.equal(await snapshotView(persona, 'fish-b'), bBefore);
  assert.equal(fs.existsSync(path.join(dir, 'integration-state.json')), true);
});
