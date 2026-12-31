/**
 * One vocabulary for "where a module is" and a snapshot that keeps four
 * separate questions apart:
 *   implementation — planned / research / partial / implemented (manifest)
 *   enablement     — host/current configuration can enable this feature?
 *   authorization  — does a standing user grant exist?
 *   runtime        — what does the host say is happening now?
 *
 * Missing inputs produce explicit "unknown" values and are never rendered as
 * "disabled". This module is pure and is shared by the Host snapshot + tests.
 * The static implementation stage lives in protocol/modules.json so Dashboard,
 * README, Wiki and docs/a-h-module-status.md can be checked against one source.
 */
import { MODULES } from './modules.js';

export const MODULE_CAPABILITY_STAGE_IDS = Object.freeze(['planned', 'research', 'partial', 'implemented']);
export const MODULE_CAPABILITY_STAGES = Object.freeze({
  planned: { id: 'planned', order: 0, label: { zh: '规划', en: 'Planned' } },
  research: { id: 'research', order: 1, label: { zh: '研究', en: 'Research' } },
  partial: { id: 'partial', order: 2, label: { zh: '部分实现', en: 'Partially implemented' } },
  implemented: { id: 'implemented', order: 3, label: { zh: '已实现', en: 'Implemented' } },
});

export function moduleCapabilityStage(module) {
  return MODULE_CAPABILITY_STAGES[module?.capabilityStage] ?? null;
}

export function summarizeModuleStages(modules = MODULES) {
  const counts = { planned: 0, research: 0, partial: 0, implemented: 0 };
  for (const module of modules) {
    if (Object.hasOwn(counts, module.capabilityStage)) counts[module.capabilityStage] += 1;
  }
  return counts;
}

function stageOf(id) {
  return MODULES.find((module) => module.id === id)?.capabilityStage ?? 'unknown';
}

function aStatuses(heartbeatRuntime) {
  if (!heartbeatRuntime || typeof heartbeatRuntime !== 'object') {
    return { enablement: 'not-exposed', authorization: 'unknown', runtime: 'unknown' };
  }
  const phase = heartbeatRuntime.phase;
  const runtime = { active: 'running', paused: 'paused', off: 'off', 'needs-attention': 'attention' }[phase] ?? 'unknown';
  const authorization = heartbeatRuntime.authorization;
  let auth = 'unknown';
  if (authorization && ['active', 'paused', 'revoked'].includes(authorization.status)) auth = authorization.status;
  else if (!authorization && phase === 'off') auth = heartbeatRuntime.reason === 'authorization-revoked' ? 'revoked' : 'none';
  return { enablement: 'not-exposed', authorization: auth, runtime };
}

function cStatuses(cMood) {
  if (!cMood || cMood.ok !== true) {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'unknown' };
  }
  const userStatus = cMood.user?.status;
  const agentStatus = cMood.agent?.status;
  // In per-individual mode an unselected session gets status owner-required:
  // the user ledger is still readable and no Agent enablement is claimed.
  const readable = (userStatus === 'ok' || userStatus === 'missing')
    && ['ok', 'missing', 'owner-required'].includes(agentStatus);
  // Only a successfully read ledger (ok) or a confirmed-absent ledger (missing,
  // whose documented default is off) can reveal enablement. Invalid/corrupt/
  // unreadable statuses omit `enabled`; they must stay unknown, not become off.
  let enablement = 'unknown';
  if (agentStatus === 'ok') enablement = cMood.agent.enabled === true ? 'c-agent-enabled' : 'c-agent-disabled';
  else if (agentStatus === 'missing') enablement = 'c-agent-disabled';
  return {
    enablement,
    authorization: 'per-action',
    runtime: readable ? 'local-ready' : 'attention',
    userStatus: userStatus ?? 'unknown',
    agentStatus: agentStatus ?? 'unknown',
  };
}

function iStatuses(persona) {
  if (!persona || typeof persona !== 'object' || persona.ok === false) {
    return {
      enablement: 'not-exposed', authorization: 'per-action', runtime: 'unknown',
      saved: null, attached: null, verified: null,
    };
  }
  const saved = persona.hasContent === true;
  const attached = persona.attached === true;
  const verified = saved && attached && persona.verified === true;
  return {
    enablement: 'not-exposed', authorization: 'per-action',
    runtime: verified ? 'verified' : attached ? 'attached' : saved ? 'saved' : 'empty',
    saved, attached, verified,
  };
}

