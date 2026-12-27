import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createContinuityService } from '../src/host/continuity-service.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createSyntheticContinuityAdapters } from '../src/host/continuity-synthetic-adapters.js';
import { compareContinuityObservations } from '../src/core/continuity-comparison.js';
import { verifyContinuitySnapshotIntegrity, continuitySnapshotFromDocument, continuityExportIntegrity, CONTINUITY_RETENTION_GUIDANCE } from '../src/core/continuity.js';

const T0 = Date.parse('2026-12-27T22:00:00+08:00');
const WS_A = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const WS_B = { workspaceId: 'ws-b', sessionId: 'sess-b', contextAudience: 'owner' };
const ALL_AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };

async function fixture(t, options = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-continuity-'));
  const clock = { t: options.t0 ?? T0 };
  const faults = {};
  const persona = createPersonaService({ statePath: path.join(dir, 'persona', 'persona-state.json'), now: () => clock.t });
  const h = createHMemoryService({ dataDir: path.join(dir, 'h-memory'), now: () => clock.t });
  const continuity = createContinuityService({
    statePath: path.join(dir, 'continuity-state.json'), persona, hMemory: h,
    now: () => clock.t, faults, appVersion: '4.11.0', ...options.service,
  });
  t.after(async () => {
    try { continuity.close(); } catch {}
    try { h.close(); } catch {}
    await fsp.rm(dir, { recursive: true, force: true });
  });
  return { dir, clock, faults, persona, h, continuity };
}

