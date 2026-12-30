import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createAuthorizationCenterService } from '../src/host/authorization-center-service.js';
import { createSoulheartAuthorizationTools } from '../src/host/authorization-center-tools.js';
import { TOOL_OPERATION_IDS, operationForTool, interpretWish, previewPreset } from '../src/core/authorization-policy.js';

const W = 'ws_test_workspace';
const S1 = 'sess-1';
const S2 = 'sess-2';

async function makeHarness({ now = () => 1_800_000_000_000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-auth418-'));
  const clock = { value: now() };
  const views = createConsoleViewService({
    viewsPath: path.join(dir, 'console-views.json'),
    now: () => clock.value,
    verifyTarget: async (target) => ({
      ok: true,
      verified: { workspaceId: target.workspaceId, sessionId: target.sessionId, workspaceName: '测试工作区', sessionLabel: `会话 ${target.sessionId}` },
    }),
  });
  const a = (await views.createIndividual({ label: '甲', emoji: '🐟' })).individual.individualId;
  const b = (await views.createIndividual({ label: '甲', emoji: '🐳' })).individual.individualId;
  const bind = await views.bindChannelPreview({ individualId: a, target: { workspaceId: W, sessionId: S1 } });
  assert.equal(bind.ok, true);
  assert.equal((await views.bindChannelApply({ previewId: bind.previewId })).ok, true);
  const bind2 = await views.bindChannelPreview({ individualId: b, target: { workspaceId: W, sessionId: S2 } });
  assert.equal((await views.bindChannelApply({ previewId: bind2.previewId })).ok, true);
  let valid = { [S1]: true, [S2]: true };
  const center = createAuthorizationCenterService({
    statePath: path.join(dir, 'authorization-center.json'),
    now: () => clock.value,
    directory: () => views.catalog(),
    verifyChannel: async (workspaceId, sessionId) => {
      if (!(sessionId in valid)) return { ok: false };
      return { ok: true, valid: valid[sessionId] };
    },
    readModuleState: async (operation) => {
      if (operation === 'f.diary.autonomous-write') return { allowed: true, basis: 'test-module-on' };
      if (operation === 'life.share') return { allowed: false, code: 'life-share-disabled' };
      return {};
    },
    pauseRuntime: async ({ scope, scopes }) => ({
      ok: true,
      items: [
        { key: 'G-proactive:test', module: 'G-proactive', status: 'paused', scope: scopes[0] ?? 'installation', versionAfter: 7 },
        { key: 'F:timed-review', module: 'F', status: 'skipped', reason: 'not-pausable' },
        ...(scope === 'global' ? [{ key: 'A:heartbeat', module: 'A', status: 'failed', reason: 'test-fail' }] : []),
      ],
    }),
    resumeRuntime: async ({ items }) => ({
      ok: true,
      items: items.map((item) => ({ key: item.key, module: item.module, status: item.status === 'paused' ? 'resumed' : 'skipped', reason: item.status === 'paused' ? null : 'not-paused-by-this-batch' })),
    }),
  });
  return { dir, clock, views, center, a, b, valid };
}

async function applyPreview(center, preview, { confirm = true, token = true } = {}) {
  return await center.apply({ previewId: preview.previewId, confirmationToken: token === true ? preview.confirmationToken : 'wrong', confirm });
}

async function currentSession(views, individualId) {
  const catalog = await views.catalog();
  const channel = catalog.channels.find((item) => item.individualId === individualId && item.status === 'active');
  return { workspaceId: channel.workspaceId, sessionId: channel.sessionId, channelKey: channel.channelKey };
}

test('Q646/Q647/Q648/Q649: central rules are per stable individual + verified channel; five modes affect decisions', async () => {
  const h = await makeHarness();
  const session = await currentSession(h.views, h.a);
  assert.equal(session.channelKey, `${W}|${S1}`);
  const direct = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(direct.ok, true);
  assert.equal(direct.target.individualId, h.a);
  assert.ok(direct.items.some((item) => item.operation === 'f.diary.autonomous-write'));
  const base = direct.items.find((item) => item.operation === 'f.diary.autonomous-write');
  assert.equal(base.status, 'executable'); // module reader says on; no rule yet
  assert.equal(base.ruleMode, null);

  // session mode preview/confirm
  const sessionPreview = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'session', reason: 'test session' });
  assert.equal(sessionPreview.ok, true);
  assert.equal(sessionPreview.items[0].before, 'inherit');
  assert.equal(sessionPreview.items[0].after, 'session');
  assert.equal(await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 }).then((r) => r.allow), true);
  const applied = await applyPreview(h.center, sessionPreview);
  assert.equal(applied.ok, true);
  assert.equal(applied.applied.length, 1);
  const view1 = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  const rule1 = view1.rules.find((rule) => rule.operation === 'f.diary.autonomous-write');
  assert.equal(rule1.mode, 'session');
  assert.equal(rule1.status, 'active');
  assert.equal(rule1.channelKey, session.channelKey);
  // second individual has no such rule and remains on its module state
  const other = await h.center.view({ individualId: h.b });
  assert.equal(other.rules.some((rule) => rule.operation === 'f.diary.autonomous-write'), false);
  // same fish, different channel gets only its own channel rule: no second channel yet
  // session invalid -> review-required, not inherited to another fish
  h.valid[S1] = false;
  const invalid = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(invalid.rules[0].status, 'expired');
  assert.equal(invalid.rules[0].reason, 'session-unavailable');
  h.valid[S1] = true;
  // timed expiry at boundary
  const timed = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'timed', expiresAtUtcMs: h.clock.value + 60000 });
  assert.equal(timed.items[0].after, 'timed');
  assert.equal((await applyPreview(h.center, timed)).ok, true);
  const beforeExpiry = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(beforeExpiry.allow, true);
  h.clock.value += 60000;
  const expired = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(expired.allow, false);
  assert.equal(expired.code, 'authorization-expired');
  // forbid wins, ask requires confirmation
  const forbid = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'forbid' });
  assert.equal((await applyPreview(h.center, forbid)).ok, true);
  const forbidden = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(forbidden.allow, false);
  assert.equal(forbidden.code, 'authorization-forbid');
  const ask = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'ask' });
  assert.equal((await applyPreview(h.center, ask)).ok, true);
  const asked = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(asked.allow, false);
  assert.equal(asked.code, 'authorization-ask');
  // longterm and revoke
  const longterm = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'longterm' });
  assert.equal((await applyPreview(h.center, longterm)).ok, true);
  const active = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(active.allow, true);
  const revoked = await h.center.revoke({ individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', confirm: true });
  assert.equal(revoked.ok, true);
  const afterRevoke = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(afterRevoke.rules.some((rule) => rule.operation === 'f.diary.autonomous-write' && !rule.revokedAt), false);
  // revoked rule does not become an explicit forbid
  const inherited = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(inherited.allow, true);
  assert.equal(inherited.ruleMode, null);
});

