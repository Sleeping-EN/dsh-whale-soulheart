/**
 * 4.16.1 Q607/Q608 control and authorization aggregation.
 *
 * This service owns no timer, file or business ledger. It resolves the exact
 * foreground view through the Host console directory, delegates pause/resume to
 * the existing module services, verifies their readback, and keeps only a
 * bounded in-memory record of this session's own pause batch. A restart loses
 * that record on purpose: paused authorizations stay paused and are never
 * auto-resumed by a guess.
 */
const OWNER = 'owner';

function ok(value) { return value && typeof value === 'object' && value.ok === true; }
function codeOf(value, fallback) { return typeof value?.code === 'string' ? value.code : fallback; }
function numberOrNull(value) { return Number.isInteger(value) ? value : null; }

function scopeView(scope) {
  return {
    workspaceId: scope.workspaceId ?? null,
    sessionId: scope.sessionId ?? null,
    contextAudience: scope.contextAudience ?? OWNER,
  };
}

function grantStatus({ revoked, expiresAt, active, nowMs }) {
  if (revoked) return 'revoked';
  if (active === false) return 'expired-or-inactive';
  if (typeof expiresAt === 'string' && expiresAt) {
    const at = Date.parse(expiresAt);
    if (Number.isFinite(at) && at <= nowMs) return 'expired';
  }
  return active === true ? 'active' : 'unknown';
}

