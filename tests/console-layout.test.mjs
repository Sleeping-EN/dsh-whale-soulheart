import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createConsoleLayoutService, LEGACY_OVERVIEW_CARD_IDS,
} from '../src/host/console-layout-service.js';

const ws = (name) => ({ id: `ws_root_${name}`, root: `C:/synthetic/${name}`, registryId: `registry_${name}`, title: name });

async function withTemp(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-console-layout-'));
  try { return await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}
const serviceFor = (dir) => createConsoleLayoutService({ layoutsPath: path.join(dir, 'console-layouts.json'), now: () => Date.parse('2026-12-25T00:00:00Z') });

test('T01/T03: fresh layout is uninitialized and empty; add, duplicate, order, restart, remove and explicit clear are persisted', async () => withTemp(async (dir) => {
  const a = ws('alpha');
  let svc = serviceFor(dir);
  let view = await svc.view(a);
  assert.equal(view.ok, true);
  assert.equal(view.initialized, false);
  assert.equal(view.state, 'uninitialized');
  assert.deepEqual(view.selectedCardIds, []);

  let result = await svc.add(a, 'source');
  assert.equal(result.ok, true);
  assert.deepEqual(result.layout.selectedCardIds, ['source']);
  assert.equal(result.layout.state, 'active');
  result = await svc.add(a, 'source');
  assert.equal(result.changed, false);
  assert.deepEqual(result.layout.selectedCardIds, ['source']);
  await svc.add(a, 'heartbeat');
  await svc.add(a, 'persona-status');
  result = await svc.move(a, 'persona-status', 'up');
  assert.deepEqual(result.layout.selectedCardIds, ['source', 'persona-status', 'heartbeat']);
  result = await svc.move(a, 'source', 'up'); // already first: safe no-op
  assert.deepEqual(result.layout.selectedCardIds, ['source', 'persona-status', 'heartbeat']);
  result = await svc.remove(a, 'heartbeat');
  assert.deepEqual(result.layout.selectedCardIds, ['source', 'persona-status']);

  svc = serviceFor(dir); // simulated restart: reload the same independent layout file
  view = await svc.view(a);
  assert.equal(view.initialized, true);
  assert.deepEqual(view.selectedCardIds, ['source', 'persona-status']);
  assert.ok(view.revision >= 4);
  result = await svc.clear(a);
  assert.equal(result.layout.state, 'cleared');
  assert.deepEqual(result.layout.selectedCardIds, []);
  view = await serviceFor(dir).view(a);
  assert.equal(view.initialized, true);
  assert.equal(view.state, 'cleared');
  assert.notEqual(view.state, 'uninitialized');
}));

test('T03: layouts are isolated by profile/workspace/fish identity; unclear identity never reuses another layout', async () => withTemp(async (dir) => {
  const svc = serviceFor(dir);
  const a = ws('alpha');
  const b = ws('beta');
  await svc.add(a, 'source');
  await svc.add(b, 'dates');
  const viewA = await svc.view(a);
  const viewB = await svc.view(b);
  assert.deepEqual(viewA.selectedCardIds, ['source']);
  assert.deepEqual(viewB.selectedCardIds, ['dates']);
  assert.notEqual(viewA.scopeKey, viewB.scopeKey);
  // Same workspace id but a different fish/root is a different scope.
  const otherFish = { ...a, id: 'ws_root_other_fish', root: 'C:/synthetic/other-fish' };
  const other = await svc.view(otherFish);
  assert.equal(other.initialized, false);
  assert.notEqual(other.scopeKey, viewA.scopeKey);
  for (const invalid of [null, {}, { id: '', root: 'C:/x' }, { id: 'x', root: '' }]) {
    const result = await svc.view(invalid);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'identity-unavailable');
  }
}));

test('T03/T04: restore legacy is voluntary only; unknown IDs stay skippable and do not disturb other card ids', async () => withTemp(async (dir) => {
  const a = ws('alpha');
  const svc = serviceFor(dir);
  assert.equal((await svc.view(a)).initialized, false);
  const restored = await svc.restoreLegacy(a);
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.layout.selectedCardIds, [...LEGACY_OVERVIEW_CARD_IDS]);
  await svc.add(a, 'future-card');
  const view = await svc.view(a);
  assert.ok(view.selectedCardIds.includes('future-card'));
  assert.ok(view.selectedCardIds.includes('source'));
  const bad = await svc.add(a, 'Bad ID');
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'invalid-card-id');
}));

test('T03/T04: a damaged layout file is never overwritten; stale writes are rejected', async () => withTemp(async (dir) => {
  const file = path.join(dir, 'console-layouts.json');
  await fsp.writeFile(file, '{ broken layout', 'utf8');
  const svc = serviceFor(dir);
  const a = ws('alpha');
  assert.deepEqual(await svc.view(a), { ok: false, code: 'layout-invalid' });
  assert.deepEqual(await svc.add(a, 'source'), { ok: false, code: 'layout-invalid' });
  assert.equal(await fsp.readFile(file, 'utf8'), '{ broken layout');
  await fsp.rm(file);
  const fresh = serviceFor(dir);
  const result = await fresh.add(a, 'source');
  const stale = await fresh.add(a, 'dates', { expectedRevision: result.layout.revision - 1 });
  assert.equal(stale.code, 'stale-layout');
  assert.deepEqual(stale.current.selectedCardIds, ['source']);
}));

test('T02: hiding/showing cards only changes the console layout, never heartbeat, authorization or C ledger data', async () => withTemp(async (dir) => {
  const source = await fsp.readFile(new URL('../src/host/console-layout-service.js', import.meta.url), 'utf8');
  assert.equal(/a-heartbeat|createAHeartbeatService|timerTimeout|schedule_|approval|fetch\(/.test(source), false);
  const svc = serviceFor(dir);
  const a = ws('alpha');
  await fsp.mkdir(path.join(dir, 'soulheart', 'c-mood', 'ws_alpha'), { recursive: true });
  const heartbeatFile = path.join(dir, 'soulheart', 'a-heartbeat-ledger.json');
  const cFile = path.join(dir, 'soulheart', 'c-mood', 'ws_alpha', 'c-user-mood.json');
  await fsp.writeFile(heartbeatFile, '{"synthetic":true}', 'utf8');
  await fsp.writeFile(cFile, '{"records":[]}', 'utf8');
  const before = await Promise.all([fsp.readFile(heartbeatFile, 'utf8'), fsp.readFile(cFile, 'utf8')]);
  await svc.add(a, 'heartbeat');
  await svc.add(a, 'heartbeat-details');
  await svc.remove(a, 'heartbeat-details');
  assert.deepEqual(await Promise.all([fsp.readFile(heartbeatFile, 'utf8'), fsp.readFile(cFile, 'utf8')]), before);
  assert.deepEqual((await svc.view(a)).selectedCardIds, ['heartbeat']);
}));
