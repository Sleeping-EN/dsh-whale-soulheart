import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths } from '../src/host/c-mood-store.js';

const BASE = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };

test('C05 a new service instance reads the same records and Agent state after restart', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-restart-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const dataRoot = path.join(dir, 'state');
  const workspace = makeWorkspaceIdentity(dir, 'Restart workspace');
  const clock = { now: Date.parse('2026-12-24T12:00:00.000Z') };
  const a = createCMoodService({ dataRoot, now: () => clock.now });
  const add = await a.previewAction(workspace, 'user-add', BASE, { entry: 'dashboard' });
  const applied = await a.applyPlanFromDashboard(add.planId, { workspace, confirmationToken: add.confirmationToken });
  assert.equal(applied.ok, true);
  const en = await a.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard' });
  const enabled = await a.applyPlanFromDashboard(en.planId, { workspace, confirmationToken: en.confirmationToken });
  assert.equal(enabled.ok, true);
  const ev = await a.recordAgentEvent(workspace, { summary: '做成一件小事', appraisal: '开心一点', impact: { valence: 20, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 's' });
  assert.equal(ev.ok, true);
  const before = await a.view(workspace);

  const b = createCMoodService({ dataRoot, now: () => clock.now + 60 * 60 * 1000 });
  const after = await b.view(workspace);
  assert.equal(after.ok, true);
  assert.equal(after.user.records[0].id, before.user.records[0].id);
  assert.equal(after.user.records[0].text, '有点紧张');
  assert.equal(after.user.revision, before.user.revision);
  assert.equal(after.agent.enabled, true);
  assert.equal(after.agent.epoch, before.agent.epoch);
  assert.equal(after.agent.events[0].id, before.agent.events[0].id);
  // The Agent state is derived from the same stored event and clock; one hour later it has recovered toward baseline.
  assert.ok(after.agent.derived.state.valence > 60 && after.agent.derived.state.valence < 70);
  assert.equal(after.agent.settings_revision, before.agent.settings_revision);
});

test('C05 injected temp-file write failure leaves the authoritative ledger unchanged and removes temporary files', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-writefail-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const dataRoot = path.join(dir, 'state');
  const workspace = makeWorkspaceIdentity(dir, 'Failure workspace');
  const service = createCMoodService({ dataRoot });
  const first = await service.previewAction(workspace, 'user-add', BASE, { entry: 'dashboard' });
  const firstApplied = await service.applyPlanFromDashboard(first.planId, { workspace, confirmationToken: first.confirmationToken });
  assert.equal(firstApplied.ok, true);
  const file = cMoodLedgerPaths(dataRoot, workspace).user;
  const original = await fsp.readFile(file, 'utf8');
  const next = await service.previewAction(workspace, 'user-add', { ...BASE, text: '这次写不进去' }, { entry: 'dashboard' });
  assert.equal(next.ok, true);
  const realOpen = fsp.open;
  fsp.open = async function patchedOpen(target, ...rest) {
    if (String(target).includes('.tmp-')) {
      const error = new Error('injected write fault');
      error.code = 'EIO';
      throw error;
    }
    return realOpen.call(this, target, ...rest);
  };
  try {
    const failed = await service.applyPlanFromDashboard(next.planId, { workspace, confirmationToken: next.confirmationToken });
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'write-failed');
  } finally {
    fsp.open = realOpen;
  }
  assert.equal(await fsp.readFile(file, 'utf8'), original);
  const view = await service.view(workspace);
  assert.equal(view.user.records.length, 1);
  assert.equal(view.user.records[0].text, '有点紧张');
  const names = await fsp.readdir(path.dirname(file));
  assert.equal(names.some((name) => name.includes('.tmp-')), false, names.join(', '));
  assert.equal(names.some((name) => name.endsWith('.c-lock')), false, names.join(', '));
  assert.ok(names.some((name) => name.startsWith('c-user-mood.json.bak-')), 'existing content backup exists');
});
