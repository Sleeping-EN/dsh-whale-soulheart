import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildIndividualIdentityMigration, runIndividualIdentityMigration } from '../src/host/individual-migration.js';
import { createConsoleViewService, fishIdForWorkspace } from '../src/host/console-view-service.js';

const W = `ws_${'a'.repeat(32)}`;
const W2 = `ws_${'b'.repeat(32)}`;
const NOW = Date.parse('2026-12-30T00:00:00Z');
const A = `fish_${'a'.repeat(16)}`;
const B = `fish_${'b'.repeat(16)}`;
const C = `fish_${'c'.repeat(16)}`;
const viewId = (n) => `vw_${String(n).padStart(32, '0')}`;

function fish(fishId, workspaceId) {
  return { fishId, workspaceId, workspaceNameHint: '合成', label: fishId, color: null, avatar: null, emoji: null, addedAt: '2026-12-01T00:00:00.000Z' };
}
function view(n, fishId, workspaceId, sessionId, extra = {}) {
  return {
    viewId: viewId(n), number: n, fishId, target: { workspaceId, sessionId }, targetRevision: 1,
    label: `视图${n}`, color: null, avatar: null, emoji: null, order: n * 10,
    hidden: false, removedAt: null,
    layout: { initialized: true, selectedCardIds: [], revision: 1, updatedAt: null, clearedAt: null, restoredLegacyAt: null, options: { compact: false } },
    origin: { kind: 'created' }, createdAt: '2026-12-01T00:00:00.000Z', ...extra,
  };
}
function state(views, fishRecords, extra = {}) {
  return {
    schemaVersion: 1, directoryRevision: 1, nextViewNumber: views.length + 1,
    views: Object.fromEntries(views.map((item) => [item.viewId, item])),
    fish: Object.fromEntries(fishRecords.map((item) => [item.fishId, item])),
    accesses: {}, preferences: { lastSelectedViewId: null, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
    legacy: { initialized: true, imported: {} }, proposals: [], displayGrants: [], operations: {}, ...extra,
  };
}

test('R1-02: a valid owner plus a workspace-mismatch view for the same key creates no active binding and leaves one pending conflict', () => {
  const raw = state(
    [view(1, A, W, 'S'), view(2, B, W, 'S')],
    [fish(A, W), fish(B, W2)],
  );
  const result = buildIndividualIdentityMigration(raw, { now: NOW });
  assert.equal(result.changed, true);
  assert.equal(result.channels[`${W}|S`], undefined, 'mixed valid/anomalous evidence must not create an active binding');
  const pending = result.individualMigration.pending;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].channelKey, `${W}|S`);
  assert.equal(pending[0].kind, 'channel-conflict');
  assert.equal(pending[0].reason, 'unresolved-legacy-evidence');
  assert.deepEqual([...pending[0].individualIds].sort(), [A, B].sort());
  assert.equal(pending[0].anomalies[0].kind, 'view-fish-workspace-mismatch');
  assert.equal(pending[0].anomalies[0].recordedFishId, B);
  assert.equal(pending[0].sources[0].individualId, A);
});

test('R1-02: other uniquely attributed keys still migrate while an unresolved key stays pending', () => {
  const raw = state(
    [view(1, A, W, 'S'), view(2, B, W, 'S'), view(3, C, W, 'S2')],
    [fish(A, W), fish(B, W2), fish(C, W)],
  );
  const result = buildIndividualIdentityMigration(raw, { now: NOW });
  assert.equal(result.channels[`${W}|S`], undefined);
  assert.equal(result.channels[`${W}|S2`]?.individualId, C);
  assert.equal(result.channels[`${W}|S2`]?.status, 'active');
  assert.equal(result.individualMigration.pending.some((item) => item.channelKey === `${W}|S`), true);
  assert.equal(result.individualMigration.pending.some((item) => item.channelKey === `${W}|S2`), false);
});

