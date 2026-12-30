import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createAuthorizationCenterService } from '../src/host/authorization-center-service.js';
import { createIndividualLifecycleService } from '../src/host/individual-lifecycle-service.js';

const W = 'ws_r1_workspace';
const S1 = 'sess-r1-a';
const S2 = 'sess-r1-b';
const DIARY = 'f.diary.autonomous-write';
const LIFE = 'life.plan';
const G_SEND = 'g.proactive.send';
const keyOf = (sessionId) => `${W}|${sessionId}`;

function createRuntime() {
  const modules = new Map([S1, S2].map((sessionId) => [keyOf(sessionId), { phase: 'active', version: 1 }]));
  const flags = {
    failPause: new Set(), unknownPause: new Set(), failResume: new Set(),
    throwPause: false, throwResume: false, pauseCalls: [], resumeCalls: [],
  };
  const pauseRuntime = async ({ scope, individualId, scopes }) => {
    flags.pauseCalls.push({ scope, individualId: individualId ?? null, scopes: (scopes ?? []).map((entry) => keyOf(entry.sessionId)) });
    if (flags.throwPause) throw new Error('sim-pause-throw');
    const items = [{ key: 'A:heartbeat', module: 'A', status: 'skipped', reason: 'installation-global-not-attributable-to-one-individual', scope: 'installation' }];
    const keys = scope === 'global' ? [...modules.keys()] : (scopes ?? []).map((entry) => keyOf(entry.sessionId));
    for (const key of keys) {
      const state = modules.get(key);
      if (!state) continue;
      const scopeItem = { workspaceId: key.split('|')[0], sessionId: key.split('|')[1] };
      if (flags.failPause.has(key)) {
        items.push({ key: `G-proactive:${key}`, module: 'G-proactive', status: 'failed', reason: 'sim-fail', scope: scopeItem });
      } else if (flags.unknownPause.has(key)) {
        items.push({ key: `G-proactive:${key}`, module: 'G-proactive', status: 'unknown', reason: 'sim-unknown', scope: scopeItem });
      } else if (state.phase === 'paused') {
        items.push({ key: `G-proactive:${key}`, module: 'G-proactive', status: 'already-paused', reason: null, scope: scopeItem, versionAfter: state.version });
      } else {
        state.phase = 'paused'; state.version += 1;
        items.push({ key: `G-proactive:${key}`, module: 'G-proactive', status: 'paused', reason: null, scope: scopeItem, versionAfter: state.version });
      }
    }
    return { ok: true, items };
  };
  const resumeRuntime = async ({ items }) => {
    flags.resumeCalls.push((items ?? []).map((item) => item.key));
    if (flags.throwResume) throw new Error('sim-resume-throw');
    return {
      ok: true,
      items: (items ?? []).map((item) => {
        const base = { key: item.key, module: item.module, scope: item.scope ?? null, targetId: item.targetId ?? null };
        if (item.module !== 'G-proactive' || item.status !== 'paused') return { ...base, status: 'skipped', reason: 'not-paused-by-this-batch' };
        const key = keyOf(item.scope?.sessionId);
        const state = modules.get(key);
        if (flags.failResume.has(key)) return { ...base, status: 'failed', reason: 'sim-resume-fail' };
        if (!state || state.phase !== 'paused') return { ...base, status: 'skipped', reason: 'not-paused' };
        if (item.versionAfter !== undefined && item.versionAfter !== state.version) return { ...base, status: 'skipped', reason: 'version-changed' };
        state.phase = 'active'; state.version += 1;
        return { ...base, status: 'resumed' };
      }),
    };
  };
  return { modules, flags, pauseRuntime, resumeRuntime };
}

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r1-'));
  const clock = { value: 1_800_000_000_000 };
  const runtime = createRuntime();
  const views = createConsoleViewService({
    viewsPath: path.join(dir, 'console-views.json'),
    now: () => clock.value,
    verifyTarget: async (target) => ({
      ok: true,
      verified: { workspaceId: target.workspaceId, sessionId: target.sessionId, workspaceName: 'R1 测试工作区', sessionLabel: `会话 ${target.sessionId}` },
    }),
  });
  const a = (await views.createIndividual({ label: '甲', emoji: '🐟' })).individual.individualId;
  const b = (await views.createIndividual({ label: '乙', emoji: '🐳' })).individual.individualId;
  for (const [individualId, sessionId] of [[a, S1], [b, S2]]) {
    const preview = await views.bindChannelPreview({ individualId, target: { workspaceId: W, sessionId } });
    assert.equal(preview.ok, true);
    assert.equal((await views.bindChannelApply({ previewId: preview.previewId })).ok, true);
  }
  const centerOptions = {
    statePath: path.join(dir, 'authorization-center.json'),
    now: () => clock.value,
    directory: () => views.catalog(),
    verifyChannel: async () => ({ ok: true, valid: true }),
    readModuleState: async (operation) => operation === DIARY ? { allowed: true, basis: 'test-module-on' } : {},
    pauseRuntime: runtime.pauseRuntime,
    resumeRuntime: runtime.resumeRuntime,
  };
  const center = createAuthorizationCenterService(centerOptions);
  const probes = {
    probeIndividualConfig: async () => ({ ok: true, present: false, settings: false, overrides: 0, templatesReferencing: 0 }),
    probeSessionRecords: async () => ({ ok: true, modules: [] }),
    probeWorkspaceShared: async () => ({ ok: true, modules: [] }),
    probeHeartbeat: async () => ({ ok: true, status: 'off', sessionId: null }),
    verifyTargets: async (targets) => ({ ok: true, results: targets.map(() => ({ ok: true })) }),
  };
  const lifecycle = createIndividualLifecycleService({
    statePath: path.join(dir, 'individual-lifecycle.json'),
    now: () => clock.value,
    consoleViews: views,
    authorizationCenter: center,
    probes,
  });
  return {
    dir, clock, runtime, views, center, lifecycle, a, b,
    keyA: keyOf(S1), keyB: keyOf(S2),
    openCenter: () => createAuthorizationCenterService(centerOptions),
    openLifecycle: (nextCenter) => createIndividualLifecycleService({
      statePath: path.join(dir, 'individual-lifecycle.json'), now: () => clock.value,
      consoleViews: views, authorizationCenter: nextCenter, probes,
    }),
  };
}

