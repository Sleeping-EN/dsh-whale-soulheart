import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import {
  createSetupWizardService,
  SETUP_WIZARD_SCHEMA_VERSION,
  SETUP_WIZARD_PREVIEW_TTL_MS,
} from '../src/host/setup-wizard-service.js';

const DAY0 = Date.parse('2026-12-31T12:00:00.000Z');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function fileSnapshot(dir) {
  const snapshot = {};
  for (const name of fs.readdirSync(dir).sort()) {
    const target = path.join(dir, name);
    if (fs.statSync(target).isFile()) snapshot[name] = fs.readFileSync(target, 'utf8');
  }
  return snapshot;
}

async function makeEnv(options = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'pa420-w5-'));
  let time = DAY0;
  const now = () => time;
  const verifyTarget = async (target, verifyOptions = {}) => {
    if (!target || typeof target.workspaceId !== 'string' || !target.workspaceId) {
      return { ok: false, code: 'target-required' };
    }
    if (Array.isArray(options.rejectSessions) && options.rejectSessions.includes(target.sessionId)) {
      return { ok: false, code: 'target-invalid', failure: { reason: 'session-missing' } };
    }
    if (verifyOptions.needSession && !target.sessionId) return { ok: false, code: 'session-required' };
    return {
      ok: true,
      verified: {
        workspaceId: target.workspaceId, sessionId: target.sessionId ?? null,
        workspaceName: '合成工作区', sessionLabel: target.sessionId ? `合成会话 ${target.sessionId}` : null,
        sessionAvailability: 'available',
      },
    };
  };
  const baseConsoleViews = createConsoleViewService({
    viewsPath: path.join(dir, 'console-views.json'), now, verifyTarget,
  });
  const consoleViews = typeof options.wrapConsoleViews === 'function'
    ? options.wrapConsoleViews(baseConsoleViews) : baseConsoleViews;
  const calls = { authorization: [], autonomy: [], integration: [], diary: [], scopeBinding: [] };
  const authorizationCenter = {
    view: async (payload) => {
      calls.authorization.push(['view', payload]);
      return {
        ok: true, rules: [{ ruleId: 'synthetic-rule' }], pendingProposals: [],
        pause: { global: { active: false }, individual: { active: false } },
      };
    },
    preview: async () => { calls.authorization.push(['preview']); return { ok: true }; },
    apply: async () => { calls.authorization.push(['apply']); return { ok: true }; },
  };
  const autonomy = {
    viewState: async (scope) => {
      calls.autonomy.push(['viewState', scope]);
      return {
        ok: true, phase: 'off', reason: 'not-authorized',
        budget: { dayKey: '2026-12-31', calls: 0, tokens: 0, costMicros: 0, timeMs: 0, limits: null },
      };
    },
    previewPolicy: async () => { calls.autonomy.push(['previewPolicy']); return { ok: true }; },
    applyPolicyPreview: async () => { calls.autonomy.push(['applyPolicyPreview']); return { ok: true }; },
  };
  const integration = {
    view: async (scope) => {
      calls.integration.push(['view', scope]);
      return {
        ok: true, onboarding: { status: 'new' },
        health: [
          { id: 'routine', module: 'A', ok: true, status: 'valid' },
          { id: 'persona', module: 'I', ok: true, status: 'empty' },
        ],
      };
    },
    onboardingPlan: async () => { calls.integration.push(['onboardingPlan']); return { ok: true }; },
    planApply: async () => { calls.integration.push(['planApply']); return { ok: true }; },
  };
  const fDiary = {
    view: async () => { calls.diary.push(['view']); throw new Error('wizard must not read diary content'); },
    summary: async () => { calls.diary.push(['summary']); return { ok: true, count: 3 }; },
  };
  const scopeBinding = {
    listChoices: async () => {
      calls.scopeBinding.push(['listChoices']);
      return {
        ok: true, revision: 1,
        candidates: [
          {
            workspaceId: 'ws_1', workspaceName: '工作区一',
            sessions: [
              { sessionId: 's1', sessionLabel: '会话一', availability: 'available', selectable: true },
              { sessionId: 's2', sessionLabel: '会话二', availability: 'available', selectable: true },
            ],
          },
          {
            workspaceId: 'ws_2', workspaceName: '工作区二',
            sessions: [{ sessionId: 's3', sessionLabel: '会话三', availability: 'available', selectable: true }],
          },
        ],
      };
    },
  };
  const wizard = options.wizard ?? createSetupWizardService({
    dataRoot: dir, now, consoleViews, authorizationCenter, autonomy, integration, fDiary, scopeBinding,
  });
  return {
    dir, consoleViews, wizard, calls, now,
    advance(ms) { time += ms; },
    viewsPath: path.join(dir, 'console-views.json'),
    statePath: path.join(dir, 'setup-wizard.json'),
  };
}

function bindPreviewOf(body) {
  const value = body && typeof body === 'object' ? body : {};
  const id = value.previewId ?? value.planId ?? null;
  return id;
}

async function applyPlan(env, preview, extra = {}) {
  return await env.wizard.apply({
    planId: preview.planId,
    confirmationToken: preview.confirmationToken,
    confirm: true,
    expectedRevision: preview.revision,
    directoryRevision: preview.directoryRevision,
    ...extra,
  });
}

async function createDirect(env, label) {
  const created = await env.consoleViews.createIndividual({ label });
  assert.equal(created.ok, true, 'direct createIndividual must work in this fixture');
  return created.individual.individualId;
}

async function bindDirect(env, individualId, workspaceId, sessionId, extra = {}) {
  const preview = await env.consoleViews.bindChannelPreview({ individualId, target: { workspaceId, sessionId } });
  assert.equal(preview.ok, true, `direct bind preview failed: ${preview.code}`);
  const applied = await env.consoleViews.bindChannelApply({ previewId: preview.previewId, ...extra });
  assert.equal(applied.ok, true, `direct bind apply failed: ${applied.code}`);
  return applied;
}

async function archiveDirect(env, individualId) {
  const catalog = await env.consoleViews.catalog();
  const archived = await env.consoleViews.applyIndividualLifecycle({
    action: 'archive', individualId, confirm: true, expectedDirectoryRevision: catalog.directoryRevision,
  });
  assert.equal(archived.ok, true, `direct archive failed: ${archived.code}`);
  return archived;
}

