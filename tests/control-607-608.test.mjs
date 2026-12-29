import test from 'node:test';
import assert from 'node:assert/strict';
import { createControlService } from '../src/host/control-service.js';

const SCOPE = { workspaceId: 'ws-a', sessionId: 's-1', contextAudience: 'owner' };

function consoleViewsFor(views) {
  return {
    async resolveView(viewId, options = {}) {
      const view = views[viewId];
      if (!view) return { ok: false, code: 'view-not-found' };
      if (Number.isInteger(options.targetRevision) && options.targetRevision !== view.targetRevision) {
        return { ok: false, code: 'view-target-changed' };
      }
      return { ok: true, viewId, targetRevision: view.targetRevision, workspaceId: view.workspaceId, sessionId: view.sessionId };
    },
    async ownerView() { return { ok: true, directoryRevision: 3, proposals: [], displayGrants: [] }; },
    async catalog() {
      return {
        ok: true, directoryRevision: 3,
        views: [{ viewId: 'v-a', fishId: 'fish-a' }, { viewId: 'v-b', fishId: 'fish-b' }],
      };
    },
  };
}

function createFakes() {
  const calls = [];
  let gPhase = 'active'; let gVersion = 4;
  let cPhase = 'active'; let cVersion = 7;
  const directions = [{ id: 'dir-1', workspaceId: 'ws-a', sessionId: 's-1', topic: 'topic', status: 'active', version: 2 },
    { id: 'dir-other', workspaceId: 'ws-a', sessionId: 's-2', topic: 'other', status: 'active', version: 1 }];
  return {
    calls, directions,
    setG(p, v) { gPhase = p; gVersion = v; },
    gProactive: {
      async view(scope) {
        if (scope.workspaceId !== 'ws-a') return { ok: true, phase: 'off', authorization: { status: 'off', version: 0 }, policy: null, reason: 'not-enabled' };
        return { ok: true, phase: gPhase, authorization: { status: gPhase, version: gVersion }, policy: { allowedActions: ['local-reminder'] } };
      },
      async pause(scope, opts) { calls.push({ method: 'g.pause', scope, opts }); gPhase = 'paused'; gVersion += 1; return { ok: true }; },
      async resume(scope, opts) { calls.push({ method: 'g.resume', scope, opts }); gPhase = 'active'; gVersion += 1; return { ok: true }; },
    },
    gContact: {
      async status(scope) {
        if (scope.workspaceId !== 'ws-a') return { ok: true, configured: false, phase: 'off', authorization: { status: 'off', version: 0 }, policy: null };
        return { ok: true, configured: true, phase: cPhase, authorization: { status: cPhase, version: cVersion }, policy: { sources: ['local'] } };
      },
      async pause(scope, opts) { calls.push({ method: 'gContact.pause', scope, opts }); cPhase = 'paused'; cVersion += 1; return { ok: true }; },
      async resume(scope, opts) { calls.push({ method: 'gContact.resume', scope, opts }); cPhase = 'active'; cVersion += 1; return { ok: true }; },
    },
    jKnowledge: {
      learningList(scope) { return { ok: true, items: directions.filter((item) => item.workspaceId === scope.workspaceId).map((item) => ({ ...item })) }; },
      learningSetStatus(scope, id, status) {
        calls.push({ method: 'j.learningStatus', scope, id, status });
        const row = directions.find((item) => item.id === id);
        if (!row) return { ok: false, code: 'j-direction-not-found' };
        row.status = status; row.version += 1;
        return { ok: true, direction: { ...row } };
      },
      grants() { return { ok: true, items: [{ id: 'jg1', subjectId: 'agent-a', purposes: ['read'], expiresAt: null, revokedAt: null, active: true }] }; },
      revokeGrant() { return { ok: true }; },
    },
    hMemory: {
      grants() { return { ok: true, items: [{ id: 'hg1', subjectId: 'agent-a', purposes: ['read', 'context'], expiresAt: '2030-01-01T00:00:00.000Z', revokedAt: null, epoch: 2, status: 'active' }] }; },
      h416: { providerStatus() { return { ok: true, activePreauth: null }; } },
    },
    heartbeat: {
      async viewState() { return { ok: true, activation: { activationId: 'hb1', sessionId: 's-1', status: 'active', authorizationVersion: 1 } }; },
      async pause() { calls.push({ method: 'heartbeat.pause' }); return { ok: true }; },
      async cancel() { calls.push({ method: 'heartbeat.cancel' }); return { ok: true }; },
    },
  };
}

