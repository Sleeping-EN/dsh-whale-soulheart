import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';

const DASH = { kind: 'dashboard', confirm: true };
const START = Date.parse('2026-12-31T01:00:00.000Z');

function config(updatedAt = '2026-12-31T00:00:00.000Z') {
  return {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt,
  };
}

function makeClock(start = START) {
  let current = start;
  let sequence = 0;
  const timers = new Set();
  async function settle() {
    for (let index = 0; index < 8; index += 1) await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return {
    now: () => current,
    timeout(callback, delay) {
      const item = { id: ++sequence, at: current + delay, callback, active: true };
      timers.add(item);
      return () => { item.active = false; timers.delete(item); };
    },
    async advance(ms) {
      current += ms;
      for (let guard = 0; guard < 30; guard += 1) {
        const due = [...timers].filter((item) => item.active && item.at <= current).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.active = false; timers.delete(due);
        due.callback();
        await settle();
      }
      await settle();
    },
    pending: () => [...timers].filter((item) => item.active).sort((a, b) => a.at - b.at).map((item) => item.at),
  };
}

async function setup(dir, { resolveOwner, onInternalEvent, clock = makeClock(), files } = {}) {
  const configPath = path.join(dir, 'a-routine.json');
  const ledgerPath = path.join(dir, 'a-heartbeat-ledger.json');
  const hostContextPath = path.join(dir, 'a-heartbeat-host-context.json');
  if (!files) await fsp.writeFile(configPath, `${JSON.stringify(config(), null, 2)}\n`, 'utf8');
  const options = {
    configPath, ledgerPath, hostContextPath, now: clock.now, timerTimeout: clock.timeout,
    isSessionValid: async (id) => id === 'session-a' ? { valid: true, via: 'live' } : { valid: false, code: 'session-missing' },
    listSessions: async () => [{ id: 'session-a', live: true, persisted: false }],
    ...(resolveOwner ? { resolveOwner } : {}),
    ...(onInternalEvent ? { onInternalEvent } : {}),
  };
  const make = () => createAHeartbeatService(options);
  const service = make();
  await service.start();
  return { dir, configPath, ledgerPath, hostContextPath, clock, service, make };
}

async function withDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa419-a-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

test('PA419-03/04: heartbeat authorization stores the fish and generation; rebinding or unbinding blocks the due fire', async () => {
  await withDir(async (dir) => {
    let binding = { ok: true, individualId: 'fish_a', channelRevision: 1, workspaceId: 'ws-a' };
    const emitted = [];
    const h = await setup(dir, {
      resolveOwner: async () => binding,
      onInternalEvent: async (event) => { emitted.push(event); },
    });
    try {
      const noOwner = await (async () => {
        const save = binding;
        binding = { ok: false, code: 'channel-not-bound' };
        try { return await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH }); }
        finally { binding = save; }
      })();
      assert.equal(noOwner.code, 'channel-not-bound', 'an unbound session cannot be authorized');

      const granted = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(granted.ok, true, JSON.stringify(granted));
      assert.deepEqual(granted.activation.owner, { ownerId: 'fish_a', channelRevision: 1 });
      assert.equal(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).version, 3,
        'an owner-bound A ledger uses the v3 downgrade barrier');
      const firstDue = granted.nextDueAtUtcMs;
      await h.clock.advance(firstDue - h.clock.now() + 4);
      let view = await h.service.viewState();
      assert.equal(view.lastResult.outcome, 'internal-event-accepted');
      assert.equal(emitted.length, 1);
      assert.equal(emitted[0].activationOwner.ownerId, 'fish_a', 'fan-out receives the authorized owner');
      assert.equal(view.internalEvents.accepted, 1);

      binding = { ok: true, individualId: 'fish_b', channelRevision: 2, workspaceId: 'ws-a' };
      const secondDue = view.nextDueAtUtcMs;
      await h.clock.advance(secondDue - h.clock.now() + 4);
      view = await h.service.viewState();
      assert.equal(emitted.length, 1, 'a rebound target does not receive the old fish activation');
      assert.equal(view.internalEvents.accepted, 1);

      binding = { ok: false, code: 'channel-not-bound' };
      if (Number.isFinite(view.nextDueAtUtcMs)) await h.clock.advance(view.nextDueAtUtcMs - h.clock.now() + 4);
      view = await h.service.viewState();
      assert.equal(emitted.length, 1, 'an unbound target does not receive the activation');
      assert.equal(view.internalEvents.accepted, 1);

      // 4.20: another fish cannot revoke or overwrite fish_a's live activation.
      binding = { ok: true, individualId: 'fish_b', channelRevision: 2, workspaceId: 'ws-a' };
      const conflict = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(conflict.ok, false, JSON.stringify(conflict));
      assert.equal(conflict.code, 'heartbeat-owner-policy-conflict');
      assert.deepEqual(conflict.occupiedBy, { ownerId: 'fish_a' });
      const afterConflict = await h.service.viewState();
      assert.equal(afterConflict.authorization?.status, 'active', 'the occupying activation stays active, not revoked');
      const ledgerAfterConflict = JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8'));
      const occupying = ledgerAfterConflict.activations?.[ledgerAfterConflict.currentActivationId] ?? null;
      assert.equal(occupying?.owner?.ownerId, 'fish_a', 'the occupying activation is not revoked');
      // After the owner explicitly cancels fish_a's activation, fish_b can authorize; it does not inherit the old activation.
      const cancelled = await h.service.cancel({ confirmation: DASH });
      assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
      const regrant = await h.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(regrant.ok, true, JSON.stringify(regrant));
      assert.equal(regrant.alreadyActive, undefined);
      assert.deepEqual(regrant.activation.owner, { ownerId: 'fish_b', channelRevision: 2 });
      assert.equal(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).version, 3);
    } finally {
      await h.service.dispose?.();
    }
  });
});

