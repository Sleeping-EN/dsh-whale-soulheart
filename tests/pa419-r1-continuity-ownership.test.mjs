import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContinuityService } from '../src/host/continuity-service.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createSoulheartContinuityTools } from '../src/host/continuity-tools.js';
import { continuitySha256, continuitySnapshotFromDocument, verifyContinuitySnapshotIntegrity } from '../src/core/continuity.js';

const T0 = Date.parse('2026-12-31T12:00:00+08:00');
const FISH_A = `fish_${'a'.repeat(32)}`;
const FISH_B = `fish_${'b'.repeat(32)}`;
const WS = 'ws_pa419_r1_continuity';
const SESSION_A = 'sess-fish-a';
const SESSION_A2 = 'sess-fish-a-second';
const SESSION_B = 'sess-fish-b';
const ALL_AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };
const PURPOSES = ['model-context', 'compare', 'export', 'apply'];

/* Host-verified fish bindings. Each conversation has at most one fish; every
 * rebind increments that conversation's binding generation. */
function createHostBindings() {
  const channels = new Map();
  function bind(sessionId, ownerId, workspaceId = WS) {
    const current = channels.get(sessionId);
    const next = { ownerId, workspaceId, revision: (current?.revision ?? 0) + 1, bound: true };
    channels.set(sessionId, next);
    return next;
  }
  function unbind(sessionId) {
    const current = channels.get(sessionId);
    if (!current) return null;
    const next = { ...current, revision: current.revision + 1, bound: false };
    channels.set(sessionId, next);
    return next;
  }
  async function resolveOwnerBinding(scope) {
    const channel = channels.get(scope?.sessionId);
    if (!channel || !channel.bound) return { ok: false, code: 'channel-not-bound' };
    if (scope.workspaceId !== channel.workspaceId) return { ok: false, code: 'workspace-mismatch' };
    if (scope.contextAudience !== 'owner') return { ok: false, code: 'audience-mismatch' };
    if (scope.ownerId && scope.ownerId !== channel.ownerId) return { ok: false, code: 'persona-owner-changed' };
    if (scope.bindingRevision !== undefined && scope.bindingRevision !== null
      && String(scope.bindingRevision) !== String(channel.revision)) return { ok: false, code: 'binding-changed' };
    return {
      ok: true, ownerId: channel.ownerId, bindingRevision: channel.revision,
      workspaceId: channel.workspaceId, sessionId: scope.sessionId, contextAudience: 'owner',
      channelKey: `${channel.workspaceId}|${scope.sessionId}`, channelId: `ch-${scope.sessionId}`,
      channelRevision: channel.revision,
    };
  }
  function scopeFor(sessionId, extra = {}) {
    const channel = channels.get(sessionId);
    const base = { workspaceId: channel?.workspaceId ?? WS, sessionId, contextAudience: 'owner' };
    if (channel && channel.bound) {
      return { ...base, ownerId: channel.ownerId, bindingRevision: channel.revision, ...extra };
    }
    return { ...base, ...extra };
  }
  return { bind, unbind, resolveOwnerBinding, scopeFor, channels };
}

/* Owner-aware H stand-in: every read filters by the supplied fish ownerId
 * (no ownerId means unowned/legacy rows only), mirroring H 4.19 ownership. */
function createFakeHMemory(clock) {
  const rows = new Map();
  const tombstones = new Set();
  const grants = new Map();
  const calls = [];
  const seq = { id: 0, at: 0 };
  const flags = { ownershipVisible: true };
  const stamp = () => new Date(clock.t + (++seq.at)).toISOString();
  function rowAllowed(scope, row) {
    if (!row) return false;
    if (typeof scope?.workspaceId === 'string' && scope.workspaceId && row.workspaceId !== scope.workspaceId) return false;
    if (scope && Object.prototype.hasOwnProperty.call(scope, 'ownerId')) return row.ownerId === (scope.ownerId ?? null);
    return row.ownerId === null;
  }
  function candidateView(row) {
    return {
      id: row.id, kind: row.kind, content: row.content, subject: row.subject, subjectKind: row.subjectKind,
      audience: [...row.audience], locked: row.locked, archivedAt: row.archived ? row.updated_at : null,
      createdAt: row.createdAt, updatedAt: row.updated_at, validFrom: null, validTo: null,
      versionCount: row.versionCount, marks: [...row.marks],
    };
  }
  function memoryView(row) {
    return {
      id: row.id, content: row.content, status: row.status, locked: row.locked ? 1 : 0,
      archived_at: row.archived ? row.updated_at : null, updated_at: row.updated_at,
      versionCount: row.versionCount, ownerId: row.ownerId, workspaceId: row.workspaceId,
    };
  }
  function touch(row) { row.updated_at = stamp(); row.versionCount += 1; }
  function seed(ownerId, workspaceId, content, extra = {}) {
    const id = `hm_${ownerId ? ownerId.slice(-1) : 'u'}_${++seq.id}`;
    const row = {
      id, workspaceId, ownerId: ownerId ?? null, kind: extra.kind ?? 'event', content,
      subjectKind: extra.subjectKind ?? 'user', subject: extra.subject ?? '鱼',
      audience: extra.audience ?? ['owner'], locked: false, archived: false,
      status: extra.status ?? 'active', marks: [], idempotencyKey: null,
      createdAt: stamp(), updated_at: stamp(), versionCount: 1,
    };
    rows.set(id, row);
    return id;
  }
  function continuityCandidates(scope) {
    calls.push({ method: 'continuityCandidates', scope: { ...scope } });
    const items = [...rows.values()].filter((row) => row.workspaceId === scope.workspaceId
      && rowAllowed(scope, row) && row.status === 'active' && !row.archived
      && row.audience.includes(scope.contextAudience)).map(candidateView);
    return { ok: true, workspaceId: scope.workspaceId, contextAudience: scope.contextAudience, items, total: items.length };
  }
  function continuityLookup(scope) {
    calls.push({ method: 'continuityLookup', scope: { ...scope } });
    const row = [...rows.values()].find((entry) => entry.workspaceId === scope.workspaceId
      && entry.idempotencyKey === scope.idempotencyKey && rowAllowed(scope, entry));
    return { ok: true, found: Boolean(row), memory: row ? memoryView(row) : null };
  }
  function continuityMemoryById(scope) {
    calls.push({ method: 'continuityMemoryById', scope: { ...scope } });
    const row = rows.get(scope.memoryId) ?? null;
    if (!row || !rowAllowed(scope, row)) return { ok: true, found: false, memory: null };
    return { ok: true, found: true, memory: memoryView(row) };
  }
  function continuityTombstone(scope) {
    calls.push({ method: 'continuityTombstone', scope: { ...scope } });
    const key = `${scope.workspaceId}|${scope.contentHash}|${scope.ownerId ?? ''}`;
    return { ok: true, tombstoned: tombstones.has(key) };
  }
  function addCandidate(scope, input = {}) {
    calls.push({ method: 'addCandidate', scope: { ...scope }, input: { ...input } });
    const existing = [...rows.values()].find((entry) => entry.workspaceId === scope.workspaceId
      && input.idempotencyKey && entry.idempotencyKey === input.idempotencyKey && rowAllowed(scope, entry));
    if (existing) return { ok: true, memoryId: existing.id, status: existing.status };
    const id = `hm_${scope.ownerId ? scope.ownerId.slice(-1) : 'u'}_${++seq.id}`;
    const row = {
      id, workspaceId: scope.workspaceId, ownerId: scope.ownerId ?? null,
      kind: input.kind ?? 'event', content: input.content, subjectKind: input.subjectKind ?? 'user',
      subject: input.subject ?? null, audience: Array.isArray(input.audience) ? [...input.audience] : ['owner'],
      locked: false, archived: false, status: 'candidate', marks: [], idempotencyKey: input.idempotencyKey ?? null,
      createdAt: stamp(), updated_at: stamp(), versionCount: 1,
    };
    rows.set(id, row);
    return { ok: true, memoryId: id, status: 'candidate' };
  }
  function confirm(scope, memoryId) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    row.status = 'active'; touch(row);
    return { ok: true };
  }
  function setLocked(scope, memoryId, locked) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    row.locked = Boolean(locked); touch(row);
    return { ok: true };
  }
  function setMark(scope, memoryId, mark) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    if (!row.marks.includes(mark)) row.marks.push(mark);
    touch(row);
    return { ok: true };
  }
  function correct(scope, memoryId, input = {}) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    if (typeof input.content === 'string') row.content = input.content;
    touch(row);
    return { ok: true };
  }
  function deletePreview(scope, memoryId) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    return { ok: true, confirmable: true };
  }
  function deleteMemory(scope, memoryId, input = {}) {
    const row = rows.get(memoryId);
    if (!row || !rowAllowed(scope, row)) return { ok: false, code: 'not-found' };
    if (input.confirm !== true) return { ok: false, code: 'confirmation-required' };
    rows.delete(memoryId);
    tombstones.add(`${row.workspaceId}|${continuitySha256(row.content)}|${row.ownerId ?? ''}`);
    return { ok: true };
  }
  function grant(ownerId, action) {
    if (!grants.has(ownerId)) grants.set(ownerId, new Set());
    grants.get(ownerId).add(action);
  }
  function revokeGrant(ownerId, action) { grants.get(ownerId)?.delete(action); }
  function hasGrant(ownerId, action) { return grants.get(ownerId)?.has(action) === true; }
  function row(id) { return rows.get(id) ?? null; }
  function rowsFor(ownerId) { return [...rows.values()].filter((entry) => entry.ownerId === ownerId); }
  function rowByContent(ownerId, content) {
    return [...rows.values()].find((entry) => entry.ownerId === ownerId && entry.content === content) ?? null;
  }
  return {
    flags,
    h416: {
      agentGateEnabled: () => true,
      ownershipOf: (memoryId) => {
        if (!flags.ownershipVisible) return null;
        const entry = rows.get(memoryId);
        return entry ? { memoryId, workspaceId: entry.workspaceId, ownerId: entry.ownerId } : null;
      },
    },
    calls, seed, grant, revokeGrant, hasGrant, row, rowsFor, rowByContent,
    continuityCandidates, continuityLookup, continuityMemoryById, continuityTombstone,
    addCandidate, confirm, setLocked, setMark, correct, deletePreview, deleteMemory,
  };
}

