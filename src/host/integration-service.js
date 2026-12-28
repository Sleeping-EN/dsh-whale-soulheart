/**
 * Soulheart 4.12 — one guided entry over existing module services.
 *
 * This service is an orchestrator, not a second business ledger:
 *   - A and I remain authoritative for routine/persona writes and undo;
 *   - F, H and J are never bulk-copied or overwritten by an adoption rollback;
 *   - G's own policy, quiet hours, limits and delivery gate decide whether a
 *     feedback suggestion may surface locally;
 *   - exit stops injection/activity and records revocation, but never deletes
 *     user data or pretends to uninstall the Host plugin.
 *
 * Persistent state is deliberately small: onboarding choices, bounded ordinary
 * plan history, recovery-bearing adoption references, explicit feedback and
 * exit receipts.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  ADOPTION_RESPONSIBILITY_OPTIONS,
  INTEGRATION_CAPABILITIES,
  INTEGRATION_PHRASE_EXAMPLES,
  INTEGRATION_PRESETS,
  OFFICIAL_INSTALL_STEPS,
  ONBOARDING_SCENARIOS,
  adoptionManifestView,
  capabilityCatalogView,
  integrationCapability,
  integrationPreset,
  missingDependencies,
  parseIntegrationWish,
  presetSuggestion,
  scenarioView,
  validatePresetSelection,
} from '../core/integration.js';
import {
  DEFAULT_ROUTINE_PREVIEW,
  ROUTINE_CONFIG_SCHEMA_VERSION,
  buildRoutineForecast,
  validateRoutineConfig,
} from '../core/routine-config.js';
import { PERSONA_PROMPT_SECTION } from './persona-prompt.js';

export const INTEGRATION_STATE_SCHEMA_VERSION = 1;
export const INTEGRATION_PLAN_TTL_MS = 15 * 60 * 1000;
export const INTEGRATION_EXIT_PREVIEW_TTL_MS = 15 * 60 * 1000;
export const INTEGRATION_FEEDBACK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const INTEGRATION_FEEDBACK_THRESHOLD = 2;
const MAX_PLANS = 40;
const PLAN_TERMINAL = new Set(['applied', 'failed', 'partial', 'cancelled', 'revoked', 'superseded', 'rejected', 'withdrawn', 'expired', 'undone', 'partially-undone', 'invalidated']);

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const iso = (milliseconds) => new Date(milliseconds).toISOString();
const sha = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex');
const text = (value, max = 4000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function emptyState() {
  return {
    schemaVersion: INTEGRATION_STATE_SCHEMA_VERSION,
    revision: 0,
    updatedAt: null,
    onboarding: { byWorkspace: {} },
    plans: [],
    feedback: { events: [], suggestions: [], muted: [] },
    exit: { status: 'active', startedAt: null, completedAt: null, results: [], retryable: false },
  };
}

function validState(value) {
  if (!isRecord(value) || value.schemaVersion !== INTEGRATION_STATE_SCHEMA_VERSION) return false;
  if (!Number.isInteger(value.revision) || value.revision < 0) return false;
  if (!isRecord(value.onboarding) || !isRecord(value.onboarding.byWorkspace)) return false;
  if (!Array.isArray(value.plans) || !Array.isArray(value.feedback?.events) || !Array.isArray(value.feedback?.suggestions)
    || !Array.isArray(value.feedback?.muted)) return false;
  if (!isRecord(value.exit) || typeof value.exit.status !== 'string' || !Array.isArray(value.exit.results)) return false;
  return true;
}

function cleanScope(scope) {
  if (!isRecord(scope) || typeof scope.workspaceId !== 'string' || !scope.workspaceId
    || typeof scope.sessionId !== 'string' || !scope.sessionId) return null;
  return {
    workspaceId: scope.workspaceId,
    sessionId: scope.sessionId,
    contextAudience: typeof scope.contextAudience === 'string' && scope.contextAudience ? scope.contextAudience : 'owner',
  };
}

function sameScope(plan, scope) {
  return Boolean(plan && scope && plan.workspaceId === scope.workspaceId && plan.sessionId === scope.sessionId
    && (plan.contextAudience ?? 'owner') === scope.contextAudience);
}

// Adoption changes only long-lived A routine / I persona configuration. Its
// recovery basis belongs to the workspace and owner audience, not to the
// session that happened to host the Guide when the change was confirmed.
function sameWorkspaceAudience(plan, scope) {
  return Boolean(plan && scope && plan.workspaceId === scope.workspaceId
    && (plan.contextAudience ?? 'owner') === scope.contextAudience);
}

function hasAdoptionRecovery(plan) {
  return plan?.kind === 'adoption' && (plan.items ?? []).some((item) => item.status === 'success'
    && (item.module === 'A' || item.module === 'I'));
}

function heartConfirmation() {
  return { kind: 'dashboard', confirm: true };
}

function planGroup(kind) {
  if (kind === 'agent-proposal') return null;
  if (kind === 'onboarding' || kind === 'capability') return 'onboarding';
  if (kind === 'adoption') return 'adoption';
  return 'wish';
}

function itemView(item) {
  return {
    id: item.id, module: item.module, action: item.action, label: item.label, target: clone(item.target),
    selected: item.selected !== false, status: item.status, dependsOn: [...(item.dependsOn ?? [])],
    authorization: item.authorization ?? 'none', baseRevision: item.baseRevision ?? null,
    attempts: item.attempts ?? 0, error: item.error ?? null,
    undoAvailable: item.status === 'success' && item.undo?.type !== 'none',
    ...(item.result ? { result: clone(item.result) } : {}),
  };
}

function planView(plan) {
  return {
    planId: plan.id, kind: plan.kind, origin: plan.origin ?? 'user', status: plan.status,
    workspaceId: plan.workspaceId, sessionId: plan.sessionId, contextAudience: plan.contextAudience ?? 'owner',
    title: plan.title, summary: plan.summary, createdAt: plan.createdAt, updatedAt: plan.updatedAt ?? null,
    expiresAt: plan.expiresAt ?? null,
    items: (plan.items ?? []).map(itemView),
    clarifications: clone(plan.clarifications ?? []),
    ready: plan.ready !== false,
    retained: clone(plan.retained ?? []),
    unauthorized: clone(plan.unauthorized ?? []),
    blocked: clone(plan.blocked ?? []),
    noChange: plan.noChange === true,
    agentPreference: plan.agentPreference ?? null,
    alternatives: clone(plan.alternatives ?? []),
    personaDiff: clone(plan.personaDiff ?? []),
    responsibility: clone(plan.responsibility ?? null),
    memory: clone(plan.memory ?? null),
    ownerActionRequired: plan.origin === 'agent-tool' && plan.status === 'pending-owner',
    applied: plan.status === 'applied',
    ...(plan.reason ? { reason: plan.reason } : {}),
  };
}

export function createIntegrationService({
  statePath,
  now = () => Date.now(),
  routine = null,
  heartbeat = null,
  persona = null,
  fDiary = null,
  hMemory = null,
  gProactive = null,
  autonomy = null,
  life = null,
  jKnowledge = null,
  continuity = null,
  cMood = null,
  cMoodWorkspaces = null,
  dataService = null,
  exporters = {},
  probePrompt = null,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('integration statePath is required');
  const absolutePath = path.resolve(statePath);
  let queue = Promise.resolve();
  let cachedExitStatus = 'active';
  try {
    const initial = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
    cachedExitStatus = validState(initial) ? initial.exit.status : 'unknown';
  } catch (error) {
    cachedExitStatus = error?.code === 'ENOENT' ? 'active' : 'unknown';
  }

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function loadState() {
    try {
      const raw = await fsp.readFile(absolutePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!validState(parsed)) { cachedExitStatus = 'unknown'; return fail('integration-state-invalid'); }
      cachedExitStatus = parsed.exit.status;
      return { ok: true, state: parsed };
    } catch (error) {
      if (error?.code === 'ENOENT') { cachedExitStatus = 'active'; return { ok: true, state: emptyState() }; }
      cachedExitStatus = 'unknown';
      return fail('integration-state-unreadable');
    }
  }

  async function persist(draft) {
    draft.updatedAt = iso(now());
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(draft, null, 2)}\n`, 'utf8');
      await fsp.rename(temp, absolutePath);
    } catch (error) {
      try { await fsp.rm(temp, { force: true }); } catch { /* best effort */ }
      return fail('integration-state-write-failed', { detail: error?.code ?? 'UNKNOWN' });
    }
    cachedExitStatus = draft.exit.status;
    return { ok: true };
  }

  async function commit(draft) {
    draft.revision = (draft.revision ?? 0) + 1;
    return await persist(draft);
  }

  function isExitActive() {
    return cachedExitStatus !== 'active';
  }

  function trimPlans(draft) {
    const current = now();
    for (const plan of draft.plans) {
      if (plan.status === 'previewed' && Number.isFinite(plan.expiresAtMs) && current >= plan.expiresAtMs) {
        plan.status = 'expired';
        plan.reason = 'plan-expired';
      }
    }
    const activePreview = draft.plans.filter((plan) => !PLAN_TERMINAL.has(plan.status));
    const activeIds = new Set(activePreview.map((plan) => plan.id));
    // A succeeded adoption record is an undo reference, not disposable
    // history. Keep it until every write it made has been reverted, even when
    // ordinary preview/cancel history later exceeds MAX_PLANS.
    const recovery = draft.plans.filter(hasAdoptionRecovery);
    const recoveryIds = new Set(recovery.map((plan) => plan.id));
    const terminal = draft.plans
      .filter((plan) => !activeIds.has(plan.id) && !recoveryIds.has(plan.id))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const keep = new Set([...activePreview, ...recovery, ...terminal.slice(0, MAX_PLANS)].map((plan) => plan.id));
    draft.plans = draft.plans.filter((plan) => keep.has(plan.id) || plan.status === 'previewed');
  }

  function findPlan(draft, planId) {
    return draft.plans.find((plan) => plan.id === planId) ?? null;
  }

  function invalidatePreviewed(draft, scope, group) {
    let changed = 0;
    for (const plan of draft.plans) {
      if (plan.workspaceId !== scope.workspaceId || plan.status !== 'previewed') continue;
      if (group === null) continue;
      if (planGroup(plan.kind) !== group) continue;
      plan.status = 'superseded';
      plan.reason = 'newer-preview';
      plan.updatedAt = iso(now());
      changed += 1;
    }
    return changed;
  }

  async function readRoutineSnapshot() {
    if (!routine) return fail('routine-unavailable');
    try {
      const view = await routine.viewState();
      if (!view || !['valid', 'missing'].includes(view.status)) {
        return fail(view?.status === 'invalid' ? 'routine-config-invalid' : 'routine-config-unreadable', { status: view?.status ?? 'unknown' });
      }
      return {
        ok: true,
        status: view.status,
        revision: view.status === 'valid' ? (view.config?.revision ?? null) : null,
        config: view.status === 'valid' ? view.config : null,
        legacy: view.legacy ?? null,
        view,
      };
    } catch { return fail('routine-unavailable'); }
  }

  async function readPersonaSnapshot() {
    if (!persona) return fail('persona-unavailable');
    try {
      const view = await persona.view();
      if (!view?.ok) return fail(view?.code ?? 'persona-unavailable');
      return {
        ok: true, revision: view.revision ?? 0,
        sources: Array.isArray(view.sources) ? view.sources : [],
        preferences: Array.isArray(view.preferences) ? view.preferences : [],
        initialized: view.initialized === true, view,
      };
    } catch { return fail('persona-unavailable'); }
  }

  async function readHeartbeatView() {
    if (!heartbeat) return fail('heartbeat-unavailable');
    try { return await heartbeat.viewState(); } catch { return fail('heartbeat-unavailable'); }
  }

  async function readDataSnapshot() {
    if (!dataService) return fail('state-service-unavailable');
    try { return { ok: true, snapshot: await dataService.snapshot() }; } catch { return fail('state-service-unavailable'); }
  }

  function routineTargetAfter(snapshot, target) {
    if (!target || typeof target !== 'object') return fail('routine-target-required');
    const timeZone = text(target.timeZone, 80);
    if (!timeZone) return fail('routine-timezone-required');
    const sleepAt = typeof target.sleepAt === 'string' ? target.sleepAt : '';
    const wakeAt = typeof target.wakeAt === 'string' ? target.wakeAt : '';
    if (!/^\d{2}:\d{2}$/.test(sleepAt) || !/^\d{2}:\d{2}$/.test(wakeAt)) return fail('routine-target-time-required');
    const base = snapshot.config;
    const after = base
      ? { ...clone(base), timeZone, sleepAt, wakeAt, updatedAt: iso(now()) }
      : {
          schemaVersion: ROUTINE_CONFIG_SCHEMA_VERSION,
          timeZone,
          sleepAt,
          wakeAt,
          overrides: [],
          preview: { ...DEFAULT_ROUTINE_PREVIEW },
          updatedAt: iso(now()),
        };
    const validation = validateRoutineConfig(after);
    if (!validation.ok) return fail(validation.code);
    const forecast = buildRoutineForecast(after, now());
    if (!forecast.ok) return fail(forecast.code);
    return { ok: true, after, forecast };
  }

  function makeItem({ module, action, target, label, baseRevision, dependsOn = [], authorization = 'none' }) {
    return {
      id: `item-${randomUUID()}`,
      module,
      action,
      target: clone(target),
      label: clone(label),
      selected: true,
      dependsOn: [...dependsOn],
      authorization,
      baseRevision: baseRevision ?? null,
      status: 'pending',
      attempts: 0,
      result: null,
      error: null,
    };
  }

  function makePlan(draft, fields) {
    const createdMs = now();
    const plan = {
      id: `ig_${randomUUID()}`,
      kind: fields.kind,
      origin: fields.origin ?? 'user',
      workspaceId: fields.scope.workspaceId,
      sessionId: fields.scope.sessionId,
      contextAudience: fields.scope.contextAudience,
      title: fields.title ?? 'Soulheart plan',
      summary: fields.summary ?? '',
      createdAt: iso(createdMs),
      updatedAt: iso(createdMs),
      expiresAtMs: fields.expiresAtMs === null ? null : createdMs + INTEGRATION_PLAN_TTL_MS,
      expiresAt: fields.expiresAtMs === null ? null : iso(createdMs + INTEGRATION_PLAN_TTL_MS),
      status: fields.status ?? 'previewed',
      ready: fields.ready !== false,
      items: fields.items ?? [],
      clarifications: fields.clarifications ?? [],
      answers: fields.answers ?? {},
      retained: fields.retained ?? [],
      unauthorized: fields.unauthorized ?? [],
      blocked: fields.blocked ?? [],
      noChange: fields.noChange === true,
      preset: fields.preset ?? null,
      capabilityIds: fields.capabilityIds ?? [],
      mode: fields.mode ?? null,
      requestText: fields.requestText ?? null,
      agentPreference: fields.agentPreference ?? null,
      alternatives: fields.alternatives ?? [],
      responsibility: fields.responsibility ?? null,
      memory: fields.memory ?? null,
      personaDiff: fields.personaDiff ?? [],
      attempts: 0,
      result: null,
      reason: null,
    };
    draft.plans.push(plan);
    return plan;
  }

  async function createGuardedPreview({ kind, group, origin = 'user', scope, builder }) {
    return await serialized(async () => {
      const checkedScope = cleanScope(scope);
      if (!checkedScope) return fail('integration-scope-required');
      if (isExitActive()) return fail('exit-active');
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const invalidated = invalidatePreviewed(draft, checkedScope, group);
      let built;
      try { built = await builder({ draft, scope: checkedScope }); } catch { built = fail('internal-error'); }
      if (!built?.ok) {
        if (invalidated > 0) {
          trimPlans(draft);
          const saved = await commit(draft);
          if (!saved.ok) return saved;
        }
        return built ?? fail('internal-error');
      }
      if (built.noChange) {
        if (invalidated > 0) {
          trimPlans(draft);
          const saved = await commit(draft);
          if (!saved.ok) return saved;
        }
        return {
          ok: true,
          noChange: true,
          plan: null,
          retained: clone(built.retained ?? []),
          blocked: clone(built.blocked ?? []),
          unauthorized: clone(built.unauthorized ?? []),
          responsibility: clone(built.responsibility ?? null),
          memory: clone(built.memory ?? null),
          personaDiff: clone(built.personaDiff ?? []),
        };
      }
      const plan = makePlan(draft, { kind, origin, scope: checkedScope, ...built });
      trimPlans(draft);
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return { ok: true, plan: planView(plan) };
    });
  }

  async function commitOrThrow(draft) {
    const saved = await commit(draft);
    if (!saved.ok) {
      const error = new Error('integration state write failed');
      error.code = 'integration-state-write-failed';
      throw error;
    }
  }

  function personaTargetMatches(item, snapshot) {
    if (!item.createdId || !snapshot.ok) return false;
    if (item.action === 'persona.preference-add') {
      return snapshot.preferences.some((pref) => pref.id === item.createdId
        && pref.text === item.target.text && pref.scope === (item.target.scope ?? 'global'));
    }
    if (item.action === 'persona.source-add') {
      return snapshot.sources.some((source) => source.id === item.createdId);
    }
    return false;
  }

  async function reconcileItem(draft, plan, item) {
    if (item.status === 'success' || item.status === 'reverted') return;
    if (item.module === 'A') {
      if (item.modulePlanId) {
        let described = null;
        try { described = await routine.describePlan(item.modulePlanId); } catch { described = null; }
        if (described?.ok) {
          if (described.plan.status === 'applied') {
            let verified = null;
            try { verified = await routine.verifyPlan(item.modulePlanId); } catch { verified = null; }
            if (verified?.ok) {
              item.status = 'success';
              item.error = null;
              item.result = { recovered: true, revision: described.plan.appliedRevision ?? verified.revision ?? null };
              item.undo = {
                type: 'routine-plan', modulePlanId: item.modulePlanId,
                appliedRevision: described.plan.appliedRevision ?? verified.revision ?? null,
              };
            } else {
              item.status = 'conflict';
              item.error = 'state-changed-after-write';
            }
            return;
          }
          if (described.plan.status === 'previewed') {
            const current = await readRoutineSnapshot();
            if (current.ok && current.revision === item.baseRevision) { item.status = 'pending'; item.error = null; }
            else { item.status = 'conflict'; item.error = 'source-changed-before-write'; }
            return;
          }
          item.status = 'conflict';
          item.error = `routine-plan-${described.plan.status}`;
          return;
        }
      }
      const current = await readRoutineSnapshot();
      if (current.ok && current.revision === item.baseRevision) { item.status = 'pending'; item.error = null; }
      else { item.status = 'needs-review'; item.error = 'write-outcome-unknown'; }
      return;
    }
    if (item.module === 'I') {
      const current = await readPersonaSnapshot();
      if (!current.ok) { item.status = 'needs-review'; item.error = current.code; return; }
      if (current.revision === item.baseRevision) { item.status = 'pending'; item.error = null; return; }
      if (personaTargetMatches(item, current)) {
        item.status = 'success';
        item.error = null;
        item.result = { recovered: true, revision: item.plannedAfterRevision ?? current.revision };
        return;
      }
      item.status = 'conflict';
      item.error = 'source-changed-or-written-item-missing';
      return;
    }
    item.status = 'conflict';
    item.error = 'unsupported-module';
  }

  async function executeItem(draft, plan, item) {
    item.attempts = (item.attempts ?? 0) + 1;
    item.error = null;
    if (item.module === 'A') {
      const before = await readRoutineSnapshot();
      if (!before.ok) { item.status = 'failed'; item.error = before.code; return; }
      if (before.revision !== item.baseRevision) { item.status = 'conflict'; item.error = 'source-changed'; return; }
      let preview;
      try {
        preview = item.action === 'routine.migrate-legacy'
          ? await routine.previewMigration({ timeZone: item.target.timeZone })
          : await routine.previewRoutine({
              sleepAt: item.target.sleepAt, wakeAt: item.target.wakeAt, timeZone: item.target.timeZone,
            });
      } catch { item.status = 'failed'; item.error = 'routine-preview-failed'; return; }
      if (!preview?.ok) { item.status = 'failed'; item.error = preview?.code ?? 'routine-preview-failed'; return; }
      if (item.action === 'routine.set' && (!preview.plan?.after
        || preview.plan.after.sleepAt !== item.target.sleepAt
        || preview.plan.after.wakeAt !== item.target.wakeAt
        || preview.plan.after.timeZone !== item.target.timeZone)) {
        item.status = 'failed';
        item.error = 'routine-target-mismatch';
        return;
      }
      item.modulePlanId = preview.plan.planId;
      item.baseRevision = preview.plan.baseRevision ?? item.baseRevision;
      item.undo = { type: 'routine-plan', modulePlanId: item.modulePlanId };
      item.status = 'executing';
      try { await commitOrThrow(draft); } catch (error) { item.status = 'failed'; item.error = error.code; return; }
      let applied = null;
      try { applied = await routine.applyPlanForUser(item.modulePlanId, { confirm: true }); }
      catch { applied = null; }
      if (applied?.ok) {
        let verified = null;
        try { verified = await routine.verifyPlan(item.modulePlanId); } catch { verified = null; }
        if (verified?.ok) {
          item.status = 'success';
          item.result = { revision: applied.revision ?? verified.revision ?? null, modulePlanId: item.modulePlanId };
          item.undo = { type: 'routine-plan', modulePlanId: item.modulePlanId, appliedRevision: applied.revision ?? verified.revision ?? null };
          return;
        }
        item.error = 'routine-verification-failed';
      } else {
        item.error = applied?.code ?? 'routine-apply-failed';
      }
      item.status = 'needs-review';
      await reconcileItem(draft, plan, item);
      return;
    }
    if (item.module === 'I') {
      const before = await readPersonaSnapshot();
      if (!before.ok) { item.status = 'failed'; item.error = before.code; return; }
      if (before.revision !== item.baseRevision) { item.status = 'conflict'; item.error = 'source-changed'; return; }
      let preview;
      try {
        const personaAction = item.action === 'persona.preference-add'
          ? 'preference-add' : item.action === 'persona.source-add' ? 'source-add' : item.action;
        preview = await persona.previewAction(personaAction, item.target, { entry: 'dashboard', actor: 'user' });
      } catch { item.status = 'failed'; item.error = 'persona-preview-failed'; return; }
      if (!preview?.ok) { item.status = 'failed'; item.error = preview?.code ?? 'persona-preview-failed'; return; }
      const createdId = item.action === 'persona.preference-add'
        ? preview.diff?.preference?.id : preview.diff?.source?.id;
      if (!createdId) { item.status = 'failed'; item.error = 'persona-item-id-missing'; return; }
      item.modulePlanId = preview.planId;
      item.createdId = createdId;
      item.plannedAfterRevision = before.revision + 1;
      item.undo = {
        type: 'persona-created',
        action: item.action === 'persona.preference-add' ? 'persona.preference-remove' : 'persona.source-remove',
        targetId: createdId,
      };
      item.status = 'executing';
      try { await commitOrThrow(draft); } catch (error) { item.status = 'failed'; item.error = error.code; return; }
      let applied = null;
      try {
        applied = await persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken });
      } catch { applied = null; }
      if (applied?.ok) {
        item.status = 'success';
        item.result = { revision: applied.revision ?? item.plannedAfterRevision };
        return;
      }
      item.error = applied?.code ?? 'persona-apply-failed';
      item.status = 'needs-review';
      await reconcileItem(draft, plan, item);
      return;
    }
    item.status = 'conflict';
    item.error = 'unsupported-module';
  }

  function onboardingFor(draft, scope) {
    const current = draft.onboarding.byWorkspace[scope.workspaceId];
    return current ? clone(current) : {
      status: 'new', preset: null, capabilityIds: [], skippedAt: null, completedAt: null, reopenedAt: null, reopenCount: 0,
    };
  }

  function selectedItems(plan) {
    return (plan.items ?? []).filter((item) => item.selected !== false);
  }

  function hasUnresolvedReview(plan) {
    return selectedItems(plan).some((item) => item.status === 'needs-review');
  }

  async function planApply(planId, { confirm, scope } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) {
        if (plan.status === 'previewed' || plan.status === 'pending-owner') {
          plan.status = 'invalidated';
          plan.reason = 'workspace-or-session-switch';
          await commit(draft);
        }
        return fail('plan-scope-changed');
      }
      if (plan.status === 'applied') return { ok: true, idempotent: true, completed: true, status: plan.status, plan: planView(plan) };
      if (plan.status === 'revoked') return fail('plan-revoked');
      if (plan.status === 'superseded') return fail('plan-superseded');
      if (plan.status === 'rejected') return fail('plan-rejected');
      if (plan.status === 'withdrawn') return fail('plan-withdrawn');
      if (plan.status === 'invalidated') return fail('plan-invalidated');
      if (plan.status === 'undone' || plan.status === 'partially-undone') return fail('plan-undone');
      if (plan.status === 'cancelled') return fail('plan-cancelled');
      if (plan.reason === 'plan-expired') return fail('plan-expired', { plan: planView(plan) });
      if (isExitActive()) return fail('exit-active');
      const currentMs = now();
      if (plan.expiresAtMs !== null && Number.isFinite(plan.expiresAtMs) && currentMs >= plan.expiresAtMs) {
        const alreadyApplied = selectedItems(plan).some((item) => item.status === 'success');
        plan.reason = 'plan-expired';
        if (!alreadyApplied) plan.status = 'expired';
        await commit(draft);
        return fail('plan-expired', { plan: planView(plan) });
      }
      if (plan.ready === false || (plan.clarifications ?? []).length > 0) {
        return fail('clarification-required', { clarifications: clone(plan.clarifications), plan: planView(plan) });
      }
      if (plan.status === 'pending-owner' && plan.origin === 'agent-tool') {
        plan.ownerAcceptedAt = iso(now());
      }
      const items = selectedItems(plan);
      if (items.length === 0) return fail('no-selected-items');
      plan.status = 'executing';
      plan.attempts = (plan.attempts ?? 0) + 1;
      plan.startedAt = plan.startedAt ?? iso(now());
      plan.lastAttemptAt = iso(now());
      await commit(draft);
      let recoveredAny = false;
      for (const item of items) {
        if (item.status === 'executing' || item.status === 'needs-review') {
          await reconcileItem(draft, plan, item);
          recoveredAny = true;
        }
      }
      if (recoveredAny) await commit(draft);
      for (const item of items) {
        if (item.status === 'success' || item.status === 'reverted' || item.status === 'conflict' || item.status === 'needs-review') continue;
        if ((item.dependsOn ?? []).some((id) => {
          const dependency = plan.items.find((entry) => entry.id === id);
          return !dependency || dependency.selected === false || dependency.status !== 'success';
        })) {
          item.status = 'failed';
          item.error = 'dependency-not-complete';
          await commit(draft);
          continue;
        }
        await executeItem(draft, plan, item);
        await commit(draft);
      }
      if (hasUnresolvedReview(plan)) {
        const anySuccess = items.some((item) => item.status === 'success');
        plan.status = anySuccess ? 'partial' : 'needs-review';
      } else {
        const allSuccess = items.every((item) => item.status === 'success');
        const anySuccess = items.some((item) => item.status === 'success');
        plan.status = allSuccess ? 'applied' : (anySuccess ? 'partial' : 'failed');
      }
      plan.updatedAt = iso(now());
      plan.result = {
        completed: plan.status === 'applied',
        successCount: items.filter((item) => item.status === 'success').length,
        failedCount: items.filter((item) => item.status === 'failed' || item.status === 'conflict' || item.status === 'needs-review').length,
        total: items.length,
      };
      if (plan.status === 'applied') {
        plan.completedAt = iso(now());
        if (plan.kind === 'onboarding' || plan.kind === 'capability') {
          const previous = onboardingFor(draft, checkedScope);
          draft.onboarding.byWorkspace[checkedScope.workspaceId] = {
            ...previous,
            status: 'completed',
            preset: plan.preset ?? previous.preset ?? null,
            capabilityIds: [...new Set([...(previous.capabilityIds ?? []), ...(plan.capabilityIds ?? [])])],
            completedAt: previous.completedAt ?? iso(now()),
          };
        }
      }
      trimPlans(draft);
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      const completed = plan.status === 'applied';
      return {
        ok: completed,
        ...(completed ? {} : { code: hasUnresolvedReview(plan) ? 'needs-review' : 'plan-incomplete' }),
        completed,
        idempotent: false,
        status: plan.status,
        plan: planView(plan),
      };
    });
  }

  async function planCancel(planId, { scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      if (plan.status === 'pending-owner' && plan.origin === 'agent-tool') return fail('owner-decision-required');
      if (plan.status !== 'previewed') return fail('plan-not-available', { status: plan.status });
      plan.status = 'cancelled';
      plan.reason = 'owner-cancelled';
      plan.updatedAt = iso(now());
      await commit(draft);
      return { ok: true, cancelled: true, changedFiles: false, plan: planView(plan) };
    });
  }

  async function planRevoke(planId, { scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      if (plan.status !== 'previewed') return fail('plan-not-available', { status: plan.status });
      plan.status = 'revoked';
      plan.reason = 'owner-revoked-before-confirm';
      plan.updatedAt = iso(now());
      await commit(draft);
      return { ok: true, revoked: true, changedFiles: false, plan: planView(plan) };
    });
  }

  async function planReject(planId, { confirm, scope } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      if (plan.origin !== 'agent-tool' || plan.status !== 'pending-owner') return fail('plan-not-available', { status: plan.status });
      plan.status = 'rejected';
      plan.reason = 'owner-rejected';
      plan.updatedAt = iso(now());
      await commit(draft);
      return { ok: true, rejected: true, changedFiles: false, applied: false, plan: planView(plan) };
    });
  }

  async function inspectUndo(item) {
    if (item.status === 'reverted') return { status: 'already-reverted' };
    if (item.status !== 'success') return { status: 'not-applied', reason: `item-${item.status}` };
    if (item.module === 'A') {
      const modulePlanId = item.undo?.modulePlanId ?? item.modulePlanId;
      if (!modulePlanId) return { status: 'conflict', reason: 'undo-reference-missing' };
      let described = null;
      try { described = await routine.describePlan(modulePlanId); } catch { described = null; }
      if (!described?.ok) return { status: 'conflict', reason: described?.code ?? 'module-plan-not-found' };
      if (described.plan.status === 'undone') return { status: 'already-reverted' };
      if (described.plan.status !== 'applied') return { status: 'conflict', reason: `module-plan-${described.plan.status}` };
      let verified = null;
      try { verified = await routine.verifyPlan(modulePlanId); } catch { verified = null; }
      if (!verified?.ok) return { status: 'conflict', reason: verified?.code ?? 'state-changed' };
      return { status: 'available', preview: { willRestore: described.plan.before, willRemove: null } };
    }
    if (item.module === 'I') {
      if (!item.createdId) return { status: 'conflict', reason: 'undo-reference-missing' };
      const current = await readPersonaSnapshot();
      if (!current.ok) return { status: 'conflict', reason: current.code };
      if (!personaTargetMatches(item, current)) return { status: 'conflict', reason: 'item-changed-or-missing' };
      if (item.action === 'persona.source-add') {
        const existing = current.sources.find((source) => source.id === item.createdId);
        if (existing?.locked) return { status: 'conflict', reason: 'section-locked' };
        return { status: 'available', preview: { willRestore: null, willRemove: { type: 'source', label: existing.label } } };
      }
      return { status: 'available', preview: { willRestore: null, willRemove: { type: 'preference', text: item.target.text } } };
    }
    return { status: 'conflict', reason: 'unsupported-module' };
  }

  function undoSelection(plan, itemIds) {
    const successItems = plan.items.filter((item) => item.status === 'success' || item.status === 'reverted');
    if (Array.isArray(itemIds) && itemIds.length > 0) {
      const wanted = new Set(itemIds);
      if (itemIds.some((id) => typeof id !== 'string')) return fail('invalid-undo-items');
      if (successItems.some((item) => item.selected !== false) && [...wanted].some((id) => !successItems.some((item) => item.id === id))) {
        return fail('undo-item-not-found');
      }
      const chosen = successItems.filter((item) => wanted.has(item.id));
      if (chosen.length === 0) return fail('undo-item-not-found');
      return { ok: true, items: chosen };
    }
    return { ok: true, items: successItems.filter((item) => item.status === 'success') };
  }

  async function planUndoPreview(planId, { scope, itemIds } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const plan = findPlan(loaded.state, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      const chosen = undoSelection(plan, itemIds);
      if (!chosen.ok) return chosen;
      const rows = [];
      for (const item of chosen.items) {
        const checked = await inspectUndo(item);
        rows.push({
          itemId: item.id, module: item.module, action: item.action, label: item.label, target: clone(item.target),
          status: checked.status, reason: checked.reason ?? null, preview: checked.preview ?? null,
        });
      }
      return {
        ok: true, planId: plan.id, requiresConfirmation: true, items: rows,
        availableCount: rows.filter((row) => row.status === 'available').length,
        conflictCount: rows.filter((row) => row.status === 'conflict').length,
        alreadyRevertedCount: rows.filter((row) => row.status === 'already-reverted').length,
        summary: {
          zh: '这里只列出本次方案实际写入的项。后续新写的日记、记忆、学习笔记和独立经历不在撤销范围；后改项会显示冲突且不会被覆盖。',
          en: 'Only writes made by this plan are listed. Diaries, memories, learning notes and independent experiences added later are outside this undo; changed items show a conflict and are never overwritten.',
        },
      };
    });
  }

  async function undoItem(draft, plan, item) {
    const checked = await inspectUndo(item);
    if (checked.status === 'conflict') return { itemId: item.id, status: 'conflict', reason: checked.reason };
    if (checked.status === 'already-reverted') return { itemId: item.id, status: 'already-reverted' };
    if (checked.status !== 'available') return { itemId: item.id, status: checked.status, reason: checked.reason ?? null };
    if (item.module === 'A') {
      const modulePlanId = item.undo?.modulePlanId ?? item.modulePlanId;
      let result = null;
      try { result = await routine.undoPlanForUser(modulePlanId, { confirm: true }); } catch { result = null; }
      if (result?.ok) {
        item.status = 'reverted';
        item.revertedAt = iso(now());
        item.undo = { ...(item.undo ?? {}), modulePlanId, revertedAt: item.revertedAt };
        return { itemId: item.id, status: 'reverted' };
      }
      const reason = result?.code === 'state-changed' ? 'state-changed' : (result?.code ?? 'undo-failed');
      item.undoError = reason;
      return { itemId: item.id, status: 'conflict', reason };
    }
    if (item.module === 'I') {
      let preview = null;
      try {
        const selectedAction = item.undo?.action
          ?? (item.action === 'persona.preference-add' ? 'persona.preference-remove' : 'persona.source-remove');
        const personaAction = selectedAction === 'persona.preference-remove' ? 'preference-remove'
          : selectedAction === 'persona.source-remove' ? 'source-remove' : selectedAction;
        preview = await persona.previewAction(
          personaAction,
          { preferenceId: item.createdId, sourceId: item.createdId },
          { entry: 'dashboard', actor: 'user' },
        );
      } catch { preview = null; }
      if (!preview?.ok) {
        const reason = preview?.code ?? 'undo-preview-failed';
        item.undoError = reason;
        return { itemId: item.id, status: 'conflict', reason };
      }
      let applied = null;
      try {
        applied = await persona.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken });
      } catch { applied = null; }
      if (applied?.ok) {
        item.status = 'reverted';
        item.revertedAt = iso(now());
        return { itemId: item.id, status: 'reverted' };
      }
      const reason = applied?.code ?? 'undo-apply-failed';
      item.undoError = reason;
      return { itemId: item.id, status: 'conflict', reason };
    }
    return { itemId: item.id, status: 'conflict', reason: 'unsupported-module' };
  }

  async function undoPlanInternal(draft, plan, itemIds = null) {
    const chosen = undoSelection(plan, itemIds ?? undefined);
    if (!chosen.ok) return chosen;
    const rows = [];
    for (const item of chosen.items) rows.push(await undoItem(draft, plan, item));
    const applied = plan.items.filter((item) => item.status === 'success' || item.status === 'reverted');
    const remaining = applied.filter((item) => item.status === 'success');
    if (applied.length > 0 && remaining.length === 0) {
      plan.status = 'undone';
      plan.undoneAt = iso(now());
    } else if (applied.some((item) => item.status === 'reverted')) {
      plan.status = 'partially-undone';
    }
    plan.lastUndoAt = iso(now());
    const conflicts = rows.filter((row) => row.status === 'conflict').length;
    return {
      ok: conflicts === 0,
      ...(conflicts ? { code: 'undo-conflict' } : {}),
      planId: plan.id, results: rows, conflicts,
      reverted: rows.filter((row) => row.status === 'reverted').length,
      plan: planView(plan),
    };
  }

  async function planUndoApply(planId, { itemIds, confirm, scope } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      if (plan.status === 'previewed' || plan.status === 'pending-owner') return fail('plan-not-applied');
      const result = await undoPlanInternal(draft, plan, itemIds ?? null);
      if (!result.ok && result.code === 'undo-item-not-found') return result;
      trimPlans(draft);
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return result;
    });
  }

  async function planSelectionPreview(planId, { itemIds, scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    if (!Array.isArray(itemIds) || itemIds.length === 0) return fail('selection-required');
    return await serialized(async () => {
      if (isExitActive()) return fail('exit-active');
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const original = findPlan(draft, planId);
      if (!original) return fail('plan-not-found');
      if (!sameScope(original, checkedScope)) return fail('plan-scope-changed');
      if (original.status !== 'previewed' || original.ready === false) return fail('plan-not-available', { status: original.status });
      if (!['onboarding', 'wish', 'capability'].includes(original.kind)) return fail('selection-repreview-required');
      const validIds = new Set(selectedItems(original).map((item) => item.id));
      if (itemIds.some((id) => !validIds.has(id))) return fail('selection-item-not-found');
      const chosen = original.items.filter((item) => itemIds.includes(item.id));
      const modules = chosen.map((item) => item.module);
      if (new Set(modules).size !== modules.length) return fail('multi-item-module-repreview-required');
      for (const plan of draft.plans) {
        if (plan.workspaceId === checkedScope.workspaceId && plan.status === 'previewed' && planGroup(plan.kind) === planGroup(original.kind)) {
          plan.status = 'superseded';
          plan.reason = 'selection-replanned';
        }
      }
      const items = chosen.map((item) => {
        const next = clone(item);
        next.dependsOn = (next.dependsOn ?? []).filter((id) => itemIds.includes(id));
        delete next.modulePlanId;
        delete next.createdId;
        delete next.plannedAfterRevision;
        delete next.undo;
        next.status = 'pending';
        next.error = null;
        next.attempts = 0;
        return next;
      });
      const plan = makePlan(draft, {
        kind: original.kind, origin: original.origin, scope: checkedScope,
        title: original.title, summary: original.summary, items,
        retained: original.retained, unauthorized: original.unauthorized, blocked: original.blocked,
        preset: original.preset, capabilityIds: original.capabilityIds, mode: original.mode,
        requestText: original.requestText,
      });
      trimPlans(draft);
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return { ok: true, plan: planView(plan), supersededPlanId: planId };
    });
  }

  function onboardingSelection(input = {}) {
    const mode = input.mode === 'forYou' ? 'forYou' : input.mode === 'add' ? 'add' : 'preset';
    const presetId = input.presetId ?? input.preset ?? (mode === 'forYou' ? 'custom' : 'custom');
    const preset = integrationPreset(presetId);
    if (!preset && mode !== 'forYou') return fail('unknown-preset');
    let capabilityIds = [];
    if (mode === 'forYou') {
      const scenarioIds = Array.isArray(input.scenarioIds) ? input.scenarioIds : [];
      const scenarioCaps = [];
      for (const id of scenarioIds) {
        const scenario = ONBOARDING_SCENARIOS.find((entry) => entry.id === id);
        if (!scenario) return fail('unknown-scenario');
        for (const capability of scenario.capabilities) if (!scenarioCaps.includes(capability)) scenarioCaps.push(capability);
      }
      if (Array.isArray(input.capabilityIds) && input.capabilityIds.length > 0) {
        capabilityIds = input.capabilityIds;
      } else if (scenarioCaps.length > 0) {
        capabilityIds = scenarioCaps.filter((id) => ['routine', 'persona'].includes(id));
        if (capabilityIds.length === 0) {
          return fail('scenario-needs-card-or-manual-action', {
            scenarioIds, cardCapabilities: scenarioCaps.filter((id) => integrationCapability(id)?.delivery === 'add-card'),
          });
        }
      } else capabilityIds = ['routine', 'persona'];
    } else if (mode === 'add') {
      const requested = input.capabilityId ?? (Array.isArray(input.capabilityIds) ? input.capabilityIds[0] : null);
      if (!requested) return fail('capability-required');
      const capability = integrationCapability(requested);
      if (!capability) return fail('unknown-capability');
      if (capability.separateAuthorization) return fail('capability-requires-separate-authorization', { capability: requested });
      if (capability.delivery === 'add-card') return fail('card-visibility-managed-in-console', { capability: requested });
      capabilityIds = [requested];
    } else {
      const checked = validatePresetSelection(presetId, input.capabilityIds ?? input.selectedCapabilities ?? []);
      if (!checked.ok) return checked;
      capabilityIds = checked.capabilityIds;
    }
    const unique = [...new Set(capabilityIds)];
    for (const id of unique) {
      const capability = integrationCapability(id);
      if (!capability) return fail('unknown-capability');
      if (capability.separateAuthorization) return fail('capability-requires-separate-authorization', { capability: id });
      if (capability.delivery === 'add-card') return fail('card-visibility-managed-in-console', { capability: id });
      if (!['routine', 'persona'].includes(id)) return fail('capability-not-writable-from-guide', { capability: id });
    }
    if (unique.length === 0) return fail('preset-selection-empty');
    return { ok: true, mode, preset: preset ?? null, presetId: mode === 'forYou' ? 'forYou' : presetId, capabilityIds: unique };
  }

  async function buildOnboardingCandidate(input = {}) {
    const selected = onboardingSelection(input);
    if (!selected.ok) return selected;
    const preset = selected.preset;
    const items = [];
    const blocked = [];
    const retained = [];
    const unauthorized = INTEGRATION_CAPABILITIES
      .filter((capability) => capability.separateAuthorization)
      .map((capability) => ({ capability: capability.id, module: capability.module, reason: 'separate-explicit-authorization-required' }));
    const effectiveTimeZone = text(input.timeZone, 80) || null;
    if (selected.capabilityIds.includes('routine')) {
      const snapshot = await readRoutineSnapshot();
      if (!snapshot.ok) {
        blocked.push({ capability: 'routine', module: 'A', reason: snapshot.code });
      } else {
        const explicit = isRecord(input.routine) ? input.routine : null;
        if (snapshot.config && !explicit) {
          retained.push({ module: 'A', capability: 'routine', reason: 'existing-routine-kept' });
        } else {
          const fallback = preset?.routine ?? { sleepAt: '23:00', wakeAt: '07:00' };
          const target = {
            sleepAt: text(explicit?.sleepAt, 5) || fallback?.sleepAt,
            wakeAt: text(explicit?.wakeAt, 5) || fallback?.wakeAt,
            timeZone: text(explicit?.timeZone, 80) || effectiveTimeZone || snapshot.config?.timeZone || null,
          };
          if (!target.sleepAt || !target.wakeAt) return fail('routine-target-required');
          if (!target.timeZone) return fail('routine-timezone-required');
          const validated = routineTargetAfter(snapshot, target);
          if (!validated.ok) return fail(validated.code);
          items.push(makeItem({
            module: 'A', action: 'routine.set', target, baseRevision: snapshot.revision,
            label: { zh: '保存 A 作息', en: 'Save A routine' },
          }));
          if (snapshot.config) retained.push({ module: 'A', capability: 'routine', reason: 'previous-routine-backed-up-by-module' });
        }
      }
    }
    if (selected.capabilityIds.includes('persona')) {
      const snapshot = await readPersonaSnapshot();
      if (!snapshot.ok) {
        blocked.push({ capability: 'persona', module: 'I', reason: snapshot.code });
      } else {
        const explicit = isRecord(input.preference) ? input.preference : null;
        const targetText = text(explicit?.text, 2000) || preset?.preference?.text
          || '交流时语气温和、自然，先回应对方真正关心的重点。';
        if (!targetText) return fail('persona-preference-text-required');
        const scope = explicit?.scope === 'work' || preset?.preference?.scope === 'work' ? 'work' : 'global';
        if (snapshot.preferences.some((preference) => preference.text === targetText && preference.scope === scope)) {
          retained.push({ module: 'I', capability: 'persona', reason: 'duplicate-preference-already-present' });
        } else {
          items.push(makeItem({
            module: 'I', action: 'persona.preference-add', target: { text: targetText, scope }, baseRevision: snapshot.revision,
            label: { zh: '添加一条表达偏好', en: 'Add an expression preference' },
          }));
          if (snapshot.sources.length > 0 || snapshot.preferences.length > 0) {
            retained.push({ module: 'I', capability: 'persona', reason: 'existing-persona-content-preserved' });
          }
        }
      }
    }
    if (items.length === 0) {
      if (blocked.length > 0) return fail('no-available-items', { blocked, retained, unauthorized });
      return { ok: true, noChange: true, items, blocked, retained, unauthorized };
    }
    return {
      ok: true, items, blocked, retained, unauthorized,
      title: selected.mode === 'add'
        ? { zh: '添加一项能力', en: 'Add one capability' }
        : { zh: '首次使用建议', en: 'First-use suggestion' },
      summary: {
        zh: `A/I 共 ${items.length} 项可编辑建议；未确认不写入；无后台活动自动启用。`,
        en: `${items.length} editable suggestion(s) across A/I; nothing is written before confirmation; no background activity is enabled automatically.`,
      },
      preset: selected.presetId.slice(0, 40),
      capabilityIds: selected.capabilityIds,
      mode: selected.mode,
      backgroundActivity: false,
      notice: {
        zh: '未授权项不会随方案启用；依赖未满足的操作会暂停并说明原因。',
        en: 'Unauthorized items are not enabled by this plan; operations with unmet dependencies pause with an explanation.',
      },
    };
  }

  async function onboardingPreview(input = {}) {
    if (isExitActive()) return fail('exit-active');
    const built = await buildOnboardingCandidate(input);
    if (!built.ok) return built;
    return {
      ok: true, previewOnly: true, items: clone(built.items ?? []), retained: built.retained ?? [],
      blocked: built.blocked ?? [], unauthorized: built.unauthorized ?? [], preset: built.preset ?? null,
      capabilityIds: built.capabilityIds ?? [], mode: built.mode ?? 'preset', noChange: built.noChange === true,
    };
  }

  async function onboardingPlan(input = {}) {
    const mode = input.mode === 'forYou' ? 'forYou' : input.mode === 'add' ? 'add' : 'preset';
    const kind = mode === 'add' ? 'capability' : 'onboarding';
    return await createGuardedPreview({
      kind, group: 'onboarding', origin: 'user', scope: input.scope,
      builder: async () => await buildOnboardingCandidate(input),
    });
  }

  async function onboardingSkip({ scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const current = onboardingFor(draft, checkedScope);
      if (current.status === 'skipped') return { ok: true, skipped: true, changed: false, onboarding: current };
      current.status = 'skipped';
      current.skippedAt = iso(now());
      draft.onboarding.byWorkspace[checkedScope.workspaceId] = current;
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return { ok: true, skipped: true, changed: true, onboarding: clone(current), pluginStillUsable: true };
    });
  }

  async function onboardingReopen({ scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const current = onboardingFor(draft, checkedScope);
      const previousStatus = current.status;
      if (current.status === 'skipped' || current.status === 'completed') {
        current.status = 'in_progress';
        current.reopenedAt = iso(now());
        current.reopenCount = (current.reopenCount ?? 0) + 1;
        draft.onboarding.byWorkspace[checkedScope.workspaceId] = current;
        const saved = await commit(draft);
        if (!saved.ok) return saved;
      }
      return {
        ok: true, reopened: previousStatus === 'skipped' || previousStatus === 'completed',
        changed: previousStatus === 'skipped' || previousStatus === 'completed',
        previousStatus, onboarding: clone(current), moduleInitialization: 'not-run', historyCleared: false,
      };
    });
  }

  async function scanLegacyRhythm(allowed) {
    if (!allowed) return { status: 'unauthorized', manualField: 'manualRoutine' };
    if (!routine || typeof routine.viewState !== 'function') return { status: 'unknown', reason: 'routine-service-unavailable' };
    try {
      const view = await routine.viewState();
      const legacy = view?.legacy;
      if (!legacy) return { status: 'unknown', reason: 'legacy-rhythm-status-missing' };
      if (legacy.available && legacy.sleepAt && legacy.wakeAt) {
        return {
          status: 'ok', data: {
            sleepAt: legacy.sleepAt, wakeAt: legacy.wakeAt, date: legacy.date ?? null,
            sourcePath: legacy.sourcePath ?? null, readOnlyOriginal: true,
          },
        };
      }
      if (['invalid', 'invalid-json', 'unreadable', 'error', 'read-failed'].includes(String(legacy.status))) {
        return { status: 'read-failed', reason: String(legacy.status) };
      }
      if (legacy.status === 'ok' && !legacy.available) return { status: 'empty', reason: 'source-read-but-no-routine-values' };
      if (['missing', 'unconfigured', 'not-found', 'unavailable'].includes(String(legacy.status))) {
        return { status: legacy.status === 'unavailable' ? 'unknown' : 'not-found', reason: String(legacy.status) };
      }
      return { status: 'empty' };
    } catch { return { status: 'read-failed', reason: 'routine-view-failed' }; }
  }

  async function scanPersona(allowed) {
    if (!allowed) return { status: 'unauthorized', manualField: 'manualPersona' };
    const snapshot = await readPersonaSnapshot();
    if (!snapshot.ok) return { status: 'read-failed', reason: snapshot.code };
    if (snapshot.sources.length === 0 && snapshot.preferences.length === 0) {
      return { status: 'empty', sources: [], preferences: [], revision: snapshot.revision };
    }
    return {
      status: 'ok', revision: snapshot.revision,
      sources: clone(snapshot.sources), preferences: clone(snapshot.preferences),
      lockedSourceCount: snapshot.sources.filter((source) => source.locked).length,
    };
  }

  async function scanMemory(allowed, scope) {
    if (!allowed) return { status: 'unauthorized', manualField: 'manualMemoryCopy', externalMemory: { status: 'unknown', reason: 'no-supported-control-interface' } };
    if (!hMemory || typeof hMemory.view !== 'function') {
      return { status: 'unknown', reason: 'h-service-unavailable', externalMemory: { status: 'unknown', reason: 'no-supported-control-interface' } };
    }
    try {
      const view = await hMemory.view({ workspaceId: scope.workspaceId });
      if (!view?.ok) return { status: 'read-failed', reason: view?.code ?? 'h-view-failed' };
      let batches = null;
      try {
        const listed = await hMemory.legacyBatches({ workspaceId: scope.workspaceId });
        batches = listed?.ok ? listed : null;
      } catch { batches = null; }
      const count = Number(view.summary?.total ?? view.summary?.count ?? view.items?.length ?? 0);
      return {
        status: count === 0 && (!batches || (batches.batches?.length ?? 0) === 0) ? 'empty' : 'ok',
        count, summary: clone(view.summary ?? null), legacyBatches: clone(batches),
        externalMemory: {
          status: 'unknown', label: 'external-memory-provider', reason: 'no-supported-control-interface',
          liveSync: false, globalDedupe: false, responsibility: 'external-plugin',
        },
        selectedCopy: { supportedBy: 'H', operation: 'rawText copy only', automaticSync: false },
        nativeH: { autoInject: false, modelCall: false, externalDelivery: false },
      };
    } catch { return { status: 'read-failed', reason: 'memory-view-failed' }; }
  }

  async function scanSchedules(allowed) {
    if (!allowed) return { status: 'unauthorized', manualField: 'manualSchedules' };
    const [heartbeatView, data] = await Promise.all([readHeartbeatView(), readDataSnapshot()]);
    const pluginHeartbeat = heartbeatView?.ok === false
      ? { status: 'unknown', reason: heartbeatView.code ?? 'heartbeat-view-unavailable' }
      : {
          status: 'ok', phase: heartbeatView.phase, reason: heartbeatView.reason ?? null,
          authorization: heartbeatView.authorization ? clone(heartbeatView.authorization) : null,
        };
    if (!data.ok) {
      return { status: 'unknown', reason: data.code, tasks: [], pluginHeartbeat, control: 'read-only-summary; no supported external control' };
    }
    const heartbeat = data.snapshot?.heartbeat;
    if (!heartbeat) return { status: 'unknown', reason: 'schedule-summary-missing', tasks: [], pluginHeartbeat };
    if (heartbeat.status === 'ok') {
      const tasks = Array.isArray(heartbeat.tasks) ? heartbeat.tasks.map((task) => ({
        id: task.id, title: task.title ?? null, status: task.status ?? 'unknown',
        scheduledAt: task.scheduledAt ?? null, matchedBy: Array.isArray(task.matchedBy) ? task.matchedBy : [],
        ownership: task.ownership ?? 'protocol-signature',
      })) : [];
      return {
        status: tasks.length > 0 ? 'ok' : 'empty', tasks, pluginHeartbeat,
        scheduleRead: heartbeat.status, unrelatedTaskContentReturned: false,
        control: 'read-only-summary; no supported external control',
      };
    }
    if (heartbeat.status === 'unverified') {
      return { status: 'empty', tasks: [], pluginHeartbeat, scheduleRead: heartbeat.status, note: 'no matching Soulheart-signature tasks' };
    }
    if (heartbeat.status === 'unavailable') {
      return { status: 'unknown', reason: 'schedule-service-unavailable', tasks: [], pluginHeartbeat };
    }
    if (heartbeat.status === 'error') return { status: 'read-failed', reason: 'schedule-list-failed', tasks: [], pluginHeartbeat };
    return { status: 'unknown', reason: `unexpected-schedule-status-${String(heartbeat.status)}`, tasks: [], pluginHeartbeat };
  }

  async function scanPreserved(allowed, scope) {
    if (!allowed) return { status: 'unauthorized', manualField: null };
    const results = {};
    const run = async (id, work) => {
      try {
        const value = await work();
        results[id] = value?.ok === false
          ? { status: 'read-failed', reason: value.code ?? 'read-failed' }
          : { status: 'ok', ...(value ?? {}) };
      } catch { results[id] = { status: 'read-failed', reason: 'provider-threw' }; }
    };
    await run('fDiary', async () => fDiary ? { summary: await fDiary.summary({ ...scope, contextAudience: scope.contextAudience }) } : fail('diary-service-unavailable'));
    await run('hMemory', async () => hMemory ? { summary: (await hMemory.view({ workspaceId: scope.workspaceId })).summary } : fail('h-service-unavailable'));
    await run('jKnowledge', async () => jKnowledge ? { view: await jKnowledge.view({ ...scope, purpose: 'owner' }) } : fail('j-service-unavailable'));
    await run('continuity', async () => continuity ? { summary: await continuity.summary({ workspaceId: scope.workspaceId }) } : fail('continuity-unavailable'));
    if (cMood && cMoodWorkspaces) {
      await run('mood', async () => {
        const workspace = await cMoodWorkspaces.getById(scope.workspaceId);
        if (!workspace) return fail('workspace-unavailable');
        const view = await cMood.view(workspace);
        return view?.ok ? { summary: { userStatus: view.user?.status ?? 'unknown', agentStatus: view.agent?.status ?? 'unknown' } } : view;
      });
    }
    const values = Object.values(results);
    if (values.length === 0) return { status: 'unknown', reason: 'no-preserved-readers', modules: results };
    if (values.every((item) => item.status === 'read-failed')) return { status: 'read-failed', modules: results };
    return { status: 'ok', modules: results };
  }

  async function adoptionScan({ scope, allowedSources = [] } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    if (isExitActive()) return fail('exit-active');
    const allowed = new Set(Array.isArray(allowedSources) ? allowedSources.filter((id) => typeof id === 'string') : []);
    const [legacyRhythm, personaResult, memory, schedules, preserved] = await Promise.all([
      scanLegacyRhythm(allowed.has('legacy-rhythm')),
      scanPersona(allowed.has('persona')),
      scanMemory(allowed.has('memory'), checkedScope),
      scanSchedules(allowed.has('schedules')),
      scanPreserved(allowed.has('preserved'), checkedScope),
    ]);
    return {
      ok: true,
      scannedAt: iso(now()),
      workspaceId: checkedScope.workspaceId,
      allowedSources: [...allowed],
      results: { 'legacy-rhythm': legacyRhythm, persona: personaResult, memory, schedules, preserved },
      manualSelectionAvailable: true,
      manualFields: ['manualRoutine', 'manualPersona', 'manualMemoryCopy', 'manualSchedules'],
      note: {
        zh: '未列入允许的来源没有读取。对拒绝或读失败的来源，仍可手动填写或选择副本；不会自动补写。',
        en: 'Sources not listed as allowed were not read. Refused or failed sources still accept manual entry or a user-selected copy; nothing is filled in automatically.',
      },
    };
  }

  async function buildAdoptionResponsibility(snapshot, heartbeatView, data) {
    const legacy = snapshot?.ok ? snapshot.legacy : null;
    const legacyAvailable = Boolean(legacy?.available && legacy.sleepAt && legacy.wakeAt);
    const tasksInfo = data?.ok ? data.snapshot?.heartbeat : null;
    const taskStatus = tasksInfo?.status ?? 'unknown';
    const tasks = Array.isArray(tasksInfo?.tasks) ? tasksInfo.tasks : [];
    const scheduleKnown = taskStatus === 'ok' || taskStatus === 'unverified';
    const oldHeartbeatObserved = taskStatus === 'ok' && tasks.length > 0;
    const pluginA = heartbeatView?.ok === false || !heartbeatView
      ? { status: 'unknown', reason: heartbeatView?.code ?? 'heartbeat-unavailable' }
      : { status: 'ok', phase: heartbeatView.phase, reason: heartbeatView.reason ?? null, authorization: heartbeatView.authorization ?? null };
    const manualExternal = [
      '在 DSH 的定时任务/插件页面核对是否存在旧文档心跳或相同职责的任务（本插件只读取 Soulheart 三签名摘要）。',
      '确认旧的同一职责执行者已经停止并在宿主中回读；在此之前不开启新的 A 心跳。',
      '不同职责的任务可保留；不要为了接入而删除与 Soulheart 无关的任务。',
    ];
    const objects = [
      {
        id: 'legacy-rhythm', label: { zh: '原作息数据', en: 'Legacy routine data' },
        options: [
          { id: 'keep', available: true },
          { id: 'takeover', available: Boolean(snapshot?.ok && !snapshot.config && legacyAvailable), reason: snapshot?.config ? 'routine-config-exists' : (!legacyAvailable ? 'legacy-unavailable' : null) },
          { id: 'coexist', available: true, note: '旧文件保留，A 另存一份作息数据；不并行启动心跳' },
          { id: 'disable', available: false, reason: '旧文件是只读来源证据，插件不改写或删除' },
        ],
      },
      {
        id: 'document-heartbeat', label: { zh: '文档心跳', en: 'Document heartbeat' },
        observed: oldHeartbeatObserved,
        options: [
          { id: 'keep', available: true },
          { id: 'takeover', available: false, requiresVerification: true, reason: 'no-supported-control-interface' },
          { id: 'coexist', available: false, requiresVerification: true, reason: 'same-responsibility-must-not-run-twice' },
          { id: 'disable', available: false, requiresVerification: true, reason: 'no-supported-control-interface' },
        ],
      },
      {
        id: 'plugin-a', label: { zh: '插件 A 心跳', en: 'Plugin A heartbeat' },
        observed: pluginA,
        options: [
          { id: 'keep', available: pluginA.status === 'ok' },
          { id: 'takeover', available: false, reason: 'already-the-plugin-own-service' },
          { id: 'coexist', available: false, reason: 'A-has-one-authorization-no-duplicate-executor' },
          { id: 'disable', available: false, requiresVerification: true, reason: 'use-a-panel-or-complete-exit' },
        ],
      },
      {
        id: 'existing-timers', label: { zh: '已有定时任务（仅匹配摘要）', en: 'Existing scheduled tasks (signature summaries only)' },
        observed: { status: taskStatus, count: tasks.length, tasks: tasks.map((task) => clone(task)) },
        options: [
          { id: 'keep', available: true },
          { id: 'takeover', available: false, requiresVerification: true, reason: 'no-supported-control-interface' },
          { id: 'coexist', available: false, requiresVerification: true, reason: 'requires-manual-different-responsibility-check' },
          { id: 'disable', available: false, requiresVerification: true, reason: 'no-supported-control-interface' },
        ],
      },
    ];
    return {
      objects,
      options: ADOPTION_RESPONSIBILITY_OPTIONS.map((entry) => ({ ...entry })),
      scheduleRead: { status: taskStatus, known: scheduleKnown, observedTaskCount: tasks.length },
      pluginA,
      heartbeatActivation: {
        available: false,
        requiresSeparateAuthorization: true,
        blockedReason: oldHeartbeatObserved ? 'existing-heartbeat-observed'
          : (!scheduleKnown ? 'external-state-unverified' : 'separate-authorization-required'),
        manualVerificationRequired: oldHeartbeatObserved || !scheduleKnown,
        manualSteps: manualExternal,
        note: {
          zh: '本引导从不开启 A 心跳。未确认旧执行者退出前，同一职责不得再启动一个执行者。',
          en: 'This guide never starts an A heartbeat. Until the previous same-responsibility executor is confirmed stopped, no second executor may be started.',
        },
      },
    };
  }

  function candidatePersonaEntries(input) {
    const candidate = isRecord(input.personaCandidate) ? input.personaCandidate : isRecord(input.manualPersona) ? input.manualPersona : null;
    if (!candidate) return { sources: [], preferences: [] };
    const sources = Array.isArray(candidate.sources) ? candidate.sources.slice(0, 50).map((source, index) => {
      if (!isRecord(source)) return null;
      const label = text(source.label, 80);
      const value = text(source.text, 20000);
      if (!label || !value) return null;
      return {
        candidateId: text(source.candidateId ?? source.id, 120) || `source-${index + 1}`,
        label, key: text(source.key ?? label, 80), text: value,
        scope: source.scope === 'work' ? 'work' : 'global',
        priority: Number.isInteger(source.priority) && source.priority >= 0 && source.priority <= 1000 ? source.priority : 100,
        locked: false,
      };
    }).filter(Boolean) : [];
    const preferences = Array.isArray(candidate.preferences) ? candidate.preferences.slice(0, 50).map((preference, index) => {
      if (!isRecord(preference)) return null;
      const value = text(preference.text, 2000);
      if (!value) return null;
      return {
        candidateId: text(preference.candidateId ?? preference.id, 120) || `preference-${index + 1}`,
        text: value, scope: preference.scope === 'work' ? 'work' : 'global',
      };
    }).filter(Boolean) : [];
    return { sources, preferences };
  }

  function buildPersonaDiff(snapshot, candidate, selectedIds) {
    const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    const rows = [];
    for (const source of candidate.sources) {
      const sameKey = snapshot.sources.filter((item) => item.key === source.key && item.scope === source.scope);
      const duplicate = snapshot.sources.some((item) => item.text === source.text && item.scope === source.scope);
      let status = 'new';
      let reason = null;
      let selectable = true;
      if (duplicate) { status = 'duplicate'; reason = 'already-present'; selectable = false; }
      else if (sameKey.some((item) => item.locked)) { status = 'conflict'; reason = 'section-locked'; selectable = false; }
      else if (sameKey.length > 0) { status = 'conflict'; reason = 'section-key-in-use-no-overwrite'; selectable = false; }
      rows.push({
        candidateId: source.candidateId, kind: 'source', label: source.label, summary: source.text.slice(0, 240),
        status, reason, selectable, selected: selectable && selected.has(source.candidateId), source: clone(source),
      });
    }
    for (const preference of candidate.preferences) {
      const duplicate = snapshot.preferences.some((item) => item.text === preference.text && item.scope === preference.scope);
      rows.push({
        candidateId: preference.candidateId, kind: 'preference', label: preference.text.slice(0, 80), summary: preference.text,
        status: duplicate ? 'duplicate' : 'new', reason: duplicate ? 'already-present' : null,
        selectable: !duplicate, selected: !duplicate && selected.has(preference.candidateId), preference: clone(preference),
      });
    }
    return rows;
  }

  async function buildAdoptionCandidate(input = {}) {
    const routineSnapshot = await readRoutineSnapshot();
    const personaSnapshot = await readPersonaSnapshot();
    const heartbeatView = await readHeartbeatView();
    const dataSnapshot = await readDataSnapshot();
    const items = [];
    const blocked = [];
    const retained = [];
    const responsibility = await buildAdoptionResponsibility(routineSnapshot, heartbeatView, dataSnapshot);
    const routineInput = isRecord(input.routine) ? input.routine : {};
    const routineMode = ['keep', 'import-legacy', 'manual'].includes(routineInput.mode) ? routineInput.mode : 'keep';
    if (routineMode !== 'keep') {
      if (!routineSnapshot.ok) blocked.push({ module: 'A', capability: 'routine', reason: routineSnapshot.code });
      else if (routineSnapshot.config) blocked.push({ module: 'A', capability: 'routine', reason: 'routine-config-exists-use-a-panel' });
      else if (routineMode === 'import-legacy') {
        const legacy = routineSnapshot.legacy;
        const timeZone = text(routineInput.timeZone, 80) || text(input.timeZone, 80);
        if (legacy?.available && legacy.sleepAt && legacy.wakeAt && timeZone) {
          items.push(makeItem({
            module: 'A', action: 'routine.migrate-legacy', target: { timeZone }, baseRevision: routineSnapshot.revision,
            label: { zh: '把旧作息复制为 A 配置（旧文件不变）', en: 'Copy legacy routine into A (old file unchanged)' },
          }));
        } else {
          blocked.push({ module: 'A', capability: 'routine', reason: !legacyAvailableLegacy(legacy) ? 'legacy-routine-unavailable' : 'routine-timezone-required' });
        }
      } else {
        const target = {
          sleepAt: text(routineInput.sleepAt, 5), wakeAt: text(routineInput.wakeAt, 5),
          timeZone: text(routineInput.timeZone, 80) || text(input.timeZone, 80),
        };
        const validated = routineTargetAfter(routineSnapshot, target);
        if (validated.ok) {
          items.push(makeItem({
            module: 'A', action: 'routine.set', target, baseRevision: routineSnapshot.revision,
            label: { zh: '手动填写并保存 A 作息', en: 'Manually enter and save A routine' },
          }));
        } else blocked.push({ module: 'A', capability: 'routine', reason: validated.code });
      }
    } else if (routineSnapshot.ok && routineSnapshot.config) {
      retained.push({ module: 'A', reason: 'existing-routine-kept' });
    }
    const candidate = candidatePersonaEntries(input);
    let personaDiff = [];
    if (candidate.sources.length > 0 || candidate.preferences.length > 0) {
      if (!personaSnapshot.ok) {
        blocked.push({ module: 'I', capability: 'persona', reason: personaSnapshot.code });
        personaDiff = [
          ...candidate.sources.map((source) => ({
            candidateId: source.candidateId, kind: 'source', label: source.label, summary: source.text.slice(0, 240),
            status: 'unknown', reason: personaSnapshot.code, selectable: false, selected: false,
          })),
          ...candidate.preferences.map((preference) => ({
            candidateId: preference.candidateId, kind: 'preference', label: preference.text.slice(0, 80), summary: preference.text,
            status: 'unknown', reason: personaSnapshot.code, selectable: false, selected: false,
          })),
        ];
      } else {
        personaDiff = buildPersonaDiff(personaSnapshot, candidate, input.selectedCandidateIds ?? []);
        const selected = new Set(Array.isArray(input.selectedCandidateIds) ? input.selectedCandidateIds : []);
        for (const row of personaDiff) {
          if (selected.has(row.candidateId) && !row.selectable) {
            blocked.push({ module: 'I', capability: 'persona', reason: `${row.candidateId}:${row.reason}` });
          }
        }
        let cursor = personaSnapshot.revision + items.filter((item) => item.module === 'I').length;
        for (const row of personaDiff.filter((entry) => entry.selected && entry.selectable)) {
          if (row.kind === 'source') {
            items.push(makeItem({
              module: 'I', action: 'persona.source-add',
              target: {
                label: row.source.label, key: row.source.key, text: row.source.text,
                scope: row.source.scope, priority: row.source.priority, locked: false,
              },
              baseRevision: cursor,
              label: { zh: `逐项加入人设来源「${row.source.label}」`, en: `Add persona source “${row.source.label}” item by item` },
            }));
          } else {
            items.push(makeItem({
              module: 'I', action: 'persona.preference-add',
              target: { text: row.preference.text, scope: row.preference.scope },
              baseRevision: cursor,
              label: { zh: '逐项加入一条表达偏好', en: 'Add one expression preference item by item' },
            }));
          }
          cursor += 1;
        }
        if (!items.some((item) => item.module === 'I')) {
          retained.push({ module: 'I', reason: 'old-persona-kept-by-default', existingSourceCount: personaSnapshot.sources.length, existingPreferenceCount: personaSnapshot.preferences.length });
        } else {
          retained.push({ module: 'I', reason: 'existing-persona-content-preserved', lockedSourceCount: personaSnapshot.sources.filter((source) => source.locked).length });
        }
      }
    } else if (personaSnapshot.ok) {
      retained.push({ module: 'I', reason: 'old-persona-kept-by-default', existingSourceCount: personaSnapshot.sources.length, existingPreferenceCount: personaSnapshot.preferences.length });
    }
    const memoryMode = ['keep-external', 'selected-copy', 'native-h'].includes(input.memoryMode) ? input.memoryMode : 'keep-external';
    const memoryView = {
      mode: memoryMode,
      status: memoryMode === 'selected-copy' ? 'manual-h-import-required' : memoryMode === 'native-h' ? 'native-h-local' : 'external-kept',
      autoWrite: false, autoSync: false, globalDedupeClaimed: false,
      nextStep: memoryMode === 'selected-copy' ? 'open-h-memory-import' : memoryMode === 'native-h' ? 'open-h-panel' : 'no-action',
      responsibilities: adoptionManifestView().memoryResponsibilities,
      note: {
        zh: '本方案不写 H 或外部记忆库。选定副本导入请使用现有 H 面板的“旧副本导入”并单独确认。',
        en: 'This plan writes neither H nor an external memory store. Import a selected copy through the existing H legacy-import panel with its separate confirmation.',
      },
    };
    if (items.length === 0) {
      if (blocked.length > 0) return fail('no-available-items', { blocked, retained, personaDiff, responsibility, memory: memoryView });
      return {
        ok: true, noChange: true, items, blocked, retained, personaDiff, responsibility, memory: memoryView,
        unauthorized: [],
      };
    }
    return {
      ok: true, items, blocked, retained, personaDiff, responsibility, memory: memoryView, unauthorized: [],
      title: { zh: '保留原有的鱼，再按项接入', en: 'Keep the existing companion, adopt item by item' },
      summary: {
        zh: `保留旧人设/旧记录为默认；仅选中的 ${items.length} 项会写入，独立记录不删除。`,
        en: `The existing persona and records are kept by default; only the ${items.length} selected item(s) are written, and independent records are never deleted.`,
      },
    };
  }

  function legacyAvailableLegacy(legacy) {
    return Boolean(legacy?.available && legacy.sleepAt && legacy.wakeAt);
  }

  async function adoptionPreview(input = {}) {
    if (isExitActive()) return fail('exit-active');
    const built = await buildAdoptionCandidate(input);
    if (!built.ok) return built;
    return { ok: true, previewOnly: true, ...clone(built) };
  }

  async function adoptionPlan(input = {}) {
    return await createGuardedPreview({
      kind: 'adoption', group: 'adoption', origin: 'user', scope: input.scope,
      builder: async () => await buildAdoptionCandidate(input),
    });
  }

  function wishUnauthorizedSummary() {
    return INTEGRATION_CAPABILITIES
      .filter((capability) => capability.separateAuthorization)
      .map((capability) => ({ capability: capability.id, module: capability.module, reason: 'separate-explicit-authorization-required' }));
  }

  async function buildWishFromText(input = {}) {
    const routineSnapshot = await readRoutineSnapshot();
    const currentRoutine = routineSnapshot.ok ? routineSnapshot.config : null;
    const parsed = parseIntegrationWish(input.text, {
      answers: input.answers ?? {},
      currentRoutine,
      timeZone: input.timeZone ?? null,
    });
    if (!parsed.ok) return { ...parsed, examples: [...INTEGRATION_PHRASE_EXAMPLES], mode: 'deterministic-short-phrase' };
    const base = {
      ready: parsed.ready,
      clarifications: parsed.clarifications,
      answers: isRecord(input.answers) ? input.answers : {},
      requestText: parsed.rawText,
      mode: parsed.mode,
      title: { zh: '许愿方案预览', en: 'Wish plan preview' },
      summary: parsed.ready
        ? { zh: '一个方案、分项选择；确认前不写模块状态。', en: 'One plan with per-item selection; no module state is written before confirmation.' }
        : { zh: '需要先确认影响结果的关键问题；未确认前不写入。', en: 'Answer the key questions that affect the result; nothing is written before confirmation.' },
      unauthorized: wishUnauthorizedSummary(),
      retained: [],
      blocked: [],
      items: [],
    };
    if (!parsed.ready) return { ok: true, ...base };
    const items = [];
    const blocked = [];
    if (parsed.routine) {
      const snapshot = routineSnapshot;
      if (!snapshot.ok) {
        blocked.push({ module: 'A', capability: 'routine', reason: snapshot.code });
      } else {
        const target = {
          sleepAt: parsed.routine.sleepAt, wakeAt: parsed.routine.wakeAt, timeZone: parsed.routine.timeZone,
        };
        const validated = routineTargetAfter(snapshot, target);
        if (!validated.ok) return fail(validated.code);
        items.push(makeItem({
          module: 'A', action: 'routine.set', target, baseRevision: snapshot.revision,
          label: { zh: `保存 A 作息（${target.sleepAt}–${target.wakeAt}，${target.timeZone}）`, en: `Save A routine (${target.sleepAt}–${target.wakeAt}, ${target.timeZone})` },
        }));
        base.retained.push({
          module: 'A', capability: 'routine',
          reason: snapshot.config ? 'previous-routine-backed-up-by-module' : 'routine-created-without-heartbeat',
          heartbeatAuthorized: false,
        });
      }
    }
    if (parsed.persona) {
      const snapshot = await readPersonaSnapshot();
      if (!snapshot.ok) {
        blocked.push({ module: 'I', capability: 'persona', reason: snapshot.code });
      } else if (snapshot.preferences.some((preference) => preference.text === parsed.persona.text && preference.scope === parsed.persona.scope)) {
        base.retained.push({ module: 'I', capability: 'persona', reason: 'duplicate-preference-already-present' });
      } else {
        items.push(makeItem({
          module: 'I', action: 'persona.preference-add',
          target: { text: parsed.persona.text, scope: parsed.persona.scope }, baseRevision: snapshot.revision,
          label: { zh: '添加一条表达偏好（可通过重新预览修改）', en: 'Add an expression preference (editable by re-preview)' },
        }));
        if (snapshot.sources.length > 0 || snapshot.preferences.length > 0) {
          base.retained.push({ module: 'I', capability: 'persona', reason: 'existing-persona-content-preserved' });
        }
      }
    }
    base.items = items;
    base.blocked = blocked;
    if (items.length === 0) {
      if (blocked.length > 0) return fail('no-available-items', base);
      return { ok: true, noChange: true, ...base };
    }
    return {
      ok: true,
      ...base,
      summary: {
        zh: `共 ${items.length} 项可编辑写入；作息保存不授权心跳，表达偏好不授予后台、工具或模型权限。`,
        en: `${items.length} editable write item(s); saving a routine grants no heartbeat, and an expression preference grants no background, tool or model permission.`,
      },
    };
  }

  async function wishPreview(input = {}) {
    return await createGuardedPreview({
      kind: 'wish', group: 'wish', origin: 'user-text', scope: input.scope,
      builder: async () => await buildWishFromText(input),
    });
  }

  async function buildWishForm(input = {}) {
    const selected = Array.isArray(input.selectedModules)
      ? [...new Set(input.selectedModules)]
      : Array.isArray(input.selectedCapabilities) ? [...new Set(input.selectedCapabilities)] : ['routine', 'persona'];
    if (selected.length === 0) return fail('selected-items-required');
    if (selected.some((id) => !['routine', 'persona'].includes(id))) return fail('invalid-wish-module');
    const items = [];
    const blocked = [];
    const retained = [];
    if (selected.includes('routine')) {
      const snapshot = await readRoutineSnapshot();
      if (!snapshot.ok) blocked.push({ module: 'A', capability: 'routine', reason: snapshot.code });
      else {
        if (!isRecord(input.routine)) return fail('routine-target-required');
        const target = {
          sleepAt: text(input.routine.sleepAt, 5), wakeAt: text(input.routine.wakeAt, 5),
          timeZone: text(input.routine.timeZone, 80) || text(input.timeZone, 80),
        };
        const validated = routineTargetAfter(snapshot, target);
        if (!validated.ok) return fail(validated.code);
        items.push(makeItem({
          module: 'A', action: 'routine.set', target, baseRevision: snapshot.revision,
          label: { zh: '保存 A 作息', en: 'Save A routine' },
        }));
        if (snapshot.config) retained.push({ module: 'A', reason: 'previous-routine-backed-up-by-module' });
      }
    }
    if (selected.includes('persona')) {
      const snapshot = await readPersonaSnapshot();
      if (!snapshot.ok) blocked.push({ module: 'I', capability: 'persona', reason: snapshot.code });
      else {
        const value = text(input.preference?.text, 2000);
        if (!value) return fail('persona-preference-text-required');
        const scope = input.preference?.scope === 'work' ? 'work' : 'global';
        if (snapshot.preferences.some((preference) => preference.text === value && preference.scope === scope)) {
          retained.push({ module: 'I', reason: 'duplicate-preference-already-present' });
        } else {
          items.push(makeItem({
            module: 'I', action: 'persona.preference-add', target: { text: value, scope }, baseRevision: snapshot.revision,
            label: { zh: '添加一条表达偏好', en: 'Add an expression preference' },
          }));
          if (snapshot.sources.length > 0 || snapshot.preferences.length > 0) {
            retained.push({ module: 'I', reason: 'existing-persona-content-preserved' });
          }
        }
      }
    }
    if (items.length === 0) {
      if (blocked.length > 0) return fail('no-available-items', { blocked, retained });
      return { ok: true, noChange: true, items, blocked, retained };
    }
    return {
      ok: true, items, blocked, retained, ready: true, clarifications: [],
      title: { zh: '手动许愿预览', en: 'Manual wish preview' },
      summary: { zh: '结构表单预览；所有写入都需一次明确确认。', en: 'Structured form preview; every write still needs one explicit confirmation.' },
      unauthorized: wishUnauthorizedSummary(),
      requestText: text(input.text, 2000) || null, mode: 'structured-form',
    };
  }

  async function wishFormPreview(input = {}) {
    return await createGuardedPreview({
      kind: 'wish', group: 'wish', origin: 'user-form', scope: input.scope,
      builder: async () => await buildWishForm(input),
    });
  }

  async function agentPropose(input = {}, scopeInput = null) {
    const checkedScope = cleanScope(scopeInput ?? input.scope);
    if (!checkedScope) return fail('integration-scope-required');
    if (isExitActive()) return fail('exit-active');
    const rawItems = Array.isArray(input.items) ? input.items.slice(0, 4) : [];
    if (rawItems.length === 0) return fail('agent-proposal-items-required');
    const items = [];
    const seen = new Set();
    for (const raw of rawItems) {
      if (!isRecord(raw)) return fail('invalid-agent-item');
      const type = raw.type;
      if (type === 'routine.update' && !seen.has('A')) {
        const snapshot = await readRoutineSnapshot();
        if (!snapshot.ok) return fail(snapshot.code);
        const target = {
          sleepAt: text(raw.sleepAt, 5), wakeAt: text(raw.wakeAt, 5),
          timeZone: text(raw.timeZone, 80) || snapshot.config?.timeZone || null,
        };
        if (!target.timeZone) return fail('routine-timezone-required');
        const checked = routineTargetAfter(snapshot, target);
        if (!checked.ok) return fail(checked.code);
        items.push(makeItem({
          module: 'A', action: 'routine.set', target, baseRevision: snapshot.revision,
          label: { zh: 'Agent 提议的 A 作息', en: 'Agent-proposed A routine' },
        }));
        seen.add('A');
      } else if (type === 'persona.preference' && !seen.has('I')) {
        const snapshot = await readPersonaSnapshot();
        if (!snapshot.ok) return fail(snapshot.code);
        const value = text(raw.text, 2000);
        if (!value) return fail('persona-preference-text-required');
        items.push(makeItem({
          module: 'I', action: 'persona.preference-add',
          target: { text: value, scope: raw.scope === 'work' ? 'work' : 'global' }, baseRevision: snapshot.revision,
          label: { zh: 'Agent 提议的表达偏好', en: 'Agent-proposed expression preference' },
        }));
        seen.add('I');
      } else if (seen.has(type === 'routine.update' ? 'A' : 'I')) {
        return fail('duplicate-module-proposal');
      } else {
        return fail('unsupported-agent-item');
      }
    }
    if (items.length === 0) return fail('agent-proposal-items-required');
    const rationale = text(input.rationale, 2000);
    const agentPreference = text(input.agentPreference, 2000);
    if (!rationale && !agentPreference) return fail('agent-preference-or-rationale-required');
    const alternatives = Array.isArray(input.alternatives)
      ? input.alternatives.slice(0, 3).map((entry) => text(entry, 1000)).filter(Boolean) : [];
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = makePlan(draft, {
        kind: 'agent-proposal', origin: 'agent-tool', scope: checkedScope, status: 'pending-owner', expiresAtMs: null,
        title: text(input.title, 160) || { zh: 'Agent 的待确认提案', en: 'Agent proposal awaiting confirmation' },
        summary: rationale || agentPreference,
        items, agentPreference: agentPreference || null, alternatives,
        retained: [], unauthorized: wishUnauthorizedSummary(), blocked: [],
      });
      trimPlans(draft);
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return {
        ok: true, plan: planView(plan), ownerActionRequired: true, authorized: false, applied: false,
        agentCannotConfirm: true,
      };
    });
  }

  async function agentWithdraw(planId, scopeInput) {
    const checkedScope = cleanScope(scopeInput);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const plan = findPlan(draft, planId);
      if (!plan) return fail('plan-not-found');
      if (!sameScope(plan, checkedScope)) return fail('plan-scope-changed');
      if (plan.origin !== 'agent-tool') return fail('not-your-proposal');
      if (plan.status !== 'pending-owner') return fail('plan-not-available', { status: plan.status });
      plan.status = 'withdrawn';
      plan.reason = 'agent-withdrew';
      plan.updatedAt = iso(now());
      await commit(draft);
      return { ok: true, withdrawn: true, applied: false, plan: planView(plan) };
    });
  }

  function feedbackRuleKey(target) {
    return `${target.type}:${target.id}`;
  }

  function mutedFeedback(draft, scope, ruleKey) {
    return draft.feedback.muted.some((entry) => entry.workspaceId === scope.workspaceId && entry.ruleKey === ruleKey);
  }

  async function feedbackCandidates(scopeInput, input = {}) {
    const checkedScope = cleanScope(scopeInput);
    if (!checkedScope) return fail('integration-scope-required');
    if (isExitActive()) return fail('exit-active');
    const candidates = [];
    const diagnostics = [];
    if (gProactive && typeof gProactive.view === 'function') {
      try {
        const g = await gProactive.view(checkedScope);
        if (!g?.ok) diagnostics.push(`g:${g?.code ?? 'read-failed'}`);
        else {
          for (const reminder of g.reminders ?? []) {
            if (!['stored-local', 'channel-accepted', 'delivered'].includes(reminder.status)) continue;
            const label = text(reminder.title, 160) || { zh: 'G 本地提醒', en: 'G local reminder' };
            candidates.push({
              id: `g-reminder:${reminder.id}`, objectId: reminder.id, type: 'g-reminder', module: 'G',
              ruleKey: `g-reminder:${reminder.id}`, label, detail: text(reminder.summary, 400),
              action: 'dismiss-reminder', actionLabel: { zh: '只撤下这一条提醒', en: 'Dismiss only this reminder' },
            });
          }
        }
      } catch { diagnostics.push('g:read-failed'); }
    }
    const [heartbeatView, autonomyView, lifeView] = await Promise.all([
      readHeartbeatView(),
      autonomy && typeof autonomy.viewState === 'function'
        ? Promise.resolve(autonomy.viewState()).catch(() => fail('autonomy-unavailable')) : Promise.resolve(fail('autonomy-unavailable')),
      life && typeof life.viewState === 'function'
        ? Promise.resolve(life.viewState(checkedScope)).catch(() => fail('life-unavailable')) : Promise.resolve(fail('life-unavailable')),
    ]);
    if (heartbeatView?.ok !== false && heartbeatView?.phase === 'active') {
      candidates.push({
        id: 'heartbeat:current', objectId: 'current', type: 'heartbeat', module: 'A',
        ruleKey: 'heartbeat:current', label: { zh: 'A 内部心跳（当前运行）', en: 'A internal heartbeat (currently active)' },
        detail: 'phase=active', action: 'pause-heartbeat', actionLabel: { zh: '只暂停 A 心跳', en: 'Pause A heartbeat only' },
      });
    }
    if (autonomyView?.ok !== false && ['active', 'resting'].includes(autonomyView?.phase)) {
      candidates.push({
        id: 'autonomy:current', objectId: 'current', type: 'autonomy', module: 'F-autonomy',
        ruleKey: 'autonomy:current', label: { zh: '自主行为（当前已授权）', en: 'Autonomous behaviour (currently authorized)' },
        detail: `phase=${autonomyView.phase}`, action: 'pause-autonomy', actionLabel: { zh: '只暂停自主行为', en: 'Pause autonomous behaviour only' },
      });
    }
    if (lifeView?.ok && ['active', 'resting'].includes(lifeView.phase)) {
      candidates.push({
        id: 'life:current', objectId: 'current', type: 'life', module: 'life',
        ruleKey: 'life:current', label: { zh: '自主生活（当前已授权）', en: 'Autonomous life (currently authorized)' },
        detail: `phase=${lifeView.phase}`, action: 'pause-life', actionLabel: { zh: '只暂停自主生活', en: 'Pause autonomous life only' },
      });
    }
    const loaded = await loadState();
    if (loaded.ok) {
      const plans = loaded.state.plans
        .filter((plan) => plan.workspaceId === checkedScope.workspaceId
          && ['applied', 'partial', 'partially-undone'].includes(plan.status))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 3);
      for (const plan of plans) {
        candidates.push({
          id: `wish:${plan.id}`, objectId: plan.id, type: 'wish', module: 'plan',
          ruleKey: `wish:${plan.id}`, label: plan.title || { zh: '最近许愿', en: 'Recent wish' },
          detail: clone(plan.summary ?? ''), action: 'undo-preview', actionLabel: { zh: '查看这次许愿的分项回退预览', en: 'Preview itemised undo for this wish' },
        });
      }
    } else diagnostics.push(`integration:${loaded.code}`);
    const phrase = text(input.text, 2000);
    const selectedId = text(input.selectedObjectId, 240) || null;
    let filtered = candidates;
    if (!selectedId && phrase) {
      const typeFilters = [];
      if (/提醒|消息|通知|reminder|message/i.test(phrase)) typeFilters.push('g-reminder');
      if (/许愿|刚才改|刚刚改|wish/i.test(phrase)) typeFilters.push('wish');
      if (/心跳|heartbeat/i.test(phrase)) typeFilters.push('heartbeat');
      if (/自主生活|生活|life/i.test(phrase)) typeFilters.push('life');
      if (/自主|自动行为|autonom/i.test(phrase)) typeFilters.push('autonomy');
      if (typeFilters.length > 0) filtered = candidates.filter((candidate) => typeFilters.includes(candidate.type));
    }
    if (selectedId) {
      const selected = candidates.find((candidate) => candidate.id === selectedId);
      if (!selected) return { ok: true, candidates: [], needsSelection: false, selected: null, reason: 'target-not-found', diagnostics };
      return { ok: true, candidates: [selected], needsSelection: false, selected, diagnostics };
    }
    const selected = filtered.length === 1 ? filtered[0] : null;
    return {
      ok: true, candidates: filtered, needsSelection: filtered.length > 1, selected, diagnostics,
      ...(filtered.length === 0 ? { reason: candidates.length === 0 ? 'no-current-behaviour' : 'no-matching-target' } : {}),
      message: filtered.length === 0
        ? { zh: '没有找到可定位的当前行为或最近操作，因此没有关闭任何模块。', en: 'No matching current behaviour or recent operation was found, so no module was disabled.' }
        : filtered.length > 1
          ? { zh: '找到多个可能对象，请只选一个；不会一口气关闭所有模块。', en: 'Several possible targets were found; choose one. Nothing is disabled wholesale.' }
          : { zh: '只定位到一个对象，仍需你确认只处理这一项。', en: 'One target was located and still needs confirmation to act on that item only.' },
    };
  }

  async function feedbackAct({ scope, candidateId, confirm } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    const located = await feedbackCandidates(checkedScope, { selectedObjectId: candidateId });
    if (!located.ok) return located;
    const candidate = located.selected;
    if (!candidate) return fail('target-not-found');
    if (candidate.action === 'undo-preview') {
      return { ok: true, requiresUndoPreview: true, action: 'undo-preview', planId: candidate.objectId, changedModules: [], message: { zh: '请先查看分项回退影响并再次确认。', en: 'Preview itemised undo impact and confirm again.' } };
    }
    if (isExitActive()) return fail('exit-active');
    let result = null;
    try {
      if (candidate.action === 'dismiss-reminder') result = await gProactive.dismissReminder(checkedScope, { reminderId: candidate.objectId, confirm: true });
      else if (candidate.action === 'pause-heartbeat') result = await heartbeat.pause({ confirmation: heartConfirmation() });
      else if (candidate.action === 'pause-autonomy') result = await autonomy.pause({ confirm: true });
      else if (candidate.action === 'pause-life') result = await life.pause(checkedScope, { confirm: true });
    } catch { result = fail('action-failed'); }
    if (!result?.ok) return { ...(result ?? fail('action-failed')), candidateId: candidate.id, changedModules: [] };
    return { ok: true, candidateId: candidate.id, action: candidate.action, changedModules: [candidate.module], targetOnly: true, result };
  }

  function feedbackLabel(target, language) {
    if (typeof target?.label === 'string') return target.label;
    const label = target?.label && typeof target.label === 'object' ? target.label : null;
    return (language === 'en' ? label?.en : label?.zh) || label?.en || label?.zh || target?.id || '';
  }

  function feedbackExplanation(scope, ruleKey, events, target) {
    const labelZh = feedbackLabel(target, 'zh');
    const labelEn = feedbackLabel(target, 'en');
    return {
      zh: `你在最近 7 天内已对「${labelZh}」明确表达 ${events.length} 次不满。这里的建议只基于这些主动反馈：可以考虑暂停或调低这一项的频率，由你在对应面板决定；没有自动改配置、授权或数据。`,
      en: `You explicitly expressed dissatisfaction with “${labelEn}” ${events.length} times in the last 7 days. This suggestion is based only on those direct reports: consider pausing or lowering that item’s frequency yourself in its panel. No configuration, grant or data was changed automatically.`,
    };
  }

  async function feedbackRecord({ scope, targetId, reason, explicit } = {}) {
    if (explicit !== true) return fail('explicit-user-feedback-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    if (isExitActive()) return fail('exit-active');
    const located = await feedbackCandidates(checkedScope, { selectedObjectId: targetId });
    if (!located.ok) return located;
    const target = located.selected;
    if (!target) return fail('target-not-found');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const atMs = now();
      const event = {
        id: `fbe_${randomUUID()}`, workspaceId: checkedScope.workspaceId, sessionId: checkedScope.sessionId,
        contextAudience: checkedScope.contextAudience, targetId: target.id, targetType: target.type,
        module: target.module, label: target.label, ruleKey: target.ruleKey,
        reason: text(reason, 500) || null, atUtcMs: atMs,
      };
      draft.feedback.events.push(event);
      draft.feedback.events = draft.feedback.events.slice(-100);
      const recent = draft.feedback.events.filter((entry) => entry.workspaceId === checkedScope.workspaceId
        && entry.ruleKey === target.ruleKey && atMs - entry.atUtcMs <= INTEGRATION_FEEDBACK_WINDOW_MS);
      let suggestion = null;
      let suppressed = null;
      const muted = mutedFeedback(draft, checkedScope, target.ruleKey);
      const existing = draft.feedback.suggestions.find((item) => item.workspaceId === checkedScope.workspaceId
        && item.ruleKey === target.ruleKey && ['delivered', 'gated', 'ignored'].includes(item.status)
        && atMs - Date.parse(item.createdAt) <= INTEGRATION_FEEDBACK_WINDOW_MS);
      if (muted) suppressed = 'muted-by-owner';
      else if (existing) suppressed = `existing-suggestion-${existing.status}`;
      else if (recent.length < INTEGRATION_FEEDBACK_THRESHOLD) suppressed = 'below-threshold';
      else {
        suggestion = {
          id: `fbs_${randomUUID()}`, workspaceId: checkedScope.workspaceId, sessionId: checkedScope.sessionId,
          contextAudience: checkedScope.contextAudience, targetId: target.id, targetType: target.type,
          module: target.module, label: target.label, ruleKey: target.ruleKey,
          reason: event.reason, count: recent.length, createdAt: iso(atMs), updatedAt: iso(atMs),
          status: 'created', reminderId: null, gDecision: null, visibleProactively: false,
          explanation: feedbackExplanation(checkedScope, target.ruleKey, recent, target),
          actionHint: target.actionLabel, configChanged: false, explicitOnly: true,
        };
        if (gProactive && typeof gProactive.submitLocalAdvice === 'function') {
          let gResult = null;
          try {
            gResult = await gProactive.submitLocalAdvice(checkedScope, {
              id: `gfb_${suggestion.id}`, eventId: `feedback:${suggestion.id}`, kind: 'feedback-suggestion',
              title: `反馈建议：${feedbackLabel(target, 'zh')}`, summary: event.reason || '你多次明确表达不满；是否调整由你决定。',
              createdAtUtcMs: atMs, dueAtUtcMs: atMs,
              expiresAtUtcMs: atMs + INTEGRATION_FEEDBACK_WINDOW_MS,
            });
          } catch { gResult = fail('g-delivery-failed'); }
          suggestion.gDecision = gResult?.ok ? (gResult.decision ?? null) : { ok: false, code: gResult?.code ?? 'g-delivery-failed' };
          if (gResult?.ok && gResult.delivered === true) {
            suggestion.status = 'delivered';
            suggestion.reminderId = gResult.reminderId ?? null;
            suggestion.visibleProactively = true;
          } else {
            suggestion.status = 'gated';
            suggestion.gateReason = gResult?.reason ?? gResult?.code ?? 'not-delivered';
          }
        } else {
          suggestion.status = 'gated';
          suggestion.gateReason = 'g-service-unavailable';
        }
        draft.feedback.suggestions.push(suggestion);
        draft.feedback.suggestions = draft.feedback.suggestions.slice(-50);
      }
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return {
        ok: true, recorded: true, eventId: event.id, count: recent.length, threshold: INTEGRATION_FEEDBACK_THRESHOLD,
        suggestion: suggestion ? clone(suggestion) : null, suppressed,
        configChanged: false, onlyExplicitFeedbackUsed: true,
      };
    });
  }

  async function feedbackIgnore({ scope, suggestionId, confirm } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    return await feedbackResolve({ scope, suggestionId, action: 'ignore' });
  }

  async function feedbackMute({ scope, suggestionId, confirm } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    return await feedbackResolve({ scope, suggestionId, action: 'mute' });
  }

  async function feedbackResolve({ scope, suggestionId, action } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      const suggestion = draft.feedback.suggestions.find((item) => item.id === suggestionId
        && item.workspaceId === checkedScope.workspaceId);
      if (!suggestion) return fail('feedback-suggestion-not-found');
      if (suggestion.status === 'muted') return { ok: true, changed: false, suggestion: clone(suggestion) };
      const previous = suggestion.status;
      suggestion.status = action === 'mute' ? 'muted' : 'ignored';
      suggestion.updatedAt = iso(now());
      suggestion.visibleProactively = false;
      if (action === 'mute') {
        const key = mutedFeedback(draft, checkedScope, suggestion.ruleKey);
        if (!key) draft.feedback.muted.push({ workspaceId: checkedScope.workspaceId, ruleKey: suggestion.ruleKey, mutedAt: iso(now()) });
      }
      if (suggestion.reminderId && gProactive && !isExitActive()) {
        try {
          await gProactive.dismissReminder(checkedScope, { reminderId: suggestion.reminderId, confirm: true });
          suggestion.reminderDismissed = true;
        } catch { suggestion.reminderDismissed = false; }
      }
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return { ok: true, changed: true, previousStatus: previous, suggestion: clone(suggestion), configChanged: false, mutedRuleKey: action === 'mute' ? suggestion.ruleKey : null };
    });
  }

  async function feedbackList(scopeInput) {
    const checkedScope = cleanScope(scopeInput);
    if (!checkedScope) return fail('integration-scope-required');
    const loaded = await loadState();
    if (!loaded.ok) return loaded;
    const suggestions = loaded.state.feedback.suggestions
      .filter((item) => item.workspaceId === checkedScope.workspaceId
        && item.sessionId === checkedScope.sessionId
        && (item.contextAudience ?? 'owner') === checkedScope.contextAudience)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { ok: true, suggestions: clone(suggestions), onlyExplicitFeedback: true, configChanged: false };
  }

  async function moduleHealth(scopeInput) {
    const scope = cleanScope(scopeInput);
    const health = [];
    const push = (entry) => health.push(entry);
    if (routine) {
      try {
        const view = await routine.viewState();
        push({
          id: 'routine', module: 'A', ok: ['valid', 'missing'].includes(view?.status),
          status: view?.status ?? 'unknown', code: ['valid', 'missing'].includes(view?.status) ? null : `routine-${view?.status ?? 'unknown'}`,
          summary: view?.status === 'valid'
            ? { sleepAt: view.config?.sleepAt ?? null, wakeAt: view.config?.wakeAt ?? null, timeZone: view.config?.timeZone ?? null, revision: view.config?.revision ?? null }
            : { configured: false },
        });
      } catch { push({ id: 'routine', module: 'A', ok: false, status: 'unreadable', code: 'routine-unavailable' }); }
    } else push({ id: 'routine', module: 'A', ok: false, status: 'unavailable', code: 'routine-service-unavailable' });
    if (heartbeat) {
      try {
        const view = await heartbeat.viewState();
        push({
          id: 'heartbeat', module: 'A', ok: view?.ok !== false, status: view?.phase ?? 'unknown',
          code: view?.ok === false ? (view.code ?? 'heartbeat-unavailable') : null,
          summary: { phase: view?.phase ?? 'unknown', reason: view?.reason ?? null, authorization: view?.authorization?.status ?? null },
        });
      } catch { push({ id: 'heartbeat', module: 'A', ok: false, status: 'unreadable', code: 'heartbeat-unavailable' }); }
    } else push({ id: 'heartbeat', module: 'A', ok: false, status: 'unavailable', code: 'heartbeat-service-unavailable' });
    if (persona) {
      try {
        const view = await persona.view();
        push({
          id: 'persona', module: 'I', ok: view?.ok === true,
          status: view?.ok ? ((view.hasContent === true || Boolean(String(view.effectivePrompt ?? '').trim())) ? 'ready' : 'empty') : 'unreadable',
          code: view?.ok ? null : (view?.code ?? 'persona-unavailable'),
          summary: view?.ok ? { revision: view.revision ?? null, sourceCount: view.sources?.length ?? 0, preferenceCount: view.preferences?.length ?? 0,
            lockedSourceCount: (view.sources ?? []).filter((source) => source.locked).length } : null,
        });
      } catch { push({ id: 'persona', module: 'I', ok: false, status: 'unreadable', code: 'persona-unavailable' }); }
    } else push({ id: 'persona', module: 'I', ok: false, status: 'unavailable', code: 'persona-service-unavailable' });
    if (scope) {
      if (fDiary) {
        try {
          const view = await fDiary.summary({ ...scope, contextAudience: scope.contextAudience });
          push({ id: 'f-diary', module: 'F', ok: view?.ok === true, status: view?.ok ? 'ready' : 'unreadable', code: view?.ok ? null : (view?.code ?? 'diary-unavailable'), summary: view?.ok ? { count: view.count ?? 0, dueReviewCount: view.dueReviewCount ?? 0 } : null });
        } catch { push({ id: 'f-diary', module: 'F', ok: false, status: 'unreadable', code: 'diary-unavailable' }); }
      } else push({ id: 'f-diary', module: 'F', ok: false, status: 'unavailable', code: 'diary-service-unavailable' });
      if (hMemory) {
        try {
          const view = await hMemory.view({ workspaceId: scope.workspaceId });
          push({ id: 'h-memory', module: 'H', ok: view?.ok === true, status: view?.ok ? 'ready' : 'unreadable', code: view?.ok ? null : (view?.code ?? 'h-unavailable'), summary: view?.ok ? { summary: clone(view.summary ?? null), autoInject: view.autoInject === true } : null });
        } catch { push({ id: 'h-memory', module: 'H', ok: false, status: 'unreadable', code: 'h-unavailable' }); }
      } else push({ id: 'h-memory', module: 'H', ok: false, status: 'unavailable', code: 'h-service-unavailable' });
      if (gProactive) {
        try {
          const view = await gProactive.view(scope);
          push({ id: 'g-proactive', module: 'G', ok: view?.ok === true, status: view?.ok ? (view.phase ?? 'unknown') : 'unreadable', code: view?.ok ? null : (view?.code ?? 'g-unavailable'),
            summary: view?.ok ? { phase: view.phase, reminderCount: view.reminders?.length ?? 0, pendingCount: view.pendingCount ?? 0, authorization: view.authorization?.status ?? null } : null });
        } catch { push({ id: 'g-proactive', module: 'G', ok: false, status: 'unreadable', code: 'g-unavailable' }); }
      } else push({ id: 'g-proactive', module: 'G', ok: false, status: 'unavailable', code: 'g-service-unavailable' });
      if (life) {
        try {
          const view = await life.viewState(scope);
          push({ id: 'life', module: 'life', ok: view?.ok === true, status: view?.ok ? (view.phase ?? 'unknown') : 'unreadable', code: view?.ok ? null : (view?.code ?? 'life-unavailable'),
            summary: view?.ok ? { phase: view.phase, configured: view.configured === true, authorization: view.authorization?.status ?? null, pendingShareCount: view.pendingShares?.length ?? 0, draftCount: view.drafts?.length ?? 0 } : null });
        } catch { push({ id: 'life', module: 'life', ok: false, status: 'unreadable', code: 'life-unavailable' }); }
      } else push({ id: 'life', module: 'life', ok: false, status: 'unavailable', code: 'life-service-unavailable' });
      if (jKnowledge) {
        try {
          const view = await jKnowledge.view({ ...scope, purpose: 'owner' });
          push({ id: 'j-knowledge', module: 'J', ok: view?.ok === true, status: view?.ok ? 'ready' : 'unreadable', code: view?.ok ? null : (view?.code ?? 'j-unavailable'), summary: view?.ok ? { summary: clone(view.summary ?? null) } : null });
        } catch { push({ id: 'j-knowledge', module: 'J', ok: false, status: 'unreadable', code: 'j-unavailable' }); }
      } else push({ id: 'j-knowledge', module: 'J', ok: false, status: 'unavailable', code: 'j-service-unavailable' });
      if (continuity) {
        try {
          const summary = await continuity.summary({ workspaceId: scope.workspaceId });
          push({ id: 'continuity', module: 'continuity', ok: summary?.ok !== false, status: summary?.ok === false ? 'unreadable' : 'ready', code: summary?.ok === false ? (summary.code ?? 'continuity-unavailable') : null, summary: summary?.ok === false ? null : clone(summary) });
        } catch { push({ id: 'continuity', module: 'continuity', ok: false, status: 'unreadable', code: 'continuity-unavailable' }); }
      } else push({ id: 'continuity', module: 'continuity', ok: false, status: 'unavailable', code: 'continuity-service-unavailable' });
    }
    if (autonomy) {
      try {
        const view = autonomy.viewState();
        push({ id: 'autonomy', module: 'autonomy', ok: view?.ok !== false, status: view?.ok === false ? 'unreadable' : view?.phase ?? 'unknown', code: view?.ok === false ? (view.code ?? 'autonomy-unavailable') : null,
          summary: view?.ok === false ? null : { phase: view.phase, authorization: view.authorization?.status ?? null, timerArmed: view.timerArmed === true } });
      } catch { push({ id: 'autonomy', module: 'autonomy', ok: false, status: 'unreadable', code: 'autonomy-unavailable' }); }
    } else push({ id: 'autonomy', module: 'autonomy', ok: false, status: 'unavailable', code: 'autonomy-service-unavailable' });
    if (scope && cMood && cMoodWorkspaces) {
      try {
        const workspace = await cMoodWorkspaces.getById(scope.workspaceId);
        const view = workspace ? await cMood.view(workspace) : fail('workspace-unavailable');
        push({ id: 'c-mood', module: 'C', ok: view?.ok === true, status: view?.ok ? 'ready' : 'unreadable', code: view?.ok ? null : (view?.code ?? 'mood-unavailable'),
          summary: view?.ok ? { userStatus: view.user?.status ?? 'unknown', agentStatus: view.agent?.status ?? 'unknown' } : null });
      } catch { push({ id: 'c-mood', module: 'C', ok: false, status: 'unreadable', code: 'mood-unavailable' }); }
    }
    return health;
  }

  function catalogWithHealth(health) {
    const byId = new Map(health.map((entry) => [entry.id, entry]));
    const moduleCard = {
      routine: 'routine', persona: 'persona', mood: 'c-mood', diary: 'f-diary', memory: 'h-memory',
      knowledge: 'j-knowledge', heartbeat: 'heartbeat', proactive: 'g-proactive', autonomy: 'autonomy', life: 'life',
    };
    return capabilityCatalogView().map((capability) => {
      const card = byId.get(moduleCard[capability.id]);
      let blockedReason = null;
      if (card && card.ok === false) blockedReason = `module-read-failed:${card.code ?? card.id}`;
      for (const dependency of capability.requires) {
        const depCard = byId.get(moduleCard[dependency]);
        if (depCard && depCard.ok === false) blockedReason = `dependency-unavailable:${dependency}`;
      }
      if (capability.delivery === 'enable-on-demand' && capability.module === 'A' && byId.get('routine')?.ok === false) {
        blockedReason = 'dependency-unavailable:routine';
      }
      if (capability.id === 'life' && byId.get('heartbeat')?.ok === false) blockedReason = 'dependency-unavailable:heartbeat';
      return {
        ...capability,
        available: !blockedReason,
        blockedReason,
        paused: Boolean(blockedReason),
        requiredService: moduleCard[capability.id] ?? null,
      };
    });
  }

  async function view(scopeInput = null) {
    const loaded = await loadState();
    if (!loaded.ok) return loaded;
    const state = loaded.state;
    const scope = cleanScope(scopeInput);
    const health = scope ? await moduleHealth(scope) : [];
    const onboarding = scope ? onboardingFor(state, scope) : {
      status: 'unavailable', preset: null, capabilityIds: [], skippedAt: null, completedAt: null, reopenedAt: null, reopenCount: 0,
    };
    const plans = scope ? state.plans.filter((plan) => sameScope(plan, scope))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(planView) : [];
    const suggestions = scope ? state.feedback.suggestions
      .filter((item) => sameScope(item, scope))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(clone) : [];
    const exitSummary = {
      status: state.exit.status, active: state.exit.status !== 'active',
      startedAt: state.exit.startedAt ?? null, completedAt: state.exit.completedAt ?? null,
      results: clone(state.exit.results ?? []), verification: clone(state.exit.verification ?? []), retryable: state.exit.retryable === true,
    };
    return {
      ok: true, revision: state.revision, scope,
      onboarding,
      presets: INTEGRATION_PRESETS.map((preset) => clone(preset)),
      catalog: catalogWithHealth(health),
      scenarios: scenarioView(),
      install: clone(OFFICIAL_INSTALL_STEPS),
      phrases: [...INTEGRATION_PHRASE_EXAMPLES],
      adoption: adoptionManifestView(),
      health,
      plans,
      agentProposals: plans.filter((plan) => plan.origin === 'agent-tool' && plan.status === 'pending-owner'),
      feedback: {
        suggestions, onlyExplicitFeedback: true, threshold: INTEGRATION_FEEDBACK_THRESHOLD,
        windowDays: 7, configChanged: false,
      },
      exit: exitSummary,
      modes: {
        options: ['normal', 'advanced'],
        default: 'normal',
        changesBehaviour: false,
        normal: { zh: '显示场景、现状和操作。', en: 'Shows scenarios, current state and actions.' },
        advanced: { zh: '按需展开来源、授权、版本、依赖和详细参数，不改变业务行为。', en: 'Expands sources, grants, versions, dependencies and detailed parameters without changing behaviour.' },
      },
      noAutomaticDisableOrDelete: true,
      unaddedCardsRemainSilent: true,
    };
  }

  function exitRetainedSummary() {
    return [
      { id: 'routine', label: { zh: 'A 作息与撤销历史', en: 'A routine and undo history' }, policy: 'retained' },
      { id: 'persona', label: { zh: 'I 人设、表达偏好与版本历史', en: 'I persona, expression preferences and version history' }, policy: 'retained' },
      { id: 'diary-memory-knowledge', label: { zh: 'F 日记、H 记忆、J 资料与学习笔记', en: 'F diary, H memories, J material and learning notes' }, policy: 'retained' },
      { id: 'continuity-life', label: { zh: '个体连续性、独立经历与自主生活历史', en: 'Individual continuity, independent experiences and life history' }, policy: 'retained' },
      { id: 'integration', label: { zh: '引导方案与退出记录', en: 'Guide plans and exit receipts' }, policy: 'retained' },
    ];
  }

  function originalScopeOf(plan) {
    return {
      workspaceId: plan.workspaceId,
      sessionId: plan.sessionId,
      contextAudience: plan.contextAudience ?? 'owner',
    };
  }

  async function adoptionRecoveryRecords(state, scope) {
    const records = [];
    const plans = state.plans
      .filter((plan) => hasAdoptionRecovery(plan) && sameWorkspaceAudience(plan, scope))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    for (const plan of plans) {
      const items = [];
      for (const item of plan.items.filter((entry) => entry.status === 'success')) {
        const checked = await inspectUndo(item);
        items.push({
          itemId: item.id, action: item.action, status: checked.status,
          reason: checked.reason ?? null, preview: checked.preview ?? null,
        });
      }
      if (items.length === 0) continue;
      records.push({
        planId: plan.id, title: plan.title, ownership: 'workspace',
        originalScope: originalScopeOf(plan), recoveryScope: 'current-workspace',
        items,
      });
    }
    return records;
  }

  // The token carries only the digest of the effective recovery impact and
  // the preview expiry. Apply recomputes the digest from live services, so a
  // later adoption, a conflicting edit, or a different restore choice cannot
  // reuse an older confirmation. Stop activities are deliberately not bound:
  // they are always evaluated live and may execute immediately.
  function adoptionRecoveryDigest(records, restoreConfig) {
    return sha(JSON.stringify({
      version: 1,
      restoreConfig: restoreConfig === true,
      records: records.map((record) => ({
        planId: record.planId,
        ownership: record.ownership,
        originalScope: record.originalScope,
        items: record.items.map((item) => ({
          itemId: item.itemId, action: item.action, status: item.status,
          reason: item.reason ?? null, preview: item.preview ?? null,
        })),
      })),
    }));
  }

  function issueExitPreviewToken(records, restoreConfig) {
    if (restoreConfig !== true) return { previewToken: null, previewExpiresAt: null, previewExpiresAtMs: null };
    const expiresAtMs = now() + INTEGRATION_EXIT_PREVIEW_TTL_MS;
    return {
      previewToken: `${adoptionRecoveryDigest(records, restoreConfig)}.${expiresAtMs}`,
      previewExpiresAt: iso(expiresAtMs),
      previewExpiresAtMs: expiresAtMs,
    };
  }

  function verifyExitPreviewToken(token, records) {
    if (typeof token !== 'string' || !token) return { ok: false, code: 'exit-preview-required' };
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return { ok: false, code: 'exit-preview-stale' };
    const digest = token.slice(0, dot);
    const expiresAtMs = Number(token.slice(dot + 1));
    if (!Number.isSafeInteger(expiresAtMs)) return { ok: false, code: 'exit-preview-stale' };
    if (now() > expiresAtMs) return { ok: false, code: 'exit-preview-expired' };
    if (digest !== adoptionRecoveryDigest(records, true)) return { ok: false, code: 'exit-preview-stale' };
    return { ok: true, code: null };
  }

  function adoptionRecoveryPending(draft, records, status) {
    const pending = [];
    for (const record of records) {
      const plan = findPlan(draft, record.planId);
      if (!plan) continue;
      for (const item of plan.items.filter((entry) => entry.status === 'success')) {
        pending.push({
          type: 'adoption-recovery', id: item.id, planId: plan.id, status,
          label: item.label, originalScope: clone(record.originalScope),
          recoveryEntry: {
            surface: 'plan-history', planId: plan.id, scope: clone(record.originalScope),
          },
        });
      }
    }
    return pending;
  }

  async function exitUnfinished(scope, health, state) {
    const unfinished = [];
    for (const plan of state.plans.filter((item) => sameScope(item, scope))) {
      if (['previewed', 'pending-owner', 'partial', 'failed', 'needs-review', 'executing'].includes(plan.status)) {
        unfinished.push({ type: 'plan', id: plan.id, status: plan.status, label: plan.title });
      }
    }
    for (const suggestion of state.feedback.suggestions.filter((item) => sameScope(item, scope))) {
      if (['delivered', 'gated', 'created'].includes(suggestion.status)) {
        unfinished.push({ type: 'feedback-suggestion', id: suggestion.id, status: suggestion.status, label: suggestion.label });
      }
    }
    for (const card of health) {
      if (card.id === 'g-proactive' && (card.summary?.pendingCount ?? 0) > 0) {
        unfinished.push({ type: 'g-pending', count: card.summary.pendingCount });
      }
      if (card.id === 'life') {
        if ((card.summary?.pendingShareCount ?? 0) > 0) unfinished.push({ type: 'life-pending-shares', count: card.summary.pendingShareCount });
        if ((card.summary?.draftCount ?? 0) > 0) unfinished.push({ type: 'life-drafts', count: card.summary.draftCount });
      }
    }
    return unfinished;
  }

  async function exitPreview({ scope, restoreConfig = true } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    const loaded = await loadState();
    if (!loaded.ok) return loaded;
    const health = await moduleHealth(checkedScope);
    const actions = [
      { id: 'suppress-prompt', module: 'I', action: 'disable-future-injection', description: 'Stop future Soulheart prompt injection without deleting I.' },
    ];
    const heartbeatCard = health.find((item) => item.id === 'heartbeat');
    if (heartbeatCard?.ok && heartbeatCard.summary?.phase !== 'off') {
      actions.push({ id: 'stop-heartbeat', module: 'A', action: 'cancel-authorization', description: 'Revoke A heartbeat authorization and clear its timer.' });
    }
    const autonomyCard = health.find((item) => item.id === 'autonomy');
    if (autonomyCard?.ok && autonomyCard.summary?.authorization !== 'off') {
      actions.push({ id: 'stop-autonomy', module: 'F-autonomy', action: 'cancel-authorization', description: 'Revoke autonomous behaviour authorization.' });
    }
    const gCard = health.find((item) => item.id === 'g-proactive');
    if (gCard?.ok && ['active', 'paused', 'stopped', 'stop-pending'].includes(gCard.summary?.phase)) {
      actions.push({ id: 'stop-g', module: 'G', action: 'stop', description: 'Stop G reminders and invalidate pending reminders.' });
    }
    const lifeCard = health.find((item) => item.id === 'life');
    if (lifeCard?.ok && ['active', 'paused'].includes(lifeCard.summary?.phase)) {
      actions.push({ id: 'stop-life', module: 'life', action: 'cancel', description: 'Disable autonomous life and withdraw its shares.' });
    }
    const restorablePlans = restoreConfig ? await adoptionRecoveryRecords(loaded.state, checkedScope) : [];
    const preview = issueExitPreviewToken(restorablePlans, restoreConfig);
    return {
      ok: true, previewOnly: true, status: loaded.state.exit.status,
      actions, restoreConfig: restoreConfig === true, restorablePlans,
      previewToken: preview.previewToken,
      previewExpiresAt: preview.previewExpiresAt,
      previewExpiresAtMs: preview.previewExpiresAtMs,
      previewImpact: {
        restorablePlanCount: restorablePlans.length,
        restorableItemCount: restorablePlans.reduce((count, plan) => count + plan.items.length, 0),
        recoveryOwnership: 'workspace',
        staleConfirmationRestoresNothing: true,
        stopActionsAlwaysEvaluatedLive: true,
      },
      retained: exitRetainedSummary(),
      unfinished: await exitUnfinished(checkedScope, health, loaded.state),
      exportAvailable: true,
      officialUninstall: {
        command: OFFICIAL_INSTALL_STEPS.uninstallCommand,
        note: {
          zh: '实际卸载必须由 DSH 宿主执行。插件只能停止自身注入与活动并核对，不能把隐藏卡片当作退出。',
          en: 'Uninstall is performed by the DSH Host. The plugin can only stop its own injection and activities and verify that; hiding cards is not exit.',
        },
      },
      noDataDeletion: true,
      noDelegationToAgent: true,
      requiresConfirmation: true,
    };
  }

  async function collectExport(scope) {
    const errors = [];
    const result = {};
    const collect = async (id, work, prepare = (value) => value) => {
      try {
        const value = await work();
        if (value?.ok === false) { errors.push({ id, code: value.code ?? 'export-failed' }); return; }
        result[id] = prepare(value);
      } catch { errors.push({ id, code: 'export-failed' }); }
    };
    await collect('integration', async () => {
      const loaded = await loadState();
      return loaded.ok ? { ok: true, onboarding: loaded.state.onboarding.byWorkspace[scope.workspaceId] ?? null,
        plans: loaded.state.plans.filter((item) => sameScope(item, scope)),
        feedback: {
          suggestions: loaded.state.feedback.suggestions.filter((item) => sameScope(item, scope)),
          muted: loaded.state.feedback.muted.filter((item) => item.workspaceId === scope.workspaceId),
        },
        exit: loaded.state.exit } : loaded;
    });
    if (routine) await collect('routine', () => routine.viewState());
    else errors.push({ id: 'routine', code: 'service-unavailable' });
    if (heartbeat) await collect('heartbeat', () => heartbeat.viewState());
    if (persona) await collect('persona', () => persona.exportRedacted(), (value) => value.document ?? value);
    if (fDiary) await collect('fDiary', () => fDiary.exportDiary({ ...scope, format: 'json' }), (value) => {
      try { return JSON.parse(value.content); } catch { return { content: value.content, count: value.count ?? null }; }
    });
    if (hMemory) await collect('hMemory', () => hMemory.exportScope({ workspaceId: scope.workspaceId }));
    if (gProactive) await collect('gProactive', () => gProactive.view(scope));
    if (autonomy) await collect('autonomy', () => autonomy.viewState());
    if (life) await collect('life', () => life.viewState(scope));
    if (jKnowledge) await collect('jKnowledge', () => jKnowledge.exportData({ ...scope, purpose: 'owner' }));
    if (continuity) await collect('continuity', () => continuity.exportProfile({ workspaceId: scope.workspaceId, contextAudience: scope.contextAudience }));
    if (cMood && cMoodWorkspaces) await collect('cMood', async () => {
      const workspace = await cMoodWorkspaces.getById(scope.workspaceId);
      return workspace ? await cMood.view(workspace) : fail('workspace-unavailable');
    });
    for (const [id, work] of Object.entries(exporters ?? {})) {
      if (typeof work === 'function') await collect(id, () => work(scope));
    }
    return {
      format: 'soulheart-exit-export', schemaVersion: 1, exportedAt: iso(now()),
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: scope.contextAudience,
      modules: result, errors,
      notices: {
        zh: '这是用户主动导出的本地数据副本；不包含 npm 凭据、插件授权 URL 或模型访问令牌。外部记忆插件数据不在本包内。',
        en: 'This is a user-requested local data copy; it contains no npm credential, plugin auth URL or model access token. External memory-plugin data is not included.',
      },
      exitStatus: loadedExitStatusForExport(),
    };
  }

  function loadedExitStatusForExport() {
    return cachedExitStatus;
  }

  async function exitExport({ scope } = {}) {
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    const document = await collectExport(checkedScope);
    return { ok: true, document, writesBusinessState: false, mayLeaveDevice: false, explicitUserDownload: true };
  }

  function actionOk(result) {
    if (result?.ok === true) return true;
    return result?.alreadyOff === true || result?.alreadyCancelled === true || result?.noChange === true;
  }

  async function runExitStep(step, work) {
    let result = null;
    try { result = await work(); } catch { result = fail('action-failed'); }
    return { id: step, ok: actionOk(result), code: result?.ok ? null : (result?.code ?? 'action-failed'), detail: result ?? null };
  }

  async function exitApply({ scope, confirm, restoreConfig = true, previewToken = null } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      // Never trust an earlier "exited" receipt. Every confirmation reads the
      // live services again so a reauthorised G/heartbeat/life cannot survive
      // behind a stale success result.
      const wasExited = loaded.state.exit.status === 'exited';
      const recoveryRecords = restoreConfig === true ? await adoptionRecoveryRecords(draft, checkedScope) : [];
      const recoveryPreview = restoreConfig === true && recoveryRecords.length > 0
        ? verifyExitPreviewToken(previewToken, recoveryRecords)
        : { ok: true, code: null };
      const recoverySkipped = !recoveryPreview.ok;
      const startedAt = wasExited ? iso(now()) : (draft.exit.startedAt ?? iso(now()));
      draft.exit = {
        ...draft.exit, status: 'exiting', startedAt, completedAt: null, retryable: false,
        results: [], restoreConfig: restoreConfig === true,
      };
      const startWrite = await commit(draft);
      if (!startWrite.ok) return startWrite;
      const results = [];
      results.push({ id: 'suppress-prompt', ok: true, code: null, detail: { gate: 'active', futureInjectionStopped: true } });
      results.push(await runExitStep('stop-heartbeat', async () => {
        const view = await heartbeat.viewState();
        if (view?.ok === false) return view;
        if (view.phase === 'off' && ['authorization-revoked', 'not-authorized'].includes(view.reason)) return { ok: true, alreadyOff: true };
        if (view.phase === 'off') return { ok: true, alreadyOff: true };
        return await heartbeat.cancel({ confirmation: heartConfirmation() });
      }));
      results.push(await runExitStep('stop-autonomy', async () => {
        const view = autonomy.viewState();
        if (view?.ok === false) return view;
        if (view.authorization?.status === 'off' || view.authorization?.status === 'revoked') return { ok: true, alreadyOff: true };
        return await autonomy.cancel({ confirm: true });
      }));
      results.push(await runExitStep('stop-g', async () => {
        const view = await gProactive.view(checkedScope);
        if (view?.ok === false) return view;
        if (!view.policy && view.phase === 'off') return { ok: true, alreadyOff: true };
        if (view.policy?.authorization?.status === 'off' && view.phase === 'off') return { ok: true, alreadyOff: true };
        if (view.phase === 'stopped' && view.policy?.authorization?.status === 'stopped'
          && (view.reminders?.length ?? 0) === 0) return { ok: true, alreadyOff: true };
        return await gProactive.stop(checkedScope, { confirm: true, expectedVersion: view.authorization?.version });
      }));
      results.push(await runExitStep('stop-life', async () => {
        const view = await life.viewState(checkedScope);
        if (view?.ok === false) return view;
        if (!view.policy && view.authorization?.status === 'off') return { ok: true, alreadyOff: true };
        return await life.cancel(checkedScope, { confirm: true });
      }));
      const restores = [];
      if (restoreConfig === true && !recoverySkipped) {
        for (const record of recoveryRecords) {
          const plan = findPlan(draft, record.planId);
          if (!plan) {
            restores.push({
              planId: record.planId, ok: false, code: 'plan-not-found', reverted: 0, conflicts: 0,
              originalScope: clone(record.originalScope), ownership: 'workspace', results: [],
            });
            continue;
          }
          const restored = await undoPlanInternal(draft, plan, null);
          restores.push({
            planId: plan.id, ok: restored.ok, ...(restored.code ? { code: restored.code } : {}),
            reverted: restored.reverted ?? 0, conflicts: restored.conflicts ?? 0,
            originalScope: clone(record.originalScope), ownership: 'workspace',
            results: restored.results ?? [],
          });
        }
      }
      const restoreActionCode = recoverySkipped
        ? recoveryPreview.code
        : restores.some((entry) => entry.conflicts > 0) ? 'some-config-preserved-due-conflict'
          : restores.some((entry) => !entry.ok) ? 'restore-failed' : null;
      results.push({
        id: 'restore-adoption-config',
        ok: recoverySkipped ? false : restores.every((entry) => entry.ok || entry.conflicts > 0),
        code: restoreActionCode,
        detail: {
          plans: restores, changedOnly: true,
          ...(recoverySkipped ? { previewRequired: true, previewTokenAccepted: false } : {}),
        },
      });
      const pendingStatus = recoverySkipped ? recoveryPreview.code
        : restores.some((entry) => entry.conflicts > 0) ? 'undo-conflict'
          : restores.some((entry) => !entry.ok) ? 'restore-failed' : 'not-restored';
      const pendingRecovery = adoptionRecoveryPending(draft, recoveryRecords, pendingStatus);
      const verified = [];
      let promptProbeResult = { available: false, injected: null, reason: 'probe-unavailable' };
      if (typeof probePrompt === 'function') {
        try { promptProbeResult = await probePrompt(); } catch { promptProbeResult = { available: true, injected: null, reason: 'probe-failed' }; }
      }
      verified.push({
        id: 'prompt-injection', ok: promptProbeResult.available === true ? promptProbeResult.injected === false : true,
        status: promptProbeResult.available === true ? (promptProbeResult.injected === false ? 'verified-off' : 'still-present') : 'not-exposed',
        detail: clone(promptProbeResult),
      });
      let hb = null; try { hb = await heartbeat.viewState(); } catch { hb = null; }
      verified.push({ id: 'heartbeat', ok: hb?.ok !== false && hb?.phase === 'off', status: hb?.phase ?? 'unknown', detail: { phase: hb?.phase ?? 'unknown', reason: hb?.reason ?? null, authorization: hb?.authorization?.status ?? null } });
      let au = null; try { au = autonomy.viewState(); } catch { au = null; }
      verified.push({ id: 'autonomy', ok: au?.ok !== false && ['off', 'revoked'].includes(au?.authorization?.status) && au?.timerArmed !== true, status: au?.phase ?? 'unknown', detail: { phase: au?.phase ?? 'unknown', authorization: au?.authorization?.status ?? null, timerArmed: au?.timerArmed === true } });
      let gv = null; try { gv = await gProactive.view(checkedScope); } catch { gv = null; }
      verified.push({ id: 'g-proactive', ok: gv?.ok === true && ['off', 'stopped'].includes(gv?.phase) && (gv.reminders?.length ?? 0) === 0, status: gv?.phase ?? 'unknown', detail: { phase: gv?.phase ?? 'unknown', reminders: gv?.reminders?.length ?? null } });
      let lv = null; try { lv = await life.viewState(checkedScope); } catch { lv = null; }
      verified.push({ id: 'life', ok: lv?.ok === true && (lv?.phase === 'off' || lv?.phase === 'revoked'), status: lv?.phase ?? 'unknown', detail: { phase: lv?.phase ?? 'unknown', authorization: lv?.authorization?.status ?? null } });
      const allActionsOk = results.every((entry) => entry.ok);
      const allVerifiedOk = verified.every((entry) => entry.ok);
      const status = allActionsOk && allVerifiedOk ? 'exited' : 'needs-review';
      const stoppedLiveActivity = results.some((entry) => ['stop-heartbeat', 'stop-autonomy', 'stop-g', 'stop-life'].includes(entry.id)
        && entry.ok && entry.detail?.alreadyOff !== true);
      const restoredAny = restores.some((entry) => (entry.reverted ?? 0) > 0);
      const idempotent = wasExited && status === 'exited' && !stoppedLiveActivity && !restoredAny;
      draft.exit = {
        status, startedAt, completedAt: status === 'exited' ? iso(now()) : null,
        retryable: status !== 'exited', restoreConfig: restoreConfig === true,
        results, verification: verified,
      };
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      const health = await moduleHealth(checkedScope);
      const retryPreview = status === 'exited' ? null : await exitPreview({ scope: checkedScope, restoreConfig: false });
      const baseUnfinished = await exitUnfinished(checkedScope, health, draft);
      const unfinished = [...baseUnfinished, ...pendingRecovery];
      return {
        ok: status === 'exited',
        ...(status === 'exited' ? {} : { code: recoverySkipped ? recoveryPreview.code : 'exit-needs-review' }),
        idempotent, status, exit: clone(draft.exit), verification: clone(verified), restores,
        recovery: {
          ownership: 'workspace', previewSkipped: recoverySkipped,
          previewCode: recoverySkipped ? recoveryPreview.code : null,
          pendingCount: pendingRecovery.length,
        },
        retained: exitRetainedSummary(), unfinished,
        officialUninstall: {
          command: OFFICIAL_INSTALL_STEPS.uninstallCommand,
          note: {
            zh: '活动已停止后，实际卸载仍由 DSH 宿主完成。数据保留在 Soulheart 自己的目录，不会随退出自动删除。',
            en: 'After activities stop, DSH Host still performs the actual uninstall. Data stays in Soulheart’s own directory and is not deleted by exit.',
          },
        },
        manualSteps: unfinished.length > 0 || (retryPreview?.unfinished?.length ?? 0) > 0 ? [{
          zh: '重新打开本页查看未完成项并重试；若仍失败，保留当前状态与日志后按官方说明由宿主卸载。',
          en: 'Reopen this page to review unfinished items and retry; if still failing, preserve state/logs and uninstall through the Host as officially documented.',
        }] : [],
      };
    });
  }

  async function exitResume({ scope, confirm } = {}) {
    if (confirm !== true) return fail('confirmation-required');
    const checkedScope = cleanScope(scope);
    if (!checkedScope) return fail('integration-scope-required');
    return await serialized(async () => {
      const loaded = await loadState();
      if (!loaded.ok) return loaded;
      const draft = clone(loaded.state);
      if (draft.exit.status === 'active') return { ok: true, idempotent: true, changed: false, status: 'active', restoredGrants: false };
      draft.exit = { ...draft.exit, status: 'active', resumedAt: iso(now()), completedAt: null, results: [], verification: [] };
      const saved = await commit(draft);
      if (!saved.ok) return saved;
      return {
        ok: true, changed: true, status: 'active', restoredGrants: false,
        notice: {
          zh: '已重新打开引导与原有挂接开关。此前撤回的心跳、G、自主生活等授权不会恢复，必须逐项重新确认。',
          en: 'The guide and existing attachment switches are active again. Previously revoked heartbeat, G, life or other grants are not restored and each needs fresh confirmation.',
        },
      };
    });
  }

  return {
    path: absolutePath,
    isExitActive,
    onboardingPreview,
    onboardingPlan,
    onboardingSkip,
    onboardingReopen,
    adoptionPreview,
    adoptionPlan,
    adoptionScan,
    wishPreview,
    wishFormPreview,
    agentPropose,
    agentWithdraw,
    feedbackCandidates,
    feedbackAct,
    feedbackRecord,
    feedbackIgnore,
    feedbackMute,
    feedbackList,
    moduleHealth,
    view,
    exitPreview,
    exitExport,
    exitApply,
    exitResume,
    planApply,
    planCancel,
    planRevoke,
    planReject,
    planUndoPreview,
    planUndoApply,
    planSelectionPreview,
  };
}
