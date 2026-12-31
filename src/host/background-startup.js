/**
 * R1/R2 upgrade-retry coordinator for the two existing background services.
 *
 * The A heartbeat and autonomy services each have their own return contract:
 * heartbeat.start() resolves to a view without an `ok` field (normal `off`,
 * `paused` and `active` phases are valid business states), while autonomy
 * start() may resolve to `{ ok: false, code }` when it cannot persist its next
 * due time. This coordinator records per-service outcomes, never treats a
 * missing `ok` field as failure, and never re-schedules a service that already
 * started successfully.
 */
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function codeOf(value, fallback) { return typeof value?.code === 'string' && value.code ? value.code : fallback; }
function isoNow(now) {
  const value = typeof now === 'function' ? now() : Date.now();
  return new Date(Number.isFinite(value) ? value : Date.now()).toISOString();
}

function startFailure(name, result, status = 'failed') {
  return {
    status,
    code: codeOf(result, typeof result?.reason === 'string' && result.reason ? result.reason : `${name}-start-failed`),
    retryable: result?.retryable === true,
    phase: typeof result?.phase === 'string' ? result.phase : null,
  };
}

function classifyStart(name, result) {
  if (isObject(result) && result.ok === false) {
    const outcome = startFailure(name, result);
    if (name === 'autonomy' && outcome.code === 'autonomy-persist-failed') outcome.retryable = true;
    return outcome;
  }
  if (!isObject(result)) return startFailure(name, null);
  const phase = typeof result.phase === 'string' ? result.phase : null;
  if (name === 'heartbeat') {
    if (phase === 'needs-attention') {
      return startFailure(name, {
        code: typeof result.reason === 'string' && result.reason
          ? result.reason
          : (typeof result.health?.code === 'string' && result.health.code ? result.health.code : null),
        retryable: false,
        phase,
      });
    }
    if (phase) return { status: 'ok', code: null, retryable: null, phase };
    return startFailure(name, { code: `${name}-start-invalid-result`, retryable: false });
  }
  if (result.ok === true || phase) {
    // A normal autonomy view can be off, paused, revoked or active. stop-pending
    // is a persisted stop barrier, not a startup failure.
    return { status: 'ok', code: null, retryable: null, phase };
  }
  return startFailure(name, { code: `${name}-start-invalid-result`, retryable: false });
}

