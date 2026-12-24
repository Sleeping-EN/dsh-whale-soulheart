import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { registerSoulheartRpc } from '../src/host/rpc.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';

function mount(service, mood) {
  let endpoint;
  const ctx = {
    inject(names, callback) {
      assert.deepEqual(names, ['connection']);
      callback({
        connection: { fetch: { register(value) { endpoint = value; return () => {}; } } },
        effect(setup) { setup(); },
      });
    },
  };
  registerSoulheartRpc(ctx, service, null, null, null, mood);
  assert.ok(endpoint);
  return endpoint;
}

function call(endpoint, method, payload = {}) {
  const message = { type: 'client-request', method: 'soulheart', rpcId: 'c-rpc', payload: { method, payload } };
  const request = new Request('http://localhost/api/soulheart', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(message),
  });
  return endpoint.fetch(request).then((response) => response.json());
}

const BASE = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };

test('C mood RPC uses only registry-resolved workspaces and a dashboard-scoped confirmation token', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-rpc-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const ws = makeWorkspaceIdentity(dir, 'RPC workspace');
  const other = { id: 'ws_00000000000000000000000000000000', root: path.join(dir, 'other'), title: 'Other' };
  const service = createCMoodService({ dataRoot: path.join(dir, 'state') });
  const workspaces = {
    list: async () => [ws],
    defaultWorkspace: async () => ws,
    getById: async (id) => (id === ws.id ? ws : null),
    forSession: async () => null,
  };
  const endpoint = mount({ snapshot: async () => ({}) }, { service, workspaces });
  const overview = (await call(endpoint, 'mood.overview')).result;
  assert.equal(overview.ok, true);
  assert.equal(overview.value.defaultWorkspaceId, ws.id);
  assert.equal(overview.value.view.user.status, 'missing');
  assert.equal(overview.value.workspaces.length, 1);

  const forbidden = (await call(endpoint, 'mood.view', { workspaceId: 'ws_00000000000000000000000000000000', workspaceRoot: other.root })).result;
  assert.equal(forbidden.value.ok, false);
  assert.equal(forbidden.value.code, 'workspace-unavailable');

  const preview = (await call(endpoint, 'mood.preview', { workspaceId: ws.id, action: 'user-add', input: BASE, entry: 'agent' })).result;
  assert.equal(preview.ok, true);
  assert.equal(preview.value.ok, true);
  assert.equal(typeof preview.value.confirmationToken, 'string');
  assert.equal(preview.value.confirmationToken.length, 32);
  assert.equal(preview.value.plan.workspaceId, ws.id);
  assert.equal((await call(endpoint, 'mood.view', { workspaceId: ws.id })).result.value.user.records.length, 0);

  const noToken = (await call(endpoint, 'mood.apply', { workspaceId: ws.id, planId: preview.value.planId })).result.value;
  assert.equal(noToken.ok, false);
  assert.equal(noToken.code, 'confirmation-required');
  const wrongWorkspace = (await call(endpoint, 'mood.apply', { workspaceId: other.id, planId: preview.value.planId, confirmationToken: preview.value.confirmationToken })).result.value;
  assert.equal(wrongWorkspace.ok, false);

  const applied = (await call(endpoint, 'mood.apply', { workspaceId: ws.id, planId: preview.value.planId, confirmationToken: preview.value.confirmationToken })).result.value;
  assert.equal(applied.ok, true);
  assert.equal(applied.view.user.records.length, 1);
  const recordId = applied.view.user.records[0].id;
  const purgePreview = (await call(endpoint, 'mood.preview', { workspaceId: ws.id, action: 'user-purge', input: { recordId } })).result;
  assert.equal(purgePreview.value.ok, true);
  assert.equal(purgePreview.value.plan.requiresHardDelete, true);
  const wrongApply = (await call(endpoint, 'mood.apply', { workspaceId: ws.id, planId: purgePreview.value.planId, confirmationToken: purgePreview.value.confirmationToken })).result.value;
  assert.equal(wrongApply.ok, false);
  assert.equal(wrongApply.code, 'separate-confirmation-required');
  const purged = (await call(endpoint, 'mood.purgeApply', { workspaceId: ws.id, planId: purgePreview.value.planId, confirmationToken: purgePreview.value.confirmationToken })).result.value;
  assert.equal(purged.ok, true);
  assert.equal(purged.view.user.records.length, 0);
  const backups = (await call(endpoint, 'mood.backups', { workspaceId: ws.id })).result.value;
  assert.equal(backups.ok, true);
  assert.ok(backups.user.length > 0);

  const cancelPreview = (await call(endpoint, 'mood.preview', { workspaceId: ws.id, action: 'user-add', input: BASE })).result;
  const cancelled = (await call(endpoint, 'mood.cancel', { workspaceId: ws.id, planId: cancelPreview.value.planId })).result.value;
  assert.equal(cancelled.ok, true);
  const afterCancel = (await call(endpoint, 'mood.apply', { workspaceId: ws.id, planId: cancelPreview.value.planId, confirmationToken: cancelPreview.value.confirmationToken })).result.value;
  assert.equal(afterCancel.ok, false);
  assert.equal(afterCancel.code, 'plan-not-found');
});