async function channelOf(env, workspaceId, sessionId) {
  const catalog = await env.consoleViews.catalog();
  return catalog.channels.find((channel) => channel.workspaceId === workspaceId && (channel.sessionId ?? null) === sessionId) ?? null;
}

test('W5 Q1: 跳过/暂缓只写向导状态且不建个体；预览不写任何文件；缺依赖优雅降级', async () => {
  const env = await makeEnv();
  await fsp.writeFile(path.join(env.dir, 'f-diary.json'), '{"sentinel":true}\n', 'utf8');
  await fsp.writeFile(path.join(env.dir, 'c-mood.json'), '{"sentinel":"mood"}\n', 'utf8');
  const before = fileSnapshot(env.dir);

  const answers = { fishCount: 1, fish: [{ key: 'fish-1', name: '小青' }], bindings: [] };
  const preview = await env.wizard.preview({ answers });
  assert.equal(preview.ok, true);
  assert.equal(preview.wrote, false);
  assert.equal(preview.items.length, 1);
  assert.equal(preview.items[0].kind, 'individual.create');
  assert.equal(preview.requiresReassignConfirmation, false);
  assert.deepEqual(fileSnapshot(env.dir), before, 'preview must not write any file, not even setup-wizard.json');
  assert.equal(fs.existsSync(env.viewsPath), false);

  // Q1 skipped preview: nothing is planned and nothing is created.
  const skippedPreview = await env.wizard.preview({
    answers: { skipped: true, fish: [{ key: 'fish-1', name: '不该出现' }], bindings: [{ fishKey: 'fish-1', workspaceId: 'ws_1', sessionId: 's1' }] },
  });
  assert.equal(skippedPreview.ok, true);
  assert.equal(skippedPreview.appliesNothing, true);
  assert.equal(skippedPreview.skipped, true);
  assert.deepEqual(skippedPreview.items, []);
  assert.deepEqual(fileSnapshot(env.dir), before);

  const skipped = await env.wizard.skip();
  assert.equal(skipped.ok, true);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.wroteBusiness, false);
  assert.equal(skipped.appliedToBusiness, false);
  assert.equal(fs.existsSync(env.viewsPath), false, 'skip never creates console-views.json');
  assert.equal(fileSnapshot(env.dir)['f-diary.json'], before['f-diary.json']);
  assert.equal(fileSnapshot(env.dir)['c-mood.json'], before['c-mood.json']);
  const stateAfterSkip = readJson(env.statePath);
  assert.equal(stateAfterSkip.schemaVersion, SETUP_WIZARD_SCHEMA_VERSION);
  assert.equal(stateAfterSkip.revision, 1);
  assert.equal(typeof stateAfterSkip.skippedAt, 'string');
  assert.equal(stateAfterSkip.deferredAt, null);
  assert.equal(stateAfterSkip.answers, null);
  assert.equal(typeof stateAfterSkip.updatedAt, 'string');

  const deferred = await env.wizard.defer();
  assert.equal(deferred.ok, true);
  assert.equal(deferred.applied, false);
  assert.equal(fs.existsSync(env.viewsPath), false);
  const stateAfterDefer = readJson(env.statePath);
  assert.equal(stateAfterDefer.revision, 2);
  assert.equal(typeof stateAfterDefer.deferredAt, 'string');

  const reopened = await env.wizard.reopen({ scope: { workspaceId: 'ws_1', sessionId: 's1' } });
  assert.equal(reopened.ok, true);
  assert.equal(reopened.reopened, true);
  assert.equal(reopened.view.skippedAt, null);
  assert.equal(reopened.view.deferredAt, null);
  assert.equal(reopened.view.directory.ok, true);
  assert.equal(fileSnapshot(env.dir)['console-views.json'] === undefined, true, 'reopen must not create business state');
  const stateAfterReopen = readJson(env.statePath);
  assert.equal(stateAfterReopen.revision, 3);
  assert.equal(stateAfterReopen.skippedAt, null);
  assert.equal(stateAfterReopen.deferredAt, null);

  // Missing optional dependencies degrade to capabilities=false / reasons, not throws.
  const bareDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'pa420-w5-bare-'));
  const bare = createSetupWizardService({ dataRoot: bareDir, now: () => DAY0 });
  const bareView = await bare.view();
  assert.equal(bareView.ok, true);
  assert.equal(bareView.directory.ok, false);
  assert.equal(bareView.capabilities.consoleViews, false);
  assert.equal(bareView.capabilities.createIndividual, false);
  assert.equal(bareView.candidatesState.ok, false);
  assert.equal(bareView.existingSetup.available, false);
  assert.equal(bareView.fDiary.ownerOnly, true);
  const barePreview = await bare.preview({ answers });
  assert.equal(barePreview.ok, false);
  assert.equal(barePreview.code, 'console-service-unavailable');
  const bareSkip = await bare.skip();
  assert.equal(bareSkip.ok, true);
  assert.equal(bareSkip.wroteBusiness, false);
});