async function applyPreview(center, preview, extra = {}) {
  assert.equal(preview.ok, true, preview.code ?? 'preview failed');
  return await center.apply({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, ...extra,
  });
}

async function setRule(center, individualId, operation, mode, { channelKey = null, expiresAtUtcMs = null, reason = null } = {}) {
  const preview = await center.preview({ kind: 'set-rule', individualId, channelKey, operation, mode, expiresAtUtcMs, reason });
  const applied = await applyPreview(center, preview);
  assert.equal(applied.ok, true, applied.code ?? 'apply failed');
  return { preview, applied };
}

test('R1-01 core: changing only the life plan keeps a separate diary forbid', async () => {
  const h = await setup();
  let preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true } });
  assert.equal(preview.ok, true);
  assert.equal(preview.items[0].action, 'create');
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  await setRule(h.center, h.a, DIARY, 'forbid');

  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, lifePlan: true } });
  assert.equal(preview.ok, true);
  const diary = preview.items.find((item) => item.operation === DIARY);
  assert.equal(diary.changes, false, 'unchanged diary rule must not be part of the rule plan');
  assert.equal(diary.action, 'none');
  const diaryPreference = preview.autonomy.items.find((item) => item.id === 'diary');
  assert.equal(diaryPreference.before, true);
  assert.equal(diaryPreference.after, true);
  assert.equal(diaryPreference.changes, false);
  assert.equal(diaryPreference.createsRule, false);
  const life = preview.items.find((item) => item.operation === LIFE);
  assert.equal(life.action, 'create');
  assert.equal(life.changes, true);
  const applied = await applyPreview(h.center, preview);
  assert.equal(applied.ok, true);
  assert.equal(applied.applied.some((item) => item.operation === DIARY), false);
  assert.equal(applied.applied.some((item) => item.operation === LIFE), true);
  const view = await h.center.view({ individualId: h.a });
  const diaryRule = view.rules.find((rule) => rule.operation === DIARY && !rule.revokedAt);
  assert.equal(diaryRule.mode, 'forbid');
  assert.equal(diaryRule.source, 'owner');
  const lifeRule = view.rules.find((rule) => rule.operation === LIFE && !rule.revokedAt);
  assert.equal(lifeRule.mode, 'longterm');
  assert.equal(lifeRule.source, 'high-autonomy');
});