function fStatuses(fDiary, autonomy) {
  if (!fDiary || fDiary.ok !== true) {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'unknown' };
  }
  const autonomyKnown = autonomy && autonomy.ok === true;
  const active = autonomyKnown && autonomy.phase === 'active';
  let runtime = 'local-ready';
  if (active) runtime = 'autonomy-authorized';
  else if (autonomyKnown && autonomy.phase === 'needs-attention') runtime = 'attention';
  return {
    enablement: 'local-manual',
    authorization: active ? 'autonomous-authorized' : 'per-action',
    runtime,
    entryCount: Number.isInteger(fDiary.count) ? fDiary.count : null,
    quarantinedCount: Number.isInteger(fDiary.quarantinedCount) ? fDiary.quarantinedCount : null,
    autonomyPhase: autonomyKnown ? autonomy.phase : 'unknown',
    modelCallsToday: autonomyKnown && Number.isInteger(autonomy.budget?.calls) ? autonomy.budget.calls : null,
  };
}

function gStatuses(gProactive) {
  if (!gProactive || gProactive.ok !== true) {
    return { enablement: 'unknown', authorization: 'unknown', runtime: 'unknown' };
  }
  const status = gProactive.authorization?.status ?? 'unknown';
  let runtime = 'unknown';
  if (gProactive.phase === 'stop-pending') runtime = 'attention';
  else if (gProactive.source?.blocked === true) runtime = 'attention';
  else if (gProactive.source?.available === false) runtime = 'source-unavailable';
  else if (gProactive.phase === 'active') runtime = 'local-reminder-center';
  else if (gProactive.phase === 'paused') runtime = 'paused';
  else if (gProactive.phase === 'stopped') runtime = 'off';
  else if (gProactive.phase === 'off') runtime = 'off';
  return {
    enablement: 'local-reminder-center', authorization: status, runtime,
    reminderCount: Array.isArray(gProactive.reminders) ? gProactive.reminders.length : null,
    pendingCount: Number.isInteger(gProactive.pendingCount) ? gProactive.pendingCount : null,
  };
}

function hStatuses(hMemory) {
  if (!hMemory || typeof hMemory !== 'object') {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'unknown', autoInject: false };
  }
  if (hMemory.ok !== true) {
    return { enablement: 'disabled', authorization: 'per-action', runtime: 'attention',
      failureCode: hMemory.code ?? 'h-memory-unavailable', autoInject: false };
  }
  const counts = hMemory.summary?.counts ?? {};
  return {
    enablement: 'local-manual', authorization: 'per-action', runtime: 'local-ready',
    activeCount: Number.isInteger(counts.active) ? counts.active : null,
    candidateCount: Number.isInteger(counts.candidate) ? counts.candidate : null,
    archivedCount: Number.isInteger(counts.archived) ? counts.archived : null,
    lastChangedAt: hMemory.summary?.lastChangedAt ?? null,
    autoInject: hMemory.autoInject === true,
    modelCall: hMemory.modelCall === true,
  };
}

function jStatuses(jKnowledge) {
  if (!jKnowledge || typeof jKnowledge !== 'object') {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'unknown', autoInject: false };
  }
  if (jKnowledge.ok !== true) {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'attention',
      failureCode: jKnowledge.code ?? 'j-knowledge-unavailable', autoInject: false };
  }
  const summary = jKnowledge.summary ?? {};
  return {
    enablement: 'local-manual', authorization: 'per-action', runtime: 'local-ready',
    sourceCount: Number.isInteger(summary.sourceCount) ? summary.sourceCount : null,
    activeDirections: Number.isInteger(summary.activeDirections) ? summary.activeDirections : null,
    noteCount: Number.isInteger(summary.notes) ? summary.notes : null,
    lastLearningStatus: summary.lastLearning?.status ?? null,
    autoInject: false, modelCall: summary.modelConfigured === true, externalNetwork: false,
  };
}

