import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createAuthorizationCenterService } from '../src/host/authorization-center-service.js';

const W = 'ws_r2_workspace';
const S1 = 'sess-r2-a';
const S2 = 'sess-r2-b';
const G_SEND = 'g.proactive.send';
const keyOf = (sessionId) => `${W}|${sessionId}`;

function createRuntime() {
  const modules = new Map([S1, S2].map((sessionId) => [keyOf(sessionId), { phase: 'active', version: 1 }]));
  const flags = {
    failPause: new Set(), failResume: new Set(), pauseRuntimeCalls: [], resumeRuntimeCalls: [],
    gPauseCalls: [], gResumeCalls: [],
  };
  async function pauseRuntime({ scope, individualId, scopes = [], onlyKeys = null }) {
    flags.pauseRuntimeCalls.push({ scope, individualId: individualId ?? null, scopes: scopes.map((entry) => keyOf(entry.sessionId)), onlyKeys: Array.isArray(onlyKeys) ? [...onlyKeys] : null });
    const items = [];
    if (!Array.isArray(onlyKeys) || onlyKeys.includes('A:heartbeat')) {
      items.push({ key: 'A:heartbeat', module: 'A', status: 'skipped', reason: 'installation-global-not-attributable-to-one-individual', scope: 'installation' });
    }
    const keys = scope === 'global' ? [...modules.keys()] : scopes.map((entry) => keyOf(entry.sessionId));
    for (const key of keys) {
      const gKey = `G-proactive:${key}`;
      if (Array.isArray(onlyKeys) && !onlyKeys.includes(gKey)) continue;
      const state = modules.get(key);
      const scopeItem = { workspaceId: key.split('|')[0], sessionId: key.split('|')[1] };
      if (flags.failPause.has(key)) {
        items.push({ key: gKey, module: 'G-proactive', status: 'failed', reason: 'sim-fail', scope: scopeItem });
      } else if (state.phase === 'paused') {
        items.push({ key: gKey, module: 'G-proactive', status: 'already-paused', reason: null, scope: scopeItem, versionAfter: state.version });
      } else {
        state.phase = 'paused'; state.version += 1;
        flags.gPauseCalls.push(key);
        items.push({ key: gKey, module: 'G-proactive', status: 'paused', reason: null, scope: scopeItem, versionAfter: state.version });
      }
    }
    return { ok: true, items };
  }
  async function resumeRuntime({ items = [] } = {}) {
    flags.resumeRuntimeCalls.push(items.map((item) => item.key));
    return {
      ok: true,
      items: items.map((item) => {
        const base = { key: item.key, module: item.module, scope: item.scope ?? null };
        if (item.module !== 'G-proactive' || item.status !== 'paused') return { ...base, status: 'skipped', reason: 'not-paused-by-this-batch' };
        const key = keyOf(item.scope.sessionId);
        const state = modules.get(key);
        if (flags.failResume.has(key)) {
          flags.gResumeCalls.push(key);
          return { ...base, status: 'failed', reason: 'sim-resume-fail' };
        }
        if (!state || state.phase !== 'paused') return { ...base, status: 'skipped', reason: 'not-paused' };
        if (item.versionAfter !== undefined && item.versionAfter !== state.version) return { ...base, status: 'skipped', reason: 'version-changed' };
        state.phase = 'active'; state.version += 1;
        flags.gResumeCalls.push(key);
        return { ...base, status: 'resumed' };
      }),
    };
  }
  return { modules, flags, pauseRuntime, resumeRuntime };
}

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-'));
  const clock = { value: 1_800_000_000_000 };
  const runtime = createRuntime();
  const views = createConsoleViewService({
    viewsPath: path.join(dir, 'console-views.json'), now: () => clock.value,
    verifyTarget: async (target) => ({ ok: true, verified: { workspaceId: target.workspaceId, sessionId: target.sessionId, workspaceName: 'R2 测试工作区', sessionLabel: `会话 ${target.sessionId}` } }),
  });
  const a = (await views.createIndividual({ label: '甲', emoji: '🐟' })).individual.individualId;
  const b = (await views.createIndividual({ label: '乙', emoji: '🐳' })).individual.individualId;
  for (const [individualId, sessionId] of [[a, S1], [b, S2]]) {
    const preview = await views.bindChannelPreview({ individualId, target: { workspaceId: W, sessionId } });
    assert.equal(preview.ok, true);
    assert.equal((await views.bindChannelApply({ previewId: preview.previewId })).ok, true);
  }
  const centerOptions = {
    statePath: path.join(dir, 'authorization-center.json'), now: () => clock.value,
    directory: () => views.catalog(), verifyChannel: async () => ({ ok: true, valid: true }),
    pauseRuntime: runtime.pauseRuntime, resumeRuntime: runtime.resumeRuntime,
  };
  const center = createAuthorizationCenterService(centerOptions);
  return { dir, clock, runtime, views, center, a, b, keyA: keyOf(S1), keyB: keyOf(S2), openCenter: () => createAuthorizationCenterService(centerOptions) };
}