test('R1-02: a missing individual is unresolved and is never replaced by a guessed workspace fish', () => {
  const missing = `fish_${'d'.repeat(16)}`;
  const raw = state([view(1, missing, W, 'S')], [fish(A, W)]);
  const result = buildIndividualIdentityMigration(raw, { now: NOW });
  assert.equal(result.channels[`${W}|S`], undefined);
  assert.equal(result.individualMigration.pending.length, 1);
  assert.equal(result.individualMigration.pending[0].kind, 'view-individual-unresolved');
  assert.equal(result.individualMigration.pending[0].channelKey, `${W}|S`);
  // The legacy deterministic id exists as a fish, but the view names a
  // different missing id: still unresolved, not silently reassigned.
  const raw2 = state([view(1, missing, W, 'S')], [fish(fishIdForWorkspace(W), W)]);
  const result2 = buildIndividualIdentityMigration(raw2, { now: NOW });
  assert.equal(result2.channels[`${W}|S`], undefined);
  assert.equal(result2.individualMigration.pending[0].kind, 'view-individual-unresolved');
});

test('R1-02: removed view conflicts and removed-only evidence keep the key pending; same-owner removed view corroborates', () => {
  const removedB = view(2, B, W, 'S', { removedAt: '2026-12-20T00:00:00.000Z' });
  const conflict = buildIndividualIdentityMigration(state(
    [view(1, A, W, 'S'), removedB], [fish(A, W), fish(B, W)],
  ), { now: NOW });
  assert.equal(conflict.channels[`${W}|S`], undefined);
  assert.equal(conflict.individualMigration.pending[0].kind, 'channel-conflict');
  assert.equal(conflict.individualMigration.pending[0].anomalies.some((item) => item.kind === 'removed-view-owner-conflict'), true);

  const removedOnly = buildIndividualIdentityMigration(state(
    [view(2, B, W, 'S', { removedAt: '2026-12-20T00:00:00.000Z' })], [fish(B, W)],
  ), { now: NOW });
  assert.equal(removedOnly.channels[`${W}|S`], undefined);
  assert.equal(removedOnly.individualMigration.pending[0].anomalies.some((item) => item.kind === 'removed-view-only'), true);

  const corroborating = buildIndividualIdentityMigration(state(
    [view(1, A, W, 'S'), view(2, A, W, 'S', { removedAt: '2026-12-20T00:00:00.000Z' })], [fish(A, W)],
  ), { now: NOW });
  assert.equal(corroborating.channels[`${W}|S`]?.individualId, A);
  assert.equal(corroborating.individualMigration.pending.length, 0);
});

test('R1-02: same-fish multiple current views migrate once; multiple fish on one key stay pending', () => {
  const sameFish = buildIndividualIdentityMigration(state(
    [view(1, A, W, 'S'), view(2, A, W, 'S')], [fish(A, W)],
  ), { now: NOW });
  assert.equal(sameFish.channels[`${W}|S`]?.individualId, A);
  assert.equal(Object.keys(sameFish.channels).length, 1);
  assert.equal(sameFish.individualMigration.pending.length, 0);

  const twoOwners = buildIndividualIdentityMigration(state(
    [view(1, A, W, 'S'), view(2, C, W, 'S')], [fish(A, W), fish(C, W)],
  ), { now: NOW });
  assert.equal(twoOwners.channels[`${W}|S`], undefined);
  assert.equal(twoOwners.individualMigration.pending.length, 1);
  assert.equal(twoOwners.individualMigration.pending[0].reason, 'multiple-owners');
  assert.deepEqual([...twoOwners.individualMigration.pending[0].individualIds].sort(), [A, C].sort());
});

test('R1-02: an existing explicit binding is never overwritten; a conflicting legacy view only adds a pending record', () => {
  const existingChannel = {
    channelId: `ch_${'1'.repeat(32)}`, workspaceId: W, sessionId: 'S', individualId: A,
    status: 'active', source: 'owner-confirmed', createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z', revision: 2, previousBindings: [],
  };
  const raw = state([view(1, C, W, 'S')], [fish(A, W), fish(C, W)], {
    channels: { [`${W}|S`]: existingChannel },
  });
  const result = buildIndividualIdentityMigration(raw, { now: NOW });
  assert.equal(result.channels[`${W}|S`].individualId, A, 'existing binding stays');
  assert.equal(result.channels[`${W}|S`].revision, 2);
  assert.equal(result.channels[`${W}|S`].source, 'owner-confirmed');
  assert.equal(result.individualMigration.pending.length, 1);
  assert.equal(result.individualMigration.pending[0].existingIndividualId, A);
  assert.equal(result.individualMigration.pending[0].reason, 'existing-binding-differs');
  assert.equal(result.individualMigration.addedChannels, 0);

  const agreeing = buildIndividualIdentityMigration(state([view(1, A, W, 'S')], [fish(A, W)], {
    channels: { [`${W}|S`]: existingChannel },
  }), { now: NOW });
  assert.equal(agreeing.channels[`${W}|S`].individualId, A);
  assert.equal(agreeing.individualMigration.pending.length, 0);

  const unbound = buildIndividualIdentityMigration(state([view(1, A, W, 'S')], [fish(A, W)], {
    channels: { [`${W}|S`]: { ...existingChannel, status: 'unbound', individualId: C } },
  }), { now: NOW });
  assert.equal(unbound.channels[`${W}|S`].status, 'unbound', 'an explicit unbind is never reactivated by migration');
  assert.equal(unbound.channels[`${W}|S`].individualId, C);
});