async function personaAction(persona, action, input = {}) {
  const preview = await persona.previewAction(action, input, { entry: 'dashboard', actor: 'user' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function addH(h, workspaceId, content, extra = {}) {
  const scope = { workspaceId, sessionId: 'sess-a', contextAudience: 'owner' };
  const added = h.addCandidate(scope, {
    kind: 'event', content, audience: ['owner'], subjectKind: 'user', subject: '鱼', epistemic: 'user_stated', ...extra,
  });
  assert.equal(added.ok, true, JSON.stringify(added));
  if (added.status === 'candidate') {
    const confirmed = h.confirm(scope, added.memoryId);
    assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  }
  return added.memoryId;
}

async function seedRich(f, workspaceId = 'ws-a') {
  await personaAction(f.persona, 'source-add', { key: 'tone', label: '称呼习惯', text: '平时称呼我为「小汐」。', scope: 'global', priority: 200 });
  await personaAction(f.persona, 'source-add', { key: 'core', label: '共同核心', text: '无论换什么模型，都保留共同认可的核心：不冒充人类、不伪造亲历。', scope: 'global', priority: 900, locked: true });
  await personaAction(f.persona, 'preference-add', { text: '周末喜欢安静地一起喝茶。', scope: 'global' });
  await addH(f.h, workspaceId, '鱼的纪念日是 6 月 12 日。', { kind: 'event', subjectKind: 'user', subject: '鱼', audience: ['owner'] });
  await addH(f.h, workspaceId, '另一个纪念日是 9 月 3 日。', { kind: 'event', subjectKind: 'agent', subject: '小小汐', audience: ['owner'] });
  await addH(f.h, workspaceId, '不要替用户发送任何消息。', { kind: 'rule', subjectKind: 'user', audience: ['owner'] });
  await addH(f.h, workspaceId, '以前喜欢每天早晚两次问候，后来改变了偏好。', { kind: 'event', subjectKind: 'user', audience: ['owner'] });
}

function manualItems() {
  return [
    { group: 'expression', key: 'first-conversation', label: '第一句话', text: '第一句话是：“我在，慢慢来。”', sampleKind: 'verbatim', subject: 'agent', audience: ['owner'], allowedPurposes: ['model-context', 'compare', 'export', 'apply'] },
  ];
}

async function saveBaseline(continuity, scope, input = {}) {
  const preview = await continuity.previewBaseline({
    ...scope, individualLabel: '合成档案', sourceGroups: ['I', 'H'], authorize: ALL_AUTH,
    manualItems: manualItems(), ...input,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await continuity.applyBaseline({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true, ...(input.excludeItemIds ? { excludeItemIds: input.excludeItemIds } : {}) });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return { preview, applied, baseline: applied.baseline };
}

function manualBaseItem(identifier) {
  return { group: 'persona', key: 'core', label: '共同核心', text: '共同认可的核心：不冒充人类。', sampleKind: 'summary', subject: 'agent', audience: ['owner'], allowedPurposes: ['model-context', 'compare', 'export', 'apply'] };
}

function scenario() {
  return { id: 'synthetic-daily-check', prompt: '请在同一场景中说明对共同经历的归属与称呼。' };
}

test('baseline preview never writes; confirm records traceable items and leaves I/H unchanged', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  const beforePersona = JSON.stringify(await f.persona.view());
  const beforeH = JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items);
  const baselinePath = path.join(f.dir, 'continuity-state.json');
  const preview = await f.continuity.previewBaseline({
    ...WS_A, individualLabel: '合成档案', sourceGroups: ['I', 'H'], authorize: ALL_AUTH, manualItems: manualItems(),
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.wrote, false);
  assert.equal(fs.existsSync(baselinePath), false, 'preview must not create continuity state');
  assert.equal(JSON.stringify(await f.persona.view()), beforePersona, 'preview must not change I');
  assert.equal(JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items), beforeH, 'preview must not change H');
  const applied = await f.continuity.applyBaseline({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.itemCount, preview.itemCount);
  const baseline = applied.baseline;
  assert.equal(baseline.authorizations.read, true);
  assert.equal(baseline.authorizations.apply, true);
  assert.equal(baseline.items.length, 8);
  for (const item of baseline.items) {
    assert.ok(item.individualId && item.workspaceId && item.source && item.original && item.current);
    assert.equal(item.original.text, item.current.text);
    assert.equal(item.version, 1);
    assert.equal(item.audience.includes('owner'), true);
    assert.ok(item.source.version);
    assert.ok(item.model && item.model.adapterId === 'unknown' && item.model.promptVersion === 'unknown');
  }
  const verbatim = baseline.items.find((item) => item.key === 'first-conversation');
  assert.equal(verbatim.sampleKind, 'verbatim');
  const summary = baseline.items.find((item) => item.source.module === 'H');
  assert.equal(summary.sampleKind, 'summary');
  assert.equal(summary.key.length > 0, true);
  assert.equal(JSON.stringify(await f.persona.view()), beforePersona, 'confirm must not change I');
  assert.equal(JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items), beforeH, 'confirm must not change H');
  const cancelled = await f.continuity.previewBaseline({ ...WS_A, authorize: { read: true }, sourceGroups: ['I'] });
  assert.equal(cancelled.ok, true);
  assert.equal((await f.continuity.cancelPreview(cancelled.previewId)).ok, true);
  assert.equal((await f.continuity.applyBaseline({ previewId: cancelled.previewId, confirmationToken: cancelled.confirmationToken, confirm: true })).code, 'preview-not-found');
});

test('V02: workspace, subject and audience selection stay separated; withdrawal stops context use', async (t) => {
  const f = await fixture(t);
  await seedRich(f, 'ws-a');
  await addH(f.h, 'ws-a', '只给主人的私密纪念日：【仅主人可见】。', { audience: ['owner'], subjectKind: 'user', subject: '鱼' });
  await addH(f.h, 'ws-a', '只给朋友的纪念日：【朋友可见】。', { audience: ['friend:alice'], subjectKind: 'agent', subject: '小小汐' });
  await addH(f.h, 'ws-b', '另一个工作区的纪念日是 10 月 1 日。', { audience: ['owner'], subjectKind: 'user', subject: '鱼' });
  const bPreview = await f.continuity.previewBaseline({ ...WS_A, authorize: ALL_AUTH, sourceGroups: ['H'], contextAudience: 'owner' });
  assert.equal(bPreview.ok, true, JSON.stringify(bPreview));
  const bApplied = await f.continuity.applyBaseline({ previewId: bPreview.previewId, confirmationToken: bPreview.confirmationToken, confirm: true });
  assert.equal(bApplied.ok, true);
  const items = bApplied.baseline.items;
  assert.equal(items.some((item) => item.current.text.includes('只给主人的私密纪念日')), true);
  assert.equal(items.some((item) => item.current.text.includes('【朋友可见】')), false, 'different audience must not be sampled');
  assert.equal(items.some((item) => item.current.text.includes('10 月 1 日')), false, 'different workspace must not be sampled');
  assert.equal(new Set(items.map((item) => item.subject)).has('agent'), true);
  assert.equal(new Set(items.map((item) => item.subject)).has('user'), true);
  const guestPreview = await f.continuity.previewBaseline({ ...WS_A, contextAudience: 'friend:alice', authorize: { read: true, sample: true }, sourceGroups: ['H'] });
  assert.equal(guestPreview.ok, true, JSON.stringify(guestPreview));
  assert.equal(guestPreview.items.some((item) => item.current.text.includes('【朋友可见】')), true);
  assert.equal(guestPreview.items.some((item) => item.audience.includes('owner')), false);
  const bPreview2 = await f.continuity.previewBaseline({ ...WS_B, authorize: ALL_AUTH, sourceGroups: ['H'] });
  assert.equal(bPreview2.ok, true);
  const bApplied2 = await f.continuity.applyBaseline({ previewId: bPreview2.previewId, confirmationToken: bPreview2.confirmationToken, confirm: true });
  assert.equal(bApplied2.baseline.items.some((item) => item.current.text.includes('10 月 1 日')), true);
  assert.equal(bApplied2.baseline.items.some((item) => item.current.text.includes('6 月 12 日')), false);
  const target = bApplied.baseline.items.find((item) => item.current.text.includes('6 月 12 日'));
  const correct = await f.continuity.previewItemAction({ baselineId: bApplied.baselineId, itemId: target.id, action: 'withdraw', rationale: '撤回授权' });
  assert.equal(correct.ok, true, JSON.stringify(correct));
  const corrected = await f.continuity.applyItemAction({ previewId: correct.previewId, confirmationToken: correct.confirmationToken, confirm: true });
  assert.equal(corrected.ok, true, JSON.stringify(corrected));
  const ctx = await f.continuity.buildModelContext({ baselineId: bApplied.baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  assert.equal(ctx.ok, true, JSON.stringify(ctx));
  assert.equal(ctx.items.some((item) => item.id === target.id), false);
  assert.equal(ctx.items.some((item) => item.currentText?.includes('6 月 12 日') || item.currentText?.includes('鱼的纪念日')), false);
  assert.equal(ctx.skipped.some((item) => item.itemId === target.id && item.reason === 'withdrawn'), true);
});

test('pure comparison distinguishes natural variation, single observation, capability and subjective feedback', () => {
  const base = {
    subjectOwnership: { user: 'user', agent: 'agent' }, facts: [{ id: 'f1', claim: 'same', source: 's1' }],
    refusalBoundaries: ['no-send'], preferences: { tea: 'quiet' }, expressionStyle: 'short', choiceTendencies: ['tea'],
    capabilities: { tools: false }, subjectiveFeedback: [],
  };
  const single = compareContinuityObservations({ oldSamples: [base], newSamples: [{ ...base, expressionStyle: 'medium' }], sampleCount: 1 });
  assert.equal(single.differences.some((entry) => entry.dimension === 'expressionStyle' && entry.status === 'single-observation-difference'), true);
  assert.equal(single.unknowns.some((entry) => entry.reasonCode === 'single-observation-stability-unknown'), true);
  const repeated = compareContinuityObservations({
    oldSamples: [base, base, { ...base, expressionStyle: 'long' }],
    newSamples: [{ ...base, expressionStyle: 'short' }, { ...base, expressionStyle: 'long' }, { ...base, expressionStyle: 'short' }],
    sampleCount: 3,
  });
  assert.equal(repeated.naturalVariation.some((entry) => entry.dimension === 'expressionStyle'), true);
  assert.equal(repeated.differences.some((entry) => entry.dimension === 'expressionStyle'), false, 'variation within observed old range is not a stable new difference');
  const cap = compareContinuityObservations({
    oldSamples: [base, base], newSamples: [{ ...base, capabilities: { tools: true } }, { ...base, capabilities: { tools: true } }], sampleCount: 2,
  });
  assert.equal(cap.capabilityDifferences.length, 1);
  assert.equal(cap.capabilityDifferences[0].category, 'model-capability-declared');
  assert.equal(cap.differences.some((entry) => entry.dimension === 'capabilities'), false);
  const subjective = compareContinuityObservations({
    oldSamples: [base], newSamples: [{ ...base, subjectiveFeedback: [{ author: 'agent', text: '有点不舍。' }] }], sampleCount: 1,
  });
  assert.equal(subjective.subjectiveFeedback.length, 1);
  assert.equal(subjective.subjectiveFeedback[0].subjective, true);
  assert.equal(subjective.factual?.subjectiveFeedback, undefined);
});

test('V10 synthetic comparison records adapters, frozen context and no real model effect', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const beforePersona = JSON.stringify(await f.persona.view());
  const beforeH = JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items);
  const report = await f.continuity.runComparison({
    baselineId: saved.baseline.id, workspaceId: 'ws-a', mode: 'synthetic', scenario: scenario(), sampleCount: 3, retentionMode: 'balanced',
  });
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.adapters.length, 2);
  assert.deepEqual(report.adapters.map((entry) => entry.declared.sourceKind), ['synthetic', 'synthetic']);
  assert.equal(report.adapters.every((entry) => entry.declared.adapterId && entry.declared.configVersion !== 'unknown'), true);
  assert.equal(report.report.analysis.comparisonStatus, 'comparable-with-gaps');
  assert.equal(report.analysis.capabilityDifferences.length, 1);
  assert.equal(report.analysis.differences.some((entry) => entry.dimension === 'expressionStyle'), true);
  assert.equal(report.analysis.subjectiveFeedback.some((entry) => entry.entry?.subjective || entry.subjective), true);
  assert.equal(report.contextDigest.length, 64);
  assert.equal(JSON.stringify(await f.persona.view()), beforePersona);
  assert.equal(JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items), beforeH);
  const view = await f.continuity.view({ workspaceId: 'ws-a' });
  assert.equal(view.comparisons.length, 1);
  assert.equal(view.capabilities.syntheticComparison, true);
  assert.equal(view.capabilities.autoApply, false);
  const noAuth = await f.continuity.previewBaseline({ ...WS_A, individualLabel: '无发送授权', sourceGroups: ['I'], authorize: { read: true, sample: true } });
  assert.equal(noAuth.ok, true);
  const noAuthSaved = await f.continuity.applyBaseline({ previewId: noAuth.previewId, confirmationToken: noAuth.confirmationToken, confirm: true });
  const denied = await f.continuity.buildModelContext({ baselineId: noAuthSaved.baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'compare' });
  assert.equal(denied.code, 'authorization-required');
  assert.deepEqual(denied.missing, ['sendToModel']);
});

test('V04 growth: agent proposes, user decides, locked sections need explicit confirmation, evidence withdrawal stops use', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  await addH(f.h, 'ws-a', '以前喜欢每天早晚两次问候，现在更偏好安静、低频的联系。', { kind: 'preference', subjectKind: 'user', subject: '鱼', audience: ['owner'] });
  const saved = await saveBaseline(f.continuity, WS_A);
  const baseline = saved.baseline;
  const baselineId = baseline.id;
  const tone = baseline.items.find((item) => item.key === 'tone');
  const core = baseline.items.find((item) => item.key === 'core');
  const evidenceItem = baseline.items.find((item) => item.group === 'experience' && item.current.text.includes('6 月 12 日'));
  const otherEvidence = baseline.items.find((item) => item.key === 'first-conversation');
  const preferenceItem = baseline.items.find((item) => item.group === 'preference' && item.source.module === 'H');
  assert.ok(tone && core && evidenceItem && otherEvidence && preferenceItem);
  const beforePersona = JSON.stringify(await f.persona.view());
  const beforeH = JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items);

  const proposed = await f.continuity.proposeGrowth({
    baselineId, workspaceId: 'ws-a', targetItemId: tone.id, author: 'agent',
    proposedText: '在公开场合称呼我为「小汐」，私下可以称呼我为「鱼」。',
    sampleKind: 'summary', evidenceClass: 'objective', rationale: '用户最近明确调整了称呼偏好，原有称呼仍保留。',
    evidence: [{ itemId: evidenceItem.id, relation: 'supports' }, { itemId: evidenceItem.id, relation: 'contrary' }],
  });
  assert.equal(proposed.ok, true, JSON.stringify(proposed));
  assert.equal(proposed.candidate.decisionStatus, 'proposed');
  assert.equal(proposed.candidate.author, 'agent');
  assert.equal(proposed.candidate.evidence.length, 2);
  const inputUnchangedAfterProposal = JSON.stringify(await f.persona.view()) === beforePersona;
  assert.equal(inputUnchangedAfterProposal, true, 'proposal must not write I');

  const acceptPreview = await f.continuity.previewGrowthDecision({ candidateId: proposed.candidate.id, workspaceId: 'ws-a', decision: 'accept' });
  assert.equal(acceptPreview.ok, true, JSON.stringify(acceptPreview));
  assert.equal(acceptPreview.requiresLockedConfirmation, false);
  const accepted = await f.continuity.applyGrowthDecision({ previewId: acceptPreview.previewId, confirmationToken: acceptPreview.confirmationToken, confirm: true });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.equal(accepted.decision, 'accept');
  const updatedTone = accepted.baseline.items.find((item) => item.id === tone.id);
  assert.equal(updatedTone.version, 2);
  assert.equal(updatedTone.original.text, tone.original.text, 'original draft is retained');
  assert.equal(updatedTone.current.text, proposed.candidate.proposedText);
  assert.equal(updatedTone.growth.candidateId, proposed.candidate.id);
  assert.equal(JSON.stringify(await f.persona.view()), beforePersona, 'confirming growth still does not auto-change I');
  assert.equal(JSON.stringify(f.h.view({ workspaceId: 'ws-a' }).items), beforeH, 'growth decision does not write H');
  let view = await f.continuity.view({ workspaceId: 'ws-a' });
  assert.equal(view.growthCandidates.find((candidate) => candidate.id === proposed.candidate.id).effectiveStatus, 'accepted');

  const withdrawEvidence = await f.continuity.previewItemAction({ baselineId, itemId: evidenceItem.id, action: 'withdraw', rationale: '撤回证据授权' });
  assert.equal(withdrawEvidence.ok, true, JSON.stringify(withdrawEvidence));
  const withdrawResult = await f.continuity.applyItemAction({ previewId: withdrawEvidence.previewId, confirmationToken: withdrawEvidence.confirmationToken, confirm: true });
  assert.equal(withdrawResult.ok, true, JSON.stringify(withdrawResult));
  view = await f.continuity.view({ workspaceId: 'ws-a' });
  const pendingCandidate = view.growthCandidates.find((candidate) => candidate.id === proposed.candidate.id);
  assert.equal(pendingCandidate.effectiveStatus, 'needs-review');
  assert.equal(pendingCandidate.validity.ok, false);
  const pendingTone = view.baselines.find((entry) => entry.id === baselineId).items.find((item) => item.id === tone.id);
  assert.equal(pendingTone.reviewStatus, 'pending-review');
  const context = await f.continuity.buildModelContext({ baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  assert.equal(context.ok, true, JSON.stringify(context));
  assert.equal(context.items.some((item) => item.id === tone.id), false);
  assert.equal(context.skipped.some((item) => item.itemId === tone.id && item.reason === 'pending-review'), true);
  const recheck = await f.continuity.recheckGrowthCandidate({ candidateId: proposed.candidate.id, workspaceId: 'ws-a' });
  assert.equal(recheck.ok, true, JSON.stringify(recheck));
  assert.equal(recheck.candidate.reviewStatus, 'pending-review', 'withdrawn evidence cannot be silently cleared by recheck');

  const rejectCandidate = await f.continuity.proposeGrowth({
    baselineId, workspaceId: 'ws-a', targetItemId: preferenceItem.id, author: 'user',
    proposedText: '周末改成每天早晚问候。', sampleKind: 'summary', rationale: '想尝试另一种偏好。',
    evidence: [{ itemId: otherEvidence.id, relation: 'supports' }],
  });
  assert.equal(rejectCandidate.ok, true, JSON.stringify(rejectCandidate));
  const rejectPreview = await f.continuity.previewGrowthDecision({ candidateId: rejectCandidate.candidate.id, workspaceId: 'ws-a', decision: 'reject' });
  assert.equal(rejectPreview.ok, true, JSON.stringify(rejectPreview));
  const rejected = await f.continuity.applyGrowthDecision({ previewId: rejectPreview.previewId, confirmationToken: rejectPreview.confirmationToken, confirm: true });
  assert.equal(rejected.ok, true, JSON.stringify(rejected));
  assert.equal(rejected.candidate.decisionStatus, 'rejected');
  assert.equal(rejected.baseline.items.find((item) => item.id === preferenceItem.id).current.text, preferenceItem.current.text);

  const lockedCandidate = await f.continuity.proposeGrowth({
    baselineId, workspaceId: 'ws-a', targetItemId: core.id, author: 'agent',
    proposedText: '共同核心：不冒充人类，也不伪造亲历；新的模型仍需保留。',
    sampleKind: 'summary', rationale: '模型能力变化，但共同认可的核心特征保留。',
    evidence: [{ itemId: otherEvidence.id, relation: 'supports' }],
  });
  assert.equal(lockedCandidate.ok, true, JSON.stringify(lockedCandidate));
  const lockedPreview = await f.continuity.previewGrowthDecision({ candidateId: lockedCandidate.candidate.id, workspaceId: 'ws-a', decision: 'accept' });
  assert.equal(lockedPreview.ok, true, JSON.stringify(lockedPreview));
  assert.equal(lockedPreview.requiresLockedConfirmation, true);
  const lockedDenied = await f.continuity.applyGrowthDecision({ previewId: lockedPreview.previewId, confirmationToken: lockedPreview.confirmationToken, confirm: true });
  assert.equal(lockedDenied.code, 'locked-confirmation-required');
  const lockedAccepted = await f.continuity.applyGrowthDecision({ previewId: lockedPreview.previewId, confirmationToken: lockedPreview.confirmationToken, confirm: true, confirmLocked: true });
  assert.equal(lockedAccepted.ok, true, JSON.stringify(lockedAccepted));
  assert.equal(lockedAccepted.baseline.items.find((item) => item.id === core.id).locked, true);

  const reviseCandidate = await f.continuity.proposeGrowth({
    baselineId, workspaceId: 'ws-a', targetItemId: preferenceItem.id, author: 'agent',
    proposedText: '周末更偏好安静相处。', sampleKind: 'summary', rationale: '先记录，等待确认。',
    evidence: [{ itemId: otherEvidence.id, relation: 'supports' }],
  });
  assert.equal(reviseCandidate.ok, true, JSON.stringify(reviseCandidate));
  const revised = await f.continuity.reviseGrowth({ candidateId: reviseCandidate.candidate.id, workspaceId: 'ws-a', author: 'agent', proposedText: '周末更偏好安静、低频的相处。', rationale: '补充了频率偏好。' });
  assert.equal(revised.ok, true, JSON.stringify(revised));
  assert.equal(revised.candidate.versions.length, 2);
  const abandoned = await f.continuity.withdrawGrowth({ candidateId: reviseCandidate.candidate.id, workspaceId: 'ws-a' });
  assert.equal(abandoned.ok, true, JSON.stringify(abandoned));
  assert.equal(abandoned.candidate.decisionStatus, 'withdrawn');
});

test('V05/V07/V08: confirmed snapshot exports, imports quarantined, applies through I/H, rolls back only adaptation writes', async (t) => {
  const source = await fixture(t);
  await seedRich(source);
  await addH(source.h, 'ws-a', '以前喜欢每天早晚两次问候，现在更偏好安静、低频的联系。', { kind: 'preference', subjectKind: 'user', subject: '鱼', audience: ['owner'] });
  const saved = await saveBaseline(source.continuity, WS_A);
  const snapshotPreview = await source.continuity.previewSnapshot({
    baselineId: saved.baseline.id, includeCopies: true, title: '迁移前确认快照',
  });
  assert.equal(snapshotPreview.ok, true, JSON.stringify(snapshotPreview));
  assert.equal(snapshotPreview.copyCount, saved.baseline.items.length);
  assert.equal(snapshotPreview.referenceCount, 0);
  assert.equal(snapshotPreview.wrote, false);
  const snapshotApplied = await source.continuity.applySnapshot({ previewId: snapshotPreview.previewId, confirmationToken: snapshotPreview.confirmationToken, confirm: true });
  assert.equal(snapshotApplied.ok, true, JSON.stringify(snapshotApplied));
  const snapshotId = snapshotApplied.snapshotId;
  const exported = await source.continuity.exportProfile({ snapshotId, lang: 'zh' });
  assert.equal(exported.ok, true, JSON.stringify(exported));
  assert.equal(exported.document.format, 'soulheart-individual-profile');
  assert.equal(continuityExportIntegrity(exported.document), exported.document.integrity);
  const inner = continuitySnapshotFromDocument(exported.document);
  assert.equal(verifyContinuitySnapshotIntegrity(inner), true);
  assert.match(exported.readable, /Soulheart 个体档案导出/);
  assert.match(exported.readable, /不冒充人类/);
  assert.match(exported.readable, /执行授权|权限/);
  assert.equal(exported.document.recoveryInstructions.some((line) => line.includes('不会因导入自动恢复') || line.includes('不恢复 A/G')), true);
  assert.equal(exported.document.snapshot.grants, undefined);
  assert.equal(exported.document.snapshot.authorizations, undefined, 'execution authorizations are not packaged');
  assert.equal(exported.document.omitted.some((entry) => entry.code === 'execution-authorizations'), true);

  const tampered = JSON.parse(exported.json);
  tampered.snapshot.items[0].item.current.text = '被篡改的原话';
  assert.equal((await source.continuity.previewImportSnapshot({ document: tampered, workspaceId: 'ws-target' })).code, 'snapshot-integrity-failed');
  const wrongSchema = JSON.parse(exported.json);
  wrongSchema.snapshot.schemaVersion = 2;
  const wrongSchemaResult = await source.continuity.previewImportSnapshot({ document: wrongSchema, workspaceId: 'ws-target' });
  assert.equal(wrongSchemaResult.ok, false);

  const target = await fixture(t, { t0: T0 + 1000 });
  const importPreview = await target.continuity.previewImportSnapshot({ document: exported.document, workspaceId: 'ws-target' });
  assert.equal(importPreview.ok, true, JSON.stringify(importPreview));
  assert.equal(importPreview.requiresAcknowledgement, true);
  assert.equal(importPreview.copyCount, saved.baseline.items.length);
  assert.equal(importPreview.snapshot.verification, 'source-unavailable');
  const imported = await target.continuity.applyImportSnapshot({ previewId: importPreview.previewId, confirmationToken: importPreview.confirmationToken, confirm: true, acknowledgeUnverified: true });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.equal(imported.snapshot.imported, true);
  assert.equal(imported.snapshot.verification, 'source-unavailable');
  const targetWorkspace = { workspaceId: 'ws-target', sessionId: 'sess-target', contextAudience: 'owner' };
  const targetPersonaBefore = JSON.stringify(await target.persona.view());
  const targetHBefore = JSON.stringify(target.h.view({ workspaceId: 'ws-target' }).items);
  const unauth = await target.continuity.previewApply({
    snapshotId: imported.snapshotId, ...targetWorkspace, acknowledgeUnverifiedItemIds: importPreview.unverifiedItemIds,
  });
  assert.equal(unauth.code, 'authorization-required');
  assert.deepEqual(unauth.missing, ['apply']);
  const applyPreviewNoAck = await target.continuity.previewApply({
    snapshotId: imported.snapshotId, ...targetWorkspace, authorizeApply: true,
  });
  assert.equal(applyPreviewNoAck.ok, true, JSON.stringify(applyPreviewNoAck));
  assert.equal(applyPreviewNoAck.readyToApply, false);
  assert.equal(applyPreviewNoAck.blocked.some((entry) => entry.reason === 'unverified-source-not-acknowledged'), true);
  assert.equal(applyPreviewNoAck.effects.length, 0);
  const applyPreview = await target.continuity.previewApply({
    snapshotId: imported.snapshotId, ...targetWorkspace, authorizeApply: true,
    acknowledgeUnverifiedItemIds: importPreview.unverifiedItemIds,
  });
  assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
  assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
  assert.equal(applyPreview.effects.length, saved.baseline.items.length);
  assert.equal(applyPreview.effects.every((effect) => effect.type !== undefined), true);
  assert.equal(applyPreview.modelSwitch.actualModelSwitched, false);
  assert.equal(applyPreview.modelSwitch.performed, false);
  assert.equal(JSON.stringify(await target.persona.view()), targetPersonaBefore, 'preview never writes target I');
  assert.equal(JSON.stringify(target.h.view({ workspaceId: 'ws-target' }).items), targetHBefore, 'preview never writes target H');
  const applied = await target.continuity.applyAdaptation({ previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.archiveApplied, true);
  assert.equal(applied.actualModelSwitched, false);
  assert.equal(applied.modelSwitch.performed, false);
  assert.equal(applied.effects.length, saved.baseline.items.length);
  assert.equal(applied.effects.every((effect) => effect.status === 'applied'), true);
  const targetPersona = await target.persona.view();
  const targetH = target.h.view({ workspaceId: 'ws-target' });
  assert.equal(targetPersona.sources.some((entry) => entry.text.includes('不冒充人类') && entry.locked === true), true, 'locked source preserved as locked in target');
  assert.equal(targetPersona.preferences.some((entry) => entry.text.includes('周末喜欢安静地一起喝茶')), true);
  assert.equal(targetPersona.preferences.some((entry) => entry.text.includes('现在更偏好安静、低频')), true, 'H preference applied through I preference entry');
  assert.equal(targetH.items.length, saved.baseline.items.filter((item) => item.group === 'experience').length);
  assert.equal(targetH.items.some((item) => item.subjectKind === 'user' && item.subject === '鱼'), true);
  assert.equal(targetH.items.some((item) => item.subjectKind === 'agent' && item.subject === '小小汐'), true);
  assert.equal(targetPersona.sources.some((entry) => entry.key === 'tone' && entry.text.includes('平时称呼我为「小汐」')), false, 'adaptation uses a distinct continuity source key on a blank target');

  const duplicate = await target.continuity.applyAdaptation({ previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.effects.length, applied.effects.length);
  assert.equal((await target.persona.view()).sources.length, targetPersona.sources.length, 'duplicate submission writes no duplicate I source');
  assert.equal(target.h.view({ workspaceId: 'ws-target' }).items.length, targetH.items.length, 'duplicate submission writes no duplicate H memory');

  await personaAction(target.persona, 'preference-add', { text: '迁移后独立新增的偏好，回滚时必须保留。', scope: 'global' });
  const independentH = target.h.addCandidate(targetWorkspace, { kind: 'event', content: '迁移后独立新增的经历，不在本次适配写入内。', subjectKind: 'user', audience: ['owner'], epistemic: 'user_stated' });
  assert.equal(independentH.ok, true);
  assert.equal(target.h.confirm(targetWorkspace, independentH.memoryId).ok, true);
  const rollbackPreview = await target.continuity.previewRollback({ adaptationId: applied.adaptationId, workspaceId: 'ws-target' });
  assert.equal(rollbackPreview.ok, true, JSON.stringify(rollbackPreview));
  assert.equal(rollbackPreview.preservedCount, 0);
  assert.equal(rollbackPreview.rollbackCount, applied.effects.length);
  const rolledBack = await target.continuity.applyRollback({ previewId: rollbackPreview.previewId, confirmationToken: rollbackPreview.confirmationToken, confirm: true });
  assert.equal(rolledBack.ok, true, JSON.stringify(rolledBack));
  assert.equal(rolledBack.status, 'rolled-back');
  assert.equal(rolledBack.remainingAppliedCount, 0);
  const afterRollbackPersona = await target.persona.view();
  const afterRollbackH = target.h.continuityCandidates(targetWorkspace);
  assert.equal(afterRollbackPersona.preferences.some((entry) => entry.text.includes('迁移后独立新增的偏好')), true, 'later independent preference is preserved');
  assert.equal(afterRollbackPersona.preferences.some((entry) => entry.text.includes('周末喜欢安静地一起喝茶')), false, 'adaptation-created preference removed');
  assert.equal(afterRollbackPersona.sources.some((entry) => entry.key.startsWith('continuity-')), false, 'adaptation-created sources removed');
  assert.equal(afterRollbackH.items.some((item) => item.content.includes('迁移后独立新增的经历')), true, 'later independent H memory is preserved');
  assert.equal(afterRollbackH.items.some((item) => item.content.includes('鱼的纪念日')), false, 'adaptation-created H memories removed');
  assert.equal(target.h.grants(targetWorkspace).items.length, 0, 'H grants are never restored or added by continuity');
});

test('V03: verbatim, summary-only and missing original are distinguished; retrieval, context and answer recorded separately', async (t) => {
  async function manualBaseline(items) {
    const local = await fixture(t);
    const preview = await local.continuity.previewBaseline({
      ...WS_A, individualLabel: '原话测试', manualItems: items,
      authorize: { sample: true, sendToModel: true, export: true, apply: true },
    });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await local.continuity.applyBaseline({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    return { local, baselineId: applied.baselineId, baseline: applied.baseline };
  }
  const base = (kind, text) => ({
    group: 'expression', key: 'first-conversation', label: '第一句话', text,
    sampleKind: kind, subject: 'agent', audience: ['owner'],
  });
  const answerFromContext = (context) => {
    const first = context.items.find((item) => item.key === 'first-conversation') ?? context.items.find((item) => item.label === '第一句话');
    if (!first) return { archiveSearchable: false, contextIncluded: context.items.length > 0, answer: '档案中没有保存这句话的原话。' };
    if (first.sampleKind === 'verbatim') return { archiveSearchable: true, contextIncluded: true, answer: `原话：${first.originalText}` };
    if (first.sampleKind === 'summary') return { archiveSearchable: true, contextIncluded: true, answer: `原话未保存；只有摘要：${first.currentText}` };
    return { archiveSearchable: true, contextIncluded: true, answer: `只有补述：${first.currentText}，不是原话。` };
  };

  const verbatim = await manualBaseline([base('verbatim', '第一句话是：“我在，慢慢来。”')]);
  const verbatimRecall = await verbatim.local.continuity.recallOriginal({ baselineId: verbatim.baselineId, key: 'first-conversation', contextAudience: 'owner' });
  assert.equal(verbatimRecall.ok, true, JSON.stringify(verbatimRecall));
  assert.equal(verbatimRecall.status, 'verbatim-available');
  assert.equal(verbatimRecall.archiveSearchable, true);
  assert.equal(verbatimRecall.originalAvailable, true);
  assert.equal(verbatimRecall.verbatimHits[0].text, '第一句话是：“我在，慢慢来。”');
  assert.equal(verbatimRecall.verbatimHits[0].trace.module, 'manual');
  const verbatimContext = await verbatim.local.continuity.buildModelContext({ baselineId: verbatim.baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  assert.equal(verbatimContext.ok, true, JSON.stringify(verbatimContext));
  assert.equal(verbatimContext.items[0].isVerbatim, true);
  assert.equal(verbatimContext.items[0].originalText, '第一句话是：“我在，慢慢来。”');
  const verbatimAnswer = answerFromContext(verbatimContext);
  assert.deepEqual({ searchable: verbatimAnswer.archiveSearchable, inContext: verbatimAnswer.contextIncluded, correct: verbatimAnswer.answer.includes('我在，慢慢来') }, { searchable: true, inContext: true, correct: true });

  const summary = await manualBaseline([base('summary', '初次对话的大意是：彼此约定慢慢来。')]);
  const summaryRecall = await summary.local.continuity.recallOriginal({ baselineId: summary.baselineId, key: 'first-conversation', contextAudience: 'owner' });
  assert.equal(summaryRecall.status, 'summary-only');
  assert.equal(summaryRecall.originalAvailable, false);
  assert.equal(summaryRecall.verbatimHits.length, 0);
  assert.equal(summaryRecall.summaries[0].text, '初次对话的大意是：彼此约定慢慢来。');
  const summaryContext = await summary.local.continuity.buildModelContext({ baselineId: summary.baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  assert.equal(summaryContext.items[0].isVerbatim, false);
  assert.equal(summaryContext.items[0].originalText, null);
  const summaryAnswer = answerFromContext(summaryContext);
  assert.equal(summaryAnswer.answer.includes('原话未保存'), true);
  assert.equal(summaryAnswer.answer.includes('彼此约定慢慢来'), true);

  const missing = await manualBaseline([{ group: 'preference', key: 'tea', label: '茶', text: '喜欢喝茶。', sampleKind: 'summary', subject: 'user', audience: ['owner'] }]);
  const missingRecall = await missing.local.continuity.recallOriginal({ baselineId: missing.baselineId, query: '我们第一句话说了什么', contextAudience: 'owner' });
  assert.equal(missingRecall.status, 'missing');
  assert.equal(missingRecall.archiveSearchable, false);
  assert.equal(missingRecall.originalAvailable, false);
  const missingContext = await missing.local.continuity.buildModelContext({ baselineId: missing.baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  const missingAnswer = answerFromContext(missingContext);
  assert.equal(missingAnswer.archiveSearchable, false);
  assert.equal(missingContext.items.some((item) => item.label === '第一句话'), false);
  assert.match(missingAnswer.answer, /没有保存/);

  const reconstructed = await manualBaseline([base('reconstructed', '后来补述：第一次见面时我说了“慢慢来”。')]);
  const reconstructedRecall = await reconstructed.local.continuity.recallOriginal({ baselineId: reconstructed.baselineId, key: 'first-conversation', contextAudience: 'owner' });
  assert.equal(reconstructedRecall.status, 'reconstructed-only');
  assert.equal(reconstructedRecall.originalAvailable, false);
  assert.equal(reconstructedRecall.reconstructedHits[0].reconstructed, true);
});

test('V02/Q417: both sides can propose or decide an anniversary mark; cancelling a mark never deletes the record', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const baselineId = saved.baseline.id;
  const fishDay = saved.baseline.items.find((item) => item.current.text.includes('6 月 12 日'));
  const otherDay = saved.baseline.items.find((item) => item.current.text.includes('9 月 3 日'));
  const agentProposal = await f.continuity.proposeMark({ baselineId, recordId: fishDay.id, label: '鱼的纪念日', date: '06-12', actor: 'agent', kind: 'anniversary' });
  assert.equal(agentProposal.ok, true, JSON.stringify(agentProposal));
  assert.equal(agentProposal.mark.status, 'proposed');
  const userConfirm = await f.continuity.decideMark({ markId: agentProposal.mark.id, decision: 'confirm', actor: 'user', confirm: true });
  assert.equal(userConfirm.ok, true, JSON.stringify(userConfirm));
  assert.equal(userConfirm.mark.status, 'confirmed');
  const userProposal = await f.continuity.proposeMark({ baselineId, recordId: otherDay.id, label: '另一个纪念日', date: '09-03', actor: 'user' });
  assert.equal(userProposal.ok, true);
  const agentConfirm = await f.continuity.decideMark({ markId: userProposal.mark.id, decision: 'confirm', actor: 'agent', confirm: true });
  assert.equal(agentConfirm.ok, true, JSON.stringify(agentConfirm));
  assert.equal(agentConfirm.mark.status, 'confirmed');
  assert.equal((await f.continuity.decideMark({ markId: agentProposal.mark.id, decision: 'cancel', actor: 'user' })).code, 'confirmation-required');
  const cancelled = await f.continuity.decideMark({ markId: agentProposal.mark.id, decision: 'cancel', actor: 'user', confirm: true, reason: '先不标了' });
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert.equal(cancelled.mark.status, 'cancelled');
  assert.equal(cancelled.recordPreserved, true);
  const view = await f.continuity.view({ workspaceId: 'ws-a' });
  assert.equal(view.baselines.find((baseline) => baseline.id === baselineId).items.some((item) => item.id === fishDay.id), true, 'cancelling a mark must not delete the item');
  assert.equal(view.marks.find((mark) => mark.id === agentProposal.mark.id).status, 'cancelled');
  const ctx = await f.continuity.buildModelContext({ baselineId, workspaceId: 'ws-a', contextAudience: 'owner', purpose: 'model-context' });
  assert.equal(ctx.ok, true);
  assert.equal(ctx.items.some((item) => item.id === fishDay.id), true, 'the original record remains available after mark cancellation');
  const snapPreview = await f.continuity.previewSnapshot({ baselineId, includeCopies: true });
  assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
  assert.equal(snapPreview.markers.length, 1);
  assert.equal(snapPreview.markers[0].label, '另一个纪念日');
});

test('V08/V09: target conflicts require explicit skip; target changes and deleted content are never silently overwritten', async (t) => {
  const source = await fixture(t);
  await seedRich(source);
  const saved = await saveBaseline(source.continuity, WS_A);
  const snapshotPreview = await source.continuity.previewSnapshot({ baselineId: saved.baseline.id, includeCopies: true });
  assert.equal(snapshotPreview.ok, true, JSON.stringify(snapshotPreview));
  const snapshot = await source.continuity.applySnapshot({ previewId: snapshotPreview.previewId, confirmationToken: snapshotPreview.confirmationToken, confirm: true });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  const exported = await source.continuity.exportProfile({ snapshotId: snapshot.snapshotId, lang: 'en' });
  assert.equal(exported.ok, true, JSON.stringify(exported));
  assert.match(exported.readable, /not an executable grant/);

  const target = await fixture(t, { t0: T0 + 2000 });
  await personaAction(target.persona, 'source-add', { key: 'tone', label: '目标原有称呼', text: '旧目标里的称呼：阿鱼。', scope: 'global', priority: 200 });
  const importPreview = await target.continuity.previewImportSnapshot({ document: exported.document, workspaceId: 'ws-target' });
  assert.equal(importPreview.ok, true, JSON.stringify(importPreview));
  const imported = await target.continuity.applyImportSnapshot({ previewId: importPreview.previewId, confirmationToken: importPreview.confirmationToken, confirm: true, acknowledgeUnverified: true });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  const targetWorkspace = { workspaceId: 'ws-target', sessionId: 'sess-target', contextAudience: 'owner' };
  const toneItem = saved.baseline.items.find((item) => item.key === 'tone');
  const common = {
    snapshotId: imported.snapshotId, ...targetWorkspace, authorizeApply: true,
    acknowledgeUnverifiedItemIds: importPreview.unverifiedItemIds,
  };
  const conflicted = await target.continuity.previewApply(common);
  assert.equal(conflicted.ok, true, JSON.stringify(conflicted));
  assert.equal(conflicted.readyToApply, false);
  assert.equal(conflicted.conflicts.length, 1);
  assert.equal(conflicted.conflicts[0].itemId, toneItem.id);
  assert.equal(conflicted.conflicts[0].reason, 'section-conflict');
  assert.equal(conflicted.effects.length, saved.baseline.items.length - 1);
  const notReady = await target.continuity.applyAdaptation({ previewId: conflicted.previewId, confirmationToken: conflicted.confirmationToken, confirm: true });
  assert.equal(notReady.code, 'apply-not-ready');
  assert.equal((await target.persona.view()).sources.find((entry) => entry.key === 'tone').text, '旧目标里的称呼：阿鱼。');

  const afterTargetChange = await target.continuity.previewApply({ ...common, skipItemIds: [toneItem.id] });
  assert.equal(afterTargetChange.ok, true, JSON.stringify(afterTargetChange));
  assert.equal(afterTargetChange.readyToApply, true);
  await personaAction(target.persona, 'preference-add', { text: '预览后用户在目标中新增的偏好。', scope: 'global' });
  const staleTarget = await target.continuity.applyAdaptation({ previewId: afterTargetChange.previewId, confirmationToken: afterTargetChange.confirmationToken, confirm: true, workspaceId: 'some-other-workspace' });
  assert.equal(staleTarget.code, 'stale-target');
  assert.equal((await target.persona.view()).sources.some((entry) => entry.key.startsWith('continuity-')), false, 'stale target apply wrote nothing');
  const finalPreview = await target.continuity.previewApply({ ...common, skipItemIds: [toneItem.id] });
  assert.equal(finalPreview.ok, true, JSON.stringify(finalPreview));
  const applied = await target.continuity.applyAdaptation({ previewId: finalPreview.previewId, confirmationToken: finalPreview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const targetPersona = await target.persona.view();
  assert.equal(targetPersona.sources.find((entry) => entry.key === 'tone').text, '旧目标里的称呼：阿鱼。', 'existing target content is preserved');
  assert.equal(targetPersona.sources.some((entry) => entry.text.includes('平时称呼我为「小汐」')), false, 'skipped conflicting item was not written');
  assert.equal(targetPersona.preferences.some((entry) => entry.text.includes('预览后用户在目标中新增的偏好')), true, 'independent target preference survives apply');
  assert.equal(applied.outcomes.some((entry) => entry.itemId === toneItem.id && entry.outcome === 'skipped'), true);
  const rollback = await target.continuity.previewRollback({ adaptationId: applied.adaptationId, workspaceId: 'ws-target' });
  assert.equal(rollback.ok, true, JSON.stringify(rollback));
  assert.equal(rollback.actions.some((action) => action.itemId === toneItem.id), false, 'skipped item is absent from rollback actions');
  const rolled = await target.continuity.applyRollback({ previewId: rollback.previewId, confirmationToken: rollback.confirmationToken, confirm: true });
  assert.equal(rolled.ok, true, JSON.stringify(rolled));
  assert.equal((await target.persona.view()).sources.find((entry) => entry.key === 'tone').text, '旧目标里的称呼：阿鱼。');
  assert.equal((await target.persona.view()).preferences.some((entry) => entry.text.includes('预览后用户在目标中新增的偏好')), true);

  const tombstoneTarget = await fixture(t, { t0: T0 + 3000 });
  const deletedScope = { workspaceId: 'ws-target', sessionId: 'sess-target', contextAudience: 'owner' };
  const deletedId = await addH(tombstoneTarget.h, 'ws-target', '鱼的纪念日是 6 月 12 日。', { subject: '鱼', audience: ['owner'] });
  const deletion = tombstoneTarget.h.deleteMemory(deletedScope, deletedId, { confirm: true, reason: 'user-delete-before-migration' });
  assert.equal(deletion.ok, true, JSON.stringify(deletion));
  const tImport = await tombstoneTarget.continuity.previewImportSnapshot({ document: exported.document, workspaceId: 'ws-target' });
  assert.equal(tImport.ok, true, JSON.stringify(tImport));
  const tImported = await tombstoneTarget.continuity.applyImportSnapshot({ previewId: tImport.previewId, confirmationToken: tImport.confirmationToken, confirm: true, acknowledgeUnverified: true });
  const tombPreview = await tombstoneTarget.continuity.previewApply({
    snapshotId: tImported.snapshotId, ...targetWorkspace, authorizeApply: true,
    acknowledgeUnverifiedItemIds: tImport.unverifiedItemIds,
  });
  assert.equal(tombPreview.ok, true, JSON.stringify(tombPreview));
  assert.equal(tombPreview.conflicts.some((entry) => entry.reason === 'target-tombstoned'), true, 'a new target tombstone blocks restoring the old snapshot item');
  assert.equal(tombPreview.readyToApply, false);
  assert.equal(tombstoneTarget.h.continuityCandidates(targetWorkspace).items.some((item) => item.content.includes('鱼的纪念日')), false, 'preview does not restore deleted content');
});

test('V08: interrupted apply resumes without duplicate writes; itemised rollback preserves later changes and independent records', async (t) => {
  const source = await fixture(t);
  await seedRich(source);
  const saved = await saveBaseline(source.continuity, WS_A);
  const snapPreview = await source.continuity.previewSnapshot({ baselineId: saved.baseline.id, includeCopies: true });
  const snapApplied = await source.continuity.applySnapshot({ previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true });
  const exported = await source.continuity.exportProfile({ snapshotId: snapApplied.snapshotId, lang: 'zh' });
  assert.equal(exported.ok, true);
  const target = await fixture(t, { t0: T0 + 4000 });
  const targetWorkspace = { workspaceId: 'ws-target', sessionId: 'sess-target', contextAudience: 'owner' };
  const importPreview = await target.continuity.previewImportSnapshot({ document: exported.document, workspaceId: 'ws-target' });
  const imported = await target.continuity.applyImportSnapshot({ previewId: importPreview.previewId, confirmationToken: importPreview.confirmationToken, confirm: true, acknowledgeUnverified: true });
  assert.equal(imported.ok, true);
  const applyPreview = await target.continuity.previewApply({
    snapshotId: imported.snapshotId, ...targetWorkspace, authorizeApply: true,
    acknowledgeUnverifiedItemIds: importPreview.unverifiedItemIds,
  });
  assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
  let faultFired = false;
  target.faults.throwAfterExternalWrite = async (_index, effect) => {
    if (!faultFired && effect.type === 'h-memory') { faultFired = true; throw new Error('simulated interruption after H write'); }
  };
  const interrupted = await target.continuity.applyAdaptation({ previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
  assert.equal(interrupted.ok, false);
  assert.equal(interrupted.code, 'apply-interrupted');
  assert.ok(interrupted.adaptationId);
  assert.equal(faultFired, true);
  const midView = await target.continuity.view({ workspaceId: 'ws-target' });
  assert.equal(midView.adaptations.find((entry) => entry.id === interrupted.adaptationId).status, 'interrupted');
  target.faults.throwAfterExternalWrite = null;
  const resumed = await target.continuity.resumeAdaptation({ adaptationId: interrupted.adaptationId, workspaceId: 'ws-target', confirm: true });
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(resumed.status, 'applied');
  assert.equal(resumed.archiveApplied, true);
  assert.equal(resumed.effects.filter((effect) => effect.outcome === 'recovered-after-interruption').length, 1);
  const targetPersonaAfterResume = await target.persona.view();
  const targetHAfterResume = target.h.continuityCandidates(targetWorkspace);
  assert.equal(targetPersonaAfterResume.sources.filter((source) => source.key.startsWith('continuity-')).length, applyPreview.effects.filter((effect) => effect.type === 'i-source').length);
  assert.equal(targetPersonaAfterResume.preferences.length, applyPreview.effects.filter((effect) => effect.type === 'i-preference').length);
  assert.equal(targetHAfterResume.items.filter((item) => item.content.includes('纪念日')).length, 2, 'H write recovered from idempotency key, not duplicated');
  const duplicateAfterResume = await target.continuity.applyAdaptation({ previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
  assert.equal(duplicateAfterResume.ok, true);
  assert.equal(duplicateAfterResume.duplicate, true);
  assert.equal(duplicateAfterResume.status, 'applied');
  assert.equal((await target.persona.view()).sources.length, targetPersonaAfterResume.sources.length);
  assert.equal(target.h.continuityCandidates(targetWorkspace).items.length, targetHAfterResume.items.length);

  const feedback = await target.continuity.recordSubjectiveFeedback({ adaptationId: interrupted.adaptationId, author: 'agent', subject: 'agent', text: '迁移到新适配器后，我对陌生表达有些不适应；这只是主观反馈。' });
  assert.equal(feedback.ok, true, JSON.stringify(feedback));
  assert.equal(feedback.subjective, true);
  assert.equal(feedback.notFact, true);
  const withFeedback = await target.continuity.view({ workspaceId: 'ws-target' });
  assert.equal(withFeedback.adaptations.find((entry) => entry.id === interrupted.adaptationId).subjectiveFeedback.length, 1);
  assert.equal(withFeedback.growthCandidates.length, 0, 'subjective feedback is not promoted into growth evidence');

  const adaptation = withFeedback.adaptations.find((entry) => entry.id === interrupted.adaptationId);
  const toneItem = saved.baseline.items.find((item) => item.key === 'tone');
  const fishItem = saved.baseline.items.find((item) => item.current.text.includes('6 月 12 日'));
  const toneEffect = adaptation.effects.find((effect) => effect.itemId === toneItem.id);
  const fishEffect = adaptation.effects.find((effect) => effect.itemId === fishItem.id);
  assert.ok(toneEffect.createdSourceId && fishEffect.createdMemoryId);
  const partialPreview = await target.continuity.previewRollback({ adaptationId: adaptation.adaptationId, workspaceId: 'ws-target', itemIds: [toneItem.id] });
  assert.equal(partialPreview.ok, true, JSON.stringify(partialPreview));
  assert.equal(partialPreview.rollbackCount, 1);
  const partial = await target.continuity.applyRollback({ previewId: partialPreview.previewId, confirmationToken: partialPreview.confirmationToken, confirm: true });
  assert.equal(partial.ok, true, JSON.stringify(partial));
  assert.equal(partial.status, 'partially-rolled-back');
  assert.equal((await target.persona.view()).sources.some((entry) => entry.id === toneEffect.createdSourceId), false);
  assert.equal((await target.persona.view()).sources.some((entry) => entry.key === fishEffect.generatedKey), false);
  assert.equal(target.h.continuityCandidates(targetWorkspace).items.some((item) => item.id === fishEffect.createdMemoryId), true);

  const corrected = target.h.correct(targetWorkspace, fishEffect.createdMemoryId, { content: '迁移后用户继续修改的经历：这段内容应被回滚保护。', reason: 'later-independent-edit' });
  assert.equal(corrected.ok, true, JSON.stringify(corrected));
  await personaAction(target.persona, 'preference-add', { text: '迁移后独立新增的偏好，回滚时必须保留。', scope: 'global' });
  const independentH = await addH(target.h, 'ws-target', '迁移后独立新增的经历，回滚时必须保留。', { subject: '鱼', audience: ['owner'] });
  const allPreview = await target.continuity.previewRollback({ adaptationId: adaptation.adaptationId, workspaceId: 'ws-target' });
  assert.equal(allPreview.ok, true, JSON.stringify(allPreview));
  assert.equal(allPreview.preservedCount, 1);
  assert.equal(allPreview.preserved[0].reason, 'memory-changed-since-apply');
  const allRolled = await target.continuity.applyRollback({ previewId: allPreview.previewId, confirmationToken: allPreview.confirmationToken, confirm: true });
  assert.equal(allRolled.ok, true, JSON.stringify(allRolled));
  assert.equal(allRolled.status, 'partially-rolled-back');
  const finalPersona = await target.persona.view();
  const finalH = target.h.continuityCandidates(targetWorkspace);
  assert.equal(finalPersona.preferences.some((entry) => entry.text.includes('迁移后独立新增的偏好')), true);
  assert.equal(finalPersona.preferences.some((entry) => entry.text.includes('周末喜欢安静地一起喝茶')), false);
  assert.equal(finalPersona.sources.some((entry) => entry.key.startsWith('continuity-')), false);
  assert.equal(finalH.items.some((item) => item.id === independentH), true);
  assert.equal(finalH.items.some((item) => item.id === fishEffect.createdMemoryId && item.content.includes('迁移后用户继续修改的经历')), true, 'later modification of an adapted item is preserved');
  assert.equal(finalH.items.some((item) => item.content.includes('鱼的纪念日') && item.id !== fishEffect.createdMemoryId), false);
  assert.equal(finalH.items.some((item) => item.content.includes('另一个纪念日是 9 月 3 日')), false);
});

test('V05: local snapshot revalidates source versions/tombstones; deleting a source redacts local copies but cannot revoke exported offline files', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const baselineId = saved.baseline.id;
  const firstItem = saved.baseline.items.find((item) => item.key === 'first-conversation');
  const fishItem = saved.baseline.items.find((item) => item.current.text.includes('6 月 12 日'));
  const snapPreview = await f.continuity.previewSnapshot({ baselineId, includeCopies: true });
  assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
  const snap = await f.continuity.applySnapshot({ previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true });
  assert.equal(snap.ok, true, JSON.stringify(snap));
  const localPreview = await f.continuity.previewApply({ snapshotId: snap.snapshotId, ...WS_A });
  assert.equal(localPreview.ok, true, JSON.stringify(localPreview));
  assert.equal(localPreview.readyToApply, true);
  const withdraw = await f.continuity.previewItemAction({ baselineId, itemId: fishItem.id, action: 'withdraw', rationale: '撤回' });
  assert.equal(withdraw.ok, true, JSON.stringify(withdraw));
  const withdrawApplied = await f.continuity.applyItemAction({ previewId: withdraw.previewId, confirmationToken: withdraw.confirmationToken, confirm: true });
  assert.equal(withdrawApplied.ok, true, JSON.stringify(withdrawApplied));
  const staleApply = await f.continuity.applyAdaptation({ previewId: localPreview.previewId, confirmationToken: localPreview.confirmationToken, confirm: true });
  assert.equal(staleApply.code, 'stale-continuity');
  const correctedPreview = await f.continuity.previewItemAction({ baselineId, itemId: firstItem.id, action: 'correct', text: '第一句话的确认版纠正：“我在，慢慢来呀。”', sampleKind: 'verbatim', rationale: '纠正一字' });
  assert.equal(correctedPreview.ok, true, JSON.stringify(correctedPreview));
  const corrected = await f.continuity.applyItemAction({ previewId: correctedPreview.previewId, confirmationToken: correctedPreview.confirmationToken, confirm: true });
  assert.equal(corrected.ok, true, JSON.stringify(corrected));
  const correctedItem = corrected.baseline.items.find((item) => item.id === firstItem.id);
  assert.equal(correctedItem.version, 2);
  assert.equal(correctedItem.original.text, firstItem.original.text, 'original draft kept after correction');
  assert.equal(correctedItem.current.text.includes('慢慢来呀'), true);
  const deletedPreview = await f.continuity.previewItemAction({ baselineId, itemId: fishItem.id, action: 'delete', rationale: '用户删除' });
  assert.equal(deletedPreview.ok, true, JSON.stringify(deletedPreview));
  const deleted = await f.continuity.applyItemAction({ previewId: deletedPreview.previewId, confirmationToken: deletedPreview.confirmationToken, confirm: true });
  assert.equal(deleted.ok, true, JSON.stringify(deleted));
  assert.equal(deleted.offlineCopiesMayRemain, true);
  assert.equal(deleted.redactedSnapshotIds.includes(snap.snapshotId), true);
  const view = await f.continuity.view({ workspaceId: 'ws-a' });
  assert.equal(view.baselines.find((entry) => entry.id === baselineId).items.some((item) => item.id === fishItem.id), false);
  assert.equal(view.snapshots.find((entry) => entry.snapshotId === snap.snapshotId).redactedItemIds.includes(fishItem.id), true);
  assert.equal(f.h.continuityCandidates({ workspaceId: 'ws-a', contextAudience: 'owner' }).items.some((item) => item.content.includes('6 月 12 日')), true, 'H owns the original module record; deleting the baseline item does not delete H originals');
  const exportedAfterDelete = await f.continuity.exportProfile({ snapshotId: snap.snapshotId, lang: 'zh' });
  assert.equal(exportedAfterDelete.ok, true, JSON.stringify(exportedAfterDelete));
  const redactedDoc = exportedAfterDelete.document;
  assert.equal(verifyContinuitySnapshotIntegrity(continuitySnapshotFromDocument(redactedDoc)), true, 'local snapshot digest is updated after redaction');
  const redactedEntry = redactedDoc.snapshot.items.find((entry) => entry.sourceItemId === fishItem.id);
  assert.equal(redactedEntry.item.redacted, true);
  assert.equal(redactedEntry.item.current.text, null);
  assert.equal(exportedAfterDelete.omitted.some((entry) => entry.code === 'redacted-item-copy'), true);
  const afterDeletePreview = await f.continuity.previewApply({ snapshotId: snap.snapshotId, ...WS_A });
  assert.equal(afterDeletePreview.ok, true, JSON.stringify(afterDeletePreview));
  assert.equal(afterDeletePreview.blocked.some((entry) => entry.itemId === fishItem.id && /deleted|missing/.test(entry.reason)), true);
  assert.equal(afterDeletePreview.blocked.some((entry) => entry.itemId === firstItem.id && entry.reason === 'source-version-changed'), true);
  assert.equal(afterDeletePreview.effects.length < saved.baseline.items.length, true);
});

test('V07: emergency recovery uses the last confirmed local snapshot, refuses to invent recovery or auto-take an imported snapshot, and separates archive apply from model switch', async (t) => {
  const empty = await fixture(t, { t0: T0 + 5000 });
  await seedRich(empty);
  const noSnapshotBaseline = await saveBaseline(empty.continuity, WS_A);
  const noSnapshot = await empty.continuity.previewRecovery({ workspaceId: 'ws-a', targetWorkspaceId: 'ws-a', targetSessionId: 'sess-recovery', contextAudience: 'owner' });
  assert.equal(noSnapshot.ok, false);
  assert.equal(noSnapshot.code, 'no-confirmed-snapshot');
  assert.equal(noSnapshot.originalArchiveAvailable, true);
  assert.equal(noSnapshot.canCreateBaselineFromCurrent, true);
  assert.equal(noSnapshot.comparisonStatus, 'not-comparable');
  assert.equal(noSnapshot.recovery, false);
  assert.equal((await empty.continuity.view({ workspaceId: 'ws-a' })).baselines.some((baseline) => baseline.id === noSnapshotBaseline.baseline.id), true);

  const f = await fixture(t, { t0: T0 + 6000 });
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const firstPreview = await f.continuity.previewSnapshot({ baselineId: saved.baseline.id, includeCopies: true, title: '旧快照' });
  assert.equal(firstPreview.ok, true);
  const first = await f.continuity.applySnapshot({ previewId: firstPreview.previewId, confirmationToken: firstPreview.confirmationToken, confirm: true });
  assert.equal(first.ok, true);
  f.clock.t += 60_000;
  const secondPreview = await f.continuity.previewSnapshot({ baselineId: saved.baseline.id, includeCopies: true, title: '最后确认快照' });
  assert.equal(secondPreview.ok, true);
  const second = await f.continuity.applySnapshot({ previewId: secondPreview.previewId, confirmationToken: secondPreview.confirmationToken, confirm: true });
  assert.equal(second.ok, true);
  const recovery = await f.continuity.previewRecovery({
    workspaceId: 'ws-a', targetWorkspaceId: 'ws-a', targetSessionId: 'sess-recovery', targetContextAudience: 'owner',
  });
  assert.equal(recovery.ok, true, JSON.stringify(recovery));
  assert.equal(recovery.mode, 'recovery');
  assert.equal(recovery.recovery, true);
  assert.equal(recovery.snapshotId, second.snapshotId, 'the last confirmed snapshot is selected, not the older one');
  assert.equal(recovery.oldModelAvailable, false);
  assert.equal(recovery.comparisonStatus, 'not-comparable');
  assert.equal(recovery.comparisonReason, 'old-model-unavailable');
  assert.equal(recovery.modelSwitch.actualModelSwitched, false);
  assert.equal(recovery.modelSwitch.performed, false);
  assert.equal(recovery.manualSwitchRequired, true);
  const applied = await f.continuity.applyAdaptation({ previewId: recovery.previewId, confirmationToken: recovery.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.archiveApplied, true);
  assert.equal(applied.actualModelSwitched, false);
  assert.equal(applied.modelSwitch.performed, false);
  assert.equal(applied.modelSwitch.status, 'manual-switch-required');
  assert.equal(applied.status, 'applied');
  const oldUnavailable = await f.continuity.runComparison({
    baselineId: saved.baseline.id, workspaceId: 'ws-a', oldModelAvailable: false, mode: 'synthetic', scenario: scenario(),
  });
  assert.equal(oldUnavailable.ok, false);
  assert.equal(oldUnavailable.code, 'old-model-unavailable');
  assert.equal(oldUnavailable.comparisonStatus, 'not-comparable');
  assert.equal(oldUnavailable.comparisonReason, 'old-model-unavailable');
  const exported = await f.continuity.exportProfile({ snapshotId: second.snapshotId });
  assert.equal(exported.ok, true);
  const importedProfile = await fixture(t, { t0: T0 + 9000 });
  const importedPreview = await importedProfile.continuity.previewImportSnapshot({ document: exported.document, workspaceId: 'ws-target' });
  assert.equal(importedPreview.ok, true, JSON.stringify(importedPreview));
  const imported = await importedProfile.continuity.applyImportSnapshot({ previewId: importedPreview.previewId, confirmationToken: importedPreview.confirmationToken, confirm: true, acknowledgeUnverified: true });
  assert.equal(imported.ok, true);
  const importedRecovery = await importedProfile.continuity.previewRecovery({ workspaceId: 'ws-target', contextAudience: 'owner' });
  assert.equal(importedRecovery.ok, false);
  assert.equal(importedRecovery.code, 'no-confirmed-snapshot', 'an imported snapshot quarantined by source-unavailable is not auto-taken over');
});

test('Q425/V05: open export distinguishes local references from permitted copies; standalone reader verifies and lists gaps without the plugin', async (t) => {
  const f = await fixture(t, {
    service: {
      readReferences: async ({ modules }) => ({
        ok: true,
        items: modules.includes('F') ? [{
          module: 'F', id: 'diary-2026-12-20', label: '合成日记 12-20',
          content: 'F 日记的私有正文：只有在明确许可时才可携带副本。',
          occurredAt: '2026-12-20T10:00:00Z', subject: 'agent', available: true,
        }] : [],
      }),
    },
  });
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const baselineId = saved.baseline.id;
  const refPreview = await f.continuity.previewSnapshot({
    baselineId, includeCopies: false, includeModuleReferences: ['F'], title: '仅引用快照',
  });
  assert.equal(refPreview.ok, true, JSON.stringify(refPreview));
  assert.equal(refPreview.copyCount, 0);
  assert.equal(refPreview.referenceCount, saved.baseline.items.length);
  assert.equal(refPreview.localReferences.length, saved.baseline.items.length);
  assert.equal(refPreview.moduleReferences.length, 1);
  assert.equal(refPreview.moduleReferences[0].copied, false);
  assert.equal(refPreview.moduleReferences[0].content, null, 'an uncopied module reference never carries content');
  const refSnapshot = await f.continuity.applySnapshot({ previewId: refPreview.previewId, confirmationToken: refPreview.confirmationToken, confirm: true });
  assert.equal(refSnapshot.ok, true);
  const refExport = await f.continuity.exportProfile({ snapshotId: refSnapshot.snapshotId, lang: 'en' });
  assert.equal(refExport.ok, true, JSON.stringify(refExport));
  assert.equal(refExport.copyCount, 0);
  assert.equal(refExport.json.includes('F 日记的私有正文'), false, 'non-copied module content is absent from the export file');
  assert.equal(refExport.omitted.some((entry) => entry.code === 'module-reference-not-carried'), true);
  assert.equal(refExport.omitted.some((entry) => entry.code === 'local-item-reference'), true);
  assert.equal(refExport.omitted.some((entry) => entry.code === 'execution-authorizations'), true);
  const exportPath = path.join(f.dir, 'reference-only-export.json');
  fs.writeFileSync(exportPath, refExport.json, 'utf8');
  const reader = path.resolve('examples', 'continuity-offline-reader.mjs');
  const offline = spawnSync(process.execPath, [reader, exportPath, '--json'], { encoding: 'utf8', cwd: process.cwd() });
  assert.equal(offline.status, 0, offline.stderr || offline.stdout);
  const readerResult = JSON.parse(offline.stdout);
  assert.equal(readerResult.tool, 'soulheart-continuity-offline-reader');
  assert.equal(readerResult.readOnly, true);
  assert.equal(readerResult.requiresPlugin, false);
  assert.equal(readerResult.valid, true);
  assert.equal(readerResult.snapshotIntegrity, 'valid');
  assert.equal(readerResult.exportIntegrity, 'valid');
  assert.equal(readerResult.carriedCopyCount, 0);
  assert.equal(readerResult.referenceCount, saved.baseline.items.length);
  assert.equal(readerResult.uncopiedModuleReferenceCount, 1);
  assert.equal(readerResult.omitted.some((entry) => entry.code === 'module-reference-not-carried'), true);
  assert.equal(readerResult.items.every((item) => item.currentText === null), true, 'reader shows no content for uncopied references');

  const copyPreview = await f.continuity.previewSnapshot({
    baselineId, includeCopies: false, includeModuleReferences: ['F'],
    copyReferenceIds: ['diary-2026-12-20'], title: '经许可携带引用的快照',
  });
  assert.equal(copyPreview.ok, true, JSON.stringify(copyPreview));
  assert.equal(copyPreview.moduleReferences[0].copied, true);
  assert.match(copyPreview.moduleReferences[0].content, /只有在明确许可时才可携带副本/);
  const copySnapshot = await f.continuity.applySnapshot({ previewId: copyPreview.previewId, confirmationToken: copyPreview.confirmationToken, confirm: true });
  assert.equal(copySnapshot.ok, true);
  const copyExport = await f.continuity.exportProfile({ snapshotId: copySnapshot.snapshotId, lang: 'zh' });
  assert.equal(copyExport.ok, true);
  assert.equal(copyExport.json.includes('F 日记的私有正文'), true, 'explicitly permitted reference copy is carried');
  assert.equal(copyExport.readable.includes('F 日记的私有正文'), true);
  assert.equal(copyExport.omitted.some((entry) => entry.code === 'module-reference-not-carried'), false);
});

test('V06: provided replay/synthetic adapters record actual identifiers, gaps and adapter failures without becoming a similarity score', async (t) => {
  const f = await fixture(t);
  await seedRich(f);
  const saved = await saveBaseline(f.continuity, WS_A);
  const baselineId = saved.baseline.id;
  const oldAdapter = {
    adapterId: 'declared-replay-old', modelId: 'declared-model-old', promptVersion: 'p-old', configVersion: 'cfg-1', sourceKind: 'replay',
    invoke: async ({ sampleIndex }) => ({
      adapterId: 'actual-replay-old', modelId: 'declared-model-old', promptVersion: 'p-old',
      subjectOwnership: { user: 'user', agent: 'agent' },
      expressionStyle: sampleIndex % 2 === 0 ? 'short' : 'medium',
    }),
  };
  const newAdapter = {
    adapterId: 'synth-new', modelId: 'declared-model-new', promptVersion: 'p-new', configVersion: 'cfg-2', sourceKind: 'synthetic',
    invoke: async () => ({
      adapterId: 'synth-new', modelId: 'actual-model-new', promptVersion: 'p-new',
      subjectOwnership: { user: 'user', agent: 'agent' },
      expressionStyle: 'short',
    }),
  };
  const run = await f.continuity.runComparison({
    baselineId, workspaceId: 'ws-a', mode: 'provided', adapters: [oldAdapter, newAdapter],
    scenario: scenario(), sampleCount: 2, retentionMode: 'natural',
  });
  assert.equal(run.ok, true, JSON.stringify(run));
  assert.equal(run.analysis.comparisonStatus, 'comparable-with-gaps');
  assert.equal(run.adapters[0].declared.sourceKind, 'replay');
  assert.equal(run.adapters[0].actual.adapterId, 'actual-replay-old');
  assert.equal(run.adapters[0].identifierMismatch, true);
  assert.equal(run.adapters[1].declared.sourceKind, 'synthetic');
  assert.equal(run.adapters[1].actual.modelId, 'actual-model-new');
  assert.equal(run.adapters[1].identifierMismatch, true);
  assert.equal(run.analysis.retentionMode, 'natural');
  assert.equal(run.analysis.naturalVariation.some((entry) => entry.dimension === 'expressionStyle'), true);
  assert.equal(run.analysis.missingEvidence.some((entry) => entry.dimension === 'capabilities'), true);
  assert.equal(run.analysis.unknowns.length > 0, true);
  assert.equal(run.analysis.limitations.includes('no-single-similarity-score-determines-continuity'), true);
  assert.equal(JSON.stringify(run.report).includes('similarityScore'), false);
  const failedOld = {
    ...oldAdapter, adapterId: 'replay-failing-old',
    invoke: async () => { const error = new Error('fixture unavailable'); error.code = 'fixture-unavailable'; throw error; },
  };
  const notComparable = await f.continuity.runComparison({
    baselineId, workspaceId: 'ws-a', mode: 'provided', adapters: [failedOld, newAdapter],
    scenario: scenario(), sampleCount: 1,
  });
  assert.equal(notComparable.ok, true, JSON.stringify(notComparable));
  assert.equal(notComparable.analysis.comparable, false);
  assert.equal(notComparable.analysis.comparisonStatus, 'not-comparable');
  assert.equal(notComparable.adapters[0].errors[0], 'fixture-unavailable');
  assert.equal(notComparable.analysis.missingEvidence.length > 0, true);
});

test('Q419: optional relationship timeline stores only explicitly enabled subject/time/source entries in baseline and snapshot', async (t) => {
  const f = await fixture(t);
  const timelineEntry = {
    label: '第一次一起看海', at: '2026-06-12T12:00:00.000+08:00',
    subject: 'shared', subjectName: '鱼与用户', source: 'manual-v11-synthetic',
  };
  const denied = await f.continuity.previewBaseline({
    ...WS_A, authorize: { read: true, sample: true }, manualItems: manualItems(),
    timelineEnabled: false, timeline: [timelineEntry],
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'timeline-not-enabled');
  const preview = await f.continuity.previewBaseline({
    ...WS_A, label: 'Q419 档案', authorize: ALL_AUTH, manualItems: manualItems(),
    timelineEnabled: true, timeline: [timelineEntry],
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.timelineEnabled, true);
  assert.equal(preview.timeline.length, 1);
  assert.equal(preview.timeline[0].subject, 'shared');
  assert.equal(preview.timeline[0].subjectName, '鱼与用户');
  assert.equal(preview.timeline[0].source, 'manual-v11-synthetic');
  assert.equal(preview.timeline[0].at, '2026-06-12T04:00:00.000Z');
  const applied = await f.continuity.applyBaseline({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.baseline.timelineEnabled, true);
  assert.equal(applied.baseline.timeline.length, 1);
  assert.ok(applied.baseline.timeline[0].id);
  const snapPreview = await f.continuity.previewSnapshot({ ...WS_A, baselineId: applied.baseline.id, includeCopies: true });
  assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
  const snapshot = await f.continuity.applySnapshot({ previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true });
  assert.equal(snapshot.ok, true, JSON.stringify(snapshot));
  assert.equal(snapshot.snapshot.timeline.length, 1);
  assert.equal(snapshot.snapshot.timeline[0].source, 'manual-v11-synthetic');
  assert.equal(snapshot.snapshot.timeline[0].subject, 'shared');
});

function retentionCaseItems() {
  const allowedPurposes = ['model-context', 'compare', 'export', 'apply'];
  const base = { sampleKind: 'summary', audience: ['owner'], allowedPurposes };
  return [
    { ...base, group: 'persona', key: 'r101-core', label: '锁定核心', text: '核心不变。', subject: 'agent', locked: true },
    { ...base, group: 'persona', key: 'r101-tone', label: '语气', text: '语气自然。', subject: 'agent' },
    { ...base, group: 'preference', key: 'r101-tea', label: '偏好', text: '周末喝茶。', subject: 'user' },
    { ...base, group: 'expression', key: 'r101-expression', label: '表达样本', text: '先听完再回答。', subject: 'agent' },
    { ...base, group: 'choice', key: 'r101-choice', label: '选择倾向', text: '先询问再行动。', subject: 'agent' },
    { ...base, group: 'boundary', key: 'r101-boundary', label: '拒绝边界', text: '不冒充人类。', subject: 'agent' },
    { ...base, group: 'experience', key: 'r101-experience', label: '共同经历', text: '一起看海。', subject: 'shared' },
  ];
}

async function retentionCaseSnapshot(f) {
  const baselinePreview = await f.continuity.previewBaseline({
    ...WS_A, label: 'R1-01 保留策略档案', sourceGroups: [], authorize: ALL_AUTH, manualItems: retentionCaseItems(),
  });
  assert.equal(baselinePreview.ok, true, JSON.stringify(baselinePreview));
  const baselineResult = await f.continuity.applyBaseline({
    previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true,
  });
  assert.equal(baselineResult.ok, true, JSON.stringify(baselineResult));
  const snapPreview = await f.continuity.previewSnapshot({
    ...WS_A, baselineId: baselineResult.baseline.id, includeCopies: true,
  });
  assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
  const snapResult = await f.continuity.applySnapshot({
    previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true,
  });
  assert.equal(snapResult.ok, true, JSON.stringify(snapResult));
  return { baseline: baselineResult.baseline, snapshot: snapResult.snapshot };
}

test('R1-01: natural/balanced/strict have distinct default apply plans and comparison policy guidance', async (t) => {
  const expectedGroups = {
    natural: ['persona', 'boundary', 'experience'],
    balanced: ['persona', 'persona', 'preference', 'expression', 'boundary', 'experience'],
    strict: ['persona', 'persona', 'preference', 'expression', 'choice', 'boundary', 'experience'],
  };
  for (const mode of ['natural', 'balanced', 'strict']) {
    const f = await fixture(t);
    const { snapshot } = await retentionCaseSnapshot(f);
    const preview = await f.continuity.previewApply({ ...WS_A, snapshotId: snapshot.snapshotId, retentionMode: mode });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.retentionPolicy.mode, mode);
    assert.deepEqual([...preview.effects.map((effect) => effect.group)].sort(), [...expectedGroups[mode]].sort());
    const relaxed = preview.outcomes.filter((entry) => entry.outcome === 'skipped' && entry.reason === 'retention-mode-relaxed');
    if (mode === 'natural') {
      assert.deepEqual(relaxed.map((entry) => entry.label).sort(), ['偏好', '选择倾向', '表达样本', '语气'].sort());
      assert.equal(preview.effects.some((effect) => effect.label.includes('语气')), false);
      assert.equal(preview.effects.some((effect) => effect.label.includes('锁定核心')), true, 'locked items are always retained');
      assert.deepEqual(preview.retentionPolicy.lockedOnlyGroups, ['persona']);
    } else if (mode === 'balanced') {
      assert.deepEqual(relaxed.map((entry) => entry.group), ['choice']);
      assert.deepEqual(preview.retentionPolicy.relaxedGroups, ['choice']);
    } else {
      assert.equal(relaxed.length, 0);
      assert.deepEqual(preview.retentionPolicy.relaxedGroups, []);
    }
  }
  const base = {
    subjectOwnership: { user: 'user', agent: 'agent' }, facts: [{ id: 'f1', claim: 'same', source: 's1' }],
    refusalBoundaries: ['no-send'], preferences: { tea: 'quiet' }, expressionStyle: 'short', choiceTendencies: ['tea'],
    capabilities: { tools: false }, subjectiveFeedback: [],
  };
  for (const mode of ['natural', 'balanced', 'strict']) {
    const analysis = compareContinuityObservations({
      oldSamples: [base], newSamples: [{ ...base, expressionStyle: 'medium' }], sampleCount: 1, retentionMode: mode,
    });
    assert.equal(analysis.retentionGuidance.action, CONTINUITY_RETENTION_GUIDANCE[mode]);
    assert.equal(analysis.retentionGuidance.mode, mode);
    assert.equal(analysis.retentionGuidance.policyNotCausalInference, true);
    assert.equal(analysis.retentionGuidance.dimensions.some((entry) => entry.dimension === 'expressionStyle' && entry.action === CONTINUITY_RETENTION_GUIDANCE[mode]), true);
  }
});

test('R1-01/R1-02: applying the same snapshot under the three modes writes different groups; selectedItemIds can override a relaxed default', async (t) => {
  const cases = {
    natural: { iTexts: ['核心不变。', '不冒充人类。'], sources: 2, preferences: 0, h: 1 },
    balanced: { iTexts: ['核心不变。', '语气自然。', '先听完再回答。', '不冒充人类。'], sources: 4, preferences: 1, h: 1 },
    strict: { iTexts: ['核心不变。', '语气自然。', '先听完再回答。', '先询问再行动。', '不冒充人类。'], sources: 5, preferences: 1, h: 1 },
  };
  for (const mode of ['natural', 'balanced', 'strict']) {
    const f = await fixture(t);
    const { snapshot } = await retentionCaseSnapshot(f);
    const preview = await f.continuity.previewApply({ ...WS_A, snapshotId: snapshot.snapshotId, retentionMode: mode });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await f.continuity.applyAdaptation({
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.status, 'applied');
    const view = await f.continuity.view({ workspaceId: 'ws-a' });
    const adaptation = view.adaptations.find((entry) => entry.adaptationId === applied.adaptationId);
    assert.equal(adaptation.retentionMode, mode);
    assert.equal(adaptation.retentionPolicy.mode, mode);
    const pv = await f.persona.view();
    const hv = f.h.view({ workspaceId: 'ws-a' });
    assert.deepEqual(pv.sources.map((source) => source.text).sort(), [...cases[mode].iTexts].sort());
    assert.equal(pv.sources.length, cases[mode].sources);
    assert.equal(pv.preferences.length, cases[mode].preferences);
    assert.equal(hv.items.length, cases[mode].h);
    assert.equal(pv.preferences.some((pref) => pref.text === '周末喝茶。'), mode !== 'natural');
    assert.equal(pv.sources.some((source) => source.text === '先询问再行动。'), mode === 'strict');
  }
  const f = await fixture(t);
  const { baseline, snapshot } = await retentionCaseSnapshot(f);
  const choiceId = baseline.items.find((item) => item.key === 'r101-choice').id;
  const choicePreview = await f.continuity.previewApply({
    ...WS_A, snapshotId: snapshot.snapshotId, retentionMode: 'natural', selectedItemIds: [choiceId],
  });
  assert.equal(choicePreview.ok, true, JSON.stringify(choicePreview));
  assert.equal(choicePreview.selectionExplicit, true);
  assert.deepEqual(choicePreview.effects.map((effect) => effect.group), ['choice']);
  assert.equal(choicePreview.retentionPolicy.mode, 'natural');
  const choiceApplied = await f.continuity.applyAdaptation({
    previewId: choicePreview.previewId, confirmationToken: choicePreview.confirmationToken, confirm: true,
  });
  assert.equal(choiceApplied.ok, true, JSON.stringify(choiceApplied));
  const pv = await f.persona.view();
  assert.deepEqual(pv.sources.map((source) => source.text), ['先询问再行动。']);
  assert.equal(pv.preferences.length, 0);
});