async function fixture(t, serviceOptions = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-pa419-r1-continuity-'));
  const clock = { t: T0 };
  const bindings = createHostBindings();
  bindings.bind(SESSION_A, FISH_A);
  bindings.bind(SESSION_A2, FISH_A);
  bindings.bind(SESSION_B, FISH_B);
  const persona = createPersonaService({ statePath: path.join(dir, 'persona', 'persona-state.json'), now: () => clock.t });
  const h = createFakeHMemory(clock);
  const faults = {};
  const statePath = path.join(dir, 'continuity-state.json');
  const continuity = createContinuityService({
    statePath, persona, hMemory: h, now: () => clock.t, appVersion: '4.11.0', faults,
    ownerIsolation: true,
    resolveOwnerBinding: (scope) => bindings.resolveOwnerBinding(scope),
    ...serviceOptions,
  });
  t.after(async () => {
    try { continuity.close(); } catch {}
    await fsp.rm(dir, { recursive: true, force: true });
  });
  return { dir, clock, bindings, persona, h, continuity, faults, statePath };
}

function item(text, group = 'persona', key = text, extra = {}) {
  return {
    group, key, label: text, text, sampleKind: 'summary',
    subject: group === 'preference' || group === 'experience' ? 'user' : 'agent',
    audience: ['owner'], allowedPurposes: [...PURPOSES], ...extra,
  };
}