test('R1-01 guard: timed, owner-set and revoked rules are not extended, revived or overwritten by preferences/presets/requests', async () => {
  const h = await setup();
  const expiry = h.clock.value + 3_600_000;
  await setRule(h.center, h.a, DIARY, 'timed', { expiresAtUtcMs: expiry });
  let preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true } });
  let item = preview.items.find((entry) => entry.operation === DIARY);
  assert.equal(item.action, 'blocked');
  assert.equal(item.protected, true);
  assert.equal(item.changes, false);
  const appliedTimed = await applyPreview(h.center, preview);
  assert.equal(appliedTimed.ok, true);
  assert.equal(appliedTimed.skipped.find((entry) => entry.operation === DIARY).protected, true);
  let view = await h.center.view({ individualId: h.a });
  let rule = view.rules.find((entry) => entry.operation === DIARY);
  assert.equal(rule.mode, 'timed');
  assert.equal(rule.source, 'owner');
  assert.equal(rule.expiresAtUtcMs, expiry);
  assert.equal(view.autonomy.items.find((entry) => entry.id === 'diary').enabled, true);

  // A preset cannot overwrite an owner forbid.
  await setRule(h.center, h.a, DIARY, 'forbid');
  preview = await h.center.preview({ kind: 'preset', individualId: h.a, preset: 'autonomous' });
  item = preview.items.find((entry) => entry.operation === DIARY);
  assert.equal(item.action, 'blocked');
  assert.equal(item.protected, true);
  assert.equal(item.after, 'forbid');
  assert.equal(item.requestedMode, 'longterm');
  const appliedPreset = await applyPreview(h.center, preview);
  assert.equal(appliedPreset.ok, true);
  assert.equal(appliedPreset.skipped.some((entry) => entry.operation === DIARY), true);
  view = await h.center.view({ individualId: h.a });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).mode, 'forbid');
  const presetRule = view.rules.find((entry) => entry.operation === 'f.diary.read');
  assert.equal(presetRule.source, 'preset:autonomous');

  // An approved agent request cannot overwrite that forbid either.
  const proposal = await h.center.propose({ individualId: h.a, reason: 'request diary longterm', items: [{ operation: DIARY, mode: 'longterm' }] });
  assert.equal(proposal.ok, true);
  preview = await h.center.preview({ kind: 'proposal-decision', proposalId: proposal.proposalId, decision: 'approve' });
  item = preview.items.find((entry) => entry.operation === DIARY);
  assert.equal(item.action, 'blocked');
  assert.equal(item.protected, true);
  assert.equal(item.changes, false);
  const approved = await applyPreview(h.center, preview);
  assert.equal(approved.ok, true);
  assert.equal(approved.skipped.some((entry) => entry.operation === DIARY), true);
  assert.equal(approved.applied.some((entry) => entry.operation === DIARY), false);
  view = await h.center.view({ individualId: h.a });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).mode, 'forbid');
});

test('R1-01 semantics: same-value saves are no-ops, closing only revokes owned rules, and mode-off re-enable is itemised', async () => {
  const h = await setup();
  let preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, lifePlan: true } });
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  preview = await h.center.preview({ kind: 'set-rule', individualId: h.a, operation: DIARY, mode: 'longterm' });
  assert.equal(preview.items[0].action, 'none');
  assert.equal(preview.changes, 0);
  const revisionBefore = (await h.center.view({ individualId: h.a })).revision;
  const noop = await applyPreview(h.center, preview);
  assert.equal(noop.changed, false);
  assert.equal(noop.revision, revisionBefore);
  assert.equal(noop.applied.length, 0);

  // Directly change diary ownership, then close high autonomy: only the
  // still-owned life plan rule is revoked.
  await setRule(h.center, h.a, DIARY, 'forbid');
  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'off', items: {} });
  assert.equal(preview.items.find((entry) => entry.operation === DIARY).action, 'none');
  assert.equal(preview.items.find((entry) => entry.operation === LIFE).action, 'revoke');
  const closed = await applyPreview(h.center, preview);
  assert.equal(closed.ok, true);
  let view = await h.center.view({ individualId: h.a, includeRevoked: true });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY && !entry.revokedAt).mode, 'forbid');
  const revokedLife = view.rules.find((entry) => entry.operation === LIFE);
  assert.equal(revokedLife.revokedBy, 'mode-off');
  assert.equal(revokedLife.status, 'revoked');

  // Reopening the preference revives only the rule still owned by the mode.
  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, lifePlan: true } });
  assert.equal(preview.items.find((entry) => entry.operation === DIARY).action, 'blocked');
  assert.equal(preview.items.find((entry) => entry.operation === LIFE).action, 'reactivate');
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  view = await h.center.view({ individualId: h.a, includeRevoked: true });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).mode, 'forbid');
  assert.equal(view.rules.find((entry) => entry.operation === LIFE).mode, 'longterm');
  assert.equal(view.rules.find((entry) => entry.operation === LIFE).revokedAt, null);
});