function bdeStatuses(view, kind) {
  if (!view || typeof view !== 'object') {
    return { enablement: 'unknown', authorization: 'per-action', runtime: 'unknown' };
  }
  if (view.ok !== true) {
    return {
      enablement: 'unknown', authorization: 'per-action', runtime: 'attention',
      failureCode: typeof view.code === 'string' ? view.code : `${kind}-unavailable`,
    };
  }
  const details = kind === 'sleep' ? {
    sleepTrackingEnabled: view.sleepTrackingEnabled === true,
    currentSleepStatus: view.currentSession?.status ?? 'none',
    savedDreamCount: Number.isInteger(view.savedDreamCount) ? view.savedDreamCount : null,
    lifeDreamCount: Number.isInteger(view.lifeDreamCount) ? view.lifeDreamCount : null,
    suppressionActive: view.tonight?.suppressionActive === true,
  } : kind === 'day' ? {
    planCount: Number.isInteger(view.planCount) ? view.planCount : null,
    activePlanCount: Number.isInteger(view.activePlanCount) ? view.activePlanCount : null,
    pausedPlanCount: Number.isInteger(view.pausedPlanCount) ? view.pausedPlanCount : null,
    draftProposalCount: Number.isInteger(view.draftProposalCount) ? view.draftProposalCount : null,
    interestCount: Number.isInteger(view.interestCount) ? view.interestCount : null,
  } : {
    eventCount: Number.isInteger(view.eventCount) ? view.eventCount : null,
    hiddenCount: Number.isInteger(view.hiddenCount) ? view.hiddenCount : null,
    candidateCount: Number.isInteger(view.candidateCount) ? view.candidateCount : null,
    reminderEligibleCount: Number.isInteger(view.reminderEligibleCount) ? view.reminderEligibleCount : null,
  };
  return {
    enablement: 'local-manual', authorization: 'per-action', runtime: 'local-ready', ...details,
  };
}

export function buildModuleStatusSnapshot({
  heartbeatRuntime = null, cMood = null, persona = null, fDiary = null, autonomy = null,
  gProactive = null, hMemory = null, jKnowledge = null,
  sleepDream = null, dayPlan = null, dateOccasion = null,
} = {}) {
  const out = {};
  for (const module of MODULES) {
    const stage = moduleCapabilityStage(module)?.id ?? 'unknown';
    if (module.id === 'A') out.A = { id: 'A', capabilityStage: stage, ...aStatuses(heartbeatRuntime) };
    else if (module.id === 'C') out.C = { id: 'C', capabilityStage: stage, ...cStatuses(cMood) };
    else if (module.id === 'F') out.F = { id: 'F', capabilityStage: stage, ...fStatuses(fDiary, autonomy) };
    else if (module.id === 'G') out.G = { id: 'G', capabilityStage: stage, ...gStatuses(gProactive) };
    else if (module.id === 'H') out.H = { id: 'H', capabilityStage: stage, ...hStatuses(hMemory) };
    else if (module.id === 'J') out.J = { id: 'J', capabilityStage: stage, ...jStatuses(jKnowledge) };
    else if (module.id === 'I') out.I = { id: 'I', capabilityStage: stage, ...iStatuses(persona) };
    else if (module.id === 'B') out.B = { id: 'B', capabilityStage: stage, ...bdeStatuses(sleepDream, 'sleep') };
    else if (module.id === 'D') out.D = { id: 'D', capabilityStage: stage, ...bdeStatuses(dayPlan, 'day') };
    else if (module.id === 'E') out.E = { id: 'E', capabilityStage: stage, ...bdeStatuses(dateOccasion, 'dates') };
    else out[module.id] = { id: module.id, capabilityStage: stage, enablement: 'not-exposed', authorization: 'not-applicable', runtime: 'not-applicable' };
  }
  // A missing or unreadable heartbeat view must not make A look disabled.
  if (out.A && out.A.capabilityStage !== stageOf('A')) out.A.capabilityStage = stageOf('A');
  return out;
}

/** Human-readable labels for docs/check scripts (not used by the HTML view). */
export function moduleStageLabel(stage, lang = 'zh') {
  return MODULE_CAPABILITY_STAGES[stage]?.label?.[lang] ?? null;
}