test('PA419-09: a 4.18 activation without an owner is retained but cannot fire after 4.19 owner enforcement is enabled', async () => {
  await withDir(async (dir) => {
    const clock = makeClock();
    const legacy = await setup(dir, { clock });
    try {
      const granted = await legacy.service.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: DASH });
      assert.equal(granted.ok, true, JSON.stringify(granted));
      assert.equal(granted.activation.owner, undefined, 'legacy activation has no owner');
      await legacy.service.dispose?.();
      const emitted = [];
      const upgraded = await setup(dir, {
        clock,
        files: { keep: true },
        resolveOwner: async () => ({ ok: true, individualId: 'fish_a', channelRevision: 3, workspaceId: 'ws-a' }),
        onInternalEvent: async (event) => { emitted.push(event); },
      });
      try {
        await upgraded.clock.advance(granted.nextDueAtUtcMs - upgraded.clock.now() + 4);
        const view = await upgraded.service.viewState();
        assert.equal(emitted.length, 0, 'legacy ownerless activation cannot fan out');
        assert.equal(view.internalEvents.accepted, 0);
        assert.ok(granted.activation.activationId, 'legacy activation remains present for audit/management');
      } finally { await upgraded.service.dispose?.(); }
    } finally { await legacy.service.dispose?.(); }
  });
});

test('PA419 R1: an owner-bound dynamic activation uses the v3 ledger barrier', async () => {
  await withDir(async (dir) => {
    const h = await setup(dir, {
      resolveOwner: async () => ({ ok: true, individualId: 'fish_a', channelRevision: 1, workspaceId: 'ws-a' }),
    });
    try {
      const plan = {
        baseMinutes: 60, minMinutes: 60, maxMinutes: 60, randomMaxMinutes: 0,
        routineOffsetMinutes: 0, personaOffsetMinutes: 0,
        stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' },
        pauseDuringSleep: false,
      };
      const preview = await h.service.previewDynamic(plan);
      assert.equal(preview.ok, true, JSON.stringify(preview));
      const saved = await h.service.saveDynamicPlan({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmation: DASH,
      });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      const authorized = await h.service.authorizeDynamic({
        sessionId: 'session-a', planRevision: saved.revision, confirmation: DASH,
      });
      assert.equal(authorized.ok, true, JSON.stringify(authorized));
      assert.deepEqual(authorized.activation.owner, { ownerId: 'fish_a', channelRevision: 1 });
      assert.equal(JSON.parse(await fsp.readFile(h.ledgerPath, 'utf8')).version, 3);
    } finally {
      await h.service.dispose?.();
    }
  });
});
