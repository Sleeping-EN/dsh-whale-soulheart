/**
 * Soulheart 4.18 Q652 pause/resume adapters.
 *
 * Delegates to the existing module services. Each item records the module,
 * the verified scope, the version after pausing and whether the item was
 * already paused before this batch. Resume refuses anything that is no longer
 * paused at the same version or whose scope/policy is gone; it never revives a
 * revoked or closed authorization and never replays missed opportunities.
 */
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const failItem = (module, key, status, reason, extra = {}) => ({ key, module, status, reason: reason ?? null, ...extra });
const scopeKey = (scope) => (scope && typeof scope.workspaceId === 'string' && typeof scope.sessionId === 'string')
  ? `${scope.workspaceId}|${scope.sessionId}` : null;

export function createAuthorizationRuntimeAdapters({
  heartbeat, autonomy, life, gProactive, gContact, jKnowledge, verifyScope = null,
} = {}) {
  const dashboardConfirmation = { kind: 'dashboard', confirm: true };

  async function verifiedScopes(scopes) {
    const output = [];
    const seen = new Set();
    for (const raw of Array.isArray(scopes) ? scopes : []) {
      const key = scopeKey(raw);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const scope = { workspaceId: raw.workspaceId, sessionId: raw.sessionId, contextAudience: 'owner' };
      if (typeof verifyScope === 'function') {
        try {
          const verified = await verifyScope(scope);
          if (!verified || verified.ok === false) { output.push({ scope, ok: false, reason: verified?.code ?? 'scope-verify-failed' }); continue; }
        } catch { output.push({ scope, ok: false, reason: 'scope-verify-failed' }); continue; }
      }
      output.push({ scope, ok: true });
    }
    return output;
  }

  async function readPauseState(module, stateScope, header) {
    if (module === 'A' && heartbeat) {
      const view = await heartbeat.viewState();
      const activation = view?.activation ?? view?.authorization ?? null;
      return { kind: 'heartbeat', activation, view };
    }
    if (module === 'autonomy' && autonomy) return { kind: 'autonomy', view: autonomy.viewState() };
    if (module === 'life' && life) {
      const view = await life.viewState(stateScope ? { ...stateScope, contextAudience: 'owner' } : null);
      return { kind: 'life', view, policy: view?.policy ?? null };
    }
    if (module === 'G-proactive' && gProactive) return { kind: 'g-proactive', view: await gProactive.view({ ...stateScope, contextAudience: 'owner' }) };
    if (module === 'G-contact' && gContact) return { kind: 'g-contact', view: await gContact.status({ ...stateScope, contextAudience: 'owner' }) };
    return null;
  }

  async function pauseRuntime({ scope = 'global', individualId = null, scopes = [], onlyKeys = null } = {}) {
    const items = [];
    const only = Array.isArray(onlyKeys) ? new Set(onlyKeys) : null;
    const wanted = (key) => only === null || only.has(key);
    const verified = await verifiedScopes(scopes);
    const liveScopes = verified.filter((entry) => entry.ok).map((entry) => entry.scope);
    for (const failed of verified.filter((entry) => !entry.ok)) {
      items.push(failItem(null, `scope:${scopeKey(failed.scope)}`, 'unknown', failed.reason, { scope: failed.scope }));
    }
    const global = scope === 'global';
    const scopeMatches = (policy, scopesAllowed) => {
      if (!isRecord(policy)) return false;
      if (global) return true;
      return scopesAllowed.some((item) => item.workspaceId === policy.workspaceId && item.sessionId === policy.sessionId);
    };

    // A heartbeat: installation-global. Global pause may pause it; per-fish
    // pause must not stop a shared installation-level task.
    if (heartbeat && wanted('A:heartbeat')) {
      try {
        const view = await heartbeat.viewState();
        const activation = view?.activation ?? view?.authorization ?? null;
        if (!global) {
          items.push(failItem('A', 'A:heartbeat', activation?.status === 'paused' ? 'skipped' : (activation?.status === 'active' ? 'skipped' : 'skipped'), 'installation-global-not-attributable-to-one-individual', { scope: 'installation' }));
        } else if (activation?.status === 'active') {
          const paused = await heartbeat.pause({ confirmation: dashboardConfirmation });
          const after = await heartbeat.viewState();
          const a = after?.activation ?? after?.authorization ?? null;
          items.push(a?.status === 'paused'
            ? { key: 'A:heartbeat', module: 'A', status: 'paused', reason: null, scope: 'installation', versionAfter: a.authorizationVersion ?? a.version ?? null }
            : failItem('A', 'A:heartbeat', 'failed', paused?.code ?? 'heartbeat-pause-readback-failed', { scope: 'installation' }));
        } else if (activation?.status === 'paused') {
          items.push({ key: 'A:heartbeat', module: 'A', status: 'already-paused', reason: null, scope: 'installation', versionAfter: activation.authorizationVersion ?? activation.version ?? null, alreadyPausedBeforeBatch: true });
        } else {
          items.push(failItem('A', 'A:heartbeat', 'skipped', 'not-active', { scope: 'installation' }));
        }
      } catch (error) { items.push(failItem('A', 'A:heartbeat', 'unknown', error?.code ?? 'heartbeat-pause-failed', { scope: 'installation' })); }
    }

    // Automation policy (installation singleton).
    if (autonomy && wanted('autonomy')) {
      try {
        const view = autonomy.viewState();
        const policy = view?.policy ?? null;
        if (!view?.ok) items.push(failItem('autonomy', 'autonomy', 'unknown', view?.code ?? 'autonomy-view-unavailable'));
        else if (!scopeMatches(policy, liveScopes)) items.push(failItem('autonomy', 'autonomy', 'skipped', global ? 'policy-scope-unknown' : 'shared-or-not-owned-by-this-individual', { scope: policy ? { workspaceId: policy.workspaceId, sessionId: policy.sessionId } : 'installation' }));
        else if (view.phase === 'active') {
          const result = autonomy.pause({ confirm: true });
          const after = autonomy.viewState();
          items.push(result?.ok && after?.phase === 'paused'
            ? { key: 'autonomy', module: 'autonomy', status: 'paused', reason: null, scope: policy ? { workspaceId: policy.workspaceId, sessionId: policy.sessionId } : 'installation', versionAfter: after.authorization?.version ?? null }
            : failItem('autonomy', 'autonomy', 'failed', result?.code ?? 'autonomy-pause-readback-failed'));
        } else if (view.phase === 'paused') {
          items.push({ key: 'autonomy', module: 'autonomy', status: 'already-paused', reason: null, scope: policy ? { workspaceId: policy.workspaceId, sessionId: policy.sessionId } : 'installation', versionAfter: view.authorization?.version ?? null, alreadyPausedBeforeBatch: true });
        } else items.push(failItem('autonomy', 'autonomy', 'skipped', 'not-active', { scope: policy ? { workspaceId: policy.workspaceId, sessionId: policy.sessionId } : 'installation' }));
      } catch (error) { items.push(failItem('autonomy', 'autonomy', 'unknown', error?.code ?? 'autonomy-pause-failed')); }
    }

    // Autonomous life (single policy with its own target scope).
    if (life && wanted('life')) {
      try {
        const view = await life.viewState(null);
        const policy = view?.policy ?? null;
        if (!view?.ok) items.push(failItem('life', 'life', 'unknown', view?.code ?? 'life-view-unavailable'));
        else if (!policy) items.push(failItem('life', 'life', 'skipped', 'life-policy-absent'));
        else if (!scopeMatches(policy, liveScopes)) items.push(failItem('life', 'life', 'skipped', global ? 'policy-scope-unknown' : 'shared-or-not-owned-by-this-individual', { scope: { workspaceId: policy.workspaceId, sessionId: policy.sessionId } }));
        else if (view.phase === 'active') {
          const policyScope = { workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: policy.contextAudience ?? 'owner' };
          const result = await life.pause(policyScope, { confirm: true });
          const after = await life.viewState(policyScope);
          items.push(result?.ok && after?.phase === 'paused'
            ? { key: 'life', module: 'life', status: 'paused', reason: null, scope: { workspaceId: policy.workspaceId, sessionId: policy.sessionId }, policyScope, versionAfter: after.authorization?.version ?? null }
            : failItem('life', 'life', 'failed', result?.code ?? 'life-pause-readback-failed'));
        } else if (view.phase === 'paused') {
          items.push({ key: 'life', module: 'life', status: 'already-paused', reason: null, scope: { workspaceId: policy.workspaceId, sessionId: policy.sessionId }, policyScope: { workspaceId: policy.workspaceId, sessionId: policy.sessionId, contextAudience: policy.contextAudience ?? 'owner' }, versionAfter: view.authorization?.version ?? null, alreadyPausedBeforeBatch: true });
        } else items.push(failItem('life', 'life', 'skipped', 'not-active', { scope: { workspaceId: policy.workspaceId, sessionId: policy.sessionId } }));
      } catch (error) { items.push(failItem('life', 'life', 'unknown', error?.code ?? 'life-pause-failed')); }
    }

    // Scoped modules.
    for (const liveScope of liveScopes) {
      const key = scopeKey(liveScope);
      if (gProactive && wanted(`G-proactive:${key}`)) {
        try {
          const view = await gProactive.view({ ...liveScope, contextAudience: 'owner' });
          if (!view?.ok) items.push(failItem('G-proactive', `G-proactive:${key}`, 'unknown', view?.code ?? 'g-proactive-view-unavailable', { scope: liveScope }));
          else if (view.phase === 'active') {
            const result = await gProactive.pause(liveScope, { confirm: true, expectedVersion: view.authorization?.version });
            const after = await gProactive.view({ ...liveScope, contextAudience: 'owner' });
            items.push(result?.ok && after?.phase === 'paused'
              ? { key: `G-proactive:${key}`, module: 'G-proactive', status: 'paused', reason: null, scope: liveScope, versionAfter: after.authorization?.version ?? null }
              : failItem('G-proactive', `G-proactive:${key}`, 'failed', result?.code ?? 'g-proactive-pause-readback-failed', { scope: liveScope }));
          } else if (view.phase === 'paused') {
            items.push({ key: `G-proactive:${key}`, module: 'G-proactive', status: 'already-paused', reason: null, scope: liveScope, versionAfter: view.authorization?.version ?? null, alreadyPausedBeforeBatch: true });
          } else items.push(failItem('G-proactive', `G-proactive:${key}`, 'skipped', 'not-active', { scope: liveScope }));
        } catch (error) { items.push(failItem('G-proactive', `G-proactive:${key}`, 'unknown', error?.code ?? 'g-proactive-pause-failed', { scope: liveScope })); }
      }
      if (gContact && wanted(`G-contact:${key}`)) {
        try {
          const status = await gContact.status({ ...liveScope, contextAudience: 'owner' });
          if (!status?.ok) items.push(failItem('G-contact', `G-contact:${key}`, 'unknown', status?.code ?? 'g-contact-status-unavailable', { scope: liveScope }));
          else if (!status.configured) items.push(failItem('G-contact', `G-contact:${key}`, 'skipped', 'not-configured', { scope: liveScope }));
          else if (status.phase === 'active') {
            const result = await gContact.pause({ ...liveScope, contextAudience: 'owner' }, { confirm: true, expectedVersion: status.authorization?.version });
            const after = await gContact.status({ ...liveScope, contextAudience: 'owner' });
            items.push(result?.ok && after?.phase === 'paused'
              ? { key: `G-contact:${key}`, module: 'G-contact', status: 'paused', reason: null, scope: liveScope, versionAfter: after.authorization?.version ?? null }
              : failItem('G-contact', `G-contact:${key}`, 'failed', result?.code ?? 'g-contact-pause-readback-failed', { scope: liveScope }));
          } else if (status.phase === 'paused') {
            items.push({ key: `G-contact:${key}`, module: 'G-contact', status: 'already-paused', reason: null, scope: liveScope, versionAfter: status.authorization?.version ?? null, alreadyPausedBeforeBatch: true });
          } else items.push(failItem('G-contact', `G-contact:${key}`, 'skipped', 'not-active', { scope: liveScope }));
        } catch (error) { items.push(failItem('G-contact', `G-contact:${key}`, 'unknown', error?.code ?? 'g-contact-pause-failed', { scope: liveScope })); }
      }
      if (jKnowledge) {
        try {
          const listed = jKnowledge.learningList({ ...liveScope, contextAudience: 'owner' });
          if (!listed?.ok) items.push(failItem('J', `J:${key}`, 'unknown', listed?.code ?? 'j-learning-list-unavailable', { scope: liveScope }));
          else {
            const directions = (listed.items ?? []).filter((direction) => direction.sessionId === liveScope.sessionId);
            if (directions.length === 0) {
              // No learning direction exists; no item is needed for an empty module.
            }
            for (const direction of directions) {
              const directionKey = `J:${key}:${direction.id}`;
              if (!wanted(directionKey)) continue;
              if (direction.status === 'active') {
                const paused = jKnowledge.learningSetStatus({ ...liveScope, contextAudience: 'owner' }, direction.id, 'paused');
                items.push(paused?.ok && paused?.direction?.status === 'paused'
                  ? { key: `J:${key}:${direction.id}`, module: 'J', status: 'paused', targetId: direction.id, reason: null, scope: liveScope, versionAfter: paused.direction.version ?? null }
                  : failItem('J', `J:${key}:${direction.id}`, 'failed', paused?.code ?? 'j-learning-pause-readback-failed', { scope: liveScope }));
              } else if (direction.status === 'paused') {
                items.push({ key: `J:${key}:${direction.id}`, module: 'J', status: 'already-paused', targetId: direction.id, reason: null, scope: liveScope, versionAfter: direction.version ?? null, alreadyPausedBeforeBatch: true });
              }
            }
          }
        } catch (error) { items.push(failItem('J', `J:${key}`, 'unknown', error?.code ?? 'j-learning-pause-failed', { scope: liveScope })); }
      }
    }

    if (global) {
      if (wanted('F:timed-review')) items.push(failItem('F', 'F:timed-review', 'skipped', 'not-pausable', { scope: 'installation' }));
      if (wanted('H:auto-policy')) items.push(failItem('H', 'H:auto-policy', 'skipped', 'policy-only-no-pause-capability', { scope: 'installation' }));
    } else {
      if (wanted('G-contact:external-channels')) items.push(failItem('G-contact', 'G-contact:external-channels', 'skipped', 'external-channels-not-connected', { scope: 'installation' }));
    }
    return { ok: true, items };
  }

  async function resumeRuntime({ items = [] } = {}) {
    const results = [];
    for (const item of items) {
      const base = { key: item.key, module: item.module, scope: item.scope ?? null, targetId: item.targetId ?? null };
      if (item.status !== 'paused') {
        results.push({ ...base, status: 'skipped', reason: item.status === 'already-paused' ? 'already-paused-before-this-batch' : (item.reason ?? 'not-paused-by-this-batch') });
        continue;
      }
      try {
        if (item.module === 'A') {
          const view = await heartbeat.viewState();
          const activation = view?.activation ?? view?.authorization ?? null;
          if (activation?.status !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && item.versionAfter !== null && (activation.authorizationVersion ?? activation.version) !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = await heartbeat.resume({ confirmation: dashboardConfirmation });
          const after = await heartbeat.viewState();
          const a = after?.activation ?? after?.authorization ?? null;
          results.push(resumed?.ok && a?.status === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'heartbeat-resume-readback-failed' });
        } else if (item.module === 'autonomy') {
          const view = autonomy.viewState();
          if (view?.phase !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && view.authorization?.version !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = autonomy.resume({ confirm: true });
          results.push(resumed?.ok && autonomy.viewState()?.phase === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'autonomy-resume-readback-failed' });
        } else if (item.module === 'life') {
          const view = await life.viewState(item.policyScope ?? null);
          if (view?.phase !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && view.authorization?.version !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = await life.resume(item.policyScope ?? null, { confirm: true });
          const after = await life.viewState(item.policyScope ?? null);
          results.push(resumed?.ok && after?.phase === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'life-resume-readback-failed' });
        } else if (item.module === 'G-proactive') {
          const scope = { workspaceId: item.scope.workspaceId, sessionId: item.scope.sessionId, contextAudience: 'owner' };
          const view = await gProactive.view(scope);
          if (view?.phase !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && view.authorization?.version !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = await gProactive.resume(scope, { confirm: true, expectedVersion: item.versionAfter });
          const after = await gProactive.view(scope);
          results.push(resumed?.ok && after?.phase === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'g-proactive-resume-readback-failed' });
        } else if (item.module === 'G-contact') {
          const scope = { workspaceId: item.scope.workspaceId, sessionId: item.scope.sessionId, contextAudience: 'owner' };
          const status = await gContact.status(scope);
          if (status?.phase !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && status.authorization?.version !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = await gContact.resume(scope, { confirm: true });
          const after = await gContact.status(scope);
          results.push(resumed?.ok && after?.phase === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'g-contact-resume-readback-failed' });
        } else if (item.module === 'J') {
          const scope = { workspaceId: item.scope.workspaceId, sessionId: item.scope.sessionId, contextAudience: 'owner' };
          const listed = jKnowledge.learningList(scope);
          const direction = listed?.ok ? (listed.items ?? []).find((entry) => entry.id === item.targetId && entry.sessionId === scope.sessionId) ?? null : null;
          if (!direction) { results.push({ ...base, status: 'skipped', reason: 'direction-not-found' }); continue; }
          if (direction.status !== 'paused') { results.push({ ...base, status: 'skipped', reason: 'not-paused' }); continue; }
          if (item.versionAfter !== undefined && direction.version !== item.versionAfter) { results.push({ ...base, status: 'skipped', reason: 'version-changed' }); continue; }
          const resumed = jKnowledge.learningSetStatus(scope, direction.id, 'active');
          results.push(resumed?.ok && resumed?.direction?.status === 'active' ? { ...base, status: 'resumed' } : { ...base, status: 'failed', reason: resumed?.code ?? 'j-learning-resume-readback-failed' });
        } else {
          results.push({ ...base, status: 'skipped', reason: 'no-resume-capability' });
        }
      } catch (error) { results.push({ ...base, status: 'failed', reason: error?.code ?? 'resume-failed' }); }
    }
    return { ok: true, items: results };
  }

  return { pauseRuntime, resumeRuntime };
}
