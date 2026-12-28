import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseLifeWishText } from '../src/core/autonomous-life.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';

const scope = { workspaceId: 'ws-dream', sessionId: 'sess-dream', contextAudience: 'owner' };
const at = Date.parse('2026-12-27T23:30:00+08:00');

function dreamPolicy() {
  return {
    mode: 'custom', ...scope,
    activities: { learning: false, review: false, diaryDraft: false, share: false, dream: true },
    context: { agentMood: false, memorySummary: false, personaSummary: false },
    dailyActivityLimit: 2, minIntervalMs: 0, timeZone: 'Asia/Shanghai',
    schedule: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00' },
    sleep: { during: 'low-frequency', minIntervalMs: 2 * 60 * 60 * 1000 },
  };
}

async function applyPolicy(service) {
  const preview = await service.previewPolicy(scope, { policy: dreamPolicy() });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPolicyPreview(scope, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('negated dream phrase never enables a life dream or another activity', () => {
  const suppressed = parseLifeWishText('今晚不记梦', scope, { timeZone: 'Asia/Shanghai' });
  assert.equal(suppressed.ok, false);
  assert.equal(suppressed.code, 'life-wish-dream-suppression-is-b-related');
  const mixed = parseLifeWishText('晚上不记梦，但可以学习摄影。', scope, { timeZone: 'Asia/Shanghai' });
  assert.equal(mixed.ok, true, JSON.stringify(mixed));
  assert.equal(mixed.policy.activities.dream, false);
  assert.equal(mixed.policy.activities.learning, true);
});

test('a B night directive blocks automatic simulated dream generation without fabricating a dream', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-dream-suppression-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  let now = at;
  let allowed = false;
  const calls = [];
  const service = createAutonomousLifeService({
    statePath: path.join(dir, 'autonomous-life.json'),
    now: () => now,
    canRecordDream: (request) => {
      calls.push(request);
      return allowed ? { ok: true, allowed: true } : {
        ok: true, allowed: false, reason: 'dream-suppressed-tonight',
      };
    },
  });
  await applyPolicy(service);
  const result = await service.onHeartbeatOpportunity({
    atUtcMs: at, sessionId: scope.sessionId, decisions: [{ callbackId: 'suppressed-1' }],
  });
  assert.equal(result.kind, 'dream');
  assert.equal(result.acted, false);
  assert.equal(result.outcome, 'skipped');
  assert.equal(result.reason, 'dream-suppressed-tonight');
  assert.equal(service.viewState(scope).dreams.length, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].workspaceId, scope.workspaceId);
  assert.equal(calls[0].sessionId, scope.sessionId);
  assert.equal(calls[0].contextAudience, 'owner');
  assert.equal(calls[0].atUtcMs, at);
  const raw = JSON.parse(await fsp.readFile(service.statePath, 'utf8'));
  assert.equal(raw.dreams.length, 0);
  assert.equal(raw.ledger.at(-1).acted, false);
  assert.equal(raw.ledger.at(-1).outcome, 'skipped');
  assert.equal(raw.ledger.at(-1).reason, 'dream-suppressed-tonight');
});

test('without a suppression the same dream opportunity still records the labelled simulation', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-dream-allowed-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const service = createAutonomousLifeService({
    statePath: path.join(dir, 'autonomous-life.json'),
    now: () => at,
    canRecordDream: () => ({ ok: true, allowed: true }),
  });
  await applyPolicy(service);
  const result = await service.onHeartbeatOpportunity({
    atUtcMs: at, sessionId: scope.sessionId, decisions: [{ callbackId: 'allowed-1' }],
  });
  assert.equal(result.kind, 'dream');
  assert.equal(result.acted, true);
  const dream = service.viewState(scope).dreams.at(-1);
  assert.equal(dream.simulated, true);
  assert.equal(dream.dream, true);
  assert.equal(dream.fact, false);
});
