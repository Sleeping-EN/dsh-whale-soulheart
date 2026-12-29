import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHostCMoodWorkspaceAccess, workspaceRootKey } from '../src/host/c-mood-workspace.js';
import { createHostSessionAccess } from '../src/host/a-session-context.js';
import { createScopeBindingService, resolveWorkspaceReference } from '../src/host/scope-binding-service.js';

async function makeEnvFixture(t, spec = {}) {
  const parent = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-scope-binding-'));
  t.after(() => fsp.rm(parent, { recursive: true, force: true }));
  const dirs = {};
  for (const name of spec.dirs ?? []) {
    const dir = path.join(parent, 'work', name);
    await fsp.mkdir(dir, { recursive: true });
    dirs[name] = await fsp.realpath(dir);
  }
  const mainDirectories = new Map();
  const resources = new Map();
  const rows = [];
  for (const [index, workspace] of (spec.workspaces ?? []).entries()) {
    const envId = workspace.envId ?? `env-${index}`;
    const envDirs = workspace.dirs ?? [workspace.dir];
    mainDirectories.set(envId, dirs[envDirs[0]]);
    resources.set(envId, envDirs.map((name) => dirs[name]));
    rows.push({
      id: workspace.registryId,
      title: workspace.title,
      defaultEnvironmentId: envId,
      sessionIds: [...(workspace.sessions ?? [])],
      createdAt: workspace.createdAt ?? `2026-12-28T00:00:0${index + 1}.000Z`,
    });
  }
  const fixture = {
    parent,
    dirs,
    rows,
    mainDirectories,
    resources,
    defaultDirectory: spec.defaultDirectory === undefined || spec.defaultDirectory === null
      ? null
      : (Object.prototype.hasOwnProperty.call(dirs, spec.defaultDirectory) ? dirs[spec.defaultDirectory] : spec.defaultDirectory),
    bindingsPath: path.join(parent, 'state', 'workspace-bindings.json'),
    selectionPath: path.join(parent, 'state', 'workspace-selection.json'),
  };
  fixture.registry = {
    list: () => fixture.rows,
    get: (id) => fixture.rows.find((row) => row.id === id),
    resolveBySession: (id) => fixture.rows.find((row) => Array.isArray(row.sessionIds) && row.sessionIds.includes(id)),
    resolveByPath: async (target) => {
      let canonicalTarget;
      try { canonicalTarget = await fsp.realpath(target); } catch { return undefined; }
      return fixture.rows.find((row) => (fixture.resources.get(row.defaultEnvironmentId) ?? []).includes(canonicalTarget));
    },
    environments: { mainDirectory: (id) => fixture.mainDirectories.get(id) },
  };
  fixture.ctx = {
    get(name) {
      if (name === 'workspaceRegistry') return fixture.registry;
      if (name === 'workingDirectory') {
        return { defaultDirectory: fixture.defaultDirectory, get: (session) => session?.cwd ?? null };
      }
      return undefined;
    },
  };
  fixture.access = () => createHostCMoodWorkspaceAccess(fixture.ctx, { bindingsPath: fixture.bindingsPath });
  fixture.service = (extra = {}) => createScopeBindingService({
    workspaceAccess: fixture.access(), selectionPath: fixture.selectionPath, ...extra,
  });
  return fixture;
}

function hostSessions(getRows) {
  return createHostSessionAccess({
    get(name) {
      if (name === 'sessionQuery') return { listSessions: async () => getRows() };
      return undefined;
    },
  });
}

function liveSession(id) {
  return { header: { id }, live: true, persisted: true };
}

function removeWorkspaceRow(fixture, registryId) {
  const index = fixture.rows.findIndex((row) => row.id === registryId);
  if (index >= 0) fixture.rows.splice(index, 1);
}

test('unbound binding never follows a remembered default, a first scope or an unregistered default directory', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b', 'stray'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
    defaultDirectory: 'a',
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const access = fixture.access();
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
  fixture.defaultDirectory = fixture.dirs.stray;
  // Existing C behavior still returns the remembered default. The binding
  // service must not mistake that for a verified default directory.
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');

  const service = createScopeBindingService({ workspaceAccess: access, selectionPath: fixture.selectionPath });
  const status = await service.status();
  assert.equal(status.ok, false);
  assert.equal(status.status, 'needs-selection');
  assert.equal(status.failure.code, 'multiple-scopes');
  assert.equal(status.binding, null);
  assert.equal(status.candidates.length, 2);
  assert.deepEqual(status.candidates.map((item) => item.workspaceId).sort(), [idA, idB].sort());
  assert.equal(status.diagnostics.defaults.directoryState, 'unregistered');
  assert.equal(status.diagnostics.defaults.staleRememberedDefault, true);
  assert.equal(status.diagnostics.defaults.directoryUnmatched, true);
  assert.equal(status.diagnostics.defaults.effectiveRegistryId, 'reg-a');
  assert.ok(status.warnings.some((warning) => warning.code === 'workspace-directory-unmatched'));
  assert.ok(status.warnings.some((warning) => warning.code === 'workspace-default-stale'));

  const detected = await service.detect();
  assert.equal(detected.ok, false);
  assert.equal(detected.code, 'multiple-scopes');
  assert.equal(detected.suggestion, null);
  assert.equal(detected.source, null);
  assert.equal(detected.confirmed, false);
  assert.equal(detected.revision, 0);

  const listing = await service.listChoices();
  assert.equal(listing.ok, true);
  assert.equal(listing.choices.length, 2);
  assert.deepEqual(listing.candidates, listing.choices);

  const verified = await service.verifyScope({ workspaceId: idA }, { needSession: false });
  assert.equal(verified.ok, false);
  assert.equal(verified.code, 'scope-unbound');
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/);
});

test('a lone remembered default with an unregistered directory is only suggested, never auto-bound', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'stray'],
    workspaces: [{ registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] }],
    defaultDirectory: 'a',
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const access = fixture.access();
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
  fixture.defaultDirectory = fixture.dirs.stray;
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
  const service = createScopeBindingService({ workspaceAccess: access, selectionPath: fixture.selectionPath });

  const status = await service.status();
  assert.equal(status.ok, false);
  assert.equal(status.status, 'needs-selection');
  assert.equal(status.failure.code, 'scope-unbound');
  assert.equal(status.failure.reason, 'confirmation-required');
  assert.equal(status.candidates.length, 1);
  assert.equal(status.diagnostics.defaults.directoryState, 'unregistered');
  assert.equal(status.diagnostics.defaults.staleRememberedDefault, true);
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/);

  const detected = await service.detect();
  assert.equal(detected.ok, true);
  assert.equal(detected.source, 'single-registered-scope');
  assert.equal(detected.confirmed, false);
  assert.equal(detected.suggestion.workspaceId, idA);
  assert.equal(detected.suggestion.sessionId, 'session-a');
  assert.equal(detected.suggestion.alreadyConfirmed, false);
  assert.ok(detected.warnings.some((warning) => warning.code === 'workspace-directory-unmatched'));
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/);

  const confirmed = await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.revision, 1);
  assert.equal((await service.status()).status, 'bound');
});

