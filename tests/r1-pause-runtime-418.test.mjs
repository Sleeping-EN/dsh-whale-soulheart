import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthorizationRuntimeAdapters } from '../src/host/authorization-runtime-adapters.js';

const W = 'ws_runtime_workspace';
const S1 = 'sess-runtime-1';
const S2 = 'sess-runtime-2';
const scopeOf = (sessionId) => ({ workspaceId: W, sessionId });
const keyOf = (sessionId) => `${W}|${sessionId}`;
const byKey = (items) => new Map(items.map((item) => [item.key, item]));

function makeRuntime({ autonomyPolicy = null, lifePolicy = null } = {}) {
  const hb = { status: 'active', version: 1, pauseCalls: 0, resumeCalls: 0 };
  const heartbeat = {
    viewState: async () => ({ ok: true, activation: { status: hb.status, authorizationVersion: hb.version } }),
    pause: async () => { hb.pauseCalls += 1; if (hb.status === 'active') { hb.status = 'paused'; hb.version += 1; } return { ok: true }; },
    resume: async () => { hb.resumeCalls += 1; if (hb.status === 'paused') { hb.status = 'active'; hb.version += 1; } return { ok: true }; },
  };
  const autonomyState = { phase: 'active', version: 1, policy: autonomyPolicy };
  const autonomy = {
    viewState: () => ({ ok: true, phase: autonomyState.phase, authorization: { version: autonomyState.version }, policy: autonomyState.policy }),
    pause: () => { if (autonomyState.phase === 'active') { autonomyState.phase = 'paused'; autonomyState.version += 1; } return { ok: true }; },
    resume: () => { if (autonomyState.phase === 'paused') { autonomyState.phase = 'active'; autonomyState.version += 1; } return { ok: true }; },
  };
  const lifeState = { phase: 'active', version: 1, policy: lifePolicy, pausedScope: null };
  const life = {
    viewState: async (scope) => ({ ok: true, phase: lifeState.phase, authorization: { version: lifeState.version }, policy: lifeState.policy, pausedScope: lifeState.pausedScope, requested: scope ?? null }),
    pause: async (scope) => { if (lifeState.phase === 'active') { lifeState.phase = 'paused'; lifeState.version += 1; lifeState.pausedScope = scope ?? null; } return { ok: true }; },
    resume: async (scope) => { if (lifeState.phase === 'paused') { lifeState.phase = 'active'; lifeState.version += 1; lifeState.pausedScope = null; } return { ok: true }; },
  };
  const gProactive = new Map([S1, S2].map((sessionId) => [keyOf(sessionId), { phase: 'active', version: 1 }]));
  const gContact = new Map([S1, S2].map((sessionId) => [keyOf(sessionId), { phase: 'active', version: 1, configured: true }]));
  const gProactiveApi = {
    view: async (scope) => {
      const state = gProactive.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      return { ok: true, phase: state.phase, authorization: { version: state.version } };
    },
    pause: async (scope, options = {}) => {
      const state = gProactive.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      if (options.expectedVersion !== undefined && options.expectedVersion !== state.version) return { ok: false, code: 'version-changed' };
      if (state.phase === 'active') { state.phase = 'paused'; state.version += 1; }
      return { ok: true };
    },
    resume: async (scope, options = {}) => {
      const state = gProactive.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      if (options.expectedVersion !== undefined && options.expectedVersion !== state.version) return { ok: false, code: 'version-changed' };
      if (state.phase === 'paused') { state.phase = 'active'; state.version += 1; }
      return { ok: true };
    },
  };
  const gContactApi = {
    status: async (scope) => {
      const state = gContact.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      return { ok: true, configured: state.configured, phase: state.phase, authorization: { version: state.version } };
    },
    pause: async (scope, options = {}) => {
      const state = gContact.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      if (options.expectedVersion !== undefined && options.expectedVersion !== state.version) return { ok: false, code: 'version-changed' };
      if (state.phase === 'active') { state.phase = 'paused'; state.version += 1; }
      return { ok: true };
    },
    resume: async (scope) => {
      const state = gContact.get(keyOf(scope.sessionId));
      if (!state) return { ok: false, code: 'not-configured' };
      if (state.phase === 'paused') { state.phase = 'active'; state.version += 1; }
      return { ok: true };
    },
  };
  const directions = [
    { id: 'j1', sessionId: S1, status: 'active', version: 1 },
    { id: 'j2', sessionId: S1, status: 'active', version: 1 },
    { id: 'j3', sessionId: S2, status: 'active', version: 1 },
  ];
  const jKnowledge = {
    learningList: (scope) => ({ ok: true, items: directions.filter((entry) => entry.sessionId === scope.sessionId).map((entry) => ({ ...entry })) }),
    learningSetStatus: (scope, id, status) => {
      const direction = directions.find((entry) => entry.id === id && entry.sessionId === scope.sessionId);
      if (!direction) return { ok: false, code: 'direction-not-found' };
      if (direction.status !== status) { direction.status = status; direction.version += 1; }
      return { ok: true, direction: { ...direction } };
    },
  };
  const adapter = createAuthorizationRuntimeAdapters({
    heartbeat, autonomy, life, gProactive: gProactiveApi, gContact: gContactApi, jKnowledge,
    verifyScope: async () => ({ ok: true }),
  });
  return {
    adapter, hb, autonomyState, lifeState, gProactive, gContact, directions,
    snapshot: () => ({
      hb: { status: hb.status, version: hb.version },
      autonomy: { phase: autonomyState.phase, version: autonomyState.version },
      life: { phase: lifeState.phase, version: lifeState.version },
      gProactive: Object.fromEntries([...gProactive].map(([key, value]) => [key, { ...value }])),
      gContact: Object.fromEntries([...gContact].map(([key, value]) => [key, { phase: value.phase, version: value.version }])),
      directions: directions.map((entry) => ({ ...entry })),
    }),
  };
}