test('Q647/Q650/Q651: Host approval tools are only gated, never granted; fixed phrase wish and presets keep boundaries', async () => {
  const h = await makeHarness();
  assert.equal(TOOL_OPERATION_IDS.soulheart_diary_apply, 'f.diary.write');
  assert.equal(operationForTool('soulheart_diary_apply').support, 'host-approval-required');
  // no central rule: Host will ask normally
  assert.equal((await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 })).allow, true);
  const rule = await h.center.preview({ kind: 'set-rule', individualId: h.a, operation: 'f.diary.write', mode: 'longterm' });
  assert.equal((await applyPreview(h.center, rule)).ok, true);
  const screened = await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 });
  assert.equal(screened.allow, true);
  assert.equal(screened.hostApprovalReducible, false);
  assert.equal(screened.note.zh, '心海已授权，DSH 仍需确认');
  // explicit forbid blocks before Host approval
  const forbid = await h.center.preview({ kind: 'set-rule', individualId: h.a, operation: 'f.diary.write', mode: 'forbid' });
  assert.equal((await applyPreview(h.center, forbid)).ok, true);
  const blocked = await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 });
  assert.equal(blocked.allow, false);
  assert.equal(blocked.code, 'authorization-forbid');
  // presets never open host-approval or module-gated operations
  const preset = await h.center.preview({ kind: 'preset', individualId: h.b, preset: 'autonomous' });
  assert.equal(preset.ok, true);
  assert.equal(preset.items.some((item) => item.operation === 'f.diary.write'), false);
  assert.equal(preset.items.some((item) => item.support === 'module-gated'), false);
  assert.ok(preset.stillNeedsApproval.length > 0);
  assert.equal(preset.items.find((item) => item.operation === 'f.diary.autonomous-write').after, 'longterm');
  const presetApplied = await applyPreview(h.center, preset);
  assert.equal(presetApplied.ok, true);
  // wish: only listed fixed phrases; duplicate names require a choice; channel ambiguity requires a choice
  assert.equal(interpretWish('请让她更懂事一点').supported, false);
  const unsupported = await h.center.preview({ kind: 'wish', text: '请让她更懂事一点', individualId: h.a });
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.code, 'wish-unsupported-template');
  const ambiguousName = await h.center.preview({ kind: 'wish', text: '允许她长期写日记', individualName: '甲' });
  assert.equal(ambiguousName.ok, false);
  assert.equal(ambiguousName.code, 'target-ambiguous');
  const aSession = await currentSession(h.views, h.a);
  const supported = await h.center.preview({ kind: 'wish', text: '允许她长期写日记', individualId: h.a, channelKey: aSession.channelKey });
  assert.equal(supported.ok, true);
  assert.equal(supported.items[0].operation, 'f.diary.autonomous-write');
  assert.equal(supported.items[0].after, 'longterm');
  // unconfirmed / wrong token never writes
  const before = fs.readFileSync(path.join(h.dir, 'authorization-center.json'), 'utf8');
  const wrong = await applyPreview(h.center, supported, { token: false });
  assert.equal(wrong.ok, false);
  assert.equal(fs.readFileSync(path.join(h.dir, 'authorization-center.json'), 'utf8'), before);
  assert.equal((await applyPreview(h.center, supported, { confirm: false })).ok, false);
  const appliedWish = await applyPreview(h.center, supported);
  assert.equal(appliedWish.ok, true);
});

