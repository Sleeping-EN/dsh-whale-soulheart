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

async function withWorkspaceDirs(names, run) {
  const parent = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-dsh040-workspace-'));
  try {
    const dirs = [];
    for (const name of names) {
      const dir = path.join(parent, name);
      await fsp.mkdir(dir);
      dirs.push(dir);
    }
    await run({ parent, dirs });
  } finally {
    await fsp.rm(parent, { recursive: true, force: true });
  }
}

test('DSH 0.4 environment workspaces preserve the logical id across add, reorder, remove and new workspaces', async (t) => {
  await withWorkspaceDirs(['a', 'b', 'a2', 'c'], async ({ parent, dirs }) => {
    const canonical = await Promise.all(dirs.map((dir) => fsp.realpath(dir)));
    const [a, b, a2, c] = canonical;
    const bindingsPath = path.join(parent, 'soulheart', 'workspace-bindings.json');
    const rows = [
      {
        id: 'reg-a', title: 'Workspace A', defaultEnvironmentId: 'env-a', sessionIds: ['session-a'],
        createdAt: '2026-12-28T00:00:01.000Z',
      },
      {
        id: 'reg-b', title: 'Workspace B', defaultEnvironmentId: 'env-b', sessionIds: ['session-b'],
        createdAt: '2026-12-28T00:00:02.000Z',
      },
    ];
    const mainDirectories = new Map([['env-a', a], ['env-b', b]]);
    const resources = new Map([['env-a', [a]], ['env-b', [b]]]);
    const registry = {
      list: () => rows,
      get: (id) => rows.find((row) => row.id === id),
      resolveBySession: (id) => rows.find((row) => row.sessionIds.includes(id)),
      resolveByPath: async (target) => {
        let canonicalTarget;
        try { canonicalTarget = await fsp.realpath(target); } catch { return undefined; }
        return rows.find((row) => (resources.get(row.defaultEnvironmentId) ?? []).includes(canonicalTarget));
      },
      environments: { mainDirectory: (id) => mainDirectories.get(id) },
    };
    const ctx = {
      get(name) {
        if (name === 'workspaceRegistry') return registry;
        if (name === 'workingDirectory') {
          return { defaultDirectory: a, get: (session) => session?.cwd ?? null };
        }
        return undefined;
      },
    };
    const open = () => createHostCMoodWorkspaceAccess(ctx, { bindingsPath });
    const access = open();
    const initial = await access.list();
    assert.equal(initial.length, 2);
    assert.equal(initial.find((entry) => entry.registryId === 'reg-a').id, workspaceRootKey(a));
    assert.equal(initial.find((entry) => entry.registryId === 'reg-a').root, a);
    assert.equal(initial.find((entry) => entry.registryId === 'reg-b').id, workspaceRootKey(b));
    assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
    const firstBinding = JSON.parse(await fsp.readFile(bindingsPath, 'utf8'));
    assert.equal(firstBinding.version, 1);
    assert.equal(firstBinding.defaultRegistryId, 'reg-a');
    assert.equal(firstBinding.workspaces['reg-a'].id, workspaceRootKey(a));

    async function assertStableA() {
      const fresh = open();
      const list = await fresh.list();
      const entry = list.find((item) => item.registryId === 'reg-a');
      assert.equal(entry.id, workspaceRootKey(a));
      assert.equal(entry.root, a);
      const fallback = await fresh.defaultWorkspace();
      assert.equal(fallback.registryId, 'reg-a');
      assert.equal(fallback.id, workspaceRootKey(a));
      const persisted = JSON.parse(await fsp.readFile(bindingsPath, 'utf8'));
      assert.equal(persisted.workspaces['reg-a'].id, workspaceRootKey(a));
      assert.equal(persisted.defaultRegistryId, 'reg-a');
      return list;
    }

    resources.set('env-a', [a, a2]);
    await assertStableA();
    resources.set('env-a', [a2, a]);
    mainDirectories.set('env-a', a2);
    await assertStableA();
    resources.set('env-a', [a]);
    mainDirectories.set('env-a', a);
    await assertStableA();

    rows.push({
      id: 'reg-c', title: 'Workspace C', defaultEnvironmentId: 'env-c', sessionIds: ['session-c'],
      createdAt: '2026-12-28T00:00:03.000Z',
    });
    mainDirectories.set('env-c', c);
    resources.set('env-c', [c]);
    const withC = await access.list();
    assert.equal(withC.length, 3);
    assert.equal(withC.find((entry) => entry.registryId === 'reg-c').id, workspaceRootKey(c));
    assert.notEqual(withC.find((entry) => entry.registryId === 'reg-c').id, workspaceRootKey(a));

    const byMembership = await access.forSession({ id: 'session-a', cwd: b });
    assert.equal(byMembership.registryId, 'reg-a');
    assert.equal(byMembership.id, workspaceRootKey(a));
    // In DSH 0.4 a Session outside every workspace must not be adopted by directory.
    assert.equal(await access.forSession({ id: 'session-unlisted', cwd: c }), null);
    assert.deepEqual(await access.scopes(), [
      { workspaceId: workspaceRootKey(a), sessionId: 'session-a' },
      { workspaceId: workspaceRootKey(b), sessionId: 'session-b' },
      { workspaceId: workspaceRootKey(c), sessionId: 'session-c' },
    ]);
  });
});