test('a default workspace with zero sessions is not chosen over a workspace that has sessions', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: [] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
    defaultDirectory: 'a',
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const access = fixture.access();
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
  const service = createScopeBindingService({ workspaceAccess: access, selectionPath: fixture.selectionPath });

  const status = await service.status();
  assert.equal(status.ok, false);
  assert.equal(status.failure.code, 'multiple-scopes');
  const candidateA = status.candidates.find((item) => item.workspaceId === idA);
  assert.equal(candidateA.sessions.length, 0);
  assert.equal(candidateA.sessionCount, 0);
  const detected = await service.detect();
  assert.equal(detected.ok, false);
  assert.equal(detected.code, 'multiple-scopes');
  assert.equal(detected.suggestion, null);

  const confirmed = await service.confirmSelection({ workspaceId: idA });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.revision, 1);
  assert.equal(confirmed.binding.sessionId, null);
  assert.equal(confirmed.binding.sessionBound, false);
  const bound = await service.status();
  assert.equal(bound.ok, true);
  assert.equal(bound.status, 'bound');
  assert.equal(bound.binding.workspaceId, idA);

  const workspaceScope = await service.verifyScope({ workspaceId: idA }, { needSession: false });
  assert.equal(workspaceScope.ok, true);
  assert.equal(workspaceScope.verified.scope, 'workspace');
  assert.equal(workspaceScope.verified.sessionId, null);
  const sessionScope = await service.verifyScope({ workspaceId: idA }, { needSession: true });
  assert.equal(sessionScope.ok, false);
  assert.equal(sessionScope.code, 'scope-required');
  assert.equal(sessionScope.failure.reason, 'session-id-required');
  const foreignSession = await service.verifyScope({ workspaceId: idA, sessionId: 'session-b' }, { needSession: false });
  assert.equal(foreignSession.ok, false);
  assert.equal(foreignSession.code, 'session-not-registered');
  assert.equal((await service.activeWorkspaceBinding()).ok, true);
  assert.equal((await service.activeBinding()).ok, true);
});

test('explicit confirm binds readable names and readback survives restart and raw-path rejection', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
    defaultDirectory: 'a',
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const sessionRows = [
    { header: { id: 'session-a' }, live: true, persisted: true },
    { header: { id: 'session-b' }, live: false, persisted: true },
  ];
  const sessionAccess = hostSessions(() => sessionRows);
  const now = () => 1700000000000;
  const sessionMetadata = async (sessionId) => (sessionId === 'session-b' ? 'Release review' : null);
  const service = fixture.service({ sessionAccess, now, sessionMetadata });
  const labelA = `Workspace A · Session 1 (live) · ${'session-a'.slice(-6)}`;
  const labelB = `Workspace B · Release review · ${'session-b'.slice(-6)}`;

  const listing = await service.listChoices();
  assert.equal(listing.ok, true);
  const candidateA = listing.choices.find((item) => item.workspaceId === idA);
  const candidateB = listing.choices.find((item) => item.workspaceId === idB);
  assert.equal(candidateA.workspaceName, 'Workspace A');
  assert.equal(candidateA.sessions[0].label, labelA);
  assert.equal(candidateA.sessions[0].availability, 'live');
  assert.equal(candidateA.sessions[0].live, true);
  assert.equal(candidateB.workspaceName, 'Workspace B');
  assert.equal(candidateB.sessions[0].sessionName, 'Release review');
  assert.equal(candidateB.sessions[0].label, labelB);
  assert.equal(candidateB.sessions[0].availability, 'persisted');
  assert.equal(candidateB.sessions[0].live, false);
  assert.equal(candidateB.sessions[0].persisted, true);
  assert.equal(listing.capabilities.sessionStore, true);
  assert.equal(listing.capabilities.sessionMetadata, true);

  const detectedBefore = await service.detect();
  assert.equal(detectedBefore.ok, false);
  assert.equal(detectedBefore.code, 'multiple-scopes');
  assert.equal(detectedBefore.suggestion, null);

  const confirmed = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.status, 'bound');
  assert.equal(confirmed.revision, 1);
  assert.equal(confirmed.binding.workspaceId, idB);
  assert.equal(confirmed.binding.workspaceName, 'Workspace B');
  assert.equal(confirmed.binding.root, fixture.dirs.b);
  assert.equal(confirmed.binding.sessionId, 'session-b');
  assert.equal(confirmed.binding.sessionName, 'Release review');
  assert.equal(confirmed.binding.sessionLabel, labelB);
  assert.equal(confirmed.binding.sessionAvailability, 'persisted');
  assert.equal(confirmed.binding.confirmedAtUtcMs, 1700000000000);
  assert.equal(confirmed.binding.source, 'user-confirmed');

  const saved = JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8'));
  assert.deepEqual(Object.keys(saved).sort(), [
    'confirmedAtUtcMs', 'revision', 'schemaVersion', 'sessionId', 'sessionNameHint', 'workspaceId', 'workspaceNameHint',
  ]);
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.workspaceId, idB);
  assert.equal(saved.sessionId, 'session-b');
  assert.equal(saved.workspaceNameHint, 'Workspace B');
  assert.equal(saved.sessionNameHint, labelB);
  assert.equal(saved.confirmedAtUtcMs, 1700000000000);
  assert.equal(saved.revision, 1);
  assert.equal(JSON.stringify(saved).includes(fixture.dirs.b), false);
  for (const forbidden of ['root', 'path', 'permissions', 'preferences', 'contextAudience', 'secrets']) {
    assert.equal(forbidden in saved, false);
  }

  const bound = await service.status();
  assert.equal(bound.ok, true);
  assert.equal(bound.status, 'bound');
  assert.equal(bound.revision, 1);
  assert.equal(bound.binding.workspaceId, idB);
  assert.equal(bound.binding.sessionId, 'session-b');
  assert.equal(bound.binding.sessionLabel, labelB);

  const verified = await service.verifyScope(
    { workspaceId: idB, sessionId: 'session-b', root: fixture.dirs.a, contextAudience: 'owner' },
    { needSession: true, expectedRevision: 1 },
  );
  assert.equal(verified.ok, true);
  assert.equal(verified.revision, 1);
  assert.equal(verified.verified.scope, 'workspace-session');
  assert.equal(verified.verified.root, fixture.dirs.b);
  assert.equal(verified.verified.sessionAvailability, 'persisted');
  assert.equal(verified.verified.sessionLiveness, 'known');
  assert.equal(verified.verified.contextAudience, undefined);

  const workspaceOnly = await service.verifyScope({ workspaceId: idB }, { needSession: false });
  assert.equal(workspaceOnly.ok, true);
  assert.equal(workspaceOnly.verified.scope, 'workspace');
  const otherWorkspace = await service.verifyScope({ workspaceId: idA, sessionId: 'session-a' }, { needSession: true });
  assert.equal(otherWorkspace.ok, false);
  assert.equal(otherWorkspace.code, 'binding-changed');
  assert.equal(otherWorkspace.failure.reason, 'workspace-mismatch');
  const foreignSession = await service.verifyScope({ workspaceId: idB, sessionId: 'session-a' }, { needSession: true });
  assert.equal(foreignSession.ok, false);
  assert.equal(foreignSession.code, 'session-not-registered');

  const restarted = fixture.service({ sessionAccess, sessionMetadata, now: () => 1700000000001 });
  const restartedStatus = await restarted.status();
  assert.equal(restartedStatus.ok, true);
  assert.equal(restartedStatus.status, 'bound');
  assert.equal(restartedStatus.revision, 1);
  assert.equal(restartedStatus.binding.workspaceId, idB);
  assert.equal(restartedStatus.binding.sessionId, 'session-b');
  assert.equal(restartedStatus.binding.sessionLabel, labelB);
  assert.equal((await restarted.verifyScope(
    { workspaceId: idB, sessionId: 'session-b' },
    { needSession: true, expectedRevision: 1 },
  )).ok, true);

  const failedPath = await service.confirmSelection({ workspaceId: fixture.dirs.b });
  assert.equal(failedPath.ok, false);
  assert.equal(failedPath.code, 'scope-required');
  assert.equal(failedPath.failure.reason, 'workspace-id-invalid');
  const rootOnly = await service.confirmSelection({ root: fixture.dirs.b, sessionId: 'session-b' });
  assert.equal(rootOnly.ok, false);
  assert.equal(rootOnly.code, 'scope-required');
  assert.equal(rootOnly.failure.reason, 'workspace-id-required');
  const pathAsSession = await service.confirmSelection({ workspaceId: idB, sessionId: fixture.dirs.b });
  assert.equal(pathAsSession.ok, false);
  assert.equal(pathAsSession.code, 'session-not-registered');
  const wrongSession = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-a' });
  assert.equal(wrongSession.ok, false);
  assert.equal(wrongSession.code, 'session-not-registered');
  const unknownWorkspace = await service.confirmSelection({ workspaceId: `ws_${'0'.repeat(32)}` });
  assert.equal(unknownWorkspace.ok, false);
  assert.equal(unknownWorkspace.code, 'workspace-not-registered');
  const registryIdAsWorkspace = await service.confirmSelection({ workspaceId: 'reg-b' });
  assert.equal(registryIdAsWorkspace.ok, false);
  assert.equal(registryIdAsWorkspace.code, 'scope-required');
  assert.equal(service.revision(), 1);
});

