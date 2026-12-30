import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('4.18 wiring: Host registers authorization, lifecycle, session, version and entry-health RPC/services/tools', () => {
  const host = read('src/host/index.js');
  const rpc = read('src/host/rpc.js');
  for (const marker of [
    'createSessionDirectoryService(', 'createAuthorizationCenterService(', 'createIndividualLifecycleService(',
    'createVersionStateService(', 'createEntryHealthService(', 'createSoulheartAuthorizationTools(',
    'createSoulheartEntryHealthTools(', 'authorizationGuard', 'readCenterModuleGrants',
    'authorizationCenter: authorizationCenterService', 'individualLifecycle: individualLifecycleService',
    'sessionDirectory: sessionDirectoryService', 'versionState: versionStateService', 'entryHealth: entryHealthService',
  ]) assert.equal(host.includes(marker), true, `host missing ${marker}`);
  for (const method of [
    'console.createIndividualPreview', 'console.createIndividualApply', 'console.avatarPreview', 'console.avatarApply',
    'console.avatarReset', 'console.individualLifecyclePreview', 'console.individualLifecycleApply',
    'console.individualLifecycleHistory', 'update.versions', 'entry.health', 'entry.reportClient',
    'sessions.directory', 'sessions.resolve', 'authorization.view', 'authorization.preview', 'authorization.apply',
    'authorization.propose', 'authorization.revoke', 'authorization.pause', 'authorization.resume', 'authorization.retry',
    'authorization.history', 'authorization.explain',
  ]) assert.equal(rpc.includes(`'${method}'`), true, `rpc missing ${method}`);
  const layout = read('src/host/data-layout.js');
  assert.equal(layout.includes("id: 'authorization-center'"), true);
  assert.equal(layout.includes("id: 'individual-lifecycle'"), true);
  // The direct service createIndividual RPC stays only as a backwards-compatible internal
  // entry; the client must use preview + apply.
  const client = read('src/client/index.js');
  assert.equal(client.includes("'console.createIndividualPreview'"), true);
  assert.equal(client.includes("'console.createIndividualApply'"), true);
  assert.equal(client.includes("call('console.createIndividual',"), false);
  for (const component of ['AuthorizationCenterSection', 'IndividualLifecycleSection', 'EntryHealthSection', 'VersionStateSection']) {
    assert.equal(client.includes(`function ${component}(`), true, `client component missing ${component}`);
    assert.equal(client.includes(`h(${component},`), true, `client component not mounted ${component}`);
  }
  assert.equal(client.includes("'entry.reportClient'"), true);
  assert.equal(client.includes("data-soulheart-sidebar-icon"), true);
  assert.equal(client.includes('SoulheartErrorBoundary'), true);
  assert.equal(client.includes("'update.versions'"), true);
  // Q661/Q662 do not add automatic repair/restart buttons in the new sections.
  const versionStart = client.indexOf('function VersionStateSection');
  const entryStart = client.indexOf('function EntryHealthSection');
  const versionBlock = client.slice(versionStart, entryStart);
  assert.equal(/restart\(|autoRestart|reinstall|resetConfig/.test(versionBlock), false);
  const entryBlock = client.slice(entryStart, client.indexOf('function ConsoleCenterPanel'));
  assert.equal(/call\('entry\.(reinstall|resetConfig|restart)'/.test(entryBlock), false);
});

test('4.18 F diary: hidden/unreadable counts never leak to a session audience or from another scope; owner unscoped quarantine stays countable', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-f418-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'f-diary.json');
  const now = 1_800_000_000_000;
  const iso = new Date(now).toISOString();
  fs.writeFileSync(statePath, JSON.stringify({
    schemaVersion: 1, revision: 1, revokedAudiences: [], revocations: [], timedReviews: [], deletedIds: [], entries: [
      { id: 'fd_scoped_hidden', kind: 'diary', author: 'user', createdAt: iso, updatedAt: iso, occurredAt: iso, source: { kind: 'manual' }, perspective: 'observation', body: 'SECRET_SCOPED', audience: ['owner'], audienceState: 'unverified', workspaceId: 'ws-a', sessionId: 'sess-a', parentId: null, derivedFrom: [], revision: 1, revisions: [] },
      { id: 'fd_visible', kind: 'diary', author: 'user', createdAt: iso, updatedAt: iso, occurredAt: iso, source: { kind: 'manual' }, perspective: 'observation', body: 'VISIBLE_OWNER', audience: ['owner'], audienceState: 'verified', workspaceId: 'ws-a', sessionId: 'sess-a', parentId: null, derivedFrom: [], revision: 1, revisions: [] },
      { id: 'fd_other_scope', kind: 'diary', author: 'user', createdAt: iso, updatedAt: iso, occurredAt: iso, source: { kind: 'manual' }, perspective: 'observation', body: 'SECRET_OTHER', audience: ['owner'], audienceState: 'verified', workspaceId: 'ws-other', sessionId: 'sess-other', parentId: null, derivedFrom: [], revision: 1, revisions: [] },
      { id: 'fd_unscoped', kind: 'diary', author: 'user', createdAt: iso, updatedAt: iso, occurredAt: iso, source: { kind: 'manual' }, perspective: 'observation', body: 'SECRET_UNSCOPED', audience: ['owner'], audienceState: 'verified', parentId: null, derivedFrom: [], revision: 1, revisions: [] },
    ],
  }));
  const service = createFDiaryService({ statePath, now: () => now });
  const ownerView = await service.view({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' });
  assert.equal(ownerView.ok, true);
  assert.equal(ownerView.entries.length, 1, 'only same-scope visible records');
  assert.equal(ownerView.hiddenCountAvailable, true);
  assert.equal(ownerView.quarantinedCount, 2, 'owner sees in-scope hidden (revoked/unreadable) + unscoped quarantine, never another scope');
  const sessionView = await service.view({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' });
  assert.equal(sessionView.ok, true);
  assert.equal(sessionView.quarantinedCount, null);
  assert.equal(sessionView.hiddenCountAvailable, false);
  assert.equal(JSON.stringify(sessionView).includes('SECRET_'), false);
  const summary = await service.summary({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' });
  assert.equal(summary.ok, true);
  assert.equal(summary.quarantinedCount, null);
  assert.equal(summary.hiddenCountAvailable, false);
  const search = service.search({ workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner', query: 'NO_SUCH_TEXT' });
  assert.equal(search.ok, true);
  assert.equal(search.matches.length, 0);
});