test('R1-02 adapter ranges: installation-level A/autonomy/life are skipped by a single fish; G and J follow only the verified fish scope', async () => {
  const h = makeRuntime({
    autonomyPolicy: { workspaceId: W, sessionId: S2 },
    lifePolicy: { workspaceId: W, sessionId: S2, contextAudience: 'owner' },
  });
  const pause = await h.adapter.pauseRuntime({ scope: 'individual', individualId: 'fish-a', scopes: [scopeOf(S1)] });
  const items = byKey(pause.items);
  assert.equal(items.get('A:heartbeat').status, 'skipped');
  assert.equal(items.get('A:heartbeat').reason, 'installation-global-not-attributable-to-one-individual');
  assert.equal(items.get('autonomy').status, 'skipped');
  assert.equal(items.get('life').status, 'skipped');
  assert.equal(h.hb.pauseCalls, 0, 'the installation heartbeat is never paused for one fish');
  assert.equal(h.autonomyState.phase, 'active');
  assert.equal(h.lifeState.phase, 'active');
  assert.equal(items.get(`G-proactive:${keyOf(S1)}`).status, 'paused');
  assert.equal(items.get(`G-contact:${keyOf(S1)}`).status, 'paused');
  assert.equal(items.get(`J:${keyOf(S1)}:j1`).status, 'paused');
  assert.equal(items.get(`J:${keyOf(S1)}:j2`).status, 'paused');
  assert.equal(items.has(`G-proactive:${keyOf(S2)}`), false);
  assert.equal(items.get('G-contact:external-channels').status, 'skipped');
  const snapshot = h.snapshot();
  assert.equal(snapshot.gProactive[keyOf(S1)].phase, 'paused');
  assert.equal(snapshot.gProactive[keyOf(S2)].phase, 'active');
  assert.equal(snapshot.gContact[keyOf(S2)].phase, 'active');
  assert.equal(snapshot.directions.find((entry) => entry.id === 'j1').status, 'paused');
  assert.equal(snapshot.directions.find((entry) => entry.id === 'j3').status, 'active');

  const resumed = await h.adapter.resumeRuntime({ items: pause.items });
  const resumedItems = byKey(resumed.items);
  assert.equal(resumedItems.get(`G-proactive:${keyOf(S1)}`).status, 'resumed');
  assert.equal(resumedItems.get(`G-contact:${keyOf(S1)}`).status, 'resumed');
  assert.equal(resumedItems.get(`J:${keyOf(S1)}:j1`).status, 'resumed');
  assert.equal(resumedItems.has(`G-proactive:${keyOf(S2)}`), false);
  assert.equal(h.snapshot().gProactive[keyOf(S1)].phase, 'active');

  const global = await h.adapter.pauseRuntime({ scope: 'global', scopes: [scopeOf(S1), scopeOf(S2)] });
  const globalItems = byKey(global.items);
  assert.equal(globalItems.get('A:heartbeat').status, 'paused');
  assert.equal(globalItems.get('autonomy').status, 'paused');
  assert.equal(globalItems.get('life').status, 'paused');
  assert.equal(globalItems.get(`G-proactive:${keyOf(S1)}`).status, 'paused');
  assert.equal(globalItems.get(`G-proactive:${keyOf(S2)}`).status, 'paused');
  assert.equal(globalItems.get(`J:${keyOf(S2)}:j3`).status, 'paused');
  assert.equal(globalItems.get('F:timed-review').status, 'skipped');
  assert.equal(globalItems.get('H:auto-policy').status, 'skipped');
  assert.equal(h.snapshot().hb.status, 'paused');
  assert.equal(h.snapshot().autonomy.phase, 'paused');
  assert.equal(h.snapshot().life.phase, 'paused');

  const globalResume = await h.adapter.resumeRuntime({ items: global.items });
  assert.equal([...byKey(globalResume.items).values()].filter((item) => item.status === 'resumed').length >= 8, true);
  assert.equal(h.snapshot().hb.status, 'active');
  assert.equal(h.snapshot().autonomy.phase, 'active');
  assert.equal(h.snapshot().life.phase, 'active');
  assert.equal(Object.values(h.snapshot().gProactive).every((entry) => entry.phase === 'active'), true);
  assert.equal([...h.snapshot().directions].every((entry) => entry.status === 'active'), true);
});