async function addPersona(persona, ownerId, input, action = 'source-add') {
  const target = { individualId: ownerId };
  const preview = await persona.previewAction(action, input, { entry: 'dashboard', actor: 'user', ownerId, target });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function seedFish(f, ownerId, marker) {
  await addPersona(f.persona, ownerId, { key: 'same-sample', label: '同名样本', text: `${marker}_PERSONA`, scope: 'global', priority: 200 });
  await addPersona(f.persona, ownerId, { text: `${marker}_PREFERENCE`, scope: 'global' }, 'preference-add');
  f.h.seed(ownerId, WS, `${marker}_H_MEMORY`, { kind: 'event', subjectKind: 'user', subject: '鱼' });
}

function scopeOf(f, sessionId) { return f.bindings.scopeFor(sessionId); }

async function previewBaseline(f, sessionId, input = {}) {
  const preview = await f.continuity.previewBaseline({
    ...scopeOf(f, sessionId), individualLabel: '同名档案', authorize: ALL_AUTH, ...input,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  return preview;
}

async function applyBaseline(f, preview) {
  const applied = await f.continuity.applyBaseline({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function createBaseline(f, sessionId, input = {}) {
  return await applyBaseline(f, await previewBaseline(f, sessionId, input));
}

async function previewSnapshot(f, sessionId, baselineId, input = {}) {
  const preview = await f.continuity.previewSnapshot({
    ...scopeOf(f, sessionId), baselineId, includeCopies: true, ...input,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  return preview;
}

async function createSnapshot(f, sessionId, baselineId, input = {}) {
  const preview = await previewSnapshot(f, sessionId, baselineId, input);
  const applied = await f.continuity.applySnapshot({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied, snapshot: applied.snapshot };
}

async function previewApply(f, sessionId, snapshotId, input = {}) {
  const preview = await f.continuity.previewApply({ ...scopeOf(f, sessionId), snapshotId, ...input });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  return preview;
}

async function applyAdaptation(f, preview) {
  const applied = await f.continuity.applyAdaptation({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  return applied;
}

function cleanView(view) {
  // The top-level store revision moves whenever any fish writes. Fish data
  // (baselines, items, marks, snapshots...) must not change.
  return { ...view, revision: null, updatedAt: null };
}
function cleanSummary(summary) { return { ...summary, revision: null }; }
function personaData(view) {
  return JSON.stringify({
    sources: (view.sources ?? []).map((entry) => ({ id: entry.id, key: entry.key, text: entry.text, locked: entry.locked, ownerId: entry.ownerId })),
    preferences: (view.preferences ?? []).map((entry) => ({ id: entry.id, text: entry.text, scope: entry.scope, ownerId: entry.ownerId })),
  });
}
function hData(h, ownerId) {
  return JSON.stringify(h.rowsFor(ownerId).map((row) => ({ id: row.id, content: row.content, status: row.status, locked: row.locked })));
}

test('PA419 R1-01: same-named I/H/manual samples stay with their fish across baseline, list, preview, summary and export', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_A');
  await seedFish(f, FISH_B, 'MARK_B');

  const previewA = await previewBaseline(f, SESSION_A, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_A_MANUAL')],
  });
  assert.match(JSON.stringify(previewA.items), /MARK_A_PERSONA/);
  assert.match(JSON.stringify(previewA.items), /MARK_A_H_MEMORY/);
  assert.match(JSON.stringify(previewA.items), /MARK_A_MANUAL/);
  assert.doesNotMatch(JSON.stringify(previewA.items), /MARK_B_/);
  assert.equal(previewA.items.every((entry) => entry.personaOwnerId === FISH_A), true, 'every sampled item is attributed to the verified fish');
  assert.equal(f.h.calls.filter((call) => call.method === 'continuityCandidates').every((call) => call.scope.ownerId === FISH_A), true, 'H candidates are read with the fish ownerId');

  const previewB = await previewBaseline(f, SESSION_B, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_B_MANUAL')],
  });
  assert.match(JSON.stringify(previewB.items), /MARK_B_PERSONA/);
  assert.doesNotMatch(JSON.stringify(previewB.items), /MARK_A_/);
  assert.equal(previewB.items.every((entry) => entry.personaOwnerId === FISH_B), true);

  const baselineA = await applyBaseline(f, previewA);
  const continuityOnDisk = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
  assert.equal(continuityOnDisk.schemaVersion, 2, 'owner-isolated continuity state engages the downgrade barrier');
  const previewB2 = await previewBaseline(f, SESSION_B, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_B_MANUAL')],
  });
  assert.doesNotMatch(JSON.stringify(previewB2.items), /MARK_A_/);
  const baselineB = await applyBaseline(f, previewB2);
  assert.equal(baselineA.baseline.personaOwnerId, FISH_A);
  assert.equal(baselineB.baseline.personaOwnerId, FISH_B);

  const viewA = await f.continuity.view(scopeOf(f, SESSION_A));
  const viewB = await f.continuity.view(scopeOf(f, SESSION_B));
  assert.equal(viewA.ok, true, JSON.stringify(viewA));
  assert.equal(viewA.baselines.length, 1);
  assert.equal(viewA.baselines[0].id, baselineA.baselineId);
  assert.equal(viewA.baselines[0].items.every((entry) => entry.personaOwnerId === FISH_A), true);
  assert.doesNotMatch(JSON.stringify(viewA), /MARK_B_/);
  assert.doesNotMatch(JSON.stringify(viewB), /MARK_A_/);
  assert.equal(viewB.baselines.length, 1);
  assert.equal(viewB.baselines[0].id, baselineB.baselineId);
  assert.equal(viewA.individuals.every((entry) => entry.personaOwnerId === FISH_A), true);
  assert.equal(viewA.individuals.some((entry) => entry.id === baselineB.baseline.individualId), false);

  const summaryA = await f.continuity.summary(scopeOf(f, SESSION_A));
  const summaryB = await f.continuity.summary(scopeOf(f, SESSION_B));
  assert.equal(summaryA.ok, true, JSON.stringify(summaryA));
  assert.equal(summaryA.baselineCount, 1);
  assert.equal(summaryA.activeBaselineId, baselineA.baselineId);
  assert.equal(summaryA.activeBaselineItemCount, baselineA.baseline.items.length);
  assert.doesNotMatch(JSON.stringify(summaryA), /MARK_B_/);
  assert.equal(summaryB.activeBaselineId, baselineB.baselineId);

  const markA = await f.continuity.proposeMark({
    ...scopeOf(f, SESSION_A), recordId: baselineA.baseline.items[0].id, label: 'MARK_A_MARK', actor: 'user',
  });
  assert.equal(markA.ok, true, JSON.stringify(markA));
  const markB = await f.continuity.proposeMark({
    ...scopeOf(f, SESSION_B), recordId: baselineB.baseline.items[0].id, label: 'MARK_B_MARK', actor: 'user',
  });
  assert.equal(markB.ok, true, JSON.stringify(markB));

  const snapshotA = await createSnapshot(f, SESSION_A, baselineA.baselineId, { title: '同名快照' });
  const snapshotB = await createSnapshot(f, SESSION_B, baselineB.baselineId, { title: '同名快照' });
  assert.equal(snapshotA.snapshot.personaOwnerId, FISH_A);
  assert.equal(snapshotB.snapshot.personaOwnerId, FISH_B);
  assert.doesNotMatch(JSON.stringify(snapshotA.snapshot), /MARK_B_/);
  assert.equal(snapshotA.preview.snapshot.items.every((entry) => entry.personaOwnerId === FISH_A), true);
  assert.equal(JSON.stringify(snapshotA.applied.snapshot), JSON.stringify(snapshotA.snapshot), 'same-store confirm keeps the signed owner fields');

  const exportA = await f.continuity.exportProfile({ ...scopeOf(f, SESSION_A), snapshotId: snapshotA.snapshot.snapshotId, lang: 'zh' });
  assert.equal(exportA.ok, true, JSON.stringify(exportA));
  assert.match(exportA.json, /MARK_A_/);
  assert.doesNotMatch(exportA.json, /MARK_B_/);
  assert.doesNotMatch(exportA.readable, /MARK_B_/);
  assert.equal(exportA.document.snapshot.personaOwnerId, FISH_A);
  assert.equal(verifyContinuitySnapshotIntegrity(continuitySnapshotFromDocument(exportA.document)), true);

  const applyPreviewA = await previewApply(f, SESSION_A, snapshotA.snapshot.snapshotId);
  assert.equal(applyPreviewA.personaOwnerId, FISH_A);
  assert.doesNotMatch(JSON.stringify(applyPreviewA), /MARK_B_/);

  const viewAfterA = await f.continuity.view(scopeOf(f, SESSION_A));
  assert.equal(viewAfterA.snapshots.length, 1);
  assert.equal(viewAfterA.snapshots[0].snapshotId, snapshotA.snapshot.snapshotId);
  assert.equal(viewAfterA.snapshots[0].personaOwnerId, FISH_A);
  assert.equal(viewAfterA.marks.length, 1);
  assert.equal(viewAfterA.marks[0].label, 'MARK_A_MARK');
  assert.doesNotMatch(JSON.stringify(viewAfterA), /MARK_B_/);
  const summaryAfterA = await f.continuity.summary(scopeOf(f, SESSION_A));
  assert.equal(summaryAfterA.snapshotCount, 1);
  assert.equal(summaryAfterA.confirmedSnapshotCount, 1);

  // Cross-fish ids never resolve to the other fish's records.
  const crossBaseline = await f.continuity.previewSnapshot({ ...scopeOf(f, SESSION_A), baselineId: baselineB.baselineId });
  assert.equal(crossBaseline.ok, false);
  assert.equal(crossBaseline.code, 'baseline-not-found');
  const crossItem = await f.continuity.previewItemAction({
    ...scopeOf(f, SESSION_A), baselineId: baselineB.baselineId, itemId: baselineB.baseline.items[0].id, action: 'withdraw',
  });
  assert.equal(crossItem.ok, false);
  assert.equal(crossItem.code, 'baseline-not-found');
  const crossExport = await f.continuity.exportProfile({ ...scopeOf(f, SESSION_A), snapshotId: snapshotB.snapshot.snapshotId });
  assert.equal(crossExport.ok, false);
  assert.equal(crossExport.code, 'snapshot-not-found');
  const crossApply = await f.continuity.previewApply({ ...scopeOf(f, SESSION_A), snapshotId: snapshotB.snapshot.snapshotId });
  assert.equal(crossApply.ok, false);
  assert.equal(crossApply.code, 'snapshot-owner-mismatch');

  // The same fish may read its archive from a second bound conversation.
  const viewA2 = await f.continuity.view(scopeOf(f, SESSION_A2));
  assert.equal(viewA2.ok, true, JSON.stringify(viewA2));
  assert.equal(viewA2.baselines.length, 1);
  assert.equal(viewA2.baselines[0].id, baselineA.baselineId);
  assert.doesNotMatch(JSON.stringify(viewA2), /MARK_B_/);
  assert.equal(viewA2.personaOwnerId, FISH_A);
});

test('PA419 R1-01: previews capture owner and binding generation; rebind and A→B→A invalidate confirmation with no writes for either fish', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_REBIND_A');
  await seedFish(f, FISH_B, 'MARK_REBIND_B');

  const baselinePreview = await previewBaseline(f, SESSION_A, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_REBIND_MANUAL')],
  });
  assert.equal(baselinePreview.personaOwnerId, FISH_A);
  f.bindings.bind(SESSION_A, FISH_B);
  const toB = await f.continuity.applyBaseline({
    previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true,
  });
  assert.equal(toB.ok, false);
  assert.equal(toB.code, 'persona-owner-changed');
  assert.equal(fs.existsSync(f.statePath), false, 'a failed confirmation never creates the store');
  f.bindings.bind(SESSION_A, FISH_A);
  const stale = await f.continuity.applyBaseline({
    previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-not-found', 'the invalidated preview is discarded and not revived by binding back');

  const baseline = await createBaseline(f, SESSION_A, {
    manualItems: [item('REBIND_A_SOURCE', 'persona', 'rebind-source'), item('REBIND_A_PREF', 'preference', 'rebind-pref')],
  });
  const snapshot = await createSnapshot(f, SESSION_A, baseline.baselineId);
  assert.doesNotMatch(JSON.stringify(snapshot.snapshot), /MARK_REBIND_B/);

  const applyPreview = await previewApply(f, SESSION_A, snapshot.snapshot.snapshotId);
  assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
  const aPersonaBefore = personaData(await f.persona.view(FISH_A));
  const bPersonaBefore = personaData(await f.persona.view(FISH_B));
  const aHBefore = hData(f.h, FISH_A);
  const bHBefore = hData(f.h, FISH_B);

  f.bindings.bind(SESSION_A, FISH_B);
  const applyToB = await applyAdaptation(f, applyPreview);
  assert.equal(applyToB.ok, false);
  assert.equal(applyToB.code, 'persona-owner-changed');
  assert.equal(personaData(await f.persona.view(FISH_A)), aPersonaBefore);
  assert.equal(personaData(await f.persona.view(FISH_B)), bPersonaBefore);
  assert.equal(hData(f.h, FISH_A), aHBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);
  assert.equal((await f.continuity.view(scopeOf(f, SESSION_A2))).adaptations.length, 0, 'no adaptation was started for either fish');

  f.bindings.bind(SESSION_A, FISH_A);
  const previewBackA = await previewApply(f, SESSION_A, snapshot.snapshot.snapshotId);
  f.bindings.bind(SESSION_A, FISH_B);
  f.bindings.bind(SESSION_A, FISH_A);
  const staleGeneration = await applyAdaptation(f, previewBackA);
  assert.equal(staleGeneration.ok, false);
  assert.equal(staleGeneration.code, 'binding-changed', 'A→B→A changes the binding generation and keeps the old confirmation invalid');
  assert.equal(personaData(await f.persona.view(FISH_A)), aPersonaBefore);
  assert.equal(personaData(await f.persona.view(FISH_B)), bPersonaBefore);
  assert.equal(hData(f.h, FISH_A), aHBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);
  assert.equal((await f.continuity.view(scopeOf(f, SESSION_A))).adaptations.length, 0);

  const freshPreview = await previewApply(f, SESSION_A, snapshot.snapshot.snapshotId);
  const applied = await applyAdaptation(f, freshPreview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(personaData(await f.persona.view(FISH_B)), bPersonaBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);
  f.bindings.bind(SESSION_A, FISH_B);
  const duplicateAfterRebind = await applyAdaptation(f, freshPreview);
  assert.equal(duplicateAfterRebind.ok, false, 'a duplicate result is not replayed to the new fish');
  assert.equal(duplicateAfterRebind.code, 'persona-owner-changed');
  f.bindings.bind(SESSION_A, FISH_A);
});

test('PA419 R1-01: unbound fish fails closed, legacy unowned records are invisible, and tools require a resolved owner', async (t) => {
  const f = await fixture(t);
  // A pre-R1 ownerless store: unowned I, H, baseline, snapshot and export.
  await addPersona(f.persona, null, { key: 'same-sample', label: '同名样本', text: 'MARK_LEGACY_PERSONA', scope: 'global' });
  const legacyH = f.h.seed(null, WS, 'MARK_LEGACY_H_MEMORY', { kind: 'event' });
  assert.equal(legacyH !== null, true);
  const legacy = createContinuityService({
    statePath: f.statePath, persona: f.persona, hMemory: f.h, now: () => f.clock.t,
    appVersion: '4.11.0',
  });
  try {
    const legacyPreview = await legacy.previewBaseline({
      workspaceId: WS, sessionId: 'sess-legacy', contextAudience: 'owner', individualLabel: '旧档案',
      sourceGroups: ['I', 'H'], authorize: ALL_AUTH, manualItems: [item('MARK_LEGACY_MANUAL')],
    });
    assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
    assert.match(JSON.stringify(legacyPreview.items), /MARK_LEGACY_PERSONA/);
    const legacyBaseline = await legacy.applyBaseline({ previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true });
    assert.equal(legacyBaseline.ok, true, JSON.stringify(legacyBaseline));
    assert.equal(legacyBaseline.baseline.personaOwnerId, null);
    const legacySnapshotPreview = await legacy.previewSnapshot({ workspaceId: WS, baselineId: legacyBaseline.baselineId, includeCopies: true });
    assert.equal(legacySnapshotPreview.ok, true, JSON.stringify(legacySnapshotPreview));
    const legacySnapshot = await legacy.applySnapshot({ previewId: legacySnapshotPreview.previewId, confirmationToken: legacySnapshotPreview.confirmationToken, confirm: true });
    assert.equal(legacySnapshot.ok, true, JSON.stringify(legacySnapshot));
    const legacyExport = await legacy.exportProfile({ workspaceId: WS, snapshotId: legacySnapshot.snapshotId });
    assert.equal(legacyExport.ok, true, JSON.stringify(legacyExport));
    assert.equal(legacySnapshot.snapshot.personaOwnerId, null);

    const viewA = await f.continuity.view(scopeOf(f, SESSION_A));
    assert.equal(viewA.ok, true, JSON.stringify(viewA));
    assert.equal(viewA.baselines.length, 0, 'unowned baselines never belong to a fish');
    assert.equal(viewA.snapshots.length, 0);
    assert.doesNotMatch(JSON.stringify(viewA), /MARK_LEGACY_/);
    const summaryA = await f.continuity.summary(scopeOf(f, SESSION_A));
    assert.equal(summaryA.baselineCount, 0);
    assert.equal(summaryA.snapshotCount, 0);
    const legacyApply = await f.continuity.previewApply({ ...scopeOf(f, SESSION_A), snapshotId: legacySnapshot.snapshotId });
    assert.equal(legacyApply.ok, false);
    assert.equal(legacyApply.code, 'snapshot-owner-required', 'a legacy unowned snapshot cannot be applied to a fish');
    const legacyExportRead = await f.continuity.exportProfile({ ...scopeOf(f, SESSION_A), snapshotId: legacySnapshot.snapshotId });
    assert.equal(legacyExportRead.ok, false);
    assert.equal(legacyExportRead.code, 'snapshot-not-found');
    const legacyImport = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_A), document: legacyExport.document });
    assert.equal(legacyImport.ok, false);
    assert.equal(legacyImport.code, 'snapshot-owner-required');
    const recovery = await f.continuity.previewRecovery({ ...scopeOf(f, SESSION_A), workspaceId: WS });
    assert.equal(recovery.ok, false);
    assert.equal(recovery.code, 'no-confirmed-snapshot');

    // Simulate the earlier 4.19 candidate shape: outer owner only, inner
    // records still unowned. It must stay hidden and must not be claimed.
    const legacyState = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
    legacyState.baselines[0].personaOwnerId = FISH_A;
    legacyState.snapshots[0].personaOwnerId = FISH_A;
    fs.writeFileSync(f.statePath, JSON.stringify(legacyState, null, 2));
    const outerOnlyExport = await legacy.exportProfile({ workspaceId: WS, snapshotId: legacySnapshot.snapshotId });
    assert.equal(outerOnlyExport.ok, true, JSON.stringify(outerOnlyExport));
    const outerOnlyView = await f.continuity.view(scopeOf(f, SESSION_A));
    assert.equal(outerOnlyView.baselines.length, 0, 'outer-only legacy baselines with unowned items stay hidden');
    assert.equal(outerOnlyView.snapshots.length, 0);
    const outerOnlyApply = await f.continuity.previewApply({ ...scopeOf(f, SESSION_A), snapshotId: legacySnapshot.snapshotId });
    assert.equal(outerOnlyApply.ok, false);
    assert.equal(outerOnlyApply.code, 'snapshot-owner-mismatch');
    const outerOnlyFishExport = await f.continuity.exportProfile({ ...scopeOf(f, SESSION_A), snapshotId: legacySnapshot.snapshotId });
    assert.equal(outerOnlyFishExport.ok, false);
    assert.equal(outerOnlyFishExport.code, 'snapshot-owner-mismatch');
    const outerOnlyImport = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_A), document: outerOnlyExport.document });
    assert.equal(outerOnlyImport.ok, false);
    assert.equal(outerOnlyImport.code, 'snapshot-entry-owner-required');

    // No valid fish: no candidate construction, no H/I sampling, no plan.
    const hCallsBefore = f.h.calls.length;
    const unbound = await f.continuity.previewBaseline({
      workspaceId: WS, sessionId: 'sess-unbound', contextAudience: 'owner',
      sourceGroups: ['I', 'H'], authorize: ALL_AUTH,
    });
    assert.equal(unbound.ok, false);
    assert.equal(unbound.code, 'channel-not-bound');
    assert.equal(f.h.calls.length, hCallsBefore, 'no H rows were sampled without a verified fish');
    f.bindings.unbind(SESSION_A);
    const unboundA = await f.continuity.previewBaseline({
      ...scopeOf(f, SESSION_A), sourceGroups: ['I', 'H'], authorize: ALL_AUTH,
    });
    assert.equal(unboundA.ok, false);
    assert.equal(unboundA.code, 'channel-not-bound');
    f.bindings.bind(SESSION_A, FISH_A);
    const claim = await f.continuity.previewBaseline({
      ...scopeOf(f, SESSION_B), ownerId: FISH_A, sourceGroups: ['I', 'H'], authorize: ALL_AUTH,
    });
    assert.equal(claim.ok, false);
    assert.equal(claim.code, 'persona-owner-changed', 'a self-reported ownerId cannot override the Host binding');

    // A continuity service with isolation but no Host resolver fails closed.
    const noHook = createContinuityService({
      statePath: path.join(f.dir, 'continuity-nohook.json'), persona: f.persona, hMemory: f.h,
      now: () => f.clock.t, ownerIsolation: true,
    });
    try {
      const denied = await noHook.previewBaseline({ ...scopeOf(f, SESSION_A), sourceGroups: ['I'], authorize: ALL_AUTH });
      assert.equal(denied.ok, false);
      assert.equal(denied.code, 'owner-binding-unavailable');
    } finally { noHook.close(); }

    const moodWorkspaces = { forSession: async (session) => ({ id: WS, sessionId: session?.id }) };
    const execFor = (sessionId) => ({ agent: { id: 'agent-r1', session: { id: sessionId } } });
    const noResolverTools = createSoulheartContinuityTools({ continuity: noHook, moodWorkspaces });
    const deniedTool = await noResolverTools.definitions.find((entry) => entry.name === 'soulheart_continuity_view').execute({}, execFor(SESSION_A));
    assert.equal(deniedTool.ok, false);
    assert.equal(deniedTool.code, 'owner-binding-unavailable');

    const tools = createSoulheartContinuityTools({
      continuity: f.continuity, moodWorkspaces,
      resolveOwner: (scope) => f.bindings.resolveOwnerBinding(scope),
    });
    const viewTool = tools.definitions.find((entry) => entry.name === 'soulheart_continuity_view');
    const allowedTool = await viewTool.execute({}, execFor(SESSION_A));
    assert.equal(allowedTool.ok, true, JSON.stringify(allowedTool));
    assert.equal(allowedTool.baselines.length, 0, 'the fish does not inherit unowned legacy baselines');
    const unboundTool = await viewTool.execute({}, execFor('sess-unbound'));
    assert.equal(unboundTool.ok, false);
    assert.equal(unboundTool.code, 'channel-not-bound');
    // Tool schemas still carry no model-supplied owner/target selector.
    for (const definition of tools.definitions) {
      const schema = JSON.stringify(definition.parameters);
      for (const forbidden of ['ownerId', 'personaOwnerId', 'workspaceId', 'targetOwnerId', 'bindingRevision']) {
        assert.equal(schema.includes(`"${forbidden}"`), false, `${definition.name} exposes ${forbidden}`);
      }
    }
  } finally { legacy.close(); }
});

test('PA419 R1-01: growth candidates, evidence, marks and comparisons are fish-owned', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_GROW_A');
  await seedFish(f, FISH_B, 'MARK_GROW_B');
  const baselineA = await createBaseline(f, SESSION_A, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_GROW_A_MANUAL')],
  });
  const baselineB = await createBaseline(f, SESSION_B, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_GROW_B_MANUAL')],
  });
  const targetA = baselineA.baseline.items.find((entry) => entry.key === 'same-sample');
  const evidenceA = baselineA.baseline.items.find((entry) => entry.group === 'experience');
  const targetB = baselineB.baseline.items.find((entry) => entry.key === 'same-sample');

  const proposed = await f.continuity.proposeGrowth({
    ...scopeOf(f, SESSION_A), baselineId: baselineA.baselineId, author: 'user', targetItemId: targetA.id,
    proposedText: 'MARK_GROW_A_PROPOSAL', sampleKind: 'summary',
    rationale: '基于甲的样本与证据。', evidence: [{ relation: 'supports', itemId: evidenceA.id }],
  });
  assert.equal(proposed.ok, true, JSON.stringify(proposed));
  assert.equal(proposed.candidate.personaOwnerId, FISH_A);
  assert.equal(proposed.candidate.evidence.every((entry) => entry.relation === 'subjective' || entry.itemId === evidenceA.id), true);

  const viewA = await f.continuity.view(scopeOf(f, SESSION_A));
  const viewB = await f.continuity.view(scopeOf(f, SESSION_B));
  assert.equal(viewA.growthCandidates.length, 1);
  assert.equal(viewA.growthCandidates[0].id, proposed.candidate.id);
  assert.doesNotMatch(JSON.stringify(viewA), /MARK_GROW_B/);
  assert.equal(viewB.growthCandidates.length, 0);

  // B cannot revise, withdraw, decide, recheck or propose evidence against A's data.
  const reviseCross = await f.continuity.reviseGrowth({
    ...scopeOf(f, SESSION_B), candidateId: proposed.candidate.id, proposedText: '越权改写', rationale: '越权',
  });
  assert.equal(reviseCross.ok, false);
  assert.equal(reviseCross.code, 'candidate-not-found');
  const withdrawCross = await f.continuity.withdrawGrowth({ ...scopeOf(f, SESSION_B), candidateId: proposed.candidate.id });
  assert.equal(withdrawCross.ok, false);
  assert.equal(withdrawCross.code, 'candidate-not-found');
  const previewCross = await f.continuity.previewGrowthDecision({
    ...scopeOf(f, SESSION_B), candidateId: proposed.candidate.id, decision: 'accept',
  });
  assert.equal(previewCross.ok, false);
  assert.equal(previewCross.code, 'candidate-not-found');
  const recheckCross = await f.continuity.recheckGrowthCandidate({ ...scopeOf(f, SESSION_B), candidateId: proposed.candidate.id });
  assert.equal(recheckCross.ok, false);
  assert.equal(recheckCross.code, 'candidate-not-found');
  const evidenceCross = await f.continuity.proposeGrowth({
    ...scopeOf(f, SESSION_B), baselineId: baselineB.baselineId, author: 'user',
    group: 'persona', proposedText: 'MARK_GROW_B_PROPOSAL', rationale: '借用甲的条目',
    evidence: [{ relation: 'supports', itemId: targetA.id }],
  });
  assert.equal(evidenceCross.ok, false);
  assert.equal(evidenceCross.code, 'evidence-item-unavailable');

  const decisionPreview = await f.continuity.previewGrowthDecision({
    ...scopeOf(f, SESSION_A), candidateId: proposed.candidate.id, decision: 'accept',
  });
  assert.equal(decisionPreview.ok, true, JSON.stringify(decisionPreview));
  assert.equal(decisionPreview.personaOwnerId, FISH_A);
  const decision = await f.continuity.applyGrowthDecision({
    previewId: decisionPreview.previewId, confirmationToken: decisionPreview.confirmationToken, confirm: true,
  });
  assert.equal(decision.ok, true, JSON.stringify(decision));
  const viewAAfter = await f.continuity.view(scopeOf(f, SESSION_A));
  assert.equal(viewAAfter.baselines[0].items.find((entry) => entry.id === targetA.id).current.text, 'MARK_GROW_A_PROPOSAL');
  const viewBAfter = await f.continuity.view(scopeOf(f, SESSION_B));
  assert.equal(viewBAfter.growthCandidates.length, 0);
  assert.equal(viewBAfter.baselines[0].items.find((entry) => entry.id === targetB.id).current.text, targetB.current.text);
  assert.doesNotMatch(JSON.stringify(viewBAfter), /MARK_GROW_A/);

  const markA = await f.continuity.proposeMark({
    ...scopeOf(f, SESSION_A), recordId: targetA.id, label: 'MARK_GROW_A_MARK', actor: 'user',
  });
  assert.equal(markA.ok, true, JSON.stringify(markA));
  const markB = await f.continuity.proposeMark({
    ...scopeOf(f, SESSION_B), recordId: targetB.id, label: 'MARK_GROW_B_MARK', actor: 'user',
  });
  assert.equal(markB.ok, true, JSON.stringify(markB));
  const markCross = await f.continuity.decideMark({
    ...scopeOf(f, SESSION_B), markId: markA.mark.id, decision: 'confirm', actor: 'user', confirm: true,
  });
  assert.equal(markCross.ok, false);
  assert.equal(markCross.code, 'mark-not-found');
  const markConfirmedA = await f.continuity.decideMark({
    ...scopeOf(f, SESSION_A), markId: markA.mark.id, decision: 'confirm', actor: 'user', confirm: true,
  });
  assert.equal(markConfirmedA.ok, true, JSON.stringify(markConfirmedA));

  const comparisonA = await f.continuity.runComparison({
    ...scopeOf(f, SESSION_A), baselineId: baselineA.baselineId, mode: 'synthetic',
    scenario: { id: 'r1-owner-a', prompt: '只用甲的记录说明归属。' }, sampleCount: 1,
  });
  assert.equal(comparisonA.ok, true, JSON.stringify(comparisonA));
  assert.equal(comparisonA.report.personaOwnerId, FISH_A);
  assert.doesNotMatch(JSON.stringify(comparisonA.report), /MARK_GROW_B/);
  const comparisonB = await f.continuity.runComparison({
    ...scopeOf(f, SESSION_B), baselineId: baselineB.baselineId, mode: 'synthetic',
    scenario: { id: 'r1-owner-b', prompt: '只用乙的记录说明归属。' }, sampleCount: 1,
  });
  assert.equal(comparisonB.ok, true, JSON.stringify(comparisonB));
  const viewWithReportsA = await f.continuity.view(scopeOf(f, SESSION_A));
  const viewWithReportsB = await f.continuity.view(scopeOf(f, SESSION_B));
  assert.equal(viewWithReportsA.comparisons.length, 1);
  assert.equal(viewWithReportsA.comparisons[0].id, comparisonA.reportId);
  assert.equal(viewWithReportsB.comparisons.length, 1);
  assert.equal(viewWithReportsB.comparisons[0].id, comparisonB.reportId);
  assert.doesNotMatch(JSON.stringify(viewWithReportsA), /MARK_GROW_B/);
  assert.equal(viewWithReportsA.marks.length, 1);
  assert.equal(viewWithReportsA.marks[0].label, 'MARK_GROW_A_MARK');
});

