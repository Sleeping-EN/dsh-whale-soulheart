import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { renderPerspective } from '../src/core/h-memory-perspective.js';
import { createSoulheartHMemory416Tools } from '../src/host/h-memory-416-tools.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-31T10:00:00+08:00');
const EVENT_AT = '2026-12-31T09:00:00+08:00';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-pa420-w3-persp-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

function claim({ actor, target, predicate = '夸', objectText = '好看', occurredAt = EVENT_AT, reported = false, layer, roles, id, certainty = 'confirmed' } = {}) {
  return {
    ...(id ? { id } : {}), predicate, objectText, occurredAt, certainty, reported, ...(layer ? { layer } : {}),
    roles: roles ?? [
      { role: 'actor', personId: actor, resolution: 'resolved' },
      { role: 'target', personId: target, resolution: 'resolved' },
    ],
  };
}

function setupPeople(service) {
  const shengen = service.personAdd(OWNER, { kind: 'user', displayName: '晟恩' });
  const xx = service.personAdd(OWNER, { kind: 'agent', displayName: '小小汐' });
  const xi = service.personAdd(OWNER, { kind: 'other', displayName: '小汐' });
  const hx = service.personAdd(OWNER, { kind: 'other', displayName: '海星' });
  assert.equal(shengen.ok && xx.ok && xi.ok && hx.ok, true);
  return { shengen: shengen.personId, xx: xx.personId, xi: xi.personId, hx: hx.personId };
}

function contextPolicy(service) {
  const set = service.h416.setPolicy(OWNER, {
    contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 8, contextBudgetChars: 4000,
  });
  assert.equal(set.ok, true, JSON.stringify(set));
  const grant = service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['context'], purposes: ['chat'], expiresAt: null });
  assert.equal(grant.ok, true);
  return grant;
}

test('W3 viewer-only exact mode: fish reads 你夸我好看 and owner reads 我夸小小汐好看, verbatim', () => {
  const persons = {
    per_shengen: { id: 'per_shengen', displayName: '晟恩' },
    per_xx: { id: 'per_xx', displayName: '小小汐' },
    per_xi: { id: 'per_xi', displayName: '小汐' },
    per_hx: { id: 'per_hx', displayName: '海星' },
  };
  const rec = {
    content: '晟恩夸小小汐好看',
    persons,
    claims: [claim({ actor: 'per_shengen', target: 'per_xx' })],
    utterances: [],
  };
  const fish = renderPerspective(rec, {
    mode: 'recall', viewerPersonId: 'per_xx', addresseePersonId: 'per_shengen', language: 'zh',
  });
  assert.equal(fish.text, '你夸我好看。');
  const owner = renderPerspective(rec, {
    mode: 'self', viewerPersonId: 'per_shengen', language: 'zh',
    timeZone: 'Asia/Shanghai', nowUtcMs: Date.parse('2026-12-28T10:00:00+08:00'),
  });
  assert.equal(owner.text, '我夸小小汐好看。');
  assert.equal(owner.usedPronouns.length, 1);
  assert.equal(owner.timeWord, null, 'viewer-only mode never adds a relative time word');
  const alias = renderPerspective(rec, { viewerOnly: true, viewerPersonId: 'per_shengen', language: 'zh' });
  assert.equal(alias.text, '我夸小小汐好看。');
  assert.equal(alias.renderedMode, 'self');
  // No viewer: the exact mode refuses to guess and keeps names.
  const anonymous = renderPerspective(rec, { mode: 'self', language: 'zh' });
  assert.equal(anonymous.text, '晟恩夸小小汐好看。');
  assert.equal(anonymous.fallback, 'missing-viewer');
  assert.equal(anonymous.usedPronouns.length, 0);
});