test('R1-01 lifecycle: owner revoke is sticky; changing another item does not revive it; fish and stale previews stay isolated', async () => {
  const h = await setup();
  let preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, lifePlan: true } });
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  const diaryRuleView = (await h.center.view({ individualId: h.a, includeRevoked: true })).rules.find((entry) => entry.operation === DIARY);
  const revoked = await h.center.revoke({ ruleId: diaryRuleView.ruleId, confirm: true });
  assert.equal(revoked.ok, true);
  assert.equal(revoked.changed, true);
  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true, lifePlan: false } });
  const diaryPreference = preview.autonomy.items.find((entry) => entry.id === 'diary');
  assert.equal(diaryPreference.ruleAction, 'none');
  assert.equal(diaryPreference.ruleProtected, false, 'unchanged diary preference is skipped, not even considered for revival');
  assert.equal(preview.items.find((entry) => entry.operation === LIFE).action, 'revoke');
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  let view = await h.center.view({ individualId: h.a, includeRevoked: true });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).revokedBy, 'owner');
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).revokedAt !== null, true);
  assert.equal(view.rules.find((entry) => entry.operation === LIFE).revokedBy, 'mode-off');

  // Turning diary off then on cannot revive a rule the owner revoked.
  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: false } });
  assert.equal((await applyPreview(h.center, preview)).ok, true);
  preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { diary: true } });
  assert.equal(preview.items.find((entry) => entry.operation === DIARY).action, 'blocked');
  assert.equal(preview.items.find((entry) => entry.operation === DIARY).actionReason, 'rule-revoked-by-owner');
  const revivedAttempt = await applyPreview(h.center, preview);
  assert.equal(revivedAttempt.ok, true);
  assert.equal(revivedAttempt.applied.length, 0);
  view = await h.center.view({ individualId: h.a, includeRevoked: true });
  assert.equal(view.rules.find((entry) => entry.operation === DIARY).revokedAt !== null, true);

  // Another fish has no rule from this fish's preference.
  await setRule(h.center, h.b, LIFE, 'forbid');
  const other = await h.center.view({ individualId: h.b });
  assert.equal(other.rules.some((entry) => entry.operation === DIARY), false);

  // A preview becomes stale as soon as another write changes the revision.
  const stale = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { lifePlan: true } });
  await setRule(h.center, h.b, LIFE, 'longterm');
  const staleApply = await h.center.apply({ previewId: stale.previewId, confirmationToken: stale.confirmationToken, confirm: true });
  assert.equal(staleApply.ok, false);
  assert.equal(staleApply.code, 'preview-stale');

  // Restart reads the same forbids and revoked rules; unrelated default-off
  // profiles are unchanged.
  const reopened = h.openCenter();
  const restarted = await reopened.view({ individualId: h.a, includeRevoked: true });
  assert.equal(restarted.rules.find((entry) => entry.operation === LIFE).revokedBy, 'mode-off');
  assert.equal(restarted.rules.find((entry) => entry.operation === DIARY).revokedBy, 'owner');
});