test('PA419 R1-01: an owned snapshot import is bound to the same fish; another fish and a tampered owner cannot import it', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_IMPORT_A');
  await seedFish(f, FISH_B, 'MARK_IMPORT_B');
  const baselineA = await createBaseline(f, SESSION_A, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_IMPORT_A_MANUAL')],
  });
  const snapshotA = await createSnapshot(f, SESSION_A, baselineA.baselineId);
  const exported = await f.continuity.exportProfile({ ...scopeOf(f, SESSION_A), snapshotId: snapshotA.snapshot.snapshotId });
  assert.equal(exported.ok, true, JSON.stringify(exported));

  const importForB = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_B), document: exported.document });
  assert.equal(importForB.ok, false);
  assert.equal(importForB.code, 'snapshot-owner-mismatch');
  assert.equal(JSON.stringify(importForB).includes('MARK_IMPORT_A'), false);

  // snapshot.personaOwnerId is not covered by the core digest, but entries and
  // carried items are: changing only the top-level owner still cannot retarget it.
  const retargeted = JSON.parse(exported.json);
  retargeted.snapshot.personaOwnerId = FISH_B;
  assert.equal(verifyContinuitySnapshotIntegrity(continuitySnapshotFromDocument(retargeted)), true);
  const importRetargeted = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_B), document: retargeted });
  assert.equal(importRetargeted.ok, false);
  assert.equal(importRetargeted.code, 'snapshot-entry-owner-mismatch');

  const importForA = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_A), document: exported.document });
  assert.equal(importForA.ok, true, JSON.stringify(importForA));
  assert.equal(importForA.personaOwnerId, FISH_A);
  assert.equal(importForA.snapshot.personaOwnerId, FISH_A);
  const imported = await f.continuity.applyImportSnapshot({
    previewId: importForA.previewId, confirmationToken: importForA.confirmationToken, confirm: true, acknowledgeUnverified: true,
  });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.equal(imported.snapshot.personaOwnerId, FISH_A);
  assert.equal(imported.snapshot.imported, true);

  const importedForB = await f.continuity.previewApply({ ...scopeOf(f, SESSION_B), snapshotId: imported.snapshotId, authorizeApply: true });
  assert.equal(importedForB.ok, false);
  assert.equal(importedForB.code, 'snapshot-owner-mismatch');
  const importedForA = await f.continuity.previewApply({
    ...scopeOf(f, SESSION_A), snapshotId: imported.snapshotId, authorizeApply: true,
    acknowledgeUnverifiedItemIds: importForA.unverifiedItemIds,
  });
  assert.equal(importedForA.ok, true, JSON.stringify(importedForA));
  assert.equal(importedForA.personaOwnerId, FISH_A);
  assert.doesNotMatch(JSON.stringify(importedForA), /MARK_IMPORT_B/);

  // Import preview is invalidated by a rebind as well.
  const rebindPreview = await f.continuity.previewImportSnapshot({ ...scopeOf(f, SESSION_A), document: exported.document });
  assert.equal(rebindPreview.ok, true, JSON.stringify(rebindPreview));
  const snapshotsBeforeRebind = (await f.continuity.view(scopeOf(f, SESSION_A2))).snapshots.length;
  f.bindings.bind(SESSION_A, FISH_B);
  const rebindApply = await f.continuity.applyImportSnapshot({
    previewId: rebindPreview.previewId, confirmationToken: rebindPreview.confirmationToken, confirm: true, acknowledgeUnverified: true,
  });
  assert.equal(rebindApply.ok, false);
  assert.equal(rebindApply.code, 'persona-owner-changed');
  assert.equal((await f.continuity.view(scopeOf(f, SESSION_A2))).snapshots.length, snapshotsBeforeRebind, 'no snapshot was added by the rejected import');
  f.bindings.bind(SESSION_A, FISH_A);
});