test('W5 Q1/Q2: 预览只读；apply 需 confirm/令牌/未过期/目录修订一致；同名用短 ID 区分；个体名可空', async () => {
  const env = await makeEnv();
  const preview = await env.wizard.preview({
    answers: {
      fishCount: 2,
      fish: [{ key: 'a', name: '小白' }, { key: 'b', name: '小白' }],
      bindings: [],
    },
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.items.length, 2);
  assert.equal(preview.items[0].after.sameNameCount, 0);
  assert.equal(preview.items[1].after.sameNameCount, 1);
  assert.ok(preview.items[1].warnings.includes('duplicate-name-allowed-short-id-distinguishes'));
  assert.equal(fs.existsSync(env.viewsPath), false, 'preview does not create business state');

  const noConfirm = await env.wizard.apply({ planId: preview.planId, confirmationToken: preview.confirmationToken });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const badToken = await env.wizard.apply({ planId: preview.planId, confirmationToken: 'wrong', confirm: true });
  assert.equal(badToken.ok, false);
  assert.equal(badToken.code, 'confirmation-token-invalid');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const wrongDirectory = await env.wizard.apply({
    planId: preview.planId, confirmationToken: preview.confirmationToken, confirm: true,
    directoryRevision: preview.directoryRevision + 1,
  });
  assert.equal(wrongDirectory.ok, false);
  assert.equal(wrongDirectory.code, 'preview-stale');
  assert.equal(wrongDirectory.reason, 'expected-directory-revision-mismatch');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const wrongWizardRevision = await env.wizard.apply({
    planId: preview.planId, confirmationToken: preview.confirmationToken, confirm: true,
    expectedRevision: preview.revision + 5,
  });
  assert.equal(wrongWizardRevision.ok, false);
  assert.equal(wrongWizardRevision.code, 'preview-stale');
  assert.equal(wrongWizardRevision.reason, 'expected-wizard-revision-mismatch');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const applied = await applyPlan(env, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.appliedCount, 2);
  assert.equal(applied.readback.ok, true);
  const catalog = await env.consoleViews.catalog();
  assert.equal(catalog.individuals.length, 2);
  const names = catalog.individuals.map((fish) => fish.label);
  assert.deepEqual(names, ['小白', '小白']);
  const ids = catalog.individuals.map((fish) => fish.individualId);
  const tails = catalog.individuals.map((fish) => fish.shortId);
  assert.equal(new Set(ids).size, 2);
  assert.equal(new Set(tails).size, 2, 'same-name individuals must stay distinguishable by short id');
  assert.equal(applied.readback.individuals.length, 2);
  assert.equal(readJson(env.statePath).answers.fish.length, 2);
  // No other business files were created or changed by the wizard.
  const files = Object.keys(fileSnapshot(env.dir)).sort();
  assert.deepEqual(files, ['console-views.json', 'setup-wizard.json']);

  // Unnamed fish: existing createIndividual accepts label null; preview shows unnamed.
  const unnamedPreview = await env.wizard.preview({ answers: { fishCount: 1 } });
  assert.equal(unnamedPreview.ok, true);
  assert.equal(unnamedPreview.items.length, 1);
  assert.equal(unnamedPreview.items[0].after.label, null);
  const unnamedApplied = await applyPlan(env, unnamedPreview);
  assert.equal(unnamedApplied.ok, true);
  const afterUnnamed = await env.consoleViews.catalog();
  const unnamed = afterUnnamed.individuals.find((fish) => fish.label === null);
  assert.ok(unnamed, 'unnamed individual must exist with label null');

  // Expired preview: advance past TTL and confirm nothing is written.
  const expiring = await env.wizard.preview({ answers: { fishCount: 1, fish: [{ key: 'late', name: '过期鱼' }] } });
  const beforeCount = (await env.consoleViews.catalog()).individuals.length;
  env.advance(SETUP_WIZARD_PREVIEW_TTL_MS + 1);
  const expired = await applyPlan(env, expiring);
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');
  assert.equal((await env.consoleViews.catalog()).individuals.length, beforeCount);

  // Directory revision change (another valid write) invalidates the preview with zero writes.
  const stale = await env.wizard.preview({ answers: { fishCount: 1, fish: [{ key: 'stale', name: '不该创建' }] } });
  await createDirect(env, '外部鱼');
  const staleResult = await applyPlan(env, stale);
  assert.equal(staleResult.ok, false);
  assert.equal(staleResult.code, 'preview-stale');
  const afterStale = await env.consoleViews.catalog();
  assert.equal(afterStale.individuals.some((fish) => fish.label === '不该创建'), false);
  assert.equal(afterStale.individuals.length, beforeCount + 1, 'only the external fish was added');

  // Wizard state revision change (skip) also invalidates an older preview.
  const fresh = await env.wizard.preview({ answers: { fishCount: 1, fish: [{ key: 'wizrev', name: '版本变了的鱼' }] } });
  await env.wizard.defer();
  const wizardRev = await applyPlan(env, fresh);
  assert.equal(wizardRev.ok, false);
  assert.equal(wizardRev.code, 'preview-stale');
  assert.equal((await env.consoleViews.catalog()).individuals.some((fish) => fish.label === '版本变了的鱼'), false);
});

test('W5 Q3: 一鱼多对话、一对话至多一鱼冲突需再次确认、目标归档与绑定变化零写入', async () => {
  const env = await makeEnv();
  const fishA = await createDirect(env, '甲鱼');
  await bindDirect(env, fishA, 'ws_1', 's1');
  const catalogBefore = await env.consoleViews.catalog();
  const beforeTails = new Set(catalogBefore.individuals.map((fish) => fish.individualId));

  const preview = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'b', name: '乙鱼' }],
      bindings: [
        { fishKey: 'b', workspaceId: 'ws_1', sessionId: 's2' },
        { fishKey: 'b', workspaceId: 'ws_1', sessionId: 's3' },
        { fishKey: 'b', workspaceId: 'ws_1', sessionId: 's1' },
      ],
    },
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.requiresReassignConfirmation, true);
  assert.equal(preview.conflicts.length, 1);
  assert.equal(preview.conflicts[0].workspaceId, 'ws_1');
  assert.equal(preview.conflicts[0].sessionId, 's1');
  assert.equal(preview.conflicts[0].existingOwnerId, fishA);
  assert.equal(preview.items.filter((item) => item.kind === 'channel.bind').length, 3);
  assert.equal(preview.items.filter((item) => item.kind === 'channel.bind' && item.conflict).length, 1);

  // Without explicit reassign confirmation nothing is written, not even the new fish.
  const unconfirmed = await applyPlan(env, preview);
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.code, 'channel-conflict-requires-confirmation');
  assert.equal(unconfirmed.wrote, false);
  assert.deepEqual(
    (await env.consoleViews.catalog()).individuals.map((fish) => fish.individualId).filter((id) => !beforeTails.has(id)),
    [],
  );

  const applied = await applyPlan(env, preview, { reassignConfirmed: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const catalog = await env.consoleViews.catalog();
  const fishB = catalog.individuals.find((fish) => fish.label === '乙鱼');
  assert.ok(fishB);
  const c1 = catalog.channels.find((channel) => channel.sessionId === 's1');
  const c2 = catalog.channels.find((channel) => channel.sessionId === 's2');
  const c3 = catalog.channels.find((channel) => channel.sessionId === 's3');
  assert.equal(c1.individualId, fishB.individualId);
  assert.equal(c2.individualId, fishB.individualId);
  assert.equal(c3.individualId, fishB.individualId);
  assert.equal(catalog.individuals.find((fish) => fish.individualId === fishA).status, 'active');
  assert.equal(applied.items.filter((item) => item.kind === 'channel.bind' && item.status === 'applied').length, 3);

  // A target already archived fails preview and never produces a plan.
  const fishArchived = await createDirect(env, '归档鱼');
  await archiveDirect(env, fishArchived);
  const archivedPreview = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'old', existingId: fishArchived, name: '改名也没用' }],
      bindings: [],
    },
  });
  assert.equal(archivedPreview.ok, false);
  assert.equal(archivedPreview.code, 'individual-archived');
  assert.equal(archivedPreview.wrote, false);

  // Preview then external binding change → stale, zero writes.
  const changing = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'c', name: '丙鱼' }],
      bindings: [{ fishKey: 'c', workspaceId: 'ws_2', sessionId: 's4' }],
    },
  });
  assert.equal(changing.ok, true);
  const fishD = await createDirect(env, '外部绑定鱼');
  await bindDirect(env, fishD, 'ws_2', 's4');
  const beforeIds = new Set((await env.consoleViews.catalog()).individuals.map((fish) => fish.individualId));
  const stale = await applyPlan(env, changing);
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  const after = await env.consoleViews.catalog();
  assert.equal(after.individuals.some((fish) => fish.label === '丙鱼'), false);
  assert.deepEqual(after.individuals.map((fish) => fish.individualId).filter((id) => !beforeIds.has(id)), []);
});

