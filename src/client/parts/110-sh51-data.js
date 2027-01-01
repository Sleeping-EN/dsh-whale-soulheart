    /* Soulheart 5.1.0 control centre — read-only data adaptation and shared definitions. */
    const SH51_VERSION_LABEL = typeof VERSION === 'string' ? VERSION : '5.1.0';
    const SH51_CATEGORIES = [
      { id: 'all', label: { zh: '全部', en: 'All' } },
      { id: 'daily', label: { zh: '日常生活', en: 'Everyday life' } },
      { id: 'memory', label: { zh: '记忆与成长', en: 'Memory & growth' } },
      { id: 'auto', label: { zh: '自主互动', en: 'Autonomous' } },
    ];
    const SH51_CARDS = [
      { id: 'routine', page: 'routine', moduleId: 'A', category: 'daily', color: '#e5577e', icon: 'activity', hasQuickAuth: true, name: { zh: '作息与心跳', en: 'Routines & heartbeat' }, summary: { zh: '作息、到点与内部心跳', en: 'Routine, due times and internal heartbeat' } },
      { id: 'sleep', page: 'sleep', moduleId: 'B', category: 'daily', color: '#7763d8', icon: 'moon', hasQuickAuth: false, name: { zh: '睡眠与梦境', en: 'Sleep & dreams' }, summary: { zh: '睡眠记录、梦境和今晚不记梦', en: 'Sleep tracking, dreams and no-dream tonight' } },
      { id: 'mood', page: 'mood', moduleId: 'C', category: 'daily', color: '#e59a25', icon: 'smile', hasQuickAuth: true, name: { zh: '心情', en: 'Mood' }, summary: { zh: '你与她的心情，以及各自的边界', en: 'Both moods and their own boundaries' } },
      { id: 'days', page: 'days', moduleId: 'D', category: 'daily', color: '#d47a45', icon: 'sun', hasQuickAuth: false, name: { zh: '小日子', en: 'Small days' }, summary: { zh: '计划、兴趣与待确认候选', en: 'Plans, interests and pending proposals' } },
      { id: 'dates', page: 'dates', moduleId: 'E', category: 'daily', color: '#c06a9f', icon: 'calendar', hasQuickAuth: false, name: { zh: '纪念日', en: 'Anniversaries' }, summary: { zh: '纪念日、提醒与一个安静的日子', en: 'Anniversaries, reminders and quiet dates' } },
      { id: 'diary', page: 'diary', moduleId: 'F', category: 'daily', color: '#3d88cd', icon: 'book', hasQuickAuth: true, name: { zh: '日记', en: 'Diary' }, summary: { zh: '按本人或当前会话保存的日记', en: 'Entries saved for the owner or this session' } },
      { id: 'h', page: 'h', moduleId: 'H', category: 'memory', color: '#9860d6', icon: 'memory', hasQuickAuth: true, name: { zh: '记忆', en: 'Memory' }, summary: { zh: '记忆正文、来源、受众与版本', en: 'Memory records, sources, audience and versions' } },
      { id: 'j', page: 'j', moduleId: 'J', category: 'memory', color: '#418aaa', icon: 'knowledge', hasQuickAuth: true, name: { zh: '知识库', en: 'Knowledge' }, summary: { zh: '本地知识、出处与核实', en: 'Local knowledge, provenance and verification' } },
      { id: 'continuity', page: 'continuity', moduleId: null, category: 'memory', color: '#1fa485', icon: 'sprout', hasQuickAuth: false, name: { zh: '成长', en: 'Growth' }, summary: { zh: '个体连续性、时间线与经历', en: 'Individual continuity, timeline and experience' } },
      { id: 'persona', page: 'persona', moduleId: 'I', category: 'memory', color: '#3e8da5', icon: 'persona', hasQuickAuth: true, name: { zh: '人设与表达', en: 'Persona & voice' }, summary: { zh: '来源、锁定、确认偏好与表达', en: 'Sources, locks, confirmed preferences and voice' } },
      { id: 'g', page: 'g', moduleId: 'G', category: 'auto', color: '#4b73df', icon: 'chat', hasQuickAuth: true, name: { zh: '主动沟通', en: 'Proactive contact' }, summary: { zh: '联系策略、提醒与发送审批', en: 'Contact policy, reminders and send approval' } },
      { id: 'life', page: 'life', moduleId: 'life', category: 'auto', color: '#d77e48', icon: 'coffee', hasQuickAuth: true, name: { zh: '自主生活', en: 'Autonomous life' }, summary: { zh: '有界自主活动、休息与自主行为', en: 'Bounded activities, rest and autonomy' } },
    ];
    const SH51_SETTINGS_ENTRIES = [
      { id: 'console', label: { zh: '总控台', en: 'Control centre' }, copy: { zh: '当前个体、影响范围、待确认与快捷操作。', en: 'Current individual, impact, pending items and quick actions.' }, icon: 'grid' },
      { id: 'permissions', label: { zh: '授权清单', en: 'Authorizations' }, copy: { zh: '查看模块授权与控制授权；不扩大任何权限。', en: 'Inspect module and control grants; nothing is expanded.' }, icon: 'shield' },
      { id: 'backup', label: { zh: '备份与恢复', en: 'Backup & restore' }, copy: { zh: '升级前快照、对账、恢复与退出路径。', en: 'Pre-upgrade snapshots, reconciliation, recovery and exit paths.' }, icon: 'archive' },
      { id: 'updates', label: { zh: '更新', en: 'Updates' }, copy: { zh: '已装版本、检查更新和经 Host 更新。', en: 'Installed version, checks and Host-mediated updates.' }, icon: 'download' },
      { id: 'appearance', label: { zh: '外观与显示', en: 'Appearance & display' }, copy: { zh: '简洁/专业、隐藏的页面与卡片。', en: 'Simple/Pro mode and hidden pages or cards.' }, icon: 'sun' },
      { id: 'source', label: { zh: '数据源', en: 'Data source' }, copy: { zh: '读取本地来源与备份位置。', en: 'Read local source and backup locations.' }, icon: 'page' },
      { id: 'start', label: { zh: '接入引导', en: 'Get started' }, copy: { zh: '接入、选择工作区与退出路径。', en: 'Onboarding, workspace choice and exit paths.' }, icon: 'link' },
      { id: 'guide', label: { zh: '使用引导', en: 'Guide' }, copy: { zh: '四段体验、许愿与反馈。', en: 'Four guide sections, wishes and feedback.' }, icon: 'book' },
    ];
    function sh51CardById(id) { return SH51_CARDS.find((card) => card.id === id) || null; }
    function sh51CategoryLabel(id, lang) {
      const item = SH51_CATEGORIES.find((category) => category.id === id);
      return item ? item.label[lang] || item.label.zh : id;
    }
    function sh51PageLabel(directory, id, lang, t) {
      const pages = Array.isArray(directory?.pages) ? directory.pages : [];
      const page = pages.find((item) => item.id === id);
      if (page?.label) return page.label[lang] || page.label.zh || page.label.en || id;
      if (typeof t === 'function') return t(`tab.${id}`);
      return id;
    }
    function sh51PageSummary(directory, id, lang) {
      const pages = Array.isArray(directory?.pages) ? directory.pages : [];
      const page = pages.find((item) => item.id === id);
      return page?.summary ? (page.summary[lang] || page.summary.zh || page.summary.en || '') : '';
    }
    function sh51GroupLabel(id, lang) {
      const names = {
        overview: { zh: '总览', en: 'Overview' }, console: { zh: '总控台', en: 'Control centre' },
        daily: { zh: '日常生活', en: 'Everyday life' }, autonomous: { zh: '自主互动', en: 'Autonomous interaction' },
        memory: { zh: '记忆与成长', en: 'Memory & growth' }, settings: { zh: '设置', en: 'Settings' },
      };
      return names[id]?.[lang] || id;
    }
    function sh51Lang(lang) { return (zh, en) => lang === 'zh' ? zh : en; }
    function sh51Text(lang, value) {
      if (value && typeof value === 'object') return value[lang] || value.zh || value.en || '';
      return value === null || value === undefined ? '' : String(value);
    }
    function sh51ErrorText(error, fallback = '') {
      if (!error) return fallback;
      const raw = error instanceof Error ? error.message : String(error);
      return raw.replace(/\s+/g, ' ').trim().slice(0, 260) || fallback;
    }
    function sh51ScopeKey(data) {
      return `${data?.scopeStatus?.revision ?? 'none'}|${data?.diaryContext?.workspaceId ?? ''}|${data?.diaryContext?.sessionId ?? ''}|${data?.diaryContext?.contextAudience ?? ''}|${data?.workspaceContext?.workspaceId ?? ''}`;
    }
    function sh51CurrentView(data) {
      const dir = data?.consoleDirectory;
      if (!dir?.ok) return null;
      const views = Array.isArray(dir.views) ? dir.views : [];
      const candidates = [data?.consoleResolution?.viewId, dir.selectedViewId, dir.selection?.viewId, data?.consoleContext?.viewId];
      const viewId = candidates.find((id) => typeof id === 'string' && id) || '';
      if (!viewId) return null;
      return views.find((view) => view?.viewId === viewId && !view.removed && !view.hidden) || null;
    }
    function sh51CurrentIndividual(data) {
      const dir = data?.consoleDirectory;
      const view = sh51CurrentView(data);
      if (!dir?.ok || !view) return null;
      const list = Array.isArray(dir.individuals) ? dir.individuals : [];
      return list.find((item) => item.individualId === view.fishId || item.individualId === view.individualId) || null;
    }
    function sh51CurrentTarget(data) {
      const view = sh51CurrentView(data);
      if (!view?.viewId) return null;
      const targetState = view.targetState;
      if (targetState && targetState.valid === false) return null;
      const resolution = data?.consoleResolution;
      if (resolution && resolution.ok === false && resolution.viewId === view.viewId) return null;
      if (view.fishId && !sh51CurrentIndividual(data)) return null;
      return { viewId: view.viewId, individualId: view.fishId || view.individualId || '' };
    }
    function sh51IndividualNames(individuals, lang) {
      const list = Array.isArray(individuals) ? individuals : [];
      const labelOf = (item) => {
        const value = item?.label ?? item?.display?.label ?? null;
        return typeof value === 'string' && value.trim() ? value.trim() : '';
      };
      const unnamed = lang === 'zh' ? '未命名个体' : 'Unnamed individual';
      const counts = new Map();
      for (const item of list) {
        const key = labelOf(item).toLowerCase();
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
      const names = new Map();
      for (const item of list) {
        const id = item?.individualId || item?.fishId || '';
        const label = labelOf(item);
        const tail = id ? String(id).slice(-6) : '';
        const needsSuffix = !label || (counts.get(label.toLowerCase()) || 0) > 1;
        const base = label || unnamed;
        names.set(id, needsSuffix && tail ? `${base} · #${tail}` : base);
      }
      return names;
    }
    function sh51IndividualName(individual, lang, allIndividuals = null) {
      const id = individual?.individualId || individual?.fishId || '';
      if (Array.isArray(allIndividuals)) {
        const names = sh51IndividualNames(allIndividuals, lang);
        if (id && names.has(id)) return names.get(id);
      }
      const label = individual?.label ?? individual?.display?.label ?? null;
      if (typeof label === 'string' && label.trim()) return label.trim();
      const tail = id ? String(id).slice(-6) : '';
      const base = lang === 'zh' ? '未命名个体' : 'Unnamed individual';
      return tail ? `${base} · #${tail}` : base;
    }
    function sh51ViewName(view, individual, lang, allIndividuals = null) {
      if (individual) return sh51IndividualName(individual, lang, allIndividuals);
      const label = view?.customLabel ?? view?.display?.label;
      if (typeof label === 'string' && label.trim()) return label.trim();
      if (view?.label) return String(view.label);
      return lang === 'zh' ? '未选择个体' : 'No individual selected';
    }
    function sh51AvatarUrl(individual) {
      const value = individual?.avatarImage ?? individual?.display?.avatarImage ?? null;
      return typeof value === 'string' && value ? value : null;
    }
    function sh51TargetKey(target) {
      if (!target) return '';
      if (target.viewId) return `view:${target.viewId}`;
      if (target.individualId) return `individual:${target.individualId}`;
      return '';
    }
    /**
     * Read-only authorization view for the currently selected overview. One
     * request per target/refresh, shared by all home cards and module pages.
     * Missing or invalid targets stay read-only; no default channel is guessed.
     */
    function useSh51Authorization(lang, call, target, refreshKey = 0) {
      const targetKey = sh51TargetKey(target);
      const viewId = target?.viewId || '';
      const individualId = target?.individualId || '';
      const [state, setState] = React.useState({ view: null, loading: false, error: '', targetRequired: !targetKey, loadedKey: '' });
      const seqRef = React.useRef(0);
      const load = React.useCallback(async () => {
        const requestId = ++seqRef.current;
        if (!targetKey || typeof call !== 'function') {
          setState({ view: null, loading: false, error: '', targetRequired: true, loadedKey: targetKey });
          return;
        }
        setState({ view: null, loading: true, error: '', targetRequired: false, loadedKey: targetKey });
        try {
          const payload = viewId ? { viewId } : { individualId };
          const result = await call('authorization.view', payload);
          if (requestId !== seqRef.current) return;
          if (!result?.ok) {
            const code = result?.code || (result?.selectionRequired ? 'target-required' : 'authorization-view-failed');
            setState({ view: null, loading: false, error: code, targetRequired: result?.selectionRequired === true || code === 'target-required', loadedKey: targetKey });
            return;
          }
          setState({ view: result, loading: false, error: '', targetRequired: false, loadedKey: targetKey });
        } catch (error) {
          if (requestId !== seqRef.current) return;
          setState({ view: null, loading: false, error: sh51ErrorText(error, 'authorization-view-failed'), targetRequired: false, loadedKey: targetKey });
        }
      }, [call, targetKey, viewId, individualId]);
      React.useEffect(() => {
        void load();
        return () => { seqRef.current += 1; };
      }, [load, refreshKey]);
      const fresh = state.loadedKey === targetKey;
      return {
        view: fresh && targetKey ? state.view : null,
        loading: !targetKey ? false : (!fresh || state.loading || state.loadedKey === ''),
        error: fresh ? state.error : '',
        targetRequired: !targetKey || (fresh && state.targetRequired),
        targetKey,
        reload: load,
      };
    }
    function sh51CardModel(card, context) {
      const { t, lang, data, loading, error } = context;
      const read = (fn) => {
        try { return fn(context) || null; } catch { return null; }
      };
      switch (card.id) {
        case 'routine': return read(() => {
          if (loading) return { label: card.name[lang], value: t('value.loading'), help: card.summary[lang] };
          if (error) return { label: card.name[lang], value: t('value.disconnected'), help: card.summary[lang] };
          const summary = readRoutineSummaryCard({ t, lang, data, loading, error });
          const heartbeat = readHeartbeatCard({ t, data, loading, error });
          const help = [summary?.value, heartbeat?.value].filter(Boolean).join(' · ') || card.summary[lang];
          return { label: card.name[lang], value: summary?.value || heartbeat?.value || '—', help };
        });
        case 'sleep': return read(() => readSleepSummaryCard({ t, lang, data, loading, error }));
        case 'mood': return read(() => readMoodSummaryCard({ t, lang, data, loading, error }));
        case 'days': return read(() => readDayPlanSummaryCard({ t, lang, data, loading, error }));
        case 'dates': return read(() => readDatesSummaryCard({ t, lang, data, loading, error }));
        case 'diary': return read(() => readFDiarySummaryCard({ t, lang, data, loading, error }));
        case 'j': return read(() => readJKnowledgeCard({ t, lang, data, loading, error }));
        case 'continuity': return read(() => readContinuityCard({ t, lang, data, loading, error }));
        case 'persona': return read(() => readPersonaStatusCard({ t, data, loading, error }));
        case 'g': return read(() => readGProactiveCard({ t, lang, data, loading, error }));
        case 'life': return read(() => readLifeStatusCard({ t, lang, data, loading, error }));
        case 'h': {
          if (loading) return { label: card.name[lang], value: t('value.loading'), help: card.summary[lang] };
          if (error) return { label: card.name[lang], value: t('value.disconnected'), help: card.summary[lang] };
          const summary = data?.hMemorySummary;
          if (!summary?.ok) return { label: card.name[lang], value: t('value.unavailable'), help: card.summary[lang] };
          const counts = summary.summary?.counts || {};
          const active = Number(counts.active) || 0;
          const pending = Number(counts.candidate) || 0;
          const archived = Number(counts.archived) || 0;
          return {
            label: card.name[lang],
            value: lang === 'zh' ? `已保存 ${active} 条记忆` : `${active} active memories`,
            help: lang === 'zh' ? `候选 ${pending} · 归档 ${archived} · 当前工作区` : `Candidates ${pending} · archived ${archived} · current workspace`,
          };
        }
        default: return { label: card.name[lang], value: '—', help: card.summary[lang] };
      }
    }
