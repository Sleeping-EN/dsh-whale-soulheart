    function Dashboard({ t, lang, data, loading, error, onRefresh, onReloadDefault, call, onSnapshot, onActivateView }) {
      const [tab, setTab] = React.useState(null);
      const [viewManager, setViewManager] = React.useState(null);
      const [pendingView, setPendingView] = React.useState(null);
      const [viewError, setViewError] = React.useState('');
      const [showAllTabs, setShowAllTabs] = React.useState(false);
      const [featureSearch, setFeatureSearch] = React.useState('');
      const [uiPrefs, setUiPrefs] = React.useState(data?.uiPreferences || { mode: 'simple', hiddenPages: [], hiddenCards: [] });
      const [modeBusy, setModeBusy] = React.useState(false);
      React.useEffect(() => {
        if (data?.uiPreferences) setUiPrefs(data.uiPreferences);
      }, [JSON.stringify(data?.uiPreferences || null)]);
      const activeTab = tab ?? (data?.state?.status === 'ok' ? 'overview' : 'start');
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const isStart = activeTab === 'start';
      const isGuide = activeTab === 'guide';
      const isOverview = activeTab === 'overview';
      const isSource = activeTab === 'source';
      const isRoutine = activeTab === 'routine';
      const isMood = activeTab === 'mood';
      const isDiary = activeTab === 'diary';
      const isAutonomy = activeTab === 'autonomy';
      const isLife = activeTab === 'life';
      const isSleep = activeTab === 'sleep';
      const isDays = activeTab === 'days';
      const isDates = activeTab === 'dates';
      const isG = activeTab === 'g';
      const isH = activeTab === 'h';
      const isJ = activeTab === 'j';
      const isPersona = activeTab === 'persona';
      const isModules = activeTab === 'modules';
      const isContinuity = activeTab === 'continuity';
      const isConsole = activeTab === 'console';
      const isPermissions = activeTab === 'permissions';
      const isResources = activeTab === 'resources';
      const isUpdates = activeTab === 'updates';
      const isBackup = activeTab === 'backup';
      const isAppearance = activeTab === 'appearance';
      const navDirectory = data?.featureDirectory?.pages?.length ? data.featureDirectory : FEATURE_DIRECTORY;
      const navGroups = Array.isArray(navDirectory?.groups) && navDirectory.groups.length ? navDirectory.groups : SOULHEART_NAV_FALLBACK;
      const activeGroup = navGroups.find((group) => (group.pages || []).some((page) => (typeof page === 'string' ? page : page.id) === activeTab)) || navGroups[0] || { id: 'overview', pages: ['overview'] };
      const activeGroupId = activeGroup.id;
      const activeGroupPageIds = (activeGroup.pages || []).map((page) => typeof page === 'string' ? page : page.id);
      const hiddenPages = Array.isArray(uiPrefs?.hiddenPages) ? uiPrefs.hiddenPages : [];
      const hiddenCards = Array.isArray(uiPrefs?.hiddenCards) ? uiPrefs.hiddenCards : [];
      const uiMode = uiPrefs?.mode === 'pro' ? 'pro' : 'simple';
      const visibleInGroup = (id) => activeGroupPageIds.includes(id) && !hiddenPages.includes(id);
      const groupLabel = (group) => L(
        { overview: '总览', console: '总控台', daily: '日常生活', autonomous: '自主互动', memory: '记忆与成长', settings: '设置' }[group.id] || group.id,
        { overview: 'Overview', console: 'Control centre', daily: 'Everyday life', autonomous: 'Autonomous interaction', memory: 'Memory & growth', settings: 'Settings' }[group.id] || group.id);
      const pageLabel = (id) => {
        const page = Array.isArray(navDirectory?.pages) ? navDirectory.pages.find((item) => item.id === id) : null;
        return page?.label?.[lang] || page?.label?.zh || t(`tab.${id}`);
      };
      const searchText = featureSearch.trim().toLowerCase();
      const searchResults = searchText && Array.isArray(navDirectory?.pages)
        ? navDirectory.pages.filter((page) => {
          const aliases = Array.isArray(page.aliases) ? page.aliases : [];
          return [page.label?.[lang], page.label?.zh, page.label?.en, page.moduleId, ...aliases]
            .filter(Boolean).some((value) => String(value).toLowerCase().includes(searchText));
        }).slice(0, 12)
        : [];
      async function saveUiMode(mode) {
        if (modeBusy || !call || mode === uiMode) return;
        setModeBusy(true);
        try {
          const value = await call('ui.setPreferences', { ...uiPrefs, mode });
          if (value?.ok) setUiPrefs(value.preferences);
        } catch { /* the page reports transport failures on explicit refresh */ }
        finally { setModeBusy(false); }
      }
      function chooseGroup(group) {
        const pages = (group.pages || []).map((page) => typeof page === 'string' ? page : page.id).filter((id) => !hiddenPages.includes(id));
        const target = pages[0] || (group.pages || []).map((page) => typeof page === 'string' ? page : page.id)[0];
        if (target) setTab(target);
      }
      // Scope-dependent panels remount whenever the confirmed binding revision
      // or the Host-issued diary context changes. This drops stale previews,
      // drafts and in-flight results without touching durable data. The C mood
      // panel is intentionally not keyed here: its own workspace selector stays
      // independent from Q498 binding.
      const scopeStatus = data?.scopeStatus ?? null;
      const scopeRevision = scopeStatus?.revision ?? 'none';
      const scopeKey = `${scopeRevision}|${data?.diaryContext?.workspaceId ?? ''}|${data?.diaryContext?.sessionId ?? ''}|${data?.diaryContext?.contextAudience ?? ''}|${data?.workspaceContext?.workspaceId ?? ''}`;
      const scoped = (name, panel) => h(React.Fragment, { key: `${name}:${scopeKey}` }, panel);
      async function activateView(view) {
        if (!view?.viewId || pendingView) return;
        setViewError(''); setPendingView(view);
        try {
          const result = await onActivateView(view);
          if (result && result.ok === false) setViewError(lang === 'zh' ? `切换未完成（${result.code || 'unknown'}），旧内容已清空。` : `Switch not completed (${result.code || 'unknown'}); old content was cleared.`);
        } catch (err) { setViewError(err instanceof Error ? err.message : String(err)); }
        finally { setPendingView(null); }
      }
      function targetGate() {
        const dir = data?.consoleDirectory;
        const resolution = data?.consoleResolution;
        const selection = dir?.selection || {};
        const view = (dir?.views || []).find((item) => item.viewId === resolution?.viewId || item.viewId === selection.viewId) || null;
        const reason = resolution?.reason || view?.targetState?.reason || selection.reason || 'choose-a-view';
        return h('section', { className: 'soulheart-list-card soulheart-console-empty', id: 'soulheart-console-target-state', role: 'status', style: { marginTop: '24px' } },
          h('h2', { className: 'soulheart-section-title' }, view ? `${consoleViewLabel(view, lang)} #${view.number}` : consoleReasonText(reason, lang)),
          h('p', { className: 'soulheart-section-sub' }, view ? `${consoleViewAttribution(view, lang)} · ${consoleReasonText(reason, lang)}` : consoleReasonText(reason, lang)),
          view?.targetState?.valid === false ? h('p', { className: 'soulheart-card-help' }, L('标签名称、编号、顺序与布局均保留；旧正文和临时状态已留空。不会自动回退到另一条鱼。', 'The label, number, order and layout are kept; old content and temporary state are blank. There is no fallback to another fish.')) : null,
          h('div', { className: 'soulheart-view-actions', style: { marginTop: '12px' } },
            h('button', { type: 'button', className: 'soulheart-button', onClick: () => setViewManager('views') }, L('管理总览 / 选择或重绑', 'Manage overviews / choose or rebind')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setViewManager('add') }, L('＋ 接入已有个体', '＋ Connect existing individual'))));
      }
      function handleTabKeyDown(event) {
        const order = ['start', 'guide', 'overview', 'routine', 'mood', 'diary', 'autonomy', 'life', 'sleep', 'days', 'dates', 'continuity', 'g', 'h', 'j', 'persona', 'source', 'modules'];
        const id = typeof event.target?.id === 'string' ? event.target.id.replace('soulheart-tab-button-', '') : '';
        const index = order.indexOf(id);
        if (index < 0) return;
        let next = null;
        if (event.key === 'ArrowRight') next = order[(index + 1) % order.length];
        else if (event.key === 'ArrowLeft') next = order[(index - 1 + order.length) % order.length];
        else if (event.key === 'Home') next = order[0];
        else if (event.key === 'End') next = order[order.length - 1];
        if (!next) return;
        event.preventDefault(); setTab(next);
        const button = globalThis.document?.getElementById(`soulheart-tab-button-${next}`);
        if (button && typeof button.focus === 'function') button.focus();
      }
      return h('div', { className: `soulheart-panel soulheart-mode-${uiMode}`, 'aria-label': t('panel.aria'), 'data-ui-mode': uiMode },
        h('style', null, STYLE),
        h('div', { className: 'soulheart-wrap' },
          h('header', { className: 'soulheart-header' },
            h('div', { className: 'soulheart-mark' }, h(Mark, { size: 27 })),
            h('div', { className: 'soulheart-header-main' },
              h('div', { className: 'soulheart-kicker' }, t('header.kicker')),
              h('h1', { className: 'soulheart-title' }, t('header.title')),
              h('p', { className: 'soulheart-lead' }, t('header.lead'))),
            h('span', { className: 'soulheart-badge' }, t(RELEASE_STAGE === 'released' ? 'header.badge' : 'header.badgeCandidate') + ' · ' + VERSION),
            h('button', {
              type: 'button', id: 'soulheart-header-update', className: 'soulheart-refresh',
              onClick: () => setTab('updates'), title: L('打开更新页并手动检查', 'Open Updates and check manually'),
            }, `${L('检查更新', 'Check for updates')} · ${VERSION}`),
            h('button', {
              type: 'button', id: 'soulheart-refresh-all', className: 'soulheart-refresh',
              disabled: loading, onClick: onRefresh,
            }, t('refresh'))),
          h(ConsoleViewBar, {
            lang, data, call, pendingViewId: pendingView?.viewId || null,
            onActivateView: activateView, onManage: (section) => setViewManager(section),
            onDirectoryChanged: onRefresh,
          }),
          viewError ? h('div', { className: 'soulheart-migration-note', role: 'alert' }, viewError) : null,
          pendingView ? h('div', { className: 'soulheart-migration-note', role: 'status' }, L('正在切换总览，旧正文与临时状态已清空…', 'Switching overviews; old content and temporary state were cleared…')) : null,
          viewManager && data?.consoleDirectory?.ok ? h(ConsoleViewManager, {
            key: viewManager, lang, data, call, initialSection: viewManager,
            onClose: () => setViewManager(null), onActivateView: activateView,
            onRefresh, onReloadDefault,
          }) : null,
          h(ScopeBanner, { t, lang, data, call, onSnapshot, onRefresh }),
          h('nav', { className: 'soulheart-primary-nav', 'aria-label': L('六个一级入口', 'Six primary sections') },
            ...navGroups.map((group) => h('button', {
              key: group.id, type: 'button', id: `soulheart-nav-${group.id}`, className: 'soulheart-nav-group',
              'aria-current': activeGroupId === group.id ? 'page' : undefined,
              onClick: () => chooseGroup(group),
            }, groupLabel(group)))),
          h('div', { className: 'soulheart-utility-row' },
            h('label', { className: 'soulheart-search-label', htmlFor: 'soulheart-feature-search' }, L('查找功能', 'Find a feature')),
            h('input', {
              id: 'soulheart-feature-search', type: 'search', className: 'soulheart-input soulheart-search-input',
              value: featureSearch, onChange: (event) => setFeatureSearch(event.target.value),
              placeholder: L('中文、英文、别名或模块字母；只搜索功能目录，不读取私人正文', 'Chinese, English, alias or module letter; searches the feature directory only, never private content'),
            }),
            h('div', { className: 'soulheart-mode-toggle', role: 'group', 'aria-label': L('显示模式', 'Display mode') },
              h('button', { type: 'button', id: 'soulheart-mode-simple', className: 'soulheart-button soulheart-button-quiet', 'aria-pressed': uiMode === 'simple', disabled: modeBusy, onClick: () => void saveUiMode('simple') }, L('简洁', 'Simple')),
              h('button', { type: 'button', id: 'soulheart-mode-pro', className: 'soulheart-button soulheart-button-quiet', 'aria-pressed': uiMode === 'pro', disabled: modeBusy, onClick: () => void saveUiMode('pro') }, L('专业', 'Pro'))),
            h('button', { type: 'button', id: 'soulheart-show-all-features', className: 'soulheart-button soulheart-button-quiet', 'aria-expanded': showAllTabs, onClick: () => setShowAllTabs((value) => !value) }, showAllTabs ? L('收起全部旧入口', 'Hide all entries') : L('全部入口', 'All entries'))),
          searchText ? h('div', { className: 'soulheart-search-results', role: 'region', 'aria-live': 'polite' },
            h('p', { className: 'soulheart-source-footnote' }, searchResults.length ? L(`找到 ${searchResults.length} 个功能入口。只跳转页面，不读取 H/F/J 正文。`, `${searchResults.length} feature entry(ies) found. This only navigates; it reads no H/F/J content.`) : L('没有匹配的功能。可以换中文、英文、别名或模块字母，或打开“全部入口”。', 'No matching feature. Try Chinese, English, an alias or a module letter, or open “All entries”.')),
            ...searchResults.map((page) => h('button', {
              key: page.id, type: 'button', id: `soulheart-search-result-${page.id}`, className: 'soulheart-search-result',
              onClick: () => { setTab(page.id); setFeatureSearch(''); },
            }, `${page.moduleId ? `${page.moduleId} · ` : ''}${page.label?.[lang] || page.label?.zh || page.id} — ${page.summary?.[lang] || ''}`))) : null,
          h('div', { className: 'soulheart-tabs', role: 'tablist', 'aria-label': t('tabs.aria'), onKeyDown: handleTabKeyDown },
            h('button', {
              type: 'button', id: 'soulheart-tab-button-start', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('start'),
              'aria-selected': isStart, 'aria-controls': 'soulheart-tab-start',
              onClick: () => setTab('start'),
            }, t('tab.start')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-guide', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('guide'),
              'aria-selected': isGuide, 'aria-controls': 'soulheart-tab-guide',
              onClick: () => setTab('guide'),
            }, t('tab.guide')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-overview', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('overview'),
              'aria-selected': isOverview, 'aria-controls': 'soulheart-tab-overview',
              onClick: () => setTab('overview'),
            }, t('tab.overview')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-routine', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('routine'),
              'aria-selected': isRoutine, 'aria-controls': 'soulheart-tab-routine',
              onClick: () => setTab('routine'),
            }, t('tab.routine')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-mood', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('mood'),
              'aria-selected': isMood, 'aria-controls': 'soulheart-tab-mood',
              onClick: () => setTab('mood'),
            }, t('tab.mood')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-diary', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('diary'),
              'aria-selected': isDiary, 'aria-controls': 'soulheart-tab-diary',
              onClick: () => setTab('diary'),
            }, t('tab.diary')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-autonomy', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('autonomy'),
              'aria-selected': isAutonomy, 'aria-controls': 'soulheart-tab-autonomy',
              onClick: () => setTab('autonomy'),
            }, t('tab.autonomy')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-life', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('life'),
              'aria-selected': isLife, 'aria-controls': 'soulheart-tab-life',
              onClick: () => setTab('life'),
            }, t('tab.life')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-sleep', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('sleep'),
              'aria-selected': isSleep, 'aria-controls': 'soulheart-tab-sleep',
              onClick: () => setTab('sleep'),
            }, t('tab.sleep')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-days', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('days'),
              'aria-selected': isDays, 'aria-controls': 'soulheart-tab-days',
              onClick: () => setTab('days'),
            }, t('tab.days')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-dates', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('dates'),
              'aria-selected': isDates, 'aria-controls': 'soulheart-tab-dates',
              onClick: () => setTab('dates'),
            }, t('tab.dates')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-continuity', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('continuity'),
              'aria-selected': isContinuity, 'aria-controls': 'soulheart-tab-continuity',
              onClick: () => setTab('continuity'),
            }, t('tab.continuity')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-g', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('g'),
              'aria-selected': isG, 'aria-controls': 'soulheart-tab-g',
              onClick: () => setTab('g'),
            }, t('tab.g')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-h', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('h'),
              'aria-selected': isH, 'aria-controls': 'soulheart-tab-h',
              onClick: () => setTab('h'),
            }, t('tab.h')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-j', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('j'),
              'aria-selected': isJ, 'aria-controls': 'soulheart-tab-j',
              onClick: () => setTab('j'),
            }, t('tab.j')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-persona', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('persona'),
              'aria-selected': isPersona, 'aria-controls': 'soulheart-tab-persona',
              onClick: () => setTab('persona'),
            }, t('tab.persona')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-source', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('source'),
              'aria-selected': isSource, 'aria-controls': 'soulheart-tab-source',
              onClick: () => setTab('source'),
            }, t('tab.source')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-modules', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('modules'),
              'aria-selected': isModules, 'aria-controls': 'soulheart-tab-modules',
              onClick: () => setTab('modules'),
            }, t('tab.modules')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-console', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('console'),
              'aria-selected': isConsole, 'aria-controls': 'soulheart-tab-console', onClick: () => setTab('console'),
            }, t('tab.console')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-permissions', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('permissions'),
              'aria-selected': isPermissions, 'aria-controls': 'soulheart-tab-permissions', onClick: () => setTab('permissions'),
            }, t('tab.permissions')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-resources', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('resources'),
              'aria-selected': isResources, 'aria-controls': 'soulheart-tab-resources', onClick: () => setTab('resources'),
            }, t('tab.resources')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-updates', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('updates'),
              'aria-selected': isUpdates, 'aria-controls': 'soulheart-tab-updates', onClick: () => setTab('updates'),
            }, t('tab.updates')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-backup', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('backup'),
              'aria-selected': isBackup, 'aria-controls': 'soulheart-tab-backup', onClick: () => setTab('backup'),
            }, t('tab.backup')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-appearance', role: 'tab', className: 'soulheart-tab', hidden: !showAllTabs && !visibleInGroup('appearance'),
              'aria-selected': isAppearance, 'aria-controls': 'soulheart-tab-appearance', onClick: () => setTab('appearance'),
            }, t('tab.appearance'))),
          pendingView
            ? h('div', { role: 'tabpanel', className: 'soulheart-list-card', 'aria-live': 'polite', style: { marginTop: '24px' } }, L('正在加载选中的总览…', 'Loading the selected overview…'))
            : data?.consoleDirectory?.ok && data?.consoleResolution?.ok === false && !['start', 'guide', 'source', 'modules', 'console', 'permissions', 'resources', 'updates', 'backup', 'appearance'].includes(activeTab)
              ? targetGate()
            : isConsole
              ? h(ConsoleCenterPanel, { t, lang, data, call, onRefresh, onGo: setTab, onReloadDefault, refreshToken: data?.fetchedAt || '' })
            : isPermissions
              ? h(PermissionsPanel, { lang, data, call, onRefresh, onGo: setTab })
            : isResources
              ? h(ResourcesPanel, { lang, call })
            : isUpdates
              ? h(UpdatesPanel, { lang, call, data })
            : isBackup
              ? h(BackupPanel, { lang, call, data })
            : isAppearance
              ? h(AppearancePanel, { t, lang, data, call, preferences: uiPrefs, onPreferences: setUiPrefs, onRefresh, onGo: setTab })
            : isGuide
            ? scoped('guide', h(GuidePanel, { t, lang, data, call, onGo: setTab }))
            : isStart
            ? h(StartPanel, { t, lang, data, loading, error, onRefresh, call, onSnapshot, onGo: setTab })
            : isOverview
              ? h(Overview, { t, lang, data, loading, error, onRefresh, call, hiddenCards })
              : isRoutine
                ? h(RoutinePanel, { t, data, loading, error, call, onSnapshot })
                : isMood
                  ? h(MoodPanel, { t, lang, call, legacyMood: data?.state?.data?.mood ?? null, data })
                  : isDiary
                    ? scoped('diary', h(DiaryPanel, { t, lang, call, data, onRefresh }))
                    : isAutonomy
                      ? scoped('autonomy', h(AutonomyPanel, { t, lang, data, call, onRefresh }))
                    : isLife
                      ? scoped('life', h(LifePanel, { t, lang, data, call, onRefresh }))
                    : isSleep
                      ? scoped('sleep', h(SleepPanel, { t, lang, data, call, onRefresh }))
                    : isDays
                      ? scoped('days', h(DaysPanel, { t, lang, data, call, onRefresh }))
                    : isDates
                      ? scoped('dates', h(DatesPanel, { t, lang, data, call, onRefresh }))
                    : isContinuity
                      ? scoped('continuity', h(ContinuityPanel, { t, lang, data, call, onRefresh }))
                    : isG
                      ? scoped('g', h(GProactivePanel, { t, lang, data, call, onRefresh, onGo: setTab }))
                    : isH
                      ? scoped('h', h(HMemoryPanel, { t, lang, data, call, onRefresh }))
                    : isJ
                      ? scoped('j', h(JKnowledgePanel, { t, lang, data, call, onRefresh }))
                  : isPersona
                    ? h(PersonaPanel, { t, lang, call, data })
                  : isSource
                    ? h(SourcePanel, { t, lang, data, loading, error, call, onSnapshot })
                    : h(Modules, { t, lang, data })));
    }
