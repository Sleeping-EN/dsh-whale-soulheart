/**
 * A2 — an independent routine configuration with an explicit plan loop.
 *
 * The file is separate from rhythm.json and from DSH schedules. Saving it does
 * not authorize scheduling, does not enable a heartbeat and never touches a
 * DSH task. Only when A3 is separately implemented/verified may an activation
 * grant (with its own UTC anchor) be created.
 */
import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { APPROVAL_GRANT } from './setup-plan-service.js';
import { createPlanHistory } from './plan-history.js';
import { activePreviewCount, MAX_ACTIVE_PREVIEWS, pruneExpiredPreviews } from './preview-retention.js';
import {
  contentRevision, removeStateFileForRollback, writeStateTextAtomicallyForRollback,
} from './state-file.js';
import {
  buildRoutineForecast, DEFAULT_ROUTINE_PREVIEW, ROUTINE_CONFIG_SCHEMA_VERSION,
  validateRoutineConfig,
} from '../core/routine-config.js';
import { parseRoutineRequest } from '../core/routine-request.js';
import { localToUtcCandidates } from '../core/rhythm-window.js';

export const ROUTINE_PLAN_TTL_MS = 10 * 60 * 1000;

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function sourcePathOf(snapshot) {
  return snapshot?.state?.source?.path ?? null;
}

/** Default A2 config location: next to Soulheart's own settings, never rhythm.json. */
export function defaultRoutineConfigPath({ settingsPath, env = process.env } = {}) {
  const explicit = typeof env.SOULHEART_ROUTINE_FILE === 'string' ? env.SOULHEART_ROUTINE_FILE.trim() : '';
  if (explicit) return path.resolve(explicit);
  return path.join(path.dirname(settingsPath), 'a-routine.json');
}

/** Read-only file load. Invalid/unreadable config is never silently replaced. */
export async function readRoutineConfig(filePath, { readFile = fsp.readFile } = {}) {
  const absolute = path.resolve(filePath);
  let text;
  try {
    text = await readFile(absolute, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { status: 'missing', path: absolute, revision: null, text: null };
    return { status: 'unreadable', path: absolute, code: typeof error?.code === 'string' ? error.code : 'UNKNOWN', revision: null, text: null };
  }
  const revision = contentRevision(text);
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { status: 'invalid', path: absolute, code: 'invalid-json', revision, text };
  }
  const validation = validateRoutineConfig(parsed);
  if (!validation.ok) return { status: 'invalid', path: absolute, code: validation.code, revision, text };
  return { status: 'valid', path: absolute, config: parsed, revision, text };
}

function publicBefore(plan) {
  return {
    exists: Boolean(plan.before.exists),
    ...(plan.before.exists ? { config: clone(plan.before.config), revision: plan.before.revision } : { revision: null }),
  };
}

function historyReceipt(persistence) {
  return {
    status: persistence.status,
    persisted: persistence.persisted,
    ...(persistence.warning ? { warning: persistence.warning } : {}),
  };
}