test('DSH 0.4 duplicate main-directory workspaces fail closed instead of sharing data', async (t) => {
  await withWorkspaceDirs(['shared'], async ({ parent, dirs }) => {
    const shared = await fsp.realpath(dirs[0]);
    const rows = [
      {
        id: 'reg-old', title: 'Old', defaultEnvironmentId: 'env-old', sessionIds: ['session-old'],
        createdAt: '2026-12-28T00:00:01.000Z',
      },
      {
        id: 'reg-new', title: 'New', defaultEnvironmentId: 'env-new', sessionIds: ['session-new'],
        createdAt: '2026-12-28T00:00:02.000Z',
      },
    ];
    const registry = {
      list: () => rows,
      get: (id) => rows.find((row) => row.id === id),
      resolveBySession: (id) => rows.find((row) => row.sessionIds.includes(id)),
      resolveByPath: async () => rows[0],
      environments: { mainDirectory: () => shared },
    };
    const ctx = {
      get(name) {
        if (name === 'workspaceRegistry') return registry;
        if (name === 'workingDirectory') return { defaultDirectory: shared };
        return undefined;
      },
    };
    const access = createHostCMoodWorkspaceAccess(ctx, { bindingsPath: path.join(parent, 'bindings.json') });
    const list = await access.list();
    assert.equal(list.length, 1);
    assert.equal(list.find((entry) => entry.registryId === 'reg-old').id, workspaceRootKey(shared));
    assert.equal((await access.forSession({ id: 'session-old' })).registryId, 'reg-old');
    assert.equal(await access.forSession({ id: 'session-new' }), null);
    assert.deepEqual(await access.scopes(), [{ workspaceId: workspaceRootKey(shared), sessionId: 'session-old' }]);
  });
});

test('DSH 0.4 damaged workspace bindings fail closed without creating a new archive', async (t) => {
  await withWorkspaceDirs(['a'], async ({ parent, dirs }) => {
    const a = await fsp.realpath(dirs[0]);
    const bindingsPath = path.join(parent, 'workspace-bindings.json');
    await fsp.writeFile(bindingsPath, '{"version":1,"workspaces":');
    const registry = {
      list: () => [{
        id: 'reg-a', title: 'Workspace A', defaultEnvironmentId: 'env-a', sessionIds: ['session-a'],
        createdAt: '2026-12-28T00:00:01.000Z',
      }],
      get: (id) => id === 'reg-a' ? { id: 'reg-a' } : undefined,
      resolveBySession: (id) => id === 'session-a' ? { id: 'reg-a' } : undefined,
      resolveByPath: async () => ({ id: 'reg-a' }),
      environments: { mainDirectory: () => a },
    };
    const ctx = {
      get(name) {
        if (name === 'workspaceRegistry') return registry;
        if (name === 'workingDirectory') return { defaultDirectory: a };
        return undefined;
      },
    };
    const access = createHostCMoodWorkspaceAccess(ctx, { bindingsPath });
    assert.deepEqual(await access.list(), []);
    assert.equal(await access.defaultWorkspace(), null);
    assert.equal(await access.getById(workspaceRootKey(a)), null);
    assert.equal(await access.forSession({ id: 'session-a' }), null);
    assert.deepEqual(await access.scopes(), []);
    assert.equal(await fsp.readFile(bindingsPath, 'utf8'), '{"version":1,"workspaces":');
  });
});