test('PA419 R1-01: A rollback leaves B unchanged and preserves later independent revisions, locks, deletes and revocations', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_RB_A');
  await seedFish(f, FISH_B, 'MARK_RB_B');

  const bBaseline = await createBaseline(f, SESSION_B, {
    sourceGroups: ['I', 'H'], manualItems: [item('MARK_RB_B_MANUAL')],
  });
  await createSnapshot(f, SESSION_B, bBaseline.baselineId);
  await f.continuity.proposeMark({
    ...scopeOf(f, SESSION_B), recordId: bBaseline.baseline.items[0].id, label: 'MARK_RB_B_MARK', actor: 'user',
  });
  const bSummaryBefore = cleanSummary(await f.continuity.summary(scopeOf(f, SESSION_B)));
  const bViewBefore = cleanView(await f.continuity.view(scopeOf(f, SESSION_B)));
  const bPersonaBefore = personaData(await f.persona.view(FISH_B));
  const bHBefore = hData(f.h, FISH_B);

  const baselineA = await createBaseline(f, SESSION_A, {
    manualItems: [
      item('ROLLBACK_A_SOURCE_LOCKED', 'persona', 'rb-source-locked'),
      item('ROLLBACK_A_SOURCE_REMOVED', 'persona', 'rb-source-removed'),
      item('ROLLBACK_A_PREF', 'preference', 'rb-pref'),
      item('ROLLBACK_A_H_CHANGED', 'experience', 'rb-h-changed'),
      item('ROLLBACK_A_H_LOCKED', 'experience', 'rb-h-locked'),
      item('ROLLBACK_A_H_DELETED', 'experience', 'rb-h-deleted'),
      item('ROLLBACK_A_H_REMOVED', 'experience', 'rb-h-removed'),
    ],
  });
  const snapshotA = await createSnapshot(f, SESSION_A, baselineA.baselineId);
  const preview = await previewApply(f, SESSION_A, snapshotA.snapshot.snapshotId);
  assert.equal(preview.readyToApply, true, JSON.stringify(preview));
  assert.doesNotMatch(JSON.stringify(preview), /MARK_RB_B/);
  const applied = await applyAdaptation(f, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.effects.length, 7);
  const adaptationId = applied.adaptationId;

  const aPersonaAfterApply = await f.persona.view(FISH_A);
  const sourceLocked = aPersonaAfterApply.sources.find((entry) => entry.text === 'ROLLBACK_A_SOURCE_LOCKED');
  const sourceRemoved = aPersonaAfterApply.sources.find((entry) => entry.text === 'ROLLBACK_A_SOURCE_REMOVED');
  const createdPref = aPersonaAfterApply.preferences.find((entry) => entry.text === 'ROLLBACK_A_PREF');
  assert.ok(sourceLocked && sourceRemoved && createdPref);
  const changedRow = f.h.rowByContent(FISH_A, 'ROLLBACK_A_H_CHANGED');
  const lockedRow = f.h.rowByContent(FISH_A, 'ROLLBACK_A_H_LOCKED');
  const deletedRow = f.h.rowByContent(FISH_A, 'ROLLBACK_A_H_DELETED');
  assert.ok(changedRow && lockedRow && deletedRow);

  // Later independent changes by the same fish after the adaptation.
  await addPersona(f.persona, FISH_A, { sourceId: sourceLocked.id, locked: true }, 'source-lock');
  await addPersona(f.persona, FISH_A, { sourceId: sourceRemoved.id }, 'source-remove');
  f.h.correct({ workspaceId: WS, ownerId: FISH_A }, changedRow.id, { content: 'ROLLBACK_A_H_CHANGED_LATER' });
  f.h.setLocked({ workspaceId: WS, ownerId: FISH_A }, lockedRow.id, true);
  const deleted = f.h.deleteMemory({ workspaceId: WS, ownerId: FISH_A }, deletedRow.id, { confirm: true });
  assert.equal(deleted.ok, true);
  await addPersona(f.persona, FISH_A, { text: 'ROLLBACK_A_LATER_INDEPENDENT_PREF', scope: 'global' }, 'preference-add');
  f.h.grant(FISH_A, 'memory-write');
  f.h.grant(FISH_B, 'memory-write');
  f.h.revokeGrant(FISH_A, 'memory-write');

  const rollbackPreview = await f.continuity.previewRollback({ ...scopeOf(f, SESSION_A), adaptationId });
  assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
  assert.equal(rollbackPreview.preservedCount, 3, JSON.stringify(rollbackPreview.preserved));
  const preservedReasons = rollbackPreview.preserved.map((entry) => entry.reason).sort();
  assert.deepEqual(preservedReasons, ['memory-changed-since-apply', 'memory-changed-since-apply', 'source-changed-since-apply']);
  assert.equal(rollbackPreview.actions.some((entry) => entry.action === 'already-absent' && entry.itemId === deletedRow.id), false, 'deleted rows are tracked by effect id, not content');

  const rollback = await f.continuity.applyRollback({
    previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true,
  });
  assert.equal(rollback.ok, true, JSON.stringify(rollback));
  assert.equal(rollback.status, 'partially-rolled-back');
  assert.equal(rollback.preserved.length, 3);
  assert.equal(rollback.events.some((entry) => entry.outcome === 'already-absent'), true, 'independently deleted rows are not resurrected');

  const aAfter = await f.persona.view(FISH_A);
  assert.equal(aAfter.sources.some((entry) => entry.id === sourceLocked.id && entry.locked === true), true, 'later lock is preserved');
  assert.equal(aAfter.sources.some((entry) => entry.text === 'ROLLBACK_A_SOURCE_REMOVED'), false, 'independently removed source is not restored');
  assert.equal(aAfter.preferences.some((entry) => entry.text === 'ROLLBACK_A_PREF'), false, 'untouched adaptation preference is rolled back');
  assert.equal(aAfter.preferences.some((entry) => entry.text === 'ROLLBACK_A_LATER_INDEPENDENT_PREF'), true, 'later independent preference is preserved');
  assert.equal(f.h.row(changedRow.id)?.content, 'ROLLBACK_A_H_CHANGED_LATER', 'later H revision is preserved');
  assert.equal(f.h.row(lockedRow.id)?.locked, true, 'later H lock is preserved');
  assert.equal(f.h.row(deletedRow.id), null, 'independently deleted H memory stays deleted');
  assert.equal(f.h.rowByContent(FISH_A, 'ROLLBACK_A_H_REMOVED'), null, 'untouched adaptation H memory is rolled back');
  assert.equal(f.h.hasGrant(FISH_A, 'memory-write'), false, 'a revoked grant is not restored by rollback');
  assert.equal(f.h.hasGrant(FISH_B, 'memory-write'), true, 'another fish grant is untouched');

  const bSummaryAfter = cleanSummary(await f.continuity.summary(scopeOf(f, SESSION_B)));
  const bViewAfter = cleanView(await f.continuity.view(scopeOf(f, SESSION_B)));
  assert.deepEqual(bSummaryAfter, bSummaryBefore, 'rollback leaves B summary unchanged');
  assert.deepEqual(bViewAfter, bViewBefore, 'rollback leaves B records unchanged');
  assert.equal(personaData(await f.persona.view(FISH_B)), bPersonaBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);
});