test('W3 reverse praise, third-party reported speech and ambiguous roles keep direction without guessing', () => {
  const persons = {
    per_shengen: { id: 'per_shengen', displayName: '晟恩' },
    per_xx: { id: 'per_xx', displayName: '小小汐' },
    per_xi: { id: 'per_xi', displayName: '小汐' },
    per_hx: { id: 'per_hx', displayName: '海星' },
  };
  const reverse = {
    content: '小小汐夸晟恩好看', persons, utterances: [],
    claims: [claim({ actor: 'per_xx', target: 'per_shengen' })],
  };
  assert.equal(renderPerspective(reverse, { mode: 'self', viewerPersonId: 'per_shengen', language: 'zh' }).text, '小小汐夸我好看。');
  assert.equal(renderPerspective(reverse, { mode: 'self', viewerPersonId: 'per_xx', language: 'zh' }).text, '我夸晟恩好看。');
  assert.equal(renderPerspective(reverse, {
    mode: 'recall', viewerPersonId: 'per_shengen', addresseePersonId: 'per_xx', language: 'zh',
  }).text, '你夸我好看。');

  const reported = {
    content: '海星夸小汐好看（晟恩转述）', persons, utterances: [],
    claims: [claim({ actor: 'per_hx', target: 'per_xi', reported: true, layer: 1 })],
  };
  const reportedView = renderPerspective(reported, { mode: 'self', viewerPersonId: 'per_shengen', language: 'zh' });
  assert.equal(reportedView.text, '转述：海星夸小汐好看。');
  assert.equal(reportedView.usedPronouns.length, 0);
  assert.equal(/我|你/.test(reportedView.text), false);

  const ambiguous = {
    content: '某人夸小小汐好看', persons, utterances: [],
    claims: [claim({ roles: [
      { role: 'actor', surfaceText: '他', resolution: 'ambiguous' },
      { role: 'target', personId: 'per_xx', resolution: 'resolved' },
    ] })],
  };
  const ambiguousView = renderPerspective(ambiguous, {
    mode: 'recall', viewerPersonId: 'per_xx', addresseePersonId: 'per_shengen', language: 'zh',
  });
  assert.equal(ambiguousView.text, '某人（身份待确认）夸小小汐好看。');
  assert.equal(ambiguousView.fallback, 'ambiguous-role');
  assert.equal(ambiguousView.needsIdentityConfirmation, true);
  assert.equal(ambiguousView.notice, '主体待确认');

  const legacy = { content: '他夸我好看', persons, claims: [], utterances: [] };
  const legacyView = renderPerspective(legacy, { mode: 'self', viewerPersonId: 'per_shengen', language: 'zh' });
  assert.equal(legacyView.text, '他夸我好看');
  assert.equal(legacyView.refused, true);
  assert.equal(legacyView.notice, '主体待确认');
});

test('W3 H 4.16 auto context renders from structured claims with workspace identity bindings', () => {
  const root = mkroot('context');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setupPeople(service);
    assert.equal(service.identityBind(OWNER, { role: 'owner', personId: ids.shengen }).ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: ids.xx }).ok, true);
    contextPolicy(service);
    const created = service.addCandidate(OWNER, {
      content: '晟恩夸小小汐好看', audience: ['owner', 'session:session-s-a'],
      utterance: { quotePolicy: 'reference-only', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
    const h = service.h416;
    const assembly = h.contextForSession('session-s-a', '好看');
    assert.equal(assembly.ok, true);
    assert.equal(assembly.items.length, 1, JSON.stringify(assembly));
    assert.equal(assembly.items[0].identityStatus, 'resolved');
    assert.equal(assembly.items[0].perspectiveMode, 'recall');
    assert.equal(assembly.text.includes('你夸我好看。'), true, assembly.text);
    assert.equal(assembly.text.includes('视角已确认'), true);
    assert.equal(assembly.text.includes('晟恩夸小小汐好看'), false);
    const owner = service.render(OWNER, {
      memoryId: created.memoryId, mode: 'self', viewerPersonId: ids.shengen, language: 'zh',
    });
    assert.equal(owner.text, '我夸小小汐好看。');

    // Missing binding: keep the stored text verbatim and mark it unconfirmed.
    assert.equal(service.identityUnbind(OWNER, { role: 'agent' }).ok, true);
    const unbound = h.contextForSession('session-s-a', '好看');
    assert.equal(unbound.items.length, 1);
    assert.equal(unbound.items[0].identityStatus, 'unresolved');
    assert.equal(unbound.items[0].perspectiveMode, 'original');
    assert.equal(unbound.text.includes('晟恩夸小小汐好看'), true);
    assert.equal(unbound.text.includes('主体待确认'), true);
    assert.equal(unbound.text.includes('你夸我好看'), false);
    // Re-binding is read on the next assembly (no cached perspective).
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: ids.xx }).ok, true);
    const rebound = h.contextForSession('session-s-a', '好看');
    assert.equal(rebound.text.includes('你夸我好看。'), true);
    assert.equal(rebound.text.includes('主体待确认'), false);
  } finally { cleanup(service, root); }
});