test('W5 提案: 仅 pending-owner，不写业务；拒绝/暂缓/无 confirm 不应用；修改后重新预览再确认', async () => {
  const env = await makeEnv();
  const rationale = '她希望先有一条自己的鱼，再慢慢接入对话。';
  const first = await env.wizard.propose({
    source: 'agent', rationale,
    items: [{ kind: 'individual.create', key: 'fish-1', name: '小鱼' }],
  });
  assert.equal(first.ok, true);
  assert.equal(first.status, 'pending-owner');
  assert.equal(first.agentCannotConfirm, true);
  assert.equal(first.cannotApply, true);
  assert.equal(first.wroteBusiness, false);
  assert.equal(fs.existsSync(env.viewsPath), false, 'a proposal must not create business state');
  assert.equal(readJson(env.statePath).proposals.length, 1);
  assert.equal(readJson(env.statePath).proposals[0].status, 'pending-owner');

  const view = await env.wizard.view();
  assert.equal(view.pendingProposalCount, 1);
  assert.equal(view.proposals[0].proposalId, first.proposalId);
  assert.equal(view.proposals[0].agentCannotConfirm, true);

  // Proposal validation / source guards.
  const ownerPropose = await env.wizard.propose({ source: 'owner', rationale, items: [{ kind: 'capability.none' }] });
  assert.equal(ownerPropose.code, 'propose-source-not-allowed');
  const noRationale = await env.wizard.propose({ source: 'agent', items: [{ kind: 'capability.none' }] });
  assert.equal(noRationale.code, 'rationale-required');
  const badItem = await env.wizard.propose({ source: 'agent', rationale, items: [{ kind: 'grant.everything' }] });
  assert.equal(badItem.code, 'proposal-item-unsupported');
  const noItems = await env.wizard.propose({ source: 'agent', rationale, items: [] });
  assert.equal(noItems.code, 'proposal-items-required');

  // Reject needs confirm and never writes business state.
  const rejectNoConfirm = await env.wizard.decideProposal({ proposalId: first.proposalId, action: 'reject' });
  assert.equal(rejectNoConfirm.code, 'confirmation-required');
  const rejected = await env.wizard.decideProposal({ proposalId: first.proposalId, action: 'reject', confirm: true });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.applied, false);
  assert.equal(rejected.wroteBusiness, false);
  assert.equal(fs.existsSync(env.viewsPath), false);
  const stateAfterReject = readJson(env.statePath);
  assert.equal(stateAfterReject.proposals[0].status, 'rejected');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const acceptAfterReject = await env.wizard.decideProposal({ proposalId: first.proposalId, action: 'accept', confirm: true });
  assert.equal(acceptAfterReject.ok, false);
  assert.equal(acceptAfterReject.code, 'proposal-not-pending');
  const previewAfterReject = await env.wizard.preview({
    proposalId: first.proposalId,
    answers: { fishCount: 1, fish: [{ key: 'fish-1', name: '小鱼' }] },
  });
  assert.equal(previewAfterReject.ok, false);
  assert.equal(previewAfterReject.code, 'proposal-not-pending');

  // Deferral keeps the proposal available; owner can modify and re-preview.
  const second = await env.wizard.propose({
    source: 'agent', rationale,
    items: [
      { kind: 'individual.create', key: 'fish-1', name: '提案名' },
      { kind: 'capability.none' },
    ],
  });
  const deferred = await env.wizard.decideProposal({ proposalId: second.proposalId, action: 'defer', confirm: true });
  assert.equal(deferred.ok, true);
  assert.equal(deferred.status, 'deferred');
  assert.equal(deferred.applied, false);
  assert.equal(fs.existsSync(env.viewsPath), false);

  const modifiedAnswers = {
    fishCount: 1,
    fish: [{ key: 'fish-1', name: '我改过的名字' }],
    bindings: [{ fishKey: 'fish-1', workspaceId: 'ws_1', sessionId: 's1' }],
  };
  const modifiedPreview = await env.wizard.preview({ proposalId: second.proposalId, answers: modifiedAnswers });
  assert.equal(modifiedPreview.ok, true);
  assert.equal(modifiedPreview.proposalId, second.proposalId);
  assert.equal(modifiedPreview.items.find((item) => item.kind === 'individual.create').after.label, '我改过的名字');

  const acceptWithoutPreview = await env.wizard.decideProposal({ proposalId: second.proposalId, action: 'accept', confirm: true });
  assert.equal(acceptWithoutPreview.code, 'preview-required');
  const acceptAgent = await env.wizard.decideProposal({
    proposalId: second.proposalId, action: 'accept', confirm: true,
    planId: modifiedPreview.planId, confirmationToken: modifiedPreview.confirmationToken, source: 'agent',
  });
  assert.equal(acceptAgent.code, 'agent-cannot-decide');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const accepted = await env.wizard.decideProposal({
    proposalId: second.proposalId, action: 'accept', confirm: true,
    planId: modifiedPreview.planId, confirmationToken: modifiedPreview.confirmationToken,
    expectedRevision: modifiedPreview.revision, directoryRevision: modifiedPreview.directoryRevision,
  });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  assert.equal(accepted.proposalStatus, 'accepted');
  assert.equal(accepted.status, 'applied');
  const catalog = await env.consoleViews.catalog();
  const createdFish = catalog.individuals.find((fish) => fish.label === '我改过的名字');
  assert.ok(createdFish, 'modified proposal answers are applied, not the original items');
  assert.equal(catalog.channels.find((channel) => channel.sessionId === 's1').individualId, createdFish.individualId);
  const state = readJson(env.statePath);
  assert.equal(state.proposals.find((entry) => entry.proposalId === second.proposalId).status, 'accepted');
  assert.equal(state.answers.fish[0].name, '我改过的名字');

  // Agent-source preview can never be accepted by the owner path either.
  const third = await env.wizard.propose({
    source: 'model', rationale,
    items: [{ kind: 'individual.create', key: 'fish-1', name: '模型提案鱼' }],
  });
  const agentPreview = await env.wizard.preview({
    proposalId: third.proposalId, source: 'agent',
    answers: { fishCount: 1, fish: [{ key: 'fish-1', name: '模型提案鱼' }] },
  });
  assert.equal(agentPreview.ok, true);
  assert.equal(agentPreview.source, 'agent');
  const acceptAgentPlan = await env.wizard.decideProposal({
    proposalId: third.proposalId, action: 'accept', confirm: true,
    planId: agentPreview.planId, confirmationToken: agentPreview.confirmationToken,
  });
  assert.equal(acceptAgentPlan.ok, false);
  assert.equal(acceptAgentPlan.code, 'agent-cannot-apply');
  assert.equal((await env.consoleViews.catalog()).individuals.some((fish) => fish.label === '模型提案鱼'), false);
  assert.equal(readJson(env.statePath).proposals.find((entry) => entry.proposalId === third.proposalId).status, 'pending-owner');

  const ownerPreview = await env.wizard.preview({
    proposalId: third.proposalId,
    answers: { fishCount: 1, fish: [{ key: 'fish-1', name: '模型提案鱼' }] },
  });
  const acceptedThird = await env.wizard.decideProposal({
    proposalId: third.proposalId, action: 'accept', confirm: true,
    planId: ownerPreview.planId, confirmationToken: ownerPreview.confirmationToken,
  });
  assert.equal(acceptedThird.ok, true, JSON.stringify(acceptedThird));
  assert.equal(acceptedThird.proposalStatus, 'accepted');
});