test('PA419 R1-01: an interrupted adaptation stops on rebind and never resumes under the old binding generation', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_RESUME_A');
  await seedFish(f, FISH_B, 'MARK_RESUME_B');
  const baselineA = await createBaseline(f, SESSION_A, {
    manualItems: [item('RESUME_A_FIRST'), item('RESUME_A_SECOND'), item('RESUME_A_THIRD')],
  });
  const snapshotA = await createSnapshot(f, SESSION_A, baselineA.baselineId);
  const preview = await previewApply(f, SESSION_A, snapshotA.snapshot.snapshotId);
  assert.equal(preview.readyToApply, true, JSON.stringify(preview));
  let fired = false;
  f.faults.throwBeforeEffect = (index) => {
    if (!fired && index === 1) { fired = true; throw new Error('synthetic interruption'); }
  };
  const interrupted = await applyAdaptation(f, preview);
  assert.equal(interrupted.ok, false);
  assert.equal(interrupted.code, 'apply-interrupted');
  assert.equal(interrupted.adaptationId !== undefined, true);
  const adaptationId = interrupted.adaptationId;
  const aPartial = personaData(await f.persona.view(FISH_A));
  const bBefore = personaData(await f.persona.view(FISH_B));
  const aHBefore = hData(f.h, FISH_A);
  const bHBefore = hData(f.h, FISH_B);
  assert.equal((await f.persona.view(FISH_A)).sources.some((entry) => entry.text === 'RESUME_A_SECOND'), false);

  f.bindings.bind(SESSION_A, FISH_B);
  const resumeToB = await f.continuity.resumeAdaptation({ adaptationId, confirm: true, workspaceId: WS });
  assert.equal(resumeToB.ok, false);
  assert.equal(resumeToB.code, 'persona-owner-changed');
  assert.equal(personaData(await f.persona.view(FISH_A)), aPartial);
  assert.equal(personaData(await f.persona.view(FISH_B)), bBefore);
  assert.equal(hData(f.h, FISH_A), aHBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);

  f.bindings.bind(SESSION_A, FISH_A);
  const resumeBack = await f.continuity.resumeAdaptation({ adaptationId, confirm: true, workspaceId: WS });
  assert.equal(resumeBack.ok, false);
  assert.equal(resumeBack.code, 'binding-changed');
  assert.equal(personaData(await f.persona.view(FISH_A)), aPartial);
  assert.equal(personaData(await f.persona.view(FISH_B)), bBefore);
  assert.equal(hData(f.h, FISH_A), aHBefore);
  assert.equal(hData(f.h, FISH_B), bHBefore);

  const rollbackPreview = await f.continuity.previewRollback({ ...scopeOf(f, SESSION_A), adaptationId });
  assert.equal(rollbackPreview.ok, false);
  assert.equal(rollbackPreview.code, 'binding-changed', 'the interrupted adaptation still carries its old binding generation');
  assert.equal(personaData(await f.persona.view(FISH_A)), aPartial);
  assert.equal(personaData(await f.persona.view(FISH_B)), bBefore);
});