test('W3 H 4.16 auto context keeps legacy, ambiguous and reported text safe', () => {
  const root = mkroot('context-safe');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setupPeople(service);
    assert.equal(service.identityBind(OWNER, { role: 'owner', personId: ids.shengen }).ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: ids.xx }).ok, true);
    contextPolicy(service);
    const h = service.h416;
    const legacy = service.addCandidate(OWNER, { content: '他夸我好看 旧资料无结构', audience: ['owner', 'session:session-s-a'] });
    assert.equal(service.confirm(OWNER, legacy.memoryId).ok, true);
    const legacyContext = h.contextForSession('session-s-a', '旧资料无结构');
    assert.equal(legacyContext.items.length, 1);
    assert.equal(legacyContext.items[0].perspectiveMode, 'original');
    assert.equal(legacyContext.items[0].identityStatus, 'unresolved');
    assert.equal(legacyContext.items[0].perspectiveNotice, '主体待确认');
    assert.equal(legacyContext.text.includes('他夸我好看 旧资料无结构'), true);
    assert.equal(legacyContext.text.includes('主体待确认'), true);
    assert.equal(legacyContext.text.includes('你夸我'), false);
    assert.equal(legacyContext.text.includes('我夸你'), false);

    const ambiguous = service.addCandidate(OWNER, {
      content: '某人夸小小汐好看 代词不清', audience: ['owner', 'session:session-s-a'],
      claims: [claim({ roles: [
        { role: 'actor', surfaceText: '他', resolution: 'ambiguous' },
        { role: 'target', personId: ids.xx, resolution: 'resolved' },
      ] })],
    });
    assert.equal(service.confirm(OWNER, ambiguous.memoryId).ok, true);
    const ambiguousContext = h.contextForSession('session-s-a', '代词不清');
    assert.equal(ambiguousContext.items.length, 1);
    assert.equal(ambiguousContext.items[0].perspectiveMode, 'original');
    assert.equal(ambiguousContext.text.includes('某人夸小小汐好看 代词不清'), true);
    assert.equal(ambiguousContext.text.includes('主体待确认'), true);
    assert.equal(ambiguousContext.text.includes('你夸'), false);

    const reported = service.addCandidate(OWNER, {
      content: '海星夸小汐好看（晟恩转述）', audience: ['owner', 'session:session-s-a'],
      claims: [claim({ actor: ids.hx, target: ids.xi, reported: true, layer: 1 })],
    });
    assert.equal(service.confirm(OWNER, reported.memoryId).ok, true);
    const reportedContext = h.contextForSession('session-s-a', '转述');
    assert.equal(reportedContext.items.length, 1);
    assert.equal(reportedContext.items[0].perspectiveMode, 'recall');
    assert.equal(reportedContext.text.includes('转述：海星夸小汐好看。'), true);
    const body = reportedContext.text.split('\n').filter((line) => line.includes('转述：')).join('\n');
    assert.equal(/我|你/.test(body), false, 'reported speech never folds into viewer pronouns');
  } finally { cleanup(service, root); }
});