test('R1-02 adapter scoping: a policy that belongs to fish A is paused by A and untouched by B; resumes refuse changed versions', async () => {
  const h = makeRuntime({ autonomyPolicy: { workspaceId: W, sessionId: S1 }, lifePolicy: { workspaceId: W, sessionId: S1, contextAudience: 'owner' } });
  const pauseA = await h.adapter.pauseRuntime({ scope: 'individual', individualId: 'fish-a', scopes: [scopeOf(S1)] });
  const itemsA = byKey(pauseA.items);
  assert.equal(itemsA.get('autonomy').status, 'paused');
  assert.equal(itemsA.get('life').status, 'paused');
  assert.equal(h.autonomyState.phase, 'paused');
  assert.equal(h.lifeState.phase, 'paused');
  assert.equal(h.lifeState.pausedScope.workspaceId, W);
  assert.equal(h.lifeState.pausedScope.sessionId, S1);
  assert.equal(itemsA.get('A:heartbeat').status, 'skipped');

  const pauseB = await h.adapter.pauseRuntime({ scope: 'individual', individualId: 'fish-b', scopes: [scopeOf(S2)] });
  const itemsB = byKey(pauseB.items);
  assert.equal(itemsB.get('autonomy').reason, 'shared-or-not-owned-by-this-individual');
  assert.equal(itemsB.get('life').reason, 'shared-or-not-owned-by-this-individual');
  assert.equal(itemsB.get('autonomy').status, 'skipped');
  assert.equal(h.autonomyState.pausedScope ?? null, null);
  assert.equal(h.lifeState.pausedScope.sessionId, S1, 'fish B did not steal or resume fish A policy');

  const resumedA = await h.adapter.resumeRuntime({ items: pauseA.items });
  assert.equal(byKey(resumedA.items).get('autonomy').status, 'resumed');
  assert.equal(byKey(resumedA.items).get('life').status, 'resumed');
  const future = [...pauseA.items.filter((item) => item.status === 'paused')];
  await h.adapter.pauseRuntime({ scope: 'individual', individualId: 'fish-a', scopes: [scopeOf(S1)] });
  // Directly mutate one module after pause; the adapter resume must refuse it.
  const gState = h.gProactive.get(keyOf(S1));
  const gPausedVersion = gState.version;
  gState.version += 1;
  const versionItems = future.filter((item) => item.key === `G-proactive:${keyOf(S1)}`).map((item) => ({ ...item, versionAfter: gPausedVersion }));
  const versionResume = await h.adapter.resumeRuntime({ items: versionItems });
  assert.equal(byKey(versionResume.items).get(`G-proactive:${keyOf(S1)}`).status, 'skipped');
  assert.equal(byKey(versionResume.items).get(`G-proactive:${keyOf(S1)}`).reason, 'version-changed');
  assert.equal(gState.phase, 'paused');
  // A manual (non-centre) pause is reported as already paused and is not
  // resumed by a batch that did not create it.
  const manual = makeRuntime();
  manual.gProactive.get(keyOf(S1)).phase = 'paused';
  manual.gProactive.get(keyOf(S1)).version = 7;
  const already = await manual.adapter.pauseRuntime({ scope: 'individual', individualId: 'fish-a', scopes: [scopeOf(S1)] });
  assert.equal(byKey(already.items).get(`G-proactive:${keyOf(S1)}`).status, 'already-paused');
  assert.equal(byKey(already.items).get(`G-proactive:${keyOf(S1)}`).alreadyPausedBeforeBatch, true);
  const manualResume = await manual.adapter.resumeRuntime({ items: already.items.filter((item) => item.key === `G-proactive:${keyOf(S1)}`) });
  assert.equal(byKey(manualResume.items).get(`G-proactive:${keyOf(S1)}`).status, 'skipped');
  assert.equal(manual.gProactive.get(keyOf(S1)).phase, 'paused');
});