test('R1-01 explicit change: direct owner setting lists the real old/new/source/scope/expiry and may overwrite', async () => {
  const h = await setup();
  const expiry = h.clock.value + 7_200_000;
  await setRule(h.center, h.a, DIARY, 'timed', { channelKey: h.keyA, expiresAtUtcMs: expiry, reason: 'first' });
  const preview = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: h.keyA, operation: DIARY, mode: 'longterm', reason: 'owner explicit' });
  assert.equal(preview.ok, true);
  const item = preview.items[0];
  assert.equal(item.before, 'timed');
  assert.equal(item.after, 'longterm');
  assert.equal(item.beforeSource, 'owner');
  assert.equal(item.afterSource, 'owner');
  assert.equal(item.beforeExpiresAtUtcMs, expiry);
  assert.equal(item.afterExpiresAtUtcMs, null);
  assert.equal(item.overwrite, true, 'the scoped existing rule is different from this explicit channel-scoped rule');
  const applied = await applyPreview(h.center, preview);
  assert.equal(applied.ok, true);
  const view = await h.center.view({ individualId: h.a, channelKey: h.keyA, includeRevoked: true });
  const channelRule = view.rules.find((entry) => entry.channelKey === h.keyA && entry.operation === DIARY);
  assert.equal(channelRule.mode, 'longterm');
  assert.equal(channelRule.expiresAtUtcMs, null);
});

async function readCenterState(h) {
  return JSON.parse(fs.readFileSync(path.join(h.dir, 'authorization-center.json'), 'utf8'));
}

test('R1-02 layers: releasing one pause keeps the other layer; fish B resumes independently; restart keeps the ledger', async () => {
  const h = await setup();
  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(globalPause.ok, true);
  assert.equal(globalPause.counts.paused, 2);
  const individualPause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(individualPause.ok, true);
  assert.equal(individualPause.counts.alreadyPaused, 1, 'the already paused G activity is reused, not paused twice');
  let state = await readCenterState(h);
  assert.deepEqual(new Set(state.activities[`G-proactive:${h.keyA}`].reasons.map((entry) => entry.id)), new Set([globalPause.pauseId, individualPause.pauseId]));

  const reopened = h.openCenter();
  const first = await reopened.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(first.ok, true);
  assert.equal(first.counts.resumed, 1, 'only fish B is released');
  assert.equal(first.counts.held, 1, 'fish A still has the archive/individual layer');
  assert.equal(first.stillPaused, true);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
  state = await readCenterState(h);
  assert.deepEqual(state.activities[`G-proactive:${h.keyA}`].reasons.map((entry) => entry.id), [individualPause.pauseId]);
  assert.equal((await reopened.checkOperation({ operation: DIARY, workspaceId: W, sessionId: S1 })).code, 'authorization-paused');
  const second = await reopened.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPause.pauseId });
  assert.equal(second.ok, true);
  assert.equal(second.counts.resumed, 1);
  assert.equal(second.counts.held, 0);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  state = await readCenterState(h);
  assert.equal(Object.keys(state.activities).length, 0, 'the final layer consumes the original activity record');
});

test('R1-02 order: a single-fish pause first, global pause second, releasing the fish alone keeps it stopped', async () => {
  const h = await setup();
  const individualPause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(globalPause.counts.paused, 1, 'fish B was active and is paused now');
  assert.equal(globalPause.counts.alreadyPaused, 1, 'fish A was already paused');
  const first = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPause.pauseId });
  assert.equal(first.ok, true);
  assert.equal(first.counts.resumed, 0);
  assert.equal(first.counts.held, 1);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'paused');
  const second = await h.center.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(second.ok, true);
  assert.equal(second.counts.resumed, 2);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
});

test('R1-02 recheck: pre-existing manual pause, revoked authorization, changed version and rebound channel are never auto-resumed', async () => {
  {
    const h = await setup();
    h.runtime.modules.get(h.keyA).phase = 'paused';
    h.runtime.modules.get(h.keyA).version = 10;
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(pause.counts.alreadyPaused, 1);
    const resumed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.counts.resumed, 0);
    assert.equal(resumed.items.find((item) => item.key === `G-proactive:${h.keyA}`).status, 'skipped');
    assert.equal(resumed.items.find((item) => item.key === `G-proactive:${h.keyA}`).reason, 'pre-existing-pause-not-owned');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  }
  {
    const h = await setup();
    await setRule(h.center, h.a, G_SEND, 'longterm', { channelKey: h.keyA });
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    const revoked = await h.center.revoke({ individualId: h.a, channelKey: h.keyA, operation: G_SEND, confirm: true });
    assert.equal(revoked.ok, true);
    const resumed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(resumed.counts.resumed, 0);
    assert.equal(resumed.items.find((item) => item.key === `G-proactive:${h.keyA}`).reason, 'activity-authorization-revoked');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  }
  {
    const h = await setup();
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    h.runtime.modules.get(h.keyA).version += 1;
    const resumed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(resumed.counts.resumed, 0);
    assert.equal(resumed.items.find((item) => item.key === `G-proactive:${h.keyA}`).reason, 'version-changed');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  }
  {
    const h = await setup();
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    const bind = await h.views.bindChannelPreview({ individualId: h.b, target: { workspaceId: W, sessionId: S1 } });
    assert.equal(bind.ok, true);
    const rebound = await h.views.bindChannelApply({ previewId: bind.previewId, reassignConfirmed: true });
    assert.equal(rebound.ok, true);
    const resumed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(resumed.counts.resumed, 0);
    assert.equal(resumed.items.find((item) => item.key === `G-proactive:${h.keyA}`).reason, 'activity-channel-changed');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  }
});