export function createBackgroundStartup({ firstStartup, upgradeService, heartbeat, autonomy, now = () => Date.now() } = {}) {
  let latestStartup = firstStartup;
  let backgroundStarted = false;
  let backgroundStartPromise = null;
  let backgroundState = {
    started: false,
    phase: firstStartup?.ok === true ? 'starting' : 'waiting-for-upgrade-check',
    lastAttemptAt: null, lastError: null, startAttempts: 0, restartRequired: false,
    heartbeatStart: null, heartbeatCode: null, heartbeatRetryable: null, heartbeatAttempts: 0, heartbeatPhase: null,
    autonomyStart: null, autonomyCode: null, autonomyRetryable: null, autonomyAttempts: 0, autonomyPhase: null,
  };

  function backgroundView() { return { ...backgroundState }; }

  async function liveServicePhases() {
    const next = { ...backgroundState };
    if (typeof heartbeat?.viewState === 'function') {
      try { const view = await heartbeat.viewState(); next.heartbeatPhase = view?.phase ?? next.heartbeatPhase; }
      catch { next.heartbeatPhase = 'unavailable'; }
    }
    if (typeof autonomy?.viewState === 'function') {
      try { const view = autonomy.viewState(); next.autonomyPhase = view?.phase ?? next.autonomyPhase; }
      catch { next.autonomyPhase = 'unavailable'; }
    }
    return next;
  }

  function setServiceOutcome(name, outcome) {
    backgroundState[`${name}Start`] = outcome.status;
    backgroundState[`${name}Code`] = outcome.code ?? null;
    backgroundState[`${name}Retryable`] = outcome.retryable ?? null;
    if (outcome.phase !== undefined) backgroundState[`${name}Phase`] = outcome.phase ?? backgroundState[`${name}Phase`];
  }

  function shouldAttempt(name) {
    if (backgroundState[`${name}Start`] === 'ok') return false;
    if (backgroundState[`${name}Start`] === 'failed' && backgroundState[`${name}Retryable`] === false) return false;
    return true;
  }

  async function attemptService(name, service) {
    if (!shouldAttempt(name)) return;
    backgroundState[`${name}Attempts`] = (backgroundState[`${name}Attempts`] ?? 0) + 1;
    if (!service || typeof service.start !== 'function') {
      setServiceOutcome(name, { status: 'failed', code: `${name}-start-unavailable`, retryable: false, phase: null });
      return;
    }
    try {
      const result = await service.start();
      setServiceOutcome(name, classifyStart(name, result));
    } catch (error) {
      setServiceOutcome(name, {
        status: 'failed', code: error?.code ?? `${name}-start-failed`,
        // An unrecognized exception has no retry contract: start() may have
        // partially run. Retry online only when the throw explicitly allows
        // it; otherwise the page must direct the user to restart and read back.
        retryable: error?.retryable === true, phase: null,
      });
    }
  }

  async function start() {
    if (latestStartup?.ok !== true) return { ok: false, code: 'upgrade-check-not-passed', ...backgroundView() };
    if (backgroundStarted) return { ok: true, alreadyStarted: true, ...backgroundView() };
    if (backgroundStartPromise) return await backgroundStartPromise;
    backgroundStartPromise = (async () => {
      backgroundState = {
        ...backgroundState, phase: 'starting', lastAttemptAt: isoNow(now), lastError: null,
        startAttempts: (backgroundState.startAttempts ?? 0) + 1,
      };
      // F autonomy owns its timer. Starting both services concurrently means a
      // slow or hanging A heartbeat start can never delay or block F arming.
      await Promise.all([attemptService('heartbeat', heartbeat), attemptService('autonomy', autonomy)]);
      const live = await liveServicePhases();
      const heartbeatOk = backgroundState.heartbeatStart === 'ok';
      const autonomyOk = backgroundState.autonomyStart === 'ok';
      backgroundStarted = heartbeatOk && autonomyOk;
      const errors = [];
      let restartRequired = false;
      for (const name of ['heartbeat', 'autonomy']) {
        if (backgroundState[`${name}Start`] !== 'ok') {
          const code = backgroundState[`${name}Code`] ?? 'start-failed';
          errors.push(`${name}:${code}`);
          if (backgroundState[`${name}Retryable`] === false) restartRequired = true;
        }
      }
      backgroundState = {
        ...backgroundState, ...live, started: backgroundStarted,
        phase: backgroundStarted ? 'running' : 'failed',
        lastError: errors.length ? errors.join(',') : null,
        restartRequired: !backgroundStarted && restartRequired,
      };
      return { ok: backgroundStarted, alreadyStarted: false, ...backgroundView() };
    })();
    try { return await backgroundStartPromise; }
    finally { backgroundStartPromise = null; }
  }

  async function retry() {
    let latest;
    try { latest = await upgradeService.runStartup(); }
    catch (error) {
      latest = {
        ok: false, phase: 'failed',
        error: { code: error?.code ?? 'upgrade-retry-failed', message: String(error?.message ?? error) },
        display: { zh: '升级检查未完成，后台任务未启动。', en: 'Upgrade check did not complete; background tasks were not started.' },
      };
    }
    latestStartup = latest;
    if (latest?.ok === true) {
      const background = await start();
      return { ...latest, startup: firstStartup, latestStartup: latest, background };
    }
    if (!backgroundStarted) {
      backgroundState = {
        ...backgroundState, phase: 'waiting-for-upgrade-check',
        lastAttemptAt: isoNow(now), lastError: latest?.error?.code ?? 'upgrade-check-failed',
      };
    }
    return { ...latest, startup: firstStartup, latestStartup: latest, background: backgroundView() };
  }

  async function status() {
    let base;
    try { base = upgradeService.status(); }
    catch (error) { base = { ok: false, code: codeOf(error, 'upgrade-status-unavailable') }; }
    return { ...base, startup: firstStartup, latestStartup, background: await liveServicePhases() };
  }

  return { start, retry, status, background: backgroundView, __state: () => backgroundView() };
}