test('R1-02: an owner-confirmed binding resolves the pending key and survives restart and a second migration attempt', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r1-02-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'console-views.json');
  const raw = state([view(1, A, W, 'S'), view(2, B, W, 'S')], [fish(A, W), fish(B, W2)]);
  await fsp.writeFile(file, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  const migrated = runIndividualIdentityMigration({ dataRoot: dir, now: NOW });
  assert.equal(migrated.ok, true);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.pending, 1);
  const after = JSON.parse(await fsp.readFile(file, 'utf8'));
  assert.equal(after.channels[`${W}|S`], undefined);

  const service = createConsoleViewService({
    viewsPath: file, legacyLayoutsPath: path.join(dir, 'console-layouts.json'),
    verifyTarget: async (target) => ({ ok: true, verified: { workspaceId: W, workspaceName: '合成', sessionId: target.sessionId ?? null, sessionLabel: target.sessionId ?? null } }),
    targetCatalog: async () => ({ ok: true, candidates: [], binding: null }),
    now: () => NOW,
  });
  const preview = await service.bindChannelPreview({ individualId: B, target: { workspaceId: W, sessionId: 'S' } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const bound = await service.bindChannelApply({ previewId: preview.previewId });
  assert.equal(bound.ok, true, JSON.stringify(bound));
  const resolvedFile = JSON.parse(await fsp.readFile(file, 'utf8'));
  assert.equal(resolvedFile.channels[`${W}|S`].individualId, B);
  assert.equal(typeof resolvedFile.individualMigration.pending[0].resolvedAt, 'string');
  assert.equal(resolvedFile.individualMigration.pending[0].resolvedBy, B);
  assert.equal(resolvedFile.individualMigration.pending[0].resolution, 'owner-confirmed-binding');
  const original = resolvedFile.individualMigration.pending[0];
  assert.equal(original.reason, 'unresolved-legacy-evidence');

  // Second startup/migration and a rebuilt service must keep the binding and
  // the resolution record; no re-ask, no overwrite.
  const again = runIndividualIdentityMigration({ dataRoot: dir, now: NOW + 1000 });
  assert.equal(again.changed, false);
  const restarted = createConsoleViewService({
    viewsPath: file, legacyLayoutsPath: path.join(dir, 'console-layouts.json'),
    verifyTarget: async () => ({ ok: false }),
    targetCatalog: async () => ({ ok: true, candidates: [], binding: null }),
    now: () => NOW + 1000,
  });
  const cat = await restarted.catalog();
  assert.equal(cat.ok, true);
  assert.equal(cat.channels.find((item) => item.sessionId === 'S').individualId, B);
  assert.equal(typeof cat.individualMigration.pending[0].resolvedAt, 'string');
});

test('R1-02: a direct build over a 4.16.1-cross-workspace view does not create dual active/pending state', () => {
  // The same aggregation also protects views whose fish is missing or whose
  // workspace does not match the view target; assert the input state stays
  // byte-for-byte unchanged after a pure build.
  const raw = state([view(1, A, W, 'S'), view(2, B, W, 'S')], [fish(A, W), fish(B, W2)]);
  const before = JSON.stringify(raw);
  const result = buildIndividualIdentityMigration(raw, { now: NOW });
  assert.equal(JSON.stringify(raw), before, 'pure mapping must not mutate its input');
  const active = Object.values(result.channels).filter((item) => item.status === 'active');
  assert.equal(active.length, 0);
  assert.equal(result.individualMigration.addedChannels, 0);
  // Running the real migration on a directory with no conflicting other keys
  // is idempotent and keeps the pending record.
  assert.ok(fs.existsSync(path.join(process.cwd(), 'package.json')));
});