test('workspace-only binding never attaches or manufactures a session; rebinding a session bumps revision', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a'],
    workspaces: [{ registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['s1', 's2'] }],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const service = fixture.service();

  const detected = await service.detect();
  assert.equal(detected.ok, false);
  assert.equal(detected.code, 'multiple-scopes');
  assert.equal(detected.suggestion, null);

  const workspaceOnly = await service.confirmSelection({ workspaceId: idA });
  assert.equal(workspaceOnly.ok, true);
  assert.equal(workspaceOnly.revision, 1);
  assert.equal(workspaceOnly.binding.sessionId, null);
  assert.equal(workspaceOnly.binding.sessionBound, false);
  assert.equal((await service.status()).status, 'bound');
  assert.equal((await service.verifyScope({ workspaceId: idA }, { needSession: false })).ok, true);
  const missingRequestedSession = await service.verifyScope({ workspaceId: idA }, { needSession: true });
  assert.equal(missingRequestedSession.ok, false);
  assert.equal(missingRequestedSession.code, 'scope-required');
  assert.equal(missingRequestedSession.failure.reason, 'session-id-required');
  const unboundSession = await service.verifyScope({ workspaceId: idA, sessionId: 's1' }, { needSession: true });
  assert.equal(unboundSession.ok, false);
  assert.equal(unboundSession.code, 'scope-required');
  assert.equal(unboundSession.failure.reason, 'session-not-bound');
  const unboundSessionForWorkspaceModule = await service.verifyScope({ workspaceId: idA, sessionId: 's1' }, { needSession: false });
  assert.equal(unboundSessionForWorkspaceModule.ok, false);
  assert.equal(unboundSessionForWorkspaceModule.code, 'binding-changed');
  assert.equal(unboundSessionForWorkspaceModule.failure.reason, 'session-mismatch');

  const boundS2 = await service.confirmSelection({ workspaceId: idA, sessionId: 's2' });
  assert.equal(boundS2.ok, true);
  assert.equal(boundS2.revision, 2);
  assert.equal((await service.verifyScope({ workspaceId: idA, sessionId: 's2' }, { needSession: true })).ok, true);
  const staleS1 = await service.verifyScope({ workspaceId: idA, sessionId: 's1' }, { needSession: true });
  assert.equal(staleS1.ok, false);
  assert.equal(staleS1.code, 'binding-changed');
  assert.equal(staleS1.failure.reason, 'session-mismatch');

  const boundS1 = await service.confirmSelection({ workspaceId: idA, sessionId: 's1' });
  assert.equal(boundS1.ok, true);
  assert.equal(boundS1.revision, 3);
  assert.equal((await service.verifyScope({ workspaceId: idA, sessionId: 's1' }, { needSession: true })).ok, true);
  const staleS2 = await service.verifyScope({ workspaceId: idA, sessionId: 's2' }, { needSession: true });
  assert.equal(staleS2.ok, false);
  assert.equal(staleS2.code, 'binding-changed');
  const unknownSession = await service.confirmSelection({ workspaceId: idA, sessionId: 's3' });
  assert.equal(unknownSession.ok, false);
  assert.equal(unknownSession.code, 'session-not-registered');
});