test('Q651/Q653: Agent can only request; duplicate pending is deduplicated; owner approves with edit; audit keeps kinds minimal', async () => {
  const h = await makeHarness();
  const session = await currentSession(h.views, h.a);
  const tools = createSoulheartAuthorizationTools({
    authorizationCenter: h.center,
    moodWorkspaces: { forSession: async () => ({ id: W }) },
  });
  const names = tools.definitions.map((definition) => definition.name);
  assert.deepEqual(names, ['soulheart_authorization_propose', 'soulheart_authorization_status', 'soulheart_authorization_explain']);
  assert.equal(names.some((name) => /approve|revoke|pause|enable/.test(name)), false);
  const exec = { agent: { session: { id: S1 } } };
  const proposed = await tools.definitions[0].execute({
    reason: '想在本会话写日记',
    items: [{ operation: 'f.diary.autonomous-write', mode: 'longterm' }],
  }, exec);
  assert.equal(proposed.ok, true);
  assert.equal(proposed.status, 'pending');
  assert.equal(proposed.authorized, false);
  const duplicate = await tools.definitions[0].execute({
    reason: '重复请求',
    items: [{ operation: 'f.diary.autonomous-write', mode: 'longterm' }],
  }, exec);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.proposalId, proposed.proposalId);
  const view = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(view.pendingProposals.length, 1);
  assert.equal(view.rules.some((rule) => rule.operation === 'f.diary.autonomous-write'), false);
  // Agent cannot approve; RPC preview+apply by owner can modify items first
  const previewDecision = await h.center.preview({ kind: 'proposal-decision', proposalId: proposed.proposalId, decision: 'approve', items: [{ operation: 'f.diary.autonomous-write', mode: 'session' }] });
  assert.equal(previewDecision.ok, true);
  assert.equal(previewDecision.items[0].after, 'session');
  assert.equal(previewDecision.proposal.decision, 'approve');
  assert.equal((await applyPreview(h.center, previewDecision)).ok, true);
  const after = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(after.pendingProposals.length, 0);
  assert.equal(after.rules.find((rule) => rule.operation === 'f.diary.autonomous-write').mode, 'session');
  const history = await h.center.history({ individualId: h.a });
  const kinds = new Set(history.items.map((entry) => entry.kind));
  assert.ok(kinds.has('request'));
  assert.ok(kinds.has('decision'));
  assert.ok(kinds.has('execution'));
  const serialized = JSON.stringify(history);
  assert.equal(serialized.includes('想在本会话写日记'), false, 'history never stores the proposal reason text');
  // defer keeps pending but not approved; subsequent decision can still approve
  const second = await h.center.propose({ individualId: h.a, channelKey: session.channelKey, reason: 'request 2', items: [{ operation: 'life.share', mode: 'longterm' }] });
  assert.equal(second.ok, true);
  const deferPreview = await h.center.preview({ kind: 'proposal-decision', proposalId: second.proposalId, decision: 'defer' });
  assert.equal((await applyPreview(h.center, deferPreview)).ok, true);
  const deferred = await h.center.view({ individualId: h.a });
  assert.equal(deferred.pendingProposals.length, 0);
  // deferred proposal can no longer be approved (it is not pending)
  const approveDeferred = await h.center.preview({ kind: 'proposal-decision', proposalId: second.proposalId, decision: 'approve' });
  assert.equal(approveDeferred.ok, false);
});