test('W5 apply 守卫: 取消、agent 标记、agent 来源方案、重复确认幂等', async () => {
  const env = await makeEnv();
  const answers = { fishCount: 1, fish: [{ key: 'f', name: '幂等鱼' }], bindings: [] };

  // Cancel preview: never applies and cannot be applied later.
  const cancelled = await env.wizard.preview({ answers });
  const cancel = await env.wizard.cancelPreview({ previewId: cancelled.previewId });
  assert.equal(cancel.ok, true);
  assert.equal(cancel.cancelled, true);
  assert.equal(cancel.applied, false);
  assert.equal(cancel.wrote, false);
  const cancelAgain = await env.wizard.cancelPreview({ previewId: cancelled.previewId });
  assert.equal(cancelAgain.ok, true);
  assert.equal(cancelAgain.already, true);
  const applyCancelled = await applyPlan(env, cancelled);
  assert.equal(applyCancelled.ok, false);
  assert.equal(applyCancelled.code, 'preview-cancelled');
  assert.equal(fs.existsSync(env.viewsPath), false);

  // Agent-marked apply/source guards (zero writes).
  const ownerPlan = await env.wizard.preview({ answers });
  const agentApply = await applyPlan(env, ownerPlan, { agent: true });
  assert.equal(agentApply.ok, false);
  assert.equal(agentApply.code, 'agent-cannot-apply');
  assert.equal(fs.existsSync(env.viewsPath), false);
  const agentSourceApply = await applyPlan(env, ownerPlan, { source: 'agent' });
  assert.equal(agentSourceApply.ok, false);
  assert.equal(agentSourceApply.code, 'agent-cannot-apply');
  assert.equal(fs.existsSync(env.viewsPath), false);
  const agentUndo = await env.wizard.undo({ planId: ownerPlan.planId, confirm: true, source: 'agent' });
  assert.equal(agentUndo.ok, false);
  assert.equal(agentUndo.code, 'agent-cannot-undo');
  assert.equal(fs.existsSync(env.viewsPath), false);

  const agentPreview = await env.wizard.preview({ answers, source: 'agent' });
  assert.equal(agentPreview.ok, true);
  assert.equal(agentPreview.source, 'agent');
  const agentPlanApply = await applyPlan(env, agentPreview);
  assert.equal(agentPlanApply.ok, false);
  assert.equal(agentPlanApply.code, 'agent-cannot-apply');
  assert.equal(agentPlanApply.reason, 'preview-is-agent-source');
  assert.equal(fs.existsSync(env.viewsPath), false);

  // Real apply, then idempotent replay: no double writes, same directory/wizard revision.
  const applied = await applyPlan(env, ownerPlan);
  assert.equal(applied.ok, true);
  assert.equal(applied.idempotent, false);
  const afterFirst = await env.consoleViews.catalog();
  const stateAfterFirst = readJson(env.statePath);
  const replay = await applyPlan(env, ownerPlan);
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.items[0].fishId, applied.items[0].fishId);
  const afterReplay = await env.consoleViews.catalog();
  assert.equal(afterReplay.individuals.length, afterFirst.individuals.length);
  assert.equal(afterReplay.directoryRevision, afterFirst.directoryRevision);
  assert.equal(readJson(env.statePath).revision, stateAfterFirst.revision);
  assert.equal((await env.wizard.undo({ planId: ownerPlan.planId, confirm: false })).code, 'confirmation-required');
});