test('confirm, rebind and unbind bump a durable revision that rejects old previews', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const service = fixture.service();
  assert.equal(service.revision(), 0);

  assert.equal((await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' })).revision, 1);
  assert.equal((await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' })).revision, 2);
  assert.equal(service.revision(), 2);
  assert.equal(service.verifyRevision(2).ok, true);
  const oldPreview = service.verifyRevision(1);
  assert.equal(oldPreview.ok, false);
  assert.equal(oldPreview.code, 'binding-changed');
  assert.equal(oldPreview.failure.reason, 'revision-mismatch');
  assert.equal(service.verifyRevision().failure.reason, 'revision-required');

  assert.equal((await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' })).revision, 3);
  const oldScope = await service.verifyScope(
    { workspaceId: idA, sessionId: 'session-a' },
    { needSession: true, expectedRevision: 2 },
  );
  assert.equal(oldScope.ok, false);
  assert.equal(oldScope.code, 'binding-changed');
  assert.equal(oldScope.failure.reason, 'revision-mismatch');
  assert.equal(oldScope.currentRevision, 3);
  const rebindNoRevision = await service.verifyScope({ workspaceId: idA, sessionId: 'session-a' }, { needSession: true });
  assert.equal(rebindNoRevision.ok, false);
  assert.equal(rebindNoRevision.code, 'binding-changed');
  assert.equal(rebindNoRevision.failure.reason, 'workspace-mismatch');

  const unbound = await service.unbind();
  assert.equal(unbound.ok, true);
  assert.equal(unbound.changed, true);
  assert.equal(unbound.revision, 4);
  const tombstone = JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8'));
  assert.deepEqual(tombstone, { schemaVersion: 1, workspaceId: null, revision: 4 });
  const afterUnbind = await service.status();
  assert.equal(afterUnbind.ok, false);
  assert.equal(afterUnbind.status, 'needs-selection');
  assert.equal(afterUnbind.failure.code, 'multiple-scopes');
  assert.equal(afterUnbind.binding, null);
  assert.equal((await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true })).code, 'scope-unbound');
  const oldAfterUnbind = await service.verifyScope(
    { workspaceId: idB, sessionId: 'session-b' },
    { needSession: true, expectedRevision: 3 },
  );
  assert.equal(oldAfterUnbind.code, 'binding-changed');
  assert.equal(oldAfterUnbind.failure.reason, 'revision-mismatch');
  assert.equal((await service.unbind()).changed, false);
  assert.equal(service.revision(), 4);

  const restarted = fixture.service();
  const restartedStatus = await restarted.status();
  assert.equal(restartedStatus.status, 'needs-selection');
  assert.equal(restartedStatus.revision, 4);
  assert.equal(restarted.verifyRevision(4).ok, true);
  const rebound = await restarted.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(rebound.revision, 5);
  assert.equal(JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8')).revision, 5);
  assert.equal((await restarted.verifyScope(
    { workspaceId: idA, sessionId: 'session-a' },
    { needSession: true, expectedRevision: 4 },
  )).code, 'binding-changed');
  assert.equal((await restarted.verifyScope(
    { workspaceId: idA, sessionId: 'session-a' },
    { needSession: true, expectedRevision: 5 },
  )).ok, true);
});

test('archived, deleted and unregistered targets report stale binding without auto-rebinding', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  let sessionRows = [liveSession('session-a'), liveSession('session-b')];
  const service = fixture.service({ sessionAccess: hostSessions(() => sessionRows) });
  assert.equal((await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' })).revision, 1);

  sessionRows = [liveSession('session-a'), { header: { id: 'session-b' }, live: false, persisted: false }];
  const archived = await service.status();
  assert.equal(archived.ok, false);
  assert.equal(archived.status, 'stale');
  assert.equal(archived.failure.code, 'session-unavailable');
  assert.equal(archived.failure.reason, 'session-unavailable');
  assert.equal(archived.revision, 2);
  assert.equal(archived.binding.workspaceId, idB);
  assert.equal(archived.binding.sessionAvailability, 'unavailable');
  assert.equal(archived.binding.valid, false);
  const archivedVerify = await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true });
  assert.equal(archivedVerify.ok, false);
  assert.equal(archivedVerify.code, 'session-unavailable');
  assert.equal(archivedVerify.failure.reason, 'session-unavailable');
  assert.equal((await service.verifyScope(
    { workspaceId: idB, sessionId: 'session-b' },
    { needSession: true, expectedRevision: 1 },
  )).failure.reason, 'revision-mismatch');
  const workspaceOnly = await service.verifyScope({ workspaceId: idB }, { needSession: false });
  assert.equal(workspaceOnly.ok, true);

  sessionRows = [liveSession('session-a')];
  const deleted = await service.status();
  assert.equal(deleted.ok, false);
  assert.equal(deleted.status, 'stale');
  assert.equal(deleted.failure.code, 'session-unavailable');
  assert.equal(deleted.failure.reason, 'session-missing');
  assert.equal(deleted.revision, 2);
  assert.equal(deleted.binding.sessionAvailability, 'missing');
  assert.equal((await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true })).failure.reason, 'session-missing');
  assert.equal((await service.activeBinding()).ok, false);
  assert.equal((await service.activeWorkspaceBinding()).ok, true);
  const staleDetect = await service.detect();
  assert.equal(staleDetect.ok, false);
  assert.equal(staleDetect.code, 'multiple-scopes');
  assert.equal(staleDetect.stored.state, 'stale');
  assert.equal(staleDetect.suggestion, null);

  removeWorkspaceRow(fixture, 'reg-b');
  const unregistered = await service.status();
  assert.equal(unregistered.ok, false);
  assert.equal(unregistered.status, 'stale');
  assert.equal(unregistered.failure.code, 'scope-stale');
  assert.equal(unregistered.failure.reason, 'workspace-not-registered');
  assert.equal(unregistered.revision, 2);
  assert.equal(unregistered.binding.workspaceId, idB);
  assert.equal(unregistered.binding.workspaceValid, false);
  assert.equal(unregistered.binding.workspaceName, 'Workspace B');
  const unregisteredVerify = await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true });
  assert.equal(unregisteredVerify.ok, false);
  assert.equal(unregisteredVerify.code, 'scope-stale');
  assert.equal(unregisteredVerify.failure.reason, 'workspace-not-registered');

  const detected = await service.detect();
  assert.equal(detected.ok, true);
  assert.equal(detected.source, 'single-registered-scope');
  assert.equal(detected.confirmed, false);
  assert.equal(detected.suggestion.workspaceId, idA);
  assert.equal(detected.suggestion.sessionId, 'session-a');
  assert.equal(detected.stored.state, 'stale');
  const stillStale = await service.status();
  assert.equal(stillStale.status, 'stale');
  assert.equal(stillStale.binding.workspaceId, idB);
  assert.equal(stillStale.revision, 2);
  const fileBeforeConfirm = JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8'));
  assert.equal(fileBeforeConfirm.workspaceId, idB);
  assert.equal(fileBeforeConfirm.revision, 2);
  assert.equal((await service.activeBinding()).ok, false);

  const rebound = await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(rebound.ok, true);
  assert.equal(rebound.revision, 3);
  assert.equal((await service.status()).status, 'bound');
  assert.equal((await service.status()).binding.workspaceId, idA);
});

test('without a session store, registry membership is labelled unknown liveness and broken checks fail closed', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a'],
    workspaces: [{ registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] }],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const registryOnly = fixture.service();
  const listing = await registryOnly.listChoices();
  const session = listing.choices[0].sessions[0];
  assert.equal(session.availability, 'unknown');
  assert.equal(session.live, null);
  assert.equal(session.persisted, null);
  assert.equal(session.selectable, true);
  assert.equal(session.label, `Workspace A · Session 1 (liveness unknown) · ${'session-a'.slice(-6)}`);
  assert.equal(listing.capabilities.sessionStore, false);
  assert.equal(listing.capabilities.sessionMetadata, false);
  assert.equal(listing.capabilities.currentSession, false);
  const detected = await registryOnly.detect();
  assert.equal(detected.ok, true);
  assert.equal(detected.source, 'single-registered-scope');
  assert.equal(detected.suggestion.sessionAvailability, 'unknown');
  const confirmed = await registryOnly.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.revision, 1);
  assert.equal(confirmed.binding.sessionAvailability, 'unknown');
  assert.equal(confirmed.binding.live, null);
  assert.equal(confirmed.binding.persisted, null);
  const verified = await registryOnly.verifyScope({ workspaceId: idA, sessionId: 'session-a' }, { needSession: true });
  assert.equal(verified.ok, true);
  assert.equal(verified.verified.sessionLiveness, 'unknown');
  assert.equal(verified.verified.sessionAvailability, 'unknown');

  const emptyHostSessions = createHostSessionAccess({ get: () => undefined });
  const unavailableStore = fixture.service({
    sessionAccess: emptyHostSessions,
    selectionPath: path.join(fixture.parent, 'state', 'unavailable-session-store.json'),
  });
  const unavailableListing = await unavailableStore.listChoices();
  assert.equal(unavailableListing.choices[0].sessions[0].availability, 'unknown');
  assert.equal(unavailableListing.choices[0].sessions[0].selectable, true);
  assert.equal(unavailableListing.capabilities.sessionStore, false);
  const unavailableConfirm = await unavailableStore.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(unavailableConfirm.ok, true);
  assert.equal(unavailableConfirm.binding.sessionAvailability, 'unknown');

  const failingAccess = {
    listSessions: async () => { throw new Error('session store unavailable'); },
    isSessionValid: async () => { throw new Error('session store unavailable'); },
  };
  const failing = fixture.service({
    sessionAccess: failingAccess,
    selectionPath: path.join(fixture.parent, 'state', 'failing-session-store.json'),
  });
  const failingListing = await failing.listChoices();
  const failedSession = failingListing.choices[0].sessions[0];
  assert.equal(failedSession.availability, 'unknown');
  assert.equal(failedSession.selectable, false);
  assert.equal(failedSession.failure.code, 'session-unavailable');
  assert.equal(failedSession.failure.reason, 'session-check-failed');
  assert.equal(failingListing.capabilities.sessionStore, false);
  const failedDetect = await failing.detect();
  assert.equal(failedDetect.ok, true);
  assert.equal(failedDetect.suggestion.workspaceOnly, true);
  assert.equal(failedDetect.suggestion.sessionId, null);
  const failedConfirm = await failing.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(failedConfirm.ok, false);
  assert.equal(failedConfirm.code, 'session-unavailable');
  assert.equal(failedConfirm.failure.reason, 'session-check-failed');
  await assert.rejects(fsp.access(path.join(fixture.parent, 'state', 'failing-session-store.json')), /ENOENT/);
});