async function serviceFor({ fakes, views = { 'v-a': { targetRevision: 2, workspaceId: 'ws-a', sessionId: 's-1' } } }) {
  return createControlService({
    consoleViews: consoleViewsFor(views),
    resolveDiaryScope: async (request) => {
      const viewId = request.viewId;
      const view = views[viewId];
      if (!view) return { ok: false, code: 'view-not-found' };
      if (Number.isInteger(request.viewRevision) && request.viewRevision !== view.targetRevision) return { ok: false, code: 'view-target-changed' };
      if (!request.contextAudience) return { ok: false, code: 'audience-required' };
      return { ok: true, scope: { workspaceId: view.workspaceId, sessionId: view.sessionId, contextAudience: request.contextAudience }, bindingRevision: view.targetRevision };
    },
    ...fakes,
  });
}

test('Q607 pause sees only the exact view scope; global heartbeat and other fish directions are never paused', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const status = await control.status({ viewId: 'v-a', viewRevision: 2 });
  assert.equal(status.ok, true);
  assert.equal(status.target.workspaceId, 'ws-a');
  assert.equal(status.target.sessionId, 's-1');
  const pauseable = status.activities.filter((item) => item.pausable).map((item) => item.id).sort();
  assert.deepEqual(pauseable, ['g-contact', 'g-proactive', 'j-learning:dir-1']);
  const hb = status.activities.find((item) => item.id === 'a-heartbeat');
  assert.equal(hb.pausable, false);
  assert.equal(hb.scope.scopeLabel, 'installation');
  assert.equal(status.activities.some((item) => item.id === 'j-learning:dir-other'), false);

  const paused = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(paused.ok, true, JSON.stringify(paused));
  assert.equal(paused.pausedCount, 3);
  assert.equal(paused.failedCount, 0);
  assert.ok(paused.pauseId);
  assert.equal(fakes.calls.some((call) => call.method === 'heartbeat.pause'), false, 'installation heartbeat must never be paused by one individual');
  assert.equal(fakes.calls.some((call) => call.method === 'j.learningStatus' && call.id === 'dir-other'), false);
  const j = fakes.directions.find((row) => row.id === 'dir-1');
  assert.equal(j.status, 'paused');
  assert.equal(fakes.directions.find((row) => row.id === 'dir-other').status, 'active');
  assert.deepEqual(fakes.calls.find((call) => call.method === 'g.pause').opts, { confirm: true, expectedVersion: 4 });
  assert.equal(paused.recordPersisted, false);
});

test('Q607 resume restores only the recorded batch and skips a changed version or revoked item', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const paused = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(paused.pausedCount, 3);
  // The G authorization changes after the pause: its paused state is still
  // real, but this batch must not resume a newer authorization.
  fakes.setG('paused', 99);
  const resumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.resumedCount, 2);
  assert.equal(resumed.skippedCount, 1);
  assert.equal(resumed.items.find((item) => item.activityId === 'g-proactive').status, 'skipped');
  assert.equal(resumed.items.find((item) => item.activityId === 'g-proactive').code, 'version-changed');
  assert.equal(fakes.calls.some((call) => call.method === 'g.resume'), false);
  assert.equal(fakes.directions.find((row) => row.id === 'dir-1').status, 'active');

  const again = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'pause-already-consumed');
});