test('W5 部分失败: 逐项记录状态与撤销方式；回退只处理本批', async () => {
  let bindAttempts = 0;
  const env = await makeEnv({
    wrapConsoleViews: (base) => ({
      ...base,
      bindChannelApply: async (payload) => {
        bindAttempts += 1;
        if (bindAttempts === 1) return { ok: false, code: 'synthetic-bind-failed' };
        return await base.bindChannelApply(payload);
      },
    }),
  });
  // First bind attempt fails; second would also be skipped after the first failure.
  const preview = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'f', name: '部分失败鱼' }],
      bindings: [
        { fishKey: 'f', workspaceId: 'ws_1', sessionId: 's1' },
        { fishKey: 'f', workspaceId: 'ws_1', sessionId: 's2' },
      ],
    },
  });
  assert.equal(preview.ok, true);
  const applied = await applyPlan(env, preview);
  assert.equal(applied.ok, false);
  assert.equal(applied.status, 'partial');
  assert.equal(applied.code, 'wizard-apply-partial');
  assert.equal(applied.applied, false);
  assert.equal(applied.appliedCount, 1);
  assert.equal(applied.failedCount, 1);
  assert.equal(applied.skippedCount, 1);
  const statuses = applied.items.map((item) => item.status);
  assert.deepEqual(statuses.sort(), ['applied', 'failed', 'skipped']);
  const failed = applied.items.find((item) => item.status === 'failed');
  assert.equal(failed.error.code, 'synthetic-bind-failed');
  const appliedCreate = applied.items.find((item) => item.kind === 'individual.create');
  assert.equal(appliedCreate.status, 'applied');
  assert.equal(appliedCreate.undo.kind, 'archive-individual');
  assert.equal(applied.undo.available, true);
  assert.equal(applied.items.find((item) => item.kind === 'channel.bind' && item.status === 'failed').undo.kind, 'unbind-channel');
  // Idempotent replay of a partial result does not retry writes.
  const replay = await applyPlan(env, preview);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.status, 'partial');

  const undo = await env.wizard.undo({ planId: preview.planId, confirm: true });
  assert.equal(undo.ok, true);
  assert.equal(undo.status, 'undone');
  assert.equal(undo.undoneCount, 1);
  const catalog = await env.consoleViews.catalog();
  const fish = catalog.individuals.find((entry) => entry.label === '部分失败鱼');
  assert.equal(fish.status, 'archived', 'created fish is archived (recoverable), not deleted');
  assert.equal(catalog.channels.some((channel) => channel.status === 'active' && channel.individualId === fish.individualId), false);
});

test('W5 撤销: 只回退本批仍可逆项；重新绑定、外部改名、外部解绑与不可逆都如实记录', async () => {
  const env = await makeEnv();
  const existing = await createDirect(env, '旧名');
  await bindDirect(env, existing, 'ws_1', 's1');

  // Batch 1: create X, rename existing fish, bind new fish to s2, no-op binding to s1.
  const batch1 = await env.wizard.preview({
    answers: {
      fishCount: 2,
      fish: [
        { key: 'new', name: '小青' },
        { key: 'old', existingId: existing, name: '新名' },
      ],
      bindings: [
        { fishKey: 'new', workspaceId: 'ws_1', sessionId: 's2' },
        { fishKey: 'old', workspaceId: 'ws_1', sessionId: 's1' },
      ],
    },
  });
  assert.equal(batch1.ok, true);
  const noopBinding = batch1.items.find((item) => item.kind === 'channel.bind' && item.noop);
  assert.ok(noopBinding, 'already-bound conversation is a no-op, not a conflict');
  assert.equal(batch1.requiresReassignConfirmation, false);
  const applied1 = await applyPlan(env, batch1);
  assert.equal(applied1.ok, true, JSON.stringify(applied1));
  const cat1 = await env.consoleViews.catalog();
  const x1 = cat1.individuals.find((fish) => fish.label === '小青');
  assert.ok(x1);
  assert.equal(cat1.individuals.find((fish) => fish.individualId === existing).label, '新名');
  assert.equal((await channelOf(env, 'ws_1', 's2')).individualId, x1.individualId);

  const undo1 = await env.wizard.undo({ planId: batch1.planId, confirm: true });
  assert.equal(undo1.ok, true, JSON.stringify(undo1));
  assert.equal(undo1.status, 'undone');
  assert.equal(undo1.blockedCount, 0);
  const cat2 = await env.consoleViews.catalog();
  assert.equal(cat2.individuals.find((fish) => fish.individualId === existing).label, '旧名');
  assert.equal(cat2.individuals.find((fish) => fish.individualId === x1.individualId).status, 'archived');
  assert.equal((await channelOf(env, 'ws_1', 's2')).status, 'unbound');
  assert.equal((await channelOf(env, 'ws_1', 's1')).individualId, existing, 'no-op binding is untouched by undo');
  const undoReplay = await env.wizard.undo({ planId: batch1.planId, confirm: true });
  assert.equal(undoReplay.ok, true);
  assert.equal(undoReplay.idempotent, true);

  // Batch 2: external rename of the created fish blocks only that item.
  const batch2 = await env.wizard.preview({
    answers: {
      fishCount: 2,
      fish: [
        { key: 'new', name: '小蓝' },
        { key: 'old', existingId: existing, name: '第二次改名' },
      ],
      bindings: [{ fishKey: 'new', workspaceId: 'ws_1', sessionId: 's2' }],
    },
  });
  const applied2 = await applyPlan(env, batch2);
  assert.equal(applied2.ok, true);
  const cat3 = await env.consoleViews.catalog();
  const y = cat3.individuals.find((fish) => fish.label === '小蓝');
  assert.ok(y);
  await env.consoleViews.setIndividualDisplay({ individualId: y.individualId, label: '用户后来改的名' });
  const undo2 = await env.wizard.undo({ planId: batch2.planId, confirm: true });
  assert.equal(undo2.ok, true);
  assert.equal(undo2.status, 'partially-undone');
  assert.equal(undo2.blockedCount, 1);
  const blocked2 = undo2.items.find((entry) => entry.undone !== true);
  assert.equal(blocked2.reason, 'edited-after-apply');
  const cat4 = await env.consoleViews.catalog();
  assert.equal(cat4.individuals.find((fish) => fish.individualId === y.individualId).label, '用户后来改的名');
  assert.equal(cat4.individuals.find((fish) => fish.individualId === y.individualId).status, 'active');
  assert.equal(cat4.individuals.find((fish) => fish.individualId === existing).label, '旧名');
  assert.equal((await channelOf(env, 'ws_1', 's2')).status, 'unbound');

  // Batch 3: external unbind counts as already reverted; the created fish is archived.
  const batch3 = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'new', name: '小绿' }],
      bindings: [{ fishKey: 'new', workspaceId: 'ws_1', sessionId: 's2' }],
    },
  });
  const applied3 = await applyPlan(env, batch3);
  assert.equal(applied3.ok, true);
  const cat5 = await env.consoleViews.catalog();
  const z = cat5.individuals.find((fish) => fish.label === '小绿');
  await env.consoleViews.unbindChannel({
    target: { workspaceId: 'ws_1', sessionId: 's2' }, expectedDirectoryRevision: cat5.directoryRevision,
  });
  const undo3 = await env.wizard.undo({ planId: batch3.planId, confirm: true });
  assert.equal(undo3.status, 'undone');
  const already = undo3.items.find((entry) => entry.kind === 'channel.bind');
  assert.equal(already.already, true);
  assert.equal((await env.consoleViews.catalog()).individuals.find((fish) => fish.individualId === z.individualId).status, 'archived');

  // Batch 4: reassignment is restored to the previous owner when still available.
  const batch4 = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'new', name: '小紫' }],
      bindings: [{ fishKey: 'new', workspaceId: 'ws_1', sessionId: 's1' }],
    },
  });
  assert.equal(batch4.ok, true);
  assert.equal(batch4.requiresReassignConfirmation, true);
  const applied4 = await applyPlan(env, batch4, { reassignConfirmed: true });
  assert.equal(applied4.ok, true, JSON.stringify(applied4));
  const cat6 = await env.consoleViews.catalog();
  const w = cat6.individuals.find((fish) => fish.label === '小紫');
  assert.equal((await channelOf(env, 'ws_1', 's1')).individualId, w.individualId);
  const undo4 = await env.wizard.undo({ planId: batch4.planId, confirm: true });
  assert.equal(undo4.ok, true, JSON.stringify(undo4));
  assert.equal(undo4.status, 'undone');
  assert.equal((await channelOf(env, 'ws_1', 's1')).individualId, existing);
  assert.equal((await env.consoleViews.catalog()).individuals.find((fish) => fish.individualId === w.individualId).status, 'archived');

  // Batch 5: external rebound after apply blocks the binding undo; the created fish can still be archived.
  const batch5 = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'new', name: '小橙' }],
      bindings: [{ fishKey: 'new', workspaceId: 'ws_1', sessionId: 's1' }],
    },
  });
  const applied5 = await applyPlan(env, batch5, { reassignConfirmed: true });
  assert.equal(applied5.ok, true, JSON.stringify(applied5));
  const cat7 = await env.consoleViews.catalog();
  const v = cat7.individuals.find((fish) => fish.label === '小橙');
  assert.equal((await channelOf(env, 'ws_1', 's1')).individualId, v.individualId);
  // Someone rebinds s1 back to the original fish after the wizard.
  const rebindPreview = await env.consoleViews.bindChannelPreview({ individualId: existing, target: { workspaceId: 'ws_1', sessionId: 's1' } });
  assert.equal(rebindPreview.ok, true);
  assert.equal(rebindPreview.conflict, true);
  const rebound = await env.consoleViews.bindChannelApply({ previewId: rebindPreview.previewId, reassignConfirmed: true });
  assert.equal(rebound.ok, true);
  const undo5 = await env.wizard.undo({ planId: batch5.planId, confirm: true });
  assert.equal(undo5.status, 'partially-undone');
  const blockedBinding = undo5.items.find((entry) => entry.kind === 'channel.bind');
  assert.equal(blockedBinding.undone, false);
  assert.equal(blockedBinding.reason, 'binding-changed-after-apply');
  const cat8 = await env.consoleViews.catalog();
  assert.equal(cat8.individuals.find((fish) => fish.individualId === v.individualId).status, 'archived');
  assert.equal((await channelOf(env, 'ws_1', 's1')).individualId, existing);
});