test('R2 adapter retry narrowing: onlyKeys dispatches only the failed item and never touches the rest of its scope group', async () => {
  for (const scenario of ['G', 'J', 'A', 'autonomy']) {
    const h = makeRuntime({
      autonomyPolicy: { workspaceId: W, sessionId: S2 },
      lifePolicy: { workspaceId: W, sessionId: S2, contextAudience: 'owner' },
    });
    const onlyKey = scenario === 'G' ? `G-proactive:${keyOf(S1)}`
      : scenario === 'J' ? `J:${keyOf(S1)}:j1` : scenario === 'A' ? 'A:heartbeat' : 'autonomy';
    const paused = await h.adapter.pauseRuntime({ scope: 'global', individualId: null, scopes: [scopeOf(S1), scopeOf(S2)], onlyKeys: [onlyKey] });
    assert.equal(paused.ok, true);
    assert.equal(paused.items.length, 1, `${scenario} only returns the requested key`);
    assert.equal(paused.items[0].key, onlyKey);
    assert.equal(paused.items[0].status, 'paused');
    const snapshot = h.snapshot();
    if (scenario !== 'G') {
      assert.equal(snapshot.gProactive[keyOf(S1)].phase, 'active', `${scenario} does not pause G`);
      assert.equal(snapshot.gContact[keyOf(S1)].phase, 'active', `${scenario} does not pause G contact`);
    }
    if (scenario !== 'A') assert.equal(snapshot.hb.status, 'active', `${scenario} does not pause A heartbeat`);
    if (scenario !== 'autonomy') assert.equal(snapshot.autonomy.phase, 'active', `${scenario} does not pause autonomy`);
    assert.equal(snapshot.life.phase, 'active', `${scenario} does not pause life`);
    if (scenario !== 'J') {
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j1').status, 'active', `${scenario} does not pause J`);
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j2').status, 'active', `${scenario} does not pause J`);
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j3').status, 'active', `${scenario} does not pause J`);
    } else {
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j1').status, 'paused');
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j2').status, 'active', 'same-scope second J direction stays active');
      assert.equal(snapshot.directions.find((entry) => entry.id === 'j3').status, 'active', 'other-scope J direction stays active');
    }
  }
});