test('R1-02 shared tasks and archive: A is skipped for a single fish, archive layer holds after global resume, restore never auto-resumes', async () => {
  const h = await setup();
  const initial = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(initial.items.find((item) => item.key === 'A:heartbeat').status, 'skipped');
  let state = await readCenterState(h);
  assert.equal(state.activities['A:heartbeat'], undefined, 'installation-global A is not attributed to one fish');
  await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: initial.pauseId });

  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  const archivePreview = await h.lifecycle.preview({ action: 'archive', individualId: h.a });
  assert.equal(archivePreview.ok, true);
  const archived = await h.lifecycle.apply({
    previewId: archivePreview.previewId, confirmationToken: archivePreview.confirmationToken, confirm: true,
  });
  assert.equal(archived.ok, true);
  assert.equal(archived.archive.committed, true);
  assert.equal(archived.partial, false);
  const archivedCenter = await h.center.view({ individualId: h.a });
  assert.equal(archivedCenter.pause.individual.active, true);
  const individualPauseId = archivedCenter.pause.individual.pauseId;

  const restorePreview = await h.lifecycle.preview({ action: 'restore', individualId: h.a });
  assert.equal(restorePreview.ok, true);
  const restored = await h.lifecycle.apply({
    previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true,
  });
  assert.equal(restored.ok, true);
  assert.equal(restored.pauseStillActive, true);
  assert.equal(restored.tasksResumed, 0);

  const globalResume = await h.center.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(globalResume.counts.resumed, 1);
  assert.equal(globalResume.counts.held, 1);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
  const fishResume = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPauseId });
  assert.equal(fishResume.counts.resumed, 1);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  state = await readCenterState(h);
  assert.equal(Object.keys(state.activities).length, 0);
});