test('W3 proposeCandidate and the propose tool accept structured claims/utterance without creating people or guessing roles', async () => {
  const root = mkroot('propose');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setupPeople(service);
    assert.equal(service.identityBind(OWNER, { role: 'owner', personId: ids.shengen }).ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: ids.xx }).ok, true);
    contextPolicy(service);
    const h = service.h416;
    h.setPolicy(OWNER, { discoveryEnabled: true, autoMemoryEnabled: true, allowedSources: ['conversation'] });
    assert.equal(service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['write'], purposes: ['learn'], expiresAt: null }).ok, true);
    const tools = createSoulheartHMemory416Tools({
      hMemory: service, moodWorkspaces: { forSession: async () => ({ id: 'ws-a' }) },
    });
    const propose = tools.definitions.find((definition) => definition.name === 'soulheart_h_memory_propose');
    assert.equal(propose.parameters.properties.claims.type, 'array');
    assert.equal(propose.parameters.properties.utterance.type, 'object');
    const exec = { agent: { session: { id: 'session-s-a' } } };
    const personCountBefore = service.persons(OWNER).items.length;
    const proposed = await propose.execute({
      content: '晟恩夸小小汐好看（工具候选）', evidenceText: '你今天真好看', purpose: 'learn',
      sourceRef: 'turn:7',
      utterance: { quotePolicy: 'reference-only', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    }, exec);
    assert.equal(proposed.ok, true, JSON.stringify(proposed));
    assert.equal(proposed.status, 'candidate');
    assert.equal(proposed.structuredApplied, true);
    const detail = service.detail(OWNER, proposed.memoryId);
    assert.equal(detail.structured.identityStatus, 'resolved');
    assert.equal(detail.structured.claims.length, 1);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'actor').personId, ids.shengen);
    assert.equal(detail.structured.claims[0].roles.find((role) => role.role === 'target').personId, ids.xx);
    assert.equal(detail.structured.utterances.length, 1);
    assert.equal(detail.structured.utterances[0].quotePolicy, 'reference-only');
    assert.equal(service.persons(OWNER).items.length, personCountBefore, 'structured proposal never creates a person');
    assert.equal(service.search(OWNER, { query: '工具候选' }).items.length, 0, 'candidate is not searchable');
    assert.equal(h.contextForSession('session-s-a', '工具候选').items.length, 0, 'candidate is not injected');
    assert.equal(service.confirm(OWNER, proposed.memoryId).ok, true);
    assert.equal(service.search(OWNER, { query: '工具候选' }).items.length, 1);
    // Autonomous proposals start owner-only; the owner explicitly shares this
    // one with the session before the fish may receive it as context.
    const share = service.correctPreview(OWNER, proposed.memoryId, { audience: ['owner', 'session:session-s-a'] });
    assert.equal(share.ok, true, JSON.stringify(share));
    assert.equal(share.structured.claimsCleared, false);
    assert.equal(service.correctApply(OWNER, {
      previewId: share.previewId, confirmationToken: share.confirmationToken, confirm: true,
    }).ok, true);
    const context = h.contextForSession('session-s-a', '工具候选');
    assert.equal(context.items.length, 1);
    assert.equal(context.text.includes('你夸我好看。'), true, context.text);

    // Unknown person ids are rejected; names are never auto-created or bound.
    const unknownPerson = h.proposeCandidate(OWNER, {
      actor: 'agent:session-s-a', purpose: 'learn', content: '合成未知人物候选', evidenceText: '合成证据',
      claims: [claim({ actor: 'per_does_not_exist', target: ids.xx })],
    });
    assert.equal(unknownPerson.code, 'invalid-person');
    assert.equal(service.persons(OWNER).items.length, personCountBefore);

    // An unresolved surface name is stored as an unknown role, not guessed.
    const unresolved = h.proposeCandidate(OWNER, {
      actor: 'agent:session-s-a', purpose: 'learn', content: '某人夸小小汐好看（未知身份候选）', evidenceText: '合成证据',
      claims: [claim({ roles: [
        { role: 'actor', surfaceText: '小林', resolution: 'unknown' },
        { role: 'target', personId: ids.xx, resolution: 'resolved' },
      ] })],
    });
    assert.equal(unresolved.ok, true, JSON.stringify(unresolved));
    const unresolvedDetail = service.detail(OWNER, unresolved.memoryId);
    assert.equal(unresolvedDetail.structured.identityStatus, 'partial');
    assert.equal(unresolvedDetail.structured.claims[0].roles.find((role) => role.role === 'actor').resolution, 'unknown');
    assert.equal(service.persons(OWNER).items.some((person) => person.displayName === '小林'), false);
  } finally { cleanup(service, root); }
});