test('Q652: global and individual pause block new activity, keep configuration, report success/failure/skipped and resume only paused items', async () => {
  const h = await makeHarness();
  const session = await currentSession(h.views, h.a);
  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(globalPause.ok, true);
  assert.equal(globalPause.items.some((item) => item.status === 'paused'), true);
  assert.equal(globalPause.items.some((item) => item.status === 'failed'), true);
  assert.equal(globalPause.items.some((item) => item.status === 'skipped'), true);
  assert.equal(globalPause.counts.skipped, 1);
  const blocked = await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 });
  assert.equal(blocked.allow, false);
  assert.equal(blocked.code, 'authorization-paused');
  const again = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(again.alreadyPaused, true);
  assert.equal(again.pauseId, globalPause.pauseId);
  const resumed = await h.center.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.counts.resumed, 1);
  assert.equal(resumed.items.find((item) => item.key === 'F:timed-review').status, 'skipped');
  assert.equal(await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 }).then((r) => r.allow), true);
  const noActive = await h.center.resume({ scope: 'global', confirm: true });
  assert.equal(noActive.ok, false);
  // per-fish pause uses only that fish's verified active channels
  const individualPause = await h.center.pause({ scope: 'individual', individualId: h.b, confirm: true });
  assert.equal(individualPause.ok, true);
  assert.equal((await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S2 })).code, 'authorization-paused');
  assert.equal((await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 })).allow, true);
  // pause preserves rules (create one first) and resume keeps them valid
  await h.center.resume({ scope: 'individual', individualId: h.b, confirm: true, pauseId: individualPause.pauseId });
  const bSession = await currentSession(h.views, h.b);
  const rule = await h.center.preview({ kind: 'set-rule', individualId: h.b, channelKey: bSession.channelKey, operation: 'f.diary.autonomous-write', mode: 'longterm' });
  assert.equal((await applyPreview(h.center, rule)).ok, true);
  await h.center.pause({ scope: 'individual', individualId: h.b, confirm: true });
  const pausedView = await h.center.view({ individualId: h.b, channelKey: bSession.channelKey });
  assert.equal(pausedView.rules[0].status, 'paused');
  assert.equal(pausedView.pause.individual.active, true);
  assert.equal(pausedView.autonomy.defaultOff, true);
  await h.center.resume({ scope: 'individual', individualId: h.b, confirm: true });
  const resumedView = await h.center.view({ individualId: h.b, channelKey: bSession.channelKey });
  assert.equal(resumedView.rules[0].status, 'active');
  assert.equal(resumedView.pause.individual.active, false);
});

