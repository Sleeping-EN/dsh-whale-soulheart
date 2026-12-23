/**
 * User-facing view over the in-memory setup/schedule plans and the three
 * persisted plan histories.
 *
 * History mutations are intentionally NOT claimed to be a cross-domain atomic
 * operation. They preflight every target domain first, then execute one domain
 * per lock and report per-domain results. A failed aggregate says whether any
 * file already changed, which domain failed, and which domains were not tried.
 */
export function createChangeService({ setupService, scheduleService, dailyService = null } = {}) {
  const DOMAINS = [
    ['setup', setupService],
    ['schedule', scheduleService],
    ['daily', dailyService],
  ].filter(([, service]) => Boolean(service));

  function list(limit = 20) {
    const all = [
      ...(setupService?.listPlans?.() ?? []),
      ...(scheduleService?.listPlans?.() ?? []),
      ...(dailyService?.listPlans?.() ?? []),
    ];
    all.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
    return all.slice(0, limit);
  }

  async function undo(planId, { confirm } = {}) {
    if (confirm !== true) return { ok: false, code: 'confirmation-required' };
    if (typeof planId !== 'string' || planId.trim().length === 0) return { ok: false, code: 'invalid-plan-id' };
    if (setupService?.describePlan?.(planId)?.ok) return await setupService.undoPlanForUser(planId);
    if (scheduleService?.describePlan?.(planId)?.ok) return await scheduleService.undoPlanForUser(planId);
    if (dailyService?.describePlan?.(planId)?.ok) return await dailyService.undoPlanForUser(planId);
    return { ok: false, code: 'plan-not-found' };
  }

  function liveStatus(service) {
    const status = service?.historyStatus?.();
    if (status) return status;
    const warning = service?.historyWarning?.() ?? null;
    const writeWarning = warning === 'history-write-failed' ? warning : null;
    const readWarning = warning === 'history-write-failed' ? null : warning;
    return {
      enabled: true,
      blocked: readWarning !== null && !readWarning.startsWith('history-epoch-'),
      epochKnown: !(readWarning === 'history-epoch-invalid' || readWarning === 'history-epoch-unreadable'),
      clearEpoch: 0,
      readWarning,
      writeWarning,
      warning,
    };
  }

  function warningSeverity(code) {
    if (code === 'history-epoch-invalid' || code === 'history-epoch-unreadable' || code === 'history-epoch-unresolved'
      || code === 'history-reset-incomplete' || code === 'history-reset-pending-invalid') return 0;
    if (code === 'history-write-failed' || code === 'history-reset-failed' || code === 'history-clear-failed') return 3;
    return 1;
  }

  function historyWarnings() {
    const out = [];
    for (const [domain, service] of DOMAINS) {
      const status = liveStatus(service);
      if (status.readWarning) out.push({ domain, kind: 'read', code: status.readWarning });
      if (status.writeWarning) out.push({ domain, kind: 'write', code: status.writeWarning });
    }
    // A damaged epoch marker must not be hidden by an ordinary damaged file in
    // another domain. Keep the full list, but the legacy single warning picks
    // the highest-severity item first.
    return out.sort((left, right) => warningSeverity(left.code) - warningSeverity(right.code));
  }

  function historyWarning() {
    return historyWarnings()[0]?.code ?? null;
  }

  function viewState(limit = 20) {
    const changes = list(limit);
    const warnings = historyWarnings();
    return { changes, historyWarnings: warnings, historyWarning: warnings[0]?.code ?? null };
  }

  function inspectHistory(operation) {
    const entries = DOMAINS.map(([domain, service]) => {
      const status = liveStatus(service);
      let code = null;
      if (status.enabled) {
        if (status.resetPending) {
          if (operation === 'clear') {
            code = status.readWarning === 'history-reset-pending-invalid'
              ? 'history-reset-pending-invalid' : 'history-reset-incomplete';
          }
        } else if (!status.epochKnown) code = 'history-epoch-unresolved';
        else if (operation === 'clear' && status.blocked) code = 'history-corrupt';
      }
      return { domain, service, status, code };
    });
    return { entries, blocked: entries.filter((entry) => entry.code !== null) };
  }

  function preflightFailure(operation, inspection) {
    const blockedDomains = inspection.blocked.map((entry) => ({
      domain: entry.domain,
      code: entry.code,
      warning: entry.status.warning ?? null,
      readWarning: entry.status.readWarning ?? null,
      writeWarning: entry.status.writeWarning ?? null,
    }));
    const first = blockedDomains[0];
    const results = inspection.entries.map((entry) => ({
      domain: entry.domain,
      executed: false,
      ok: entry.code === null,
      code: entry.code,
      stage: entry.code === null ? 'not-attempted' : 'preflight',
      changedFiles: false,
      warning: entry.status.warning ?? null,
    }));
    return {
      ok: false,
      code: first.code,
      stage: 'preflight',
      partial: false,
      changedFiles: false,
      ...(operation === 'clear' ? { cleared: false } : { reset: false, quarantined: [] }),
      blockedDomains,
      changedDomains: [],
      notAttemptedDomains: inspection.entries.map((entry) => entry.domain),
      results,
      retry: { safe: true, action: 'fix-blocked-history-then-repeat' },
    };
  }

  async function mutateHistory(operation, { confirm } = {}) {
    if (confirm !== true) return { ok: false, code: 'confirmation-required' };
    const inspection = inspectHistory(operation);
    if (inspection.blocked.length > 0) return preflightFailure(operation, inspection);

    const results = [];
    const quarantined = [];
    let failure = null;
    let changedAny = false;
    let cleared = false;

    for (const entry of inspection.entries) {
      if (failure) {
        results.push({
          domain: entry.domain, executed: false, ok: false, code: 'not-attempted',
          stage: 'not-attempted', changedFiles: false,
        });
        continue;
      }
      const outcome = operation === 'clear'
        ? await entry.service.clearHistory()
        : await entry.service.resetHistory();
      if (!outcome) {
        results.push({ domain: entry.domain, executed: false, ok: false, code: 'not-attempted', changedFiles: false });
        continue;
      }
      results.push({ domain: entry.domain, executed: true, ...outcome });
      if (outcome.changedFiles === true) changedAny = true;
      if (operation === 'clear' && outcome.ok && outcome.cleared === true) cleared = true;
      if (operation === 'reset' && outcome.ok && outcome.reset === true) {
        quarantined.push({
          service: entry.domain, quarantinedPath: outcome.quarantinedPath,
          removedQuarantines: outcome.removedQuarantines ?? [],
        });
      }
      if (!outcome.ok) failure = { ...outcome, domain: entry.domain };
    }

    const changedDomains = results.filter((item) => item.executed === true && item.changedFiles === true).map((item) => item.domain);
    const notAttemptedDomains = results.filter((item) => item.executed === false).map((item) => item.domain);

    if (failure) {
      return {
        ok: false,
        code: failure.code,
        stage: 'execute',
        failedDomain: failure.domain,
        failureStage: failure.stage ?? null,
        partial: changedAny,
        changedFiles: changedAny,
        ...(operation === 'clear' ? { cleared } : { reset: quarantined.length > 0, quarantined }),
        changedDomains,
        notAttemptedDomains,
        results,
        retry: { safe: true, action: 'inspect-history-then-repeat' },
      };
    }

    return {
      ok: true,
      ...(operation === 'clear' ? { cleared } : { reset: quarantined.length > 0, quarantined }),
      stage: 'completed',
      partial: false,
      changedFiles: changedAny,
      changedDomains,
      notAttemptedDomains,
      results,
    };
  }

  function resetHistory({ confirm } = {}) {
    return mutateHistory('reset', { confirm });
  }

  function clearHistory({ confirm } = {}) {
    return mutateHistory('clear', { confirm });
  }

  return { list, undo, historyWarning, historyWarnings, viewState, resetHistory, clearHistory };
}