test('DSH 0.3 legacy registry shape resolves workspaces without trusting a Session cwd as membership', async (t) => {
  const parent = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-scope-legacy-'));
  t.after(() => fsp.rm(parent, { recursive: true, force: true }));
  await fsp.mkdir(path.join(parent, 'a'));
  await fsp.mkdir(path.join(parent, 'b'));
  const dirA = await fsp.realpath(path.join(parent, 'a'));
  const dirB = await fsp.realpath(path.join(parent, 'b'));
  const rows = [
    { id: 'reg-a', title: 'Legacy A', path: dirA, sessionIds: ['legacy-a'] },
    { id: 'reg-b', title: 'Legacy B', path: dirB, sessionIds: ['legacy-b'] },
  ];
  const registry = {
    list: () => rows,
    get: (id) => rows.find((row) => row.id === id) ?? null,
    resolveByPath: async (candidate) => rows.find((row) => row.path === path.resolve(candidate)) ?? null,
  };
  const ctx = {
    get(name) {
      if (name === 'workspaceRegistry') return registry;
      if (name === 'workingDirectory') return { defaultDirectory: dirA, get: (session) => session?.cwd ?? null };
      return undefined;
    },
  };
  const access = createHostCMoodWorkspaceAccess(ctx, { bindingsPath: path.join(parent, 'state', 'workspace-bindings.json') });
  assert.equal((await access.defaultWorkspace()).registryId, 'reg-a');
  assert.equal((await access.forSession({ id: 'session-from-cwd', cwd: dirB })).registryId, 'reg-b');
  assert.equal(await access.forSession({ id: 'session-from-cwd', cwd: path.join(parent, 'not-registered') }), null);
  const idA = workspaceRootKey(dirA);
  const idB = workspaceRootKey(dirB);
  const service = createScopeBindingService({
    workspaceAccess: access,
    selectionPath: path.join(parent, 'state', 'workspace-selection.json'),
  });

  const status = await service.status();
  assert.equal(status.ok, false);
  assert.equal(status.failure.code, 'multiple-scopes');
  assert.equal(status.diagnostics.registry.shape, 'legacy');
  assert.equal(status.diagnostics.bindings.state, 'not-required');
  assert.equal(status.diagnostics.defaults.directoryState, 'registered');
  assert.deepEqual(status.candidates.map((item) => item.workspaceName), ['Legacy A', 'Legacy B']);
  assert.equal(status.candidates[0].sessions[0].availability, 'unknown');

  assert.equal((await service.detect()).code, 'multiple-scopes');
  const confirmed = await service.confirmSelection({ workspaceId: idA, sessionId: 'legacy-a' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.revision, 1);
  assert.equal(confirmed.binding.workspaceName, 'Legacy A');
  const verified = await service.verifyScope({ workspaceId: idA, sessionId: 'legacy-a' }, { needSession: true });
  assert.equal(verified.ok, true);
  assert.equal(verified.verified.sessionLiveness, 'unknown');

  const cwdOnly = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-from-cwd' });
  assert.equal(cwdOnly.ok, false);
  assert.equal(cwdOnly.code, 'session-not-registered');
  const cwdOnlyA = await service.confirmSelection({ workspaceId: idA, sessionId: 'session-from-cwd' });
  assert.equal(cwdOnlyA.ok, false);
  assert.equal(cwdOnlyA.code, 'session-not-registered');

  const restarted = createScopeBindingService({
    workspaceAccess: createHostCMoodWorkspaceAccess(ctx, { bindingsPath: path.join(parent, 'state', 'workspace-bindings.json') }),
    selectionPath: path.join(parent, 'state', 'workspace-selection.json'),
  });
  const restartedStatus = await restarted.status();
  assert.equal(restartedStatus.status, 'bound');
  assert.equal(restartedStatus.revision, 1);
  assert.equal(restartedStatus.binding.workspaceId, idA);
  assert.equal(restartedStatus.binding.sessionId, 'legacy-a');
});

test('DSH 0.4 duplicate workspace directories keep only the mapped workspace and reject the duplicate Session', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['shared'],
    workspaces: [
      {
        registryId: 'reg-old', title: 'Old', dir: 'shared', envId: 'env-old', sessions: ['session-old'],
        createdAt: '2026-12-28T00:00:01.000Z',
      },
      {
        registryId: 'reg-new', title: 'New', dir: 'shared', envId: 'env-new', sessions: ['session-new'],
        createdAt: '2026-12-28T00:00:02.000Z',
      },
    ],
    defaultDirectory: 'shared',
  });
  const id = workspaceRootKey(fixture.dirs.shared);
  const service = fixture.service();
  const status = await service.status();
  assert.equal(status.candidates.length, 1);
  assert.equal(status.candidates[0].workspaceId, id);
  assert.equal(status.candidates[0].workspaceName, 'Old');
  assert.equal(status.candidates[0].registryId, 'reg-old');
  assert.deepEqual(status.candidates[0].sessions.map((session) => session.sessionId), ['session-old']);
  assert.ok(status.warnings.some((warning) => warning.code === 'workspace-directory-ambiguous'));
  const duplicateRow = status.diagnostics.workspaces.find((workspace) => workspace.registryId === 'reg-new');
  assert.equal(duplicateRow.mapped, false);
  assert.equal(duplicateRow.issue, 'workspace-directory-duplicate');
  assert.equal(await fixture.access().forSession({ id: 'session-new' }), null);

  const detected = await service.detect();
  assert.equal(detected.ok, true);
  assert.equal(detected.source, 'single-registered-scope');
  assert.equal(detected.suggestion.workspaceId, id);
  assert.equal(detected.suggestion.sessionId, 'session-old');
  const duplicateConfirm = await service.confirmSelection({ workspaceId: id, sessionId: 'session-new' });
  assert.equal(duplicateConfirm.ok, false);
  assert.equal(duplicateConfirm.code, 'session-not-registered');
  const confirmed = await service.confirmSelection({ workspaceId: id, sessionId: 'session-old' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.binding.workspaceName, 'Old');
});