test('Q655/Q659: high autonomy is default off, enabling the mode alone triggers nothing; itemised rules only where real', async () => {
  const h = await makeHarness();
  const before = await h.center.view({ individualId: h.a });
  assert.equal(before.autonomy.mode, 'off');
  assert.equal(before.autonomy.triggersActivityByItself, false);
  const preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, memory: true, routine: true, persona: true } });
  assert.equal(preview.ok, true);
  const byId = Object.fromEntries(preview.autonomy.items.map((item) => [item.id, item]));
  assert.equal(byId.diary.createsRule, true);
  assert.equal(byId.memory.createsRule, false);
  assert.equal(byId.memory.support, 'module-gated');
  assert.equal(byId.routine.hostApprovalStillRequired, true);
  // previewing does not write
  assert.equal((await h.center.view({ individualId: h.a })).autonomy.mode, 'off');
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  const after = await h.center.view({ individualId: h.a });
  assert.equal(after.autonomy.mode, 'high');
  assert.equal(after.autonomy.items.find((item) => item.id === 'diary').enabled, true);
  const diaryRule = after.rules.find((rule) => rule.operation === 'f.diary.autonomous-write');
  assert.equal(diaryRule?.mode, 'longterm');
  assert.equal(after.rules.some((rule) => rule.operation === 'h.memory.write' || rule.operation === 'a.routine.apply'), false);
  // mode-only enable writes no rules
  const h2 = await makeHarness();
  const modeOnly = await h2.center.preview({ kind: 'autonomy', individualId: h2.a, mode: 'high', items: {} });
  assert.equal((await applyPreview(h2.center, modeOnly)).ok, true);
  const view2 = await h2.center.view({ individualId: h2.a });
  assert.equal(view2.autonomy.mode, 'high');
  assert.equal(view2.rules.length, 0);
  // preset diff shows unchanged Host-approval items and module gates
  const p = previewPreset({ preset: 'cautious', currentRules: [] });
  assert.ok(p.stillNeedsApproval.some((item) => item.operation === 'f.diary.write'));
  assert.ok(p.items.every((item) => item.support !== 'host-approval-required' && item.support !== 'module-gated'));
});

