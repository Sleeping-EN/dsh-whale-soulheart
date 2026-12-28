import test from 'node:test';
import assert from 'node:assert/strict';
import { offerHeartbeatOpportunity } from '../src/host/proactive-opportunity.js';

const event = {
  atUtcMs: 1790000000000,
  sessionId: 'target-session',
  decisions: [{ callbackId: 'callback-1' }, { callbackId: 'callback-2' }],
};
const active = { ok: true, binding: { workspaceId: 'ws_test', sessionId: 'target-session' } };
const resolved = {
  ok: true,
  bindingRevision: 7,
  scope: {
    workspaceId: 'ws_test', sessionId: 'target-session', contextAudience: 'owner', hostWorkspaceId: 'registry-target',
  },
};

function harness(overrides = {}) {
  const order = [];
  const calls = { j: [], g: [] };
  const life = overrides.life === undefined
    ? { async onHeartbeatOpportunity() { order.push('life'); return { handled: true }; } }
    : overrides.life;
  const jKnowledge = overrides.jKnowledge === undefined
    ? { learningOpportunity(input) { order.push('j'); calls.j.push(input); return { attempted: 1 }; } }
    : overrides.jKnowledge;
  const gContact = overrides.gContact === undefined
    ? { async runOpportunity(scope, opportunity) { order.push('g'); calls.g.push({ scope, opportunity }); return { ok: true }; } }
    : overrides.gContact;
  return {
    order, calls, life, jKnowledge, gContact,
    deps: {
      life, jKnowledge, gContact,
      activeBinding: overrides.activeBinding ?? (async () => active),
      resolveScope: overrides.resolveScope ?? (async () => resolved),
    },
  };
}

test('A heartbeat: life owns the internal activity slot, G is still offered its separate silent/contact decision', async () => {
  const h = harness();
  const result = await offerHeartbeatOpportunity(event, h.deps);
  assert.deepEqual(h.order, ['life', 'g'], 'J is skipped when life handled, but G still decides');
  assert.equal(h.calls.j.length, 0);
  assert.equal(result.ok, true);
  assert.equal(result.lifeHandled, true);
  assert.equal(result.jAttempted, 0);
  assert.equal(result.gConsidered, true);
  assert.equal(h.calls.g.length, 1);
  assert.deepEqual(h.calls.g[0].scope, resolved.scope);
  assert.deepEqual(h.calls.g[0].opportunity, {
    opportunityId: `a-heartbeat:${event.atUtcMs}:target-session:7`,
    source: 'greeting',
    trigger: 'a-heartbeat',
  });
});

test('A heartbeat: when life does not handle it J runs once per callback and G still chooses separately', async () => {
  const h = harness({
    life: { async onHeartbeatOpportunity() { h.order.push('life'); return { handled: false }; } },
  });
  const result = await offerHeartbeatOpportunity(event, h.deps);
  assert.deepEqual(h.order, ['life', 'j', 'j', 'g']);
  assert.equal(h.calls.j.length, 2);
  assert.deepEqual(h.calls.j.map((item) => item.eventId), ['callback-1', 'callback-2']);
  assert.equal(result.jAttempted, 2);
  assert.equal(result.gConsidered, true);
  assert.equal(h.calls.g.length, 1);
});

test('A heartbeat: a life failure fails closed for this opportunity and never retries through J or G', async () => {
  const h = harness({
    life: { async onHeartbeatOpportunity() { throw new Error('life failed'); } },
  });
  const result = await offerHeartbeatOpportunity(event, h.deps);
  assert.equal(result.ok, false);
  assert.equal(result.failedClosed, true);
  assert.equal(result.gConsidered, false);
  assert.deepEqual(h.order, []);
  assert.equal(h.calls.j.length, 0);
  assert.equal(h.calls.g.length, 0);
});

test('A heartbeat: only the confirmed session bound to the current revision receives a G opportunity', async () => {
  const mismatch = harness({
    life: null,
    activeBinding: async () => ({ ok: true, binding: { workspaceId: 'ws_test', sessionId: 'another-session' } }),
  });
  const omitted = await offerHeartbeatOpportunity({ ...event, decisions: [] }, mismatch.deps);
  assert.equal(omitted.gConsidered, false);
  assert.equal(mismatch.calls.g.length, 0);

  const unbound = harness({
    life: null,
    activeBinding: async () => ({ ok: false, code: 'scope-unbound', binding: null }),
  });
  await offerHeartbeatOpportunity({ ...event, decisions: [] }, unbound.deps);
  assert.equal(unbound.calls.g.length, 0);

  const invalidScope = harness({
    life: null,
    resolveScope: async () => ({ ok: false, code: 'binding-changed' }),
  });
  const denied = await offerHeartbeatOpportunity({ ...event, decisions: [] }, invalidScope.deps);
  assert.equal(denied.gConsidered, false);
  assert.equal(invalidScope.calls.g.length, 0);
});

test('A heartbeat: G failures stay inside the G decision and the A callback never throws', async () => {
  const h = harness({
    life: null,
    jKnowledge: null,
    gContact: { async runOpportunity() { throw new Error('g failed'); } },
  });
  const result = await offerHeartbeatOpportunity({ ...event, decisions: [] }, h.deps);
  assert.equal(result.ok, true);
  assert.equal(result.gFailed, true);
  assert.equal(result.gConsidered, false);
});

test('4.15 background target: a heartbeat opportunity uses its own verified workspace/session and ignores whichever view is currently focused', async () => {
  const h = harness({
    life: null,
    activeBinding: async () => ({ ok: false, code: 'scope-unbound', binding: null }),
    backgroundScope: async (target) => {
      assert.deepEqual(target, { workspaceId: 'ws_background', sessionId: 'target-session' });
      return {
        ok: true, bindingRevision: 1,
        scope: { workspaceId: 'ws_background', sessionId: 'target-session', contextAudience: 'owner' },
      };
    },
  });
  h.deps.backgroundScope = async (target) => {
    h.calls.gBackground = h.calls.gBackground || [];
    h.calls.gBackground.push(target);
    return {
      ok: true, bindingRevision: 1,
      scope: { workspaceId: 'ws_background', sessionId: 'target-session', contextAudience: 'owner' },
    };
  };
  const result = await offerHeartbeatOpportunity({
    ...event, workspaceId: 'ws_background', decisions: [],
  }, h.deps);
  assert.equal(result.gConsidered, true);
  assert.equal(h.calls.g.length, 1);
  assert.deepEqual(h.calls.g[0].scope.workspaceId, 'ws_background');
  assert.deepEqual(h.calls.gBackground, [{ workspaceId: 'ws_background', sessionId: 'target-session' }]);
  assert.equal(h.calls.g[0].opportunity.opportunityId, `a-heartbeat:${event.atUtcMs}:target-session:1`);
});

test('A heartbeat: no G service or no callback id skips only the affected stage safely', async () => {
  const noG = harness({ life: null, jKnowledge: null, gContact: null });
  const first = await offerHeartbeatOpportunity(event, noG.deps);
  assert.equal(first.ok, true);
  assert.equal(first.gConsidered, false);
  assert.equal(noG.calls.j.length, 0, 'no J service in this harness and no G service');

  const noCallbacks = harness({ life: null, jKnowledge: null });
  const second = await offerHeartbeatOpportunity({ ...event, decisions: [{ callbackId: null }] }, noCallbacks.deps);
  assert.equal(second.ok, true);
  assert.equal(second.jAttempted, 0);
  assert.equal(second.gConsidered, true, 'G still gets the opportunity without a delegated callback');
  assert.equal(noCallbacks.calls.g.length, 1);
});