test('readable workspace names use registry title then root basename, and session labels are deterministic or metadata-backed', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'project-b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['s1', 's2'] },
      { registryId: 'reg-b', dir: 'project-b', sessions: ['long-session-identifier-123'] },
    ],
  });
  const service = fixture.service();
  const listing = await service.listChoices();
  const a = listing.choices.find((item) => item.registryId === 'reg-a');
  const b = listing.choices.find((item) => item.registryId === 'reg-b');
  assert.equal(a.workspaceName, 'Workspace A');
  assert.equal(a.sessions[0].label, 'Workspace A · Session 1 (liveness unknown) · s1');
  assert.equal(a.sessions[1].label, 'Workspace A · Session 2 (liveness unknown) · s2');
  assert.equal(a.sessions[0].ordinal, 1);
  assert.equal(a.sessions[1].ordinal, 2);
  assert.equal(a.sessions[0].shortId, 's1');
  assert.equal(a.sessions[0].membership, 'registry');
  assert.equal(b.workspaceName, 'project-b');
  const suffix = 'long-session-identifier-123'.slice(-6);
  assert.equal(b.sessions[0].label, `project-b · Session 1 (liveness unknown) · ${suffix}`);
  assert.equal(b.sessions[0].shortId, suffix);
  assert.equal(b.sessions[0].sessionName, null);

  const metadataService = fixture.service({
    sessionMetadata: async (sessionId) => (sessionId === 's2' ? '  计划 讨论  ' : null),
  });
  const metadataListing = await metadataService.listChoices();
  const metadataA = metadataListing.choices.find((item) => item.registryId === 'reg-a');
  assert.equal(metadataA.sessions[0].label, 'Workspace A · Session 1 (liveness unknown) · s1');
  assert.equal(metadataA.sessions[1].sessionName, '计划 讨论');
  assert.equal(metadataA.sessions[1].label, 'Workspace A · 计划 讨论 · s2');
  assert.equal(metadataA.sessions[1].generatedLabel, 'Workspace A · Session 2 (liveness unknown) · s2');
  assert.equal(metadataListing.capabilities.sessionMetadata, true);
  assert.equal(metadataListing.capabilities.sessionStore, false);
});

test('damaged selection and workspace binding files fail closed; explicit confirm can replace a damaged selection', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  await fsp.mkdir(path.dirname(fixture.selectionPath), { recursive: true });
  await fsp.writeFile(fixture.selectionPath, '{"schemaVersion":1,', 'utf8');
  const service = fixture.service();
  const status = await service.status();
  assert.equal(status.ok, false);
  assert.equal(status.status, 'bindings-invalid');
  assert.equal(status.failure.code, 'bindings-invalid');
  assert.equal(status.failure.reason, 'selection-file-invalid');
  assert.equal(status.failure.kind, 'selection');
  assert.equal(status.binding, null);
  assert.equal(status.candidates.length, 2);
  assert.equal(status.revision, 0);
  assert.equal((await service.activeBinding()).failure.reason, 'selection-file-invalid');
  assert.equal((await service.verifyScope({ workspaceId: idA, sessionId: 'session-a' }, { needSession: true })).failure.reason, 'selection-file-invalid');
  const detected = await service.detect();
  assert.equal(detected.ok, false);
  assert.equal(detected.stored.state, 'invalid');
  assert.equal(detected.stored.failure.reason, 'selection-file-invalid');
  assert.equal(detected.confirmed, false);
  const recovered = await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.revision, 1);
  assert.equal((await service.status()).status, 'bound');
  assert.equal(JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8')).revision, 1);

  const broken = await makeEnvFixture(t, {
    dirs: ['a'],
    workspaces: [{ registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] }],
  });
  await fsp.mkdir(path.dirname(broken.bindingsPath), { recursive: true });
  await fsp.writeFile(broken.bindingsPath, '{"version":1,"workspaces":', 'utf8');
  const brokenId = workspaceRootKey(broken.dirs.a);
  const brokenService = broken.service();
  const brokenListing = await brokenService.listChoices();
  assert.equal(brokenListing.ok, false);
  assert.equal(brokenListing.failure.code, 'bindings-invalid');
  assert.equal(brokenListing.failure.reason, 'workspace-bindings-invalid');
  assert.equal(brokenListing.failure.kind, 'workspace-bindings');
  assert.deepEqual(brokenListing.choices, []);
  assert.equal(brokenListing.capabilities.registry, false);
  const brokenStatus = await brokenService.status();
  assert.equal(brokenStatus.status, 'bindings-invalid');
  assert.equal(brokenStatus.failure.reason, 'workspace-bindings-invalid');
  const brokenDetect = await brokenService.detect();
  assert.equal(brokenDetect.ok, false);
  assert.equal(brokenDetect.code, 'bindings-invalid');
  const brokenConfirm = await brokenService.confirmSelection({ workspaceId: brokenId, sessionId: 'session-a' });
  assert.equal(brokenConfirm.ok, false);
  assert.equal(brokenConfirm.code, 'bindings-invalid');
  const brokenVerify = await brokenService.verifyScope({ workspaceId: brokenId }, { needSession: false });
  assert.equal(brokenVerify.code, 'bindings-invalid');
  await assert.rejects(fsp.access(broken.selectionPath), /ENOENT/);
  assert.equal(await fsp.readFile(broken.bindingsPath, 'utf8'), '{"version":1,"workspaces":');
});

test('missing, throwing and empty registries fail closed without naming a scope', async (t) => {
  const parent = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-scope-registry-'));
  t.after(() => fsp.rm(parent, { recursive: true, force: true }));
  const dir = path.join(parent, 'a');
  await fsp.mkdir(dir);
  const canonical = await fsp.realpath(dir);
  const id = workspaceRootKey(canonical);
  const selectionPath = path.join(parent, 'state', 'workspace-selection.json');
  const stateDir = path.join(parent, 'state');

  function serviceWithRegistry(registry) {
    const ctx = {
      get(name) {
        if (name === 'workspaceRegistry') return registry;
        if (name === 'workingDirectory') return { defaultDirectory: canonical };
        return undefined;
      },
    };
    return createScopeBindingService({
      workspaceAccess: createHostCMoodWorkspaceAccess(ctx, { bindingsPath: path.join(stateDir, 'workspace-bindings.json') }),
      selectionPath,
    });
  }

  const missing = serviceWithRegistry(undefined);
  const missingStatus = await missing.status();
  assert.equal(missingStatus.ok, false);
  assert.equal(missingStatus.status, 'registry-unavailable');
  assert.equal(missingStatus.failure.code, 'registry-unavailable');
  assert.equal(missingStatus.failure.reason, 'registry-missing');
  assert.deepEqual(missingStatus.candidates, []);
  assert.equal(missingStatus.binding, null);
  assert.equal(missingStatus.capabilities.registry, false);
  const missingListing = await missing.listChoices();
  assert.equal(missingListing.ok, false);
  assert.equal(missingListing.failure.code, 'registry-unavailable');
  assert.deepEqual(missingListing.choices, []);
  const missingDetect = await missing.detect();
  assert.equal(missingDetect.ok, false);
  assert.equal(missingDetect.code, 'registry-unavailable');
  assert.equal(missingDetect.suggestion, null);
  const missingConfirm = await missing.confirmSelection({ workspaceId: id, sessionId: 'session-a' });
  assert.equal(missingConfirm.ok, false);
  assert.equal(missingConfirm.code, 'registry-unavailable');
  assert.equal((await missing.verifyScope({ workspaceId: id }, { needSession: false })).code, 'registry-unavailable');
  await assert.rejects(fsp.access(selectionPath), /ENOENT/);

  const throwing = serviceWithRegistry({ list: () => { throw new Error('registry broke'); } });
  const throwingStatus = await throwing.status();
  assert.equal(throwingStatus.status, 'registry-unavailable');
  assert.equal(throwingStatus.failure.reason, 'registry-list-failed');

  const unavailable = serviceWithRegistry({});
  assert.equal((await unavailable.status()).failure.reason, 'registry-list-unavailable');

  const empty = serviceWithRegistry({ list: () => [], get: () => undefined, resolveByPath: async () => null });
  const emptyStatus = await empty.status();
  assert.equal(emptyStatus.ok, false);
  assert.equal(emptyStatus.status, 'unbound');
  assert.equal(emptyStatus.failure.code, 'workspace-directory-unmatched');
  assert.equal(emptyStatus.failure.reason, 'default-directory-unregistered');
  assert.deepEqual(emptyStatus.candidates, []);
  await assert.rejects(fsp.access(selectionPath), /ENOENT/);
});