async function rebind(h, individualId) {
  const preview = await h.views.bindChannelPreview({ individualId, target: { workspaceId: W, sessionId: S1 } });
  assert.equal(preview.ok, true);
  const applied = await h.views.bindChannelApply({ previewId: preview.previewId, reassignConfirmed: true });
  assert.equal(applied.ok, true);
}

function readState(h) {
  return JSON.parse(fs.readFileSync(path.join(h.dir, 'authorization-center.json'), 'utf8'));
}

test('R2-01 global pending is held by a later individual pause; final release resumes once; B control and restart', async () => {
  const h = await setup();
  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  h.runtime.flags.failResume.add(h.keyA);
  const failed = await h.center.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(failed.counts.failed, 1);
  assert.equal(failed.retryAvailable, true);
  h.runtime.flags.failResume.delete(h.keyA);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active', 'global resume release of B happens once and is final');
  const individualPause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(individualPause.counts.alreadyPaused, 1);
  const reopened = h.openCenter();
  const gResumesBefore = h.runtime.flags.gResumeCalls.length;
  const runtimeCallsBefore = h.runtime.flags.resumeRuntimeCalls.length;

  const heldOmitted = await reopened.retry({ scope: 'global', confirm: true });
  assert.equal(heldOmitted.ok, true);
  assert.equal(heldOmitted.pauseRetry, null);
  assert.equal(heldOmitted.resumeRetry.attempted, 1);
  assert.equal(heldOmitted.resumeRetry.resumed, 0);
  assert.equal(heldOmitted.resumeRetry.held, 1);
  assert.equal(heldOmitted.resumeRetry.items[0].reason, 'activity-other-pause-active');
  assert.equal(heldOmitted.retryAvailable, true);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore, 'no G.resume call while the individual layer is active');
  assert.equal(h.runtime.flags.resumeRuntimeCalls.length, runtimeCallsBefore);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  let state = readState(h);
  assert.equal(state.pendingResumes.length, 1);
  assert.equal(state.pendingResumes[0].lastHeldReason, 'activity-other-pause-active');

  const heldExplicit = await reopened.retry({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(heldExplicit.resumeRetry.held, 1);
  assert.equal(h.runtime.flags.resumeRuntimeCalls.length, runtimeCallsBefore);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');

  const released = await reopened.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPause.pauseId });
  assert.equal(released.ok, true);
  assert.equal(released.counts.resumed, 1, 'the retained global responsibility is resumed when the final layer is released');
  assert.equal(released.counts.held, 0);
  assert.equal(released.retryAvailable, false);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore + 1, 'G resumes exactly once');
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
  state = readState(h);
  assert.equal(state.pendingResumes.length, 0);

  const after = await reopened.retry({ scope: 'global', confirm: true });
  assert.equal(after.nothingToRetry, true);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore + 1);
  const again = await h.openCenter().retry({ scope: 'global', confirm: true });
  assert.equal(again.nothingToRetry, true);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore + 1);
});

