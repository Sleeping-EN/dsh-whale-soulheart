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
        views: Object.keys(views).map((viewId) => ({ viewId, fishId: `fish-${views[viewId].workspaceId}` })),
      };
    },
  };
}

function createFakes() {
  const calls = [];
  let gPhase = 'active'; let gVersion = 4;
  let cPhase = 'active'; let cVersion = 7;
  const directions = [
    { id: 'first', workspaceId: 'ws-a', sessionId: 's-1', topic: 'first', status: 'active', version: 2 },
    { id: 'other', workspaceId: 'ws-a', sessionId: 's-2', topic: 'other', status: 'active', version: 1 },
    { id: 'b-dir', workspaceId: 'ws-b', sessionId: 's-2', topic: 'b', status: 'active', version: 1 },
  ];
  return {
    calls, directions,
    setG(p, v) { gPhase = p; gVersion = v; },
    setContact(p, v) { cPhase = p; cVersion = v; },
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
    },
    hMemory: { grants() { return { ok: true, items: [] }; }, h416: { providerStatus() { return { ok: true, activePreauth: null }; } } },
    heartbeat: { async viewState() { return { ok: true }; } },
  };
}

async function serviceFor({ fakes, views = {
  'v-a': { targetRevision: 2, workspaceId: 'ws-a', sessionId: 's-1' },
} }) {
  return createControlService({
    consoleViews: consoleViewsFor(views),
    resolveDiaryScope: async (request) => {
      const view = views[request.viewId];
      if (!view) return { ok: false, code: 'view-not-found' };
      if (Number.isInteger(request.viewRevision) && request.viewRevision !== view.targetRevision) {
        return { ok: false, code: 'view-target-changed' };
      }
      if (!request.contextAudience) return { ok: false, code: 'audience-required' };
      return { ok: true, scope: { workspaceId: view.workspaceId, sessionId: view.sessionId, contextAudience: request.contextAudience }, bindingRevision: view.targetRevision };
    },
    ...fakes,
  });
}

async function pauseOnlyJ(control, fakes, view = { viewId: 'v-a', viewRevision: 2 }) {
  fakes.setG('off', 4);
  fakes.setContact('off', 7);
  return await control.pauseCurrent({ ...view, confirm: true });
}

test('R1-01: status shows the target latest pause batch and resume with that pauseId restores only second, leaving first paused', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const alpha = await pauseOnlyJ(control, fakes);
  assert.equal(alpha.ok, true, JSON.stringify(alpha));
  assert.equal(alpha.pausedCount, 1);
  fakes.directions.push({ id: 'second', workspaceId: 'ws-a', sessionId: 's-1', topic: 'second', status: 'active', version: 1 });
  const beta = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(beta.ok, true, JSON.stringify(beta));
  assert.equal(beta.pausedCount, 1);
  const status = await control.status({ viewId: 'v-a', viewRevision: 2 });
  assert.equal(status.lastPause.pauseId, beta.pauseId);
  assert.equal(status.lastPause.itemCount, 1);
  assert.equal(status.lastPause.consumed, false);
  const resumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: beta.pauseId, confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.pauseId, beta.pauseId);
  assert.equal(resumed.resumedCount, 1);
  assert.equal(resumed.items.some((item) => item.activityId === 'j-learning:first'), false);
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'paused');
  assert.equal(fakes.directions.find((row) => row.id === 'second').status, 'active');
});

test('R1-02: pause status is isolated per view/session; no history returns empty and switching views never shows another target batch', async () => {
  const views = {
    'v-a': { targetRevision: 2, workspaceId: 'ws-a', sessionId: 's-1' },
    'v-a2': { targetRevision: 1, workspaceId: 'ws-a', sessionId: 's-2' },
    'v-b': { targetRevision: 1, workspaceId: 'ws-b', sessionId: 's-2' },
  };
  const fakes = createFakes();
  const control = await serviceFor({ fakes, views });
  const empty = await control.status({ viewId: 'v-b', viewRevision: 1 });
  assert.equal(empty.ok, true);
  assert.equal(empty.lastPause, null);
  const a = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  const a2 = await control.pauseCurrent({ viewId: 'v-a2', viewRevision: 1, confirm: true });
  const b = await control.pauseCurrent({ viewId: 'v-b', viewRevision: 1, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a2.ok, true, JSON.stringify(a2));
  assert.equal(b.ok, true, JSON.stringify(b));
  const statusA = await control.status({ viewId: 'v-a', viewRevision: 2 });
  const statusA2 = await control.status({ viewId: 'v-a2', viewRevision: 1 });
  const statusB = await control.status({ viewId: 'v-b', viewRevision: 1 });
  assert.equal(statusA.lastPause.pauseId, a.pauseId);
  assert.equal(statusA2.lastPause.pauseId, a2.pauseId);
  assert.equal(statusB.lastPause.pauseId, b.pauseId);
  assert.notEqual(a.pauseId, a2.pauseId);
  assert.equal(statusA.lastPause.pauseId === a2.pauseId, false);
  assert.equal((await control.status({ viewId: 'v-a', viewRevision: 2 })).lastPause.pauseId, a.pauseId);
});

test('R1-03: resume requires the exact pauseId and blocks missing, superseded, consumed and changed-target requests without restoring anything', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const alpha = await pauseOnlyJ(control, fakes);
  assert.equal(alpha.pausedCount, 1);
  fakes.directions.push({ id: 'second', workspaceId: 'ws-a', sessionId: 's-1', topic: 'second', status: 'active', version: 1 });
  const beta = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(beta.pausedCount, 1);
  const missing = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'pause-id-required');
  const old = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: alpha.pauseId, confirm: true });
  assert.equal(old.ok, false);
  assert.equal(old.code, 'pause-superseded');
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'paused');
  assert.equal(fakes.directions.find((row) => row.id === 'second').status, 'paused');
  const staleView = await control.resumeLast({ viewId: 'v-a', viewRevision: 3, pauseId: beta.pauseId, confirm: true });
  assert.equal(staleView.ok, false);
  assert.equal(staleView.code, 'view-target-changed');
  const resumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: beta.pauseId, confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.pauseId, beta.pauseId);
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'paused');
  assert.equal(fakes.directions.find((row) => row.id === 'second').status, 'active');
  const consumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: beta.pauseId, confirm: true });
  assert.equal(consumed.ok, false);
  assert.equal(consumed.code, 'pause-already-consumed');
});