test('W3 content-only correction warns, clears old claims on confirm and keeps the old version in history', () => {
  const root = mkroot('correct');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const ids = setupPeople(service);
    assert.equal(service.identityBind(OWNER, { role: 'owner', personId: ids.shengen }).ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: ids.xx }).ok, true);
    contextPolicy(service);
    const h = service.h416;
    const created = service.addCandidate(OWNER, {
      content: '晟恩夸小小汐好看', audience: ['owner', 'session:session-s-a'],
      utterance: { quotePolicy: 'reference-only', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim({ actor: ids.shengen, target: ids.xx })],
    });
    assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
    assert.equal(h.contextForSession('session-s-a', '好看').text.includes('你夸我好看。'), true);

    const preview = service.correctPreview(OWNER, created.memoryId, { content: '晟恩夸小汐好看（更正）' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.deepEqual(preview.warnings, ['claims-cleared-by-content-correction']);
    assert.equal(preview.structured.claimsCleared, true);
    assert.equal(preview.structured.beforeClaims, 1);
    assert.equal(preview.structured.afterClaims, 0);
    assert.equal(preview.structured.afterIdentityStatus, 'partial');
    assert.equal(typeof preview.structured.notice, 'string');
    assert.equal(preview.structured.notice.includes('清除'), true);
    assert.equal(preview.before.content, '晟恩夸小小汐好看');
    assert.equal(preview.after.content, '晟恩夸小汐好看（更正）');
    assert.equal(service.store.getStructured(created.memoryId).claims.length, 1, 'preview is read-only');

    const applied = service.correctApply(OWNER, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const detail = service.detail(OWNER, created.memoryId);
    assert.equal(detail.memory.content, '晟恩夸小汐好看（更正）');
    assert.equal(detail.structured.claims.length, 0, 'old direction claims are cleared');
    assert.equal(detail.structured.utterances.length, 1, 'utterance provenance and rank stay');
    assert.equal(detail.structured.identityStatus, 'partial');
    assert.equal(detail.structured.identityStatus === 'resolved', false);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM claim_roles').get().n, 0);

    const history = service.store.getHistory({ memoryId: created.memoryId, actor: 'ws-a' });
    assert.equal(history.ok, true);
    assert.equal(history.versions.length >= 2, true);
    const first = history.versions.find((version) => version.versionNo === 1);
    assert.equal(first.snapshot.structured.claims.length, 1, 'the old version keeps its claims in history');
    const latest = history.versions.at(-1);
    assert.equal((latest.snapshot.structured?.claims ?? []).length, 0);

    // Current recall/context never reuse the old direction.
    const context = h.contextForSession('session-s-a', '更正');
    assert.equal(context.items.length, 1);
    assert.equal(context.items[0].perspectiveMode, 'original');
    assert.equal(context.text.includes('晟恩夸小汐好看（更正）'), true);
    assert.equal(context.text.includes('主体待确认'), true);
    assert.equal(context.text.includes('你夸我好看'), false);
    assert.equal(context.text.includes('晟恩夸小小汐好看'), false);
    assert.equal(service.search(OWNER, { query: '更正' }).items.at(0).memory.content, '晟恩夸小汐好看（更正）');
    const neutral = service.render(OWNER, { memoryId: created.memoryId, mode: 'neutral', language: 'zh' });
    assert.equal(neutral.text, '晟恩夸小汐好看（更正）');

    // Adding a new claim is read on the next assembly without rewriting content.
    const claimAdded = service.claimAdd(OWNER, {
      memoryId: created.memoryId, predicate: '夸', objectText: '好看', occurredAt: EVENT_AT, certainty: 'confirmed',
      roles: [
        { role: 'actor', personId: ids.shengen, resolution: 'resolved' },
        { role: 'target', personId: ids.xx, resolution: 'resolved' },
      ],
    });
    assert.equal(claimAdded.ok, true, JSON.stringify(claimAdded));
    const afterClaim = h.contextForSession('session-s-a', '更正');
    assert.equal(afterClaim.items.length, 1);
    assert.equal(afterClaim.items[0].perspectiveMode, 'recall');
    assert.equal(afterClaim.text.includes('你夸我好看。'), true, afterClaim.text);
    assert.equal(service.store.memoryRow(created.memoryId).content, '晟恩夸小汐好看（更正）');
  } finally { cleanup(service, root); }
});