test('R2-01b individual pending is held by a later global pause; final global release resumes both fish once', async () => {
  const h = await setup();
  const individualPause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
  h.runtime.flags.failResume.add(h.keyA);
  const failed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPause.pauseId });
  assert.equal(failed.counts.failed, 1);
  h.runtime.flags.failResume.delete(h.keyA);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
  const globalPause = await h.center.pause({ scope: 'global', confirm: true });
  assert.equal(globalPause.counts.alreadyPaused, 1);
  const reopened = h.openCenter();
  const gResumesBefore = h.runtime.flags.gResumeCalls.length;
  const held = await reopened.retry({ scope: 'individual', individualId: h.a, confirm: true, pauseId: individualPause.pauseId });
  assert.equal(held.resumeRetry.resumed, 0);
  assert.equal(held.resumeRetry.held, 1);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore);
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'paused');

  const released = await reopened.resume({ scope: 'global', confirm: true, pauseId: globalPause.pauseId });
  assert.equal(released.ok, true);
  assert.equal(released.counts.resumed, 2);
  assert.equal(released.counts.held, 0);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore + 2, 'A (retained responsibility) and B (global layer) each resume once');
  assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
  assert.equal(readState(h).pendingResumes.length, 0);
  const after = await reopened.retry({ scope: 'individual', individualId: h.a, confirm: true });
  assert.equal(after.nothingToRetry, true);
  assert.equal(h.runtime.flags.gResumeCalls.length, gResumesBefore + 2);
});

