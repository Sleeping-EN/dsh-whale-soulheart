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
import { createDayHabitService } from './day-habit-service.js';
import { createSchedulePlanService } from './schedule-plan-service.js';
import { createDailyPlanService } from './daily-plan-service.js';
import { createChangeService } from './change-service.js';
import { createSoulheartAgentTools } from './agent-tools.js';
import { createRoutineService, defaultRoutineConfigPath } from './routine-service.js';
import { createAHeartbeatService } from './a-heartbeat-service.js';
import { createBackgroundStartup } from './background-startup.js';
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
import { createIndividualConfigService } from './individual-config-service.js';
import { attachIndividualPrompt } from './individual-prompt.js';
import { createIndividualTemplateService } from './individual-template-service.js';
import { buildHostCapabilities } from '../core/host-capabilities.js';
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
import { createLegacyClaimService } from './legacy-claim-service.js';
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
import { individualIdentityMigration } from './individual-migration.js';
import { createUpdateService } from './update-service.js';
import { createResourceStatsService } from './resource-stats.js';
import { createPlatformService } from './platform-service.js';
import { createControlService } from './control-service.js';
import { createSessionDirectoryService } from './session-directory-service.js';
import { createAuthorizationCenterService } from './authorization-center-service.js';
import { createIndividualLifecycleService } from './individual-lifecycle-service.js';
import { createAuthorizationRuntimeAdapters } from './authorization-runtime-adapters.js';
import { createVersionStateService } from './version-state-service.js';
import { createEntryHealthService } from './entry-health-service.js';
import { createSetupWizardService } from './setup-wizard-service.js';
import { createSoulheartAuthorizationTools } from './authorization-center-tools.js';
import { createSoulheartEntryHealthTools } from './entry-health-tools.js';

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
    migrations: [individualIdentityMigration],
  });
  const firstUpgradeStartup = upgradeService.runStartup();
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
  const dayHabitService = createDayHabitService({
    statePath: path.join(dataRoot, 'day-habit-state.json'),
    now: () => Date.now(),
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
  let resolveOwnerForC = null;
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
    resolveOwner: async (sessionId) => {
      if (typeof resolveOwnerForC !== 'function') return { ok: false, code: 'owner-resolver-unavailable' };
      return await resolveOwnerForC({ sessionId });
    },
    onInternalEvent: async (event) => {
      // A heartbeat opportunity belongs to the activation's own session. It
      // must never disappear merely because the owner is viewing another tab.
      const workspaceId = await workspaceIdForSession(event?.sessionId);
      const target = workspaceId && event?.sessionId ? { workspaceId, sessionId: event.sessionId } : null;
      const resolved = target ? await resolveBackgroundDiaryScope(target) : null;
      const currentOwner = typeof resolveOwnerForC === 'function'
        ? await resolveOwnerForC({ ...(workspaceId ? { workspaceId } : {}), sessionId: event?.sessionId })
        : { ok: false, code: 'owner-resolver-unavailable' };
      if (!currentOwner?.ok) return { ok: true, skipped: 'owner-unbound', reason: currentOwner?.code ?? 'owner-unresolved' };
      if (!event?.activationOwner || event.activationOwner.ownerId !== currentOwner.individualId) {
        return { ok: true, skipped: 'activation-owner-mismatch' };
      }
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
  async function readSessionTitleSnapshots(ids) {
    try {
      const query = ctx.get?.('sessionQuery');
      if (query && typeof query.readTitleSnapshots === 'function') {
        const rows = await query.readTitleSnapshots(ids);
        return Array.isArray(rows) ? rows : [];
      }
      const sessionsService = ctx.get?.('sessions');
      const titleService = ctx.get?.('sessionTitle');
      const output = [];
      if (sessionsService && typeof sessionsService.get === 'function' && titleService && typeof titleService.get === 'function') {
        for (const id of ids) {
          const session = sessionsService.get(id);
          if (!session) continue;
          const snapshot = titleService.get(session);
          if (snapshot) output.push({ sessionId: id, title: snapshot, sourceKind: snapshot.source?.kind ?? null });
        }
      }
      return output;
    } catch { return []; }
  }
  async function listHostSessionRecords() {
    try {
      const query = ctx.get?.('sessionQuery');
      if (query && typeof query.listSessions === 'function') {
        const rows = await query.listSessions();
        return Array.isArray(rows) ? rows : null;
      }
    } catch { /* sessionAccess below is still authoritative */ }
    return null;
  }
  const sessionDirectoryService = createSessionDirectoryService({
    sessionAccess: hostSessions,
    workspaceAccess: cMoodWorkspaces,
    readTitles: readSessionTitleSnapshots,
    listHostSessions: listHostSessionRecords,
    now: () => Date.now(),
  });
  const scopeBindingService = createScopeBindingService({
    workspaceAccess: cMoodWorkspaces,
    selectionPath: path.join(changeHistoryDir, 'workspace-selection.json'),
    sessionAccess: hostSessions,
    sessionMetadata: (sessionId) => sessionDirectoryService.titleOf(sessionId),
    sessionDirectory: sessionDirectoryService,
  });
  heartbeatSessionDirectory = createHeartbeatSessionDirectory({
    sessionAccess: hostSessions, scopeBinding: scopeBindingService,
  });
  const cMoodService = createCMoodService({
    dataRoot: path.join(changeHistoryDir, 'c-mood'),
    now: () => Date.now(),
    ownerMode: true,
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
      const owner = typeof resolveOwnerForC === 'function'
        ? await resolveOwnerForC({ workspaceId: workspace.id, sessionId })
        : { ok: false, code: 'owner-resolver-unavailable' };
      if (!owner?.ok) return { ok: false, code: owner?.code ?? 'owner-unresolved' };
      const view = await cMoodService.agentStateView(workspace, owner.individualId, { sessionId });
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
    bindingScope: personaBindingScope,
    verifyOwner: async (ownerId, target) => {
      try {
        const catalog = await consoleViewService.catalog();
        if (!catalog?.ok) return { ok: false, code: 'owner-directory-unavailable' };
        const individual = (catalog.individuals ?? []).find((item) => item.individualId === ownerId) ?? null;
        if (!individual) return { ok: false, code: 'owner-missing' };
        if (individual.status === 'archived') return { ok: false, code: 'owner-archived' };
        if (target?.channelKey) {
          const channel = (catalog.channels ?? []).find((item) => `${item.workspaceId}|${item.sessionId ?? ''}` === target.channelKey) ?? null;
          if (!channel || channel.status !== 'active' || channel.individualId !== ownerId) return { ok: false, code: 'owner-channel-changed' };
          if (target.channelId && channel.channelId !== target.channelId) return { ok: false, code: 'owner-channel-changed' };
          if (target.channelRevision !== undefined && target.channelRevision !== null
            && (channel.revision ?? null) !== target.channelRevision) return { ok: false, code: 'owner-channel-changed' };
        }
        return { ok: true };
      } catch { return { ok: false, code: 'owner-check-failed' }; }
    },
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
  const individualConfigService = createIndividualConfigService({
    configPath: path.join(changeHistoryDir, 'individual-config.json'),
    viewsPath: consoleViewService.path,
    now: () => Date.now(),
  });
  const resolvePersonaOwner = async (scope) => {
    if (!scope || typeof scope.sessionId !== 'string' || !scope.sessionId) return { ok: false, code: 'scope-required' };
    const resolved = individualConfigService.individualForSession(scope.sessionId);
    if (!resolved.ok) return resolved;
    if (typeof scope.workspaceId === 'string' && scope.workspaceId && resolved.workspaceId !== scope.workspaceId) {
      return { ok: false, code: 'workspace-mismatch' };
    }
    return resolved;
  };
  resolveOwnerForC = resolvePersonaOwner;
  const resolveHOwnerBinding = (sessionId) => {
    try {
      const resolved = individualConfigService.individualForSession(sessionId);
      if (!resolved.ok) return resolved;
      return {
        ok: true,
        binding: {
          ownerId: resolved.individualId, workspaceId: resolved.workspaceId, sessionId: resolved.sessionId,
          channelKey: resolved.channelKey, channelId: resolved.channelId ?? null,
          channelRevision: resolved.channelRevision,
        },
      };
    } catch { return { ok: false, code: 'owner-binding-failed' }; }
  };
  async function personaBindingScope(ownerId) {
    try {
      const catalog = await consoleViewService.catalog();
      if (!catalog?.ok) return { ok: false, code: 'owner-directory-unavailable' };
      const individual = (catalog.individuals ?? []).find((item) => item.individualId === ownerId) ?? null;
      if (!individual) return { ok: false, code: 'owner-missing' };
      if (individual.status === 'archived') return { ok: false, code: 'owner-archived' };
      const views = (catalog.views ?? []).filter((view) => !view.removed);
      const activeChannels = (catalog.channels ?? [])
        .filter((channel) => channel.individualId === ownerId && channel.status === 'active');
      const raw = [];
      for (const channel of activeChannels) {
          const view = views.find((entry) => entry.target?.workspaceId === channel.workspaceId
            && entry.target?.sessionId === channel.sessionId) ?? null;
          let resolved = null;
          try { resolved = await sessionDirectoryService.resolve(channel.sessionId); } catch { resolved = null; }
          const session = resolved?.ok === true ? resolved.session : null;
          const label = String(session?.displayName || view?.targetState?.sessionLabel || view?.label || '').trim();
          raw.push({
            channelKey: channel.channelKey, channelId: channel.channelId ?? null, revision: channel.revision ?? 0,
            workspaceId: channel.workspaceId,
            workspaceName: session?.workspaceName ?? view?.targetState?.workspaceName ?? null,
            sessionId: channel.sessionId, shortId: session?.shortId || String(channel.sessionId ?? '').slice(-6) || null,
            name: label || null, nameSource: session?.nameSource ?? null,
            viewId: view?.viewId ?? null, viewLabel: view?.label ?? null, nameConflict: false,
          });
      }
      const nameCounts = new Map();
      for (const conversation of raw) {
        if (conversation.name) nameCounts.set(conversation.name, (nameCounts.get(conversation.name) ?? 0) + 1);
      }
      for (const conversation of raw) {
        conversation.nameConflict = !conversation.name || conversation.nameSource === 'short-id-fallback'
          || (nameCounts.get(conversation.name) ?? 0) > 1;
      }
      raw.sort((left, right) => String(left.workspaceName ?? left.workspaceId).localeCompare(String(right.workspaceName ?? right.workspaceId))
        || String(left.name ?? '').localeCompare(String(right.name ?? ''))
        || String(left.sessionId).localeCompare(String(right.sessionId)));
      const signature = raw.map((entry) => `${entry.workspaceId}|${entry.sessionId}|${entry.channelId ?? ''}|${entry.revision}`).join(';');
      return {
        ok: true, ownerId, signature, count: raw.length, conversations: raw,
        directoryRevision: catalog.directoryRevision ?? null,
      };
    } catch { return { ok: false, code: 'owner-scope-failed' }; }
  }
  const individualTemplateService = createIndividualTemplateService({
    templatePath: path.join(changeHistoryDir, 'individual-config-templates.json'),
    configService: individualConfigService,
    now: () => Date.now(),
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
  function ownerIdForDiaryScope(workspaceId, sessionId) {
    try {
      if (typeof individualConfigService?.individualForSession !== 'function') return { ownerId: null };
      const resolved = individualConfigService.individualForSession(sessionId);
      if (!resolved?.ok || resolved.workspaceId !== workspaceId) return { ownerId: null };
      return {
        ownerId: resolved.individualId,
        ownerBindingRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
      };
    } catch { return { ownerId: null }; }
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
          ownerId: ownerIdForDiaryScope(resolved.workspaceId, resolved.sessionId).ownerId,
          ownerBindingRevision: ownerIdForDiaryScope(resolved.workspaceId, resolved.sessionId).ownerBindingRevision,
          ownerReview: request.ownerReview === true,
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
        ownerId: ownerIdForDiaryScope(canonicalWorkspaceId, sessionId).ownerId,
        ownerBindingRevision: ownerIdForDiaryScope(canonicalWorkspaceId, sessionId).ownerBindingRevision,
        ownerReview: request.ownerReview === true,
        ...(hostWorkspaceId ? { hostWorkspaceId } : {}),
      },
      bindingRevision: verified.revision,
    };
  }
  let autonomyService = null;
  let hMemoryService = null;
  let authorizationCenterService = null;
  let authorizationGuard = null;
  async function recordCenterExecution(verdict, entry) {
    if (!authorizationCenterService || !verdict?.mapped) return;
    try {
      await authorizationCenterService.recordExecution({
        individualId: verdict.individualId ?? null,
        channelKey: verdict.channelKey ?? null,
        module: entry.module, action: entry.action, result: entry.result,
        actor: entry.actor ?? 'agent', reasonCode: entry.reasonCode ?? null, summary: entry.summary ?? null,
      });
    } catch { /* execution history is best-effort and never changes the business result */ }
  }
  const fDiaryService = createFDiaryService({
    statePath: path.join(changeHistoryDir, 'f-diary.json'),
    now: () => Date.now(),
    ownerIsolation: true,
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
      if (typeof scope.ownerId === 'string' && scope.ownerId) {
        const owner = typeof resolveOwnerForC === 'function'
          ? await resolveOwnerForC({ workspaceId: scope.workspaceId, sessionId: scope.sessionId })
          : { ok: false, code: 'owner-resolver-unavailable' };
        if (!owner?.ok) return { ok: false, code: owner?.code ?? 'owner-unresolved' };
        if (owner.individualId !== scope.ownerId) return { ok: false, code: 'owner-changed' };
        if (Number.isInteger(scope.ownerBindingRevision) && owner.channelRevision !== scope.ownerBindingRevision) {
          return { ok: false, code: 'binding-changed' };
        }
      }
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
    resolveOwner: resolveOwnerForC,
    writeDiaryEntry: async ({ policy, ownerId, decision, atUtcMs }) => {
      const diary = decision?.diary;
      if (!diary || typeof diary !== 'object' || typeof diary.body !== 'string' || !diary.body.trim()) return { ok: false, code: 'invalid-diary-write' };
      const resolvedOwnerId = typeof policy?.ownerId === 'string' && policy.ownerId ? policy.ownerId : null;
      if (!resolvedOwnerId || (ownerId !== undefined && ownerId !== resolvedOwnerId)) return { ok: false, code: 'owner-required' };
      let guard = null;
      try {
        if (typeof authorizationGuard === 'function') {
          guard = await authorizationGuard({ operation: 'f.diary.autonomous-write', workspaceId: policy.workspaceId, sessionId: policy.sessionId });
          if (!guard?.allow) {
            await recordCenterExecution(guard, { module: 'F', action: 'f.diary.autonomous-write', result: 'blocked', reasonCode: guard?.code ?? 'authorization-denied' });
            return { ok: false, code: guard?.code ?? 'authorization-denied' };
          }
        }
      } catch { return { ok: false, code: 'authorization-guard-failed' }; }
      const perspective = F_DIARY_PERSPECTIVES.includes(diary.perspective) ? diary.perspective : 'observation';
      const preview = fDiaryService.previewAction('add', {
        contextAudience: policy.audience, workspaceId: policy.workspaceId, sessionId: policy.sessionId,
        ownerId: resolvedOwnerId,
        author: 'agent', perspective, body: diary.body, occurredAt: new Date(atUtcMs).toISOString(), sourceKind: 'autonomous',
      });
      if (!preview.ok) return preview;
      const applied = await fDiaryService.applyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      await recordCenterExecution(guard, { module: 'F', action: 'f.diary.autonomous-write', result: applied.ok ? 'executed' : 'failed', reasonCode: applied.ok ? null : (applied.code ?? null) });
      if (applied.ok && applied.entry?.ownerId !== resolvedOwnerId) return { ok: false, code: 'owner-mismatch' };
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
    buildContext: async ({ audience, candidates, policy }) => {
      let diary = [];
      if (candidates.includes('diary-review')) {
        const view = fDiaryService.view({ workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: audience, ownerId: policy.ownerId ?? null });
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
    resolveOwner: (scope) => resolvePersonaOwner(scope),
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
    resolveBinding: resolveHOwnerBinding,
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
    resolveOwner: (scope) => resolvePersonaOwner(scope),
    getRoutine: async () => routineService.viewState(),
    readAgentMood: async (scope) => readCMoodStateForHeartbeat(scope?.sessionId),
    readContextSummary: async (scope, which) => {
      let memory = null; let persona = null;
      if (which?.memory) {
        try { const view = hMemoryService.view({ workspaceId: scope.workspaceId, ...(scope.ownerId ? { ownerId: scope.ownerId } : {}) }); memory = { available: view?.ok === true, count: view?.summary?.count ?? null }; } catch { memory = { available: false }; }
      }
      if (which?.persona) {
        try { const view = await personaService.summary(); persona = { available: view?.ok === true, preferenceCount: view?.preferenceCount ?? null }; } catch { persona = { available: false }; }
      }
      return { memory, persona };
    },
    listLearningDirections: async (scope) => jKnowledgeService.learningList({
      workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
      ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
    }),
    runLearning: async (scope, { directionId, eventId, canCommit }) => {
      let guard = null;
      try {
        if (typeof authorizationGuard === 'function') {
          guard = await authorizationGuard({ operation: 'j.learning.run', workspaceId: scope.workspaceId, sessionId: scope.sessionId });
          if (!guard?.allow) {
            await recordCenterExecution(guard, { module: 'J', action: 'j.learning.run', result: 'blocked', reasonCode: guard?.code ?? 'authorization-denied' });
            return { ok: false, code: guard?.code ?? 'authorization-denied' };
          }
        }
      } catch { return { ok: false, code: 'authorization-guard-failed' }; }
      const result = jKnowledgeService.learningRun({
        workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
        ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
      }, { directionId, trigger: 'autonomous-life', eventId, canCommit });
      await recordCenterExecution(guard, { module: 'J', action: 'j.learning.run', result: result?.ok ? 'executed' : 'failed', reasonCode: result?.ok ? null : (result?.code ?? null) });
      return result;
    },
    readDiary: async (scope) => fDiaryService.view({
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      ownerId: scope.ownerId ?? null,
    }),
    validateShare: async (scope, item) => {
      const notes = jKnowledgeService.learningNotes({
        workspaceId: scope.workspaceId, contextAudience: 'owner', purpose: 'j-autonomous-life',
        ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
      });
      if (!notes?.ok) return notes ?? { ok: false, code: 'j-learning-note-check-failed' };
      const note = (notes.items ?? []).find((entry) => entry.id === item.noteId);
      if (!note || note.status !== 'active' || note.invalidated === true) return { ok: false, code: 'source-revoked' };
      return { ok: true };
    },
    submitShare: async (scope, share, opts = {}) => {
      let guard = null;
      try {
        if (typeof authorizationGuard === 'function') {
          guard = await authorizationGuard({ operation: 'life.share', workspaceId: scope.workspaceId, sessionId: scope.sessionId });
          if (!guard?.allow) {
            await recordCenterExecution(guard, { module: 'G', action: 'life.share', result: 'blocked', reasonCode: guard?.code ?? 'authorization-denied' });
            return { ok: false, code: guard?.code ?? 'authorization-denied' };
          }
        }
      } catch { return { ok: false, code: 'authorization-guard-failed' }; }
      const result = await gProactiveService.submitShareCandidate(scope, {
        id: `gcand_${share.id}`, eventId: share.eventId, kind: 'learning-share',
        title: share.topic ? `J 学习：${share.topic}` : 'J 学习笔记',
        summary: share.summary ?? null, sourceIds: Array.isArray(share.sourceIds) ? share.sourceIds : [],
        createdAtUtcMs: share.createdAtUtcMs, expiresAtUtcMs: share.expiresAtUtcMs,
        dueAtUtcMs: Number.isFinite(opts.atUtcMs) ? opts.atUtcMs : Date.now(),
      }, { canCommit: opts.canCommit });
      await recordCenterExecution(guard, { module: 'G', action: 'life.share', result: result?.ok ? 'executed' : 'failed', reasonCode: result?.ok ? null : (result?.code ?? null) });
      return result;
    },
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
      if (!scope?.ownerId) return { ok: false, code: 'owner-required' };
      let guard = null;
      try {
        if (typeof authorizationGuard === 'function') {
          guard = await authorizationGuard({ operation: 'f.diary.autonomous-write', workspaceId: scope.workspaceId, sessionId: scope.sessionId });
          if (!guard?.allow) {
            await recordCenterExecution(guard, { module: 'F', action: 'f.diary.autonomous-write', result: 'blocked', reasonCode: guard?.code ?? 'authorization-denied' });
            return { ok: false, code: guard?.code ?? 'authorization-denied' };
          }
        }
      } catch { return { ok: false, code: 'authorization-guard-failed' }; }
      const preview = fDiaryService.previewAction('add', {
        contextAudience: scope.contextAudience, workspaceId: scope.workspaceId, sessionId: scope.sessionId,
        ownerId: scope.ownerId,
        author: draft.author === 'agent' ? 'agent' : 'user', perspective: draft.perspective ?? 'observation',
        body: draft.body, occurredAt: new Date(draft.atUtcMs).toISOString(), sourceKind: 'autonomous',
      });
      if (!preview.ok) return preview;
      const applied = await fDiaryService.applyPreview({
        previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
      });
      await recordCenterExecution(guard, { module: 'F', action: 'f.diary.autonomous-write', result: applied.ok ? 'executed' : 'failed', reasonCode: applied.ok ? null : (applied.code ?? null) });
      if (applied.ok && applied.entry?.ownerId !== scope.ownerId) return { ok: false, code: 'owner-mismatch' };
      return applied.ok ? { ok: true, entry: applied.entry } : applied;
    },
  });
  sleepDreamService = createSleepDreamService({
    statePath: path.join(changeHistoryDir, 'sleep-dream-state.json'),
    ownerIsolation: true,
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
    resolveOwner: (scope) => resolvePersonaOwner(scope),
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
            ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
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
            ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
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
          const owner = typeof resolveOwnerForC === 'function'
            ? await resolveOwnerForC({ workspaceId: scope.workspaceId, sessionId: scope.sessionId })
            : { ok: false, code: 'owner-resolver-unavailable' };
          if (!owner?.ok) return { ok: false, code: owner?.code ?? 'owner-required' };
          const view = await cMoodService.agentStateView(workspace, owner.individualId, { sessionId: scope.sessionId });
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
          const owner = typeof resolveOwnerForC === 'function'
            ? await resolveOwnerForC({ workspaceId: scope.workspaceId, sessionId: scope.sessionId })
            : { ok: false, code: 'owner-resolver-unavailable' };
          if (!owner?.ok) return { ok: false, code: owner?.code ?? 'owner-required', status: 'unavailable' };
          const view = await cMoodService.agentStateView(workspace, owner.individualId, { sessionId: scope.sessionId });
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
  async function continuityReferenceCandidates({ workspaceId, sessionId, contextAudience, modules, ownerId }) {
    const items = [];
    try {
      let continuityOwnerId = typeof ownerId === 'string' && ownerId ? ownerId : null;
      if (!continuityOwnerId && typeof resolveOwnerForC === 'function') {
        const continuityOwner = await resolveOwnerForC({ workspaceId, sessionId });
        if (continuityOwner?.ok) continuityOwnerId = continuityOwner.individualId;
      }
      if (!continuityOwnerId) return { ok: false, code: 'owner-required' };
      if (modules.includes('F')) {
        const view = fDiaryService.view({
          workspaceId, sessionId, contextAudience, ownerId: continuityOwnerId,
        });
        if (view?.ok) {
          for (const entry of (view.entries ?? []).slice(-200)) {
            items.push({
              module: 'F', id: entry.id, label: `F 日记 ${String(entry.occurredAt ?? '').slice(0, 10) || entry.id}`,
              kind: 'diary-entry', subject: entry.author === 'agent' ? 'agent' : 'user',
              occurredAt: entry.occurredAt ?? 'unknown', available: true, content: entry.body,
              ownerId: continuityOwnerId,
            });
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('J')) {
        const notes = jKnowledgeService.learningNotes({
          workspaceId, sessionId, contextAudience: 'owner', purpose: 'continuity-reference',
          ownerId: continuityOwnerId,
        });
        if (notes?.ok) {
          for (const note of (notes.items ?? []).slice(0, 200)) {
            if (note.status !== 'active' || note.invalidated === true || typeof note.content !== 'string') continue;
            items.push({
              module: 'J', id: note.id, label: note.title || `J 学习笔记 ${note.id}`,
              kind: 'learning-note', subject: note.authorKind === 'user' ? 'user' : 'agent',
              occurredAt: note.updatedAt ?? note.createdAt ?? 'unknown', available: true, content: note.content,
              ownerId: continuityOwnerId,
            });
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('C')) {
        const workspace = await cMoodWorkspaces.getById(workspaceId);
        if (workspace) {
          const view = await cMoodService.view(workspace, { ownerId: continuityOwnerId, sessionId });
          if (view?.ok) {
            if (view.user?.status === 'ok') {
              const latest = (view.user.records ?? []).find((record) => typeof record.occurred_date === 'string');
              items.push({
                module: 'C', id: 'user-mood-ledger', label: 'C 用户心情账本状态', kind: 'c-user-state', subject: 'user',
                occurredAt: latest?.occurred_date ?? 'unknown', available: true,
                content: JSON.stringify({ status: view.user.status, records: view.user.records ?? [] }),
                ownerId: continuityOwnerId,
              });
            }
            if (view.agent?.status === 'ok') {
              items.push({
                module: 'C', id: 'agent-simulated-state', label: 'C Agent 模拟状态', kind: 'c-agent-state', subject: 'agent',
                occurredAt: 'unknown', available: true,
                content: JSON.stringify({ status: view.agent.status, enabled: view.agent.enabled === true, derived: view.agent.derived ?? null }),
                ownerId: continuityOwnerId,
              });
            }
          }
        }
      }
      if (contextAudience === 'owner' && modules.includes('life')) {
        const view = autonomousLifeService.viewState({
          workspaceId, sessionId, contextAudience: 'owner',
          ownerId: continuityOwnerId,
        });
        if (view?.ok) {
          for (const entry of (view.recent ?? []).slice(-30)) {
            items.push({
              module: 'life', id: entry.id, label: `自主生活记录：${entry.kind ?? 'activity'}`,
              kind: 'life-activity', subject: 'agent',
              occurredAt: Number.isFinite(entry.atUtcMs) ? new Date(entry.atUtcMs).toISOString() : 'unknown', available: true,
              content: JSON.stringify({ kind: entry.kind, outcome: entry.outcome, reason: entry.reason ?? null, status: entry.status, acted: entry.acted === true }),
              ownerId: continuityOwnerId,
            });
          }
          for (const dream of (view.dreams ?? []).slice(-20)) {
            items.push({
              module: 'life', id: dream.id ?? `dream-${items.length}`, label: '自主生活模拟梦境（非事实）',
              kind: 'life-simulated-dream', subject: 'agent',
              occurredAt: Number.isFinite(dream.atUtcMs) ? new Date(dream.atUtcMs).toISOString() : 'unknown', available: true,
              content: JSON.stringify({ simulated: true, kind: dream.kind ?? 'dream', text: dream.text ?? dream.summary ?? null }),
              ownerId: continuityOwnerId,
            });
          }
        }
      }
    } catch { return { ok: false, code: 'module-reference-read-failed' }; }
    return { ok: true, items };
  }
  const resolveContinuityOwnerBinding = async (scope = {}) => {
    const resolved = await resolveDiaryScope({
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      ...(scope.bindingRevision !== undefined ? { bindingRevision: scope.bindingRevision } : {}),
      ...(scope.viewId ? { viewId: scope.viewId } : {}),
      ...(Number.isInteger(scope.viewRevision) ? { viewRevision: scope.viewRevision } : {}),
    });
    if (!resolved?.ok) return { ok: false, code: resolved?.code ?? 'owner-binding-unavailable' };
    const ownerId = resolved.scope?.ownerId ?? null;
    if (!ownerId) return { ok: false, code: 'persona-owner-unresolved' };
    const owner = await resolvePersonaOwner({
      workspaceId: resolved.scope.workspaceId, sessionId: resolved.scope.sessionId,
      contextAudience: resolved.scope.contextAudience,
    });
    if (!owner?.ok) return { ok: false, code: owner?.code ?? 'persona-owner-unresolved' };
    if (owner.individualId !== ownerId) return { ok: false, code: 'persona-owner-changed' };
    return {
      ok: true, ownerId, bindingRevision: resolved.bindingRevision,
      workspaceId: resolved.scope.workspaceId, sessionId: resolved.scope.sessionId,
      contextAudience: resolved.scope.contextAudience,
      channelKey: owner.channelKey, channelId: owner.channelId ?? null, channelRevision: owner.channelRevision ?? null,
    };
  };
  const continuityService = createContinuityService({
    statePath: path.join(changeHistoryDir, 'continuity-state.json'),
    persona: personaService, hMemory: hMemoryService,
    resolvePersonaOwner,
    ownerIsolation: true,
    resolveOwnerBinding: resolveContinuityOwnerBinding,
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
  const legacyClaimService = createLegacyClaimService({
    dataRoot: changeHistoryDir,
    now: () => Date.now(),
    consoleViews: consoleViewService,
    hMemory: hMemoryService,
    fDiary: fDiaryService,
    sleepDream: sleepDreamService,
    cMood: cMoodService,
    continuity: continuityService,
  });
  let promptProbe = async () => ({ available: false, injected: null, reason: 'prompt-probe-unavailable' });
  const hFactsResult = typeof hMemoryService?.installFacts === 'function' ? hMemoryService.installFacts() : null;
  const hFacts = hFactsResult?.ok === true ? hFactsResult : null;
  const installContext = {
    fresh: firstUpgradeStartup?.ok === true && firstUpgradeStartup.phase === 'fresh',
    hasExistingMemoryData: hFacts ? hFacts.hasExistingMemoryData === true : true,
    hasLegacyBatches: hFacts ? hFacts.hasLegacyBatches === true : true,
    hasExistingProvider: hFacts ? hFacts.hasExistingProvider === true : true,
  };
  const integrationService = createIntegrationService({
    statePath: path.join(changeHistoryDir, 'integration-state.json'),
    routine: routineService, heartbeat: heartbeatService, persona: personaService,
    sleep: sleepDreamService, dayPlan: dayPlanService, dateOccasion: dateOccasionService,
    fDiary: fDiaryService,
    hMemory: hMemoryService, gProactive: gProactiveService, gContact: gContactService, autonomy: autonomyService,
    life: autonomousLifeService, jKnowledge: jKnowledgeService, continuity: continuityService,
    cMood: cMoodService, cMoodWorkspaces, dataService, probePrompt: () => promptProbe(),
    resolvePersonaOwner,
    installContext,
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
  const backgroundStartup = createBackgroundStartup({
    firstStartup: firstUpgradeStartup,
    upgradeService,
    heartbeat: heartbeatService,
    autonomy: autonomyService,
  });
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

  // ---- 4.18 Q639-Q662: authorization centre, individual lifecycle, versions, entry health ----
  async function verifyChannelForCenter(workspaceId, sessionId) {
    try {
      const checked = await scopeBindingService.verifyTarget({ workspaceId, sessionId }, { needSession: true });
      if (checked?.ok) return { ok: true, valid: true };
      const reason = checked?.failure?.reason ?? checked?.code ?? 'target-unavailable';
      const unknown = /unavailable|failed|unknown|unprobe/i.test(String(reason));
      return { ok: true, valid: unknown ? null : false };
    } catch { return { ok: true, valid: null }; }
  }
  async function readCenterModuleState(operationId, target) {
    if (!target || !target.workspaceId || !target.sessionId) return {};
    const scope = { workspaceId: target.workspaceId, sessionId: target.sessionId, contextAudience: 'owner' };
    const safe = async (work) => { try { return await work(); } catch (error) { return { ok: false, code: error?.code ?? 'module-read-failed' }; } };
    if (operationId === 'f.diary.read') return { allowed: true, basis: 'f-local-read-filtered-by-audience' };
    if (operationId === 'f.diary.autonomous-write') {
      const auto = autonomyService.viewState(scope);
      const lifeView = await safe(() => autonomousLifeService.viewState(scope));
      const autoMatches = Boolean(auto?.ok && auto.policy && auto.policy.workspaceId === scope.workspaceId && auto.policy.sessionId === scope.sessionId);
      const autoAllowed = Boolean(autoMatches && Array.isArray(auto.policy.allowedActions) && auto.policy.allowedActions.includes('diary-write') && ['active', 'resting'].includes(auto.phase));
      const lifeAllowed = Boolean(lifeView?.ok && lifeView.configured && lifeView.phase === 'active' && lifeView.policy?.activities?.diaryDraft === true);
      if (autoAllowed || lifeAllowed) return { allowed: true, basis: autoAllowed ? 'autonomy-diary-write' : 'life-diary-draft' };
      const configured = Boolean(autoMatches || (lifeView?.ok && lifeView.configured && lifeView.policy));
      const paused = auto?.phase === 'paused' || lifeView?.phase === 'paused';
      return { allowed: false, paused, code: paused ? 'module-paused' : (configured ? 'f-autonomous-write-not-enabled' : 'module-policy-off') };
    }
    if (operationId === 'f.diary.timed-review') return { allowed: null };
    if (operationId === 'g.proactive.send') {
      const view = await safe(() => gProactiveService.view(scope));
      if (!view?.ok) return { allowed: false, code: view?.code ?? 'g-view-failed' };
      if (view.phase === 'paused') return { allowed: false, paused: true, code: 'module-paused' };
      if (view.phase !== 'active') return { allowed: false, code: `g-proactive-${view.phase ?? 'off'}` };
      return { allowed: true, basis: 'g-proactive-active' };
    }
    if (operationId === 'g.contact.deliver') {
      const status = await safe(() => gContactService.status(scope));
      if (!status?.ok) return { allowed: false, code: status?.code ?? 'g-contact-status-failed' };
      if (!status.configured) return { allowed: false, code: 'g-contact-off' };
      if (status.phase === 'paused') return { allowed: false, paused: true, code: 'module-paused' };
      if (status.phase !== 'active') return { allowed: false, code: `g-contact-${status.phase}` };
      return { allowed: true, basis: 'g-contact-active' };
    }
    if (operationId === 'g.synthetic.preview') return { allowed: true, basis: 'local-preview' };
    if (operationId === 'life.plan' || operationId === 'life.diary-draft' || operationId === 'life.share') {
      const view = await safe(() => autonomousLifeService.viewState(scope));
      if (!view?.ok) return { allowed: false, code: view?.code ?? 'life-view-failed' };
      if (!view.configured || !view.policy) return { allowed: false, code: 'life-policy-off' };
      if (!['active', 'resting'].includes(view.phase)) return { allowed: false, paused: view.phase === 'paused', code: `life-${view.phase}` };
      if (operationId === 'life.plan') {
        return (view.policy.dailyActivityLimit ?? 0) > 0 ? { allowed: true, basis: 'life-active' } : { allowed: false, code: 'life-activity-limit-zero' };
      }
      if (operationId === 'life.diary-draft') {
        return view.policy.activities?.diaryDraft === true ? { allowed: true, basis: 'life-diary-draft-enabled' } : { allowed: false, code: 'life-diary-draft-disabled' };
      }
      return view.policy.activities?.share === true ? { allowed: true, basis: 'life-share-enabled' } : { allowed: false, code: 'life-share-disabled' };
    }
    if (operationId.startsWith('h.memory.') || operationId.startsWith('j.')) {
      return { allowed: false, code: 'module-authorization-required', notes: '仍需对应模块自身的授权、受众与用途条件' };
    }
    if (operationId === 'console.display.propose') return { allowed: null, notes: '展示修改仍需本人确认或单独的展示授权' };
    return {};
  }
  async function readCenterModuleGrants(scope) {
    const items = [];
    const sources = [];
    const read = async (name, work) => {
      try {
        const value = await work();
        sources.push({ source: name, ok: value?.ok === true });
        return value?.ok === true ? value : null;
      } catch (error) { sources.push({ source: name, ok: false, code: error?.code ?? 'unavailable' }); return null; }
    };
    const h = await read('h.grants', () => hMemoryService.grants(scope));
    if (h) {
      for (const grant of h.items ?? []) {
        const expiry = grant.expiresAt ?? null;
        const status = grant.revokedAt || grant.status === 'revoked' ? 'revoked'
          : (typeof expiry === 'string' && Date.parse(expiry) <= Date.now() ? 'expired' : 'active');
        items.push({
          grantId: `h:${grant.id}`, module: 'H', object: `H 记忆（${grant.subjectId ?? '未知主体'}）`,
          purpose: { known: Array.isArray(grant.purposes), values: grant.purposes ?? null },
          scope: { kind: 'workspace', workspaceId: scope.workspaceId, sessionId: scope.sessionId },
          expiry: { known: true, expiresAt: expiry }, status, source: 'h.grants',
        });
      }
    }
    const j = await read('j.grants', () => jKnowledgeService.grants(scope));
    if (j) {
      for (const grant of j.items ?? []) {
        const expiry = grant.expiresAt ?? null;
        const status = grant.revokedAt ? 'revoked' : (typeof expiry === 'string' && Date.parse(expiry) <= Date.now() ? 'expired' : (grant.active === false ? 'inactive' : 'active'));
        items.push({
          grantId: `j:${grant.id}`, module: 'J', object: `J 知识（${grant.subjectId ?? '未知主体'}）`,
          purpose: { known: Array.isArray(grant.purposes), values: grant.purposes ?? null },
          scope: { kind: 'workspace', workspaceId: scope.workspaceId, sessionId: scope.sessionId },
          expiry: { known: true, expiresAt: expiry }, status, source: 'j.grants',
        });
      }
    }
    const gView = await read('g.view', () => gProactiveService.view(scope));
    if (gView?.policy && gView.authorization?.status !== 'off') {
      items.push({
        grantId: `g:${scope.workspaceId}:${scope.sessionId}`, module: 'G', object: 'G 主动沟通策略与本地提醒授权',
        purpose: { known: true, values: Array.isArray(gView.policy.allowedActions) ? gView.policy.allowedActions : ['policy'] },
        scope: { kind: 'scope', workspaceId: scope.workspaceId, sessionId: scope.sessionId },
        expiry: { known: false, expiresAt: null }, status: gView.authorization?.status ?? gView.phase ?? 'unknown',
        source: 'g.view',
      });
    }
    const gContactStatus = await read('gContact.status', () => gContactService.status(scope));
    if (gContactStatus?.configured && gContactStatus.phase !== 'off') {
      items.push({
        grantId: `g-contact:${scope.workspaceId}:${scope.sessionId}`, module: 'G', object: 'G 联系通道授权',
        purpose: { known: true, values: Array.isArray(gContactStatus.policy?.sources) ? gContactStatus.policy.sources : ['contact'] },
        scope: { kind: 'scope', workspaceId: scope.workspaceId, sessionId: scope.sessionId },
        expiry: { known: false, expiresAt: null }, status: gContactStatus.phase ?? 'unknown',
        source: 'gContact.status',
      });
    }
    const hb = await read('heartbeat.viewState', () => heartbeatService.viewState(scope));
    if (hb) {
      const activation = hb.activation ?? hb.authorization ?? null;
      if (activation && activation.sessionId === scope.sessionId) {
        items.push({
          grantId: `heartbeat:${activation.activationId ?? 'current'}`, module: 'A', object: 'A 内部心跳（安装级）',
          purpose: { known: false, values: null }, scope: { kind: 'installation', sessionId: activation.sessionId ?? null },
          expiry: { known: false, expiresAt: null }, status: activation.status ?? 'unknown', source: 'heartbeat.viewState',
        });
      }
    }
    const owner = await read('console.ownerView', () => consoleViewService.ownerView());
    if (owner) {
      const catalog = await consoleViewService.catalog();
      const view = catalog?.ok ? (catalog.views ?? []).find((entry) => entry.target?.workspaceId === scope.workspaceId
        && (entry.target?.sessionId ?? null) === scope.sessionId) ?? null : null;
      const fishId = view?.fishId ?? null;
      for (const grant of owner.displayGrants ?? []) {
        if (fishId && grant.fishId !== fishId) continue;
        if ((grant.viewId ?? null) !== null && grant.viewId !== view?.viewId) continue;
        items.push({
          grantId: `display:${grant.grantId}`, module: 'console', object: '总览展示字段的 Agent 修改授权',
          purpose: { known: true, values: [Object.keys(grant.fields ?? {}).join(', ')].filter(Boolean) },
          scope: { kind: grant.viewId ? 'view' : 'fish', workspaceId: scope.workspaceId, sessionId: scope.sessionId, viewId: grant.viewId ?? null, fishId: grant.fishId ?? null },
          expiry: { known: false, expiresAt: null }, status: grant.revokedAt ? 'revoked' : 'active', source: 'console.ownerView',
        });
      }
    }
    return { ok: true, items, sources };
  }
  const authorizationRuntime = createAuthorizationRuntimeAdapters({
    heartbeat: heartbeatService, autonomy: autonomyService, life: autonomousLifeService,
    gProactive: gProactiveService, gContact: gContactService, jKnowledge: jKnowledgeService,
    verifyScope: (scope) => scopeBindingService.verifyTarget({ workspaceId: scope.workspaceId, sessionId: scope.sessionId }, { needSession: true }),
  });
  authorizationCenterService = createAuthorizationCenterService({
    statePath: path.join(changeHistoryDir, 'authorization-center.json'),
    now: () => Date.now(),
    directory: async () => {
      const catalog = await consoleViewService.catalog();
      if (catalog?.ok && Array.isArray(catalog.channels) && sessionDirectoryService) {
        for (const channel of catalog.channels) {
          try {
            const resolved = await sessionDirectoryService.resolve(channel.sessionId);
            if (resolved?.ok) {
              channel.sessionLabel = resolved.session.displayName ?? null;
              channel.sessionLive = resolved.session.live === true;
              channel.workspaceName = resolved.session.workspaceName ?? null;
            }
          } catch { /* names are optional */ }
        }
      }
      return catalog;
    },
    verifyChannel: verifyChannelForCenter,
    readModuleState: readCenterModuleState,
    readModuleGrants: readCenterModuleGrants,
    pauseRuntime: authorizationRuntime.pauseRuntime,
    resumeRuntime: authorizationRuntime.resumeRuntime,
  });
  authorizationGuard = async ({ operation, workspaceId, sessionId }) => {
    try {
      return await authorizationCenterService.checkOperation({ operation, workspaceId, sessionId });
    } catch { return { ok: false, allow: false, mapped: true, code: 'authorization-guard-failed' }; }
  };
  const individualLifecycleService = createIndividualLifecycleService({
    statePath: path.join(changeHistoryDir, 'individual-lifecycle.json'),
    now: () => Date.now(),
    consoleViews: consoleViewService,
    authorizationCenter: authorizationCenterService,
    probes: {
      probeIndividualConfig: async (individualId) => {
        let catalog;
        try { catalog = await individualConfigService.catalog(); } catch { catalog = { ok: false, code: 'individual-config-failed' }; }
        if (!catalog.ok) return { ok: false, code: catalog.code ?? 'individual-config-unavailable' };
        const individual = (catalog.individuals ?? []).find((entry) => entry.individualId === individualId) ?? null;
        const channels = (catalog.channels ?? []).filter((channel) => channel.individualId === individualId
          && (channel.override?.preference || channel.legacy));
        let templatesReferencing = 0;
        try {
          const templates = await individualTemplateService.list();
          if (templates?.ok) {
            const list = Array.isArray(templates.templates) ? templates.templates : Object.values(templates.templates ?? {});
            const apps = Array.isArray(templates.applications) ? templates.applications : Object.values(templates.applications ?? {});
            templatesReferencing = list.filter((template) => template?.source?.individualId === individualId).length
              + apps.filter((application) => application?.target?.individualId === individualId || application?.targetIndividualId === individualId).length;
          }
        } catch { templatesReferencing = 0; }
        const settings = Boolean(individual && (individual.expression?.preference || individual.paused));
        return { ok: true, present: settings || channels.length > 0, settings, overrides: channels.length, templatesReferencing };
      },
      probeSessionRecords: async ({ workspaceId, sessionId }) => {
        const scope = {
          workspaceId, sessionId, contextAudience: 'owner', ownerReview: true,
          ownerId: ownerIdForDiaryScope(workspaceId, sessionId).ownerId,
        };
        const modules = [];
        const errors = [];
        try {
          const view = fDiaryService.view(scope);
          if (view?.ok) modules.push({ id: 'f-diary', module: 'F', label: 'F 日记', present: (view.entries?.length ?? 0) > 0 || (view.timedReviews?.length ?? 0) > 0, count: view.entries?.length ?? 0, task: false, detail: (view.timedReviews?.length ?? 0) > 0 ? `定时回顾 ${view.timedReviews.length}` : null });
          else errors.push(`f-diary:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('f-diary:read-failed'); }
        try {
          const view = await gProactiveService.view(scope);
          if (view?.ok) {
            const reminders = Array.isArray(view.reminders) ? view.reminders.length : 0;
            const events = Array.isArray(view.usageEvents) ? view.usageEvents.length : 0;
            modules.push({ id: 'g-proactive', module: 'G', label: 'G 主动沟通', present: Boolean(view.policy) || ['active', 'paused'].includes(view.phase) || reminders > 0 || events > 0, count: reminders + events, task: ['active', 'paused'].includes(view.phase), detail: `phase=${view.phase}` });
          } else errors.push(`g-proactive:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('g-proactive:read-failed'); }
        try {
          const status = await gContactService.status(scope);
          if (status?.ok) modules.push({ id: 'g-contact', module: 'G', label: 'G 联系通道', present: status.configured === true || (status.counts?.total ?? 0) > 0, count: status.counts?.total ?? 0, task: ['active', 'paused'].includes(status.phase), detail: `phase=${status.phase}` });
          else errors.push(`g-contact:${status?.code ?? 'unavailable'}`);
        } catch { errors.push('g-contact:read-failed'); }
        try {
          const listed = jKnowledgeService.learningList(scope);
          if (listed?.ok) {
            const directions = (listed.items ?? []).filter((direction) => direction.sessionId === sessionId);
            modules.push({ id: 'j-learning', module: 'J', label: 'J 学习方向', present: directions.length > 0, count: directions.length, task: directions.some((direction) => ['active', 'paused'].includes(direction.status)), detail: directions.map((direction) => direction.status).join(',') || null });
          } else errors.push(`j-learning:${listed?.code ?? 'unavailable'}`);
        } catch { errors.push('j-learning:read-failed'); }
        try {
          const view = autonomyService.viewState(scope);
          if (view?.ok) {
            const matches = Boolean(view.policy && view.policy.workspaceId === workspaceId && view.policy.sessionId === sessionId);
            modules.push({ id: 'autonomy', module: 'autonomy', label: '自主行为策略', present: matches, count: matches ? (view.recentDecisions?.length ?? 0) : 0, task: matches && ['active', 'paused', 'resting'].includes(view.phase), detail: matches ? `phase=${view.phase}` : null });
          } else errors.push(`autonomy:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('autonomy:read-failed'); }
        try {
          const view = await autonomousLifeService.viewState(scope);
          if (view?.ok) {
            const matches = Boolean(view.configured === true && view.policy && view.policy.workspaceId === workspaceId && view.policy.sessionId === sessionId);
            const drafts = Array.isArray(view.drafts) ? view.drafts.length : 0;
            const pendingShares = Array.isArray(view.pendingShares) ? view.pendingShares.length : 0;
            modules.push({ id: 'autonomous-life', module: 'life', label: '自主生活', present: matches || drafts > 0 || pendingShares > 0, count: drafts + pendingShares, task: matches && ['active', 'paused', 'resting'].includes(view.phase), detail: matches ? `phase=${view.phase}` : null });
          } else errors.push(`autonomous-life:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('autonomous-life:read-failed'); }
        try {
          const view = await sleepDreamService.view(scope);
          if (view?.ok) {
            const count = (Array.isArray(view.savedDreams) ? view.savedDreams.length : 0) + (Array.isArray(view.lifeDreams) ? view.lifeDreams.length : 0);
            modules.push({ id: 'sleep-dream', module: 'B', label: 'B 睡眠与梦', present: count > 0 || Boolean(view.currentSession), count, task: false, detail: view.currentSession ? '有进行中的睡眠记录' : null });
          } else errors.push(`sleep-dream:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('sleep-dream:read-failed'); }
        try {
          const view = await dayPlanService.view(scope, { includeArchived: true });
          if (view?.ok) {
            const count = (view.plans?.length ?? 0) + (view.proposals?.length ?? 0) + (view.interests?.length ?? 0);
            modules.push({ id: 'day-plan', module: 'D', label: 'D 计划', present: count > 0, count, task: false });
          } else errors.push(`day-plan:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('day-plan:read-failed'); }
        try {
          const view = await dateOccasionService.view(scope, { revealHidden: true });
          if (view?.ok) {
            const count = (view.events?.length ?? 0) + (view.candidates?.length ?? 0);
            modules.push({ id: 'dates', module: 'E', label: 'E 纪念日', present: count > 0, count, task: false });
          } else errors.push(`dates:${view?.code ?? 'unavailable'}`);
        } catch { errors.push('dates:read-failed'); }
        return { ok: errors.length === 0, code: errors.length ? 'session-probe-incomplete' : null, errors, modules };
      },
      probeWorkspaceShared: async ({ workspaceId }) => {
        const modules = [];
        await (async () => {
          for (const [id, label] of [['h-memory', 'H 记忆（工作区级）'], ['j-knowledge', 'J 知识（工作区级）']]) {
            try {
              const present = fs.existsSync(path.join(changeHistoryDir, id));
              if (present) modules.push({ module: id, label, present: true, detail: '共享工作区级存储可能存在数据；不归属到单个个体，删除不触碰。' });
            } catch { modules.push({ module: id, label, present: null, detail: '无法检查目录存在性；不会触碰。' }); }
          }
        })();
        return { ok: true, workspaceId, modules };
      },
      probeHeartbeat: async () => {
        try {
          const view = await heartbeatService.viewState();
          const activation = view?.activation ?? view?.authorization ?? null;
          return { ok: true, status: activation?.status ?? 'off', sessionId: activation?.sessionId ?? null };
        } catch { return { ok: false, code: 'heartbeat-read-failed' }; }
      },
      verifyTargets: async (targets) => {
        try {
          const verified = await scopeBindingService.verifyTargets(targets);
          return { ok: verified?.ok === true, results: verified?.results ?? [] };
        } catch { return { ok: false, code: 'target-verify-failed' }; }
      },
    },
  });
  const versionStateService = createVersionStateService({
    ctx, packageRoot, loadedPluginVersion: packageMetadata.version, now: () => Date.now(),
  });
  const entryHealthService = createEntryHealthService({
    packageRoot, loadedPluginVersion: packageMetadata.version, backgroundStartup, versionState: versionStateService, now: () => Date.now(),
  });
  ctx.effect(() => () => authorizationCenterService.dispose(), 'soulheart.authorization-center');
  ctx.effect(() => () => individualLifecycleService.dispose(), 'soulheart.individual-lifecycle');
  ctx.effect(() => () => entryHealthService.dispose(), 'soulheart.entry-health');

  function probeHostCapabilities() {
    const canGet = typeof ctx.get === 'function';
    const getService = (name) => { try { return ctx.get?.(name) ?? null; } catch { return null; } };
    const prompt = getService('systemPrompt');
    const tools = toolsServiceRef ?? getService('tools');
    const connection = getService('connection');
    const pluginManager = getService('pluginManager');
    const timer = pickHostTimer(ctx);
    const check = (fn) => { try { return fn() ? true : false; } catch { return null; } };
    return buildHostCapabilities({
      systemPromptContext: canGet ? check(() => typeof prompt?.context === 'function') : null,
      systemPromptSection: canGet ? check(() => typeof prompt?.section === 'function') : null,
      toolRegister: canGet ? check(() => typeof tools?.register === 'function') : null,
      toolInclude: canGet ? check(() => typeof tools?.include === 'function') : null,
      connectionFetchRegister: canGet ? check(() => typeof connection?.fetch?.register === 'function') : null,
      timer: timer ? true : false,
      pluginManager: canGet ? check(() => Boolean(pluginManager)) : null,
    }, { now: Date.now() });
  }
  const setupWizardService = createSetupWizardService({
    dataRoot: changeHistoryDir,
    now: () => Date.now(),
    consoleViews: consoleViewService,
    individualConfig: individualConfigService,
    authorizationCenter: authorizationCenterService,
    autonomy: autonomyService,
    integration: integrationService,
    fDiary: fDiaryService,
    scopeBinding: scopeBindingService,
  });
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
          const owner = typeof resolveOwnerForC === 'function'
            ? await resolveOwnerForC({ workspaceId: activeView.workspaceId, sessionId: activeView.sessionId })
            : { ok: false };
          const result = await cMoodService.view(workspace, { ownerId: owner?.ok ? owner.individualId : null });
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
      const fDiarySummary = diaryContext ? fDiaryService.summary({ ...diaryContext, contextAudience: 'owner', ownerReview: true }) : { ok: false, code: 'diary-scope-unavailable' };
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
  const autonomousLife = autonomousLifeService.viewState(diaryContext ? {
    ...diaryContext, contextAudience: 'owner',
    ownerId: ownerIdForDiaryScope(diaryContext.workspaceId, diaryContext.sessionId).ownerId,
  } : null);
      let sleepSummary = { ok: false, code: 'scope-unavailable' };
      let dayPlanSummary = { ok: false, code: 'scope-unavailable' };
      let datesSummary = { ok: false, code: 'scope-unavailable' };
      if (diaryContext) {
        const bdeScope = {
          ...diaryContext, contextAudience: 'owner', ownerReview: true,
          ownerId: ownerIdForDiaryScope(diaryContext.workspaceId, diaryContext.sessionId).ownerId,
        };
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
        if (diaryContext) {
          continuitySummary = await continuityService.summary({
            ...diaryContext, contextAudience: 'owner',
            ownerId: ownerIdForDiaryScope(diaryContext.workspaceId, diaryContext.sessionId).ownerId,
          });
        }
        else continuitySummary = { ok: false, code: 'scope-unavailable' };
      } catch { continuitySummary = { ok: false, code: 'continuity-summary-unavailable' }; }
      let uiPreferences = null;
      try { uiPreferences = (await platformService.getPreferences()).preferences ?? null; }
      catch { uiPreferences = null; }
      const featureDirectory = platformService.featureDirectory('zh');
      const upgradeView = await backgroundStartup.status();
      return {
        ...data, ...view, routine, heartbeatRuntime, moduleStatus, scopeStatus, workspaceContext, gContactStatus, gEvaluationStatus,
  hostCapabilities: probeHostCapabilities(),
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
    ownersForWorkspace: async (workspaceId) => {
      try {
        const catalog = await consoleViewService.catalog();
        if (!catalog?.ok) return { ok: false, code: 'owner-directory-unavailable', owners: [] };
        const individualById = new Map((catalog.individuals ?? []).map((individual) => [individual.individualId, individual]));
        const activeOwnerIds = [...new Set((catalog.channels ?? [])
          .filter((channel) => channel.status === 'active' && channel.workspaceId === workspaceId)
          .map((channel) => channel.individualId))];
        const owners = activeOwnerIds
          .map((individualId) => individualById.get(individualId))
          .filter((individual) => individual && individual.status !== 'archived')
          .map((individual) => ({ individualId: individual.individualId, label: individual.label ?? null, status: individual.status ?? 'active' }));
        return { ok: true, owners };
      } catch { return { ok: false, code: 'owner-directory-unavailable', owners: [] }; }
    },
  }, personaService, consoleLayoutService, fDiaryService, autonomyService, resolveDiaryScope, gProactiveService, hMemoryService, jKnowledgeService, autonomousLifeService, continuityService, integrationService, {
    sleep: sleepDreamService, dayPlan: dayPlanService, dateOccasion: dateOccasionService,
  }, scopeBindingService, gContactService, gEvaluationService, consoleViewService, {
    platform: platformService,
    upgrade: upgradeService,
    upgradeStatus: backgroundStartup.status,
    upgradeRetry: backgroundStartup.retry,
    update: updateService,
    resources: resourceStatsService,
    control: controlService,
    individualConfig: individualConfigService,
    individualTemplates: individualTemplateService,
    authorizationCenter: authorizationCenterService,
    individualLifecycle: individualLifecycleService,
    sessionDirectory: sessionDirectoryService,
    versionState: versionStateService,
    entryHealth: entryHealthService,
    dayHabit: dayHabitService,
    legacyClaim: legacyClaimService,
    wizard: setupWizardService,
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
    const baseToolTarget = lazyTools ?? tools;
    const toolTarget = authorizationCenterService ? {
      register(definition) {
        if (!definition || typeof definition !== 'object' || typeof definition.execute !== 'function') {
          return baseToolTarget.register(definition);
        }
        const wrapped = {
          ...definition,
          execute: async (args, exec) => {
            let verdict = null;
            try {
              const session = exec?.agent?.session;
              if (session?.id && cMoodWorkspaces) {
                const workspace = await cMoodWorkspaces.forSession(session);
                if (workspace?.id) {
                  verdict = await authorizationCenterService.screenTool({
                    toolName: definition.name, workspaceId: workspace.id, sessionId: session.id,
                  });
                }
              }
            } catch { verdict = null; }
            if (verdict && verdict.allow === false) {
              return {
                ok: false, code: verdict.code ?? 'authorization-blocked',
                authorization: {
                  operation: verdict.operation ?? null, individualId: verdict.individualId ?? null,
                  ruleId: verdict.ruleId ?? null, mode: verdict.mode ?? null, ruleStatus: verdict.ruleStatus ?? null,
                  allow: false, message: verdict.message ?? null,
                },
                message: verdict.message ?? { zh: '授权中心阻止了该操作。', en: 'The authorization centre blocked this operation.' },
                didWrite: false, retryAutomatically: false,
              };
            }
            const value = await definition.execute(args, exec);
            if (verdict && verdict.note && value && typeof value === 'object' && !Array.isArray(value)) {
              return {
                ...value, authorizationNote: verdict.note,
                hostApprovalStillRequired: verdict.code === 'host-approval-required' || verdict.hostApprovalReducible === false,
              };
            }
            return value;
          },
        };
        return baseToolTarget.register(wrapped);
      },
    } : baseToolTarget;
    if (lazyTools) lazyToolsRef = lazyTools;
    toolsServiceRef = tools;
    const agentTools = createSoulheartAgentTools({
      ctx, setupService, scheduleService, dailyService, routineService, heartbeatService,
    });
    const disposeTools = agentTools.register(toolTarget);
    scope.effect(() => () => disposeTools(), 'soulheart.agent-tools');
    const moodTools = createSoulheartMoodTools({
      ctx, moodService: cMoodService, moodWorkspaces: cMoodWorkspaces,
      resolveOwner: resolvePersonaOwner,
    });
    const disposeMoodTools = moodTools.register(toolTarget);
    scope.effect(() => () => disposeMoodTools(), 'soulheart.mood-tools');
  const personaTools = createSoulheartPersonaTools({
    ctx, personaService,
    resolveOwner: async (exec) => {
      const sessionId = exec?.agent?.session?.id;
      if (typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'session-required' };
      return individualConfigService.individualForSession(sessionId);
    },
  });
    const disposePersonaTools = personaTools.register(toolTarget);
    scope.effect(() => () => disposePersonaTools(), 'soulheart.persona-tools');
    const diaryTools = createSoulheartFDiaryTools({ ctx, fDiary: fDiaryService, moodWorkspaces: cMoodWorkspaces, resolveOwner: resolvePersonaOwner });
    const disposeDiaryTools = diaryTools.register(toolTarget);
    scope.effect(() => () => disposeDiaryTools(), 'soulheart.diary-tools');
    const hTools = createSoulheartHMemoryTools({ hMemory: hMemoryService, moodWorkspaces: cMoodWorkspaces, resolveBinding: resolveHOwnerBinding });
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
      resolveOwner: resolvePersonaOwner, requireOwner: true,
    });
    const disposeBdeTools = bdeTools.register(toolTarget);
    scope.effect(() => () => disposeBdeTools(), 'soulheart.bde-tools');
    const authorizationTools = createSoulheartAuthorizationTools({
      authorizationCenter: authorizationCenterService, moodWorkspaces: cMoodWorkspaces,
    });
    const disposeAuthorizationTools = authorizationTools.register(toolTarget);
    scope.effect(() => () => disposeAuthorizationTools(), 'soulheart.authorization-tools');
    const entryHealthTools = createSoulheartEntryHealthTools({ entryHealth: entryHealthService });
    const disposeEntryHealthTools = entryHealthTools.register(toolTarget);
    scope.effect(() => () => disposeEntryHealthTools(), 'soulheart.entry-health-tools');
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
    const bridge = attachPersonaPrompt(prompt, personaService, {
      isEnabled: () => !integrationService.isExitActive(),
      resolveOwner: (sessionId) => individualConfigService.individualForSession(sessionId),
    });
    if (!bridge.attached) return;
    promptProbe = async () => {
      try {
        if (typeof prompt.assemble !== 'function') return { available: false, injected: null, reason: 'assemble-unavailable' };
        const assembly = await prompt.assemble({});
        const sections = (assembly?.sections ?? []).filter((section) => section.name === 'soulheart.persona');
        const nonEmpty = sections.filter((section) => String(section.text ?? '').trim().length > 0);
        return {
          available: true, injected: false, sectionCount: sections.length,
          nonEmptySectionCount: nonEmpty.length,
          registered: sections.length === 1,
          emptyContextNoInjection: sections.length === 1 && nonEmpty.length === 0,
          contextAware: true, currentTargetVerified: null,
          reason: sections.length === 1 && nonEmpty.length === 0 ? 'empty-context-no-injection' : (sections.length !== 1 ? 'section-count-mismatch' : 'empty-context-leak'),
          markerCount: sections.reduce((count, section) => count + (String(section.text ?? '').match(/Soulheart 已确认的人设与表达/g) ?? []).length, 0),
        };
      } catch { return { available: true, injected: null, reason: 'assemble-failed' }; }
    };
    scope.effect(() => () => bridge.dispose(), 'soulheart.persona-prompt');
    const hBridge = attachHMemoryPrompt(prompt, hMemoryService);
    if (hBridge.attached) scope.effect(() => () => hBridge.dispose(), 'soulheart.h-memory-context-prompt');
    const individualBridge = attachIndividualPrompt(prompt, individualConfigService);
    if (individualBridge.attached) scope.effect(() => () => individualBridge.dispose(), 'soulheart.individual-expression-prompt');
  });

  // State reads are on-demand; there is no timer, file watcher or subscription
  // to clean up. The formal heartbeat timer is disposed by the effect above.
  if (firstUpgradeStartup?.ok === true) void backgroundStartup.start().catch(() => {});
  ctx.effect(() => () => {}, 'soulheart.state.read-only');
}