test('PA419 R1-01: an H target that cannot prove fish ownership never leaves an unowned confirmation behind', async (t) => {
  const f = await fixture(t);
  await seedFish(f, FISH_A, 'MARK_HOWNER_A');
  await seedFish(f, FISH_B, 'MARK_HOWNER_B');
  const baseline = await createBaseline(f, SESSION_A, {
    manualItems: [item('HOWNER_A_EXPERIENCE', 'experience', 'howner-exp')],
  });
  const snapshot = await createSnapshot(f, SESSION_A, baseline.baselineId);
  const preview = await previewApply(f, SESSION_A, snapshot.snapshot.snapshotId);
  assert.equal(preview.readyToApply, true, JSON.stringify(preview));
  assert.equal(preview.effects.length, 1);
  const bHBefore = hData(f.h, FISH_B);

  // Simulate an H service that ignores the continuity owner scope on writes:
  // the row exists but has no ownership row for the target fish.
  f.h.flags.ownershipVisible = false;
  const failed = await applyAdaptation(f, preview);
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'apply-interrupted');
  assert.equal(failed.error, 'h-memory-owner-assignment-failed');
  assert.equal(f.h.rowsFor(FISH_A).some((row) => row.content === 'HOWNER_A_EXPERIENCE'), false, 'the unowned candidate was removed');
  assert.equal(hData(f.h, FISH_B), bHBefore);
  const aAfterFailure = await f.persona.view(FISH_A);
  assert.equal(aAfterFailure.sources.some((entry) => entry.text === 'HOWNER_A_EXPERIENCE'), false, 'H failure never becomes a confirmed I write');

  f.h.flags.ownershipVisible = true;
  // The discarded candidate leaves no unowned active/candidate row behind; a
  // fresh preview can write the content once H can attribute the fish.
  const secondBaseline = await createBaseline(f, SESSION_A, {
    manualItems: [item('HOWNER_A_SECOND', 'experience', 'howner-second')],
  });
  const secondSnapshot = await createSnapshot(f, SESSION_A, secondBaseline.baselineId);
  const secondPreview = await previewApply(f, SESSION_A, secondSnapshot.snapshot.snapshotId);
  const secondApplied = await applyAdaptation(f, secondPreview);
  assert.equal(secondApplied.ok, true, JSON.stringify(secondApplied));
  assert.equal(secondApplied.status, 'applied');
  const created = f.h.rowsFor(FISH_A).find((row) => row.content === 'HOWNER_A_SECOND');
  assert.ok(created, 'the H memory is written once H can attribute it');
  assert.equal(created.ownerId, FISH_A);
  assert.equal(created.status, 'active');
  assert.equal(hData(f.h, FISH_B), bHBefore);
});