test('R2-01 guards: a pending resume is dropped without touching G when authorization is revoked, the individual is archived or the module version changed', async () => {
  for (const variant of ['revoked', 'archived', 'version']) {
    const h = await setup();
    const rule = await h.center.preview({ kind: 'set-rule', individualId: h.a, channelKey: h.keyA, operation: G_SEND, mode: 'longterm' });
    assert.equal(rule.ok, true);
    assert.equal((await h.center.apply({ previewId: rule.previewId, confirmationToken: rule.confirmationToken, confirm: true })).ok, true);
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    h.runtime.flags.failResume.add(h.keyA);
    const failed = await h.center.resume({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(failed.counts.failed, 1);
    h.runtime.flags.failResume.delete(h.keyA);
    if (variant === 'revoked') {
      const revoked = await h.center.revoke({ individualId: h.a, channelKey: h.keyA, operation: G_SEND, confirm: true });
      assert.equal(revoked.ok, true);
    } else if (variant === 'archived') {
      const archived = await h.views.applyIndividualLifecycle({ action: 'archive', individualId: h.a, expectedDirectoryRevision: (await h.views.catalog()).directoryRevision, confirm: true });
      assert.equal(archived.ok, true);
    } else {
      // A manual/module-side pause generation changed after the failed
      // resume; the adapter must refuse it and no G.resume call is made.
      h.runtime.modules.get(h.keyA).version += 1;
    }
    const gBefore = h.runtime.flags.gResumeCalls.length;
    const retried = await h.openCenter().retry({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(retried.resumeRetry.resumed, 0);
    assert.equal(retried.resumeRetry.held, 0);
    assert.equal(retried.resumeRetry.skipped, 1);
    assert.equal(retried.resumeRetry.items[0].reason, variant === 'revoked' ? 'activity-authorization-revoked'
      : variant === 'archived' ? 'activity-individual-archived' : 'version-changed');
    assert.equal(h.runtime.flags.gResumeCalls.length, gBefore, 'no G.resume call for an ineligible pending item');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
    assert.equal(readState(h).pendingResumes.length, 0);
  }
});

test('R2-02 rebind: retrying an old failed pause for A never stops B, with and without pauseId and after restart', async () => {
  for (const explicit of [false, true]) {
    const h = await setup();
    h.runtime.flags.failPause.add(h.keyA);
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(pause.counts.failed, 1);
    h.runtime.flags.failPause.delete(h.keyA);
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
    await rebind(h, h.b);
    const reopened = h.openCenter();
    const pauseCallsBefore = h.runtime.flags.pauseRuntimeCalls.length;
    const gPauseBefore = h.runtime.flags.gPauseCalls.length;
    const retried = await reopened.retry({ scope: 'individual', individualId: h.a, confirm: true, ...(explicit ? { pauseId: pause.pauseId } : {}) });
    assert.equal(retried.ok, true);
    assert.equal(retried.pauseRetry.attempted, 1);
    assert.equal(retried.pauseRetry.called, 0, 'the old scope group is not dispatched after the binding changed');
    assert.equal(retried.pauseRetry.dispatched, 0);
    assert.equal(retried.pauseRetry.skipped, 1);
    assert.equal(retried.pauseRetry.items[0].reason, 'target-owner-changed');
    assert.equal(retried.retryAvailable, false);
    assert.equal(h.runtime.flags.pauseRuntimeCalls.length, pauseCallsBefore, 'no pauseRuntime call at all');
    assert.equal(h.runtime.flags.gPauseCalls.length, gPauseBefore, 'B G.pause call count is zero');
    assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
    const state = readState(h);
    assert.equal(state.pauses.individuals[h.a].items.find((item) => item.key === `G-proactive:${h.keyA}`).status, 'skipped');
    assert.equal(state.pauses.individuals[h.a].items.find((item) => item.key === `G-proactive:${h.keyA}`).reason, 'target-owner-changed');
  }
});

test('R2-02 generations: A→B→A is a different channel generation and is skipped; same-target retry and partial success dispatch only eligible scopes', async () => {
  {
    const h = await setup();
    h.runtime.flags.failPause.add(h.keyA);
    await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    h.runtime.flags.failPause.delete(h.keyA);
    await rebind(h, h.b);
    await rebind(h, h.a);
    const callsBefore = h.runtime.flags.pauseRuntimeCalls.length;
    const retried = await h.center.retry({ scope: 'individual', individualId: h.a, confirm: true });
    assert.equal(retried.pauseRetry.called, 0);
    assert.equal(retried.pauseRetry.items[0].reason, 'channel-generation-changed');
    assert.equal(h.runtime.flags.pauseRuntimeCalls.length, callsBefore);
    assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  }
  {
    // A state file written by R1 has no per-channel snapshot. A later rebind
    // generation must still fail closed instead of pausing the same fish again.
    const h = await setup();
    h.runtime.flags.failPause.add(h.keyA);
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    h.runtime.flags.failPause.delete(h.keyA);
    const state = readState(h);
    delete state.pauses.individuals[h.a].targets;
    fs.writeFileSync(path.join(h.dir, 'authorization-center.json'), JSON.stringify(state, null, 2));
    await rebind(h, h.b);
    await rebind(h, h.a);
    const callsBefore = h.runtime.flags.pauseRuntimeCalls.length;
    const retried = await h.openCenter().retry({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(retried.pauseRetry.called, 0);
    assert.equal(retried.pauseRetry.items[0].reason, 'channel-generation-changed');
    assert.equal(h.runtime.flags.pauseRuntimeCalls.length, callsBefore);
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'active');
  }
  {
    const h = await setup();
    h.runtime.flags.failPause.add(h.keyA);
    const pause = await h.center.pause({ scope: 'individual', individualId: h.a, confirm: true });
    h.runtime.flags.failPause.delete(h.keyA);
    const retried = await h.openCenter().retry({ scope: 'individual', individualId: h.a, confirm: true, pauseId: pause.pauseId });
    assert.equal(retried.pauseRetry.called, 1);
    assert.equal(retried.pauseRetry.dispatched, 1);
    assert.equal(retried.pauseRetry.skipped, 0);
    assert.equal(h.runtime.modules.get(h.keyA).phase, 'paused');
    assert.equal(h.runtime.modules.get(h.keyB).phase, 'active');
    const lastCall = h.runtime.flags.pauseRuntimeCalls[h.runtime.flags.pauseRuntimeCalls.length - 1];
    assert.deepEqual(lastCall.scopes, [h.keyA]);
    assert.deepEqual(lastCall.onlyKeys, [`G-proactive:${h.keyA}`]);
  }
  {
    const h = await setup();
    h.runtime.flags.failPause.add(h.keyA);
    await h.center.pause({ scope: 'global', confirm: true });
    h.runtime.flags.failPause.delete(h.keyA);
    const bVersion = h.runtime.modules.get(h.keyB).version;
    const bCalls = h.runtime.flags.gPauseCalls.filter((key) => key === h.keyB).length;
    const retried = await h.center.retry({ scope: 'global', confirm: true });
    assert.equal(retried.pauseRetry.called, 1);
    assert.equal(retried.pauseRetry.dispatched, 1);
    assert.equal(h.runtime.modules.get(h.keyB).version, bVersion);
    assert.equal(h.runtime.flags.gPauseCalls.filter((key) => key === h.keyB).length, bCalls, 'already successful B is never paused again');
    const lastCall = h.runtime.flags.pauseRuntimeCalls[h.runtime.flags.pauseRuntimeCalls.length - 1];
    assert.deepEqual(lastCall.scopes, [h.keyA]);
    assert.deepEqual(lastCall.onlyKeys, [`G-proactive:${h.keyA}`]);
  }
});
