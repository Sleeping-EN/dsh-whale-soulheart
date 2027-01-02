    /* Soulheart 5.1.0 control centre — shell, routing, legacy page mapping and accessibility. */
    class Sh51SectionBoundary extends React.Component {
      constructor(props) { super(props); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      componentDidCatch(error, info) {
        try { console.warn('soulheart.control_center.section_error', { section: this.props.label || 'section', componentStack: String(info?.componentStack || '').slice(0, 320) }); } catch { /* logging is best-effort */ }
      }
      render() {
        if (!this.state.error) return this.props.children;
        const zh = this.props.lang === 'zh';
        return h('section', { className: 'sh51-page', role: 'alert' },
          h('div', { className: 'sh51-note sh51-note--error' },
            h(Sh51Icon, { name: 'alert', size: 16 }),
            h('div', null,
              h('div', { className: 'sh51-strong' }, zh ? '这块内容渲染失败' : 'This section failed to render'),
              h('p', { className: 'sh51-body-copy', style: { marginTop: 4 } }, zh
                ? `原因：${sh51ErrorText(this.state.error, 'render-error')}。顶栏和其他入口仍可用；不会自动重装、重置或写入数据。`
                : `Reason: ${sh51ErrorText(this.state.error, 'render-error')}. The top bar and other entries remain available; nothing is reinstalled, reset or written automatically.`)),
            h(Sh51Button, { variant: 'ghost', size: 'sm', onClick: () => this.setState({ error: null }) }, zh ? '重试' : 'Retry')));
      }
    }
    function Sh51CrumbBar({ items = [], onBack = null, backLabel = '' }) {
      return h('div', { className: 'sh51-row', style: { marginBottom: 10, gap: 6 } },
        typeof onBack === 'function' ? h(Sh51Button, { variant: 'ghost', size: 'sm', icon: 'arrow-left', onClick: onBack }, backLabel) : null,
        h('nav', { 'aria-label': backLabel || 'breadcrumbs' },
          h('div', { className: 'sh51-crumbs', style: { margin: 0 } },
            ...items.map((item, index) => h(React.Fragment, { key: `${item.label}:${index}` },
              index > 0 ? h('span', { className: 'sh51-crumb-sep', 'aria-hidden': 'true' }, '/') : null,
              item.current || typeof item.onClick !== 'function'
                ? h('span', { className: `sh51-crumb ${item.current ? 'current' : ''}`, 'aria-current': item.current ? 'page' : undefined }, item.label)
                : h('button', { type: 'button', className: 'sh51-crumb', onClick: item.onClick }, item.label))))));
    }
    function Sh51Page({ title, lead = '', actions = null, crumbs = [], onBack = null, backLabel = '', hiddenTitle = false, children }) {
      return h('section', { className: 'sh51-page', 'aria-labelledby': 'sh51-page-title' },
        (onBack || crumbs.length > 0) ? h(Sh51CrumbBar, { items: crumbs, onBack, backLabel }) : null,
        h('div', { className: 'sh51-page-head' },
          h('div', { className: 'sh51-page-head-main' },
            h('h1', { id: 'sh51-page-title', className: `sh51-page-title ${hiddenTitle ? 'sh51-visually-hidden' : ''}`.trim(), tabIndex: -1 }, title),
            lead ? h('p', { className: 'sh51-page-lead' }, lead) : null),
          actions ? h('div', { className: 'sh51-page-actions' }, actions) : null),
        children);
    }
    /* R1 shared write-feedback phase for both editors (QuickAuth and H import). */
    function sh51GuardPhase(guard) {
      if (!guard) return 'idle';
      try {
        if (typeof guard.isSubmitting === 'function' && guard.isSubmitting()) return 'submitting';
        if (typeof guard.isPendingVerification === 'function' && guard.isPendingVerification()) return 'verifying';
        if (typeof guard.isDirty === 'function' && guard.isDirty()) return 'dirty';
      } catch { /* a broken guard must not freeze navigation */ }
      return 'idle';
    }
    function Sh51SearchOverlay({ open, onClose, onChoose, items, lang, t }) {
      const L = sh51Lang(lang);
      const [query, setQuery] = React.useState('');
      const [active, setActive] = React.useState(0);
      const inputRef = React.useRef(null);
      const boxRef = React.useRef(null);
      const restoreRef = React.useRef(null);
      const listId = React.useId();
      const optionId = (index) => `${listId}-opt-${index}`;
      const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const results = React.useMemo(() => {
        if (tokens.length === 0) return items.filter((item) => item.common);
        return items.filter((item) => tokens.every((token) => item.search.includes(token)));
      }, [items, query]);
      React.useEffect(() => {
        if (!open) return undefined;
        restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;
        setQuery(''); setActive(0);
        const timer = setTimeout(() => { if (inputRef.current) inputRef.current.focus(); }, 0);
        return () => {
          clearTimeout(timer);
          const restore = restoreRef.current;
          if (restore && typeof restore.focus === 'function' && document.contains(restore)) { try { restore.focus(); } catch { /* best-effort */ } }
        };
      }, [open]);
      React.useEffect(() => { setActive(0); }, [query]);
      React.useEffect(() => { if (active >= results.length) setActive(Math.max(0, results.length - 1)); }, [results.length, active]);
      if (!open) return null;
      const choose = (item) => {
        if (!item) return;
        if (typeof onChoose === 'function') onChoose(item);
      };
      const onBoxKeyDown = (event) => {
        if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
        if (event.key === 'ArrowDown') { event.preventDefault(); if (results.length > 0) setActive((active + 1) % results.length); return; }
        if (event.key === 'ArrowUp') { event.preventDefault(); if (results.length > 0) setActive((active - 1 + results.length) % results.length); return; }
        if (event.key === 'Enter' && event.target === inputRef.current) { event.preventDefault(); choose(results[active]); return; }
        if (event.key !== 'Tab' || !boxRef.current) return;
        const nodes = [...boxRef.current.querySelectorAll('button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((node) => node.getClientRects().length > 0);
        if (nodes.length === 0) return;
        const first = nodes[0]; const last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      };
      const grouped = [];
      for (let index = 0; index < results.length; index += 1) {
        const item = results[index];
        const group = item.group;
        let bucket = grouped.find((entry) => entry.group === group);
        if (!bucket) { bucket = { group, rows: [] }; grouped.push(bucket); }
        bucket.rows.push({ item, index });
      }
      return h('div', { className: 'sh51-searchbackdrop', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose(); } },
        h('div', { className: 'sh51-searchbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': L('搜索功能与入口', 'Search features and entries'), ref: boxRef, onKeyDown: onBoxKeyDown },
          h('div', { className: 'sh51-searchhead' },
            h(Sh51Icon, { name: 'search', size: 19 }),
            h('input', {
              ref: inputRef, type: 'search', value: query, onChange: (event) => setQuery(event.target.value),
              role: 'combobox', 'aria-expanded': 'true', 'aria-controls': listId, 'aria-autocomplete': 'list',
              'aria-activedescendant': results.length > 0 ? optionId(active) : undefined,
              placeholder: L('搜索功能、设置或旧页面… 只查目录，不读私人正文', 'Search features, settings or legacy pages… directory only, never private content'),
            }),
            h('button', { type: 'button', className: 'sh51-iconbtn', 'aria-label': L('关闭搜索', 'Close search'), onClick: onClose }, h(Sh51Icon, { name: 'close', size: 17 }))),
          h('div', { className: 'sh51-searchresults', id: listId, role: 'listbox', 'aria-label': L('搜索结果', 'Search results') },
            results.length === 0
              ? h('div', { style: { padding: 16 } }, h(Sh51Empty, { icon: 'search', title: L('没有匹配的功能入口', 'No matching entries'), copy: L('换一个中文、英文或模块字母再试试；本搜索不读取 H/F/J 的私人正文。', 'Try another Chinese/English word or module letter; this search never reads private H/F/J content.') }))
              : grouped.map((bucket) => h('div', { key: bucket.group },
                h('div', { className: 'sh51-search-group-title' }, bucket.group),
                bucket.rows.map(({ item, index }) => h('button', {
                  key: item.key, id: optionId(index), type: 'button', role: 'option', 'aria-selected': active === index,
                  className: `sh51-searchresult ${active === index ? 'active' : ''}`.trim(),
                  onMouseEnter: () => setActive(index), onClick: () => choose(item),
                },
                h('span', { className: 'sh51-searchresult-icon' }, h(Sh51Icon, { name: item.icon || 'page', size: 16 })),
                h('span', { className: 'sh51-searchresult-main' },
                  h('span', { className: 'sh51-searchresult-title' }, item.title, ...(item.badges || []).map((badge) => h(Sh51Badge, { key: badge, tone: badge === L('已隐藏', 'Hidden') ? 'outline' : 'brand' }, badge))),
                  item.subtitle ? h('span', { className: 'sh51-searchresult-sub' }, item.subtitle) : null),
                h(Sh51Icon, { name: 'chevron-right', size: 15 })))))),
          h('div', { className: 'sh51-searchfoot' },
            h('span', null, L('↑↓ 选择 · Enter 打开 · Esc 关闭', '↑↓ choose · Enter open · Esc close')),
            h('span', { style: { marginLeft: 'auto' } }, L('只索引功能目录；不会修改隐藏偏好', 'Directory index only; hidden preferences are not changed')))));
    }
    function Sh51SettingsPage({ lang, onOpenPage }) {
      const L = sh51Lang(lang);
      return h(Sh51Page, {
        title: L('设置', 'Settings'), lead: L('总控台、授权与备份始终可达；更新单独可从顶栏版本徽标进入。这里只做入口整理，不改变任何权限或数据。', 'Control centre, authorizations and backup are always reachable; Updates remains available from the version badge. This page only gathers entries and changes no authority or data.'),
        crumbs: [{ label: L('设置', 'Settings'), current: true }],
      }, h('div', { className: 'sh51-settings-grid' },
        ...SH51_SETTINGS_ENTRIES.map((entry) => h('button', {
          key: entry.id, type: 'button', className: 'sh51-setting-tile', onClick: () => onOpenPage(entry.id),
        },
        h('span', { className: 'sh51-setting-icon' }, h(Sh51Icon, { name: entry.icon, size: 17 })),
        h('span', { className: 'sh51-setting-name' }, entry.label[lang] || entry.label.zh),
        h('span', { className: 'sh51-setting-copy' }, entry.copy[lang] || entry.copy.zh)))));
    }
    function Sh51AllFunctionsPage({ lang, t, data, uiPrefs, onOpenPage, onOpenModule }) {
      const L = sh51Lang(lang);
      const directory = data?.featureDirectory?.pages?.length ? data.featureDirectory : FEATURE_DIRECTORY;
      const groups = Array.isArray(directory?.groups) && directory.groups.length ? directory.groups : SOULHEART_NAV_FALLBACK;
      const hiddenPages = Array.isArray(uiPrefs?.hiddenPages) ? uiPrefs.hiddenPages : [];
      const hiddenCards = Array.isArray(uiPrefs?.hiddenCards) ? uiPrefs.hiddenCards : [];
      const pages = Array.isArray(directory?.pages) ? directory.pages : [];
      const pageIds = new Set(pages.map((page) => page.id));
      return h(Sh51Page, {
        title: L('全部功能', 'All features'), lead: L('新的 12 个能力入口与旧 6 组 24 页都在这里。隐藏只是显示偏好，不是权限边界；被隐藏的入口仍可进入，也不会在此被改回显示。', 'All 12 new capability entries and the original 6 groups / 24 pages live here. Hidden is a display preference, not an authority boundary; hidden entries remain reachable and this page never turns them back on.'),
        crumbs: [{ label: L('全部功能', 'All features'), current: true }],
      },
      h('div', { className: 'sh51-section-head' }, h('div', { className: 'sh51-section-head-main' },
        h('h2', { className: 'sh51-section-title' }, L('能力卡入口', 'Capability entries')),
        h('p', { className: 'sh51-section-sub' }, L('首页默认展示的 12 张卡；成长归连续性，自主生活包含独立自主行为入口。', 'The 12 cards shown on the home page by default; growth is continuity and autonomous life includes a separate autonomy entry.')))),
      h('div', { className: 'sh51-function-grid' },
        ...SH51_CARDS.map((card) => h('button', { key: card.id, type: 'button', className: 'sh51-function-row', onClick: () => onOpenModule(card.id) },
          h('span', { className: 'sh51-function-letter', style: { color: card.color, background: `color-mix(in srgb, ${card.color} 12%, var(--sh51-surface))` } }, card.moduleId || '·'),
          h('span', { className: 'sh51-function-main' },
            h('span', { className: 'sh51-function-name' }, card.name[lang] || card.name.zh),
            h('span', { className: 'sh51-function-summary' }, card.summary[lang] || card.summary.zh)),
          h(Sh51Icon, { name: 'chevron-right', size: 14 })))),
      ...groups.map((group) => {
        const rows = (Array.isArray(group.pages) ? group.pages : []).filter((page) => pageIds.has(typeof page === 'string' ? page : page.id));
        if (rows.length === 0) return null;
        const groupId = group.id || 'group';
        const entries = rows.map((page) => {
          const id = typeof page === 'string' ? page : page.id;
          const full = pages.find((item) => item.id === id) || (typeof page === 'object' ? page : null) || { id };
          return { id, page: full, hidden: hiddenPages.includes(id) };
        });
        return h('section', { key: groupId, className: 'sh51-group-block', 'aria-labelledby': `sh51-all-group-${groupId}` },
          h('h2', { className: 'sh51-group-title', id: `sh51-all-group-${groupId}` },
            sh51GroupLabel(groupId, lang), h('span', { className: 'sh51-group-count' }, L(`原 ${entries.length} 页 · 保留旧 ID`, `${entries.length} legacy pages · original IDs kept`))),
          h('div', { className: 'sh51-function-grid' },
            ...entries.map(({ id, page, hidden }) => h('button', { key: id, type: 'button', className: 'sh51-function-row', onClick: () => onOpenPage(id) },
              h('span', { className: 'sh51-function-letter', 'aria-hidden': 'true' }, page?.moduleId || '·'),
              h('span', { className: 'sh51-function-main' },
                h('span', { className: 'sh51-function-name' }, page?.label ? (page.label[lang] || page.label.zh) : sh51PageLabel(directory, id, lang, t),
                  hidden ? h(Sh51Badge, { tone: 'outline' }, L('已隐藏', 'Hidden')) : null),
                h('span', { className: 'sh51-function-summary' }, page?.summary ? (page.summary[lang] || page.summary.zh) : '')),
              h(Sh51Icon, { name: 'chevron-right', size: 14 })))));
      }),
      h('section', { className: 'sh51-group-block', 'aria-labelledby': 'sh51-all-console-cards' },
        h('h2', { className: 'sh51-group-title', id: 'sh51-all-console-cards' }, L('23 张 Console 卡片', '23 Console cards'), h('span', { className: 'sh51-group-count' }, L('仍在总览页展示与管理', 'Still displayed and managed in Overview'))),
        h('p', { className: 'sh51-body-copy', style: { marginBottom: 10 } }, L('卡片不是独立页面；可配置显示与顺序的 Console 卡片继续由原“总览”页展示和管理。点击打开总览。', 'Cards are not standalone pages; Console cards with configurable visibility and order are still shown and managed on the original Overview page. Click to open Overview.')),
        h('div', { className: 'sh51-row' }, h(Sh51Button, { icon: 'grid', onClick: () => onOpenPage('overview') }, L('打开总览', 'Open Overview')), h('span', { className: 'sh51-small sh51-muted' }, L('只读索引，不更改卡片显示', 'Read-only index; does not change card visibility'))),
        h('details', { style: { marginTop: 10 } }, h('summary', { className: 'sh51-small', style: { cursor: 'pointer' } }, L('展开 23 张卡片名称', 'Show 23 card names')),
          h('div', { className: 'sh51-function-grid', style: { marginTop: 9 } }, ...CONSOLE_CARDS.map((def) => h('button', { key: def.id, type: 'button', className: 'sh51-function-row', onClick: () => onOpenPage('overview') },
            h('span', { className: 'sh51-function-letter' }, def.moduleId === 'core' ? '·' : def.moduleId),
            h('span', { className: 'sh51-function-main' }, h('span', { className: 'sh51-function-name' }, t(def.titleKey), hiddenCards.includes(def.id) ? h(Sh51Badge, { tone: 'outline' }, L('已隐藏', 'Hidden')) : null)),
            h(Sh51Icon, { name: 'chevron-right', size: 14 }))))))
      );
    }
    function Sh51LegacyPanel({ page, props }) {
      const { t, lang, data, loading, error, call, onRefresh, onReloadDefault, onSnapshot, onGo, uiPrefs, onPreferences, scopeKey } = props;
      const scoped = (name, panel) => h(React.Fragment, { key: `${name}:${scopeKey}` }, panel);
      const legacyMood = data?.state?.data?.mood ?? null;
      switch (page) {
        case 'overview': return h(Overview, { t, lang, data, loading, error, onRefresh, call, hiddenCards: Array.isArray(uiPrefs?.hiddenCards) ? uiPrefs.hiddenCards : [] });
        case 'console': return h(ConsoleCenterPanel, { t, lang, data, call, onRefresh, onGo, onReloadDefault, refreshToken: data?.fetchedAt || '' });
        case 'modules': return h(Modules, { t, lang, data, onGo });
        case 'permissions': return h(PermissionsPanel, { lang, data, call, onRefresh, onGo });
        case 'resources': return h(ResourcesPanel, { lang, call });
        case 'updates': return h(UpdatesPanel, { lang, call, data });
        case 'backup': return h(BackupPanel, { lang, call, data });
        case 'appearance': return h(AppearancePanel, { t, lang, data, call, preferences: uiPrefs, onPreferences, onRefresh, onGo });
        case 'start': return h(StartPanel, { t, lang, data, loading, error, onRefresh, call, onSnapshot, onGo });
        case 'guide': return h(GuidePanel, { t, lang, data, call, onGo });
        case 'source': return h(SourcePanel, { t, lang, data, loading, error, call, onSnapshot });
        case 'routine': return h(RoutinePanel, { t, data, loading, error, call, onSnapshot });
        case 'mood': return h(MoodPanel, { t, lang, call, legacyMood, data });
        case 'sleep': return scoped('sleep', h(SleepPanel, { t, lang, data, call, onRefresh }));
        case 'days': return scoped('days', h(DaysPanel, { t, lang, data, call, onRefresh }));
        case 'dates': return scoped('dates', h(DatesPanel, { t, lang, data, call, onRefresh }));
        case 'diary': return scoped('diary', h(DiaryPanel, { t, lang, call, data, onRefresh }));
        case 'autonomy': return scoped('autonomy', h(AutonomyPanel, { t, lang, data, call, onRefresh }));
        case 'life': return scoped('life', h(LifePanel, { t, lang, data, call, onRefresh }));
        case 'continuity': return scoped('continuity', h(ContinuityPanel, { t, lang, data, call, onRefresh }));
        case 'g': return scoped('g', h(GProactivePanel, { t, lang, data, call, onRefresh, onGo }));
        case 'h': return scoped('h', h(HMemoryPanel, { t, lang, data, call, onRefresh }));
        case 'j': return scoped('j', h(JKnowledgePanel, { t, lang, data, call, onRefresh }));
        case 'persona': return h(PersonaPanel, { t, lang, call, data });
        default: return h(Sh51Empty, { icon: 'info', title: lang === 'zh' ? '未找到这个旧页面' : 'Legacy page not found', copy: String(page) });
      }
    }
    const SH51_MODULE_STYLE = `
.sh51-module-brief{display:flex;flex-direction:column;gap:11px;border:1px solid var(--sh51-border);border-radius:16px;background:var(--sh51-surface);padding:14px 16px;margin-bottom:12px;box-shadow:0 1px 2px rgba(35,55,100,.03)}
.sh51-module-brief-main{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.sh51-module-brief-copy{min-width:0;flex:1 1 320px}
.sh51-module-brief-label{margin:0;font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-module-brief-value{margin:4px 0 0;font-size:19px;line-height:1.35;font-weight:700;letter-spacing:-.015em;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-module-brief-help{margin:5px 0 0;font-size:12px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-module-brief-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sh51-module-brief-next{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11.5px;line-height:1.55;color:var(--sh51-muted);border-top:1px solid var(--sh51-border);padding-top:10px}
.sh51-module-brief-next b{color:var(--sh51-text);font-weight:600}
.sh51-module-quick-wrap{margin-bottom:12px}
.sh51-module-legacy{margin-top:12px;border:1px solid var(--sh51-border);border-radius:14px;background:color-mix(in srgb,var(--sh51-surface) 72%,transparent);overflow:hidden}
.sh51-module-legacy>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:11px 14px;font-size:12.5px;line-height:1.45;font-weight:700;color:var(--sh51-text)}
.sh51-module-legacy>summary::-webkit-details-marker{display:none}
.sh51-module-legacy>summary::before{content:"+";font-weight:700;color:var(--sh51-brand);font-size:14px}
.sh51-module-legacy[open]>summary::before{content:"−"}
.sh51-module-legacy>summary:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:-2px}
.sh51-module-legacy-hint{margin-left:auto;font-size:10.5px;font-weight:400;color:var(--sh51-muted);white-space:nowrap}
.sh51-module-legacy-body{padding:4px 14px 14px}
.sh51-module-legacy-body>.sh51-legacy-panel{margin-top:0}
.sh51-module-legacy-back{margin:0 0 9px;font-size:11.5px;line-height:1.6;color:var(--sh51-muted)}
@media (max-width:640px){.sh51-module-brief{padding:12px}.sh51-module-brief-value{font-size:17px}.sh51-module-brief-actions{width:100%}.sh51-module-legacy-hint{display:none}}
`;
    function Sh51ModuleBrief({ card, lang, t, data, loading, error, refreshing, onRefresh, legacyOpen, onToggleLegacy }) {
      const L = sh51Lang(lang);
      const model = Sh51HomeCardModel(card, { t, lang, data, loading, error });
      const state = model && model.state ? model.state : 'unknown';
      const tone = state === 'error' ? 'error' : state === 'unknown' ? 'warn' : state === 'loading' ? 'neutral' : 'ok';
      const stateLabel = state === 'error' ? L('读取失败', 'Read failed') : state === 'unknown' ? L('部分未知', 'Partly unknown') : state === 'loading' ? L('读取中', 'Loading') : L('已读取', 'Loaded');
      const value = model && model.value ? model.value : L('状态暂不可用', 'Status unavailable');
      const help = model && model.help && model.help !== value ? model.help : '';
      const icon = card.icon || 'info';
      const color = card.color || 'var(--sh51-brand)';
      return h('section', {
        className: 'sh51-module-brief', 'data-sh51-module-brief': '1', 'aria-label': L(`${card.name[lang] || card.name.zh} 模块概览`, `${card.name[lang] || card.name.en} module overview`),
      }, h('style', null, SH51_MODULE_STYLE),
      h('div', { className: 'sh51-module-brief-main' },
        h('div', { className: 'sh51-module-brief-copy' },
          h('p', { className: 'sh51-module-brief-label' }, h(Sh51Icon, { name: icon, size: 13, style: { color, verticalAlign: '-2px', marginRight: 5 } }), L('当前状态', 'Current status')),
          h('p', { className: 'sh51-module-brief-value' }, value),
          help ? h('p', { className: 'sh51-module-brief-help' }, help) : null),
        h(Sh51Badge, { tone }, stateLabel)),
      h('div', { className: 'sh51-module-brief-actions' },
        h(Sh51Button, { size: 'sm', icon: 'refresh', disabled: loading || refreshing, onClick: onRefresh }, loading || refreshing ? L('刷新中…', 'Refreshing…') : L('刷新状态', 'Refresh status')),
        h(Sh51Button, { size: 'sm', variant: 'quiet', icon: legacyOpen ? 'chevron-down' : 'chevron-right', 'aria-expanded': legacyOpen ? 'true' : 'false', 'aria-controls': `sh51-module-legacy-${card.id}`, onClick: () => onToggleLegacy(!legacyOpen) }, legacyOpen ? L('收起完整旧面板', 'Collapse full legacy panel') : L('打开完整旧面板', 'Open full legacy panel'))),
      card.hasQuickAuth === true
        ? h('p', { className: 'sh51-module-brief-next' }, h(Sh51Icon, { name: 'shield', size: 14 }), h('span', null, L('权限摘要与“编辑权限”见下方；中心规则只约束心海，不替代模块授权或 DSH 审批。', 'Permission summary and Edit permissions are below; central rules constrain Soulheart only and do not replace module authorization or DSH approval.')))
        : h('p', { className: 'sh51-module-brief-next' }, h(Sh51Icon, { name: 'settings', size: 14 }), h('span', null, L('此模块没有中心快捷规则；请在“完整旧面板”或模块设置里查看真实授权与配置。', 'No central quick rule exists for this module; view the real authorization and settings in the full legacy panel or module settings.'))));
    }
    function Sh51ModulePage({ route, props, quickAuth, onOpenHImport, onSwitchSub }) {
      const { lang, t, data, call, onRefresh, refreshing, loading, error, onSnapshot, onReloadDefault, onGo, uiPrefs, onPreferences, scopeKey, onBack, onHome, onOpenAll } = props;
      const L = sh51Lang(lang);
      const card = sh51CardById(route.id);
      const [legacyOpen, setLegacyOpen] = React.useState(false);
      const legacyRef = React.useRef(null);
      if (!card) return h(Sh51Page, { title: L('未找到能力入口', 'Capability not found'), onBack, backLabel: L('返回', 'Back') }, h(Sh51Empty, { icon: 'info', title: L('未知的能力卡', 'Unknown capability card'), copy: String(route.id) }));
      const toggleLegacy = (open) => {
        setLegacyOpen(Boolean(open));
        if (open && legacyRef.current) setTimeout(() => { try { legacyRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch { /* scrolling is best-effort */ } }, 60);
      };
      const directory = data?.featureDirectory?.pages?.length ? data.featureDirectory : FEATURE_DIRECTORY;
      const isAutonomy = card.id === 'life' && route.sub === 'autonomy';
      const page = isAutonomy ? 'autonomy' : card.page;
      const oldLabel = sh51PageLabel(directory, page, lang, t);
      const title = isAutonomy ? oldLabel : (oldLabel || card.name[lang] || card.name.zh);
      const crumbs = [
        { label: L('个体总览', 'Individual overview'), onClick: onHome },
        { label: title, current: true },
      ];
      const actions = [];
      if (card.id === 'h') actions.push(h(Sh51Button, { key: 'h-import', variant: 'primary', icon: 'upload', onClick: onOpenHImport }, L('导入旧 JSON 副本', 'Import legacy JSON copy')));
      const head = h(Sh51Page, {
        title, lead: card.summary[lang] || card.summary.zh, crumbs, onBack, backLabel: L('返回', 'Back'), actions: actions.length ? actions : null,
      });
      const legacyProps = { t, lang, data, loading, error, call, onRefresh, onReloadDefault, onSnapshot, onGo, uiPrefs, onPreferences, scopeKey };
      const content = [];
      if (card.id === 'life') {
        content.push(h('div', { key: 'life-tabs', className: 'sh51-row', style: { marginBottom: 14 }, role: 'group', 'aria-label': L('自主生活分区', 'Autonomous life sections') },
          h(Sh51Button, { variant: !isAutonomy ? 'primary' : 'ghost', size: 'sm', icon: 'coffee', 'aria-pressed': !isAutonomy, onClick: () => onSwitchSub('life') }, L('自主生活', 'Autonomous life')),
          h(Sh51Button, { variant: isAutonomy ? 'primary' : 'ghost', size: 'sm', icon: 'activity', 'aria-pressed': isAutonomy, onClick: () => onSwitchSub('autonomy') }, L('自主行为（独立入口）', 'Autonomy (separate entry)')),
          h('span', { className: 'sh51-small sh51-muted' }, L('两者共用自主生活卡入口，原页面与规则分开。', 'Both share this card entry; pages and rules stay separate.'))));
      }
      content.push(h('div', { key: 'module-brief' }, h(Sh51ModuleBrief, {
        card, lang, t, data, loading, error, refreshing, onRefresh, legacyOpen, onToggleLegacy: toggleLegacy,
      })));
      if (card.hasQuickAuth) content.push(h('div', { key: 'quick-auth', className: 'sh51-module-quick-wrap' }, h(Sh51QuickAuthPanel, {
        card, lang, data, call, auth: quickAuth.auth, authLoading: quickAuth.authLoading, authError: quickAuth.authError,
        reloadAuth: quickAuth.reloadAuth, registerEditorGuard: quickAuth.registerEditorGuard, requestAction: quickAuth.requestAction,
        scopeKey, onRefresh: quickAuth.onRefresh, onOpenModule: quickAuth.onOpenModule, onNeedTarget: quickAuth.onNeedTarget,
      })));
      content.push(h('details', {
        key: `legacy-${page}`, className: 'sh51-module-legacy', id: `sh51-module-legacy-${card.id}`, open: legacyOpen, ref: legacyRef,
        onToggle: (event) => { const next = Boolean(event.currentTarget.open); if (next !== legacyOpen) setLegacyOpen(next); },
      },
      h('summary', null, L('完整旧面板 · 原功能与原始字段', 'Full legacy panel · original functions and raw fields'), h('span', { className: 'sh51-module-legacy-hint' }, legacyOpen ? L('点击收起', 'click to collapse') : L('点击展开', 'click to expand'))),
      h('div', { className: 'sh51-module-legacy-body' },
        h('p', { className: 'sh51-module-legacy-back' }, L('这里保留原页面全部功能、原始 ID、UTC 时间、协议名与历史记录；它们的下方布局与写入确认方式不改。', 'The original page keeps every function, raw ID, UTC time, protocol name and history below; its layout and write confirmations are unchanged.')),
        h('div', { className: 'sh51-legacy-panel' }, h(Sh51SectionBoundary, { lang, label: `${card.id}/${page}` }, h(Sh51LegacyPanel, { page, props: legacyProps }))))));
      return h(React.Fragment, null, head, ...content);
    }
    function Sh51LegacyPage({ page, props }) {
      const { lang, t, data, loading, error, onGo, onBack, onRefresh, onActivateView, onReloadDefault } = props;
      const L = sh51Lang(lang);
      const directory = data?.featureDirectory?.pages?.length ? data.featureDirectory : FEATURE_DIRECTORY;
      const manage = page === 'overview' && props.manage === true;
      const title = manage ? L('管理总览与展示提案', 'Manage overviews and display proposals') : sh51PageLabel(directory, page, lang, t);
      const summary = manage
        ? L('这里保留旧的“管理总览”真实流程：视图新增/排序/重绑、旧布局与总览展示提案。处理仍走原 Host 预览与确认；不会自动应用，也不会改写授权或旧资料归属。', 'The original “Manage overviews” flow is kept here: view add/order/rebind, legacy layouts and overview display proposals. Handling still uses the original Host preview and confirmation; nothing is applied automatically and no authorization or legacy ownership is rewritten.')
        : sh51PageSummary(directory, page, lang);
      const crumbs = [
        { label: L('全部功能', 'All features'), onClick: props.onOpenAll },
        { label: title, current: true },
      ];
      return h(React.Fragment, null,
        h(Sh51Page, { title, lead: summary, crumbs, onBack, backLabel: L('返回', 'Back') }),
        manage ? h(Sh51SectionBoundary, { lang, label: 'legacy/overview-manager' },
          h('div', { className: 'sh51-legacy-panel' }, h(ConsoleViewManager, {
            lang, data, call, initialSection: 'views', onClose: onBack, onActivateView, onRefresh, onReloadDefault,
          }))) : null,
        h(Sh51SectionBoundary, { lang, label: `legacy/${page}` },
          h(Sh51LegacyPanel, { page, props: { ...props, t, lang, data, loading, error, onRefresh, onGo, onLoadDefault: props.onReloadDefault } })));
    }
    function Sh51Root({ t, lang, data, loading, error, onRefresh, onReloadDefault, call, onSnapshot, onActivateView, useDocumentPortal = null }) {
      const L = React.useCallback((zh, en) => (lang === 'zh' ? zh : en), [lang]);
      SH51_PORTAL_HOOK = typeof useDocumentPortal === 'function' ? useDocumentPortal : null;
      const rootRef = React.useRef(null);
      const routeRef = React.useRef({ name: 'home' });
      const historyRef = React.useRef([]);
      const guardRef = React.useRef(null);
      const langRef = React.useRef(lang);
      langRef.current = lang;
      const [route, setRoute] = React.useState({ name: 'home' });
      const [searchOpen, setSearchOpen] = React.useState(false);
      const [scopeOpen, setScopeOpen] = React.useState(false);
      const [guardModal, setGuardModal] = React.useState(null);
      const [guardBusy, setGuardBusy] = React.useState(false);
      const guardBusyRef = React.useRef(false);
      guardBusyRef.current = guardBusy;
      const [guardError, setGuardError] = React.useState('');
      const [refreshTick, setRefreshTick] = React.useState(0);
      const [refreshing, setRefreshing] = React.useState(false);
      const [toast, setToast] = React.useState(null);
      const [uiPrefs, setUiPrefs] = React.useState(data?.uiPreferences || { mode: 'simple', hiddenPages: [], hiddenCards: [] });
      const routeKey = `${route.name}:${route.id || ''}:${route.sub || ''}${route.manage ? ':manage' : ''}`;
      const didMountRef = React.useRef(false);
      const dataRef = React.useRef(data);
      dataRef.current = data;

      React.useEffect(() => {
        if (data?.uiPreferences) setUiPrefs(data.uiPreferences);
      }, [data?.uiPreferences]);
      React.useEffect(() => {
        if (toast) {
          const timer = setTimeout(() => setToast(null), 8000);
          return () => clearTimeout(timer);
        }
        return undefined;
      }, [toast]);
      React.useEffect(() => {
        if (!didMountRef.current) { didMountRef.current = true; return; }
        const timer = setTimeout(() => {
          const root = rootRef.current;
          if (!root) return;
          const heading = root.querySelector('.sh51-content h1') || root;
          if (heading && typeof heading.focus === 'function') { try { heading.focus({ preventScroll: true }); } catch { /* best-effort */ } }
          if (root && typeof root.scrollTo === 'function') { try { root.scrollTo({ top: 0, behavior: 'auto' }); } catch { /* best-effort */ } }
        }, 0);
        return () => clearTimeout(timer);
      }, [routeKey]);
      React.useEffect(() => {
        if (typeof window === 'undefined' || !window.addEventListener) return undefined;
        const onBeforeUnload = (event) => {
          const guard = guardRef.current;
          const phase = sh51GuardPhase(guard);
          if (phase === 'submitting' || phase === 'verifying' || phase === 'dirty') { event.preventDefault(); event.returnValue = ''; return ''; }
          return undefined;
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
      }, []);
      React.useEffect(() => {
        const onKeyDown = (event) => {
          if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k') {
            event.preventDefault();
            if (sh51GuardPhase(guardRef.current) === 'submitting') {
              const L0 = sh51Lang(langRef.current);
              setToast({ kind: 'info', text: L0('正在提交，请稍候。结果核对前不会离开或重复提交。', 'Submitting — please wait. You cannot leave or submit again until the result is checked.') });
              return;
            }
            setSearchOpen(true);
          }
        };
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', onKeyDown);
        return () => { if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('keydown', onKeyDown); };
      }, []);

      const requestAction = React.useCallback((action) => {
        if (guardBusy) {
          setToast({ kind: 'info', text: L('正在保存并核对结果，请稍候。', 'Saving and verifying — please wait.') });
          return false;
        }
        const guard = guardRef.current;
        const phase = sh51GuardPhase(guard);
        if (phase === 'submitting') {
          setToast({ kind: 'info', text: L('正在提交，请稍候。结果核对前不会离开或重复提交。', 'Submitting — please wait. You cannot leave or submit again until the result is checked.') });
          return false;
        }
        if (phase === 'verifying') {
          setGuardError('');
          setGuardModal({ action, mode: 'verifying' });
          return false;
        }
        if (phase === 'dirty') {
          setGuardError('');
          setGuardModal({ action, mode: 'dirty' });
          return false;
        }
        try {
          const result = action();
          if (result && typeof result.catch === 'function') result.catch((err) => setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }));
        } catch (err) {
          setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') });
        }
        return true;
      }, [L, guardBusy]);
      const registerEditorGuard = React.useCallback((guard) => { guardRef.current = guard || null; }, []);
      const navigateRaw = React.useCallback((next, replace = false) => {
        if (!next) return;
        const prev = routeRef.current;
        if (JSON.stringify(prev) === JSON.stringify(next)) return;
        if (!replace) historyRef.current.push(prev);
        routeRef.current = next;
        setRoute(next);
      }, []);
      const goBackRaw = React.useCallback(() => {
        const prev = historyRef.current.pop();
        const next = prev || { name: 'home' };
        routeRef.current = next;
        setRoute(next);
      }, []);
      const openPageRaw = React.useCallback((rawId) => {
        if (rawId === 'manage-views' || rawId === 'manage-overviews' || rawId === 'manage') { navigateRaw({ name: 'page', id: 'overview', manage: true }); return; }
        const aliases = { wizard: 'start', 'wizard-proposals': 'start', 'legacy-claim': 'console', legacyclaim: 'console', gcontact: 'g', 'g-contact': 'g', gevaluation: 'g', 'g-evaluation': 'g', main: 'home', overview: 'overview' };
        const id = aliases[String(rawId).toLowerCase()] || String(rawId);
        navigateRaw({ name: 'page', id });
      }, [navigateRaw]);
      const openTargetRaw = React.useCallback((id) => {
        if (id === 'console' || id === 'permissions' || id === 'backup' || id === 'updates' || id === 'appearance' || id === 'source' || id === 'start' || id === 'guide' || id === 'modules' || id === 'resources') { navigateRaw({ name: 'page', id }); return; }
        if (id === 'settings') { navigateRaw({ name: 'settings' }); return; }
        if (id === 'all') { navigateRaw({ name: 'all' }); return; }
        if (id === 'home') { navigateRaw({ name: 'home' }); return; }
        if (id === 'wishes') { navigateRaw({ name: 'wishes' }); return; }
        if (id === 'quiet') { navigateRaw({ name: 'quiet' }); return; }
        if (id === 'autonomy') { navigateRaw({ name: 'module', id: 'life', sub: 'autonomy' }); return; }
        if (id === 'h-import') { navigateRaw({ name: 'h-import' }); return; }
        const card = SH51_CARDS.find((item) => item.id === id || item.page === id);
        if (card) { navigateRaw({ name: 'module', id: card.id }); return; }
        if (FEATURE_DIRECTORY.pages.some((page) => page.id === id) || (Array.isArray(dataRef.current?.featureDirectory?.pages) && dataRef.current.featureDirectory.pages.some((page) => page.id === id))) { navigateRaw({ name: 'page', id }); return; }
        setToast({ kind: 'error', text: L(`未知入口：${String(id)}`, `Unknown entry: ${String(id)}`) });
      }, [navigateRaw]);
      const guardedOpenPage = React.useCallback((id) => requestAction(() => openPageRaw(id)), [requestAction, openPageRaw]);
      const guardedOpenTarget = React.useCallback((id) => requestAction(() => openTargetRaw(id)), [requestAction, openTargetRaw]);
      const guardedBack = React.useCallback(() => requestAction(goBackRaw), [requestAction, goBackRaw]);
      const guardedHome = React.useCallback(() => requestAction(() => navigateRaw({ name: 'home' })), [requestAction, navigateRaw]);
      const guardedScope = React.useCallback(() => requestAction(() => setScopeOpen(true)), [requestAction]);
      const guardedOpenSearch = React.useCallback(() => {
        if (sh51GuardPhase(guardRef.current) === 'submitting') {
          setToast({ kind: 'info', text: L('正在提交，请稍候。结果核对前不会打开搜索或离开。', 'Submitting — please wait. Search and navigation stay blocked until the result is checked.') });
          return false;
        }
        setSearchOpen(true);
        return true;
      }, [L]);
      /* R2: Esc uses the onClose captured when the modal opened; read the live
         busy flag so Esc cannot dismiss the progress modal while a save/readback
         is still running (X/backdrop already use the latest handler). */
      const guardContinue = () => { if (!guardBusyRef.current) { setGuardModal(null); setGuardError(''); } };
      const guardDiscard = () => {
        if (guardBusy) return;
        const pending = guardModal;
        const guard = guardRef.current;
        if (sh51GuardPhase(guard) === 'submitting') {
          setGuardError(L('正在提交，请稍候；提交中不能放弃修改。', 'Submitting — please wait; the edit cannot be discarded while a submit is in flight.'));
          return;
        }
        try { if (guard && typeof guard.discard === 'function') guard.discard(); } catch { /* discard must not trap navigation */ }
        guardRef.current = null;
        setGuardModal(null); setGuardError('');
        if (pending?.action) {
          try {
            const result = pending.action();
            if (result && typeof result.catch === 'function') result.catch((err) => setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }));
          } catch (err) { setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }); }
        }
      };
      const guardSaveAndLeave = async () => {
        if (guardBusy) return;
        const pending = guardModal;
        const guard = guardRef.current;
        if (sh51GuardPhase(guard) === 'submitting') {
          setGuardError(L('正在提交，请稍候；提交中不能离开或重复提交。', 'Submitting — please wait; you cannot leave or submit again while a submit is in flight.'));
          return;
        }
        if (!guard || typeof guard.saveAndLeave !== 'function') { setGuardError(L('当前编辑没有可用的保存操作。', 'No save action is available for this edit.')); return; }
        setGuardBusy(true); setGuardError('');
        try {
          const result = await guard.saveAndLeave();
          if (result && result.ok === true) {
            guardRef.current = null;
            setGuardModal(null);
            if (result.message) setToast({ kind: 'ok', text: String(result.message) });
            if (pending?.action) {
              const outcome = pending.action();
              if (outcome && typeof outcome.catch === 'function') outcome.catch((err) => setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }));
            }
          } else {
            setGuardModal(null);
            if (result && result.pending) {
              /* R2: Host confirmed (or the outcome is unknown), but the original-target
                 readback is not confirmed. Do NOT run the original navigation; keep the
                 drawer open so its pending prompt / Recheck entry is visible. */
              setGuardError('');
              setToast({
                kind: 'warn',
                text: (result.message || result.reason)
                  || L('回读尚未确认；结果待核对，离开不会撤销。请留在当前抽屉重新核对；不会自动重发或自动离开。', 'Readback is not confirmed; the result is pending verification and leaving will not undo it. Stay in the drawer to recheck; nothing is resent or navigated automatically.'),
              });
            } else {
              setToast({ kind: 'info', text: (result && result.message) || L('请核对下方预览并确认保存，或继续编辑。', 'Review the preview below and confirm the save, or keep editing.') });
            }
          }
        } catch (err) {
          setGuardError(sh51ErrorText(err, L('保存失败，已留在当前编辑。', 'Save failed; you are still editing.')));
        } finally { setGuardBusy(false); }
      };
      const guardPendingLeave = () => {
        if (guardBusy) return;
        const pending = guardModal;
        const guard = guardRef.current;
        if (sh51GuardPhase(guard) === 'submitting') {
          setGuardError(L('仍在提交，请稍候。', 'The submit is still in flight; please wait.'));
          return;
        }
        try { if (guard && typeof guard.discard === 'function') guard.discard(); } catch { /* leaving must not be trapped */ }
        guardRef.current = null;
        setGuardModal(null); setGuardError('');
        if (pending?.action) {
          try {
            const result = pending.action();
            if (result && typeof result.catch === 'function') result.catch((err) => setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }));
          } catch (err) { setToast({ kind: 'error', text: sh51ErrorText(err, 'action-failed') }); }
        }
      };
  const handleRefresh = async () => {
    if (sh51GuardPhase(guardRef.current) === 'submitting') {
      setToast({ kind: 'info', text: L('正在提交，请稍候。结果核对前不会刷新或离开。', 'Submitting — please wait. Refreshing and leaving are blocked until the result is checked.') });
      return { ok: false, blocked: true, reason: 'submitting' };
    }
    if (refreshing || typeof onRefresh !== 'function') return { ok: false, blocked: true, reason: refreshing ? 'refreshing' : 'unavailable' };
    setRefreshing(true);
    try {
      await onRefresh();
      setRefreshTick((value) => value + 1);
      return { ok: true };
    } catch (err) {
      setToast({ kind: 'error', text: sh51ErrorText(err, 'refresh-failed') });
      return { ok: false, code: 'refresh-failed' };
    } finally { setRefreshing(false); }
  };

      const currentTarget = React.useMemo(() => sh51CurrentTarget(data), [data]);
      const auth = useSh51Authorization(lang, call, currentTarget, refreshTick);
      const pending = useSh51PendingItems({ lang, call, data, authorization: auth.view, refreshKey: refreshTick });
      const pendingCount = Number.isFinite(pending?.total) ? pending.total : (Array.isArray(pending?.items) ? pending.items.length : null);
      const pendingLoading = Boolean(pending?.loading);
      const pendingErrors = Array.isArray(pending?.errors) ? pending.errors : [];
      const pendingKnown = pendingCount !== null && !pendingLoading;
      const pendingBadge = pendingLoading && pendingCount === null ? '…' : (!pendingKnown ? (pendingErrors.length > 0 ? '?' : null) : (pendingCount > 0 ? `${pendingCount}${pendingErrors.length > 0 ? '+?' : ''}` : (pendingErrors.length > 0 ? '?' : null)));

      const directory = data?.featureDirectory?.pages?.length ? data.featureDirectory : FEATURE_DIRECTORY;
      const allPages = Array.isArray(directory?.pages) ? directory.pages : [];
      const pageGroup = (id) => allPages.find((page) => page.id === id)?.groupId || FEATURE_DIRECTORY.pages.find((page) => page.id === id)?.groupId || '';
      const uiMode = uiPrefs?.mode === 'pro' ? 'pro' : 'simple';
      const topSection = route.name === 'home' || route.name === 'module' || route.name === 'h-import' ? 'home'
        : route.name === 'quiet' ? 'quiet'
          : route.name === 'wishes' ? 'wishes'
            : route.name === 'settings' ? 'settings'
              : route.name === 'all' ? 'all'
                : route.name === 'page' ? (['start', 'guide', 'source', 'updates', 'backup', 'appearance'].includes(route.id) || pageGroup(route.id) === 'settings' ? 'settings' : (SH51_CARDS.some((card) => card.page === route.id || card.id === route.id) ? 'home' : 'all')) : 'home';

      const searchItems = React.useMemo(() => {
        const items = [];
        const pageList = allPages.length ? allPages : FEATURE_DIRECTORY.pages;
        const hiddenPages = Array.isArray(uiPrefs?.hiddenPages) ? uiPrefs.hiddenPages : [];
        for (const card of SH51_CARDS) {
          items.push({
            key: `card:${card.id}`, kind: 'card', group: L('能力入口', 'Capability entries'), title: card.name[lang] || card.name.zh,
            subtitle: card.summary[lang] || card.summary.zh, icon: card.icon, badges: [], common: true,
            search: [card.name.zh, card.name.en, card.summary.zh, card.summary.en, card.id, card.moduleId || ''].join(' ').toLowerCase(),
            action: { type: 'target', id: card.id },
          });
        }
        for (const entry of [
          { id: 'quiet', title: L('静默中心', 'Quiet centre'), subtitle: L('逐项只读查看 11 条静默来源；不写统一策略、不创建个体例外。', 'Read-only view of eleven quiet sources; no unified policy and no per-individual exception.'), icon: 'quiet', common: true, keywords: 'quiet centre silence 静默中心 静默 免打扰 sleep window 来源' },
          { id: 'wishes', title: L('许愿箱', 'Wish box'), subtitle: L('只聚合可持久、可核实的待处理项，并保留来源与原处理入口。', 'Only durable, verifiable pending items, with their source and original handling entry.'), icon: 'wishes', common: true, keywords: 'wish box inbox pending approvals 许愿箱 待办 待处理 请求 提案 认领' },
          { id: 'settings', title: L('设置', 'Settings'), subtitle: L('总控台、授权、备份、更新、外观与引导入口。', 'Control centre, authorizations, backup, updates, appearance and guide entries.'), icon: 'settings', common: false, keywords: 'settings configuration 设置 配置 总控 授权 备份 更新 外观' },
          { id: 'all', title: L('全部功能', 'All features'), subtitle: L('12 张能力卡、原 6 组 24 页与 23 张 Console 卡片索引。', 'Index of the 12 capability cards, 24 original pages in six groups and 23 Console cards.'), icon: 'all', common: false, keywords: 'all features index navigation 全部功能 功能目录 24 页 23 卡 隐藏' },
        ]) {
          items.push({
            key: `nav:${entry.id}`, kind: 'top', group: L('控制中心', 'Control centre'), title: entry.title, subtitle: entry.subtitle,
            icon: entry.icon, badges: [], common: entry.common, search: `${entry.id} ${entry.title} ${entry.subtitle} ${entry.keywords}`.toLowerCase(),
            action: { type: 'target', id: entry.id },
          });
        }
        for (const entry of SH51_SETTINGS_ENTRIES) {
          items.push({
            key: `setting:${entry.id}`, kind: 'setting', group: L('设置与工具', 'Settings & tools'), title: entry.label[lang] || entry.label.zh,
            subtitle: entry.copy[lang] || entry.copy.zh, icon: entry.icon, badges: [], common: ['console', 'permissions', 'backup', 'start', 'guide'].includes(entry.id),
            search: [entry.id, entry.label.zh, entry.label.en, entry.copy.zh, entry.copy.en].join(' ').toLowerCase(),
            action: { type: 'page', id: entry.id },
          });
        }
        for (const page of pageList) {
          const hidden = hiddenPages.includes(page.id);
          items.push({
            key: `page:${page.id}`, kind: 'page', group: L('旧功能页面（24 页）', 'Legacy pages (24)'), title: page.label ? (page.label[lang] || page.label.zh) : sh51PageLabel(directory, page.id, lang, t),
            subtitle: `${sh51GroupLabel(page.groupId, lang)}${page.summary ? ` · ${page.summary[lang] || page.summary.zh}` : ''}`,
            icon: page.moduleId ? 'page' : 'grid', badges: [L('旧页面', 'Legacy'), ...(hidden ? [L('已隐藏', 'Hidden')] : [])], common: false,
            search: [page.id, page.moduleId || '', sh51GroupLabel(page.groupId, lang), page.label?.zh, page.label?.en, page.summary?.zh, page.summary?.en, ...(Array.isArray(page.aliases) ? page.aliases : [])].join(' ').toLowerCase(),
            action: { type: 'page', id: page.id },
          });
        }
        for (const def of CONSOLE_CARDS) {
          const hidden = Array.isArray(uiPrefs?.hiddenCards) && uiPrefs.hiddenCards.includes(def.id);
          items.push({
            key: `console-card:${def.id}`, kind: 'console-card', group: L('Console 卡片（23 张）', 'Console cards (23)'), title: t(def.titleKey),
            subtitle: L('原总览卡片', 'Original Overview card'), icon: 'grid', badges: [L('总览', 'Overview'), ...(hidden ? [L('已隐藏', 'Hidden')] : [])], common: false,
            search: [def.id, def.moduleId, t(def.titleKey), t(def.descriptionKey)].join(' ').toLowerCase(),
            action: { type: 'page', id: 'overview' },
          });
        }
        return items;
      }, [data, lang, t, uiPrefs, directory, allPages]);
      const chooseSearch = (item) => {
        setSearchOpen(false);
        if (!item?.action) return;
        requestAction(() => {
          if (item.action.type === 'target') openTargetRaw(item.action.id);
          else if (item.action.type === 'module') navigateRaw({ name: 'module', id: item.action.id });
          else openPageRaw(item.action.id);
        });
      };

      const renderContent = () => {
        if (!data && loading) {
          return h('section', { className: 'sh51-page', role: 'status', 'aria-live': 'polite' },
            h('div', { className: 'sh51-skeleton', style: { width: '42%', height: 26, marginBottom: 12 } }),
            h('div', { className: 'sh51-skeleton', style: { width: '72%', height: 15, marginBottom: 22 } }),
            h('div', { className: 'sh51-settings-grid' }, ...Array.from({ length: 6 }, (_, index) => h('div', { key: index, className: 'sh51-skeleton', style: { height: 132, borderRadius: 18 } }))),
            h('span', { className: 'sh51-visually-hidden' }, L('正在读取 Soulheart 状态…', 'Loading Soulheart state…')));
        }
        if (!data && error) {
          return h('section', { className: 'sh51-page' }, h(Sh51Page, {
            title: L('暂时无法读取状态', 'Status could not be loaded'), lead: L('面板外壳仍在。请按下方原因重试；不会自动重装、重置或写入任何数据。', 'The panel shell is still here. Retry below using the reported reason; nothing is reinstalled, reset or written automatically.'),
            crumbs: [{ label: L('个体总览', 'Individual overview'), current: true }],
          }, h(Sh51Note, { tone: 'error', role: 'alert' }, h('div', null,
            h('div', { className: 'sh51-strong' }, L('读取失败', 'Read failed')),
            h('p', { className: 'sh51-body-copy', style: { marginTop: 4 } }, sh51ErrorText(error, L('未知错误', 'Unknown error'))),
            h('div', { className: 'sh51-row', style: { marginTop: 10 } },
              h(Sh51Button, { variant: 'primary', icon: 'refresh', disabled: refreshing || loading, onClick: handleRefresh }, refreshing ? L('正在刷新…', 'Refreshing…') : L('重新读取', 'Retry')),
              h(Sh51Button, { variant: 'ghost', onClick: guardedOpenPage.bind(null, 'start') }, L('打开接入引导', 'Open Get started'))) )) ));
        }
        const safeData = data || {};
        switch (route.name) {
          case 'home': {
            const props = {
              lang, t, data: safeData, loading, error, call, onRefresh: handleRefresh, onActivateView, onReloadDefault,
              auth, authLoading: auth.loading, authError: auth.error, reloadAuth: auth.reload, requestAction, registerEditorGuard, scopeKey: sh51ScopeKey(safeData),
              onOpenModule: guardedOpenTarget, onOpenWishes: guardedOpenTarget.bind(null, 'wishes'), onOpenSettings: guardedOpenTarget.bind(null, 'settings'), onOpenAll: guardedOpenTarget.bind(null, 'all'),
              onOpenConsole: guardedOpenTarget.bind(null, 'console'), pending,
            };
            return h(Sh51Page, { title: L('个体总览', 'Individual overview'), hiddenTitle: true }, h(Sh51Home, props));
          }
          case 'quiet': return h(Sh51QuietPage, { lang, t, data: safeData, call, onRefresh: handleRefresh, onOpenLegacy: guardedOpenPage, scopeKey: sh51ScopeKey(safeData) });
          case 'wishes': return h(Sh51ApprovalsPage, { lang, data: safeData, call, pending, onRefresh: handleRefresh, onOpenLegacy: guardedOpenPage, scopeKey: sh51ScopeKey(safeData) });
          case 'settings': return h(Sh51SettingsPage, { lang, onOpenPage: guardedOpenPage });
          case 'all': return h(Sh51AllFunctionsPage, { lang, t, data: safeData, uiPrefs, onOpenPage: guardedOpenPage, onOpenModule: guardedOpenTarget });
          case 'module': {
            const props = {
              lang, t, data: safeData, loading, error, call, onRefresh: handleRefresh, onReloadDefault, onSnapshot, onGo: guardedOpenPage,
              refreshing, uiPrefs, onPreferences: setUiPrefs, scopeKey: sh51ScopeKey(safeData), onBack: guardedBack, onHome: guardedHome, onOpenAll: guardedOpenTarget.bind(null, 'all'),
            };
            return h(Sh51ModulePage, {
              route, props,
              quickAuth: {
                auth, authLoading: auth.loading, authError: auth.error, reloadAuth: auth.reload, registerEditorGuard, requestAction, onRefresh: handleRefresh,
                onOpenModule: guardedOpenTarget, onNeedTarget: guardedOpenTarget.bind(null, 'console'),
              },
              onOpenHImport: () => requestAction(() => navigateRaw({ name: 'h-import' })),
              onSwitchSub: (sub) => requestAction(() => navigateRaw({ name: 'module', id: 'life', sub }, true)),
            });
          }
          case 'h-import': {
            return h(Sh51Page, {
              title: L('H 记忆 · 导入旧副本', 'H memory · Import legacy copy'),
              lead: L('在这里读取旧 JSON 副本、跨页勾选 new 条目并经真实预览确认导入；结果与批次可回读。导入不写 ownerId、不恢复旧授权。', 'Read a legacy JSON copy, select new items across pages, then import through real preview confirmation; results and batches can be read back. Import writes no ownerId and restores no old grant.'),
              crumbs: [{ label: L('个体总览', 'Individual overview'), onClick: guardedHome }, { label: L('H 记忆', 'H memory'), onClick: () => guardedOpenPage('h') }, { label: L('导入旧副本', 'Import legacy copy'), current: true }],
              onBack: guardedBack, backLabel: L('返回', 'Back'),
            }, h(Sh51MemoryImportPanel, { lang, data: safeData, call, onRefresh: handleRefresh, scopeKey: sh51ScopeKey(safeData), requestAction, registerEditorGuard }));
          }
          case 'page': {
            const page = route.id;
            const props = {
              lang, t, data: safeData, loading, error, call, onRefresh: handleRefresh, onReloadDefault, onSnapshot, onActivateView,
              onGo: guardedOpenPage, uiPrefs, onPreferences: setUiPrefs, scopeKey: sh51ScopeKey(safeData), onBack: guardedBack, onHome: guardedHome,
              onOpenAll: guardedOpenTarget.bind(null, 'all'), onLoadDefault: onReloadDefault, manage: route.manage === true,
            };
            return h(Sh51LegacyPage, { page, props });
          }
          default: return h(Sh51Page, { title: L('未知页面', 'Unknown page'), onBack: guardedBack, backLabel: L('返回', 'Back') }, h(Sh51Empty, { icon: 'info', title: L('这个面板内页面不存在', 'This in-panel page does not exist'), copy: String(route.name) }));
        }
      };
      const content = renderContent();
      const boundaryLabel = route.name === 'module' ? `module/${route.id}` : route.name === 'page' ? `page/${route.id}` : route.name;
      const globalError = data && error ? sh51ErrorText(error, '') : '';
      return h('div', { className: `sh51-root sh51-mode-${uiMode}`, ref: rootRef, 'data-sh51-route': routeKey },
        h('style', null, STYLE), h('style', null, SH51_STYLE),
        h('div', { className: 'sh51-shell' },
          h('header', { className: 'sh51-topbar' },
            h('div', { className: 'sh51-topbar-inner' },
              h('div', { className: 'sh51-brand' },
                h('span', { className: 'sh51-brand-mark' }, h(Sh51Icon, { name: 'logo', size: 22, strokeWidth: 1.9 })),
                h('span', { className: 'sh51-brand-text' }, h('span', { className: 'sh51-brand-name' }, L('心海 Soulheart', 'Soulheart')), h('span', { className: 'sh51-brand-sub' }, L('控制中心 · 今天的她与你的共同空间', 'Control centre · your shared space')))),
              h('nav', { className: 'sh51-tabs', 'aria-label': L('主要导航', 'Primary navigation') },
                h('button', { type: 'button', className: `sh51-tab ${topSection === 'home' ? 'active' : ''}`.trim(), 'aria-current': topSection === 'home' ? 'page' : undefined, onClick: guardedHome }, h(Sh51Icon, { name: 'home', size: 16 }), L('个体总览', 'Overview')),
                h('button', { type: 'button', className: `sh51-tab ${topSection === 'quiet' ? 'active' : ''}`.trim(), 'aria-current': topSection === 'quiet' ? 'page' : undefined, onClick: guardedOpenTarget.bind(null, 'quiet') }, h(Sh51Icon, { name: 'quiet', size: 16 }), L('静默中心', 'Quiet centre')),
                h('button', { type: 'button', className: `sh51-tab ${topSection === 'wishes' ? 'active' : ''}`.trim(), 'aria-current': topSection === 'wishes' ? 'page' : undefined, onClick: guardedOpenTarget.bind(null, 'wishes') }, h(Sh51Icon, { name: 'wishes', size: 16 }), L('许愿箱', 'Wish box'),
                  pendingBadge ? h('span', { className: `sh51-tab-badge ${pendingErrors.length > 0 || !pendingKnown ? 'warn' : ''}`.trim(), 'aria-label': pendingKnown ? L(`${pendingCount} 项待处理${pendingErrors.length ? '，部分来源未知' : ''}`, `${pendingCount} pending${pendingErrors.length ? ', some sources unknown' : ''}`) : L('待处理数量未知', 'Pending count unknown'), title: pendingKnown ? L(`${pendingCount} 项待处理`, `${pendingCount} pending`) : L('待办来源尚未全部读取', 'Not all pending sources have loaded') }, pendingBadge) : null)),
              h('div', { className: 'sh51-top-actions' },
                h('button', { type: 'button', className: 'sh51-iconbtn has-label', title: L('作用域与绑定（真实确认流程）', 'Scope and binding (real confirmation flow)'), 'aria-label': L('作用域与绑定', 'Scope and binding'), onClick: guardedScope }, h(Sh51Icon, { name: 'link', size: 16 }), h('span', { className: 'sh51-top-action-label' }, L('作用域', 'Scope'))),
                h('button', { type: 'button', className: 'sh51-search-trigger', 'aria-label': L('搜索功能', 'Search features'), title: L('搜索功能（Ctrl/⌘ K）', 'Search features (Ctrl/⌘ K)'), onClick: guardedOpenSearch },
                  h('span', { className: 'sh51-search-trigger-main' }, h(Sh51Icon, { name: 'search', size: 16 }), h('span', { className: 'sh51-search-trigger-label' }, L('搜索', 'Search'))), h('span', { className: 'sh51-kbd' }, '⌘K')),
                h('button', { type: 'button', className: 'sh51-iconbtn has-label', title: L('设置', 'Settings'), 'aria-label': L('设置', 'Settings'), 'aria-current': topSection === 'settings' ? 'page' : undefined, onClick: guardedOpenTarget.bind(null, 'settings') }, h(Sh51Icon, { name: 'settings', size: 16 }), h('span', { className: 'sh51-top-action-label' }, L('设置', 'Settings'))),
                h('button', { type: 'button', className: 'sh51-iconbtn has-label', title: L('全部功能', 'All features'), 'aria-label': L('全部功能', 'All features'), 'aria-current': topSection === 'all' ? 'page' : undefined, onClick: guardedOpenTarget.bind(null, 'all') }, h(Sh51Icon, { name: 'grid', size: 16 }), h('span', { className: 'sh51-top-action-label' }, L('全部功能', 'All'))),
                h('button', { type: 'button', className: 'sh51-version', title: L('打开更新页并手动检查', 'Open Updates and check manually'), onClick: (event) => { event.preventDefault(); guardedOpenPage('updates'); } }, `${SH51_VERSION_LABEL}${RELEASE_STAGE === 'released' ? '' : L(' · 候选', ' · candidate')}`),
                h('button', { type: 'button', className: `sh51-iconbtn ${refreshing || loading ? 'spinning' : ''}`.trim(), 'aria-label': refreshing || loading ? L('正在刷新', 'Refreshing') : L('刷新', 'Refresh'), title: L('刷新当前状态', 'Refresh current state'), disabled: refreshing || loading, onClick: handleRefresh }, h(Sh51Icon, { name: 'refresh', size: 16 }))))),
          globalError ? h('div', { style: { maxWidth: 1240, margin: '12px auto 0', padding: '0 clamp(16px,3.2vw,36px)' } }, h('div', { className: 'sh51-banner sh51-banner--error', role: 'alert' },
            h(Sh51Icon, { name: 'alert', size: 16 }), h('div', { className: 'sh51-banner-main' }, h('strong', null, L('刷新状态时出错，页面显示的是上一次读取结果', 'Refresh failed; this page is showing the last successful read')), h('div', { className: 'sh51-body-copy', style: { marginTop: 2 } }, globalError)),
            h(Sh51Button, { variant: 'ghost', size: 'sm', onClick: handleRefresh, disabled: refreshing }, L('重试', 'Retry')))) : null,
          h('main', { className: 'sh51-content', id: 'sh51-main-content' },
            h(Sh51SectionBoundary, { lang, label: boundaryLabel, key: routeKey }, content),
            toast ? h('div', { className: `sh51-toast ${toast.kind === 'error' ? 'sh51-toast--error' : toast.kind === 'ok' ? 'sh51-toast--ok' : ''}`.trim(), role: toast.kind === 'error' ? 'alert' : 'status', 'aria-live': 'polite' },
              h(Sh51Icon, { name: toast.kind === 'error' ? 'alert' : 'info', size: 15 }), h('div', { style: { flex: 1, minWidth: 0 } }, toast.text),
              h('button', { type: 'button', className: 'sh51-iconbtn', 'aria-label': L('关闭提示', 'Dismiss'), onClick: () => setToast(null) }, h(Sh51Icon, { name: 'close', size: 14 }))) : null)),
        h(Sh51PortalMount, null, h(Sh51SearchOverlay, { open: searchOpen, onClose: () => setSearchOpen(false), onChoose: chooseSearch, items: searchItems, lang, t })),
        h(Sh51Modal, {
          open: scopeOpen, title: L('作用域与绑定', 'Scope and binding'), subtitle: L('这里显示真实的 Host 作用域确认流程；不会自动绑定、猜默认或跨鱼恢复草稿。', 'This is the real Host scope confirmation flow; nothing is auto-bound, defaulted or restored across individuals.'),
          onClose: () => setScopeOpen(false), width: 720,
          footer: h(Sh51Button, { onClick: () => setScopeOpen(false) }, L('关闭', 'Close')),
        }, h('div', { className: 'sh51-legacy-panel' }, h(ScopeBanner, { t, lang, data: data || {}, call, onSnapshot, onRefresh: handleRefresh }))),
        h(Sh51Modal, {
          open: Boolean(guardModal),
          title: guardBusy
            ? L('正在保存并核对结果…', 'Saving and verifying…')
            : (guardModal && guardModal.mode === 'verifying'
              ? L('写入结果待核对', 'Write result pending verification')
              : L('有未保存的权限修改', 'Unsaved permission changes')),
          subtitle: guardBusy
            ? L('正在提交并按原目标回读确认；不会自动重发，也不会自动离开。若回读失败、未匹配或超时，会关闭此弹窗并在抽屉内保留待核对提示与“重新核对”。', 'Submitting and reading back the original target for confirmation; nothing is resent and nothing leaves automatically. If the readback fails, does not match, or times out, this dialog closes and the drawer keeps the pending prompt and “Recheck”.')
            : (guardModal && guardModal.mode === 'verifying'
              ? L('结果待核对，离开不会撤销。请先留在这里回读原目标；也可以选择仍然离开，之后重新打开会读取真实状态。', 'The result is pending verification; leaving will not undo the write. Stay to read back the original target, or leave now — reopening will read the authoritative state.')
              : L('离开前请选择如何处理当前规则编辑。', 'Choose what to do with the current rule edit before leaving.')),
          onClose: guardContinue, width: 520,
          footer: guardModal && guardModal.mode === 'verifying'
            ? h(React.Fragment, null,
              h(Sh51Button, { variant: 'primary', disabled: guardBusy, onClick: guardContinue }, L('留在这里核对', 'Stay and verify')),
              h(Sh51Button, { variant: 'quiet', disabled: guardBusy, onClick: guardPendingLeave }, L('仍然离开', 'Leave anyway')))
            : h(React.Fragment, null,
              h(Sh51Button, { variant: 'ghost', disabled: guardBusy, onClick: guardContinue }, L('继续编辑', 'Keep editing')),
              h(Sh51Button, { variant: 'danger', disabled: guardBusy, onClick: guardDiscard }, L('放弃修改', 'Discard changes')),
              h(Sh51Button, { variant: 'primary', disabled: guardBusy, onClick: guardSaveAndLeave }, guardBusy ? L('正在核对…', 'Checking…') : L('保存并离开', 'Save and leave'))),
        }, guardModal && guardModal.mode === 'verifying'
          ? h('div', { className: 'sh51-stack' },
            guardError ? h(Sh51Note, { tone: 'error', role: 'alert' }, guardError) : null,
            h(Sh51Note, { tone: 'warn', icon: 'clock' }, L('结果待核对，离开不会撤销已经发出的提交。重新打开页面会读取真实的规则或导入批次；不会自动重发，也不会把结果重放到另一条鱼。', 'The result is pending verification; leaving will not undo a submitted write. Reopening reads the real rules or import batches; nothing is re-sent or applied to another individual automatically.')))
          : h('div', { className: 'sh51-stack' },
            guardError ? h(Sh51Note, { tone: 'error', role: 'alert' }, guardError) : null,
            h(Sh51Note, { tone: 'info' }, L('“保存并离开”会走真实的 preview → 确认 → apply。若还需要核对新预览或 DSH 审批，会留在当前编辑页，不会绕过确认。', '“Save and leave” goes through the real preview → confirmation → apply. If a new preview or DSH approval still needs review, you stay in the editor; confirmation is never skipped.')))));
    }