test('PA419 R1-01: snapshot module references are only previewed when the source names the verified fish', async (t) => {
  const referenceScopes = [];
  const f = await fixture(t, {
    readReferences: async (scope) => {
      referenceScopes.push({ ...scope });
      return {
        ok: true,
        items: [
          { module: 'F', id: 'f-own', label: 'OWN_REF', ownerId: FISH_A, available: true, content: 'MARK_REF_OWN' },
          { module: 'F', id: 'f-other', label: 'OTHER_REF', ownerId: FISH_B, available: true, content: 'MARK_REF_OTHER' },
          { module: 'F', id: 'f-legacy', label: 'LEGACY_REF', available: true, content: 'MARK_REF_LEGACY' },
        ],
      };
    },
  });
  await seedFish(f, FISH_A, 'MARK_REF_A');
  await seedFish(f, FISH_B, 'MARK_REF_B');
  const baseline = await createBaseline(f, SESSION_A, { sourceGroups: ['I'] });
  const preview = await previewSnapshot(f, SESSION_A, baseline.baselineId, {
    includeCopies: false, includeModuleReferences: ['F'], copyReferenceIds: ['f-own'],
  });
  assert.equal(referenceScopes.length, 1);
  assert.equal(referenceScopes[0].ownerId, FISH_A, 'the Host reference reader receives the verified ownerId');
  assert.match(JSON.stringify(preview.moduleReferences), /MARK_REF_OWN/);
  assert.doesNotMatch(JSON.stringify(preview.moduleReferences), /MARK_REF_OTHER/);
  assert.doesNotMatch(JSON.stringify(preview.moduleReferences), /MARK_REF_LEGACY/);
  assert.doesNotMatch(JSON.stringify(preview.snapshot), /MARK_REF_OTHER|MARK_REF_LEGACY/);
});