test('copied and restarted selections are revalidated against each live registry, never trusted as authority', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const confirmed = await fixture.service().confirmSelection({ workspaceId: idB, sessionId: 'session-b' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.revision, 1);

  const restarted = fixture.service();
  assert.equal((await restarted.status()).status, 'bound');
  assert.equal((await restarted.status()).revision, 1);
  assert.equal((await restarted.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true })).ok, true);

  const savedText = await fsp.readFile(fixture.selectionPath, 'utf8');
  const copyPath = path.join(fixture.parent, 'copied-profile', 'workspace-selection.json');
  await fsp.mkdir(path.dirname(copyPath), { recursive: true });
  await fsp.writeFile(copyPath, savedText, 'utf8');
  const copiedInSameRegistry = createScopeBindingService({
    workspaceAccess: fixture.access(),
    selectionPath: copyPath,
  });
  const copiedStatus = await copiedInSameRegistry.status();
  assert.equal(copiedStatus.status, 'bound');
  assert.equal(copiedStatus.revision, 1);
  assert.equal(copiedStatus.binding.workspaceId, idB);

  const other = await makeEnvFixture(t, {
    dirs: ['x', 'y'],
    workspaces: [
      { registryId: 'reg-x', title: 'Workspace X', dir: 'x', sessions: ['session-x'] },
      { registryId: 'reg-y', title: 'Workspace Y', dir: 'y', sessions: ['session-y'] },
    ],
  });
  const injected = JSON.parse(savedText);
  injected.workspaceNameHint = 'Injected name';
  injected.sessionNameHint = 'Injected session';
  await fsp.mkdir(path.dirname(other.selectionPath), { recursive: true });
  await fsp.writeFile(other.selectionPath, JSON.stringify(injected, null, 2), 'utf8');
  const foreign = other.service();
  const foreignStatus = await foreign.status();
  assert.equal(foreignStatus.ok, false);
  assert.equal(foreignStatus.status, 'stale');
  assert.equal(foreignStatus.failure.code, 'scope-stale');
  assert.equal(foreignStatus.failure.reason, 'workspace-not-registered');
  assert.equal(foreignStatus.binding.workspaceName, 'Injected name');
  assert.equal(foreignStatus.binding.root, null);
  assert.deepEqual(foreignStatus.candidates.map((item) => item.workspaceName), ['Workspace X', 'Workspace Y']);
  const foreignDetect = await foreign.detect();
  assert.equal(foreignDetect.ok, false);
  assert.equal(foreignDetect.code, 'multiple-scopes');
  assert.equal(foreignDetect.suggestion, null);
  assert.equal(foreignDetect.stored.state, 'stale');
  const foreignFile = JSON.parse(await fsp.readFile(other.selectionPath, 'utf8'));
  assert.equal(foreignFile.workspaceId, idB);
  assert.equal(foreignFile.revision, 2);
  assert.equal((await foreign.activeBinding()).ok, false);
  assert.equal((await foreign.status()).status, 'stale');

  const mainRow = fixture.rows.find((row) => row.id === 'reg-b');
  mainRow.sessionIds = mainRow.sessionIds.filter((sessionId) => sessionId !== 'session-b');
  const membershipChanged = fixture.service();
  const changedStatus = await membershipChanged.status();
  assert.equal(changedStatus.status, 'stale');
  assert.equal(changedStatus.failure.code, 'scope-stale');
  assert.equal(changedStatus.failure.reason, 'session-not-registered');
  assert.equal(changedStatus.revision, 2);
  assert.equal((await membershipChanged.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true })).code, 'session-not-registered');
  assert.equal(JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8')).workspaceId, idB);
  assert.equal((await membershipChanged.confirmSelection({ workspaceId: idA, sessionId: 'session-a' })).revision, 3);
  assert.equal((await membershipChanged.status()).status, 'bound');
});

test('a Host current-context adapter is only a suggestion; mismatches are stale until an explicit confirm', async (t) => {
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: 'reg-a', title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: 'reg-b', title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const sessionRows = [liveSession('session-a'), liveSession('session-b')];
  let contextValue = { workspaceId: `ws_${'f'.repeat(32)}`, sessionId: 'ghost' };
  const service = fixture.service({
    sessionAccess: hostSessions(() => sessionRows),
    currentContext: async () => contextValue,
  });

  const invalidContextStatus = await service.status();
  assert.equal(invalidContextStatus.ok, false);
  assert.equal(invalidContextStatus.failure.code, 'multiple-scopes');
  assert.equal(invalidContextStatus.capabilities.currentSession, false);
  const invalidContextDetect = await service.detect();
  assert.equal(invalidContextDetect.ok, false);
  assert.equal(invalidContextDetect.suggestion, null);

  contextValue = { workspaceId: idB, sessionId: 'session-b' };
  const contextualStatus = await service.status();
  assert.equal(contextualStatus.ok, false);
  assert.equal(contextualStatus.failure.code, 'multiple-scopes');
  assert.equal(contextualStatus.capabilities.currentSession, true);
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/);
  const suggested = await service.detect();
  assert.equal(suggested.ok, true);
  assert.equal(suggested.source, 'current-context');
  assert.equal(suggested.confirmed, false);
  assert.equal(suggested.suggestion.workspaceId, idB);
  assert.equal(suggested.suggestion.sessionId, 'session-b');
  assert.equal(suggested.suggestion.alreadyConfirmed, false);

  assert.equal((await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' })).revision, 1);
  contextValue = { workspaceId: idA, sessionId: 'session-a' };
  const mismatched = await service.status();
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.status, 'stale');
  assert.equal(mismatched.failure.code, 'scope-stale');
  assert.equal(mismatched.failure.reason, 'current-context-mismatch');
  assert.equal(mismatched.revision, 2);
  assert.ok(mismatched.warnings.some((warning) => warning.code === 'current-context-mismatch'));
  assert.equal(mismatched.binding.workspaceId, idB);
  const mismatchDetect = await service.detect();
  assert.equal(mismatchDetect.ok, true);
  assert.equal(mismatchDetect.source, 'current-context');
  assert.equal(mismatchDetect.suggestion.workspaceId, idA);
  assert.equal(mismatchDetect.suggestion.sessionId, 'session-a');
  const mismatchVerify = await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true });
  assert.equal(mismatchVerify.ok, false);
  assert.equal(mismatchVerify.code, 'scope-stale');
  assert.equal(mismatchVerify.failure.reason, 'current-context-mismatch');
  assert.equal((await service.verifyScope({ workspaceId: idB }, { needSession: false })).ok, true);

  const acknowledged = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' });
  assert.equal(acknowledged.ok, true);
  assert.equal(acknowledged.revision, 3);
  assert.equal((await service.status()).status, 'bound');
  const afterAck = await service.detect();
  assert.equal(afterAck.source, 'stored-selection');
  assert.equal(afterAck.suggestion.alreadyConfirmed, true);
  assert.equal((await service.verifyScope({ workspaceId: idB, sessionId: 'session-b' }, { needSession: true })).ok, true);

  contextValue = { workspaceId: idA };
  const changedAgain = await service.status();
  assert.equal(changedAgain.status, 'stale');
  assert.equal(changedAgain.failure.reason, 'current-context-mismatch');
  assert.equal(changedAgain.revision, 4);
});

