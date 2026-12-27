/**
 * Soulheart prototype — Host half.
 *
 * Readiness and the user-confirmed Dashboard RPC remain in state/data services.
 * When the Host exposes its native tool registry, apply/undo also expose a
 * narrow Agent setup loop through the Host approval service. No schedule
 * mutation, memory storage or autonomous approval is provided.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createStateService } from './state-service.js';
import { registerSoulheartRpc } from './rpc.js';
import { createDataService } from './data-service.js';
import { defaultSettingsPath } from './settings-store.js';
import { createSetupPlanService } from './setup-plan-service.js';
import { createSchedulePlanService } from './schedule-plan-service.js';
import { createDailyPlanService } from './daily-plan-service.js';
import { createChangeService } from './change-service.js';
import { createSoulheartAgentTools } from './agent-tools.js';
import { createRoutineService, defaultRoutineConfigPath } from './routine-service.js';
import { createAHeartbeatService } from './a-heartbeat-service.js';
import { createHostSessionAccess } from './a-session-context.js';
import { createCMoodService } from './c-mood-service.js';
import { createHostCMoodWorkspaceAccess } from './c-mood-workspace.js';
import { createSoulheartMoodTools } from './c-mood-tools.js';
import { createPersonaService } from './persona-service.js';
import { attachPersonaPrompt } from './persona-prompt.js';
import { createSoulheartPersonaTools } from './persona-tools.js';
import { createConsoleLayoutService } from './console-layout-service.js';
import { createFDiaryService, F_DIARY_PERSPECTIVES } from './f-diary-service.js';
import { createSoulheartFDiaryTools } from './f-diary-tools.js';
import { createAutonomyService } from './autonomy-service.js';
import { createGProactiveService } from './g-proactive-service.js';
import { createHMemoryService } from './h-memory-service.js';
import { createSoulheartHMemoryTools } from './h-memory-tools.js';
import { createJKnowledgeService } from './j-knowledge-service.js';
import { createSoulheartJKnowledgeTools } from './j-knowledge-tools.js';
import { createAutonomousLifeService } from './autonomous-life-service.js';
import { createSoulheartLifeTools } from './autonomous-life-tools.js';
import { createContinuityService } from './continuity-service.js';
import { createSoulheartContinuityTools } from './continuity-tools.js';
import { createIntegrationService } from './integration-service.js';
import { createSoulheartIntegrationTools } from './integration-tools.js';
import { buildModuleStatusSnapshot } from '../core/module-capabilities.js';
import { pickHostTimer } from './host-timer.js';

export const name = 'soulheart-prototype';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packageMetadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));

function summarizeCMood(view) {
  if (!view?.ok) return null;
  const userRecords = Array.isArray(view.user?.records) ? view.user.records : [];
  const active = userRecords.filter((record) => record.status === 'active');
  const latest = active.find((record) => typeof record.occurred_date === 'string') ?? null;
  const agent = view.agent ?? {};
  const agentKnown = agent.status === 'ok' || agent.status === 'missing';
  const derived = agentKnown && agent.derived?.state
    ? {
      valence: agent.derived.state.valence, energy: agent.derived.state.energy, tension: agent.derived.state.tension,
    }
    : null;
  return {
    ok: true,
    userStatus: view.user?.status ?? 'unknown',
    userRecordCount: userRecords.length,
    userActiveCount: active.length,
    latestOccurredDate: latest?.occurred_date ?? null,
    agentStatus: agent.status ?? 'unknown',
    agentEnabled: agentKnown ? (agent.status === 'missing' ? false : agent.enabled === true) : null,
    agentDerived: derived,
  };
}

export function apply(ctx) {
  let alreadyProvided = false;
  try { alreadyProvided = Boolean(ctx.get?.('soulheartHeartbeat')); } catch { alreadyProvided = false; }
  if (alreadyProvided) return;
  const env = process.env;
  const settingsPath = defaultSettingsPath({ env });
  const stateService = createStateService({ ctx, packageRoot, env, settingsPath });
  const dataService = createDataService({ ctx, packageRoot, packageMetadata, env, settingsPath, stateService });
  const changeHistoryDir = path.dirname(settingsPath);
  const setupService = createSetupPlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'setup-plan-history.json'),
  });
  const scheduleService = createSchedulePlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'schedule-plan-history.json'),
  });
  const dailyService = createDailyPlanService({
    dataService, historyPath: path.join(changeHistoryDir, 'daily-plan-history.json'),
  });
  const changeService = createChangeService({ setupService, scheduleService, dailyService });
  const routineConfigPath = defaultRoutineConfigPath({ settingsPath, env });
  const routineService = createRoutineService({
    dataService,
    configPath: routineConfigPath,
    historyPath: path.join(changeHistoryDir, 'a-routine-plan-history.json'),
  });
  const hostSessions = createHostSessionAccess(ctx);
  function timerTimeout(callback, delay) {
    const timer = pickHostTimer(ctx);
    if (!timer) {
      const error = new Error('host timer is unavailable');
      error.code = 'timer-unavailable';
      throw error;
    }
    return timer.timeout(callback, delay);
  }
  let readCMoodStateForHeartbeat = async () => ({ ok: false, code: 'state-source-unavailable' });
  let jKnowledgeService = null;
  let autonomousLifeService = null;
  const heartbeatService = createAHeartbeatService({
    configPath: routineConfigPath,
    ledgerPath: path.join(changeHistoryDir, 'a-heartbeat-ledger.json'),
    hostContextPath: path.join(changeHistoryDir, 'a-heartbeat-host-context.json'),
    dynamicStatePath: path.join(changeHistoryDir, 'a-heartbeat-dynamic.json'),
    now: () => Date.now(),
    timerTimeout,
    isSessionValid: hostSessions.isSessionValid,
    listSessions: hostSessions.listSessions,
    readCMoodState: () => readCMoodStateForHeartbeat(),
    onInternalEvent: async (event) => {
      if (autonomousLifeService) {
        let lifeHandled = false;
        try {
          lifeHandled = (await autonomousLifeService.onHeartbeatOpportunity(event))?.handled === true;
        } catch { return; /* fail closed; never retry the same A opportunity through the legacy J path */ }
        if (lifeHandled) return;
      }
      if (!jKnowledgeService || !event?.sessionId) return;
      for (const decision of event.decisions ?? []) {
        if (typeof decision?.callbackId !== 'string' || !decision.callbackId) continue;
        jKnowledgeService.learningOpportunity({ sessionId: event.sessionId, eventId: decision.callbackId, atUtcMs: event.atUtcMs });
      }
    },
  });
  const cMoodWorkspaces = createHostCMoodWorkspaceAccess(ctx, {
    bindingsPath: path.join(changeHistoryDir, 'workspace-bindings.json'),
  });
  const cMoodService = createCMoodService({
    dataRoot: path.join(changeHistoryDir, 'c-mood'),
    now: () => Date.now(),
  });
  readCMoodStateForHeartbeat = async () => {
    try {
      const workspace = await cMoodWorkspaces.defaultWorkspace();
      if (!workspace) return { ok: false, code: 'workspace-unavailable' };
      const view = await cMoodService.agentStateView(workspace);
      if (!view?.ok) return { ok: false, code: view?.code ?? 'state-source-unavailable' };
      const agent = view.agent;
      if (!agent || agent.status === 'missing') return { ok: false, code: 'c-agent-disabled' };
      if (agent.status !== 'ok') return { ok: false, code: `c-agent-${agent.status}` };
      if (agent.enabled !== true) return { ok: false, code: 'c-agent-disabled' };
      if (!Number.isFinite(agent.derived?.state?.energy) || !Number.isFinite(agent.derived?.baseline?.energy)) {
        return { ok: false, code: 'state-source-invalid' };
      }
      return {
        ok: true, enabled: true,
        state: { energy: agent.derived.state.energy },
        baseline: { energy: agent.derived.baseline.energy },
        evaluatedAt: agent.derived.evaluatedAt ?? null,
      };
    } catch {
      return { ok: false, code: 'state-source-failed' };
    }
  };
  const personaService = createPersonaService({
    statePath: path.join(changeHistoryDir, 'persona', 'persona-state.json'),
    now: () => Date.now(),
  });
  const consoleLayoutService = createConsoleLayoutService({
    layoutsPath: path.join(changeHistoryDir, 'console-layouts.json'),
    now: () => Date.now(),
  });
  async function trustedDiaryScopes() {
    return await cMoodWorkspaces.scopes();
  }
  async function defaultDiaryScope() {
    try {
      const workspace = await cMoodWorkspaces.defaultWorkspace();
      if (!workspace) return null;
      const scope = (await trustedDiaryScopes()).find((item) => item.workspaceId === workspace.id);
      return scope ? { workspaceId: scope.workspaceId, sessionId: scope.sessionId } : null;
    } catch { return null; }
  }
  async function resolveDiaryScope(request) {
    if (!request || typeof request !== 'object') return { ok: false, code: 'diary-scope-required' };
    const { workspaceId, sessionId, contextAudience } = request;
    if (typeof workspaceId !== 'string' || !workspaceId || typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'diary-scope-required' };
    if (typeof contextAudience !== 'string' || !contextAudience.trim()) return { ok: false, code: 'audience-required' };
    if (!(await trustedDiaryScopes()).some((item) => item.workspaceId === workspaceId && item.sessionId === sessionId)) return { ok: false, code: 'diary-scope-denied' };
    return { ok: true, scope: { workspaceId, sessionId, contextAudience: contextAudience.trim() } };
  }
  let autonomyService = null;
  const fDiaryService = createFDiaryService({
    statePath: path.join(changeHistoryDir, 'f-diary.json'),
    now: () => Date.now(),
    allowAutonomousWrite: () => {
      try {
        const view = autonomyService?.viewState();
        if (view?.ok && view.phase === 'active' && view.policy?.allowedActions?.includes('diary-write')) return true;
        const life = autonomousLifeService?.viewState();
        return Boolean(life?.ok && life.configured && life.policy?.activities?.diaryDraft === true);
      } catch { return false; }
    },
  });
  let autonomyModelInvoke = null;
  try {
    const provider = ctx.get?.('soulheartAutonomyModel');
    if (typeof provider === 'function') autonomyModelInvoke = provider;
    else if (typeof provider?.invoke === 'function') autonomyModelInvoke = (request) => provider.invoke(request);
  } catch { autonomyModelInvoke = null; }
  autonomyService = createAutonomyService({
    statePath: path.join(changeHistoryDir, 'f-autonomy.json'),
    now: () => Date.now(),
    timerTimeout,
    invokeModel: autonomyModelInvoke,
    writeDiaryEntry: async ({ policy, decision, atUtcMs }) => {
      const diary = decision?.diary;
      if (!diary || typeof diary !== 'object' || typeof diary.body !== 'string' || !diary.body.trim()) return { ok: false, code: 'invalid-diary-write' };
      const perspective = F_DIARY_PERSPECTIVES.includes(diary.perspective) ? diary.perspective : 'observation';
      const preview = fDiaryService.previewAction('add', {
        contextAudience: policy.audience, workspaceId: policy.workspaceId, sessionId: policy.sessionId,
        author: 'agent', perspective, body: diary.body, occurredAt: new Date(atUtcMs).toISOString(), sourceKind: 'autonomous',
      });
      if (!preview.ok) return preview;
      const applied = fDiaryService.applyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
    buildContext: async ({ audience, candidates, policy }) => {
      let diary = [];
      if (candidates.includes('diary-review')) {
        const view = fDiaryService.view({ workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: audience });
        diary = view.ok ? view.entries.map((entry) => ({ id: entry.id, perspective: entry.perspective, body: entry.body, audience: entry.audience })) : [];
      }
      return { audience, candidates, diary };
    },
  });
  const gProactiveService = createGProactiveService({
    statePath: path.join(changeHistoryDir, 'g-proactive.json'),
    now: () => Date.now(),
    listTimedReviewEvents: (scope) => fDiaryService.timedReviewEvents(scope),
    getAutonomyView: async () => autonomyService.viewState(),
  });
  const hMemoryService = createHMemoryService({
    dataDir: path.join(changeHistoryDir, 'h-memory'),
  });
  jKnowledgeService = createJKnowledgeService({
    dataDir: path.join(changeHistoryDir, 'j-knowledge'),
    legacyHReferences: (scope) => hMemoryService.listReferences(scope),
  });
  autonomousLifeService = createAutonomousLifeService({
    statePath: path.join(changeHistoryDir, 'autonomous-life.json'),
    now: () => Date.now(),
    getRoutine: async () => routineService.viewState(),
    readAgentMood: async () => readCMoodStateForHeartbeat(),
    readContextSummary: async (scope, which) => {
      let memory = null; let persona = null;
      if (which?.memory) {
        try { const view = hMemoryService.view({ workspaceId: scope.workspaceId }); memory = { available: view?.ok === true, count: view?.summary?.count ?? null }; } catch { memory = { available: false }; }
      }
      if (which?.persona) {
        try { const view = await personaService.summary(); persona = { available: view?.ok === true, preferenceCount: view?.preferenceCount ?? null }; } catch { persona = { available: false }; }
      }
      return { memory, persona };
    },
    listLearningDirections: async (scope) => jKnowledgeService.learningList({
      workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
    }),
    runLearning: async (scope, { directionId, eventId, canCommit }) => jKnowledgeService.learningRun({
      workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
    }, { directionId, trigger: 'autonomous-life', eventId, canCommit }),
    readDiary: async (scope) => fDiaryService.view({
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
    }),
    validateShare: async (scope, item) => {
      const notes = jKnowledgeService.learningNotes({
        workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
      });
      if (!notes?.ok) return notes ?? { ok: false, code: 'j-learning-note-check-failed' };
      const note = (notes.items ?? []).find((entry) => entry.id === item.noteId);
      if (!note || note.status !== 'active' || note.invalidated === true) return { ok: false, code: 'source-revoked' };
      return { ok: true };
    },
    submitShare: async (scope, share, opts = {}) => gProactiveService.submitShareCandidate(scope, {
      id: `gcand_${share.id}`, eventId: share.eventId, kind: 'learning-share',
      title: share.topic ? `J 学习：${share.topic}` : 'J 学习笔记',
      summary: share.summary ?? null, sourceIds: Array.isArray(share.sourceIds) ? share.sourceIds : [],
      createdAtUtcMs: share.createdAtUtcMs, expiresAtUtcMs: share.expiresAtUtcMs,
      dueAtUtcMs: Number.isFinite(opts.atUtcMs) ? opts.atUtcMs : Date.now(),
    }, { canCommit: opts.canCommit }),
    withdrawShare: async (scope, share, reason = 'source-revoked') => gProactiveService.withdrawShare(scope, share, reason),
    commitDiaryDraft: async (scope, draft) => {
      const preview = fDiaryService.previewAction('add', {
        contextAudience: scope.contextAudience, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
        author: draft.author === 'agent' ? 'agent' : 'user', perspective: draft.perspective ?? 'observation',
        body: draft.body, occurredAt: new Date(draft.atUtcMs).toISOString(), sourceKind: 'autonomous',
      });
      if (!preview.ok) return preview;
      const applied = fDiaryService.applyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
  });
  async function continuityReferenceCandidates({ workspaceId, sessionId, contextAudience, modules }) {
    const items = [];
    try {
      if (modules.includes('F')) {
        const view = fDiaryService.view({ workspaceId, sessionId, contextAudience });
        if (view?.ok) {
          for (const entry of (view.entries ?? []).slice(-200)) {
            items.push({
              module: 'F', id: entry.id, label: `F 日记 ${String(entry.occurredAt ?? '').slice(0, 10) || entry.id}`,
              kind: 'diary-entry', subject: entry.author === 'agent' ? 'agent' : 'user',
              occurredAt: entry.occurredAt ?? 'unknown', available: true, content: entry.body,
            });
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('J')) {
        const notes = jKnowledgeService.learningNotes({ workspaceId, sessionId, contextAudience: 'owner', purpose: 'continuity-reference' });
        if (notes?.ok) {
          for (const note of (notes.items ?? []).slice(0, 200)) {
            if (note.status !== 'active' || note.invalidated === true || typeof note.content !== 'string') continue;
            items.push({
              module: 'J', id: note.id, label: note.title || `J 学习笔记 ${note.id}`,
              kind: 'learning-note', subject: note.authorKind === 'user' ? 'user' : 'agent',
              occurredAt: note.updatedAt ?? note.createdAt ?? 'unknown', available: true, content: note.content,
            });
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('C')) {
        const workspace = await cMoodWorkspaces.getById(workspaceId);
        if (workspace) {
          const view = await cMoodService.view(workspace);
          if (view?.ok) {
            if (view.user?.status === 'ok') {
              const latest = (view.user.records ?? []).find((record) => typeof record.occurred_date === 'string');
              items.push({
                module: 'C', id: 'user-mood-ledger', label: 'C 用户心情账本状态', kind: 'c-user-state', subject: 'user',
                occurredAt: latest?.occurred_date ?? 'unknown', available: true,
                content: JSON.stringify({ status: view.user.status, records: view.user.records ?? [] }),
              });
            }
            if (view.agent?.status === 'ok') {
              items.push({
                module: 'C', id: 'agent-simulated-state', label: 'C Agent 模拟状态', kind: 'c-agent-state', subject: 'agent',
                occurredAt: 'unknown', available: true,
                content: JSON.stringify({ status: view.agent.status, enabled: view.agent.enabled === true, derived: view.agent.derived ?? null }),
              });
            }
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('life')) {
        const view = autonomousLifeService.viewState({ workspaceId, sessionId, contextAudience: 'owner' });
        if (view?.ok) {
          for (const entry of (view.recent ?? []).slice(-30)) {
            items.push({
              module: 'life', id: entry.id, label: `自主生活记录：${entry.kind ?? 'activity'}`,
              kind: 'life-activity', subject: 'agent',
              occurredAt: Number.isFinite(entry.atUtcMs) ? new Date(entry.atUtcMs).toISOString() : 'unknown', available: true,
              content: JSON.stringify({ kind: entry.kind, outcome: entry.outcome, reason: entry.reason ?? null, status: entry.status, acted: entry.acted === true }),
            });
          }
          for (const dream of (view.dreams ?? []).slice(-20)) {
            items.push({
              module: 'life', id: dream.id ?? `dream-${items.length}`, label: '自主生活模拟梦境（非事实）',
              kind: 'life-simulated-dream', subject: 'agent',
              occurredAt: Number.isFinite(dream.atUtcMs) ? new Date(dream.atUtcMs).toISOString() : 'unknown', available: true,
              content: JSON.stringify({ simulated: true, kind: dream.kind ?? 'dream', text: dream.text ?? dream.summary ?? null }),
            });
          }
        }
      }
    } catch { return { ok: false, code: 'module-reference-read-failed' }; }
    return { ok: true, items };
  }
  const continuityService = createContinuityService({
    statePath: path.join(changeHistoryDir, 'continuity-state.json'),
    persona: personaService, hMemory: hMemoryService,
    readReferences: continuityReferenceCandidates,
    getProvidedAdapters: async () => {
      try {
        const provider = ctx.get?.('soulheartContinuityAdapters');
        if (!provider) return [];
        if (Array.isArray(provider)) return provider;
        if (typeof provider === 'function') return await provider();
        if (Array.isArray(provider.adapters)) return provider.adapters;
        return [];
      } catch { return []; }
    },
    appVersion: packageMetadata.version, now: () => Date.now(),
  });
  let promptProbe = async () => ({ available: false, injected: null, reason: 'prompt-probe-unavailable' });
  const integrationService = createIntegrationService({
    statePath: path.join(changeHistoryDir, 'integration-state.json'),
    routine: routineService, heartbeat: heartbeatService, persona: personaService, fDiary: fDiaryService,
    hMemory: hMemoryService, gProactive: gProactiveService, autonomy: autonomyService,
    life: autonomousLifeService, jKnowledge: jKnowledgeService, continuity: continuityService,
    cMood: cMoodService, cMoodWorkspaces, dataService, probePrompt: () => promptProbe(),
  });
  if (typeof ctx.provide === 'function') ctx.provide('soulheartHeartbeat', heartbeatService);
  ctx.effect(() => () => heartbeatService.dispose(), 'soulheart.heartbeat-runtime');
  ctx.effect(() => () => autonomyService.dispose(), 'soulheart.autonomy-runtime');
  ctx.effect(() => () => gProactiveService.dispose(), 'soulheart.g-proactive-runtime');
  ctx.effect(() => () => hMemoryService.close(), 'soulheart.h-memory-runtime');
  ctx.effect(() => () => jKnowledgeService.close(), 'soulheart.j-knowledge-runtime');
  ctx.effect(() => () => autonomousLifeService?.dispose(), 'soulheart.autonomous-life-runtime');
  ctx.effect(() => () => continuityService.close(), 'soulheart.continuity-runtime');
  const rpcService = {
    ...dataService,
    snapshot: async () => {
      const data = await dataService.snapshot();
      const view = changeService.viewState();
      const routine = await routineService.viewState(data);
      const heartbeatRuntime = await heartbeatService.viewState();
      let cMoodView = null;
      let moodSummary = null;
      let consoleView = null;
      try {
        const workspace = await cMoodWorkspaces.defaultWorkspace();
        if (workspace) {
          const result = await cMoodService.view(workspace);
          if (result?.ok) {
            cMoodView = result;
            moodSummary = summarizeCMood(result);
          }
          consoleView = await consoleLayoutService.view(workspace);
        }
      } catch {}
      const personaSummary = await personaService.summary();
      const diaryContext = await defaultDiaryScope();
      const fDiarySummary = diaryContext ? fDiaryService.summary({ ...diaryContext, contextAudience: 'owner' }) : { ok: false, code: 'diary-scope-unavailable' };
      const autonomy = autonomyService.viewState();
      if (diaryContext) {
        try { await autonomousLifeService.reconcileShares({ ...diaryContext, contextAudience: 'owner' }); } catch { /* readback still shows the durable life state */ }
      }
      let gProactive = diaryContext ? await gProactiveService.view({ ...diaryContext, contextAudience: 'owner' }) : { ok: false, code: 'diary-scope-unavailable' };
  let hMemorySummary = { ok: false, code: 'h-scope-unavailable' };
      if (diaryContext) {
        const hView = hMemoryService.view({ workspaceId: diaryContext.workspaceId });
    hMemorySummary = hView.ok ? { ok: true, summary: hView.summary, policy: hView.policy, autoInject: false, modelCall: false } : hView;
  }
  let jKnowledgeSummary = { ok: false, code: 'j-scope-unavailable' };
  if (diaryContext) {
    try {
      const jView = jKnowledgeService.view({ workspaceId: diaryContext.workspaceId, contextAudience: 'owner' });
      jKnowledgeSummary = jView.ok ? { ok: true, summary: jView.summary, policy: jView.policy } : jView;
    } catch { jKnowledgeSummary = { ok: false, code: 'j-view-unavailable' }; }
  }
  const autonomousLife = autonomousLifeService.viewState(diaryContext ? { ...diaryContext, contextAudience: 'owner' } : null);
      const moduleStatus = buildModuleStatusSnapshot({ heartbeatRuntime, cMood: cMoodView, persona: personaSummary, fDiary: fDiarySummary, autonomy, gProactive, hMemory: hMemorySummary, jKnowledge: jKnowledgeSummary });
      let continuitySummary = { ok: false, code: 'scope-unavailable' };
      try {
        continuitySummary = await continuityService.summary({ workspaceId: diaryContext?.workspaceId ?? null });
      } catch { continuitySummary = { ok: false, code: 'continuity-summary-unavailable' }; }
      return {
        ...data, ...view, routine, heartbeatRuntime, moduleStatus,
  cMoodSummary: moodSummary, console: consoleView, personaSummary, fDiarySummary, autonomy, autonomousLife, gProactive, hMemorySummary, jKnowledgeSummary, continuitySummary, diaryContext,
      };
    },
  };
  registerSoulheartRpc(ctx, rpcService, changeService, routineService, heartbeatService, {
    service: cMoodService,
    workspaces: cMoodWorkspaces,
  }, personaService, consoleLayoutService, fDiaryService, autonomyService, resolveDiaryScope, gProactiveService, hMemoryService, jKnowledgeService, autonomousLifeService, continuityService, integrationService);

  // Cordis may not have constructed the tools service yet while this plugin's
  // apply() is running. Register when the injected service scope is live;
  // looking it up immediately silently misses every tool.
  ctx.inject(['tools'], (scope) => {
    const tools = scope.tools ?? scope.get?.('tools');
    if (!tools || typeof tools.register !== 'function') return;
    const agentTools = createSoulheartAgentTools({
      ctx, setupService, scheduleService, dailyService, routineService, heartbeatService,
    });
    const disposeTools = agentTools.register(tools);
    scope.effect(() => () => disposeTools(), 'soulheart.agent-tools');
    const moodTools = createSoulheartMoodTools({
      ctx, moodService: cMoodService, moodWorkspaces: cMoodWorkspaces,
    });
    const disposeMoodTools = moodTools.register(tools);
    scope.effect(() => () => disposeMoodTools(), 'soulheart.mood-tools');
    const personaTools = createSoulheartPersonaTools({ ctx, personaService });
    const disposePersonaTools = personaTools.register(tools);
    scope.effect(() => () => disposePersonaTools(), 'soulheart.persona-tools');
    const diaryTools = createSoulheartFDiaryTools({ ctx, fDiary: fDiaryService, moodWorkspaces: cMoodWorkspaces });
    const disposeDiaryTools = diaryTools.register(tools);
    scope.effect(() => () => disposeDiaryTools(), 'soulheart.diary-tools');
    const hTools = createSoulheartHMemoryTools({ hMemory: hMemoryService, moodWorkspaces: cMoodWorkspaces });
    const disposeHTools = hTools.register(tools);
    scope.effect(() => () => disposeHTools(), 'soulheart.h-memory-tools');
    const jTools = createSoulheartJKnowledgeTools({ jKnowledge: jKnowledgeService, moodWorkspaces: cMoodWorkspaces });
    const disposeJTools = jTools.register(tools);
    scope.effect(() => () => disposeJTools(), 'soulheart.j-knowledge-tools');
    const lifeTools = createSoulheartLifeTools({ autonomousLife: autonomousLifeService, moodWorkspaces: cMoodWorkspaces });
    const disposeLifeTools = lifeTools.register(tools);
    scope.effect(() => () => disposeLifeTools(), 'soulheart.autonomous-life-tools');
    const continuityTools = createSoulheartContinuityTools({ continuity: continuityService, moodWorkspaces: cMoodWorkspaces });
    const disposeContinuityTools = continuityTools.register(tools);
    scope.effect(() => () => disposeContinuityTools(), 'soulheart.continuity-tools');
    const integrationTools = createSoulheartIntegrationTools({ integration: integrationService, moodWorkspaces: cMoodWorkspaces });
    const disposeIntegrationTools = integrationTools.register(tools);
    scope.effect(() => () => disposeIntegrationTools(), 'soulheart.integration-tools');
  });

  ctx.inject(['systemPrompt'], (scope) => {
    const prompt = scope.systemPrompt ?? scope.get?.('systemPrompt');
    if (!prompt) return;
    const bridge = attachPersonaPrompt(prompt, personaService, { isEnabled: () => !integrationService.isExitActive() });
    if (!bridge.attached) return;
    promptProbe = async () => {
      try {
        if (typeof prompt.assemble !== 'function') return { available: false, injected: null, reason: 'assemble-unavailable' };
        const assembly = await prompt.assemble({});
        const sections = (assembly?.sections ?? []).filter((section) => section.name === 'soulheart.persona');
        const nonEmpty = sections.filter((section) => String(section.text ?? '').trim().length > 0);
        return {
          available: true, injected: nonEmpty.length > 0, sectionCount: sections.length,
          nonEmptySectionCount: nonEmpty.length,
          markerCount: sections.reduce((count, section) => count + (String(section.text ?? '').match(/Soulheart 已确认的人设与表达/g) ?? []).length, 0),
        };
      } catch { return { available: true, injected: null, reason: 'assemble-failed' }; }
    };
    scope.effect(() => () => bridge.dispose(), 'soulheart.persona-prompt');
  });

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The formal heartbeat timer is disposed by the effect above.
  void heartbeatService.start().catch(() => {});
  void autonomyService.start().catch(() => {});
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
