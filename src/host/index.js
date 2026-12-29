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
import crypto from 'node:crypto';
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
import { createHeartbeatSessionDirectory } from './a-heartbeat-sessions.js';
import { createCMoodService } from './c-mood-service.js';
import { createHostCMoodWorkspaceAccess } from './c-mood-workspace.js';
import { createScopeBindingService } from './scope-binding-service.js';
import { createSoulheartMoodTools } from './c-mood-tools.js';
import { createPersonaService } from './persona-service.js';
import { attachPersonaPrompt } from './persona-prompt.js';
import { createSoulheartPersonaTools } from './persona-tools.js';
import { createConsoleLayoutService } from './console-layout-service.js';
import { createConsoleViewService } from './console-view-service.js';
import { createSoulheartConsoleViewTools } from './console-view-tools.js';
import { createFDiaryService, F_DIARY_PERSPECTIVES } from './f-diary-service.js';
import { createSoulheartFDiaryTools } from './f-diary-tools.js';
import { createAutonomyService } from './autonomy-service.js';
import { createGProactiveService } from './g-proactive-service.js';
import { createGContactService } from './g-contact-service.js';
import { createGOrdinaryArbiter } from './g-ordinary-arbiter.js';
import { createGBehaviorEvaluationService } from './g-behavior-evaluation-service.js';
import {
  createGChannelRegistry, createLocalReminderCenterAdapter, createDshSessionNoticeAdapter,
  resolveDshHostServices,
} from './g-channel-adapters.js';
import { createHMemoryService } from './h-memory-service.js';
import { createSoulheartHMemoryTools } from './h-memory-tools.js';
import { createSoulheartHMemory416Tools } from './h-memory-416-tools.js';
import { attachHMemoryPrompt } from './h-memory-prompt.js';
import { createJKnowledgeService } from './j-knowledge-service.js';
import { createSoulheartJKnowledgeTools } from './j-knowledge-tools.js';
import { createAutonomousLifeService } from './autonomous-life-service.js';
import { createSoulheartLifeTools } from './autonomous-life-tools.js';
import { createContinuityService } from './continuity-service.js';
import { createSoulheartContinuityTools } from './continuity-tools.js';
import { createIntegrationService } from './integration-service.js';
import { createSoulheartIntegrationTools } from './integration-tools.js';
import { createSoulheartBdeTools } from './bde-tools.js';
import { createSleepDreamService } from './sleep-dream-service.js';
import { createDayPlanBookService } from './day-plan-service.js';
import { createDateOccasionService } from './date-occasion-service.js';
import { buildModuleStatusSnapshot } from '../core/module-capabilities.js';
import { pickHostTimer } from './host-timer.js';
import { offerHeartbeatOpportunity } from './proactive-opportunity.js';
import { createHiddenContactProvider } from './host-contact-provider.js';
import { SoulheartLazyToolRegistry } from './lazy-tool-registry.js';
import { createSoulheartToolLoader } from './tool-loader.js';
import { createUpgradeService } from './upgrade-service.js';
import { createUpdateService } from './update-service.js';
import { createResourceStatsService } from './resource-stats.js';
import { createPlatformService } from './platform-service.js';
import { createControlService } from './control-service.js';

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
  const dataRoot = path.dirname(settingsPath);
  // Q619: take the upgrade preflight/snapshot before any service constructor
  // can create or migrate a database or touch a state file.
  const upgradeService = createUpgradeService({
    env, settingsPath, dataRoot, packageRoot, packageMetadata,
  });
  const firstUpgradeStartup = upgradeService.runStartup();
  let latestUpgradeStartup = firstUpgradeStartup;
  let backgroundStarted = false;
  let backgroundStartPromise = null;
  let backgroundState = {
    started: false,
    phase: firstUpgradeStartup?.ok === true ? 'starting' : 'waiting-for-upgrade-check',
    lastAttemptAt: null, lastError: null,
    startAttempts: 0,
    heartbeatStart: null, autonomyStart: null, heartbeatPhase: null, autonomyPhase: null,
  };
  const platformService = createPlatformService({
    preferencesPath: path.join(dataRoot, 'ui-preferences.json'),
  });
  let lazyToolsRef = null;
  let toolsServiceRef = null;
  const updateService = createUpdateService({
    ctx, packageRoot, packageVersion: packageMetadata.version,
    preflight: () => {
      const snap = upgradeService.snapshot();
      return snap.ok === true
        ? { ok: true, verified: true, snapshotId: snap.snapshotId ?? null, snapshotPath: snap.snapshotPath ?? null }
        : { ok: false, verified: false, code: snap.code ?? 'backup-snapshot-failed' };
    },
  });
  const resourceStatsService = createResourceStatsService({
    ctx, getTools: () => toolsServiceRef, getLazyRegistry: () => lazyToolsRef,
  });
  const stateService = createStateService({ ctx, packageRoot, env, settingsPath });
  const dataService = createDataService({ ctx, packageRoot, packageMetadata, env, settingsPath, stateService });
  const changeHistoryDir = dataRoot;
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
  let heartbeatSessionDirectory = null;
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
  let sleepDreamService = null;
  let dateOccasionService = null;
  let gContactService = null;
  let gEvaluationService = null;
  const heartbeatService = createAHeartbeatService({
    configPath: routineConfigPath,
    ledgerPath: path.join(changeHistoryDir, 'a-heartbeat-ledger.json'),
    hostContextPath: path.join(changeHistoryDir, 'a-heartbeat-host-context.json'),
    dynamicStatePath: path.join(changeHistoryDir, 'a-heartbeat-dynamic.json'),
    now: () => Date.now(),
    timerTimeout,
    isSessionValid: hostSessions.isSessionValid,
    listSessions: hostSessions.listSessions,
    listSessionCandidates: async () => {
      if (!heartbeatSessionDirectory) return {
        candidates: [],
        excluded: [],
        diagnostics: null,
        error: 'session-eligibility-unavailable',
      };
      return await heartbeatSessionDirectory.list();
    },
    readCMoodState: (sessionId) => readCMoodStateForHeartbeat(sessionId),
    onInternalEvent: async (event) => {
      // A heartbeat opportunity belongs to the activation's own session. It
      // must never disappear merely because the owner is viewing another tab.
      const workspaceId = await workspaceIdForSession(event?.sessionId);
      const target = workspaceId && event?.sessionId ? { workspaceId, sessionId: event.sessionId } : null;
      const resolved = target ? await resolveBackgroundDiaryScope(target) : null;
      return await offerHeartbeatOpportunity({ ...event, ...(workspaceId ? { workspaceId } : {}) }, {
        life: autonomousLifeService,
        jKnowledge: jKnowledgeService,
        gContact: gContactService,
        hMemory: hMemoryService,
        backgroundScope: async () => resolved,
        activeBinding: () => scopeBindingService.activeBinding(),
        resolveScope: resolveDiaryScope,
      });
    },
  });
  const cMoodWorkspaces = createHostCMoodWorkspaceAccess(ctx, {
    bindingsPath: path.join(changeHistoryDir, 'workspace-bindings.json'),
  });
  const scopeBindingService = createScopeBindingService({
    workspaceAccess: cMoodWorkspaces,
    selectionPath: path.join(changeHistoryDir, 'workspace-selection.json'),
    sessionAccess: hostSessions,
  });
  heartbeatSessionDirectory = createHeartbeatSessionDirectory({
    sessionAccess: hostSessions, scopeBinding: scopeBindingService,
  });
  const cMoodService = createCMoodService({
    dataRoot: path.join(changeHistoryDir, 'c-mood'),
    now: () => Date.now(),
  });
  readCMoodStateForHeartbeat = async (sessionId) => {
    try {
      if (typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'state-source-unavailable' };
      let workspace = null;
      const workspaceId = await workspaceIdForSession(sessionId, cMoodWorkspaces);
      if (workspaceId) workspace = await cMoodWorkspaces.getById(workspaceId);
      if (!workspace) {
        // DSH 0.3 maps a session to its workspace through the Host session
        // context rather than a sessionIds list. This still resolves the
        // activation's own session and never guesses from the default view.
        try { workspace = await cMoodWorkspaces.forSession({ id: sessionId }); } catch { workspace = null; }
      }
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
  async function workspaceIdForSession(sessionId, access = cMoodWorkspaces) {
    if (typeof sessionId !== 'string' || !sessionId) return null;
    try {
      const pairs = await access.scopes();
      const pair = Array.isArray(pairs)
        ? pairs.find((item) => item && item.sessionId === sessionId && typeof item.workspaceId === 'string')
        : null;
      return pair?.workspaceId ?? null;
    } catch { return null; }
  }
  async function describeConsoleTasks({ previous } = {}) {
    const tasks = [];
    try {
      const hb = await heartbeatService.viewState();
      // heartbeatService.viewState exposes the live locator as
      // `authorization` (legacy callers sometimes use `activation`); it does
      // not include the Host taskId, so the activation id is the stable task
      // handle returned to the owner.
      const activation = hb?.activation ?? hb?.authorization ?? null;
      if (activation?.status === 'active') {
        const workspaceId = await workspaceIdForSession(activation.sessionId);
        tasks.push({
          taskId: activation.activationId ?? activation.taskId ?? 'a-heartbeat',
          module: 'A heartbeat',
          scope: 'installation-global',
          status: 'active',
          target: { workspaceId, sessionId: activation.sessionId ?? null },
          stop: { entry: 'heartbeat.cancel', method: 'heartbeat.cancel', scope: 'installation-global' },
          note: 'Heartbeat authorization belongs to its original session and is stopped only by its own confirmed control.',
        });
      }
    } catch { /* task discovery is best-effort and never changes state */ }
    if (previous?.workspaceId && previous?.sessionId) {
      const targetScope = { workspaceId: previous.workspaceId, sessionId: previous.sessionId, contextAudience: 'owner' };
      try {
        const autonomy = autonomyService?.viewState?.(targetScope);
        if (autonomy?.ok && ['active', 'paused', 'resting', 'stop-pending'].includes(autonomy.phase)) {
          tasks.push({
            taskId: 'autonomy', module: 'Autonomy', scope: 'target', status: autonomy.phase,
            target: { workspaceId: previous.workspaceId, sessionId: previous.sessionId },
            stop: { entry: 'autonomy.cancel', method: 'autonomy.cancel', scope: 'target' },
            note: 'Autonomy authorization remains in its original ledger; rebinding this view does not move or stop it.',
          });
        }
      } catch { /* best effort */ }
      try {
        const life = autonomousLifeService?.viewState?.(targetScope);
        if (life?.ok && ['active', 'paused', 'resting'].includes(life.phase)) {
          tasks.push({
            taskId: 'autonomous-life', module: 'Autonomous life', scope: 'target', status: life.phase,
            target: { workspaceId: previous.workspaceId, sessionId: previous.sessionId },
            stop: { entry: 'life.cancel', method: 'life.cancel', scope: 'target' },
            note: 'Life authorization remains in its original ledger; rebinding this view does not move or stop it.',
          });
        }
      } catch { /* best effort */ }
    }
    return tasks;
  }
  async function resolveBackgroundDiaryScope(target) {
    if (!target || typeof target !== 'object') return { ok: false, code: 'diary-scope-required' };
    if (typeof target.workspaceId !== 'string' || typeof target.sessionId !== 'string' || !target.workspaceId || !target.sessionId) {
      return { ok: false, code: 'diary-scope-required' };
    }
    const verified = await scopeBindingService.verifyTarget(
      { workspaceId: target.workspaceId, sessionId: target.sessionId }, { needSession: true },
    );
    if (!verified.ok) return verified;
    const hostWorkspaceId = verified.verified?.registryId ?? null;
    return {
      ok: true,
      scope: {
        workspaceId: target.workspaceId, sessionId: target.sessionId, contextAudience: 'owner',
        ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
      },
      // Background work is bound to its own durable target, never to the
      // foreground view or the global selection revision.
      bindingRevision: 1,
    };
  }
  const consoleViewService = createConsoleViewService({
    viewsPath: path.join(changeHistoryDir, 'console-views.json'),
    legacyLayoutsPath: path.join(changeHistoryDir, 'console-layouts.json'),
    now: () => Date.now(),
    verifyTarget: (target, options) => scopeBindingService.verifyTarget(target, options),
    verifyTargets: (targets) => scopeBindingService.verifyTargets(targets),
    targetCatalog: async () => {
      const [choices, status] = await Promise.all([
        scopeBindingService.listChoices(),
        scopeBindingService.status().catch(() => null),
      ]);
      return { ok: choices?.ok === true, candidates: choices?.candidates ?? [], binding: status?.binding ?? null };
    },
    listTasks: describeConsoleTasks,
  });
  async function defaultDiaryScope() {
    try {
      const active = await scopeBindingService.activeBinding();
      if (!active.ok || !active.binding?.sessionId) return null;
      return { workspaceId: active.binding.workspaceId, sessionId: active.binding.sessionId };
    } catch { return null; }
  }
  async function defaultWorkspaceScope() {
    try {
      const active = await scopeBindingService.activeWorkspaceBinding();
      if (!active.ok || !active.workspace?.workspaceId) return null;
      return { workspaceId: active.workspace.workspaceId };
    } catch { return null; }
  }
  async function resolveDiaryScope(request) {
    if (!request || typeof request !== 'object') return { ok: false, code: 'diary-scope-required' };
    const { workspaceId, sessionId, contextAudience } = request;
    if (typeof request.viewId === 'string' && request.viewId) {
      if (typeof contextAudience !== 'string' || !contextAudience.trim()) return { ok: false, code: 'audience-required' };
      const resolved = await consoleViewService.resolveView(request.viewId, {
        ...(Number.isInteger(request.viewRevision) ? { targetRevision: request.viewRevision } : {}),
      });
      if (!resolved.ok) return resolved;
      if (typeof workspaceId === 'string' && workspaceId && workspaceId !== resolved.workspaceId) {
        return { ok: false, code: 'binding-changed', reason: 'view-workspace-mismatch', failure: { code: 'binding-changed', reason: 'view-workspace-mismatch' } };
      }
      if (typeof sessionId === 'string' && sessionId && sessionId !== resolved.sessionId) {
        return { ok: false, code: 'binding-changed', reason: 'view-session-mismatch', failure: { code: 'binding-changed', reason: 'view-session-mismatch' } };
      }
      if (!resolved.sessionId) {
        return { ok: false, code: 'scope-required', reason: 'view-session-required', failure: { code: 'scope-required', reason: 'view-session-required' } };
      }
      const hostWorkspaceId = resolved.verified?.verified?.registryId ?? null;
      if (typeof request.hostWorkspaceId === 'string' && request.hostWorkspaceId
        && hostWorkspaceId && request.hostWorkspaceId !== hostWorkspaceId) {
        return { ok: false, code: 'binding-changed', reason: 'host-workspace-mismatch', failure: { code: 'binding-changed', reason: 'host-workspace-mismatch' } };
      }
      return {
        ok: true,
        scope: {
          workspaceId: resolved.workspaceId, sessionId: resolved.sessionId, contextAudience: contextAudience.trim(),
          ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
        },
        bindingRevision: resolved.targetRevision,
        viewContext: { viewId: resolved.viewId, targetRevision: resolved.targetRevision },
      };
    }
    if (typeof workspaceId !== 'string' || !workspaceId || typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'diary-scope-required' };
    if (typeof contextAudience !== 'string' || !contextAudience.trim()) return { ok: false, code: 'audience-required' };
    const verified = await scopeBindingService.verifyScope({ workspaceId, sessionId }, {
      needSession: true,
      ...(Number.isInteger(request.bindingRevision) ? { expectedRevision: request.bindingRevision } : {}),
    });
    if (!verified.ok) return verified;
    const canonicalWorkspaceId = verified.verified?.workspaceId ?? workspaceId;
    const hostWorkspaceId = verified.verified?.registryId ?? verified.verified?.workspace?.registryId ?? null;
    if (typeof request.hostWorkspaceId === 'string' && request.hostWorkspaceId
      && hostWorkspaceId && request.hostWorkspaceId !== hostWorkspaceId) {
      return { ok: false, code: 'binding-changed', reason: 'host-workspace-mismatch', failure: { code: 'binding-changed', reason: 'host-workspace-mismatch' } };
    }
    return {
      ok: true,
      scope: {
        workspaceId: canonicalWorkspaceId, sessionId, contextAudience: contextAudience.trim(),
        ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
      },
      bindingRevision: verified.revision,
    };
  }
  let autonomyService = null;
  let hMemoryService = null;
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
    checkSourceFreshness: (refs, context) => refs.map((ref) => {
      if (!ref || ref.kind !== 'h-memory') return 'unknown';
      if (!hMemoryService) return 'unavailable';
      const revision = hMemoryService.memoryRevision(context, ref.id);
      if (!revision?.ok) return revision?.code === 'not-found' ? 'deleted' : 'unavailable';
      const token = revision.revisionToken;
      if (!token) return 'unavailable';
      if (revision.stale === true) return 'unavailable';
      if (ref.versionNo !== undefined && ref.versionNo !== token.versionNo) return 'corrected';
      if (ref.revisionToken !== undefined && ref.revisionToken !== token.token) return 'corrected';
      if (ref.contentHash !== undefined && ref.contentHash !== token.contentHash) return 'corrected';
      return 'fresh';
    }),
    verifyPreviewScope: async (scope) => {
      if (!scope?.workspaceId || !scope?.sessionId) return { ok: false, code: 'scope-required' };
      // A preview is still bound to its durable target. Foreground RPC also
      // checks the current view target/revision; this internal verifier must
      // not require the target to equal the global legacy selection.
      const verified = await scopeBindingService.verifyTarget({
        workspaceId: scope.workspaceId, sessionId: scope.sessionId,
      }, { needSession: true });
      if (!verified.ok) return { ok: false, code: verified.code, failure: verified.failure };
      return { ok: true, bindingRevision: 1 };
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
      const applied = await fDiaryService.applyPreview({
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
  const gOrdinaryArbiter = createGOrdinaryArbiter({
    statePath: path.join(changeHistoryDir, 'g-ordinary-arbiter.json'),
    now: () => Date.now(),
    sources: {
      legacy: async (scope, nowMs) => gProactiveService.ordinarySnapshot(scope, nowMs),
      contact: async (scope, nowMs) => gContactService?.ordinarySnapshot?.(scope, nowMs)
        ?? { path: 'contact', configured: false },
    },
  });
  const gProactiveService = createGProactiveService({
    statePath: path.join(changeHistoryDir, 'g-proactive.json'),
    now: () => Date.now(),
    ordinaryArbiter: gOrdinaryArbiter,
    listTimedReviewEvents: (scope) => fDiaryService.timedReviewEvents(scope),
    listDateReminderEvents: (scope) => {
      if (!dateOccasionService) return { ok: false, code: 'dates-service-unavailable', events: [] };
      try {
        return dateOccasionService.reminderEvents(scope, { nowUtcMs: Date.now() });
      } catch {
        return { ok: false, code: 'dates-source-failed', events: [] };
      }
    },
    getAutonomyView: async () => autonomyService.viewState(),
  });
  hMemoryService = createHMemoryService({
    dataDir: path.join(changeHistoryDir, 'h-memory'),
  });
  jKnowledgeService = createJKnowledgeService({
    dataDir: path.join(changeHistoryDir, 'j-knowledge'),
    legacyHReferences: (scope) => hMemoryService.listReferences(scope),
  });
  async function verifyDayPlanEvidence(scope, evidence) {
    const raw = evidence && typeof evidence === 'object' && !Array.isArray(evidence) ? evidence : {};
    const service = String(raw.service ?? raw.kind ?? 'j').toLowerCase();
    if (!['j', 'j-note', 'j-knowledge'].includes(service)) {
      return { ok: false, verified: false, code: 'unsupported-local-evidence' };
    }
    const noteId = typeof raw.noteId === 'string' ? raw.noteId
      : (typeof raw.refId === 'string' ? raw.refId : (typeof raw.id === 'string' ? raw.id : null));
    if (!noteId) return { ok: false, verified: false, code: 'evidence-reference-required' };
    let result;
    try {
      result = jKnowledgeService.learningNotes({
        workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'd-plan-link',
      }, { directionId: typeof raw.directionId === 'string' ? raw.directionId : undefined });
    } catch {
      return { ok: false, verified: false, code: 'j-verification-failed' };
    }
    if (!result?.ok) return { ok: false, verified: false, code: result?.code ?? 'j-verification-failed' };
    const note = (result.items ?? []).find((item) => item.id === noteId);
    if (!note) return { ok: false, verified: false, code: 'j-note-not-found' };
    if (note.status !== 'active' || note.invalidated === true) {
      return { ok: false, verified: false, invalidated: true, code: 'j-note-invalidated' };
    }
    return {
      ok: true, verified: true, service: 'j', noteId: note.id,
      directionId: note.directionId ?? null, status: note.status,
      sourceIds: Array.isArray(note.sourceIds) ? note.sourceIds.length : 0,
      readAtUtcMs: Date.now(),
    };
  }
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
    canRecordDream: (request) => {
      if (!sleepDreamService) return { ok: true, allowed: true };
      try {
        return sleepDreamService.canRecordDream(request);
      } catch {
        return { ok: false, allowed: false, reason: 'dream-suppression-check-failed' };
      }
    },
    commitDiaryDraft: async (scope, draft) => {
      const preview = fDiaryService.previewAction('add', {
        contextAudience: scope.contextAudience, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
        author: draft.author === 'agent' ? 'agent' : 'user', perspective: draft.perspective ?? 'observation',
        body: draft.body, occurredAt: new Date(draft.atUtcMs).toISOString(), sourceKind: 'autonomous',
      });
      if (!preview.ok) return preview;
      const applied = await fDiaryService.applyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
  });
  sleepDreamService = createSleepDreamService({
    statePath: path.join(changeHistoryDir, 'sleep-dream-state.json'),
    readRoutine: async () => routineService.viewState(),
    readLifeDreams: async (scope) => autonomousLifeService.dreamsForReview(scope),
    readLegacy: async () => dataService.snapshot(),
  });
  const dayPlanService = createDayPlanBookService({
    statePath: path.join(changeHistoryDir, 'day-plan-state.json'),
    readLegacy: async () => dataService.snapshot(),
    verifyLocalEvidence: verifyDayPlanEvidence,
    readLifeEntry: async (scope, ref) => autonomousLifeService.activityForReview(scope, ref),
  });
  dateOccasionService = createDateOccasionService({
    statePath: path.join(changeHistoryDir, 'date-occasion-state.json'),
    readLegacy: async () => dataService.snapshot(),
  });
  async function verifyProactiveScope(scope) {
    if (!scope || typeof scope !== 'object') return { ok: false, code: 'scope-required' };
    const checked = await scopeBindingService.verifyTarget({
      workspaceId: scope.workspaceId, sessionId: scope.sessionId,
    }, { needSession: true });
    if (!checked.ok) return { ok: false, code: checked.code, ...(checked.failure ? { failure: checked.failure } : {}) };
    const hostWorkspaceId = checked.verified?.registryId ?? null;
    if (typeof scope.hostWorkspaceId === 'string' && scope.hostWorkspaceId && hostWorkspaceId && scope.hostWorkspaceId !== hostWorkspaceId) {
      return { ok: false, code: 'binding-changed', failure: { code: 'binding-changed', reason: 'host-workspace-mismatch' } };
    }
    return { ok: true, bindingRevision: 1, hostWorkspaceId };
  }
  function hashForSource(value) {
    return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
  }
  function contactSourceRef(ref) {
    return ref && typeof ref === 'object' && !Array.isArray(ref) ? { ...ref } : {};
  }
  function nativeHostServices() {
    const services = resolveDshHostServices(ctx);
    const registry = services.workspaceRegistry;
    if (!registry || typeof registry.resolveBySession === 'function') return services;
    // DSH 0.3 has no workspaceRegistry.resolveBySession. Its membership truth
    // is the workspace's sessionIds/canonical directory, which the existing
    // c-mood workspace adapter already validates. Expose only that public
    // resolution as the capability the native adapter expects; archive
    // access and all Session/Agent services remain the Host's own objects.
    return {
      ...services,
      workspaceRegistry: {
        resolveBySession: async (sessionId) => {
          const workspace = await cMoodWorkspaces.forSession({ id: sessionId });
          return workspace?.registryId ? { id: workspace.registryId } : undefined;
        },
        get archivedSessionIds() { return registry.archivedSessionIds; },
      },
    };
  }
  const contactChannelRegistry = createGChannelRegistry({
    local: createLocalReminderCenterAdapter({ now: () => Date.now() }),
    native: createDshSessionNoticeAdapter({ getServices: async () => nativeHostServices(), now: () => Date.now() }),
  });
  function currentContactProviders() {
    try { return ctx.get?.('soulheartContactProviders') ?? null; } catch { return null; }
  }
  gContactService = createGContactService({
    statePath: path.join(changeHistoryDir, 'g-contact.json'),
    now: () => Date.now(),
    ordinaryArbiter: gOrdinaryArbiter,
    channelRegistry: contactChannelRegistry,
    verifyScope: verifyProactiveScope,
    describeScope: async (scope) => {
      const status = await scopeBindingService.status();
      const binding = status?.binding;
      if (!binding || binding.workspaceId !== scope.workspaceId || binding.sessionId !== scope.sessionId) return null;
      return { workspaceName: binding.workspaceName, sessionName: binding.sessionName ?? null };
    },
    decisionProvider: createHiddenContactProvider(currentContactProviders, 'decide'),
    contentProvider: createHiddenContactProvider(currentContactProviders, 'generate'),
    sourceAdapters: {
      'h-memory': {
        async preview({ scope, ref }) {
          const input = contactSourceRef(ref);
          if (!input.memoryId && typeof input.id === 'string' && input.id) input.memoryId = input.id;
          if (typeof input.memoryId !== 'string' || !input.memoryId) return { ok: false, code: 'memory-ref-required' };
          const result = hMemoryService.candidateForG(scope, input);
          if (!result?.ok) return result ?? { ok: false, code: 'h-candidate-unavailable' };
          const candidate = result.candidate;
          return {
            ok: true, content: candidate.summary, contentSource: 'source-content', contentLabel: 'h-memory',
            sourceRef: candidate.sourceRef, sourceVersion: result.revisionToken?.token ?? candidate.sourceRevision,
            kind: candidate.kind, category: candidate.category,
            labels: { sourceModule: 'H', perspective: candidate.perspective, identityStatus: result.view?.identityStatus ?? null },
          };
        },
        async verify({ scope, ref }) {
          const checked = hMemoryService.validateCandidateForG(scope, {
            sourceRef: contactSourceRef(ref), contextAudience: scope.contextAudience,
          });
          if (!checked?.ok || checked.valid === false) return { ok: false, code: checked?.code ?? 'source-invalid', status: 'stale' };
          return { ok: true, status: 'valid', sourceVersion: ref?.revisionToken ?? null };
        },
        async reject() { return { ok: true }; },
      },
      'j-learning-share': {
        async preview({ scope, ref }) {
          const input = contactSourceRef(ref);
          const noteId = input.noteId ?? input.id;
          if (typeof noteId !== 'string' || !noteId) return { ok: false, code: 'j-note-ref-required' };
          const notes = jKnowledgeService.learningNotes({
            workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'g-contact-share',
          }, { directionId: typeof input.directionId === 'string' ? input.directionId : null });
          if (!notes?.ok) return { ok: false, code: notes?.code ?? 'j-source-unavailable' };
          const note = (notes.items ?? []).find((item) => item.id === noteId);
          if (!note) return { ok: false, code: 'source-missing' };
          if (note.status !== 'active' || note.invalidated === true) return { ok: false, code: 'source-revoked' };
          if (typeof note.content !== 'string' || !note.content.trim()) return { ok: false, code: 'j-note-content-empty' };
          const sourceRef = {
            kind: 'j-learning-note', id: note.id,
            directionId: note.directionId ?? input.directionId ?? null,
          };
          return {
            ok: true, content: note.content, contentSource: 'source-content', contentLabel: 'j-learning-note',
            sourceRef, sourceVersion: hashForSource({ id: note.id, content: note.content, status: note.status, updatedAt: note.updatedAt ?? note.createdAt ?? null }),
            kind: 'learning-share', category: 'j-learning-share',
            labels: { sourceModule: 'J', title: note.title ?? null, directionId: sourceRef.directionId, provenance: 'learning-note' },
          };
        },
        async verify({ scope, ref, sourceVersion }) {
          const input = contactSourceRef(ref);
          const notes = jKnowledgeService.learningNotes({
            workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'g-contact-share',
          }, { directionId: typeof input.directionId === 'string' ? input.directionId : null });
          if (!notes?.ok) return { ok: false, code: notes?.code ?? 'j-source-unavailable', status: 'unavailable' };
          const note = (notes.items ?? []).find((item) => item.id === input.id);
          if (!note) return { ok: false, code: 'source-missing', status: 'deleted' };
          if (note.status !== 'active' || note.invalidated === true) return { ok: false, code: 'source-revoked', status: 'revoked' };
          const current = hashForSource({ id: note.id, content: note.content, status: note.status, updatedAt: note.updatedAt ?? note.createdAt ?? null });
          if (current !== sourceVersion) return { ok: false, code: 'source-changed', status: 'changed' };
          return { ok: true, status: 'valid', sourceVersion: current };
        },
        async reject() { return { ok: true }; },
      },
      'b-simulated-dream': {
        async preview({ scope, ref }) {
          const input = contactSourceRef(ref);
          const dreamId = input.dreamId ?? input.id;
          if (typeof dreamId !== 'string' || !dreamId) return { ok: false, code: 'dream-ref-required' };
          const view = await sleepDreamService.view(scope);
          if (!view?.ok) return { ok: false, code: view?.code ?? 'dream-source-unavailable' };
          const dream = (view.savedDreams ?? []).find((item) => item.id === dreamId);
          if (!dream) return { ok: false, code: 'source-missing' };
          if (dream.status !== 'active') return { ok: false, code: 'source-revoked' };
          if (typeof dream.text !== 'string' || !dream.text.trim()) return { ok: false, code: 'dream-content-empty' };
          const sourceRef = { kind: 'sleep-dream', id: dream.id, revision: dream.revision };
          const sourceVersion = hashForSource({ id: dream.id, revision: dream.revision, text: dream.text, status: dream.status });
          return {
            ok: true, content: dream.text, contentSource: 'source-content', contentLabel: 'b-dream',
            sourceRef, sourceVersion, kind: 'dream-share', category: 'b-simulated-dream',
            labels: {
              sourceModule: 'B', isDream: true, simulated: dream.simulated === true,
              imagination: dream.imagination === true, contentIsReality: false,
            },
          };
        },
        async verify({ scope, ref, sourceVersion }) {
          const input = contactSourceRef(ref);
          const view = await sleepDreamService.view(scope);
          if (!view?.ok) return { ok: false, code: view?.code ?? 'dream-source-unavailable', status: 'unavailable' };
          const dream = (view.savedDreams ?? []).find((item) => item.id === input.id);
          if (!dream) return { ok: false, code: 'source-missing', status: 'deleted' };
          if (dream.status !== 'active') return { ok: false, code: 'source-revoked', status: 'archived' };
          const current = hashForSource({ id: dream.id, revision: dream.revision, text: dream.text, status: dream.status });
          if (current !== sourceVersion) return { ok: false, code: 'source-changed', status: 'changed' };
          return { ok: true, status: 'valid', sourceVersion: current };
        },
        async reject() { return { ok: true }; },
      },
      'c-agent-state': {
        async preview({ scope }) {
          const workspace = await cMoodWorkspaces.getById(scope.workspaceId);
          if (!workspace) return { ok: false, code: 'workspace-unavailable' };
          const view = await cMoodService.agentStateView(workspace);
          if (!view?.ok) return { ok: false, code: view?.code ?? 'c-agent-state-unavailable' };
          const agent = view.agent;
          if (!agent || agent.enabled !== true || agent.status !== 'ok') return { ok: false, code: 'c-agent-state-unavailable' };
          const state = agent.derived?.state ?? {};
          if (![state.valence, state.energy, state.tension].some(Number.isFinite)) return { ok: false, code: 'c-agent-state-empty' };
          const num = (value) => Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '未知';
          const content = `我此刻的 C 模拟状态：愉悦 ${num(state.valence)}，能量 ${num(state.energy)}，紧张 ${num(state.tension)}。这只是我的模拟状态，不包含用户心情。`;
          const current = hashForSource({
            enabled: agent.enabled === true, status: agent.status,
            state: { valence: state.valence ?? null, energy: state.energy ?? null, tension: state.tension ?? null },
            evaluatedAt: agent.derived?.evaluatedAt ?? null,
          });
          return {
            ok: true, content, contentSource: 'source-content', contentLabel: 'c-agent-simulated-state',
            sourceRef: { kind: 'c-agent-state', id: 'agent-simulated-state' }, sourceVersion: current,
            kind: 'state-share', category: 'c-agent-state',
            labels: { sourceModule: 'C', agentOnly: true, simulated: true, userMoodIncluded: false },
          };
        },
        async verify({ scope, sourceVersion }) {
          const workspace = await cMoodWorkspaces.getById(scope.workspaceId);
          if (!workspace) return { ok: false, code: 'workspace-unavailable', status: 'unavailable' };
          const view = await cMoodService.agentStateView(workspace);
          if (!view?.ok) return { ok: false, code: view?.code ?? 'c-agent-state-unavailable', status: 'unavailable' };
          const agent = view.agent;
          if (!agent || agent.enabled !== true || agent.status !== 'ok') return { ok: false, code: 'source-revoked', status: 'disabled' };
          const state = agent.derived?.state ?? {};
          const current = hashForSource({
            enabled: agent.enabled === true, status: agent.status,
            state: { valence: state.valence ?? null, energy: state.energy ?? null, tension: state.tension ?? null },
            evaluatedAt: agent.derived?.evaluatedAt ?? null,
          });
          if (current !== sourceVersion) return { ok: false, code: 'source-changed', status: 'changed' };
          return { ok: true, status: 'valid', sourceVersion: current };
        },
        async reject() { return { ok: true }; },
      },
    },
    onContactStopped: async (scope, info) => {
      try { await autonomousLifeService.withdrawPendingShares(scope, info?.reason ?? 'contact-stopped'); } catch { /* life local readback stays */ }
      try { await gProactiveService.stop(scope, { confirm: true }); } catch { /* legacy g may be off; stop barrier still handled by G */ }
    },
  });
  gEvaluationService = createGBehaviorEvaluationService({
    statePath: path.join(changeHistoryDir, 'g-evaluation.json'),
    now: () => Date.now(),
    verifyScope: verifyProactiveScope,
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
    routine: routineService, heartbeat: heartbeatService, persona: personaService,
    sleep: sleepDreamService, dayPlan: dayPlanService, dateOccasion: dateOccasionService,
    fDiary: fDiaryService,
    hMemory: hMemoryService, gProactive: gProactiveService, gContact: gContactService, autonomy: autonomyService,
    life: autonomousLifeService, jKnowledge: jKnowledgeService, continuity: continuityService,
    cMood: cMoodService, cMoodWorkspaces, dataService, probePrompt: () => promptProbe(),
  });
  const controlService = createControlService({
    consoleViews: consoleViewService,
    resolveDiaryScope,
    gProactive: gProactiveService,
    gContact: gContactService,
    jKnowledge: jKnowledgeService,
    hMemory: hMemoryService,
    heartbeat: heartbeatService,
  });
  function backgroundView() { return { ...backgroundState }; }
  async function liveServicePhases() {
    const next = { ...backgroundState };
    try { const view = await heartbeatService.viewState(); next.heartbeatPhase = view?.phase ?? next.heartbeatPhase; }
    catch { next.heartbeatPhase = 'unavailable'; }
    try { const view = autonomyService?.viewState?.(); next.autonomyPhase = view?.phase ?? next.autonomyPhase; }
    catch { next.autonomyPhase = 'unavailable'; }
    return next;
  }
  async function startBackgroundServices() {
    if (latestUpgradeStartup?.ok !== true) return { ok: false, code: 'upgrade-check-not-passed', ...backgroundView() };
    if (backgroundStarted) return { ok: true, alreadyStarted: true, ...backgroundView() };
    if (backgroundStartPromise) return await backgroundStartPromise;
    backgroundStartPromise = (async () => {
      backgroundState = {
        ...backgroundState, phase: 'starting', lastAttemptAt: new Date().toISOString(), lastError: null,
        startAttempts: (backgroundState.startAttempts ?? 0) + 1,
      };
      const errors = [];
      try { await heartbeatService.start(); backgroundState.heartbeatStart = 'ok'; }
      catch (error) { backgroundState.heartbeatStart = 'failed'; errors.push(`heartbeat:${error?.code ?? 'start-failed'}`); }
      try { await autonomyService.start(); backgroundState.autonomyStart = 'ok'; }
      catch (error) { backgroundState.autonomyStart = 'failed'; errors.push(`autonomy:${error?.code ?? 'start-failed'}`); }
      const live = await liveServicePhases();
      backgroundStarted = errors.length === 0;
      backgroundState = { ...live, started: backgroundStarted, phase: backgroundStarted ? 'running' : 'failed', lastError: errors.length ? errors.join(',') : null };
      return { ok: backgroundStarted, alreadyStarted: false, ...backgroundView() };
    })();
    try { return await backgroundStartPromise; }
    finally { backgroundStartPromise = null; }
  }
  async function retryUpgradeStartup() {
    let latest;
    try { latest = await upgradeService.runStartup(); }
    catch (error) {
      latest = {
        ok: false, phase: 'failed',
        error: { code: error?.code ?? 'upgrade-retry-failed', message: String(error?.message ?? error) },
        display: { zh: '升级检查未完成，后台任务未启动。', en: 'Upgrade check did not complete; background tasks were not started.' },
      };
    }
    latestUpgradeStartup = latest;
    if (latest?.ok === true) {
      const background = await startBackgroundServices();
      return { ...latest, startup: firstUpgradeStartup, latestStartup: latest, background };
    }
    if (!backgroundStarted) {
      backgroundState = {
        ...backgroundState, phase: 'waiting-for-upgrade-check',
        lastAttemptAt: new Date().toISOString(), lastError: latest?.error?.code ?? 'upgrade-check-failed',
      };
    }
    return { ...latest, startup: firstUpgradeStartup, latestStartup: latest, background: backgroundView() };
  }
  async function upgradeStatusView() {
    const status = upgradeService.status();
    return { ...status, startup: firstUpgradeStartup, latestStartup: latestUpgradeStartup, background: await liveServicePhases() };
  }
  ctx.effect(() => () => controlService.dispose(), 'soulheart.control-memory');
  if (typeof ctx.provide === 'function') ctx.provide('soulheartHeartbeat', heartbeatService);
  ctx.effect(() => () => heartbeatService.dispose(), 'soulheart.heartbeat-runtime');
  ctx.effect(() => () => autonomyService.dispose(), 'soulheart.autonomy-runtime');
  ctx.effect(() => () => gProactiveService.dispose(), 'soulheart.g-proactive-runtime');
  ctx.effect(() => () => gContactService.dispose(), 'soulheart.g-contact-runtime');
  ctx.effect(() => () => gEvaluationService.dispose(), 'soulheart.g-evaluation-runtime');
  ctx.effect(() => () => hMemoryService.close(), 'soulheart.h-memory-runtime');
  ctx.effect(() => () => jKnowledgeService.close(), 'soulheart.j-knowledge-runtime');
  ctx.effect(() => () => autonomousLifeService?.dispose(), 'soulheart.autonomous-life-runtime');
  ctx.effect(() => () => continuityService.close(), 'soulheart.continuity-runtime');
  ctx.effect(() => () => dateOccasionService?.dispose?.(), 'soulheart.date-occasion-runtime');
  const rpcService = {
    ...dataService,
    snapshot: async (payload = {}) => {
      const data = await dataService.snapshot();
      const view = changeService.viewState();
      const routine = await routineService.viewState(data);
      const heartbeatRuntime = await heartbeatService.viewState();
      const consoleMode = payload?.consoleViews === true || (typeof payload?.viewId === 'string' && payload.viewId.length > 0);
      let consoleDirectory = null;
      let consoleResolution = null;
      try { consoleDirectory = await consoleViewService.catalog(); }
      catch { consoleDirectory = { ok: false, code: 'console-directory-failed' }; }
      if (consoleMode) {
        try {
          if (typeof payload?.viewId === 'string' && payload.viewId) {
            consoleResolution = await consoleViewService.resolveView(payload.viewId, {
              ...(Number.isInteger(payload.viewRevision) ? { targetRevision: payload.viewRevision } : {}),
            });
          } else if (consoleDirectory?.ok && consoleDirectory.selection?.status === 'selected') {
            consoleResolution = await consoleViewService.resolveView(consoleDirectory.selection.viewId, {});
          } else {
            consoleResolution = await consoleViewService.activeResolution({});
          }
        } catch { consoleResolution = { ok: false, code: 'console-resolution-failed' }; }
      }
      const activeView = consoleResolution?.ok ? consoleResolution : null;
      let cMoodView = null;
      let moodSummary = null;
      let consoleView = null;
      try {
        if (consoleMode && activeView) {
          const workspace = await cMoodWorkspaces.getById(activeView.workspaceId);
          if (!workspace) throw new Error('workspace-unavailable');
          const result = await cMoodService.view(workspace);
          if (result?.ok) {
            cMoodView = result;
            moodSummary = summarizeCMood(result);
          }
          consoleView = await consoleViewService.layout(activeView.viewId);
        } else if (!consoleMode) {
          const workspace = await cMoodWorkspaces.defaultWorkspace();
          if (workspace) {
            const result = await cMoodService.view(workspace);
            if (result?.ok) {
              cMoodView = result;
              moodSummary = summarizeCMood(result);
            }
            consoleView = await consoleLayoutService.view(workspace);
          }
        }
      } catch {}
      const personaSummary = await personaService.summary();
      let scopeStatus = null;
      try { scopeStatus = await scopeBindingService.status(); }
      catch { scopeStatus = { ok: false, status: 'registry-unavailable', revision: scopeBindingService.revision(), binding: null, candidates: [] }; }
      const workspaceScope = consoleMode
        ? (activeView ? { workspaceId: activeView.workspaceId } : null)
        : await defaultWorkspaceScope();
      const workspaceContext = consoleMode
        ? (activeView ? {
          ...workspaceScope, bindingRevision: activeView.targetRevision,
          viewId: activeView.viewId, viewRevision: activeView.targetRevision,
        } : null)
        : (workspaceScope ? { ...workspaceScope, bindingRevision: scopeBindingService.revision() } : null);
      const diaryContext = consoleMode
        ? (activeView?.sessionId ? { workspaceId: activeView.workspaceId, sessionId: activeView.sessionId } : null)
        : await defaultDiaryScope();
      const fDiarySummary = diaryContext ? fDiaryService.summary({ ...diaryContext, contextAudience: 'owner' }) : { ok: false, code: 'diary-scope-unavailable' };
      let gContactStatus = { ok: false, code: 'diary-scope-unavailable' };
      let gEvaluationStatus = { ok: false, code: 'diary-scope-unavailable' };
      if (diaryContext) {
        try { gContactStatus = await gContactService.status({ ...diaryContext, contextAudience: 'owner' }); }
        catch { gContactStatus = { ok: false, code: 'g-contact-status-failed' }; }
        try { gEvaluationStatus = await gEvaluationService.status({ ...diaryContext, contextAudience: 'owner' }); }
        catch { gEvaluationStatus = { ok: false, code: 'g-evaluation-status-failed' }; }
      }
      const autonomy = autonomyService.viewState();
      if (diaryContext) {
        try { await autonomousLifeService.reconcileShares({ ...diaryContext, contextAudience: 'owner' }); } catch { /* readback still shows the durable life state */ }
      }
      let gProactive = diaryContext ? await gProactiveService.view({ ...diaryContext, contextAudience: 'owner' }) : { ok: false, code: 'diary-scope-unavailable' };
  let hMemorySummary = { ok: false, code: 'h-scope-unavailable' };
      if (workspaceScope) {
        const hView = hMemoryService.view({ workspaceId: workspaceScope.workspaceId });
        let h416Status = null;
        try { h416Status = hMemoryService.h416?.providerStatus({ workspaceId: workspaceScope.workspaceId }) ?? null; } catch { h416Status = null; }
        hMemorySummary = hView.ok ? { ok: true, summary: hView.summary, policy: hView.policy, autoInject: hView.autoInject, modelCall: false,
          h416: { policy: hView.h416Policy ?? null, autoInject: hView.autoInject, provider: h416Status } } : hView;
  }
  let jKnowledgeSummary = { ok: false, code: 'j-scope-unavailable' };
  if (workspaceScope) {
    try {
      const jView = jKnowledgeService.view({ workspaceId: workspaceScope.workspaceId, contextAudience: 'owner' });
      jKnowledgeSummary = jView.ok ? { ok: true, summary: jView.summary, policy: jView.policy } : jView;
    } catch { jKnowledgeSummary = { ok: false, code: 'j-view-unavailable' }; }
  }
  const autonomousLife = autonomousLifeService.viewState(diaryContext ? { ...diaryContext, contextAudience: 'owner' } : null);
      let sleepSummary = { ok: false, code: 'scope-unavailable' };
      let dayPlanSummary = { ok: false, code: 'scope-unavailable' };
      let datesSummary = { ok: false, code: 'scope-unavailable' };
      if (diaryContext) {
        const bdeScope = { ...diaryContext, contextAudience: 'owner' };
        try {
          const sleepView = await sleepDreamService.view(bdeScope);
          if (sleepView?.ok) {
            const current = sleepView.currentSession;
            sleepSummary = {
              ok: true,
              sleepTrackingEnabled: sleepView.sleepTrackingEnabled === true,
              currentSession: current ? {
                id: current.id ?? null, status: current.status ?? null,
                needsConfirmation: current.needsConfirmation === true,
                startedAtUtcMs: current.startedAtUtcMs ?? null,
                startedLocalDate: current.startedLocalDate ?? null,
                startTimeZone: current.startTimeZone ?? null,
              } : null,
              savedDreamCount: Array.isArray(sleepView.savedDreams) ? sleepView.savedDreams.length : 0,
              lifeDreamCount: Array.isArray(sleepView.lifeDreams) ? sleepView.lifeDreams.length : 0,
              legacyAvailable: sleepView.legacy?.available === true,
              tonight: sleepView.tonight && sleepView.tonight.ok !== false ? {
                nightDate: sleepView.tonight.nightDate ?? null,
                timeZone: sleepView.tonight.timeZone ?? null,
                suppressionActive: sleepView.tonight.suppressionActive === true,
              } : null,
            };
          } else sleepSummary = { ok: false, code: sleepView?.code ?? 'sleep-summary-unavailable' };
        } catch { sleepSummary = { ok: false, code: 'sleep-summary-failed' }; }
        try {
          const dayView = await dayPlanService.view(bdeScope, { includeArchived: true });
          if (dayView?.ok) {
            const plans = Array.isArray(dayView.plans) ? dayView.plans : [];
            const proposals = Array.isArray(dayView.proposals) ? dayView.proposals : [];
            dayPlanSummary = {
              ok: true,
              planCount: plans.length,
              activePlanCount: plans.filter((plan) => plan.status === 'active').length,
              pausedPlanCount: plans.filter((plan) => plan.status === 'paused').length,
              draftProposalCount: proposals.filter((proposal) => proposal.status === 'pending-owner').length,
              interestCount: Array.isArray(dayView.interests) ? dayView.interests.length : 0,
            };
          } else dayPlanSummary = { ok: false, code: dayView?.code ?? 'day-plan-summary-unavailable' };
        } catch { dayPlanSummary = { ok: false, code: 'day-plan-summary-failed' }; }
        try {
          const dateView = await dateOccasionService.view(bdeScope, { revealHidden: false });
          if (dateView?.ok) {
            const events = Array.isArray(dateView.events) ? dateView.events : [];
            datesSummary = {
              ok: true,
              eventCount: events.length,
              hiddenCount: Number.isInteger(dateView.hiddenCount) ? dateView.hiddenCount : events.filter((event) => event.hidden === true).length,
              candidateCount: Array.isArray(dateView.candidates) ? dateView.candidates.length : 0,
              reminderEligibleCount: events.filter((event) => event.status === 'active' && event.silent !== true
                && (event.reminder?.mode === 'advance' || event.reminder?.mode === 'on-day')).length,
            };
          } else datesSummary = { ok: false, code: dateView?.code ?? 'dates-summary-unavailable' };
        } catch { datesSummary = { ok: false, code: 'dates-summary-failed' }; }
      }
      const moduleStatus = buildModuleStatusSnapshot({
        heartbeatRuntime, cMood: cMoodView, persona: personaSummary, fDiary: fDiarySummary, autonomy,
        gProactive, hMemory: hMemorySummary, jKnowledge: jKnowledgeSummary,
        sleepDream: sleepSummary, dayPlan: dayPlanSummary, dateOccasion: datesSummary,
      });
      let continuitySummary = { ok: false, code: 'scope-unavailable' };
      try {
        const summaryWorkspaceId = workspaceScope?.workspaceId ?? diaryContext?.workspaceId ?? null;
        if (summaryWorkspaceId) continuitySummary = await continuityService.summary({ workspaceId: summaryWorkspaceId });
        else continuitySummary = { ok: false, code: 'scope-unavailable' };
      } catch { continuitySummary = { ok: false, code: 'continuity-summary-unavailable' }; }
      let uiPreferences = null;
      try { uiPreferences = (await platformService.getPreferences()).preferences ?? null; }
      catch { uiPreferences = null; }
      const featureDirectory = platformService.featureDirectory('zh');
      const upgradeView = await upgradeStatusView();
      return {
        ...data, ...view, routine, heartbeatRuntime, moduleStatus, scopeStatus, workspaceContext, gContactStatus, gEvaluationStatus,
  cMoodSummary: moodSummary, console: consoleView, personaSummary, fDiarySummary, autonomy, autonomousLife, gProactive, hMemorySummary, jKnowledgeSummary, continuitySummary, diaryContext,
  sleepSummary, dayPlanSummary, datesSummary,
  consoleDirectory,
  consoleContext: consoleMode && activeView ? {
    viewId: activeView.viewId, targetRevision: activeView.targetRevision,
    workspaceId: activeView.workspaceId, sessionId: activeView.sessionId ?? null,
    directoryRevision: activeView.directoryRevision,
  } : null,
  consoleResolution: consoleMode
    ? (consoleResolution?.ok ? { ok: true, viewId: activeView.viewId, targetRevision: activeView.targetRevision }
      : { ok: false, code: consoleResolution?.code ?? 'console-unavailable', reason: consoleResolution?.reason ?? null, selection: consoleDirectory?.selection ?? null })
      : null,
        uiPreferences, featureDirectory, upgrade: upgradeView,
      };
    },
  };
  registerSoulheartRpc(ctx, rpcService, changeService, routineService, heartbeatService, {
    service: cMoodService,
    workspaces: cMoodWorkspaces,
  }, personaService, consoleLayoutService, fDiaryService, autonomyService, resolveDiaryScope, gProactiveService, hMemoryService, jKnowledgeService, autonomousLifeService, continuityService, integrationService, {
    sleep: sleepDreamService, dayPlan: dayPlanService, dateOccasion: dateOccasionService,
  }, scopeBindingService, gContactService, gEvaluationService, consoleViewService, {
    platform: platformService,
    upgrade: upgradeService,
    upgradeStatus: upgradeStatusView,
    upgradeRetry: retryUpgradeStartup,
    update: updateService,
    resources: resourceStatsService,
    control: controlService,
  });

  // Cordis may not have constructed the tools service yet while this plugin's
  // apply() is running. Register when the injected service scope is live;
  // looking it up immediately silently misses every tool.
  ctx.inject(['tools'], (scope) => {
    const tools = scope.tools ?? scope.get?.('tools');
    if (!tools || typeof tools.register !== 'function') return;
    // DSH 0.4 exposes tools.include(): definitions stay in a per-Agent source
    // and are exposed only after the permanent Soulheart loader selects them.
    // A Host without include keeps the old all-registered fallback.
    const supportsLazyTools = typeof tools.include === 'function';
    const lazyTools = supportsLazyTools ? new SoulheartLazyToolRegistry() : null;
    const toolTarget = lazyTools ?? tools;
    if (lazyTools) lazyToolsRef = lazyTools;
    toolsServiceRef = tools;
    const agentTools = createSoulheartAgentTools({
      ctx, setupService, scheduleService, dailyService, routineService, heartbeatService,
    });
    const disposeTools = agentTools.register(toolTarget);
    scope.effect(() => () => disposeTools(), 'soulheart.agent-tools');
    const moodTools = createSoulheartMoodTools({
      ctx, moodService: cMoodService, moodWorkspaces: cMoodWorkspaces,
    });
    const disposeMoodTools = moodTools.register(toolTarget);
    scope.effect(() => () => disposeMoodTools(), 'soulheart.mood-tools');
    const personaTools = createSoulheartPersonaTools({ ctx, personaService });
    const disposePersonaTools = personaTools.register(toolTarget);
    scope.effect(() => () => disposePersonaTools(), 'soulheart.persona-tools');
    const diaryTools = createSoulheartFDiaryTools({ ctx, fDiary: fDiaryService, moodWorkspaces: cMoodWorkspaces });
    const disposeDiaryTools = diaryTools.register(toolTarget);
    scope.effect(() => () => disposeDiaryTools(), 'soulheart.diary-tools');
    const hTools = createSoulheartHMemoryTools({ hMemory: hMemoryService, moodWorkspaces: cMoodWorkspaces });
    const disposeHTools = hTools.register(toolTarget);
    scope.effect(() => () => disposeHTools(), 'soulheart.h-memory-tools');
    const h416Tools = createSoulheartHMemory416Tools({ hMemory: hMemoryService, moodWorkspaces: cMoodWorkspaces });
    const disposeH416Tools = h416Tools.register(toolTarget);
    scope.effect(() => () => disposeH416Tools(), 'soulheart.h-memory-416-tools');
    const jTools = createSoulheartJKnowledgeTools({ jKnowledge: jKnowledgeService, moodWorkspaces: cMoodWorkspaces });
    const disposeJTools = jTools.register(toolTarget);
    scope.effect(() => () => disposeJTools(), 'soulheart.j-knowledge-tools');
    const lifeTools = createSoulheartLifeTools({ autonomousLife: autonomousLifeService, moodWorkspaces: cMoodWorkspaces });
    const disposeLifeTools = lifeTools.register(toolTarget);
    scope.effect(() => () => disposeLifeTools(), 'soulheart.autonomous-life-tools');
    const continuityTools = createSoulheartContinuityTools({ continuity: continuityService, moodWorkspaces: cMoodWorkspaces });
    const disposeContinuityTools = continuityTools.register(toolTarget);
    scope.effect(() => () => disposeContinuityTools(), 'soulheart.continuity-tools');
    const integrationTools = createSoulheartIntegrationTools({ integration: integrationService, moodWorkspaces: cMoodWorkspaces });
    const disposeIntegrationTools = integrationTools.register(toolTarget);
    scope.effect(() => () => disposeIntegrationTools(), 'soulheart.integration-tools');
    const consoleViewTools = createSoulheartConsoleViewTools({ consoleViews: consoleViewService, moodWorkspaces: cMoodWorkspaces });
    const disposeConsoleViewTools = consoleViewTools.register(toolTarget);
    scope.effect(() => () => disposeConsoleViewTools(), 'soulheart.console-view-tools');
    const bdeTools = createSoulheartBdeTools({
      dayPlan: dayPlanService, dateOccasion: dateOccasionService, moodWorkspaces: cMoodWorkspaces,
    });
    const disposeBdeTools = bdeTools.register(toolTarget);
    scope.effect(() => () => disposeBdeTools(), 'soulheart.bde-tools');
    if (lazyTools) {
      const disposeLoader = tools.register(createSoulheartToolLoader(lazyTools));
      scope.effect(() => () => disposeLoader(), 'soulheart.tool-loader');
      const disposeInclude = tools.include(lazyTools);
      scope.effect(() => () => disposeInclude(), 'soulheart.lazy-tool-include');
    }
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
    const hBridge = attachHMemoryPrompt(prompt, hMemoryService);
    if (hBridge.attached) scope.effect(() => () => hBridge.dispose(), 'soulheart.h-memory-context-prompt');
  });

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The formal heartbeat timer is disposed by the effect above.
  if (firstUpgradeStartup?.ok === true) void startBackgroundServices().catch(() => {});
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
