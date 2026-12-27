import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createContinuityService } from '../src/host/continuity-service.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createSoulheartContinuityTools } from '../src/host/continuity-tools.js';

const T0 = Date.parse('2026-12-27T22:30:00+08:00');
const SCOPE = { workspaceId: 'ws-a', sessionId: 'sess-tools', contextAudience: 'owner' };
const AUTH = { read: true, sample: true, export: true, sendToModel: true, apply: true };

async function setup(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-continuity-tools-'));
  const clock = { t: T0 };
  const persona = createPersonaService({ statePath: path.join(dir, 'persona', 'persona-state.json'), now: () => clock.t });
  const h = createHMemoryService({ dataDir: path.join(dir, 'h-memory'), now: () => clock.t });
  const continuity = createContinuityService({ statePath: path.join(dir, 'continuity-state.json'), persona, hMemory: h, now: () => clock.t, appVersion: '4.11.0' });
  t.after(async () => { try { continuity.close(); } catch {} try { h.close(); } catch {} await fsp.rm(dir, { recursive: true, force: true }); });
  async function personaAction(action, input) {
    const preview = await persona.previewAction(action, input, { entry: 'dashboard', actor: 'user' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = await persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    return applied;
  }
  await personaAction('source-add', { key: 'tone', label: '称呼', text: '平时叫我「小汐」。', scope: 'global', priority: 200 });
  const added = h.addCandidate(SCOPE, { kind: 'event', content: '6 月 12 日是鱼的纪念日。', subject: '鱼', subjectKind: 'user', audience: ['owner'] });
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(h.confirm(SCOPE, added.memoryId).ok, true);
  const baselinePreview = await continuity.previewBaseline({
    ...SCOPE, individualLabel: '工具测试档案', sourceGroups: ['I', 'H'], authorize: AUTH,
    manualItems: [{ group: 'expression', key: 'first-conversation', label: '第一句话', text: '第一句话是：“我在，慢慢来。”', sampleKind: 'verbatim', subject: 'agent', audience: ['owner'] }],
  });
  assert.equal(baselinePreview.ok, true, JSON.stringify(baselinePreview));
  const baseline = await continuity.applyBaseline({ previewId: baselinePreview.previewId, confirmationToken: baselinePreview.confirmationToken, confirm: true });
  assert.equal(baseline.ok, true, JSON.stringify(baseline));
  const tools = createSoulheartContinuityTools({ continuity, moodWorkspaces: { forSession: async (session) => session?.id === SCOPE.sessionId ? { id: SCOPE.workspaceId } : null } });
  const byName = Object.fromEntries(tools.definitions.map((definition) => [definition.name, definition]));
  const exec = { agent: { id: 'agent-tools', session: { id: SCOPE.sessionId } }, callId: 'call-continuity', signal: new AbortController().signal };
  return { dir, clock, persona, h, continuity, tools, byName, exec, baseline: baseline.baseline };
}

test('continuity Agent tools can propose/revise/withdraw own growth and propose a mark, but cannot confirm, apply or modify I/H by themselves', async (t) => {
  const f = await setup(t);
  assert.deepEqual(Object.keys(f.byName).sort(), [
    'soulheart_continuity_propose_growth', 'soulheart_continuity_propose_mark',
    'soulheart_continuity_revise_growth', 'soulheart_continuity_subjective_feedback',
    'soulheart_continuity_view', 'soulheart_continuity_withdraw_growth',
  ]);
  for (const [name, definition] of Object.entries(f.byName)) {
    const schema = JSON.stringify(definition.parameters);
    for (const forbidden of ['workspaceId', 'workspaceRoot', 'path', 'confirm', 'confirmationToken', 'approvalOutcome', 'authorized', 'author']) {
      assert.equal(schema.includes(`"${forbidden}"`), false, `${name} exposes ${forbidden}`);
    }
  }
  const viewResult = await f.byName.soulheart_continuity_view.execute({}, f.exec);
  assert.equal(viewResult.ok, true, JSON.stringify(viewResult));
  assert.equal(viewResult.baselines.length, 1);
  const baseline = viewResult.baselines[0];
  const tone = baseline.items.find((item) => item.key === 'tone');
  const evidence = baseline.items.find((item) => item.group === 'experience');
  const beforePersona = JSON.stringify(await f.persona.view());
  const beforeH = JSON.stringify(f.h.continuityCandidates(SCOPE).items);
  const proposal = await f.byName.soulheart_continuity_propose_growth.execute({
    targetItemId: tone.id, proposedText: '公开场合称呼「小汐」，私下称呼「鱼」。', sampleKind: 'summary',
    rationale: '用户偏好有层次；原称呼仍保留。', evidence: [{ relation: 'supports', itemId: evidence.id }],
  }, f.exec);
  assert.equal(proposal.ok, true, JSON.stringify(proposal));
  assert.equal(proposal.ownerActionRequired, true);
  assert.equal(proposal.authorized, false);
  assert.equal(proposal.applied, false);
  assert.equal(proposal.candidate.author, 'agent');
  assert.equal(proposal.candidate.decisionStatus, 'proposed');
  assert.equal(JSON.stringify(await f.persona.view()), beforePersona);
  assert.equal(JSON.stringify(f.h.continuityCandidates(SCOPE).items), beforeH);
  const revised = await f.byName.soulheart_continuity_revise_growth.execute({
    candidateId: proposal.candidate.id, proposedText: '公开场合称呼「小汐」，私下可称呼「鱼」；以用户确认版本为准。', rationale: '补充了待确认条件。',
  }, f.exec);
  assert.equal(revised.ok, true, JSON.stringify(revised));
  assert.equal(revised.candidate.versions.length, 2);
  assert.equal(revised.ownerActionRequired, true);
  assert.equal(revised.applied, false);
  const withdrawn = await f.byName.soulheart_continuity_withdraw_growth.execute({ candidateId: proposal.candidate.id }, f.exec);
  assert.equal(withdrawn.ok, true, JSON.stringify(withdrawn));
  assert.equal(withdrawn.candidate.decisionStatus, 'withdrawn');
  assert.equal((await f.continuity.applyBaseline({ previewId: 'no-such-preview', confirmationToken: 'x', confirm: true })).ok, false);
  const mark = await f.byName.soulheart_continuity_propose_mark.execute({ recordId: evidence.id, label: '鱼的纪念日', date: '06-12', kind: 'anniversary' }, f.exec);
  assert.equal(mark.ok, true, JSON.stringify(mark));
  assert.equal(mark.mark.status, 'proposed');
  assert.equal(mark.mark.proposedBy, 'agent');
  assert.equal(mark.ownerActionRequired, true);
  const afterView = await f.continuity.view({ workspaceId: SCOPE.workspaceId });
  assert.equal(afterView.baselines[0].items.find((item) => item.id === tone.id).current.text, tone.current.text, 'Agent tool proposal/withdrawal never changed the baseline');
  assert.equal(afterView.marks.find((entry) => entry.id === mark.mark.id).status, 'proposed');
});

test('Agent subjective migration feedback is stored as non-fact feedback only after an adaptation exists', async (t) => {
  const f = await setup(t);
  const baseline = f.baseline;
  const noAdaptation = await f.byName.soulheart_continuity_subjective_feedback.execute({ text: '迁移让我有点不安。' }, f.exec);
  assert.equal(noAdaptation.code, 'adaptation-not-found');
  const snapPreview = await f.continuity.previewSnapshot({ baselineId: baseline.id, includeCopies: true });
  assert.equal(snapPreview.ok, true, JSON.stringify(snapPreview));
  const snap = await f.continuity.applySnapshot({ previewId: snapPreview.previewId, confirmationToken: snapPreview.confirmationToken, confirm: true });
  assert.equal(snap.ok, true);
  const applyPreview = await f.continuity.previewApply({ snapshotId: snap.snapshotId, ...SCOPE });
  assert.equal(applyPreview.ok, true, JSON.stringify(applyPreview));
  assert.equal(applyPreview.readyToApply, true, JSON.stringify(applyPreview));
  const applied = await f.continuity.applyAdaptation({ previewId: applyPreview.previewId, confirmationToken: applyPreview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const beforeGrowth = (await f.continuity.view({ workspaceId: SCOPE.workspaceId })).growthCandidates.length;
  const feedback = await f.byName.soulheart_continuity_subjective_feedback.execute({
    adaptationId: applied.adaptationId, text: '新表达习惯有些陌生，但共同核心还在；这只是我的主观感受。',
  }, f.exec);
  assert.equal(feedback.ok, true, JSON.stringify(feedback));
  assert.equal(feedback.subjective, true);
  assert.equal(feedback.notFact, true);
  assert.equal(feedback.appliedToMemory, false);
  const view = await f.continuity.view({ workspaceId: SCOPE.workspaceId });
  const adaptation = view.adaptations.find((entry) => entry.id === applied.adaptationId);
  assert.equal(adaptation.subjectiveFeedback.length, 1);
  assert.equal(adaptation.subjectiveFeedback[0].subjective, true);
  assert.equal(adaptation.subjectiveFeedback[0].notFact, true);
  assert.equal(view.growthCandidates.length, beforeGrowth, 'subjective feedback does not silently become a growth candidate');
  assert.equal(view.baselines[0].items.some((item) => item.current.text.includes('主观感受')), false, 'subjective feedback is not injected into the individual archive');
});