test('R1-04: already paused items stay out of the new batch; revoked/changed items are skipped without touching other items', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  fakes.setG('off', 4);
  fakes.setContact('off', 7);
  fakes.directions.find((row) => row.id === 'first').status = 'paused';
  fakes.directions.find((row) => row.id === 'first').version = 3;
  fakes.directions.push({ id: 'second', workspaceId: 'ws-a', sessionId: 's-1', topic: 'second', status: 'active', version: 1 });
  const paused = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(paused.ok, true, JSON.stringify(paused));
  assert.equal(paused.pausedCount, 1);
  assert.equal(paused.activities.find((item) => item.activityId === 'j-learning:first').status, 'already-paused');
  const resumed = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.resumedCount, 1);
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'paused');
  assert.equal(fakes.directions.find((row) => row.id === 'second').status, 'active');
});

test('R1-05: duplicate concurrent resume requests take effect once; a revoked G item is skipped and never re-enabled', async () => {
  const fakes = createFakes();
  const control = await serviceFor({ fakes });
  const paused = await control.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(paused.pausedCount, 3);
  const [one, two] = await Promise.all([
    control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true }),
    control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true }),
  ]);
  const ok = [one, two].filter((item) => item.ok === true);
  const rejected = [one, two].filter((item) => item.ok === false);
  assert.equal(ok.length, 1, JSON.stringify({ one, two }));
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].code, 'pause-already-consumed');
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'active');
  assert.equal(fakes.calls.filter((call) => call.method === 'g.resume').length, 1, 'one batch is resumed once');

  const second = createFakes();
  const control2 = await serviceFor({ fakes: second });
  const batch = await control2.pauseCurrent({ viewId: 'v-a', viewRevision: 2, confirm: true });
  assert.equal(batch.pausedCount, 3);
  second.setG('off', 20);
  second.setContact('off', 21);
  const resumed = await control2.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: batch.pauseId, confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.resumedCount, 1);
  assert.equal(resumed.skippedCount, 2);
  const g = resumed.items.find((item) => item.activityId === 'g-proactive');
  const c = resumed.items.find((item) => item.activityId === 'g-contact');
  assert.equal(g.status, 'skipped');
  assert.equal(g.code, 'not-paused');
  assert.equal(c.status, 'skipped');
  assert.equal(c.code, 'not-paused');
  assert.equal(second.calls.some((call) => call.method === 'g.resume' || call.method === 'gContact.resume'), false, 'revoked items are never re-enabled');
});

test('R1-06: rebinding a view or restarting the service loses the old batch and never guesses another target', async () => {
  const views = { 'v-a': { targetRevision: 2, workspaceId: 'ws-a', sessionId: 's-1' } };
  const fakes = createFakes();
  const control = await serviceFor({ fakes, views });
  const paused = await pauseOnlyJ(control, fakes);
  assert.equal(paused.ok, true, JSON.stringify(paused));
  views['v-a'].sessionId = 's-2';
  const rebind = await control.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(rebind.ok, false);
  assert.equal(rebind.code, 'pause-target-changed');
  assert.equal(fakes.directions.find((row) => row.id === 'first').status, 'paused');
  const reboundStatus = await control.status({ viewId: 'v-a', viewRevision: 2 });
  assert.equal(reboundStatus.lastPause, null, 'the old target batch is not shown for the rebound view');

  views['v-a'].sessionId = 's-1';
  const restarted = await serviceFor({ fakes: createFakes(), views });
  const lost = await restarted.resumeLast({ viewId: 'v-a', viewRevision: 2, pauseId: paused.pauseId, confirm: true });
  assert.equal(lost.ok, false);
  assert.equal(lost.code, 'pause-record-lost');
});
