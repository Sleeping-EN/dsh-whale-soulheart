import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHostCMoodWorkspaceAccess, workspaceRootKey } from '../src/host/c-mood-workspace.js';

test('Host C mood workspace access binds canonical roots, default, lookup and trusted Session membership', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-workspace-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const other = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-workspace-other-'));
  t.after(() => fsp.rm(other, { recursive: true, force: true }));
  const raw = [
    { id: 'registry-a', title: 'Workspace A', path: dir, sessionIds: ['session-a'] },
    { id: 'registry-b', title: 'Workspace B', path: other, sessionIds: ['session-b'] },
  ];
  const registry = {
    list: () => raw,
    resolveByPath: async (candidate) => raw.find((row) => row.path === path.resolve(candidate)) ?? null,
    get: (id) => raw.find((row) => row.id === id),
  };
  const ctx = {
    get(name) {
      if (name === 'workspaceRegistry') return registry;
      if (name === 'workingDirectory') return { defaultDirectory: dir, get: (session) => session?.cwd ?? null };
      return undefined;
    },
  };
  const access = createHostCMoodWorkspaceAccess(ctx);
  const list = await access.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].registryId, 'registry-a');
  assert.equal(list[0].root, await fsp.realpath(dir));
  assert.equal(list[0].id, workspaceRootKey(dir));
  const fallback = await access.defaultWorkspace();
  assert.equal(fallback.id, list[0].id);
  assert.equal((await access.getById(list[1].id)).registryId, 'registry-b');
  assert.equal(await access.getById('ws_00000000000000000000000000000000'), null);
  const fromList = await access.forSession({ id: 'session-a' });
  assert.equal(fromList.id, list[0].id);
  // A Session whose registry membership is not indexed can still resolve by trusted workingDirectory.get.
  const fromPath = await access.forSession({ id: 'session-unlisted', cwd: other });
  assert.equal(fromPath.id, list[1].id);
  const unknown = await access.forSession({ id: 'session-unknown', cwd: path.join(dir, 'not-registered') });
  assert.equal(unknown, null);
  assert.equal(await access.forSession(null), null);
});