test('Q607 requires explicit confirmation and rejects another view or a stale target revision', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes, views: {
    'v-a': { targetRevision: 2, workspaceId: 'ws-a', sessionId: 's-1' },
    'v-b': { targetRevision: 1, workspaceId: 'ws-b', sessionId: 's-2' },
  } });
  const noConfirm = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2 });
  assert.equal(noConfirm.code, 'confirmation-required');
  const stale = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 1, confirm: true });
  assert.equal(stale.code, 'view-target-changed');
  const missing = await control.pauseCurrent({ confirm: true });
  assert.equal(missing.code, 'view-required');
  assert.equal(fakes.calls.length, 0);

  const other = await control.status({ viewId: 'v-b', viewRevision: 1 });
  assert.equal(other.target.workspaceId, 'ws-b');
  assert.equal(other.activities.some((item) => item.id === 'j-learning:dir-1'), false);
  const paused = await control.pauseCurrent({ viewId: 'v-b', viewRevision: 1, confirm: true });
  assert.equal(paused.pauseId, null, 'no scoped activity is owned by ws-b in this fixture');
  assert.equal(fakes.calls.some((call) => call.scope?.workspaceId === 'ws-a'), false, 'no call may leak into another view');
});

test('Q607 partial failure is reported per item and failures are not recorded for resume', async () => {
  const fakes = createFakes();
  const originalPause = fakes.gProactive.pause;
  fakes.gProactive.pause = async (scope, opts) => { fakes.calls.push({ method: 'g.pause', scope, opts }); return { ok: false, code: 'g-test-failure' }; };
  const control = await serviceFor({ fakes });
  const paused = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(paused.partial, true);
  assert.equal(paused.pausedCount, 2);
  assert.equal(paused.failedCount, 1);
  const failed = paused.activities.find((item) => item.activityId === 'g-proactive');
  assert.equal(failed.status, 'failed');
  assert.equal(failed.code, 'g-test-failure');
  const resumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(resumed.resumedCount, 2);
  assert.equal(resumed.items.some((item) => item.activityId === 'g-proactive'), false, 'failure is not in the pause batch');
  fakes.gProactive.pause = originalPause;
});

test('Q608 grants list is read-only, maps unknown fields honestly and leaves revoke via existing module RPCs', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const listed = await control.grants({ viewId: 'v-a', viewRevision: 2 });
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.ok(listed.externalServicesNote.includes('不受本插件控制'));
  const h = listed.items.find((item) => item.module === 'H');
  assert.equal(h.status, 'active');
  assert.deepEqual(h.purpose.values, ['read', 'context']);
  assert.equal(h.revoke.rpc, 'h.revokeGrant');
  assert.deepEqual(h.revoke.params.scope, SCOPE);
  const j = listed.items.find((item) => item.module === 'J');
  assert.equal(j.expiry.expiresAt, null);
  assert.equal(j.expiry.known, true);
  const g = listed.items.find((item) => item.grantId === 'g:v-a');
  assert.equal(g.expiry.known, false);
  assert.equal(g.expiry.expiresAt, null);
  assert.equal(g.revoke, null);
  assert.equal(g.revokeEntry.tab, 'g');
  const hb = listed.items.find((item) => item.module === 'A');
  assert.equal(hb.revoke.rpc, 'heartbeat.cancel');
  assert.equal(hb.object.includes('安装级'), true);
  assert.equal(fakes.calls.length, 0, 'reading grants never calls pause/resume/cancel');
  const invalid = await control.grants({ viewId: 'v-a', viewRevision: 1 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'view-target-changed');

  fakes.hMemory.h416.providerStatus = () => ({
    ok: true, activePreauth: [{ id: 'pa1', action: 'takeover-on-offline', expiresAt: '2030-01-01T00:00:00.000Z' }],
  });
  const withPreauth = await control.grants({ viewId: 'v-a', viewRevision: 2 });
  const preauth = withPreauth.items.find((item) => item.grantId === 'h416:pa1');
  assert.ok(preauth, 'activePreauth array entry must be aggregated');
  assert.equal(preauth.object.includes('takeover-on-offline'), true);
  assert.equal(preauth.expiry.known, true);
  assert.equal(preauth.expiry.expiresAt, '2030-01-01T00:00:00.000Z');
});

test('Q607 reading never mutates a global unpauseable item and dispose clears only the in-memory batch', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(control.__batches.length, 1);
  control.dispose();
  assert.equal(control.__batches.length, 0);
  assert.equal(fakes.calls.some((call) => call.method === 'heartbeat.pause' || call.method === 'heartbeat.cancel'), false);
});