test('W5 Q4/Q5: 只展示与说明，不授权/不启用/不改预算与静默；F owner 日记不读正文', async () => {
  const env = await makeEnv();
  await createDirect(env, '已有鱼');
  const view = await env.wizard.view({ scope: { workspaceId: 'ws_1', sessionId: 's1' } });
  assert.equal(view.ok, true);
  assert.equal(view.existingSetup.available, true);
  assert.equal(view.existingSetup.health.length, 2);
  assert.equal(view.existingSetup.onboarding, 'new');
  assert.equal(view.permissions.available, true);
  assert.equal(view.permissions.ok, true);
  assert.equal(view.permissions.rulesCount, 1);
  assert.equal(view.autonomy.ok, true);
  assert.equal(view.autonomy.phase, 'off');
  assert.equal(view.autonomy.budget.calls, 0);
  assert.equal(view.fDiary.ownerOnly, true);
  assert.equal(view.fDiary.contentRead, false);
  assert.equal(view.operator.q5.defaultNoExpansion, true);
  assert.deepEqual(view.operator.q5.entries.map((entry) => entry.id), ['permissions', 'budget', 'quiet', 'stop', 'diary']);
  assert.equal(view.candidates[0].workspaceId, 'ws_1');
  assert.equal(view.candidates[0].sessions.length, 2);
  assert.deepEqual(env.calls.diary, [], 'view must not read diary content or counts');

  const answers = {
    fishCount: 1,
    fish: [{ key: 'f', name: '自主鱼' }],
    bindings: [{ fishKey: 'f', workspaceId: 'ws_1', sessionId: 's1' }],
    existing: { keepPersona: true, keepMemory: true, reportedPersonaPlugin: true, reportedMemoryPlugin: false },
    // These are deliberately ignored: Q5 never grants, enables, expands or budgets.
    autonomy: { requested: ['authorization.grant', 'budget.expand', 'quiet.disable'], permissions: 'grant-all', expanded: true },
    permissions: { grant: '*', budget: 999999 },
  };
  const preview = await env.wizard.preview({ answers });
  assert.equal(preview.ok, true);
  assert.equal(preview.notes.existingSetup.keepPersona, true);
  assert.equal(preview.notes.existingSetup.keepMemory, true);
  assert.equal(preview.notes.existingSetup.appliesChanges, false);
  assert.equal(preview.notes.autonomy.expanded, false);
  assert.deepEqual(preview.notes.autonomy.requested, []);
  assert.equal(preview.items.some((item) => String(item.kind).includes('capability')), false);
  assert.equal(preview.items.some((item) => String(item.kind).includes('grant')), false);
  assert.equal(preview.items.some((item) => String(item.kind).includes('budget')), false);
  const applied = await applyPlan(env, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(readJson(env.statePath).answers.autonomy.expanded, false);
  assert.deepEqual(readJson(env.statePath).answers.autonomy.requested, []);
  assert.equal(readJson(env.statePath).answers.permissions, undefined);
  const callsAfter = JSON.stringify(env.calls);
  assert.equal(env.calls.authorization.filter((entry) => entry[0] !== 'view').length, 0);
  assert.equal(env.calls.autonomy.filter((entry) => entry[0] !== 'viewState').length, 0);
  assert.equal(env.calls.integration.filter((entry) => entry[0] !== 'view').length, 0);
  assert.deepEqual(env.calls.diary, []);
  assert.ok(callsAfter.includes('viewState'));
});

test('W5 状态文件: 损坏不覆盖、不写业务；修订递增、answers 记录、提案历史', async () => {
  const env = await makeEnv();
  assert.equal((await env.wizard.skip()).ok, true);
  assert.equal((await env.wizard.defer()).ok, true);
  assert.equal((await env.wizard.reopen()).ok, true);
  const proposed = await env.wizard.propose({ source: 'agent', rationale: '先建一条鱼', items: [{ kind: 'individual.create', key: 'f', name: '提案鱼' }] });
  assert.equal(proposed.ok, true);
  const state = readJson(env.statePath);
  assert.equal(state.schemaVersion, 1);
  assert.equal(state.revision, 4);
  assert.equal(state.proposals.length, 1);
  assert.equal(fs.existsSync(env.viewsPath), false);

  // Corrupt wizard state: view degrades with a warning; skip refuses and does not overwrite.
  const corrupt = '{ this is not json';
  await fsp.writeFile(env.statePath, corrupt, 'utf8');
  const view = await env.wizard.view();
  assert.equal(view.ok, true);
  assert.ok(view.warnings.includes('wizard-state-invalid'));
  assert.equal(view.capabilities.stateFile.ok, false);
  const skip = await env.wizard.skip();
  assert.equal(skip.ok, false);
  assert.equal(skip.code, 'wizard-state-invalid');
  assert.equal(fs.readFileSync(env.statePath, 'utf8'), corrupt, 'corrupt state must not be silently overwritten');
  // Preview/apply still work (in-memory); the state warning is reported instead of hiding it.
  const preview = await env.wizard.preview({ answers: { fishCount: 1, fish: [{ key: 'f', name: '损坏状态也能继续' }] } });
  assert.equal(preview.ok, true);
  const applied = await applyPlan(env, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.stateWarning, 'wizard-state-invalid');
  assert.equal(fs.readFileSync(env.statePath, 'utf8'), corrupt);
  assert.equal(fs.existsSync(env.viewsPath), true);

  // Invalid payloads are rejected without writes.
  const invalidAnswers = await env.wizard.preview({ answers: { fish: [{ key: 'a', name: 'x' }, { key: 'a', name: 'y' }] } });
  assert.equal(invalidAnswers.ok, false);
  assert.equal(invalidAnswers.code, 'fish-key-duplicate');
  const missingFish = await env.wizard.preview({ answers: { bindings: [{ fishKey: 'missing', workspaceId: 'ws_1', sessionId: 's1' }] } });
  assert.equal(missingFish.ok, false);
  assert.equal(missingFish.code, 'binding-fish-unknown');
  const duplicateTarget = await env.wizard.preview({
    answers: {
      fishCount: 2, fish: [{ key: 'a' }, { key: 'b' }],
      bindings: [{ fishKey: 'a', workspaceId: 'ws_1', sessionId: 's1' }, { fishKey: 'b', workspaceId: 'ws_1', sessionId: 's1' }],
    },
  });
  assert.equal(duplicateTarget.ok, false);
  assert.equal(duplicateTarget.code, 'binding-target-duplicate');
  const badCount = await env.wizard.preview({ answers: { fishCount: 999 } });
  assert.equal(badCount.ok, false);
  assert.equal(badCount.code, 'fish-count-too-large');
});

test('W5 plan view: 预览项字段、过期时间与 readback 形状', async () => {
  const env = await makeEnv();
  const preview = await env.wizard.preview({
    answers: {
      fishCount: 1,
      fish: [{ key: 'f', name: '形状鱼' }],
      bindings: [{ fishKey: 'f', workspaceId: 'ws_1', sessionId: 's1' }],
    },
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.previewId, preview.planId);
  assert.equal(preview.status, 'previewed');
  assert.equal(preview.wrote, false);
  assert.equal(typeof preview.confirmationToken, 'string');
  assert.equal(preview.confirmationToken.length > 10, true);
  assert.equal(Number.isInteger(preview.expiresAtUtcMs), true);
  assert.equal(preview.expiresAtUtcMs, DAY0 + SETUP_WIZARD_PREVIEW_TTL_MS);
  assert.equal(preview.items[0].effect.grantsPermissions, false);
  assert.equal(preview.items[0].effect.createsActivity, false);
  assert.equal(preview.items[1].effect.authorizationGranted, false);
  assert.equal(preview.items[1].effect.audienceChanged, false);
  assert.equal(preview.items[1].effect.tasksChanged, false);
  assert.equal(preview.items[1].effect.autoInject, false);
  assert.equal(preview.items[1].target.workspaceId, 'ws_1');
  assert.equal(preview.items[1].target.sessionId, 's1');
  assert.equal(typeof preview.items[1].undo.kind, 'string');
  assert.equal(typeof preview.items[1].description.zh, 'string');
  assert.equal(typeof preview.items[1].description.en, 'string');
  assert.equal(bindPreviewOf(preview), preview.previewId);

  const applied = await applyPlan(env, preview);
  assert.equal(applied.ok, true);
  assert.equal(applied.readback.ok, true);
  assert.equal(applied.readback.individuals.length, 1);
  assert.equal(applied.readback.channels.length, 1);
  assert.equal(applied.readback.channels[0].workspaceId, 'ws_1');
  assert.equal(applied.readback.channels[0].sessionId, 's1');
  assert.equal(applied.undo.available, true);
  assert.equal(applied.undo.rpc, 'wizard.undo');
  const planList = env.wizard.plans();
  assert.equal(planList.length, 1);
  assert.equal(planList[0].status, 'applied');

  // Unavailable target verification before any write.
  const rejecting = await makeEnv({ rejectSessions: ['s9'] });
  const targetPreview = await rejecting.wizard.preview({
    answers: { fishCount: 1, fish: [{ key: 'f', name: '目标无效鱼' }], bindings: [{ fishKey: 'f', workspaceId: 'ws_1', sessionId: 's9' }] },
  });
  assert.equal(targetPreview.ok, true);
  const targetApply = await applyPlan(rejecting, targetPreview);
  assert.equal(targetApply.ok, false);
  assert.equal(targetApply.code, 'target-invalid');
  assert.equal(fs.existsSync(rejecting.viewsPath), false, 'target invalidity is detected before the individual is created');
  const targetCatalog = await rejecting.consoleViews.catalog();
  assert.equal(targetCatalog.individuals.some((fish) => fish.label === '目标无效鱼'), false);
});