test('R1-02 retry: a failed resume is persisted after restart and can be retried without replaying events', async () => {
  const h = await setup();
  const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  h.runtime.flags.failResume.add(h.keyA);
  const failed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
  assert.equal(failed.ok, true);
  assert.equal(failed.counts.failed, 1);
  assert.equal(failed.partial, true);
  assert.equal(failed.retryAvailable, true);
  assert.equal(failed.counts.resumed, 0);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  let state = await readCenterState(h);
  assert.equal(state.pendingResumes.length, 1);
  assert.equal(state.pendingResumes[0].lastError, 'sim-resume-fail');

  const reopened = h.openCenter();
  const view = await reopened.view({ individualId: h.a });
  assert.equal(view.pause.retry.individual.available, true);
  assert.equal(view.pause.pendingResumes.length, 1);
  h.runtime.flags.failResume.delete(h.keyA);
  const retried = await reopened.retry({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(retried.ok, true);
  assert.equal(retried.resumeRetry.attempted, 1);
  assert.equal(retried.resumeRetry.resumed, 1);
  assert.equal(retried.retryAvailable, false);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  state = await readCenterState(h);
  assert.equal(state.pendingResumes.length, 0);
  const history = await reopened.history({ individualId: h.a });
  assert.equal(history.items.some((entry) => entry.action === 'retry' && entry.result === 'completed'), true);
});

test('R1-03 archive failure: archive commit and task stop are separate, counts are exact and retry is available after restart', async () => {
  const h = await setup();
  h.runtime.flags.failPause.add(h.keyA);
  const preview = await h.lifecycle.preview({ action: 'archive', individualId: h.a });
  assert.equal(preview.ok, true);
  const applied = await h.lifecycle.apply({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.archive.committed, true);
  assert.equal(applied.archived.status, 'archived');
  assert.equal(applied.partial, true, 'a failed task stop must not be reported as a fully successful archive');
  assert.equal(applied.taskStop.status, 'failed');
  assert.equal(applied.taskStop.ok, false);
  assert.equal(applied.taskStop.counts.paused, 0);
  assert.equal(applied.taskStop.counts.failed, 1);
  assert.equal(applied.taskStop.counts.unknown, 0);
  assert.equal(applied.taskStop.failedItems.length, 1);
  assert.equal(applied.taskStop.retryAvailable, true);
  assert.equal(applied.taskStop.retry.rpc, 'authorization.retry');
  assert.equal(applied.pause.ok, true, 'the pause ledger itself was written with a failed item');
  assert.equal(applied.note.includes('归档已提交'), true);
  assert.equal(applied.note.includes('任务停止未完成'), true);

  const reopened = h.openCenter();
  const view = await reopened.view({ individualId: h.a });
  assert.equal(view.target.status, 'archived');
  assert.equal(view.pause.individual.active, true);
  assert.equal(view.pause.retry.individual.available, true);
  assert.equal(view.pause.individual.items.find((item) => item.key === `G-proactive:${h.keyA}`).status, 'failed');
  h.runtime.flags.failPause.delete(h.keyA);
  const retried = await reopened.retry({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(retried.ok, true);
  assert.equal(retried.pauseRetry.ok, true);
  assert.equal(retried.pauseRetry.items.find((item) => item.key === `G-proactive:${h.keyA}`).status, 'paused');
  assert.equal(retried.counts.failed, 0);
  assert.equal(retried.counts.paused, 1);
  assert.equal(retried.retryAvailable, false);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
});

test('R1-03 partial success: retrying failed items does not touch an item that was already paused', async () => {
  const h = await setup();
  h.runtime.flags.failPause.add(h.keyA);
  const pause = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(pause.counts.paused, 1);
  assert.equal(pause.counts.failed, 1);
  assert.equal(pause.partial, true);
  const versionB = h.runtime.modules.get(h.keyB).version;
  const phaseB = h.runtime.modules.get(h.keyB).phase;
  h.runtime.flags.failPause.delete(h.keyA);
  const retried = await h.center.retry({ scope: 'global', confirm: true });
  assert.equal(retried.ok, true);
  assert.equal(retried.pauseRetry.ok, true);
  assert.equal(retried.counts.paused, 2);
  assert.equal(retried.counts.failed, 0);
  assert.equal(retried.counts.alreadyPaused, 0);
  assert.equal(h.runtime.modules.get(h.keyB).version, versionB, 'already paused module is never bumped twice');
  assert.equal(h.runtime.modules.get(h.keyB).phase, phaseB);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(retried.retryAvailable, false);
});

test('R1-03 statuses: unknown, adapter exception, already paused and no activity each report their own outcome', async () => {
  {
    const h = await setup();
    h.runtime.flags.unknownPause.add(h.keyA);
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(pause.ok, true);
    assert.equal(pause.counts.unknown, 1);
    assert.equal(pause.partial, true);
    assert.equal(pause.items.find((item) => item.key === `G-proactive:${h.keyA}`).status, 'unknown');
    h.runtime.flags.unknownPause.delete(h.keyA);
    const retried = await h.center.retry({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(retried.pauseRetry.ok, true);
    assert.equal(retried.counts.unknown, 0);
    assert.equal(retried.counts.paused, 1);
  }
  {
    const h = await setup();
    h.runtime.flags.throwPause = true;
    const preview = await h.lifecycle.preview({ action: 'archive', individualId: h.a });
    const applied = await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.archive.committed, true);
    assert.equal(applied.partial, true);
    assert.equal(applied.taskStop.status, 'failed');
    assert.equal(applied.taskStop.counts.failed, 1);
    h.runtime.flags.throwPause = false;
    const retried = await h.center.retry({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(retried.pauseRetry.ok, true);
    assert.equal(retried.counts.paused, 1);
    assert.equal(retried.counts.failed, 0);
  }
  {
    const h = await setup();
    h.runtime.modules.get(h.keyA).phase = 'paused';
    h.runtime.modules.get(h.keyA).version = 9;
    const preview = await h.lifecycle.preview({ action: 'archive', individualId: h.a });
    const applied = await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.partial, false);
    assert.equal(applied.taskStop.status, 'complete');
    assert.equal(applied.taskStop.counts.alreadyPaused, 1);
    assert.equal(applied.taskStop.counts.failed, 0);
  }
  {
    const h = await setup();
    const created = await h.views.createIndividual({ label: '空任务鱼' });
    const emptyId = created.individual.individualId;
    const preview = await h.lifecycle.preview({ action: 'archive', individualId: emptyId });
    assert.equal(preview.ok, true);
    const applied = await h.lifecycle.apply({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true);
    assert.equal(applied.partial, false);
    assert.equal(applied.taskStop.status, 'complete');
    assert.equal(applied.taskStop.counts.paused, 0);
    assert.equal(applied.taskStop.counts.failed, 0);
    assert.equal(applied.taskStop.counts.unknown, 0);
    assert.ok(applied.taskStop.counts.skipped >= 1, 'expected skips are counted, not hidden as success');
  }
});

test('R1 guard: long-term rules execute through the guard, revoke cleanly, and never bypass module or Host approval', async () => {
  const h = await setup();
  const session = { workspaceId: W, sessionId: S1, channelKey: h.keyA };
  // F diary autonomous-write is Soulheart-decided: a long-term rule allows it,
  // an explicit forbid blocks it, and revoking the long-term rule removes only
  // the central decision (the module default remains in force).
  await setRule(h.center, h.a, DIARY, 'longterm', { channelKey: session.channelKey });
  let guard = await h.center.checkOperation({ operation: DIARY, workspaceId: W, sessionId: S1 });
  assert.equal(guard.allow, true);
  assert.equal(guard.ruleMode, 'longterm');
  assert.equal(guard.status, 'active');
  await setRule(h.center, h.a, DIARY, 'forbid', { channelKey: session.channelKey });
  guard = await h.center.checkOperation({ operation: DIARY, workspaceId: W, sessionId: S1 });
  assert.equal(guard.allow, false);
  assert.equal(guard.code, 'authorization-forbid');
  await setRule(h.center, h.a, DIARY, 'longterm', { channelKey: session.channelKey });
  const revoked = await h.center.revoke({ individualId: h.a, channelKey: session.channelKey, operation: DIARY, confirm: true });
  assert.equal(revoked.ok, true);
  guard = await h.center.checkOperation({ operation: DIARY, workspaceId: W, sessionId: S1 });
  assert.equal(guard.allow, true);
  assert.equal(guard.ruleMode, null, 'after revoke the module authorization is inherited, not a new central grant');

  // H/J remain module-gated even when the central record says long-term.
  for (const operation of ['h.memory.write', 'j.learning.run']) {
    await setRule(h.center, h.a, operation, 'longterm', { channelKey: session.channelKey });
    const view = await h.center.view({ individualId: h.a, channelKey: session.channelKey });
    const item = view.items.find((entry) => entry.operation === operation);
    assert.notEqual(item.status, 'executable', `${operation} must still require its module grant`);
    assert.equal(item.support, 'module-gated');
  }

  // Host-approval operations may have a central rule, but the DSH prompt is
  // never reduced or suppressed by it.
  await setRule(h.center, h.a, 'f.diary.write', 'longterm', { channelKey: session.channelKey });
  const screened = await h.center.screenTool({ toolName: 'soulheart_diary_apply', workspaceId: W, sessionId: S1 });
  assert.equal(screened.allow, true);
  assert.equal(screened.hostApprovalReducible, false);
  assert.equal(screened.code, 'host-approval-required');
  assert.equal(screened.note.zh, '心海已授权，DSH 仍需确认');

  // Record-only high-autonomy preferences never create rules for A/C/I.
  const preview = await h.center.preview({ kind: 'autonomy', individualId: h.a, mode: 'high', items: { routine: true, mood: true, persona: true } });
  assert.equal(preview.ok, true);
  assert.equal(preview.items.filter((item) => item.action === 'create' || item.action === 'reactivate').length, 0, 'host-approval preferences are recorded only, not written as central rules');
  assert.equal(preview.autonomy.items.filter((item) => ['routine', 'mood', 'persona'].includes(item.id)).every((item) => item.createsRule === false), true);
  assert.equal((await applyPreview(h.center, preview)).applied.length, 0);
  const view = await h.center.view({ individualId: h.a });
  assert.equal(view.rules.some((rule) => ['a.routine.apply', 'c.mood.apply', 'i.persona.apply'].includes(rule.operation)), false);
  assert.equal(view.autonomy.mode, 'high');
});