test('R1-05: a native DSH UUID resolves to a Soulheart ws_ id through a preview, and confirmation stores the canonical internal id', async (t) => {
  const uuidA = '11111111-1111-4111-8111-111111111111';
  const uuidB = '22222222-2222-4222-8222-222222222222';
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: uuidA, title: 'Workspace A', dir: 'a', sessions: ['session-a'] },
      { registryId: uuidB, title: 'Workspace B', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const sessionAccess = hostSessions(() => [liveSession('session-a'), liveSession('session-b')]);
  const service = fixture.service({ sessionAccess });
  const preview = await service.resolveSelection({ workspaceId: uuidA, sessionId: 'session-a' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.previewOnly, true);
  assert.equal(preview.confirmed, false);
  assert.equal(preview.persisted, false);
  assert.equal(preview.resolvedFrom, 'native-uuid');
  assert.equal(preview.workspace.workspaceId, idA);
  assert.equal(preview.workspace.registryId, uuidA);
  assert.equal(preview.bindingPreview.workspaceId, idA);
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/, 'preview must not write the selection');

  const confirmed = await service.confirmSelection({ workspaceId: uuidA, sessionId: 'session-a' });
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  assert.equal(confirmed.resolvedFrom, 'native-uuid');
  assert.equal(confirmed.binding.workspaceId, idA);
  const saved = JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8'));
  assert.equal(saved.workspaceId, idA);
  const status = await service.status();
  assert.equal(status.status, 'bound');
  assert.equal(status.binding.workspaceId, idA, 'the correct existing binding remains usable');
  assert.equal(status.binding.registryId, uuidA);

  const verified = await service.verifyScope({ workspaceId: uuidA, sessionId: 'session-a' }, { needSession: true });
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.verified.workspaceId, idA);
  assert.equal(verified.resolvedFrom, 'native-uuid');
  const target = await service.verifyTarget({ workspaceId: uuidB, sessionId: 'session-b' });
  assert.equal(target.ok, true, JSON.stringify(target));
  assert.equal(target.verified.workspaceId, idB);
  assert.equal(target.resolvedFrom, 'native-uuid');
  const internalPreview = await service.resolveSelection({ workspaceId: idA });
  assert.equal(internalPreview.ok, true);
  assert.equal(internalPreview.resolvedFrom, 'internal-id');
  assert.equal(internalPreview.workspace.workspaceId, idA);

  // A validated preview with the wrong session is refused; the old selection is untouched.
  const wrongSession = await service.confirmSelection({ workspaceId: uuidA, sessionId: 'session-b' });
  assert.equal(wrongSession.ok, false);
  assert.equal(wrongSession.code, 'session-not-registered');
  assert.equal(JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8')).sessionId, 'session-a');

  // Restart with the same selection file: the canonical binding still validates.
  const restarted = fixture.service({ sessionAccess });
  const afterRestart = await restarted.status();
  assert.equal(afterRestart.status, 'bound');
  assert.equal(afterRestart.binding.workspaceId, idA);
  assert.equal((await restarted.verifyScope({ workspaceId: uuidA, sessionId: 'session-a' }, { needSession: true })).ok, true);
});

test('R1-05: invalid, unmapped and ambiguous workspace references fail with actionable reasons and never auto-select', async (t) => {
  const uuidA = '33333333-3333-4333-8333-333333333333';
  const uuidMissing = '44444444-4444-4444-8444-444444444444';
  const fixture = await makeEnvFixture(t, {
    dirs: ['a'],
    workspaces: [{ registryId: uuidA, title: 'Workspace A', dir: 'a', sessions: ['session-a'] }],
  });
  const service = fixture.service({ sessionAccess: hostSessions(() => [liveSession('session-a')]) });
  const invalid = await service.resolveSelection({ workspaceId: 'not-an-id' });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'scope-required');
  assert.equal(invalid.failure.reason, 'workspace-id-invalid');
  assert.ok(invalid.failure.nextActions.includes('choose-workspace'));
  assert.equal((await service.confirmSelection({ workspaceId: 'not-an-id' })).code, 'scope-required');

  const unmapped = await service.resolveSelection({ workspaceId: uuidMissing });
  assert.equal(unmapped.ok, false);
  assert.equal(unmapped.code, 'workspace-reference-not-found');
  assert.equal(unmapped.failure.reason, 'native-uuid-not-mapped');
  assert.ok(unmapped.failure.nextActions.includes('choose-workspace'));
  assert.ok(unmapped.failure.nextActions.includes('repair-registry'));
  await assert.rejects(fsp.access(fixture.selectionPath), /ENOENT/);

  const conflict = resolveWorkspaceReference([
    { workspaceId: 'ws_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', workspaceName: 'A', registryId: uuidA },
    { workspaceId: 'ws_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', workspaceName: 'B', registryId: uuidA },
  ], uuidA);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.failure.code, 'workspace-reference-ambiguous');
  assert.equal(conflict.failure.reason, 'native-uuid-multiple-workspaces');
  assert.equal(conflict.failure.candidates.length, 2);
  assert.ok(conflict.failure.nextActions.includes('choose-workspace'));
});

test('R1-05: same-name workspaces stay distinct, first selection is explicit, mismatched sessions are refused, and rebinding preserves the chosen target', async (t) => {
  const uuidA = '55555555-5555-4555-8555-555555555555';
  const uuidB = '66666666-6666-4666-8666-666666666666';
  const fixture = await makeEnvFixture(t, {
    dirs: ['a', 'b'],
    workspaces: [
      { registryId: uuidA, title: '同名工作区', dir: 'a', sessions: ['session-a'] },
      { registryId: uuidB, title: '同名工作区', dir: 'b', sessions: ['session-b'] },
    ],
  });
  const idA = workspaceRootKey(fixture.dirs.a);
  const idB = workspaceRootKey(fixture.dirs.b);
  const sessionAccess = hostSessions(() => [liveSession('session-a'), liveSession('session-b')]);
  const service = fixture.service({ sessionAccess });
  const unbound = await service.status();
  assert.equal(unbound.status, 'needs-selection');
  assert.equal(unbound.binding, null, 'nothing is auto-selected');
  assert.equal(unbound.candidates.length, 2);
  const names = unbound.candidates.map((item) => item.workspaceName);
  assert.equal(new Set(names).size, 2, 'same display title receives different stable suffixes');
  assert.equal((await service.resolveSelection({ workspaceId: '同名工作区' })).code, 'scope-required');
  assert.equal((await service.confirmSelection({ workspaceId: idA, sessionId: 'session-a' })).ok, true);
  assert.equal((await service.status()).binding.workspaceId, idA);
  // Remove A from the live registry: the old binding becomes stale, and an explicit rebind to B succeeds.
  removeWorkspaceRow(fixture, uuidA);
  const stale = await service.status();
  assert.notEqual(stale.status, 'bound');
  const rebind = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-b' });
  assert.equal(rebind.ok, true, JSON.stringify(rebind));
  assert.equal(rebind.binding.workspaceId, idB);
  assert.equal(JSON.parse(await fsp.readFile(fixture.selectionPath, 'utf8')).workspaceId, idB);
  // A session from another workspace is still refused after the rebind.
  const wrong = await service.confirmSelection({ workspaceId: idB, sessionId: 'session-a' });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, 'session-not-registered');
});