export function createControlService({
  consoleViews, resolveDiaryScope, gProactive, gContact, jKnowledge, hMemory, heartbeat = null,
  now = () => Date.now(), maxBatches = 20,
} = {}) {
  const batches = [];

  function fail(code, extra = {}) { return { ok: false, code, ...extra }; }

  async function resolveScope(payload) {
    if (!consoleViews || typeof consoleViews.resolveView !== 'function') return fail('view-resolution-unavailable');
    if (typeof payload?.viewId !== 'string' || !payload.viewId) return fail('view-required');
    if (typeof resolveDiaryScope !== 'function') return fail('scope-resolver-unavailable');
    if (typeof payload.viewId === 'string') {
      const resolved = await consoleViews.resolveView(payload.viewId, {
        ...(Number.isInteger(payload.viewRevision) ? { targetRevision: payload.viewRevision } : {}),
      });
      if (!resolved?.ok) return resolved;
      if (!resolved.sessionId) return fail('scope-required', { reason: 'view-session-required' });
    }
    const verified = await resolveDiaryScope({
      viewId: payload.viewId,
      ...(Number.isInteger(payload.viewRevision) ? { viewRevision: payload.viewRevision } : {}),
      contextAudience: OWNER,
    });
    if (!verified?.ok) return verified;
    return {
      ok: true,
      viewId: payload.viewId,
      targetRevision: verified.bindingRevision ?? (Number.isInteger(payload.viewRevision) ? payload.viewRevision : null),
      scope: verified.scope,
      viewContext: verified.viewContext ?? null,
      hostWorkspaceId: verified.scope?.hostWorkspaceId ?? null,
    };
  }

  function targetSummary(resolved) {
    return {
      viewId: resolved.viewId ?? null,
      workspaceId: resolved.scope?.workspaceId ?? null,
      sessionId: resolved.scope?.sessionId ?? null,
      contextAudience: resolved.scope?.contextAudience ?? OWNER,
      targetRevision: numberOrNull(resolved.targetRevision),
      scopeLabel: 'current-view',
    };
  }

  function sameTarget(left, right) {
    return Boolean(left && right)
      && left.viewId === right.viewId
      && left.workspaceId === right.workspaceId
      && left.sessionId === right.sessionId
      && left.contextAudience === right.contextAudience
      && left.targetRevision === right.targetRevision;
  }

  function latestBatchFor(target) {
    for (let index = batches.length - 1; index >= 0; index -= 1) {
      if (sameTarget(batches[index].target, target)) return batches[index];
    }
    return null;
  }

  async function readActivities(scope) {
    const activities = [];
    if (gProactive) {
      const view = await gProactive.view(scope);
      if (ok(view)) {
        const phase = view.phase ?? 'unknown';
        const version = numberOrNull(view.authorization?.version);
        activities.push({
          id: 'g-proactive', module: 'G', label: 'G 主动沟通', labelEn: 'G proactive communication',
          phase, version, scope: scopeView(scope), pausable: phase === 'active', alreadyPaused: phase === 'paused',
          reason: phase === 'active' || phase === 'paused' ? null : (view.reason ?? phase),
          pauseMethod: 'g.pause', resumeMethod: 'g.resume',
        });
      } else {
        activities.push({
          id: 'g-proactive', module: 'G', label: 'G 主动沟通', labelEn: 'G proactive communication',
          phase: 'unknown', version: null, scope: scopeView(scope), pausable: false, reason: codeOf(view, 'unavailable'),
        });
      }
    } else {
      activities.push({
        id: 'g-proactive', module: 'G', label: 'G 主动沟通', labelEn: 'G proactive communication',
        phase: 'unknown', version: null, scope: scopeView(scope), pausable: false, reason: 'service-unavailable',
      });
    }
    if (gContact) {
      const status = await gContact.status(scope);
      if (ok(status)) {
        const phase = status.phase ?? 'unknown';
        activities.push({
          id: 'g-contact', module: 'G', label: 'G 联系通道', labelEn: 'G contact channel',
          phase, version: numberOrNull(status.authorization?.version), scope: scopeView(scope),
          pausable: phase === 'active', alreadyPaused: phase === 'paused',
          reason: phase === 'active' || phase === 'paused' ? null : phase,
          pauseMethod: 'gContact.pause', resumeMethod: 'gContact.resume',
        });
      } else {
        activities.push({
          id: 'g-contact', module: 'G', label: 'G 联系通道', labelEn: 'G contact channel',
          phase: 'unknown', version: null, scope: scopeView(scope), pausable: false, reason: codeOf(status, 'unavailable'),
        });
      }
    }
    if (jKnowledge) {
      const listed = jKnowledge.learningList(scope);
      if (ok(listed)) {
        for (const direction of listed.items ?? []) {
          if (direction.sessionId !== scope.sessionId) continue;
          const phase = direction.status;
          activities.push({
            id: `j-learning:${direction.id}`, module: 'J', targetId: direction.id,
            label: `J 学习：${direction.topic}`, labelEn: `J learning: ${direction.topic}`,
            phase, version: numberOrNull(direction.version), scope: scopeView(scope),
            pausable: phase === 'active', alreadyPaused: phase === 'paused',
            reason: phase === 'active' || phase === 'paused' ? null : phase,
            pauseMethod: 'j.learningStatus', resumeMethod: 'j.learningStatus',
          });
        }
      }
    }
    // Explicit non-pauseable items: installation-wide or not scoped enough to
    // prove that stopping them would affect only this individual.
    activities.push(
      {
        id: 'a-heartbeat', module: 'A', label: 'A 内部心跳（安装级）', labelEn: 'A internal heartbeat (installation-wide)',
        phase: 'not-included', version: null, scope: { scopeLabel: 'installation' }, pausable: false,
        reason: 'installation-global-cannot-target-one-individual',
      },
      {
        id: 'autonomy', module: null, label: '自主行为策略（安装级单例）', labelEn: 'Autonomy policy (installation singleton)',
        phase: 'not-included', version: null, scope: { scopeLabel: 'installation' }, pausable: false,
        reason: 'pause-api-has-no-target-guard',
      },
      {
        id: 'autonomous-life', module: null, label: '自主生活（目标写在策略内）', labelEn: 'Autonomous life (target inside policy)',
        phase: 'not-included', version: null, scope: { scopeLabel: 'installation' }, pausable: false,
        reason: 'pause-api-has-no-target-guard',
      },
      {
        id: 'h-auto', module: 'H', label: 'H 自动回顾与上下文（策略开关）', labelEn: 'H autonomous review/context (policy switches)',
        phase: 'policy-only', version: null, scope: { scopeLabel: 'workspace' }, pausable: false, reason: 'no-pause-capability',
      },
      {
        id: 'f-timed-review', module: 'F', label: 'F 定时回顾（只能取消计划）', labelEn: 'F timed review (plan can only be cancelled)',
        phase: 'not-pauseable', version: null, scope: { scopeLabel: 'current-view' }, pausable: false, reason: 'cancel-is-not-pause',
      },
    );
    return activities;
  }

  function findDirection(scope, directionId) {
    if (!jKnowledge) return null;
    const listed = jKnowledge.learningList(scope);
    if (!ok(listed)) return null;
    return (listed.items ?? []).find((item) => item.id === directionId) ?? null;
  }

  async function pauseOne(scope, activity) {
    if (activity.module === 'J') {
      const current = findDirection(scope, activity.targetId);
      if (!current || current.sessionId !== scope.sessionId) return { status: 'not-owned', code: 'direction-not-owned' };
      if (current.status !== 'active') return { status: 'skipped', code: 'not-active', phase: current.status };
      const paused = jKnowledge.learningSetStatus(scope, activity.targetId, 'paused');
      if (!ok(paused) || paused.direction?.status !== 'paused') return { status: 'failed', code: codeOf(paused, 'j-pause-failed') };
      return {
        status: 'paused', module: 'J', activityId: activity.id, targetId: activity.targetId,
        versionBefore: numberOrNull(current.version), versionAfter: numberOrNull(paused.direction?.version),
      };
    }
    if (activity.module === 'G' && activity.id === 'g-proactive') {
      const paused = await gProactive.pause(scope, { confirm: true, expectedVersion: activity.version });
      if (!ok(paused)) return { status: 'failed', code: codeOf(paused, 'g-pause-failed') };
      const checked = await gProactive.view(scope);
      if (!ok(checked) || checked.phase !== 'paused') return { status: 'failed', code: codeOf(checked, 'g-pause-readback-failed') };
      return {
        status: 'paused', module: 'G', activityId: activity.id, versionBefore: activity.version,
        versionAfter: numberOrNull(checked.authorization?.version),
      };
    }
    if (activity.module === 'G' && activity.id === 'g-contact') {
      const paused = await gContact.pause(scope, { confirm: true, expectedVersion: activity.version });
      if (!ok(paused)) return { status: 'failed', code: codeOf(paused, 'g-contact-pause-failed') };
      const checked = await gContact.status(scope);
      if (!ok(checked) || checked.phase !== 'paused') return { status: 'failed', code: codeOf(checked, 'g-contact-pause-readback-failed') };
      return {
        status: 'paused', module: 'G', activityId: activity.id, versionBefore: activity.version,
        versionAfter: numberOrNull(checked.authorization?.version),
      };
    }
    return { status: 'skipped', code: 'no-pause-capability' };
  }

  async function pauseCurrent(payload = {}) {
    if (payload?.confirm !== true) return fail('confirmation-required');
    const resolved = await resolveScope(payload);
    if (!resolved.ok) return resolved;
    const target = targetSummary(resolved);
    const activities = await readActivities(resolved.scope);
    const items = [];
    for (const activity of activities) {
      if (!activity.pausable) {
        if (activity.alreadyPaused) {
          items.push({ activityId: activity.id, module: activity.module, status: 'already-paused', version: activity.version });
        } else {
          items.push({ activityId: activity.id, module: activity.module, status: 'not-pausable', code: activity.reason });
        }
        continue;
      }
      try {
        const outcome = await pauseOne(resolved.scope, activity);
        items.push({ activityId: activity.id, module: activity.module, ...outcome });
      } catch (error) {
        items.push({ status: 'failed', activityId: activity.id, module: activity.module, code: error?.code ?? 'pause-failed' });
      }
    }
    const pausedItems = items.filter((item) => item.status === 'paused');
    let pauseId = null;
    if (pausedItems.length > 0) {
      pauseId = `ctl_${now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      batches.push({
        pauseId, createdAt: now(), target,
        items: pausedItems.map((item) => ({
          module: item.module, activityId: item.activityId, targetId: item.targetId ?? null,
          versionAfter: item.versionAfter,
        })),
        consumed: false,
      });
      while (batches.length > maxBatches) batches.shift();
    }
    const failures = items.filter((item) => item.status === 'failed');
    return {
      ok: true, pauseId, target, activities: items,
      pausedCount: pausedItems.length, failedCount: failures.length, partial: failures.length > 0,
      recordPersisted: false,
      note: 'Pause state is stored by each existing module. Only this in-memory batch may be resumed here; a restart never auto-resumes.',
    };
  }

  async function resumeItem(scope, item) {
    if (item.module === 'J') {
      const current = findDirection(scope, item.targetId);
      if (!current) return { status: 'not-owned', code: 'direction-not-owned' };
      if (current.sessionId !== scope.sessionId) return { status: 'not-owned', code: 'direction-not-owned' };
      if (current.status !== 'paused') return { status: 'skipped', code: 'not-paused', phase: current.status };
      if (numberOrNull(current.version) !== item.versionAfter) return { status: 'skipped', code: 'version-changed' };
      const resumed = jKnowledge.learningSetStatus(scope, item.targetId, 'active');
      if (!ok(resumed) || resumed.direction?.status !== 'active') return { status: 'failed', code: codeOf(resumed, 'j-resume-failed') };
      return { status: 'resumed', module: 'J', activityId: item.activityId, version: numberOrNull(resumed.direction?.version) };
    }
    if (item.module === 'G' && item.activityId === 'g-proactive') {
      const current = await gProactive.view(scope);
      if (!ok(current)) return { status: 'failed', code: codeOf(current, 'g-reread-failed') };
      if (current.phase !== 'paused') return { status: 'skipped', code: 'not-paused', phase: current.phase };
      if (numberOrNull(current.authorization?.version) !== item.versionAfter) return { status: 'skipped', code: 'version-changed' };
      const resumed = await gProactive.resume(scope, { confirm: true, expectedVersion: item.versionAfter });
      if (!ok(resumed)) return { status: 'failed', code: codeOf(resumed, 'g-resume-failed') };
      const checked = await gProactive.view(scope);
      if (!ok(checked) || checked.phase !== 'active') return { status: 'failed', code: codeOf(checked, 'g-resume-readback-failed') };
      return { status: 'resumed', module: 'G', activityId: item.activityId, version: numberOrNull(checked.authorization?.version) };
    }
    if (item.module === 'G' && item.activityId === 'g-contact') {
      const current = await gContact.status(scope);
      if (!ok(current)) return { status: 'failed', code: codeOf(current, 'g-contact-reread-failed') };
      if (current.phase !== 'paused') return { status: 'skipped', code: 'not-paused', phase: current.phase };
      if (numberOrNull(current.authorization?.version) !== item.versionAfter) return { status: 'skipped', code: 'version-changed' };
      const resumed = await gContact.resume(scope, { confirm: true });
      if (!ok(resumed)) return { status: 'failed', code: codeOf(resumed, 'g-contact-resume-failed') };
      const checked = await gContact.status(scope);
      if (!ok(checked) || checked.phase !== 'active') return { status: 'failed', code: codeOf(checked, 'g-contact-resume-readback-failed') };
      return { status: 'resumed', module: 'G', activityId: item.activityId, version: numberOrNull(checked.authorization?.version) };
    }
    return { status: 'skipped', code: 'no-resume-capability' };
  }

  async function resumeLast(payload = {}) {
    if (payload?.confirm !== true) return fail('confirmation-required');
    const resolved = await resolveScope(payload);
    if (!resolved.ok) return resolved;
    const target = targetSummary(resolved);
    const pauseId = typeof payload?.pauseId === 'string' && payload.pauseId.trim() ? payload.pauseId.trim() : null;
    if (!pauseId) return { ...fail('pause-id-required', { target }), resumedCount: 0 };
    if (!Number.isInteger(target.targetRevision)) {
      return { ...fail('pause-target-changed', { target, pauseId }), resumedCount: 0 };
    }
    const batch = batches.find((entry) => entry.pauseId === pauseId) ?? null;
    if (!batch) return { ...fail('pause-record-lost', { target, pauseId }), resumedCount: 0 };
    if (!sameTarget(batch.target, target)) {
      return { ...fail('pause-target-changed', { target, pauseId }), resumedCount: 0 };
    }
    if (batch.consumed) {
      return { ...fail('pause-already-consumed', { target, pauseId }), resumedCount: 0 };
    }
    const latest = latestBatchFor(target);
    if (latest && latest.pauseId !== batch.pauseId) {
      return { ...fail('pause-superseded', { target, pauseId, currentPauseId: latest.pauseId }), resumedCount: 0 };
    }
    batch.consumed = true;
    const items = [];
    for (const item of batch.items) {
      try {
        const outcome = await resumeItem(resolved.scope, item);
        items.push({ activityId: item.activityId, module: item.module, ...outcome });
      }
      catch (error) { items.push({ status: 'failed', module: item.module, activityId: item.activityId, code: error?.code ?? 'resume-failed' }); }
    }
    const resumed = items.filter((item) => item.status === 'resumed');
    return {
      ok: true, pauseId: batch.pauseId, target, items,
      resumedCount: resumed.length, skippedCount: items.filter((item) => item.status === 'skipped' || item.status === 'not-owned').length,
      failedCount: items.filter((item) => item.status === 'failed').length,
      partial: items.some((item) => item.status !== 'resumed'),
      note: 'Only items paused by this exact batch, still paused at the recorded version, are resumed.',
    };
  }

  async function status(payload = {}) {
    const resolved = await resolveScope(payload);
    if (!resolved.ok) return resolved;
    const activities = await readActivities(resolved.scope);
    const target = targetSummary(resolved);
    const latest = latestBatchFor(target);
    return {
      ok: true, target, activities,
      lastPause: latest ? {
        pauseId: latest.pauseId, consumed: latest.consumed, itemCount: latest.items.length,
        targetRevision: latest.target.targetRevision,
      } : null,
      recordPersisted: false,
      capabilities: { pauseCurrent: true, resumeLast: true, grants: true },
    };
  }

  async function grants(payload = {}) {
    const resolved = await resolveScope(payload);
    if (!resolved.ok) return resolved;
    const scope = resolved.scope;
    const target = targetSummary(resolved);
    const nowMs = now();
    const items = [];
    const sources = [];
    const includeRevoked = payload.includeRevoked === true;
    const read = async (name, fn) => {
      try { const value = await fn(); sources.push({ source: name, ok: ok(value), code: ok(value) ? null : codeOf(value, 'unavailable') }); return value; }
      catch (error) { sources.push({ source: name, ok: false, code: error?.code ?? 'unavailable' }); return null; }
    };

    const hGrants = await read('h.grants', () => hMemory?.grants?.(scope));
    if (ok(hGrants)) {
      for (const g of hGrants.items ?? []) {
        const status = grantStatus({ revoked: Boolean(g.revokedAt) || g.status === 'revoked', expiresAt: g.expiresAt, active: true, nowMs });
        if (!includeRevoked && status === 'revoked') continue;
        items.push({
          grantId: `h:${g.id}`, module: 'H', object: `H 记忆（${g.subjectId ?? 'unknown subject'}）`,
          purpose: { known: Array.isArray(g.purposes), values: g.purposes ?? null },
          scope: { kind: 'workspace', ...scopeView(scope) }, expiry: { known: true, expiresAt: g.expiresAt ?? null },
          status, version: g.epoch ?? null, source: 'h.grants', readback: 'h.grants',
          revoke: { rpc: 'h.revokeGrant', requiresConfirm: false, requiresPreview: false, params: { grantId: g.id, scope: scopeView(scope), workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: OWNER } },
        });
      }
    }
    const jGrants = await read('j.grants', () => jKnowledge?.grants?.(scope));
    if (ok(jGrants)) {
      for (const g of jGrants.items ?? []) {
        const status = grantStatus({ revoked: Boolean(g.revokedAt), expiresAt: g.expiresAt, active: g.active, nowMs });
        if (!includeRevoked && status === 'revoked') continue;
        items.push({
          grantId: `j:${g.id}`, module: 'J', object: `J 知识（${g.subjectId ?? 'unknown subject'}）`,
          purpose: { known: Array.isArray(g.purposes), values: g.purposes ?? null },
          scope: { kind: 'workspace', ...scopeView(scope) }, expiry: { known: true, expiresAt: g.expiresAt ?? null },
          status, version: null, source: 'j.grants', readback: 'j.grants',
          revoke: { rpc: 'j.revokeGrant', requiresConfirm: false, requiresPreview: false, params: { grantId: g.id, scope: scopeView(scope), workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: OWNER } },
        });
      }
    }
    const h416 = await read('h416.providerStatus', () => hMemory?.h416?.providerStatus?.(scope));
    const h416Preauths = ok(h416)
      ? (Array.isArray(h416.activePreauth) ? h416.activePreauth : (h416.activePreauth ? [h416.activePreauth] : []))
      : [];
    for (const g of h416Preauths) {
      items.push({
        grantId: `h416:${g.id ?? g.authorizationId ?? 'preauth'}`, module: 'H', object: `H 旧提供者接管预授权${g.action ? `（${g.action}）` : ''}`,
        purpose: { known: true, values: [g.action ?? 'takeover-on-offline'] },
        scope: { kind: 'workspace', ...scopeView(scope) }, expiry: { known: typeof g.expiresAt === 'string' || g.expiresAt === null, expiresAt: g.expiresAt ?? null },
        status: grantStatus({ revoked: false, expiresAt: g.expiresAt ?? null, active: true, nowMs }),
        version: null, source: 'h416.providerStatus.activePreauth', readback: 'h416.providerStatus',
        revoke: { rpc: 'h416.preauthorizeRevoke', requiresConfirm: false, requiresPreview: false, params: { authorizationId: g.id ?? g.authorizationId, scope: scopeView(scope), workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: OWNER } },
      });
    }
    const owner = await read('console.ownerView', () => consoleViews?.ownerView?.());
    if (ok(owner)) {
      const cat = await read('console.catalog', () => consoleViews?.catalog?.());
      const view = ok(cat) ? (cat.views ?? []).find((entry) => entry.viewId === target.viewId) : null;
      const fishId = view?.fishId ?? null;
      for (const g of owner.displayGrants ?? []) {
        if (fishId && g.fishId !== fishId) continue;
        if ((g.viewId ?? null) !== null && g.viewId !== target.viewId) continue;
        const status = g.revokedAt ? 'revoked' : 'active';
        if (!includeRevoked && status === 'revoked') continue;
        items.push({
          grantId: `display:${g.grantId}`, module: 'console', object: '总览展示字段的 Agent 修改授权',
          purpose: { known: true, values: [Object.keys(g.fields ?? {}).join(', ')].filter(Boolean) },
          scope: { kind: g.viewId ? 'view' : 'fish', workspaceId: target.workspaceId, sessionId: target.sessionId, viewId: g.viewId ?? null, fishId: g.fishId ?? null },
          expiry: { known: false, expiresAt: null }, status, version: owner.directoryRevision ?? null,
          source: 'console.ownerView.displayGrants', readback: 'console.ownerView',
          revoke: { rpc: 'console.setDisplayGrant', requiresConfirm: false, requiresPreview: false, params: { grant: false, grantId: g.grantId, expectedDirectoryRevision: owner.directoryRevision } },
        });
      }
    }
    const gView = await read('g.status', () => gProactive?.view?.(scope));
    if (ok(gView) && gView.policy && gView.authorization?.status !== 'off') {
      items.push({
        grantId: `g:${target.viewId}`, module: 'G', object: 'G 主动沟通策略与本地提醒授权',
        purpose: { known: true, values: Array.isArray(gView.policy.allowedActions) ? gView.policy.allowedActions : ['policy'] },
        scope: { kind: 'view', ...scopeView(scope) }, expiry: { known: false, expiresAt: null },
        status: gView.authorization?.status ?? 'unknown', version: numberOrNull(gView.authorization?.version),
        source: 'g.view', readback: 'g.view', revoke: null,
        revokeEntry: { tab: 'g', note: 'Use the G policy controls; stop requires a new preview and never resumes without re-authorization.' },
      });
    }
    const gContact = await read('gContact.status', () => gContactServiceStatus(scope));
    if (ok(gContact) && gContact.configured && gContact.phase !== 'off') {
      items.push({
        grantId: `g-contact:${target.viewId}`, module: 'G', object: 'G 联系通道授权',
        purpose: { known: true, values: Array.isArray(gContact.policy?.sources) ? gContact.policy.sources : ['contact'] },
        scope: { kind: 'view', ...scopeView(scope) }, expiry: { known: false, expiresAt: null },
        status: gContact.phase, version: numberOrNull(gContact.authorization?.version),
        source: 'gContact.status', readback: 'gContact.status', revoke: null,
        revokeEntry: { tab: 'g', note: 'Stopping the contact channel requires the existing preview/apply flow.' },
      });
    }
    const hb = heartbeat && typeof heartbeat.viewState === 'function' ? await read('heartbeat.viewState', () => heartbeat.viewState(scope)) : null;
    if (ok(hb) && hb.activation && hb.activation.sessionId === scope.sessionId) {
      const a = hb.activation;
      items.push({
        grantId: `heartbeat:${a.activationId ?? 'current'}`, module: 'A', object: 'A 内部心跳（安装级）',
        purpose: { known: false, values: null }, scope: { kind: 'installation', sessionId: a.sessionId ?? null },
        expiry: { known: false, expiresAt: null }, status: a.status ?? 'unknown',
        version: a.authorizationVersion ?? null, source: 'heartbeat.viewState', readback: 'heartbeat.viewState',
        revoke: { rpc: 'heartbeat.cancel', requiresConfirm: true, requiresPreview: false, params: { confirm: true } },
      });
    }
    return {
      ok: true, target, items, sources, checkedAt: new Date(nowMs).toISOString(),
      includeRevoked, externalServicesNote: '外部模型、渠道和第三方服务是否保存或处理数据不受本插件控制；此处只列出 Soulheart 本地记录。',
      externalServicesNoteEn: 'External models, channels and third-party services are outside this plugin’s control; only local Soulheart records are listed here.',
    };
  }

  function gContactServiceStatus(scope) { return gContact?.status?.(scope); }

  function dispose() { batches.length = 0; }

  return { status, pauseCurrent, resumeLast, grants, dispose, __batches: batches };
}
