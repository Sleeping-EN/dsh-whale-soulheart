    /* Soulheart 5.1.0 — Wish box: read-only aggregation of durable, verifiable pending items.
     * The hook never writes. Every item keeps its source, original id and the legacy page
     * that owns the real handler. Legacy claims are listed separately and never counted.
     */
    const SH51_PENDING_TIMEOUT_MS = 12000;
    const SH51_PENDING_COUNTED_SOURCES = ['authorization.view', 'life.view', 'wizard.view', 'integration.view', 'console.owner'];
    const SH51_PENDING_LEGACY_SOURCES = ['legacyClaim.sources', 'legacyClaim.batches'];
    const SH51_PENDING_META = {
      'authorization.view': {
        title: { zh: '授权申请', en: 'Authorization requests' },
        summary: {
          zh: '当前查看个体等待决定的授权申请。原处理在旧总控台的长期授权中心；同意前不会生效，也不等于已经执行。',
          en: 'Authorization requests awaiting a decision for the current individual. Handle them in the long-term authorization centre on the old Control centre; nothing takes effect or runs before approval.',
        },
        icon: 'shield', legacyPage: 'console',
        action: { zh: '到总控台处理', en: 'Open Control centre' },
      },
      'life.view': {
        title: { zh: '自主生活许愿', en: 'Life wishes' },
        summary: {
          zh: '自主生活规则的反向许愿，只在当前工作区/会话的 owner 范围读取。原处理在旧自主生活页。life.view 只返回最近 20 条许愿窗口（与原页面同限），更早的记录不能据此核实。',
          en: 'Agent life-rule wishes, read only in the owner scope of the current workspace/session. Handle them on the old Autonomous life page. life.view returns only the most recent 20-wish window (the same limit as the original page); earlier records cannot be verified from it.',
        },
        icon: 'life', legacyPage: 'life',
        action: { zh: '到自主生活处理', en: 'Open Autonomous life' },
      },
      'wizard.view': {
        title: { zh: '接入向导提案', en: 'Setup wizard proposals' },
        summary: {
          zh: '接入向导留下的待 owner 提案（旧 SetupWizard 的可写状态：pending-owner、deferred）。原处理在接入引导页的五问向导；提案不会自动应用。',
          en: 'Owner-facing setup wizard proposals (the old SetupWizard writable states: pending-owner, deferred). Handle them in the five-question wizard on Get started; proposals never apply automatically.',
        },
        icon: 'book', legacyPage: 'start',
        action: { zh: '到接入引导处理', en: 'Open Get started' },
      },
      'integration.view': {
        title: { zh: '使用引导方案与提案', en: 'Guide plans and proposals' },
        summary: {
          zh: '使用引导中等待确认的预览方案与 Agent 提案（旧 Guide 的 previewed、pending-owner）。只计等待你决定的方案；执行历史留在使用引导页，不当作待办。',
          en: 'Guide previews awaiting confirmation and Agent proposals (the old Guide states previewed and pending-owner). Only decisions waiting for you are counted; execution history stays on Guide and is not treated as pending.',
        },
        icon: 'info', legacyPage: 'guide',
        action: { zh: '到使用引导处理', en: 'Open Guide' },
      },
      'console.owner': {
        title: { zh: '个体展示提案', en: 'Individual display proposals' },
        summary: {
          zh: '鱼对自己展示字段的待确认提案（pending-owner）。原处理在“管理总览”（旧 ConsoleViewManager）的展示提案区；本页只跳转到管理总览，不复制简化写协议。console.owner 只返回最近 30 条提案（与原页面同限）。',
          en: 'Fish display-field proposals awaiting confirmation (pending-owner). Handle them in Manage overviews (the old ConsoleViewManager) → display proposals; this page only navigates there and does not copy the write protocol. console.owner returns only the most recent 30 proposals (the same limit as the original page).',
        },
        icon: 'edit', legacyPage: 'manage-views',
        action: { zh: '打开管理总览（处理展示提案）', en: 'Open Manage overviews (display proposals)' },
      },
      'legacyClaim.sources': {
        title: { zh: '旧资料待认领来源', en: 'Legacy sources to claim' },
        summary: {
          zh: '旧资料认领来源（负责人范围扫描）。旧资料单独分区，不计入待办数；认领只改变归属、不授予权限。',
          en: 'Legacy claim sources (owner-scope scan). Listed separately and not counted as pending items; a claim changes ownership only and grants no permission.',
        },
        icon: 'archive', legacyPage: 'console',
        action: { zh: '到总控台认领', en: 'Open Control centre to claim' },
      },
      'legacyClaim.batches': {
        title: { zh: '旧资料认领批次', en: 'Legacy claim batches' },
        summary: {
          zh: '最近 10 个旧资料认领批次（与原页面同限）。只读展示；旧资料单独分区，不计入待办数。',
          en: 'The 10 most recent legacy claim batches (same limit as the original page). Read-only; listed separately and not counted as pending items.',
        },
        icon: 'page', legacyPage: 'console',
        action: { zh: '到总控台查看批次', en: 'Open Control centre batch history' },
      },
    };
    const SH51_PENDING_MODE_LABELS = {
      forbid: { zh: '禁止', en: 'Forbidden' },
      ask: { zh: '询问', en: 'Ask' },
      session: { zh: '仅本会话', en: 'This session only' },
      timed: { zh: '限时', en: 'Timed' },
      longterm: { zh: '长期', en: 'Long-term' },
    };
    const SH51_PENDING_LIFE_LABELS = {
      'j:learning': { zh: 'J 本地学习（仅已确认方向）', en: 'J local learning (confirmed directions only)' },
      'f:review': { zh: '只读回顾', en: 'Read-only review' },
      'f:draft-confirm': { zh: 'F 日记草稿（确认后写入）', en: 'F diary draft (written after confirmation)' },
      'g:local-reminder-candidate': { zh: '通过 G 提交本地分享候选（无外部投递）', en: 'Submit a local share candidate through G (no external delivery)' },
      'b:simulated-dream-record': { zh: '模拟梦境记录（不是事实）', en: 'Simulated dream record (not fact)' },
      'c:agent-mood-read': { zh: '读取 Agent 自己的 C 心情（不读用户自述）', en: 'Read the Agent own C mood (not the user self-report)' },
      'h:summary-read': { zh: '读取 H 摘要（不复制正文）', en: 'Read H summary only (no bodies copied)' },
      'i:summary-read': { zh: '读取 I 摘要', en: 'Read I summary' },
      'a:heartbeat-opportunity': { zh: '由 A 心跳提供机会', en: 'Opportunity provided by A heartbeat' },
    };
    const SH51_PENDING_LEGACY_SOURCE_NAMES = {
      h: { zh: 'H 记忆', en: 'H memory' },
      hm: { zh: 'H 记忆', en: 'H memory' },
      'h-memory': { zh: 'H 记忆', en: 'H memory' },
      f: { zh: 'F 日记', en: 'F diary' },
      diary: { zh: 'F 日记', en: 'F diary' },
      'f-diary': { zh: 'F 日记', en: 'F diary' },
      b: { zh: 'B 睡眠与梦', en: 'B sleep & dreams' },
      'b-sleep': { zh: 'B 睡眠与梦', en: 'B sleep & dreams' },
      'sleep-dream': { zh: 'B 睡眠与梦', en: 'B sleep & dreams' },
      c: { zh: 'C 旧 Agent 账本', en: 'C legacy agent ledger' },
      'c-mood': { zh: 'C 旧 Agent 账本', en: 'C legacy agent ledger' },
      continuity: { zh: '成长与连续性', en: 'Growth & continuity' },
      growth: { zh: '成长与连续性', en: 'Growth & continuity' },
      persona: { zh: '人设', en: 'Persona' },
      i: { zh: '人设', en: 'Persona' },
      'console-layouts': { zh: '旧总览布局', en: 'Legacy overview layouts' },
      layout: { zh: '旧总览布局', en: 'Legacy overview layouts' },
      'legacy-layout': { zh: '旧总览布局', en: 'Legacy overview layouts' },
    };
    const SH51_PENDING_BATCH_STATUS = {
      previewed: { zh: '已预览（未写入）', en: 'Previewed (not written)', tone: 'neutral' },
      applying: { zh: '正在写入', en: 'Applying', tone: 'warn' },
      applied: { zh: '已完成', en: 'Applied', tone: 'ok' },
      partial: { zh: '部分完成', en: 'Partially applied', tone: 'warn' },
      failed: { zh: '失败（未写入或未完成）', en: 'Failed', tone: 'error' },
      interrupted: { zh: '中断，可重试', en: 'Interrupted; retry available', tone: 'error' },
      undone: { zh: '已撤销', en: 'Undone', tone: 'neutral' },
      'partially-undone': { zh: '部分撤销', en: 'Partially undone', tone: 'warn' },
      'undo-blocked': { zh: '撤销受阻', en: 'Undo blocked', tone: 'error' },
      'undo-previewed': { zh: '撤销预览已生成（尚未撤销）', en: 'Undo preview ready (not undone yet)', tone: 'neutral' },
    };
    const SH51_PENDING_LEGACY_STATE = {
      available: { zh: '可认领', en: 'Claimable', tone: 'warn' },
      'no-ownerless': { zh: '无待确认', en: 'Nothing to claim', tone: 'neutral' },
      unavailable: { zh: '无法访问', en: 'Cannot access', tone: 'error' },
      'load-failed': { zh: '加载失败', en: 'Failed to load', tone: 'error' },
      unsupported: { zh: '暂不支持', en: 'Not supported yet', tone: 'neutral' },
      unknown: { zh: '未知状态', en: 'Unknown state', tone: 'neutral' },
    };
    function Sh51PendingClip(value, limit = 180) {
      const text = value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim();
      if (!text) return '';
      const max = Number.isFinite(limit) && limit > 0 ? limit : 180;
      return text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text;
    }
    function Sh51PendingLocalized(value, lang, fallback = '') {
      if (typeof sh51Text === 'function') {
        const text = sh51Text(lang, value);
        if (typeof text === 'string' && text) return text;
      } else if (typeof value === 'string' && value) return value;
      return fallback;
    }
    function Sh51PendingMetaText(meta, key, lang) {
      const value = meta && meta[key] ? meta[key] : null;
      return Sh51PendingLocalized(value, lang, '');
    }
    function Sh51PendingSourceMeta(source) {
      return SH51_PENDING_META[source] || null;
    }
    function Sh51PendingSourceLabel(source, lang) {
      const meta = Sh51PendingSourceMeta(source);
      const title = meta ? Sh51PendingMetaText(meta, 'title', lang) : '';
      return title || (typeof source === 'string' && source ? source : (lang === 'zh' ? '未知来源' : 'Unknown source'));
    }
    function Sh51PendingTimeLabel(value, lang) {
      if (value === null || value === undefined || value === '') return '';
      let date = null;
      if (typeof value === 'number') date = new Date(value);
      else if (typeof value === 'string') {
        const text = value.trim();
        const numeric = /^\d+$/.test(text) ? Number(text) : NaN;
        date = Number.isFinite(numeric) ? new Date(numeric) : new Date(text);
      }
      if (!date || Number.isNaN(date.getTime())) return '';
      const pad = (part) => String(part).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    function Sh51PendingErrorEntry(source, code, message) {
      return {
        source: typeof source === 'string' && source ? source : 'unknown',
        code: typeof code === 'string' && code ? code : 'request-failed',
        message: typeof message === 'string' ? message.slice(0, 260) : '',
      };
    }
    function Sh51PendingErrorMessage(error, lang) {
      if (!error || typeof error !== 'object') return '';
      const code = error.code || '';
      if (error.message) return error.message;
      const zh = lang === 'zh';
      if (['unknown-method', 'soulheart/unknown-method', 'method-not-found', 'not-found'].includes(code)) {
        return zh
          ? '当前 Host 尚未提供这个接口（可能还没接线或版本较旧）；该来源未知，其他来源继续。'
          : 'This Host does not provide that interface yet (not wired or an older version); this source is unknown and the other sources continue.';
      }
      switch (code) {
        case 'call-unavailable': return zh ? '当前没有可用的只读 RPC 入口，无法读取这个来源。' : 'No read-only RPC entry is available, so this source cannot be read.';
        case 'timeout': return zh ? '读取超时；该来源未知，其他来源继续。' : 'The read timed out; this source is unknown and the others continue.';
        case 'unrecognized-response': return zh ? 'Host 返回了无法识别的数据；不能当作 0。' : 'The Host returned data that could not be recognized; this is not zero.';
        case 'target-required': return zh ? '需要先选择可核实的查看个体；授权申请来源未知。' : 'A verifiable individual must be selected first; authorization requests are unknown.';
        case 'authorization-view-unavailable': return zh ? '当前目标没有可读的授权视图；授权申请来源未知。' : 'No authorization view is readable for the current target; authorization requests are unknown.';
        case 'authorization-loading': return zh ? '授权视图尚在读取；授权申请暂不可核实。' : 'The authorization view is still loading; authorization requests cannot be verified yet.';
        case 'authorization-target-mismatch': return zh ? '授权视图属于另一个对象；需要重新读取当前对象，不能显示为待办。' : 'The authorization view belongs to a different target; it must be re-read for the current object and is not shown as pending.';
        case 'pending-proposals-unavailable': return zh ? '授权视图没有返回可核实的申请列表；不能当作 0。' : 'The authorization view returned no verifiable request list; this is not zero.';
        case 'life-scope-unavailable': return zh ? '没有可信的工作区/会话，无法读取自主生活许愿。' : 'There is no trusted workspace/session, so life wishes cannot be read.';
        case 'life-owner-required': return zh ? '自主生活当前需要明确的归属或存在归属冲突；许愿列表不可核实，不能当作 0。' : 'Autonomous life needs an explicit owner or has an ownership conflict; the wish list cannot be verified and is not zero.';
        case 'integration-scope-unavailable': return zh ? '没有可信的工作区/会话，无法读取使用引导方案。' : 'There is no trusted workspace/session, so guide plans cannot be read.';
        case 'wizard-proposals-incomplete': return zh ? '向导返回的待处理提案少于其待处理计数；列表不完整，待办数未知。' : 'The wizard returned fewer pending proposals than its pending count; the list is incomplete and the pending total is unknown.';
        case 'guide-plans-unavailable': return zh ? '使用引导没有返回可核实的方案列表。' : 'Guide returned no verifiable plan list.';
        default: return zh ? '读取失败；该来源未知。' : 'The read failed; this source is unknown.';
      }
    }
    function Sh51PendingJoinLimited(parts, max, lang) {
      const list = (Array.isArray(parts) ? parts : []).filter((part) => typeof part === 'string' && part);
      const limit = Number.isFinite(max) && max > 0 ? max : 3;
      if (list.length <= limit) return list.join(' · ');
      const rest = lang === 'zh' ? `另 ${list.length - limit} 项` : `+${list.length - limit} more`;
      return `${list.slice(0, limit).join(' · ')} · ${rest}`;
    }
    function Sh51PendingModeLabel(mode, lang) {
      const entry = SH51_PENDING_MODE_LABELS[mode];
      return entry ? Sh51PendingLocalized(entry, lang, mode) : (typeof mode === 'string' && mode ? mode : '—');
    }
    function Sh51PendingKey(source, id, individualId) {
      return `${source}:${individualId || '-'}:${id}`;
    }
    function Sh51PendingDedupe(items) {
      const map = new Map();
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || !item.key || map.has(item.key)) continue;
        map.set(item.key, item);
      }
      return [...map.values()];
    }
    function Sh51PendingScopeInfo(data) {
      const diary = data && data.diaryContext && typeof data.diaryContext === 'object' ? data.diaryContext : null;
      const lifeScope = diary ? { ...diary, contextAudience: 'owner' } : null;
      const guidePayload = diary
        ? { workspaceId: diary.workspaceId, sessionId: diary.sessionId, contextAudience: 'owner' }
        : {};
      let target = null;
      try { target = typeof sh51CurrentTarget === 'function' ? sh51CurrentTarget(data) : null; } catch { target = null; }
      let contextKey = '';
      try { contextKey = typeof sh51ScopeKey === 'function' ? sh51ScopeKey(data) : ''; } catch { contextKey = ''; }
      if (!contextKey) {
        contextKey = `${data?.scopeStatus?.revision ?? 'none'}|${data?.diaryContext?.workspaceId ?? ''}|${data?.diaryContext?.sessionId ?? ''}|${data?.diaryContext?.contextAudience ?? ''}|${data?.workspaceContext?.workspaceId ?? ''}`;
      }
      return { diary, lifeScope, guidePayload, target, contextKey };
    }
    function Sh51PendingIndividualName(data, individualId, lang, fallbackLabel) {
      const list = data && data.consoleDirectory && Array.isArray(data.consoleDirectory.individuals) ? data.consoleDirectory.individuals : null;
      if (list && individualId) {
        const found = list.find((entry) => entry && (entry.individualId === individualId || entry.fishId === individualId));
        if (found) {
          try {
            if (typeof sh51IndividualName === 'function') {
              const value = sh51IndividualName(found, lang, list);
              if (typeof value === 'string' && value) return value;
            }
          } catch { /* fall through to the plain label */ }
          const label = found.label ?? found.display?.label;
          if (typeof label === 'string' && label.trim()) return label.trim();
        }
      }
      if (typeof fallbackLabel === 'string' && fallbackLabel.trim()) return fallbackLabel.trim();
      if (individualId) return `${lang === 'zh' ? '未命名个体' : 'Unnamed individual'} · #${String(individualId).slice(-6)}`;
      return '';
    }
    function Sh51PendingScopeText(scope, lang) {
      if (!scope || typeof scope !== 'object') return '';
      const parts = [];
      const workspaceId = scope.workspaceId ?? scope.workspace_id;
      const sessionId = scope.sessionId ?? scope.session_id;
      if (typeof workspaceId === 'string' && workspaceId) parts.push(`${lang === 'zh' ? '工作区' : 'Workspace'} ${workspaceId}`);
      if (typeof sessionId === 'string' && sessionId) parts.push(`${lang === 'zh' ? '会话' : 'Session'} ${sessionId}`);
      return parts.join(' / ');
    }
    function Sh51PendingAudienceText(audience, lang) {
      const value = typeof audience === 'string' && audience ? audience : 'owner';
      return lang === 'zh' ? `受众：${value}` : `Audience: ${value}`;
    }
    function Sh51PendingFinalizeItem(raw, source, lang) {
      if (!raw || typeof raw !== 'object') return null;
      const meta = Sh51PendingSourceMeta(source) || {};
      const idValue = raw.id === null || raw.id === undefined ? '' : String(raw.id);
      if (!idValue) return null;
      const individualId = typeof raw.individualId === 'string' ? raw.individualId : '';
      const title = Sh51PendingClip(raw.title, 180) || Sh51PendingMetaText(meta, 'title', lang) || source;
      const facts = (Array.isArray(raw.facts) ? raw.facts : [])
        .filter((fact) => fact && (fact.label || fact.value))
        .map((fact) => ({ label: Sh51PendingClip(fact.label, 80), value: Sh51PendingClip(fact.value, 260) }));
      const statusRaw = raw.status && typeof raw.status === 'object' ? raw.status : {};
      return {
        key: Sh51PendingKey(source, idValue, individualId),
        source,
        sourceLabel: Sh51PendingMetaText(meta, 'title', lang) || source,
        id: idValue,
        individualId,
        global: raw.global === true,
        scopeKind: raw.scopeKind || 'global',
        kind: raw.kind || null,
        title,
        summary: Sh51PendingClip(raw.summary, 320),
        status: {
          code: typeof statusRaw.code === 'string' ? statusRaw.code : '',
          label: Sh51PendingClip(statusRaw.label, 80),
          tone: statusRaw.tone || 'neutral',
        },
        objectLabel: Sh51PendingClip(raw.objectLabel, 200),
        scopeLabel: Sh51PendingClip(raw.scopeLabel, 240),
        createdAt: raw.createdAt === undefined ? null : raw.createdAt,
        updatedAt: raw.updatedAt === undefined ? null : raw.updatedAt,
        timeLabel: Sh51PendingTimeLabel(raw.createdAt, lang),
        facts,
        legacyPage: raw.legacyPage || meta.legacyPage || '',
        actionLabel: raw.actionLabel || Sh51PendingMetaText(meta, 'action', lang) || '',
      };
    }
    function Sh51PendingCall(call, method, payload, source, timeoutMs) {
      if (typeof call !== 'function') {
        return Promise.resolve({ source, ok: false, error: Sh51PendingErrorEntry(source, 'call-unavailable', '') });
      }
      const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : SH51_PENDING_TIMEOUT_MS;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve({ source, ok: false, error: Sh51PendingErrorEntry(source, 'timeout', '') });
        }, limit);
        Promise.resolve()
          .then(() => call(method, payload))
          .then(
            (value) => finish({ source, ok: true, value }),
            (error) => finish({
              source, ok: false,
              error: Sh51PendingErrorEntry(source, 'request-failed', typeof sh51ErrorText === 'function' ? sh51ErrorText(error, '') : (error && error.message ? String(error.message) : '')),
            }),
          );
      });
    }
    function Sh51PendingReadAll(call, scopes, timeoutMs) {
      const life = scopes && scopes.lifeScope
        ? Sh51PendingCall(call, 'life.view', { scope: scopes.lifeScope }, 'life.view', timeoutMs)
        : Promise.resolve({ source: 'life.view', ok: false, error: Sh51PendingErrorEntry('life.view', 'life-scope-unavailable', '') });
      const guidePayload = scopes && scopes.guidePayload ? scopes.guidePayload : {};
      return Promise.all([
        life,
        Sh51PendingCall(call, 'integration.view', guidePayload, 'integration.view', timeoutMs),
        Sh51PendingCall(call, 'wizard.view', {}, 'wizard.view', timeoutMs),
        Sh51PendingCall(call, 'console.owner', {}, 'console.owner', timeoutMs),
        Sh51PendingCall(call, 'legacyClaim.sources', {}, 'legacyClaim.sources', timeoutMs),
        Sh51PendingCall(call, 'legacyClaim.batches', { limit: 10 }, 'legacyClaim.batches', timeoutMs),
      ]).then((entries) => {
        const results = {};
        for (const entry of entries) {
          if (entry && typeof entry.source === 'string') results[entry.source] = entry;
        }
        return results;
      });
    }
    function Sh51PendingReadOutcome(results, source) {
      if (!results) return null;
      const entry = results[source];
      if (!entry || typeof entry !== 'object') return { ok: false, error: Sh51PendingErrorEntry(source, 'source-unavailable', '') };
      if (entry.ok !== true) {
        const error = entry.error && typeof entry.error === 'object' ? entry.error : {};
        return { ok: false, error: Sh51PendingErrorEntry(source, error.code || 'request-failed', error.message || '') };
      }
      const value = entry.value;
      if (!value || typeof value !== 'object') return { ok: false, error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      if (value.ok === false) {
        return {
          ok: false,
          error: Sh51PendingErrorEntry(source, typeof value.code === 'string' && value.code ? value.code : 'source-unavailable', typeof value.message === 'string' ? value.message : ''),
        };
      }
      return { ok: true, value };
    }
    function Sh51PendingAuthorizationOutcome(authorization, data, lang, target) {
      const source = 'authorization.view';
      const L = sh51Lang(lang);
      let view = null;
      if (authorization && typeof authorization === 'object') {
        if (Object.prototype.hasOwnProperty.call(authorization, 'view')) {
          view = authorization.view && typeof authorization.view === 'object' ? authorization.view : null;
          if (!view) {
            const stateError = typeof authorization.error === 'string' && authorization.error ? authorization.error : '';
            const code = stateError
              || (authorization.targetRequired === true ? 'target-required'
                : (authorization.loading === true ? 'authorization-loading' : (target ? 'authorization-view-unavailable' : 'target-required')));
            return { items: [], error: Sh51PendingErrorEntry(source, code, ''), targetLabel: '' };
          }
        } else {
          view = authorization;
        }
      } else {
        return { items: [], error: Sh51PendingErrorEntry(source, target ? 'authorization-view-unavailable' : 'target-required', ''), targetLabel: '' };
      }
      if (!view || typeof view !== 'object') {
        return { items: [], error: Sh51PendingErrorEntry(source, target ? 'authorization-view-unavailable' : 'target-required', ''), targetLabel: '' };
      }
      const viewTarget = view.target && typeof view.target === 'object' ? view.target : null;
      const currentTargetId = target && typeof target.individualId === 'string' ? target.individualId : '';
      const viewTargetId = viewTarget && typeof viewTarget.individualId === 'string' ? viewTarget.individualId : '';
      if (currentTargetId && viewTargetId && currentTargetId !== viewTargetId) {
        return {
          items: [],
          error: Sh51PendingErrorEntry(source, 'authorization-target-mismatch', ''),
          targetLabel: Sh51PendingIndividualName(data, currentTargetId, lang, ''),
        };
      }
      const individualId = viewTargetId || currentTargetId;
      const targetLabel = Sh51PendingIndividualName(data, individualId, lang, viewTarget && typeof viewTarget.label === 'string' ? viewTarget.label : '');
      if (view.ok === false) {
        const code = typeof view.code === 'string' && view.code ? view.code : (view.selectionRequired === true ? 'target-required' : 'authorization-view-unavailable');
        return { items: [], error: Sh51PendingErrorEntry(source, code, ''), targetLabel };
      }
      if (view.selectionRequired === true) {
        const code = typeof view.code === 'string' && view.code ? view.code : 'target-required';
        return { items: [], error: Sh51PendingErrorEntry(source, code, ''), targetLabel };
      }
      if (!Array.isArray(view.pendingProposals)) {
        return { items: [], error: Sh51PendingErrorEntry(source, 'pending-proposals-unavailable', ''), targetLabel };
      }
      const labels = new Map();
      for (const entry of Array.isArray(view.items) ? view.items : []) {
        if (!entry || typeof entry.operation !== 'string') continue;
        labels.set(entry.operation, Sh51PendingLocalized(entry.label, lang, entry.operation));
      }
      const individualLabel = targetLabel || L('未确定', 'Not determined');
      const objectLabel = `${L('个体', 'Individual')} · ${individualLabel}`;
      const channelParts = [];
      if (viewTarget) {
        const workspaceName = viewTarget.workspaceName || viewTarget.workspaceId || '';
        const sessionName = viewTarget.sessionLabel || viewTarget.sessionId || '';
        if (workspaceName || sessionName) channelParts.push([workspaceName, sessionName].filter(Boolean).join(' / '));
        if (viewTarget.channelKey) channelParts.push(L(`通道 ${viewTarget.channelKey}`, `Channel ${viewTarget.channelKey}`));
      } else if (data && data.diaryContext) {
        const scopeText = Sh51PendingScopeText(data.diaryContext, lang);
        if (scopeText) channelParts.push(scopeText);
      }
      const scopeLabel = channelParts.filter(Boolean).join(' · ') || L('未提供通道/会话作用域', 'No channel/session scope provided');
      const items = [];
      for (const proposal of view.pendingProposals) {
        if (!proposal || typeof proposal !== 'object') continue;
        if (proposal.status !== undefined && proposal.status !== 'pending') continue;
        const proposalId = typeof proposal.proposalId === 'string' && proposal.proposalId ? proposal.proposalId : '';
        if (!proposalId) continue;
        const entries = Array.isArray(proposal.items) ? proposal.items : [];
        const operations = entries
          .filter((entry) => entry && typeof entry === 'object')
          .map((entry) => {
            const operation = typeof entry.operation === 'string' && entry.operation ? entry.operation : '';
            const label = (operation && labels.get(operation)) || operation || L('未列出操作', 'Unlisted operation');
            return `${label}（${Sh51PendingModeLabel(entry.mode, lang)}）`;
          });
        const expiresAt = proposal.expiresAtUtcMs;
        const expired = proposal.expired === true || (Number.isFinite(expiresAt) && expiresAt <= Date.now());
        const facts = [
          { label: L('请求来源', 'Requested by'), value: typeof proposal.source === 'string' && proposal.source ? proposal.source : 'agent' },
          { label: L('操作数', 'Operations'), value: String(entries.length) },
          { label: L('到期', 'Expires'), value: Number.isFinite(expiresAt) ? (Sh51PendingTimeLabel(expiresAt, lang) || '—') : L('未提供', 'Not provided') },
        ];
        if (typeof proposal.channelKey === 'string' && proposal.channelKey) {
          facts.push({ label: L('申请通道', 'Request channel'), value: proposal.channelKey });
        }
        const item = Sh51PendingFinalizeItem({
          id: proposalId,
          individualId,
          global: false,
          scopeKind: 'individual',
          title: L(`授权申请 · ${entries.length || 1} 项`, `Authorization request · ${entries.length || 1} item(s)`),
          summary: operations.length ? Sh51PendingJoinLimited(operations, 4, lang) : L('没有列出权限操作。', 'No permission operation listed.'),
          status: expired
            ? { code: 'expired', label: L('已过期（不能同意）', 'Expired (cannot approve)'), tone: 'warn' }
            : { code: 'pending', label: L('等待你决定', 'Waiting for you'), tone: 'warn' },
          objectLabel,
          scopeLabel,
          createdAt: proposal.createdAt ?? proposal.updatedAt ?? null,
          updatedAt: proposal.updatedAt ?? proposal.createdAt ?? null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error: null, targetLabel };
    }
    function Sh51PendingFromLife(value, data, lang) {
      const source = 'life.view';
      const L = sh51Lang(lang);
      if (value.ownerRequired === true) return { items: [], error: Sh51PendingErrorEntry(source, 'life-owner-required', '') };
      if (!Array.isArray(value.wishes)) return { items: [], error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      const items = [];
      for (const wish of value.wishes) {
        if (!wish || typeof wish !== 'object' || wish.status !== 'pending') continue;
        const id = typeof wish.id === 'string' && wish.id ? wish.id : '';
        if (!id) continue;
        const policy = wish.policy && typeof wish.policy === 'object' ? wish.policy : {};
        const permissions = (Array.isArray(wish.permissions) ? wish.permissions : [])
          .map((permission) => {
            const entry = SH51_PENDING_LIFE_LABELS[permission];
            return entry ? Sh51PendingLocalized(entry, lang, permission) : (typeof permission === 'string' ? permission : '');
          })
          .filter(Boolean);
        const scope = {
          workspaceId: policy.workspaceId ?? wish.workspaceId ?? '',
          sessionId: policy.sessionId ?? wish.sessionId ?? '',
          contextAudience: policy.contextAudience || 'owner',
        };
        const facts = [];
        if (typeof wish.source === 'string' && wish.source) facts.push({ label: L('请求来源', 'Requested by'), value: wish.source });
        if (Number.isFinite(wish.deferredUntilUtcMs)) facts.push({ label: L('暂缓至', 'Deferred until'), value: Sh51PendingTimeLabel(wish.deferredUntilUtcMs, lang) || '—' });
        facts.push({ label: L('权限项数', 'Permission items'), value: String(permissions.length) });
        const item = Sh51PendingFinalizeItem({
          id,
          individualId: '',
          global: false,
          scopeKind: 'workspace',
          title: L('自主生活许愿', 'Life wish'),
          summary: permissions.length ? Sh51PendingJoinLimited(permissions, 4, lang) : L('未列出可核实的具体权限项。', 'No verifiable permission items listed.'),
          status: { code: 'pending', label: L('等待你决定', 'Waiting for you'), tone: 'warn' },
          objectLabel: Sh51PendingScopeText(scope, lang) || L('作用域未提供', 'Scope not provided'),
          scopeLabel: Sh51PendingAudienceText(scope.contextAudience, lang),
          createdAt: wish.createdAtUtcMs ?? wish.updatedAtUtcMs ?? null,
          updatedAt: wish.updatedAtUtcMs ?? null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error: null };
    }
    function Sh51PendingWizardItemText(item, lang) {
      const L = sh51Lang(lang);
      if (!item || typeof item !== 'object') return '';
      const name = Sh51PendingClip(item.label, 80);
      if (item.kind === 'individual.create') return L(`新建个体：${name || '未命名'}`, `New individual: ${name || 'Unnamed'}`);
      if (item.kind === 'individual.rename') return L(`改名：${item.individualId || '—'} → ${name || '未命名'}`, `Rename: ${item.individualId || '—'} → ${name || 'Unnamed'}`);
      if (item.kind === 'channel.bind') {
        const who = item.individualId || (item.fishKey ? L(`新鱼 ${item.fishKey}`, `New fish ${item.fishKey}`) : L('未指定鱼', 'No fish'));
        return L(`绑定对话：${who} → ${item.workspaceId || '?'} / ${item.sessionId || '?'}`, `Bind conversation: ${who} → ${item.workspaceId || '?'} / ${item.sessionId || '?'}`);
      }
      if (item.kind === 'existing.keep') return L('保留已有的人设/记忆插件', 'Keep existing persona/memory plugins');
      if (item.kind === 'capability.none' || item.kind === 'autonomy.none') return L('不启用任何新能力（推荐默认）', 'Enable no new capability (recommended default)');
      return L('未列出的提案项', 'Unlisted proposal item');
    }
    function Sh51PendingFromWizard(value, lang) {
      const source = 'wizard.view';
      const L = sh51Lang(lang);
      if (!Array.isArray(value.proposals)) return { items: [], error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      const proposals = value.proposals.filter((proposal) => proposal && typeof proposal === 'object' && (proposal.status === 'pending-owner' || proposal.status === 'deferred'));
      let error = null;
      if (Number.isInteger(value.pendingProposalCount) && value.pendingProposalCount !== proposals.length) {
        error = Sh51PendingErrorEntry(source, 'wizard-proposals-incomplete', '');
      }
      const items = [];
      for (const proposal of proposals) {
        const id = typeof proposal.proposalId === 'string' && proposal.proposalId ? proposal.proposalId : '';
        if (!id) continue;
        const scope = proposal.scope && typeof proposal.scope === 'object' ? proposal.scope : null;
        const scopeText = Sh51PendingScopeText(scope, lang);
        const entries = Array.isArray(proposal.items) ? proposal.items : [];
        const facts = [
          { label: L('请求来源', 'Requested by'), value: proposal.source === 'model' ? L('模型', 'Model') : L('鱼 / Agent', 'Fish / Agent') },
          { label: L('提案项数', 'Proposal items'), value: String(entries.length) },
        ];
        if (scope && scope.contextAudience) facts.push({ label: L('受众', 'Audience'), value: String(scope.contextAudience) });
        const item = Sh51PendingFinalizeItem({
          id,
          individualId: '',
          global: !scope,
          scopeKind: scope ? 'workspace' : 'global',
          title: L('接入向导提案', 'Setup wizard proposal'),
          summary: entries.length
            ? Sh51PendingJoinLimited(entries.map((entry) => Sh51PendingWizardItemText(entry, lang)), 3, lang)
            : L('没有列出提案项。', 'No proposal item listed.'),
          status: proposal.status === 'deferred'
            ? { code: 'deferred', label: L('已暂缓 · 仍由你决定', 'Deferred · still your decision'), tone: 'warn' }
            : { code: 'pending-owner', label: L('等待你决定', 'Waiting for you'), tone: 'warn' },
          objectLabel: scopeText || L('全局 · DSH profile', 'Global · DSH profile'),
          scopeLabel: scope ? Sh51PendingAudienceText(scope.contextAudience, lang) : '',
          createdAt: proposal.createdAt ?? proposal.updatedAt ?? null,
          updatedAt: proposal.updatedAt ?? null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error };
    }
    function Sh51PendingGuideKindLabel(kind, lang) {
      const labels = {
        onboarding: { zh: '接入引导方案', en: 'Onboarding plan' },
        capability: { zh: '单一能力方案', en: 'Capability plan' },
        adoption: { zh: '接入/接管方案', en: 'Adoption plan' },
        'agent-proposal': { zh: 'Agent 提案', en: 'Agent proposal' },
      };
      return labels[kind] ? Sh51PendingLocalized(labels[kind], lang, kind) : (typeof kind === 'string' && kind ? kind : '—');
    }
    function Sh51PendingGuidePlanSummary(plan, lang) {
      const entries = Array.isArray(plan.items) ? plan.items : [];
      const labels = entries.map((entry) => {
        if (!entry || typeof entry !== 'object') return '';
        const label = Sh51PendingLocalized(entry.label, lang, '');
        return label || (typeof entry.action === 'string' ? entry.action : '');
      });
      return labels.filter(Boolean).length
        ? Sh51PendingJoinLimited(labels, 3, lang)
        : (lang === 'zh' ? '方案没有列出分项。' : 'No plan item listed.');
    }
    function Sh51PendingFromIntegration(value, lang) {
      const source = 'integration.view';
      const L = sh51Lang(lang);
      const plans = Array.isArray(value.plans) ? value.plans : null;
      const agentList = Array.isArray(value.agentProposals) ? value.agentProposals : [];
      const viewScope = value.scope && typeof value.scope === 'object' ? value.scope : null;
      const trustedScope = Boolean(viewScope && typeof viewScope.workspaceId === 'string' && viewScope.workspaceId
        && typeof viewScope.sessionId === 'string' && viewScope.sessionId);
      let error = null;
      if (!plans) error = Sh51PendingErrorEntry(source, 'guide-plans-unavailable', '');
      else if (!trustedScope) error = Sh51PendingErrorEntry(source, 'integration-scope-unavailable', '');
      const items = [];
      const seen = new Set();
      const pushPlan = (plan, fromAgentList) => {
        if (!plan || typeof plan !== 'object') return;
        const id = typeof plan.planId === 'string' && plan.planId ? plan.planId : (typeof plan.id === 'string' ? plan.id : '');
        if (!id || seen.has(id)) return;
        const pending = plan.status === 'previewed' || plan.status === 'pending-owner';
        if (!pending) return;
        if (fromAgentList && plan.status !== 'pending-owner') return;
        seen.add(id);
        const entries = Array.isArray(plan.items) ? plan.items : [];
        const title = Sh51PendingLocalized(plan.title, lang, '') || L('引导方案', 'Guide plan');
        const scope = {
          workspaceId: plan.workspaceId ?? '',
          sessionId: plan.sessionId ?? '',
          contextAudience: plan.contextAudience || 'owner',
        };
        const scopeText = Sh51PendingScopeText(scope, lang);
        const facts = [
          { label: L('状态', 'State'), value: plan.status === 'previewed' ? L('待确认预览', 'Preview awaiting confirmation') : L('等待你决定', 'Waiting for you') },
          { label: L('来源', 'Origin'), value: plan.origin === 'agent-tool' ? L('Agent / 鱼', 'Agent / fish') : L('用户 / 引导', 'User / guide') },
          { label: L('方案类型', 'Plan kind'), value: Sh51PendingGuideKindLabel(plan.kind, lang) },
          { label: L('项目数', 'Items'), value: String(entries.length) },
        ];
        const item = Sh51PendingFinalizeItem({
          id,
          individualId: '',
          global: !scopeText,
          scopeKind: scopeText ? 'workspace' : 'global',
          title,
          summary: Sh51PendingGuidePlanSummary(plan, lang),
          status: plan.status === 'previewed'
            ? { code: 'previewed', label: L('待确认预览', 'Preview awaiting confirmation'), tone: 'brand' }
            : { code: 'pending-owner', label: L('Agent 提案 · 等待你决定', 'Agent proposal · waiting for you'), tone: 'warn' },
          objectLabel: scopeText || L('作用域未提供', 'Scope not provided'),
          scopeLabel: Sh51PendingAudienceText(scope.contextAudience, lang),
          createdAt: plan.createdAt ?? plan.updatedAt ?? null,
          updatedAt: plan.updatedAt ?? null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      };
      for (const plan of plans || []) pushPlan(plan, false);
      for (const plan of agentList) pushPlan(plan, true);
      return { items, error };
    }
    function Sh51PendingFromConsole(value, data, lang) {
      const source = 'console.owner';
      const L = sh51Lang(lang);
      if (!Array.isArray(value.proposals)) return { items: [], error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      const fieldLabels = {
        label: { zh: '名称', en: 'Name' },
        color: { zh: '颜色', en: 'Color' },
        avatar: { zh: '头像', en: 'Avatar' },
        emoji: { zh: 'Emoji', en: 'Emoji' },
      };
      const items = [];
      for (const proposal of value.proposals) {
        if (!proposal || typeof proposal !== 'object' || proposal.status !== 'pending-owner') continue;
        const id = typeof proposal.proposalId === 'string' && proposal.proposalId ? proposal.proposalId : '';
        if (!id) continue;
        const fishId = typeof proposal.fishId === 'string' ? proposal.fishId : '';
        const viewId = typeof proposal.viewId === 'string' ? proposal.viewId : '';
        const fields = (Array.isArray(proposal.fields) ? proposal.fields : [])
          .map((field) => (fieldLabels[field] ? Sh51PendingLocalized(fieldLabels[field], lang, field) : (typeof field === 'string' ? field : '')))
          .filter(Boolean);
        const name = Sh51PendingIndividualName(data, fishId, lang, '');
        const item = Sh51PendingFinalizeItem({
          id,
          individualId: fishId,
          global: false,
          scopeKind: 'individual',
          title: L('个体展示提案', 'Individual display proposal'),
          summary: fields.length ? Sh51PendingJoinLimited(fields, 4, lang) : L('没有列出展示字段。', 'No display field listed.'),
          status: { code: 'pending-owner', label: L('等待你决定', 'Waiting for you'), tone: 'warn' },
          objectLabel: `${L('个体', 'Individual')} · ${name || L('未确定', 'Not determined')}`,
          scopeLabel: viewId ? L(`视图 ${viewId}`, `View ${viewId}`) : L('该鱼默认展示', 'The fish default display'),
          createdAt: proposal.createdAt ?? proposal.updatedAt ?? null,
          updatedAt: proposal.updatedAt ?? null,
          facts: [
            { label: L('请求来源', 'Requested by'), value: typeof proposal.source === 'string' && proposal.source ? proposal.source : 'self-display-proposal' },
            { label: L('展示字段数', 'Display fields'), value: String(fields.length) },
          ],
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error: null };
    }
    function Sh51PendingFirstInteger(candidates) {
      for (const candidate of Array.isArray(candidates) ? candidates : []) {
        if (Number.isInteger(candidate)) return candidate;
      }
      return null;
    }
    function Sh51PendingBatchCountsText(counts, lang) {
      if (!counts || typeof counts !== 'object') return '';
      const L = sh51Lang(lang);
      const claimed = Sh51PendingFirstInteger([counts.claimed, counts.success, counts.applied]);
      const conflict = Sh51PendingFirstInteger([counts.conflict, counts.conflicts]);
      const skipped = Sh51PendingFirstInteger([counts.skipped]);
      const failed = Sh51PendingFirstInteger([counts.failed]);
      const pending = Sh51PendingFirstInteger([counts.pending]);
      const attempting = Sh51PendingFirstInteger([counts.attempting]);
      const parts = [];
      if (claimed !== null) parts.push(L(`成功 ${claimed}`, `applied ${claimed}`));
      if (conflict !== null || skipped !== null) parts.push(L(`冲突/跳过 ${(conflict || 0) + (skipped || 0)}`, `conflict/skipped ${(conflict || 0) + (skipped || 0)}`));
      if (failed !== null || pending !== null || attempting !== null) parts.push(L(`未完成 ${(failed || 0) + (pending || 0) + (attempting || 0)}`, `unfinished ${(failed || 0) + (pending || 0) + (attempting || 0)}`));
      return parts.join(' · ');
    }
    function Sh51PendingLegacySourceName(source, lang) {
      const key = String(source ?? '').toLowerCase();
      const entry = SH51_PENDING_LEGACY_SOURCE_NAMES[key];
      if (entry) return Sh51PendingLocalized(entry, lang, source);
      return typeof source === 'string' && source ? source : (lang === 'zh' ? '未知来源' : 'Unknown source');
    }
    function Sh51PendingFromLegacySources(value, lang) {
      const source = 'legacyClaim.sources';
      const L = sh51Lang(lang);
      if (!Array.isArray(value.sources)) return { items: [], error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      const scannedAt = value.scannedAtUtcMs ?? null;
      const items = [];
      for (const row of value.sources) {
        if (!row || typeof row !== 'object') continue;
        const sourceId = typeof row.source === 'string' && row.source ? row.source : (typeof row.id === 'string' ? row.id : '');
        if (!sourceId) continue;
        const state = typeof row.state === 'string' && row.state ? row.state : (typeof row.status === 'string' && row.status ? row.status : 'unknown');
        const count = Sh51PendingFirstInteger([row.count, row.unitCount]);
        const claimable = Sh51PendingFirstInteger([row.claimableCount]);
        const hasClaimable = claimable !== null ? claimable > 0 : (state === 'available' && count !== null && count > 0);
        const unreadable = ['unavailable', 'load-failed', 'unsupported', 'unknown'].includes(state);
        if (!hasClaimable && !unreadable) continue;
        const label = Sh51PendingLocalized(row.label, lang, '') || Sh51PendingLegacySourceName(sourceId, lang);
        const stateEntry = SH51_PENDING_LEGACY_STATE[state] || { zh: '未知状态', en: 'Unknown state', tone: 'neutral' };
        const facts = [{ label: L('来源状态', 'Source state'), value: Sh51PendingLocalized(stateEntry, lang, state) }];
        if (count !== null) facts.push({ label: L('单元数', 'Units'), value: String(count) });
        if (claimable !== null) facts.push({ label: L('可认领', 'Claimable'), value: String(claimable) });
        if (typeof row.module === 'string' && row.module) facts.push({ label: L('模块', 'Module'), value: row.module });
        if (typeof row.capability === 'string' && row.capability) facts.push({ label: L('能力', 'Capability'), value: row.capability });
        if (typeof row.workspaceScope === 'string' && row.workspaceScope) facts.push({ label: L('工作区范围', 'Workspace scope'), value: row.workspaceScope });
        if (Number.isFinite(scannedAt)) facts.push({ label: L('扫描时间', 'Scanned'), value: Sh51PendingTimeLabel(scannedAt, lang) || '—' });
        if (typeof row.code === 'string' && row.code) facts.push({ label: L('代码', 'Code'), value: row.code });
        const summary = claimable !== null && claimable > 0
          ? L(`有 ${count !== null ? count : '—'} 项旧资料，其中可认领 ${claimable} 项。`, `${count !== null ? count : '—'} legacy item(s), ${claimable} claimable.`)
          : (state === 'unavailable' ? L('该旧来源当前无法访问。', 'This legacy source is currently unavailable.')
            : (state === 'load-failed' ? L('该旧来源加载失败。', 'This legacy source failed to load.')
              : (state === 'unsupported' ? L('该旧来源暂不支持认领。', 'This legacy source is not supported for claims yet.') : L('该旧来源状态未知。', 'This legacy source state is unknown.'))));
        const item = Sh51PendingFinalizeItem({
          id: sourceId,
          individualId: '',
          global: true,
          scopeKind: 'owner',
          kind: 'source',
          title: label,
          summary,
          status: { code: state, label: Sh51PendingLocalized(stateEntry, lang, state), tone: stateEntry.tone || 'neutral' },
          objectLabel: L('旧资料 · 负责人范围', 'Legacy data · owner scope'),
          scopeLabel: typeof row.workspaceScope === 'string' && row.workspaceScope ? L(`范围：${row.workspaceScope}`, `Scope: ${row.workspaceScope}`) : L('无工作区过滤', 'No workspace filter'),
          createdAt: null,
          updatedAt: null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error: null };
    }
    function Sh51PendingFromLegacyBatches(value, data, lang) {
      const source = 'legacyClaim.batches';
      const L = sh51Lang(lang);
      if (!Array.isArray(value.batches)) return { items: [], error: Sh51PendingErrorEntry(source, 'unrecognized-response', '') };
      const items = [];
      for (const batch of value.batches) {
        if (!batch || typeof batch !== 'object') continue;
        const id = typeof batch.batchId === 'string' && batch.batchId ? batch.batchId : (typeof batch.id === 'string' ? batch.id : '');
        if (!id) continue;
        const statusCode = typeof batch.status === 'string' && batch.status ? batch.status : 'unknown';
        const statusEntry = SH51_PENDING_BATCH_STATUS[statusCode] || { zh: statusCode, en: statusCode, tone: 'neutral' };
        const targetId = batch.target && typeof batch.target === 'object' && typeof batch.target.individualId === 'string' ? batch.target.individualId : '';
        const targetName = targetId ? Sh51PendingIndividualName(data, targetId, lang, '') : '';
        const countsText = Sh51PendingBatchCountsText(batch.counts ?? batch.summary ?? null, lang);
        const itemCount = Array.isArray(batch.items) ? batch.items.length : null;
        const facts = [{ label: L('批次状态', 'Batch state'), value: Sh51PendingLocalized(statusEntry, lang, statusCode) }];
        if (itemCount !== null) facts.push({ label: L('分项数', 'Items'), value: String(itemCount) });
        if (targetId) facts.push({ label: L('目标个体', 'Target individual'), value: targetName || `#${targetId.slice(-6)}` });
        if (countsText) facts.push({ label: L('计数', 'Counts'), value: countsText });
        const item = Sh51PendingFinalizeItem({
          id,
          individualId: '',
          global: false,
          scopeKind: 'owner',
          kind: 'batch',
          title: L('旧资料认领批次', 'Legacy claim batch'),
          summary: countsText || L('批次没有提供计数。', 'The batch provided no counts.'),
          status: { code: statusCode, label: Sh51PendingLocalized(statusEntry, lang, statusCode), tone: statusEntry.tone || 'neutral' },
          objectLabel: L('旧资料批次', 'Legacy claim batch'),
          scopeLabel: targetId ? L(`目标：${targetName || `#${targetId.slice(-6)}`}`, `Target: ${targetName || `#${targetId.slice(-6)}`}`) : L('目标未提供', 'Target not provided'),
          createdAt: batch.createdAt ?? batch.createdAtUtcMs ?? null,
          updatedAt: batch.updatedAt ?? batch.updatedAtUtcMs ?? null,
          facts,
        }, source, lang);
        if (item) items.push(item);
      }
      return { items, error: null };
    }
    function Sh51PendingSectionScope(source, scopes, data, lang, authOutcome) {
      const L = sh51Lang(lang);
      if (source === 'authorization.view') {
        const targetId = scopes && scopes.target ? scopes.target.individualId : '';
        const dataName = Sh51PendingIndividualName(data, targetId, lang, '');
        const name = dataName || (authOutcome && authOutcome.targetLabel) || '';
        return name ? `${L('当前查看个体', 'Current individual')} · ${name}` : L('当前查看个体未确定', 'Current individual not determined');
      }
      if (source === 'life.view') {
        const text = Sh51PendingScopeText(scopes && scopes.lifeScope, lang);
        return text ? `${text} · ${L('受众 owner', 'audience owner')}` : L('没有可信的工作区/会话', 'No trusted workspace/session');
      }
      if (source === 'integration.view') {
        const text = Sh51PendingScopeText(scopes && scopes.guidePayload, lang);
        return text ? `${text} · ${L('受众 owner', 'audience owner')}` : L('没有可信的工作区/会话', 'No trusted workspace/session');
      }
      if (source === 'wizard.view') return L('DSH profile（全局）· 以提案自带作用域为准', 'DSH profile (global) · per-proposal scope');
      if (source === 'console.owner') return L('负责人 · 全部个体的展示提案', 'Owner · display proposals across all individuals');
      return '';
    }
    function Sh51PendingBuild(authorization, results, data, lang) {
      const scopes = Sh51PendingScopeInfo(data);
      if (!results) {
        return {
          items: [],
          sections: SH51_PENDING_COUNTED_SOURCES.map((source) => {
            const meta = Sh51PendingSourceMeta(source) || {};
            return {
              id: source,
              source,
              sourceLabel: Sh51PendingMetaText(meta, 'title', lang) || source,
              title: Sh51PendingMetaText(meta, 'title', lang) || source,
              summary: Sh51PendingMetaText(meta, 'summary', lang),
              scopeLabel: Sh51PendingSectionScope(source, scopes, data, lang, null),
              icon: meta.icon || 'wishes',
              legacyPage: meta.legacyPage || '',
              actionLabel: Sh51PendingMetaText(meta, 'action', lang),
              items: [],
              count: null,
              state: 'loading',
              error: null,
            };
          }),
          legacyClaims: [],
          errors: [],
          unknownSources: [],
          total: null,
        };
      }
      const authOutcome = Sh51PendingAuthorizationOutcome(authorization, data, lang, scopes.target);
      const parsed = { 'authorization.view': authOutcome };
      if (results) {
        for (const source of ['life.view', 'integration.view', 'wizard.view', 'console.owner']) {
          const read = Sh51PendingReadOutcome(results, source);
          if (!read.ok) { parsed[source] = { items: [], error: read.error }; continue; }
          if (source === 'life.view') parsed[source] = Sh51PendingFromLife(read.value, data, lang);
          else if (source === 'integration.view') parsed[source] = Sh51PendingFromIntegration(read.value, lang);
          else if (source === 'wizard.view') parsed[source] = Sh51PendingFromWizard(read.value, lang);
          else parsed[source] = Sh51PendingFromConsole(read.value, data, lang);
        }
      }
      const errors = [];
      const sections = [];
      for (const source of SH51_PENDING_COUNTED_SOURCES) {
        const meta = Sh51PendingSourceMeta(source) || {};
        const outcome = parsed[source];
        let state = 'loading';
        let items = [];
        let error = null;
        if (source !== 'authorization.view' && !results) {
          state = 'loading';
        } else if (!outcome) {
          state = 'error';
          error = Sh51PendingErrorEntry(source, 'source-unavailable', '');
        } else {
          items = Sh51PendingDedupe(Array.isArray(outcome.items) ? outcome.items : []);
          error = outcome.error || null;
          state = error ? 'error' : 'ok';
        }
        if (error) errors.push(error);
        sections.push({
          id: source,
          source,
          sourceLabel: Sh51PendingMetaText(meta, 'title', lang) || source,
          title: Sh51PendingMetaText(meta, 'title', lang) || source,
          summary: Sh51PendingMetaText(meta, 'summary', lang),
          scopeLabel: Sh51PendingSectionScope(source, scopes, data, lang, authOutcome),
          icon: meta.icon || 'wishes',
          legacyPage: meta.legacyPage || '',
          actionLabel: Sh51PendingMetaText(meta, 'action', lang),
          items,
          count: state === 'ok' ? items.length : null,
          state,
          error,
        });
      }
      let legacyClaims = [];
      if (results) {
        for (const source of SH51_PENDING_LEGACY_SOURCES) {
          const read = Sh51PendingReadOutcome(results, source);
          if (!read.ok) { errors.push(read.error); continue; }
          const outcome = source === 'legacyClaim.sources'
            ? Sh51PendingFromLegacySources(read.value, lang)
            : Sh51PendingFromLegacyBatches(read.value, data, lang);
          if (outcome.error) errors.push(outcome.error);
          legacyClaims = legacyClaims.concat(Array.isArray(outcome.items) ? outcome.items : []);
        }
      }
      legacyClaims = Sh51PendingDedupe(legacyClaims);
      const seen = new Set();
      const items = [];
      for (const section of sections) {
        for (const item of section.items) {
          if (!item || !item.key || seen.has(item.key)) continue;
          seen.add(item.key);
          items.push(item);
        }
      }
      const unknownSources = [];
      for (const error of errors) {
        if (error && typeof error.source === 'string' && !unknownSources.includes(error.source)) unknownSources.push(error.source);
      }
      const total = results && errors.length === 0 ? items.length : null;
      return { items, sections, legacyClaims, errors, unknownSources, total };
    }
    /**
     * Read-only pending aggregation for the wish box and the top-bar badge.
     * Reads on mount, when refreshKey changes and when the trusted scope changes;
     * never polls and never writes. A failed or unverifiable source is reported as
     * unknown (total null) and never as zero.
     */
    function useSh51PendingItems({ lang, call, data, authorization, refreshKey } = {}) {
      const scopes = Sh51PendingScopeInfo(data);
      const contextKey = scopes.contextKey;
      const hasData = Boolean(data);
      const requestKey = `${contextKey}|${refreshKey ?? 0}`;
      const scopesRef = React.useRef(scopes);
      scopesRef.current = scopes;
      const refreshRef = React.useRef(refreshKey);
      refreshRef.current = refreshKey;
      const seqRef = React.useRef(0);
      const [state, setState] = React.useState({ contextKey: '', requestKey: '', loading: true, loadedAt: null, results: null });
      const load = React.useCallback(async () => {
        const requestId = ++seqRef.current;
        const current = scopesRef.current;
        const key = current.contextKey;
        setState((previous) => (previous.contextKey === key
          ? { ...previous, loading: true }
          : { contextKey: key, requestKey: '', loading: true, loadedAt: null, results: null }));
        let results = null;
        try {
          results = await Sh51PendingReadAll(call, current);
        } catch {
          results = {};
        }
        if (requestId !== seqRef.current) return;
        setState({
          contextKey: key,
          requestKey: `${key}|${refreshRef.current ?? 0}`,
          loading: false,
          loadedAt: Date.now(),
          results,
        });
      }, [call, contextKey]);
      React.useEffect(() => {
        if (!hasData) return undefined;
        void load();
        return () => { seqRef.current += 1; };
      }, [load, refreshKey, hasData]);
      const contextMatches = state.contextKey === contextKey;
      const results = contextMatches ? state.results : null;
      const built = Sh51PendingBuild(authorization, results, data, lang);
      const loadedAt = contextMatches && typeof state.loadedAt === 'number' && Number.isFinite(state.loadedAt) ? state.loadedAt : null;
      const loading = !contextMatches || state.loading || state.requestKey !== requestKey || !results;
      return {
        items: built.items,
        sections: built.sections,
        legacyClaims: built.legacyClaims,
        loading,
        errors: built.errors,
        loadedAt,
        total: built.total,
        reload: load,
        unknownSources: built.unknownSources,
      };
    }
    const SH51_APPROVALS_STYLE = `
.sh51-approvals-kicker{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-approvals-tally{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:16px;margin:16px 0 0;border:1px solid var(--sh51-border);border-radius:var(--sh51-radius);padding:18px;background:linear-gradient(145deg,color-mix(in srgb,var(--sh51-brand) 10%,var(--sh51-surface)),color-mix(in srgb,var(--sh51-purple) 8%,var(--sh51-surface)));box-shadow:0 1px 2px rgba(35,55,100,.025);min-width:0}
.sh51-approvals-tally-label{margin:0;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-approvals-tally-number{margin:4px 0 0;font-size:38px;line-height:1.05;font-weight:750;letter-spacing:-.03em;color:var(--sh51-text);font-variant-numeric:tabular-nums}
.sh51-approvals-tally-unknown{margin:4px 0 0;font-size:30px;line-height:1.1;font-weight:750;color:var(--sh51-warn)}
.sh51-approvals-tally-copy{margin:8px 0 0;font-size:12px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-tally-meta{display:flex;flex-direction:column;justify-content:center;gap:7px;min-width:0}
.sh51-approvals-meta-line{display:flex;align-items:flex-start;gap:6px;margin:0;font-size:11px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-meta-line svg{flex:none;margin-top:2px}
.sh51-approvals-skeleton{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.sh51-approvals-sk-number{width:66px;height:38px;margin-top:4px;border-radius:10px}
.sh51-approvals-sk-source{height:122px;border-radius:14px}
.sh51-approvals-sk-line{height:11px;border-radius:6px}
.sh51-approvals-sk-card{height:88px;border-radius:14px}
.sh51-approvals-source-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:10px}
.sh51-approvals-source{display:flex;flex-direction:column;gap:8px;min-width:0;border:1px solid var(--sh51-border);border-radius:14px;background:var(--sh51-surface);padding:12px}
.sh51-approvals-source--error{border-color:color-mix(in srgb,var(--sh51-error) 32%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-error) 3%,var(--sh51-surface))}
.sh51-approvals-source-head{display:flex;align-items:center;gap:8px;min-width:0}
.sh51-approvals-source-icon{flex:none;width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-brand) 9%,var(--sh51-surface));color:var(--sh51-brand)}
.sh51-approvals-source--error .sh51-approvals-source-icon{background:color-mix(in srgb,var(--sh51-error) 9%,var(--sh51-surface));color:var(--sh51-error)}
.sh51-approvals-source-title{margin:0;font-size:12.5px;line-height:1.35;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere;min-width:0}
.sh51-approvals-source-scope{margin:2px 0 0;font-size:10.5px;line-height:1.45;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-source-count{flex:none;margin-left:auto;align-self:flex-start}
.sh51-approvals-source-copy{margin:0;font-size:11px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-source-err{margin:0;font-size:10.5px;line-height:1.5;color:var(--sh51-error);overflow-wrap:anywhere}
.sh51-approvals-source-foot{margin-top:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sh51-approvals-group{margin-top:20px;min-width:0}
.sh51-approvals-items{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:9px}
.sh51-approvals-item{display:flex;flex-direction:column;gap:8px;min-width:0;border:1px solid var(--sh51-border);border-radius:14px;background:var(--sh51-surface);padding:14px;box-shadow:0 1px 2px rgba(35,55,100,.02)}
.sh51-approvals-item-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap;min-width:0}
.sh51-approvals-item-title{margin:0;flex:1 1 180px;min-width:0;font-size:13.5px;line-height:1.4;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-approvals-item-summary{margin:0;font-size:12px;line-height:1.65;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-item-context{margin:0;display:flex;align-items:flex-start;gap:6px;flex-wrap:wrap;font-size:11px;line-height:1.5;color:var(--sh51-muted);min-width:0}
.sh51-approvals-item-context svg{flex:none;margin-top:2px}
.sh51-approvals-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:5px 14px;margin:2px 0 0}
.sh51-approvals-fact{min-width:0;display:flex;flex-direction:column;gap:1px}
.sh51-approvals-fact dt{margin:0;font-size:10px;line-height:1.4;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-approvals-fact dd{margin:0;font-size:11.5px;line-height:1.55;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-approvals-item-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px;padding-top:9px;border-top:1px solid var(--sh51-border)}
.sh51-approvals-item-id{margin:0;min-width:0;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-item-time{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.45;color:var(--sh51-muted);white-space:nowrap}
.sh51-approvals-item-open{margin-left:auto}
.sh51-approvals-alert{padding:12px 13px}
.sh51-approvals-alert .sh51-btn{margin-top:9px}
.sh51-approvals-alert-title{margin:0 0 4px;font-size:12.5px;line-height:1.5;font-weight:700}
.sh51-approvals-alert-list{margin:4px 0 0;padding-left:18px;font-size:11.5px;line-height:1.6;overflow-wrap:anywhere}
.sh51-approvals-alert-list li+li{margin-top:3px}
.sh51-approvals-footer{margin:22px 0 0;font-size:11px;line-height:1.65;color:var(--sh51-muted)}
.sh51-approvals-empty-wrap{margin-top:16px}
.sh51-approvals-zero{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:16px 0 0;border:1px solid color-mix(in srgb,var(--sh51-ok) 28%,var(--sh51-border));border-radius:var(--sh51-radius);padding:14px 16px;background:color-mix(in srgb,var(--sh51-ok) 6%,var(--sh51-surface));min-width:0}
.sh51-approvals-zero-icon{flex:none;width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-ok) 12%,var(--sh51-surface));color:var(--sh51-ok)}
.sh51-approvals-zero-main{flex:1 1 250px;min-width:0}
.sh51-approvals-zero-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sh51-approvals-zero-title{margin:0;font-size:14px;line-height:1.4;font-weight:700;color:var(--sh51-text)}
.sh51-approvals-zero-copy{margin:3px 0 0;font-size:11.5px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-approvals-zero>.sh51-btn{flex:none}
.sh51-approvals-sources-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:16px 0 0}
.sh51-approvals-sources-panel{margin-top:8px;min-width:0}
.sh51-approvals-zero-sources{display:flex;flex-direction:column;gap:8px;margin-top:12px;min-width:0}
.sh51-approvals-zero-sources-panel{margin-top:2px;min-width:0}
.sh51-approvals-sources-panel[hidden],.sh51-approvals-zero-sources-panel[hidden]{display:none}
@media (max-width:760px){.sh51-approvals-tally{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.sh51-approvals-item-foot{align-items:stretch}.sh51-approvals-item-open{margin-left:0;width:100%}.sh51-approvals-item-time{white-space:normal}.sh51-approvals-zero{align-items:flex-start}.sh51-approvals-zero>.sh51-btn{width:100%}}
`;
    function Sh51ApprovalsItemCard({ item, lang, onOpenLegacy }) {
      const L = sh51Lang(lang);
      if (!item || typeof item !== 'object') return null;
      const facts = Array.isArray(item.facts) ? item.facts : [];
      const status = item.status && typeof item.status === 'object' ? item.status : {};
      const canOpen = typeof onOpenLegacy === 'function' && typeof item.legacyPage === 'string' && item.legacyPage;
      const contextText = [item.objectLabel, item.scopeLabel].filter(Boolean).join(' · ') || L('作用域未提供', 'Scope not provided');
      return h('li', { className: 'sh51-approvals-item' },
        h('div', { className: 'sh51-approvals-item-head' },
          h('h3', { className: 'sh51-approvals-item-title' }, item.title || L('待处理项', 'Pending item')),
          status.label ? h(Sh51Badge, { tone: status.tone || 'neutral' }, status.label) : null),
        item.summary ? h('p', { className: 'sh51-approvals-item-summary' }, item.summary) : null,
        h('p', { className: 'sh51-approvals-item-context' },
          h(Sh51Icon, { name: 'user', size: 12 }),
          h('span', null, contextText)),
        facts.length ? h('dl', { className: 'sh51-approvals-facts' }, ...facts.map((fact, index) => h('div', {
          className: 'sh51-approvals-fact', key: `${fact.label || 'fact'}-${index}`,
        }, h('dt', null, fact.label || ''), h('dd', null, fact.value || '—')))) : null,
        h('div', { className: 'sh51-approvals-item-foot' },
          item.timeLabel ? h('span', { className: 'sh51-approvals-item-time' }, h(Sh51Icon, { name: 'clock', size: 12 }), h('span', null, item.timeLabel)) : null,
          item.id ? h('code', { className: 'sh51-code sh51-approvals-item-id', title: L('原始 ID', 'Original id') }, item.id) : null,
          h(Sh51Button, {
            variant: 'quiet', size: 'sm', icon: 'external', className: 'sh51-approvals-item-open',
            disabled: !canOpen, onClick: () => { if (canOpen) onOpenLegacy(item.legacyPage); },
            title: canOpen ? L('在原页面处理这一项', 'Handle this item on its original page') : L('根未提供旧页入口', 'The root provided no legacy-page entry'),
          }, item.actionLabel || L('打开原处理', 'Open original handler'))));
    }
    function Sh51ApprovalsSourceCard({ section, lang, onOpenLegacy }) {
      const L = sh51Lang(lang);
      if (!section || typeof section !== 'object') return null;
      const state = section.state === 'ok' || section.state === 'error' ? section.state : 'loading';
      const count = typeof section.count === 'number' ? section.count : null;
      const canOpen = typeof onOpenLegacy === 'function' && typeof section.legacyPage === 'string' && section.legacyPage;
      const error = section.error && typeof section.error === 'object' ? section.error : null;
      return h('article', { className: `sh51-approvals-source${state === 'error' ? ' sh51-approvals-source--error' : ''}` },
        h('div', { className: 'sh51-approvals-source-head' },
          h('span', { className: 'sh51-approvals-source-icon' }, h(Sh51Icon, { name: section.icon || 'wishes', size: 15 })),
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('h3', { className: 'sh51-approvals-source-title' }, section.title || section.sourceLabel || L('来源', 'Source')),
            section.scopeLabel ? h('p', { className: 'sh51-approvals-source-scope' }, section.scopeLabel) : null),
          h('span', { className: 'sh51-approvals-source-count' },
            state === 'loading'
              ? h(Sh51Badge, { tone: 'outline' }, L('读取中', 'Reading'))
              : (state === 'error' || count === null
                ? h(Sh51Badge, { tone: 'error' }, L('未知', 'Unknown'))
                : h(Sh51Badge, { tone: count > 0 ? 'brand' : 'outline' }, count > 0 ? L(`${count} 项`, `${count} item${count === 1 ? '' : 's'}`) : L('0 项', '0 items'))))),
        section.summary ? h('p', { className: 'sh51-approvals-source-copy' }, section.summary) : null,
        state === 'error' && error ? h('p', { className: 'sh51-approvals-source-err' }, `${Sh51PendingErrorMessage(error, lang)}${error.code ? ` (${error.code})` : ''}`) : null,
        h('div', { className: 'sh51-approvals-source-foot' },
          h(Sh51Button, {
            variant: 'quiet', size: 'sm', icon: 'external', disabled: !canOpen,
            onClick: () => { if (canOpen) onOpenLegacy(section.legacyPage); },
            title: canOpen ? L('到原页面处理', 'Handle on the original page') : L('根未提供旧页入口', 'The root provided no legacy-page entry'),
          }, section.actionLabel || L('打开原处理', 'Open original handler'))));
    }
    function Sh51ApprovalsSourceGrid({ sections, lang, onOpenLegacy }) {
      const list = Array.isArray(sections) ? sections : [];
      if (list.length === 0) return null;
      return h('div', { className: 'sh51-approvals-source-grid' },
        ...list.map((section) => h(Sh51ApprovalsSourceCard, {
          key: section.id || section.source, section, lang, onOpenLegacy,
        })));
    }
    function Sh51ApprovalsSkeleton({ lang }) {
      const L = sh51Lang(lang);
      return h('div', { className: 'sh51-approvals-skeleton', role: 'status', 'aria-live': 'polite' },
        h('span', { className: 'sh51-visually-hidden' }, L('正在读取待办来源…', 'Reading pending sources…')),
        h('div', { className: 'sh51-approvals-source-grid', 'aria-hidden': 'true' },
          ...Array.from({ length: 5 }, (_, index) => h('div', { key: index, className: 'sh51-skeleton sh51-approvals-sk-source' }))),
        h('div', { 'aria-hidden': 'true' },
          h('div', { className: 'sh51-skeleton sh51-approvals-sk-line', style: { width: '32%' } }),
          h('div', { className: 'sh51-skeleton sh51-approvals-sk-card', style: { marginTop: '10px' } }),
          h('div', { className: 'sh51-skeleton sh51-approvals-sk-card', style: { marginTop: '10px' } })));
    }
    /* call and scopeKey are part of the frozen page contract but intentionally unused here:
     * all reads live in useSh51PendingItems, and the root remounts this page by scopeKey. */
    function Sh51ApprovalsPage({ lang, data, call, pending, onRefresh, onOpenLegacy, scopeKey }) {
      const L = sh51Lang(lang);
      const titleId = React.useId();
      const [retrying, setRetrying] = React.useState(false);
      const [retryError, setRetryError] = React.useState('');
      const [sourcesOpen, setSourcesOpen] = React.useState(false);
      const [zeroSourcesOpen, setZeroSourcesOpen] = React.useState(false);
      const pendingReady = Boolean(pending && typeof pending === 'object');
      const sections = pendingReady && Array.isArray(pending.sections) ? pending.sections : [];
      const legacyClaims = pendingReady && Array.isArray(pending.legacyClaims) ? pending.legacyClaims : [];
      const errors = pendingReady && Array.isArray(pending.errors) ? pending.errors : [];
      const unknownSources = pendingReady && Array.isArray(pending.unknownSources) ? pending.unknownSources : [];
      const loading = pendingReady && pending.loading === true;
      const loadedAt = pendingReady && typeof pending.loadedAt === 'number' && Number.isFinite(pending.loadedAt) ? pending.loadedAt : null;
      const total = pendingReady && typeof pending.total === 'number' && Number.isFinite(pending.total) ? pending.total : null;
      const hasSnapshot = loadedAt !== null;
      const initialLoading = pendingReady && loading && !hasSnapshot;
      const refreshing = loading || retrying;
      const canRefresh = pendingReady && (typeof onRefresh === 'function' || typeof pending.reload === 'function');
      const sectionsOk = sections.filter((section) => section && section.state === 'ok');
      const sectionsUnknown = sections.filter((section) => section && section.state !== 'ok');
      const knownItems = sections.reduce((sum, section) => sum + (section && Array.isArray(section.items) ? section.items.length : 0), 0);
      const legacyErrors = errors.filter((error) => error && (error.source === 'legacyClaim.sources' || error.source === 'legacyClaim.batches'));
      const currentIndividual = (() => {
        try { return data && typeof sh51CurrentIndividual === 'function' ? sh51CurrentIndividual(data) : null; } catch { return null; }
      })();
      const currentName = currentIndividual
        ? Sh51PendingIndividualName(data, currentIndividual.individualId || currentIndividual.fishId || '', lang, currentIndividual.label || '')
        : '';
      async function requestReload() {
        if (retrying) return;
        setRetryError('');
        setRetrying(true);
        try {
          if (typeof onRefresh === 'function') {
            await onRefresh();
          } else if (pendingReady && typeof pending.reload === 'function') {
            await pending.reload();
          } else {
            setRetryError(L('当前没有可用的刷新入口。', 'No refresh entry is available.'));
          }
        } catch (error) {
          setRetryError(typeof sh51ErrorText === 'function' ? sh51ErrorText(error, L('刷新失败', 'Refresh failed')) : L('刷新失败', 'Refresh failed'));
        } finally {
          setRetrying(false);
        }
      }
      const loadedTime = loadedAt !== null ? Sh51PendingTimeLabel(loadedAt, lang) : '';
      let tallyCopy = '';
      if (!pendingReady) tallyCopy = L('待办数据尚未接入。', 'Pending data is not wired.');
      else if (initialLoading) tallyCopy = L('正在读取待办来源，尚未得出数量。', 'Reading pending sources; the count is not available yet.');
      else if (hasSnapshot && sections.length === 0) tallyCopy = L('没有收到来源分组，待办数未知；不能当作 0。', 'No source sections were returned; the pending count is unknown and is not zero.');
      else if (total !== null) tallyCopy = total === 0
        ? L('读取请求均成功，没有失败来源；当前没有待处理项。', 'All read requests succeeded with no failed source; there are no pending items.')
        : L('读取请求均成功，没有失败来源。每项都在原页面处理。', 'All read requests succeeded with no failed source. Each item is handled on its original page.');
      else if (sectionsUnknown.length > 0) tallyCopy = L(`有 ${sectionsUnknown.length} 个待办来源未读取，不能把总数当作 0；已读取到 ${knownItems} 项。`, `${sectionsUnknown.length} pending source(s) were not read, so the total is shown as unknown, not zero; ${knownItems} item(s) were read.`);
      else if (legacyErrors.length > 0) tallyCopy = L(`待办来源均已读取（${knownItems} 项），但旧资料来源未全部读取；按约定总数标为未知。`, `All pending sources were read (${knownItems} item(s)), but not all legacy sources were read; the total is marked unknown.`);
      else tallyCopy = L('仍有来源未读取，总数未知；不会显示为 0。', 'Some sources were not read; the total is unknown and is never shown as zero.');
      const metaLines = [];
      if (pendingReady && hasSnapshot) {
        if (loadedTime) metaLines.push({ key: 'loaded', icon: 'clock', text: L(`上次读取：${loadedTime}`, `Last read: ${loadedTime}`) });
        if (sections.length) metaLines.push({ key: 'sources', icon: 'wishes', text: L(`来源已读取 ${sectionsOk.length} / ${sections.length}`, `Sources read ${sectionsOk.length} / ${sections.length}`) });
        metaLines.push({ key: 'legacy', icon: 'archive', text: L(`旧资料分区 ${legacyClaims.length} 条（不计入待办）`, `Legacy section: ${legacyClaims.length} entry(ies) (not counted)`) });
        if (unknownSources.length) metaLines.push({ key: 'unknown', icon: 'alert', text: L(`${unknownSources.length} 个来源未知`, `${unknownSources.length} source(s) unknown`) });
      }
      const zeroHealthy = hasSnapshot && errors.length === 0 && total === 0 && sections.length > 0
        && sections.every((section) => section && section.state === 'ok');
      const zeroSources = sections.filter((section) => section && section.state === 'ok' && section.count === 0);
      const activeSources = sections.filter((section) => !(section && section.state === 'ok' && section.count === 0));
      const sourceToggleLabel = sourcesOpen
        ? L(`收起来源（${sections.length}）`, `Hide sources (${sections.length})`)
        : L(`查看来源（${sections.length}）`, `View sources (${sections.length})`);
      const sourceToggleIcon = sourcesOpen ? 'chevron-down' : 'chevron-right';
      const zeroSourceToggleLabel = zeroSourcesOpen
        ? L(`收起 ${zeroSources.length} 个 0 项来源`, `Hide ${zeroSources.length} zero-item source${zeroSources.length === 1 ? '' : 's'}`)
        : L(`另有 ${zeroSources.length} 个来源为 0 项`, `${zeroSources.length} more source${zeroSources.length === 1 ? '' : 's'} with 0 items`);
      const itemSections = hasSnapshot ? sections.filter((section) => section && Array.isArray(section.items) && section.items.length > 0) : [];
      const legacyErrorText = legacyErrors.map((error) => `${Sh51PendingSourceLabel(error.source, lang)}${error.code ? ` (${error.code})` : ''}`).join(' · ');
      return h('div', { className: 'sh51-page sh51-approvals-page', 'aria-labelledby': titleId, 'aria-busy': initialLoading ? 'true' : undefined },
        h('style', null, SH51_APPROVALS_STYLE),
        h('header', { className: 'sh51-page-head' },
          h('div', { className: 'sh51-page-head-main' },
            h('p', { className: 'sh51-approvals-kicker' }, L('许愿箱 / 待处理', 'Wish box / Pending')),
            h('h1', { className: 'sh51-page-title', id: titleId }, L('许愿箱', 'Wish box')),
            h('p', { className: 'sh51-page-lead' }, L('汇总可持久、可核实的待处理请求。每项只保留来源、原始 ID、操作语义与原处理入口；不读取私人正文或完整记忆，不保存通用申请。', 'Durable, verifiable requests waiting for a decision. Each entry keeps only its source, original id, operation semantics and original handler; no private bodies or full memories are read, and no generic request log is kept.'))),
          h('div', { className: 'sh51-page-actions' },
            h(Sh51Button, {
              variant: 'secondary', icon: 'refresh',
              onClick: () => { void requestReload(); },
              disabled: refreshing || !canRefresh,
              title: canRefresh ? undefined : L('根未提供刷新入口', 'No refresh entry was provided'),
            }, refreshing ? L('读取中…', 'Reading…') : L('重新读取', 'Read again')))),
        h(Sh51Note, { tone: 'info', icon: 'info', className: 'sh51-approvals-topnote' },
          h('p', { className: 'sh51-body-copy' }, L('只在原页面处理：本页只读汇总，不执行同意或拒绝，也不记录通用申请、不做批量审批；同意请求不等于已经执行。', 'Handled only on the original pages: this page is a read-only summary. It does not approve or reject, keeps no generic request log and does no batch approval; a request is never treated as executed.'))),
        retryError ? h(Sh51Note, { tone: 'error', icon: 'alert', role: 'alert', className: 'sh51-approvals-alert' },
          h('span', null, L('刷新请求失败：', 'Refresh request failed: ') + retryError)) : null,
        zeroHealthy
          ? h('section', { id: 'sh51-approvals-zero', className: 'sh51-approvals-zero' },
            h('span', { className: 'sh51-approvals-zero-icon', 'aria-hidden': 'true' }, h(Sh51Icon, { name: 'check', size: 19 })),
            h('div', { className: 'sh51-approvals-zero-main', role: 'status', 'aria-live': 'polite' },
              h('div', { className: 'sh51-approvals-zero-head' },
                h('h2', { className: 'sh51-approvals-zero-title' }, L('没有待处理的请求', 'No pending requests')),
                h(Sh51Badge, { tone: 'ok', icon: 'check' }, L('0 项', '0 items'))),
              h('p', { className: 'sh51-approvals-zero-copy' }, L('所有来源读取正常。旧资料认领单独列在下方；本页不执行任何决定。', 'All sources were read successfully. Legacy claims are listed separately below; this page takes no action.'))),
            h(Sh51Button, {
              id: 'sh51-approvals-sources-toggle', variant: 'secondary', size: 'sm', icon: sourceToggleIcon,
              'aria-expanded': sourcesOpen, 'aria-controls': 'sh51-approvals-sources-panel',
              onClick: () => setSourcesOpen((value) => !value),
            }, sourceToggleLabel))
          : h('section', { className: 'sh51-approvals-tally', role: 'status', 'aria-live': 'polite' },
            h('div', null,
              h('p', { className: 'sh51-approvals-tally-label' }, L('待处理项', 'Pending items')),
              initialLoading
                ? h('div', { className: 'sh51-skeleton sh51-approvals-sk-number', 'aria-hidden': 'true' })
                : ((hasSnapshot && sections.length === 0) || total === null
                  ? h('p', { className: 'sh51-approvals-tally-unknown' }, pendingReady ? '?' : '—')
                  : h('p', { className: 'sh51-approvals-tally-number' }, String(total))),
              h('p', { className: 'sh51-approvals-tally-copy' }, tallyCopy),
              currentName ? h('p', { className: 'sh51-approvals-tally-copy' }, L(`当前查看：${currentName}`, `Currently viewing: ${currentName}`)) : null),
            h('div', { className: 'sh51-approvals-tally-meta' },
              ...metaLines.map((line) => h('p', { className: 'sh51-approvals-meta-line', key: line.key },
                h(Sh51Icon, { name: line.icon, size: 12 }), h('span', null, line.text))))),
        !pendingReady ? h(Sh51Note, { tone: 'error', icon: 'alert', role: 'alert', className: 'sh51-approvals-alert' },
          h('div', null,
            h('p', { className: 'sh51-approvals-alert-title' }, L('待办数据尚未接入', 'Pending data is not wired')),
            h('p', { className: 'sh51-body-copy' }, L('根尚未传入 useSh51PendingItems 的结果；本页不会用 0 代替。', 'The root has not passed the useSh51PendingItems result yet; this page never substitutes zero.')),
            canRefresh ? h(Sh51Button, { variant: 'secondary', size: 'sm', icon: 'refresh', disabled: refreshing, onClick: () => { void requestReload(); } }, L('重试读取', 'Retry')) : null)) : null,
        pendingReady && !hasSnapshot && !initialLoading ? h(Sh51Note, { tone: 'warn', icon: 'alert', role: 'status', className: 'sh51-approvals-alert' },
          h('div', null,
            h('p', { className: 'sh51-approvals-alert-title' }, L('尚未成功读取待办来源', 'Pending sources have not been read yet')),
            h('p', { className: 'sh51-body-copy' }, L('在读取成功前，本页不显示 0。', 'Before a successful read, this page does not show zero.')),
            canRefresh ? h(Sh51Button, { variant: 'secondary', size: 'sm', icon: 'refresh', disabled: refreshing, onClick: () => { void requestReload(); } }, L('重试读取', 'Retry')) : null)) : null,
        initialLoading ? h(Sh51ApprovalsSkeleton, { lang }) : null,
        hasSnapshot && errors.length > 0 ? h(Sh51Note, { tone: 'error', icon: 'alert', role: 'alert', className: 'sh51-approvals-alert' },
          h('div', null,
            h('p', { className: 'sh51-approvals-alert-title' }, L(`${errors.length} 个来源未读取：部分待办未知`, `${errors.length} source(s) not read: partly unknown`)),
            h('ul', { className: 'sh51-approvals-alert-list' },
              ...errors.map((error, index) => h('li', { key: `${error && error.source ? error.source : 'source'}-${index}` },
                h('span', { className: 'sh51-strong' }, Sh51PendingSourceLabel(error && error.source, lang)), ' — ',
                Sh51PendingErrorMessage(error, lang),
                error && error.code ? h('code', { className: 'sh51-code' }, ` (${error.code})`) : null))),
            h('div', { className: 'sh51-row', style: { marginTop: '8px' } },
              h(Sh51Button, { variant: 'secondary', size: 'sm', icon: 'refresh', disabled: refreshing || !canRefresh, onClick: () => { void requestReload(); } }, refreshing ? L('读取中…', 'Reading…') : L('重试读取', 'Retry'))))) : null,
        hasSnapshot ? h(React.Fragment, null,
          itemSections.map((section) => {
            const safe = String(section.source || section.id || 'section').replace(/[^a-zA-Z0-9_-]+/g, '-');
            const headingId = `${titleId}-${safe}`;
            const ok = section.state === 'ok';
            return h('section', { key: section.id || section.source, className: 'sh51-approvals-group', 'aria-labelledby': headingId },
              h(Sh51SectionHead, { title: section.title, sub: section.scopeLabel || '', id: headingId },
                h(Sh51Badge, { tone: ok ? 'brand' : 'warn' }, ok ? L(`${section.items.length} 项`, `${section.items.length} item(s)`) : L(`已读取 ${section.items.length} 项 · 来源未知`, `${section.items.length} read · source unknown`))),
              !ok ? h(Sh51Note, { tone: 'warn', icon: 'alert' }, L('该来源未完整读取；下面只列出已经返回的项，不能当作全部。', 'This source was not fully read; only returned items are listed, not the complete set.')) : null,
              h('ul', { className: 'sh51-approvals-items' },
                ...section.items.map((item) => h(Sh51ApprovalsItemCard, { key: item.key || item.id, item, lang, onOpenLegacy }))));
          }),
          !zeroHealthy && errors.length > 0 && itemSections.length === 0 ? h('p', { className: 'sh51-approvals-footer' }, L('由于有来源未读取，当前不能确认没有待办；请查看上方错误并重试。', 'Some sources were not read, so this page cannot confirm there is nothing pending; review the errors above and retry.')) : null,
          sections.length > 0 ? h(React.Fragment, null,
            !zeroHealthy ? h('div', { className: 'sh51-approvals-sources-bar' },
              h(Sh51Button, {
                id: 'sh51-approvals-sources-toggle', variant: 'secondary', size: 'sm', icon: sourceToggleIcon,
                'aria-expanded': sourcesOpen, 'aria-controls': 'sh51-approvals-sources-panel',
                onClick: () => setSourcesOpen((value) => !value),
              }, sourceToggleLabel)) : null,
            h('div', {
              id: 'sh51-approvals-sources-panel', className: 'sh51-approvals-sources-panel', hidden: !sourcesOpen,
              role: 'region', 'aria-label': L('来源状态', 'Source status'),
            },
              h(Sh51SectionHead, {
                title: L('来源状态', 'Source status'),
                sub: zeroHealthy
                  ? L('五个待办来源逐一读取，全部为 0 项。', 'The five pending sources were read one by one; all returned zero items.')
                  : L('五个待办来源逐一读取；失败只影响该来源并标为未知；零计数来源在下方收起。', 'The five pending sources are read one by one; a failure affects only that source and is marked unknown; zero-count sources are collapsed below.'),
              }),
              zeroHealthy
                ? h(Sh51ApprovalsSourceGrid, { sections, lang, onOpenLegacy })
                : h(React.Fragment, null,
                  activeSources.length > 0
                    ? h(Sh51ApprovalsSourceGrid, { sections: activeSources, lang, onOpenLegacy })
                    : h('p', { className: 'sh51-approvals-source-copy' }, L('待办来源均报告 0 项；未知来源见上方。', 'All pending sources report 0 items; unknown sources are listed above.')),
                  zeroSources.length > 0 ? h('div', { className: 'sh51-approvals-zero-sources' },
                    h(Sh51Button, {
                      id: 'sh51-approvals-zero-sources-toggle', variant: 'quiet', size: 'sm', icon: zeroSourcesOpen ? 'chevron-down' : 'chevron-right',
                      'aria-expanded': zeroSourcesOpen, 'aria-controls': 'sh51-approvals-zero-sources-panel',
                      onClick: () => setZeroSourcesOpen((value) => !value),
                    }, zeroSourceToggleLabel),
                    h('div', {
                      id: 'sh51-approvals-zero-sources-panel', className: 'sh51-approvals-zero-sources-panel', hidden: !zeroSourcesOpen,
                      role: 'group', 'aria-label': L('零计数来源', 'Zero-count sources'),
                    }, h(Sh51ApprovalsSourceGrid, { sections: zeroSources, lang, onOpenLegacy }))) : null))) : h(Sh51Note, { tone: 'warn', icon: 'alert' },
            h('span', null, L('没有收到来源分组；无法确认待办状态。', 'No source section was returned; the pending state cannot be confirmed.'))),
          h('section', { className: 'sh51-approvals-group', 'aria-labelledby': `${titleId}-legacy` },
            h(Sh51SectionHead, {
              title: L('旧资料认领', 'Legacy data claims'),
              sub: L('单独分区，不计入上方待办数。', 'Separate section; not counted in the pending total.'),
              id: `${titleId}-legacy`,
            }, h(Sh51Badge, { tone: 'outline' }, L('单独分区', 'Separate'))),
            h(Sh51Note, { tone: 'warn', icon: 'lock' },
              h('p', { className: 'sh51-body-copy' }, L('只改变归属、不授予权限：不新增授权、不放宽受众、不启用注入或定时任务，旧文件与旧时间保留。', 'Ownership only, no permission granted: no new grant, no wider audience, no injection or scheduled task; original files and times are kept.'))),
            legacyErrors.length > 0 ? h(Sh51Note, { tone: 'warn', icon: 'alert' },
              h('div', null,
                h('p', { className: 'sh51-body-copy' }, L(`旧资料读数未完整（${legacyErrors.length} 个读取失败）：${legacyErrorText}`, `Legacy reads were incomplete (${legacyErrors.length} failed): ${legacyErrorText}`)),
                h('p', { className: 'sh51-help' }, L('旧资料不计入待办数；这里不能当作没有待认领项。', 'Legacy data is not counted as pending; this must not be read as zero.')))) : null,
            legacyClaims.length > 0
              ? h('ul', { className: 'sh51-approvals-items' },
                ...legacyClaims.map((item) => h(Sh51ApprovalsItemCard, { key: item.key || item.id, item, lang, onOpenLegacy })))
              : h('p', { className: 'sh51-approvals-source-copy' }, legacyErrors.length > 0
                ? L('旧资料当前可能还有待认领项，但来源未全部读取，不能当作没有。', 'There may be legacy items to claim, but not all sources were read; this is not zero.')
                : L('当前没有可认领的旧资料或批次。', 'No legacy data or batch to claim right now.')),
            h('div', { className: 'sh51-approvals-source-foot', style: { marginTop: '10px' } },
              h(Sh51Button, {
                variant: 'quiet', size: 'sm', icon: 'external', disabled: typeof onOpenLegacy !== 'function',
                onClick: () => { if (typeof onOpenLegacy === 'function') onOpenLegacy('console'); },
              }, L('到旧总控台处理旧资料', 'Open old Control centre for legacy claims')))),
          h('p', { className: 'sh51-approvals-footer' }, L('本页只读：不保存通用申请、不做批量审批、不把同意请求当作已执行。所有决定请回到原页面按原流程确认。', 'Read-only: this page keeps no generic requests, does no batch approval and never treats a request as executed. Confirm every decision on its original page.'))) : null);
    }