test('Q646/Q657/Q658: view lists executable/needs-confirmation/paused/forbidden/expired/host-limited/unknown with basis; failure explanations have next steps', async () => {
  const h = await makeHarness();
  const session = await currentSession(h.views, h.a);
  // forbid one, timed expired one, paused module reads
  const forbid = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.read', mode: 'forbid' });
  assert.equal((await applyPreview(h.center, forbid)).ok, true);
  const view = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  const statuses = new Set(view.items.map((item) => item.status));
  assert.ok(statuses.has('forbidden'));
  assert.ok(statuses.has('executable'));
  assert.ok(statuses.has('host-approval-required'));
  assert.ok(statuses.has('needs-confirmation'));
  assert.ok(statuses.has('unknown'));
  const fRead = view.items.find((item) => item.operation === 'f.diary.read');
  assert.equal(fRead.basis, 'central-rule');
  const lifeShare = view.items.find((item) => item.operation === 'life.share');
  assert.equal(lifeShare.code, 'life-share-disabled');
  const hostOp = view.items.find((item) => item.operation === 'f.diary.write');
  assert.equal(hostOp.support, 'host-approval-required');
  // failure reasons
  for (const code of ['audience-limited', 'no-authorization', 'not-approved', 'approval-unavailable', 'context-missing', 'execution-failed']) {
    const explained = await h.center.explain({ code });
    assert.equal(explained.known, true);
    assert.ok(explained.next.zh.length > 0);
    assert.ok(explained.next.en.length > 0);
  }
  assert.equal((await h.center.explain({ code: 'something-else' })).known, false);
  // Agent status tool sees the same target and refuses host-permission claims
  const tools = createSoulheartAuthorizationTools({ authorizationCenter: h.center, moodWorkspaces: { forSession: async () => ({ id: W }) } });
  const status = await tools.definitions[1].execute({}, { agent: { session: { id: S1 } } });
  assert.equal(status.ok, true);
  assert.equal(status.target.individualId, h.a);
  assert.equal(status.rules.some((rule) => rule.operation === 'f.diary.read' && rule.mode === 'forbid'), true);
  assert.equal(status.hostApproval.reducible, false);
});

test('Q654/Q648: archived individual suspends rules; channel rebind/rename does not transfer grants; unknown semantics require review', async () => {
  const h = await makeHarness();
  const session = await currentSession(h.views, h.a);
  const rule = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: session.channelKey, operation: 'f.diary.autonomous-write', mode: 'longterm' });
  assert.equal((await applyPreview(h.center, rule)).ok, true);
  // rename does not change id or rule
  await h.views.setIndividualDisplay({ individualId: h.a, label: '改名甲' });
  const renamed = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
  assert.equal(renamed.rules.length, 1);
  assert.equal((await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S1 })).allow, true);
  // channel rebind to another fish -> old rule no longer applies to that channel
  const preview = await h.views.bindChannelPreview({ individualId: h.b, target: { workspaceId: W, sessionId: S1 } });
  assert.equal(preview.ok, true);
  const rebind = await h.views.bindChannelApply({ previewId: preview.previewId, reassignConfirmed: true });
  assert.equal(rebind.ok, true);
  const rebound = await h.center.view({ individualId: h.a });
  const reboundRule = rebound.rules.find((rule) => rule.operation === 'f.diary.autonomous-write');
  assert.equal(reboundRule.status, 'review-required');
  assert.equal(reboundRule.reason, 'channel-rebound');
  // session S1 now belongs to b whose rule set is separate (b has a channel rule for S2 only)
  const bCheck = await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 });
  assert.equal(bCheck.ruleMode, null);
  // archive a -> suspended; checkOperation never allows
  const archive = await h.views.applyIndividualLifecycle({ action: 'archive', individualId: h.a, expectedDirectoryRevision: (await h.views.catalog()).directoryRevision, confirm: true });
  assert.equal(archive.ok, true);
  const archived = await h.center.view({ individualId: h.a });
  assert.equal(archived.target.status, 'archived');
  assert.equal(archived.rules[0].status, 'suspended');
  assert.equal((await h.center.checkOperation({ operation: 'f.diary.autonomous-write', workspaceId: W, sessionId: S2 })).individualId, h.b);
  // write a rule with unknown semantics directly to state file; view must keep it and ask for review
  const statePath = path.join(h.dir, 'authorization-center.json');
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  state.rules.push({ ruleId: 'legacy_rule', individualId: h.b, operation: 'life.plan', mode: 'longterm', status: 'grant', semanticsVersion: 999, version: 1 });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  const reviewed = await h.center.view({ individualId: h.b });
  const legacy = reviewed.rules.find((r) => r.ruleId === 'legacy_rule');
  assert.equal(legacy.status, 'review-required');
  assert.equal(legacy.reason, 'semantics-changed');
});