export function createRoutineService({
  dataService,
  configPath,
  historyPath = null,
  now = () => new Date(),
  ttlMs = ROUTINE_PLAN_TTL_MS,
  makeId = () => randomUUID(),
  writeConfig = (filePath, text, expectedRevision) => writeStateTextAtomicallyForRollback(filePath, text, {
    expectedRevision, now: () => now().getTime(),
  }),
  removeConfig = (filePath, expectedRevision) => removeStateFileForRollback(filePath, expectedRevision),
} = {}) {
  if (!dataService) throw new Error('createRoutineService requires dataService');
  if (typeof configPath !== 'string' || configPath.length === 0) throw new Error('createRoutineService requires configPath');
  const plans = new Map();
  const history = createPlanHistory(historyPath, { now });
  const trustedEpochs = new Map();
  const initialHistory = history.loadDetailed();
  for (const saved of initialHistory.plans) {
    plans.set(saved.planId, saved);
    if (initialHistory.epochKnown) trustedEpochs.set(saved.planId, initialHistory.epoch);
  }
  const nowMs = () => now().getTime();
  const iso = (milliseconds) => new Date(milliseconds).toISOString();
  // Serialize every plan mutation in this service instance. The plan history
  // lock also serializes apply/undo across instances; cancel must participate
  // in the same ordering so it can never report success after an apply has
  // begun writing (or while an apply is awaiting file I/O).
  let mutationTail = Promise.resolve();
  function serializeMutation(task) {
    const run = mutationTail.then(task, task);
    mutationTail = run.then(() => undefined, () => undefined);
    return run;
  }

  function syncHistoryView() {
    if (!history.enabled) return;
    const snapshot = history.snapshot();
    if (!snapshot.epochKnown) {
      for (const [planId, plan] of plans) {
        if (plan.status !== 'previewed') { plans.delete(planId); trustedEpochs.delete(planId); }
      }
      return;
    }
    for (const [planId, plan] of plans) {
      if (plan.status !== 'previewed' && trustedEpochs.get(planId) !== snapshot.epoch) {
        plans.delete(planId);
        trustedEpochs.delete(planId);
      }
    }
    if (snapshot.blocked || history.warning() !== null) return;
    for (const [planId, plan] of plans) if (plan.status !== 'previewed') { plans.delete(planId); trustedEpochs.delete(planId); }
    for (const saved of snapshot.plans) {
      plans.set(saved.planId, saved);
      trustedEpochs.set(saved.planId, snapshot.epoch);
    }
  }

  function historyStatus() {
    const snapshot = history.snapshot();
    const state = history.warningState?.() ?? { writeWarning: null };
    return {
      enabled: history.enabled,
      blocked: snapshot.blocked,
      epochKnown: snapshot.epochKnown,
      resetPending: snapshot.resetPending === true,
      clearEpoch: snapshot.epoch,
      readWarning: snapshot.warning ?? null,
      writeWarning: state.writeWarning ?? null,
      warning: snapshot.warning ?? state.writeWarning ?? null,
    };
  }

  async function runHistory(task) {
    const outcome = await history.runExclusive(task);
    if (outcome?.code === 'lock-failed') return failure('history-lock-failed', { detail: outcome.detail ?? null });
    return outcome;
  }

  function planUndoAvailable(plan) {
    if (plan.status !== 'applied') return false;
    const status = historyStatus();
    if (!status.enabled) return true;
    if (!status.epochKnown) return false;
    return trustedEpochs.get(plan.planId) === status.clearEpoch;
  }

  function planView(plan) {
    const expired = plan.status === 'previewed' && nowMs() >= plan.expiresAtMs;
    const view = {
      planId: plan.planId,
      kind: plan.kind ?? 'update-routine',
      source: plan.source ?? 'structured',
      status: plan.status,
      createdAt: plan.createdAt,
      expiresAt: plan.expiresAt,
      expired,
      targetPath: plan.targetPath,
      before: publicBefore(plan),
      after: clone(plan.after),
      baseRevision: plan.baseRevision ?? null,
      nowUtcMs: plan.nowUtcMs,
      requiresApproval: true,
      grantsSchedulingAuthority: false,
      heartbeatEnabled: false,
      undoAvailable: planUndoAvailable(plan),
      ...(plan.requestText ? { requestText: plan.requestText } : {}),
      ...(plan.legacy ? { legacy: clone(plan.legacy) } : {}),
      ...(plan.appliedAt ? { appliedAt: plan.appliedAt } : {}),
      ...(plan.undoneAt ? { undoneAt: plan.undoneAt } : {}),
    };
    if (plan.after) view.preview = buildRoutineForecast(plan.after, plan.nowUtcMs);
    return view;
  }

  function listPlans(limit = 20) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    return [...plans.values()]
      .map(planView)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, limit);
  }

  function describePlan(planId) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    return { ok: true, plan: planView(plan) };
  }

  function legacyView(snapshot) {
    const status = snapshot?.state?.status ?? 'unavailable';
    if (status !== 'ok' || snapshot.state.data === null || snapshot.state.data === undefined) {
      return { available: false, status };
    }
    return {
      available: true, status: 'ok',
      sleepAt: snapshot.state.data.sleep_at ?? null,
      wakeAt: snapshot.state.data.wake_at ?? null,
      date: snapshot.state.data.date ?? null,
      sourcePath: sourcePathOf(snapshot),
      displayPath: snapshot.state.source?.displayPath ?? null,
    };
  }

  async function viewState(dataSnapshot = null) {
    const data = dataSnapshot ?? await dataService.snapshot();
    const read = await readRoutineConfig(configPath);
    const currentMs = nowMs();
    const forecast = read.status === 'valid' ? buildRoutineForecast(read.config, currentMs) : null;
    return {
      status: read.status,
      code: read.code ?? null,
      targetPath: read.path,
      config: read.status === 'valid' ? { ...clone(read.config), revision: read.revision } : null,
      forecast,
      legacy: legacyView(data),
      plans: listPlans(20),
      historyWarning: history.warning() ?? null,
      heartbeat: {
        a2Activation: false,
        schedulingAuthority: false,
        grantsSchedulingAuthority: false,
        observed: {
          status: typeof data?.heartbeat?.status === 'string' ? data.heartbeat.status : 'unavailable',
          taskCount: Array.isArray(data?.heartbeat?.tasks) ? data.heartbeat.tasks.length : null,
        },
      },
      generatedAt: iso(currentMs),
      nowUtcMs: currentMs,
    };
  }

  async function currentReadOrFail() {
    const read = await readRoutineConfig(configPath);
    if (read.status === 'invalid' || read.status === 'unreadable') {
      return { ok: false, code: read.status === 'invalid' ? 'routine-config-invalid' : 'routine-config-unreadable', detail: read.code ?? null, read };
    }
    return { ok: true, read };
  }

  async function stagePlan({ after, beforeRead, kind, source, nowUtcMs, requestText = null, legacy = null }) {
    const forecast = buildRoutineForecast(after, nowUtcMs);
    if (!forecast.ok) return failure(forecast.code, { forecast });
    const targetPath = path.resolve(configPath);
    pruneExpiredPreviews(plans, nowMs);
    if (activePreviewCount(plans) >= MAX_ACTIVE_PREVIEWS) return failure('preview-limit-reached', { limit: MAX_ACTIVE_PREVIEWS });
    const createdMs = nowMs();
    const expiresMs = createdMs + ttlMs;
    const plan = {
      planId: makeId(),
      kind, source,
      status: 'previewed',
      createdAt: iso(createdMs),
      expiresAt: iso(expiresMs),
      expiresAtMs: expiresMs,
      targetPath,
      before: {
        exists: beforeRead.status === 'valid',
        ...(beforeRead.status === 'valid' ? { config: clone(beforeRead.config), revision: beforeRead.revision } : {}),
      },
      beforeText: beforeRead.status === 'valid' ? beforeRead.text : null,
      after: clone(after),
      baseRevision: beforeRead.status === 'valid' ? beforeRead.revision : null,
      nowUtcMs,
      ...(requestText ? { requestText } : {}),
      ...(legacy ? { legacy: clone(legacy) } : {}),
    };
    plans.set(plan.planId, plan);
    return { ok: true, plan: planView(plan) };
  }

  function afterFromInput(input, base) {
    const preview = input.preview ?? base?.preview ?? { ...DEFAULT_ROUTINE_PREVIEW };
    return {
      schemaVersion: ROUTINE_CONFIG_SCHEMA_VERSION,
      timeZone: input.timeZone ?? base?.timeZone,
      sleepAt: input.sleepAt ?? base?.sleepAt,
      wakeAt: input.wakeAt ?? base?.wakeAt,
      overrides: input.overrides !== undefined ? clone(input.overrides) : (base ? clone(base.overrides) : []),
      preview: { ...preview },
      updatedAt: iso(nowMs()),
    };
  }

  async function previewRoutine(input = {}) {
    const current = await currentReadOrFail();
    if (!current.ok) return current;
    const read = current.read;
    if (read.status !== 'missing' && read.status !== 'valid') return failure('routine-config-unavailable');
    const after = afterFromInput(input, read.status === 'valid' ? read.config : null);
    const validation = validateRoutineConfig(after);
    if (!validation.ok) return failure(validation.code);
    return await stagePlan({ after, beforeRead: read, kind: 'update-routine', source: 'structured', nowUtcMs: nowMs() });
  }

  function explicitLocalToUtc(localDateTime, timeZone, field) {
    const result = localToUtcCandidates(timeZone, localDateTime);
    if (!result.ok) return result;
    if (result.kind === 'gap') return failure('routine-override-time-gap', { field, localDateTime, candidateDetails: result.candidateDetails });
    if (result.kind === 'ambiguous') return failure('routine-override-time-ambiguous', { field, localDateTime, candidateDetails: result.candidateDetails });
    return { ok: true, utcMs: result.candidates[0] };
  }

  async function previewText(input = {}) {
    const request = input.request;
    const current = await currentReadOrFail();
    if (!current.ok) return current;
    const read = current.read;
    if (read.status !== 'missing' && read.status !== 'valid') return failure('routine-config-unavailable');
    const base = read.status === 'valid' ? read.config : null;
    const timeZone = input.timeZone ?? base?.timeZone;
    const parsed = parseRoutineRequest(request, { nowUtcMs: nowMs(), timeZone });
    if (!parsed.ok) return parsed;
    if (!base && !parsed.regular) return failure('missing-current-routine-config');
    const after = base
      ? clone(base)
      : {
          schemaVersion: ROUTINE_CONFIG_SCHEMA_VERSION,
          timeZone, sleepAt: parsed.regular.sleepAt, wakeAt: parsed.regular.wakeAt,
          overrides: [], preview: { ...DEFAULT_ROUTINE_PREVIEW },
        };
    after.timeZone = parsed.timeZone;
    if (parsed.regular) {
      after.sleepAt = parsed.regular.sleepAt;
      after.wakeAt = parsed.regular.wakeAt;
    }
    if (parsed.override) {
      const start = explicitLocalToUtc(parsed.override.startLocal, timeZone, 'start');
      if (!start.ok) return start;
      const end = explicitLocalToUtc(parsed.override.endLocal, timeZone, 'end');
      if (!end.ok) return end;
      if (end.utcMs <= start.utcMs) return failure('invalid-override-window', { windowStartDate: parsed.override.windowStartDate });
      after.overrides = (after.overrides ?? []).filter((item) => item.windowStartDate !== parsed.override.windowStartDate);
      after.overrides.push({
        windowStartDate: parsed.override.windowStartDate,
        startUtcMs: start.utcMs, endUtcMs: end.utcMs,
      });
      after.overrides.sort((left, right) => left.windowStartDate.localeCompare(right.windowStartDate));
    }
    after.updatedAt = iso(nowMs());
    const validation = validateRoutineConfig(after);
    if (!validation.ok) return failure(validation.code);
    return await stagePlan({
      after, beforeRead: read, kind: 'update-routine', source: 'natural-language',
      nowUtcMs: nowMs(), requestText: typeof request === 'string' ? request : null,
    });
  }

  async function previewMigration({ timeZone } = {}) {
    const read = await readRoutineConfig(configPath);
    if (read.status !== 'missing') {
      return failure(read.status === 'valid' ? 'routine-config-exists' : 'routine-config-invalid', { detail: read.code ?? null });
    }
    const data = await dataService.snapshot();
    const legacy = legacyView(data);
    if (!legacy.available || !legacy.sleepAt || !legacy.wakeAt) return failure('legacy-rhythm-unavailable', { stateStatus: data?.state?.status ?? 'unknown' });
    const after = {
      schemaVersion: ROUTINE_CONFIG_SCHEMA_VERSION,
      timeZone, sleepAt: legacy.sleepAt, wakeAt: legacy.wakeAt, overrides: [],
      preview: { ...DEFAULT_ROUTINE_PREVIEW }, updatedAt: iso(nowMs()),
    };
    const validation = validateRoutineConfig(after);
    if (!validation.ok) return failure(validation.code);
    return await stagePlan({
      after, beforeRead: read, kind: 'migrate-rhythm-routine', source: 'legacy-rhythm',
      nowUtcMs: nowMs(), legacy: {
        sourcePath: legacy.sourcePath, sourceRevision: data.state?.revision ?? null,
        date: legacy.date, sleepAt: legacy.sleepAt, wakeAt: legacy.wakeAt,
      },
    });
  }

  async function cancelPreview(planId) {
    return await serializeMutation(() => runHistory(async () => {
      pruneExpiredPreviews(plans, nowMs);
      const plan = plans.get(planId);
      if (!plan) return failure('plan-not-found');
      if (plan.status !== 'previewed') return failure('plan-not-available', { status: plan.status });
      plans.delete(planId);
      return { ok: true, cancelled: true, planId, changedFiles: false, configurationUnchanged: true };
    }));
  }

  async function applyPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    return await applyPlanCore(planId);
  }

  async function applyPlanForUser(planId, { confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    return await applyPlanCore(planId);
  }

  async function applyPlanCore(planId) {
    return await serializeMutation(() => runHistory(async (tx) => {
      const plan = plans.get(planId);
      if (!plan) return failure('plan-not-found');
      if (plan.status !== 'previewed') return failure('plan-not-available', { status: plan.status });
      if (nowMs() >= plan.expiresAtMs) {
        plans.delete(planId);
        return failure('plan-expired');
      }
      pruneExpiredPreviews(plans, nowMs);
      const current = await currentReadOrFail();
      if (!current.ok) return current;
      const read = current.read;
      const currentRevision = read.status === 'valid' ? read.revision : read.status === 'missing' ? null : read.revision;
      if (currentRevision !== (plan.baseRevision ?? null)) return failure('stale-plan', { revision: currentRevision });
      if (read.status === 'missing' && plan.baseRevision !== null) return failure('stale-plan');
      if (read.status === 'valid' && plan.baseRevision === null) return failure('stale-plan');
      if (plan.kind === 'migrate-rhythm-routine') {
        const data = await dataService.snapshot();
        const currentSource = sourcePathOf(data);
        const currentRevision = data.state?.status === 'ok' ? data.state.revision ?? null : null;
        if (data.state?.status !== 'ok'
          || currentSource !== plan.legacy?.sourcePath
          || currentRevision !== (plan.legacy?.sourceRevision ?? null)) {
          return failure('stale-migration-source', {
            stateStatus: data.state?.status ?? 'unknown',
            sourcePath: currentSource,
            revision: currentRevision,
            expectedRevision: plan.legacy?.sourceRevision ?? null,
          });
        }
      }
      const nextText = `${JSON.stringify(plan.after, null, 2)}\n`;
      const written = await writeConfig(configPath, nextText, plan.baseRevision);
      if (!written?.ok) return failure('routine-write-failed', { detail: written?.code ?? null });
      const afterRead = await readRoutineConfig(configPath);
      if (afterRead.status !== 'valid' || afterRead.revision !== written.revision) {
        return failure('routine-verify-failed', { written: true, revision: afterRead.revision ?? null });
      }
      if (plan.kind === 'migrate-rhythm-routine') {
        const dataAfter = await dataService.snapshot();
        const sourceAfter = sourcePathOf(dataAfter);
        const revisionAfter = dataAfter.state?.status === 'ok' ? dataAfter.state.revision ?? null : null;
        if (dataAfter.state?.status !== 'ok'
          || sourceAfter !== plan.legacy?.sourcePath
          || revisionAfter !== (plan.legacy?.sourceRevision ?? null)) {
          let rolledBack = false;
          if (plan.before.exists) {
            const rollbackText = plan.beforeText ?? `${JSON.stringify(plan.before.config, null, 2)}\n`;
            const rollback = await writeConfig(configPath, rollbackText, afterRead.revision);
            if (rollback?.ok) {
              const check = await readRoutineConfig(configPath);
              rolledBack = check.status === 'valid' && check.revision === plan.before.revision;
            }
          } else {
            const removed = await removeConfig(configPath, afterRead.revision);
            if (removed?.ok) {
              const check = await readRoutineConfig(configPath);
              rolledBack = check.status === 'missing';
            }
          }
          return failure('stale-migration-source', {
            stateStatus: dataAfter.state?.status ?? 'unknown',
            sourcePath: sourceAfter,
            revision: revisionAfter,
            expectedRevision: plan.legacy?.sourceRevision ?? null,
            rolledBack,
          });
        }
      }
      plan.status = 'applied';
      plan.appliedAt = iso(nowMs());
      plan.appliedRevision = written.revision;
      plan.appliedBackupPath = written.backupPath ?? null;
      const persistence = tx.persist(plan);
      const retainLocalUndo = !tx.enabled
        || (tx.epochKnown && persistence.status !== 'not-retained' && persistence.status !== 'invalid-record');
      if (retainLocalUndo && tx.enabled && tx.epochKnown) trustedEpochs.set(plan.planId, tx.clearEpoch);
      const undoNow = retainLocalUndo;
      plans.set(plan.planId, plan);
      return {
        ok: true, planId: plan.planId, applied: true, kind: plan.kind, targetPath: plan.targetPath,
        before: publicBefore(plan), after: clone(plan.after), revision: written.revision,
        verification: { ok: true, readBack: true },
        undoAvailable: undoNow,
        history: historyReceipt(persistence),
        undo: { availableNow: undoNow, survivesRestart: undoNow && persistence.persisted },
        grantsSchedulingAuthority: false, heartbeatEnabled: false,
      };
    }));
  }

  async function verifyPlan(planId) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    if (plan.status !== 'applied') return failure('not-applied', { status: plan.status });
    const read = await readRoutineConfig(configPath);
    const verified = read.status === 'valid' && read.revision === plan.appliedRevision
      && JSON.stringify(read.config) === JSON.stringify(plan.after);
    if (!verified) return failure('state-changed', { verified: false, planId, stateStatus: read.status, revision: read.revision ?? null });
    return {
      ok: true, verified: true, planId, kind: plan.kind, stateStatus: 'ok',
      revision: read.revision, grantsSchedulingAuthority: false, heartbeatEnabled: false,
    };
  }

  async function undoPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    return await undoPlanCore(planId);
  }

  async function undoPlanForUser(planId, { confirm } = {}) {
    if (confirm !== true) return failure('confirmation-required');
    return await undoPlanCore(planId);
  }

  async function undoPlanCore(planId) {
    return await serializeMutation(() => runHistory(async (tx) => {
      pruneExpiredPreviews(plans, nowMs);
      let plan = tx.enabled && !tx.blocked ? tx.get(planId) : undefined;
      if (!plan) {
        const localTrusted = tx.enabled
          ? Boolean(tx.epochKnown) && trustedEpochs.get(planId) === tx.clearEpoch
          : true;
        if (localTrusted) plan = plans.get(planId);
      }
      if (!plan) return failure('plan-not-found');
      if (plan.status !== 'applied') return failure('plan-not-available', { status: plan.status });
      const read = await readRoutineConfig(configPath);
      if (read.revision !== plan.appliedRevision) return failure('state-changed', { revision: read.revision ?? null });
      if (plan.before.exists) {
        const beforeText = plan.beforeText ?? `${JSON.stringify(plan.before.config, null, 2)}\n`;
        const written = await writeConfig(configPath, beforeText, plan.appliedRevision);
        if (!written?.ok) return failure('undo-write-failed', { detail: written?.code ?? null });
        const restored = await readRoutineConfig(configPath);
        if (restored.status !== 'valid' || restored.revision !== plan.before.revision) {
          return failure('undo-verify-failed', { revision: restored.revision ?? null });
        }
      } else {
        const removed = await removeConfig(configPath, plan.appliedRevision);
        if (!removed?.ok) return failure('undo-write-failed', { detail: removed?.code ?? null });
        const restored = await readRoutineConfig(configPath);
        if (restored.status !== 'missing') return failure('undo-verify-failed', { revision: restored.revision ?? null });
      }
      plan.status = 'undone';
      plan.undoneAt = iso(nowMs());
      const persistence = tx.persist(plan);
      if (tx.enabled && tx.epochKnown) trustedEpochs.set(plan.planId, tx.clearEpoch);
      plans.set(plan.planId, plan);
      return {
        ok: true, planId: plan.planId, undone: true, kind: plan.kind,
        before: publicBefore(plan), restored: true, history: historyReceipt(persistence),
        grantsSchedulingAuthority: false, heartbeatEnabled: false,
      };
    }));
  }

  return {
    previewRoutine,
    previewText,
    previewMigration,
    describePlan,
    listPlans,
    cancelPreview,
    applyPlan,
    applyPlanForUser,
    verifyPlan,
    undoPlan,
    undoPlanForUser,
    historyStatus,
    historyWarning: () => historyStatus().warning,
    viewState,
  };
}
