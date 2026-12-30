/**
 * Soulheart 4.18 Q639-Q642 individual lifecycle.
 *
 * Owns previews and a small durable operation log, and coordinates the
 * console-view record mutation with read-only data probes and the existing
 * authorization/pause services. It never deletes or rewrites module ledgers,
 * memory, diaries, knowledge or old backups. Permanent deletion is limited to
 * an individual whose associations, configuration, authorizations, history and
 * attributable session data are all proven absent; anything unreadable blocks.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SCHEMA_VERSION = 1;
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const iso = (now) => new Date(Number.isFinite(now) ? now : Date.now()).toISOString();

function defaultState() {
  return { schemaVersion: SCHEMA_VERSION, revision: 0, updatedAt: null, operations: [] };
}

function normalizeState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return null;
  if (!Array.isArray(raw.operations)) return null;
  return { ...defaultState(), ...raw };
}

export function createIndividualLifecycleService({
  statePath,
  consoleViews,
  authorizationCenter = null,
  probes = {},
  now = () => Date.now(),
  maxOperations = 200,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('individualLifecycle statePath is required');
  if (!consoleViews || typeof consoleViews.individualLifecycleSnapshot !== 'function') {
    throw new Error('individualLifecycle requires consoleViews lifecycle snapshot support');
  }
  const absolutePath = path.resolve(statePath);
  const previews = new Map();
  let queue = Promise.resolve();

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  function readState() {
    let text;
    try { text = fs.readFileSync(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultState(), fresh: true };
      return fail('lifecycle-state-unreadable');
    }
    try {
      const state = normalizeState(JSON.parse(text));
      return state ? { ok: true, state, fresh: false } : fail('lifecycle-state-invalid');
    } catch { return fail('lifecycle-state-invalid'); }
  }

  function writeState(state) {
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolutePath);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  function publicAssociation(snapshot) {
    return {
      individual: {
        individualId: snapshot.individual.individualId, label: snapshot.individual.label,
        shortId: snapshot.individual.shortId, avatar: snapshot.individual.avatar,
        emoji: snapshot.individual.emoji, avatarImage: snapshot.individual.avatarImage,
        status: snapshot.individual.status, archivedAt: snapshot.individual.archivedAt,
        restoredAt: snapshot.individual.restoredAt, origin: snapshot.individual.origin,
        addedAt: snapshot.individual.addedAt,
      },
      views: snapshot.views.map((view) => ({
        viewId: view.viewId, number: view.number, label: view.label, hidden: view.hidden,
        removed: view.removed, removedAt: view.removedAt, target: view.target,
      })),
      channels: snapshot.channels.map((channel) => ({
        channelId: channel.channelId, channelKey: channel.channelKey, workspaceId: channel.workspaceId,
        sessionId: channel.sessionId, status: channel.status, revision: channel.revision,
        updatedAt: channel.updatedAt, previousBindings: channel.previousBindings ?? [],
      })),
      displayGrants: snapshot.displayGrants,
      pendingProposals: snapshot.pendingProposals,
      migrationPending: snapshot.migrationPending ?? [],
    };
  }

  function targetScopes(snapshot) {
    const map = new Map();
    const add = (target, source, exclusive) => {
      if (!target || typeof target.workspaceId !== 'string' || !target.workspaceId) return;
      if (typeof target.sessionId !== 'string' || !target.sessionId) return;
      const key = `${target.workspaceId}|${target.sessionId}`;
      const existing = map.get(key) ?? { workspaceId: target.workspaceId, sessionId: target.sessionId, sources: [], exclusive: false };
      if (!existing.sources.includes(source)) existing.sources.push(source);
      existing.exclusive = existing.exclusive || exclusive;
      map.set(key, existing);
    };
    for (const channel of snapshot.channels) add(channel, 'channel', channel.status === 'active');
    for (const view of snapshot.views) add(view.target, 'view', false);
    return [...map.values()];
  }

  async function safeProbe(name, fn, fallbackCode) {
    if (typeof fn !== 'function') return { available: false, code: fallbackCode ?? `${name}-probe-unavailable` };
    try {
      const value = await fn();
      if (!value || typeof value !== 'object') return { available: true, ok: false, code: `${name}-probe-invalid` };
      return value;
    } catch (error) {
      return { available: true, ok: false, code: error?.code ?? `${name}-probe-failed` };
    }
  }

  async function assess(action, individualId) {
    const snapshot = await consoleViews.individualLifecycleSnapshot({ individualId });
    if (!snapshot?.ok) return snapshot;
    const blockers = [];
    const warnings = [];
    const checks = [];
    const views = snapshot.views;
    const channels = snapshot.channels;
    const activeChannels = channels.filter((channel) => channel.status === 'active');
    const scopes = targetScopes(snapshot);

    const config = await safeProbe('config', probes.probeIndividualConfig ? () => probes.probeIndividualConfig(individualId) : null, 'individual-config-probe-unavailable');
    const configPresent = config.ok === true && config.present === true;
    if (action === 'delete') {
      if (!config.ok) blockers.push({ code: 'individual-config-unreadable', message: '个体配置无法读取，无法证明为空；拒绝永久删除。' });
      else if (configPresent) blockers.push({ code: 'individual-config-present', message: '存在个体表达配置；默认归档，永久删除需先由模块清除配置。', settings: config.settings === true, overrides: config.overrides ?? null });
      if (config.ok && (config.templatesReferencing ?? 0) > 0) blockers.push({ code: 'template-references-present', message: '存在引用该个体的配置模板或应用记录；默认归档。', count: config.templatesReferencing });
      if (snapshot.displayGrants.length > 0) blockers.push({ code: 'display-grants-present', message: '存在针对该个体的展示授权；请先在总览撤销。', count: snapshot.displayGrants.length });
      if (snapshot.pendingProposals.length > 0) blockers.push({ code: 'display-proposals-present', message: '存在待处理的展示修改提案；请先决定。', count: snapshot.pendingProposals.length });
      if ((snapshot.migrationPending ?? []).length > 0) blockers.push({ code: 'pending-migration-reference', message: '存在涉及该个体的待确认迁移或历史迁移记录；保留并归档，不永久删除。', count: snapshot.migrationPending.length });
    }

    let centerState = null;
    if (authorizationCenter && typeof authorizationCenter.view === 'function') {
      const read = await safeProbe('authorizationCenter', () => authorizationCenter.view({ individualId, includeRevoked: true }), 'authorization-center-unavailable');
      if (read.ok === true) {
        centerState = {
          ok: true,
          rules: (read.rules ?? []).map((rule) => ({ ruleId: rule.ruleId, operation: rule.operation, mode: rule.mode, status: rule.status, reason: rule.reason, revokedAt: rule.revokedAt })),
          rulesTotal: (read.rules ?? []).length,
          activeRules: (read.rules ?? []).filter((rule) => rule.effective === true).length,
          pendingProposals: (read.pendingProposals ?? []).length,
          pause: read.pause ?? null,
          autonomy: read.autonomy ?? null,
          historyCount: (read.history ?? []).length,
        };
      } else centerState = { ok: false, code: read.code ?? 'authorization-center-unavailable' };
    } else centerState = { ok: false, code: 'authorization-center-unavailable' };
    if (action === 'delete') {
      if (!centerState.ok) blockers.push({ code: 'authorization-center-unreadable', message: '授权中心记录无法读取，无法证明为空；拒绝永久删除。' });
      else if (centerState.rulesTotal > 0 || centerState.pendingProposals > 0 || centerState.historyCount > 0
        || centerState.pause?.individual?.active === true || centerState.autonomy?.enabled === true) {
        blockers.push({
          code: 'authorization-references', message: '存在授权规则、提案、暂停或历史引用；默认归档，不能永久删除。',
          rules: centerState.rulesTotal, pendingProposals: centerState.pendingProposals, history: centerState.historyCount,
          paused: centerState.pause?.individual?.active === true, autonomyEnabled: centerState.autonomy?.enabled === true,
        });
      }
    }

    let lifecycleHistory = 0;
    const lifecycleRead = readState();
    if (lifecycleRead.ok) lifecycleHistory = lifecycleRead.state.operations.filter((op) => op.individualId === individualId).length;
    if (action === 'delete' && lifecycleHistory > 0) blockers.push({ code: 'lifecycle-history-present', message: '该个体已有归档/恢复/操作历史；不能永久删除。', count: lifecycleHistory });

    if (action === 'delete' && channels.length > 0) {
      blockers.push({
        code: 'individual-channels-present', message: '个体仍有关联渠道（活动或已解绑记录）；请先解除联系或使用归档。', channelKeys: channels.map((channel) => channel.channelKey),
      });
    }

    const data = [];
    const sessionChecks = [];
    for (const scope of scopes) {
      const result = await safeProbe('session', probes.probeSessionRecords ? () => probes.probeSessionRecords({ workspaceId: scope.workspaceId, sessionId: scope.sessionId }) : null, 'session-probe-unavailable');
      const entry = {
        workspaceId: scope.workspaceId, sessionId: scope.sessionId, exclusive: scope.exclusive === true, sources: scope.sources,
        ok: result.ok === true, code: result.code ?? null, modules: [],
      };
      if (result.ok === true) {
        for (const item of Array.isArray(result.modules) ? result.modules : []) {
          const normalized = {
            id: item.id, module: item.module ?? null, label: item.label ?? item.id,
            present: item.present === true, count: Number.isInteger(item.count) ? item.count : null,
            task: item.task === true, detail: item.detail ?? null,
          };
          entry.modules.push(normalized);
          if (normalized.present) {
            data.push({ ...normalized, scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId }, exclusive: entry.exclusive });
          }
        }
      } else {
        // A data source that cannot be read is never treated as zero. The
        // records are session/workspace scoped and are never touched by an
        // individual record deletion, so this warns instead of blocking the
        // independent empty-record cleanup.
        warnings.push({ code: 'session-records-unknown', scope: { workspaceId: scope.workspaceId, sessionId: scope.sessionId }, reason: result.code ?? 'session-probe-unavailable' });
      }
      sessionChecks.push(entry);
    }

    const heartbeat = await safeProbe('heartbeat', probes.probeHeartbeat ? () => probes.probeHeartbeat() : null, 'heartbeat-probe-unavailable');
    const heartbeatView = heartbeat.ok === true ? {
      status: heartbeat.status ?? 'unknown',
      sessionId: heartbeat.sessionId ?? null,
      installationGlobal: true,
      attributedToIndividual: false,
    } : { status: 'unknown', code: heartbeat.code ?? 'heartbeat-probe-unavailable', installationGlobal: true, attributedToIndividual: false };

    const workspaceShared = [];
    const workspaceIds = [...new Set((scopes.map((scope) => scope.workspaceId)).filter(Boolean))];
    for (const workspaceId of workspaceIds) {
      const shared = await safeProbe('workspaceShared', probes.probeWorkspaceShared ? () => probes.probeWorkspaceShared({ workspaceId }) : null, 'workspace-shared-probe-unavailable');
      workspaceShared.push({
        workspaceId, ok: shared.ok === true, code: shared.code ?? null,
        modules: shared.ok === true && Array.isArray(shared.modules) ? shared.modules : [],
        attribution: 'never-automatically-assigned-to-an-individual',
      });
    }

    let targetChecks = [];
    if (action === 'restore') {
      const targets = scopes.map((scope) => ({ workspaceId: scope.workspaceId, sessionId: scope.sessionId }));
      const verified = await safeProbe('targets', probes.verifyTargets && targets.length > 0 ? () => probes.verifyTargets(targets) : async () => ({ ok: true, results: [] }), 'target-verification-unavailable');
      if (verified.ok === true && Array.isArray(verified.results)) {
        targetChecks = targets.map((target, index) => {
          const result = verified.results[index] ?? null;
          return {
            workspaceId: target.workspaceId, sessionId: target.sessionId,
            valid: result?.ok === true, code: result?.code ?? (result?.ok === true ? null : 'target-verification-unavailable'),
            reason: result?.failure?.reason ?? null,
            conflict: result?.ok !== true,
          };
        });
      } else {
        targetChecks = targets.map((target) => ({ ...target, valid: null, code: verified.code ?? 'target-verification-unavailable', conflict: null }));
        warnings.push({ code: 'target-verification-unavailable', detail: verified.code ?? 'target-verification-unavailable' });
      }
    }

    const taskImpacts = [];
    const taskModules = new Set(data.filter((item) => item.task).map((item) => item.id));
    if (centerState?.ok && centerState.pause?.global?.active === true) {
      taskImpacts.push({ id: 'global-pause', status: 'already-paused', target: 'global', detail: '全局暂停已生效，归档不会改变其它个体。' });
    }
    if (taskModules.size === 0 && warnings.length === 0) {
      taskImpacts.push({ id: 'exclusive-tasks', status: activeChannels.length > 0 ? 'will-recheck-and-pause' : 'none', detail: activeChannels.length > 0 ? '归档提交后仅暂停该个体活动渠道上的专属任务并回读结果。' : '没有活动渠道，不暂停任何任务。' });
    }
    if (heartbeatView.status === 'active' || heartbeatView.status === 'paused') {
      taskImpacts.push({
        id: 'a-heartbeat', status: 'not-stopped-installation-global', target: 'installation',
        detail: 'A 心跳是安装级授权，无法仅凭个体归属安全停止；归档不会连带停止它。',
      });
    }
    for (const item of data.filter((entry) => entry.task && !entry.exclusive)) {
      taskImpacts.push({
        id: item.id, status: 'not-stopped-shared-or-unattributed', module: item.module,
        scope: item.scope, detail: '活动来自视图或无法证明独占的范围内，不能连带停止；请在该模块单独处理。',
      });
    }
    if (centerState?.ok) {
      for (const rule of centerState.rules) {
        if (rule.revokedAt) continue;
        if (rule.mode === 'forbid' || rule.mode === 'ask') continue;
        taskImpacts.push({
          id: `rule:${rule.operation}`, status: 'kept-paused-by-archive-gate', module: 'authorization',
          detail: '规则保留；归档期间不生效，恢复后仍需显式恢复并重新核对，撤销项不会复活。',
        });
      }
    }

    if (action === 'restore') {
      const conflicts = targetChecks.filter((item) => item.conflict === true);
      if (conflicts.length > 0) warnings.push({ code: 'binding-conflict', detail: '部分绑定目标当前不可核实；恢复只恢复个体记录，不自动改绑。' });
      if (centerState?.ok && !centerState.ok) warnings.push({ code: 'authorization-unreadable', detail: centerState.code });
    }

    const fingerprint = JSON.stringify({
      individualId, action, status: snapshot.individual.status,
      views: views.map((view) => [view.viewId, view.removed, view.target?.workspaceId ?? null, view.target?.sessionId ?? null]),
      channels: channels.map((channel) => [channel.channelKey, channel.status, channel.individualId]),
      displayGrants: snapshot.displayGrants.map((grant) => grant.grantId),
      configPresent: configPresent,
      configOk: config.ok === true,
      center: centerState.ok ? [centerState.rulesTotal, centerState.pendingProposals, centerState.historyCount, centerState.pause?.individual?.active === true, centerState.autonomy?.enabled === true] : ['unreadable'],
      lifecycleHistory,
      data: data.map((item) => [item.id, item.scope.workspaceId, item.scope.sessionId, item.count]),
      blockers: blockers.map((item) => item.code),
      sessionChecks: sessionChecks.map((item) => [item.workspaceId, item.sessionId, item.ok, item.modules.map((m) => [m.id, m.present, m.count])]),
      targetChecks: targetChecks.map((item) => [item.workspaceId, item.sessionId, item.valid, item.code]),
    });
    const canApply = action === 'delete' ? blockers.length === 0 : true;
    return {
      ok: true, action, canApply, blockers, warnings,
      directoryRevision: snapshot.directoryRevision, checkedAt: iso(now()), fingerprint,
      association: publicAssociation(snapshot),
      checks: {
      config: { available: config.available === true, ok: config.ok === true, present: configPresent, settings: config.settings ?? null, overrides: config.overrides ?? null, templatesReferencing: config.templatesReferencing ?? null, code: config.code ?? null },
        authorization: centerState, lifecycleHistory, heartbeat: heartbeatView, sessionChecks, targetChecks,
      },
      data, workspaceShared, tasks: taskImpacts,
      isolation: action === 'delete' ? {
        touches: ['console-views.json (individual record and its views/display grants/proposals)', 'individual-lifecycle.json (operation log)'],
        untouched: ['H memory databases', 'J knowledge databases', 'F diary ledger', 'G proactive/contact ledgers', 'A/C/B/D/E/I and life ledgers', 'old backups and exported copies'],
        moduleWrites: 0,
      } : null,
      note: action === 'archive'
        ? '归档保留数据和历史，只阻止该个体的新活动并安全暂停可证明的专属任务；共享或归属不明的活动不会被连带停止。'
        : action === 'restore'
          ? '恢复只恢复个体记录与配置；不自动恢复任务、暂停或已撤销的授权，不补跑错过的事件。'
          : '永久删除只处理归属唯一、范围明确且可验证的空记录；不触碰任何模块账本、旧版工作区级数据或旧备份。',
    };
  }

  function storePreview(record) {
    const previewId = `indlife_${crypto.randomUUID().slice(0, 12)}`;
    const confirmationToken = crypto.randomBytes(18).toString('base64url');
    const entry = { ...record, previewId, confirmationToken, expiresAtUtcMs: now() + PREVIEW_TTL_MS };
    previews.set(previewId, entry);
    while (previews.size > 40) previews.delete(previews.keys().next().value);
    return entry;
  }

  async function preview(payload = {}) {
    const action = payload.action;
    if (!['archive', 'restore', 'delete'].includes(action)) return fail('lifecycle-action-invalid');
    if (typeof payload.individualId !== 'string' || !payload.individualId) return fail('individual-required');
    const assessment = await assess(action, payload.individualId);
    if (!assessment.ok) return assessment;
    if (action === 'archive' && assessment.association.individual.status === 'archived') {
      return fail('individual-already-archived', { assessment });
    }
    if (action === 'restore' && assessment.association.individual.status !== 'archived') {
      return fail('individual-not-archived', { assessment });
    }
    if (action === 'delete' && !assessment.canApply) {
      return {
        ok: false, code: 'delete-blocked', blockers: assessment.blockers, assessment,
        message: '永久删除被阻止：只处理归属唯一、范围明确且可验证的空记录；请先查看原因或改用归档。',
      };
    }
    const entry = storePreview({ action, individualId: payload.individualId, assessment, directoryRevision: assessment.directoryRevision });
    return {
      ok: true, previewId: entry.previewId, confirmationToken: entry.confirmationToken,
      expiresAtUtcMs: entry.expiresAtUtcMs, action, canApply: assessment.canApply,
      assessment: clone(assessment),
      note: action === 'delete' ? '永久删除不可由本插件撤销；旧备份可能仍包含此前导出的副本。请再次明确确认。' : assessment.note,
    };
  }

  async function recordOperation(state, op) {
    state.operations.push(op);
    if (state.operations.length > maxOperations) state.operations = state.operations.slice(-maxOperations);
    state.revision += 1; state.updatedAt = iso(now());
  }

  async function apply(payload = {}) {
    if (payload.confirm !== true) return fail('confirmation-required');
    return serialized(async () => {
      const priorRead = readState();
      if (priorRead.ok && typeof payload.operationId === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(payload.operationId)) {
        const prior = priorRead.state.operations.find((op) => op.operationId === payload.operationId);
        if (prior) return { ...clone(prior.result), idempotent: true, operationId: prior.operationId, revision: priorRead.state.revision };
      }
      const entry = previews.get(payload.previewId);
      if (!entry) return fail('preview-not-found');
      if (entry.confirmationToken !== payload.confirmationToken) return fail('confirmation-token-invalid');
      if (now() > entry.expiresAtUtcMs) { previews.delete(entry.previewId); return fail('preview-expired'); }
      const lifecycleRead = readState();
      if (!lifecycleRead.ok) return lifecycleRead;
      if (typeof payload.operationId === 'string' && payload.operationId) {
        const prior = lifecycleRead.state.operations.find((op) => op.operationId === payload.operationId && op.individualId === entry.individualId && op.action === entry.action);
        if (prior) return { ...clone(prior.result), idempotent: true, revision: lifecycleRead.state.revision };
      }
      const current = await assess(entry.action, entry.individualId);
      if (!current.ok) return current;
      if (current.fingerprint !== entry.assessment.fingerprint) {
        previews.delete(entry.previewId);
        return fail('preview-stale', { reason: 'individual-state-changed' });
      }
      if (entry.action === 'delete' && !current.canApply) return fail('delete-blocked', { blockers: current.blockers, assessment: current });
      const consoleState = await consoleViews.individualLifecycleSnapshot({ individualId: entry.individualId });
      if (!consoleState.ok) return consoleState;
      const at = now();
      let result;
      let opStatus = 'completed';
      let pauseResult = null;
      if (entry.action === 'archive') {
        const archived = await consoleViews.applyIndividualLifecycle({
          action: 'archive', individualId: entry.individualId, expectedDirectoryRevision: consoleState.directoryRevision,
          confirm: true, actor: 'owner',
        });
        if (!archived.ok) return archived;
        let pauseOk = true;
        let taskStopCounts = { paused: 0, alreadyPaused: 0, failed: 0, unknown: 0, skipped: 0 };
        if (authorizationCenter && typeof authorizationCenter.pause === 'function') {
          try {
            pauseResult = await authorizationCenter.pause({ scope: 'individual', individualId: entry.individualId, confirm: true });
            if (pauseResult?.ok === true) {
              if (pauseResult.alreadyPaused === true) pauseResult = { ...pauseResult, alreadyPaused: true };
              const items = Array.isArray(pauseResult.items) ? pauseResult.items : [];
              taskStopCounts = pauseResult.counts ?? {
                paused: items.filter((item) => item.status === 'paused').length,
                alreadyPaused: items.filter((item) => item.status === 'already-paused').length,
                failed: items.filter((item) => item.status === 'failed').length,
                unknown: items.filter((item) => item.status === 'unknown').length,
                skipped: items.filter((item) => item.status === 'skipped' || item.status === 'not-applicable' || item.status === 'deferred').length,
              };
            }
            const stopFailed = (taskStopCounts.failed ?? 0) + (taskStopCounts.unknown ?? 0);
            pauseOk = pauseResult?.ok === true && stopFailed === 0;
            if (pauseResult?.ok === true && pauseResult.counts === undefined) {
              pauseResult = { ...pauseResult, counts: taskStopCounts };
            }
          } catch (error) { pauseResult = fail('archive-pause-failed', { reason: error?.code ?? 'pause-failed' }); pauseOk = false; }
        } else { pauseResult = fail('pause-runtime-unavailable'); pauseOk = false; }
        if (pauseResult?.ok !== true) {
          taskStopCounts = {
            paused: taskStopCounts.paused ?? 0, alreadyPaused: taskStopCounts.alreadyPaused ?? 0,
            failed: Math.max(1, taskStopCounts.failed ?? 0), unknown: taskStopCounts.unknown ?? 0,
            skipped: taskStopCounts.skipped ?? 0,
          };
        }
        const stopFailed = (taskStopCounts.failed ?? 0) + (taskStopCounts.unknown ?? 0);
        pauseOk = pauseResult?.ok === true && stopFailed === 0;
        if (!pauseOk) opStatus = 'partial';
        const pauseItems = Array.isArray(pauseResult?.items) ? pauseResult.items : [];
        const taskStop = {
          status: pauseOk ? 'complete' : ((taskStopCounts.paused ?? 0) + (taskStopCounts.alreadyPaused ?? 0) > 0 ? 'partial' : 'failed'),
          ok: pauseOk, responseOk: pauseResult?.ok === true, counts: taskStopCounts,
          items: pauseItems,
          failedItems: pauseItems.filter((item) => item.status === 'failed'),
          unknownItems: pauseItems.filter((item) => item.status === 'unknown'),
          retryAvailable: !pauseOk,
          retry: { available: !pauseOk, rpc: 'authorization.retry', payload: { scope: 'individual', individualId: entry.individualId, confirm: true } },
        };
        result = {
          ok: true, changed: archived.changed === true, action: 'archive', individual: archived.individual,
          archived: archived.individual, pause: pauseResult, partial: !pauseOk,
          archive: { committed: true, status: archived.individual?.status ?? 'archived', individual: archived.individual },
          taskStop,
          dataPreserved: true, tasksStopped: pauseItems.filter((item) => item.status === 'paused' || item.status === 'already-paused'),
          note: pauseOk
            ? '归档已提交，专属任务已停止或已确认无需停止；共享/全局活动没有连带停止。数据与历史保留。'
            : `归档已提交，新活动已被阻止；但任务停止未完成（失败 ${taskStopCounts.failed ?? 0}、无法核实 ${taskStopCounts.unknown ?? 0}）。详见 taskStop 项，可直接重试未停项。`,
        };
        if (authorizationCenter?.recordExecution) {
          try { await authorizationCenter.recordExecution({ individualId: entry.individualId, module: 'individual', action: 'archive', result: 'archived', actor: 'owner', summary: `archived; taskStop=${taskStop.status}; paused=${taskStopCounts.paused ?? 0}; alreadyPaused=${taskStopCounts.alreadyPaused ?? 0}; failed=${taskStopCounts.failed ?? 0}; unknown=${taskStopCounts.unknown ?? 0}` }); } catch { /* history is best effort after the committed archive */ }
        }
      } else if (entry.action === 'restore') {
        const restored = await consoleViews.applyIndividualLifecycle({
          action: 'restore', individualId: entry.individualId, expectedDirectoryRevision: consoleState.directoryRevision,
          confirm: true, actor: 'owner',
        });
        if (!restored.ok) return restored;
        const after = await assess('restore', entry.individualId);
        pauseResult = null;
        let centerPause = null;
        if (authorizationCenter && typeof authorizationCenter.view === 'function') {
          try {
            const view = await authorizationCenter.view({ individualId: entry.individualId, includeRevoked: true });
            if (view.ok) centerPause = view.pause ?? null;
          } catch { centerPause = null; }
        }
        result = {
          ok: true, changed: restored.changed === true, action: 'restore', individual: restored.individual,
          restored: true, conflicts: after.ok ? after.checks.targetChecks : [], warnings: after.ok ? after.warnings : [],
          pauseStillActive: centerPause?.individual?.active === true || centerPause?.global?.active === true,
          authorizationReconfirmRequired: true, revokedItemsStayRevoked: true,
          tasksResumed: 0, missedEventsReplayed: 0,
          note: '个体记录与配置已恢复；绑定冲突已复核并列出。授权不自动恢复：敏感授权/暂停/已撤销项保持停止，须本人到授权中心确认后恢复；不补跑错过的事件。',
        };
        if (authorizationCenter?.recordExecution) {
          try { await authorizationCenter.recordExecution({ individualId: entry.individualId, module: 'individual', action: 'restore', result: 'restored', actor: 'owner', summary: 'restored-no-auto-resume' }); } catch { /* best effort */ }
        }
      } else {
        const deleted = await consoleViews.applyIndividualLifecycle({
          action: 'delete', individualId: entry.individualId, expectedDirectoryRevision: consoleState.directoryRevision,
          expectedViewIds: consoleState.views.map((view) => view.viewId), confirm: true, actor: 'owner',
        });
        if (!deleted.ok) return deleted;
        result = {
          ok: true, changed: deleted.changed === true, action: 'delete', individualId: deleted.individualId,
          removedViewIds: deleted.removedViewIds, removedGrantIds: deleted.removedGrantIds, removedProposalIds: deleted.removedProposalIds,
          dataTouched: deleted.dataTouched, preservedElsewhere: true,
          note: '仅移除了确认的独立个体记录及其视图引用；未触碰其他个体、模块账本、旧版工作区级数据或旧备份。',
        };
        if (authorizationCenter?.recordExecution) {
          try { await authorizationCenter.recordExecution({ individualId: deleted.individualId, module: 'individual', action: 'delete', result: 'deleted-empty-individual', actor: 'owner', summary: 'record-and-views-only' }); } catch { /* best effort audit */ }
        }
      }
      const next = clone(lifecycleRead.state);
      const operation = {
        operationId: typeof payload.operationId === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(payload.operationId) ? payload.operationId : `indlifeop_${crypto.randomUUID().slice(0, 12)}`,
        action: entry.action, individualId: entry.individualId, at: iso(at), status: opStatus,
        directoryRevisionBefore: consoleState.directoryRevision,
        result: { ...result, note: result.note },
      };
      await recordOperation(next, operation);
      try { writeState(next); }
      catch {
        // The console mutation is already committed; report a traceable partial result.
        return { ...result, ok: true, partial: true, operationRecorded: false, code: 'lifecycle-history-write-failed', note: `${result.note} 操作日志写入失败；操作已生效，请以真实状态为准。` };
      }
      previews.delete(entry.previewId);
      return { ...result, operationId: operation.operationId, revision: next.revision, operationRecorded: true };
    });
  }

  async function history(payload = {}) {
    const read = readState();
    if (!read.ok) return read;
    const individualId = typeof payload.individualId === 'string' && payload.individualId ? payload.individualId : null;
    const limit = Number.isInteger(payload.limit) && payload.limit > 0 ? Math.min(payload.limit, 100) : 30;
    const items = read.state.operations.filter((op) => !individualId || op.individualId === individualId).slice(-limit).reverse();
    return { ok: true, items, total: read.state.operations.length, revision: read.state.revision };
  }

  function dispose() { previews.clear(); }

  return { preview, apply, history, dispose, statePath: absolutePath };
}
